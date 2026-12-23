import { createClient, type HttpResult } from '@darkspace/core';
import { createGradescope } from '@darkspace/gradescope';
import { createGradescopePages } from '@darkspace/gradescope/fixtures';
import { render } from '@testing-library/svelte';
import { vi } from 'vitest';
import { fakeServer, memoryStorage } from '../../core/test/helpers.ts';
import type { Platform } from '../src/context.ts';
import Dashboard from '../src/Dashboard.svelte';

function fakeGradescope(now: number) {
  const server = {
    signedIn: true,
    requests: [] as string[],
    pages: createGradescopePages(now),
    /** Answers with this for every page, if set. */
    failure: null as HttpResult | null,
    async get(path: string): Promise<HttpResult> {
      server.requests.push(path);
      if (server.failure) return server.failure;
      if (!server.signedIn) return { status: 401, body: '{}' };
      const body = server.pages[path];
      return body === undefined ? { status: 404, body: '' } : { status: 200, body };
    },
  };
  return server;
}

export function open(options: { hash?: string; storage?: ReturnType<typeof memoryStorage>; platform?: Partial<Platform> } = {}) {
  location.hash = options.hash ?? '#/';
  const server = fakeServer(Date.now());
  const gradescopeServer = fakeGradescope(Date.now());
  const storage = options.storage ?? memoryStorage();
  const client = createClient({ get: (path) => server.get(path), storage });
  const gradescope = createGradescope({ get: (path) => gradescopeServer.get(path), storage });
  const gradescopePlatform = {
    allow: vi.fn(async () => true),
    signIn: vi.fn(),
    disconnect: vi.fn(async () => {}),
    about: 'How it works here.',
  };
  const platform = { signIn: vi.fn(), gradescope: gradescopePlatform, ...options.platform };
  const show = () => render(Dashboard, { client, gradescope, platform });
  return { server, gradescopeServer, storage, client, gradescope, platform, gradescopePlatform, show };
}
