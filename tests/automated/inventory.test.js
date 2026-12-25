import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';
import { addDays, todayIn } from '../../shared/rules.js';
let s; let admin; let manager; let staff; const today = todayIn('Asia/Amman');
before(async () => { s = await start('stock'); [admin, manager, staff] = await Promise.all(['layla.h', 'sami.n', 'rana.k'].map(s.as)); });
after(() => s.stop());

const medicine = (code, extra = {}) => ({ name: `Test ${code}`, code, activeIngredient: 'Testol', strength: '5 mg', dosageForm: 'Tablet', minimumStockLevel: 10, ...extra });
const add = async (code, extra) => (await manager.post('/api/medicines', medicine(code, extra))).data.medicineId;
const receive = (medicineId, batchNumber, days, quantity, extra) => staff.post('/api/movements/incoming', { requestId: s.id(), medicineId, supplierId: 'amal', batchNumber, expiryDate: addDays(today, days), quantity, movementDate: today, ...extra });
const issue = (medicineId, batchId, quantity, extra) => staff.post('/api/movements/outgoing', { requestId: s.id(), medicineId, batchId, quantity, movementDate: today, reason: 'DISPENSED', ...extra });
const info = async (id) => (await staff.get(`/api/medicines/${id}`)).data;
const expire = (batchId) => s.db.runTransaction(async (tx) => { tx.update(s.col.batches.doc(batchId), { expiryDate: addDays(today, -1), updatedAt: s.now() }); s.bumpVersion(tx); });

