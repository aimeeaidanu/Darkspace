import { describe, expect, it } from 'vitest';
import { COURSE, createFixtures } from '../fixtures/index.ts';
import {
  createClient,
  EMPTY_PLAN,
  forecast,
  groupGrades,
  neededScore,
  outlineGrades,
  sectionScore,
  tally,
  type GradeItem,
  type Part,
  type Plan,
} from '../src/index.ts';
import { parseGradeCategories, parseGrades } from '../src/parse.ts';
import { fakeServer, memoryStorage } from './helpers.ts';

const grade = (name: string, values: Partial<GradeItem> = {}): GradeItem => ({
  id: name,
  name,
  kind: 'numeric',
  points: null,
  maxPoints: null,
  weighted: null,
  maxWeighted: null,
  displayed: null,
  ...values,
});
const scored = (name: string, points: number | null, maxPoints: number, values: Partial<GradeItem> = {}) =>
  grade(name, { points, maxPoints, displayed: points === null ? null : `${points} / ${maxPoints}`, ...values });
const outline = (category: GradeItem | null, items: GradeItem[]) =>
  outlineGrades({ groups: [{ name: category?.name ?? 'All items', category, items }], guessed: false });
const part = (weight: number, score: number | null): Part => ({ name: 'x', weight, score, maxPoints: null });
/** As points, so nothing is extra credit. */
const points = (...parts: Part[]) => {
  const total = parts.reduce((sum, each) => sum + each.weight, 0);
  return { parts, total, outOf: total, percentages: false };
};
const plan = (values: Partial<Plan>): Plan => ({ ...EMPTY_PLAN, ...values });

describe('what is needed', () => {
  it('solves for one final', () => {
    // 70% of the grade at 88: (90 - 61.6) / 0.3
    expect(neededScore(points(part(50, 92), part(20, 78), part(30, null)), 90)).toBeCloseTo(94.667, 3);
  });

  it('asks the same score of everything open, whatever scale the weights are on', () => {
    const parts = [part(200, 80), part(100, null), part(100, null)];
    const needed = neededScore(points(...parts), 85)!;
    expect(needed).toBeCloseTo(90);
    expect(forecast(points(...parts.map((each) => ({ ...each, score: each.score ?? needed }))))!.current).toBeCloseTo(85);
  });

  it('can be out of reach or already certain', () => {
    expect(neededScore(points(part(80, 50), part(20, null)), 90)).toBeGreaterThan(100);
    expect(neededScore(points(part(80, 100), part(20, null)), 70)).toBeLessThan(0);
  });

  it('says where things stand', () => {
    expect(forecast(points(part(60, 80), part(40, null)))).toMatchObject({ current: 80, best: 88, open: [{ weight: 40 }] });
    expect(forecast(points(part(1, null)))).toMatchObject({ current: null, best: 100 });
    expect(forecast(points())).toBeNull();
    expect(neededScore(points(part(1, 80)), 90)).toBeNull();
  });
});

describe("reading Brightspace's numbers", () => {
  it('splits a category into what is graded and each item that is not', () => {
    const { course } = createFixtures(0);
    const grades = parseGrades(course[`${COURSE.robotics}/grades/values/myGradeValues/`]);
    const categories = parseGradeCategories(course[`${COURSE.robotics}/grades/categories/`]);
    const { sections, weighted } = outlineGrades(groupGrades(grades, categories));
    expect(weighted).toBe(true);
    // The category's row covers 6 of 10. "Complete" isn't a score.
    expect(sections).toMatchObject([{ name: 'Homework', weight: 10 }]);
    expect(sections[0]!.score).toBeCloseTo(78.33);
    expect(sections[0]!.slots.map(({ share, score }) => [share, score])).toEqual([[2, 95], [4, 70], [4, null]]);
  });

  it("does not count ungraded items as zeros when the category's row does", () => {
    const exams = grade('Exams', { kind: 'category', points: 80, maxPoints: 200, weighted: 16, maxWeighted: 40, displayed: '40 %' });
    const { sections } = outline(exams, [
      scored('Exam 1', 80, 100, { weighted: 16, maxWeighted: 20 }),
      scored('Exam 2', null, 100, { maxWeighted: 20 }),
    ]);
    expect(sections).toMatchObject([{ weight: 40, score: 80, slots: [{ share: 20 }, { name: 'Exam 2', share: 20, score: null }] }]);
  });

  it("shares out the category's weight when item weights are missing or on another scale", () => {
    const exams = grade('Exams', { kind: 'category', maxWeighted: 40 });
    for (const maxWeighted of [null, 50]) {
      const book = outline(exams, [scored('Exam 1', 70, 100, { maxWeighted }), scored('Exam 2', null, 100, { maxWeighted })]);
      expect(tally(book, EMPTY_PLAN).parts.map(({ weight, score }) => [weight, score])).toEqual([[20, 70], [20, null]]);
    }
  });

  it("trusts a finished category's own score, which knows about dropped grades", () => {
    const quizzes = scored('Quizzes', 10, 10, { kind: 'category' });
    const { sections, weighted } = outline(quizzes, [scored('Quiz 1', 10, 10), scored('Quiz 2', 0, 10)]);
    expect(weighted).toBe(false);
    expect(sections).toMatchObject([{ name: 'Quizzes', weight: 10, score: 100 }]);
  });

  it('uses points without weights, and leaves out what does not count', () => {
    const { sections } = outline(null, [
      scored('Essay', 45, 50),
      scored('Final', null, 100),
      scored('Total', 45, 150, { kind: 'calculated' }),
      grade('Feedback', { kind: 'text', displayed: 'Nice' }),
    ]);
    expect(sections.map(({ name, weight }) => [name, weight])).toEqual([['Essay', 50], ['Final', 100], ['Total', 0]]);
    const practice = scored('Practice', 1, 10, { kind: 'category', weighted: 0, maxWeighted: 0 });
    expect(tally(outline(practice, [scored('Try', 1, 10, { maxWeighted: 10 })]), EMPTY_PLAN).parts).toEqual([]);
  });

  it('knows a real 0 from an empty row, and shows a grade it cannot use', () => {
    const { sections } = outline(null, [
      scored('Missed', 0, 10),
      scored('Later', 0, 10, { displayed: null }),
      scored('Letter', null, 10, { displayed: 'B+' }),
      scored('Percent', null, 10, { displayed: '85 %' }),
    ]);
    expect(sections.map(({ name, score }) => [name, score])).toEqual([
      ['Missed', 0],
      ['Later', null],
      ['Letter (B+)', null],
      ['Percent', 85],
    ]);
  });

  it('handles a course without grades', () => {
    expect(outlineGrades(groupGrades([], null))).toEqual({ sections: [], weighted: false });
  });
});

