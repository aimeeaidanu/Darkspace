import type { GradeBook, GradeGroup } from './gradebook.ts';
import type { GradeItem } from './types.ts';

/*
 * "What do I need on the final?" Scores and goals are percentages. Weights are relative to
 * each other, so both Brightspace's weights and plain points work. Percentages beyond 100 are extra credit.
 */

/** An item in a category. */
export interface Slot {
  key: string;
  name: string;
  /** How much of its category this is, relative to the other slots. */
  share: number;
  /** Null until graded. */
  score: number | null;
  maxPoints: number | null;
}

/** A category, or an item outside of any. */
export interface Section {
  key: string;
  name: string;
  /** Null when Brightspace doesn't say. */
  weight: number | null;
  /** Over what is graded so far. Null when nothing is. */
  score: number | null;
  maxPoints: number | null;
  /** The items that count in a category. Empty for one without items, and for an item on its own. */
  slots: Slot[];
}

export interface Outline {
  sections: Section[];
  /** False when Brightspace shares no weights, so points are used in their place. */
  weighted: boolean;
}

export interface AddedItem {
  name: string;
  weight: number | null;
  score: number | null;
}

/** What the reader entered for one course. */
export interface Plan {
  target: number | null;
  /** By section key. */
  weights: Record<string, number>;
  /** By slot or section key. A section's score stands for all of it. `was` is the grade it replaced: once Brightspace has a new one, the entry is out of date. */
  scores: Record<string, { value: number; was: number | null }>;
  added: AddedItem[];
}

export const EMPTY_PLAN: Plan = { target: 93, weights: {}, scores: {}, added: [] };

export function isPlan(value: unknown): value is Plan {
  const isObject = (part: unknown) => typeof part === 'object' && part !== null;
  if (!isObject(value)) return false;
  const { weights, scores, added } = value as Partial<Plan>;
  return isObject(weights) && isObject(scores) && Array.isArray(added) && added.every(isObject);
}

/** Which key of the outline belongs to a grade row, if it is in there. */
export const gradeKey = (item: GradeItem) => `${item.kind === 'category' ? 'category' : 'item'}:${item.id ?? item.name}`;

/** What counts towards the grade, as far as Brightspace's own numbers tell. */
export function outlineGrades(book: GradeBook): Outline {
  const all = book.groups.flatMap((group) => [group.category, ...group.items]);
  const weighted = all.some((item) => (item?.maxWeighted ?? 0) > 0);
  return { sections: book.groups.flatMap((group) => sectionsOf(group, weighted)), weighted };
}

function sectionsOf({ category, items }: GradeGroup, weighted: boolean): Section[] {
  const sizeOf = (item: GradeItem) => (weighted ? item.maxWeighted : item.maxPoints);
  const alone = (item: GradeItem, weight: number | null): Section => {
    const { key, name, score, maxPoints } = slotOf(item, 1);
    return { key, name, weight, score, maxPoints, slots: [] };
  };
  // A calculated item repeats others, unless it has a weight of its own.
  const repeats = (item: GradeItem) => item.kind === 'calculated' && !weighted;
  // Text can't be averaged.
  const scorable = items.filter((item) => item.kind !== 'text');
  if (!category) return scorable.map((item) => alone(item, repeats(item) ? 0 : sizeOf(item)));

  const counted = scorable.filter((item) => !repeats(item) && (sizeOf(item) ?? item.maxPoints ?? 0) > 0);
  const weight = sizeOf(category);
  if (counted.length === 0) return [alone(category, weight)];

  const sized = counted.every((item) => (sizeOf(item) ?? 0) > 0);
  const slots = counted.map((item) => slotOf(item, sized ? sizeOf(item)! : item.maxPoints || 1));
  const graded = slots.filter((slot) => slot.score !== null);
  const hasOpen = graded.length < slots.length;
  const size = sum(slots.map((slot) => slot.share));
  const gradedSize = sum(graded.map((slot) => slot.share));

  // Brightspace can leave ungraded items out of the category's row. Then they come on top of it.
  const onlyGraded = sized && weight !== null && weight > 0 && Math.abs(weight - gradedSize) < 0.01;
  // A weight of 0 is the instructor saying it doesn't count. 0 points only means nothing is graded yet.
  const known = weight || (weighted && weight === 0 ? 0 : sized ? size : null);
  // The category's own score knows about dropped grades and bonuses, but may count ungraded items as 0.
  const own = !hasOpen || onlyGraded ? scoreOf(category) : null;
  const average = sum(graded.map((slot) => slot.share * slot.score!)) / gradedSize;
  return [
    {
      key: gradeKey(category),
      name: category.name,
      weight: onlyGraded ? size : known,
      score: graded.length > 0 ? (own ?? average) : null,
      maxPoints: null,
      slots,
    },
  ];
}

function slotOf(item: GradeItem, share: number): Slot {
  const score = scoreOf(item);
  // A grade such as "B+" has no percentage to use, but the reader should see that it's there.
  const name = score === null && item.displayed ? `${item.name} (${item.displayed})` : item.name;
  return { key: gradeKey(item), name, share, score, maxPoints: item.maxPoints };
}

