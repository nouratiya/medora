import { get } from '../api.js';
import { dateText, dateTime, t } from '../i18n.js';
import { badge, button, choice, h, icon, stockBadge, table, toastError } from '../ui.js';
import { movementColumns, movementFilters } from './movements.js';

const TYPES = {
  'current-stock': ['Current Stock', 'Quantity of every medicine in stock now.', 'box', 'Current Stock Report', ['category', 'stock', 'expiry']],
  'low-stock': ['Low-Stock Medicines', 'Medicines below their minimum stock level.', 'warning', 'Low-Stock Medicines Report', ['category', 'stock']],
  expiry: ['Near-Expiry and Expired', 'Batches close to expiry or already expired.', 'clock', 'Near-Expiry and Expired Report', ['category', 'expiry']],
  movements: ['Stock Movement History', 'All incoming and outgoing movements.', 'swap', 'Stock Movement History Report', []],
};
const named = (r) => h('span', null, h('b', null, r.name), ' ', h('span', { class: 'hint' }, r.code));
const COLUMNS = {
  'current-stock': () => [
    { label: t('Medicine'), width: 260, cell: named },
    { label: t('Category'), width: 190, cell: (r) => r.categoryName ?? '-' },
    { label: t('Quantity'), width: 110, cell: (r) => h('span', null, String(r.totalQuantity), r.expiredQuantity > 0 && h('span', { class: 'sub code' }, t('{n} expired', { n: r.expiredQuantity }))) },
    { label: t('Minimum level'), width: 140, cell: (r) => String(r.minimumStockLevel) },
    { label: t('Nearest expiry'), width: 170, cell: (r) => h('span', null, dateText(r.nearestExpiry), ' ', r.batches > 1 && h('span', { class: 'hint' }, t('{n} batches', { n: r.batches }))) },
    { label: t('Status'), cell: (r) => (r.stockStatus === 'IN_STOCK' && r.nearExpiry ? badge(t('Expiring soon'), 'orange') : stockBadge(r.stockStatus)) },
  ],
  'low-stock': () => [
    { label: t('Medicine'), width: 260, cell: named },
    { label: t('Current quantity'), width: 150, cell: (r) => String(r.availableQuantity) },
    { label: t('Minimum level'), width: 140, cell: (r) => String(r.minimumStockLevel) },
    { label: t('Supplier'), width: 230, cell: (r) => r.supplierName ?? '-' },
    { label: t('Status'), width: 140, cell: (r) => stockBadge(r.stockStatus) },
    { label: t('Reorder status'), cell: (r) => badge(t('Order {n}', { n: r.suggestedOrder })) },
  ],
  expiry: () => [
    { label: t('Medicine'), width: 330, cell: named },
    { label: t('Batch number'), width: 180, cell: (r) => r.batchNumber },
    { label: t('Expiry date'), width: 180, cell: (r) => dateText(r.expiryDate) },
    { label: t('Remaining quantity'), width: 180, cell: (r) => String(r.quantity) },
    { label: t('Status'), cell: (r) => (r.expired ? badge(t('Expired'), 'red') : badge(t('Near expiry'), 'orange')) },
  ],
  movements: movementColumns,
};

export async function page({ params, go }) {
  if (!TYPES[params.type]) { go('/reports/current-stock', { replace: true }); return { title: t('Reports'), body: [] }; }
  const [, , , heading, filters] = TYPES[params.type];
  const options = await get('/options');
  const moves = params.type === 'movements' ? movementFilters(options.today, () => {}) : null;
  const state = moves?.state ?? {};
  const result = h('div');
  const pick = {
    category: [t('Category'), t('All categories'), options.categories],
    stock: [t('Stock status'), t('All statuses'), [['IN_STOCK', 'In stock'], ['LOW_STOCK', 'Low stock'], ['OUT_OF_STOCK', 'Out of stock']].filter(([id]) => params.type !== 'low-stock' || id !== 'IN_STOCK').map(([id, name]) => ({ id, name: t(name) }))],
    expiry: [t('Expiry status'), t('All'), [['VALID', 'Valid'], ['NEAR_EXPIRY', 'Near expiry'], ['EXPIRED', 'Expired']].filter(([id]) => params.type !== 'expiry' || id !== 'VALID').map(([id, name]) => ({ id, name: t(name) }))],
  };
  const generate = button(t('Generate'), { kind: 'big', onclick: () => run().catch(toastError) });
  async function run() {
    generate.disabled = true;
    try {
      const start = performance.now();
      const r = await get(`/reports/${params.type}`, state);
      const body = table(COLUMNS[params.type](), r.items, { empty: t('No record matches these filters.') });
      const seconds = ((performance.now() - start) / 1000).toFixed(2);
      result.replaceChildren(h('p', { class: 'print-only note' }, `Medora · ${dateTime(r.generatedAt)}`), body,
        h('p', { class: 'note', style: { marginTop: '18px' } }, r.truncated && `${t('Only the newest {n} movements are shown. Choose a shorter period.', { n: r.limit })} `, t('The report was made in {s} seconds.', { s: seconds })));
    } finally { generate.disabled = false; }
  }
  await run();
  return { title: t('Reports'), section: '/reports', body: [
    h('nav', { class: 'grid report-types no-print', 'aria-label': t('Reports') }, Object.entries(TYPES).map(([id, [name, text, picture]]) => h('a', { class: 'card report-type', href: `/reports/${id}`, 'aria-current': id === params.type ? 'page' : undefined },
      h('span', null, icon(picture, 20)), h('h2', null, t(name)), h('p', { class: 'note' }, t(text))))),
    h('section', { class: 'card big-title' },
      h('div', { class: 'card-head report-head' }, h('h2', null, t(heading)), h('div', { class: 'actions no-print' }, generate, button(t('Print report'), { kind: 'outline big', onclick: () => window.print() }))),
      moves ? h('div', { class: 'no-print', style: { marginBottom: '16px' } }, moves.el) : h('div', { class: 'report-filters no-print' }, filters.map((key) => {
        const [name, all, list] = pick[key];
        return h('label', { class: 'field' }, h('span', { class: 'label' }, name), choice({ options: [{ id: '', name: all }, ...list], onchange: (v) => { state[key] = v; } }).el);
      })), result)] };
}
