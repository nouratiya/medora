// Incoming and outgoing stock. Batch quantity and movement are written in one transaction:
// both are saved or neither is (Rule 6).
import { col, now, bumpVersion, transact } from '../firebase.js';
import { fail, failField } from '../errors.js';
import { store } from '../store.js';
import { fefo, isExpired, MOVEMENT } from '../../shared/rules.js';
import { isDate } from '../../shared/validate.js';

/** Reads what both directions need, and re-checks the user inside the transaction. */
async function open(tx, user, input) {
  const [movement, medicine, actor] = await tx.getAll(
    col.movements.doc(input.requestId), col.medicines.doc(input.medicineId), col.users.doc(user.userId),
  );
  if (actor.data()?.isActive !== true) fail(403, 'ACCOUNT_DISABLED');
  if (movement.exists) {
    // The same form sent twice: answer again without moving stock twice.
    if (movement.data().userId !== user.userId) fail(409, 'CONFLICT');
    return { repeated: movement.data() };
  }
  if (!medicine.exists) failField('medicineId', 'MEDICINE_NOT_FOUND', undefined, 404);
  return { movementRef: movement.ref, medicine: medicine.data() };
}

export function recordIncoming(user, input) {
  return transact(async (tx) => {
    const { repeated, movementRef, medicine } = await open(tx, user, input);
    if (repeated) return { movementId: input.requestId, batchId: repeated.batchId };
    if (!medicine.isActive) failField('medicineId', 'MEDICINE_INACTIVE');
    const supplier = await tx.get(col.suppliers.doc(input.supplierId));
    if (!supplier.exists) failField('supplierId', 'SUPPLIER_NOT_FOUND', undefined, 404);
    const same = await tx.get(col.batches.where('medicineId', '==', input.medicineId).where('batchNumber', '==', input.batchNumber).limit(1));
    const existing = same.docs[0];
    let batchRef = existing?.ref;
    if (existing) {
      const batch = existing.data();
      if (batch.expiryDate !== input.expiryDate) failField('expiryDate', 'BATCH_EXPIRY_MISMATCH', { date: batch.expiryDate }, 409);
      tx.update(batchRef, { quantity: batch.quantity + input.quantity, updatedAt: now() });
    } else {
      batchRef = col.batches.doc();
      tx.create(batchRef, {
        medicineId: input.medicineId, batchNumber: input.batchNumber, expiryDate: input.expiryDate,
        quantity: input.quantity, createdAt: now(), updatedAt: now(),
      });
    }
    tx.create(movementRef, {
      medicineId: input.medicineId, batchId: batchRef.id, movementType: MOVEMENT.IN, quantity: input.quantity,
      movementDate: input.movementDate, reason: 'RECEIVED', userId: user.userId, supplierId: input.supplierId,
      notes: input.notes, createdAt: now(),
    });
    bumpVersion(tx);
    return { movementId: movementRef.id, batchId: batchRef.id };
  });
}

export function recordOutgoing(user, input) {
  return transact(async (tx) => {
    const { repeated, movementRef, medicine } = await open(tx, user, input);
    if (repeated) return { movementId: input.requestId, batchId: repeated.batchId };
    const today = store.today();
    const snapshot = await tx.get(col.batches.where('medicineId', '==', input.medicineId));
    const batches = snapshot.docs.map((d) => ({ batchId: d.id, ref: d.ref, ...d.data() }));
    const batch = batches.find((b) => b.batchId === input.batchId);
    if (!batch) failField('batchId', 'BATCH_NOT_FOUND', undefined, 404);

    const dispensing = input.reason === 'DISPENSED';
    if (dispensing && isExpired(batch, today)) failField('batchId', 'EXPIRED_BATCH_BLOCKED');
    if (dispensing && !medicine.isActive) failField('medicineId', 'MEDICINE_INACTIVE');
    if (input.quantity > batch.quantity) failField('quantity', 'NOT_ENOUGH_STOCK', { available: batch.quantity });
    const first = fefo(batches, today)[0];
    const skipsFefo = dispensing && first.expiryDate < batch.expiryDate;
    if (skipsFefo && !input.notes) failField('notes', 'FEFO_REASON_REQUIRED');

    let supplierId = null;
    if (input.reason === 'RETURNED') {
      const source = await tx.get(col.movements.where('batchId', '==', batch.batchId).where('movementType', '==', MOVEMENT.IN).limit(1));
      supplierId = source.docs[0]?.data().supplierId ?? medicine.supplierId ?? null;
    }
    tx.update(batch.ref, { quantity: batch.quantity - input.quantity, updatedAt: now() });
    tx.create(movementRef, {
      medicineId: input.medicineId, batchId: batch.batchId, movementType: MOVEMENT.OUT, quantity: input.quantity,
      movementDate: input.movementDate, reason: input.reason, userId: user.userId, supplierId,
      notes: input.notes, createdAt: now(),
    });
    bumpVersion(tx);
    return { movementId: movementRef.id, batchId: batch.batchId };
  });
}

const describe = (id, m) => {
  const medicine = store.medicines.get(m.medicineId);
  return {
    movementId: id, movementType: m.movementType, quantity: m.quantity, movementDate: m.movementDate,
    reason: m.reason, notes: m.notes ?? '', medicineId: m.medicineId, medicineName: medicine?.name ?? null,
    batchNumber: store.batches.get(m.batchId)?.batchNumber ?? null,
    supplierName: store.suppliers.get(m.supplierId)?.companyName ?? null, userName: store.users.get(m.userId) ?? null,
  };
};

export async function listMovements({ medicineId, type, from, to, after, limit }) {
  await store.sync();
  let q = col.movements;
  if (medicineId) q = q.where('medicineId', '==', medicineId);
  if (type) q = q.where('movementType', '==', type);
  if (isDate(from)) q = q.where('movementDate', '>=', from);
  if (isDate(to)) q = q.where('movementDate', '<=', to);
  q = q.orderBy('movementDate', 'desc').orderBy('createdAt', 'desc');
  if (after) {
    const cursor = await col.movements.doc(after).get();
    if (cursor.exists) q = q.startAfter(cursor);
  }
  const { docs } = await q.limit(limit + 1).get();
  const items = docs.slice(0, limit).map((d) => describe(d.id, d.data()));
  return { items, next: docs.length > limit ? items.at(-1).movementId : null };
}
