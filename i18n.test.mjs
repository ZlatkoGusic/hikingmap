import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { EN_SHELL } from './js/i18n/en-shell.js';
import { BS_SHELL } from './js/i18n/bs-shell.js';
import { EN_ACCOUNT } from './js/i18n/en-account.js';
import { BS_ACCOUNT } from './js/i18n/bs-account.js';
import { EN_NAV } from './js/i18n/en-nav.js';
import { BS_NAV } from './js/i18n/bs-nav.js';
import { EN_COMPASS } from './js/i18n/en-compass.js';
import { BS_COMPASS } from './js/i18n/bs-compass.js';
import { EN_TOOLS } from './js/i18n/en-tools.js';
import { BS_TOOLS } from './js/i18n/bs-tools.js';
import { EN_PLAN } from './js/i18n/en-plan.js';
import { BS_PLAN } from './js/i18n/bs-plan.js';
import { EN_OFFLINE } from './js/i18n/en-offline.js';
import { BS_OFFLINE } from './js/i18n/bs-offline.js';
import { EN_SEARCH } from './js/i18n/en-search.js';
import { BS_SEARCH } from './js/i18n/bs-search.js';
import { EN_HORIZON } from './js/i18n/en-horizon.js';
import { BS_HORIZON } from './js/i18n/bs-horizon.js';
import { TOOLS_I18N_EN } from './js/math/tools-i18n-en.js';
import { TOOLS_I18N_BS } from './js/math/tools-i18n-bs.js';
import {
  BS_COUNTRY_EXONYMS,
  BS_SEA_EXONYMS,
  BS_RANGE_EXONYMS,
  BS_CITY_EXONYMS
} from './js/map/map-exonyms-bs.js';
import {
  transformTextFieldExpression,
  applyMapLanguage,
  bindMapLanguage
} from './js/map/map-lang.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PAIRS = [
  ['shell', EN_SHELL, BS_SHELL],
  ['account', EN_ACCOUNT, BS_ACCOUNT],
  ['nav', EN_NAV, BS_NAV],
  ['compass', EN_COMPASS, BS_COMPASS],
  ['tools', EN_TOOLS, BS_TOOLS],
  ['plan', EN_PLAN, BS_PLAN],
  ['offline', EN_OFFLINE, BS_OFFLINE],
  ['search', EN_SEARCH, BS_SEARCH],
  ['horizon', EN_HORIZON, BS_HORIZON],
  ['tools-i18n', TOOLS_I18N_EN, TOOLS_I18N_BS]
];

const EN_ALL = Object.assign({}, ...PAIRS.map(([, en]) => en));
const BS_ALL = Object.assign({}, ...PAIRS.map(([, , bs]) => bs));

const IDENTICAL_ALLOWLIST = new Set([
  'shell.catParking', 'shell.catShop', 'shell.barOk', 'disp.standard', 'hud.aimGpsB',
  'acc.langAuto', 'acc.langEn', 'acc.langBs', 'acc.langNameEn', 'acc.langNameBs',
  'acc.themeAuto', 'acc.langAutoVal', 'acc.langNativeEn', 'acc.langNativeBs',
  'acc.sunStd', 'acc.paceAuto', 'acc.paceStd', 'acc.backup', 'acc.privSupportSub', 'acc.statOffline',
  'plan.heroFounding', 'plan.heroPro', 'plan.badgePro',
  'nav.exportGpx', 'nav.altBadge', 'nav.carView2d', 'nav.carView3d',
  'mark.cat.park', 'mark.defaultName', 'nav.lblStatus', 'sos.utm', 'sos.sms',
  'pi.actMarker', 'rz.paceAuto', 'off.badgeOffline', 'off.badgeRegCnt',
  'off.backCont', 'srch.markerPrefix', 'trk.minMax', 'hz.togglePano',
  'b.losRange', 'b.aToB'
]);

