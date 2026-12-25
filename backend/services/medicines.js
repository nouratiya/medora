import { col, now, bumpVersion, transact, settingsRef } from '../firebase.js';
import { fail, failField } from '../errors.js';
import { store } from '../store.js';
import { batchStatus, daysBetween, EXPIRY } from '../../shared/rules.js';

const PAGE = 50;

/** FR-04: name or code (also ingredient, as the mockups show). Names that start with the text come first. */
export async function searchMedicines({ q = '', category, stock, expiry, status = 'active', offset = 0, limit = PAGE }) {
  await store.sync();
  const term = String(q).trim().toLowerCase().slice(0, 100);
  const rank = (r) => {
    if (!term) return 0;
    const name = r.name.toLowerCase();
    const code = r.code.toLowerCase();
    if (code === term || name === term) return 0;
    if (name.startsWith(term) || code.startsWith(term)) return 1;
    if (name.includes(term) || code.includes(term)) return 2;
    return r.activeIngredient.toLowerCase().includes(term) ? 3 : -1;
  };
  const matches = store.rows()
    .filter((r) => (status === 'inactive' ? !r.isActive : r.isActive)
      && (!category || r.categoryId === category)
      && (!stock || r.stockStatus === stock)
      && (!expiry || (expiry === EXPIRY.EXPIRED ? r.expiredQuantity > 0 : expiry === EXPIRY.NEAR ? r.nearExpiry : r.expiryStatus === expiry)))
    .map((r) => ({ r, k: rank(r) })).filter((x) => x.k >= 0).sort((a, b) => a.k - b.k).map((x) => x.r);
  return { items: matches.slice(offset, offset + limit), total: matches.length };
}

export async function getMedicine(medicineId) {
  await store.sync();
  const medicine = store.row(medicineId) ?? fail(404, 'MEDICINE_NOT_FOUND');
  const today = store.today();
  const batches = store.batchList(medicineId)
    .map((b) => ({
      batchId: b.batchId, batchNumber: b.batchNumber, expiryDate: b.expiryDate, quantity: b.quantity,
      daysLeft: daysBetween(today, b.expiryDate), status: batchStatus(b, today, store.settings.nearExpiryWarningDays),
    }))
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  return { medicine, batches, alternatives: store.alternativesOf(medicineId) };
}

/** Unique code and valid links, checked inside the transaction. */
async function verify(tx, input, medicineId) {
  const same = await tx.get(col.medicines.where('code', '==', input.code).limit(2));
  if (same.docs.some((d) => d.id !== medicineId)) failField('code', 'CODE_EXISTS', undefined, 409);
  if (input.categoryId && !(await tx.get(col.categories.doc(input.categoryId))).exists) failField('categoryId', 'CATEGORY_NOT_FOUND');
  if (input.supplierId && !(await tx.get(col.suppliers.doc(input.supplierId))).exists) failField('supplierId', 'SUPPLIER_NOT_FOUND');
  if (input.minimumStockLevel !== null) return input.minimumStockLevel;
  return (await tx.get(settingsRef)).data()?.defaultMinimumStock ?? 10;
}

export function createMedicine(input) {
  return transact(async (tx) => {
    const minimumStockLevel = await verify(tx, input, null);
    const ref = col.medicines.doc();
    tx.create(ref, { ...input, minimumStockLevel, isActive: true, createdAt: now(), updatedAt: now() });
    bumpVersion(tx);
    return { medicineId: ref.id };
  });
}

export function updateMedicine(medicineId, input) {
  return transact(async (tx) => {
    const ref = col.medicines.doc(medicineId);
    if (!(await tx.get(ref)).exists) fail(404, 'MEDICINE_NOT_FOUND');
    const minimumStockLevel = await verify(tx, input, medicineId);
    tx.update(ref, { ...input, minimumStockLevel, updatedAt: now() });
    bumpVersion(tx);
    return { medicineId };
  });
}

/** Medicines are never deleted, so batches and history always stay (Rule 9). */
export function setMedicineActive(medicineId, isActive) {
  return transact(async (tx) => {
    const ref = col.medicines.doc(medicineId);
    if (!(await tx.get(ref)).exists) fail(404, 'MEDICINE_NOT_FOUND');
    tx.update(ref, { isActive, updatedAt: now() });
    bumpVersion(tx);
    return { medicineId };
  });
}
