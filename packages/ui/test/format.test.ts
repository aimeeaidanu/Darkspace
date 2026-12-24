import { expect, it } from 'vitest';
import { formatAgo, formatNeeded, formatRelative, formatScore, formatTimeLeft, parseAmount, percentOf } from '../src/format.ts';
import { parseRoute } from '../src/route.ts';

const HOUR = 3_600_000;

it('formats relative times without overstating how long is left', () => {
  expect(formatRelative(30_000, 0)).toBe('in under a minute');
  expect(formatRelative(0, 30_000)).toBe('just now');
  expect(formatAgo(20_000, 0)).toBe('just now');
  expect(formatAgo(0, 2 * HOUR)).toBe('2 hr. ago');
  expect(formatRelative(1.9 * HOUR, 0)).toBe('in 1 hr.');
  expect(formatRelative(47 * HOUR, 0)).toBe('in 47 hr.');
  expect(formatRelative(71 * HOUR, 0)).toBe('in 2 days');
});

it('counts down without rounding up', () => {
  expect(formatTimeLeft(52.9 * HOUR, 0)).toBe('2d 4h left');
  expect(formatTimeLeft(3.5 * HOUR, 0)).toBe('3h 30m left');
  expect(formatTimeLeft(119_000, 0)).toBe('1m left');
  expect(formatTimeLeft(30_000, 0)).toBe('under 1m left');
});

it('formats scores with missing parts', () => {
  expect(formatScore(19, 20)).toBe('19 / 20');
  expect(formatScore(null, 40)).toBe('– / 40');
  expect(formatScore(1 / 3, null)).toBe('0.33 / –');
  expect(formatScore(null, null)).toBe('');
});

it.each([
  ['45 / 50', '90%'],
  ['437/450', '97.11%'],
  ['1,050 / 1,000', '105%'],
  ['0 / 10', '0%'],
  ['5 / 0', null],
  ['0 / 0', null],
  ['A', null],
  ['90 %', null],
  ['– / 40', null],
  ['', null],
])('percentOf(%j) is %j', (grade, percent) => expect(percentOf(grade)).toBe(percent));

it('never rounds a needed score down', () => {
  expect(formatNeeded(84.41)).toBe('84.5');
  expect(formatNeeded(84.4)).toBe('84.4');
  expect(formatNeeded(90.00000000001)).toBe('90');
});

it.each([
  ['85', 85],
  [' 9. ', 9],
  ['.5', 0.5],
  ['85 %', 85],
  ['42.5/50', 85],
  ['5/0', null],
  ['-5', null],
  ['B+', null],
  ['', null],
])('parseAmount(%j) is %j', (text, amount) => expect(parseAmount(text)).toBe(amount));

it('parses routes', () => {
  expect(parseRoute('#/course/12/content')).toEqual({ view: 'course', courseId: 12, tab: 'content' });
  expect(parseRoute('#/course/12/nope')).toEqual({ view: 'course', courseId: 12, tab: 'grades' });
  expect(parseRoute('#/course/x')).toEqual({ view: 'home' });
  expect(parseRoute('#/grades')).toEqual({ view: 'grades' });
  expect(parseRoute('')).toEqual({ view: 'home' });
});
