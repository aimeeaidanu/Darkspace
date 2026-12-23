import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/** Retakes the page's screenshots from the demo. Needs `pnpm dev` running. */
const SITE = 'http://localhost:4320';
const directory = fileURLToPath(new URL('../public/shots/', import.meta.url));

const shots: { name: string; hash: string; width: number; height: number; cut?: boolean }[] = [
  { name: 'home', hash: '#/', width: 1180, height: 800 },
  // Narrow windows, starting at the course's name.
  ...([['grades', 9007, 790], ['assignments', 9001, 710], ['announcements', 9001, 540], ['content', 9001, 480]] as const).map(([name, id, height]) => ({
    name,
    hash: `#/course/${id}/${name}`,
    width: 470,
    height,
    cut: true,
  })),
];

const browser = await chromium.launch();
for (const { name, hash, width, height, cut = false } of shots) {
  const page = await browser.newPage({ viewport: { width, height: height + 400 }, deviceScaleFactor: 2 });
  // A weekday afternoon, so what's due reads the same every time.
  await page.clock.setFixedTime(new Date('2026-11-10T14:00:00'));
  await page.goto(`${SITE}/demo/${hash}`);
  await page.getByText('Updated').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const y = cut ? (await page.locator('h1').boundingBox())!.y - 26 : 0;
  await page.screenshot({ path: `${directory}${name}.png`, clip: { x: 0, y, width, height } });
  await page.close();
}

const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(SITE);
await page.waitForTimeout(4000);
await page.screenshot({ path: `${directory}../og.png` });
await browser.close();
