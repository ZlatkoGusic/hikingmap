// ViaPeak — Cache-First MapLibre protocols (MVT, Terrarium DEM, SDF glyphs, raster) & detail tile LRU loader
import { registerAlpTopoReliefProtocol } from './relief-protocol.js';

const global = globalThis;

export const MVT_CACHE_NAME = 'hike-mvt-v1';
export const DEM_CACHE_NAME = 'hike-dem-v1';
export const FONT_CACHE_NAME = 'hike-fonts-v1';
export const TERRARIUM_URL_TPL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const FALLBACK_OFM_TPL = 'https://tiles.openfreemap.org/planet/20250409_001001_pt/{z}/{x}/{y}.pbf';

let _mvtCachePromise = null;
let _demCachePromise = null;
let _fontCachePromise = null;
const _mvtSuffixMap = new Map();
let _mvtSuffixReady = false;
let _mvtSuffixPromise = null;

let _tileDeduper = null;
let _ofmTplResolver = null;
let _mvtTileFetcher = null;
let _glyphFetcher = null;
let _protocolsReady = false;
let _demSource = null;
let _reliefProtocol = null;

export function openMvtCache() {
  if (!('caches' in global)) return Promise.resolve(null);
  if (!_mvtCachePromise) _mvtCachePromise = caches.open(MVT_CACHE_NAME).catch(() => null);
  return _mvtCachePromise;
}

export function openDemCache() {
  if (!('caches' in global)) return Promise.resolve(null);
  if (!_demCachePromise) _demCachePromise = caches.open(DEM_CACHE_NAME).catch(() => null);
  return _demCachePromise;
}

export function openFontCache() {
  if (!('caches' in global)) return Promise.resolve(null);
  if (!_fontCachePromise) _fontCachePromise = caches.open(FONT_CACHE_NAME).catch(() => null);
  return _fontCachePromise;
}

async function ensureMvtSuffixIndex(cache) {
  if (_mvtSuffixReady || !cache) return;
  if (!_mvtSuffixPromise) {
    _mvtSuffixPromise = cache.keys().then(keys => {
      for (let i = 0; i < keys.length; i++) {
        const u = keys[i].url;
        const m = u.match(/\/(\d+\/\d+\/\d+\.pbf)(?:\?|$)/);
        if (m) {
          const sfx = '/' + m[1];
          if (!_mvtSuffixMap.has(sfx) || u.indexOf('/__alptopo_cache__/') >= 0) {
            _mvtSuffixMap.set(sfx, u);
          }
        }
      }
      _mvtSuffixReady = true;
    }).catch(() => { _mvtSuffixReady = true; }).finally(() => { _mvtSuffixPromise = null; });
  }
  await _mvtSuffixPromise;
}

function getTileDeduper() {
  if (!_tileDeduper && global.HikeMath && typeof global.HikeMath.createInFlightDeduper === 'function') {
    _tileDeduper = global.HikeMath.createInFlightDeduper();
  }
  return _tileDeduper;
}

function getOfmTplResolver() {
  if (!_ofmTplResolver && global.HikeMath && typeof global.HikeMath.createOfmTemplateResolver === 'function') {
    _ofmTplResolver = global.HikeMath.createOfmTemplateResolver({
      fallbackTemplate: FALLBACK_OFM_TPL,
      openCache: openMvtCache,
      getGlobalTemplate: () => (typeof global.gGetOpenFreeMapTileTemplate === 'function' ? global.gGetOpenFreeMapTileTemplate() : null),
      saveLocalTemplate: (tpl) => {
        try { localStorage.setItem('hike_ofm_tpl_v1', JSON.stringify({ ts: Date.now(), tpl })); } catch (e) {}
      }
    });
  }
  return _ofmTplResolver;
}

function isValidPng(ab) {
  if (!ab || ab.byteLength < 64) return false;
  const b = new Uint8Array(ab);
  return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
}

