import { createFixtures } from '../fixtures/index.ts';
import type { Get, HttpResult } from '../src/index.ts';

export const NOW = Date.UTC(2026, 10, 10, 17, 0, 0);

export const json = (value: unknown, status = 200): HttpResult => ({ status, body: JSON.stringify(value) });
export const empty = (status: number): HttpResult => ({ status, body: '' });
/** What Brightspace really sends without a session: not valid JSON. */
export const forbidden: HttpResult = { status: 403, body: '{ Errors: [ {Message: "Forbidden"} ] }' };

export interface FakeServer {
  get: Get;
  requests: string[];
  signedIn: boolean;
  /** Overrides by substring of the path; checked first. */
  overrides: [string, () => HttpResult | Promise<HttpResult>][];
}

export function fakeServer(now = NOW): FakeServer {
  const fixtures = createFixtures(now);
  const server: FakeServer = {
    requests: [],
    signedIn: true,
    overrides: [],
    async get(path) {
      server.requests.push(path);
      const override = server.overrides.find(([part]) => path.includes(part));
      if (override) return override[1]();
      if (path === '/d2l/api/versions/') return json(fixtures.versions);
      if (path.includes('/enrollments/')) {
        if (!server.signedIn) return forbidden;
        return json({ PagingInfo: { Bookmark: '', HasMoreItems: false }, Items: fixtures.enrollments });
      }
      if (!server.signedIn) return empty(404);
      const key = path.replace(/^\/d2l\/api\/le\/[\d.]+\//, '');
      return key in fixtures.course ? json(fixtures.course[key]) : empty(404);
    },
  };
  return server;
}

export function memoryStorage() {
  const entries = new Map<string, unknown>();
  return {
    entries,
    get: async (key: string) => structuredClone(entries.get(key)),
    set: async (key: string, value: unknown) => void entries.set(key, structuredClone(value)),
    clear: async (prefix = '') => {
      for (const key of [...entries.keys()]) if (key.startsWith(prefix)) entries.delete(key);
    },
  };
}
