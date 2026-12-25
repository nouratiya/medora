// Configuration comes from environment variables only. No secret has a default.
const env = process.env;
const production = env.NODE_ENV === 'production';
const emulated = Boolean(env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST);

if (production && emulated) throw new Error('Emulator variables must not be set in production.');
if (emulated && !(env.FIRESTORE_EMULATOR_HOST && env.FIREBASE_AUTH_EMULATOR_HOST)) {
  throw new Error('Set both FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST, or neither.');
}
if (!emulated && !env.FIREBASE_WEB_API_KEY) throw new Error('FIREBASE_WEB_API_KEY is required.');

export const config = Object.freeze({
  production,
  emulated,
  port: Number(env.PORT ?? 8080),
  projectId: env.GOOGLE_CLOUD_PROJECT ?? (emulated ? 'demo-medora' : undefined),
  database: env.FIRESTORE_DATABASE ?? '(default)',
  webApiKey: env.FIREBASE_WEB_API_KEY ?? 'emulator',
  authEmulatorHost: env.FIREBASE_AUTH_EMULATOR_HOST,
  timeZone: env.PHARMACY_TIMEZONE ?? 'Asia/Amman',
  sessionHours: 10, // one long pharmacy shift
  fullReloadHours: Number(env.CACHE_FULL_RELOAD_HOURS ?? 6),
  loginAttempts: Number(env.LOGIN_ATTEMPTS ?? 10), // per username and address, per 15 minutes
});
