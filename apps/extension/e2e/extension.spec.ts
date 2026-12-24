import { startMock, type MockOptions, type MockServer } from '@darkspace/mock';
import { chromium, expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXTENSION = fileURLToPath(new URL('../dist', import.meta.url));
const HOME = 'https://purdue.brightspace.com/d2l/home';

/** The built extension in a real browser, with purdue.brightspace.com pointed at the mock. */
const test = base.extend<{
  mockOptions: MockOptions;
  mock: MockServer;
  extension: string;
  context: BrowserContext;
  dashboard: Page;
}>({
  extension: [EXTENSION, { option: true }],
  mockOptions: [{ sameSite: 'Strict' }, { option: true }],
  mock: async ({ mockOptions }, use) => {
    const mock = await startMock({ https: true, ...mockOptions });
    await use(mock);
    await mock.close();
  },
  context: async ({ mock, extension }, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ignoreHTTPSErrors: true,
      viewport: { width: 1280, height: 860 },
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        // Everything that isn't the mock fails to resolve, so nothing can leave the machine.
        `--host-resolver-rules=MAP purdue.brightspace.com:443 127.0.0.1:${mock.port}, MAP www.gradescope.com:443 127.0.0.1:${mock.port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`,
        '--ignore-certificate-errors',
      ],
    });
    await use(context);
    await context.close();
  },
  dashboard: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const page = await context.newPage();
    await page.goto(new URL('dashboard.html', worker.url()).href);
    await use(page);
  },
});

async function logIn(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto(HOME);
  await page.click('#sso');
  await page.click('#approve');
  await page.waitForURL(HOME);
  return page;
}

const deadline = (page: Page) => page.getByRole('link', { name: 'Homework 3: Emergency stop' });

for (const sameSite of ['Strict', 'Lax', 'None'] as const) {
  test.describe(`SameSite=${sameSite} cookies`, () => {
    test.use({ mockOptions: { sameSite } });
    test('uses the browser session directly, with no Brightspace tab open', async ({ context, dashboard, mock }) => {
      await (await logIn(context)).close();
      await dashboard.reload();
      await expect(deadline(dashboard)).toBeVisible();
      expect(new Set(mock.requests.map((request) => request.method))).toEqual(new Set(['GET']));
      expect(mock.requests.some((request) => request.path.includes('bookmark='))).toBe(true);
    });
  });
}

test('logs in through a Brightspace tab and recovers on return', async ({ context, dashboard }) => {
  const opened = context.waitForEvent('page');
  await dashboard.getByRole('button', { name: 'Log in to Brightspace' }).click();
  const tab = await opened;
  await tab.click('#sso');
  await tab.click('#approve');
  await tab.waitForURL(HOME);
  await dashboard.bringToFront();
  await dashboard.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(deadline(dashboard)).toBeVisible();
});

test.describe('when extension pages are refused', () => {
  test.use({ mockOptions: { sameOriginOnly: true } });
  test('falls back to the content script in an open Brightspace tab', async ({ context, dashboard }) => {
    const tab = await logIn(context);
    await dashboard.reload();
    await expect(deadline(dashboard)).toBeVisible();
    await tab.close();
    await dashboard.getByRole('button', { name: 'Refresh' }).click();
    await expect(dashboard.getByRole('button', { name: 'Log in again' })).toBeVisible();
    await expect(deadline(dashboard)).toBeVisible();
  });
});

test('shows saved data at once, and a log-in-again banner after the session ends', async ({ context, dashboard, mock }) => {
  await logIn(context);
  await dashboard.reload();
  await expect(deadline(dashboard)).toBeVisible();
  await expect(dashboard.getByText(/Checking/)).toBeHidden();
  mock.expireSession();
  await dashboard.reload();
  await expect(dashboard.getByText('Your session expired.')).toBeVisible();
  await expect(deadline(dashboard)).toBeVisible();
});

