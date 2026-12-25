import { get, post, put } from '../api.js';
import { dateText, errorText, t } from '../i18n.js';
import { badge, button, card, choice, confirmAction, crumb, dialog, form, h, icon, input, medicineLink, searchBox, select, stockBadge, stockCount, suggest, table, textarea, toast, toastError } from '../ui.js';
import { daysBetween, DOSAGE_FORMS } from '/shared/rules.js';
import { schemas } from '/shared/validate.js';

/** Stock problems first, then expiry. Red when 30 days or less are left. */
function statusBadge(m, today) {
  if (!m.isActive) return badge(t('Deactivated'));
  if (m.stockStatus !== 'IN_STOCK' || !m.nearExpiry) return stockBadge(m.stockStatus);
  return badge(t('Expiring soon'), daysBetween(today, m.nearestExpiry) <= 30 ? 'red' : 'orange');
}

/** Counts pages of results as they are loaded. */
export function pagedTable({ load, columns, empty }) {
  const box = h('div');
  let items = [];
  let turn = 0;
  async function run(more = false) {
    const mine = ++turn;
    const page = await load(more ? items : []);
    if (mine !== turn) return;
    items = more ? [...items, ...page.items] : page.items;
    const button_ = page.more && button(t('Load more'), { kind: 'outline', onclick: (e) => { e.target.disabled = true; run(true).catch(toastError); } });
    box.replaceChildren(table(columns, items, { empty }),
      page.more ? h('div', { class: 'more no-print' }, h('p', { class: 'note' }, page.total ? t('Showing {n} of {total}', { n: items.length, total: page.total.toLocaleString('en-US') }) : t('Showing {n}', { n: items.length })), button_) : '');
  }
  return { box, run };
}

export async function inventory({ query, can, go }) {
  const { categories, today } = await get('/options');
  const state = { q: query.q ?? '', category: query.category ?? '', stock: query.stock ?? '', expiry: query.expiry ?? '' };
  const list = pagedTable({
    empty: t('No medicine found.'),
    load: async (have) => {
      const inactive = state.stock === 'INACTIVE';
      const r = await get('/medicines', { ...state, stock: inactive ? '' : state.stock, status: inactive ? 'inactive' : 'active', offset: have.length });
      return { ...r, more: have.length + r.items.length < r.total };
    },
    columns: [
      { label: t('Medicine'), width: 190, cell: (m) => medicineLink(m) },
      { label: t('Active ingredient'), width: 170, cell: (m) => m.activeIngredient },
      { label: t('Strength and form'), width: 140, cell: (m) => `${m.strength} · ${t(m.dosageForm)}` },
      { label: t('Expiry date'), width: 110, cell: (m) => dateText(m.nearestExpiry) },
      { label: t('Qty'), width: 70, cell: (m) => h('span', null, String(m.totalQuantity), m.expiredQuantity > 0 && h('span', { class: 'sub code' }, t('{n} expired', { n: m.expiredQuantity }))) },
      { label: t('Cost'), width: 80, cell: (m) => (m.price === null ? '-' : `JOD ${m.price.toFixed(2)}`) },
      { label: t('Supplier'), width: 160, cell: (m) => m.supplierName ?? '-' },
      { label: t('Stock status'), cell: (m) => statusBadge(m, today) },
    ],
  });
  const change = (part) => {
    Object.assign(state, part);
    const q = new URLSearchParams(Object.entries(state).filter(([, v]) => v)).toString();
    history.replaceState(null, '', q ? `/medicines?${q}` : '/medicines');
    list.run().catch(toastError);
  };
  const filter = (key, name, options) => choice({
    label: name, value: state[key], options: [{ id: '', name: `${name}: ${t('All')}` }, ...options.map((o) => ({ id: o.id, name: `${name}: ${o.name}` }))], onchange: (v) => change({ [key]: v }),
  }).el;
  const search = searchBox({ placeholder: t('Search by medicine name or active ingredient'), value: state.q, live: true, onsearch: (q) => change({ q }) });
  await list.run();
  return { title: t('Medicine Inventory'), live: true, body: [
    h('div', { class: 'toolbar no-print' }, search.el, button(t('Scan Barcode'), { kind: 'outline big', onclick: () => scan(go) }),
      can('medicines.manage') && button(t('+ Add Medicine'), { href: '/medicines/new', kind: 'big' })),
    h('div', { class: 'filters no-print' },
      filter('category', t('Category'), categories),
      filter('stock', t('Stock status'), [{ id: 'IN_STOCK', name: t('In stock') }, { id: 'LOW_STOCK', name: t('Low stock') }, { id: 'OUT_OF_STOCK', name: t('Out of stock') }, ...(can('medicines.manage') ? [{ id: 'INACTIVE', name: t('Deactivated') }] : [])]),
      filter('expiry', t('Expiry status'), [{ id: 'VALID', name: t('Valid') }, { id: 'NEAR_EXPIRY', name: t('Near expiry') }, { id: 'EXPIRED', name: t('Expired') }])),
    h('section', { class: 'card' }, list.box),
  ] };
}

