// Clicks through the real screens in Chrome, against the real server and an emulator database.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { start } from './helpers.js';
import { addDays, todayIn } from '../../shared/rules.js';

let app; let browser; const problems = [];
const shots = process.env.UI_SHOTS;
before(async () => { app = await start('ui'); browser = await chromium.launch({ channel: 'chrome' }); });
after(async () => { await browser?.close(); await app?.stop(); });

async function open(username, size = { width: 1440, height: 1024 }) {
  const context = await browser.newContext({ viewport: size, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => problems.push(`${page.url()} ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push(`${page.url()} ${m.text()}`); });
  if (username) await signIn(page, username, app.accounts[username].password);
  return page;
}
async function signIn(page, username, password) {
  await page.goto(`${app.base}/login`);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
const title = (page, text) => page.locator('.topbar h1', { hasText: text }).waitFor();
const toast = (page, text) => page.locator('.toast', { hasText: text }).first().waitFor();
const shown = (day) => day.split('-').reverse().join(' / ');
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const today = todayIn('Asia/Amman');

describe('workflows', { concurrency: 3 }, () => {
test('a medicine is added, received and issued, and a double click moves stock once', async () => {
  const page = await open('layla.h');
  await title(page, 'Admin Dashboard');
  await page.getByRole('link', { name: 'Medicine Inventory' }).click();
  await page.getByRole('link', { name: '+ Add Medicine' }).click();
  await title(page, 'Add Medicine');
  await page.getByRole('button', { name: 'Save Medicine' }).click();
  assert.ok(await page.locator('.error:visible').count() >= 4, 'empty required fields are marked');
  await page.getByLabel('Medicine name *').fill('Uitest 5mg Tablets');
  await page.getByLabel('Medicine code *').fill('UIT-5');
  await page.getByLabel('Category').selectOption({ label: 'Pain relief' });
  await page.getByLabel('Supplier').selectOption({ label: 'Petra Drug Co.' });
  await page.getByLabel('Active ingredient *').fill('Testine');
  await page.getByLabel('Strength *').fill('5 mg');
  await page.getByLabel('Dosage form *').selectOption('Tablet');
  await page.getByLabel('Price (JOD)').fill('1.25');
  await page.getByRole('button', { name: 'Save Medicine' }).click();
  await title(page, 'Medicine Information');

  await page.goto(`${app.base}/movements/incoming`);
  await page.getByLabel('Medicine', { exact: true }).fill('Uitest');
  await page.locator('.options li', { hasText: 'Uitest' }).click();
  await page.getByLabel('Batch number').fill('UI-1');
  await page.getByLabel('Expiry date').fill(shown(addDays(today, -3)));
  await page.getByLabel('Quantity').fill('50');
  await page.getByRole('button', { name: 'Save Movement' }).click();
  await page.locator('.error:visible').first().waitFor();
  await page.getByLabel('Expiry date').fill(shown(addDays(today, 200)));
  await page.getByRole('button', { name: 'Save Movement' }).click();
  await toast(page, '50 units added to batch UI-1');

  await page.goto(`${app.base}/movements/outgoing`);
  await page.getByLabel('Medicine', { exact: true }).fill('Uitest');
  await page.locator('.options li', { hasText: 'Uitest' }).click();
  await page.getByLabel('Batch', { exact: true }).locator('option', { hasText: 'UI-1' }).waitFor({ state: 'attached' });
  await page.getByLabel('Quantity').fill('60');
  await page.locator('.error:visible', { hasText: 'Only 50 available' }).waitFor();
  await page.getByLabel('Quantity').fill('7');
  await page.getByRole('button', { name: 'Save Movement' }).dblclick();
  await toast(page, '7 units recorded as outgoing');
  const [medicine] = (await app.col.medicines.where('code', '==', 'UIT-5').get()).docs;
  const [batch] = (await app.col.batches.where('medicineId', '==', medicine.id).get()).docs;
  assert.equal(batch.data().quantity, 43);
  assert.equal((await app.col.movements.where('medicineId', '==', medicine.id).get()).size, 2);
  await page.context().close();
});

test('users: a new account works at once and disabling it ends its session', async () => {
  const page = await open('layla.h');
  await title(page, 'Admin Dashboard');
  await page.getByRole('link', { name: 'User Management' }).click();
  await page.getByLabel('Full name', { exact: true }).fill('Test Person');
  await page.getByLabel('Username', { exact: true }).fill('test.person');
  await page.getByLabel('Password').fill('Testing-2468');
  await page.getByLabel('Role', { exact: true }).first().click();
  await page.getByRole('option', { name: 'Pharmacy Staff' }).click();
  await page.getByRole('button', { name: 'Save User' }).click();
  await toast(page, 'User added');
  const other = await open();
  await signIn(other, 'test.person', 'Testing-2468');
  await title(other, 'Staff Dashboard');
  const row = page.locator('tbody tr', { hasText: 'test.person' });
  await row.getByRole('button', { name: 'Disable' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Disable' }).click();
  await toast(page, 'Account disabled');
  await other.getByRole('link', { name: 'Low-Stock Alerts' }).click();
  await other.getByRole('button', { name: 'Sign in' }).waitFor();
  await page.context().close(); await other.context().close();
});

test('suppliers, categories and settings are saved', async () => {
  const page = await open('layla.h');
  await title(page, 'Admin Dashboard');
  await page.getByRole('link', { name: 'Suppliers' }).click();
  await page.getByLabel('Company name', { exact: true }).fill('Uitest Supply');
  await page.getByLabel('Phone').fill('+962 6 555 0999');
  await page.getByLabel('Email').fill('hello@uitest.example');
  await page.getByRole('button', { name: 'Save Supplier' }).click();
  await toast(page, 'Supplier added');
  await page.locator('tbody tr', { hasText: 'Uitest Supply' }).getByRole('button', { name: 'Delete' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Delete' }).click();
  await toast(page, 'Supplier deleted');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('New category').fill('Uitest category');
  await page.getByRole('button', { name: '+ Add' }).click();
  await toast(page, 'Category added');
  await page.getByLabel('Near-expiry warning period (days)').fill('60');
  await page.getByRole('button', { name: 'Save Settings' }).click();
  await toast(page, 'Settings saved');
  await page.goto(`${app.base}/dashboard`);
  await page.getByText('within 60 days').waitFor();
  assert.equal((await app.settingsRef.get()).data().nearExpiryWarningDays, 60);
  await page.context().close();
});

test('every menu link and quick action opens a working page for each role', async () => {
  await Promise.all(['layla.h', 'sami.n', 'rana.k'].map(async (username) => {
    const page = await open(username);
    await title(page, 'Dashboard');
    const links = await page.locator('.nav a, .quick a, a.stat').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')))]);
    assert.ok(links.length >= 8);
    for (const href of links) {
      await page.goto(app.base + href);
      await page.locator('main .card').first().waitFor();
      const heading = await page.locator('.topbar h1').textContent();
      assert.ok(!/not found|Denied|wrong/i.test(heading), `${username} ${href}: ${heading}`);
    }
    if (username === 'rana.k') {
      for (const path of ['/users', '/settings', '/suppliers', '/reports/current-stock', '/medicines/new', '/reorder']) { await page.goto(app.base + path); await title(page, 'Access Denied'); }
    }
    await page.context().close();
  }));
});

test('Arabic is right to left and fits; the phone menu opens', async () => {
  const page = await open('layla.h');
  await title(page, 'Admin Dashboard');
  await page.locator('.lang').click();
  await page.waitForFunction(() => document.documentElement.dir === 'rtl' && document.querySelector('main .card'));
  for (const [i, path] of ['/dashboard', '/medicines', '/movements/outgoing', '/movements/history', '/users', '/reports/current-stock', '/settings', '/alerts/expiry'].entries()) {
    await page.setViewportSize({ width: 1440, height: 1024 });
    await page.goto(app.base + path);
    await page.locator('main .card').first().waitFor();
    if (shots) await page.screenshot({ path: `${shots}/ar-${i}.png` });
    for (const width of [1440, 768, 375]) { await page.setViewportSize({ width, height: 900 }); assert.ok(await overflow(page) <= 0, `${path} overflows at ${width}px`); }
  }
  await page.locator('.menu-button').click();
  await page.locator('.sidebar .nav a').first().waitFor({ state: 'visible' });
  if (shots) await page.screenshot({ path: `${shots}/ar-menu.png` });
  await page.context().close();
});

});
test('an alternative opens its information page with the safety note (FR-27, FR-34)', async () => {
  const page = await open('rana.k');
  await title(page, 'Staff Dashboard');
  await page.getByRole('link', { name: 'Alternatives Finder' }).click();
  await page.getByPlaceholder('Type a medicine name or active ingredient').fill('Brufen 400mg');
  await page.getByRole('button', { name: 'Find Alternatives' }).click();
  await page.locator('tbody tr', { hasText: 'Nurofen' }).getByRole('link').click();
  await title(page, 'Medicine Information');
  await page.locator('main h2', { hasText: 'Nurofen 400mg Tablets' }).waitFor();
  await page.getByText('It is not medical advice').waitFor();
  await page.context().close();
});
// Signing out ends every session of that user, so this one runs after the others.
test('reports, export, print, search, bell and sign out', async () => {
  const page = await open('sami.n');
  await title(page, 'Manager Dashboard');
  await page.evaluate(() => { window.print = () => { window.printed = true; }; });
  await page.getByRole('link', { name: 'Reports' , exact: true }).click();
  await page.getByLabel('Stock status').selectOption({ label: 'Out of stock' });
  const before = await page.locator('tbody tr').count();
  await page.getByRole('button', { name: 'Generate' }).click();
  await page.waitForFunction((n) => document.querySelectorAll('tbody tr').length < n, before);
  await page.getByRole('button', { name: 'Print report' }).click();
  assert.equal(await page.evaluate(() => window.printed), true);
  await page.getByRole('link', { name: 'Reorder List' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export list' }).click()]);
  assert.match(fs.readFileSync(await file.path(), 'utf8'), /Glucophage/);
  await page.locator('.topbar input').fill('ibuprofen');
  await page.locator('.topbar input').press('Enter');
  await title(page, 'Medicine Inventory');
  await page.locator('tbody tr', { hasText: 'Nurofen' }).waitFor();
  await page.getByRole('button', { name: 'Alerts' }).click();
  await page.locator('.popover a').first().waitFor();
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
  await page.goto(`${app.base}/medicines`);
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
  await page.context().close();
});

test('no page logged an error', () => assert.deepEqual(problems, []));
