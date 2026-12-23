import type { Assignment, Timestamp } from '@darkspace/core';
import type { GradescopeAssignment } from './types.ts';

/** One line in a list of work: from Brightspace, from Gradescope, or the same thing in both. */
export interface WorkItem {
  key: string;
  name: string;
  /** The next date still ahead. Once all have passed, the last one. */
  dueDate: Timestamp;
  brightspace: Assignment | null;
  gradescope: GradescopeAssignment | null;
}

export function normalizeName(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Lists a course's work from both places. Only call this with both lists filled for courses
 * the reader has linked. Two entries become one when their names match and nothing else in
 * either list has that name.
 */
export function mergeWork(brightspace: Assignment[], gradescope: GradescopeAssignment[], now: number): WorkItem[] {
  const [ours, theirs] = [byUniqueName(brightspace), byUniqueName(gradescope)];
  const merged = new Set<GradescopeAssignment>();

  const items = brightspace.map((assignment): WorkItem => {
    const name = normalizeName(assignment.name);
    const match = (ours.get(name) && theirs.get(name)) || null;
    if (match) merged.add(match);
    return {
      key: `brightspace:${assignment.id}`,
      name: assignment.name,
      dueDate: nextDate([assignment.dueDate, match?.dueDate ?? null], now),
      brightspace: assignment,
      gradescope: match,
    };
  });
  gradescope.forEach((assignment, index) => {
    if (merged.has(assignment)) return;
    const { name, dueDate } = assignment;
    items.push({ key: `gradescope:${index}`, name, dueDate, brightspace: null, gradescope: assignment });
  });
  return items;
}

/** Null marks a name that several entries share. */
function byUniqueName<T extends { name: string }>(entries: T[]): Map<string, T | null> {
  const found = new Map<string, T | null>();
  for (const entry of entries) {
    const name = normalizeName(entry.name);
    if (name) found.set(name, found.has(name) ? null : entry);
  }
  return found;
}

function nextDate(dates: Timestamp[], now: number): Timestamp {
  const known = dates.filter((date) => date !== null).sort((a, b) => a - b);
  return known.find((date) => date >= now) ?? known.at(-1) ?? null;
}
