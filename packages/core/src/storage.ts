/** Supplied by each app. Values are plain JSON-compatible data. */
export interface Storage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  /** Deletes everything, or only the keys that start with `prefix`. */
  clear(prefix?: string): Promise<void>;
}

export interface Saved<T> {
  savedAt: number;
  data: T;
}

/** Bump when the shape of a cached type changes, so old entries are ignored. */
const PREFIX = 'v1:';

/** A cache must never break the page, so storage failures read as a miss. */
export async function readSaved<T>(storage: Storage, key: string): Promise<Saved<T> | null> {
  try {
    const value = (await storage.get(PREFIX + key)) as Partial<Saved<T>> | null | undefined;
    if (typeof value?.savedAt !== 'number' || value.data === undefined) return null;
    return { savedAt: value.savedAt, data: value.data };
  } catch {
    return null;
  }
}

export async function writeSaved<T>(storage: Storage, key: string, saved: Saved<T>): Promise<void> {
  try {
    await storage.set(PREFIX + key, saved);
  } catch {
    // Quota or I/O failure: the live data is still on screen.
  }
}
