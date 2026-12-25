import { del, get, post, put } from '../api.js';
import { dateTime, errorText, t } from '../i18n.js';
import { badge, button, card, confirmAction, dialog, form, h, icon, input, link, searchBox, table, toast, toastError } from '../ui.js';
import { ROLE_NAMES, ROLES } from '/shared/permissions.js';
import { schemas } from '/shared/validate.js';

// ---------- Suppliers ----------
/** Tick list of medicines. Only the first matches are loaded; ticks survive a new search. */
function medicineTicks(selected) {
  const chosen = new Set(selected);
  const text = h('span');
  const paint = () => { text.textContent = chosen.size ? t('{n} medicines chosen', { n: chosen.size }) : t('Choose the medicines this supplier provides'); text.className = chosen.size ? '' : 'muted'; };
  const list = h('div', { class: 'checks' });
  const load = async (q) => {
    try {
      const { items } = await get('/medicines', { q, limit: 50 });
      list.replaceChildren(...items.map((m) => h('label', null, h('input', { type: 'checkbox', checked: chosen.has(m.medicineId), onchange: (e) => { if (e.target.checked) chosen.add(m.medicineId); else chosen.delete(m.medicineId); paint(); } }), h('span', null, m.name),
        m.supplierName && h('span', { class: 'hint' }, m.supplierName))));
    } catch (e) { toastError(e); }
  };
  const search = h('input', { class: 'control', placeholder: t('Search medicine'), 'aria-label': t('Search medicine'), onkeydown: (e) => { if (e.key === 'Enter') e.preventDefault(); }, oninput: (e) => load(e.target.value) });
  const box = h('div', { class: 'options', hidden: true, style: { padding: '8px' } }, search, list);
  const open = h('button', { type: 'button', id: 'supplier-medicines', class: 'control', 'aria-expanded': 'false', onclick: () => { box.hidden = !box.hidden; open.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) { load(''); search.focus(); } } }, text);
  const error = h('p', { class: 'error', hidden: true });
  const el = h('div', { class: 'field wide', onfocusout: (e) => { if (!el.contains(e.relatedTarget) && e.relatedTarget) box.hidden = true; }, onkeydown: (e) => { if (e.key === 'Escape') { box.hidden = true; open.focus(); } } },
    h('label', { class: 'label', for: 'supplier-medicines' }, t('Medicines supplied')), h('span', { class: 'choice' }, open, icon('chevron', 16), box), error);
  paint();
  return { name: 'medicineIds', el, target: open, get: () => [...chosen], setError: (m) => { error.textContent = m ?? ''; error.hidden = !m; } };
}

export async function suppliers({ refresh }) {
  const { items } = await get('/suppliers');
  const formBox = h('div');
  const tableBox = h('div', { style: { marginTop: '14px' } });
  const show = (s, focus = true) => {
    const fields = [
      input({ name: 'companyName', label: t('Company name'), placeholder: t('e.g. Al-Amal Pharma'), value: s?.companyName, maxlength: 100 }),
      input({ name: 'phone', label: t('Phone'), placeholder: '+962 6 000 0000', value: s?.phone, type: 'tel', maxlength: 20 }),
      input({ name: 'email', label: t('Email'), placeholder: 'name@company.com', value: s?.email, type: 'email', maxlength: 100 }),
      medicineTicks(s?.medicineIds ?? []),
    ];
    formBox.replaceChildren(card(s ? t('Edit Supplier') : t('Add Supplier'), form({
      cls: 'form supplier-form', fields, schema: schemas.supplier, submitText: t('Save Supplier'),
      save: (v) => (s ? put(`/suppliers/${s.supplierId}`, v) : post('/suppliers', v)),
      done: () => { toast(s ? t('Supplier updated.') : t('Supplier added.')); refresh(); }, cancel: () => show(null, false),
    })));
    if (focus) { formBox.scrollIntoView({ block: 'nearest' }); fields[0].target.focus(); }
  };
  const draw = (q = '') => tableBox.replaceChildren(table([
    { label: t('Company name'), width: 260, cell: (s) => h('b', null, s.companyName) },
    { label: t('Phone'), width: 170, cell: (s) => h('bdi', null, s.phone) },
    { label: t('Email'), width: 280, cell: (s) => s.email },
    { label: t('Medicines supplied'), width: 190, cell: (s) => (s.medicineIds.length === 1 ? t('1 medicine') : t('{n} medicines', { n: s.medicineIds.length })) },
    { label: t('Actions'), cell: (s) => h('span', { class: 'row-links' }, link(t('Edit'), { onclick: () => show(s) }),
      link(t('Delete'), { red: true, onclick: () => confirmAction({ title: t('Delete supplier'), text: t('Delete {name}? This cannot be undone.', { name: s.companyName }), action: t('Delete'), run: () => del(`/suppliers/${s.supplierId}`), done: () => { toast(t('Supplier deleted.')); refresh(); } }) })) },
  ], items.filter((s) => s.companyName.toLowerCase().includes(q.toLowerCase())), { empty: t('No supplier found.') }));
  draw();
  show(null, false);
  return { title: t('Suppliers'), body: [
    h('div', { class: 'toolbar' }, h('div', { style: { flex: '1', display: 'grid' }, class: 'h46' }, searchBox({ placeholder: t('Search by company name'), live: true, onsearch: draw }).el), button(t('+ Add Supplier'), { kind: 'big', onclick: () => show(null) })),
    h('section', { class: 'card' }, h('h2', null, t('Suppliers')), tableBox, h('p', { class: 'note', style: { marginTop: '14px' } }, t('A supplier can only be deleted when no medicine is linked to it.'))),
    formBox,
  ] };
}

