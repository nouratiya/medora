// Browser stand-in for the parts of Express that Medora uses (demo only).
import { storage } from './firebase.js';

const compile = (path, prefix) => {
  if (path instanceof RegExp) return { test: path, keys: [] };
  const keys = [...path.matchAll(/:(\w+)/g)].map((m) => m[1]);
  return { keys, test: new RegExp(`^${path === '/' ? '' : path.replace(/:\w+/g, '([^/]+)')}${prefix ? '(?=/|$)' : '/?$'}`) };
};

function Router() {
  const layers = [];
  const params = {};
  const router = (req, res, next) => router.handle(req, res, next);
  const add = (method, prefix) => (first, ...rest) => {
    const hasPath = typeof first === 'string' || first instanceof RegExp;
    layers.push({ method, prefix, ...compile(hasPath ? first : '/', prefix), handlers: hasPath ? rest : [first, ...rest] });
    return router;
  };
  Object.assign(router, {
    use: add(null, true), get: add('GET'), post: add('POST'), put: add('PUT'), delete: add('DELETE'),
    param: (name, fn) => { params[name] = fn; },
    async handle(req, res, done) {
      const outer = req.path;
      let error;
      for (const { method, prefix, test, keys, handlers } of layers) {
        const match = (!method || method === req.method) && outer.match(test);
        if (!match) continue;
        req.path = prefix ? outer.slice(match[0].length) || '/' : outer;
        req.params = Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]));
        const checks = keys.filter((k) => params[k]).map((k) => (q, s, next) => params[k](q, s, next, q.params[k]));
        for (const handler of [...checks, ...handlers]) {
          if ((handler.length === 4) !== Boolean(error)) continue;
          let moved = false;
          const next = (e) => { moved = true; error = e; };
          try { await (error ? handler(error, req, res, next) : handler(req, res, next)); } catch (e) { moved = true; error = e; }
          if (!moved) return;
        }
      }
      req.path = outer;
      done(error);
    },
  });
  return router;
}

const SESSION = 'medora.demo.session';
const readCookies = () => {
  const saved = JSON.parse(storage.get(SESSION) ?? 'null');
  return saved && saved.until > Date.now() ? { [saved.name]: saved.value } : {};
};

export default function express() {
  const app = Router();
  app.set = () => app;
  app.disable = () => app;
  /** Runs one request through the app and returns a normal Response. */
  app.respond = (url, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const sent = new Headers(headers);
    const req = {
      method, path: url.pathname, query: Object.fromEntries(url.searchParams), text: body, body: undefined,
      cookies: readCookies(), ip: '127.0.0.1', get: (name) => sent.get(name) ?? undefined,
    };
    const res = {
      statusCode: 200, headersSent: false,
      set: () => res,
      status(code) { res.statusCode = code; return res; },
      end(text = null) { res.headersSent = true; res.finished?.(res.statusCode); resolve(new Response(text, { status: res.statusCode, headers: text ? { 'Content-Type': 'application/json' } : {} })); },
      json: (data) => res.end(JSON.stringify(data)),
      cookie: (name, value, { maxAge }) => storage.set(SESSION, JSON.stringify({ name, value, until: Date.now() + maxAge })),
      clearCookie: () => storage.remove(SESSION),
    };
    app.handle(req, res, (e) => reject(e ?? new Error('No answer')));
  });
  return app;
}
express.Router = Router;
express.static = () => (_req, _res, next) => next();
express.json = () => (req, _res, next) => {
  try { req.body = req.text ? JSON.parse(req.text) : undefined; next(); } catch { next(Object.assign(new Error('Bad JSON'), { status: 400 })); }
};
