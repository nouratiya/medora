import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';
let s;
before(async () => { s = await start('limit', { LOGIN_ATTEMPTS: '5' }); });
after(() => s.stop());
test('password guessing is stopped after the limit, for that username only', async () => {
  const c = s.client();
  for (let i = 0; i < 5; i += 1) assert.equal((await c.post('/api/auth/login', { username: 'layla.h', password: `guess-${i}` })).status, 401);
  assert.equal((await c.post('/api/auth/login', { username: 'layla.h', password: s.accounts['layla.h'].password })).code, 'TOO_MANY_ATTEMPTS');
  assert.equal((await c.post('/api/auth/login', { username: 'rana.k', password: s.accounts['rana.k'].password })).status, 200);
});
