import { get } from '../api.js';
import { dateText, t } from '../i18n.js';
import { badge, button, daysBadge, h, medicineLink, stockBadge, table } from '../ui.js';

export const EXPIRY_ACTION = { REMOVE_FROM_STOCK: 'Remove from Stock', OFFER_DISCOUNT: 'Offer Discount', RETURN_TO_SUPPLIER: 'Return to Supplier', TRANSFER_BRANCH: 'Transfer to Another Branch', SELL_FIRST: 'Sell First' };
const LOW_ACTION = { REORDER_NOW: 'Reorder Now', ORDER_SOON: 'Order Soon' };

/** Filter buttons above a table; choosing one redraws only the table. */
function filtered(pills, first, draw) {
  const box = h('section', { class: 'card' });
  const bar = h('div', { class: 'pills', role: 'group', 'aria-label': t('Filter') });
  const choose = (id) => {
    bar.replaceChildren(...pills.map(([key, text]) => h('button', { class: 'pill', type: 'button', 'aria-current': key === id ? 'true' : undefined, onclick: () => choose(key) }, text)));
    box.replaceChildren(draw(id));
  };
  choose(first);
  return [bar, box];
}

export async function expiry() {
  const { items, warningDays } = await get('/alerts/expiry');
  const pills = [['all', t('All ({n} days)', { n: warningDays })], ...[30, 60, 90].map((n) => [n, t('{n} days', { n })])];
  return { title: t('Expiry Alerts'), live: true, body: [
    ...filtered(pills, 'all', (id) => table([
      { label: t('Medicine'), width: 300, cell: (r) => h('span', null, medicineLink(r), ' ', h('span', { class: 'hint code' }, r.batchNumber)) },
      { label: t('Expiry date'), width: 190, cell: (r) => dateText(r.expiryDate) },
      { label: t('Quantity'), width: 140, cell: (r) => String(r.quantity) },
      { label: t('Days left'), width: 150, cell: (r) => daysBadge(r.daysLeft) },
      { label: t('Suggested action'), cell: (r) => badge(t(EXPIRY_ACTION[r.action])) },
    ], items.filter((r) => id === 'all' || (!r.expired && r.daysLeft <= id)), { empty: t('No batch is close to its expiry date.') })),
    h('p', { class: 'note' }, t('Red: 30 days or less. Orange: 31 to 60 days. Yellow: 61 to 90 days.')),
  ] };
}

export async function lowStock({ query }) {
  const { items } = await get('/alerts/low-stock');
  const pills = [['all', t('All')], ['LOW_STOCK', t('Low stock')], ['OUT_OF_STOCK', t('Out of stock')]];
  return { title: t('Low-Stock Alerts'), live: true, body: [
    ...filtered(pills, query.show === 'out' ? 'OUT_OF_STOCK' : 'all', (id) => table([
      { label: t('Medicine'), width: 300, cell: (r) => medicineLink(r) },
      { label: t('In stock'), width: 150, cell: (r) => String(r.availableQuantity) },
      { label: t('Minimum level'), width: 170, cell: (r) => String(r.minimumStockLevel) },
      { label: t('Status'), width: 170, cell: (r) => stockBadge(r.stockStatus) },
      { label: t('Suggested action'), cell: (r) => badge(t(LOW_ACTION[r.action])) },
    ], items.filter((r) => id === 'all' || r.stockStatus === id), { empty: t('Every medicine is above its minimum level.') })),
    h('p', { class: 'note' }, t('Low stock: below the minimum level. Out of stock: 0 units left. Expired units are not counted.')),
  ] };
}

/** Spreadsheet file. A leading ' stops Excel from running text such as "=1+1" as a formula. */
export function downloadCsv(name, header, rows) {
  const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) && typeof v !== 'number' ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const url = URL.createObjectURL(new Blob([`\ufeff${[header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function reorder() {
  const { items } = await get('/reorder');
  const save = () => downloadCsv('medora-reorder-list.csv', [t('Medicine'), t('Medicine code'), t('In stock'), t('Minimum level'), t('Supplier'), t('Suggested order')],
    items.map((r) => [r.name, r.code, r.availableQuantity, r.minimumStockLevel, r.supplierName, r.suggestedOrder]));
  return { title: t('Reorder List'), live: true, body: h('section', { class: 'card' },
    h('div', { class: 'card-head', style: { marginBottom: '14px' } },
      h('div', null, h('h2', null, t('Low-stock medicines and their suppliers')), h('p', { class: 'note', style: { marginTop: '4px' } }, t('Medicines below the minimum level, with the supplier to order from.'))),
      button(t('Export list'), { kind: 'outline', onclick: save, disabled: !items.length })),
    table([
      { label: t('Medicine'), width: 352, cell: (r) => medicineLink(r) },
      { label: t('In stock'), width: 100, cell: (r) => String(r.availableQuantity) },
      { label: t('Minimum level'), width: 120, cell: (r) => String(r.minimumStockLevel) },
      { label: t('Status'), width: 140, cell: (r) => stockBadge(r.stockStatus) },
      { label: t('Supplier'), width: 220, cell: (r) => r.supplierName ?? '-' },
      { label: t('Suggested order'), cell: (r) => badge(t('Order {n}', { n: r.suggestedOrder })) },
    ], items, { empty: t('Every medicine is above its minimum level.') }),
    h('p', { class: 'note', style: { marginTop: '14px' } }, t('Suggested order = minimum level × 2 minus the quantity in stock, rounded up to the next 10.'))) };
}
