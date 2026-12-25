import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { config } from './config.js';

// In production the identity is the Cloud Run service account; no key file is used.
const app = initializeApp({
  projectId: config.projectId,
  ...(config.emulated ? {} : { credential: applicationDefault() }),
});
export const auth = getAuth(app);
export const db = getFirestore(app, config.database);
export const col = Object.freeze({
  roles: db.collection('roles'),
  users: db.collection('users'),
  categories: db.collection('categories'),
  suppliers: db.collection('suppliers'),
  medicines: db.collection('medicines'),
  batches: db.collection('batches'),
  movements: db.collection('stock_movements'),
  settings: db.collection('settings'),
});
export const settingsRef = col.settings.doc('global');
/** Internal change counter; lets every server instance know when its cache is out of date. */
export const versionRef = db.collection('system').doc('inventory');
export const now = () => FieldValue.serverTimestamp();
/** Adds "the inventory changed" to a transaction, so it commits or fails with the change itself. */
export const bumpVersion = (tx) => tx.set(versionRef, { version: FieldValue.increment(1) }, { merge: true });
export const transact = (fn) => db.runTransaction(fn, { maxAttempts: 15 });
