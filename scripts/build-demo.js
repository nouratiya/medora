// Builds the demo that runs on GitHub Pages, without a server, into dist-demo/.
// Usage: node scripts/build-demo.js [address path, default /medora]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist-demo');
const base = process.argv[2] ?? '/medora';
if (!/^\/[\w-]+$/.test(base)) throw new Error('The address path must look like /medora');
const replace = (text, from, to) => { if (!text.includes(from)) throw new Error(`Not found: ${from}`); return text.replaceAll(from, to); };
const copy = (from, to = from) => fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });

fs.rmSync(out, { recursive: true, force: true });
copy('frontend', '.');
for (const folder of ['shared', 'backend', 'demo']) copy(folder);
fs.rmSync(path.join(out, 'backend/index.js')); // starts the real server
copy('scripts/seed.js');
copy('scripts/dev-accounts.json');

const css = fs.readFileSync(path.join(out, 'css/app.css'), 'utf8');
for (const [, file] of css.matchAll(/url\(\/fonts\/([^)]+)\)/g)) copy(`node_modules/@fontsource-variable/${file}`, `fonts/${file}`);
fs.writeFileSync(path.join(out, 'css/app.css'), replace(css, 'url(/fonts/', 'url(../fonts/'));

const imports = {
  '/shared/': `${base}/shared/`,
  'firebase-admin/app': `${base}/demo/firebase.js`, 'firebase-admin/auth': `${base}/demo/firebase.js`, 'firebase-admin/firestore': `${base}/demo/firebase.js`,
  express: `${base}/demo/express.js`,
  helmet: `${base}/demo/middleware.js`, compression: `${base}/demo/middleware.js`, 'cookie-parser': `${base}/demo/middleware.js`, 'express-rate-limit': `${base}/demo/middleware.js`,
  'node:path': `${base}/demo/node.js`, 'node:url': `${base}/demo/node.js`, 'node:fs': `${base}/demo/node.js`,
};
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
html = replace(html, 'href="/', `href="${base}/`);
html = replace(html, '<title>Medora</title>', '<title>Medora</title>\n  <meta name="medora-base" content="' + base + '">');
html = replace(html, '<script type="module" src="/js/main.js"></script>',
  `<link rel="stylesheet" href="${base}/demo/demo.css">\n  <script type="importmap">${JSON.stringify({ imports })}</script>\n  <script type="module" src="${base}/demo/boot.js"></script>`);
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, '404.html'), html); // GitHub Pages sends this for addresses such as /medora/medicines
console.log(`Demo built in dist-demo/ for ${base}/`);
