import type { Storage } from './storage.ts';

export interface Names {
  /** Calls back right away with the current names, by course id (the Svelte store contract). */
  subscribe(listener: (names: Record<number, string>) => void): () => void;
  /** An empty name goes back to Brightspace's. Rejects if it couldn't be saved. */
  rename(courseId: number, name: string): Promise<void>;
  /** Drops the names in memory. Whoever clears the storage calls this too. */
  forget(): void;
}

/** Not part of the versioned cache: these are the reader's own words, not a copy of anything. */
const KEY = 'course-names';
const MAX_LENGTH = 60;

export function createNames(storage: Storage): Names {
  let names: Record<number, string> = {};
  let loaded: Promise<void> | null = null;
  const listeners = new Set<(names: Record<number, string>) => void>();

  function update(next: Record<number, string>) {
    names = next;
    for (const listener of [...listeners]) listener(names);
  }

  async function load() {
    const saved = await storage.get(KEY).catch(() => null);
    if (typeof saved !== 'object' || saved === null) return;
    const valid = Object.entries(saved).filter(([, name]) => typeof name === 'string');
    update({ ...Object.fromEntries(valid), ...names });
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(names);
      loaded ??= load();
      return () => listeners.delete(listener);
    },
    async rename(courseId, name) {
      await (loaded ??= load());
      const { [courseId]: _, ...others } = names;
      const trimmed = name.trim().slice(0, MAX_LENGTH);
      update(trimmed ? { ...others, [courseId]: trimmed } : others);
      await storage.set(KEY, names);
    },
    forget: () => update({}),
  };
}
