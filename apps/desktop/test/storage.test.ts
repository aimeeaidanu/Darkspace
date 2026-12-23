import { createClient } from '@darkspace/core';
import { afterEach, expect, it, vi } from 'vitest';
import { storage } from '../src/storage.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('a stalled IndexedDB does not stop courses from loading', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('indexedDB', { open: () => ({}) }); // Never calls back.
  const page = { PagingInfo: { Bookmark: '', HasMoreItems: false }, Items: [] };
  const client = createClient({ storage, get: async () => ({ status: 200, body: JSON.stringify(page) }) });

  const states: unknown[] = [];
  client.session.subscribe((state) => states.push(state));
  const refresh = client.courses().refresh();
  await vi.advanceTimersByTimeAsync(20_000);
  await refresh;
  expect(states.at(-1)).toBe('signed-in');

  const cleared = expect(storage.clear()).rejects.toThrow('did not respond');
  await vi.advanceTimersByTimeAsync(3000);
  await cleared;
});
