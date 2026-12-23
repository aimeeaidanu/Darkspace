import { describe, expect, it } from 'vitest';
import { COURSE, enrollment } from '../fixtures/index.ts';
import { createApi, DEFAULT_VERSIONS, pickVersion } from '../src/index.ts';
import { empty, fakeServer, forbidden, json, NOW, type FakeServer } from './helpers.ts';

function setup(configure: (server: FakeServer) => void = () => {}) {
  const server = fakeServer();
  configure(server);
  const api = createApi({ get: server.get, now: () => NOW, resolveVersions: async () => DEFAULT_VERSIONS });
  return { server, api };
}

/** Serves enrollments in pages keyed by bookmark ("" is the first page). */
function paged(server: FakeServer, pages: Record<string, { ids: number[]; next: string | null } | 'fail' | 'signed-out'>) {
  const original = server.get;
  server.get = async (path) => {
    if (!path.includes('/enrollments/')) return original(path);
    server.requests.push(path);
    const bookmark = decodeURIComponent(/bookmark=([^&]*)/.exec(path)?.[1] ?? '');
    const page = pages[bookmark];
    if (page === 'signed-out') return forbidden;
    if (!page || page === 'fail') return empty(500);
    return json({
      PagingInfo: { Bookmark: page.next ?? 'ignored', HasMoreItems: page.next !== null },
      Items: page.ids.map((id) => enrollment(id, `Course ${id}`, `wl.202710.X.${id}`)),
    });
  };
}

describe('enrollments', () => {
  it('asks for course offerings and drops other org units even if the filter is ignored', async () => {
    const { server, api } = setup();
    const { courses, incomplete } = await api.courses();
    expect(server.requests).toEqual(['/d2l/api/lp/1.65/enrollments/myenrollments/?orgUnitTypeId=3']);
    expect(courses.map((c) => c.id)).not.toContain(1);
    expect(courses).toHaveLength(8);
    expect(incomplete).toBe(false);
  });

  it('follows bookmarks, encodes them, keeps the filter and removes duplicates', async () => {
    const { server, api } = setup((s) =>
      paged(s, { '': { ids: [1, 2], next: 'a/b+c&d' }, 'a/b+c&d': { ids: [2, 3], next: '30' }, '30': { ids: [4], next: null } }),
    );
    const { courses, incomplete } = await api.courses();
    expect(courses.map((c) => c.id)).toEqual([1, 2, 3, 4]);
    expect(incomplete).toBe(false);
    expect(server.requests[1]).toBe('/d2l/api/lp/1.65/enrollments/myenrollments/?orgUnitTypeId=3&bookmark=a%2Fb%2Bc%26d');
  });

  it('keeps earlier pages when a later one fails, and says the list is incomplete', async () => {
    const { api } = setup((s) => paged(s, { '': { ids: [1], next: '2' }, '2': 'fail' }));
    expect(await api.courses()).toMatchObject({ courses: [{ id: 1 }], incomplete: true });
  });

  it('stops if the server repeats a bookmark', async () => {
    const { server, api } = setup((s) => paged(s, { '': { ids: [1], next: '2' }, '2': { ids: [2], next: '2' } }));
    expect((await api.courses()).incomplete).toBe(true);
    expect(server.requests).toHaveLength(2);
  });

  it('treats a 403 as signed out, on any page', async () => {
    const first = setup((s) => (s.signedIn = false));
    await expect(first.api.courses()).rejects.toMatchObject({ kind: 'signed-out' });
    const later = setup((s) => paged(s, { '': { ids: [1], next: '2' }, '2': 'signed-out' }));
    await expect(later.api.courses()).rejects.toMatchObject({ kind: 'signed-out' });
  });

  it('rejects a response with the wrong shape', async () => {
    const { api } = setup((s) => s.overrides.push(['/enrollments/', () => json({ Items: 'nope' })]));
    await expect(api.courses()).rejects.toMatchObject({ kind: 'bad-response' });
  });
});

