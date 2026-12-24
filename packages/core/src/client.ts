import { createApi, DEFAULT_VERSIONS, type ApiVersions } from './api.ts';
import { limitConcurrency, type ApiError, type Get } from './http.ts';
import { createNames, type Names } from './names.ts';
import { createPerCourse, type PerCourse } from './perCourse.ts';
import { createResource, type Resource } from './resource.ts';
import { readSaved, writeSaved, type Storage } from './storage.ts';
import type { Announcement, Assignment, CourseList, FinalGrade, GradeCategory, GradeItem, Module } from './types.ts';
import { isPlan, type Plan } from './whatIf.ts';

export type SessionState = 'unknown' | 'signed-in' | 'signed-out';

export interface Client {
  session: { subscribe(listener: (state: SessionState) => void): () => void };
  /** The reader's own names for courses. */
  names: Names;
  /** The reader's what-if grades. */
  plans: PerCourse<Plan>;
  courses(): Resource<CourseList>;
  grades(courseId: number): Resource<GradeItem[]>;
  gradeCategories(courseId: number): Resource<GradeCategory[] | null>;
  finalGrade(courseId: number): Resource<FinalGrade | null>;
  assignments(courseId: number): Resource<Assignment[]>;
  announcements(courseId: number): Resource<Announcement[]>;
  content(courseId: number): Resource<Module[]>;
  /** Refreshes everything on screen. */
  refreshActive(options?: { force?: boolean }): Promise<void>;
  /** Deletes everything in storage, course names and what-if grades included, and forgets what is in memory. */
  clear(): Promise<void>;
}

const DAY = 24 * 60 * 60 * 1000;
const MAX_REQUESTS = 6;

export function createClient(options: { get: Get; storage: Storage; now?: () => number }): Client {
  const { storage } = options;
  const now = options.now ?? Date.now;
  const get = limitConcurrency(options.get, MAX_REQUESTS);

  let versions: Promise<ApiVersions> | null = null;
  const api = createApi({ get, now, resolveVersions: () => (versions ??= loadVersions()) });

  async function loadVersions(): Promise<ApiVersions> {
    const saved = await readSaved<ApiVersions>(storage, 'versions');
    if (saved && now() - saved.savedAt < DAY) return saved.data;
    try {
      const data = await api.versions();
      await writeSaved(storage, 'versions', { savedAt: now(), data });
      return data;
    } catch {
      versions = null; // Ask again next time.
      return DEFAULT_VERSIONS;
    }
  }

  const names = createNames(storage);
  const plans = createPerCourse(storage, 'what-if', isPlan);

  let session: SessionState = 'unknown';
  const sessionListeners = new Set<(state: SessionState) => void>();

  function onSettled(error: ApiError | null) {
    const next = error === null ? 'signed-in' : error.kind === 'signed-out' ? 'signed-out' : session;
    if (next === session) return;
    session = next;
    for (const listener of [...sessionListeners]) listener(session);
  }

  let generation = 0;
  const resources = new Map<string, Resource<unknown>>();

  function resource<T>(key: string, fetch: () => Promise<T>, isIncomplete?: (data: T) => boolean): Resource<T> {
    const existing = resources.get(key);
    if (existing) return existing as Resource<T>;
    const born = generation;
    const created = createResource<T>({
      key,
      storage,
      now,
      fetch,
      isIncomplete,
      isLive: () => born === generation,
      onSettled,
    });
    resources.set(key, created as Resource<unknown>);
    return created;
  }

  return {
    session: {
      subscribe(listener) {
        sessionListeners.add(listener);
        listener(session);
        return () => sessionListeners.delete(listener);
      },
    },
    names,
    plans,
    courses: () => resource('courses', api.courses, (list) => list.incomplete),
    grades: (id) => resource(`grades:${id}`, () => api.grades(id)),
    gradeCategories: (id) => resource(`grade-categories:${id}`, () => api.gradeCategories(id)),
    finalGrade: (id) => resource(`final-grade:${id}`, () => api.finalGrade(id)),
    assignments: (id) => resource(`assignments:${id}`, () => api.assignments(id)),
    announcements: (id) => resource(`announcements:${id}`, () => api.announcements(id)),
    content: (id) => resource(`content:${id}`, () => api.content(id)),

    async refreshActive(refreshOptions) {
      const active = [...resources.values()].filter((item) => item.active);
      await Promise.all(active.map((item) => item.refresh(refreshOptions)));
    },

    async clear() {
      generation++;
      resources.clear();
      versions = null;
      names.forget();
      plans.forget();
      await storage.clear();
    },
  };
}
