import { describe, expect, it } from 'vitest';
import { accountPage, coursePage, gradescopeDate, GRADESCOPE_COURSE } from '../fixtures/index.ts';
import { getPage, isGradescopePath } from '../src/pages.ts';
import { parseAccount, parseCourse } from '../src/parse.ts';

const page = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const DUE = Date.UTC(2026, 9, 24, 3, 59, 0);
const ID = GRADESCOPE_COURSE.robotics;
const read = (html: string) => parseCourse(page(html), ID);
const layoutError = expect.objectContaining({ kind: 'bad-response' });

describe('account page', () => {
  it('lists only the latest term', () => {
    expect(parseAccount(page(accountPage()))).toEqual([
      { id: '70001', name: 'ROBO 101', detail: 'Pretend Robotics' },
      { id: '70002', name: 'CHESS 200', detail: 'Imaginary Openings' },
    ]);
  });

  it.each([
    ['no term', '<p>Hello</p>'],
    ['a term without courses', '<div class="courseList--coursesForTerm"></div>'],
    ['a renamed course name', accountPage().replaceAll('courseBox--shortname', 'x')],
    ['renamed courses', accountPage().replaceAll('class="courseBox "', 'class="x"')],
  ])('fails on %s rather than listing nothing', (_, html) => {
    expect(() => parseAccount(page(html))).toThrow(layoutError);
  });
});

describe('course page', () => {
  it('reads names, status, scores, dates and links', () => {
    const rows = read(
      coursePage([
        { name: 'Essay &amp; sketch', status: '9.5 / 10.0', due: DUE },
        { name: 'Open one', status: 'No Submission', due: DUE, link: 'button' },
        { name: 'Closed one', status: 'No Submission', due: DUE, link: 'none' },
      ]),
    );
    expect(rows).toEqual([
      {
        key: '0',
        name: 'Essay & sketch',
        status: '9.5 / 10.0',
        dueDate: DUE,
        url: 'https://www.gradescope.com/courses/70001/assignments/80001/submissions/85001',
      },
      expect.objectContaining({ name: 'Open one', url: 'https://www.gradescope.com/courses/70001/assignments/80002' }),
      expect.objectContaining({ name: 'Closed one', dueDate: DUE, url: 'https://www.gradescope.com/courses/70001' }),
    ]);
  });

  it('follows the UTC offset on each date', () => {
    const html = coursePage([{ name: 'A', status: 'Submitted', due: DUE }]);
    const summer = html.replaceAll(gradescopeDate(DUE), '2026-10-23 23:59:00 -0400');
    const winter = html.replaceAll(gradescopeDate(DUE), '2026-11-23 23:59:00 -0500');
    expect(read(summer)[0]!.dueDate).toBe(Date.UTC(2026, 9, 24, 3, 59));
    expect(read(winter)[0]!.dueDate).toBe(Date.UTC(2026, 10, 24, 4, 59));
  });

  it('uses the regular due date when there is also a late one', () => {
    expect(read(coursePage([{ name: 'A', status: 'Submitted', due: DUE, lateDue: DUE + 9e7 }]))[0]!.dueDate).toBe(DUE);
  });

  it('allows an assignment without a due date, and an empty table', () => {
    expect(read(coursePage([{ name: 'Exam', status: '45.0 / 50.0', due: null }]))[0]!.dueDate).toBeNull();
    expect(read(coursePage([]))).toEqual([]);
  });

  it('falls back to the hidden column if the chart is gone', () => {
    const html = coursePage([{ name: 'A', status: 'Submitted', due: DUE }]).replace(/<time[\s\S]*?<\/time>/g, '');
    expect(read(html)[0]!.dueDate).toBe(DUE);
  });

  const good = coursePage([{ name: 'A', status: 'Submitted', due: DUE }]);
  it.each([
    ['no table', '<p>Hello</p>'],
    ['a renamed table', good.replace('assignments-student-table', 'other-table')],
    ['no due column', good.replace(/due/gi, 'x')],
    ['an unreadable date', good.replaceAll(gradescopeDate(DUE), 'October 23')],
    ['a renamed date', good.replaceAll('submissionTimeChart--dueDate', 'x').replace(/<td class="hidden-column">.*?<\/td>/g, '')],
    ['a renamed status', good.replaceAll('submissionStatus', 'x')],
    ['a missing name', good.replace(/<a [\s\S]*?<\/a>/, '')],
  ])('fails on %s rather than hiding work', (_, html) => {
    expect(() => read(html)).toThrow(layoutError);
  });

  it('never links anywhere else', () => {
    const html = good.replace(/href="[^"]*"/, 'href="https://evil.example/courses/1/assignments/2"');
    expect(read(html)[0]!.url).toBe('https://www.gradescope.com/courses/70001');
  });
});

describe('getPage', () => {
  it.each(['/account', '/courses/123'])('allows %s', (path) => expect(isGradescopePath(path)).toBe(true));
  it.each(['/', '/login', '/account/edit', '/courses', '/courses/1/assignments/2', '/courses/1?x', '/courses/../logout', '//evil.example', '/courses/1\n'])(
    'refuses %j without asking',
    async (path) => {
      expect(isGradescopePath(path)).toBe(false);
      await expect(getPage(() => Promise.reject(new Error('asked')), path)).rejects.toThrow('Refusing');
    },
  );

  it.each([
    [401, '{"notice":"You must be logged in to access this page."}', 'signed-out'],
    [302, '', 'signed-out'],
    [200, '<form action="/login"></form>', 'signed-out'],
    [403, '', 'forbidden'],
    [404, '', 'not-found'],
    [503, '', 'server'],
  ])('reads HTTP %i %s as %s', async (status, body, kind) => {
    await expect(getPage(async () => ({ status, body }), '/account')).rejects.toMatchObject({ kind });
  });
});
