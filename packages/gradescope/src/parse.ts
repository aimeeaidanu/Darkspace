import { ApiError, type Timestamp } from '@darkspace/core';
import { coursePath, GRADESCOPE_ORIGIN } from './pages.ts';
import type { GradescopeAssignment, GradescopeCourse } from './types.ts';

/*
 * Reads Gradescope's pages. There is no API behind this, so the markup can change at any
 * time. Anything that isn't where it should be throws: a missed deadline must never look
 * like there was none.
 */

function changedLayout(): ApiError {
  return new ApiError('bad-response');
}

/** The separate pieces of text inside an element. */
function texts(element: Element): string[] {
  const walker = element.ownerDocument.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */);
  const found: string[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent!.replace(/\s+/g, ' ').trim();
    if (text) found.push(text);
  }
  return found;
}

/** Courses of the latest term, which the account page lists first. */
export function parseAccount(page: Document): GradescopeCourse[] {
  const term = page.querySelector('.courseList--coursesForTerm');
  const courses = new Map<string, GradescopeCourse>();
  for (const box of term?.querySelectorAll('a.courseBox[href^="/courses/"]') ?? []) {
    const id = /^\/courses\/(\d+)\/?$/.exec(box.getAttribute('href')!)?.[1];
    const text = (selector: string) => {
      const element = box.querySelector(selector);
      return element ? texts(element).join(' ') : '';
    };
    const name = text('.courseBox--shortname');
    if (!id || !name) throw changedLayout();
    courses.set(id, { id, name, detail: text('.courseBox--name') });
  }
  if (courses.size === 0) throw changedLayout();
  return [...courses.values()];
}

export function parseCourse(page: Document, courseId: string): GradescopeAssignment[] {
  const table = page.querySelector('#assignments-student-table');
  const headings = [...(table?.querySelectorAll('thead th') ?? [])].map((heading) => texts(heading).join(' '));
  if (!table?.querySelector('tbody') || !headings.some((heading) => /\bdue\b/i.test(heading))) throw changedLayout();
  const dueColumn = headings.indexOf('Due Date');

  return [...table.querySelectorAll('tbody tr')].map((row, index) => {
    const title = row.querySelector('th');
    const name = title ? texts(title).join(' ') : '';
    const statusCell = row.querySelector('.submissionStatus');
    const status = statusCell ? texts(statusCell).join(' ') : '';
    if (!name || !status) throw changedLayout();
    return {
      key: String(index),
      name,
      status,
      dueDate: dueDate(row, dueColumn),
      url: GRADESCOPE_ORIGIN + assignmentPath(title!, courseId),
    };
  });
}

/** Closed assignments without a submission have neither a link nor an id. */
function assignmentPath(title: Element, courseId: string): string {
  const href = title.querySelector('a')?.getAttribute('href') ?? '';
  if (/^\/courses\/\d+\/assignments\/\d+(\/submissions\/\d+)?$/.test(href)) return href;
  const id = title.querySelector('[data-assignment-id]')?.getAttribute('data-assignment-id') ?? '';
  return /^\d+$/.test(id) ? `${coursePath(courseId)}/assignments/${id}` : coursePath(courseId);
}

function dueDate(row: Element, dueColumn: number): Timestamp {
  // Skips a second, late due date, so the regular one is what counts.
  const element = [...row.querySelectorAll('time.submissionTimeChart--dueDate')].find(
    (time) => !/^late/i.test(time.getAttribute('aria-label') ?? ''),
  );
  // The same date is repeated as text in a hidden column.
  const text = element?.getAttribute('datetime') ?? row.children[dueColumn]?.textContent ?? '';
  if (element || /\d/.test(text)) return parseDate(text);
  // Some assignments have no due date, but then no unfamiliar date should be there either.
  if (row.querySelector('time:not(.submissionTimeChart--releaseDate)')) throw changedLayout();
  return null;
}

/** "2026-10-23 23:59:00 -0400". Browsers disagree on whether Date.parse accepts that. */
function parseDate(text: string): number {
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2}):?(\d{2})$/.exec(text.trim());
  const time = match ? Date.parse(`${match[1]}T${match[2]}${match[3]}:${match[4]}`) : NaN;
  if (Number.isNaN(time)) throw changedLayout();
  return time;
}