test('hostile announcements run nothing and contact no other server', async ({ context, dashboard }) => {
  await logIn(context);
  await dashboard.reload();
  const outside: string[] = [];
  dashboard.on('request', (request) => {
    const { protocol, host } = new URL(request.url());
    if (protocol.startsWith('http') && host !== 'purdue.brightspace.com') outside.push(request.url());
  });
  await dashboard.evaluate(() => (location.hash = '#/course/9001/announcements'));
  await expect(dashboard.getByText('Team Cog')).toBeVisible();
  await dashboard.waitForTimeout(300);
  expect(outside).toEqual([]);
  expect(await dashboard.evaluate(() => '__pwned' in window)).toBe(false);
});

test('the toolbar button opens one dashboard and then reuses it', async ({ context, dashboard }) => {
  await dashboard.close();
  const worker = context.serviceWorkers()[0]!;
  // Playwright can't press toolbar buttons, so fire the event the button fires.
  const click = () => worker.evaluate(() => (chrome.action.onClicked as unknown as { dispatch(): void }).dispatch());
  const opened = context.waitForEvent('page');
  await click();
  await (await opened).waitForLoadState();
  const count = context.pages().length;
  await click();
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(context.pages()).toHaveLength(count);
});

test('has no access to Gradescope, and asks it for nothing, until connected', async ({ context, dashboard, mock }) => {
  await logIn(context);
  await dashboard.reload();
  await expect(deadline(dashboard)).toBeVisible();
  const allowed = await dashboard.evaluate(() => chrome.permissions.contains({ origins: ['https://www.gradescope.com/*'] }));
  expect(allowed).toBe(false);
  expect(mock.requests.filter(({ path }) => /^\/(account|courses|login)/.test(path))).toEqual([]);
});

