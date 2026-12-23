import { COURSE } from '@darkspace/core/fixtures';
import { coursePage, GRADESCOPE_COURSE } from '@darkspace/gradescope/fixtures';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, expect, it } from 'vitest';
import { empty, memoryStorage } from '../../core/test/helpers.ts';
import { open } from './open.ts';

afterEach(cleanup);

const ROBOTICS = `/courses/${GRADESCOPE_COURSE.robotics}`;

/** Storage left by an earlier visit that connected Gradescope. */
function connected(links: Record<string, number> = {}) {
  const storage = memoryStorage();
  storage.entries.set('gradescope/state', { connected: true, links });
  return storage;
}
const linked = () => connected({ [GRADESCOPE_COURSE.robotics]: COURSE.robotics });
const row = async (name: string | RegExp) => (await screen.findByRole('link', { name })).closest('li')!;

it('does nothing at all until connected', async () => {
  const { gradescopeServer, gradescopePlatform, show } = open();
  show();
  await screen.findByText('Homework 3: Emergency stop');
  await screen.findByText(/^Assignments only/);
  expect(screen.queryByText(/Gradescope/)).toBeNull();
  await fireEvent.focus(window);
  await fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(gradescopeServer.requests).toEqual([]);
  expect(gradescopePlatform.allow).not.toHaveBeenCalled();
});

it('connects, links a course and disconnects from Settings', async () => {
  const { gradescopePlatform, storage, show } = open({ hash: '#/settings' });
  show();
  await fireEvent.click(await screen.findByRole('button', { name: 'Connect Gradescope' }));
  const select = await screen.findByLabelText<HTMLSelectElement>(/Pretend Robotics/);
  expect(select.value).toBe('');
  await fireEvent.change(select, { target: { value: String(COURSE.robotics) } });
  await waitFor(() =>
    expect(storage.entries.get('gradescope/state')).toEqual({ connected: true, links: { [GRADESCOPE_COURSE.robotics]: COURSE.robotics } }),
  );
  expect(select.value).toBe(String(COURSE.robotics));

  await fireEvent.click(screen.getByRole('button', { name: 'Disconnect Gradescope' }));
  await screen.findByRole('button', { name: 'Connect Gradescope' });
  await waitFor(() => expect([...storage.entries.keys()].filter((key) => key.startsWith('gradescope'))).toEqual([]));
  expect(storage.entries.size).toBeGreaterThan(0);
  expect(gradescopePlatform.disconnect).toHaveBeenCalledOnce();
});

it('stays off when the permission is declined', async () => {
  const { gradescopePlatform, gradescopeServer, storage, show } = open({ hash: '#/settings' });
  gradescopePlatform.allow.mockResolvedValue(false);
  show();
  await fireEvent.click(await screen.findByRole('button', { name: 'Connect Gradescope' }));
  await screen.findByText(/declined/);
  expect(gradescopeServer.requests).toEqual([]);
  expect(storage.entries.has('gradescope/state')).toBe(false);
});

it('shows unlinked work on its own, without merging', async () => {
  open({ storage: connected() }).show();
  const rook = await row('Rook endgames');
  expect(within(rook).getByRole('link', { name: 'CHESS 200' }).getAttribute('href')).toBe('#/settings');
  expect(screen.getByText(/Not linked to a Brightspace course yet: ROBO 101, CHESS 200/)).toBeTruthy();
  expect(rook.textContent).toMatch(/Gradescope\s*· No Submission/);
  await screen.findByText('Homework 3: Emergency stop');
  await screen.findByText('Homework 3 - Emergency Stop');
});

it('merges matching work of a linked course and keeps the rest', async () => {
  open({ storage: linked() }).show();
  const homework = await row('Homework 3: Emergency stop');
  await waitFor(() => expect(homework.textContent).toMatch(/· Submitted/));
  expect(screen.queryByText('Homework 3 - Emergency Stop')).toBeNull();
  expect(homework.textContent).toMatch(/Due .* on Brightspace, .* on Gradescope/);
  const lab = await row('Sensor lab');
  expect(within(lab).getByRole('link', { name: 'ROBO 10100' }).getAttribute('href')).toBe(`#/course/${COURSE.robotics}/assignments`);
});

