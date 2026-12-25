import { get, post } from '../api.js';
import { dateText, errorText, shortName, t } from '../i18n.js';
import { badge, button, card, dateInput, form, h, input, medicinePicker, select, toast, toastError } from '../ui.js';
import { alternativeLinks, pagedTable } from './medicines.js';
import { fefo, REASONS } from '/shared/rules.js';
import { schemas } from '/shared/validate.js';

export const REASON_TEXT = { RECEIVED: 'Received', DISPENSED: 'Dispensed or sold', EXPIRED: 'Expired', DAMAGED: 'Damaged', RETURNED: 'Returned to supplier' };

const tabs = (can, current) => h('nav', { class: 'pills tabs', 'aria-label': t('Stock Movements') },
  [['incoming', 'Record Incoming'], ['outgoing', 'Record Outgoing'], ['history', 'History']]
    .filter(([id]) => id === 'history' || can('movements.record'))
    .map(([id, text]) => h('a', { class: 'pill', href: `/movements/${id}`, 'aria-current': id === current ? 'page' : undefined }, t(text))));

/** One ID per form content: sending the same form again cannot move stock twice. */
function requestId() {
  let id = crypto.randomUUID();
  return { get: () => id, renew: () => { id = crypto.randomUUID(); } };
}

export async function incoming({ can, go }) {
  const { suppliers, today } = await get('/options');
  const request = requestId();
  const supplier = select({ name: 'supplierId', label: t('Supplier'), placeholder: t('Choose a supplier'), options: suppliers });
  const fields = [
    medicinePicker({ name: 'medicineId', label: t('Medicine'), placeholder: t('Choose a medicine'), onpick: (m) => { if (m?.supplierId && !supplier.get()) supplier.set(m.supplierId); } }),
    supplier,
    input({ name: 'batchNumber', label: t('Batch number'), placeholder: t('e.g. B-2509'), maxlength: 50 }),
    dateInput({ name: 'expiryDate', label: t('Expiry date'), hint: t('Required. Must be a future date.') }),
    input({ name: 'quantity', label: t('Quantity'), placeholder: t('Number of boxes'), inputmode: 'numeric' }),
    dateInput({ name: 'movementDate', label: t('Date received'), value: today }),
    input({ name: 'notes', label: t('Notes (optional)'), placeholder: t('Add a short note'), wide: true, maxlength: 300 }),
  ];
  const el = form({
    fields, schema: () => schemas.incoming(today), submitText: t('Save Movement'),
    values: (v) => ({ ...v, requestId: request.get() }),
    save: (v) => post('/movements/incoming', v),
    done: (_r, v) => { toast(t('{n} units added to batch {batch}.', { n: v.quantity, batch: v.batchNumber.toUpperCase() })); go('/movements/incoming', { replace: true }); },
    cancel: () => go(can('users.manage') ? '/movements/history' : '/dashboard'),
  });
  el.addEventListener('input', request.renew);
  return { title: t('Stock Movements'), body: [tabs(can, 'incoming'), h('div', { class: 'grid move-grid' },
    card(t('Record Incoming Medicine'), h('div', { style: { height: '20px' } }), el),
    h('section', { class: 'card rules' }, h('h2', { style: { color: 'var(--ink)' } }, t('What happens when you save')),
      h('p', null, t('The batch quantity goes up.')), h('p', null, t('The medicine total is updated automatically.')),
      h('p', null, t('The movement is saved with the date, quantity, batch and your name.')),
      h('strong', null, t('Batch number and expiry date are required, so an expired medicine can never look available.'))))] };
}

