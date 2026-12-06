// ViaPeak — 1:1 2.5D Terrain Horizon (Full-HD DEM, Optical Zoom & Peak DB)
/* ---------- 1:1 2.5D Reljefni horizont (Dual-res Terrarium DEM + Globalna baza + 2D Karta) ---------- */
const G_HORIZ_FOV = 56;
const G_HORIZ_DEFAULT_ZOOM = 1.7;
const G_HORIZ_DEFAULT_FOV = Math.round((G_HORIZ_FOV / G_HORIZ_DEFAULT_ZOOM) * 100) / 100;
let gHorizOn = false, gHorizMode = 'peaks', gHorizFollowComp = true, gHorizAz = 0, gHorizZoom = G_HORIZ_DEFAULT_ZOOM, gHorizFov = G_HORIZ_DEFAULT_FOV;
let gHorizPitchOff = 0, gHorizPanoCvs = null, gHorizPanoMeta = null;
let gHorizObs = null, gHorizProfile = null, gHorizRawTargets = [], gHorizTargets = [];
let gHorizPlaced = [], gHorizExtraDots = [], gHorizLocked = null, gHorizReqSeq = 0, gHorizLayer = null;
let gHorizMapSyncAt = 0, gHorizPrevMapRot = null, gHorizPrevLocLock = null;
let gHorizMapManualZoom = false, gHorizLastReachM = 12000, gHorizDemDone = false, gHorizFramingMap = false, gHorizLastFrameAz = 0;
let gHorizDrawerMode = '', gHorizListTab = 'view', gHorizDetailTgt = null;
let gHorizGloveZone = 'pano', gHorizGloveIdx = 0;
const gDemTileCache = new Map();
const G_DEM_ZOOM_NEAR = 12; // ~27 m/px ultra-sharp nearby hills & ridges (0..12 km)
const G_DEM_ZOOM_FAR = 10;  // ~110 m/px wide alpine horizon (12..80 km)
const G_DEM_CACHE_NAME = 'hike-dem-v1';
const G_OSM_CACHE_KEY = 'hike_horiz_osm_v1';
let gDemDecodeCvs = null, gDemDecodeCtx = null;

function gSampleDemElevAtZoom(lat, lng, z) {
  const p = HikeMath.latLngToTilePx(lat, lng, z);
  const key = z + '/' + p.tx + '/' + p.ty;
  const buf = gDemTileCache.get(key);
  if (!buf) return null;
  const x0 = p.px, y0 = p.py;
  const x1 = Math.min(255, x0 + 1), y1 = Math.min(255, y0 + 1);
  const fx = Math.max(0, Math.min(1, p.pxF - x0));
  const fy = Math.max(0, Math.min(1, p.pyF - y0));
  const i00 = (y0 * 256 + x0) * 4;
  const i10 = (y0 * 256 + x1) * 4;
  const i01 = (y1 * 256 + x0) * 4;
  const i11 = (y1 * 256 + x1) * 4;
  const e00 = HikeMath.decodeTerrariumElev(buf[i00], buf[i00 + 1], buf[i00 + 2]);
  if (e00 == null) return null;
  const e10 = HikeMath.decodeTerrariumElev(buf[i10], buf[i10 + 1], buf[i10 + 2]);
  const e01 = HikeMath.decodeTerrariumElev(buf[i01], buf[i01 + 1], buf[i01 + 2]);
  const e11 = HikeMath.decodeTerrariumElev(buf[i11], buf[i11 + 1], buf[i11 + 2]);
  if (e10 == null || e01 == null || e11 == null) return e00;
  const top = e00 + (e10 - e00) * fx;
  const bot = e01 + (e11 - e01) * fx;
  return top + (bot - top) * fy;
}

function gSampleDemElev(lat, lng) {
  // Dual-resolution sampler: ultra-sharp z=12 near observer, seamless fallback to z=10 out to 80 km
  const near = gSampleDemElevAtZoom(lat, lng, G_DEM_ZOOM_NEAR);
  if (near != null) return near;
  return gSampleDemElevAtZoom(lat, lng, G_DEM_ZOOM_FAR);
}

function gDecodeDemBlob(blob) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        if (!gDemDecodeCvs) {
          gDemDecodeCvs = document.createElement('canvas');
          gDemDecodeCvs.width = 256; gDemDecodeCvs.height = 256;
          gDemDecodeCtx = gDemDecodeCvs.getContext('2d', { willReadFrequently: true });
        }
        gDemDecodeCtx.clearRect(0, 0, 256, 256);
        gDemDecodeCtx.drawImage(img, 0, 0, 256, 256);
        const data = new Uint8ClampedArray(gDemDecodeCtx.getImageData(0, 0, 256, 256).data);
        resolve(data);
      } catch (e) { resolve(null); }
      finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

async function gLoadDemTile(z, tx, ty) {
  const key = z + '/' + tx + '/' + ty;
  if (gDemTileCache.has(key)) return true;
  const tileUrl = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + z + '/' + tx + '/' + ty + '.png';
  const canonDemKey = (typeof HikeMath !== 'undefined' && HikeMath.makeCanonicalTileCacheKey)
    ? HikeMath.makeCanonicalTileCacheKey('alptopo-dem', z, tx, ty)
    : ('/__alptopo_cache__/alptopo-dem/' + z + '/' + tx + '/' + ty);
  let blob = null;
  let cache = null;
  try {
    if (typeof caches !== 'undefined') {
      cache = await caches.open(G_DEM_CACHE_NAME);
      let hit = canonDemKey ? await cache.match(canonDemKey) : null;
      if (!hit || hit.status !== 200) hit = await cache.match(tileUrl);
      if (hit && hit.status === 200) {
        const ab = await hit.arrayBuffer();
        const ok = (typeof HikeMath !== 'undefined' && HikeMath.isValidCachedTilePayload)
          ? HikeMath.isValidCachedTilePayload('alptopo-dem', hit.status, ab)
          : (ab && ab.byteLength >= 64);
        if (ok) blob = new Blob([ab], { type: 'image/png' });
      }
    }
  } catch (e) {}
  if (!blob) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 7500);
      const res = await fetch(tileUrl, { mode: 'cors', signal: ctrl.signal });
      clearTimeout(timer);
      if (res && res.ok && res.status === 200) {
        const ab = await res.arrayBuffer();
        const ok = (typeof HikeMath !== 'undefined' && HikeMath.isValidCachedTilePayload)
          ? HikeMath.isValidCachedTilePayload('alptopo-dem', res.status, ab)
          : (ab && ab.byteLength >= 64);
        if (ok) {
          if (cache && canonDemKey) {
            try { cache.put(canonDemKey, new Response(ab.slice(0), { status: 200, headers: { 'Content-Type': 'image/png' } })).catch(() => {}); } catch (e) {}
          }
          blob = new Blob([ab], { type: 'image/png' });
        }
      }
    } catch (e) {}
  }
  if (!blob) return false;
  const data = await gDecodeDemBlob(blob);
  if (!data) return false;
  if (gDemTileCache.size > 140) {
    const firstKey = gDemTileCache.keys().next().value;
    gDemTileCache.delete(firstKey);
  }
  gDemTileCache.set(key, data);
  return true;
}

async function gLoadDemGridProgressive(obsLat, obsLng, onInnerReady) {
  const cNear = HikeMath.latLngToTilePx(obsLat, obsLng, G_DEM_ZOOM_NEAR);
  const maxNear = Math.pow(2, G_DEM_ZOOM_NEAR) - 1;
  const cFar = HikeMath.latLngToTilePx(obsLat, obsLng, G_DEM_ZOOM_FAR);
  const maxFar = Math.pow(2, G_DEM_ZOOM_FAR) - 1;

  const innerJobs = [], outerJobs = [];
  // High-res z=12 3x3 ring around observer (~10-12 km) for razor-sharp foreground ridges
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = ((cNear.tx + dx) % (maxNear + 1) + (maxNear + 1)) % (maxNear + 1);
      const ty = Math.max(0, Math.min(maxNear, cNear.ty + dy));
      innerJobs.push(() => gLoadDemTile(G_DEM_ZOOM_NEAR, tx, ty));
    }
  }
  // Wide z=10 5x5 grid (~80 km): inner 3x3 in Phase 1, outer 16 alpine horizon tiles in Phase 2
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const tx = ((cFar.tx + dx) % (maxFar + 1) + (maxFar + 1)) % (maxFar + 1);
      const ty = Math.max(0, Math.min(maxFar, cFar.ty + dy));
      const isInner = Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
      (isInner ? innerJobs : outerJobs).push(() => gLoadDemTile(G_DEM_ZOOM_FAR, tx, ty));
    }
  }
  const innerRes = await Promise.all(innerJobs.map(fn => fn()));
  const innerOk = innerRes.some(Boolean);
  if (innerOk && typeof onInnerReady === 'function') onInnerReady();
  const outerRes = await Promise.all(outerJobs.map(fn => fn()));
  return innerOk || outerRes.some(Boolean);
}

function gHorizOsmCellKey(lat, lng) {
  return Math.round(lat / 0.12) + ',' + Math.round(lng / 0.12);
}