it('shows scores and closed work under the linked course', async () => {
  open({ storage: linked(), hash: `#/course/${COURSE.robotics}/assignments` }).show();
  expect((await row('Motor quiz')).textContent).toMatch(/9\.5 \/ 10\.0 · 95%/);
  await row('Missed worksheet');
  expect(screen.queryByText('Rook endgames')).toBeNull();
});

it('still lists linked work when Brightspace has no Assignments tool there', async () => {
  const { show } = open({
    storage: connected({ [GRADESCOPE_COURSE.robotics]: COURSE.poetry }),
    hash: `#/course/${COURSE.poetry}/assignments`,
  });
  show();
  await row('Sensor lab');
  expect(screen.getByText(/Brightspace has no assignments here|doesn't share assignments/)).toBeTruthy();
});

it('says so when signed out, offers a login, and recovers', async () => {
  const { gradescopeServer, gradescopePlatform, show } = open({ storage: linked() });
  gradescopeServer.signedIn = false;
  show();
  await screen.findByText("You're signed out of Gradescope.");
  await screen.findByText('Homework 3: Emergency stop');
  await fireEvent.click(screen.getByRole('button', { name: 'Sign in to Gradescope' }));
  await waitFor(() => expect(gradescopePlatform.signIn).toHaveBeenCalledOnce());
  gradescopeServer.signedIn = true;
  await fireEvent.focus(window);
  await row('Sensor lab');
  expect(screen.queryByText("You're signed out of Gradescope.")).toBeNull();
});

it.each([
  ['a changed layout', { status: 200, body: '<h1>New design</h1>' }, /layout may have changed/],
  ['a server error', { status: 500, body: '' }, /didn't answer properly/],
  ['no session', { status: 401, body: '' }, /signed out of Gradescope/],
])('never says "nothing due" after %s', async (_, failure, message) => {
  const { server, gradescopeServer, show } = open({ storage: linked() });
  server.overrides.push(['/dropbox/', () => ({ status: 200, body: '[]' })]);
  gradescopeServer.failure = failure;
  show();
  await screen.findByText(message);
  await screen.findByText('Nothing due in what loaded. Gradescope may have more.');
  expect(screen.queryByText('Nothing due.')).toBeNull();
  const card = screen.getAllByRole('link', { name: 'ROBO 10100' })[0]!.closest('li')!;
  expect(card.textContent).not.toMatch(/Nothing this week/);
});

it('names the one course that could not be read, and shows the others', async () => {
  const { gradescopeServer, show } = open({ storage: linked() });
  gradescopeServer.pages[ROBOTICS] = coursePage([]).replace('assignments-student-table', 'something-new');
  show();
  await screen.findByText(/ROBO 101: Couldn't read this Gradescope page/);
  await row('Rook endgames');
  await screen.findByText('Homework 3: Emergency stop');
});

it('is unaffected by Brightspace failing', async () => {
  const { server, show } = open({ storage: linked() });
  server.overrides.push([`${COURSE.robotics}/dropbox`, () => empty(500)]);
  show();
  await row('Homework 3 - Emergency Stop');
  await screen.findByText(/Some deadlines may be missing/);
});

it('is also deleted with the rest of the saved data', async () => {
  const { storage, gradescopePlatform, show } = open({ storage: linked(), hash: '#/settings' });
  show();
  await screen.findByRole('button', { name: 'Disconnect Gradescope' });
  await fireEvent.click(screen.getByRole('button', { name: 'Delete saved data' }));
  await screen.findByText('Saved data deleted');
  await waitFor(() => expect(gradescopePlatform.disconnect).toHaveBeenCalledOnce());
  expect(storage.entries.size).toBe(0);
});
