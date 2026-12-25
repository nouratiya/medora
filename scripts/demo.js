// Started by "npm run demo" inside the Firebase emulators: adds sample data once, then runs the app.
import { col } from '../backend/firebase.js';
if ((await col.users.limit(1).get()).empty) {
  const { seed } = await import('./seed.js');
  console.log('Sample data saved:', await seed());
}
console.log('Test accounts are in scripts/dev-accounts.json');
await import('../backend/index.js');
