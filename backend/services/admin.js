// Users, suppliers, categories and settings.
import { auth, col, now, bumpVersion, transact, settingsRef } from '../firebase.js';
import { fail, failField } from '../errors.js';
import { authEmail } from '../session.js';
import { store } from '../store.js';
import { userRow } from './insights.js';
import { ROLES } from '../../shared/permissions.js';

// ---------- Users ----------
export async function listUsers() {
  const { docs } = await col.users.limit(500).get();
  return { items: docs.map((d) => userRow(d.id, d.data())).sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')) };
}
async function uniqueUsername(tx, username, userId) {
  const same = await tx.get(col.users.where('username', '==', username).limit(2));
  if (same.docs.some((d) => d.id !== userId)) failField('username', 'USERNAME_EXISTS', undefined, 409);
}
/** Someone must always be able to administer the system. */
async function keepOneAdmin(tx, userId) {
  const admins = await tx.get(col.users.where('roleId', '==', ROLES.ADMIN).where('isActive', '==', true));
  if (admins.docs.every((d) => d.id === userId)) fail(409, 'LAST_ADMIN');
}

export async function createUser({ password, ...input }) {
  await transact((tx) => uniqueUsername(tx, input.username, null));
  const userId = col.users.doc().id.toLowerCase();
  // Firebase Authentication hashes and keeps the password; Firestore never sees it.
  await auth.createUser({ uid: userId, email: authEmail(userId), password, displayName: input.fullName });
  try {
    await transact(async (tx) => {
      await uniqueUsername(tx, input.username, null);
      tx.create(col.users.doc(userId), { ...input, isActive: true, createdAt: now(), lastLoginAt: null });
      bumpVersion(tx);
    });
  } catch (e) {
    await auth.deleteUser(userId).catch(() => {});
    throw e;
  }
  return { userId };
}

export async function updateUser(actor, userId, { password, ...input }) {
  await transact(async (tx) => {
    const ref = col.users.doc(userId);
    const user = (await tx.get(ref)).data() ?? fail(404, 'USER_NOT_FOUND');
    if (user.roleId !== input.roleId) {
      if (actor.userId === userId) failField('roleId', 'OWN_ROLE', undefined, 403);
      if (user.roleId === ROLES.ADMIN) await keepOneAdmin(tx, userId);
    }
    await uniqueUsername(tx, input.username, userId);
    tx.update(ref, input);
    bumpVersion(tx);
  });
  await auth.updateUser(userId, { displayName: input.fullName, ...(password ? { password } : {}) });
  if (password) await auth.revokeRefreshTokens(userId);
  return { userId };
}

export async function setUserActive(actor, userId, isActive) {
  if (actor.userId === userId) fail(403, 'OWN_ACCOUNT');
  // Enabling: Firebase first. Disabling: profile first, because every request checks it.
  if (isActive) await setAuthDisabled(userId, false);
  await transact(async (tx) => {
    const ref = col.users.doc(userId);
    const user = (await tx.get(ref)).data() ?? fail(404, 'USER_NOT_FOUND');
    if (!isActive && user.roleId === ROLES.ADMIN) await keepOneAdmin(tx, userId);
    tx.update(ref, { isActive });
    bumpVersion(tx);
  });
  if (!isActive) {
    await setAuthDisabled(userId, true);
    await auth.revokeRefreshTokens(userId);
  }
  return { userId };
}
const setAuthDisabled = (userId, disabled) => auth.updateUser(userId, { disabled }).catch((e) => {
  if (e?.code === 'auth/user-not-found') fail(404, 'USER_NOT_FOUND');
  throw e;
});

export async function deleteUser(actor, userId) {
  if (actor.userId === userId) fail(403, 'OWN_ACCOUNT');
  await transact(async (tx) => {
    const ref = col.users.doc(userId);
    const user = (await tx.get(ref)).data() ?? fail(404, 'USER_NOT_FOUND');
    if (user.roleId === ROLES.ADMIN && user.isActive) await keepOneAdmin(tx, userId);
    const history = await tx.get(col.movements.where('userId', '==', userId).limit(1));
    const settings = await tx.get(settingsRef);
    if (!history.empty || settings.data()?.updatedBy === userId) fail(409, 'USER_HAS_HISTORY');
    tx.delete(ref);
    bumpVersion(tx);
  });
  await auth.deleteUser(userId).catch((e) => { if (e?.code !== 'auth/user-not-found') throw e; });
}

// ---------- Suppliers ----------
export async function listSuppliers() {
  await store.sync();
  const linked = new Map();
  for (const m of store.medicines.values()) if (m.supplierId) linked.set(m.supplierId, [...(linked.get(m.supplierId) ?? []), m.medicineId]);
  const items = [...store.suppliers.values()].map((s) => ({
    supplierId: s.supplierId, companyName: s.companyName, phone: s.phone, email: s.email, medicineIds: linked.get(s.supplierId) ?? [],
  }));
  return { items: items.sort((a, b) => a.companyName.localeCompare(b.companyName)) };
}

export function saveSupplier(supplierId, { medicineIds, ...input }) {
  return transact(async (tx) => {
    const ref = supplierId ? col.suppliers.doc(supplierId) : col.suppliers.doc();
    if (supplierId && !(await tx.get(ref)).exists) fail(404, 'SUPPLIER_NOT_FOUND');
    const all = await tx.get(col.suppliers);
    const same = all.docs.some((d) => d.id !== ref.id && d.data().companyName.toLowerCase() === input.companyName.toLowerCase());
    if (same) failField('companyName', 'SUPPLIER_EXISTS', undefined, 409);
    const linked = supplierId ? (await tx.get(col.medicines.where('supplierId', '==', supplierId))).docs : [];
    const added = medicineIds.filter((id) => !linked.some((d) => d.id === id)).map((id) => col.medicines.doc(id));
    if (added.length && (await tx.getAll(...added)).some((d) => !d.exists)) failField('medicineIds', 'MEDICINE_NOT_FOUND');
    if (supplierId) tx.update(ref, { ...input, updatedAt: now() });
    else tx.create(ref, { ...input, createdAt: now(), updatedAt: now() });
    for (const m of added) tx.update(m, { supplierId: ref.id, updatedAt: now() });
    for (const d of linked) if (!medicineIds.includes(d.id)) tx.update(d.ref, { supplierId: null, updatedAt: now() });
    bumpVersion(tx);
    return { supplierId: ref.id };
  });
}

export function deleteSupplier(supplierId) {
  return transact(async (tx) => {
    const ref = col.suppliers.doc(supplierId);
    if (!(await tx.get(ref)).exists) fail(404, 'SUPPLIER_NOT_FOUND');
    if (!(await tx.get(col.medicines.where('supplierId', '==', supplierId).limit(1))).empty) fail(409, 'SUPPLIER_LINKED');
    if (!(await tx.get(col.movements.where('supplierId', '==', supplierId).limit(1))).empty) fail(409, 'SUPPLIER_HAS_HISTORY');
    tx.delete(ref);
    bumpVersion(tx);
  });
}

// ---------- Categories and settings ----------
export async function options() {
  await store.sync();
  const byName = (a, b) => a.name.localeCompare(b.name);
  return {
    categories: [...store.categories].map(([id, name]) => ({ id, name })).sort(byName),
    // Names only: phone and email stay with roles that manage suppliers.
    suppliers: [...store.suppliers.values()].map((s) => ({ id: s.supplierId, name: s.companyName })).sort(byName),
    ingredients: [...new Set([...store.medicines.values()].map((m) => m.activeIngredient))].sort(),
    settings: { defaultMinimumStock: store.settings.defaultMinimumStock, nearExpiryWarningDays: store.settings.nearExpiryWarningDays },
    today: store.today(),
  };
}

export function saveCategory(categoryId, { categoryName }) {
  return transact(async (tx) => {
    const all = await tx.get(col.categories);
    const ref = categoryId ? col.categories.doc(categoryId) : col.categories.doc();
    if (categoryId && !all.docs.some((d) => d.id === categoryId)) fail(404, 'CATEGORY_NOT_FOUND');
    if (all.docs.some((d) => d.id !== ref.id && d.data().categoryName.toLowerCase() === categoryName.toLowerCase())) {
      failField('categoryName', 'CATEGORY_EXISTS', undefined, 409);
    }
    tx.set(ref, { categoryName });
    bumpVersion(tx);
    return { categoryId: ref.id };
  });
}

export function deleteCategory(categoryId) {
  return transact(async (tx) => {
    const ref = col.categories.doc(categoryId);
    if (!(await tx.get(ref)).exists) fail(404, 'CATEGORY_NOT_FOUND');
    if (!(await tx.get(col.medicines.where('categoryId', '==', categoryId).limit(1))).empty) fail(409, 'CATEGORY_IN_USE');
    tx.delete(ref);
    bumpVersion(tx);
  });
}

export function saveSettings(actor, input) {
  return transact(async (tx) => {
    tx.set(settingsRef, { ...input, updatedBy: actor.userId, updatedAt: now() });
    bumpVersion(tx);
    return input;
  });
}