function gLoadHorizOsmCache(lat, lng) {
  try {
    const raw = localStorage.getItem(G_OSM_CACHE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    const cell = obj && obj[gHorizOsmCellKey(lat, lng)];
    if (!cell || !Array.isArray(cell.items)) return null;
    if (Date.now() - (cell.ts || 0) > 30 * 86400 * 1000) return null;
    return cell.items;
  } catch (e) { return null; }
}

function gSaveHorizOsmCache(lat, lng, items) {
  if (!Array.isArray(items) || !items.length) return;
  try {
    let obj = {};
    try { obj = JSON.parse(localStorage.getItem(G_OSM_CACHE_KEY) || '{}') || {}; } catch (e) { obj = {}; }
    const k = gHorizOsmCellKey(lat, lng);
    obj[k] = { ts: Date.now(), items: items.slice(0, 900) };
    const keys = Object.keys(obj);
    if (keys.length > 8) {
      keys.sort((a, b) => (obj[a].ts || 0) - (obj[b].ts || 0));
      while (keys.length > 8) delete obj[keys.shift()];
    }
    localStorage.setItem(G_OSM_CACHE_KEY, JSON.stringify(obj));
  } catch (e) {}
}

function gCollectLocalHorizonTargets() {
  const out = [];
  if (Array.isArray(MK)) {
    for (let i = 0; i < MK.length; i++) {
      const m = MK[i];
      if (!m || !m.name) continue;
      if (m.cat === 'vrh' || m.cat === 'vidikovac' || m.cat === 'planina') {
        out.push({ name: m.name, lat: m.lat, lng: m.lng, ele: m.ele || null, kind: m.cat === 'vidikovac' ? 'viewpoint' : 'peak', subKind: m.cat === 'vidikovac' ? 'viewpoint' : 'peak', source: 'marker' });
      }
    }
  }
  if (typeof OF !== 'undefined' && Array.isArray(OF)) {
    for (let i = 0; i < OF.length; i++) {
      const p = OF[i];
      if (!p || !p.n) continue;
      if (p.t === 'peak' || p.t === 'vrh') {
        out.push({ name: p.n, lat: p.la, lng: p.lo, ele: p.e || null, kind: 'peak', subKind: 'peak', source: 'offline' });
      }
    }
  }
  return out;
}

function gParseOverpassHorizElements(j) {
  const out = [];
  const els = (j && Array.isArray(j.elements)) ? j.elements : [];
  for (let i = 0; i < els.length; i++) {
    const e = els[i], t = e && e.tags ? e.tags : null;
    const pt = e && (e.center || (e.lat != null ? e : null));
    if (!t || !pt || pt.lat == null || pt.lon == null) continue;
    const rawNm = t.name || t['name:en'] || '';
    const isLatinish = rawNm && !/[^\u0000-\u024F\u0400-\u04FF\u1E00-\u1EFF\s\d\-.,'’"()\/]/.test(rawNm);
    const nm = tr(isLatinish ? rawNm : (t['name:en'] || t['name:bs'] || t['name:hr'] || t['int_name'] || rawNm));
    if (!nm) continue;
    const ele = t.ele != null && !isNaN(parseFloat(t.ele)) ? Math.round(parseFloat(t.ele)) : null;
    const famous = !!(t.wikipedia || t.wikidata);
    const prominence = t.prominence != null && !isNaN(parseFloat(t.prominence)) ? Math.round(parseFloat(t.prominence)) : 0;
    let kind = 'peak', subKind = 'peak';
    if (t.natural === 'mountain_range') { kind = 'mountain'; subKind = 'mountain'; }
    else if (t.natural === 'ridge') { kind = 'ridge'; subKind = 'ridge'; }
    else if (t.natural === 'volcano') { kind = 'volcano'; subKind = 'volcano'; }
    else if (t.natural === 'hill') { kind = 'hill'; subKind = 'hill'; }
    else if (t.natural === 'saddle') { kind = 'saddle'; subKind = 'saddle'; }
    else if (t.tourism === 'viewpoint') { kind = 'viewpoint'; subKind = 'viewpoint'; }
    out.push({ name: nm, lat: Number(pt.lat), lng: Number(pt.lon), ele, kind, subKind, famous, prominence, source: 'osm' });
  }
  return out;
}

async function gQueryOverpassHoriz(q, timeoutMs = 9500) {
  const one = u => fj(u, {
    method: 'POST',
    body: 'data=' + encodeURIComponent(q),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
  }, timeoutMs).then(r => { if (!r.ok) throw 0; return r.json(); });
  return Promise.any([
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ].map(one));
}

async function gFetchWikidataGlobalPeaks(obsLat, obsLng) {
  try {
    const sparql =
      'SELECT ?itemLabel ?coord ?elev WHERE {' +
      ' SERVICE wikibase:around { ?item wdt:P625 ?coord . bd:serviceParam wikibase:center "Point(' +
      obsLng.toFixed(4) + ' ' + obsLat.toFixed(4) + ')"^^geo:wktLiteral . bd:serviceParam wikibase:radius "45" . }' +
      ' ?item wdt:P31 wd:Q8502 .' +
      ' OPTIONAL { ?item wdt:P2044 ?elev . }' +
      ' SERVICE wikibase:label { bd:serviceParam wikibase:language "bs,hr,sr,en,fr,de,it,es,auto". }' +
      '} LIMIT 260';
    const u = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparql);
    const r = await fj(u, { headers: { 'Accept': 'application/sparql-results+json' } }, 10500);
    if (!r || !r.ok) return [];
    const j = await r.json();
    const rows = (j && j.results && Array.isArray(j.results.bindings)) ? j.results.bindings : [];
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const b = rows[i];
      const lbl = b && b.itemLabel && b.itemLabel.value ? String(b.itemLabel.value).trim() : '';
      const wkt = b && b.coord && b.coord.value ? String(b.coord.value) : '';
      if (!lbl || /^Q\d+$/.test(lbl)) continue;
      const m = wkt.match(/Point\(([-\d.]+)\s+([-\d.]+)\)/i);
      if (!m) continue;
      const lng = Number(m[1]), lat = Number(m[2]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const ele = b.elev && b.elev.value != null && !isNaN(parseFloat(b.elev.value)) ? Math.round(parseFloat(b.elev.value)) : null;
      out.push({
        name: tr(lbl), lat, lng, ele,
        kind: 'peak', subKind: 'peak', famous: true, prominence: 0, source: 'wikidata'
      });
    }
    return out;
  } catch (e) { return []; }
}

async function gFetchWikiGeoPeaksFallback(obsLat, obsLng) {
  try {
    const u = 'https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=' +
      obsLat.toFixed(4) + '|' + obsLng.toFixed(4) + '&gsradius=10000&gslimit=50&format=json&origin=*';
    const r = await fj(u, {}, 6000);
    if (!r || !r.ok) return [];
    const j = await r.json();
    const list = (j && j.query && Array.isArray(j.query.geosearch)) ? j.query.geosearch : [];
    const rx = /\b(mount|mt\.?|peak|summit|aiguille|mont|pic|piz|berg|spitze|horn|monte|cerro|volcan|volcano|massif|ridge|col|pass|vrh|planina|brdo|dôme|dent|pointe|tête|cima|kopf|joch|tind|fjell|brévent|flégère|glacier)\b/i;
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it || !it.title || !rx.test(it.title)) continue;
      const cleanName = String(it.title).replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (!cleanName) continue;
      out.push({
        name: tr(cleanName), lat: Number(it.lat), lng: Number(it.lon), ele: null,
        kind: 'peak', subKind: 'peak', famous: true, prominence: 0, source: 'wiki'
      });
    }
    return out;
  } catch (e) { return []; }
}

const G_MVT_CACHE_NAME = 'hike-mvt-v1';
const G_OFM_TPL_KEY = 'hike_ofm_tpl_v1';
const G_OFM_DEFAULT_TPL = 'https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf';
const gMvtPeakTileCache = new Map();
let gOfmTplPromise = null;

async function gGetOpenFreeMapTileTemplate() {
  let staleTpl = '';
  let isFresh = false;
  try {
    const raw = localStorage.getItem(G_OFM_TPL_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj.tpl === 'string' && obj.tpl.indexOf('{z}') >= 0) {
        staleTpl = obj.tpl;
        isFresh = (Date.now() - (obj.ts || 0) < 12 * 3600 * 1000);
        if (isFresh || (typeof navigator !== 'undefined' && navigator.onLine === false)) return obj.tpl;
      }
    }
  } catch (e) {}
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return staleTpl || G_OFM_DEFAULT_TPL;
  }
  const triggerRefresh = () => {
    if (!gOfmTplPromise) {
      gOfmTplPromise = (async () => {
        try {
          const r = await fj('https://tiles.openfreemap.org/planet', {}, 4500);
          if (r && r.ok) {
            const j = await r.json();
            const tpl = j && Array.isArray(j.tiles) && typeof j.tiles[0] === 'string' ? j.tiles[0] : '';
            if (tpl && tpl.indexOf('{z}') >= 0) {
              try { localStorage.setItem(G_OFM_TPL_KEY, JSON.stringify({ ts: Date.now(), tpl })); } catch (e) {}
              return tpl;
            }
          }
        } catch (e) {}
        return staleTpl || G_OFM_DEFAULT_TPL;
      })().finally(() => { gOfmTplPromise = null; });
    }
    return gOfmTplPromise;
  };
  // Stale-While-Revalidate: never block map tiles waiting up to 5s on /planet when a cached template exists!
  if (staleTpl) {
    triggerRefresh().catch(() => {});
    return staleTpl;
  }
  return triggerRefresh();
}

async function gLoadMvtPeakTile(tpl, z, tx, ty) {
  const key = z + '/' + tx + '/' + ty;
  if (gMvtPeakTileCache.has(key)) return gMvtPeakTileCache.get(key);
  const url = tpl.replace('{z}', z).replace('{x}', tx).replace('{y}', ty);
  const canonMvtKey = (typeof HikeMath !== 'undefined' && HikeMath.makeCanonicalTileCacheKey)
    ? HikeMath.makeCanonicalTileCacheKey('alptopo-vec', z, tx, ty)
    : ('/__alptopo_cache__/alptopo-vec/' + z + '/' + tx + '/' + ty);
  let buf = null;
  let cache = null;
  try {
    if ('caches' in window) {
      cache = await caches.open(G_MVT_CACHE_NAME);
      const hit = await gMvtMatchCached(cache, url, z, tx, ty);
      if (hit && hit.status === 200) {
        const ab = await hit.arrayBuffer();
        if (ab && ab.byteLength > 0) buf = ab;
      }
    }
  } catch (e) {}
  if (!buf) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 7500);
      const res = await fetch(url, { mode: 'cors', signal: ctrl.signal });
      clearTimeout(tid);
      if (res.status === 204 || res.status === 404) {
        gMvtPeakTileCache.set(key, []);
        return [];
      }
      if (!res.ok || res.status !== 200) return [];
      const ab = await res.arrayBuffer();
      if (!ab || ab.byteLength <= 0) return [];
      if (cache && canonMvtKey) {
        const ct = res.headers.get('content-type') || 'application/x-protobuf';
        cache.put(canonMvtKey, new Response(ab.slice(0), { status: 200, headers: { 'Content-Type': ct } }))
          .then(() => gMvtTrackPut(canonMvtKey)).catch(() => {});
      }
      buf = ab;
    } catch (e) {
      return [];
    }
  }
  let peaks = [];
  try {
    peaks = HikeMath.decodeMvtMountainPeaks(new Uint8Array(buf), z, tx, ty);
    for (let i = 0; i < peaks.length; i++) {
      peaks[i].name = tr(peaks[i].name);
    }
  } catch (e) {
    peaks = [];
  }
  if (gMvtPeakTileCache.size > 180) {
    const firstKey = gMvtPeakTileCache.keys().next().value;
    gMvtPeakTileCache.delete(firstKey);
  }
  gMvtPeakTileCache.set(key, peaks);
  return peaks;
}

