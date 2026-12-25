// Takes a screenshot of every screen at the mockup size and compares it with the mockups.
// Usage: node tests/checks/screens.js <mockup folder with 1.png to 19.png> <output folder>
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
const [, , mocks, out] = process.argv;
const base = process.env.BASE ?? 'http://127.0.0.1:8080';
fs.mkdirSync(out, { recursive: true });
const { accounts } = JSON.parse(fs.readFileSync(new URL('../../scripts/dev-accounts.json', import.meta.url)));
const SCREENS = [
  [1, 'sami.n', '/medicines/new'], [2, 'sami.n', '/alternatives?id=bru-400'], [3, 'layla.h', '/dashboard'], [4, 'sami.n', '/dashboard'], [5, 'rana.k', '/dashboard'], [6, 'layla.h', '/alerts/expiry'],
  [7, null, '/login', async (p) => { await p.fill('input[type=password]', 'wrongpas'); await p.fill('input:not([type])', 'layla.haddad').catch(() => p.fill('input >> nth=0', 'layla.haddad')); await p.click('button[type=submit]'); await p.waitForSelector('.error-box:not([hidden])'); }],
  [8, null, '/login'], [9, 'layla.h', '/alerts/low-stock'], [10, 'sami.n', '/medicines/nur-400?from=alternatives'], [11, 'layla.h', '/medicines'], [12, 'sami.n', '/reorder'], [13, 'layla.h', '/reports/current-stock'],
  [14, 'layla.h', '/settings'], [15, 'layla.h', '/movements/history'], [16, 'layla.h', '/movements/incoming'],
  [17, 'layla.h', '/movements/outgoing?medicine=aug-1g', async (p) => { await p.fill('input[inputmode=numeric] >> nth=1', '12'); await p.waitForSelector('.error:visible', { timeout: 5000 }); }],
  [18, 'layla.h', '/suppliers'], [19, 'layla.h', '/users', async (p) => { await p.click('#role'); }],
];
const browser = await chromium.launch({ channel: 'chrome' });
async function session(username) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1024 }, reducedMotion: 'reduce' });
  if (username) {
    const r = await context.request.post(`${base}/api/auth/login`, { headers: { 'x-requested-with': 'medora' }, data: { username, password: accounts.find((a) => a.username === username).password } });
    if (!r.ok()) throw new Error(`login ${username} ${r.status()}`);
  }
  return context;
}
const problems = [];
await Promise.all([null, 'layla.h', 'sami.n', 'rana.k'].map(async (username) => {
  const context = await session(username);
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/401/.test(m.text())) problems.push(`${page.url()} ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${page.url()} ${e.stack}`));
  for (const [n, who, path, act] of SCREENS.filter((s) => s[1] === username)) {
    try {
      await page.setViewportSize({ width: 1440, height: 1024 });
      await page.goto(base + path);
      await page.waitForSelector('main .card, main.card');
      await page.evaluate(() => document.fonts.ready);
      await act?.(page);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(250);
      await page.evaluate(() => document.activeElement?.blur());
      const box = who && await page.locator('main').boundingBox();
      if (box && (box.x !== 248 || box.width < 1100)) problems.push(`${n} ${path} content area is misplaced: ${JSON.stringify(box)}`);
      const shot = PNG.sync.read(await page.screenshot({ path: `${out}/${n}.png` }));
      const mock = PNG.sync.read(fs.readFileSync(`${mocks}/${n}.png`));
      const diff = new PNG({ width: 1440, height: 1024 });
      const wrong = pixelmatch(mock.data, shot.data, diff.data, 1440, 1024, { threshold: 0.2 });
      fs.writeFileSync(`${out}/${n}-diff.png`, PNG.sync.write(diff));
      const sizes = [];
      for (const [w, h] of [[768, 1024], [375, 812]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(60);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (over > 0) sizes.push(`${w}px overflows by ${over}`);
        if (w === 375) await page.screenshot({ path: `${out}/${n}-phone.png` });
      }
      console.log(String(n).padStart(2), path.padEnd(38), `${((wrong / (1440 * 1024)) * 100).toFixed(2)}% different`, sizes.join(', '));
    } catch (e) { problems.push(`${n} ${path} ${String(e.message).slice(0, 300)}`); }
  }
  await context.close();
}));
await browser.close();
if (problems.length) { console.log('PROBLEMS\n' + problems.join('\n')); process.exitCode = 1; }