test('medicines: unique code, default minimum, edit, deactivate keeps history', async () => {
  const id = await add('T-1', { minimumStockLevel: '' });
  assert.equal((await info(id)).medicine.minimumStockLevel, 10);
  assert.equal((await manager.post('/api/medicines', medicine('t-1'))).fields.code.code, 'CODE_EXISTS');
  assert.equal((await manager.post('/api/medicines', medicine('T-1X', { supplierId: 'ghost' }))).fields.supplierId.code, 'SUPPLIER_NOT_FOUND');
  assert.equal((await manager.put(`/api/medicines/${id}`, medicine('T-1', { name: 'Renamed' }))).status, 200);
  await receive(id, 'B1', 100, 5);
  assert.equal((await manager.post(`/api/medicines/${id}/deactivate`)).status, 200);
  assert.equal((await receive(id, 'B2', 100, 5)).fields.medicineId.code, 'MEDICINE_INACTIVE');
  const { medicine: m, batches } = await info(id);
  assert.deepEqual([m.name, m.isActive, batches.length], ['Renamed', false, 1]);
  assert.equal((await issue(id, batches[0].batchId, 1)).fields.medicineId.code, 'MEDICINE_INACTIVE');
  assert.equal((await staff.get(`/api/movements?medicineId=${id}`)).data.items.length, 1);
  assert.equal((await manager.del(`/api/medicines/${id}`)).status, 404);
});
test('two medicines with the same code saved at the same moment: only one is kept', async () => {
  const r = await Promise.all([1, 2, 3, 4].map(() => manager.post('/api/medicines', medicine('RACE'))));
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 409, 409, 409]);
});
test('incoming: creates a batch, adds to it, never overwrites its expiry date', async () => {
  const id = await add('T-2');
  assert.equal((await receive(id, 'b-1', 100, 5)).status, 201);
  assert.equal((await receive(id, 'B-1', 100, 7)).status, 201);
  assert.equal((await receive(id, 'B-1', 101, 7)).fields.expiryDate.code, 'BATCH_EXPIRY_MISMATCH');
  assert.equal((await receive(id, 'B-3', 0, 7)).fields.expiryDate.code, 'futureDate');
  assert.equal((await receive(id, '', 100, -7)).status, 422);
  const { medicine: m, batches } = await info(id);
  assert.deepEqual([m.totalQuantity, batches.length, batches[0].batchNumber], [12, 1, 'B-1']);
});
test('outgoing: limits, expired batches, FEFO reason, user on every movement', async () => {
  const id = await add('T-3');
  const early = (await receive(id, 'EARLY', 20, 10)).data.batchId;
  const late = (await receive(id, 'LATE', 200, 10)).data.batchId;
  assert.deepEqual((await issue(id, early, 11)).fields.quantity, { code: 'NOT_ENOUGH_STOCK', params: { available: 10 } });
  for (const q of [0, -3, 1.5, '']) assert.equal((await issue(id, early, q)).status, 422);
  assert.equal((await issue(id, late, 1)).fields.notes.code, 'FEFO_REASON_REQUIRED');
  assert.equal((await issue(id, late, 1, { notes: 'Early box is damaged' })).status, 201);
  assert.equal((await issue('amx-500', early, 1)).fields.batchId.code, 'BATCH_NOT_FOUND');
  await expire(early);
  assert.equal((await issue(id, early, 1)).fields.batchId.code, 'EXPIRED_BATCH_BLOCKED');
  assert.equal((await issue(id, early, 1, { movementDate: addDays(today, -5) })).fields.batchId.code, 'EXPIRED_BATCH_BLOCKED');
  assert.equal((await issue(id, early, 1, { quantityOnHand: 999 })).fields.quantityOnHand.code, 'unknownField');
  const { medicine: m } = await info(id);
  assert.deepEqual([m.totalQuantity, m.availableQuantity], [19, 9]);
  assert.equal((await issue(id, early, 10, { reason: 'EXPIRED' })).status, 201);
  const { items } = (await staff.get(`/api/movements?medicineId=${id}`)).data;
  assert.ok(items.every((x) => x.userName === 'Rana Khalil')); assert.equal(items[0].reason, 'EXPIRED');
});
test('returned stock keeps the supplier it came from', async () => {
  const id = await add('T-4'); const batch = (await receive(id, 'R1', 60, 5)).data.batchId;
  await issue(id, batch, 2, { reason: 'RETURNED' });
  assert.equal((await staff.get(`/api/movements?medicineId=${id}&type=OUTGOING`)).data.items[0].supplierName, 'Al-Amal Pharma');
});
test('20 people issue the last 10 units at once: exactly 10 succeed, stock stops at 0', async () => {
  const id = await add('T-5'); const batch = (await receive(id, 'C1', 60, 10)).data.batchId;
  const r = await Promise.all(Array.from({ length: 20 }, () => issue(id, batch, 1)));
  assert.equal(r.filter((x) => x.status === 201).length, 10);
  assert.ok(r.filter((x) => x.status !== 201).every((x) => x.fields?.quantity?.code === 'NOT_ENOUGH_STOCK'), JSON.stringify(r.map((x) => x.code)));
  assert.equal((await info(id)).medicine.totalQuantity, 0);
});
test('the same form sent twice moves stock once', async () => {
  const id = await add('T-6'); const requestId = s.id();
  const r = await Promise.all([1, 2, 3].map(() => receive(id, 'D1', 60, 5, { requestId })));
  assert.deepEqual(r.map((x) => x.status), [201, 201, 201]);
  assert.equal((await info(id)).medicine.totalQuantity, 5);
});
test('alerts and reorder list follow every movement', async () => {
  const id = await add('T-7', { supplierId: 'jhd' }); const low = async () => (await manager.get('/api/reorder')).data.items.find((x) => x.medicineId === id);
  assert.equal((await low()).stockStatus, 'OUT_OF_STOCK');
  const batch = (await receive(id, 'E1', 60, 10)).data.batchId;
  assert.equal(await low(), undefined, '10 of 10 is not below the minimum');
  await issue(id, batch, 1);
  assert.deepEqual([(await low()).stockStatus, (await low()).supplierName, (await low()).suggestedOrder], ['LOW_STOCK', 'Jordan Health Distributors', 20]);
  const near = async () => (await staff.get('/api/alerts/expiry')).data.items.find((x) => x.batchId === batch);
  assert.equal((await near()).daysLeft, 60);
  assert.equal((await admin.put('/api/settings', { defaultMinimumStock: 10, nearExpiryWarningDays: 30 })).status, 200);
  assert.equal(await near(), undefined);
  await admin.put('/api/settings', { defaultMinimumStock: 10, nearExpiryWarningDays: 90 });
});
test('alternatives: three-field match, badge ignores expired stock, inactive ones hidden', async () => {
  const names = (await info('bru-400')).alternatives.map((a) => [a.code, a.stockStatus]);
  assert.deepEqual(names, [['IBU-400', 'IN_STOCK'], ['NUR-400', 'IN_STOCK'], ['PRO-400', 'OUT_OF_STOCK']]);
  const [generic] = (await info('cat-50')).alternatives;
  assert.deepEqual([generic.code, generic.totalQuantity, generic.stockStatus], ['DIC-50', 20, 'OUT_OF_STOCK']);
});
test('search and filters', async () => {
  const find = async (q) => (await staff.get(`/api/medicines?${q}`)).data.items;
  assert.equal((await find('q=NUR-400'))[0].code, 'NUR-400');
  assert.equal((await find('q=brufen'))[0].name.startsWith('Brufen'), true);
  assert.ok((await find('category=diab')).every((m) => m.categoryId === 'diab'));
  assert.ok((await find('stock=OUT_OF_STOCK')).some((m) => m.code === 'GLU-500'));
  assert.ok((await find('expiry=EXPIRED')).some((m) => m.code === 'AZI-500'));
  assert.ok(!(await find('')).some((m) => m.code === 'ADV-400'));
});
test('suppliers and categories: linked records cannot be deleted', async () => {
  assert.equal((await manager.del('/api/suppliers/amal')).code, 'SUPPLIER_LINKED');
  assert.equal((await admin.del('/api/categories/anti')).code, 'CATEGORY_IN_USE');
  const id = await add('T-8');
  const made = await manager.post('/api/suppliers', { companyName: 'Fresh Pharma', phone: '+962 6 555 0199', email: 'a@fresh.example', medicineIds: [id] });
  assert.equal((await info(id)).medicine.supplierName, 'Fresh Pharma');
  assert.equal((await manager.put(`/api/suppliers/${made.data.supplierId}`, { companyName: 'Fresh Pharma', phone: '+962 6 555 0199', email: 'a@fresh.example', medicineIds: [] })).status, 200);
  assert.equal((await manager.del(`/api/suppliers/${made.data.supplierId}`)).status, 204);
  const c = await admin.post('/api/categories', { categoryName: 'Temporary' });
  assert.equal((await admin.post('/api/categories', { categoryName: 'temporary' })).code, 'CATEGORY_EXISTS');
  assert.equal((await admin.del(`/api/categories/${c.data.categoryId}`)).status, 204);
});
test('history filters and pages', async () => {
  const first = (await staff.get('/api/movements?limit=5&type=INCOMING')).data;
  const second = (await staff.get(`/api/movements?limit=5&type=INCOMING&after=${first.next}`)).data;
  assert.equal(new Set([...first.items, ...second.items].map((m) => m.movementId)).size, 10);
  assert.ok((await staff.get(`/api/movements?from=${today}&to=${today}`)).data.items.every((m) => m.movementDate === today));
});
test('dashboards show the saved data of their own role', async () => {
  const [a, m, st] = await Promise.all([admin, manager, staff].map((c) => c.get('/api/dashboard')));
  assert.equal(a.data.users.length, 4); assert.equal(m.data.users, undefined); assert.equal(st.data.users, undefined);
  const list = (await staff.get('/api/alerts/low-stock')).data.items;
  assert.equal(m.data.counts.lowStock, list.length); assert.ok(st.data.today.incoming > 0);
});
test('at the end, every batch still equals the sum of its movements', async () => {
  const [batches, moves] = await Promise.all([s.col.batches.get(), s.col.movements.get()]);
  const sum = new Map();
  for (const d of moves.docs) { const m = d.data(); sum.set(m.batchId, (sum.get(m.batchId) ?? 0) + (m.movementType === 'INCOMING' ? m.quantity : -m.quantity)); assert.ok(m.userId); }
  for (const d of batches.docs) { assert.equal(d.data().quantity, sum.get(d.id), d.id); assert.ok(d.data().quantity >= 0); }
});