async function gFetchOpenFreeMapPeaks(obsLat, obsLng, onBatch) {
  const tpl = await gGetOpenFreeMapTileTemplate();
  const zNear = 12, maxNear = Math.pow(2, zNear) - 1;
  const zFar = 10, maxFar = Math.pow(2, zFar) - 1;
  const cNear = HikeMath.latLngToTilePx(obsLat, obsLng, zNear);
  const cFar = HikeMath.latLngToTilePx(obsLat, obsLng, zFar);

  // Phase 1: z=12 3x3 near tiles (~12 km, ~1.7m precision + small local peaks) + z=10 3x3 inner tiles (~40 km)
  const nearJobs = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = ((cNear.tx + dx) % (maxNear + 1) + (maxNear + 1)) % (maxNear + 1);
      const ty = Math.max(0, Math.min(maxNear, cNear.ty + dy));
      nearJobs.push(gLoadMvtPeakTile(tpl, zNear, tx, ty));
    }
  }
  const innerFarJobs = [];
  const outerFarJobs = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const tx = ((cFar.tx + dx) % (maxFar + 1) + (maxFar + 1)) % (maxFar + 1);
      const ty = Math.max(0, Math.min(maxFar, cFar.ty + dy));
      const isInner = Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
      if (isInner) innerFarJobs.push(gLoadMvtPeakTile(tpl, zFar, tx, ty));
      else outerFarJobs.push(() => gLoadMvtPeakTile(tpl, zFar, tx, ty));
    }
  }

  // Emit z=12 first, then z=10 inner, so high-precision z=12 coordinates win deduplication
  const p1Arrays = await Promise.all(nearJobs.concat(innerFarJobs));
  const p1 = [];
  for (let i = 0; i < p1Arrays.length; i++) {
    const a = p1Arrays[i];
    if (a && a.length) for (let j = 0; j < a.length; j++) p1.push(a[j]);
  }
  if (p1.length && typeof onBatch === 'function') onBatch(p1);

  // Phase 2: z=10 outer 16 tiles (~40-80 km distant alpine horizon)
  const p2Arrays = await Promise.all(outerFarJobs.map(fn => fn()));
  const p2 = [];
  for (let i = 0; i < p2Arrays.length; i++) {
    const a = p2Arrays[i];
    if (a && a.length) for (let j = 0; j < a.length; j++) p2.push(a[j]);
  }
  if (p2.length && typeof onBatch === 'function') onBatch(p2);
  return p1.concat(p2);
}

async function gFetchHorizonOsmTargets(obsLat, obsLng, onPartial) {
  const acc = [];
  const seen = new Set();
  const emitBatch = (items) => {
    if (!Array.isArray(items) || !items.length) return;
    let added = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || !it.name || !Number.isFinite(it.lat) || !Number.isFinite(it.lng)) continue;
      const k = String(it.name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '') +
        '|' + Math.round(it.lat * 250) + '|' + Math.round(it.lng * 250);
      if (seen.has(k)) continue;
      seen.add(k);
      acc.push(it);
      added++;
    }
    if (added && typeof onPartial === 'function') onPartial(acc.slice());
  };

  // Primary global sources: OpenFreeMap global vector tiles (22-78ms, zero rate limits, full OSM peaks) + Wikidata SPARQL
  await Promise.allSettled([
    gFetchOpenFreeMapPeaks(obsLat, obsLng, emitBatch).catch(() => {}),
    gFetchWikidataGlobalPeaks(obsLat, obsLng).then(emitBatch).catch(() => {})
  ]);

  // Last-resort fallback ONLY if primary global sources yielded nothing
  if (!acc.length) {
    const cosL = Math.max(0.25, Math.cos((obsLat * Math.PI) / 180));
    const dLat1 = 0.22, dLng1 = 0.22 / cosL;
    const bb1 = (obsLat - dLat1).toFixed(4) + ',' + (obsLng - dLng1).toFixed(4) + ',' + (obsLat + dLat1).toFixed(4) + ',' + (obsLng + dLng1).toFixed(4);
    const q1 = '[out:json][timeout:9];(node["natural"~"^(peak|volcano|hill|saddle)$"]["name"](' + bb1 + ');node["tourism"="viewpoint"]["name"](' + bb1 + ');node["natural"="mountain_range"]["name"](' + bb1 + '););out tags 600;';
    await Promise.allSettled([
      gFetchWikiGeoPeaksFallback(obsLat, obsLng).then(emitBatch).catch(() => {}),
      gQueryOverpassHoriz(q1, 8500).then(j => emitBatch(gParseOverpassHorizElements(j))).catch(() => {})
    ]);
  }

  if (acc.length) gSaveHorizOsmCache(obsLat, obsLng, acc);
  return acc;
}

function gHorizDirTxt(deg) {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 22.5) % 16];
}

function gHorizReproject() {
  if (!gHorizObs) return;
  if (!gHorizProfile && !gHorizDemDone) {
    gHorizTargets = [];
    gHorizDraw(false);
    return;
  }
  gHorizTargets = HikeMath.projectHorizonTargets(gHorizObs, gHorizRawTargets, gHorizProfile, {
    mode: gHorizMode,
    maxDistKm: 80,
    sampleElevFn: gSampleDemElev
  });
  const visCnt = gHorizTargets.filter(t => t.visible).length;
  if ($('hzVisCnt')) $('hzVisCnt').textContent = String(visCnt);
  gHorizDraw(true);
  if (gHorizDrawerMode === 'list') gHorizRenderDrawer();
}

function gHorizSyncFitBtn() {
  const b = $('hzMapFitBtn');
  if (b) b.classList.toggle('fit-on', !gHorizMapManualZoom);
}

function gHorizSyncMap(force = false) {
  if (!gHorizOn || !gHorizObs) return;
  const now = Date.now();
  if (!force && now - gHorizMapSyncAt < 75) return;
  gHorizMapSyncAt = now;
  if (!gHorizLayer) gHorizLayer = L.layerGroup().addTo(map);
  gHorizLayer.clearLayers();

  const obs = gHorizObs;
  const reachM = HikeMath.calcHorizonViewReachM(gHorizProfile, gHorizTargets, gHorizAz, gHorizFov);
  gHorizLastReachM = reachM;
  const half = gHorizFov / 2;
  const conePts = [[obs.lat, obs.lng]];
  for (let a = -half; a <= half; a += half / 6) {
    const pt = HikeMath.destinationPoint(obs.lat, obs.lng, reachM, gHorizAz + a);
    conePts.push([pt.lat, pt.lng]);
  }
  conePts.push([obs.lat, obs.lng]);
  L.polygon(conePts, {
    color: '#0284c7', weight: 1.8, opacity: 0.84,
    fillColor: '#0ea5e9', fillOpacity: 0.19, interactive: false
  }).addTo(gHorizLayer);

  // Center sighting ray extending strictly to visible horizon reach
  const rayEnd = HikeMath.destinationPoint(obs.lat, obs.lng, reachM, gHorizAz);
  L.polyline([[obs.lat, obs.lng], [rayEnd.lat, rayEnd.lng]], {
    color: '#fbbf24', weight: 1.5, opacity: 0.62, dashArray: '4 6', interactive: false
  }).addTo(gHorizLayer);

  // Strictly visible targets ONLY on the 2D map (up to 60 clickable dots across 360°)
  const mapPins = gHorizTargets.filter(t => t.visible).slice(0, 60);
  for (let i = 0; i < mapPins.length; i++) {
    const t = mapPins[i];
    const isL = gHorizLocked && t.name === gHorizLocked.name && Math.abs(t.azDeg - gHorizLocked.azDeg) < 0.5;
    if (isL) continue;
    const mk = L.circleMarker([t.lat, t.lng], {
      radius: gHorizMode === 'mountains' ? 5.2 : 4.2,
      color: '#0b1218', weight: 1.4,
      fillColor: gHorizMode === 'mountains' ? '#f59e0b' : '#9ad67f',
      fillOpacity: 0.88
    }).addTo(gHorizLayer);
    mk.on('click', () => {
      gHorizFollowComp = false;
      gHorizAz = t.azDeg;
      gHorizPitchOff = 0;
      gHorizSyncCompBtn();
      gHorizDraw(true);
    });
  }

  // Highlighted locked target + bright sightline
  if (gHorizLocked) {
    L.polyline([[obs.lat, obs.lng], [gHorizLocked.lat, gHorizLocked.lng]], {
      color: '#fbbf24', weight: 2.6, opacity: 0.94, dashArray: '6 5', interactive: false
    }).addTo(gHorizLayer);
    L.circleMarker([gHorizLocked.lat, gHorizLocked.lng], {
      radius: 7.5, color: '#0b1218', weight: 2,
      fillColor: '#fbbf24', fillOpacity: 0.98, interactive: false
    }).addTo(gHorizLayer);
  }

  // Observer point dot
  L.circleMarker([obs.lat, obs.lng], {
    radius: 6.5, color: '#ffffff', weight: 2.2,
    fillColor: '#0ea5e9', fillOpacity: 1, interactive: false
  }).addTo(gHorizLayer);

  if (force && !gHorizMapManualZoom) gHorizFrameMap();
}

