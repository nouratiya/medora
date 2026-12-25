// Realistic sample data for the emulators. Dates are relative to today, so alerts always have content.
import fs from 'node:fs';
import { Timestamp } from 'firebase-admin/firestore';
import { config } from '../backend/config.js';
import { auth, col, db, settingsRef, versionRef } from '../backend/firebase.js';
import { authEmail } from '../backend/session.js';
import { addDays, todayIn } from '../shared/rules.js';
import { ROLE_NAMES } from '../shared/permissions.js';

if (!config.emulated) throw new Error('Sample data can only be written to the Firebase emulators.');

const CATEGORIES = { anti: 'Antibiotics', pain: 'Pain relief', diab: 'Diabetes', resp: 'Respiratory', stom: 'Stomach and digestion', alle: 'Allergy', vita: 'Vitamins' };
const SUPPLIERS = {
  amal: ['Al-Amal Pharma', '+962 6 555 0101', 'orders@alamal.example'], petra: ['Petra Drug Co.', '+962 6 555 0142', 'sales@petradrug.example'],
  amman: ['Amman Medical Supply', '+962 6 555 0187', 'info@ammanmedical.example'], jhd: ['Jordan Health Distributors', '+962 6 555 0123', 'contact@jhd.example'],
};
const COOL = 'Store below 25 °C in a dry place, away from direct light';
const FRIDGE = 'Keep in the refrigerator at 2 to 8 °C. Do not freeze';
// code, name, category, ingredient, strength, form, price, minimum, supplier, use, storage,
// batches: [number, days until expiry, quantity now, sold this month]
const MEDICINES = [
  ['AMX-500', 'Amoxicillin 500mg Caps', 'anti', 'Amoxicillin', '500 mg', 'Capsule', 2.1, 30, 'amal', 'Antibiotic for bacterial infections', COOL, [['AM-2511', 41, 40, 18]]],
  ['PAN-EX', 'Panadol Extra 500mg', 'pain', 'Paracetamol + Caffeine', '500 mg', 'Tablet', 1.45, 15, 'petra', 'Relief of mild pain and headache', COOL, [['PX-2611', 67, 85, 184]]],
  ['AUG-1G', 'Augmentin 1g Tablets', 'anti', 'Amoxicillin + Clavulanic acid', '1 g', 'Tablet', 4.2, 20, 'amman', 'Antibiotic for bacterial infections', COOL, [['B-2403', 19, 8, 12], ['B-2407', 150, 6, 0]]],
  ['VEN-100', 'Ventolin Inhaler', 'resp', 'Salbutamol', '100 mcg', 'Inhaler', 3.1, 10, 'petra', 'Relief of breathing difficulty in asthma', 'Store below 30 °C. Do not puncture', [['VN-2502', 23, 6, 128]]],
  ['NEX-40', 'Nexium 40mg Tablets', 'stom', 'Esomeprazole', '40 mg', 'Tablet', 5.6, 15, 'amman', 'Reduces stomach acid', COOL, [['NX-2508', 86, 22, 24]]],
  ['GLU-500', 'Glucophage 500mg', 'diab', 'Metformin', '500 mg', 'Tablet', 1.9, 20, 'amal', 'Helps control blood sugar in type 2 diabetes', COOL, [['GL-2510', 265, 0, 104]]],
  ['LAN-100', 'Lantus Pen 100IU/ml', 'diab', 'Insulin glargine', '100 IU/ml', 'Pen', 17.5, 10, 'petra', 'Long-acting insulin for diabetes', FRIDGE, [['LP-2412', 35, 5, 6]]],
  ['BRU-400', 'Brufen 400mg', 'pain', 'Ibuprofen', '400 mg', 'Tablet', 1.2, 25, 'amal', 'Pain relief and fever reduction', COOL, [['BR-2601', 82, 8, 36]]],
  ['NUR-400', 'Nurofen 400mg Tablets', 'pain', 'Ibuprofen', '400 mg', 'Tablet', 2.35, 20, 'petra', 'Pain relief and fever reduction', COOL, [['NR-4471', 84, 20, 14], ['NR-4502', 308, 26, 0], ['NR-4530', 351, 10, 0]]],
  ['IBU-400', 'Ibuprofen 400mg Tablets (Generic)', 'pain', 'Ibuprofen', '400mg', 'Tablet', 0.95, 30, 'jhd', 'Pain relief and fever reduction', COOL, [['IB-3301', 420, 120, 40]]],
  ['PRO-400', 'Profinal 400mg Tablets', 'pain', 'ibuprofen', '400 mg', 'Tablet', 1.1, 15, 'jhd', 'Pain relief and fever reduction', COOL, [['PF-1102', 200, 0, 15]]],
  ['BRU-200', 'Brufen 200mg', 'pain', 'Ibuprofen', '200 mg', 'Tablet', 0.9, 15, 'amal', 'Pain relief and fever reduction', COOL, [['BR-2107', 390, 64, 8]]],
  ['BRU-SYR', 'Brufen Syrup 100mg/5ml', 'pain', 'Ibuprofen', '100 mg/5 ml', 'Syrup', 1.75, 12, 'amal', 'Pain relief and fever reduction in children', COOL, [['BS-0912', 240, 31, 9]]],
  ['ADV-400', 'Advil 400mg Tablets', 'pain', 'Ibuprofen', '400 mg', 'Tablet', 2.6, 10, 'petra', 'Pain relief and fever reduction', COOL, [['AD-7001', 300, 25, 0]], false],
  ['CAT-50', 'Cataflam 50mg Tablets', 'pain', 'Diclofenac potassium', '50 mg', 'Tablet', 2.8, 40, 'jhd', 'Short-term relief of pain and swelling', COOL, [['CF-2402', 13, 30, 22]]],
  ['DIC-50', 'Diclofenac Potassium 50mg (Generic)', 'pain', 'Diclofenac potassium', '50 mg', 'Tablet', 1.05, 10, 'jhd', 'Short-term relief of pain and swelling', COOL, [['DP-1808', -12, 20, 0]]],
  ['PAN-500', 'Panadol 500mg Tablets', 'pain', 'Paracetamol', '500 mg', 'Tablet', 1.15, 40, 'petra', 'Pain relief and fever reduction', COOL, [['PD-8812', 510, 140, 62]]],
  ['ADO-500', 'Adol 500mg Tablets', 'pain', 'Paracetamol', '500 mg', 'Tablet', 0.85, 25, 'amal', 'Pain relief and fever reduction', COOL, [['AO-4410', 330, 75, 21]]],
  ['AZI-500', 'Zithromax 500mg Tablets', 'anti', 'Azithromycin', '500 mg', 'Tablet', 6.9, 12, 'amman', 'Antibiotic for bacterial infections', COOL, [['ZM-3009', -5, 6, 4], ['ZM-3015', 275, 24, 0]]],
  ['AMX-250', 'Amoxicillin 250mg/5ml Suspension', 'anti', 'Amoxicillin', '250 mg/5 ml', 'Suspension', 1.95, 10, 'amal', 'Antibiotic for bacterial infections in children', COOL, [['AS-1120', -28, 9, 3], ['AS-1127', 190, 18, 0]]],
  ['MET-500', 'Metformin 500mg (Generic)', 'diab', 'Metformin', '500 mg', 'Tablet', 1.1, 30, 'jhd', 'Helps control blood sugar in type 2 diabetes', COOL, [['MF-6621', 400, 96, 33]]],
  ['SAL-100', 'Salbutamol Inhaler (Generic)', 'resp', 'Salbutamol', '100 mcg', 'Inhaler', 2.2, 10, 'jhd', 'Relief of breathing difficulty in asthma', 'Store below 30 °C. Do not puncture', [['SB-0415', 220, 27, 11]]],
  ['OME-20', 'Omeprazole 20mg Capsules', 'stom', 'Omeprazole', '20 mg', 'Capsule', 1.6, 20, 'amman', 'Reduces stomach acid', COOL, [['OM-9034', 290, 58, 17]]],
  ['ZYR-10', 'Zyrtec 10mg Tablets', 'alle', 'Cetirizine', '10 mg', 'Tablet', 3.05, 15, 'petra', 'Relief of allergy symptoms', COOL, [['ZY-2214', 58, 19, 12], ['ZY-2230', 365, 30, 0]]],
  ['CET-10', 'Cetirizine 10mg (Generic)', 'alle', 'Cetirizine', '10 mg', 'Tablet', 1.25, 15, 'jhd', 'Relief of allergy symptoms', COOL, [['CZ-7718', 410, 44, 10]]],
  ['VTD-50', 'Vitamin D3 50,000 IU Capsules', 'vita', 'Cholecalciferol', '50,000 IU', 'Capsule', 4.75, 10, 'amman', 'Vitamin D supplement', COOL, [['VD-5506', 28, 16, 7], ['VD-5519', 600, 40, 0]]],
];

