import { ApiError, createResource, limitConcurrency, type Get, type Resource, type Storage } from '@darkspace/core';
import { ACCOUNT, coursePath, getPage } from './pages.ts';
import { parseAccount, parseCourse } from './parse.ts';
import type { GradescopeAssignment, GradescopeCourse } from './types.ts';

export interface GradescopeState {
  connected: boolean;
  /** Gradescope course id -> Brightspace course id, as set by the reader. */
  links: Record<string, number>;
}

export interface Gradescope {
  /** Calls back right away, and again once the saved state is read (the Svelte store contract). */
  state: { subscribe(listener: (state: GradescopeState) => void): () => void };
  courses(): Resource<GradescopeCourse[]>;
  assignments(courseId: string): Resource<GradescopeAssignment[]>;
  /** Turns the integration on and loads the courses. False means it still needs a login. */
  connect(): Promise<boolean>;
  /** Turns it off and deletes everything it saved, links included. */
  disconnect(): Promise<void>;
  link(courseId: string, brightspaceId: number | null): Promise<void>;
  /** Refreshes everything on screen. */
  refreshActive(options?: { force?: boolean }): Promise<void>;
}

/** Everything saved here starts with this, so it can be deleted without touching the rest. */
const PREFIX = 'gradescope/';
const STATE = 'state';
const OFF: GradescopeState = { connected: false, links: {} };
const MAX_REQUESTS = 3;

export function createGradescope(options: { get: Get; storage: Storage; now?: () => number }): Gradescope {
  const now = options.now ?? Date.now;
  const get = limitConcurrency(options.get, MAX_REQUESTS);
  const storage: Storage = {
    get: (key) => options.storage.get(PREFIX + key),
    set: (key, value) => options.storage.set(PREFIX + key, value),
    clear: () => options.storage.clear(PREFIX),
  };

  let state = OFF;
  let loaded: Promise<void> | null = null;
  const listeners = new Set<(state: GradescopeState) => void>();
  let generation = 0;
  const resources = new Map<string, Resource<unknown>>();

  function update(next: GradescopeState) {
    state = next;
    for (const listener of [...listeners]) listener(state);
  }

  async function load() {
    const born = generation;
    const saved = (await storage.get(STATE).catch(() => null)) as Partial<GradescopeState> | null | undefined;
    if (saved?.connected !== true || born !== generation) return;
    const links = Object.entries(saved.links ?? {}).filter(([, id]) => typeof id === 'number');
    update({ connected: true, links: Object.fromEntries(links) });
  }

  function resource<T>(key: string, fetch: () => Promise<T>): Resource<T> {
    const existing = resources.get(key);
    if (existing) return existing as Resource<T>;
    const born = generation;
    const created = createResource<T>({ key, storage, now, fetch, isLive: () => born === generation, onSettled: () => {} });
    resources.set(key, created as Resource<unknown>);
    return created;
  }

  async function loadCourse(courseId: string): Promise<GradescopeAssignment[]> {
    let page;
    try {
      page = await getPage(get, coursePath(courseId));
    } catch (error) {
      // A course you can't open may look the same as no session, so ask the account page.
      if (error instanceof ApiError && error.kind === 'signed-out') {
        await getPage(get, ACCOUNT);
        throw new ApiError('forbidden', error.status);
      }
      throw error;
    }
    return parseCourse(page, courseId);
  }

  const courses = () => resource('courses', async () => parseAccount(await getPage(get, ACCOUNT)));

  return {
    state: {
      subscribe(listener) {
        listeners.add(listener);
        listener(state);
        loaded ??= load();
        return () => listeners.delete(listener);
      },
    },
    courses,
    assignments: (courseId) => resource(`assignments:${courseId}`, () => loadCourse(courseId)),

    async connect() {
      await (loaded ??= load());
      if (!state.connected) {
        update({ connected: true, links: {} });
        await storage.set(STATE, state);
      }
      const list = courses();
      await list.refresh({ force: true });
      let signedIn = true;
      list.subscribe(({ error }) => (signedIn = error?.kind !== 'signed-out'))();
      return signedIn;
    },

    async disconnect() {
      generation++;
      resources.clear();
      update(OFF);
      await storage.clear();
    },

    async link(courseId, brightspaceId) {
      const { [courseId]: _, ...others } = state.links;
      update({ ...state, links: brightspaceId === null ? others : { ...others, [courseId]: brightspaceId } });
      await storage.set(STATE, state);
    },

    async refreshActive(refreshOptions) {
      const active = [...resources.values()].filter((item) => item.active);
      await Promise.all(active.map((item) => item.refresh(refreshOptions)));
    },
  };
}