/** Finds a medicine by its code: camera where the browser can read barcodes, USB scanner or typing everywhere. */
function scan(go) {
  let stream;
  let timer;
  const code = input({ name: 'code', label: t('Medicine code'), placeholder: t('Scan or type the code') });
  const find = async (value) => {
    const wanted = value.trim().toUpperCase();
    if (!wanted) { code.setError(errorText({ code: 'required' })); return; }
    try {
      const { items } = await get('/medicines', { q: wanted, limit: 20 });
      const found = items.find((m) => m.code === wanted);
      if (!found) { code.set(wanted); code.setError(t('No medicine has this code.')); return; }
      box.close();
      go(`/medicines/${found.medicineId}`);
    } catch (e) { toastError(e); }
  };
  const video = h('video', { autoplay: true, muted: true, playsinline: true, hidden: true });
  const box = dialog(t('Scan Barcode'), video, h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); find(code.get()); } }, code.el,
    h('div', { class: 'actions end' }, button(t('Cancel'), { kind: 'outline', onclick: () => box.close() }), button(t('Find medicine'), { type: 'submit' }))));
  code.target.focus();
  box.addEventListener('close', () => { clearInterval(timer); stream?.getTracks().forEach((x) => x.stop()); });
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices) return;
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then((s) => {
    stream = s;
    if (!box.isConnected) { s.getTracks().forEach((x) => x.stop()); return; }
    video.srcObject = s;
    video.hidden = false;
    const detector = new BarcodeDetector();
    let last = '';
    timer = setInterval(async () => {
      const [hit] = await detector.detect(video).catch(() => []);
      if (hit && hit.rawValue !== last) { last = hit.rawValue; find(last); }
    }, 300);
  }).catch(() => { /* no camera or not allowed: typing still works */ });
}

