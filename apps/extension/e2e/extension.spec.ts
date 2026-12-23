import { startMock, type MockOptions, type MockServer } from '@darkspace/mock';
import { chromium, expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const EXTENSION = fileURLToPath(new URL('../dist', import.meta.url));
const HOME = 'https://purdue.brightspace.com/d2l/home';

/** The built extension in a real browser, with purdue.brightspace.com pointed at the mock. */
const test = base.extend<{ mockOptions: MockOptions; mock: MockServer; context: BrowserContext; dashboard: Page }>({
  mockOptions: [{ sameSite: 'Strict' }, { option: true }],
  mock: async ({ mockOptions }, use) => {
    const mock = await startMock({ https: true, ...mockOptions });
    await use(mock);
    await mock.close();
  },
  context: async ({ mock }, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      ignoreHTTPSErrors: true,
      viewport: { width: 1280, height: 860 },
      args: [
        `--disable-extensions-except=${EXTENSION}`,
        `--load-extension=${EXTENSION}`,
        // Everything that isn't the mock fails to resolve, so nothing can leave the machine.
        `--host-resolver-rules=MAP purdue.brightspace.com:443 127.0.0.1:${mock.port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`,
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