describe('course endpoints', () => {
  it('parses grades, including text items without points', async () => {
    const { api } = setup();
    const grades = await api.grades(COURSE.robotics);
    expect(grades[0]).toMatchObject({ name: 'Homework', kind: 'category', displayed: '78.3 %' });
    expect(grades[1]).toEqual({
      id: expect.any(String),
      name: 'Homework 1: Name your robot',
      kind: 'numeric',
      points: 19,
      maxPoints: 20,
      weighted: 1.9,
      maxWeighted: 2,
      displayed: '95 %',
    });
    expect(grades[3]).toMatchObject({ points: null, displayed: null });
    expect(grades[4]).toMatchObject({ kind: 'text', points: null, maxPoints: null, displayed: 'Complete' });
  });

  it('hides hidden, unpublished and future items', async () => {
    const { api } = setup();
    expect((await api.assignments(COURSE.robotics)).map((a) => a.id)).toEqual([501, 502, 503, 505]);
    expect((await api.announcements(COURSE.robotics)).map((a) => a.id)).toEqual([602, 601]);
    const content = await api.content(COURSE.robotics);
    expect(content.map((m) => m.title)).toEqual(['Start here', 'Unit 1: Motion']);
    expect(content[1]!.modules[0]!.topics.map((t) => t.id)).toEqual([704, 706]);
  });

  it('skips malformed entries instead of failing the list', async () => {
    const { api } = setup((s) =>
      s.overrides.push(['dropbox', () => json([null, 'x', { Name: 'no id' }, { Id: '7', DueDate: 'garbage' }])]),
    );
    expect(await api.assignments(1)).toEqual([
      { id: 7, name: 'Untitled assignment', dueDate: null, opensAt: null, closesAt: null },
    ]);
  });

  it('reads grade categories, or null when they are not shared', async () => {
    const { api } = setup();
    expect((await api.gradeCategories(COURSE.robotics))?.map((c) => [c.name, c.itemIds.length])).toEqual([
      ['Homework', 3],
      ['Participation', 1],
    ]);
    expect(await api.gradeCategories(COURSE.merged)).toBeNull();
  });

  it.each([forbidden, empty(404)])('returns no final grade when it is not released (%j)', async (response) => {
    const { api } = setup((s) => s.overrides.push(['grades/final', () => response]));
    expect(await api.finalGrade(COURSE.robotics)).toBeNull();
  });

  it('returns no final grade when the response has no value in it', async () => {
    const { api } = setup((s) =>
      s.overrides.push(['grades/final', () => json({ DisplayedGrade: '', PointsNumerator: null, PointsDenominator: 100 })]),
    );
    expect(await api.finalGrade(COURSE.robotics)).toBeNull();
  });
});

describe('telling an expired session from a missing tool', () => {
  it('reports the original failure while the session is good, probing once', async () => {
    const { server, api } = setup((s) => s.overrides.push(['/le/', () => forbidden]));
    const results = await Promise.allSettled([api.grades(1), api.content(1), api.assignments(2)]);
    expect(results.map((r) => (r as PromiseRejectedResult).reason.kind)).toEqual(['forbidden', 'forbidden', 'forbidden']);
    expect(server.requests.filter((path) => path.includes('/enrollments/'))).toHaveLength(1);
  });

  it('reports signed-out for a 404 or an unreleased final grade once the session is gone', async () => {
    const { api } = setup((s) => (s.signedIn = false));
    await expect(api.announcements(1)).rejects.toMatchObject({ kind: 'signed-out' });
    await expect(api.finalGrade(1)).rejects.toMatchObject({ kind: 'signed-out' });
  });

  it('keeps the original failure if the session check itself breaks', async () => {
    const { api } = setup((s) => s.overrides.push(['/enrollments/', () => empty(500)]));
    await expect(api.grades(COURSE.ocean)).rejects.toMatchObject({ kind: 'not-found' });
  });
});

describe('versions', () => {
  it('keeps the known version while supported, then moves to the latest', () => {
    expect(pickVersion('1.65', { latest: '1.70', supported: ['1.65', '1.70'] })).toBe('1.65');
    expect(pickVersion('1.65', { latest: '1.90', supported: ['1.80', '1.90'] })).toBe('1.90');
    expect(pickVersion('1.65', undefined)).toBe('1.65');
    expect(pickVersion('1.65', { latest: '../evil', supported: [] })).toBe('1.65');
  });
});
