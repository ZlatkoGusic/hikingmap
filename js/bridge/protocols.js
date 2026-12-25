// ViaPeak — Cache-First MapLibre protocols (MVT, Terrarium DEM, SDF glyphs, raster) & detail tile LRU loader
import { registerAlpTopoReliefProtocol } from './relief-protocol.js';
import { extractAbortSignal } from './dem-dedup.js';
import { DEM_CACHE_NAME, createCachedDemFetcher } from './dem-cache-core.js';
import { setupContourDemSource, clearDemSourceMemoryCaches } from './contour-setup.js';

const global = globalThis;

export const MVT_CACHE_NAME = 'hike-mvt-v1';
export { DEM_CACHE_NAME };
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

// Cache-First DEM fetcher shared by alptopo-relief, maplibre-contour fallback, and 3D terrain-dem fallback
export const cachedDemGetTile = createCachedDemFetcher({
  openCache: openDemCache
});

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
  const sig = extractAbortSignal(abortController);
  if (sig && sig.aborted) return { trails: [], pois: [], roads: [] };
  const key = z + '/' + x + '/' + y;
  const hit = _detailTileLru.get(key);
  if (hit) {
    _detailTileLru.delete(key);
    _detailTileLru.set(key, hit);
    return hit;
  }
  try {
    const ab = await fetchMvtTileBuffer(z, x, y, abortController);
    if (sig && sig.aborted) return { trails: [], pois: [], roads: [] };
    if (!ab || ab.byteLength === 0) return { trails: [], pois: [], roads: [] };
    const bytes = await maybeGunzipBytes(ab);
    if (sig && sig.aborted) return { trails: [], pois: [], roads: [] };
    const parsed = (global.HikeMath && typeof global.HikeMath.extractAlpTopoDetailGeoJson === 'function')
      ? global.HikeMath.extractAlpTopoDetailGeoJson(bytes, z, x, y)
      : { trails: [], pois: [], roads: [] };
    if (sig && sig.aborted) return { trails: [], pois: [], roads: [] };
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

export function clearDemSourceCaches() {
  _demCachePromise = null;
  _mvtCachePromise = null;
  _mvtSuffixReady = false;
  _mvtSuffixMap.clear();
  clearDemSourceMemoryCaches(_demSource);
}

export function getReliefProtocol() {
  return _reliefProtocol;
}

export function ensureMapLibreProtocols(opts = {}) {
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

  // 3) Shared Terrarium DEM + GPU Contours via maplibre-contour (same-origin Worker + offline hike-dem-v1)
  if (mlc && mlc.DemSource) {
    _demSource = setupContourDemSource({
      ml,
      mlc,
      terrariumUrlTpl: TERRARIUM_URL_TPL,
      cachedDemGetTile
    });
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
    computeReliefRgba: (grid, w, h, mpp, out, rOpts) =>
      global.HikeMath.computeAlpTopoReliefRgba(grid, w, h, mpp, out, rOpts),
    terrariumUrlTpl: TERRARIUM_URL_TPL,
    maxInFlightPerWorker: opts && opts.maxReliefInFlightPerWorker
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