// Cache-First DEM fetcher shared by BOTH GPU hillshade and maplibre-contour
export async function cachedDemGetTile(url, abortController) {
  const m = String(url).match(/\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/i) ||
            String(url).match(/\/(\d+)\/(\d+)\/(\d+)(?:\.png)?(?:\?|$)/);
  const z = m ? Number(m[1]) : -1;
  const x = m ? Number(m[2]) : -1;
  const y = m ? Number(m[3]) : -1;
  const canonKey = (z >= 0) ? ('/__alptopo_cache__/alptopo-dem/' + z + '/' + x + '/' + y) : '';

  // 1) Cache-First (O(1) canonical key lookup, zero network when cached)
  const cache = await openDemCache();
  if (cache) {
    try {
      let hit = canonKey ? await cache.match(canonKey) : null;
      if (!hit || hit.status !== 200) hit = await cache.match(url);
      if (hit && hit.status === 200) {
        const blob = await hit.blob();
        if (blob && blob.size >= 64) return { data: blob };
      }
    } catch (e) {}
  }

  // 2) Offline miss -> reject cleanly so sparse:true falls back to lower-zoom cached DEM
  if (navigator.onLine === false) {
    throw new Error('Offline DEM cache miss');
  }

  // 3) Network fetch + strict PNG validation + canonical cache write
  const resp = await fetch(url, { mode: 'cors', signal: abortController ? abortController.signal : undefined });
  if (!resp || !resp.ok || resp.status !== 200) {
    throw new Error('DEM HTTP ' + (resp ? resp.status : 0));
  }
  const ab = await resp.arrayBuffer();
  if (!isValidPng(ab)) {
    throw new Error('Invalid DEM PNG payload');
  }
  if (cache && canonKey) {
    cache.put(canonKey, new Response(ab.slice(0), {
      status: 200,
      headers: { 'Content-Type': 'image/png' }
    })).catch(() => {});
  }
  return {
    data: new Blob([ab], { type: 'image/png' }),
    cacheControl: resp.headers.get('cache-control') || undefined,
    expires: resp.headers.get('expires') || undefined
  };
}

export function fetchMvtTileBuffer(z, x, y, abortController) {
  if (!_mvtTileFetcher && global.HikeMath && typeof global.HikeMath.createMvtTileFetcher === 'function') {
    _mvtTileFetcher = global.HikeMath.createMvtTileFetcher({
      openCache: openMvtCache,
      ensureSuffixIndex: ensureMvtSuffixIndex,
      suffixMap: _mvtSuffixMap,
      templateResolver: getOfmTplResolver(),
      deduper: getTileDeduper()
    });
  }
  if (!_mvtTileFetcher) {
    return Promise.reject(new Error('MVT tile fetcher unavailable'));
  }
  return _mvtTileFetcher(z, x, y, abortController);
}

export function fetchGlyphTile(url, abortController) {
  if (!_glyphFetcher && global.HikeMath && typeof global.HikeMath.createGlyphFetcher === 'function') {
    _glyphFetcher = global.HikeMath.createGlyphFetcher({
      openCache: openFontCache,
      deduper: getTileDeduper()
    });
  }
  if (!_glyphFetcher) {
    return Promise.reject(new Error('Glyph tile fetcher unavailable'));
  }
  return _glyphFetcher(url, abortController);
}

// LRU cache of decoded { trails, pois, roads } GeoJSON per Z13/Z14 MVT tile for instant mid-zoom rendering
const _detailTileLru = new Map();
const DETAIL_TILE_LRU_MAX = 160;

async function maybeGunzipBytes(ab) {
  const u8 = new Uint8Array(ab);
  if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    try {
      const ds = new DecompressionStream('gzip');
      const out = await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer();
      return new Uint8Array(out);
    } catch (e) {}
  }
  return u8;
}

export async function loadDetailTileFeatures(z, x, y, abortController) {
  const key = z + '/' + x + '/' + y;
  const hit = _detailTileLru.get(key);
  if (hit) {
    _detailTileLru.delete(key);
    _detailTileLru.set(key, hit);
    return hit;
  }
  try {
    const ab = await fetchMvtTileBuffer(z, x, y, abortController);
    if (!ab || ab.byteLength === 0) return { trails: [], pois: [], roads: [] };
    const bytes = await maybeGunzipBytes(ab);
    const parsed = (global.HikeMath && typeof global.HikeMath.extractAlpTopoDetailGeoJson === 'function')
      ? global.HikeMath.extractAlpTopoDetailGeoJson(bytes, z, x, y)
      : { trails: [], pois: [], roads: [] };
    if (_detailTileLru.size >= DETAIL_TILE_LRU_MAX) {
      const oldest = _detailTileLru.keys().next().value;
      if (oldest !== undefined) _detailTileLru.delete(oldest);
    }
    _detailTileLru.set(key, parsed);
    return parsed;
  } catch (e) {
    return { trails: [], pois: [], roads: [] };
  }
}

export function getDemSource() {
  return _demSource;
}

export function getReliefProtocol() {
  return _reliefProtocol;
}

