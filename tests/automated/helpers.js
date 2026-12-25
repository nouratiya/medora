// Starts the real server against its own emulator database, so test files can run at the same time.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
export async function start(name, env = {}) {
  Object.assign(process.env, { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8085', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', GOOGLE_CLOUD_PROJECT: 'demo-medora', FIRESTORE_DATABASE: `test-${name}`, LOGIN_ATTEMPTS: '100', ...env });
  const { seed } = await import('../../scripts/seed.js');
  await seed();
  const { createApp } = await import('../../backend/app.js');
  const fb = await import('../../backend/firebase.js');
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    const call = async (method, path, body, headers = {}) => {
      const res = await fetch(base + path, { method, headers: { 'x-requested-with': 'medora', cookie, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
      const set = res.headers.getSetCookie().find((c) => c.startsWith('__session='));
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, data, code: data?.error?.code, fields: data?.error?.fields, setCookie: set, headers: res.headers };
    };
    return { call, get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}), put: (p, b) => call('PUT', p, b), del: (p) => call('DELETE', p), cookie: () => cookie, use: (c) => { cookie = c; } };
  };
  const accounts = Object.fromEntries(JSON.parse(fs.readFileSync(new URL('../../scripts/dev-accounts.json', import.meta.url))).accounts.map((a) => [a.username, a]));
  const as = async (username) => {
    const c = client();
    const r = await c.post('/api/auth/login', { username, password: accounts[username].password });
    if (r.status !== 200) throw new Error(`login ${username}: ${r.status} ${r.code}`);
    c.user = r.data;
    return c;
  };
  return { base, client, as, accounts, ...fb, id: randomUUID, stop: async () => { server.closeAllConnections(); server.close(); await fb.db.terminate(); } };
}
