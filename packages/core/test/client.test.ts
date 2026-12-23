import { describe, expect, it } from 'vitest';
import { COURSE } from '../fixtures/index.ts';
import { createClient, type Resource, type Snapshot } from '../src/index.ts';
import { empty, fakeServer, json, memoryStorage, NOW } from './helpers.ts';

function record<T>(resource: Resource<T>) {
  const snapshots: Snapshot<T>[] = [];
  resource.subscribe((snapshot) => snapshots.push(snapshot));
  return snapshots;
}

function setup(storage = memoryStorage(), clock = { now: NOW }) {
  const server = fakeServer();
  const client = createClient({ get: server.get, storage, now: () => clock.now });
  const states: string[] = [];
  client.session.subscribe((state) => states.push(state));
  return { server, storage, clock, client, states };
}

describe('caching', () => {
  it('shows saved data first, then the refreshed copy', async () => {
    const first = setup();
    await first.client.assignments(COURSE.robotics).refresh();

    const later = setup(first.storage, { now: NOW + 5000 });
    later.server.overrides.push(['dropbox', () => json([{ Id: 1, Name: 'New' }])]);
    const seen = record(later.client.assignments(COURSE.robotics));
    await later.client.assignments(COURSE.robotics).refresh();

    const withData = seen.filter((s) => s.data);
    expect(withData[0]).toMatchObject({ loading: true, savedAt: NOW });
    expect(withData[0]!.data).toHaveLength(4);
    expect(withData.at(-1)).toMatchObject({ loading: false, savedAt: NOW + 5000, error: null });
    expect(withData.at(-1)!.data).toHaveLength(1);
  });

  it('keeps saved data on screen when the refresh fails', async () => {
    const first = setup();
    await first.client.grades(COURSE.robotics).refresh();
    const later = setup(first.storage);
    later.server.get = () => Promise.reject(new Error());
    later.server.overrides.push(['grades', () => empty(500)]);
    const seen = record(later.client.grades(COURSE.robotics));
    await later.client.grades(COURSE.robotics).refresh();
    expect(seen.at(-1)!.data).toHaveLength(5);
    expect(seen.at(-1)).toMatchObject({ loading: false, error: { kind: 'server' } });
  });

  it('replaces a cached final grade that was withdrawn', async () => {
    const first = setup();
    await first.client.finalGrade(COURSE.robotics).refresh();
    const later = setup(first.storage);
    later.server.overrides.push(['grades/final', () => empty(404)]);
    const seen = record(later.client.finalGrade(COURSE.robotics));
    await later.client.finalGrade(COURSE.robotics).refresh();
    expect(seen.some((s) => s.data?.displayed === '88 %')).toBe(true);
    expect(seen.at(-1)).toMatchObject({ data: null, error: null });
  });

  it('does not let an incomplete course list replace a complete one', async () => {
    const first = setup();
    await first.client.courses().refresh();
    const later = setup(first.storage);
    let page = 0;
    later.server.overrides.push([
      '/enrollments/',
      () => (page++ === 0 ? json({ PagingInfo: { Bookmark: '2', HasMoreItems: true }, Items: [] }) : empty(500)),
    ]);
    const seen = record(later.client.courses());
    await later.client.courses().refresh();
    expect(seen.at(-1)!.data!.courses).toHaveLength(8);
    expect(seen.at(-1)!.error).not.toBeNull();
  });

  it('works when storage is broken', async () => {
    const broken = {
      get: () => Promise.reject(new Error()),
      set: () => Promise.reject(new Error()),
      clear: async () => {},
    };
    const client = createClient({ get: fakeServer().get, storage: broken, now: () => NOW });
    const seen = record(client.courses());
    await client.courses().refresh();
    expect(seen.at(-1)!.data!.courses).toHaveLength(8);
  });

  it('skips refetching within a minute unless forced', async () => {
    const { server, client, clock } = setup();
    const count = () => server.requests.filter((path) => path.includes('news')).length;
    const news = client.announcements(COURSE.robotics);
    await Promise.all([news.refresh(), news.refresh()]);
    await news.refresh();
    expect(count()).toBe(1);
    await news.refresh({ force: true });
    expect(count()).toBe(2);
    clock.now += 61_000;
    await news.refresh();
    expect(count()).toBe(3);
  });

  it('clear() removes everything and ignores answers still in flight', async () => {
    const { server, client, storage } = setup();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    server.overrides.push(['news', async () => (await gate, json([]))]);
    await client.courses().refresh();
    const pending = client.announcements(COURSE.robotics).refresh();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await client.clear();
    release();
    await pending;
    expect(storage.entries.size).toBe(0);
  });
});

describe('failures', () => {
  it('one failing call leaves the others alone', async () => {
    const { client, states } = setup();
    const grades = record(client.grades(COURSE.ocean));
    const assignments = record(client.assignments(COURSE.ocean));
    await client.refreshActive();
    expect(grades.at(-1)!.error).toMatchObject({ kind: 'not-found' });
    expect(assignments.at(-1)!.data).toHaveLength(3);
    expect(states).toEqual(['unknown', 'signed-in']);
  });

  it('reports an expired session and recovers after logging in again', async () => {
    const { server, client, states } = setup();
    const grades = record(client.grades(COURSE.robotics));
    await client.refreshActive();
    server.signedIn = false;
    await client.refreshActive({ force: true });
    expect(states.at(-1)).toBe('signed-out');
    expect(grades.at(-1)!.data).toHaveLength(5);
    server.signedIn = true;
    await client.refreshActive();
    expect(states.at(-1)).toBe('signed-in');
    expect(grades.at(-1)!.error).toBeNull();
  });
});

describe('API versions', () => {
  it('uses the newest version when ours is retired, and remembers it for a day', async () => {
    const { server, client, storage } = setup();
    server.overrides.push([
      '/versions/',
      () => json([{ ProductCode: 'le', LatestVersion: '1.140', SupportedVersions: ['1.139', '1.140'] }]),
    ]);
    await client.assignments(5).refresh();
    expect(server.requests).toContain('/d2l/api/le/1.140/5/dropbox/folders/');
    const later = setup(storage);
    await later.client.assignments(5).refresh();
    expect(later.server.requests).not.toContain('/d2l/api/versions/');
  });

  it('falls back to the built-in versions when the lookup fails', async () => {
    const { server, client } = setup();
    server.overrides.push(['/versions/', () => empty(500)]);
    await client.assignments(5).refresh();
    expect(server.requests).toContain('/d2l/api/le/1.101/5/dropbox/folders/');
  });
});

describe('course names', () => {
  function latest(client: ReturnType<typeof setup>['client']) {
    let names: Record<number, string> = {};
    client.names.subscribe((value) => (names = value));
    return () => names;
  }

  it('keeps names across restarts, trims them, and resets on an empty one', async () => {
    const first = setup();
    await first.client.names.rename(1, '  Calc 2 ');
    await first.client.names.rename(2, 'Stats');
    await first.client.names.rename(2, '   ');
    const later = setup(first.storage);
    const names = latest(later.client);
    await later.client.names.rename(3, 'New');
    expect(names()).toEqual({ 1: 'Calc 2', 3: 'New' });
  });

  it('clear() removes them too', async () => {
    const { client, storage } = setup();
    const names = latest(client);
    await client.names.rename(1, 'Calc 2');
    await client.clear();
    expect(names()).toEqual({});
    expect(storage.entries.size).toBe(0);
  });
});
