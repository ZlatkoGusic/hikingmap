import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const EXCLUDED_DIRS = new Set(['dist', 'node_modules', '.git', 'android', 'ios', 'www', 'public']);

// Exact vendor allow-lists: active vendor (in PRECACHE) vs unused legacy vendor (excluded from PRECACHE)
const ACTIVE_VENDOR_FILES = new Set([
  'js/maplibre-gl.mjs',
  'js/maplibre-gl-worker.mjs',
  'js/maplibre-contour.min.js',
  'css/maplibre-gl.css'
]);
const LEGACY_UNUSED_VENDOR_FILES = new Set([
  'css/leaflet.css',
  'js/leaflet.min.js'
]);
const ALL_VENDOR_FILES = new Set([...ACTIVE_VENDOR_FILES, ...LEGACY_UNUSED_VENDOR_FILES]);
const ROOT_RUNTIME_FILES = new Set(['sw.js', 'hike-math.js', 'index.html', 'server.js']);

function walkRepo(dir = ROOT, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      if (!EXCLUDED_DIRS.has(ent.name)) walkRepo(path.join(dir, ent.name), out);
    } else {
      out.push(path.relative(ROOT, path.join(dir, ent.name)).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

function lineCount(relPath) {
  const txt = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  return txt.endsWith('\n') ? txt.split('\n').length - 1 : txt.split('\n').length;
}

function isRuntimeFile(rel) {
  return (
    ROOT_RUNTIME_FILES.has(rel) ||
    /^js\/.*\.m?js$/.test(rel) ||
    /^css\/.*\.css$/.test(rel) ||
    /^scripts\/[^/]+\.mjs$/.test(rel)
  );
}

// Strip JS comments (optionally also strip string/template literal contents) preserving newlines
function stripJs(src, stripStrings = false) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === '/' && next === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      const q = ch;
      out += stripStrings ? ' ' : q;
      i++;
      while (i < n) {
        if (src[i] === '\\') {
          if (!stripStrings) out += src[i] + (src[i + 1] || '');
          i += 2;
          continue;
        }
        if (src[i] === q) {
          out += stripStrings ? ' ' : q;
          i++;
          break;
        }
        if (src[i] === '\n') out += '\n';
        else if (!stripStrings) out += src[i];
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

const ALL_FILES = walkRepo();
const RUNTIME_FILES = ALL_FILES.filter(isRuntimeFile);
const NON_VENDOR_RUNTIME = RUNTIME_FILES.filter((f) => !ALL_VENDOR_FILES.has(f));

test('ViaPeak hygiene: all non-vendor runtime files are <= 350 lines (over350 === 0)', () => {
  const violations = [];
  for (const rel of NON_VENDOR_RUNTIME) {
    const lines = lineCount(rel);
    if (lines > 350) violations.push(`${rel} (${lines})`);
  }
  assert.deepEqual(violations, [], `Files exceeding 350 lines: ${violations.join(', ')}`);
});

test('ViaPeak hygiene: dev sw.js PRECACHE integrity and zero stale hike-v* references', () => {
  const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const verMatch = swText.match(/const C = '(hike-v\d+)';/);
  assert.ok(verMatch, 'Missing const C = hike-v... in sw.js');
  const curVer = verMatch[1];

  const precacheMatch = swText.match(/const PRECACHE = \[([\s\S]*?)\];/);
  assert.ok(precacheMatch, 'Missing PRECACHE array in sw.js');
  const entries = [...precacheMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const seen = new Set();
  const dupes = [];
  for (const e of entries) {
    if (seen.has(e)) dupes.push(e);
    seen.add(e);
  }
  assert.deepEqual(dupes, [], `Duplicate sw.js PRECACHE entries: ${dupes.join(', ')}`);

  const badPrefixes = entries.filter((e) => e.startsWith('./js/') || e.startsWith('./css/'));
  assert.deepEqual(badPrefixes, [], `Forbidden ./js/ or ./css/ prefix in PRECACHE: ${badPrefixes.join(', ')}`);

  const missingOnDisk = entries.filter((e) => {
    const rel = e === './' ? 'index.html' : e;
    return !fs.existsSync(path.join(ROOT, rel));
  });
  assert.deepEqual(missingOnDisk, [], `PRECACHE entries missing on disk: ${missingOnDisk.join(', ')}`);

  const expectedAssets = ALL_FILES.filter(
    (f) => (/^js\/.*\.m?js$/.test(f) || /^css\/.*\.css$/.test(f)) && !LEGACY_UNUSED_VENDOR_FILES.has(f)
  );
  const missingInPrecache = expectedAssets.filter((f) => !seen.has(f));
  assert.deepEqual(missingInPrecache, [], `Runtime JS/CSS missing from sw.js PRECACHE: ${missingInPrecache.join(', ')}`);

  const staleRefs = [];
  for (const rel of NON_VENDOR_RUNTIME) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of txt.matchAll(/\bhike-v\d+\b/g)) {
      if (m[0] !== curVer) staleRefs.push(`${rel}: ${m[0]}`);
    }
  }
  assert.deepEqual(staleRefs, [], `Stale cache version references found: ${staleRefs.join(', ')}`);
});

test('ViaPeak hygiene: js/math/* purity (no DOM/storage/fetch/top-level await)', () => {
  const mathFiles = ALL_FILES.filter((f) => /^js\/math\/.*\.js$/.test(f));
  assert.ok(mathFiles.length > 0, 'Expected js/math/*.js files');
  const forbidden = [
    ['window.', /\bwindow\./],
    ['document.', /\bdocument\./],
    ['localStorage', /\blocalStorage\b/],
    ['indexedDB', /\bindexedDB\b/],
    ['fetch(', /\bfetch\s*\(/]
  ];
  const violations = [];
  for (const rel of mathFiles) {
    const code = stripJs(fs.readFileSync(path.join(ROOT, rel), 'utf8'), false);
    for (const [label, re] of forbidden) {
      if (re.test(code)) violations.push(`${rel}: ${label}`);
    }
    const stripped = stripJs(fs.readFileSync(path.join(ROOT, rel), 'utf8'), true);
    let depth = 0;
    const tokens = stripped.match(/[{}]|\bawait\b/g) || [];
    for (const tok of tokens) {
      if (tok === '{') depth++;
      else if (tok === '}') depth--;
      else if (tok === 'await' && depth === 0) violations.push(`${rel}: top-level await`);
    }
  }
  assert.deepEqual(violations, [], `js/math/* purity violations: ${violations.join(', ')}`);
});

test('ViaPeak hygiene: zero circular ESM imports across js/**/*.js + hike-math.js', () => {
  const esmFiles = ALL_FILES.filter(
    (f) => (f === 'hike-math.js' || /^js\/.*\.js$/.test(f)) && !ALL_VENDOR_FILES.has(f)
  );
  const graph = new Map();
  const edgeRe = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;
  for (const rel of esmFiles) {
    const code = stripJs(fs.readFileSync(path.join(ROOT, rel), 'utf8'), false);
    const deps = [];
    for (const m of code.matchAll(edgeRe)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
      deps.push(target);
    }
    graph.set(rel, deps);
  }
  const color = new Map();
  const cycles = [];
  function dfs(node, stack) {
    color.set(node, 1);
    stack.push(node);
    for (const next of graph.get(node) || []) {
      if (!graph.has(next)) continue;
      if (color.get(next) === 1) {
        cycles.push(stack.slice(stack.indexOf(next)).concat(next).join(' -> '));
      } else if (!color.has(next)) {
        dfs(next, stack);
      }
    }
    stack.pop();
    color.set(node, 2);
  }
  for (const node of graph.keys()) {
    if (!color.has(node)) dfs(node, []);
  }
  assert.deepEqual(cycles, [], `Circular ESM imports detected: ${cycles.join(' | ')}`);
});

test('ViaPeak hygiene: zero native alert/confirm/prompt dialogs in runtime code', () => {
  const jsRuntime = NON_VENDOR_RUNTIME.filter((f) => f.endsWith('.js'));
  const dialogRe = /(?<![.\w$])(alert|confirm|prompt)\s*\(/g;
  const hits = [];
  for (const rel of jsRuntime) {
    const stripped = stripJs(fs.readFileSync(path.join(ROOT, rel), 'utf8'), true);
    for (const m of stripped.matchAll(dialogRe)) {
      hits.push(`${rel}: ${m[1]}()`);
    }
  }
  assert.deepEqual(hits, [], `Native dialogs forbidden in runtime code: ${hits.join(', ')}`);
});

test('ViaPeak hygiene: Korak A10b active-nav & point-info static regression locks', () => {
  const piSrc = fs.readFileSync(path.join(ROOT, 'js/ui/point-info.js'), 'utf8');
  assert.match(piSrc, /\bimport\s*\{[^}]*\bcoreState\b[^}]*\}\s*from\s*['"]\.\.\/core\/state\.js['"]/, 'point-info.js must import coreState');

  const cardSrc = stripJs(fs.readFileSync(path.join(ROOT, 'js/ui/active-nav-card.js'), 'utf8'), true);
  assert.equal(/\.style\.transform\b/.test(cardSrc), false, 'active-nav-card.js must not mutate .style.transform');
  assert.equal(/\.style\.display\b/.test(cardSrc), false, 'active-nav-card.js must not mutate .style.display');

  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/core/08l-vp-active-nav.css'), 'utf8');
  assert.match(
    cssSrc,
    /\.vp-card\[data-vp-tool="active-nav"\]\[data-vp-state="glance"\]\s+\.vp-anav-deep\s*\{\s*display:\s*none\s*;?\s*\}/,
    '08l-vp-active-nav.css must hide .vp-anav-deep in glance state'
  );
});

