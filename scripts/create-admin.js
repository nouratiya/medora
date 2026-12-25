// Creates the first Admin and the base records in a real Firebase project.
// Usage: node --env-file=.env scripts/create-admin.js <username> "<full name>"
// The password is typed at the prompt, so it never appears in the command history.
import readline from 'node:readline';
import { col, settingsRef } from '../backend/firebase.js';
import { createUser } from '../backend/services/admin.js';
import { ROLE_NAMES } from '../shared/permissions.js';
import { check, schemas } from '../shared/validate.js';

const [username, fullName] = process.argv.slice(2);
const admins = await col.users.where('roleId', '==', 'ADMIN').where('isActive', '==', true).limit(1).get();
if (!admins.empty) { console.error('An active Admin already exists. Add more users from User Management.'); process.exit(1); }

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const password = await new Promise((resolve) => {
  rl.question('Password (8+ characters, a letter and a number): ', resolve);
  rl._writeToOutput = () => {}; // hides what is typed
});
rl.close();
console.log();
const { valid, value, errors } = check(schemas.userCreate(), { username, fullName, password, roleId: 'ADMIN' });
if (!valid) { console.error('Not valid:', Object.entries(errors).map(([k, e]) => `${k} (${e.code})`).join(', ')); process.exit(1); }

for (const [id, roleName] of Object.entries(ROLE_NAMES)) await col.roles.doc(id).set({ roleName });
await createUser(value);
if (!(await settingsRef.get()).exists) await settingsRef.set({ defaultMinimumStock: 10, nearExpiryWarningDays: 90 });
console.log(`Admin "${value.username}" is ready. Sign in to add the other users.`);
process.exit(0);
