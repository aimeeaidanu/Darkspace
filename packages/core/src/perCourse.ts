import type { Storage } from './storage.ts';

export type ByCourse<T> = Record<number, T>;

export interface PerCourse<T> {
  /** Calls back right away with the current values, by course id (the Svelte store contract). */
  subscribe(listener: (values: ByCourse<T>) => void): () => void;
  /** Undefined removes the value. Applies at once after the first load. Rejects if it couldn't be saved. */
  set(courseId: number, value: T | undefined): Promise<void>;
  /** Drops the values in memory. Whoever clears the storage calls this too. */
  forget(): void;
}

/** Something the reader entered for each course. Not part of the versioned cache: it is not a copy of anything. */
export function createPerCourse<T>(storage: Storage, key: string, isValid: (value: unknown) => value is T): PerCourse<T> {
  let values: ByCourse<T> = {};
  let loading: Promise<void> | null = null;
  let loaded = false;
  const listeners = new Set<(values: ByCourse<T>) => void>();

  function update(next: ByCourse<T>) {
    values = next;
    for (const listener of [...listeners]) listener(values);
  }

  async function load() {
    const saved = await storage.get(key).catch(() => null);
    loaded = true;
    if (typeof saved !== 'object' || saved === null) return;
    const valid = Object.entries(saved).filter((entry): entry is [string, T] => isValid(entry[1]));
    update({ ...Object.fromEntries(valid), ...values });
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(values);
      loading ??= load();
      return () => listeners.delete(listener);
    },
    async set(courseId, value) {
      if (!loaded) await (loading ??= load());
      const { [courseId]: _, ...others } = values;
      update(value === undefined ? others : { ...others, [courseId]: value });
      await storage.set(key, values);
    },
    forget: () => update({}),
  };
}
