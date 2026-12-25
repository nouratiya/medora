// Starts Medora without a server: the real backend code runs in this page and answers the
// frontend's requests. Firebase and Express are replaced by the small versions in this folder.
import { files } from './node.js';
import { clearAccounts, clearAll, clearDocuments, exclusive, hasData, signInWithPassword } from './firebase.js';

const EMULATOR = 'browser.invalid';
globalThis.process = {
  argv: [],
  env: { FIRESTORE_EMULATOR_HOST: EMULATOR, FIREBASE_AUTH_EMULATOR_HOST: EMULATOR, PHARMACY_TIMEZONE: 'Asia/Amman' },
};

const network = globalThis.fetch.bind(globalThis);
let server;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input, location.origin);
  if (url.host === EMULATOR) {
    if (url.pathname.includes('signInWithPassword')) {
      const [status, body] = await signInWithPassword(JSON.parse(init.body));
      return Response.json(body, { status });
    }
    await (url.pathname.endsWith('/accounts') ? clearAccounts() : clearDocuments());
    return Response.json({});
  }
  if (url.origin === location.origin && url.pathname.startsWith('/api/')) return server.respond(url, init);
  return network(input, init);
};

const accountsUrl = new URL('../scripts/dev-accounts.json', import.meta.url);
const accountsText = await (await network(accountsUrl)).text();
files.set(String(accountsUrl), accountsText);
const { accounts } = JSON.parse(accountsText);

const { createApp } = await import('../backend/app.js');
await exclusive(async () => {
  if (!hasData()) await (await import('../scripts/seed.js')).seed();
}, 'medora-demo-start');
server = createApp();

const { h, confirmAction, BASE } = await import('../js/ui.js');
await import('../js/main.js');

// ---------- Demo bar ----------
const TEXT = {
  en: { note: 'Demo with sample data. Your changes are saved only in this browser.', as: 'Sign in as:', ADMIN: 'Admin', MANAGER: 'Manager', STAFF: 'Staff', reset: 'Reset demo', ask: 'This removes your changes and restores the sample data.' },
  ar: { note: 'نسخة تجريبية ببيانات نموذجية. تُحفظ تغييراتك في هذا المتصفح فقط.', as: 'الدخول بصفة:', ADMIN: 'مدير النظام', MANAGER: 'صيدلي / مدير', STAFF: 'موظف صيدلية', reset: 'إعادة ضبط النسخة', ask: 'سيؤدي هذا إلى حذف تغييراتك واستعادة البيانات النموذجية.' },
};
const bar = h('aside', { class: 'demo-bar no-print' });
document.body.prepend(bar);
new ResizeObserver(() => document.documentElement.style.setProperty('--demo-bar', `${bar.offsetHeight}px`)).observe(bar);

function signInAs({ username, password }) {
  const form = document.querySelector('.login form');
  form.querySelector('[autocomplete=username]').value = username;
  form.querySelector('[autocomplete=current-password]').value = password;
  form.requestSubmit();
}
function draw() {
  const text = TEXT[document.documentElement.lang] ?? TEXT.en;
  const signedOut = Boolean(document.querySelector('.login form'));
  bar.replaceChildren(
    h('span', null, text.note),
    ...(signedOut ? [h('b', null, text.as), ...['ADMIN', 'MANAGER', 'STAFF'].map((role) => h('button', { type: 'button', onclick: () => signInAs(accounts.find((a) => a.roleId === role && !a.disabled)) }, text[role]))] : []),
    h('button', { type: 'button', class: 'reset', onclick: () => confirmAction({ title: text.reset, text: text.ask, action: text.reset, run: async () => clearAll(), done: () => location.assign(`${BASE}/`) }) }, text.reset),
  );
}
const watch = new MutationObserver(draw);
watch.observe(document.getElementById('app'), { childList: true });
watch.observe(document.documentElement, { attributeFilter: ['lang'] });
draw();
