import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const JS_TARGET = ['es2020', 'safari15'];
const CSS_TARGET = ['chrome90', 'safari15'];

const APP_ESM_ENTRIES = [
  './js/maplibre-bridge.js', './js/app-core.js', './js/app-search.js', './js/app-offline.js',
  './js/app-nav.js', './js/app-ui.js', './js/app-horizon.js', './js/app-terrain3d.js'
];
const APP_CSS_FILES = [
  'base.css', 'overlays.css', 'features.css', 'modern-ui.css', 'theme-core.css', 'theme-views.css'
];
const STATIC_COPY_FILES = [
  'manifest.json', 'legal.css',
  'js/maplibre-gl.mjs', 'js/maplibre-gl-worker.mjs', 'js/maplibre-contour.min.js',
  'css/maplibre-gl.css', 'css/architects-daughter-latin.woff2', 'css/architects-daughter-latin-ext.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];
const PROD_PRECACHE = [
  './', 'index.html', 'privacy.html', 'terms.html', 'legal.css', 'legal.js',
  'manifest.json', 'hike-math.js', 'js/app.bundle.js',
  'js/bridge/contour-worker.js', 'js/bridge/relief-worker.js',
  'js/app-alptopo.js', 'js/app-boot.js',
  'js/maplibre-gl.mjs', 'js/maplibre-gl-worker.mjs', 'js/maplibre-contour.min.js',
  'css/maplibre-gl.css', 'css/app.bundle.css',
  'css/architects-daughter-latin.woff2', 'css/architects-daughter-latin-ext.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

function assertOk(cond, msg) {
  if (!cond) throw new Error(`[build:prod] ${msg}`);
}

function walkFiles(dir, baseDir = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, baseDir, out);
    else out.push(path.relative(baseDir, full).split(path.sep).join('/'));
  }
  return out.sort();
}

async function buildBundle(entryRel, outRel, format = 'esm') {
  const outPath = path.join(distDir, outRel);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await esbuild.build({
    entryPoints: [path.join(rootDir, entryRel)],
    outfile: outPath,
    bundle: true,
    format,
    minify: true,
    target: JS_TARGET
  });
}

async function buildAppBundle() {
  const contents = APP_ESM_ENTRIES.map((p) => `import '${p}';`).join('\n') + '\n';
  await esbuild.build({
    stdin: { contents, resolveDir: rootDir, sourcefile: 'app-entry.js', loader: 'js' },
    outfile: path.join(distDir, 'js', 'app.bundle.js'),
    bundle: true,
    format: 'esm',
    minify: true,
    target: JS_TARGET
  });
}

async function minifyDeferScript(relPath, requiredSymbols) {
  const src = fs.readFileSync(path.join(rootDir, relPath), 'utf8');
  const res = await esbuild.transform(src, {
    loader: 'js',
    minifyWhitespace: true,
    minifySyntax: true,
    minifyIdentifiers: false,
    target: JS_TARGET
  });
  for (const sym of requiredSymbols) {
    assertOk(new RegExp(`\\b${sym}\\b`).test(res.code), `Missing preserved global symbol "${sym}" in dist/${relPath}`);
  }
  const outPath = path.join(distDir, relPath);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, res.code, 'utf8');
}

async function buildAppCss() {
  const contents = APP_CSS_FILES.map((f) => `@import "./${f}";`).join('\n') + '\n';
  const outPath = path.join(distDir, 'css', 'app.bundle.css');
  await esbuild.build({
    stdin: { contents, resolveDir: path.join(rootDir, 'css'), sourcefile: 'app-entry.css', loader: 'css' },
    outfile: outPath,
    bundle: true,
    minify: true,
    external: ['*.woff2'],
    target: CSS_TARGET
  });
  const css = fs.readFileSync(outPath, 'utf8');
  assertOk(css.includes('./architects-daughter-latin.woff2'), 'dist/css/app.bundle.css missing ./architects-daughter-latin.woff2');
  assertOk(css.includes('./architects-daughter-latin-ext.woff2'), 'dist/css/app.bundle.css missing ./architects-daughter-latin-ext.woff2');
  assertOk(!css.includes('css/css/'), 'dist/css/app.bundle.css contains duplicated css/css/ path');
}

