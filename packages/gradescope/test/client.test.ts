import type { HttpResult, Resource, Snapshot } from '@darkspace/core';
import { expect, it } from 'vitest';
import { memoryStorage, NOW } from '../../core/test/helpers.ts';
import { createGradescopePages, GRADESCOPE_COURSE } from '../fixtures/index.ts';
import { createGradescope, type GradescopeState } from '../src/index.ts';

function setup(storage = memoryStorage()) {
  const pages = createGradescopePages(NOW);
  const server = { signedIn: true, requests: [] as string[], overrides: {} as Record<string, HttpResult> };
  const get = async (path: string): Promise<HttpResult> => {
    server.requests.push(path);
    if (!server.signedIn) return { status: 401, body: '{}' };
    return server.overrides[path] ?? (path in pages ? { status: 200, body: pages[path]! } : { status: 404, body: '' });
  };
  const client = createGradescope({ get, storage, now: () => NOW });
  let state: GradescopeState = { connected: false, links: {} };
  client.state.subscribe((next) => (state = next));
  return { server, storage, client, state: () => state };
}

function current<T>(resource: Resource<T>): Snapshot<T> {
  let snapshot!: Snapshot<T>;
  resource.subscribe((next) => (snapshot = next))();
  return snapshot;
}

const settle = () => new Promise((resolve) => setTimeout(resolve));
const ROBOTICS = `/courses/${GRADESCOPE_COURSE.robotics}`;

it('is off and silent until connected', async () => {
  const { server, state } = setup();
  await settle();
  expect(state().connected).toBe(false);
  expect(server.requests).toEqual([]);
});

it('connects, remembers links, and serves the saved copy next time', async () => {
  const first = setup();
  expect(await first.client.connect()).toBe(true);
  await first.client.link(GRADESCOPE_COURSE.robotics, 9001);
  await first.client.assignments(GRADESCOPE_COURSE.robotics).refresh();

  const later = setup(first.storage);
  later.server.signedIn = false;
  await settle();
  expect(later.state()).toEqual({ connected: true, links: { [GRADESCOPE_COURSE.robotics]: 9001 } });
  const work = later.client.assignments(GRADESCOPE_COURSE.robotics);
  await work.refresh();
  expect(current(work)).toMatchObject({ savedAt: NOW, error: { kind: 'signed-out' } });
  expect(current(work).data).toHaveLength(4);
});

it('says when a login is still needed', async () => {
  const { server, client, state } = setup();
  server.signedIn = false;
  expect(await client.connect()).toBe(false);
  expect(state().connected).toBe(true);
  server.signedIn = true;
  expect(await client.connect()).toBe(true);
});

it('disconnecting deletes its own data and only that', async () => {
  const { storage, client, state } = setup();
  await storage.set('v1:courses', 'Brightspace');
  await client.connect();
  await client.link(GRADESCOPE_COURSE.robotics, 9001);
  await client.assignments(GRADESCOPE_COURSE.robotics).refresh();
  expect(storage.entries.size).toBe(4);
  const late = client.assignments(GRADESCOPE_COURSE.chess).refresh();
  await client.disconnect();
  await late;
  expect([...storage.entries.keys()]).toEqual(['v1:courses']);
  expect(state()).toEqual({ connected: false, links: {} });
});

it('tells a closed course from an ended session', async () => {
  const { server, client } = setup();
  await client.connect();
  server.overrides[ROBOTICS] = { status: 302, body: '' };
  const work = client.assignments(GRADESCOPE_COURSE.robotics);
  await work.refresh();
  expect(current(work).error?.kind).toBe('forbidden');
  server.signedIn = false;
  await work.refresh({ force: true });
  expect(current(work).error?.kind).toBe('signed-out');
});

it('reports a changed layout and keeps the saved copy', async () => {
  const { server, client } = setup();
  await client.connect();
  const work = client.assignments(GRADESCOPE_COURSE.robotics);
  await work.refresh();
  server.overrides[ROBOTICS] = { status: 200, body: '<h1>All new design</h1>' };
  await work.refresh({ force: true });
  expect(current(work).error?.kind).toBe('bad-response');
  expect(current(work).data).toHaveLength(4);
});
