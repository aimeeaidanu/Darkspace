import { ApiError, toApiError } from './http.ts';
import { readSaved, writeSaved, type Storage } from './storage.ts';

export interface Snapshot<T> {
  data: T | undefined;
  /** When `data` was fetched, which may be days ago if it came from the cache. */
  savedAt: number | null;
  loading: boolean;
  /** The last refresh's failure. `data` can still hold an earlier copy. */
  error: ApiError | null;
}

export interface Resource<T> {
  /** Calls back right away with the current snapshot (the Svelte store contract). */
  subscribe(listener: (snapshot: Snapshot<T>) => void): () => void;
  /** Shows the cached copy, then fetches unless that happened moments ago. */
  refresh(options?: { force?: boolean }): Promise<void>;
  readonly active: boolean;
}

const FRESH_FOR = 60_000;

export function createResource<T>(options: {
  key: string;
  storage: Storage;
  now: () => number;
  fetch: () => Promise<T>;
  /** An incomplete result never replaces a complete saved one. */
  isIncomplete?: (data: T) => boolean;
  /** False once the cache was cleared, so late answers aren't written back. */
  isLive: () => boolean;
  onSettled: (error: ApiError | null) => void;
}): Resource<T> {
  const { key, storage, now, isLive } = options;
  const listeners = new Set<(snapshot: Snapshot<T>) => void>();
  let snapshot: Snapshot<T> = { data: undefined, savedAt: null, loading: false, error: null };
  let cacheRead = false;
  let fetchedAt: number | null = null;
  let running: Promise<void> | null = null;

  function update(change: Partial<Snapshot<T>>) {
    snapshot = { ...snapshot, ...change };
    for (const listener of [...listeners]) listener(snapshot);
  }

  async function run() {
    update({ loading: true });

    if (!cacheRead) {
      const saved = await readSaved<T>(storage, key);
      cacheRead = true;
      if (saved && isLive()) update({ data: saved.data, savedAt: saved.savedAt });
    }

    try {
      const data = await options.fetch();
      if (!isLive()) return;
      const savedAt = now();
      const incomplete = options.isIncomplete?.(data) ?? false;
      if (incomplete && snapshot.data !== undefined && !options.isIncomplete?.(snapshot.data)) {
        update({ loading: false, error: new ApiError('server') });
      } else {
        fetchedAt = savedAt;
        update({ data, savedAt, loading: false, error: null });
        if (!incomplete) await writeSaved(storage, key, { savedAt, data });
      }
      options.onSettled(null);
    } catch (error) {
      if (!isLive()) return;
      const apiError = toApiError(error);
      fetchedAt = null; // A failure is never fresh, so the next refresh tries again.
      update({ loading: false, error: apiError });
      options.onSettled(apiError);
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot);
      return () => listeners.delete(listener);
    },
    refresh({ force = false } = {}) {
      if (running) return running;
      if (!force && fetchedAt !== null && now() - fetchedAt < FRESH_FOR) return Promise.resolve();
      running = run().finally(() => (running = null));
      return running;
    },
    get active() {
      return listeners.size > 0;
    },
  };
}