const extractVars = (s) => [...String(s).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort().join(',');

test('i18n dictionaries: 100% EN/BS key parity, non-empty values, and placeholder parity', () => {
  for (const [name, en, bs] of PAIRS) {
    const enKeys = Object.keys(en).sort();
    const bsKeys = Object.keys(bs).sort();
    assert.deepEqual(enKeys, bsKeys, `Key mismatch in ${name}`);
    for (const k of enKeys) {
      assert.equal(typeof en[k], 'string', `EN ${k} must be string`);
      assert.equal(typeof bs[k], 'string', `BS ${k} must be string`);
      assert.ok(en[k].trim().length > 0, `EN ${k} must be non-empty`);
      assert.ok(bs[k].trim().length > 0, `BS ${k} must be non-empty`);
      assert.equal(extractVars(en[k]), extractVars(bs[k]), `Placeholder mismatch on ${k}`);
    }
  }
});

test('i18n terminology lock: zero BS leaks in EN, zero EN leaks in BS, strict identical allowlist', () => {
  const enForbidden = /[čćđšžČĆĐŠŽ]|\bazimut\b|\bazimuth\b|\bsjever\b|\bvisin|\bruta\b|\bpovrat|\bodaberi|\bprati\b|\btačk/i;
  const bsForbidden = /\bbearing\b|\bheading\b|\bazimuth\b|\bundo\b|\bstreet\b|\bradius\b|\bsave\b|\bcancel\b|\bdelete\b|\bsearch\b|\bloading\b|\bmeasuring\b|\bcache\b|\bbrowser/i;

  const enLeaks = [];
  const bsLeaks = [];
  const unexpectedIdentical = [];

  for (const k of Object.keys(EN_ALL)) {
    if (enForbidden.test(EN_ALL[k])) enLeaks.push(`${k}=${EN_ALL[k]}`);
    if (bsForbidden.test(BS_ALL[k])) bsLeaks.push(`${k}=${BS_ALL[k]}`);
    if (EN_ALL[k] === BS_ALL[k] && !IDENTICAL_ALLOWLIST.has(k)) {
      unexpectedIdentical.push(`${k}=${EN_ALL[k]}`);
    }
  }
  assert.deepEqual(enLeaks, [], `Forbidden BS/Azimuth leaks in EN:\n${enLeaks.join('\n')}`);
  assert.deepEqual(bsLeaks, [], `Forbidden EN leaks in BS:\n${bsLeaks.join('\n')}`);
  assert.deepEqual(unexpectedIdentical, [], `Unallowlisted identical EN/BS strings:\n${unexpectedIdentical.join('\n')}`);
});

test('map-lang: EN/BS expression transforms, exonyms, offline glyphs, idempotence & untouched layers', () => {
  // 1. Offline glyph safety (<= U+01FF) for every Bosnian exonym value
  for (const [label, dict] of [
    ['countries', BS_COUNTRY_EXONYMS],
    ['seas', BS_SEA_EXONYMS],
    ['ranges', BS_RANGE_EXONYMS],
    ['cities', BS_CITY_EXONYMS]
  ]) {
    for (const [k, v] of Object.entries(dict)) {
      for (let i = 0; i < v.length; i++) {
        assert.ok(v.charCodeAt(i) <= 0x01ff, `Glyph > U+01FF in ${label} "${k}" -> "${v}"`);
      }
    }
  }

  // 2. Country layer preserves ['upcase', ...] and uses EN priority in EN, BS exonyms in BS
  const rawName = ['coalesce', ['get', 'name:latin'], ['get', 'name_int'], ['get', 'name:en'], ['get', 'name'], ''];
  const countryEn = transformTextFieldExpression(['upcase', rawName], 'en', 'at-place-country');
  assert.equal(countryEn[0], 'upcase');
  assert.deepEqual(countryEn[1].slice(0, 3), ['coalesce', ['get', 'name:en'], ['get', 'name_en']]);

  const countryBs = transformTextFieldExpression(['upcase', rawName], 'bs', 'at-place-country');
  assert.equal(countryBs[0], 'upcase');
  const countryBsJson = JSON.stringify(countryBs);
  assert.ok(countryBsJson.includes('"Serbia","Srbija"'));
  assert.ok(countryBsJson.includes('"Austria","Austrija"'));
  assert.ok(countryBsJson.includes('"Czechia","Češka"'));
  assert.ok(countryBsJson.includes('"Hungary","Mađarska"'));

  // 3. Sea & mountain ranges localized in BS and kept EN in EN
  const seaBs = JSON.stringify(transformTextFieldExpression(rawName, 'bs', 'at-water-sea-label'));
  assert.ok(seaBs.includes('"Adriatic Sea","Jadransko more"'));
  assert.deepEqual(transformTextFieldExpression(['get', 'name'], 'en', 'at-mountain-ranges-t1'), ['get', 'name']);
  const rangeBs = JSON.stringify(transformTextFieldExpression(['get', 'name'], 'bs', 'at-mountain-ranges-t1'));
  assert.ok(rangeBs.includes('"Alps","Alpe"') && rangeBs.includes('"Dinaric Alps","Dinarske Alpe"'));

  // 4. Peak expression preserves elevation formatting; bilingual name:nonlatin stripped
  const peakExpr = [
    'case', ['>', ['to-number', ['get', 'ele'], 0], 0],
    ['format', rawName, { 'font-scale': 1 }, '\n', {}, ['concat', ['to-string', ['round', ['get', 'ele']]], ' m'], { 'font-scale': 0.85 }],
    rawName
  ];
  const peakEn = transformTextFieldExpression(peakExpr, 'en', 'at-peak-tier1');
  assert.equal(peakEn[0], 'case');
  assert.ok(JSON.stringify(peakEn).includes('" m"') && JSON.stringify(peakEn).includes('["get","name:en"]'));

  const bilingual = ['format', ['get', 'name:latin'], {}, '\n', {}, ['get', 'name:nonlatin'], {}];
  const stripped = transformTextFieldExpression(bilingual, 'en', 'at-place-city');
  assert.ok(!JSON.stringify(stripped).includes('name:nonlatin'));

  // 5. Untouched layers: contour elevation, road distances, user vp-* layers, icon-only layers
  assert.equal(transformTextFieldExpression(['to-string', ['get', 'ele']], 'en', 'at-contour-labels'), null);
  assert.equal(transformTextFieldExpression(['get', 'label'], 'bs', 'at-road-seg-dist'), null);
  assert.equal(transformTextFieldExpression(['get', 'name'], 'bs', 'vp-markers-lbl'), null);
  assert.equal(transformTextFieldExpression(undefined, 'en', 'at-poi-icon-only'), null);
  assert.equal(transformTextFieldExpression('{ref}', 'en', 'at-road-shield'), null);

  // 6. Idempotence across en -> bs -> en -> bs live switches & bindMapLanguage
  const layers = [
    { id: 'at-place-country', type: 'symbol', layout: { 'text-field': ['upcase', rawName] } },
    { id: 'at-water-sea-label', type: 'symbol', layout: { 'text-field': rawName } },
    { id: 'at-mountain-ranges-t1', type: 'symbol', layout: { 'text-field': ['get', 'name'] } },
    { id: 'at-contour-labels', type: 'symbol', layout: { 'text-field': ['to-string', ['get', 'ele']] } },
    { id: 'at-icon-only', type: 'symbol', layout: { 'icon-image': 'vp-hut' } }
  ];
  let repaints = 0;
  const listeners = {};
  const ml = {
    getStyle: () => ({ layers }),
    getLayer: (id) => layers.find((l) => l.id === id) || null,
    setLayoutProperty: (id, prop, val) => {
      const l = layers.find((x) => x.id === id);
      if (l) l.layout[prop] = val;
    },
    triggerRepaint: () => { repaints++; },
    isStyleLoaded: () => true,
    on: (ev, fn) => { listeners[ev] = fn; },
    off: (ev) => { delete listeners[ev]; }
  };
  let curLang = 'en';
  let onLangCb = null;
  const adapter = { _ml: ml };
  const unbind = bindMapLanguage(adapter, () => curLang, (cb) => { onLangCb = cb; return () => { onLangCb = null; }; });
  const enSnap1 = JSON.stringify(layers.map((l) => l.layout['text-field']));
  assert.equal(applyMapLanguage(ml, 'bs'), 3);
  const bsSnap1 = JSON.stringify(layers.map((l) => l.layout['text-field']));
  assert.notEqual(bsSnap1, enSnap1);
  curLang = 'en';
  onLangCb({ lang: 'en' });
  assert.equal(JSON.stringify(layers.map((l) => l.layout['text-field'])), enSnap1);
  curLang = 'bs';
  adapter._syncMapLanguage(true);
  assert.equal(JSON.stringify(layers.map((l) => l.layout['text-field'])), bsSnap1);
  assert.deepEqual(layers[3].layout['text-field'], ['to-string', ['get', 'ele']]);
  assert.equal(layers[4].layout['text-field'], undefined);
  assert.ok(repaints >= 4);
  unbind();
});

test('static audit: index.html i18n attributes complete and runtime UI free of hardcoded leaks', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  for (const [attr, dataAttr] of [
    ['aria-label', 'data-i18n-aria'],
    ['title', 'data-i18n-title'],
    ['placeholder', 'data-i18n-placeholder']
  ]) {
    const re = new RegExp(`<[^>]*\\b${attr}="([^"]+)"[^>]*>`, 'g');
    let m;
    while ((m = re.exec(html))) {
      assert.ok(m[0].includes(dataAttr), `index.html element with ${attr}="${m[1]}" missing ${dataAttr}`);
    }
  }
  for (const m of html.matchAll(/data-i18n(?:-[a-z]+)?="([^"]+)"/g)) {
    const key = m[1];
    assert.ok(Object.prototype.hasOwnProperty.call(EN_ALL, key), `Missing EN key "${key}" referenced in index.html`);
    assert.ok(Object.prototype.hasOwnProperty.call(BS_ALL, key), `Missing BS key "${key}" referenced in index.html`);
  }

  const platformSrc = fs.readFileSync(path.join(__dirname, 'js/ui/platform.js'), 'utf8');
  assert.doesNotMatch(platformSrc, /Instaliraj ViaPeak|Dodaj na početni ekran/);
  const rpCardSrc = fs.readFileSync(path.join(__dirname, 'js/ui/route-plan-card.js'), 'utf8');
  assert.doesNotMatch(rpCardSrc, /'Početak rute'/);
  const sosSrc = fs.readFileSync(path.join(__dirname, 'js/nav/scale-sun-sos.js'), 'utf8');
  assert.doesNotMatch(sosSrc, /\bKIND\[p\.k\]/);
});
