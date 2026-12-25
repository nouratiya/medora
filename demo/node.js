// Browser stand-ins for node:path, node:url and node:fs (demo only).
export const files = new Map();
export const fileURLToPath = (url) => new URL(url).pathname;
export default {
  join: (...parts) => parts.join('/'),
  dirname: (path) => path.slice(0, path.lastIndexOf('/')),
  readFileSync: (url) => files.get(String(url)),
};
