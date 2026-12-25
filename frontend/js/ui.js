import { icon } from './icons.js';
import { get } from './api.js';
import { dateText, errorText, t } from './i18n.js';
import { check } from '/shared/validate.js';

/** Address path in front of every page, empty unless the app is not at the top of its site (the demo). */
export const BASE = document.querySelector('meta[name="medora-base"]')?.content ?? '';

/** Builds an element. Text always becomes a text node, so data can never turn into markup. */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'value') el.value = v;
    else if ((k === 'href' || k === 'src') && v.startsWith('/')) el.setAttribute(k, BASE + v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const card = (title, ...body) => h('section', { class: 'card' }, title && h('h2', null, title), ...body);
export const badge = (text, tone = '') => h('span', { class: `badge ${tone}` }, text);
export const button = (text, { kind = '', ...props } = {}) => h(props.href ? 'a' : 'button', { class: `btn ${kind}`, type: props.href ? undefined : 'button', ...props }, text);
export const crumb = (backText, href, here) => h('nav', { class: 'crumb', 'aria-label': t('Breadcrumb') },
  h('a', { href }, icon('left', 11, 'flip'), backText), h('span', null, '/'), h('span', null, here));

export const STOCK_BADGE = { IN_STOCK: ['In stock', 'green'], LOW_STOCK: ['Low stock', 'orange'], OUT_OF_STOCK: ['Out of stock', 'red'] };
export const stockBadge = (status) => badge(t(STOCK_BADGE[status][0]), STOCK_BADGE[status][1]);
/** Badge with the usable quantity, as on the alternatives screens. */
export const stockCount = (m, text = '{status} · {n}') => (m.stockStatus === 'OUT_OF_STOCK' ? stockBadge(m.stockStatus)
  : badge(t(text, { status: t(STOCK_BADGE[m.stockStatus][0]), n: m.availableQuantity }), STOCK_BADGE[m.stockStatus][1]));
export const daysBadge = (days) => (days < 0 ? badge(t('Expired'), 'red')
  : badge(days === 0 ? t('Today') : t(days === 1 ? '1 day' : '{n} days', { n: days }), days <= 30 ? 'red' : days <= 60 ? 'orange' : 'yellow'));

export const stat = (label, value, text, tone, href) => h(href ? 'a' : 'section', { class: 'card stat', href },
  h('span', null, label), h('strong', null, value.toLocaleString('en-US')), badge(text, tone));

/** Rows of label, bar and number. Widths follow the mockup. */
export const bars = (rows, { label = 142, width = 140 } = {}) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h('ul', { class: 'bars' }, rows.map((r) => h('li', null,
    h('span', { style: { width: `${label}px` } }, r.label),
    h('i', { style: { width: `${width}px` } }, h('b', { style: { width: `${(r.value / max) * 100}%`, background: r.color } })),
    h('strong', null, String(r.value)))));
};

/** columns: { label, width, cell(row) }. Widths are the mockup's pixels, turned into shares of the table. */
export function table(columns, rows, { empty = t('Nothing to show.'), cls = '', total = 1086 } = {}) {
  if (!rows.length) return h('p', { class: 'empty' }, empty);
  return h('table', { class: cls },
    h('colgroup', null, columns.map((c) => h('col', { style: c.width ? { width: `${(c.width / total) * 100}%` } : {} }))),
    h('thead', null, h('tr', null, columns.map((c) => h('th', { scope: 'col' }, c.label)))),
    h('tbody', null, rows.map((r) => h('tr', null, columns.map((c) => h('td', { 'data-label': c.label }, c.cell(r)))))));
}

// ---------- Messages ----------
export function toast(message, kind = 'success') {
  const el = h('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : undefined }, icon(kind === 'success' ? 'check' : 'alert', 18), h('span', null, message));
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), kind === 'success' ? 4000 : 7000);
}
export const toastError = (e) => { if (!e.code) console.error(e); toast(errorText(e), 'error'); };

export function dialog(title, ...body) {
  const el = h('dialog', { 'aria-label': title }, h('h2', null, title), ...body);
  el.addEventListener('close', () => el.remove());
  document.body.append(el);
  el.showModal();
  return el;
}
/** Asks before a destructive action, then runs it once. */
export function confirmAction({ title, text, action, run, done }) {
  const yes = button(action, { kind: 'danger', onclick: async () => {
    yes.disabled = true;
    try { await run(); box.close(); done(); } catch (e) { box.close(); toastError(e); }
  } });
  const box = dialog(title, h('p', null, text), h('div', { class: 'actions end' }, button(t('Cancel'), { kind: 'outline', onclick: () => box.close() }), yes));
}

