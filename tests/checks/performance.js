// Measures response and page times with about 5,000 medicines and 10,000 batches.
// Needs the emulators ("npm run emulators"). Usage: node tests/checks/performance.js
import { chromium } from 'playwright-core';
import { start } from '../automated/helpers.js';
import { addDays, todayIn } from '../../shared/rules.js';

const MEDICINES = 5000;
const MOVEMENTS = 10000;
const app = await start('perf');
const { col, db, versionRef } = app;
const { Timestamp } = await import('firebase-admin/firestore');
const today = todayIn('Asia/Amman');
const stamp = Timestamp.now();
const staff = (await col.users.where('username', '==', 'rana.k').get()).docs[0].id;
const suppliers = ['amal', 'petra', 'amman', 'jhd'];
const categories = ['anti', 'pain', 'diab', 'resp', 'stom', 'alle', 'vita'];
const filled = performance.now();
const writer = db.bulkWriter({ throttling: false });
for (let i = 0; i < MEDICINES; i += 1) {
  const id = `m${i}`;
  writer.set(col.medicines.doc(id), { code: `P-${i}`, name: `Testmed ${String(i).padStart(4, '0')} 500mg Tablets`, categoryId: categories[i % 7], supplierId: suppliers[i % 4], activeIngredient: `Ingredient ${i % 600}`, strength: '500 mg', dosageForm: 'Tablet', price: 2.5, minimumStockLevel: 20, generalUse: 'Performance test record', storageConditions: 'Store below 25 °C', isActive: true, createdAt: stamp, updatedAt: stamp });
  for (let b = 0; b < 2; b += 1) writer.set(col.batches.doc(`${id}-${b}`), { medicineId: id, batchNumber: `B-${i}-${b}`, expiryDate: addDays(today, ((i * 7 + b * 211) % 700) - 20), quantity: (i * 13 + b * 5) % 60, createdAt: stamp, updatedAt: stamp });
}
for (let i = 0; i < MOVEMENTS; i += 1) {
  writer.set(col.movements.doc(), { medicineId: `m${i % MEDICINES}`, batchId: `m${i % MEDICINES}-0`, movementType: 'OUTGOING', quantity: 1 + (i % 5), reason: 'DISPENSED', supplierId: null, notes: '', userId: staff, movementDate: addDays(today, -(i % 60)), createdAt: Timestamp.fromMillis(stamp.toMillis() - i * 500_000) });
}
await writer.close();
await versionRef.set({ version: 2 });
console.log(`Saved ${MEDICINES} medicines, ${MEDICINES * 2} batches, ${MOVEMENTS} movements in ${((performance.now() - filled) / 1000).toFixed(0)} s (plus the sample data)\n`);

const users = { admin: await app.as('layla.h'), manager: await app.as('sami.n'), staff: await app.as('rana.k') };
let failed = false;
const row = (name, times, limit) => {
  const sorted = times.toSorted((a, b) => a - b);
  const worst = sorted.at(-1);
  if (worst > limit) failed = true;
  console.log(`${name.padEnd(52)} median ${(sorted[sorted.length >> 1] / 1000).toFixed(2)} s   slowest ${(worst / 1000).toFixed(2)} s   limit ${limit / 1000} s   ${worst <= limit ? 'OK' : 'TOO SLOW'}`);
};
async function api(name, who, path, limit, runs = 7) {
  const times = [];
  for (let i = 0; i < runs; i += 1) {
    const t = performance.now();
    const r = await users[who].get(`/api${path}`);
    times.push(performance.now() - t);
    if (r.status !== 200) throw new Error(`${path}: ${r.status} ${r.code}`);
  }
  row(name, times, limit);
}
console.log('Server answers');
await api('First dashboard after a server start (cold)', 'admin', '/dashboard', 3000, 1);
await api('Admin dashboard', 'admin', '/dashboard', 3000);
await api('Manager dashboard', 'manager', '/dashboard', 3000);
await api('Staff dashboard', 'staff', '/dashboard', 3000);
await api('Search by name', 'staff', '/medicines?q=testmed%204321', 5000);
await api('Search by active ingredient', 'staff', '/medicines?q=ingredient%20599', 5000);
await api('Medicine page with its alternatives', 'staff', '/medicines/m10', 5000);
await api('Current stock report (all medicines)', 'manager', '/reports/current-stock', 5000);
await api('Low-stock report', 'manager', '/reports/low-stock', 5000);
await api('Expiry report', 'manager', '/reports/expiry', 5000);
await api('Movement report, 60 days', 'manager', `/reports/movements?from=${addDays(today, -60)}&to=${today}`, 5000);
{
  const times = await Promise.all(Array.from({ length: 30 }, async (_, i) => {
    const t = performance.now();
    await users[['admin', 'manager', 'staff'][i % 3]].get('/api/dashboard');
    return performance.now() - t;
  }));
  row('30 dashboards requested at the same moment', times, 3000);
}

console.log('\nPages in Chrome, from opening the address until the content is drawn');
const browser = await chromium.launch({ channel: 'chrome' });
for (const [name, username, path, ready, limit] of [
  ['Admin dashboard', 'layla.h', '/dashboard', '.stat', 3000], ['Manager dashboard', 'sami.n', '/dashboard', '.stat', 3000], ['Staff dashboard', 'rana.k', '/dashboard', '.stat', 3000],
  ['Medicine Inventory', 'sami.n', '/medicines', 'tbody tr', 3000], ['Low-Stock Alerts', 'sami.n', '/alerts/low-stock', 'tbody tr', 3000], ['Expiry Alerts', 'sami.n', '/alerts/expiry', 'tbody tr', 3000],
  ['Reorder List', 'sami.n', '/reorder', 'tbody tr', 3000], ['Movement History', 'sami.n', '/movements/history', 'tbody tr', 3000], ['Current stock report', 'sami.n', '/reports/current-stock', 'tbody tr', 5000],
]) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1024 } });
  const [cookieName, ...value] = users[{ 'layla.h': 'admin', 'sami.n': 'manager', 'rana.k': 'staff' }[username]].cookie().split('=');
  await context.addCookies([{ name: cookieName, value: value.join('='), url: app.base }]);
  const times = [];
  for (let i = 0; i < 3; i += 1) {
    const page = await context.newPage();
    const t = performance.now();
    await page.goto(app.base + path, { waitUntil: 'commit' });
    await page.waitForSelector(`main ${ready}`);
    await page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); }));
    times.push(performance.now() - t);
    await page.close();
  }
  row(name, times, limit);
  await context.close();
}
await browser.close();
await app.stop();
process.exit(failed ? 1 : 0);