function copyStaticAssets() {
  for (const rel of STATIC_COPY_FILES) {
    const src = path.join(rootDir, rel);
    const dst = path.join(distDir, rel);
    assertOk(fs.existsSync(src), `Missing source asset: ${rel}`);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function buildIndexHtml() {
  let html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const cssBlockRe =
    /<link rel="stylesheet" href="\.\/css\/base\.css">\r?\n<link rel="stylesheet" href="\.\/css\/overlays\.css">\r?\n<link rel="stylesheet" href="\.\/css\/features\.css">\r?\n<link rel="stylesheet" href="\.\/css\/modern-ui\.css">\r?\n<link rel="stylesheet" href="\.\/css\/theme-core\.css">\r?\n<link rel="stylesheet" href="\.\/css\/theme-views\.css">/;
  assertOk(cssBlockRe.test(html), 'Failed to match 6 app CSS <link> tags in index.html');
  html = html.replace(cssBlockRe, '<link rel="stylesheet" href="./css/app.bundle.css">');

  const jsBlockRe =
    /<script type="module" src="\.\/js\/maplibre-bridge\.js"><\/script>\r?\n(?:<!--[^\n]*-->\r?\n)?<script type="module" src="\.\/js\/app-core\.js"><\/script>\r?\n<script defer src="\.\/js\/app-alptopo\.js"><\/script>\r?\n<script type="module" src="\.\/js\/app-search\.js"><\/script>\r?\n<script type="module" src="\.\/js\/app-offline\.js"><\/script>\r?\n<script type="module" src="\.\/js\/app-nav\.js"><\/script>\r?\n<script type="module" src="\.\/js\/app-ui\.js"><\/script>\r?\n<script type="module" src="\.\/js\/app-horizon\.js"><\/script>\r?\n<script type="module" src="\.\/js\/app-terrain3d\.js"><\/script>/;
  assertOk(jsBlockRe.test(html), 'Failed to match 8 app ESM scripts + app-alptopo.js block in index.html');
  html = html.replace(jsBlockRe, '<script defer src="./js/app-alptopo.js"></script>\n<script type="module" src="./js/app.bundle.js"></script>');

  for (const req of [
    './css/maplibre-gl.css', './css/app.bundle.css', './hike-math.js',
    './js/maplibre-gl.mjs', './js/maplibre-contour.min.js', './js/app-alptopo.js',
    './js/app.bundle.js', './js/app-boot.js',
    "localStorage.getItem('hike_touch')", "document.getElementById('gDeck').hidden=false"
  ]) {
    assertOk(html.includes(req), `dist/index.html missing expected snippet: ${req}`);
  }
  for (const rem of [
    './css/base.css', './css/overlays.css', './css/features.css',
    './css/modern-ui.css', './css/theme-core.css', './css/theme-views.css',
    './js/maplibre-bridge.js', './js/app-core.js', './js/app-search.js',
    './js/app-offline.js', './js/app-nav.js', './js/app-ui.js',
    './js/app-horizon.js', './js/app-terrain3d.js'
  ]) {
    assertOk(!html.includes(rem), `dist/index.html still references removed dev asset: ${rem}`);
  }
  fs.writeFileSync(path.join(distDir, 'index.html'), html, 'utf8');
}

function buildLegalHtml() {
  const devTag = '<script type="module" src="/js/legal/legal-page.js"></script>';
  const prodTag = '<script type="module" src="/legal.js"></script>';
  for (const file of ['privacy.html', 'terms.html']) {
    const raw = fs.readFileSync(path.join(rootDir, file), 'utf8');
    assertOk(raw.includes(devTag), `${file} missing dev legal script tag`);
    const out = raw.replace(devTag, prodTag);
    assertOk(out.includes(prodTag) && !out.includes('/js/legal/'), `Failed to rewrite legal script in dist/${file}`);
    fs.writeFileSync(path.join(distDir, file), out, 'utf8');
  }
}

function buildServiceWorker() {
  const swSrc = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
  const precacheRe = /const PRECACHE = \[[\s\S]*?\];/;
  assertOk(precacheRe.test(swSrc), 'Failed to locate PRECACHE array in sw.js');
  const formattedPrecache = 'const PRECACHE = [\n' + PROD_PRECACHE.map((u) => `  '${u}'`).join(',\n') + '\n];';
  const distSw = swSrc.replace(precacheRe, formattedPrecache);
  assertOk(!distSw.includes('js/math/'), 'dist/sw.js still contains dev js/math/ entries');
  assertOk(!distSw.includes('js/core/'), 'dist/sw.js still contains dev js/core/ entries');
  assertOk(!distSw.includes('js/legal/'), 'dist/sw.js still contains dev js/legal/ entries');
  assertOk(!PROD_PRECACHE.includes('sw.js'), 'PROD_PRECACHE must not include sw.js');
  assertOk(new Set(PROD_PRECACHE).size === PROD_PRECACHE.length, 'PROD_PRECACHE contains duplicates');
  assertOk(PROD_PRECACHE.every((u) => !u.startsWith('./js/')), 'PROD_PRECACHE contains ./js/ prefix');
  fs.writeFileSync(path.join(distDir, 'sw.js'), distSw, 'utf8');
}

function verifyAndReport() {
  for (const entry of PROD_PRECACHE) {
    const rel = entry === './' ? 'index.html' : entry;
    assertOk(fs.existsSync(path.join(distDir, rel)), `PRECACHE entry missing in dist/: ${entry} -> ${rel}`);
  }
  const distFiles = walkFiles(distDir);
  assertOk(distFiles.length === 25, `Expected exactly 25 files in dist/, found ${distFiles.length}`);

  let totalRaw = 0;
  let totalGz = 0;
  const rows = [];
  for (const rel of distFiles) {
    const buf = fs.readFileSync(path.join(distDir, rel));
    const gz = zlib.gzipSync(buf, { level: 9 }).length;
    totalRaw += buf.length;
    totalGz += gz;
    rows.push(`  ${rel.padEnd(42)} ${(buf.length / 1024).toFixed(2).padStart(8)} KB raw | ${(gz / 1024).toFixed(2).padStart(7)} KB gz`);
  }
  console.log(`✓ ViaPeak production build complete (${distFiles.length} files, ${PROD_PRECACHE.length} PRECACHE entries)`);
  console.log(rows.join('\n'));
  console.log(`  ${'TOTAL'.padEnd(42)} ${(totalRaw / 1024).toFixed(2).padStart(8)} KB raw | ${(totalGz / 1024).toFixed(2).padStart(7)} KB gz`);
}

async function main() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(distDir, 'js'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'css'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'icons'), { recursive: true });

  await Promise.all([
    buildBundle('hike-math.js', 'hike-math.js', 'esm'),
    buildBundle('js/legal/legal-page.js', 'legal.js', 'esm'),
    buildAppBundle(),
    buildBundle('js/bridge/relief-worker.js', 'js/bridge/relief-worker.js', 'esm'),
    buildBundle('js/bridge/contour-worker.js', 'js/bridge/contour-worker.js', 'iife'),
    minifyDeferScript('js/app-alptopo.js', ['gAtClearPersistentRenderedCache']),
    minifyDeferScript('js/app-boot.js', ['gIsFs', 'gCanFs', 'gToggleFs', 'gRefit']),
    buildAppCss()
  ]);

  copyStaticAssets();
  buildIndexHtml();
  buildLegalHtml();
  buildServiceWorker();
  verifyAndReport();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
