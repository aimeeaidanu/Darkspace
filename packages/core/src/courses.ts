import type { Course, Term } from './types.ts';

const WEST_LAFAYETTE_CODE = /^wl\.(\d{4})(\d{2})\./i;

/**
 * Purdue numbers terms by the academic year's *ending* year: 202710 is Fall 2026,
 * 202720 is Spring 2027 and 202730 is Summer 2027.
 */
export function termFromCode(code: string): Term | null {
  const match = WEST_LAFAYETTE_CODE.exec(code);
  if (!match) return null;
  const year = Number(match[1]);
  const part = match[2]!;
  const termCode = `${match[1]}${part}`;
  const label =
    part === '10' ? `Fall ${year - 1}` : part === '20' ? `Spring ${year}` : part === '30' ? `Summer ${year}` : `Term ${termCode}`;
  return { code: termCode, label };
}

function hasEnded(course: Course, now: number): boolean {
  return course.endDate !== null && course.endDate < now;
}

/**
 * Courses you can open come before ones that haven't started. Enrollments that are not
 * "wl.YYYYTT." courses (training, orgs) are in neither list.
 */
export function currentCourses(courses: Course[], now: number): Course[] {
  return courses
    .filter((course) => course.term !== null && !hasEnded(course, now))
    .sort((a, b) => Number(b.canAccess) - Number(a.canAccess) || byTermThenName(a, b));
}

export function pastCourses(courses: Course[], now: number): Course[] {
  return courses.filter((course) => course.term !== null && hasEnded(course, now)).sort(byTermThenName);
}

/** Newest term first, then by name. */
function byTermThenName(a: Course, b: Course): number {
  return (b.term?.code ?? '').localeCompare(a.term?.code ?? '') || shortName(a).localeCompare(shortName(b));
}

/** Groups an already sorted list, keeping its order. */
export function groupByTerm(courses: Course[]): { label: string; courses: Course[] }[] {
  const groups = new Map<string, Course[]>();
  for (const course of courses) {
    const label = course.term?.label ?? 'Other';
    const group = groups.get(label);
    if (group) group.push(course);
    else groups.set(label, [course]);
  }
  return [...groups].map(([label, group]) => ({ label, courses: group }));
}

/** Drops a leading "Fall 2026 - " when the term is already shown elsewhere. */
export function shortName(course: Course): string {
  return trimSeparators(course.name.replace(/^(Fall|Spring|Summer)\s+\d{4}\s+(?=\S)/i, '')) || course.name;
}

export interface CourseLabel {
  /** One short name that tells this course apart from the others. */
  short: string;
  /** e.g. "PUZL 10100", or the full name if there is no course number in it. */
  code: string;
  /** Whatever else the name says, e.g. "001 LEC". */
  detail: string;
  /** The reader's own name for it. */
  nickname: string | null;
}

export function courseLabels(courses: Course[], names: Record<number, string>): Map<number, CourseLabel> {
  const parts = courses.map((course) => {
    const name = shortName(course);
    const match = /\b([A-Z]{2,5})\s?(\d{5})\b/.exec(name);
    if (!match) return { course, code: name, detail: '' };
    const rest = name.slice(0, match.index) + ' ' + name.slice(match.index + match[0].length);
    return { course, code: `${match[1]} ${match[2]}`, detail: trimSeparators(rest) };
  });

  return new Map(
    parts.map(({ course, code, detail }) => {
      const nickname = names[course.id] ?? null;
      // A lecture and its lab share a code, so those need the detail too.
      const shared = parts.some((other) => other.course.id !== course.id && other.code === code);
      return [course.id, { short: nickname ?? (shared && detail ? `${code} ${detail}` : code), code, detail, nickname }];
    }),
  );
}

function trimSeparators(text: string): string {
  return text.replace(/^[\s\-–:]+|[\s\-–:]+$/g, '').replace(/\s+/g, ' ');
}