export async function outgoing({ can, go, query }) {
  const [{ today }, preset] = await Promise.all([get('/options'), query.medicine ? get(`/medicines/${query.medicine}`) : null]);
  const request = requestId();
  let data = null;
  const usable = () => (data ? fefo(data.batches, today) : []);
  const batch = select({ name: 'batchId', label: t('Batch'), placeholder: t('Choose a batch'), options: [], hint: t('Suggested by FEFO: earliest expiry date first.'), onchange: check });
  const quantity = input({ name: 'quantity', label: t('Quantity'), placeholder: t('Number of boxes'), inputmode: 'numeric' });
  const notes = input({ name: 'notes', label: t('Notes (optional)'), placeholder: t('Add a short note'), maxlength: 300 });
  const reason = select({ name: 'reason', label: t('Reason'), placeholder: t('Choose a reason'), options: REASONS.map((id) => ({ id, name: t(REASON_TEXT[id]) })), value: 'DISPENSED', onchange: fill });
  const medicine = medicinePicker({ name: 'medicineId', label: t('Medicine'), placeholder: t('Choose a medicine'), value: preset?.medicine, onpick: async (m) => {
    data = null;
    fill();
    if (!m) return;
    try {
      const found = await get(`/medicines/${m.medicineId}`);
      if (medicine.get() !== m.medicineId) return;
      data = found;
      fill();
      if (!found.batches.some((b) => b.quantity > 0)) batch.setError(t('This medicine has no stock.'));
      else if (reason.get() === 'DISPENSED' && !usable().length) batch.setError(errorText({ code: 'EXPIRED_BATCH_BLOCKED' }));
    } catch (e) { toastError(e); }
  } });
  const other = h('section', { class: 'card', hidden: true });

  /** Lists the batches with stock. Expired ones are shown but cannot be picked for a sale. */
  function fill() {
    const stock = data?.batches.filter((b) => b.quantity > 0) ?? [];
    const selling = reason.get() === 'DISPENSED';
    const first = reason.get() === 'EXPIRED' ? stock.find((b) => b.status === 'EXPIRED') : selling ? usable()[0] : stock[0];
    batch.fill(stock.map((b) => ({ id: b.batchId, name: `${b.batchNumber} · ${t(b.status === 'EXPIRED' ? 'expired {date}' : 'expires {date}', { date: dateText(b.expiryDate) })} · ${t('{n} left', { n: b.quantity })}` })), first?.batchId);
    for (const o of batch.target.options) o.disabled = selling && stock.find((b) => b.batchId === o.value)?.status === 'EXPIRED';
    batch.setError();
    check();
  }
  function check() {
    const chosen = data?.batches.find((b) => b.batchId === batch.get());
    const n = Number(quantity.get());
    const selling = reason.get() === 'DISPENSED';
    quantity.setError(chosen && n > chosen.quantity ? errorText({ code: 'NOT_ENOUGH_STOCK', params: { available: chosen.quantity } }) : '');
    const later = selling && chosen && usable()[0]?.expiryDate < chosen.expiryDate;
    notes.label.textContent = later ? `${t('Why this batch and not the earliest one?')} *` : t('Notes (optional)');
    // Not enough stock, so offer the alternatives.
    const total = usable().reduce((s, b) => s + b.quantity, 0);
    const short = selling && data && (total === 0 || n > total);
    other.hidden = !short;
    if (short) other.replaceChildren(h('h2', null, t('Alternatives')), h('p', { class: 'note', style: { marginTop: '12px' } }, t('Same active ingredient, strength and dosage form.')),
      data.alternatives.length ? alternativeLinks(data.alternatives) : h('p', { class: 'empty' }, t('No alternative is registered.')));
  }
  const fields = [medicine, reason, batch, dateInput({ name: 'movementDate', label: t('Date'), value: today }), quantity, notes];
  const el = form({
    fields, schema: () => schemas.outgoing(today), submitText: t('Save Movement'),
    values: (v) => ({ ...v, requestId: request.get() }),
    save: (v) => post('/movements/outgoing', v),
    done: (_r, v) => { toast(t('{n} units recorded as outgoing.', { n: v.quantity })); go('/movements/outgoing', { replace: true }); },
    cancel: () => go(can('users.manage') ? '/movements/history' : '/dashboard'),
  });
  el.addEventListener('input', request.renew);
  el.addEventListener('change', request.renew);
  quantity.target.addEventListener('input', () => setTimeout(check));
  if (preset) { data = preset; fill(); }
  return { title: t('Stock Movements'), body: [tabs(can, 'outgoing'), h('div', { class: 'grid move-grid' },
    card(t('Record Outgoing Medicine'), h('div', { style: { height: '20px' } }), el),
    h('div', { class: 'grid' }, h('section', { class: 'card rules' }, h('h2', { style: { color: 'var(--ink)' } }, t('Rules checked by the system')),
      h('div', null, badge(t('Expired batches are blocked'), 'red')), h('p', null, t('An expired batch cannot be dispensed or sold.')),
      h('p', null, t('The quantity cannot be more than the available quantity.')), h('p', null, t('The batch with the earliest expiry date is suggested first (FEFO).')),
      h('strong', null, t('Reasons: Dispensed or sold, Expired, Damaged, Returned to supplier.'))), other))] };
}