// ---------- Users ----------
/** The role list opens under its box, as drawn in the mockup. */
function rolePicker(value) {
  let current = value ?? '';
  const text = h('span');
  const list = h('ul', { class: 'role-list', role: 'listbox', hidden: true, 'aria-label': t('Role') }, Object.values(ROLES).map((r) => h('li', null, h('button', { type: 'button', role: 'option', onclick: () => { current = r; list.hidden = true; paint(); open.focus(); f.setError(); } }, t(ROLE_NAMES[r])))));
  const open = h('button', { type: 'button', id: 'role', class: 'control', 'aria-haspopup': 'listbox', onclick: () => { list.hidden = !list.hidden; paint(); } }, text);
  const error = h('p', { class: 'error', hidden: true });
  const paint = () => { text.textContent = current ? t(ROLE_NAMES[current]) : t('Choose a role'); text.className = current ? '' : 'muted'; open.setAttribute('aria-expanded', String(!list.hidden)); };
  const f = { name: 'roleId', target: open, get: () => current, setError: (m) => { error.textContent = m ?? ''; error.hidden = !m; open.setAttribute('aria-invalid', String(Boolean(m))); },
    el: h('div', { class: 'field wide' }, h('label', { class: 'label', for: 'role' }, t('Role')), h('span', { class: 'choice' }, open, icon('chevron', 16)), list, error) };
  paint();
  return f;
}

export async function users({ user, query, refresh }) {
  const { items } = await get('/users');
  const formBox = h('div');
  const tableBox = h('div', { style: { marginTop: '14px' } });
  const show = (u, focus = true) => {
    const fields = [
      input({ name: 'fullName', label: t('Full name'), placeholder: t('e.g. Rana Khalil'), value: u?.fullName, wide: true, maxlength: 100 }),
      input({ name: 'username', label: t('Username'), placeholder: t('e.g. rana.k'), value: u?.username, wide: true, maxlength: 50 }),
      input({ name: 'password', label: u ? t('New password (optional)') : t('Password'), placeholder: u ? t('Leave empty to keep it') : t('Set a password'), type: 'password', autocomplete: 'new-password', wide: true, maxlength: 128, hint: t('Saved in encrypted (hashed) form, never as plain text.') }),
      rolePicker(u?.roleId),
    ];
    formBox.replaceChildren(card(u ? t('Edit User') : t('Add User'), form({
      cls: 'form tight h44', fields, schema: u ? schemas.userUpdate : schemas.userCreate, submitText: t('Save User'),
      save: (v) => (u ? put(`/users/${u.userId}`, v) : post('/users', v)),
      done: () => { toast(u ? t('User updated.') : t('User added.')); refresh(); }, cancel: () => show(null, false),
    })));
    if (focus) { formBox.scrollIntoView({ block: 'nearest' }); fields[0].target.focus(); }
  };
  const act = (u, action) => {
    if (u.userId === user.userId) { toast(errorText({ code: 'OWN_ACCOUNT' }), 'error'); return; }
    if (action === 'enable') { post(`/users/${u.userId}/enable`).then(() => { toast(t('Account enabled.')); refresh(); }, toastError); return; }
    const remove = action === 'delete';
    confirmAction({
      title: remove ? t('Delete user') : t('Disable user'), action: remove ? t('Delete') : t('Disable'),
      text: remove ? t('Delete {name}? This cannot be undone.', { name: u.fullName }) : t('{name} will be signed out and cannot log in until enabled again.', { name: u.fullName }),
      run: () => (remove ? del(`/users/${u.userId}`) : post(`/users/${u.userId}/disable`)), done: () => { toast(remove ? t('User deleted.') : t('Account disabled.')); refresh(); },
    });
  };
  const draw = (q = '') => tableBox.replaceChildren(table([
    { label: t('Full name'), width: 115, cell: (u) => h('b', null, u.fullName) },
    { label: t('Username'), width: 80, cell: (u) => u.username },
    { label: t('Role'), width: 160, cell: (u) => badge(t(ROLE_NAMES[u.roleId]), u.roleId === 'ADMIN' ? 'teal' : '') },
    { label: t('Status'), width: 85, cell: (u) => (u.isActive ? badge(t('Active'), 'green') : badge(t('Disabled'))) },
    { label: t('Last login'), width: 100, cell: (u) => { const [day, time] = dateTime(u.lastLoginAt).split(', '); return time ? h('span', { class: 'code' }, `${day},`, h('br'), time) : day; } },
    { label: t('Actions'), cell: (u) => h('span', { class: 'row-links' }, link(t('Edit'), { onclick: () => show(u) }),
      u.isActive ? link(t('Disable'), { onclick: () => act(u, 'disable') }) : link(t('Enable'), { onclick: () => act(u, 'enable') }), link(t('Delete'), { red: true, onclick: () => act(u, 'delete') })) },
  ], items.filter((u) => `${u.fullName} ${u.username}`.toLowerCase().includes(q.toLowerCase())), { total: 718, empty: t('No user found.'), cls: 'users-table' }));
  draw();
  show(null, query.add === '1');
  const can = (role, text) => h('div', null, h('dt', null, t(ROLE_NAMES[role])), h('dd', null, text));
  return { title: t('User Management'), body: h('div', { class: 'grid user-grid big-title' }, h('div', { class: 'grid' },
    h('section', { class: 'card' }, h('h2', null, t('Users and roles')), h('div', { class: 'toolbar', style: { marginTop: '14px' } }, searchBox({ placeholder: t('Search by name or username'), live: true, onsearch: draw }).el, button(t('+ Add User'), { kind: 'big', onclick: () => show(null) })), tableBox),
    h('section', { class: 'card' }, h('h2', { style: { fontSize: '16px', lineHeight: '19px' } }, t('What each role can do')), h('dl', { class: 'facts roles' },
      can('ADMIN', t('Manages users, roles and settings and can do everything the other roles can do.')),
      can('MANAGER', t('Manages medicines and suppliers, sees the reorder list and generates reports.')),
      can('STAFF', t('Records incoming and outgoing medicines and sees alerts and movement history.'))))), formBox) };
}

