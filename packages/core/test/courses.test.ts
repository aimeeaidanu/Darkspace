import { describe, expect, it } from 'vitest';
import {
  countTopics,
  courseLabels,
  currentCourses,
  groupByTerm,
  groupDeadlines,
  pastCourses,
  shortName,
  termFromCode,
  upcomingDeadlines,
  type Assignment,
  type Course,
} from '../src/index.ts';
import { NOW } from './helpers.ts';

const DAY = 24 * 60 * 60 * 1000;

function course(id: number, code: string, endDate: number | null = null): Course {
  return { id, name: `Course ${id}`, code, term: termFromCode(code), startDate: null, endDate, canAccess: true };
}

describe('termFromCode', () => {
  it.each([
    ['wl.202710.MA.1', 'Fall 2026'],
    ['wl.202720.MA.1', 'Spring 2027'],
    ['wl.202730.MA.1', 'Summer 2027'],
    ['WL.202710.MA.1', 'Fall 2026'],
    ['wl.202715.MA.1', 'Term 202715'],
  ])('%s is %s', (code, label) => expect(termFromCode(code)?.label).toBe(label));

  it.each(['', 'training.1', 'wl.2027.MA', 'wl.2027100.MA', 'pnw.202710.MA', 'x.wl.202710.MA'])('rejects %j', (code) =>
    expect(termFromCode(code)).toBeNull(),
  );
});

describe('course filters', () => {
  const courses = [
    course(1, 'wl.202620.A', NOW - 1),
    course(2, 'wl.202710.B', NOW),
    course(3, 'wl.202710.C', null),
    course(4, 'training.D', null),
    course(5, 'wl.202720.E', NOW + DAY),
    course(6, 'training.F', NOW - DAY),
  ];

  it('current = right code and not ended; newest term first', () =>
    expect(currentCourses(courses, NOW).map((c) => c.id)).toEqual([5, 2, 3]));
  it('ignores the dash Purdue puts before combined sections when sorting', () => {
    const named = (id: number, name: string) => ({ ...course(id, 'wl.202710.X'), name });
    const list = [named(1, 'Fall 2026 - PUZL 10100 - Merge'), named(2, 'Fall 2026 CHEF 20200')];
    expect(currentCourses(list, NOW).map((c) => c.id)).toEqual([2, 1]);
  });
  it('puts courses that are not open yet last', () => {
    const closed = { ...course(7, 'wl.202720.G'), canAccess: false };
    expect(currentCourses([closed, ...courses], NOW).map((c) => c.id)).toEqual([5, 2, 3, 7]);
  });
  it('past = right code and ended', () => expect(pastCourses(courses, NOW).map((c) => c.id)).toEqual([1]));
  it('groups by term', () =>
    expect(groupByTerm(currentCourses(courses, NOW)).map((g) => [g.label, g.courses.length])).toEqual([
      ['Spring 2027', 1],
      ['Fall 2026', 2],
    ]));
  it('shortens names only when something is left', () => {
    expect(shortName({ ...courses[0]!, name: 'Fall 2026 ROBO 10100' })).toBe('ROBO 10100');
    expect(shortName({ ...courses[0]!, name: 'Fall 2026' })).toBe('Fall 2026');
  });
});

describe('courseLabels', () => {
  const named = (id: number, name: string) => ({ ...course(id, 'wl.202710.X'), name });

  it.each([
    ['Fall 2026 - PUZL 10100 - Merge', 'PUZL 10100', 'Merge'],
    ['Fall 2026 PUZL 20200 - PWL - Merge', 'PUZL 20200', 'PWL - Merge'],
    ['Fall 2026 PUZL 25601-001 LEC', 'PUZL 25601', '001 LEC'],
    ['Pretend Orientation', 'Pretend Orientation', ''],
    ['Fall 2026 -', 'Fall 2026 -', ''],
  ])('splits %j', (name, code, detail) =>
    expect(courseLabels([named(1, name)], {}).get(1)).toEqual({ short: code, code, detail, nickname: null }),
  );

  it('prefers a nickname, and tells apart courses that share a code', () => {
    const labels = courseLabels([named(1, 'AB 10000-001 LEC'), named(2, 'AB 10000-002 LAB'), named(3, 'CD 10000')], { 3: 'Fun' });
    expect([...labels.values()].map((label) => label.short)).toEqual(['AB 10000 001 LEC', 'AB 10000 002 LAB', 'Fun']);
  });
});

describe('deadlines', () => {
  const assignment = (id: number, dueDate: number | null): Assignment => ({
    id,
    name: `A${id}`,
    dueDate,
    opensAt: null,
    closesAt: null,
  });

  it('merges courses in date order, without past or undated work', () => {
    const result = upcomingDeadlines(
      [
        { course: course(1, 'wl.202710.A'), assignments: [assignment(1, NOW + 5), assignment(2, NOW - 1), assignment(3, null)] },
        { course: course(2, 'wl.202710.B'), assignments: [assignment(4, NOW + 1)] },
      ],
      NOW,
    );
    expect(result.map((d) => [d.course.id, d.assignment.id])).toEqual([
      [2, 4],
      [1, 1],
    ]);
  });

  it('groups on local midnights, across a daylight-saving change', () => {
    // Clocks go back on 1 Nov 2026 in the US, so that day is 25 hours long.
    const now = new Date(2026, 9, 31, 20, 0).getTime();
    const due = (month: number, day: number, hour: number, minute = 0) =>
      assignment(day, new Date(2026, month, day, hour, minute).getTime());
    const list = upcomingDeadlines(
      [{ course: course(1, 'wl.202710.A'), assignments: [due(9, 31, 23, 59), due(10, 1, 23, 59), due(10, 2, 0), due(10, 8, 0)] }],
      now,
    );
    expect(groupDeadlines(list, now).map((g) => [g.label, g.deadlines.length])).toEqual([
      ['Today', 1],
      ['Tomorrow', 1],
      ['Next 7 days', 1],
      ['Later', 1],
    ]);
  });
});

it('counts topics through nested modules', () => {
  const topic = (unread: boolean) => ({ id: 1, title: '', url: null, kind: 'file' as const, unread });
  expect(
    countTopics({ title: '', topics: [topic(true)], modules: [{ title: '', topics: [topic(false), topic(true)], modules: [] }] }),
  ).toEqual({ total: 3, unread: 2 });
});
