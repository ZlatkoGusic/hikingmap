import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const outDir = path.join(root, 'www');
const useDist = process.argv.includes('--dist') || process.env.VIAPEAK_DIST === '1';

const FILES = ['index.html', 'manifest.json', 'sw.js', 'hike-math.js'];
const DIRS = ['css', 'js', 'icons'];

if (useDist) {
  const distIndex = path.join(distDir, 'index.html');
  if (!fs.existsSync(distIndex)) {
    execFileSync(process.execPath, [path.join(__dirname, 'build-prod.mjs')], {
      stdio: 'inherit'
    });
  }
  if (!fs.existsSync(distIndex)) {
    console.error('Error: dist/index.html not found after running scripts/build-prod.mjs.');
    process.exit(1);
  }
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

if (useDist) {
  fs.cpSync(distDir, outDir, { recursive: true });
  console.log('✓ Produkcijski mobilni paket spreman u ./www iz ./dist (spremno za npx cap sync)');
} else {
  for (const file of FILES) {
    const src = path.join(root, file);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(outDir, file));
  }

  for (const dir of DIRS) {
    const src = path.join(root, dir);
    if (fs.existsSync(src)) fs.cpSync(src, path.join(outDir, dir), { recursive: true });
  }

  console.log('✓ Mobilni paket spreman u ./www (spremno za npx cap sync)');
}
