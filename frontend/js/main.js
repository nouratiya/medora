import { get, post, whenSignedOut } from './api.js';
import { icon } from './icons.js';
import { errorText, language, setLanguage, t } from './i18n.js';
import { BASE, button, h, searchBox, toastError } from './ui.js';
import { can, ROLE_NAMES } from '/shared/permissions.js';
import * as auth from './pages/auth.js';
import * as dashboards from './pages/dashboards.js';
import * as medicines from './pages/medicines.js';
import * as movements from './pages/movements.js';
import * as alerts from './pages/alerts.js';
import * as admin from './pages/admin.js';
import * as reports from './pages/reports.js';

// path, permission, page. `role` marks a dashboard that belongs to one role only (FR-28).
const ROUTES = [
  ['/dashboard/admin', null, dashboards.admin, { role: 'ADMIN' }],
  ['/dashboard/manager', null, dashboards.manager, { role: 'MANAGER' }],
  ['/dashboard/staff', null, dashboards.staff, { role: 'STAFF' }],
  ['/medicines', 'medicines.view', medicines.inventory],
  ['/medicines/new', 'medicines.manage', medicines.edit],
  ['/medicines/:id', 'medicines.view', medicines.information],
  ['/medicines/:id/edit', 'medicines.manage', medicines.edit],
  ['/alternatives', 'medicines.view', medicines.alternatives],
  ['/movements/incoming', 'movements.record', movements.incoming],
  ['/movements/outgoing', 'movements.record', movements.outgoing],
  ['/movements/history', 'movements.view', movements.history],
  ['/alerts/expiry', 'alerts.view', alerts.expiry],
  ['/alerts/low-stock', 'alerts.view', alerts.lowStock],
  ['/reorder', 'reorder.view', alerts.reorder],
  ['/suppliers', 'suppliers.manage', admin.suppliers],
  ['/reports/:type', 'reports.view', reports.page],
  ['/users', 'users.manage', admin.users],
  ['/settings', 'settings.manage', admin.settings],
].map(([path, permission, page, extra]) => ({
  permission, page, ...extra, keys: [...path.matchAll(/:(\w+)/g)].map((m) => m[1]),
  test: new RegExp(`^${path.replace(/:\w+/g, '([A-Za-z0-9_-]+)')}/?$`),
}));

const home = () => `/dashboard/${user.roleId.toLowerCase()}`;
const NAV = () => [
  ['Dashboard', 'dashboard', home(), '/dashboard'],
  ['Medicine Inventory', 'hexagon', '/medicines', '/medicines'],
  ['Stock Movements', 'movements', can(user.roleId, 'movements.record') ? '/movements/incoming' : '/movements/history', '/movements'],
  ['Expiry Alerts', 'clock', '/alerts/expiry', '/alerts/expiry'],
  ['Low-Stock Alerts', 'warning', '/alerts/low-stock', '/alerts/low-stock'],
  ['Reorder List', 'cart', '/reorder', '/reorder', 'reorder.view'],
  ['Alternatives Finder', 'swap', '/alternatives', '/alternatives'],
  ['Suppliers', 'truck', '/suppliers', '/suppliers', 'suppliers.manage'],
  ['Reports', 'chart', '/reports/current-stock', '/reports', 'reports.view'],
  ['ADMIN ONLY', null, null, null, 'users.manage'],
  ['User Management', 'users', '/users', '/users', 'users.manage'],
  ['Settings', 'sliders', '/settings', '/settings', 'settings.manage'],
].filter((n) => !n[4] || can(user.roleId, n[4]));

const root = document.getElementById('app');
let user = null;
let shell = null;
let turn = 0;
let version = null;
let wanted = null;
let loading = 0; // page loads started by the user

const currentPath = () => location.pathname.slice(BASE.length) || '/';
export function go(path, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', BASE + path);
  return render();
}

const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
export const languageButton = () => h('button', { class: 'lang', type: 'button', 'aria-label': t('Change language'), onclick: () => { setLanguage(language() === 'ar' ? 'en' : 'ar'); shell = null; render(); } }, 'EN | العربية');

function buildShell() {
  const title = h('h1');
  const main = h('main', { id: 'main', tabindex: '-1' });
  const nav = h('nav', { class: 'nav', 'aria-label': t('Main menu') });
  const search = searchBox({ placeholder: t('Search medicine or ingredient'), onsearch: (q) => { go(`/medicines${q ? `?q=${encodeURIComponent(q)}` : ''}`); } });
  const bell = h('button', { class: 'bell', type: 'button', 'aria-label': t('Alerts'), 'aria-expanded': 'false', onclick: toggleAlerts }, icon('bell', 22));
  const el = h('div', { class: 'shell' },
    h('aside', { class: 'sidebar', id: 'menu' },
      h('div', { class: 'brand' }, h('img', { src: '/logo.svg', width: 30, height: 30, alt: '' }), 'Medora'),
      nav,
      h('div', { class: 'me' }, h('span', { class: 'avatar', 'aria-hidden': 'true', style: { margin: 0 } }, initials(user.fullName)),
        h('div', null, h('b', null, user.fullName), h('span', null, t(ROLE_NAMES[user.roleId])))),
      h('button', { class: 'logout', type: 'button', onclick: signOut }, icon('logout', 18, 'flip'), t('Log out'))),
    h('div', { class: 'shade', onclick: () => { delete el.dataset.menu; } }),
    h('div', null,
      h('header', { class: 'topbar' },
        h('button', { class: 'menu-button', type: 'button', 'aria-label': t('Open menu'), 'aria-controls': 'menu', onclick: () => { el.dataset.menu = ''; nav.querySelector('a')?.focus(); } }, icon('menu', 22)),
        title, search.el, h('div', { class: 'anchor' }, bell), languageButton()),
      main));
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { delete el.dataset.menu; closeAlerts(); } });
  root.replaceChildren(el);
  return { el, title, main, nav, bell, search };
}

