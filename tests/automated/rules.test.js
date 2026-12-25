import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as r from '../../shared/rules.js';
import { check, schemas } from '../../shared/validate.js';
import { AR } from '../../frontend/js/ar.js';
import { MESSAGES } from '../../frontend/js/messages.js';

const T = '2026-12-23';
const b = (batchNumber, days, quantity) => ({ batchNumber, expiryDate: r.addDays(T, days), quantity });
const med = { minimumStockLevel: 20 };

test('Rule 1: total is the sum of the batches; expired units are not available', () => {
  const s = r.summarize(med, [b('A', -1, 20), b('B', 100, 7)], T, 90);
  assert.deepEqual([s.totalQuantity, s.availableQuantity, s.expiredQuantity], [27, 7, 20]);
});
test('Rule 2 / FR-21: low stock means below the minimum, not equal to it', () => {
  assert.equal(r.stockStatus(19, 20), 'LOW_STOCK');
  assert.equal(r.stockStatus(20, 20), 'IN_STOCK');
  assert.equal(r.stockStatus(0, 20), 'OUT_OF_STOCK');
});
test('Rule 3 / FR-22: expiry boundaries', () => {
  const status = (days) => r.batchStatus(b('A', days, 1), T, 90);
  assert.deepEqual([-1, 0, 90, 91].map(status), ['EXPIRED', 'NEAR_EXPIRY', 'NEAR_EXPIRY', 'VALID']);
  assert.equal(r.batchStatus(b('A', 10, 0), T, 90), 'OUT_OF_STOCK');
});
test('Rule 5: FEFO skips expired and empty batches', () => {
  assert.deepEqual(r.fefo([b('late', 200, 5), b('old', -3, 5), b('empty', 5, 0), b('soon', 30, 5)], T).map((x) => x.batchNumber), ['soon', 'late']);
});
test('Rule 7: alternatives need all three fields', () => {
  const m = (id, activeIngredient, strength, dosageForm, isActive = true) => ({ medicineId: id, activeIngredient, strength, dosageForm, isActive });
  const a = m('1', 'Ibuprofen', '400 mg', 'Tablet');
  assert.ok(r.isAlternative(a, m('2', ' ibuprofen', '400mg', 'Tablet')));
  for (const other of [m('3', 'Ibuprofen', '200 mg', 'Tablet'), m('4', 'Ibuprofen', '400 mg', 'Syrup'), m('5', 'Paracetamol', '400 mg', 'Tablet'), m('6', 'Ibuprofen', '400 mg', 'Tablet', false), a]) assert.ok(!r.isAlternative(a, other));
  assert.equal(r.matchKey(m('', 'A + B', '1 g', 'Tablet')), r.matchKey(m('', 'B+A', '1 g', 'Tablet')));
});
test('Rule 8: only expired stock means out of stock', () => {
  assert.equal(r.summarize(med, [b('A', -1, 20)], T, 90).stockStatus, 'OUT_OF_STOCK');
});
test('Suggested order follows the mockup formula', () => {
  assert.deepEqual([[0, 20], [5, 10], [6, 10], [14, 20]].map((x) => r.suggestedOrder(...x)), [40, 20, 20, 30]);
});
test('Today uses the pharmacy timezone', () => {
  assert.equal(r.todayIn('Asia/Amman', new Date('2026-12-22T22:30:00Z')), '2026-12-23');
  assert.equal(r.todayIn('Asia/Amman', new Date('2026-12-22T20:30:00Z')), '2026-12-22');
});
test('Validation refuses bad and unexpected input', () => {
  const errors = (schema, input) => Object.fromEntries(Object.entries(check(schema, input).errors).map(([k, e]) => [k, e.code]));
  const good = { name: 'X', code: 'x-1', activeIngredient: 'Y', strength: '1 mg', dosageForm: 'Tablet', price: '2.10', minimumStockLevel: '5' };
  assert.equal(check(schemas.medicine(), good).value.code, 'X-1');
  assert.deepEqual(errors(schemas.medicine(), { ...good, price: -1, minimumStockLevel: -1, dosageForm: 'Magic', isActive: false, name: ' ' }),
    { isActive: 'unknownField', name: 'required', dosageForm: 'invalid', price: 'negative', minimumStockLevel: 'negative' });
  const move = { requestId: 'a', medicineId: 'm', supplierId: 's', batchNumber: 'B1', expiryDate: T, quantity: 0, movementDate: '2026-12-24' };
  assert.deepEqual(errors(schemas.incoming(T), move), { expiryDate: 'futureDate', quantity: 'positive', movementDate: 'notFuture' });
  assert.deepEqual(errors(schemas.incoming(T), { ...move, expiryDate: '2027-02-30', quantity: 1.5, movementDate: T, medicineId: { $ne: null } }), { medicineId: 'invalid', expiryDate: 'invalidDate', quantity: 'wholeNumber' });
});
test('Every interface text has an Arabic translation', () => {
  const missing = new Set(Object.values(MESSAGES).filter((m) => !AR[m]));
  for (const f of ['main.js', 'ui.js', ...fs.readdirSync(new URL('../../frontend/js/pages', import.meta.url)).map((x) => `pages/${x}`)]) {
    const code = fs.readFileSync(new URL(`../../frontend/js/${f}`, import.meta.url), 'utf8');
    for (const m of code.matchAll(/\bt\((?:'((?:[^'\\]|\\.)*)'|"([^"]*)")/g)) if (!AR[m[1] ?? m[2]]) missing.add(m[1] ?? m[2]);
  }
  assert.deepEqual([...missing], []);
});
