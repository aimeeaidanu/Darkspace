import {
  EMPTY_PLAN,
  enteredScore,
  forecast,
  gradeKey,
  groupGrades,
  neededScore,
  outlineGrades,
  sectionScore,
  tally,
  type AddedItem,
  type Course,
  type GradeItem,
  type Plan,
  type Section,
  type Slot,
} from '@darkspace/core';
import { fromStore } from 'svelte/store';
import { useApp } from './context.ts';
import { formatNeeded, formatNumber } from './format.ts';
import { useResource } from './useResource.svelte.ts';

export type WhatIf = ReturnType<typeof useWhatIf>;

/** One course's grades with the reader's own numbers in them. Brightspace's are the starting point. */
export function useWhatIf(course: () => Course) {
  const { client } = useApp();
  const grades = useResource(() => client.grades(course().id));
  const categories = useResource(() => client.gradeCategories(course().id));
  const plans = fromStore(client.plans);

  const saved = $derived(plans.current[course().id]);
  const plan = $derived(saved ?? EMPTY_PLAN);
  const outline = $derived(outlineGrades(groupGrades(grades.current.data ?? [], categories.current.data ?? null)));
  const sections = $derived(new Map(outline.sections.map((section) => [section.key, section])));
  const slots = $derived(new Map(outline.sections.flatMap((section) => section.slots).map((slot) => [slot.key, slot])));
  const sums = $derived(tally(outline, plan));
  const result = $derived(forecast(sums));
  let failed = $state(false);

  function change(next: Partial<Plan> | null) {
    failed = false;
    client.plans.set(course().id, next ? { ...plan, ...next } : undefined).catch(() => (failed = true));
  }

  return {
    get plan() {
      return plan;
    },
    get outline() {
      return outline;
    },
    get sums() {
      return sums;
    },
    get result() {
      return result;
    },
    /** Whether there is anything to start over from. */
    get changed() {
      return saved !== undefined;
    },
    /** Whether the last change couldn't be saved. */
    get failed() {
      return failed;
    },
    /** How far the weights are from 100. 0 when they aren't percentages. */
    get gap() {
      return sums.percentages && sums.total > 0 ? Math.round((100 - sums.total) * 100) / 100 : 0;
    },
    /** What a row of the grade book stands for, if it has a weight of its own. */
    section: (item: GradeItem | null) => (item ? (sections.get(gradeKey(item)) ?? null) : null),
    slot: (item: GradeItem | null) => (item ? (slots.get(gradeKey(item)) ?? null) : null),
    entered: (target: Slot | Section) => enteredScore(plan, target),
    scoreOf: (section: Section) => sectionScore(section, plan),
    needed: (target: number) => neededScore(sums, target),
    /** What everything open takes to reach a goal, in a few characters. Null when nothing is open. */
    hint(goal = plan.target): string | null {
      const needed = goal === null ? null : neededScore(sums, goal);
      if (needed === null) return null;
      return needed <= 1e-6 ? 'any' : `≥ ${formatNeeded(needed)}`;
    },

    setTarget: (target: number | null) => change({ target }),
    setWeight(section: Section, weight: number | null) {
      const { [section.key]: _, ...weights } = plan.weights;
      change({ weights: weight === null ? weights : { ...weights, [section.key]: weight } });
    },
    setScore({ key, score }: Slot | Section, value: number | null) {
      const { [key]: _, ...scores } = plan.scores;
      change({ scores: value === null ? scores : { ...scores, [key]: { value, was: score } } });
    },
    add() {
      const missing = Math.max(0, this.gap);
      change({ added: [...plan.added, { name: '', weight: missing || null, score: null }] });
    },
    edit: (index: number, next: Partial<AddedItem>) =>
      change({ added: plan.added.map((item, position) => (position === index ? { ...item, ...next } : item)) }),
    remove: (index: number) => change({ added: plan.added.filter((_, position) => position !== index) }),
    startOver: () => change(null),
  };
}

/** A weight as a field's starting text. */
export const weightText = (weight: number | null) => (weight === null ? '?' : formatNumber(weight));
