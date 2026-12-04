// Browser smoke test of the built app (dist/) in demo mode. Run `npm run build` first.
//
// For light and dark mode it signs in as the kid, a parent and the admin, opens each of
// their pages, and fails on any page error or console error. In light mode it also runs
// the quest flow end to end: Approve all closes the one-time quests, Undo reopens them,
// a new weekly quest saves `repeat: 'weekly'`, and the kid's board shows the locks.
//
// Exit codes: 0 passed, 1 failed, 2 skipped (Playwright or its Chromium isn't installed:
// `npm ci`, then `npx playwright install chromium`). Screenshots go to .smoke/.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const OUT = '.smoke';
const SKIP = 2;

let chromium;
try {
  // createRequire also finds a machine-wide Playwright (NODE_PATH) when the local one is missing
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.log('smoke: skipped, Playwright is not installed (npm ci)');
  process.exit(SKIP);
}

let browser;
try {
  browser = await chromium.launch();
} catch (e) {
  console.log(`smoke: skipped, Chromium could not start (npx playwright install chromium)\n${String(e.message).split('\n')[0]}`);
  process.exit(SKIP);
}

mkdirSync(OUT, { recursive: true });
const server = await preview({ preview: { port: 4179, strictPort: false }, logLevel: 'silent' });
const base = `${server.resolvedUrls.local[0]}?demo`; // .../quest-tracker/?demo

const failures = [];
const fail = (msg) => failures.push(msg);
const expect = (cond, msg) => cond || fail(msg);

const PAGES = {
  Sam: ['/', '/history'],
  Mom: ['/', '/approvals', '/quests', '/quests/new', '/quests/new/blank', '/quests/q_laundry', '/ledger', '/family'],
  Ron: ['/admin'],
};

async function signIn(page, name) {
  await page.goto(base);
  const switcher = page.getByText('Switch person');
  if (await switcher.isVisible().catch(() => false)) await switcher.click();
  await page.getByText(name, { exact: true }).first().click();
  await page.waitForTimeout(200);
}

const demoData = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('qt-demo-v1')));
const questActive = async (page, id) => (await demoData(page)).quests.find((q) => q.id === id)?.active;

async function questFlow(page) {
  await signIn(page, 'Mom');
  await page.goto(`${base}#/approvals`);
  await page.getByRole('button', { name: /approve all/i }).first().click();
  await page.waitForTimeout(200);
  expect((await questActive(page, 'q_dishes')) === false, 'flow: approving a one-time quest should close it');
  expect((await questActive(page, 'q_laundry')) === true, 'flow: approving a weekly quest should leave it active');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(200);
  expect((await questActive(page, 'q_dishes')) === true, 'flow: Undo should reopen the one-time quest');
  await page.getByRole('button', { name: /approve all/i }).first().click();
  await page.waitForTimeout(200);

  await page.goto(`${base}#/quests/new/blank`);
  expect((await page.locator('#qt-title').inputValue()) === '', 'flow: "Start from scratch" should open an empty form');
  await page.locator('#qt-title').fill('Smoke test quest');
  await page.locator('#qt-reward').fill('1');
  await page.getByRole('checkbox', { name: /repeatable/i }).check();
  await page.getByRole('radio', { name: 'Weekly' }).click();
  await page.getByRole('button', { name: 'Save quest' }).click();
  await page.waitForTimeout(200);
  const saved = (await demoData(page)).quests.find((q) => q.title === 'Smoke test quest');
  expect(saved?.repeat === 'weekly' && saved?.oncePerDay === false, `flow: new weekly quest saved as ${JSON.stringify(saved)}`);

  await signIn(page, 'Sam');
  await page.waitForTimeout(200);
  expect(await page.getByText('Done for this week · back Sunday').isVisible(), 'flow: approved weekly quest should be locked until Sunday');
  expect(await page.getByText('Done for today · back tomorrow').first().isVisible(), 'flow: approved daily quest should be locked until tomorrow');
  expect(!(await page.getByRole('heading', { name: 'Do the dishes' }).isVisible()), 'flow: closed one-time quest should leave the kid board');
  await page.screenshot({ path: `${OUT}/flow-kid.png` });
}

try {
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 400, height: 860 }, colorScheme: scheme });
    let where = 'start';
    page.on('pageerror', (e) => fail(`${scheme} ${where}: page error: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && fail(`${scheme} ${where}: console error: ${m.text()}`));

    await page.goto(base);
    await page.evaluate(() => localStorage.clear());
    for (const [name, routes] of Object.entries(PAGES)) {
      where = `${name} sign-in`;
      await signIn(page, name);
      for (const route of routes) {
        where = `${name} #${route}`;
        await page.goto(`${base}#${route}`);
        await page.waitForTimeout(150);
        expect(await page.locator('main').first().isVisible().catch(() => false), `${scheme} ${where}: nothing rendered`);
        await page.screenshot({ path: `${OUT}/${scheme}-${name}${route.replace(/\//g, '_')}.png` });
      }
    }
    if (scheme === 'light') {
      where = 'quest flow';
      await page.evaluate(() => localStorage.clear());
      await questFlow(page);
    }
    await page.close();
  }
} catch (e) {
  fail(`crashed: ${e.message}`);
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (failures.length) {
  console.log(`smoke: FAILED (${failures.length})\n- ${failures.join('\n- ')}\nScreenshots in ${OUT}/`);
  process.exit(1);
}
console.log(`smoke: passed (light + dark, every page, quest flow). Screenshots in ${OUT}/`);
process.exit(0);