describe('extra credit', () => {
  const add = (weight: number, score: number | null) => ({ name: 'x', weight, score });
  const course = (...added: Plan['added']) => tally(outline(null, []), plan({ added }));

  it('is what the weights have beyond 100, and only ever helps', () => {
    const without = course(add(70, 80), add(30, null));
    const withExtra = course(add(70, 80), add(30, null), add(5, 100));
    expect(withExtra).toMatchObject({ total: 105, outOf: 100 });
    expect(neededScore(without, 90)).toBeCloseTo(113.33);
    // 5 of the points are already there: (90 - 56 - 5) / 0.3
    expect(neededScore(withExtra, 90)).toBeCloseTo(96.67);
    expect(forecast(withExtra)).toMatchObject({ current: 61, best: 91 });
    expect(forecast(course(add(100, 90), add(5, 0)))!.current).toBe(90);
    expect(forecast(course(add(100, 100), add(5, 100)))!.current).toBe(105);
  });

  it("applies to Brightspace's weights, and to points only once they are all replaced", () => {
    const items = [scored('Essay', 45, 50, { maxWeighted: 60 }), scored('Final', null, 100, { maxWeighted: 50 })];
    expect(tally(outline(null, items), EMPTY_PLAN).outOf).toBe(100);
    const inPoints = outline(null, items.map((item) => ({ ...item, maxWeighted: null })));
    expect(tally(inPoints, EMPTY_PLAN).outOf).toBe(150);
    expect(tally(inPoints, plan({ weights: { 'item:Essay': 60 } })).outOf).toBe(160);
    expect(tally(inPoints, plan({ weights: { 'item:Essay': 60, 'item:Final': 50 } })).outOf).toBe(100);
  });
});

describe("the reader's numbers", () => {
  const book = outline(null, [scored('Essay', 45, 50), scored('Final', null, 100)]);

  it('replace weights and scores, and add items', () => {
    const { parts } = tally(
      book,
      plan({
        weights: { 'item:Essay': 30 },
        scores: { 'item:Final': { value: 70, was: null } },
        added: [{ name: ' ', weight: 20, score: null }, { name: 'No weight yet', weight: null, score: 50 }],
      }),
    );
    expect(parts.map(({ name, weight, score }) => [name, weight, score])).toEqual([
      ['Essay', 30, 90],
      ['Final', 100, 70],
      ['Added item', 20, null],
    ]);
  });

  it('move a category by the difference, or replace it whole', () => {
    // The dropped 0 isn't in the category's 90.
    const labs = scored('Labs', 9, 10, { kind: 'category' });
    const book = outline(labs, [scored('Lab 1', 9, 10), scored('Lab 2', 0, 10), scored('Lab 3', null, 10)]);
    const [section] = book.sections;
    expect(sectionScore({ ...section!, score: 90 }, EMPTY_PLAN)).toBeCloseTo(90);
    const better = plan({ scores: { 'item:Lab 1': { value: 100, was: 90 } } });
    expect(sectionScore({ ...section!, score: 90 }, better)).toBeCloseTo(95);
    const whole = plan({ scores: { ...better.scores, 'category:Labs': { value: 70, was: section!.score } } });
    expect(tally(book, whole).parts).toMatchObject([{ name: 'Labs', score: 70 }]);
  });

  it('give way once Brightspace has a new grade', () => {
    const guess = plan({ scores: { 'item:Final': { value: 70, was: null } } });
    expect(tally(outline(null, [scored('Final', 95, 100)]), guess).parts[0]!.score).toBe(95);
  });

  it('are kept across restarts, ignored when damaged, and deleted with everything else', async () => {
    const storage = memoryStorage();
    const start = () => createClient({ get: fakeServer().get, storage });
    const mine = plan({ target: 80 });
    await start().plans.set(1, mine);
    storage.entries.set('what-if', { ...(storage.entries.get('what-if') as object), 2: { target: 1 }, 3: null });
    const client = start();
    let plans: Record<number, Plan> = {};
    client.plans.subscribe((value) => (plans = value));
    await client.plans.set(4, mine);
    expect(plans).toEqual({ 1: mine, 4: mine });
    await client.clear();
    expect(plans).toEqual({});
    expect(storage.entries.size).toBe(0);
  });
});
