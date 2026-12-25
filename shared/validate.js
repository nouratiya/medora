// Input rules used by the forms and, independently, by the API.
// Error values are message codes that the browser translates.
import { DOSAGE_FORMS, REASONS } from './rules.js';
import { ROLES } from './permissions.js';

const bad = (code, params) => ({ error: { code, params } });
const ok = (value) => ({ value });
const empty = (v) => v === undefined || v === null || v === '';
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export const text = ({ max, required = false, min = 0 }) => (v) => {
  if (empty(v)) return required ? bad('required') : ok('');
  if (typeof v !== 'string' || CONTROL.test(v)) return bad('invalid');
  const s = v.trim();
  if (!s) return required ? bad('required') : ok('');
  if (s.length > max) return bad('tooLong', { max });
  if (s.length < min) return bad('tooShort', { min });
  return ok(s);
};
export const id = ({ required = false } = {}) => (v) => {
  if (empty(v)) return required ? bad('required') : ok(null);
  return typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v) ? ok(v) : bad('invalid');
};
const number = (v) => (typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN);
export const int = ({ min, max, required = true, minCode }) => (v) => {
  if (empty(v)) return required ? bad('required') : ok(null);
  const n = number(v);
  if (!Number.isInteger(n)) return bad('wholeNumber');
  if (n < min) return bad(minCode ?? 'min', { min });
  return n > max ? bad('max', { max }) : ok(n);
};
export const price = () => (v) => {
  if (empty(v)) return ok(null);
  const n = number(v);
  if (!Number.isFinite(n)) return bad('invalidPrice');
  if (n < 0) return bad('negative');
  if (n > 99_999_999) return bad('max', { max: 99_999_999 });
  return Math.abs(n * 100 - Math.round(n * 100)) > 1e-6 ? bad('twoDecimals') : ok(Math.round(n * 100) / 100);
};
export const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
export const date = ({ required = true, after, notAfter } = {}) => (v) => {
  if (empty(v)) return required ? bad('required') : ok(null);
  if (!isDate(v) || v < '2000-01-01' || v > '2100-12-31') return bad('invalidDate');
  if (after && v <= after) return bad('futureDate');
  return notAfter && v > notAfter ? bad('notFuture') : ok(v);
};
export const oneOf = (values, { required = true } = {}) => (v) => {
  if (empty(v)) return required ? bad('required') : ok(null);
  return values.includes(v) ? ok(v) : bad('invalid');
};
const pattern = (rule, re, code) => (v) => {
  const r = rule(v);
  return r.error || !r.value || re.test(r.value) ? r : bad(code);
};
const map = (rule, fn) => (v) => {
  const r = rule(v);
  return r.error ? r : ok(fn(r.value));
};
const idList = (max) => (v) => {
  if (empty(v)) return ok([]);
  if (!Array.isArray(v) || v.length > max || v.some((x) => id({ required: true })(x).error)) return bad('invalid');
  return ok([...new Set(v)]);
};

/** Checks input against a schema. Fields outside the schema are refused, not ignored. */
export function check(schema, input) {
  const errors = {};
  const value = {};
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  for (const key of Object.keys(source)) if (!Object.hasOwn(schema, key)) errors[key] = { code: 'unknownField' };
  for (const [key, rule] of Object.entries(schema)) {
    const r = rule(source[key]);
    if (r.error) errors[key] = r.error;
    else value[key] = r.value;
  }
  return { value, errors, valid: Object.keys(errors).length === 0 };
}

const QTY = { min: 1, max: 1_000_000, minCode: 'positive' };
const password = (required) => (v) => {
  if (empty(v)) return required ? bad('required') : ok(null);
  if (typeof v !== 'string' || v.length > 128) return bad('invalid');
  return v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v) ? ok(v) : bad('weakPassword');
};
const username = pattern(map(text({ max: 50, required: true }), (s) => s.toLowerCase()), /^[a-z0-9][a-z0-9._-]{2,49}$/, 'invalidUsername');

export const schemas = {
  login: () => ({
    username: map(text({ max: 50, required: true }), (s) => s.toLowerCase()),
    password: (v) => (empty(v) ? bad('required') : typeof v === 'string' && v.length <= 128 ? ok(v) : bad('invalid')),
  }),
  medicine: () => ({
    name: text({ max: 100, required: true }),
    code: map(pattern(text({ max: 30, required: true }), /^[A-Za-z0-9][A-Za-z0-9._/-]*$/, 'invalidCode'), (s) => s.toUpperCase()),
    categoryId: id(),
    supplierId: id(),
    activeIngredient: text({ max: 100, required: true }),
    strength: text({ max: 30, required: true }),
    dosageForm: oneOf(DOSAGE_FORMS),
    price: price(),
    minimumStockLevel: int({ min: 0, max: 1_000_000, required: false, minCode: 'negative' }),
    generalUse: text({ max: 500 }),
    storageConditions: text({ max: 500 }),
  }),
  incoming: (today) => ({
    requestId: id({ required: true }),
    medicineId: id({ required: true }),
    supplierId: id({ required: true }),
    batchNumber: map(pattern(text({ max: 50, required: true }), /^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/, 'invalidCode'), (s) => s.toUpperCase()),
    expiryDate: date({ after: today }),
    quantity: int(QTY),
    movementDate: date({ notAfter: today }),
    notes: text({ max: 300 }),
  }),
  outgoing: (today) => ({
    requestId: id({ required: true }),
    medicineId: id({ required: true }),
    batchId: id({ required: true }),
    reason: oneOf(REASONS),
    quantity: int(QTY),
    movementDate: date({ notAfter: today }),
    notes: text({ max: 300 }),
  }),
  supplier: () => ({
    companyName: text({ max: 100, required: true }),
    phone: pattern(text({ max: 20, required: true }), /^\+?[0-9][0-9 ()-]{5,}$/, 'invalidPhone'),
    email: pattern(text({ max: 100, required: true }), /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/, 'invalidEmail'),
    medicineIds: idList(300),
  }),
  category: () => ({ categoryName: text({ max: 50, required: true }) }),
  settings: () => ({
    defaultMinimumStock: int({ min: 0, max: 1_000_000, minCode: 'negative' }),
    nearExpiryWarningDays: int({ min: 1, max: 730 }),
  }),
  userCreate: () => ({
    fullName: text({ max: 100, required: true }), username, password: password(true), roleId: oneOf(Object.values(ROLES)),
  }),
  userUpdate: () => ({
    fullName: text({ max: 100, required: true }), username, password: password(false), roleId: oneOf(Object.values(ROLES)),
  }),
};