export function ensureMapLibreProtocols() {
  const ml = global.maplibregl;
  const mlc = global.mlcontour;
  if (!ml || _protocolsReady) return;
  _protocolsReady = true;

  // 1) Vector MVT tiles: Cache-First by canonical /__alptopo_cache__/alptopo-vec/{z}/{x}/{y}
  ml.addProtocol('alptopo-vec', async (params, abortController) => {
    const m = String(params.url || '').match(/^alptopo-vec:\/\/(\d+)\/(\d+)\/(\d+)/);
    if (!m) throw new Error('Invalid alptopo-vec URL');
    const ab = await fetchMvtTileBuffer(Number(m[1]), Number(m[2]), Number(m[3]), abortController);
    return { data: ab };
  });

  // 2) MapLibre SDF font glyphs: Cache-First from hike-fonts-v1 (Noto Sans Regular/Bold/Italic)
  ml.addProtocol('alptopo-glyph', (params, abortController) => fetchGlyphTile(params && params.url, abortController));

  // 3) Shared Terrarium DEM + GPU Contours via maplibre-contour (same-origin Cache-First!)
  if (mlc && mlc.DemSource) {
    _demSource = new mlc.DemSource({
      url: TERRARIUM_URL_TPL,
      id: 'alptopo-dem-src',
      encoding: 'terrarium',
      minzoom: 7,
      maxzoom: 12,
      sparse: true,
      cacheSize: 220,
      worker: false,
      timeoutMs: 12000
    });
    // Inject Cache-First hike-dem-v1 fetcher directly into LocalDemManager
    if (_demSource.manager) {
      _demSource.manager.getTile = cachedDemGetTile;
    }
    _demSource.setupMaplibre(ml);
  }

  // Fallback cache-first Terrarium DEM protocol if maplibre-contour DemSource is unavailable
  ml.addProtocol('alptopo-terrain-dem', async (params, abortController) => {
    const m = String(params.url || '').match(/^alptopo-terrain-dem:\/\/(\d+)\/(\d+)\/(\d+)/);
    if (!m) throw new Error('Invalid alptopo-terrain-dem URL');
    const netUrl = TERRARIUM_URL_TPL.replace('{z}', m[1]).replace('{x}', m[2]).replace('{y}', m[3]);
    const res = await cachedDemGetTile(netUrl, abortController);
    const ab = res && res.data && typeof res.data.arrayBuffer === 'function' ? await res.data.arrayBuffer() : res.data;
    return { data: ab, cacheControl: res && res.cacheControl, expires: res && res.expires };
  });

  // 3b) Local hypsometric + cliff relief raster protocol reusing cachedDemGetTile (0 extra network requests)
  _reliefProtocol = registerAlpTopoReliefProtocol(ml, {
    getDemTile: cachedDemGetTile,
    computeReliefRgba: (grid, w, h, mpp, out, opts) =>
      global.HikeMath.computeAlpTopoReliefRgba(grid, w, h, mpp, out, opts),
    terrariumUrlTpl: TERRARIUM_URL_TPL
  });

  // 4) Raster base layers + Waymarked Trails (checks legacy IndexedDB 'tiles' first, then network)
  const RASTER_SUBS = ['a', 'b', 'c'];
  ml.addProtocol('hike-raster', async (params, abortController) => {
    const m = String(params.url || '').match(/^hike-raster:\/\/([a-z]+)\/(\d+)\/(\d+)\/(\d+)/);
    if (!m) throw new Error('Invalid hike-raster URL');
    const id = m[1], z = Number(m[2]), x = Number(m[3]), y = Number(m[4]);

    if ((id === 'topo' || id === 'street') && typeof global.dbGet === 'function') {
      try {
        const blob = await global.dbGet('tiles', id + '/' + z + '/' + x + '/' + y);
        if (blob && typeof blob.arrayBuffer === 'function') {
          return { data: await blob.arrayBuffer() };
        }
      } catch (e) {}
    }

    if (navigator.onLine === false) {
      throw new Error('Offline raster tile miss');
    }

    let netUrl = '';
    const sub = RASTER_SUBS[(x + y) % 3];
    if (id === 'topo') netUrl = 'https://' + sub + '.tile.opentopomap.org/' + z + '/' + x + '/' + y + '.png';
    else if (id === 'street') netUrl = 'https://tile.openstreetmap.org/' + z + '/' + x + '/' + y + '.png';
    else if (id === 'sat') netUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + z + '/' + y + '/' + x;
    else if (id === 'trails') netUrl = 'https://tile.waymarkedtrails.org/hiking/' + z + '/' + x + '/' + y + '.png';
    else throw new Error('Unknown raster id: ' + id);

    const resp = await fetch(netUrl, { mode: 'cors', signal: abortController ? abortController.signal : undefined });
    if (!resp.ok) throw new Error('Raster HTTP ' + resp.status);
    return { data: await resp.arrayBuffer() };
  });
}