function gHorizFrameMap() {
  if (!gHorizOn || !gHorizObs) return;
  const sz = map.getSize();
  const mapW = sz.x || 360, mapH = sz.y || 640;
  const obs = gHorizObs;
  const reachM = HikeMath.calcHorizonViewReachM(gHorizProfile, gHorizTargets, gHorizAz, gHorizFov);
  gHorizLastReachM = reachM;
  const half = gHorizFov / 2;

  // Bounding points of the unobstructed sight cone + locked target
  const pts = [
    L.latLng(obs.lat, obs.lng),
    (() => { const p = HikeMath.destinationPoint(obs.lat, obs.lng, reachM, gHorizAz - half); return L.latLng(p.lat, p.lng); })(),
    (() => { const p = HikeMath.destinationPoint(obs.lat, obs.lng, reachM, gHorizAz); return L.latLng(p.lat, p.lng); })(),
    (() => { const p = HikeMath.destinationPoint(obs.lat, obs.lng, reachM, gHorizAz + half); return L.latLng(p.lat, p.lng); })()
  ];
  if (gHorizLocked && gHorizLocked.visible) {
    pts.push(L.latLng(gHorizLocked.lat, gHorizLocked.lng));
  }

  // Visible bottom 44% map pane bounds (y: 58%..96%, x: 7%..86% leaving room for right +/- zoom buttons)
  const visTop = mapH * 0.585;
  const visBot = mapH * 0.96;
  const visLeft = mapW * 0.06;
  const visRight = mapW * 0.85;
  const visW = Math.max(80, visRight - visLeft);
  const visH = Math.max(80, visBot - visTop);
  const visCenterX = (visLeft + visRight) * 0.5;
  const visCenterY = (visTop + visBot) * 0.5;

  const refZ = 10;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const px = map.project(pts[i], refZ);
    if (px.x < minX) minX = px.x;
    if (px.x > maxX) maxX = px.x;
    if (px.y < minY) minY = px.y;
    if (px.y > maxY) maxY = px.y;
  }
  const spanX = Math.max(18, maxX - minX);
  const spanY = Math.max(18, maxY - minY);
  const scale = Math.min(visW / spanX, visH / spanY);
  const z = Math.max(7.2, Math.min(13.2, refZ + Math.log2(scale)));

  // Place bounding box midpoint directly at (visCenterX, visCenterY) inside the visible bottom 44% map pane
  const midLL = map.unproject(L.point((minX + maxX) * 0.5, (minY + maxY) * 0.5), refZ);
  const midAtZ = map.project(midLL, z);
  const dx = visCenterX - mapW * 0.5;
  const dy = visCenterY - mapH * 0.5;
  const centerLL = map.unproject(L.point(midAtZ.x - dx, midAtZ.y - dy), z);
  gHorizLastFrameAz = gHorizAz;
  gHorizFramingMap = true;
  try { map.setView(centerLL, z, { animate: false }); } finally { gHorizFramingMap = false; }
}

function gHorizMapZoom(dir) {
  if (!gHorizOn) return;
  if (dir === 0) {
    gHorizMapManualZoom = false;
    gHorizSyncFitBtn();
    gHorizFrameMap();
    return;
  }
  gHorizMapManualZoom = true;
  gHorizSyncFitBtn();
  const sz = map.getSize();
  const mapW = sz.x || 360, mapH = sz.y || 640;
  const visCenter = L.point(mapW * 0.5, mapH * 0.77);
  const anchorLL = map.containerPointToLatLng(visCenter);
  const curZ = map.getZoom();
  const nextZ = Math.max(7, Math.min(16, curZ + (dir > 0 ? 1 : -1)));
  if (Math.abs(nextZ - curZ) < 0.05) return;
  const pAtNext = map.project(anchorLL, nextZ);
  const dy = visCenter.y - mapH * 0.5;
  const nextCenter = map.unproject(L.point(pAtNext.x, pAtNext.y - dy), nextZ);
  gHorizFramingMap = true;
  try { map.setView(nextCenter, nextZ, { animate: false }); } finally { gHorizFramingMap = false; }
}

function gHorizSyncCompBtn() {
  const b = $('hzCompBtn');
  if (!b) return;
  b.classList.toggle('comp-on', gHorizFollowComp);
  b.innerHTML = gHorizFollowComp ? gIco('compass', 'sm') : gIco('hand', 'sm');
}

function gHorizUpdateFoot() {
  const nmEl = $('hzTgtName'), subEl = $('hzTgtSub');
  const bR = $('hzActRoute'), bN = $('hzActNav'), bI = $('hzActInfo');
  if (!nmEl || !subEl) return;
  const t = gHorizLocked;
  const reachKm = (gHorizLastReachM / 1000).toFixed(1);
  if (!t) {
    if (!gHorizProfile) {
      nmEl.textContent = 'Učitavam reljef i vrhove…';
    } else if (gHorizPlaced.length === 0 && gHorizExtraDots.length === 0) {
      nmEl.textContent = gHorizMode === 'mountains' ? 'Nema vidljivih planina' : 'Nema vidljivih vrhova';
    } else {
      nmEl.textContent = gHorizMode === 'mountains' ? 'Usmjeri ka vidljivoj planini' : 'Usmjeri ka vidljivom vrhu';
    }
    subEl.textContent = 'Azimut ' + Math.round(((gHorizAz % 360) + 360) % 360) + '° ' + gHorizDirTxt(gHorizAz) + ' · Pogled do ' + reachKm + ' km · Klizi za 360°';
    if (bR) bR.disabled = true;
    if (bN) bN.disabled = true;
    if (bI) bI.disabled = true;
    return;
  }
  const det = HikeMath.formatHorizonTargetDetails(t, gHorizObs);
  const extra = gHorizMode === 'peaks'
    ? (t.mountain ? '<small>(' + esc(t.mountain) + ')</small>' : '')
    : (t.peakName && t.peakName !== t.name ? '<small>vrh ' + esc(t.peakName) + '</small>' : '');
  nmEl.innerHTML = esc(t.name) + extra;
  const sign = det.relElevM >= 0 ? '+' : '−';
  subEl.textContent = det.typeLabel + ' · ' + det.eleM + ' m (' + sign + Math.abs(det.relElevM) + ' m) · ' + det.distTxt + ' · ' + det.azDeg + '° ' + det.dirTxt;
  if (bR) bR.disabled = false;
  if (bN) bN.disabled = false;
  if (bI) bI.disabled = false;
}

function gHzRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function gBuildHorizonPanoCanvas(profile) {
  if (!profile || !profile.visSpans) { gHorizPanoCvs = null; gHorizPanoMeta = null; return; }
  const vs = profile.visSpans;
  const W = profile.numRays || 1800;
  const H = (typeof window !== 'undefined' && window.innerWidth >= 768) ? 1080 : 760;
  const pMin = Math.min(-26, Math.floor(Number(profile.minAngle) || -8) - 20);
  const pMax = Math.max(30, Math.ceil(Number(profile.maxAngle) || 14) + 12);
  const pSpan = Math.max(24, pMax - pMin);

  if (!gHorizPanoCvs) gHorizPanoCvs = document.createElement('canvas');
  if (gHorizPanoCvs.width !== W || gHorizPanoCvs.height !== H) {
    gHorizPanoCvs.width = W;
    gHorizPanoCvs.height = H;
  }
  const pctx = gHorizPanoCvs.getContext('2d');
  const img = pctx.createImageData(W, H);
  const data = img.data;
  const { rayOffsets, angLo, angHi, distM, shade, flags } = vs;
  const angToPy = (a) => (1 - (a - pMin) / pSpan) * (H - 1);

  for (let r = 0; r < W; r++) {
    const iStart = rayOffsets[r];
    const iEnd = rayOffsets[r + 1];
    if (iEnd <= iStart) continue;
    for (let i = iStart; i < iEnd; i++) {
      const yBotF = angToPy(angLo[i]);
      const yTopF = angToPy(angHi[i]);
      const yTop = Math.max(0, Math.ceil(yTopF));
      const yBot = Math.min(H - 1, Math.floor(yBotF));
      const rgb = HikeMath.shadeHorizonTerrainPixel(distM[i], shade[i], false, false);
      for (let y = yTop; y <= yBot; y++) {
        const off = (y * W + r) * 4;
        data[off] = rgb[0];
        data[off + 1] = rgb[1];
        data[off + 2] = rgb[2];
        data[off + 3] = 255;
      }
      // Crisp ridge crest rim separating foreground ridge from mountain behind it
      if ((flags[i] & 1) && i > iStart) {
        const fgRgb = HikeMath.shadeHorizonTerrainPixel(distM[i - 1], shade[i - 1], false, true);
        const yEdge = Math.round(yBotF);
        if (yEdge >= 0 && yEdge < H) {
          const off = (yEdge * W + r) * 4;
          data[off] = fgRgb[0];
          data[off + 1] = fgRgb[1];
          data[off + 2] = fgRgb[2];
          data[off + 3] = 255;
        }
        if (yEdge + 1 >= 0 && yEdge + 1 < H) {
          const off2 = ((yEdge + 1) * W + r) * 4;
          data[off2] = Math.round((data[off2] + fgRgb[0]) * 0.5);
          data[off2 + 1] = Math.round((data[off2 + 1] + fgRgb[1]) * 0.5);
          data[off2 + 2] = Math.round((data[off2 + 2] + fgRgb[2]) * 0.5);
          data[off2 + 3] = 255;
        }
      }
      // Sub-pixel anti-aliased skyline rim at top of the ray
      if (flags[i] & 2) {
        const skyRgb = HikeMath.shadeHorizonTerrainPixel(distM[i], shade[i], true, false);
        if (yTop >= 0 && yTop < H) {
          const off = (yTop * W + r) * 4;
          data[off] = skyRgb[0];
          data[off + 1] = skyRgb[1];
          data[off + 2] = skyRgb[2];
          data[off + 3] = 255;
        }
        const yAA = yTop - 1;
        if (yAA >= 0 && yAA < H) {
          const cov = Math.max(0, Math.min(1, yTop - yTopF));
          if (cov > 0.04) {
            const offA = (yAA * W + r) * 4;
            data[offA] = skyRgb[0];
            data[offA + 1] = skyRgb[1];
            data[offA + 2] = skyRgb[2];
            data[offA + 3] = Math.round(cov * 255);
          }
        }
      }
    }
  }
  pctx.putImageData(img, 0, 0);
  gHorizPanoMeta = { w: W, h: H, pMin, pMax, pSpan };
}

