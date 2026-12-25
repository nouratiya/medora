import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { AppError, fail } from './errors.js';
import { allow, authenticate, login, loginLimiter, logout, sameOrigin } from './session.js';
import { store } from './store.js';
import * as medicines from './services/medicines.js';
import * as stock from './services/stock.js';
import * as insights from './services/insights.js';
import * as admin from './services/admin.js';
import { check, isDate, schemas } from '../shared/validate.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONTS = path.join(root, 'node_modules/@fontsource-variable');

/** Validates the body and answers 422 with one message per field. */
const body = (schema) => (req, _res, next) => {
  const { valid, value, errors } = check(schema(store.today()), req.body);
  if (!valid) throw new AppError(422, 'INVALID_INPUT', { fields: errors });
  req.input = value;
  next();
};
const send = (fn, status = 200) => async (req, res) => {
  const result = await fn(req, res);
  if (result === undefined) res.status(204).end();
  else res.status(status).json(result);
};
const one = (v, max = 128) => (typeof v === 'string' && v ? v.slice(0, max) : undefined);
const count = (v, fallback, max) => { const n = Number(v); return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback; };
const documentId = (req, _res, next, value) => next(/^[A-Za-z0-9_-]{1,128}$/.test(value) ? undefined : new AppError(404, 'NOT_FOUND'));
const movementFilters = (q) => ({
  medicineId: one(q.medicineId), type: ['INCOMING', 'OUTGOING'].includes(q.type) ? q.type : undefined,
  from: isDate(q.from) ? q.from : undefined, to: isDate(q.to) ? q.to : undefined,
});