// ---------- Settings ----------
export async function settings({ refresh }) {
  const { categories, settings: s } = await get('/options');
  const app = [
    input({ name: 'defaultMinimumStock', label: t('Default minimum stock level'), value: String(s.defaultMinimumStock), inputmode: 'numeric', wide: true, hint: t('Used for a new medicine when no minimum level is entered.') }),
    input({ name: 'nearExpiryWarningDays', label: t('Near-expiry warning period (days)'), value: String(s.nearExpiryWarningDays), inputmode: 'numeric', wide: true, hint: t('Batches that expire within this number of days are flagged as near expiry.') }),
  ];
  const rename = (c) => {
    const box = dialog(t('Edit category'), form({
      cls: 'h44', fields: [input({ name: 'categoryName', label: t('Category name'), value: c.name, maxlength: 50 })], schema: schemas.category, submitText: t('Save'), submitKind: '', actionsClass: 'actions end',
      save: (v) => put(`/categories/${c.id}`, v), done: () => { box.close(); toast(t('Category updated.')); refresh(); }, cancel: () => box.close(),
    }));
  };
  return { title: t('Settings'), body: h('div', { class: 'grid half big-title settings-card' },
    card(t('Application settings'), form({ cls: 'form tight h44', fields: app, schema: schemas.settings, submitText: t('Save Settings'), actionsClass: 'actions wide', save: (v) => put('/settings', v), done: () => { toast(t('Settings saved.')); refresh(); } })),
    card(t('Medicine categories'), h('ul', { class: 'lines', style: { marginTop: '14px' } }, categories.map((c) => h('li', null, h('span', null, c.name), h('span', { class: 'row-links' },
      link(t('Edit'), { onclick: () => rename(c), 'aria-label': `${t('Edit')} ${c.name}` }),
      link(t('Delete'), { red: true, 'aria-label': `${t('Delete')} ${c.name}`, onclick: () => confirmAction({ title: t('Delete category'), text: t('Delete {name}? This cannot be undone.', { name: c.name }), action: t('Delete'), run: () => del(`/categories/${c.id}`), done: () => { toast(t('Category deleted.')); refresh(); } }) }))))),
      form({ cls: 'h44 add-row', fields: [input({ name: 'categoryName', label: t('New category'), placeholder: t('e.g. Vitamins'), maxlength: 50 })], schema: schemas.category, submitText: t('+ Add'), actionsClass: 'actions', save: (v) => post('/categories', v), done: () => { toast(t('Category added.')); refresh(); } }),
      h('p', { class: 'note', style: { marginTop: '14px' } }, t('A category can only be deleted when no medicine uses it.')))) };
}
