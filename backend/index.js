import { createApp } from './app.js';
import { config } from './config.js';
import { store } from './store.js';

const server = createApp().listen(config.port, () => {
  console.log(`Medora is running on port ${config.port}${config.emulated ? ' (Firebase emulators)' : ''}`);
  store.sync().catch((e) => console.error('Warm-up failed:', e.message));
});
process.on('SIGTERM', () => server.close(() => process.exit(0)));
