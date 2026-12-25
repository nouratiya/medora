// Read model for lists, dashboards, alerts and reports.
//
// Every write adds 1 to system/inventory in the same transaction. A read request fetches that one
// document; if the number moved, only documents changed since the last sync are loaded. Reads are
// therefore always current without re-reading 5,000 medicines each time (risk R19, free quota).
// Stock movements never use this cache: they read Firestore inside their transaction.
import { col, settingsRef, versionRef } from './firebase.js';
import { config } from './config.js';
import { summarize, todayIn, matchKey } from '../shared/rules.js';

const DEFAULTS = { defaultMinimumStock: 10, nearExpiryWarningDays: 90 };
const later = (a, b) => (!a || (b && (b.seconds > a.seconds || (b.seconds === a.seconds && b.nanoseconds > a.nanoseconds))) ? b : a);

class Store {
  medicines = new Map();
  batches = new Map();
  batchesOf = new Map();
  categories = new Map();
  suppliers = new Map();
  users = new Map();
  settings = { ...DEFAULTS };
  version = -1;
  #loadedAt = 0;
  #seen = {};
  #running = null;
  #next = null;
  #revision = 0;
  #view = null;
  #month = null;

  /** A caller never gets a result from a sync that began before it asked. */
  sync() {
    if (!this.#running) return this.#start();
    this.#next ??= this.#running.catch(() => {}).then(() => { this.#next = null; return this.#start(); });
    return this.#next;
  }
  #start() {
    const run = this.#run();
    this.#running = run;
    const done = () => { if (this.#running === run) this.#running = null; };
    run.then(done, done);
    return run;
  }

  async #run() {
    const [state, settings] = await versionRef.firestore.getAll(versionRef, settingsRef);
    const version = state.data()?.version ?? 0;
    const stale = Date.now() - this.#loadedAt > config.fullReloadHours * 3_600_000;
    if (version === this.version && !stale) return;
    const full = this.version < 0 || stale;
    const changed = (ref, key) => (full || !this.#seen[key] ? ref : ref.where('updatedAt', '>=', this.#seen[key])).get();
    const [medicines, batches, categories, suppliers, users] = await Promise.all([
      changed(col.medicines, 'medicines'), changed(col.batches, 'batches'),
      col.categories.get(), col.suppliers.get(), col.users.select('fullName').get(),
    ]);
    if (full) { this.medicines = new Map(); this.batches = new Map(); this.batchesOf = new Map(); this.#month = null; }
    for (const d of medicines.docs) {
      const m = d.data();
      this.#seen.medicines = later(this.#seen.medicines, m.updatedAt);
      this.medicines.set(d.id, { ...m, medicineId: d.id, key: matchKey(m) });
    }
    for (const d of batches.docs) {
      const b = { ...d.data(), batchId: d.id };
      this.#seen.batches = later(this.#seen.batches, b.updatedAt);
      this.batches.set(d.id, b);
      if (!this.batchesOf.has(b.medicineId)) this.batchesOf.set(b.medicineId, new Map());
      this.batchesOf.get(b.medicineId).set(d.id, b);
    }
    this.categories = new Map(categories.docs.map((d) => [d.id, d.data().categoryName]));
    this.suppliers = new Map(suppliers.docs.map((d) => [d.id, { ...d.data(), supplierId: d.id }]));
    this.users = new Map(users.docs.map((d) => [d.id, d.data().fullName]));
    this.settings = { ...DEFAULTS, ...settings.data() };
    this.version = version;
    if (full) this.#loadedAt = Date.now();
    this.#revision += 1;
  }

  today() { return todayIn(config.timeZone); }
  batchList(medicineId) { return [...(this.batchesOf.get(medicineId)?.values() ?? [])]; }

  /** Medicine rows with their calculated totals and statuses, sorted by name. */
  rows() {
    const today = this.today();
    const key = `${this.#revision}|${today}`;
    if (this.#view?.key === key) return this.#view.rows;
    const rows = [...this.medicines.values()].map((m) => ({
      medicineId: m.medicineId, code: m.code, name: m.name,
      categoryId: m.categoryId ?? null, categoryName: this.categories.get(m.categoryId) ?? null,
      supplierId: m.supplierId ?? null, supplierName: this.suppliers.get(m.supplierId)?.companyName ?? null,
      strength: m.strength, dosageForm: m.dosageForm, activeIngredient: m.activeIngredient,
      price: m.price ?? null, minimumStockLevel: m.minimumStockLevel,
      generalUse: m.generalUse ?? '', storageConditions: m.storageConditions ?? '', isActive: m.isActive,
      ...summarize(m, this.batchList(m.medicineId), today, this.settings.nearExpiryWarningDays),
    })).sort((a, b) => a.name.localeCompare(b.name));
    this.#view = { key, rows, byId: new Map(rows.map((r) => [r.medicineId, r])) };
    return rows;
  }
  row(medicineId) { this.rows(); return this.#view.byId.get(medicineId); }

  alternativesOf(medicineId) {
    const self = this.medicines.get(medicineId);
    if (!self) return [];
    return this.rows()
      .filter((r) => r.isActive && r.medicineId !== medicineId && this.medicines.get(r.medicineId).key === self.key)
      .sort((a, b) => Number(b.availableQuantity > 0) - Number(a.availableQuantity > 0) || a.name.localeCompare(b.name));
  }

  /** This month's movements, kept up to date by loading only new ones. */
  async monthMovements() {
    const start = `${this.today().slice(0, 7)}-01`;
    if (this.#month?.start !== start) this.#month = { start, version: -1, last: null, items: new Map() };
    const month = this.#month;
    if (month.version !== this.version) {
      const version = this.version;
      const query = month.last ? col.movements.where('createdAt', '>=', month.last) : col.movements.where('movementDate', '>=', start);
      for (const d of (await query.get()).docs) {
        const m = d.data();
        month.last = later(month.last, m.createdAt);
        if (m.movementDate >= start) month.items.set(d.id, m);
      }
      month.version = version;
    }
    return [...month.items.values()];
  }
}
export const store = new Store();
