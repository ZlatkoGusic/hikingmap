// ViaPeak — WebGL/GPU MapLibre GL JS Engine, Cache-First Protocols & App Map Bridge
(function (global) {
  'use strict';

  const ml = global.maplibregl;
  const mlc = global.mlcontour;
  if (!ml) {
    console.error('[MapLibreBridge] window.maplibregl is not loaded');
    return;
  }

  // ==================== GEOMETRY PRIMITIVES ====================
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const EARTH_R = 6371008.8;
  const MAX_LAT = 85.05112877980659;

  class Point {
    constructor(x, y) {
      this.x = Number(x) || 0;
      this.y = Number(y) || 0;
    }
    add(o) { return new Point(this.x + o.x, this.y + o.y); }
    subtract(o) { return new Point(this.x - o.x, this.y - o.y); }
    distanceTo(o) { return Math.hypot(this.x - o.x, this.y - o.y); }
    floor() { return new Point(Math.floor(this.x), Math.floor(this.y)); }
    round() { return new Point(Math.round(this.x), Math.round(this.y)); }
    clone() { return new Point(this.x, this.y); }
  }

  function toPoint(x, y) {
    if (x instanceof Point) return x;
    if (Array.isArray(x)) return new Point(x[0], x[1]);
    if (x && typeof x === 'object' && 'x' in x && 'y' in x) return new Point(x.x, x.y);
    return new Point(x, y);
  }

  class Bounds {
    constructor(a, b) {
      this.min = toPoint(a);
      this.max = toPoint(b || a);
    }
    getSize() { return this.max.subtract(this.min); }
  }

  class LatLng {
    constructor(lat, lng, alt) {
      this.lat = Number(lat);
      this.lng = Number(lng);
      if (alt !== undefined) this.alt = Number(alt);
    }
    equals(o, maxMargin = 1e-9) {
      if (!o) return false;
      const b = toLatLng(o);
      return Math.max(Math.abs(this.lat - b.lat), Math.abs(this.lng - b.lng)) <= maxMargin;
    }
    distanceTo(o) {
      const b = toLatLng(o);
      const dLat = (b.lat - this.lat) * DEG2RAD;
      const dLng = (b.lng - this.lng) * DEG2RAD;
      const s1 = Math.sin(dLat / 2), s2 = Math.sin(dLng / 2);
      const h = s1 * s1 + Math.cos(this.lat * DEG2RAD) * Math.cos(b.lat * DEG2RAD) * s2 * s2;
      return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    clone() { return new LatLng(this.lat, this.lng, this.alt); }
  }

  function toLatLng(a, b) {
    if (a instanceof LatLng) return a;
    if (Array.isArray(a)) return new LatLng(a[0], a[1], a[2]);
    if (a && typeof a === 'object') {
      const lat = a.lat != null ? a.lat : a.latitude;
      const lng = a.lng != null ? a.lng : (a.lon != null ? a.lon : a.longitude);
      return new LatLng(lat, lng, a.alt);
    }
    return new LatLng(a, b);
  }

  function parseSafeLatLng(ll) {
    if (global.HikeMath && typeof global.HikeMath.parseSafeSearchCoord === 'function') {
      const parsed = global.HikeMath.parseSafeSearchCoord(ll);
      return parsed ? new LatLng(parsed.lat, parsed.lng) : null;
    }
    if (ll == null) return null;
    const p = toLatLng(ll);
    const lat = typeof p.lat === 'number' ? p.lat : parseFloat(String(p.lat));
    const lng = typeof p.lng === 'number' ? p.lng : parseFloat(String(p.lng));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return new LatLng(lat, lng);
  }

  function sanitizePadding(pad) {
    if (!pad || typeof pad !== 'object') return null;
    const clampSide = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
    };
    return {
      top: clampSide(pad.top),
      bottom: clampSide(pad.bottom),
      left: clampSide(pad.left),
      right: clampSide(pad.right)
    };
  }

  class LatLngBounds {
    constructor(sw, ne) {
      this._sw = null;
      this._ne = null;
      if (Array.isArray(sw) && ne === undefined && Array.isArray(sw[0])) {
        for (let i = 0; i < sw.length; i++) this.extend(sw[i]);
      } else if (sw instanceof LatLngBounds) {
        this._sw = sw._sw ? sw._sw.clone() : null;
        this._ne = sw._ne ? sw._ne.clone() : null;
      } else {
        if (sw != null) this.extend(sw);
        if (ne != null) this.extend(ne);
      }
    }
    extend(obj) {
      if (!obj) return this;
      if (obj instanceof LatLngBounds) {
        if (obj._sw) this.extend(obj._sw);
        if (obj._ne) this.extend(obj._ne);
        return this;
      }
      if (Array.isArray(obj) && obj.length > 0 && (Array.isArray(obj[0]) || (typeof obj[0] === 'object' && obj[0] !== null))) {
        for (let i = 0; i < obj.length; i++) this.extend(obj[i]);
        return this;
      }
      const p = toLatLng(obj);
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return this;
      if (!this._sw) {
        this._sw = new LatLng(p.lat, p.lng);
        this._ne = new LatLng(p.lat, p.lng);
      } else {
        this._sw.lat = Math.min(this._sw.lat, p.lat);
        this._sw.lng = Math.min(this._sw.lng, p.lng);
        this._ne.lat = Math.max(this._ne.lat, p.lat);
        this._ne.lng = Math.max(this._ne.lng, p.lng);
      }
      return this;
    }
    isValid() { return !!(this._sw && this._ne); }
    getSouthWest() { return this._sw ? this._sw.clone() : new LatLng(0, 0); }
    getNorthEast() { return this._ne ? this._ne.clone() : new LatLng(0, 0); }
    getSouth() { return this._sw ? this._sw.lat : 0; }
    getWest() { return this._sw ? this._sw.lng : 0; }
    getNorth() { return this._ne ? this._ne.lat : 0; }
    getEast() { return this._ne ? this._ne.lng : 0; }
    getCenter() {
      if (!this._sw || !this._ne) return new LatLng(0, 0);
      return new LatLng((this._sw.lat + this._ne.lat) / 2, (this._sw.lng + this._ne.lng) / 2);
    }
    contains(obj) {
      if (!this.isValid()) return false;
      const p = toLatLng(obj);
      return p.lat >= this._sw.lat && p.lat <= this._ne.lat && p.lng >= this._sw.lng && p.lng <= this._ne.lng;
    }
    pad(ratio) {
      if (!this.isValid()) return new LatLngBounds();
      const dLat = (this._ne.lat - this._sw.lat) * ratio;
      const dLng = (this._ne.lng - this._sw.lng) * ratio;
      return new LatLngBounds(
        new LatLng(this._sw.lat - dLat, this._sw.lng - dLng),
        new LatLng(this._ne.lat + dLat, this._ne.lng + dLng)
      );
    }
  }

  function mercatorProject256(ll, z) {
    const p = toLatLng(ll);
    const scale = 256 * Math.pow(2, z);
    const x = ((p.lng + 180) / 360) * scale;
    const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, p.lat));
    const s = Math.sin(lat * DEG2RAD);
    const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
    return new Point(x, y);
  }

  function mercatorUnproject256(pt, z) {
    const p = toPoint(pt);
    const scale = 256 * Math.pow(2, z);
    const lng = (p.x / scale) * 360 - 180;
    const n = Math.PI - (2 * Math.PI * p.y) / scale;
    const lat = RAD2DEG * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    return new LatLng(lat, lng);
  }

  function circleToPolygonRing(center, radiusM, steps = 64) {
    const c = toLatLng(center);
    const r = Math.max(0, Number(radiusM) || 0);
    if (global.HikeMath && typeof global.HikeMath.buildGeodeticCircleRing === 'function') {
      const ring = global.HikeMath.buildGeodeticCircleRing(c, r, steps);
      if (ring && ring.length >= 4) return ring;
    }
    const latRad = c.lat * DEG2RAD;
    const dLat = (r / EARTH_R) * RAD2DEG;
    const dLng = (r / (EARTH_R * Math.max(0.05, Math.cos(latRad)))) * RAD2DEG;
    const ring = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      ring.push([c.lng + dLng * Math.cos(a), c.lat + dLat * Math.sin(a)]);
    }
    return ring;
  }

  // ==================== CACHE-FIRST PROTOCOLS (100% OFFLINE ON iOS SAFARI & ANDROID) ====================
  const MVT_CACHE_NAME = 'hike-mvt-v1';
  const DEM_CACHE_NAME = 'hike-dem-v1';
  const FONT_CACHE_NAME = 'hike-fonts-v1';
  const TERRARIUM_URL_TPL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  const FALLBACK_OFM_TPL = 'https://tiles.openfreemap.org/planet/20250409_001001_pt/{z}/{x}/{y}.pbf';

  let _ofmTplCache = '';
  let _ofmTplPromise = null;
  let _mvtCachePromise = null;
  let _demCachePromise = null;
  let _fontCachePromise = null;
  const _mvtSuffixMap = new Map();
  let _mvtSuffixReady = false;
  let _mvtSuffixPromise = null;

  function openMvtCache() {
    if (!('caches' in global)) return Promise.resolve(null);
    if (!_mvtCachePromise) _mvtCachePromise = caches.open(MVT_CACHE_NAME).catch(() => null);
    return _mvtCachePromise;
  }
  function openDemCache() {
    if (!('caches' in global)) return Promise.resolve(null);
    if (!_demCachePromise) _demCachePromise = caches.open(DEM_CACHE_NAME).catch(() => null);
    return _demCachePromise;
  }
  function openFontCache() {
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

  async function resolveOfmTileTemplate() {
    if (typeof global.gGetOpenFreeMapTileTemplate === 'function') {
      try {
        const t = await global.gGetOpenFreeMapTileTemplate();
        if (t) { _ofmTplCache = t; return t; }
      } catch (e) {}
    }
    if (_ofmTplCache) return _ofmTplCache;
    if (!_ofmTplPromise) {
      _ofmTplPromise = (async () => {
        const cache = await openMvtCache();
        try {
          if (cache) {
            const hit = await cache.match('https://tiles.openfreemap.org/planet');
            if (hit && hit.ok) {
              const j = await hit.json();
              if (j && Array.isArray(j.tiles) && j.tiles[0]) {
                _ofmTplCache = j.tiles[0];
                return _ofmTplCache;
              }
            }
          }
        } catch (e) {}
        if (navigator.onLine !== false) {
          try {
            const r = await fetch('https://tiles.openfreemap.org/planet', { mode: 'cors' });
            if (r && r.ok) {
              const txt = await r.text();
              if (cache) {
                cache.put('https://tiles.openfreemap.org/planet', new Response(txt, {
                  status: 200, headers: { 'Content-Type': 'application/json' }
                })).catch(() => {});
              }
              const j = JSON.parse(txt);
              if (j && Array.isArray(j.tiles) && j.tiles[0]) {
                _ofmTplCache = j.tiles[0];
                return _ofmTplCache;
              }
            }
          } catch (e) {}
        }
        _ofmTplCache = FALLBACK_OFM_TPL;
        return _ofmTplCache;
      })().finally(() => { _ofmTplPromise = null; });
    }
    return _ofmTplPromise;
  }

  function isValidPng(ab) {
    if (!ab || ab.byteLength < 64) return false;
    const b = new Uint8Array(ab);
    return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  }

  // Cache-First DEM fetcher shared by BOTH GPU hillshade and maplibre-contour
  async function cachedDemGetTile(url, abortController) {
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

  let _protocolsReady = false;
  let _demSource = null;

  async function fetchMvtTileBuffer(z, x, y, abortController) {
    const canonKey = '/__alptopo_cache__/alptopo-vec/' + z + '/' + x + '/' + y;
    const cache = await openMvtCache();
    if (cache) {
      try {
        let hit = await cache.match(canonKey);
        if (!hit || hit.status !== 200) {
          await ensureMvtSuffixIndex(cache);
          const alt = _mvtSuffixMap.get('/' + z + '/' + x + '/' + y + '.pbf');
          if (alt) hit = await cache.match(alt);
        }
        if (hit && hit.status === 200) {
          const ab = await hit.arrayBuffer();
          if (ab && ab.byteLength > 0) return ab;
        }
      } catch (e) {}
    }

    if (navigator.onLine === false) {
      throw new Error('Offline MVT cache miss');
    }

    const tpl = await resolveOfmTileTemplate();
    const netUrl = tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    if (cache) {
      try {
        const hitRaw = await cache.match(netUrl);
        if (hitRaw && hitRaw.status === 200) {
          const ab = await hitRaw.arrayBuffer();
          if (ab && ab.byteLength > 0) return ab;
        }
      } catch (e) {}
    }

    const resp = await fetch(netUrl, { mode: 'cors', signal: abortController ? abortController.signal : undefined });
    if (resp.status === 204 || resp.status === 404) {
      return new ArrayBuffer(0);
    }
    if (!resp.ok || resp.status !== 200) {
      throw new Error('MVT HTTP ' + resp.status);
    }
    const ab = await resp.arrayBuffer();
    if (cache && ab && ab.byteLength > 0) {
      cache.put(canonKey, new Response(ab.slice(0), {
        status: 200,
        headers: { 'Content-Type': 'application/vnd.mapbox-vector-tile' }
      })).catch(() => {});
      _mvtSuffixMap.set('/' + z + '/' + x + '/' + y + '.pbf', canonKey);
    }
    return ab;
  }

  // LRU cache of decoded { trails, pois } GeoJSON per Z13/Z14 MVT tile for instant mid-zoom rendering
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

  async function loadDetailTileFeatures(z, x, y, abortController) {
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

  // LRU cache of decoded { waterPoints, waterLineNames, waterPolys, mountainRanges } per MVT tile for 60 FPS curved atlas labels
  const _atlasTileLru = new Map();
  const ATLAS_TILE_LRU_MAX = 96;

  async function loadAtlasTileFeatures(z, x, y, abortController) {
    const key = z + '/' + x + '/' + y;
    const hit = _atlasTileLru.get(key);
    if (hit) {
      _atlasTileLru.delete(key);
      _atlasTileLru.set(key, hit);
      return hit;
    }
    try {
      const ab = await fetchMvtTileBuffer(z, x, y, abortController);
      if (!ab || ab.byteLength === 0) {
        return { waterPoints: [], waterLineNames: [], waterPolys: [], mountainRanges: [] };
      }
      const bytes = await maybeGunzipBytes(ab);
      const parsed = (global.HikeMath && typeof global.HikeMath.extractAlpTopoAtlasTile === 'function')
        ? global.HikeMath.extractAlpTopoAtlasTile(bytes, z, x, y)
        : { waterPoints: [], waterLineNames: [], waterPolys: [], mountainRanges: [] };
      if (_atlasTileLru.size >= ATLAS_TILE_LRU_MAX) {
        const oldest = _atlasTileLru.keys().next().value;
        if (oldest !== undefined) _atlasTileLru.delete(oldest);
      }
      _atlasTileLru.set(key, parsed);
      return parsed;
    } catch (e) {
      return { waterPoints: [], waterLineNames: [], waterPolys: [], mountainRanges: [] };
    }
  }

  function ensureMapLibreProtocols() {
    if (_protocolsReady) return;
    _protocolsReady = true;

    // 1) Vector MVT tiles: Cache-First by canonical /__alptopo_cache__/alptopo-vec/{z}/{x}/{y}
    ml.addProtocol('alptopo-vec', async (params, abortController) => {
      const m = String(params.url || '').match(/^alptopo-vec:\/\/(\d+)\/(\d+)\/(\d+)/);
      if (!m) throw new Error('Invalid alptopo-vec URL');
      const ab = await fetchMvtTileBuffer(Number(m[1]), Number(m[2]), Number(m[3]), abortController);
      return { data: ab };
    });

    // 2) MapLibre SDF font glyphs: Cache-First from hike-fonts-v1 (Noto Sans Regular/Bold/Italic)
    ml.addProtocol('alptopo-glyph', async (params, abortController) => {
      const rawRest = String(params.url || '').replace(/^alptopo-glyph:\/\//, '');
      const slashIdx = rawRest.indexOf('/');
      let rest = rawRest;
      if (slashIdx > 0) {
        try {
          rest = encodeURIComponent(decodeURIComponent(rawRest.slice(0, slashIdx))) + rawRest.slice(slashIdx);
        } catch (e) {}
      }
      const remoteUrl = 'https://tiles.openfreemap.org/fonts/' + rest;
      const canonKey = '/__alptopo_cache__/alptopo-glyph/' + rest;

      const cache = await openFontCache();
      if (cache) {
        try {
          let hit = await cache.match(canonKey);
          if (!hit || hit.status !== 200) hit = await cache.match(remoteUrl);
          if (hit && hit.status === 200) {
            const ab = await hit.arrayBuffer();
            if (ab && ab.byteLength > 0) return { data: ab };
          }
        } catch (e) {}
      }

      if (navigator.onLine === false) {
        return { data: new ArrayBuffer(0) };
      }

      const resp = await fetch(remoteUrl, { mode: 'cors', signal: abortController ? abortController.signal : undefined });
      if (!resp || !resp.ok || resp.status !== 200) {
        return { data: new ArrayBuffer(0) };
      }
      const ab = await resp.arrayBuffer();
      if (cache && ab && ab.byteLength > 0) {
        cache.put(canonKey, new Response(ab.slice(0), {
          status: 200,
          headers: { 'Content-Type': 'application/x-protobuf' }
        })).catch(() => {});
      }
      return { data: ab };
    });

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

  // ==================== PROCEDURAL HIGH-DPI ALPINE SPRITE ICONS (skripta_v6.py, 100% OFFLINE) ====================
  function makeCanvasIcon(w, h, drawFn, scale = 1) {
    const cvs = document.createElement('canvas');
    cvs.width = Math.round(w * scale);
    cvs.height = Math.round(h * scale);
    const ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    if (scale !== 1) ctx.scale(scale, scale);
    drawFn(ctx, w, h);
    return ctx.getImageData(0, 0, cvs.width, cvs.height);
  }

  function registerAlpTopoSprites(mlMap) {
    const add = (id, w, h, fn) => {
      if (mlMap.hasImage(id)) return;
      try {
        mlMap.addImage(id, makeCanvasIcon(w, h, fn, 1), { pixelRatio: 2 });
      } catch (e) {}
    };
    // High-DPI 2x supersampled POI & peak sprites: crisp at ~1.8x-2.0x mobile display size with pixelRatio: 2
    const addHiRes = (id, w, h, fn) => {
      if (mlMap.hasImage(id)) return;
      try {
        mlMap.addImage(id, makeCanvasIcon(w, h, fn, 2), { pixelRatio: 2 });
      } catch (e) {}
    };

    // City dot (cream fill + dark outline + inner dot)
    add('at-city-dot', 24, 24, (c) => {
      c.beginPath(); c.arc(12, 12, 8.5, 0, Math.PI * 2);
      c.fillStyle = '#fffef0'; c.fill();
      c.lineWidth = 2.8; c.strokeStyle = '#1f262e'; c.stroke();
      c.beginPath(); c.arc(12, 12, 3.2, 0, Math.PI * 2);
      c.fillStyle = '#14181e'; c.fill();
    });

    // Town dot (cream fill + dark outline)
    add('at-town-dot', 20, 20, (c) => {
      c.beginPath(); c.arc(10, 10, 7.0, 0, Math.PI * 2);
      c.fillStyle = '#fffef0'; c.fill();
      c.lineWidth = 2.6; c.strokeStyle = '#1f262e'; c.stroke();
    });

    // Village dot (white fill + crisp outline)
    add('at-village-dot', 16, 16, (c) => {
      c.beginPath(); c.arc(8, 8, 5.4, 0, Math.PI * 2);
      c.fillStyle = '#ffffff'; c.fill();
      c.lineWidth = 2.2; c.strokeStyle = '#1f262e'; c.stroke();
    });

    // Hamlet dot
    add('at-hamlet-dot', 14, 14, (c) => {
      c.beginPath(); c.arc(7, 7, 4.2, 0, Math.PI * 2);
      c.fillStyle = '#ffffff'; c.fill();
      c.lineWidth = 2.0; c.strokeStyle = '#263038'; c.stroke();
    });

    // Peak Tier 1 cross (crisp bold alpine X, hi-res 2x backing)
    addHiRes('at-peak-1', 22, 22, (c) => {
      c.strokeStyle = 'rgba(255,255,255,0.72)'; c.lineWidth = 4.8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(4.5, 4.5); c.lineTo(17.5, 17.5); c.moveTo(17.5, 4.5); c.lineTo(4.5, 17.5); c.stroke();
      c.strokeStyle = '#1c140e'; c.lineWidth = 3.0; c.lineCap = 'round';
      c.beginPath(); c.moveTo(4.5, 4.5); c.lineTo(17.5, 17.5); c.moveTo(17.5, 4.5); c.lineTo(4.5, 17.5); c.stroke();
    });

    // Peak Tier 2/3 cross (hi-res 2x backing)
    addHiRes('at-peak-2', 18, 18, (c) => {
      c.strokeStyle = 'rgba(255,255,255,0.72)'; c.lineWidth = 4.2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(4, 4); c.lineTo(14, 14); c.moveTo(14, 4); c.lineTo(4, 14); c.stroke();
      c.strokeStyle = '#1c140e'; c.lineWidth = 2.5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(4, 4); c.lineTo(14, 14); c.moveTo(14, 4); c.lineTo(4, 14); c.stroke();
    });

    // Helper: crisp concentric bullseye dot (Smještaj, Znamenitost, Restoran, Market)
    const bullseye = (c, color) => {
      c.beginPath(); c.arc(12, 12, 9.2, 0, Math.PI * 2);
      c.fillStyle = '#ffffff'; c.fill();
      c.beginPath(); c.arc(12, 12, 7.6, 0, Math.PI * 2);
      c.strokeStyle = color; c.lineWidth = 2.4; c.stroke();
      c.beginPath(); c.arc(12, 12, 3.0, 0, Math.PI * 2);
      c.fillStyle = color; c.fill();
    };

    // Planinarski dom (alpine_hut): white alpine house with pitched roof, thick black outline & black doorway
    addHiRes('at-poi-dom', 32, 32, (c) => {
      c.lineJoin = 'round'; c.lineCap = 'round';
      // Subtle outer white halo for terrain contrast
      c.beginPath();
      c.moveTo(16, 4.5); c.lineTo(28, 14.8); c.lineTo(25, 14.8); c.lineTo(25, 26.5);
      c.lineTo(7, 26.5); c.lineTo(7, 14.8); c.lineTo(4, 14.8); c.closePath();
      c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 4.8; c.stroke();
      c.fillStyle = '#ffffff'; c.fill();
      c.strokeStyle = '#111111'; c.lineWidth = 2.4; c.stroke();
      // Solid dark rectangular doorway
      c.fillStyle = '#111111';
      c.fillRect(13.2, 18.2, 5.6, 8.3);
    });

    // Planinarska koliba / sklonište (shelter / wilderness_hut): white A-frame triangle, bold black outline & triangular doorway
    addHiRes('at-poi-koliba', 32, 32, (c) => {
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(16, 5.0); c.lineTo(27.5, 26.0); c.lineTo(4.5, 26.0); c.closePath();
      c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 4.8; c.stroke();
      c.fillStyle = '#ffffff'; c.fill();
      c.strokeStyle = '#111111'; c.lineWidth = 2.5; c.stroke();
      // Solid dark triangular entrance
      c.fillStyle = '#111111';
      c.beginPath();
      c.moveTo(16, 15.8); c.lineTo(20.2, 25.5); c.lineTo(11.8, 25.5); c.closePath();
      c.fill();
    });

    // Putokaz (guidepost): dark brown wooden pole + two bright yellow directional arrow blades (right upper, left lower)
    addHiRes('at-poi-putokaz', 34, 34, (c) => {
      c.lineJoin = 'round'; c.lineCap = 'round';
      // Vertical wooden pole
      c.fillStyle = '#ffffff';
      c.fillRect(14.0, 4.0, 6.0, 26.0);
      c.fillStyle = '#5a3418';
      c.fillRect(15.2, 5.2, 3.6, 23.6);
      c.strokeStyle = '#2d180a'; c.lineWidth = 1.6;
      c.strokeRect(15.2, 5.2, 3.6, 23.6);

      // Upper arrow blade pointing RIGHT
      c.beginPath();
      c.moveTo(17.0, 7.2); c.lineTo(26.5, 7.2); c.lineTo(30.5, 10.6); c.lineTo(26.5, 14.0); c.lineTo(17.0, 14.0); c.closePath();
      c.fillStyle = '#ffd426'; c.fill();
      c.strokeStyle = '#331c0b'; c.lineWidth = 1.9; c.stroke();

      // Lower arrow blade pointing LEFT
      c.beginPath();
      c.moveTo(17.0, 14.8); c.lineTo(7.5, 14.8); c.lineTo(3.5, 18.2); c.lineTo(7.5, 21.6); c.lineTo(17.0, 21.6); c.closePath();
      c.fillStyle = '#ffd426'; c.fill();
      c.strokeStyle = '#331c0b'; c.lineWidth = 1.9; c.stroke();
    });

    // Vidikovac (viewpoint): crisp black-and-white stylized eye directly on map
    addHiRes('at-poi-vidikovac', 32, 24, (c) => {
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(3.2, 12);
      c.quadraticCurveTo(16, 2.2, 28.8, 12);
      c.quadraticCurveTo(16, 21.8, 3.2, 12);
      c.closePath();
      c.strokeStyle = 'rgba(255,255,255,0.88)'; c.lineWidth = 4.6; c.stroke();
      c.fillStyle = '#ffffff'; c.fill();
      c.strokeStyle = '#111111'; c.lineWidth = 2.4; c.stroke();
      // Pupil / iris
      c.beginPath(); c.arc(16, 12, 4.6, 0, Math.PI * 2);
      c.fillStyle = '#111111'; c.fill();
      // White glint dot
      c.beginPath(); c.arc(14.5, 10.4, 1.5, 0, Math.PI * 2);
      c.fillStyle = '#ffffff'; c.fill();
    });

    // Izvor / pitka voda (spring / drinking_water): sky-blue water droplet with deep navy outline & white specular highlight
    addHiRes('at-poi-izvor', 28, 32, (c) => {
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(14, 3.6);
      c.bezierCurveTo(21.2, 12.6, 23.6, 17.6, 23.6, 21.2);
      c.arc(14, 21.2, 9.6, 0, Math.PI, false);
      c.bezierCurveTo(4.4, 17.6, 6.8, 12.6, 14, 3.6);
      c.closePath();
      c.strokeStyle = 'rgba(255,255,255,0.82)'; c.lineWidth = 4.2; c.stroke();
      c.fillStyle = '#73ceff'; c.fill();
      c.strokeStyle = '#0b4f8c'; c.lineWidth = 2.2; c.stroke();
      // Crisp white specular highlight on left curve
      c.beginPath();
      c.moveTo(10.8, 15.2);
      c.quadraticCurveTo(8.5, 19.6, 10.4, 23.5);
      c.strokeStyle = 'rgba(255,255,255,0.88)'; c.lineWidth = 2.0; c.stroke();
    });

    // Kamp (camp_site / caravan_site): crisp green alpine tent directly on map
    addHiRes('at-poi-kamp', 32, 30, (c) => {
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(16, 5.2); c.lineTo(27.5, 25.0); c.lineTo(4.5, 25.0); c.closePath();
      c.strokeStyle = 'rgba(255,255,255,0.88)'; c.lineWidth = 4.4; c.stroke();
      c.fillStyle = '#2e7d32'; c.fill();
      c.strokeStyle = '#17471a'; c.lineWidth = 2.2; c.stroke();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.moveTo(16, 14.5); c.lineTo(20.6, 24.4); c.lineTo(11.4, 24.4); c.closePath();
      c.fill();
    });

    // Vodopad (waterfall): sky-blue cascading streams directly on map
    addHiRes('at-poi-vodopad', 30, 30, (c) => {
      c.lineCap = 'round';
      const drawStreams = (col, lw) => {
        c.strokeStyle = col; c.lineWidth = lw;
        c.beginPath();
        c.moveTo(8, 7); c.quadraticCurveTo(11, 13, 10, 22);
        c.moveTo(15, 6); c.quadraticCurveTo(17, 13, 16, 23);
        c.moveTo(22, 7); c.quadraticCurveTo(23, 13, 21.5, 21.5);
        c.stroke();
      };
      drawStreams('rgba(255,255,255,0.85)', 4.8);
      drawStreams('#0b5ea8', 2.6);
      c.fillStyle = '#73ceff';
      c.beginPath(); c.arc(10, 24.2, 2.2, 0, Math.PI * 2); c.arc(16, 25, 2.5, 0, Math.PI * 2); c.arc(21.5, 23.8, 2.1, 0, Math.PI * 2); c.fill();
    });

    // Parking: crisp royal-blue rounded square with white border and bold white P
    addHiRes('at-poi-parking', 26, 26, (c) => {
      c.fillStyle = '#1e64c8';
      c.beginPath(); c.roundRect(2.5, 2.5, 21, 21, 4.5); c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = 2.0; c.stroke();
      c.fillStyle = '#ffffff';
      c.font = 'bold 15px sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('P', 13, 13.8);
    });

    // Fuel: compact slate rounded square with white pump
    addHiRes('at-poi-fuel', 26, 26, (c) => {
      c.fillStyle = '#2f3b47';
      c.beginPath(); c.roundRect(2.5, 2.5, 21, 21, 4.5); c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = 1.8; c.stroke();
      c.fillStyle = '#ffffff';
      c.fillRect(7.2, 7.5, 7.6, 11.2);
      c.fillStyle = '#2f3b47';
      c.fillRect(8.6, 9.2, 4.8, 3.8);
      c.strokeStyle = '#ffffff'; c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(14.8, 10.5); c.lineTo(18.0, 10.5); c.lineTo(18.0, 17.2); c.stroke();
    });

    // Bolnica / apoteka (hospital / pharmacy): white square with red cross
    addHiRes('at-poi-bolnica', 26, 26, (c) => {
      c.fillStyle = '#ffffff';
      c.beginPath(); c.roundRect(2.5, 2.5, 21, 21, 4.5); c.fill();
      c.strokeStyle = '#c62828'; c.lineWidth = 2.0; c.stroke();
      c.fillStyle = '#c62828';
      c.fillRect(10.8, 6.2, 4.4, 13.6);
      c.fillRect(6.2, 10.8, 13.6, 4.4);
    });

    // Smještaj (hotel / guest_house / chalet): blue concentric bullseye dot
    addHiRes('at-poi-smjestaj', 24, 24, (c) => bullseye(c, '#2272c3'));

    // Znamenitost / atrakcija (castle / ruins / monument / attraction / cave): warm brown bullseye dot
    addHiRes('at-poi-znamenitost', 24, 24, (c) => bullseye(c, '#6e4728'));

    // Restoran / kafić (restaurant / cafe): warm orange bullseye dot
    addHiRes('at-poi-restoran', 24, 24, (c) => bullseye(c, '#d96b1f'));

    // Market / trgovina (supermarket / grocery): teal-green bullseye dot
    addHiRes('at-poi-market', 24, 24, (c) => bullseye(c, '#2a7d5c'));

    // Generic POI dot
    addHiRes('at-poi-generic', 18, 18, (c) => {
      c.beginPath(); c.arc(9, 9, 5.2, 0, Math.PI * 2);
      c.fillStyle = '#ffffff'; c.fill();
      c.lineWidth = 2.2; c.strokeStyle = '#475569'; c.stroke();
    });
  }

  // ==================== LAYER & OVERLAY CLASSES ====================
  let _nextOvId = 1;

  class BaseLayerHandle {
    constructor(baseId, opts = {}) {
      this._isBaseLayer = true;
      this._baseId = baseId;
      this.options = Object.assign({}, opts);
      this._map = null;
    }
    addTo(map) { map.addLayer(this); return this; }
    remove() { if (this._map) this._map.removeLayer(this); return this; }
    bringToFront() { return this; }
    redraw() {
      if (this._map && this._map._ml && this._baseId === 'alptopo') {
        try { this._map._ml.triggerRepaint(); } catch (e) {}
      }
      return this;
    }
  }

  class GeoOverlay {
    constructor(kind, geom, opts = {}) {
      this._isGeoOverlay = true;
      this._ovId = _nextOvId++;
      this._kind = kind; // 'polyline' | 'polygon' | 'circle' | 'circleMarker'
      this._geom = geom;
      this.options = Object.assign({}, opts);
      this._handlers = {};
      this._map = null;
      this._group = null;
    }
    on(ev, fn) {
      if (!this._handlers[ev]) this._handlers[ev] = [];
      this._handlers[ev].push(fn);
      return this;
    }
    off(ev, fn) {
      if (!this._handlers[ev]) return this;
      if (!fn) delete this._handlers[ev];
      else this._handlers[ev] = this._handlers[ev].filter(f => f !== fn);
      return this;
    }
    _fire(ev, payload) {
      const list = this._handlers[ev];
      if (!list) return;
      for (let i = 0; i < list.length; i++) list[i].call(this, payload);
    }
    bindPopup(html) {
      this._popupHtml = html;
      return this;
    }
    bindTooltip(html, opts = {}) {
      this._tooltipHtml = html;
      this._tooltipOpts = opts || {};
      if (this._tooltipMarker) { this._tooltipMarker.remove(); this._tooltipMarker = null; }
      if (opts && opts.permanent && this._map && this._geom && !Array.isArray(this._geom)) {
        this._attachTooltip(this._map);
      }
      return this;
    }
    _attachTooltip(map) {
      if (!this._tooltipHtml || !this._tooltipOpts || !this._tooltipOpts.permanent) return;
      if (this._tooltipMarker) this._tooltipMarker.remove();
      const rawLl = Array.isArray(this._geom) ? this._geom[0] : this._geom;
      const ll = parseSafeLatLng(rawLl);
      if (!ll) return;
      const el = document.createElement('div');
      el.className = 'ml-bridge-tooltip ' + (this._tooltipOpts.className || '');
      el.style.pointerEvents = 'none';
      el.innerHTML = this._tooltipHtml;
      const off = Array.isArray(this._tooltipOpts.offset) ? this._tooltipOpts.offset : [0, -12];
      this._tooltipMarker = new ml.Marker({ element: el, anchor: 'center', offset: off })
        .setLngLat([ll.lng, ll.lat]).addTo(map._ml);
    }
    _detachTooltip() {
      if (this._tooltipMarker) { this._tooltipMarker.remove(); this._tooltipMarker = null; }
    }
    addTo(target) {
      if (target && typeof target.addLayer === 'function') target.addLayer(this);
      return this;
    }
    remove() {
      if (this._group) this._group.removeLayer(this);
      else if (this._map) this._map.removeLayer(this);
      return this;
    }
    setStyle(st) {
      Object.assign(this.options, st || {});
      this._dirty();
      return this;
    }
    bringToFront() {
      this._zOrder = Date.now();
      this._dirty();
      return this;
    }
    bringToBack() {
      this._zOrder = -1;
      this._dirty();
      return this;
    }
    setLatLng(ll) {
      this._geom = toLatLng(ll);
      this._dirty();
      return this;
    }
    getLatLng() {
      return this._geom instanceof LatLng ? this._geom.clone() : toLatLng(this._geom);
    }
    setRadius(r) {
      this.options.radius = Number(r) || 0;
      this._dirty();
      return this;
    }
    setLatLngs(pts) {
      this._geom = (pts || []).map(p => toLatLng(p));
      this._dirty();
      return this;
    }
    addLatLng(ll) {
      if (!Array.isArray(this._geom)) this._geom = [];
      this._geom.push(toLatLng(ll));
      this._dirty();
      return this;
    }
    getLatLngs() {
      return Array.isArray(this._geom) ? this._geom.slice() : [];
    }
    getBounds() {
      const b = new LatLngBounds();
      if (Array.isArray(this._geom)) {
        for (let i = 0; i < this._geom.length; i++) b.extend(this._geom[i]);
      } else if (this._geom && this._kind === 'circle' && this.options.radius > 0) {
        const dLat = this.options.radius / 111320;
        const cosL = Math.max(0.01, Math.cos(this._geom.lat * Math.PI / 180));
        const dLng = this.options.radius / (111320 * cosL);
        b.extend(new LatLng(this._geom.lat - dLat, this._geom.lng - dLng));
        b.extend(new LatLng(this._geom.lat + dLat, this._geom.lng + dLng));
      } else if (this._geom) {
        b.extend(this._geom);
      }
      return b;
    }
    _dirty() {
      const m = this._map || (this._group && this._group._map);
      if (m) m._scheduleOverlaySync();
    }
    toFeature() {
      const o = this.options;
      const fillOp = o.fill === false
        ? 0
        : (o.fillOpacity != null ? Number(o.fillOpacity) : (this._kind === 'circleMarker' ? 1 : 0.2));
      const props = {
        ovId: this._ovId,
        color: o.color || '#3388ff',
        fillColor: o.fillColor || o.color || '#3388ff',
        weight: o.weight != null ? Number(o.weight) : 3,
        opacity: o.opacity != null ? Number(o.opacity) : 0.95,
        fillOpacity: Number.isFinite(fillOp) ? fillOp : 0,
        radius: o.radius != null ? Number(o.radius) : 6,
        dashed: !!(o.dashArray && String(o.dashArray).trim())
      };
      const isValidPt = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
      if (this._kind === 'polyline') {
        const coords = (this._geom || []).filter(isValidPt).map(p => [p.lng, p.lat]);
        if (coords.length < 2) return null;
        return { type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: coords } };
      }
      if (this._kind === 'polygon') {
        const coords = (this._geom || []).filter(isValidPt).map(p => [p.lng, p.lat]);
        if (coords.length < 3) return null;
        const ring = coords.slice();
        if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push(ring[0]);
        return { type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [ring] } };
      }
      if (this._kind === 'circle') {
        if (!isValidPt(this._geom)) return null;
        const ring = circleToPolygonRing(this._geom, o.radius || 0);
        return { type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [ring] } };
      }
      if (this._kind === 'circleMarker') {
        if (!isValidPt(this._geom)) return null;
        return { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [this._geom.lng, this._geom.lat] } };
      }
      return null;
    }
  }

  class DomMarker {
    constructor(latlng, opts = {}) {
      this._isDomMarker = true;
      this._latlng = toLatLng(latlng);
      this.options = Object.assign({}, opts);
      this._handlers = {};
      this._map = null;
      this._group = null;
      this._mlMarker = null;
      this._pitchAlignment = opts.pitchAlignment || 'viewport';
      this._rotationAlignment = opts.rotationAlignment || 'viewport';
      this._rotation = Number.isFinite(Number(opts.rotation)) ? Number(opts.rotation) : 0;
      this._el = this._buildElement();
    }
    _isUserLocationMarker() {
      return !!(this.options && (this.options.isUserLocation || Number(this.options.zIndexOffset) >= 900));
    }
    _resolveZIndex() {
      if (global.HikeMath && typeof global.HikeMath.calcBridgeMarkerZIndex === 'function') {
        return global.HikeMath.calcBridgeMarkerZIndex({
          zIndexOffset: this.options.zIndexOffset,
          isUserLocation: !!this.options.isUserLocation,
          isTooltip: !!this.options._isTooltip
        });
      }
      if (this.options._isTooltip) return 30;
      if (this._isUserLocationMarker()) return 10;
      return Number(this.options.zIndexOffset) > 0 ? 8 : 5;
    }
    _buildElement() {
      const wrap = document.createElement('div');
      wrap.className = this._isUserLocationMarker() ? 'ml-bridge-marker user-loc-marker' : 'ml-bridge-marker';
      wrap.style.pointerEvents = this.options.interactive === false ? 'none' : 'auto';
      wrap.style.zIndex = String(this._resolveZIndex());
      this._applyIconToEl(wrap, this.options.icon);
      wrap.addEventListener('click', (e) => {
        if (this._handlers.click && this._handlers.click.length) {
          e.stopPropagation();
          const payload = { latlng: this._latlng.clone(), originalEvent: e, target: this };
          for (let i = 0; i < this._handlers.click.length; i++) {
            this._handlers.click[i].call(this, payload);
          }
        }
      });
      return wrap;
    }
    _applyIconToEl(wrap, icon) {
      wrap.innerHTML = '';
      if (icon && icon._isDivIcon) {
        const o = icon.options || {};
        if (o.className) {
          for (const cls of String(o.className).split(/\s+/).filter(Boolean)) wrap.classList.add(cls);
        }
        if (Array.isArray(o.iconSize)) {
          const w = Number(o.iconSize[0]) || 0;
          const h = Number(o.iconSize[1]) || 0;
          wrap.style.width = w + 'px';
          wrap.style.height = h + 'px';
          if (w > 0 && h > 0) {
            wrap.style.minWidth = w + 'px';
            wrap.style.minHeight = h + 'px';
            wrap.style.flexShrink = '0';
            if (w === h) wrap.style.aspectRatio = '1 / 1';
          }
        }
        wrap.innerHTML = o.html || '';
      } else if (this.options._isTooltip) {
        wrap.className = 'ml-bridge-tooltip ' + (this.options.className || '');
        wrap.style.pointerEvents = 'none';
        wrap.style.zIndex = '30';
        wrap.innerHTML = this._content || '';
      } else {
        wrap.style.width = '18px';
        wrap.style.height = '18px';
        wrap.style.minWidth = '18px';
        wrap.style.minHeight = '18px';
        wrap.style.aspectRatio = '1 / 1';
        wrap.innerHTML = '<div style="width:14px;height:14px;border-radius:50%;background:#ea580c;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);box-sizing:border-box;aspect-ratio:1/1"></div>';
      }
    }
    _computeOffset() {
      const icon = this.options.icon;
      if (icon && icon._isDivIcon && icon.options && Array.isArray(icon.options.iconSize) && Array.isArray(icon.options.iconAnchor)) {
        const w = icon.options.iconSize[0], h = icon.options.iconSize[1];
        const ax = icon.options.iconAnchor[0], ay = icon.options.iconAnchor[1];
        return [w / 2 - ax, h / 2 - ay];
      }
      return [0, 0];
    }
    _attachToMap(map) {
      this._map = map;
      if (this._mlMarker) this._mlMarker.remove();
      const safeLl = parseSafeLatLng(this._latlng);
      if (!safeLl) return;
      this._latlng = safeLl;
      this._mlMarker = new ml.Marker({
        element: this._el,
        anchor: 'center',
        offset: this._computeOffset(),
        pitchAlignment: this._pitchAlignment || 'viewport',
        rotationAlignment: this._rotationAlignment || 'viewport',
        rotation: Number.isFinite(this._rotation) ? this._rotation : 0,
        opacity: '1',
        opacityWhenCovered: '1'
      }).setLngLat([safeLl.lng, safeLl.lat]).addTo(map._ml);
      this._syncTooltip();
    }
    _detachFromMap() {
      if (this._mlMarker) { this._mlMarker.remove(); this._mlMarker = null; }
      if (this._tooltipMarker) { this._tooltipMarker.remove(); this._tooltipMarker = null; }
      this._map = null;
    }
    _syncTooltip() {
      if (this._tooltipMarker) { this._tooltipMarker.remove(); this._tooltipMarker = null; }
      if (!this._map || !this._tooltipHtml || !this._tooltipOpts || !this._tooltipOpts.permanent) return;
      const safeLl = parseSafeLatLng(this._latlng);
      if (!safeLl) return;
      const el = document.createElement('div');
      el.className = 'ml-bridge-tooltip ' + (this._tooltipOpts.className || '');
      el.style.pointerEvents = 'none';
      el.style.zIndex = '30';
      el.innerHTML = this._tooltipHtml;
      const off = Array.isArray(this._tooltipOpts.offset) ? this._tooltipOpts.offset : [0, -16];
      this._tooltipMarker = new ml.Marker({
        element: el,
        anchor: 'center',
        offset: off,
        pitchAlignment: 'viewport',
        rotationAlignment: 'viewport',
        opacity: '1',
        opacityWhenCovered: '1'
      }).setLngLat([safeLl.lng, safeLl.lat]).addTo(this._map._ml);
    }
    addTo(target) {
      if (target && typeof target.addLayer === 'function') target.addLayer(this);
      return this;
    }
    remove() {
      if (this._group) this._group.removeLayer(this);
      else if (this._map) this._map.removeLayer(this);
      return this;
    }
    setLatLng(ll) {
      const safeLl = parseSafeLatLng(ll);
      if (!safeLl) return this;
      this._latlng = safeLl;
      if (this._mlMarker) {
        this._mlMarker.setLngLat([safeLl.lng, safeLl.lat]);
        if (this._tooltipMarker) this._tooltipMarker.setLngLat([safeLl.lng, safeLl.lat]);
      } else if (this._map && !this._mlMarker) {
        this._attachToMap(this._map);
      }
      return this;
    }
    getLatLng() { return this._latlng.clone(); }
    setAlignment(opts = {}) {
      const o = opts || {};
      if (o.pitchAlignment === 'map' || o.pitchAlignment === 'viewport' || o.pitchAlignment === 'auto') {
        this._pitchAlignment = o.pitchAlignment;
        if (this._mlMarker && typeof this._mlMarker.setPitchAlignment === 'function') {
          this._mlMarker.setPitchAlignment(this._pitchAlignment);
        }
      }
      if (o.rotationAlignment === 'map' || o.rotationAlignment === 'viewport' || o.rotationAlignment === 'auto') {
        this._rotationAlignment = o.rotationAlignment;
        if (this._mlMarker && typeof this._mlMarker.setRotationAlignment === 'function') {
          this._mlMarker.setRotationAlignment(this._rotationAlignment);
        }
      }
      if (o.rotation != null && Number.isFinite(Number(o.rotation))) {
        this.setRotation(Number(o.rotation));
      }
      return this;
    }
    setRotation(deg) {
      const n = Number.isFinite(Number(deg)) ? (((Number(deg) % 360) + 360) % 360) : 0;
      this._rotation = n;
      if (this._mlMarker && typeof this._mlMarker.setRotation === 'function') {
        this._mlMarker.setRotation(n);
      }
      return this;
    }
    getAlignment() {
      return {
        pitchAlignment: this._mlMarker && typeof this._mlMarker.getPitchAlignment === 'function'
          ? this._mlMarker.getPitchAlignment()
          : this._pitchAlignment,
        rotationAlignment: this._mlMarker && typeof this._mlMarker.getRotationAlignment === 'function'
          ? this._mlMarker.getRotationAlignment()
          : this._rotationAlignment,
        rotation: this._mlMarker && typeof this._mlMarker.getRotation === 'function'
          ? this._mlMarker.getRotation()
          : this._rotation
      };
    }
    setIcon(icon) {
      this.options.icon = icon;
      this._el.className = this._isUserLocationMarker() ? 'ml-bridge-marker user-loc-marker' : 'ml-bridge-marker';
      this._el.style.zIndex = String(this._resolveZIndex());
      this._applyIconToEl(this._el, icon);
      if (this._mlMarker) this._mlMarker.setOffset(this._computeOffset());
      return this;
    }
    setContent(html) {
      this._content = html;
      this._el.innerHTML = html || '';
      return this;
    }
    setZIndexOffset(z) {
      this.options.zIndexOffset = z;
      this._el.style.zIndex = String(100 + Number(z || 0));
      return this;
    }
    getElement() { return this._el; }
    get _icon() { return this._el; }
    on(ev, fn) {
      if (!this._handlers[ev]) this._handlers[ev] = [];
      this._handlers[ev].push(fn);
      return this;
    }
    off(ev, fn) {
      if (!this._handlers[ev]) return this;
      if (!fn) delete this._handlers[ev];
      else this._handlers[ev] = this._handlers[ev].filter(f => f !== fn);
      return this;
    }
    bindPopup(html) {
      this._popupHtml = html;
      return this;
    }
    bindTooltip(html, opts = {}) {
      this._tooltipHtml = html;
      this._tooltipOpts = opts || {};
      this._syncTooltip();
      return this;
    }
  }

  class LayerGroup {
    constructor(layers) {
      this._isLayerGroup = true;
      this._layers = new Set();
      this._map = null;
      if (Array.isArray(layers)) {
        for (let i = 0; i < layers.length; i++) this.addLayer(layers[i]);
      }
    }
    addLayer(layer) {
      if (!layer || this._layers.has(layer)) return this;
      this._layers.add(layer);
      layer._group = this;
      if (this._map) this._map._mountChildLayer(layer);
      return this;
    }
    removeLayer(layer) {
      if (!layer || !this._layers.has(layer)) return this;
      this._layers.delete(layer);
      layer._group = null;
      if (this._map) this._map._unmountChildLayer(layer);
      return this;
    }
    clearLayers() {
      const items = Array.from(this._layers);
      for (let i = 0; i < items.length; i++) this.removeLayer(items[i]);
      return this;
    }
    getLayers() { return Array.from(this._layers); }
    hasLayer(l) { return this._layers.has(l); }
    eachLayer(fn, ctx) {
      for (const l of this._layers) fn.call(ctx || this, l);
      return this;
    }
    addTo(map) { map.addLayer(this); return this; }
    remove() { if (this._map) this._map.removeLayer(this); return this; }
  }

  // ==================== MAPLIBRE MAP WRAPPER ====================
  const LAYER_GROUPS = {
    topo: ['base-topo-layer'],
    street: ['base-street-layer'],
    sat: ['base-sat-layer'],
    vec: [
      'vec-bg', 'vec-landcover-wood', 'vec-landcover-grass', 'vec-landuse-res',
      'vec-water', 'vec-waterway', 'vec-roads-minor', 'vec-roads-major', 'vec-places'
    ],
    alptopo: [
      'at-bg', 'at-landcover-grass', 'at-landcover-farmland', 'at-landcover-rock',
      'at-landcover-ice', 'at-forest', 'at-landuse-residential',
      'at-park-fill', 'at-park-outline', 'at-hillshade', 'at-contour-minor',
      'at-contour-index', 'at-landcover-wetland', 'at-landcover-wetland-outline',
      'at-landuse-water-basin', 'at-water-fill', 'at-water-outline', 'at-waterway-stream',
      'at-waterway-river', 'at-buildings', 'at-boundary-country',
      'at-trail-detail-casing', 'at-trail-casing', 'at-trail-detail-highlight', 'at-trail-highlight',
      'at-trail-detail-center-low', 'at-trail-detail-dash', 'at-trail-dash',
      'at-track-detail-casing', 'at-track-casing', 'at-track-detail-fill', 'at-track-fill',
      'at-road-minor-detail-casing', 'at-road-minor-casing',
      'at-road-minor-detail-fill', 'at-road-minor-fill',
      'at-road-tertiary-detail-casing', 'at-road-tertiary-casing',
      'at-road-tertiary-detail-fill', 'at-road-tertiary-fill',
      'at-road-secondary-casing', 'at-road-secondary-fill',
      'at-road-primary-casing', 'at-road-primary-fill', 'at-rail-casing', 'at-rail-dash',
      'at-contour-labels', 'at-road-seg-dist', 'at-waterway-river-label', 'at-waterway-stream-label',
      'at-atlas-sea', 'at-atlas-mountain', 'at-water-label', 'at-atlas-lake-large', 'at-atlas-lake-small',
      'at-place-locality',
      'at-poi-detail-minor', 'at-poi-minor', 'at-poi-detail-major', 'at-poi-major',
      'at-place-hamlet', 'at-peak-tier3', 'at-peak-tier2', 'at-peak-tier1',
      'at-place-village', 'at-place-town-all', 'at-place-town-major', 'at-place-city',
      'at-place-country'
    ],
    trails: ['overlay-trails-layer']
  };

  class MapLibreAdapter {
    constructor(containerId, opts = {}) {
      ensureMapLibreProtocols();
      this._container = typeof containerId === 'string' ? document.getElementById(containerId) : containerId;
      this._handlers = {};
      this._layers = new Set();
      this._geoOverlays = new Set();
      this._domMarkers = new Set();
      this._radiusGeoJson = { type: 'FeatureCollection', features: [] };
      this._styleReady = false;
      this._ovRaf = 0;
      this._activeBase = 'alptopo';
      this._trailsVisible = false;
      this._zoomAnimTarget = null;
      this._zoomAnimUntil = 0;
      this._followEaseUntil = 0;
      this._pendingBearing = null;
      this._followPaddingTop = 0;
      this._terrain3dActive = false;
      this._terrainTransitionUntil = 0;
      this._pitchDragging = false;
      this._mlPitching = false;
      this._mlRotating = false;
      this._detailTimer = 0;
      this._detailSeq = 0;
      this._detailAbort = null;
      this._detailActiveKey = '';
      this._distTimer = 0;
      this._distSeq = 0;
      this._distAbort = null;
      this._distActiveKey = '';
      this._atlasTimer = 0;
      this._atlasSeq = 0;
      this._atlasAbort = null;
      this._atlasActiveKey = '';

      if (Array.isArray(opts.layers)) {
        for (let i = 0; i < opts.layers.length; i++) {
          const l = opts.layers[i];
          if (l && l._isBaseLayer) {
            if (l._baseId === 'trails') this._trailsVisible = true;
            else this._activeBase = l._baseId;
            this._layers.add(l);
            l._map = this;
          }
        }
      }

      const contourUrl = (_demSource && typeof _demSource.contourProtocolUrl === 'function')
        ? _demSource.contourProtocolUrl({
            thresholds: {
              10: [100, 100],
              11: [100, 100],
              12: [20, 100],
              13: [20, 100]
            },
            contourLayer: 'contours',
            elevationKey: 'ele',
            levelKey: 'level',
            buffer: 1,
            overzoom: 1,
            subsampleBelow: 100
          })
        : 'alptopo-contour://{z}/{x}/{y}';

      const demUrl = (_demSource && _demSource.sharedDemProtocolUrl)
        ? _demSource.sharedDemProtocolUrl
        : 'alptopo-terrain-dem://{z}/{x}/{y}';

      const styleSpec = global.HikeMath.buildAlpTopoMapLibreStyle({
        vecTilesUrl: 'alptopo-vec://{z}/{x}/{y}',
        demTilesUrl: demUrl,
        terrainDemTilesUrl: demUrl,
        contourTilesUrl: contourUrl,
        glyphsUrl: 'alptopo-glyph://{fontstack}/{range}.pbf',
        activeBase: this._activeBase,
        trailsOn: this._trailsVisible
      });

      this._ml = new ml.Map({
        container: this._container,
        style: styleSpec,
        center: [17.9, 44.2],
        zoom: 7,
        minZoom: 1,
        maxZoom: 18,
        maxPitch: 70,
        antialias: true,
        fadeDuration: 0,
        attributionControl: false,
        dragRotate: true,
        pitchWithRotate: true,
        touchPitch: true,
        canvasContextAttributes: { preserveDrawingBuffer: true }
      });

      const wrapHandler = (h) => ({
        enable: () => { try { if (h && h.enable) h.enable(); } catch (e) {} },
        disable: () => { try { if (h && h.disable) h.disable(); } catch (e) {} },
        enabled: () => { try { return !!(h && h.isEnabled && h.isEnabled()); } catch (e) { return false; } }
      });
      this.dragging = wrapHandler(this._ml.dragPan);
      this.dragRotate = wrapHandler(this._ml.dragRotate);
      this.touchZoom = wrapHandler(this._ml.touchZoomRotate);
      this.doubleClickZoom = wrapHandler(this._ml.doubleClickZoom);
      this.scrollWheelZoom = wrapHandler(this._ml.scrollZoom);
      this.boxZoom = wrapHandler(this._ml.boxZoom);

      this._syncBodyClass();

      this._ml.on('styleimagemissing', (e) => {
        if (!e || !e.id) return;
        registerAlpTopoSprites(this._ml);
        if (!this._ml.hasImage(e.id)) {
          try {
            this._ml.addImage(e.id, makeCanvasIcon(12, 12, () => {}), { pixelRatio: 2 });
          } catch (err) {}
        }
      });

      this._ml.on('style.load', () => {
        this._styleReady = true;
        registerAlpTopoSprites(this._ml);
        this._applyLayerVisibilities();
        this._flushOverlays();
        this._flushRadius();
        this._scheduleDetailSync();
        this._scheduleAtlasSync();
        if ((this._terrain3dActive || this._ml.getPitch() > 10) && this._ml.getSource('terrain-dem')) {
          try {
            this._ml.setTerrain({ source: 'terrain-dem', exaggeration: 1.3 });
          } catch (err) {}
          if (typeof global.gTerrain3dRedrawTheme === 'function') {
            try { global.gTerrain3dRedrawTheme(); } catch (err) {}
          }
        }
        this._fire('load', {});
      });

      this._ml.on('load', () => {
        if (!this._styleReady) {
          this._styleReady = true;
          registerAlpTopoSprites(this._ml);
        }
        this._applyLayerVisibilities();
        this._flushOverlays();
        this._flushRadius();
        this._scheduleAtlasSync();
      });

      this._ml.on('move', (e) => this._fire('move', e));
      this._ml.on('movestart', (e) => this._fire('movestart', e));
      this._ml.on('moveend', (e) => {
        if (!this.isTerrainTransitioning()) {
          this._scheduleDetailSync();
          this._scheduleSegDistSync();
          this._scheduleAtlasSync();
        }
        this._fire('moveend', e);
      });
      this._ml.on('pitchstart', (e) => {
        this._mlPitching = true;
        this._fire('pitchstart', e);
      });
      this._ml.on('pitch', (e) => this._fire('pitch', e));
      this._ml.on('pitchend', (e) => {
        this._mlPitching = false;
        if (this._pendingBearing != null && !this._pitchDragging && !this._mlRotating) {
          const pb = this._pendingBearing;
          this._pendingBearing = null;
          try { this._ml.setBearing(pb); } catch (err) {}
        }
        if (!this._pitchDragging && !this._mlRotating) {
          this._scheduleDetailSync();
          this._scheduleSegDistSync();
          this._scheduleAtlasSync();
        }
        this._fire('pitchend', e);
      });
      this._ml.on('rotatestart', (e) => {
        this._mlRotating = true;
        if (e && e.originalEvent) {
          this._pendingBearing = null;
          if (typeof global.gReleaseCompassBearingLock === 'function') {
            try { global.gReleaseCompassBearingLock(); } catch (err) {}
          }
        }
        this._fire('rotatestart', e);
      });
      this._ml.on('rotate', (e) => this._fire('rotate', e));
      this._ml.on('rotateend', (e) => {
        this._mlRotating = false;
        if (!this._pitchDragging && !this._mlPitching) {
          this._scheduleDetailSync();
          this._scheduleSegDistSync();
          this._scheduleAtlasSync();
        }
        this._fire('rotateend', e);
      });
      this._ml.on('zoom', (e) => this._fire('zoom', e));
      this._ml.on('zoomstart', (e) => this._fire('zoomstart', e));
      this._ml.on('zoomend', (e) => {
        this._zoomAnimTarget = null;
        this._zoomAnimUntil = 0;
        if (this._pendingBearing != null) {
          const pb = this._pendingBearing;
          this._pendingBearing = null;
          try { this._ml.setBearing(pb); } catch (err) {}
        }
        this._fire('zoomend', e);
      });
      this._ml.on('dragstart', (e) => this._fire('dragstart', e));
      this._ml.on('dragend', (e) => this._fire('dragend', e));
      this._ml.on('resize', (e) => this._fire('resize', e));

      this._ml.on('click', (e) => {
        const ll = new LatLng(e.lngLat.lat, e.lngLat.lng);
        const cp = new Point(e.point.x, e.point.y);
        const payload = { latlng: ll, containerPoint: cp, originalEvent: e.originalEvent };

        // Check if user clicked a clickable GeoJSON overlay (e.g. route alternative or track)
        try {
          if (this._styleReady && this._ml.getLayer('hike-ov-line-solid')) {
            const box = [[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]];
            const hits = this._ml.queryRenderedFeatures(box, {
              layers: ['hike-ov-circle', 'hike-ov-line-solid', 'hike-ov-line-dashed', 'hike-ov-fill']
            });
            if (hits && hits.length) {
              for (let i = 0; i < hits.length; i++) {
                const ovId = hits[i].properties && hits[i].properties.ovId;
                for (const ov of this._geoOverlays) {
                  if (ov._ovId === ovId && ov._handlers.click && ov._handlers.click.length) {
                    ov._fire('click', payload);
                    return;
                  }
                }
              }
            }
          }
        } catch (err) {}

        this._fire('click', payload);
      });
    }

    _syncBodyClass() {
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('alptopo-on', this._activeBase === 'alptopo');
      }
    }

    _applyLayerVisibilities() {
      if (!this._styleReady || !this._ml) return;
      const bases = ['topo', 'street', 'sat', 'vec', 'alptopo'];
      for (let i = 0; i < bases.length; i++) {
        const b = bases[i];
        const v = b === this._activeBase ? 'visible' : 'none';
        const ids = LAYER_GROUPS[b];
        for (let j = 0; j < ids.length; j++) {
          try {
            if (this._ml.getLayer(ids[j])) {
              this._ml.setLayoutProperty(ids[j], 'visibility', v);
            }
          } catch (err) {}
        }
      }
      try {
        if (this._ml.getLayer('overlay-trails-layer')) {
          this._ml.setLayoutProperty('overlay-trails-layer', 'visibility', this._trailsVisible ? 'visible' : 'none');
        }
      } catch (err) {}
      try {
        if (this._ml.getLayer('app-bg')) {
          const bg = this._activeBase === 'alptopo' ? '#f3efdc' : (this._activeBase === 'vec' ? '#eef1e9' : '#e2e6ea');
          this._ml.setPaintProperty('app-bg', 'background-color', bg);
        }
      } catch (err) {}
      try {
        if (typeof this._ml.triggerRepaint === 'function') this._ml.triggerRepaint();
      } catch (err) {}
      this._scheduleDetailSync();
      this._scheduleSegDistSync();
      this._scheduleAtlasSync();
    }

    _scheduleDetailSync() {
      if (!this._styleReady || !this._ml) return;
      if (this._detailTimer) clearTimeout(this._detailTimer);
      this._detailTimer = setTimeout(() => {
        this._detailTimer = 0;
        if (this.isTerrainTransitioning()) return;
        this._syncAlpTopoDetail();
      }, 90);
    }

    async _syncAlpTopoDetail() {
      if (!this._styleReady || !this._ml) return;
      const trailSrc = this._ml.getSource('alptopo-detail-trails');
      const roadSrc = this._ml.getSource('alptopo-detail-roads');
      const poiSrc = this._ml.getSource('alptopo-detail-pois');
      if (!trailSrc || !poiSrc) return;

      const zMl = this._ml.getZoom();
      if (!Number.isFinite(zMl) || this._activeBase !== 'alptopo' || zMl < 10 || zMl >= 14) {
        if (this._detailAbort) { try { this._detailAbort.abort(); } catch (e) {} this._detailAbort = null; }
        if (this._detailActiveKey) {
          this._detailActiveKey = '';
          const emptyFc = { type: 'FeatureCollection', features: [] };
          try {
            trailSrc.setData(emptyFc);
            if (roadSrc) roadSrc.setData(emptyFc);
            poiSrc.setData(emptyFc);
          } catch (err) {}
        }
        return;
      }

      const b = this._ml.getBounds();
      const center = this._ml.getCenter();
      if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) return;
      const pitch = typeof this._ml.getPitch === 'function' ? this._ml.getPitch() : 0;
      const sLat = Math.max(-85, Math.min(85, b.getSouth()));
      const nLat = Math.max(-85, Math.min(85, b.getNorth()));
      const wLng = Math.max(-180, Math.min(180, b.getWest()));
      const eLng = Math.max(-180, Math.min(180, b.getEast()));
      if (!Number.isFinite(sLat) || !Number.isFinite(nLat) || !Number.isFinite(wLng) || !Number.isFinite(eLng)) return;

      const rangeForZ = (tz) => {
        const n = Math.pow(2, tz);
        const lngToX = (lg) => Math.max(0, Math.min(n - 1, Math.floor(((lg + 180) / 360) * n)));
        const latToY = (lt) => {
          const r = lt * Math.PI / 180;
          return Math.max(0, Math.min(n - 1, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)));
        };
        const cx = lngToX(center.lng);
        const cy = latToY(center.lat);
        // In 3D (pitch > 10°), getBounds() stretches far toward the horizon and shifts on every bearing change.
        // Anchor the tile window strictly around camera center (cx, cy) so 3D rotation never rebuilds or drops foreground trails!
        if (pitch > 10) {
          const half = tz === 14 ? 3 : 3;
          const x0 = Math.max(0, cx - half), x1 = Math.min(n - 1, cx + half);
          const y0 = Math.max(0, cy - half), y1 = Math.min(n - 1, cy + half);
          return { z: tz, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1), cx, cy };
        }
        const x0 = lngToX(wLng), x1 = lngToX(eLng);
        const y0 = latToY(nLat), y1 = latToY(sLat);
        return { z: tz, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1), cx, cy };
      };

      // Use full Z14 tiles whenever zoom >= 11.75 (1 km / 500 m scales) or viewport <= 36 Z14 tiles;
      // use lightweight Z13 tiles at Z10..11.75 so wide views and 3D horizons stay instantaneous on mobile.
      let rng = rangeForZ(14);
      if (zMl < 11.75 && (rng.count > 36 || pitch > 10)) {
        rng = rangeForZ(13);
      }
      if (rng.count > 64) {
        const n = Math.pow(2, rng.z);
        const x0 = Math.max(0, rng.cx - 3), x1 = Math.min(n - 1, rng.cx + 3);
        const y0 = Math.max(0, rng.cy - 3), y1 = Math.min(n - 1, rng.cy + 3);
        rng = { z: rng.z, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1), cx: rng.cx, cy: rng.cy };
      }

      const wantRoads = zMl >= 10;
      const wantPois = zMl >= 11.75 && rng.z === 14;
      const viewKey = rng.z + ':' + rng.x0 + ',' + rng.y0 + ',' + rng.x1 + ',' + rng.y1 + ':' + (wantPois ? 'p' : '') + (wantRoads ? 'r' : 't');
      if (viewKey === this._detailActiveKey) return;

      if (this._detailAbort) { try { this._detailAbort.abort(); } catch (e) {} }
      const ac = new AbortController();
      this._detailAbort = ac;
      const seq = ++this._detailSeq;

      const coords = [];
      for (let x = rng.x0; x <= rng.x1; x++) {
        for (let y = rng.y0; y <= rng.y1; y++) {
          coords.push([x, y]);
        }
      }

      const trails = [];
      const roads = [];
      const pois = [];
      let cursor = 0;
      const workers = [];
      const concurrency = Math.min(6, coords.length);
      for (let w = 0; w < concurrency; w++) {
        workers.push((async () => {
          while (cursor < coords.length) {
            if (seq !== this._detailSeq) return;
            const [tx, ty] = coords[cursor++];
            const res = await loadDetailTileFeatures(rng.z, tx, ty, ac);
            if (seq !== this._detailSeq) return;
            for (let i = 0; i < res.trails.length; i++) trails.push(res.trails[i]);
            if (wantRoads && res.roads) {
              for (let i = 0; i < res.roads.length; i++) roads.push(res.roads[i]);
            }
            if (wantPois) {
              for (let i = 0; i < res.pois.length; i++) pois.push(res.pois[i]);
            }
          }
        })());
      }
      await Promise.all(workers);
      if (seq !== this._detailSeq || this.isTerrainTransitioning()) return;
      this._detailActiveKey = viewKey;
      trailSrc.setData({ type: 'FeatureCollection', features: trails });
      if (roadSrc) roadSrc.setData({ type: 'FeatureCollection', features: roads });
      poiSrc.setData({ type: 'FeatureCollection', features: pois });
    }

    _scheduleSegDistSync() {
      if (!this._styleReady || !this._ml) return;
      if (this._distTimer) clearTimeout(this._distTimer);
      this._distTimer = setTimeout(() => {
        this._distTimer = 0;
        if (this.isTerrainTransitioning()) return;
        this._syncSegDistances();
      }, 160);
    }

    async _syncSegDistances() {
      if (!this._styleReady || !this._ml) return;
      const distSrc = this._ml.getSource('alptopo-seg-distances');
      if (!distSrc) return;

      const zMl = this._ml.getZoom();
      if (
        !Number.isFinite(zMl) ||
        this._activeBase !== 'alptopo' ||
        zMl < 13 ||
        !global.HikeMath ||
        typeof global.HikeMath.buildRoadSegmentDistanceLabels !== 'function'
      ) {
        if (this._distAbort) { try { this._distAbort.abort(); } catch (e) {} this._distAbort = null; }
        if (this._distActiveKey) {
          this._distActiveKey = '';
          try { distSrc.setData({ type: 'FeatureCollection', features: [] }); } catch (err) {}
        }
        return;
      }

      const center = this._ml.getCenter();
      if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) return;
      const b = this._ml.getBounds();
      const pitch = typeof this._ml.getPitch === 'function' ? this._ml.getPitch() : 0;
      const tz = 14;
      const n = Math.pow(2, tz);
      const lngToX = (lg) => Math.max(0, Math.min(n - 1, Math.floor(((lg + 180) / 360) * n)));
      const latToY = (lt) => {
        const r = Math.max(-85, Math.min(85, lt)) * Math.PI / 180;
        return Math.max(0, Math.min(n - 1, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)));
      };

      const cx = lngToX(center.lng);
      const cy = latToY(center.lat);
      let x0, x1, y0, y1;
      if (pitch > 10) {
        // Stable 5x5 Z14 tile window around camera center in 3D so rotating never recomputes
        x0 = Math.max(0, cx - 2); x1 = Math.min(n - 1, cx + 2);
        y0 = Math.max(0, cy - 2); y1 = Math.min(n - 1, cy + 2);
      } else {
        x0 = lngToX(Math.max(-180, Math.min(180, b.getWest())));
        x1 = lngToX(Math.max(-180, Math.min(180, b.getEast())));
        y0 = latToY(Math.max(-85, Math.min(85, b.getNorth())));
        y1 = latToY(Math.max(-85, Math.min(85, b.getSouth())));
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 25) {
          x0 = Math.max(0, cx - 2); x1 = Math.min(n - 1, cx + 2);
          y0 = Math.max(0, cy - 2); y1 = Math.min(n - 1, cy + 2);
        }
      }

      const zBucket = zMl < 13.75 ? '13' : '14';
      const distKey = zBucket + ':' + x0 + ',' + y0 + ',' + x1 + ',' + y1;
      if (distKey === this._distActiveKey) return;

      if (this._distAbort) { try { this._distAbort.abort(); } catch (e) {} }
      const ac = new AbortController();
      this._distAbort = ac;
      const seq = ++this._distSeq;

      const coords = [];
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          coords.push([x, y]);
        }
      }

      const allLines = [];
      let cursor = 0;
      const workers = [];
      const concurrency = Math.min(6, coords.length);
      for (let w = 0; w < concurrency; w++) {
        workers.push((async () => {
          while (cursor < coords.length) {
            if (seq !== this._distSeq) return;
            const [tx, ty] = coords[cursor++];
            const res = await loadDetailTileFeatures(tz, tx, ty, ac);
            if (seq !== this._distSeq) return;
            if (res.trails) {
              for (let i = 0; i < res.trails.length; i++) allLines.push(res.trails[i]);
            }
            if (res.roads) {
              for (let i = 0; i < res.roads.length; i++) allLines.push(res.roads[i]);
            }
          }
        })());
      }
      await Promise.all(workers);
      if (seq !== this._distSeq || this.isTerrainTransitioning()) return;

      // Tile bounds matching the loaded tile window so labels stay valid across 3D rotations
      const tileToLng = (tx) => (tx / n) * 360 - 180;
      const tileToLat = (ty) => Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * (180 / Math.PI);
      const tileBounds = {
        west: tileToLng(x0),
        east: tileToLng(x1 + 1),
        north: tileToLat(y0),
        south: tileToLat(y1 + 1)
      };

      const fc = global.HikeMath.buildRoadSegmentDistanceLabels(allLines, {
        bounds: tileBounds,
        minDistM: zMl < 13.75 ? 220 : 150,
        maxLabels: 55,
        minLabelSpacingM: zMl < 14 ? 220 : 150
      });
      this._distActiveKey = distKey;
      distSrc.setData(fc);
    }

    _scheduleAtlasSync() {
      if (!this._styleReady || !this._ml) return;
      if (this._atlasTimer) clearTimeout(this._atlasTimer);
      this._atlasTimer = setTimeout(() => {
        this._atlasTimer = 0;
        if (this.isTerrainTransitioning()) return;
        this._syncAtlasLabels();
      }, 140);
    }

    async _syncAtlasLabels() {
      if (!this._styleReady || !this._ml) return;
      const atlasSrc = this._ml.getSource('alptopo-atlas-labels');
      if (!atlasSrc) return;

      const zMl = this._ml.getZoom();
      if (
        !Number.isFinite(zMl) ||
        this._activeBase !== 'alptopo' ||
        zMl < 3.5 ||
        zMl > 14.8 ||
        !global.HikeMath ||
        typeof global.HikeMath.buildAtlasCurvedLabelsGeoJson !== 'function'
      ) {
        if (this._atlasAbort) { try { this._atlasAbort.abort(); } catch (e) {} this._atlasAbort = null; }
        if (this._atlasActiveKey) {
          this._atlasActiveKey = '';
          try { atlasSrc.setData({ type: 'FeatureCollection', features: [] }); } catch (err) {}
        }
        return;
      }

      const center = this._ml.getCenter();
      if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) return;
      const b = this._ml.getBounds();
      const pitch = typeof this._ml.getPitch === 'function' ? this._ml.getPitch() : 0;

      // Read from the same cached OpenMapTiles MVT zoom tier (capped at Z12 so close zooms stay O(1))
      const tz = Math.max(4, Math.min(12, Math.floor(zMl)));
      const n = Math.pow(2, tz);
      const lngToX = (lg) => Math.max(0, Math.min(n - 1, Math.floor(((lg + 180) / 360) * n)));
      const latToY = (lt) => {
        const r = Math.max(-85, Math.min(85, lt)) * Math.PI / 180;
        return Math.max(0, Math.min(n - 1, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)));
      };

      const cx = lngToX(center.lng);
      const cy = latToY(center.lat);
      let x0, x1, y0, y1;
      if (pitch > 10) {
        const half = tz <= 6 ? 1 : 2;
        x0 = Math.max(0, cx - half); x1 = Math.min(n - 1, cx + half);
        y0 = Math.max(0, cy - half); y1 = Math.min(n - 1, cy + half);
      } else {
        x0 = lngToX(Math.max(-180, Math.min(180, b.getWest())));
        x1 = lngToX(Math.max(-180, Math.min(180, b.getEast())));
        y0 = latToY(Math.max(-85, Math.min(85, b.getNorth())));
        y1 = latToY(Math.max(-85, Math.min(85, b.getSouth())));
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 25) {
          x0 = Math.max(0, cx - 2); x1 = Math.min(n - 1, cx + 2);
          y0 = Math.max(0, cy - 2); y1 = Math.min(n - 1, cy + 2);
        }
      }

      const zBucket = Math.round(zMl * 2);
      const atlasKey = zBucket + ':' + tz + ':' + x0 + ',' + y0 + ',' + x1 + ',' + y1;
      if (atlasKey === this._atlasActiveKey) return;

      if (this._atlasAbort) { try { this._atlasAbort.abort(); } catch (e) {} }
      const ac = new AbortController();
      this._atlasAbort = ac;
      const seq = ++this._atlasSeq;

      const coords = [];
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          coords.push([x, y]);
        }
      }

      const waterPoints = [];
      const waterLineNames = [];
      const waterPolys = [];
      const mountainRanges = [];
      let cursor = 0;
      const workers = [];
      const concurrency = Math.min(6, coords.length);
      for (let w = 0; w < concurrency; w++) {
        workers.push((async () => {
          while (cursor < coords.length) {
            if (seq !== this._atlasSeq) return;
            const [tx, ty] = coords[cursor++];
            const res = await loadAtlasTileFeatures(tz, tx, ty, ac);
            if (seq !== this._atlasSeq) return;
            for (let i = 0; i < res.waterPoints.length; i++) waterPoints.push(res.waterPoints[i]);
            for (let i = 0; i < res.waterLineNames.length; i++) waterLineNames.push(res.waterLineNames[i]);
            for (let i = 0; i < res.waterPolys.length; i++) waterPolys.push(res.waterPolys[i]);
            if (Array.isArray(res.mountainRanges)) {
              for (let i = 0; i < res.mountainRanges.length; i++) mountainRanges.push(res.mountainRanges[i]);
            }
          }
        })());
      }
      await Promise.all(workers);
      if (seq !== this._atlasSeq || this.isTerrainTransitioning()) return;

      const tileToLng = (tx) => (tx / n) * 360 - 180;
      const tileToLat = (ty) => Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * (180 / Math.PI);
      const tileBounds = {
        west: tileToLng(x0),
        east: tileToLng(x1 + 1),
        north: tileToLat(y0),
        south: tileToLat(y1 + 1)
      };

      const fc = global.HikeMath.buildAtlasCurvedLabelsGeoJson(
        { waterPoints, waterLineNames, waterPolys, mountainRanges },
        { zoom: zMl, bounds: tileBounds }
      );
      this._atlasActiveKey = atlasKey;
      try { atlasSrc.setData(fc); } catch (err) {}
    }

    _scheduleOverlaySync() {
      if (this._ovRaf) return;
      this._ovRaf = requestAnimationFrame(() => {
        this._ovRaf = 0;
        this._flushOverlays();
      });
    }

    _flushOverlays() {
      if (!this._styleReady || !this._ml) return;
      try {
        const src = this._ml.getSource('hike-overlays');
        if (!src || typeof src.setData !== 'function') return;
        const items = Array.from(this._geoOverlays).sort((a, b) => (a._zOrder || 0) - (b._zOrder || 0));
        const features = [];
        for (let i = 0; i < items.length; i++) {
          const f = items[i].toFeature();
          if (f) features.push(f);
        }
        src.setData({ type: 'FeatureCollection', features });
      } catch (err) {}
    }

    _flushRadius() {
      if (!this._styleReady || !this._ml) return;
      try {
        const src = this._ml.getSource('hike-radius');
        if (!src) return;
        src.setData(this._radiusGeoJson || { type: 'FeatureCollection', features: [] });
      } catch (err) {}
    }

    setRadiusGeoJson(fc) {
      this._radiusGeoJson = (fc && fc.type === 'FeatureCollection' && Array.isArray(fc.features))
        ? fc
        : { type: 'FeatureCollection', features: [] };
      this._flushRadius();
      return this;
    }

    clearRadiusGeoJson() {
      this._radiusGeoJson = { type: 'FeatureCollection', features: [] };
      this._flushRadius();
      return this;
    }

    _mountChildLayer(layer) {
      if (layer._isGeoOverlay) {
        layer._map = this;
        this._geoOverlays.add(layer);
        if (layer._attachTooltip) layer._attachTooltip(this);
        this._scheduleOverlaySync();
      } else if (layer._isDomMarker) {
        this._domMarkers.add(layer);
        layer._attachToMap(this);
      } else if (layer._isLayerGroup) {
        layer._map = this;
        for (const ch of layer._layers) this._mountChildLayer(ch);
      }
    }

    _unmountChildLayer(layer) {
      if (layer._isGeoOverlay) {
        this._geoOverlays.delete(layer);
        if (layer._detachTooltip) layer._detachTooltip();
        layer._map = null;
        this._scheduleOverlaySync();
      } else if (layer._isDomMarker) {
        this._domMarkers.delete(layer);
        layer._detachFromMap();
      } else if (layer._isLayerGroup) {
        for (const ch of layer._layers) this._unmountChildLayer(ch);
        layer._map = null;
      }
    }

    addLayer(layer) {
      if (!layer) return this;
      this._layers.add(layer);
      if (layer._isBaseLayer) {
        layer._map = this;
        if (layer._baseId === 'trails') this._trailsVisible = true;
        else this._activeBase = layer._baseId;
        this._syncBodyClass();
        this._applyLayerVisibilities();
      } else {
        this._mountChildLayer(layer);
      }
      return this;
    }

    removeLayer(layer) {
      if (!layer) return this;
      this._layers.delete(layer);
      if (layer._isBaseLayer) {
        if (layer._baseId === 'trails') this._trailsVisible = false;
        layer._map = null;
        this._applyLayerVisibilities();
      } else {
        this._unmountChildLayer(layer);
      }
      return this;
    }

    hasLayer(layer) { return this._layers.has(layer); }

    eachLayer(fn, ctx) {
      for (const l of this._layers) fn.call(ctx || this, l);
      return this;
    }

    on(ev, fn) {
      for (const name of String(ev).split(/\s+/).filter(Boolean)) {
        if (!this._handlers[name]) this._handlers[name] = [];
        this._handlers[name].push(fn);
      }
      return this;
    }

    off(ev, fn) {
      for (const name of String(ev).split(/\s+/).filter(Boolean)) {
        if (!this._handlers[name]) continue;
        if (!fn) delete this._handlers[name];
        else this._handlers[name] = this._handlers[name].filter(f => f !== fn);
      }
      return this;
    }

    _fire(ev, payload) {
      const list = this._handlers[ev];
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        try { list[i].call(this, payload); } catch (e) {}
      }
    }

    // Zoom convention: App uses 256px Web Mercator zoom Z_L = Z_ML + 1
    getZoom() { return this._ml.getZoom() + 1; }
    getMaxZoom() { return this._ml.getMaxZoom() + 1; }
    getMinZoom() { return this._ml.getMinZoom() + 1; }

    getCenter() {
      const c = this._ml.getCenter();
      return new LatLng(c.lat, c.lng);
    }

    getBounds() {
      const b = this._ml.getBounds();
      return new LatLngBounds(new LatLng(b.getSouth(), b.getWest()), new LatLng(b.getNorth(), b.getEast()));
    }

    getSize() {
      const el = this._container;
      return new Point(el ? el.clientWidth : window.innerWidth, el ? el.clientHeight : window.innerHeight);
    }

    isZoomAnimating() {
      return Date.now() < this._zoomAnimUntil;
    }

    setTerrain3dState(on) {
      this._terrain3dActive = !!on;
      return this;
    }

    setTerrainTransitionLock(ms = 0) {
      this._terrainTransitionUntil = ms > 0 ? (Date.now() + Number(ms)) : 0;
      return this;
    }

    clearPendingBearing() {
      this._pendingBearing = null;
      return this;
    }

    setPitchDragging(on) {
      this._pitchDragging = !!on;
      if (!this._pitchDragging && this._pendingBearing != null && !this._mlPitching && !this._mlRotating) {
        const pb = this._pendingBearing;
        this._pendingBearing = null;
        try { this._ml.setBearing(pb); } catch (err) {}
      }
      return this;
    }

    isPitchDragging() {
      return !!(this._pitchDragging || this._mlPitching);
    }

    isManualRotating() {
      return !!(this._mlRotating || this._pitchDragging);
    }

    isTerrainTransitioning() {
      return !!(this._pitchDragging || this._mlPitching || this._mlRotating || Date.now() < this._terrainTransitionUntil);
    }

    clearFollowPadding() {
      const curPad = this._ml && typeof this._ml.getPadding === 'function' ? this._ml.getPadding() : null;
      if ((curPad && (curPad.top > 0 || curPad.bottom > 0 || curPad.left > 0 || curPad.right > 0)) || this._followPaddingTop > 0) {
        const sz = this.getSize();
        const visCenter = this._ml.unproject([sz.x / 2, sz.y / 2]);
        this._followPaddingTop = 0;
        this._ml.jumpTo({
          center: [visCenter.lng, visCenter.lat],
          padding: { top: 0, bottom: 0, left: 0, right: 0 }
        });
      }
      return this;
    }

    setView(ll, zoom, opts = {}) {
      if (!this._ml) return this;
      const p = parseSafeLatLng(ll);
      if (!p) return this;
      const curZ = this._ml.getZoom();
      const rawZ = zoom != null ? Number(zoom) - 1 : curZ;
      const zMl = Number.isFinite(rawZ) ? Math.max(1, Math.min(18, rawZ)) : (Number.isFinite(curZ) ? curZ : 13);
      const anim = opts && opts.animate === true;
      const camOpts = { center: [p.lng, p.lat], zoom: zMl };
      if (opts && Number.isFinite(Number(opts.bearing))) {
        camOpts.bearing = ((Number(opts.bearing) % 360) + 360) % 360;
      }
      if (opts && Number.isFinite(Number(opts.pitch))) {
        camOpts.pitch = Math.max(0, Math.min(70, Number(opts.pitch)));
      }
      const cleanPad = opts && opts.padding ? sanitizePadding(opts.padding) : null;
      if (cleanPad) {
        camOpts.padding = cleanPad;
        this._followPaddingTop = cleanPad.top;
      } else if (opts && opts.offset) {
        camOpts.offset = opts.offset;
      } else if (!opts || !opts.keepPadding) {
        const curPad = typeof this._ml.getPadding === 'function' ? this._ml.getPadding() : null;
        if ((curPad && (curPad.top > 0 || curPad.bottom > 0 || curPad.left > 0 || curPad.right > 0)) || this._followPaddingTop > 0) {
          camOpts.padding = { top: 0, bottom: 0, left: 0, right: 0 };
          this._followPaddingTop = 0;
        }
      }
      if (opts && opts.cancelPrev) {
        this._pendingBearing = null;
        this._followEaseUntil = 0;
        this._zoomAnimTarget = null;
        this._zoomAnimUntil = 0;
        if (typeof this._ml.stop === 'function') {
          try { this._ml.stop(); } catch (err) {}
        }
      }
      if (anim) {
        const dRaw = opts && opts.duration != null ? Number(opts.duration) : 240;
        camOpts.duration = Number.isFinite(dRaw) && dRaw >= 0 ? (dRaw < 20 && dRaw > 0 ? dRaw * 1000 : dRaw) : 240;
        if (cleanPad && cleanPad.top > 0) {
          this._followEaseUntil = Date.now() + camOpts.duration + 40;
        }
        this._ml.easeTo(camOpts);
      } else {
        this._followEaseUntil = 0;
        this._ml.jumpTo(camOpts);
      }
      return this;
    }

    setCarNavCamera(opts = {}) {
      if (!this._ml) return this;
      const o = opts || {};
      const camOpts = {};
      if (o.center) {
        const p = parseSafeLatLng(o.center);
        if (!p) return this;
        camOpts.center = [p.lng, p.lat];
      }
      if (o.zoom != null && Number.isFinite(Number(o.zoom))) {
        camOpts.zoom = Math.max(1, Math.min(18, Number(o.zoom) - 1));
      }
      if (o.bearing != null && Number.isFinite(Number(o.bearing))) {
        camOpts.bearing = ((Number(o.bearing) % 360) + 360) % 360;
      }
      if (o.pitch != null && Number.isFinite(Number(o.pitch))) {
        camOpts.pitch = Math.max(0, Math.min(70, Number(o.pitch)));
      }
      if (o.padding) {
        const cleanPad = sanitizePadding(o.padding);
        if (cleanPad) {
          camOpts.padding = cleanPad;
          this._followPaddingTop = cleanPad.top;
        }
      }
      const dur = o.animate === false ? 0 : (Number.isFinite(o.duration) ? Number(o.duration) : 420);
      this._pendingBearing = null;

      // Handle 3D terrain toggle cleanly for Car Navigation (3D = ON, 2D = OFF for performance)
      if (o.terrainEnabled === true) {
        this._terrain3dActive = true;
        try {
          if (typeof global.gTerrain3dRedrawTheme === 'function') global.gTerrain3dRedrawTheme();
          if (this._ml.getSource && this._ml.getSource('terrain-dem')) {
            const curTer = typeof this._ml.getTerrain === 'function' ? this._ml.getTerrain() : null;
            if (!curTer || curTer.source !== 'terrain-dem') {
              this._ml.setTerrain({ source: 'terrain-dem', exaggeration: 1.3 });
            }
          }
        } catch (err) {}
      } else if (o.terrainEnabled === false) {
        this._terrain3dActive = false;
        if (dur === 0 || (this._ml.getPitch && this._ml.getPitch() < 3)) {
          try {
            if (typeof this._ml.getTerrain === 'function' && this._ml.getTerrain()) {
              this._ml.setTerrain(null);
            }
          } catch (err) {}
        }
      }

      if (typeof this._ml.stop === 'function') {
        try { this._ml.stop(); } catch (err) {}
      }

      if (dur > 0) {
        camOpts.duration = dur;
        camOpts.essential = true;
        this._followEaseUntil = Date.now() + dur + 60;
        this._carNavCameraLockUntil = Date.now() + dur + 160;
        if (o.pitch != null) {
          this.setTerrainTransitionLock(dur + 80);
        }
        let settled = false;
        const finishCarCam = () => {
          if (settled) return;
          settled = true;
          this._carNavCameraLockUntil = 0;
          this._mlPitching = false;
          this.setTerrainTransitionLock(0);
          if (o.terrainEnabled === false && this._ml && typeof this._ml.getPitch === 'function' && this._ml.getPitch() < 3) {
            try {
              if (typeof this._ml.getTerrain === 'function' && this._ml.getTerrain()) {
                this._ml.setTerrain(null);
              }
            } catch (err) {}
          }
          if (o.terrainEnabled !== undefined && typeof global.gTerrain3dSyncState === 'function') {
            global.gTerrain3dSyncState(!!o.terrainEnabled);
          }
        };
        this._ml.once('moveend', finishCarCam);
        setTimeout(finishCarCam, dur + 220);
        this._ml.easeTo(camOpts);
      } else {
        this._followEaseUntil = 0;
        this._carNavCameraLockUntil = 0;
        this._mlPitching = false;
        this.setTerrainTransitionLock(0);
        this._ml.jumpTo(camOpts);
        if (o.terrainEnabled !== undefined && typeof global.gTerrain3dSyncState === 'function') {
          global.gTerrain3dSyncState(!!o.terrainEnabled);
        }
      }
      return this;
    }

    jumpCarNavFrame(opts = {}) {
      if (!this._ml) return this;
      const o = opts || {};
      const camOpts = {};
      if (o.center) {
        const p = parseSafeLatLng(o.center);
        if (!p) return this;
        camOpts.center = [p.lng, p.lat];
      }
      if (o.zoom != null && Number.isFinite(Number(o.zoom))) {
        camOpts.zoom = Math.max(1, Math.min(18, Number(o.zoom) - 1));
      }
      if (o.bearing != null && Number.isFinite(Number(o.bearing))) {
        camOpts.bearing = ((Number(o.bearing) % 360) + 360) % 360;
      }
      if (o.pitch != null && Number.isFinite(Number(o.pitch))) {
        camOpts.pitch = Math.max(0, Math.min(70, Number(o.pitch)));
      }
      if (o.padding) {
        const cleanPad = sanitizePadding(o.padding);
        if (cleanPad) {
          camOpts.padding = cleanPad;
          this._followPaddingTop = cleanPad.top;
        }
      }

      const targetPitch = camOpts.pitch != null ? camOpts.pitch : this._ml.getPitch();
      this._carNavCameraLockUntil = Date.now() + 250;

      if (o.terrainWanted === true && targetPitch > 3) {
        if (!this._terrain3dActive) {
          this._terrain3dActive = true;
          try {
            if (typeof global.gTerrain3dRedrawTheme === 'function') global.gTerrain3dRedrawTheme();
            if (this._ml.getSource && this._ml.getSource('terrain-dem')) {
              const curTer = typeof this._ml.getTerrain === 'function' ? this._ml.getTerrain() : null;
              if (!curTer || curTer.source !== 'terrain-dem') {
                this._ml.setTerrain({ source: 'terrain-dem', exaggeration: 1.3 });
              }
            }
            if (typeof global.gTerrain3dSyncState === 'function') global.gTerrain3dSyncState(true);
          } catch (err) {}
        }
      } else if (o.terrainWanted === false && targetPitch <= 1.5) {
        if (this._terrain3dActive || (typeof this._ml.getTerrain === 'function' && this._ml.getTerrain())) {
          this._terrain3dActive = false;
          try {
            if (typeof this._ml.getTerrain === 'function' && this._ml.getTerrain()) {
              this._ml.setTerrain(null);
            }
            if (typeof global.gTerrain3dSyncState === 'function') global.gTerrain3dSyncState(false);
          } catch (err) {}
        }
      }

      this._inCarNavJump = true;
      try {
        this._ml.jumpTo(camOpts);
      } finally {
        this._inCarNavJump = false;
      }
      return this;
    }

    zoomTo(zoom, opts = {}) {
      if (this.isTerrainTransitioning()) return this;
      const rawZ = Number(zoom) - 1;
      if (!Number.isFinite(rawZ)) return this;
      const zMl = Math.max(1, Math.min(18, rawZ));
      if (opts && opts.animate === false) {
        this._zoomAnimTarget = null;
        this._zoomAnimUntil = 0;
        this._ml.jumpTo({ zoom: zMl });
      } else {
        const dur = opts && opts.duration != null && Number.isFinite(Number(opts.duration)) ? Number(opts.duration) : 250;
        this._zoomAnimTarget = zMl;
        this._zoomAnimUntil = Date.now() + dur + 80;
        this._ml.zoomTo(zMl, { duration: dur });
      }
      return this;
    }

    setZoom(zoom, opts = {}) {
      return this.zoomTo(zoom, opts);
    }

    zoomIn(delta = 1, opts = {}) {
      if (this.isTerrainTransitioning()) return this;
      const locked = (typeof locLock !== 'undefined' && !!locLock) || !!global.locLock;
      if (!locked && this._followPaddingTop > 0) {
        this.clearFollowPadding();
      }
      const baseMl = (this._zoomAnimTarget != null && Date.now() < this._zoomAnimUntil)
        ? this._zoomAnimTarget
        : this._ml.getZoom();
      const targetMl = Math.max(1, Math.min(18, baseMl + Number(delta || 1)));
      return this.zoomTo(targetMl + 1, opts);
    }

    zoomOut(delta = 1, opts = {}) {
      if (this.isTerrainTransitioning()) return this;
      const locked = (typeof locLock !== 'undefined' && !!locLock) || !!global.locLock;
      if (!locked && this._followPaddingTop > 0) {
        this.clearFollowPadding();
      }
      const baseMl = (this._zoomAnimTarget != null && Date.now() < this._zoomAnimUntil)
        ? this._zoomAnimTarget
        : this._ml.getZoom();
      const targetMl = Math.max(1, Math.min(18, baseMl - Number(delta || 1)));
      return this.zoomTo(targetMl + 1, opts);
    }

    panTo(ll, opts = {}) {
      const p = parseSafeLatLng(ll);
      if (!p) return this;
      const camOpts = { center: [p.lng, p.lat] };
      if (opts && opts.padding) {
        const cleanPad = sanitizePadding(opts.padding);
        if (cleanPad) {
          camOpts.padding = cleanPad;
          this._followPaddingTop = cleanPad.top;
        }
      }
      if (opts && opts.animate === false) this._ml.jumpTo(camOpts);
      else this._ml.easeTo(Object.assign(camOpts, { duration: 220 }));
      return this;
    }

    panBy(offset, opts = {}) {
      const pt = toPoint(offset);
      const dur = (opts && opts.animate === false) ? 0 : (opts && opts.duration ? opts.duration * 1000 : 120);
      this._ml.panBy([pt.x, pt.y], { duration: dur });
      return this;
    }

    fitBounds(bounds, opts = {}) {
      const b = bounds instanceof LatLngBounds ? bounds : new LatLngBounds(bounds);
      if (!b.isValid()) return this;
      this._followPaddingTop = 0;
      let pad = 28;
      if (Array.isArray(opts.paddingTopLeft) || Array.isArray(opts.paddingBottomRight)) {
        const tl = opts.paddingTopLeft || [24, 24];
        const br = opts.paddingBottomRight || [24, 24];
        pad = { left: tl[0] || 0, top: tl[1] || 0, right: br[0] || 0, bottom: br[1] || 0 };
      } else if (Array.isArray(opts.padding)) {
        pad = { left: opts.padding[0] || 24, right: opts.padding[0] || 24, top: opts.padding[1] || opts.padding[0] || 24, bottom: opts.padding[1] || opts.padding[0] || 24 };
      } else if (typeof opts.padding === 'number') {
        pad = opts.padding;
      }
      const maxZ = opts.maxZoom != null ? Math.min(18, Number(opts.maxZoom) - 1) : 16;
      const dur = opts.animate === false ? 0 : 280;
      this._ml.fitBounds(
        [[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]],
        { padding: pad, maxZoom: maxZ, duration: dur }
      );
      return this;
    }

    setBearing(deg, smooth = false) {
      const b = ((Number(deg) || 0) % 360 + 360) % 360;
      if (this._mlRotating) {
        this._pendingBearing = null;
        return this;
      }
      // Never abort an active zoomTo(), follow easeTo(), or 2D<->3D pitch animation from 60 FPS compass ticks!
      if (
        this.isTerrainTransitioning() ||
        Date.now() < this._zoomAnimUntil ||
        Date.now() < this._followEaseUntil ||
        (typeof this._ml.isZooming === 'function' && this._ml.isZooming())
      ) {
        this._pendingBearing = b;
        return this;
      }
      this._pendingBearing = null;
      if (smooth) {
        this._ml.easeTo({ bearing: b, duration: 300 });
      } else {
        const cur = ((this._ml.getBearing() % 360) + 360) % 360;
        const diff = Math.abs((((b - cur + 540) % 360) - 180));
        if (diff >= 0.05) this._ml.setBearing(b);
      }
      return this;
    }

    alignNorth(duration = 300) {
      this._pendingBearing = null;
      this._ml.easeTo({ bearing: 0, duration: Number(duration) || 300 });
      return this;
    }

    getBearing() { return this._ml.getBearing(); }

    project(ll, z) {
      return mercatorProject256(ll, z != null ? z : this.getZoom());
    }

    unproject(pt, z) {
      return mercatorUnproject256(pt, z != null ? z : this.getZoom());
    }

    latLngToContainerPoint(ll) {
      const p = parseSafeLatLng(ll);
      if (!p) return new Point(0, 0);
      const pt = this._ml.project([p.lng, p.lat]);
      return new Point(pt.x, pt.y);
    }

    containerPointToLatLng(pt) {
      const p = toPoint(pt);
      const ll = this._ml.unproject([p.x, p.y]);
      return new LatLng(ll.lat, ll.lng);
    }

    latLngToLayerPoint(ll) {
      return this.latLngToContainerPoint(ll);
    }

    layerPointToLatLng(pt) {
      return this.containerPointToLatLng(pt);
    }

    invalidateSize() {
      try { this._ml.resize(); } catch (e) {}
      return this;
    }

    getContainer() { return this._container; }
  }

  // ==================== EXPORT UNIFIED BRIDGE AS window.L & window.MapLibreBridge ====================
  const Bridge = {
    Point,
    Bounds,
    LatLng,
    LatLngBounds,
    point: toPoint,
    latLng: toLatLng,
    latLngBounds: (a, b) => new LatLngBounds(a, b),
    divIcon: (opts) => ({ _isDivIcon: true, options: Object.assign({}, opts) }),
    map: (id, opts) => new MapLibreAdapter(id, opts),
    baseLayer: (baseId, opts) => new BaseLayerHandle(baseId, opts),
    tileLayer: (url, opts) => {
      const u = String(url || '');
      let id = (opts && opts.id) || '';
      if (!id) {
        if (u.includes('waymarkedtrails')) id = 'trails';
        else if (u.includes('arcgisonline') || u.includes('World_Imagery')) id = 'sat';
        else if (u.includes('opentopomap')) id = 'topo';
        else id = 'street';
      }
      return new BaseLayerHandle(id, opts);
    },
    polyline: (pts, opts) => new GeoOverlay('polyline', (pts || []).map(p => toLatLng(p)), opts),
    polygon: (pts, opts) => new GeoOverlay('polygon', (pts || []).map(p => toLatLng(p)), opts),
    circle: (ll, opts) => new GeoOverlay('circle', toLatLng(ll), opts),
    circleMarker: (ll, opts) => new GeoOverlay('circleMarker', toLatLng(ll), opts),
    marker: (ll, opts) => new DomMarker(ll, opts),
    tooltip: (opts) => new DomMarker([0, 0], Object.assign({ _isTooltip: true, interactive: false }, opts)),
    layerGroup: (layers) => new LayerGroup(layers),
    DomUtil: {
      create(tag, cls, parent) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (parent) parent.appendChild(el);
        return el;
      }
    },
    DomEvent: {
      stopPropagation(e) { if (e && e.stopPropagation) e.stopPropagation(); },
      preventDefault(e) { if (e && e.preventDefault) e.preventDefault(); },
      disableClickPropagation() {}
    },
    SVG: { prototype: { options: { padding: 0.1 } } },
    TileLayer: {
      extend() {
        return function (url, opts) { return Bridge.tileLayer(url, opts); };
      }
    },
    GridLayer: {
      extend() {
        return function (opts) { return new BaseLayerHandle((opts && opts.id) || 'vec', opts); };
      }
    },
    ensureProtocols: ensureMapLibreProtocols,
    getDemSource: () => _demSource,
    cachedDemGetTile
  };

  global.L = Bridge;
  global.MapLibreBridge = Bridge;
})(window);