// ---------- Form fields ----------
let serial = 0;
function wrap({ name, label, hint, wide }, control, getter, setter) {
  const id = `f${++serial}`;
  const target = control.matches('input,select,textarea') ? control : control.querySelector('input,select,textarea,button');
  target.id = id;
  const error = h('p', { class: 'error', id: `${id}e`, hidden: true });
  const labelEl = h('label', { class: 'label', for: id }, label);
  const el = h('div', { class: `field ${wide ? 'wide' : ''}` }, labelEl, control, hint && h('p', { class: 'hint' }, hint), error);
  const field = {
    name, el, target, label: labelEl, get: getter, set: setter,
    setError(message) {
      error.textContent = message ?? '';
      error.hidden = !message;
      target.setAttribute('aria-invalid', String(Boolean(message)));
      if (message) target.setAttribute('aria-describedby', error.id); else target.removeAttribute('aria-describedby');
    },
  };
  el.addEventListener('input', () => field.setError());
  return field;
}
export function input({ value = '', placeholder, type = 'text', list, disabled, inputmode, autocomplete = 'off', maxlength, ...o }) {
  const el = h('input', { class: 'control', type, placeholder, inputmode, autocomplete, maxlength, disabled, value: value ?? '' });
  let box = el;
  if (list?.length) {
    const id = `l${++serial}`;
    el.setAttribute('list', id);
    box = h('div', null, el, h('datalist', { id }, list.map((v) => h('option', { value: v }))));
  }
  return wrap(o, box, () => el.value, (v) => { el.value = v ?? ''; });
}
export function textarea({ value = '', placeholder, maxlength, ...o }) {
  const el = h('textarea', { class: 'control', placeholder, maxlength, value });
  return wrap(o, el, () => el.value, (v) => { el.value = v; });
}
export function choice({ options, value = '', placeholder, tiny, onchange, label }) {
  const el = h('select', { class: 'control', 'aria-label': label });
  const paint = () => el.classList.toggle('blank', !el.value && Boolean(placeholder));
  const fill = (list, v) => {
    el.replaceChildren(...(placeholder ? [h('option', { value: '' }, placeholder)] : []), ...list.map((o) => h('option', { value: o.id }, o.name)));
    el.value = v ?? '';
    paint();
  };
  fill(options, value);
  el.addEventListener('change', () => { paint(); onchange?.(el.value); });
  return { el: h('span', { class: 'choice' }, el, icon(tiny ? 'tiny' : 'chevron', tiny ? 6 : 16)), select: el, fill };
}
export function select({ name, label, hint, wide, ...o }) {
  const c = choice(o);
  const f = wrap({ name, label, hint, wide }, c.el, () => c.select.value, (v) => { c.select.value = v; c.select.dispatchEvent(new Event('change')); });
  f.fill = c.fill;
  return f;
}
/** DD / MM / YYYY text box, as drawn in the mockups. Its value is an ISO date. */
export function dateInput({ value, onchange, ...o }) {
  const show = (iso) => (iso ? iso.split('-').reverse().join(' / ') : '');
  const el = h('input', { class: 'control', inputmode: 'numeric', autocomplete: 'off', placeholder: 'DD / MM / YYYY', value: show(value), dir: 'ltr' });
  const read = () => {
    const d = el.value.replace(/\D/g, '');
    return d.length === 8 ? `${d.slice(4)}-${d.slice(2, 4)}-${d.slice(0, 2)}` : el.value.trim();
  };
  el.addEventListener('input', (e) => {
    if (e.inputType?.startsWith('delete')) return;
    const d = el.value.replace(/\D/g, '').slice(0, 8);
    el.value = [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join(' / ') + (d.length === 2 || d.length === 4 ? ' / ' : '');
  });
  if (onchange) el.addEventListener('change', () => onchange(read()));
  return wrap(o, el, read, (v) => { el.value = show(v); });
}

const pause = (fn, ms) => { let timer; return (...a) => { clearTimeout(timer); timer = setTimeout(() => fn(...a), ms); }; };

/** Adds a medicine suggestion list under a text box, searching the server while typing. */
export function suggest(box, field, onpick, { status = 'active' } = {}) {
  const list = h('ul', { class: 'options', role: 'listbox', hidden: true });
  let items = [];
  let at = -1;
  let turn = 0;
  const close = () => { turn += 1; list.hidden = true; field.setAttribute('aria-expanded', 'false'); };
  const mark = (i) => { at = i; [...list.children].forEach((li, n) => { li.setAttribute('aria-selected', String(n === i)); if (n === i) li.scrollIntoView({ block: 'nearest' }); }); };
  const pick = (m) => { close(); onpick(m); };
  const load = async () => {
    const mine = ++turn;
    try {
      const found = await get('/medicines', { q: field.value, limit: 20, status });
      if (mine !== turn) return;
      items = found.items;
      list.replaceChildren(...(items.length ? items.map((m) => h('li', { role: 'option', onmousedown: (e) => { e.preventDefault(); pick(m); } },
        h('span', null, m.name), h('span', { class: 'muted' }, m.code))) : [h('li', { class: 'muted' }, t('No medicine found.'))]));
      list.hidden = false;
      field.setAttribute('aria-expanded', 'true');
      at = -1;
    } catch (e) { toastError(e); }
  };
  field.setAttribute('role', 'combobox');
  field.setAttribute('aria-expanded', 'false');
  field.addEventListener('input', pause(load, 180));
  field.addEventListener('blur', close);
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (list.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (items.length) mark((at + (e.key === 'ArrowDown' ? 1 : items.length - 1) + (at < 0 && e.key === 'ArrowUp' ? 1 : 0)) % items.length); }
    if (e.key === 'Enter' && at >= 0) { e.preventDefault(); pick(items[at]); }
  });
  box.append(list);
  return { open: load, close };
}
/** Looks like a select, but searches, so it also works with 5,000 medicines. */
export function medicinePicker({ placeholder, value, onpick, status, dark, ...o }) {
  const el = h('input', { class: dark ? 'control dark' : 'control', placeholder, autocomplete: 'off', value: value?.name ?? '' });
  const box = h('span', { class: 'choice' }, el, icon('chevron', 16));
  let chosen = value ?? null;
  const field = wrap(o, box, () => chosen?.medicineId ?? '', (m) => { chosen = m; el.value = m?.name ?? ''; });
  const list = suggest(box, el, (m) => { field.set(m); field.setError(); onpick?.(m); }, { status });
  el.addEventListener('focus', () => { el.select(); if (!chosen) list.open(); });
  el.addEventListener('input', () => { if (chosen) { chosen = null; onpick?.(null); } });
  return field;
}