test.describe('Gradescope', () => {
  /**
   * Playwright can't press the browser's permission prompt. In this copy of the extension the
   * access is granted from the start, so asking for it succeeds right away.
   */
  const copy = mkdtempSync(join(tmpdir(), 'darkspace-extension-'));
  test.use({ extension: copy });
  test.beforeAll(() => {
    cpSync(EXTENSION, copy, { recursive: true });
    const file = join(copy, 'manifest.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    manifest.host_permissions.push(...manifest.optional_host_permissions);
    delete manifest.optional_host_permissions;
    writeFileSync(file, JSON.stringify(manifest));
  });
  test.afterAll(() => rmSync(copy, { recursive: true }));

  test('connects through a login tab, links a course, survives an expired session, and disconnects', async ({
    context,
    dashboard,
    mock,
  }) => {
    await logIn(context);
    await dashboard.reload();
    await dashboard.getByRole('link', { name: 'Settings', exact: true }).click();
    const opened = context.waitForEvent('page');
    await dashboard.getByRole('button', { name: 'Connect Gradescope' }).click();
    const tab = await opened;
    await tab.click('#gradescope-login');
    await tab.waitForURL('https://www.gradescope.com/account');
    await tab.close();
    await dashboard.bringToFront();
    await dashboard.evaluate(() => window.dispatchEvent(new Event('focus')));
    await dashboard.getByRole('combobox', { name: 'ROBO 101 Pretend Robotics' }).selectOption({ value: '9001' });
    const saved = () => dashboard.evaluate(async () => Object.keys(await chrome.storage.local.get(null)));
    if (process.env.SCREENSHOTS) await dashboard.screenshot({ path: `${process.env.SCREENSHOTS}/gradescope-settings.png`, fullPage: true });

    await dashboard.getByRole('link', { name: 'Dashboard' }).click();
    await expect(dashboard.getByRole('link', { name: 'Sensor lab' })).toBeVisible();
    await expect(dashboard.getByRole('link', { name: 'Rook endgames' })).toBeVisible();
    await expect(dashboard.getByText('Homework 3 - Emergency Stop')).toHaveCount(0);
    if (process.env.SCREENSHOTS) await dashboard.screenshot({ path: `${process.env.SCREENSHOTS}/gradescope-home.png`, fullPage: true });
    await dashboard.evaluate(() => (location.hash = '#/course/9001/assignments'));
    await expect(dashboard.getByText('9.5 / 10.0 · 95%')).toBeVisible();
    if (process.env.SCREENSHOTS) await dashboard.screenshot({ path: `${process.env.SCREENSHOTS}/gradescope-course.png`, fullPage: true });

    await dashboard.evaluate(() => (location.hash = '#/'));
    mock.expireGradescope();
    await dashboard.reload();
    await expect(dashboard.getByText("You're signed out of Gradescope.")).toBeVisible();
    await expect(dashboard.getByRole('link', { name: 'Sensor lab' })).toBeVisible();
    await expect(deadline(dashboard)).toBeVisible();
    if (process.env.SCREENSHOTS) await dashboard.screenshot({ path: `${process.env.SCREENSHOTS}/gradescope-signed-out.png`, fullPage: true });

    await dashboard.getByRole('link', { name: 'Settings', exact: true }).click();
    expect((await saved()).some((key) => key.startsWith('gradescope/'))).toBe(true);
    await dashboard.getByRole('button', { name: 'Disconnect Gradescope' }).click();
    await expect(dashboard.getByRole('button', { name: 'Connect Gradescope' })).toBeVisible();
    await expect.poll(async () => (await saved()).filter((key) => key.startsWith('gradescope/'))).toEqual([]);
    expect((await saved()).length).toBeGreaterThan(0);
    expect(new Set(mock.requests.map((request) => request.method))).toEqual(new Set(['GET']));
  });
});

test('screenshots', async ({ context, dashboard }) => {
  test.skip(!process.env.SCREENSHOTS, 'Set SCREENSHOTS=<directory> to save them.');
  const shot = (name: string) => dashboard.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png`, fullPage: true });
  await expect(dashboard.getByRole('button', { name: 'Log in to Brightspace' })).toBeVisible();
  await shot('signed-out');
  await logIn(context);
  for (const scheme of ['light', 'dark'] as const) {
    await dashboard.emulateMedia({ colorScheme: scheme });
    await dashboard.evaluate(() => (location.hash = '#/'));
    await dashboard.reload();
    await expect(deadline(dashboard)).toBeVisible();
    await expect(dashboard.getByText(/Checking/)).toBeHidden();
    await shot(`home-${scheme}`);
    for (const tab of ['grades', 'assignments', 'announcements', 'content']) {
      await dashboard.evaluate((name) => (location.hash = `#/course/${name === 'grades' ? 9007 : 9001}/${name}`), tab);
      await dashboard.waitForTimeout(400);
      await shot(`${tab}-${scheme}`);
      if (tab !== 'grades') continue;
      await dashboard.getByRole('button', { name: 'What if?' }).click();
      await dashboard.getByRole('button', { name: 'Add an item' }).click();
      await dashboard.getByLabel('Name of added item 1').fill('Final project');
      await shot(`what-if-${scheme}`);
      await dashboard.getByRole('button', { name: 'Start over' }).click();
      await dashboard.getByRole('button', { name: 'Done' }).click();
    }
  }
  for (const page of ['grades', 'settings']) {
    await dashboard.evaluate((name) => (location.hash = `#/${name}`), page);
    await dashboard.waitForTimeout(400);
    await shot(`page-${page}`);
    if (page === 'grades') {
      await dashboard.locator('summary').nth(2).click();
      await dashboard.waitForTimeout(300);
      await shot('page-grades-open');
    }
  }
  await dashboard.setViewportSize({ width: 420, height: 800 });
  await dashboard.evaluate(() => (location.hash = '#/'));
  await dashboard.waitForTimeout(300);
  await shot('home-narrow');
});
