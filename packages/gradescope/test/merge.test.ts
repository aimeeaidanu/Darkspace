import type { Assignment } from '@darkspace/core';
import { expect, it } from 'vitest';
import { mergeWork, normalizeName } from '../src/merge.ts';
import type { GradescopeAssignment } from '../src/types.ts';

const NOW = 1_000_000;
const ours = (id: number, name: string, dueDate: number | null = null): Assignment => ({ id, name, dueDate, opensAt: null, closesAt: null });
const theirs = (name: string, dueDate: number | null = null): GradescopeAssignment => ({ key: name, name, dueDate, status: 'Submitted', url: '' });
const summary = (...lists: [Assignment[], GradescopeAssignment[]]) =>
  mergeWork(...lists, NOW).map((item) => [item.name, item.brightspace !== null, item.gradescope !== null]);

it('ignores case, spacing and punctuation in names, and nothing else', () => {
  expect(normalizeName('  Homework #3:  Emergency—Stop ')).toBe('homework 3 emergency stop');
  expect(normalizeName('HW 3')).not.toBe(normalizeName('Homework 3'));
  expect(normalizeName('作业 3')).toBe('作业 3');
});

it('merges matches and keeps everything else', () => {
  expect(summary([ours(1, 'Lab 1'), ours(2, 'Essay')], [theirs('LAB-1'), theirs('Quiz')])).toEqual([
    ['Lab 1', true, true],
    ['Essay', true, false],
    ['Quiz', false, true],
  ]);
});

it('leaves ambiguous and nameless matches apart', () => {
  expect(summary([ours(1, 'Lab')], [theirs('lab'), theirs('LAB')])).toHaveLength(3);
  expect(summary([ours(1, 'Lab'), ours(2, 'lab')], [theirs('lab')])).toHaveLength(3);
  expect(summary([ours(1, '???')], [theirs('!!!')])).toHaveLength(2);
});

it('counts down to the next date when the two disagree', () => {
  const due = (a: number | null, b: number | null) => mergeWork([ours(1, 'Lab', a)], [theirs('Lab', b)], NOW)[0]!.dueDate;
  expect(due(NOW + 5, NOW + 9)).toBe(NOW + 5);
  expect(due(NOW - 5, NOW + 9)).toBe(NOW + 9);
  expect(due(NOW + 9, NOW - 5)).toBe(NOW + 9);
  expect(due(NOW - 9, NOW - 5)).toBe(NOW - 5);
  expect(due(null, NOW + 9)).toBe(NOW + 9);
  expect(due(null, null)).toBeNull();
});
