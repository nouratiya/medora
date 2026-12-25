import { get } from '../api.js';
import { dateText, dateTime, t } from '../i18n.js';
import { badge, bars, button, card, daysBadge, h, medicineLink, stat, table } from '../ui.js';
import { ROLE_NAMES, ROLES } from '/shared/permissions.js';

const quick = (...links) => h('section', { class: 'card quick' }, h('h2', null, t('Quick Actions')),
  links.map(([text, href], i) => button(t(text), { href, kind: i ? 'outline' : '' })));
const note = (text) => h('p', { class: 'note' }, text);

const expiryOverview = (c) => card(t('Expiry Overview'),
  bars(c.within.map((w, i) => ({ label: t('Within {n} days', { n: w.days }), value: w.count, color: ['var(--red-bar)', 'var(--orange-bar)', 'var(--yellow-bar)'][i] })), { label: 162 }),
  note(t('Medicines that will expire soon')));

const lowCard = (c) => stat(t('Low Stock'), c.lowStock, t('Need restocking'), 'orange', '/alerts/low-stock');
const soonCard = (c, days) => stat(t('Expiring Soon'), c.expiringSoon, t('Within {n} days', { n: days }), 'yellow', '/alerts/expiry');
const expiredCard = (c, text) => stat(t('Expired Medicines'), c.expired, t(text), 'red', '/alerts/expiry');

export async function admin() {
  const { counts: c, users, warningDays, totalUnits, totalMedicines } = await get('/dashboard');
  const of = (role) => users.filter((u) => u.roleId === role);
  const disabled = users.filter((u) => !u.isActive).length;
  const state = (list) => {
    const off = list.filter((u) => !u.isActive).length;
    return off ? t('{on} active, {off} disabled', { on: list.length - off, off }) : t('Active');
  };
  return { title: t('Admin Dashboard'), live: true, body: [
    h('div', { class: 'grid stats' },
      stat(t('Total Users'), users.length, t('All accounts'), 'green', '/users'),
      stat(t('Pharmacists / Managers'), of('MANAGER').length, state(of('MANAGER')), 'green', '/users'),
      stat(t('Pharmacy Staff'), of('STAFF').length, state(of('STAFF')), 'green', '/users'),
      stat(t('Disabled Accounts'), disabled, t('Cannot log in'), 'red', '/users')),
    h('div', { class: 'grid dash' },
      card(t('Users by Role'), bars(Object.keys(ROLES).map((r) => ({ label: t(ROLE_NAMES[r]), value: of(r).length })), { label: 162 }),
        note(disabled === 1 ? t('Includes 1 disabled account') : t('Includes {n} disabled accounts', { n: disabled }))),
      card(t('Stock & Alert Summary'), bars([
        { label: t('Low stock'), value: c.lowStock, color: 'var(--orange-bar)' },
        { label: t('Expiring soon'), value: c.expiringSoon, color: 'var(--yellow-bar)' },
        { label: t('Out of stock'), value: c.outOfStock, color: 'var(--red-bar)' },
        { label: t('Expired'), value: c.expired, color: 'var(--dark-red)' },
      ], { width: 160 }), note(t('{units} units of {n} medicines. Expiring: within {days} days.', { units: totalUnits.toLocaleString('en-US'), n: totalMedicines.toLocaleString('en-US'), days: warningDays }))),
      quick(['+ Add User', '/users?add=1'], ['Manage Roles', '/users'], ['Open Settings', '/settings'])),
    card(t('Users and Roles'), table([
      { label: t('Full name'), width: 300, cell: (u) => h('b', null, u.fullName) },
      { label: t('Username'), width: 190, cell: (u) => u.username },
      { label: t('Role'), width: 190, cell: (u) => t(ROLE_NAMES[u.roleId]) },
      { label: t('Status'), width: 100, cell: (u) => (u.isActive ? badge(t('Active'), 'green') : badge(t('Disabled'), 'red')) },
      { label: t('Last login'), cell: (u) => dateTime(u.lastLoginAt) },
    ], users, { cls: 'roomy' })),
  ] };
}

export async function manager() {
  const d = await get('/dashboard');
  return { title: t('Manager Dashboard'), live: true, body: [
    h('div', { class: 'grid stats' },
      stat(t('Total Medicines'), d.totalMedicines, t('{n} units in stock', { n: d.totalUnits.toLocaleString('en-US') }), 'green', '/medicines'),
      lowCard(d.counts), soonCard(d.counts, d.warningDays), expiredCard(d.counts, 'Do not sell')),
    h('div', { class: 'grid dash' },
      expiryOverview(d.counts),
      card(t('Inventory Performance'),
        d.performance.length ? bars(d.performance.map((p) => ({ label: p.name, value: p.quantity, color: p.slow ? 'var(--grey-bar)' : undefined }))) : h('p', { class: 'empty' }, t('No sales recorded this month.')),
        d.performance.length > 0 && note(t('Boxes sold this month. Teal = fast, grey = slow'))),
      quick(['+ Add Medicine', '/medicines/new'], ['Find Alternatives', '/alternatives'], ['View Reports', '/reports/current-stock'])),
    card(t('Reorder List'), table([
      { label: t('Medicine'), width: 300, cell: (r) => medicineLink(r) },
      { label: t('Current qty'), width: 130, cell: (r) => String(r.availableQuantity) },
      { label: t('Min level'), width: 130, cell: (r) => String(r.minimumStockLevel) },
      { label: t('Supplier'), width: 300, cell: (r) => r.supplierName ?? '-' },
      { label: t('Suggested order'), cell: (r) => badge(t('Order {n}', { n: r.suggestedOrder })) },
    ], d.reorder, { cls: 'roomy', empty: t('Every medicine is above its minimum level.') })),
  ] };
}

export async function staff() {
  const d = await get('/dashboard');
  return { title: t('Staff Dashboard'), live: true, body: [
    h('div', { class: 'grid stats' }, lowCard(d.counts), soonCard(d.counts, d.warningDays), expiredCard(d.counts, 'Do not dispense'),
      stat(t('Out of Stock'), d.counts.outOfStock, t('Unavailable'), 'red', '/alerts/low-stock?show=out')),
    h('div', { class: 'grid dash' },
      expiryOverview(d.counts),
      card(t("Today's Movements"), bars([
        { label: t('Incoming'), value: d.today.incoming }, { label: t('Outgoing'), value: d.today.outgoing },
        { label: t('Expired / damaged'), value: d.today.removed, color: 'var(--red-bar)' },
      ]), note(t('Units recorded today'))),
      quick(['+ Record Incoming', '/movements/incoming'], ['Record Outgoing', '/movements/outgoing'], ['Movement History', '/movements/history'])),
    card(t("Today's Expiry Alerts"), table([
      { label: t('Medicine'), width: 300, cell: (r) => medicineLink(r) },
      { label: t('Expiry date'), width: 190, cell: (r) => dateText(r.expiryDate) },
      { label: t('Quantity'), width: 140, cell: (r) => String(r.quantity) },
      { label: t('Days left'), width: 150, cell: (r) => daysBadge(r.daysLeft) },
      { label: t('Suggested action'), cell: (r) => badge(t(r.action === 'SELL_FIRST' ? 'Sell First' : 'Tell Manager')) },
    ], d.expiry, { empty: t('No batch is close to its expiry date.') })),
  ] };
}