function gHorizDraw(forceMap = false) {
  if (!gHorizOn) return;
  const cvs = $('gHorizCvs'), stg = $('hzStage');
  if (!cvs || !stg) return;
  const W = stg.clientWidth || 360, H = stg.clientHeight || 220;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cvs.width !== Math.round(W * dpr) || cvs.height !== Math.round(H * dpr)) {
    cvs.width = Math.round(W * dpr);
    cvs.height = Math.round(H * dpr);
  }
  const ctx = cvs.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);

  // STRICT 1:1 optical human-eye proportion (pxPerDegY === pxPerDegX — zero distortion!)
  const prof = gHorizProfile;
  const pr = HikeMath.calcHorizonPitchRange(prof, gHorizAz, gHorizFov, W, H, gHorizPitchOff);
  const pMin = pr.pMin, pMax = pr.pMax, pSpan = pr.pSpan;
  const topPad = 30, botPad = 14, plotH = Math.max(40, H - topPad - botPad);
  const angToY = (deg) => topPad + (1 - (deg - pMin) / pSpan) * plotH;
  const yToAng = (y) => pMin + (1 - (y - topPad) / plotH) * pSpan;

  const isDay = (document.body.dataset.theme || 'day') === 'day';

  // 1) Alpine sky gradient (crisp daylight blue in Alpski Dan, twilight dark in Night mode)
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  if (isDay) {
    sky.addColorStop(0, '#4f96cd');
    sky.addColorStop(0.46, '#8ac1e8');
    sky.addColorStop(0.84, '#d3e9f8');
    sky.addColorStop(1, '#c3d9e8');
  } else {
    sky.addColorStop(0, '#07111c');
    sky.addColorStop(0.46, '#102437');
    sky.addColorStop(0.84, '#1e3a4f');
    sky.addColorStop(1, '#0e1b24');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Subtle 0-degree eye-level horizon reference line
  const y0 = angToY(0);
  if (y0 > topPad + 6 && y0 < H - botPad) {
    ctx.save();
    ctx.strokeStyle = isDay ? 'rgba(15, 23, 42, 0.24)' : 'rgba(154, 214, 127, 0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(W, y0); ctx.stroke();
    ctx.restore();
  }

  // 2) Draw pre-shaded 360° 2.5D terrain panorama at 60 FPS with seamless North wraparound
  const halfFov = gHorizFov / 2;
  if (gHorizPanoCvs && gHorizPanoMeta) {
    const meta = gHorizPanoMeta;
    const visTopAng = yToAng(0);
    const visBotAng = yToAng(H);
    const clampTopAng = Math.min(meta.pMax, visTopAng);
    const clampBotAng = Math.max(meta.pMin, visBotAng);
    if (clampTopAng > clampBotAng) {
      const sy0 = (1 - (clampTopAng - meta.pMin) / meta.pSpan) * (meta.h - 1);
      const sy1 = (1 - (clampBotAng - meta.pMin) / meta.pSpan) * (meta.h - 1);
      const sh = Math.max(1, sy1 - sy0);
      const dy0 = angToY(clampTopAng);
      const dy1 = angToY(clampBotAng);
      const dh = Math.max(1, dy1 - dy0);

      const azLeft = (((gHorizAz - halfFov) % 360) + 360) % 360;
      const sx0 = (azLeft / 360) * meta.w;
      const sw = (gHorizFov / 360) * meta.w;

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (sx0 + sw <= meta.w) {
        ctx.drawImage(gHorizPanoCvs, sx0, sy0, sw, sh, 0, dy0, W, dh);
      } else {
        const sw1 = meta.w - sx0;
        const dw1 = (sw1 / sw) * W;
        ctx.drawImage(gHorizPanoCvs, sx0, sy0, sw1, sh, 0, dy0, dw1 + 0.5, dh);
        const sw2 = sw - sw1;
        if (sw2 > 0.05) {
          ctx.drawImage(gHorizPanoCvs, 0, sy0, sw2, sh, dw1, dy0, W - dw1, dh);
        }
      }
      // Fill solid dark valley base if user pitches below panorama floor
      if (dy1 < H) {
        ctx.fillStyle = '#0c1813';
        ctx.fillRect(0, dy1 - 1, W, H - dy1 + 2);
      }
      ctx.restore();
    }

    // Ultra-crisp retina anti-aliased alpine skyline contour line on top of the 2.5D relief
    if (prof && prof.skyline && prof.skyline.length) {
      const cols = Math.min(480, Math.max(180, Math.round(W * 0.45)));
      const skyPts = [];
      for (let c = 0; c <= cols; c++) {
        const az = gHorizAz - halfFov + (c / cols) * gHorizFov;
        const a = HikeMath.sampleHorizonRidgeAngle(prof, -1, az);
        if (a != null && a > -22) skyPts.push({ x: (c / cols) * W, y: angToY(a) });
      }
      if (skyPts.length >= 2) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(skyPts[0].x, skyPts[0].y);
        for (let i = 1; i < skyPts.length - 1; i++) {
          const mx = 0.5 * (skyPts[i].x + skyPts[i + 1].x);
          const my = 0.5 * (skyPts[i].y + skyPts[i + 1].y);
          ctx.quadraticCurveTo(skyPts[i].x, skyPts[i].y, mx, my);
        }
        const last = skyPts[skyPts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.strokeStyle = 'rgba(202, 232, 245, 0.42)';
        ctx.lineWidth = 1.05;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 3) Top compass tape (N / NE / E / SE / S / SW / W / NW + 5 deg ticks)
  ctx.fillStyle = isDay ? 'rgba(248, 251, 255, 0.90)' : 'rgba(8, 14, 20, 0.8)';
  ctx.fillRect(0, 0, W, 24);
  ctx.strokeStyle = isDay ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, 24); ctx.lineTo(W, 24); ctx.stroke();
  const startDeg = Math.floor((gHorizAz - halfFov) / 5) * 5;
  const endDeg = Math.ceil((gHorizAz + halfFov) / 5) * 5;
  const cardMap = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let d = startDeg; d <= endDeg; d += 5) {
    const x = W * 0.5 + ((d - gHorizAz) / gHorizFov) * W;
    if (x < -10 || x > W + 10) continue;
    const normD = ((d % 360) + 360) % 360;
    const card = cardMap[normD];
    if (card) {
      ctx.fillStyle = card === 'N' ? (isDay ? '#dc2626' : '#ff6b5e') : (isDay ? '#0f172a' : '#d8ece0');
      ctx.font = '700 11px ui-monospace, Menlo, monospace';
      ctx.fillText(card, x, 11);
      ctx.strokeStyle = card === 'N' ? (isDay ? '#dc2626' : '#ff6b5e') : (isDay ? 'rgba(15,23,42,0.45)' : 'rgba(216,236,224,0.5)');
      ctx.beginPath(); ctx.moveTo(x, 19); ctx.lineTo(x, 24); ctx.stroke();
    } else if (normD % 15 === 0) {
      ctx.fillStyle = isDay ? '#475569' : 'rgba(163, 185, 199, 0.72)';
      ctx.font = '600 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText(normD + '°', x, 11);
      ctx.strokeStyle = isDay ? 'rgba(71, 85, 105, 0.42)' : 'rgba(163, 185, 199, 0.38)';
      ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, 24); ctx.stroke();
    } else {
      ctx.strokeStyle = isDay ? 'rgba(71, 85, 105, 0.25)' : 'rgba(163, 185, 199, 0.24)';
      ctx.beginPath(); ctx.moveTo(x, 21); ctx.lineTo(x, 24); ctx.stroke();
    }
  }

  // Center sighting crosshair line + live azimuth badge
  ctx.save();
  ctx.strokeStyle = isDay ? 'rgba(217, 119, 6, 0.55)' : 'rgba(251, 191, 36, 0.36)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([3, 4]);
  ctx.beginPath(); ctx.moveTo(W * 0.5, 24); ctx.lineTo(W * 0.5, H); ctx.stroke();
  ctx.restore();
  const azBadge = Math.round(((gHorizAz % 360) + 360) % 360) + '° ' + gHorizDirTxt(gHorizAz);
  ctx.fillStyle = isDay ? '#15803d' : '#182b20';
  ctx.strokeStyle = isDay ? '#14532d' : '#6db36f';
  ctx.lineWidth = 1.1;
  gHzRoundRect(ctx, W * 0.5 - 34, 3, 68, 18, 5);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = isDay ? '#ffffff' : '#eafce9';
  ctx.font = '700 10.5px ui-monospace, Menlo, monospace';
  ctx.fillText(azBadge, W * 0.5, 12.5);

  // 4) Anti-collided strictly-visible peaks/mountains snapped 0.00px onto the continuous 2.5D terrain surface
  const layout = HikeMath.layoutHorizonLabels(gHorizTargets, gHorizAz, gHorizFov, W, H, pMin, pMax);
  const snapTo25D = (it) => {
    const rawAng = Number.isFinite(Number(it.anchorAngleDeg)) ? Number(it.anchorAngleDeg) : Number(it.elevAngleDeg);
    const skyAng = prof ? HikeMath.sampleHorizonRidgeAngle(prof, -1, it.azDeg) : null;
    const effAng = skyAng != null ? Math.min(rawAng, skyAng) : rawAng;
    if (effAng < pMin - 0.6 || effAng > pMax + 0.6) return null;
    it.y = Math.max(topPad + 2, Math.min(H - botPad, angToY(effAng)));
    if (it.ly != null && it.ly > it.y - 16) it.ly = Math.max(topPad + 12, it.y - 18);
    return it;
  };
  const snapped = [];
  for (let i = 0; i < layout.placed.length; i++) {
    const ok = snapTo25D({ ...layout.placed[i] });
    if (ok) snapped.push(ok);
  }
  const snappedExtra = [];
  const rawExtra = Array.isArray(layout.extraDots) ? layout.extraDots : [];
  for (let i = 0; i < rawExtra.length; i++) {
    const ok = snapTo25D({ ...rawExtra[i] });
    if (ok) snappedExtra.push(ok);
  }
  gHorizPlaced = snapped;
  gHorizExtraDots = snappedExtra;
  gHorizLocked = snapped.find(p => p.isLocked) || snappedExtra.find(p => p.isLocked) || null;

  // Draw clickable small diamonds for extra visible in-view peaks/hills whose text pill didn't fit
  const isMtnMode = gHorizMode === 'mountains';
  for (let i = 0; i < snappedExtra.length; i++) {
    const it = snappedExtra[i];
    ctx.save();
    const r = it.isLocked ? 4.4 : 2.9;
    ctx.fillStyle = it.isLocked ? '#fbbf24' : (isMtnMode ? 'rgba(245, 158, 11, 0.85)' : 'rgba(154, 214, 127, 0.85)');
    ctx.strokeStyle = '#091118';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(it.x, it.y - r);
    ctx.lineTo(it.x + r, it.y);
    ctx.lineTo(it.x, it.y + r);
    ctx.lineTo(it.x - r, it.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Draw non-locked first, locked last on top
  const drawOrder = gHorizPlaced.slice().sort((a, b) => (a.isLocked ? 1 : 0) - (b.isLocked ? 1 : 0));
  for (let i = 0; i < drawOrder.length; i++) {
    const it = drawOrder[i];
    const isL = it.isLocked;
    const isMtn = gHorizMode === 'mountains';
    const depthAlpha = isL ? 1 : (it.depthBand <= 2 ? 0.96 : 0.85);

    ctx.save();
    ctx.globalAlpha = depthAlpha;
    // Crisp leader line straight down from pill bottom to exact 2.5D summit diamond
    ctx.strokeStyle = isL ? (isDay ? '#d97706' : '#fbbf24') : (isMtn ? (isDay ? '#b45309' : 'rgba(245, 158, 11, 0.72)') : (isDay ? 'rgba(21, 128, 61, 0.85)' : 'rgba(154, 214, 127, 0.72)'));
    ctx.lineWidth = isL ? 1.6 : 1.1;
    ctx.beginPath();
    ctx.moveTo(it.lx, it.ly + 9);
    ctx.lineTo(it.x, it.y);
    ctx.stroke();

    // Ridge-glued summit diamond with high-contrast halo
    const r = isL ? 4.6 : (it.depthBand <= 1 ? 3.8 : 3.2);
    ctx.fillStyle = isL ? '#f59e0b' : (isMtn ? '#d97706' : (isDay ? '#16a34a' : '#9ad67f'));
    ctx.strokeStyle = isDay ? '#ffffff' : '#091118';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(it.x, it.y - r);
    ctx.lineTo(it.x + r, it.y);
    ctx.lineTo(it.x, it.y + r);
    ctx.lineTo(it.x - r, it.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Label pill (adaptive larger crisp type on PC/wide screens)
    const wide = W >= 620;
    const txt = it.name + ' · ' + it.eleM + 'm';
    const clipTxt = txt.length > (wide ? 26 : 20) ? it.name.slice(0, wide ? 17 : 12) + '… ' + it.eleM + 'm' : txt;
    const pillH = wide ? 22 : 20;
    ctx.font = (isL ? (wide ? '700 12.5px' : '700 11.5px') : (wide ? '600 11.5px' : '600 10.5px')) + ' system-ui, -apple-system, sans-serif';
    const tw = Math.min(wide ? 196 : 152, ctx.measureText(clipTxt).width + 14);
    const bx = Math.max(4, Math.min(W - tw - 4, it.lx - tw / 2));
    const by = it.ly - pillH / 2;
    if (isDay) {
      ctx.fillStyle = isL ? 'rgba(254, 243, 199, 0.96)' : 'rgba(255, 255, 255, 0.93)';
      ctx.strokeStyle = isL ? '#d97706' : (isMtn ? '#d97706' : '#16a34a');
    } else {
      ctx.fillStyle = isL ? 'rgba(26, 44, 24, 0.96)' : 'rgba(10, 18, 26, 0.9)';
      ctx.strokeStyle = isL ? '#fbbf24' : (isMtn ? 'rgba(245, 158, 11, 0.62)' : 'rgba(154, 214, 127, 0.56)');
    }
    ctx.lineWidth = isL ? 1.6 : 1.1;
    gHzRoundRect(ctx, bx, by, tw, pillH, 6);
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = isDay ? (isL ? '#78350f' : '#0f172a') : (isL ? '#fffbeb' : '#eef7f1');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clipTxt, bx + tw / 2, by + pillH / 2 + 0.5);
    ctx.restore();
  }
  ctx.restore();

  gHorizSyncMap(forceMap);
  gHorizUpdateFoot();
}

function gHorizOnHeading(deg) {
  if (!gHorizOn || !gHorizFollowComp || !Number.isFinite(deg)) return;
  gHorizAz = ((deg % 360) + 360) % 360;
  const dAz = Math.abs((((gHorizAz - gHorizLastFrameAz) % 360) + 540) % 360 - 180);
  gHorizDraw(dAz >= 16);
}

function gHorizSetMode(m) {
  gHorizMode = m === 'mountains' ? 'mountains' : 'peaks';
  gHorizPitchOff = 0;
  if ($('hzModePeaks')) {
    $('hzModePeaks').classList.toggle('on', gHorizMode === 'peaks');
    $('hzModePeaks').setAttribute('aria-selected', gHorizMode === 'peaks' ? 'true' : 'false');
  }
  if ($('hzModeMtn')) {
    $('hzModeMtn').classList.toggle('on', gHorizMode === 'mountains');
    $('hzModeMtn').setAttribute('aria-selected', gHorizMode === 'mountains' ? 'true' : 'false');
  }
  gHorizReproject();
}

function gHorizToggleCompass() {
  gHorizFollowComp = !gHorizFollowComp;
  if (gHorizFollowComp) {
    compassListen();
    if (Number.isFinite(hdg)) gHorizAz = ((hdg % 360) + 360) % 360;
  }
  gHorizSyncCompBtn();
  gHorizDraw(true);
}

function gHorizNudge(deltaDeg) {
  gHorizFollowComp = false;
  gHorizAz = (((gHorizAz + deltaDeg) % 360) + 360) % 360;
  gHorizSyncCompBtn();
  gHorizDraw(true);
}

function gHorizGloveItems(zone) {
  const hz = $('gHoriz');
  if (!hz || !gHorizOn) return [];
  const vis = el => {
    if (!el || el.disabled) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  };
  if (zone === 'drawer') {
    const dr = $('hzDrawer');
    if (!dr || !gHorizDrawerMode) return [];
    return [...dr.querySelectorAll('.hzInfoActs button, .hzDrTabs button, .hzListRow')].filter(vis);
  }
  if (zone === 'acts') {
    return [$('hzActRoute'), $('hzActNav'), $('hzActInfo')].filter(vis);
  }
  if (zone === 'head') {
    return [$('hzModePeaks'), $('hzModeMtn'), $('hzListBtn'), $('hzCompBtn')].filter(vis);
  }
  return [];
}

function gHorizGloveRenderFocus() {
  const hz = $('gHoriz');
  if (!hz) return;
  hz.querySelectorAll('.g-sel').forEach(el => el.classList.remove('g-sel'));
  if (!gHorizOn || (typeof gTouchMode !== 'undefined' && gTouchMode)) return;
  const zone = gHorizDrawerMode ? 'drawer' : gHorizGloveZone;
  if (zone === 'pano') return;
  const items = gHorizGloveItems(zone);
  if (!items.length) {
    if (!gHorizDrawerMode) gHorizGloveZone = 'pano';
    return;
  }
  gHorizGloveIdx = ((gHorizGloveIdx % items.length) + items.length) % items.length;
  const el = items[gHorizGloveIdx];
  el.classList.add('g-sel');
  try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
}

function gHorizGloveKey(k, fast = false) {
  if (gHorizDrawerMode) {
    if (k === 'back') { gBeep(false); gHorizCloseDrawer(); return; }
    const items = gHorizGloveItems('drawer');
    if (!items.length) return;
    if (k === 'up' || k === 'left') { gBeep(false); gHorizGloveIdx = (gHorizGloveIdx - 1 + items.length) % items.length; gHorizGloveRenderFocus(); return; }
    if (k === 'down' || k === 'right') { gBeep(false); gHorizGloveIdx = (gHorizGloveIdx + 1) % items.length; gHorizGloveRenderFocus(); return; }
    if (k === 'ok') { gBeep(true); items[Math.max(0, Math.min(items.length - 1, gHorizGloveIdx))].click(); return; }
    return;
  }
  if (k === 'zin') { gBeep(false); gHorizMapZoom(1); return; }
  if (k === 'zout') { gBeep(false); gHorizMapZoom(-1); return; }

  if (gHorizGloveZone === 'acts') {
    const acts = gHorizGloveItems('acts');
    if (!acts.length) { gHorizGloveZone = 'pano'; gHorizGloveRenderFocus(); }
    else {
      if (k === 'left') { gBeep(false); gHorizGloveIdx = (gHorizGloveIdx - 1 + acts.length) % acts.length; gHorizGloveRenderFocus(); return; }
      if (k === 'right') { gBeep(false); gHorizGloveIdx = (gHorizGloveIdx + 1) % acts.length; gHorizGloveRenderFocus(); return; }
      if (k === 'ok') { gBeep(true); acts[Math.max(0, Math.min(acts.length - 1, gHorizGloveIdx))].click(); return; }
      if (k === 'up' || k === 'back') { gBeep(false); gHorizGloveZone = 'pano'; gHorizGloveRenderFocus(); return; }
      if (k === 'down') { gBeep(false); gHorizGloveIdx = (gHorizGloveIdx + 1) % acts.length; gHorizGloveRenderFocus(); return; }
      return;
    }
  }

  if (gHorizGloveZone === 'head') {
    const head = gHorizGloveItems('head');
    if (!head.length) { gHorizGloveZone = 'pano'; gHorizGloveRenderFocus(); }
    else {
      if (k === 'left') { gBeep(false); gHorizGloveIdx = (gHorizGloveIdx - 1 + head.length) % head.length; gHorizGloveRenderFocus(); return; }
      if (k === 'right') { gBeep(false); gHorizGloveIdx = (gHorizGloveIdx + 1) % head.length; gHorizGloveRenderFocus(); return; }
      if (k === 'ok') { gBeep(true); head[Math.max(0, Math.min(head.length - 1, gHorizGloveIdx))].click(); gHorizGloveRenderFocus(); return; }
      if (k === 'down' || k === 'back') { gBeep(false); gHorizGloveZone = 'pano'; gHorizGloveRenderFocus(); return; }
      if (k === 'up') { gBeep(false); gHorizGloveIdx = (gHorizGloveIdx - 1 + head.length) % head.length; gHorizGloveRenderFocus(); return; }
      return;
    }
  }

  // Default zone: 'pano' — pan 360° with left/right, step down to Ruta/Vodi/Info, step up to header controls
  if (k === 'back') { gBeep(false); gCloseHorizon(); return; }
  if (k === 'left') { gBeep(false); gHorizNudge(-(fast ? 10 : 5)); return; }
  if (k === 'right') { gBeep(false); gHorizNudge(fast ? 10 : 5); return; }
  if (k === 'down') {
    const acts = gHorizGloveItems('acts');
    if (acts.length) {
      gBeep(false); gHorizGloveZone = 'acts'; gHorizGloveIdx = 0; gHorizGloveRenderFocus();
    } else {
      gBeep(true); gHorizSetMode(gHorizMode === 'peaks' ? 'mountains' : 'peaks');
    }
    return;
  }
  if (k === 'up') {
    const head = gHorizGloveItems('head');
    if (head.length) {
      gBeep(false); gHorizGloveZone = 'head'; gHorizGloveIdx = 0; gHorizGloveRenderFocus();
    }
    return;
  }
  if (k === 'ok') {
    const acts = gHorizGloveItems('acts');
    if (acts.length) {
      gBeep(true); gHorizGloveZone = 'acts'; gHorizGloveIdx = 0; gHorizGloveRenderFocus();
    } else {
      gBeep(true); gHorizToggleCompass();
    }
  }
}

function gHorizCloseDrawer() {
  gHorizDrawerMode = '';
  gHorizDetailTgt = null;
  const dr = $('hzDrawer');
  if (dr) { dr.classList.remove('on'); dr.setAttribute('aria-hidden', 'true'); }
  if ($('hzListBtn')) $('hzListBtn').classList.remove('on');
  gHorizGloveZone = 'pano';
  gHorizGloveIdx = 0;
  gHorizGloveRenderFocus();
}

function gHorizToggleList() {
  if (gHorizDrawerMode === 'list') { gHorizCloseDrawer(); return; }
  gHorizDrawerMode = 'list';
  gHorizRenderDrawer();
}

function gHorizSetListTab(tab) {
  gHorizListTab = tab === 'all' ? 'all' : 'view';
  gHorizRenderDrawer();
}

function gHorizOpenDetail(customTgt = null) {
  const t = customTgt || gHorizLocked;
  if (!t) return;
  gHorizDetailTgt = t;
  gHorizDrawerMode = 'detail';
  gHorizRenderDrawer();
}

function gHorizPickFromList(idx, tab) {
  const vl = HikeMath.buildHorizonVisibleList(gHorizTargets, gHorizAz, gHorizFov);
  const arr = tab === 'all' ? vl.allVisible : vl.inView;
  const t = arr[idx];
  if (!t) return;
  gHorizCloseDrawer();
  gHorizFollowComp = false;
  gHorizAz = t.azDeg;
  gHorizPitchOff = 0;
  gHorizSyncCompBtn();
  gHorizDraw(true);
}

function gHorizRenderDrawer() {
  const dr = $('hzDrawer');
  if (!dr || !gHorizDrawerMode) return;
  if ($('hzListBtn')) $('hzListBtn').classList.toggle('on', gHorizDrawerMode === 'list');
  if (gHorizDrawerMode === 'detail' && gHorizDetailTgt) {
    const t = gHorizDetailTgt;
    const det = HikeMath.formatHorizonTargetDetails(t, gHorizObs);
    const relSign = det.relElevM >= 0 ? '+' : '−';
    const subMtn = gHorizMode === 'peaks'
      ? (t.mountain ? 'Planina / masiv: ' + esc(t.mountain) : '')
      : (t.peakName && t.peakName !== t.name ? 'Najviši vrh: ' + esc(t.peakName) : '');
    dr.innerHTML =
      '<div class="hzDrHd">' +
        '<b><span class="hzBadge">' + esc(det.typeLabel) + '</span>' + esc(t.name) + '</b>' +
      '</div>' +
      '<div class="hzDrBody">' +
        (subMtn ? '<div class="hzInfoSub">' + subMtn + '</div>' : '') +
        '<div class="hzInfoGrid">' +
          '<div class="hzInfoBox"><span>Nadmorska visina</span><b>' + det.eleM + ' m (' + relSign + Math.abs(det.relElevM) + ' m)</b></div>' +
          '<div class="hzInfoBox"><span>Udaljenost (zračno)</span><b>' + esc(det.distTxt) + '</b></div>' +
          '<div class="hzInfoBox"><span>Azimut / Pravac</span><b>' + det.azDeg + '° ' + esc(det.dirTxt) + '</b></div>' +
          '<div class="hzInfoBox"><span>Ugao / Nagib</span><b>' + (det.elevAngleDeg >= 0 ? '+' : '') + det.elevAngleDeg.toFixed(1) + '° · ' + (det.gradePct >= 0 ? '+' : '') + det.gradePct + '%</b></div>' +
          '<div class="hzInfoBox"><span>Sloj dubine</span><b>' + esc(det.depthLabel) + '</b></div>' +
          '<div class="hzInfoBox"><span>Okvirno pješke</span><b>' + (det.estHikeTxt ? esc(det.estHikeTxt) : 'Daleki horizont') + '</b></div>' +
        '</div>' +
        '<div class="hzInfoSub">GPS: ' + esc(det.coordsTxt) + '</div>' +
        '<div class="hzInfoActs">' +
          '<button onclick="gHorizAct(\'route\', gHorizDetailTgt)">' + gIco('route', 'xs') + ' Ruta do vrha</button>' +
          '<button class="sec" onclick="gHorizAct(\'nav\', gHorizDetailTgt)">' + gIco('nav', 'xs') + ' Vodi pravcem</button>' +
          '<button class="sec" onclick="gHorizAct(\'wx\', gHorizDetailTgt)">' + gIco('cloudSun', 'xs') + ' Vrijeme gore</button>' +
          '<button class="sec" onclick="gHorizAct(\'mark\', gHorizDetailTgt)">' + gIco('pin', 'xs') + ' Spremi marker</button>' +
        '</div>' +
      '</div>';
  } else {
    const vl = HikeMath.buildHorizonVisibleList(gHorizTargets, gHorizAz, gHorizFov);
    if (gHorizListTab === 'view' && vl.inViewCount === 0 && vl.totalCount > 0) gHorizListTab = 'all';
    const items = gHorizListTab === 'all' ? vl.allVisible : vl.inView;
    const rowsHtml = items.length ? items.map((t, idx) => {
      const det = HikeMath.formatHorizonTargetDetails(t, gHorizObs);
      const sign = det.relElevM >= 0 ? '+' : '−';
      const parent = gHorizMode === 'peaks' && t.mountain ? ' · ' + esc(t.mountain) : (gHorizMode === 'mountains' && t.peakName && t.peakName !== t.name ? ' · vrh ' + esc(t.peakName) : '');
      return '<button class="hzListRow' + (t.inView ? ' in-view' : '') + '" onclick="gHorizPickFromList(' + idx + ',\'' + gHorizListTab + '\')">' +
        '<div class="hzListRowMain">' +
          '<b><span class="hzBadge">' + esc(det.typeLabel) + '</span>' + esc(t.name) + '</b>' +
          '<small>' + det.eleM + ' m (' + sign + Math.abs(det.relElevM) + ' m)' + parent + '</small>' +
        '</div>' +
        '<div class="hzListRowR">' + esc(det.distTxt) + '<span>' + det.azDeg + '° ' + esc(det.dirTxt) + '</span></div>' +
      '</button>';
    }).join('') : '<div class="hzInfoSub" style="padding:12px 2px">Nema vidljivih ' + (gHorizMode === 'mountains' ? 'planina' : 'vrhova') + ' u ovom prikazu.</div>';

    dr.innerHTML =
      '<div class="hzDrHd">' +
        '<b>Vidljivi ' + (gHorizMode === 'mountains' ? 'masivi' : 'vrhovi i brda') + '</b>' +
        '<div class="hzDrTabs">' +
          '<button class="hzDrTab' + (gHorizListTab === 'view' ? ' on' : '') + '" onclick="gHorizSetListTab(\'view\')">U kadru (' + vl.inViewCount + ')</button>' +
          '<button class="hzDrTab' + (gHorizListTab === 'all' ? ' on' : '') + '" onclick="gHorizSetListTab(\'all\')">Svih 360° (' + vl.totalCount + ')</button>' +
        '</div>' +
      '</div>' +
      '<div class="hzDrBody">' + rowsHtml + '</div>';
  }
  dr.classList.add('on');
  dr.setAttribute('aria-hidden', 'false');
  gHorizGloveIdx = 0;
  gHorizGloveRenderFocus();
}

function gHorizAct(kind, customTgt = null) {
  const t = customTgt || gHorizLocked;
  if (!t) return;
  const ll = L.latLng(t.lat, t.lng);
  const fullName = gHorizMode === 'peaks' && t.mountain ? t.name + ' (' + t.mountain + ')' : t.name;
  gCloseHorizon();
  if (kind === 'route') {
    routeToPoint(ll, fullName);
  } else if (kind === 'nav') {
    navTo(ll, fullName);
    gUpdateCross(); gTickHud();
  } else if (kind === 'wx') {
    gOpenWeather(ll, fullName);
  } else if (kind === 'mark') {
    markForm({ lat: t.lat, lng: t.lng, name: fullName, cat: t.subKind === 'viewpoint' ? 'vidikovac' : 'vrh' });
  }
}

async function gOpenHorizon(customPt = null, customLabel = '') {
  if (typeof gMenuClose === 'function') gMenuClose();
  sheet(); closeSearch();
  if (calOn) calToggle(false);
  if (typeof gTerrain3dIsActive === 'function' && gTerrain3dIsActive() && typeof gTerrain3dExit === 'function') {
    gTerrain3dExit(true, true);
  }
  const pt = customPt || (me ? me : map.getCenter());
  const isMe = !customPt && !!me;
  const initEle = isMe && meAlt != null && isFinite(meAlt) ? Math.round(meAlt) : null;
  gHorizObs = { lat: pt.lat, lng: pt.lng, ele: initEle, label: customLabel || (isMe ? 'Moja lokacija' : fmtLL(pt)) };
  gHorizOn = true;
  const initZ = HikeMath.calcHorizonZoomFov(G_HORIZ_FOV, G_HORIZ_DEFAULT_ZOOM);
  gHorizZoom = initZ.zoom;
  gHorizFov = initZ.fovDeg;
  gHorizGloveZone = 'pano';
  gHorizGloveIdx = 0;
  gHorizPitchOff = 0;
  gHorizPanoCvs = null;
  gHorizPanoMeta = null;
  gHorizMapManualZoom = false;
  gHorizDemDone = false;
  gHorizCloseDrawer();
  gHorizSyncFitBtn();
  gHorizProfile = null;
  // Seed immediately with user markers + offline points + permanently cached OSM peaks for instant 0ms display!
  const cachedOsm = gLoadHorizOsmCache(pt.lat, pt.lng) || [];
  gHorizRawTargets = gCollectLocalHorizonTargets().concat(cachedOsm);
  gHorizTargets = [];
  gHorizPlaced = [];
  gHorizExtraDots = [];
  gHorizLocked = null;
  if ($('hzVisCnt')) $('hzVisCnt').textContent = '0';
  gHorizPrevMapRot = mapRot;
  gHorizPrevLocLock = locLock;
  locLock = false;
  if (mapRot) setMapRot(false);
  document.body.classList.add('horiz-on');
  $('gHoriz').classList.add('on');
  gHorizFollowComp = !!(gotOri || gpsMode);
  gHorizAz = Number.isFinite(hdg) && (gotOri || gpsMode) ? ((hdg % 360) + 360) % 360 : 295;
  gHorizSyncCompBtn();
  gHorizSetMode(gHorizMode);
  if ($('hzObsTxt')) $('hzObsTxt').textContent = gHorizObs.label + (initEle != null ? ' · ' + initEle + ' m' : '');
  if ($('hzLoad')) { $('hzLoad').textContent = 'Učitavam 2.5D reljef…'; $('hzLoad').classList.add('on'); }
  gUpdateCross(); gTickHud();
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  setTimeout(() => { map.invalidateSize(); gHorizFrameMap(); gHorizDraw(true); }, 40);
  if (gotOri || window.DeviceOrientationEvent) { try { compassListen(); } catch (e) {} }

  const seq = ++gHorizReqSeq;
  let autoAimed = false;
  const rebuildProfile = (allowAutoAim) => {
    if (seq !== gHorizReqSeq || !gHorizOn) return;
    const demObsEle = gSampleDemElev(pt.lat, pt.lng);
    if (demObsEle != null && Number.isFinite(demObsEle)) {
      gHorizObs.ele = Math.round(demObsEle);
      if ($('hzObsTxt')) $('hzObsTxt').textContent = gHorizObs.label + ' · ' + gHorizObs.ele + ' m';
    }
    const isPcWide = typeof window !== 'undefined' && window.innerWidth >= 768;
    gHorizProfile = HikeMath.computeHorizonProfile(pt.lat, pt.lng, gHorizObs.ele || 350, gSampleDemElev, {
      numRays: isPcWide ? 2400 : 1800, eyeHeightM: 2, maxDistM: 80000
    });
    gBuildHorizonPanoCanvas(gHorizProfile);
    gHorizReproject();
    if (allowAutoAim && !autoAimed && !gHorizFollowComp && gHorizTargets.length) {
      const bestVis = gHorizTargets.find(t => t.visible);
      if (bestVis) { autoAimed = true; gHorizAz = bestVis.azDeg; gHorizDraw(true); }
    }
  };

  // 2-phase dual-res DEM (z=12 3x3 + z=10 3x3 instant -> z=10 outer 80 km) & global 2-stage Overpass + Wiki fallback
  const demPromise = gLoadDemGridProgressive(pt.lat, pt.lng, () => {
    if (seq !== gHorizReqSeq || !gHorizOn) return;
    gHorizDemDone = true;
    rebuildProfile(true);
    if ($('hzLoad')) $('hzLoad').textContent = 'Dopunjavam dalji horizont (80 km)…';
  }).then(ok => {
    if (seq !== gHorizReqSeq || !gHorizOn) return;
    gHorizDemDone = true;
    if (ok) rebuildProfile(true);
    else gHorizReproject();
    if ($('hzLoad')) $('hzLoad').classList.remove('on');
  }).catch(() => {
    gHorizDemDone = true;
    gHorizReproject();
    if (seq === gHorizReqSeq && $('hzLoad')) $('hzLoad').classList.remove('on');
  });

  const osmPromise = gFetchHorizonOsmTargets(pt.lat, pt.lng, partialList => {
    if (seq !== gHorizReqSeq || !gHorizOn || !Array.isArray(partialList) || !partialList.length) return;
    gHorizRawTargets = gCollectLocalHorizonTargets().concat(partialList);
    if (gHorizProfile || gHorizDemDone) gHorizReproject();
  }).then(osmList => {
    if (seq !== gHorizReqSeq || !gHorizOn) return;
    if (Array.isArray(osmList) && osmList.length) {
      gHorizRawTargets = gCollectLocalHorizonTargets().concat(osmList);
      if (gHorizProfile || gHorizDemDone) gHorizReproject();
    }
  }).catch(() => {});

  await Promise.allSettled([demPromise, osmPromise]);
  if (seq === gHorizReqSeq && gHorizOn && $('hzLoad')) {
    $('hzLoad').classList.remove('on');
  }
}

function gCloseHorizon() {
  if (!gHorizOn) return;
  gHorizOn = false;
  gHorizReqSeq++;
  gHorizCloseDrawer();
  document.body.classList.remove('horiz-on');
  $('gHoriz').classList.remove('on');
  if (gHorizLayer) { gHorizLayer.clearLayers(); map.removeLayer(gHorizLayer); gHorizLayer = null; }
  if (gHorizPrevMapRot) setMapRot(true);
  if (gHorizPrevLocLock && me) { locLock = true; markAutoZoom(650); centerOnMe(Math.max(map.getZoom(), 14), false); }
  setTimeout(() => map.invalidateSize(), 40);
  gUpdateCross(); gTickHud();
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
}

// Pointer drag (1:1 horizontal 360° + vertical pitch look) & click-to-lock on fixed 1.7x Horizon canvas
(() => {
  const stg = $('hzStage');
  if (!stg) return;
  let dragging = false, startX = 0, startY = 0, startAz = 0, startPitch = 0, moved = false;
  stg.addEventListener('pointerdown', e => {
    if (!gHorizOn || e.target.closest('button')) return;
    dragging = true; moved = false;
    startX = e.clientX; startY = e.clientY;
    startAz = gHorizAz; startPitch = gHorizPitchOff;
    try { stg.setPointerCapture(e.pointerId); } catch (err) {}
  });
  stg.addEventListener('pointermove', e => {
    if (!gHorizOn || !dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 4) moved = true;
    if (!moved) return;
    gHorizFollowComp = false;
    gHorizSyncCompBtn();
    const W = stg.clientWidth || 360;
    gHorizAz = (((startAz - (dx / W) * gHorizFov) % 360) + 360) % 360;
    gHorizPitchOff = Math.max(-14, Math.min(18, startPitch + (dy / W) * gHorizFov));
    gHorizDraw(false);
  });
  const endDrag = e => {
    if (!dragging) return;
    dragging = false;
    const tapPool = gHorizPlaced.concat(gHorizExtraDots);
    if (!moved && gHorizOn && tapPool.length) {
      const rect = stg.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      let best = null, bestD = 42;
      for (let i = 0; i < tapPool.length; i++) {
        const it = tapPool[i];
        const dDot = Math.hypot(px - it.x, py - it.y);
        const dLbl = it.lx != null && it.ly != null ? Math.hypot(px - it.lx, py - it.ly) : Infinity;
        const d = Math.min(dLbl, dDot);
        if (d < bestD) { bestD = d; best = it; }
      }
      if (best) {
        const alreadyLocked = gHorizLocked && best.name === gHorizLocked.name && Math.abs(best.azDeg - gHorizLocked.azDeg) < 0.4;
        if (alreadyLocked) {
          gHorizOpenDetail(best);
        } else {
          gHorizFollowComp = false;
          gHorizAz = best.azDeg;
          gHorizPitchOff = 0;
          gHorizSyncCompBtn();
          gHorizDraw(true);
        }
      }
    } else if (moved) {
      gHorizSyncMap(true);
    }
  };
  stg.addEventListener('pointerup', endDrag);
  stg.addEventListener('pointercancel', endDrag);
  stg.addEventListener('dblclick', () => {
    if (!gHorizOn) return;
    if (Math.abs(gHorizPitchOff) > 0.2) { gHorizPitchOff = 0; gHorizDraw(false); }
  });
  addEventListener('resize', () => { if (gHorizOn) gHorizDraw(true); });
  map.on('zoomstart', () => { if (gHorizOn && !gHorizFramingMap) { gHorizMapManualZoom = true; gHorizSyncFitBtn(); } });
})();
