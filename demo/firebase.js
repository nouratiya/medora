// Browser stand-in for the parts of the Firebase Admin SDK that Medora uses (demo only).
// Data is kept in this browser's localStorage. Passwords are stored as salted PBKDF2 hashes.
const KEY = 'medora.demo.data';
const REVISION = 'medora.demo.revision';
const memory = new Map(); // used when the browser blocks storage
export const storage = {
  get(k) { try { return localStorage.getItem(k); } catch { return memory.get(k) ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { memory.set(k, v); } },
  remove(k) { try { localStorage.removeItem(k); } catch { memory.delete(k); } },
};
export const hasData = () => storage.get(KEY) !== null;
export const clearAll = () => [KEY, REVISION, 'medora.demo.session'].forEach(storage.remove);
export const newId = () => [...crypto.getRandomValues(new Uint8Array(20))].map((n) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[n % 62]).join('');

// ---------- Values ----------
export class Timestamp {
  constructor(seconds, nanoseconds) { this.seconds = seconds; this.nanoseconds = nanoseconds; }
  static fromMillis(ms) { return new Timestamp(Math.floor(ms / 1000), (ms % 1000) * 1e6); }
  static fromDate(d) { return Timestamp.fromMillis(d.getTime()); }
  toMillis() { return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6); }
  toDate() { return new Date(this.toMillis()); }
}
class Change { constructor(kind, by) { this.kind = kind; this.by = by; } }
export const FieldValue = { serverTimestamp: () => new Change('time'), increment: (by) => new Change('add', by) };
const compare = (a, b) => {
  if (a instanceof Timestamp && b instanceof Timestamp) return a.seconds - b.seconds || a.nanoseconds - b.nanoseconds;
  return a < b ? -1 : a > b ? 1 : 0;
};
const sameType = (a, b) => typeof a === typeof b && (a === null) === (b === null);
const TESTS = {
  '==': (a, b) => sameType(a, b) && compare(a, b) === 0,
  '>=': (a, b) => sameType(a, b) && compare(a, b) >= 0,
  '<=': (a, b) => sameType(a, b) && compare(a, b) <= 0,
};

// ---------- Saved state, shared by all tabs of this browser ----------
let state = { docs: {}, auth: {} };
let revision = null;
function load() {
  const saved = storage.get(REVISION);
  if (saved === revision) return state;
  const text = storage.get(KEY);
  state = text ? JSON.parse(text, (_k, v) => (Array.isArray(v?.$time) ? new Timestamp(...v.$time) : v)) : { docs: {}, auth: {} };
  revision = saved;
  return state;
}
function save() {
  storage.set(KEY, JSON.stringify(state, (_k, v) => (v instanceof Timestamp ? { $time: [v.seconds, v.nanoseconds] } : v)));
  revision = newId();
  storage.set(REVISION, revision);
}
const queues = new Map();
/** One change at a time, also between tabs. */
export function exclusive(fn, name = 'medora-demo-data') {
  if (navigator.locks) return navigator.locks.request(name, fn);
  const run = (queues.get(name) ?? Promise.resolve()).then(fn);
  queues.set(name, run.catch(() => {}));
  return run;
}

// ---------- Firestore ----------
class Snapshot {
  constructor(ref, data) { this.ref = ref; this.id = ref.id; this.exists = data !== undefined; this.value = data; }
  data() { return this.value && { ...this.value }; }
}
class DocumentReference {
  constructor(collection, id) { this.collection = collection; this.id = id; this.firestore = db; }
  async get() { return this.read(); }
  read() { return new Snapshot(this, load().docs[this.collection]?.[this.id]); }
  update(data) { return write((w) => w.update(this, data)); }
}
class Query {
  constructor(name, parts = {}) { this.name = name; this.parts = { where: [], order: [], ...parts }; }
  with(parts) { return new Query(this.name, { ...this.parts, ...parts }); }
  where(field, op, value) { return this.with({ where: [...this.parts.where, [field, TESTS[op], value]] }); }
  orderBy(field, direction = 'asc') { return this.with({ order: [...this.parts.order, [field, direction === 'desc' ? -1 : 1]] }); }
  limit(limit) { return this.with({ limit }); }
  startAfter(cursor) { return this.with({ cursor }); }
  select() { return this; }
  async get() { return this.read(); }
  read() {
    const { where, order, limit, cursor } = this.parts;
    const last = order.at(-1)?.[1] ?? 1;
    const by = (a, b) => { for (const [f, d] of order) { const c = compare(a.value[f], b.value[f]) * d; if (c) return c; } return compare(a.id, b.id) * last; };
    let docs = Object.entries(load().docs[this.name] ?? {})
      .filter(([, d]) => where.every(([f, ok, v]) => d[f] !== undefined && ok(d[f], v)))
      .map(([id, d]) => new Snapshot(new DocumentReference(this.name, id), d)).sort(by);
    if (cursor) docs = docs.filter((d) => by(d, cursor) > 0);
    if (limit) docs = docs.slice(0, limit);
    return { docs, empty: docs.length === 0 };
  }
}
class Collection extends Query { doc(id = newId()) { return new DocumentReference(this.name, id); } }