function closeAlerts() {
  shell?.bell.parentNode.querySelector('.popover')?.remove();
  shell?.bell.setAttribute('aria-expanded', 'false');
}
async function toggleAlerts() {
  if (shell.bell.getAttribute('aria-expanded') === 'true') { closeAlerts(); return; }
  try {
    const s = await refreshBell();
    const row = (text, n, tone, href) => n > 0 && h('a', { href }, text, h('span', { class: `badge ${tone}` }, String(n)));
    const rows = [
      row(t('Expired medicines'), s.expired, 'red', '/alerts/expiry'),
      row(t('Expiring soon'), s.expiringSoon, 'yellow', '/alerts/expiry'),
      row(t('Low stock'), s.lowStock, 'orange', '/alerts/low-stock'),
    ].filter(Boolean);
    shell.bell.after(h('div', { class: 'popover' }, rows.length ? rows : h('p', null, t('No alerts right now.'))));
    shell.bell.setAttribute('aria-expanded', 'true');
  } catch (e) { toastError(e); }
}
async function refreshBell() {
  const s = await get('/alerts/summary');
  shell?.bell.toggleAttribute('data-on', s.lowStock + s.expiringSoon + s.expired > 0);
  return s;
}

const message = (title, text) => h('section', { class: 'card message' }, icon('alert', 32), h('h2', null, title), h('p', { class: 'muted' }, text), button(t('Go to my dashboard'), { href: home() }));

export async function render({ quiet = false } = {}) {
  const mine = ++turn;
  const path = currentPath();
  if (!user) {
    shell = null;
    document.title = `${t('Sign in')} | Medora`;
    root.replaceChildren(auth.login({ languageButton, signedIn: (u) => { user = u; const to = wanted; wanted = null; go(to ?? home(), { replace: true }); } }));
    return;
  }
  if (path === '/' || path === '/login' || path === '/dashboard') { go(home(), { replace: true }); return; }
  shell ??= buildShell();
  closeAlerts();
  delete shell.el.dataset.menu;

  const route = ROUTES.find((r) => r.test.test(path));
  const query = Object.fromEntries(new URLSearchParams(location.search));
  let page;
  let view;
  if (!quiet) loading += 1;
  const slow = quiet ? 0 : setTimeout(() => { if (mine === turn) shell.main.replaceChildren(h('div', { class: 'loading' }, h('div', { class: 'spinner', role: 'status', 'aria-label': t('Loading') }))); }, 200);
  try {
    if (!route) page = { title: t('Page not found'), body: message(t('Page not found'), t('This address does not exist.')) };
    else if (route.role ? route.role !== user.roleId : !can(user.roleId, route.permission)) {
      page = { title: t('Access Denied'), body: message(t('Access Denied'), t('Your role does not allow you to open this page.')) };
    } else {
      const params = Object.fromEntries(route.keys.map((k, i) => [k, path.match(route.test)[i + 1]]));
      view = { user, params, query, go, refresh: () => render({ quiet: true }), can: (p) => can(user.roleId, p) };
      page = await route.page(view);
    }
  } catch (e) {
    if (mine !== turn || !user) return;
    if (quiet) return;
    page = { title: t('Something went wrong'), body: h('section', { class: 'card message' }, icon('alert', 32), h('h2', null, errorText(e)), button(t('Try again'), { onclick: () => render() })) };
    if (!e.code) console.error(e);
  } finally { clearTimeout(slow); if (!quiet) loading -= 1; }
  if (mine !== turn) return;

  live = page.live === true;
  shell.title.textContent = page.title;
  document.title = `${page.title} | Medora`;
  shell.main.replaceChildren(...[page.body].flat().filter(Boolean));
  const section = page.section ?? path;
  shell.nav.replaceChildren(...NAV().map(([text, name, href, match]) => (href
    ? h('a', { href, 'aria-current': section.startsWith(match) ? 'page' : undefined }, icon(name, 18), t(text))
    : h('p', { class: 'nav-title' }, t(text)))));
  if (!quiet) window.scrollTo(0, 0);
  shell.search.field.value = path === '/medicines' ? shell.search.field.value : '';
  refreshBell().then((s) => { version = s.version; }).catch(() => {});
}

// Screens without a form reload themselves when someone else changes the inventory.
let live = false;
async function poll() {
  if (!user || document.hidden || loading) return;
  try {
    const s = await refreshBell();
    if (version !== null && s.version !== version && live && !loading) await render({ quiet: true });
    version = s.version;
  } catch { /* the next poll tries again */ }
}
setInterval(poll, 20_000);
document.addEventListener('visibilitychange', poll);

async function signOut() {
  try { await post('/auth/logout'); } catch (e) { toastError(e); return; }
  user = null;
  wanted = null;
  go('/login', { replace: true });
}
whenSignedOut((error) => {
  if (!user) return;
  user = null;
  wanted = error.code === 'ACCOUNT_DISABLED' ? null : currentPath() + location.search;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  toastError(error);
  history.replaceState(null, '', `${BASE}/login`);
  render();
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.anchor')) closeAlerts();
  const a = e.target.closest('a[href^="/"]');
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || a.target || a.hasAttribute('download')) return;
  e.preventDefault();
  go(a.getAttribute('href').slice(BASE.length));
});
window.addEventListener('popstate', () => render());

setLanguage(language());
try { user = await get('/auth/me'); } catch (e) {
  if (!['/', '/login'].includes(currentPath())) wanted = currentPath() + location.search;
  if (e.status !== 401 && e.code !== 'ACCOUNT_DISABLED') toastError(e);
}
render();
