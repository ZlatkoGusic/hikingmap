// ViaPeak — Live Vector Map Label Localization (EN / BS, idempotent, preserves upcase/ele/format)
import {
  BS_COUNTRY_EXONYMS,
  BS_SEA_EXONYMS,
  BS_RANGE_EXONYMS,
  BS_CITY_EXONYMS
} from './map-exonyms-bs.js';

const NAME_KEYS = new Set([
  'name', 'name:latin', 'name:en', 'name_en', 'name_int',
  'name:bs', 'name:hr', 'name:sr-Latn', 'name:nonlatin'
]);

const SKIP_LAYER_IDS = new Set([
  'at-contour-labels',
  'at-road-seg-dist'
]);

const COUNTRY_LAYER_IDS = new Set(['at-place-country']);
const SEA_LAYER_IDS = new Set(['at-water-sea-label']);
const CITY_LAYER_IDS = new Set(['at-place-city', 'vec-places']);
const RANGE_LAYER_IDS = new Set(['at-mountain-ranges-t1', 'at-mountain-ranges-t2']);

const _origTextFieldCache = new WeakMap();

export function normalizeMapLang(lang) {
  return String(lang || '').toLowerCase().startsWith('bs') ? 'bs' : 'en';
}

function buildMatchArgs(dict) {
  const args = [];
  const keys = Object.keys(dict);
  for (let i = 0; i < keys.length; i++) {
    args.push(keys[i], dict[keys[i]]);
  }
  return args;
}

const BS_COUNTRY_MATCH_ARGS = buildMatchArgs(BS_COUNTRY_EXONYMS);
const BS_SEA_MATCH_ARGS = buildMatchArgs(BS_SEA_EXONYMS);
const BS_RANGE_MATCH_ARGS = buildMatchArgs(BS_RANGE_EXONYMS);
const BS_CITY_MATCH_ARGS = buildMatchArgs(BS_CITY_EXONYMS);

export function buildEnNameExpr() {
  return [
    'coalesce',
    ['get', 'name:en'],
    ['get', 'name_en'],
    ['get', 'name_int'],
    ['get', 'name:latin'],
    ['get', 'name'],
    ''
  ];
}

function buildBsFallbackNameExpr() {
  return [
    'coalesce',
    ['get', 'name:bs'],
    ['get', 'name:hr'],
    ['get', 'name:sr-Latn'],
    ['get', 'name:latin'],
    ['get', 'name_int'],
    ['get', 'name:en'],
    ['get', 'name'],
    ''
  ];
}

function buildBsExonymNameExpr(matchArgs) {
  return [
    'coalesce',
    ['get', 'name:bs'],
    ['get', 'name:hr'],
    ['get', 'name:sr-Latn'],
    ['match', buildEnNameExpr(), ...matchArgs, buildBsFallbackNameExpr()]
  ];
}

export function buildNameExprForLayer(lang, layerId = '') {
  const lc = normalizeMapLang(lang);
  if (RANGE_LAYER_IDS.has(layerId)) {
    if (lc === 'bs') return ['match', ['get', 'name'], ...BS_RANGE_MATCH_ARGS, ['get', 'name']];
    return ['get', 'name'];
  }
  if (lc === 'en') return buildEnNameExpr();
  if (COUNTRY_LAYER_IDS.has(layerId)) return buildBsExonymNameExpr(BS_COUNTRY_MATCH_ARGS);
  if (SEA_LAYER_IDS.has(layerId)) return buildBsExonymNameExpr(BS_SEA_MATCH_ARGS);
  if (CITY_LAYER_IDS.has(layerId)) return buildBsExonymNameExpr(BS_CITY_MATCH_ARGS);
  return buildBsFallbackNameExpr();
}

function isNameGetExpr(node) {
  return Array.isArray(node) && node.length === 2 && node[0] === 'get' && typeof node[1] === 'string' && NAME_KEYS.has(node[1]);
}

function isNonLatinNode(node) {
  if (!Array.isArray(node)) return false;
  if (node[0] === 'get' && node[1] === 'name:nonlatin') return true;
  for (let i = 1; i < node.length; i++) {
    if (isNonLatinNode(node[i])) return true;
  }
  return false;
}

function isNameLeafExpr(node) {
  if (isNameGetExpr(node)) return true;
  if (!Array.isArray(node) || node.length < 2) return false;
  if (node[0] === 'coalesce') {
    return node.slice(1).some((arg) => isNameLeafExpr(arg));
  }
  if (node[0] === 'match') {
    return isNameLeafExpr(node[1]);
  }
  return false;
}

