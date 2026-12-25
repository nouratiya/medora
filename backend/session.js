import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { config } from './config.js';
import { auth, col, now } from './firebase.js';
import { AppError, fail } from './errors.js';
import { can, PERMISSIONS } from '../shared/permissions.js';

// "__session" is the only cookie name that Firebase Hosting passes on to Cloud Run.
const COOKIE = '__session';
const cookieOptions = { httpOnly: true, secure: config.production, sameSite: 'strict', path: '/' };
const SIGN_IN = `${config.emulated ? `http://${config.authEmulatorHost}/` : 'https://'}identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${config.webApiKey}`;

/** Internal Firebase Auth address. It is built from the random user ID, so a username never reveals it. */
export const authEmail = (uid) => `${uid.toLowerCase()}@users.medora.invalid`;

export const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.loginAttempts,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.username ?? '').trim().toLowerCase().slice(0, 50)}`,
  handler: (_req, _res, next) => next(new AppError(429, 'TOO_MANY_ATTEMPTS')),
});

async function verifyPassword(email, password) {
  const res = await fetch(SIGN_IN, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json();
  if (res.ok) return { idToken: body.idToken };
  const code = String(body.error?.message ?? '').split(' ')[0];
  if (code === 'USER_DISABLED') return { disabled: true };
  if (code === 'TOO_MANY_ATTEMPTS_TRY_LATER') fail(429, 'TOO_MANY_ATTEMPTS');
  if (['INVALID_LOGIN_CREDENTIALS', 'INVALID_PASSWORD', 'EMAIL_NOT_FOUND'].includes(code)) return {};
  throw new Error(`Password check failed: ${code || res.status}`);
}

export async function login(res, { username, password }) {
  const found = await col.users.where('username', '==', username).limit(1).get();
  // An unknown username takes the same path, so neither the answer nor its timing reveals which names exist.
  const uid = found.docs[0]?.id ?? 'unknown-user';
  const { idToken, disabled } = await verifyPassword(authEmail(uid), password);
  if (disabled) fail(403, 'ACCOUNT_DISABLED');
  if (!idToken || found.empty) fail(401, 'BAD_CREDENTIALS');
  if (found.docs[0].data().isActive !== true) fail(403, 'ACCOUNT_DISABLED');
  const maxAge = config.sessionHours * 3_600_000;
  res.cookie(COOKIE, await auth.createSessionCookie(idToken, { expiresIn: maxAge }), { ...cookieOptions, maxAge });
  await found.docs[0].ref.update({ lastLoginAt: now() });
  return publicUser(uid, found.docs[0].data());
}

export async function logout(req, res) {
  res.clearCookie(COOKIE, cookieOptions);
  try {
    const { uid } = await auth.verifySessionCookie(req.cookies?.[COOKIE] ?? '');
    await auth.revokeRefreshTokens(uid); // a copied cookie stops working too
  } catch { /* already signed out */ }
}

export const publicUser = (userId, d) => ({ userId, username: d.username, fullName: d.fullName, roleId: d.roleId });

/** Checks the Firebase session, then reads role and status from Firestore on every request. */
export async function authenticate(req, _res, next) {
  const cookie = req.cookies?.[COOKIE];
  if (!cookie) fail(401, 'NOT_SIGNED_IN');
  let uid;
  try {
    ({ uid } = await auth.verifySessionCookie(cookie, true));
  } catch (e) {
    if (!String(e?.code).startsWith('auth/')) throw e;
    fail(401, 'SESSION_EXPIRED');
  }
  const profile = (await col.users.doc(uid).get()).data();
  if (!profile) fail(401, 'SESSION_EXPIRED');
  if (profile.isActive !== true) fail(403, 'ACCOUNT_DISABLED');
  req.user = publicUser(uid, profile);
  next();
}

export function allow(permission) {
  if (!PERMISSIONS[permission]) throw new Error(`Unknown permission ${permission}`);
  return (req, _res, next) => next(can(req.user?.roleId, permission) ? undefined : new AppError(403, 'FORBIDDEN'));
}

/** Other sites cannot send this header without CORS, which is never enabled. Backs up SameSite=Strict. */
export function sameOrigin(req, _res, next) {
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  next(write && req.get('x-requested-with') !== 'medora' ? new AppError(403, 'FORBIDDEN') : undefined);
}