export async function edit({ params, go }) {
  const [options, current] = await Promise.all([get('/options'), params.id ? get(`/medicines/${params.id}`) : null]);
  const m = current?.medicine;
  const back = m ? `/medicines/${m.medicineId}` : '/medicines';
  const title = m ? t('Edit Medicine') : t('Add Medicine');
  const f = {
    name: input({ name: 'name', label: `${t('Medicine name')} *`, placeholder: t('e.g. Nurofen 400mg Tablets'), value: m?.name, maxlength: 100 }),
    code: input({ name: 'code', label: `${t('Medicine code')} *`, placeholder: t('e.g. NUR-400'), value: m?.code, maxlength: 30 }),
    categoryId: select({ name: 'categoryId', label: t('Category'), placeholder: t('Select category'), options: options.categories, value: m?.categoryId, tiny: true }),
    supplierId: select({ name: 'supplierId', label: t('Supplier'), placeholder: t('Select supplier'), options: options.suppliers, value: m?.supplierId, tiny: true }),
    activeIngredient: input({ name: 'activeIngredient', label: `${t('Active ingredient')} *`, placeholder: t('e.g. Ibuprofen'), value: m?.activeIngredient, list: options.ingredients, maxlength: 100 }),
    strength: input({ name: 'strength', label: `${t('Strength')} *`, placeholder: t('e.g. 400 mg'), value: m?.strength, maxlength: 30 }),
    dosageForm: select({ name: 'dosageForm', label: `${t('Dosage form')} *`, placeholder: t('Select form'), options: DOSAGE_FORMS.map((x) => ({ id: x, name: t(x) })), value: m?.dosageForm, tiny: true }),
    price: input({ name: 'price', label: t('Price (JOD)'), placeholder: '0.00', value: m?.price?.toFixed(2), inputmode: 'decimal' }),
    minimumStockLevel: input({ name: 'minimumStockLevel', label: `${t('Minimum stock level')} *`, placeholder: t('e.g. 10'), wide: true, inputmode: 'numeric', value: String(m?.minimumStockLevel ?? options.settings.defaultMinimumStock) }),
    generalUse: textarea({ name: 'generalUse', label: t('What it is used for'), placeholder: t('General use only, e.g. pain relief and fever reduction'), value: m?.generalUse, maxlength: 500 }),
    storageConditions: textarea({ name: 'storageConditions', label: t('Usual storage conditions'), placeholder: t('e.g. Store below 25 °C in a dry place, away from light'), value: m?.storageConditions, maxlength: 500 }),
  };
  const fields = Object.values(f);
  const grid = (list) => h('div', { class: 'form tight h42' }, list.map((x) => x.el));
  const el = form({
    cls: 'grid dark-labels', fields, schema: schemas.medicine, submitText: t('Save Medicine'), submitKind: '', actionsClass: 'actions', before: true,
    extra: [card(t('Medicine details'), grid(fields.slice(0, 9))),
      card(t('General product information'), grid(fields.slice(9)), h('p', { class: 'note', style: { marginTop: '16px' } }, t('General product information only. Do not add medical advice or dosing instructions. The quantity is added later with Stock Movements – Incoming.')))],
    save: (v) => (m ? put(`/medicines/${m.medicineId}`, v) : post('/medicines', v)),
    done: (r) => { toast(m ? t('Medicine updated.') : t('Medicine added.')); go(`/medicines/${r.medicineId}`); },
    cancel: () => go(back),
  });
  if (m) {
    const done = (text) => () => { toast(text); go(back); };
    el.lastElementChild.append(m.isActive
      ? button(t('Deactivate Medicine'), { kind: 'outline', onclick: () => confirmAction({ title: t('Deactivate Medicine'), text: t('{name} will no longer be offered or dispensed. Its batches and history are kept.', { name: m.name }), action: t('Deactivate'), run: () => post(`/medicines/${m.medicineId}/deactivate`), done: done(t('Medicine deactivated.')) }) })
      : button(t('Activate Medicine'), { kind: 'outline', onclick: () => post(`/medicines/${m.medicineId}/activate`).then(done(t('Medicine activated.')), toastError) }));
  }
  return { title, section: '/medicines', body: [crumb(m?.name ?? t('Medicine Inventory'), back, title), el] };
}

export async function information({ params, query, can }) {
  const { medicine: m, batches, alternatives: others } = await get(`/medicines/${params.id}`);
  const finder = query.from === 'alternatives';
  const row = (name, value) => h('div', null, h('dt', null, name), h('dd', null, value || '-'));
  const BATCH = { VALID: ['Valid', 'green'], NEAR_EXPIRY: ['Near expiry', 'orange'], EXPIRED: ['Expired', 'red'], OUT_OF_STOCK: ['Out of stock', 'red'] };
  return { title: t('Medicine Information'), live: true, section: finder ? '/alternatives' : '/medicines', body: [
    finder ? crumb(t('Alternatives Finder'), '/alternatives', m.name) : crumb(t('Medicine Inventory'), '/medicines', m.name),
    h('section', { class: 'card medicine-head' },
      h('div', null, h('h2', null, m.name), h('p', null, m.isActive ? stockCount(m, '{status} · {n} units') : badge(t('Deactivated')), `${t('Active ingredient')}: ${m.activeIngredient}`)),
      can('medicines.manage') && button(t('Edit Information'), { kind: 'outline', href: `/medicines/${m.medicineId}/edit` })),
    h('div', { class: 'grid info-grid' },
      card(t('Product information'), h('dl', { class: 'facts lined' },
        row(t('Active ingredient'), m.activeIngredient), row(t('Strength'), m.strength), row(t('Dosage form'), t(m.dosageForm)),
        row(t('What it is used for'), m.generalUse), row(t('Usual storage conditions'), m.storageConditions))),
      card(t('Alternatives'), h('p', { class: 'note', style: { marginTop: '12px' } }, t('Same active ingredient, strength and dosage form.')),
        others.length ? alternativeLinks(others) : h('p', { class: 'empty' }, t('No alternative is registered.')))),
    card(t('Batches in stock'), table([
      { label: t('Batch number'), width: 562, cell: (b) => h('b', null, b.batchNumber) },
      { label: t('Expiry date'), width: 200, cell: (b) => dateText(b.expiryDate) },
      { label: t('Quantity'), width: 140, cell: (b) => String(b.quantity) },
      { label: t('Status'), cell: (b) => badge(t(BATCH[b.status][0]), BATCH[b.status][1]) },
    ], batches.filter((b) => b.quantity > 0), { empty: t('No batch is in stock.') })),
    h('p', { class: 'info-box' }, t('This page provides general product information only. It is not medical advice and does not provide dosing instructions.')),
  ] };
}
export const alternativeLinks = (list) => h('div', { class: 'alt-list' }, list.map((a) => h('a', { href: `/medicines/${a.medicineId}?from=alternatives` }, h('span', null, a.name), stockCount(a), icon('right', 14, 'flip'))));