function api() {
  const r = express.Router();
  r.param('id', documentId);
  r.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  r.use(express.json({ limit: '50kb' }), sameOrigin);

  r.post('/auth/login', loginLimiter, body(schemas.login), send((q, res) => login(res, q.input)));
  r.post('/auth/logout', send(async (q, res) => { await logout(q, res); }));

  r.use(authenticate); // everything below needs a signed-in, active user
  r.get('/auth/me', send((q) => q.user));
  r.get('/options', allow('medicines.view'), send(() => admin.options()));
  r.get('/dashboard', send((q) => insights.dashboard(q.user.roleId)));

  r.get('/medicines', allow('medicines.view'), send(({ query: q }) => medicines.searchMedicines({
    q: one(q.q, 100), category: one(q.category), stock: one(q.stock), expiry: one(q.expiry), status: one(q.status),
    offset: count(q.offset, 0, 1e6), limit: count(q.limit, 50, 100),
  })));
  r.get('/medicines/:id', allow('medicines.view'), send((q) => medicines.getMedicine(q.params.id)));
  r.post('/medicines', allow('medicines.manage'), body(schemas.medicine), send((q) => medicines.createMedicine(q.input), 201));
  r.put('/medicines/:id', allow('medicines.manage'), body(schemas.medicine), send((q) => medicines.updateMedicine(q.params.id, q.input)));
  r.post('/medicines/:id/deactivate', allow('medicines.manage'), send((q) => medicines.setMedicineActive(q.params.id, false)));
  r.post('/medicines/:id/activate', allow('medicines.manage'), send((q) => medicines.setMedicineActive(q.params.id, true)));

  r.get('/movements', allow('movements.view'), send((q) => stock.listMovements({
    ...movementFilters(q.query), after: /^[A-Za-z0-9_-]{1,128}$/.test(q.query.after ?? '') ? q.query.after : undefined,
    limit: count(q.query.limit, 50, 100) || 50,
  })));
  r.post('/movements/incoming', allow('movements.record'), body(schemas.incoming), send((q) => stock.recordIncoming(q.user, q.input), 201));
  r.post('/movements/outgoing', allow('movements.record'), body(schemas.outgoing), send((q) => stock.recordOutgoing(q.user, q.input), 201));

  r.get('/alerts/summary', allow('alerts.view'), send(() => insights.alertSummary()));
  r.get('/alerts/low-stock', allow('alerts.view'), send(() => insights.lowStock()));
  r.get('/alerts/expiry', allow('alerts.view'), send(() => insights.expiryAlerts()));
  r.get('/reorder', allow('reorder.view'), send(() => insights.lowStock()));
  r.get('/reports/:type', allow('reports.view'), send((q) => insights.report(q.params.type, {
    ...movementFilters(q.query), category: one(q.query.category), stock: one(q.query.stock), expiry: one(q.query.expiry),
  })));

  r.get('/suppliers', allow('suppliers.manage'), send(() => admin.listSuppliers()));
  r.post('/suppliers', allow('suppliers.manage'), body(schemas.supplier), send((q) => admin.saveSupplier(null, q.input), 201));
  r.put('/suppliers/:id', allow('suppliers.manage'), body(schemas.supplier), send((q) => admin.saveSupplier(q.params.id, q.input)));
  r.delete('/suppliers/:id', allow('suppliers.manage'), send((q) => admin.deleteSupplier(q.params.id)));

  r.get('/users', allow('users.manage'), send(() => admin.listUsers()));
  r.post('/users', allow('users.manage'), body(schemas.userCreate), send((q) => admin.createUser(q.input), 201));
  r.put('/users/:id', allow('users.manage'), body(schemas.userUpdate), send((q) => admin.updateUser(q.user, q.params.id, q.input)));
  r.post('/users/:id/disable', allow('users.manage'), send((q) => admin.setUserActive(q.user, q.params.id, false)));
  r.post('/users/:id/enable', allow('users.manage'), send((q) => admin.setUserActive(q.user, q.params.id, true)));
  r.delete('/users/:id', allow('users.manage'), send((q) => admin.deleteUser(q.user, q.params.id)));

  r.put('/settings', allow('settings.manage'), body(schemas.settings), send((q) => admin.saveSettings(q.user, q.input)));
  r.post('/categories', allow('settings.manage'), body(schemas.category), send((q) => admin.saveCategory(null, q.input), 201));
  r.put('/categories/:id', allow('settings.manage'), body(schemas.category), send((q) => admin.saveCategory(q.params.id, q.input)));
  r.delete('/categories/:id', allow('settings.manage'), send((q) => admin.deleteCategory(q.params.id)));
  r.use(() => fail(404, 'NOT_FOUND'));
  return r;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.production ? 1 : false);
  app.set('query parser', 'simple');
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"], objectSrc: ["'none'"], baseUri: ["'none'"], frameAncestors: ["'none'"], formAction: ["'self'"],
        imgSrc: ["'self'", 'data:'], ...(config.production ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    strictTransportSecurity: config.production ? { maxAge: 31_536_000, includeSubDomains: true } : false,
  }));
  app.use((_req, res, next) => { res.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()'); next(); });
  app.use(compression());
  app.use(cookieParser());
  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  app.use('/api', api());

  const assets = { index: false, maxAge: 0, etag: true };
  app.use('/fonts', express.static(FONTS, { maxAge: '30d', immutable: true, fallthrough: false }));
  app.use('/shared', express.static(path.join(root, 'shared'), assets));
  app.use(express.static(path.join(root, 'frontend'), assets));
  app.get(/^\/[^.]*$/, (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(root, 'frontend/index.html')));

  // Users get a code and a plain sentence. Details go to the server log only.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof AppError) return res.status(err.status).json({ error: { code: err.code, params: err.params, fields: err.fields } });
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: { code: err.status === 404 ? 'NOT_FOUND' : 'INVALID_INPUT' } });
    console.error(JSON.stringify({ severity: 'ERROR', method: req.method, path: req.path, userId: req.user?.userId, code: err?.code, message: err?.stack ?? String(err) }));
    return res.status(500).json({ error: { code: 'SERVER_ERROR' } });
  });
  return app;
}
