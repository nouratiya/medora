// Stock, expiry and matching rules (FR-20 to FR-24, FR-33).
// Pure functions: the only place these rules are written. No status is ever saved.

export const STOCK = Object.freeze({ IN: 'IN_STOCK', LOW: 'LOW_STOCK', OUT: 'OUT_OF_STOCK' });
export const EXPIRY = Object.freeze({ VALID: 'VALID', NEAR: 'NEAR_EXPIRY', EXPIRED: 'EXPIRED', NONE: 'NONE' });
export const MOVEMENT = Object.freeze({ IN: 'INCOMING', OUT: 'OUTGOING' });
/** Outgoing reasons, FR-11. DISPENSED means "Dispensed or sold". */
export const REASONS = Object.freeze(['DISPENSED', 'EXPIRED', 'DAMAGED', 'RETURNED']);
export const DOSAGE_FORMS = Object.freeze([
  'Tablet', 'Capsule', 'Syrup', 'Suspension', 'Solution', 'Drops', 'Injection', 'Pen', 'Inhaler',
  'Spray', 'Cream', 'Ointment', 'Gel', 'Patch', 'Suppository', 'Sachet',
]);

const DAY = 86_400_000;

/** Calendar date (YYYY-MM-DD) in the pharmacy's timezone. */
export function todayIn(timeZone, now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}
export const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/** A batch can be used up to and including its expiry date. */
export const isExpired = (batch, today) => batch.expiryDate < today;
export const isNearExpiry = (batch, today, warningDays) =>
  !isExpired(batch, today) && daysBetween(today, batch.expiryDate) <= warningDays;

export function batchStatus(batch, today, warningDays) {
  if (batch.quantity <= 0) return 'OUT_OF_STOCK';
  if (isExpired(batch, today)) return EXPIRY.EXPIRED;
  return isNearExpiry(batch, today, warningDays) ? EXPIRY.NEAR : EXPIRY.VALID;
}

const sum = (list) => list.reduce((n, b) => n + b.quantity, 0);
const byExpiry = (a, b) => (a.expiryDate < b.expiryDate ? -1 : a.expiryDate > b.expiryDate ? 1 : 0)
  || String(a.batchNumber).localeCompare(String(b.batchNumber));

/** First Expiry, First Out: batches that may be dispensed, earliest expiry first. */
export const fefo = (batches, today) =>
  batches.filter((b) => b.quantity > 0 && !isExpired(b, today)).sort(byExpiry);

export const isLowStock = (quantity, minimum) => quantity < minimum;
export function stockStatus(available, minimum) {
  if (available <= 0) return STOCK.OUT;
  return isLowStock(available, minimum) ? STOCK.LOW : STOCK.IN;
}

/**
 * Everything derived from a medicine's batches.
 * totalQuantity is the sum of every batch; availableQuantity leaves out expired units,
 * and availability is always judged on it, so expired stock never looks usable.
 */
export function summarize(medicine, batches, today, warningDays) {
  const usable = fefo(batches, today);
  const expired = batches.filter((b) => b.quantity > 0 && isExpired(b, today));
  const availableQuantity = sum(usable);
  const latest = usable[0] ?? [...batches].sort(byExpiry).at(-1);
  let expiryStatus = EXPIRY.NONE;
  if (expired.length) expiryStatus = EXPIRY.EXPIRED;
  else if (usable.length) expiryStatus = isNearExpiry(usable[0], today, warningDays) ? EXPIRY.NEAR : EXPIRY.VALID;
  return {
    totalQuantity: sum(batches),
    availableQuantity,
    expiredQuantity: sum(expired),
    nearestExpiry: latest?.expiryDate ?? null,
    nearExpiry: usable.length > 0 && isNearExpiry(usable[0], today, warningDays),
    stockStatus: stockStatus(availableQuantity, medicine.minimumStockLevel),
    expiryStatus,
  };
}

/** Reorder List footnote: minimum x 2 minus stock, rounded up to the next 10. */
export const suggestedOrder = (available, minimum) => Math.max(0, Math.ceil((minimum * 2 - available) / 10) * 10);

export const lowStockAction = (available, minimum) => (available <= minimum * 0.6 ? 'REORDER_NOW' : 'ORDER_SOON');

/** Advice label only; it never changes stock. */
export function expiryAction(quantity, daysLeft) {
  if (daysLeft < 0) return 'REMOVE_FROM_STOCK';
  if (daysLeft <= 30) return quantity > 20 ? 'OFFER_DISCOUNT' : quantity >= 10 ? 'RETURN_TO_SUPPLIER' : 'TRANSFER_BRANCH';
  if (daysLeft <= 60) return quantity < 10 ? 'RETURN_TO_SUPPLIER' : 'SELL_FIRST';
  return quantity > 60 ? 'OFFER_DISCOUNT' : 'SELL_FIRST';
}

const squash = (s) => String(s ?? '').normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
/**
 * Alternatives match on active ingredient AND strength AND dosage form (FR-33).
 * Only typing differences are ignored: capitals, spaces and the order of combined ingredients.
 */
export function matchKey(m) {
  const ingredient = squash(m.activeIngredient).split(/\s*[+,&/]\s*/).filter(Boolean).sort().join('+');
  const strength = squash(m.strength).replace(/\s/g, '').replace(/[µμ]g/g, 'mcg');
  return [ingredient, strength, squash(m.dosageForm)].join('|');
}
export const isAlternative = (a, b) => a.medicineId !== b.medicineId && b.isActive && matchKey(a) === matchKey(b);