export async function seed() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  await fetch(`http://${host}/emulator/v1/projects/${config.projectId}/databases/${config.database}/documents`, { method: 'DELETE' });
  // Test suites have their own database but share the accounts project, so they leave other accounts alone.
  if (config.database === '(default)') await fetch(`http://${config.authEmulatorHost}/emulator/v1/projects/${config.projectId}/accounts`, { method: 'DELETE', headers: { authorization: 'Bearer owner' } });

  const today = todayIn(config.timeZone);
  const at = (days, hour = 9) => Timestamp.fromDate(new Date(Date.parse(`${addDays(today, days)}T${String(hour).padStart(2, '0')}:00:00+03:00`)));
  const batch = db.batch();
  const { accounts } = JSON.parse(fs.readFileSync(new URL('./dev-accounts.json', import.meta.url)));
  const ids = {};
  for (const [i, a] of accounts.entries()) {
    const uid = col.users.doc().id.toLowerCase();
    ids[a.username] = uid;
    await auth.createUser({ uid, email: authEmail(uid), password: a.password, displayName: a.fullName, disabled: Boolean(a.disabled) });
    batch.set(col.users.doc(uid), { username: a.username, fullName: a.fullName, roleId: a.roleId, isActive: !a.disabled, createdAt: at(-120 + i), lastLoginAt: at(a.disabled ? -24 : -1, 8 + i) });
  }
  for (const [id, name] of Object.entries(ROLE_NAMES)) batch.set(col.roles.doc(id), { roleName: name });
  for (const [id, categoryName] of Object.entries(CATEGORIES)) batch.set(col.categories.doc(id), { categoryName });
  for (const [id, [companyName, phone, email]] of Object.entries(SUPPLIERS)) batch.set(col.suppliers.doc(id), { companyName, phone, email, createdAt: at(-120), updatedAt: at(-120) });
  batch.set(settingsRef, { defaultMinimumStock: 10, nearExpiryWarningDays: 90, updatedBy: ids['layla.h'], updatedAt: at(-100) });

  let n = 0;
  const move = (data, day) => { n += 1; batch.set(col.movements.doc(), { notes: '', supplierId: null, ...data, movementDate: addDays(today, day), createdAt: Timestamp.fromMillis(at(day, 9).toMillis() + n * 1000) }); };
  // Sales stay inside the current month, so "sold this month" on the dashboard always has data.
  const daysThisMonth = Number(today.slice(8));
  MEDICINES.forEach(([code, name, categoryId, activeIngredient, strength, dosageForm, price, minimumStockLevel, supplierId, generalUse, storageConditions, batches, isActive = true], m) => {
    const ref = col.medicines.doc(code.toLowerCase());
    batch.set(ref, { code, name, categoryId, activeIngredient, strength, dosageForm, price, minimumStockLevel, supplierId, generalUse, storageConditions, isActive, createdAt: at(-110), updatedAt: at(-110) });
    batches.forEach(([batchNumber, days, quantity, sold], b) => {
      const batchRef = col.batches.doc(`${ref.id}-${b + 1}`);
      const damaged = (m + b) % 9 === 4 ? 1 : 0;
      const parts = sold > 20 ? [Math.floor(sold / 2), sold - Math.floor(sold / 2) - 3, 3] : sold ? [sold] : [];
      const received = Math.min(-32, days - 40);
      batch.set(batchRef, { medicineId: ref.id, batchNumber, expiryDate: addDays(today, days), quantity, createdAt: at(received), updatedAt: at(-1) });
      const base = { medicineId: ref.id, batchId: batchRef.id };
      move({ ...base, movementType: 'INCOMING', quantity: quantity + sold + damaged, reason: 'RECEIVED', supplierId, userId: ids[m % 2 ? 'yazan.m' : 'layla.h'] }, received);
      // An expired batch was only sold before it expired.
      const last = Math.min(0, days);
      parts.forEach((q, i) => move({ ...base, movementType: 'OUTGOING', quantity: q, reason: 'DISPENSED', userId: ids['rana.k'] }, last - (i === parts.length - 1 && sold > 20 ? 0 : (m * 3 + i * 5) % Math.max(1, daysThisMonth))));
      if (damaged) move({ ...base, movementType: 'OUTGOING', quantity: damaged, reason: 'DAMAGED', notes: 'Box damaged in the storeroom', userId: ids['rana.k'] }, last);
    });
  });
  batch.set(versionRef, { version: 1 });
  await batch.commit();
  return { medicines: MEDICINES.length, movements: n, users: accounts.length };
}

if (process.argv[1]?.endsWith('seed.js')) console.log('Sample data saved:', await seed());