export async function alternatives({ query, go }) {
  const data = query.id ? await get(`/medicines/${query.id}`) : null;
  const open = (m) => go(`/alternatives?id=${m.medicineId}`);
  const search = searchBox({ placeholder: t('Type a medicine name or active ingredient'), value: data?.medicine.name, onsearch: find });
  const box = h('div', { class: 'anchor', style: { flex: '1', minWidth: '0' } }, search.el);
  const list = suggest(box, search.field, open);
  async function find() {
    const q = search.field.value.trim();
    if (!q) { search.field.focus(); return; }
    try {
      const { items } = await get('/medicines', { q, limit: 20 });
      const exact = items.find((m) => [m.name, m.code].some((x) => x.toLowerCase() === q.toLowerCase()));
      if (exact || items.length === 1) { list.close(); open(exact ?? items[0]); } else { search.field.focus(); list.open(); }
    } catch (e) { toastError(e); }
  }
  const m = data?.medicine;
  const fact = (name, value) => h('div', null, h('dt', null, name), h('dd', null, value));
  return { title: t('Alternatives Finder'), body: [
    card(t('Find alternatives'), h('div', { class: 'toolbar', style: { marginTop: '14px' } }, box, button(t('Find Alternatives'), { onclick: find })),
      h('p', { class: 'note', style: { marginTop: '14px' } }, t('Type a medicine name or active ingredient. Alternatives have the same active ingredient, strength and dosage form.'))),
    m && h('div', { class: 'grid alt-grid' },
      h('section', { class: 'card stack', style: { gap: '14px' } }, h('h2', null, t('Selected medicine')),
        h('h3', { style: { fontSize: '22px', lineHeight: '27px' } }, m.name), h('div', null, stockCount(m, '{status} · {n} left')),
        h('dl', { class: 'facts' }, fact(t('Active ingredient'), m.activeIngredient), fact(t('Strength'), m.strength), fact(t('Dosage form'), t(m.dosageForm))),
        button(t('View information page'), { kind: 'outline', href: `/medicines/${m.medicineId}?from=alternatives` })),
      card(t('Alternatives ({n})', { n: data.alternatives.length }), h('div', { style: { height: '14px' } }), table([
        { label: t('Medicine'), width: 202, cell: (a) => h('b', null, a.name) },
        { label: t('Ingredient'), width: 100, cell: (a) => a.activeIngredient },
        { label: t('Strength'), width: 80, cell: (a) => a.strength },
        { label: t('Form'), width: 70, cell: (a) => t(a.dosageForm) },
        { label: t('Availability'), width: 150, cell: (a) => stockCount(a) },
        { label: '', cell: (a) => h('a', { class: 'link', style: { display: 'inline-flex', gap: '4px', alignItems: 'center', fontSize: '14px' }, href: `/medicines/${a.medicineId}?from=alternatives`, 'aria-label': `${t('View info')}: ${a.name}` }, t('View info'), icon('right', 12, 'flip')) },
      ], data.alternatives, { total: 726, empty: t('No other medicine has the same active ingredient, strength and dosage form.') }),
      h('p', { class: 'note', style: { marginTop: '14px' } }, t('In-stock alternatives are listed first. Click “View info” to open the medicine information page.')))),
  ] };
}
