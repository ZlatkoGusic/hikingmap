import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'www');

const FILES = ['index.html', 'manifest.json', 'sw.js', 'hike-math.js'];
const DIRS = ['css', 'js', 'icons'];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const file of FILES) {
  const src = path.join(root, file);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(outDir, file));
}

for (const dir of DIRS) {
  const src = path.join(root, dir);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(outDir, dir), { recursive: true });
}

console.log('✓ Mobilni paket spreman u ./www (spremno za npx cap sync)');
