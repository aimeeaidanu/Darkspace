import { expect, it } from 'vitest';
import { COURSE, createFixtures } from '../fixtures/index.ts';
import { groupGrades, type GradeItem } from '../src/index.ts';
import { parseGradeCategories, parseGrades } from '../src/parse.ts';

const { course } = createFixtures(0);
const grade = (name: string, kind: GradeItem['kind'] = 'numeric'): GradeItem => ({
  id: null,
  name,
  kind,
  points: 1,
  maxPoints: 1,
  weighted: null,
  maxWeighted: null,
  displayed: 'A',
});
const shape = (book: ReturnType<typeof groupGrades>) => book.groups.map((g) => [g.name, g.items.map((item) => item.name)]);

it("uses the instructor's categories when Brightspace shares them", () => {
  const grades = parseGrades(course[`${COURSE.robotics}/grades/values/myGradeValues/`]);
  const categories = parseGradeCategories(course[`${COURSE.robotics}/grades/categories/`]);
  const book = groupGrades(grades, categories);
  expect(book.guessed).toBe(false);
  // "Lab notebook" shares no word with "Participation", which has no grade row of its own.
  expect(book.groups.map((g) => [g.name, g.items.length, g.category?.displayed])).toEqual([
    ['Homework', 3, '78.3 %'],
    ['Participation', 1, undefined],
  ]);
});

it('matches by name otherwise, keeps the order, and leaves the unclear ones apart', () => {
  const book = groupGrades(parseGrades(course[`${COURSE.merged}/grades/values/myGradeValues/`]), null);
  expect(book.guessed).toBe(true);
  expect(shape(book)).toEqual([
    ['Course Agreement', ['Course Agreement Form']],
    ['Quizzes', ['Quiz 1', 'Quiz 2', 'Quiz 3', 'Quiz 4', 'Quiz 5']],
    ['Workshop Notes', ['Workshop 1', 'Workshop 2', 'Workshop 3']],
    ['Midterm Exams', ['Midterm Exam 1', 'Midterm Exam 2']],
    ['Final Exam', ['Final Exam']],
    ['Other items', ['Mystery puzzle']],
  ]);
});

it('does not guess between categories that fit equally well', () => {
  const book = groupGrades([grade('Midterm Exams', 'category'), grade('Final Exam', 'category'), grade('Exam 1')], null);
  expect(shape(book).at(-1)).toEqual(['Other items', ['Exam 1']]);
  expect(book.guessed).toBe(false);
});

it('falls back to names when the shared categories match nothing', () => {
  const book = groupGrades([grade('Labs', 'category'), grade('Lab 1')], [{ id: '1', name: 'Labs', itemIds: ['99'] }]);
  expect(shape(book)).toEqual([['Labs', ['Lab 1']]]);
  expect(book.guessed).toBe(true);
});

it('handles courses without categories, and without grades', () => {
  expect(shape(groupGrades([grade('Essay')], null))).toEqual([['All items', ['Essay']]]);
  expect(groupGrades([], null)).toEqual({ groups: [], guessed: false });
});

it('never loses an item', () => {
  for (const key of [COURSE.robotics, COURSE.merged]) {
    const grades = parseGrades(course[`${key}/grades/values/myGradeValues/`]);
    const book = groupGrades(grades, null);
    expect(book.groups.flatMap((g) => g.items)).toHaveLength(grades.filter((g) => g.kind !== 'category').length);
  }
});