/** Collects writes; nothing is kept unless all of them succeed. */
class Writer {
  writes = [];
  get(target) { return Promise.resolve(target.read()); }
  getAll(...refs) { return Promise.resolve(refs.map((r) => r.read())); }
  create(ref, data) { this.writes.push([ref, data, 'create']); return this; }
  update(ref, data) { this.writes.push([ref, data, 'update']); return this; }
  set(ref, data, { merge } = {}) { this.writes.push([ref, data, merge ? 'merge' : 'set']); return this; }
  delete(ref) { this.writes.push([ref, null, 'delete']); return this; }
  apply() {
    const docs = { ...load().docs };
    const time = Timestamp.fromMillis(Date.now());
    for (const [ref, data, kind] of this.writes) {
      const all = { ...docs[ref.collection] };
      const old = all[ref.id];
      if (kind === 'create' && old) throw new Error('Document already exists');
      if (kind === 'update' && !old) throw new Error('Document does not exist');
      if (kind === 'delete') delete all[ref.id];
      else {
        const next = kind === 'update' || kind === 'merge' ? { ...old } : {};
        for (const [k, v] of Object.entries(data)) next[k] = v instanceof Change ? (v.kind === 'time' ? time : (old?.[k] ?? 0) + v.by) : v;
        all[ref.id] = next;
      }
      docs[ref.collection] = all;
    }
    state = { ...state, docs };
    save();
  }
}
const write = (fn) => exclusive(async () => { const w = new Writer(); const result = await fn(w); w.apply(); return result; });
const db = {
  collection: (name) => new Collection(name),
  getAll: async (...refs) => refs.map((r) => r.read()),
  runTransaction: write,
  batch: () => { const w = new Writer(); w.commit = () => exclusive(async () => w.apply()); return w; },
};
export const getFirestore = () => db;
export const clearDocuments = () => exclusive(async () => { load(); state = { ...state, docs: {} }; save(); });
export const clearAccounts = () => exclusive(async () => { load(); state = { ...state, auth: {} }; save(); });

// ---------- Authentication ----------
export const initializeApp = () => ({});
export const applicationDefault = () => ({});
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hash(password, salt) {
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', text.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(salt), iterations: 100_000 }, key, 256));
}
async function secret(password) { const salt = newId(); return { salt, hash: await hash(password, salt) }; }
const authError = (code) => Object.assign(new Error(code), { code: `auth/${code}` });
const change = (uid, patch) => exclusive(async () => {
  const user = load().auth[uid];
  if (!user) throw authError('user-not-found');
  state = { ...state, auth: { ...state.auth, [uid]: { ...user, ...patch } } };
  save();
});
const auth = {
  async createUser({ uid, email, password, disabled = false }) {
    const login = await secret(password);
    await exclusive(async () => { load(); state = { ...state, auth: { ...state.auth, [uid]: { email, disabled, ...login, validAfter: 0 } } }; save(); });
  },
  async updateUser(uid, { password, disabled }) { await change(uid, { ...(password ? await secret(password) : {}), ...(disabled === undefined ? {} : { disabled }) }); },
  deleteUser: (uid) => exclusive(async () => {
    const { [uid]: user, ...rest } = load().auth;
    if (!user) throw authError('user-not-found');
    state = { ...state, auth: rest };
    save();
  }),
  revokeRefreshTokens: (uid) => change(uid, { validAfter: Date.now() }),
  createSessionCookie: async (uid) => `${uid}.${Date.now()}`,
  async verifySessionCookie(cookie, checkRevoked) {
    const [uid, issued] = cookie.split('.');
    const user = load().auth[uid];
    if (!user || (checkRevoked && (user.disabled || Number(issued) <= user.validAfter))) throw authError('session-cookie-revoked');
    return { uid };
  },
};
export const getAuth = () => auth;
/** Answers like Firebase's password sign-in address. */
export async function signInWithPassword({ email, password }) {
  const [uid, user] = Object.entries(load().auth).find(([, u]) => u.email === email) ?? [];
  if (!user || (await hash(password, user.salt)) !== user.hash) return [400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } }];
  return user.disabled ? [400, { error: { message: 'USER_DISABLED' } }] : [200, { idToken: uid }];
}
