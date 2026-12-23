import { ApiError, getJson, type Get } from './http.ts';
import {
  parseAnnouncements,
  parseAssignments,
  parseContent,
  parseEnrollments,
  parseFinalGrade,
  parseGradeCategories,
  parseGrades,
  parseVersions,
} from './parse.ts';
import type { Announcement, Assignment, Course, CourseList, FinalGrade, GradeCategory, GradeItem, Module } from './types.ts';

export interface ApiVersions {
  lp: string;
  le: string;
}

/** The versions this app was written against. */
export const DEFAULT_VERSIONS: ApiVersions = { lp: '1.65', le: '1.101' };

/** Keeps the known-good version while the server supports it, else takes the newest. */
export function pickVersion(preferred: string, product: { latest: string; supported: string[] } | undefined): string {
  if (!product || product.supported.includes(preferred)) return preferred;
  return /^\d+\.\d+$/.test(product.latest) ? product.latest : preferred;
}

const MAX_PAGES = 50;
const PROBE_TTL = 30_000;

export interface Api {
  versions(): Promise<ApiVersions>;
  courses(): Promise<CourseList>;
  grades(courseId: number): Promise<GradeItem[]>;
  /** Null when Brightspace doesn't share the categories. */
  gradeCategories(courseId: number): Promise<GradeCategory[] | null>;
  finalGrade(courseId: number): Promise<FinalGrade | null>;
  assignments(courseId: number): Promise<Assignment[]>;
  announcements(courseId: number): Promise<Announcement[]>;
  content(courseId: number): Promise<Module[]>;
}

export function createApi(options: {
  get: Get;
  now: () => number;
  /** Which versions to call. Resolved by the client, which caches the answer. */
  resolveVersions: () => Promise<ApiVersions>;
}): Api {
  const { get, now, resolveVersions } = options;

  async function enrollmentPage(bookmark: string | null) {
    const { lp } = await resolveVersions();
    const next = bookmark === null ? '' : `&bookmark=${encodeURIComponent(bookmark)}`;
    try {
      return parseEnrollments(await getJson(get, `/d2l/api/lp/${lp}/enrollments/myenrollments/?orgUnitTypeId=3${next}`));
    } catch (error) {
      // Everyone may list their own enrollments, so "forbidden" here means no session.
      if (error instanceof ApiError && error.kind === 'forbidden') throw new ApiError('signed-out', error.status);
      throw error;
    }
  }

  let probe: { at: number; result: Promise<void> } | null = null;

  /** Rejects with "signed-out" when the session is gone. Shared by concurrent callers. */
  function checkSession(): Promise<void> {
    if (!probe || now() - probe.at > PROBE_TTL) {
      const current = { at: now(), result: enrollmentPage(null).then(() => undefined) };
      probe = current;
      current.result.catch(() => {
        if (probe === current) probe = null;
      });
    }
    return probe.result;
  }

  /**
   * Brightspace answers a signed-out request with the same 403 or 404 as a tool the
   * instructor turned off, so those two are checked against the session first.
   */
  async function courseJson(courseId: number, path: string): Promise<unknown> {
    const { le } = await resolveVersions();
    try {
      return await getJson(get, `/d2l/api/le/${le}/${courseId}/${path}`);
    } catch (error) {
      if (error instanceof ApiError && (error.kind === 'forbidden' || error.kind === 'not-found')) {
        await checkSession().catch((probeError: unknown) => {
          if (probeError instanceof ApiError && probeError.kind === 'signed-out') throw probeError;
        });
      }
      throw error;
    }
  }

  /** For calls where a 403 or 404 is an ordinary answer. An expired session still throws. */
  async function courseJsonOrNull(courseId: number, path: string): Promise<unknown> {
    try {
      return await courseJson(courseId, path);
    } catch (error) {
      if (error instanceof ApiError && (error.kind === 'forbidden' || error.kind === 'not-found')) return null;
      throw error;
    }
  }

  return {
    async versions() {
      const products = parseVersions(await getJson(get, '/d2l/api/versions/'));
      return {
        lp: pickVersion(DEFAULT_VERSIONS.lp, products.get('lp')),
        le: pickVersion(DEFAULT_VERSIONS.le, products.get('le')),
      };
    },

    async courses() {
      const courses = new Map<number, Course>();
      const seen = new Set<string>();
      let bookmark: string | null = null;

      for (let page = 0; page < MAX_PAGES; page++) {
        let result;
        try {
          result = await enrollmentPage(bookmark);
        } catch (error) {
          // The first page failing is a real failure; a later one still leaves something to show.
          if (page === 0 || (error instanceof ApiError && error.kind === 'signed-out')) throw error;
          return { courses: [...courses.values()], incomplete: true };
        }
        for (const course of result.courses) courses.set(course.id, course);
        bookmark = result.nextBookmark;
        if (bookmark === null) return { courses: [...courses.values()], incomplete: false };
        if (seen.has(bookmark)) break;
        seen.add(bookmark);
      }
      return { courses: [...courses.values()], incomplete: true };
    },

    grades: async (courseId) => parseGrades(await courseJson(courseId, 'grades/values/myGradeValues/')),

    async gradeCategories(courseId) {
      const raw = await courseJsonOrNull(courseId, 'grades/categories/');
      return raw === null ? null : parseGradeCategories(raw);
    },

    // Null also clears a cached grade that the instructor has since withdrawn.
    finalGrade: async (courseId) => parseFinalGrade(await courseJsonOrNull(courseId, 'grades/final/values/myGradeValue')),

    assignments: async (courseId) => parseAssignments(await courseJson(courseId, 'dropbox/folders/')),
    announcements: async (courseId) => parseAnnouncements(await courseJson(courseId, 'news/'), now()),
    content: async (courseId) => parseContent(await courseJson(courseId, 'content/toc')),
  };
}
