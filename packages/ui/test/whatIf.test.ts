import { COURSE } from '@darkspace/core/fixtures';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/svelte';
import { afterEach, expect, it } from 'vitest';
import { json } from '../../core/test/helpers.ts';
import { open } from './open.ts';

afterEach(cleanup);

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const type = (name: string, value: string) => fireEvent.input(field(name), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const answer = () => document.querySelector('.answer')!.textContent!.replace(/\s+/g, ' ').trim();
const robotics = { hash: `#/course/${COURSE.robotics}/grades` };
const HOMEWORK_3 = 'Grade for Homework 3: Emergency stop, in percent';

async function start() {
  await fireEvent.click(await screen.findByRole('button', { name: 'What if?' }));
  await type('Goal, in percent', '90');
}

it('only turns grades into fields when asked, and back', async () => {
  open(robotics).show();
  await screen.findByText('Homework 1: Name your robot');
  expect(screen.queryByRole('textbox')).toBeNull();
  await start();
  await type('Grade for Homework 1: Name your robot, in percent', '50');
  expect(screen.queryByText('19 / 20')).toBeNull();
  await press('Done');
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByText('19 / 20')).toBeTruthy();
  expect(screen.getByText('95 %')).toBeTruthy();
});

it('says what the open item takes, there and in its row, and follows the goal', async () => {
  open(robotics).show();
  await screen.findByText('Homework 1: Name your robot');
  await start();
  // 60% of Homework is graded at 78.33%, so 90% takes (90 - 47) / 0.4 = 107.5% on the rest.
  expect(answer()).toContain('You need 107.5% on Homework 3: Emergency stop (43 of 40 points) to finish with 90%.');
  expect(answer()).toContain("The most you can finish with is 87%");
  expect(field(HOMEWORK_3).placeholder).toBe('≥ 107.5');
  // Each goal says what it takes.
  expect(screen.getByRole('button', { name: 'B+ 87 ≥ 100' })).toBeTruthy();
  await press(/^B- 80/);
  expect(answer()).toContain('You need 82.5% on Homework 3: Emergency stop (33 of 40 points)');
  await type('Goal, in percent', '40');
  expect(answer()).toBe("You'll have 40% even with 0% on Homework 3: Emergency stop.");
  expect(field(HOMEWORK_3).placeholder).toBe('any');
  await type('Goal, in percent', '');
  expect(answer()).toBe('Enter a goal.');
});

it('changes graded items and whole categories', async () => {
  open(robotics).show();
  await screen.findByText('Homework 1: Name your robot');
  await start();
  const overall = 'Grade for Homework overall, in percent';
  expect(field(overall).placeholder).toBe('78.33');
  expect(screen.getByText('47 / 60')).toBeTruthy();
  // Homework 2 from 28 to 40 of 40: 59 of 60.
  await type('Grade for Homework 2: Wheels vs. legs, in percent', '40/40');
  expect(field(overall).placeholder).toBe('98.33');
  expect(screen.queryByText('47 / 60')).toBeNull();
  expect(screen.getByText('40 / 40')).toBeTruthy();
  await type(overall, '85');
  expect(answer()).toContain("You'd finish with 85%, which misses 90%.");
  await type(overall, '');
  expect(answer()).toContain('You need 77.5% on Homework 3');
});

it('takes a final that Brightspace does not list, and remembers it', async () => {
  const first = open(robotics);
  first.show();
  await screen.findByText('Homework 1: Name your robot');
  await start();
  await screen.findByText(/add up to 10, not 100/);
  await press('Add an item');
  await type('Name of added item 1', 'Final exam');
  expect(field('Weight of Final exam').value).toBe('90');
  await type('Weight of Final exam', '30');
  await type('Weight of Homework', '70');
  await type(HOMEWORK_3, '36/40');
  expect(field(HOMEWORK_3).value).toBe('36/40');
  // Homework comes to 47 + 36 = 83%: (90 - 58.1) / 0.3, rounded up.
  expect(answer()).toContain('You need 106.4% on Final exam to finish with 90%.');
  expect(screen.queryByText(/not 100/)).toBeNull();
  cleanup();

  open({ ...robotics, storage: first.storage }).show();
  await start();
  await waitFor(() => expect(answer()).toContain('You need 106.4% on Final exam'));
  expect(field(HOMEWORK_3).value).toBe('90');
  await press('Remove Final exam');
  expect(answer()).toContain("You'd finish with 83%, which misses 90%.");
  await press('Start over');
  expect(field('Goal, in percent').value).toBe('93');
  await press(/^A- 90/);
  expect(answer()).toContain('You need 107.5% on Homework 3');
  expect(field('Weight of Homework').value).toBe('');
});

it('uses points when Brightspace shares no weights', async () => {
  const { server, show } = open(robotics);
  const item = (name: string, kind: number, got: number | null, max: number) => ({
    GradeObjectIdentifier: name,
    GradeObjectName: name,
    GradeObjectType: kind,
    PointsNumerator: got,
    PointsDenominator: max,
    DisplayedGrade: got === null ? '' : `${got} / ${max}`,
  });
  server.overrides.push([
    `${COURSE.robotics}/grades/values`,
    () => json([item('Labs', 9, 10, 10), item('Lab 1', 1, 10, 10), item('Lab 2', 1, null, 10), item('Lab 3', 1, null, 10), item('Final', 1, null, 30)]),
  ]);
  show();
  await screen.findByText('Lab 1');
  await start();
  expect(screen.getByText(/shows no weights/)).toBeTruthy();
  expect(answer()).toContain('on each of Lab 2, Lab 3, and Final');
  await type('Grade for Labs overall, in percent', '80');
  expect(answer()).toContain('You need 100% on Final (30 of 30 points)');
});

it('works from scratch when Brightspace shares no grades', async () => {
  open({ hash: `#/course/${COURSE.ocean}/grades` }).show();
  await screen.findByText(/Brightspace has no grades here/);
  await start();
  for (const [index, [name, weight]] of [['Midterm', '40'], ['Final', '60']].entries()) {
    await press('Add an item');
    await type(`Name of added item ${index + 1}`, name!);
    await type(`Weight of ${name}`, weight!);
  }
  await type('Grade for Midterm, in percent', '75');
  expect(answer()).toContain('You need 100% on Final to finish with 90%.');
});

it('counts weights beyond 100 as extra credit', async () => {
  open(robotics).show();
  await screen.findByText('Homework 1: Name your robot');
  await start();
  await type('Weight of Homework', '100');
  await type(HOMEWORK_3, '80');
  expect(answer()).toContain("You'd finish with 79%");
  await press('Add an item');
  await type('Weight of added item', '5');
  await type('Grade for added item, in percent', '100');
  expect(answer()).toContain("You'd finish with 84%");
  expect(screen.getByText(/add up to 105, so 5 counts as extra credit/)).toBeTruthy();
});
