import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';
let s; let admin; let manager; let staff;
before(async () => { s = await start('access'); [admin, manager, staff] = await Promise.all(['layla.h', 'sami.n', 'rana.k'].map(s.as)); });
after(() => s.stop());

const X = 'amx-500';
// method, path, roles allowed (A, M, S)
const MATRIX = [
  ['GET', '/api/dashboard', 'AMS'], ['GET', '/api/options', 'AMS'], ['GET', '/api/medicines', 'AMS'], ['GET', `/api/medicines/${X}`, 'AMS'], ['GET', '/api/movements', 'AMS'],
  ['GET', '/api/alerts/summary', 'AMS'], ['GET', '/api/alerts/low-stock', 'AMS'], ['GET', '/api/alerts/expiry', 'AMS'], ['GET', '/api/reorder', 'AM'], ['GET', '/api/suppliers', 'AM'],
  ['GET', '/api/reports/current-stock', 'AM'], ['GET', '/api/reports/low-stock', 'AM'], ['GET', '/api/reports/expiry', 'AM'], ['GET', '/api/reports/movements', 'AM'], ['GET', '/api/users', 'A'],
  ['POST', '/api/medicines', 'AM'], ['PUT', `/api/medicines/${X}`, 'AM'], ['POST', '/api/suppliers', 'AM'], ['PUT', '/api/suppliers/amal', 'AM'], ['POST', '/api/movements/incoming', 'AS'], ['POST', '/api/movements/outgoing', 'AS'],
  ['POST', '/api/users', 'A'], ['PUT', '/api/users/none', 'A'], ['PUT', '/api/settings', 'A'], ['POST', '/api/categories', 'A'], ['PUT', '/api/categories/anti', 'A'],
  ['POST', '/api/medicines/none/deactivate', 'AM'], ['POST', '/api/medicines/none/activate', 'AM'], ['DELETE', '/api/suppliers/none', 'AM'], ['DELETE', '/api/users/none', 'A'], ['POST', '/api/users/none/disable', 'A'], ['POST', '/api/users/none/enable', 'A'], ['DELETE', '/api/categories/none', 'A'],
];
test('every endpoint, for every role and for visitors', async () => {
  const visitor = s.client();
  for (const [method, path, roles] of MATRIX) {
    const body = method === 'GET' || method === 'DELETE' ? undefined : { junk: 1 }; // an allowed role is stopped by validation, never by 403
    assert.equal((await visitor.call(method, path, body)).status, 401, `visitor ${method} ${path}`);
    for (const [letter, c] of [['A', admin], ['M', manager], ['S', staff]]) {
      const { status, code } = await c.call(method, path, body);
      assert.equal(code === 'FORBIDDEN', !roles.includes(letter), `${letter} ${method} ${path} -> ${status} ${code}`);
      assert.ok(status < 500);
    }
  }
});
test('FR-01: wrong password and unknown username get the same answer', async () => {
  const a = await s.client().post('/api/auth/login', { username: 'layla.h', password: 'wrong-pass-1' });
  const b = await s.client().post('/api/auth/login', { username: 'nobody', password: 'wrong-pass-1' });
  assert.deepEqual([a.status, a.data], [401, { error: { code: 'BAD_CREDENTIALS' } }]);
  assert.deepEqual([b.status, b.data], [a.status, a.data]);
});
test('the session cookie is hidden from scripts and other sites', async () => {
  const r = await s.client().post('/api/auth/login', { username: 'rana.k', password: s.accounts['rana.k'].password });
  assert.match(r.setCookie, /HttpOnly/); assert.match(r.setCookie, /SameSite=Strict/);
  assert.deepEqual(Object.keys(r.data).sort(), ['fullName', 'roleId', 'userId', 'username']);
});
test('a disabled account cannot log in', async () => {
  const r = await s.client().post('/api/auth/login', { username: 'yazan.m', password: s.accounts['yazan.m'].password });
  assert.deepEqual([r.status, r.code, r.setCookie], [403, 'ACCOUNT_DISABLED', undefined]);
});
test('FR-02: a copied cookie stops working after logout', async () => {
  const c = await s.as('sami.n'); const copy = s.client(); copy.use(c.cookie());
  assert.equal((await copy.get('/api/auth/me')).status, 200);
  await new Promise((r) => setTimeout(r, 1100)); // Firebase revokes with one-second precision
  assert.equal((await c.post('/api/auth/logout')).status, 204);
  assert.equal((await copy.get('/api/auth/me')).status, 401);
  manager = await s.as('sami.n');
});
test('forged cookies and requests from other sites are refused', async () => {
  const c = s.client(); c.use('__session=eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.');
  assert.equal((await c.get('/api/auth/me')).status, 401);
  assert.equal((await admin.call('POST', '/api/categories', { categoryName: 'Evil' }, { 'x-requested-with': '' })).status, 403);
});
test('users: create, sign in, change role at once, disable at once, delete', async () => {
  const make = { username: 'New.User', fullName: 'New User', password: 'first-pass-1', roleId: 'STAFF' };
  const made = await admin.post('/api/users', make); assert.equal(made.status, 201);
  const stored = (await s.col.users.doc(made.data.userId).get()).data();
  assert.ok(!JSON.stringify(stored).includes('first-pass-1')); assert.equal(stored.username, 'new.user');
  assert.equal((await admin.post('/api/users', make)).code, 'USERNAME_EXISTS');
  assert.equal((await admin.post('/api/users', { ...make, username: 'other', roleId: 'OWNER' })).fields.roleId.code, 'invalid');
  assert.equal((await admin.post('/api/users', { ...make, username: 'other', password: 'short' })).fields.password.code, 'weakPassword');
  const c = s.client(); assert.equal((await c.post('/api/auth/login', { username: 'new.user', password: 'first-pass-1' })).status, 200);
  assert.equal((await c.get('/api/suppliers')).status, 403);
  const edit = { username: 'new.user', fullName: 'New User', roleId: 'MANAGER' };
  assert.equal((await c.put(`/api/users/${made.data.userId}`, { ...edit, roleId: 'ADMIN' })).code, 'FORBIDDEN');
  assert.equal((await admin.put(`/api/users/${made.data.userId}`, edit)).status, 200);
  assert.equal((await c.get('/api/suppliers')).status, 200);
  assert.equal((await admin.post(`/api/users/${made.data.userId}/disable`)).status, 200);
  assert.ok([401, 403].includes((await c.get('/api/auth/me')).status));
  assert.equal((await admin.post(`/api/users/${made.data.userId}/enable`)).status, 200);
  assert.equal((await c.post('/api/auth/login', { username: 'new.user', password: 'first-pass-1' })).status, 200);
  assert.equal((await admin.del(`/api/users/${made.data.userId}`)).status, 204);
  assert.equal((await c.post('/api/auth/login', { username: 'new.user', password: 'first-pass-1' })).code, 'BAD_CREDENTIALS');
});
test('an Admin cannot lock everyone out, and history keeps its user', async () => {
  const me = admin.user;
  assert.equal((await admin.put(`/api/users/${me.userId}`, { username: me.username, fullName: me.fullName, roleId: 'STAFF' })).fields.roleId.code, 'OWN_ROLE');
  assert.equal((await admin.post(`/api/users/${me.userId}/disable`)).code, 'OWN_ACCOUNT');
  assert.equal((await admin.del(`/api/users/${me.userId}`)).code, 'OWN_ACCOUNT');
  assert.equal((await admin.del(`/api/users/${staff.user.userId}`)).code, 'USER_HAS_HISTORY');
});
test('Staff see supplier names only, never contact details', async () => {
  assert.deepEqual(Object.keys((await staff.get('/api/options')).data.suppliers[0]).sort(), ['id', 'name']);
});
test('errors and headers give nothing away', async () => {
  const r = await fetch(`${s.base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'medora' }, body: '{bad' });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: { code: 'INVALID_INPUT' } });
  const page = await fetch(`${s.base}/users`);
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'/); assert.equal(page.headers.get('x-powered-by'), null);
  for (const p of ['/backend/config.js', '/package.json', '/.env.emulator', '/shared/../package.json', '/scripts/dev-accounts.json']) assert.equal((await fetch(s.base + p)).status, 404, p);
});
