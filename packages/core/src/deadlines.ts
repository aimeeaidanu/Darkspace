import type { Timestamp } from './types.ts';

export interface Deadline<C, A> {
  course: C;
  assignment: A;
  dueDate: number;
}

export interface DeadlineGroup<D> {
  label: 'Today' | 'Tomorrow' | 'Next 7 days' | 'Later';
  deadlines: D[];
}

export function upcomingDeadlines<C, A extends { name: string; dueDate: Timestamp }>(
  entries: { course: C; assignments: A[] }[],
  now: number,
): Deadline<C, A>[] {
  return entries
    .flatMap(({ course, assignments }) =>
      assignments.flatMap((assignment) =>
        assignment.dueDate !== null && assignment.dueDate >= now
          ? [{ course, assignment, dueDate: assignment.dueDate }]
          : [],
      ),
    )
    .sort((a, b) => a.dueDate - b.dueDate || a.assignment.name.localeCompare(b.assignment.name));
}

/** Splits on the reader's local midnights. Empty groups are left out. */
export function groupDeadlines<D extends { dueDate: number }>(deadlines: D[], now: number): DeadlineGroup<D>[] {
  const midnight = (daysAhead: number) => {
    const day = new Date(now);
    // Date arithmetic rather than +24h, so daylight-saving changes don't shift the boundary.
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + daysAhead).getTime();
  };
  const [tomorrow, dayAfter, nextWeek] = [midnight(1), midnight(2), midnight(8)];

  const groups: DeadlineGroup<D>[] = [
    { label: 'Today', deadlines: deadlines.filter((d) => d.dueDate < tomorrow) },
    { label: 'Tomorrow', deadlines: deadlines.filter((d) => d.dueDate >= tomorrow && d.dueDate < dayAfter) },
    { label: 'Next 7 days', deadlines: deadlines.filter((d) => d.dueDate >= dayAfter && d.dueDate < nextWeek) },
    { label: 'Later', deadlines: deadlines.filter((d) => d.dueDate >= nextWeek) },
  ];
  return groups.filter((group) => group.deadlines.length > 0);
}