function walkExpr(node, replacement, state) {
  if (!Array.isArray(node) || node.length === 0) return node;
  if (isNameLeafExpr(node)) {
    state.changed = true;
    return replacement;
  }
  const op = node[0];
  if (op === 'format') {
    const out = ['format'];
    for (let i = 1; i < node.length; i += 2) {
      const part = node[i];
      const style = node[i + 1];
      if (isNonLatinNode(part)) {
        state.changed = true;
        if (out.length >= 3 && out[out.length - 2] === '\n') out.splice(out.length - 2, 2);
        continue;
      }
      out.push(walkExpr(part, replacement, state));
      if (style !== undefined) out.push(style);
    }
    return out;
  }
  if (op === 'concat') {
    const out = ['concat'];
    for (let i = 1; i < node.length; i++) {
      const part = node[i];
      if (isNonLatinNode(part)) {
        state.changed = true;
        if (out.length >= 2 && out[out.length - 1] === '\n') out.pop();
        continue;
      }
      out.push(walkExpr(part, replacement, state));
    }
    return out;
  }
  const out = [op];
  for (let i = 1; i < node.length; i++) {
    out.push(walkExpr(node[i], replacement, state));
  }
  return out;
}

export function shouldSkipMapLangLayer(layerId) {
  if (!layerId || typeof layerId !== 'string') return true;
  if (SKIP_LAYER_IDS.has(layerId)) return true;
  if (layerId.startsWith('vp-')) return true;
  return false;
}

/**
 * Pure, idempotent text-field transformer for MapLibre symbol layers.
 * Returns null if the layer has no name-based text-field and must stay untouched.
 */
export function transformTextFieldExpression(origExpr, lang, layerId = '') {
  if (shouldSkipMapLangLayer(layerId) || origExpr == null) return null;
  if (RANGE_LAYER_IDS.has(layerId)) {
    return buildNameExprForLayer(lang, layerId);
  }
  const replacement = buildNameExprForLayer(lang, layerId);
  if (typeof origExpr === 'string') {
    if (!/\{name[^}]*\}/i.test(origExpr)) return null;
    return replacement;
  }
  if (!Array.isArray(origExpr)) return null;
  const state = { changed: false };
  const next = walkExpr(origExpr, replacement, state);
  return state.changed ? next : null;
}

function getLayerCache(ml, resetCache) {
  let cache = _origTextFieldCache.get(ml);
  if (!cache || resetCache) {
    cache = new Map();
    _origTextFieldCache.set(ml, cache);
  }
  return cache;
}

export function applyMapLanguage(ml, lang, opts = {}) {
  if (!ml || typeof ml.getStyle !== 'function' || typeof ml.setLayoutProperty !== 'function') return 0;
  let style = null;
  try { style = ml.getStyle(); } catch (err) { return 0; }
  if (!style || !Array.isArray(style.layers)) return 0;
  const lc = normalizeMapLang(lang);
  const cache = getLayerCache(ml, Boolean(opts && opts.resetCache));
  let updated = 0;

  for (let i = 0; i < style.layers.length; i++) {
    const layer = style.layers[i];
    if (!layer || layer.type !== 'symbol' || shouldSkipMapLangLayer(layer.id)) continue;
    const rawTf = layer.layout && layer.layout['text-field'];
    if (rawTf === undefined && !cache.has(layer.id)) continue;
    if (!cache.has(layer.id)) cache.set(layer.id, rawTf);
    const baseTf = cache.get(layer.id);
    const nextTf = transformTextFieldExpression(baseTf, lc, layer.id);
    if (!nextTf) continue;
    try {
      if (typeof ml.getLayer === 'function' && !ml.getLayer(layer.id)) continue;
      ml.setLayoutProperty(layer.id, 'text-field', nextTf);
      updated++;
    } catch (err) {}
  }

  if (updated > 0 && typeof ml.triggerRepaint === 'function') {
    try { ml.triggerRepaint(); } catch (err) {}
  }
  return updated;
}

export function bindMapLanguage(adapter, getLangFn, onLangChangeFn) {
  if (!adapter || !adapter._ml) return () => {};
  const ml = adapter._ml;
  const resolveLang = () => normalizeMapLang(typeof getLangFn === 'function' ? getLangFn() : 'en');
  const sync = (resetCache = false) => applyMapLanguage(ml, resolveLang(), { resetCache: !!resetCache });

  adapter._syncMapLanguage = sync;
  const onStyleLoad = () => sync(true);
  if (typeof ml.on === 'function') ml.on('style.load', onStyleLoad);
  if (typeof ml.isStyleLoaded === 'function' && ml.isStyleLoaded()) sync(true);

  const unsubLang = typeof onLangChangeFn === 'function'
    ? onLangChangeFn(() => sync(false))
    : () => {};

  return () => {
    if (typeof unsubLang === 'function') unsubLang();
    if (typeof ml.off === 'function') ml.off('style.load', onStyleLoad);
    if (adapter._syncMapLanguage === sync) adapter._syncMapLanguage = null;
  };
}