/**
 * A form that checks every field, blocks double submits and puts server messages next to the right field.
 */
export function form({ cls = 'form', fields, extra, schema, submitText, submitKind = 'big', values = (v) => v, save, done, failed, cancel, actionsClass = 'actions end wide', before = false }) {
  const submit = button(submitText, { kind: submitKind, type: 'submit' });
  const cancelButton = cancel && button(t('Cancel'), { kind: `outline ${submitKind}`, onclick: cancel });
  const show = (errors) => {
    let first;
    for (const f of fields) {
      const e = errors[f.name];
      f.setError(e && errorText(e));
      if (e) first ??= f;
    }
    first?.target.focus();
    return Boolean(first);
  };
  let busy = false;
  const el = h('form', { class: cls, novalidate: true, onsubmit: async (event) => {
    event.preventDefault();
    if (busy) return;
    const data = values(Object.fromEntries(fields.map((f) => [f.name, f.get()])));
    const result = check(schema(), data);
    if (show(result.errors)) return;
    if (!result.valid) { toast(errorText({ code: 'INVALID_INPUT' }), 'error'); return; }
    busy = true;
    submit.disabled = true;
    try {
      done(await save(data), data);
    } catch (e) {
      if (!e.fields || !show(e.fields)) toastError(e);
      failed?.(e, data);
    } finally {
      busy = false;
      submit.disabled = false;
    }
  } }, extra ?? fields.map((f) => f.el), h('div', { class: actionsClass }, before ? [submit, cancelButton] : [cancelButton, submit]));
  return el;
}

export function searchBox({ placeholder, value = '', onsearch, live }) {
  const field = h('input', { type: 'search', placeholder, 'aria-label': placeholder, value, autocomplete: 'off' });
  const el = h('form', { class: 'search', role: 'search', onsubmit: (e) => { e.preventDefault(); onsearch(field.value.trim()); } }, icon('search', 16), field);
  if (live) field.addEventListener('input', pause(() => onsearch(field.value.trim()), 250));
  return { el, field };
}
export const link = (text, props = {}) => h(props.href ? 'a' : 'button', { class: `link ${props.red ? 'red' : ''}`, type: props.href ? undefined : 'button', ...props, red: undefined }, text);
export const medicineLink = (m, text = m.name) => h('a', { class: 'cell', href: `/medicines/${m.medicineId}` }, text);
export { dateText, icon };
