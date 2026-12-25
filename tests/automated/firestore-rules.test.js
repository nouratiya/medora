import test, { after, before } from 'node:test';
import fs from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { setLogLevel, collection, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc, updateDoc } from 'firebase/firestore';
setLogLevel('silent'); // refused writes are expected here
let env;
const COLLECTIONS = ['roles', 'users', 'categories', 'suppliers', 'medicines', 'batches', 'stock_movements', 'settings'];
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-medora-rules', firestore: { host: '127.0.0.1', port: 8085, rules: fs.readFileSync('database/firestore.rules', 'utf8') } });
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore();
    for (const [id, roleId, isActive] of [['admin', 'ADMIN', true], ['manager', 'MANAGER', true], ['staff', 'STAFF', true], ['off', 'ADMIN', false]]) await setDoc(doc(d, 'users', id), { roleId, isActive });
    for (const name of [...COLLECTIONS.filter((x) => x !== 'users'), 'system', 'other']) await setDoc(doc(d, name, 'x'), { quantity: 5 });
  });
});
after(() => env.cleanup());
const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const read = (uid, c, id = 'x') => getDoc(doc(db(uid), c, id));

test('no access without signing in, without a profile, or when disabled', async () => {
  for (const uid of [null, 'stranger', 'off']) for (const c of COLLECTIONS) await assertFails(read(uid, c));
});
test('active users read inventory data, page by page', async () => {
  for (const c of ['medicines', 'batches', 'stock_movements', 'categories']) {
    await assertSucceeds(read('staff', c));
    await assertSucceeds(getDocs(query(collection(db('staff'), c), limit(100))));
    await assertFails(getDocs(collection(db('staff'), c)));
  }
});
test('supplier contacts: Admin and Manager only', async () => {
  await assertFails(read('staff', 'suppliers')); await assertSucceeds(read('manager', 'suppliers')); await assertSucceeds(read('admin', 'suppliers'));
});
test('profiles: own profile, or Admin', async () => {
  await assertSucceeds(read('staff', 'users', 'staff')); await assertFails(read('staff', 'users', 'admin')); await assertFails(read('manager', 'users', 'staff')); await assertSucceeds(read('admin', 'users', 'staff'));
});
test('nobody writes directly, not even an Admin', async () => {
  for (const uid of ['admin', 'manager', 'staff']) for (const c of COLLECTIONS) {
    const id = c === 'users' ? uid : 'x';
    await assertFails(setDoc(doc(db(uid), c, 'new'), { quantity: 1 }));
    await assertFails(updateDoc(doc(db(uid), c, id), { roleId: 'ADMIN', quantity: 999 }));
    await assertFails(deleteDoc(doc(db(uid), c, id)));
  }
});
test('collections without a rule are closed', async () => { for (const c of ['system', 'other']) await assertFails(read('admin', c)); });
