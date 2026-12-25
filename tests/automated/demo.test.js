// Tests the demo for GitHub Pages: built files, served under /medora without any server code.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'dist-demo');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const problems = [];
let base; let server; let browser;

before(async () => {
  execFileSync(process.execPath, ['scripts/build-demo.js'], { cwd: root });
  // Like GitHub Pages: only files under /medora/, and 404.html for every other address.
  server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    const file = path.join(out, pathname.replace(/^\/medora\//, '').replace(/^$/, 'index.html'));
    const found = pathname.startsWith('/medora/') && fs.existsSync(file) && fs.statSync(file).isFile();
    res.writeHead(found ? 200 : 404, { 'content-type': TYPES[found ? path.extname(file) : '.html'] });
    fs.createReadStream(found ? file : path.join(out, '404.html')).pipe(res);
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}/medora`;
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

async function open(role, size = { width: 1440, height: 1024 }) {
  const page = await (await browser.newContext({ viewport: size })).newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (e) => problems.push(`${page.url()} ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) problems.push(`${page.url()} ${m.text()}`); });
  page.on('request', (r) => { if (!r.url().startsWith(`${base}/`) && !/^(data|blob):/.test(r.url())) problems.push(`Request outside the demo: ${r.url()}`); });
  await page.goto(`${base}/`);
  if (role) { await page.locator('.demo-bar').getByRole('button', { name: role, exact: true }).click(); await page.locator('.topbar h1', { hasText: 'Dashboard' }).waitFor(); }
  return page;
}
const title = (page, text) => page.locator('.topbar h1', { hasText: text }).waitFor();
const api = (page, method, url, body) => page.evaluate(async ([m, u, b]) => {
  const r = await fetch(`/api${u}`, { method: m, headers: { 'X-Requested-With': 'medora' }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, data: r.status === 204 ? null : await r.json() };
}, [method, url, body]);
const outgoing = async (page, medicineId, quantity, extra = {}) => {
  const { data } = await api(page, 'GET', `/medicines/${medicineId}`);
  const { data: { today } } = await api(page, 'GET', '/options');
  return { requestId: crypto.randomUUID(), medicineId, batchId: data.batches[0].batchId, quantity, reason: 'DISPENSED', movementDate: today, notes: '', ...extra };
};

describe('demo', { concurrency: 3 }, () => {
test('every menu page opens for each role, also when the address is opened directly', async () => {
  await Promise.all([['Admin', 11], ['Manager', 9], ['Staff', 6]].map(async ([role, atLeast]) => {
    const page = await open(role);
    const links = await page.locator('.nav a').evaluateAll((all) => all.map((a) => a.href));
    assert.ok(links.length >= atLeast, `${role} has ${links.length} links`);
    for (const link of links) {
      assert.ok(link.startsWith(`${base}/`), link);
      await page.goto(link);
      await page.locator('#main .card, #main table').first().waitFor();
      assert.equal(await page.getByText('Something went wrong').count(), 0, link);
    }
    if (role === 'Staff') { await page.goto(`${base}/users`); await title(page, 'Access Denied'); }
    await page.context().close();
  }));
});

test('stock rules hold: limits, expired batches, double submits, 20 requests at once', async () => {
  const page = await open('Staff');
  const before = (await api(page, 'GET', '/medicines/ibu-400')).data.medicine.availableQuantity;
  const sale = await outgoing(page, 'ibu-400', 5);
  assert.equal((await api(page, 'POST', '/movements/outgoing', sale)).status, 201);
  assert.equal((await api(page, 'POST', '/movements/outgoing', sale)).status, 201);
  assert.equal((await api(page, 'GET', '/medicines/ibu-400')).data.medicine.availableQuantity, before - 5, 'the same form moves stock once');
  assert.equal((await api(page, 'POST', '/movements/outgoing', await outgoing(page, 'ibu-400', 9999))).data.error.code, 'NOT_ENOUGH_STOCK');
  assert.equal((await api(page, 'POST', '/movements/outgoing', await outgoing(page, 'dic-50', 1))).data.error.code, 'EXPIRED_BATCH_BLOCKED');
  const many = await Promise.all(Array.from({ length: 20 }, () => outgoing(page, 'bru-400', 1)));
  const answers = await Promise.all(many.map((m) => api(page, 'POST', '/movements/outgoing', m)));
  assert.equal(answers.filter((a) => a.status === 201).length, 8, 'only the 8 boxes in stock are issued');
  assert.equal((await api(page, 'GET', '/medicines/bru-400')).data.medicine.availableQuantity, 0);
  const history = await api(page, 'GET', '/movements?limit=5');
  assert.equal(history.data.items.length, 5);
  const more = await api(page, 'GET', `/movements?limit=5&after=${history.data.next}`);
  assert.ok(!more.data.items.some((m) => history.data.items.some((n) => n.movementId === m.movementId)), 'pages do not repeat');
  for (const [method, url] of [['GET', '/users'], ['GET', '/reports/current-stock'], ['POST', '/medicines']]) assert.equal((await api(page, method, url, method === 'POST' ? {} : undefined)).status, 403, url);
  await page.context().close();
});

test('changes stay after a reload, work in a second tab, and Reset demo restores the data', async () => {
  const page = await open('Admin');
  assert.equal((await api(page, 'POST', '/categories', { categoryName: 'Demo category' })).status, 201);
  await page.goto(`${base}/settings`);
  await title(page, 'Settings');
  const names = async (p) => (await api(p, 'GET', '/options')).data.categories.map((c) => c.name);
  assert.ok((await names(page)).includes('Demo category'));
  const second = await page.context().newPage();
  await second.goto(`${base}/dashboard`);
  await title(second, 'Admin Dashboard');
  await api(second, 'POST', '/categories', { categoryName: 'From tab two' });
  assert.ok((await names(page)).includes('From tab two'));
  await second.close();
  await page.locator('.demo-bar').getByRole('button', { name: 'Reset demo' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Reset demo' }).click();
  await page.locator('.login form').waitFor();
  await page.locator('.demo-bar').getByRole('button', { name: 'Admin', exact: true }).click();
  await title(page, 'Admin Dashboard');
  assert.ok(!(await names(page)).includes('Demo category'));
  await page.context().close();
});

test('accounts: a new user can sign in, a wrong password and a disabled account cannot', async () => {
  const page = await open('Admin');
  const password = `Demo-${crypto.randomUUID()}1a`;
  const created = await api(page, 'POST', '/users', { username: 'demo.user', fullName: 'Demo User', roleId: 'STAFF', password });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.ok(!(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes(password), 'the password is not stored as text');
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.locator('.login form').waitFor();
  assert.equal((await api(page, 'POST', '/auth/login', { username: 'demo.user', password: 'wrong-pass1' })).data.error.code, 'BAD_CREDENTIALS');
  assert.equal((await api(page, 'POST', '/auth/login', { username: 'demo.user', password })).status, 200);
  await page.reload();
  await title(page, 'Staff Dashboard');
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.locator('.demo-bar').getByRole('button', { name: 'Admin', exact: true }).click();
  await title(page, 'Admin Dashboard');
  assert.equal((await api(page, 'POST', `/users/${created.data.userId}/disable`)).status, 200);
  await api(page, 'POST', '/auth/logout');
  assert.equal((await api(page, 'POST', '/auth/login', { username: 'demo.user', password })).data.error.code, 'ACCOUNT_DISABLED');
  await page.context().close();
});

test('laptop width: bar numbers stay inside their cards, the language button is not covered', async () => {
  for (const role of ['Admin', 'Manager', 'Staff']) {
    const page = await open(null, { width: 1280, height: 720 });
    const [bar, language] = [await page.locator('.demo-bar').boundingBox(), await page.locator('.lang').boundingBox()];
    assert.ok(language.y >= bar.y + bar.height, 'language button');
    await page.locator('.demo-bar').getByRole('button', { name: role, exact: true }).click();
    await page.locator('.bars strong').first().waitFor();
    for (const width of [1280, 1120]) {
      await page.setViewportSize({ width, height: 720 });
      const outside = await page.locator('.bars strong').evaluateAll((all) => all.filter((n) => n.getBoundingClientRect().right > n.closest('.card').getBoundingClientRect().right - 10).length);
      assert.equal(outside, 0, `${role} ${width}`);
    }
    await page.context().close();
  }
});

test('Arabic, phone and tablet width fit', async () => {
  for (const width of [375, 768, 1440]) {
    const page = await open('Admin', { width, height: 812 });
    const over = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(await over() <= 0, `${width}`);
    await page.locator('.lang').click();
    await page.locator('html[dir=rtl] .demo-bar', { hasText: 'نسخة تجريبية' }).waitFor();
    assert.ok(await over() <= 0, `${width} Arabic`);
    await page.context().close();
  }
});
});
test('no errors, and nothing is requested outside the demo', () => assert.deepEqual(problems, []));
