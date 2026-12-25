// Alerts, reorder list, reports and dashboards. All of it is calculated from the current data.
import { col } from '../firebase.js';
import { fail } from '../errors.js';
import { store } from '../store.js';
import { daysBetween, expiryAction, isLowStock, lowStockAction, STOCK, suggestedOrder } from '../../shared/rules.js';
import { listMovements } from './stock.js';

const active = () => store.rows().filter((r) => r.isActive);

/** Below the minimum level, or nothing usable left. Emptiest first. */
function lowRows() {
  return active()
    .filter((r) => r.stockStatus === STOCK.OUT || isLowStock(r.availableQuantity, r.minimumStockLevel))
    .map((r) => ({
      medicineId: r.medicineId, name: r.name, code: r.code, availableQuantity: r.availableQuantity,
      minimumStockLevel: r.minimumStockLevel, stockStatus: r.stockStatus, supplierName: r.supplierName,
      action: lowStockAction(r.availableQuantity, r.minimumStockLevel),
      suggestedOrder: suggestedOrder(r.availableQuantity, r.minimumStockLevel),
    }))
    .sort((a, b) => a.availableQuantity / (a.minimumStockLevel || 1) - b.availableQuantity / (b.minimumStockLevel || 1) || a.name.localeCompare(b.name));
}

/** Batches that still hold stock and are expired or inside the warning period. Deactivated medicines are included: their units are still on the shelf. */
function expiryRows() {
  const today = store.today();
  const rows = [];
  for (const b of store.batches.values()) {
    if (b.quantity <= 0) continue;
    const daysLeft = daysBetween(today, b.expiryDate);
    if (daysLeft > store.settings.nearExpiryWarningDays) continue;
    const m = store.medicines.get(b.medicineId);
    if (!m) continue;
    rows.push({
      batchId: b.batchId, medicineId: b.medicineId, name: m.name, code: m.code, batchNumber: b.batchNumber,
      expiryDate: b.expiryDate, quantity: b.quantity, daysLeft, expired: daysLeft < 0, action: expiryAction(b.quantity, daysLeft),
    });
  }
  return rows.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name));
}

/** Expiring and expired are counted per medicine, matching the card titles. */
function counts(low = lowRows(), expiry = expiryRows()) {
  const medicines = (list) => new Set(list.map((r) => r.medicineId)).size;
  const near = expiry.filter((r) => !r.expired);
  return {
    lowStock: low.length,
    outOfStock: low.filter((r) => r.stockStatus === STOCK.OUT).length,
    expiringSoon: medicines(near),
    expired: medicines(expiry.filter((r) => r.expired)),
    within: [30, 60, 90].map((days) => ({ days, count: medicines(near.filter((r) => r.daysLeft <= days)) })),
  };
}

export async function alertSummary() {
  await store.sync();
  const { lowStock, expiringSoon, expired } = counts();
  return { lowStock, expiringSoon, expired, version: store.version, today: store.today() };
}
export async function lowStock() { await store.sync(); return { items: lowRows() }; }
export async function expiryAlerts() {
  await store.sync();
  return { items: expiryRows(), warningDays: store.settings.nearExpiryWarningDays };
}

export async function dashboard(role) {
  await store.sync();
  const low = lowRows();
  const expiry = expiryRows();
  const c = counts(low, expiry);
  const warningDays = store.settings.nearExpiryWarningDays;

  if (role === 'ADMIN') {
    const users = (await col.users.limit(500).get()).docs.map((d) => userRow(d.id, d.data()));
    users.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
    const totalUnits = active().reduce((n, r) => n + r.totalQuantity, 0);
    return { counts: c, users, totalMedicines: active().length, totalUnits, warningDays };
  }

  const movements = await store.monthMovements();
  if (role === 'STAFF') {
    const today = store.today();
    const sum = (f) => movements.filter((m) => m.movementDate === today && f(m)).reduce((n, m) => n + m.quantity, 0);
    return {
      counts: c, warningDays, expiry: expiry.slice(0, 4),
      today: {
        incoming: sum((m) => m.movementType === 'INCOMING'),
        outgoing: sum((m) => m.movementType === 'OUTGOING'),
        removed: sum((m) => m.reason === 'EXPIRED' || m.reason === 'DAMAGED'),
      },
    };
  }

  const sold = new Map();
  for (const m of movements) if (m.reason === 'DISPENSED') sold.set(m.medicineId, (sold.get(m.medicineId) ?? 0) + m.quantity);
  const ranked = [...sold].map(([id, quantity]) => ({ medicineId: id, name: store.medicines.get(id)?.name ?? '-', quantity }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
  const performance = ranked.slice(0, 3).map((r) => ({ ...r, slow: false }));
  if (ranked.length > 3) performance.push({ ...ranked.at(-1), slow: true });
  return {
    counts: c, warningDays, performance, reorder: low.slice(0, 4),
    totalMedicines: active().length, totalUnits: active().reduce((n, r) => n + r.totalQuantity, 0),
  };
}

export const userRow = (userId, d) => ({
  userId, username: d.username, fullName: d.fullName, roleId: d.roleId, isActive: d.isActive,
  createdAt: d.createdAt?.toDate().toISOString() ?? null, lastLoginAt: d.lastLoginAt?.toDate().toISOString() ?? null,
});

const REPORT_MOVEMENTS = 1000;
export async function report(type, filters) {
  await store.sync();
  const generatedAt = new Date().toISOString();
  const { category, stock, expiry } = filters;
  const wanted = (r) => (!category || r.categoryId === category) && (!stock || r.stockStatus === stock);
  if (type === 'current-stock') {
    const items = active().filter((r) => wanted(r)
      && (!expiry || (expiry === 'EXPIRED' ? r.expiredQuantity > 0 : expiry === 'NEAR_EXPIRY' ? r.nearExpiry : r.expiryStatus === expiry)))
      .map((r) => ({
        medicineId: r.medicineId, name: r.name, code: r.code, categoryName: r.categoryName, totalQuantity: r.totalQuantity,
        availableQuantity: r.availableQuantity, expiredQuantity: r.expiredQuantity, minimumStockLevel: r.minimumStockLevel,
        nearestExpiry: r.nearestExpiry, stockStatus: r.stockStatus, nearExpiry: r.nearExpiry,
        batches: store.batchList(r.medicineId).filter((b) => b.quantity > 0).length,
      }));
    return { items, generatedAt };
  }
  if (type === 'low-stock') return { items: lowRows().filter((r) => wanted(store.row(r.medicineId))), generatedAt };
  if (type === 'expiry') {
    const items = expiryRows().filter((r) => (!category || store.row(r.medicineId).categoryId === category)
      && (!expiry || r.expired === (expiry === 'EXPIRED')));
    return { items, generatedAt };
  }
  if (type === 'movements') {
    const { items, next } = await listMovements({ ...filters, limit: REPORT_MOVEMENTS });
    return { items, truncated: Boolean(next), limit: REPORT_MOVEMENTS, generatedAt };
  }
  return fail(404, 'NOT_FOUND');
}