function scoreOf(item: GradeItem): number | null {
  // Some ungraded items come with 0 points and nothing to display.
  if (item.displayed === null && !item.points && !item.weighted) return null;
  const points = ratio(item.points, item.maxPoints);
  const weighted = ratio(item.weighted, item.maxWeighted);
  // An item's small weights are rounded more than its points. A category's points ignore its items' weights.
  const score = item.kind === 'category' ? (weighted ?? points) : (points ?? weighted);
  if (score !== null) return score;
  const shown = /^(\d+(?:\.\d+)?)\s*%$/.exec(item.displayed ?? '');
  return shown ? Number(shown[1]) : null;
}

const ratio = (got: number | null, max: number | null) => (got === null || !max ? null : (got / max) * 100);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** The reader's score for a slot or section, unless Brightspace's has changed since. */
export function enteredScore(plan: Plan, { key, score }: Pick<Slot, 'key' | 'score'>): number | null {
  const entry = plan.scores[key];
  return entry && entry.was === score ? entry.value : null;
}

/** A score with its share of the course. */
export interface Part {
  name: string;
  weight: number;
  score: number | null;
  maxPoints: number | null;
}

/** Everything that counts, with the reader's numbers in place of Brightspace's. */
export interface Tally {
  parts: Part[];
  /** All the weights together. */
  total: number;
  /** The weight that makes 100%. Below the total when there is extra credit. */
  outOf: number;
  /** Whether the weights are percentages of the course, and not points. */
  percentages: boolean;
}

const weightOf = (section: Section, plan: Plan) => plan.weights[section.key] ?? section.weight ?? 0;

/** A section as what is graded, in one part, and each item that isn't. */
function partsOf(section: Section, plan: Plan): Part[] {
  const weight = weightOf(section, plan);
  const { name, maxPoints, slots } = section;
  const entered = enteredScore(plan, section);
  if (entered !== null || slots.length === 0) return [{ name, weight, score: entered ?? section.score, maxPoints }];

  const size = sum(slots.map((slot) => slot.share));
  const graded = slots.filter((slot) => slot.score !== null);
  const gradedSize = sum(graded.map((slot) => slot.share));
  const parts: Part[] = slots
    .filter((slot) => slot.score === null)
    .map((slot) => ({ name: slot.name, weight: (weight * slot.share) / size, score: enteredScore(plan, slot), maxPoints: slot.maxPoints }));
  if (section.score !== null) {
    // Moves the category's own score by the difference, which keeps its dropped grades and bonuses.
    const change = sum(graded.map((slot) => slot.share * ((enteredScore(plan, slot) ?? slot.score!) - slot.score!))) / gradedSize;
    parts.unshift({ name, weight: (weight * gradedSize) / size, score: section.score + change, maxPoints: null });
  }
  return parts;
}

/** A section's score over what has one, the reader's included. */
export function sectionScore(section: Section, plan: Plan): number | null {
  // Its weight in the course doesn't matter here, and may be missing.
  const { earned, scored } = split(partsOf({ ...section, weight: 1 }, { ...plan, weights: {} }));
  return scored > 0 ? earned / scored : null;
}

export function tally(outline: Outline, plan: Plan): Tally {
  const listed = outline.sections.flatMap((section) => partsOf(section, plan));
  const added = plan.added.map((item) => ({ ...item, name: item.name.trim() || 'Added item', weight: item.weight ?? 0, maxPoints: null }));
  const parts = [...listed, ...added].filter((part) => part.weight > 0);
  const total = sum(parts.map((part) => part.weight));
  // Points stop being points once the reader has put a weight on every line.
  const percentages = outline.weighted || outline.sections.every((section) => section.key in plan.weights || !section.weight);
  // Percentages beyond 100 are extra credit: they add to the grade without raising what it's out of.
  return { parts, total, outOf: percentages ? Math.min(total, 100) : total, percentages };
}

export interface Forecast {
  /**
   * The grade over what has a score. With extra credit it's what has been earned of the whole course instead,
   * because nothing says which part is the extra. Null when nothing has a score.
   */
  current: number | null;
  /** The grade with 100% on everything open. */
  best: number;
  /** Still without a score. */
  open: Part[];
}

/** Null when nothing counts yet. */
export function forecast({ parts, total, outOf }: Tally): Forecast | null {
  if (parts.length === 0) return null;
  const { earned, scored, unscored } = split(parts);
  return {
    current: scored > 0 ? earned / (total > outOf ? outOf : scored) : null,
    best: (earned + unscored * 100) / outOf,
    open: parts.filter((part) => part.score === null),
  };
}

/** The score that reaches the target if every open part gets it. Can be below 0 or above 100. Null when nothing is open. */
export function neededScore({ parts, outOf }: Tally, target: number): number | null {
  const { earned, unscored } = split(parts);
  return unscored > 0 ? (target * outOf - earned) / unscored : null;
}

function split(parts: Part[]) {
  const scored = parts.filter((part) => part.score !== null);
  return {
    earned: sum(scored.map((part) => part.weight * part.score!)),
    scored: sum(scored.map((part) => part.weight)),
    unscored: sum(parts.filter((part) => part.score === null).map((part) => part.weight)),
  };
}
