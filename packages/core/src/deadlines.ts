import type { Assignment, Course } from './types.ts';

export interface Deadline {
  course: Course;
  assignment: Assignment;
  dueDate: number;
}

export interface DeadlineGroup {
  label: 'Today' | 'Tomorrow' | 'Next 7 days' | 'Later';
  deadlines: Deadline[];
}

export function upcomingDeadlines(
  entries: { course: Course; assignments: Assignment[] }[],
  now: number,
): Deadline[] {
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
export function groupDeadlines(deadlines: Deadline[], now: number): DeadlineGroup[] {
  const midnight = (daysAhead: number) => {
    const day = new Date(now);
    // Date arithmetic rather than +24h, so daylight-saving changes don't shift the boundary.
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + daysAhead).getTime();
  };
  const [tomorrow, dayAfter, nextWeek] = [midnight(1), midnight(2), midnight(8)];

  const groups: DeadlineGroup[] = [
    { label: 'Today', deadlines: deadlines.filter((d) => d.dueDate < tomorrow) },
    { label: 'Tomorrow', deadlines: deadlines.filter((d) => d.dueDate >= tomorrow && d.dueDate < dayAfter) },
    { label: 'Next 7 days', deadlines: deadlines.filter((d) => d.dueDate >= dayAfter && d.dueDate < nextWeek) },
    { label: 'Later', deadlines: deadlines.filter((d) => d.dueDate >= nextWeek) },
  ];
  return groups.filter((group) => group.deadlines.length > 0);
}
