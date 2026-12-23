import { createClient } from '@darkspace/core';
import { COURSE } from '@darkspace/core/fixtures';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { empty, fakeServer, json, memoryStorage } from '../../core/test/helpers.ts';
import type { Platform } from '../src/context.ts';
import Dashboard from '../src/Dashboard.svelte';

afterEach(cleanup);

function open(options: { hash?: string; storage?: ReturnType<typeof memoryStorage>; platform?: Partial<Platform> } = {}) {
  location.hash = options.hash ?? '#/';
  const server = fakeServer(Date.now());
  const storage = options.storage ?? memoryStorage();
  const client = createClient({ get: (path) => server.get(path), storage });
  const platform = { signIn: vi.fn(), ...options.platform };
  const show = () => render(Dashboard, { client, platform });
  return { server, storage, client, platform, show };
}

it('lists upcoming deadlines across courses and says quizzes are missing', async () => {
  open().show();
  await screen.findByText('Homework 3: Emergency stop');
  await screen.findByText('Tide table worksheet');
  expect(screen.getByText(/Quizzes and exams aren't included/)).toBeTruthy();
  expect(screen.queryByText('Homework 1: Name your robot')).toBeNull(); // past
  expect(screen.queryByText('Hidden instructor test folder')).toBeNull();
  // Poetry has no Assignments tool: noted quietly, not as a warning.
  await screen.findByText(/No assignments in POEM 30000/);
  expect(screen.queryByText(/deadlines may be missing/)).toBeNull();
});

it('warns when one course fails, and still shows the others', async () => {
  const { server, show } = open();
  server.overrides.push([`${COURSE.ocean}/dropbox`, () => empty(500)]);
  show();
  await screen.findByText(/Some deadlines may be missing/);
  await screen.findByText('Homework 3: Emergency stop');
});

it('hides past courses until asked', async () => {
  open().show();
  await screen.findByRole('link', { name: 'ROBO 10100' });
  expect(screen.queryByRole('link', { name: 'CHEF 12000' })).toBeNull();
  expect(screen.queryByText(/Pretend Lab Safety/)).toBeNull();
  await fireEvent.click(screen.getByRole('button', { name: 'Show past courses (2)' }));
  expect(screen.getByRole('link', { name: 'CHEF 12000' })).toBeTruthy();
});

it('shows grades, and never invents a total', async () => {
  open({ hash: `#/course/${COURSE.robotics}/grades` }).show();
  const final = await screen.findByRole('region', { name: 'Final grade' });
  await within(final).findByText('88 %');
  expect(await screen.findByText('Complete')).toBeTruthy();
});

it('puts grade items under their categories, and says when that is a guess', async () => {
  open({ hash: `#/course/${COURSE.merged}/grades` }).show();
  const quizzes = (await screen.findByText('Quizzes')).closest('details')!;
  expect(within(quizzes).getAllByText(/^Quiz \d$/)).toHaveLength(5);
  expect(screen.getByText(/Grouped by name/)).toBeTruthy();
  cleanup();

  open({ hash: `#/course/${COURSE.robotics}/grades` }).show();
  const participation = (await screen.findByText('Participation')).closest('details')!;
  expect(within(participation).getByText('Lab notebook')).toBeTruthy();
  expect(screen.queryByText(/Grouped by name/)).toBeNull();
});

it('shows every course on one line of the grades page, and details on demand', async () => {
  const { server, show } = open({ hash: '#/grades' });
  show();
  const row = async (code: string) => (await screen.findByText(code)).closest('li')!;
  const puzzles = await row('PUZL 10100');
  await within(puzzles).findByText('Final grade');
  await within(puzzles).findByText('Midterm Exams');
  expect(within(puzzles).queryByText('Quiz 1')).toBeNull();
  await within(await row('OCN 20500')).findByText('No grades');
  const poetry = await row('POEM 30000');
  await within(poetry).findByText('No grades yet');
  await within(poetry).findByText('437 / 450');
  expect(within(poetry).getByText('97.11%')).toBeTruthy();
  expect(within(puzzles).getByText('93.33%')).toBeTruthy();
  expect(server.requests.some((path) => path.includes('grades/categories'))).toBe(false);

  // jsdom doesn't open <details> on click the way browsers do.
  const details = puzzles.querySelector('details')!;
  details.open = true;
  await fireEvent(details, new Event('toggle'));
  await within(puzzles).findByText('Quiz 1');

  expect(server.requests.some((path) => path.includes(`/${COURSE.past}/`))).toBe(false);
  await fireEvent.click(screen.getByRole('button', { name: 'Show past courses (2)' }));
  await within(await row('CHEF 12000')).findByText('A');
});

it('says on the line when a course could not be loaded', async () => {
  const { server, show } = open({ hash: '#/grades' });
  server.overrides.push([`${COURSE.robotics}/grades`, () => empty(500)]);
  show();
  await screen.findByText("Couldn't load grades");
  await screen.findByText("Couldn't load final grade");
  await screen.findByText('Midterm Exams');
});

it('renames a course everywhere, remembers it, and can undo it', async () => {
  const first = open();
  first.show();
  const rename = async (name: string, value: string, key = 'Enter') => {
    await fireEvent.click(await screen.findByRole('button', { name }));
    const input = screen.getByRole('textbox', { name: 'Your name for ROBO 10100' });
    await fireEvent.input(input, { target: { value } });
    await fireEvent.keyDown(input, { key });
  };
  await rename('Rename ROBO 10100', 'Never mind', 'Escape');
  expect(screen.queryByText('Never mind')).toBeNull();
  await rename('Rename ROBO 10100', 'Robots!');
  // On the card and on each of its deadlines.
  await waitFor(() => expect(screen.getAllByText('Robots!').length).toBeGreaterThan(1));
  cleanup();

  open({ storage: first.storage }).show();
  await screen.findAllByText('Robots!');
  await rename('Rename Robots!', '');
  await waitFor(() => expect(screen.queryByText('Robots!')).toBeNull());
});

it('keeps the rest of the page when grades and final grade are missing', async () => {
  open({ hash: `#/course/${COURSE.ocean}/grades` }).show();
  await screen.findByText('No final grade');
  await screen.findByText(/Brightspace has no grades here/);
  expect(screen.getByRole('heading', { level: 1, name: 'OCN 20500' })).toBeTruthy();
});

it('renders a hostile announcement safely', async () => {
  const { show } = open({ hash: `#/course/${COURSE.robotics}/announcements` });
  const { container } = show();
  await screen.findByText('Team Cog');
  expect(container.querySelector('img, iframe, form, script')).toBeNull();
  expect((window as { __pwned?: boolean }).__pwned).toBeUndefined();
});

it('does not link to unsafe content URLs', async () => {
  const { show } = open({ hash: `#/course/${COURSE.robotics}/content` });
  const { container } = show();
  await screen.findByText('Suspicious link');
  for (const link of container.querySelectorAll('a[target=_blank]')) {
    expect(link.getAttribute('href')).toMatch(/^https?:/);
  }
  expect(screen.getByRole('link', { name: 'Robot safety video' }).getAttribute('href')).toBe('https://example.com/video');
});

it('asks for a login when there is no session or saved data, then recovers', async () => {
  const { server, platform, show } = open();
  server.signedIn = false;
  show();
  await fireEvent.click(await screen.findByRole('button', { name: 'Log in to Brightspace' }));
  expect(platform.signIn).toHaveBeenCalledOnce();
  server.signedIn = true;
  await fireEvent.focus(window);
  await screen.findByText('Homework 3: Emergency stop');
});

it('keeps saved data visible under an expired-session banner', async () => {
  const first = open();
  first.show();
  await screen.findByText('Homework 3: Emergency stop');
  await waitFor(() => expect(first.storage.entries.has('v1:assignments:9002')).toBe(true));
  cleanup();

  const later = open({ storage: first.storage });
  later.server.signedIn = false;
  later.show();
  await screen.findByRole('button', { name: 'Log in again' });
  expect(screen.getByText('Homework 3: Emergency stop')).toBeTruthy();
});

it('deletes saved data on request and does not reload it unasked', async () => {
  const { storage, show, server } = open();
  show();
  await screen.findByText('Homework 3: Emergency stop');
  location.hash = '#/settings';
  await fireEvent.click(await screen.findByRole('button', { name: 'Delete saved data' }));
  await screen.findByText('Saved data deleted');
  const requests = server.requests.length;
  await fireEvent.focus(window);
  expect(server.requests).toHaveLength(requests);
  expect(storage.entries.size).toBe(0);
  await fireEvent.click(screen.getByRole('button', { name: 'Load courses again' }));
  await screen.findByText('Homework 3: Emergency stop');
});

it('says so when saved data could not be deleted', async () => {
  const signOut = vi.fn(async () => {});
  const { storage, show } = open({ hash: '#/settings', platform: { signOut } });
  storage.clear = () => Promise.reject(new Error('disk'));
  show();
  await fireEvent.click(await screen.findByRole('button', { name: 'Log out' }));
  await screen.findByText("Some data couldn't be deleted");
  expect(signOut).toHaveBeenCalledOnce();
});

it('contains a page that fails to render', async () => {
  const { server, show } = open({ hash: `#/course/${COURSE.ocean}/assignments` });
  // Repeated ids break Svelte's keyed lists.
  server.overrides.push([`${COURSE.ocean}/dropbox`, () => json([{ Id: 1, Name: 'A' }, { Id: 1, Name: 'B' }])]);
  show();
  await screen.findByText("This page couldn't be shown");
  location.hash = `#/course/${COURSE.robotics}/grades`;
  await screen.findByText('Homework 1: Name your robot');
});

it('hands links to the platform when it opens them itself', async () => {
  const openExternal = vi.fn();
  open({ hash: `#/course/${COURSE.robotics}/announcements`, platform: { openExternal } }).show();
  await fireEvent.click(await screen.findByRole('link', { name: 'the example site' }));
  await fireEvent.click(screen.getByText('Bad link'));
  expect(openExternal.mock.calls).toEqual([['https://example.com/slides']]);
});
