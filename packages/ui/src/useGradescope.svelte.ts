import type { ApiError, Snapshot } from '@darkspace/core';
import type { GradescopeAssignment, GradescopeCourse } from '@darkspace/gradescope';
import { untrack } from 'svelte';
import { fromStore } from 'svelte/store';
import { useApp } from './context.ts';

export interface GradescopeEntry {
  course: GradescopeCourse;
  /** The Brightspace course it's linked to. */
  link: number | null;
  store: { readonly current: Snapshot<GradescopeAssignment[]> };
}

export interface GradescopeView {
  readonly connected: boolean;
  /** The courses asked for. */
  readonly entries: GradescopeEntry[];
  /** Whether anything is linked to this Brightspace course, loaded or not. */
  hasLink(courseId: number): boolean;
  /** Everything that failed to load. No course means the course list itself. */
  readonly problems: { course: GradescopeCourse | null; error: ApiError; savedAt: number | null }[];
  readonly waiting: boolean;
  /** True when something is missing, still loading or possibly out of date. */
  readonly incomplete: boolean;
}

/** Follows Gradescope's courses while the component is on screen. Does nothing unless connected. */
export function useGradescope(options: { linkedTo?: () => number } = {}): GradescopeView {
  const { gradescope } = useApp();
  const state = fromStore(gradescope.state);
  const connected = $derived(state.current.connected);
  const list = $derived(connected ? fromStore(gradescope.courses()) : null);
  const courses = $derived(list?.current.data);
  const entries = $derived(
    (courses ?? [])
      .map((course) => ({ course, link: state.current.links[course.id] ?? null }))
      .filter(({ link }) => !options.linkedTo || link === options.linkedTo())
      .map((entry) => ({ ...entry, store: fromStore(gradescope.assignments(entry.course.id)) })),
  );

  $effect(() => {
    if (connected) untrack(() => void gradescope.courses().refresh());
  });
  $effect(() => {
    const resources = entries.map(({ course }) => gradescope.assignments(course.id));
    untrack(() => resources.forEach((resource) => void resource.refresh()));
  });

  const hasLink = (courseId: number) => Object.values(state.current.links).includes(courseId);
  // A course page only cares about the list if a linked course could be missing from it.
  const relevant = $derived(!options.linkedTo || hasLink(options.linkedTo()));
  const problems = $derived([
    ...(relevant && list?.current.error ? [{ course: null, error: list.current.error, savedAt: list.current.savedAt }] : []),
    ...entries.flatMap(({ course, store: { current } }) =>
      current.error ? [{ course, error: current.error, savedAt: current.savedAt }] : [],
    ),
  ]);
  const waiting = $derived(
    (relevant && list !== null && !list.current.data && !list.current.error) ||
      entries.some(({ store: { current } }) => !current.data && !current.error),
  );

  return {
    get connected() {
      return connected;
    },
    get entries() {
      return entries;
    },
    hasLink,
    get problems() {
      return problems;
    },
    get waiting() {
      return waiting;
    },
    get incomplete() {
      return waiting || problems.length > 0;
    },
  };
}