export const movementColumns = () => [
  { label: t('Date'), width: 110, cell: (m) => h('b', null, dateText(m.movementDate)) },
  { label: t('Medicine'), width: 190, cell: (m) => m.medicineName },
  { label: t('Batch'), width: 100, cell: (m) => m.batchNumber },
  { label: t('Type'), width: 110, cell: (m) => (m.movementType === 'INCOMING' ? badge(t('Incoming'), 'green') : badge(t('Outgoing'))) },
  { label: t('Qty'), width: 80, cell: (m) => h('bdi', null, `${m.movementType === 'INCOMING' ? '+' : '-'}${m.quantity}`) },
  { label: t('Reason'), width: 160, cell: (m) => h('span', null, t(REASON_TEXT[m.reason]), m.notes && h('span', { class: 'sub', style: { color: 'var(--muted)' } }, m.notes)) },
  { label: t('Supplier'), width: 170, cell: (m) => m.supplierName ?? '-' },
  { label: t('Recorded by'), cell: (m) => h('span', { title: m.userName }, shortName(m.userName)) },
];

/** Medicine, type and date filters, shared with the movement report. */
export function movementFilters(today, changed) {
  const state = { from: `${today.slice(0, 7)}-01`, to: today };
  const set = (part) => { Object.assign(state, part); changed(state); };
  const fields = [
    medicinePicker({ name: 'medicineId', label: t('Medicine'), dark: true, placeholder: t('All medicines'), status: 'active', onpick: (m) => set({ medicineId: m?.medicineId }) }),
    select({ name: 'type', label: t('Type'), options: [{ id: '', name: t('All types') }, { id: 'INCOMING', name: t('Incoming') }, { id: 'OUTGOING', name: t('Outgoing') }], onchange: (type) => set({ type }) }),
    dateInput({ name: 'from', label: t('From date'), value: state.from, onchange: (from) => set({ from }) }),
    dateInput({ name: 'to', label: t('To date'), value: state.to, onchange: (to) => set({ to }) }),
  ];
  return { state, el: h('div', { class: 'form', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' } }, fields.map((f) => f.el)) };
}

export async function history({ can }) {
  const { today } = await get('/options');
  const filters = movementFilters(today, () => list.run().catch(toastError));
  const list = pagedTable({
    empty: t('No movement matches these filters.'), columns: movementColumns(),
    load: async (have) => { const r = await get('/movements', { ...filters.state, after: have.at(-1)?.movementId }); return { items: r.items, more: Boolean(r.next) }; },
  });
  await list.run();
  return { title: t('Stock Movements'), body: [tabs(can, 'history'), h('section', { class: 'card no-print' }, filters.el),
    h('section', { class: 'card' }, h('div', { class: 'card-head', style: { marginBottom: '14px' } }, h('h2', null, t('Stock movement history')),
      can('reports.view') && button(t('Print report'), { kind: 'outline big no-print', onclick: () => window.print() })), list.box)] };
}
