// ViaPeak — Core: IndexedDB, Map, Offline Vector MVT Engine, Geo, GPS & Tools
import {
  coreState,
  LAY,
  CARD,
  initCorePersistedState,
  $,
  esc,
  rad,
  deg,
  dist,
  bearing,
  brg,
  fmtD,
  fmtLL,
  fmtT,
  asc,
  stats,
  setRotOrig,
  markAutoZoom,
  toggleAutoZoom
} from './core/state.js';

initCorePersistedState();

// Live window.* state contract (24 externally mutable properties — zero TDZ)
for (const key of [
  'trailsOn', 'mapRot', 'mapAng', 'mapRotDeg', 'rotSnapT', 'locLock',
  'lastProfData', 'me', 'meMarker', 'meCircle', 'follow', 'mode',
  'meCourse', 'meCourseAt', 'lastGpsSpeedMps', 'gpsWasHidden',
  'gAutoZoom', 'gAutoZoomState', 'gAutoZoomUntil', 'gAutoZoomPauseUntil',
  'rCenter', 'bStart', 'token', 'gRadProt'
]) {
  Object.defineProperty(window, key, {
    get: () => coreState[key],
    set: v => { coreState[key] = v; },
    configurable: true,
    enumerable: true
  });
}

const G_ICO_PATHS = {
  locate: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  ruler: '<path d="M21.3 8.7 15.3 2.7a1 1 0 0 0-1.4 0L2.7 13.9a1 1 0 0 0 0 1.4l6 6a1 1 0 0 0 1.4 0L21.3 10.1a1 1 0 0 0 0-1.4Z"/><path d="m7.5 10.5 2 2M10.5 7.5l2 2M13.5 4.5l2 2M4.5 13.5l2 2"/>',
  mountain: '<path d="m8 3 4 8 5-5 5 15H2L8 3Z"/><path d="M4.2 15.1c2.6-2 4.6-2 7.2 0 2.7 2 4.7 2 7.4 0"/>',
  cloudSun: '<path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41"/><path d="M15.95 12.65a4 4 0 0 0-5.92-4.13"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
  sunset: '<path d="M12 10V2M4.93 10.93l1.41 1.41M2 18h2M20 18h2M19.07 10.93l-1.41 1.41M22 22H2"/><path d="m16 6-4 4-4-4"/><path d="M16 18a4 4 0 0 0-8 0"/>',
  compass: '<circle cx="12" cy="12" r="9.5"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8"/>',
  globe: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19"/><path d="M12 2.5a14.5 14.5 0 0 0 0 19 14.5 14.5 0 0 0 0-19"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  smartphone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 18h.01"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4.2a2 2 0 0 1 1.5.7L12 7h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0v4"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.3L3.3 16.9a2 2 0 0 1 2.8-2.8L8 16"/>',
  map: '<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  bulb: '<path d="M9 18h6M10 22h4"/><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/>',
  moon: '<path d="M12 3a6.5 6.5 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2-4a2 2 0 0 0-1.8-1H9.8A2 2 0 0 0 8 6l-2 4-2.5 1.1C2.7 11.3 2 12.1 2 13v3c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><path d="M9 17h6"/>',
  maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
  eraser: '<path d="m7 21-4.3-4.3a2 2 0 0 1 0-2.8l9.6-9.6a2 2 0 0 1 2.8 0l5.6 5.6a2 2 0 0 1 0 2.8L13 21H7Z"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  nav: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 16v-4M12 8h.01"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  chevron: '<polyline points="9 6 15 12 9 18"/>',
  back: '<path d="M9.5 14 5 9.5 9.5 5"/><path d="M5.5 9.5h9a4.5 4.5 0 0 1 0 9h-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  record: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>',
  volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  mute: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>',
  frame: '<path d="M6 2v4M18 2v4M2 6h4M18 6h4M6 18v4M18 18v4M2 18h4M18 18h4"/><rect x="6" y="6" width="12" height="12" rx="1"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>',
  circleDot: '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2.5"/>',
  footprints: '<path d="M4 16v-2.4C4 11 5.6 9 7.5 9s3.5 2 3.5 4.6V16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M13 10V7.6C13 5 14.6 3 16.5 3S20 5 20 7.6V10a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2Z"/><path d="M6 21h3M15 15h3"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  routeTo: '<path d="M5 21V4"/><path d="M5 4h11l-2.6 4 2.6 4H5"/><circle cx="5" cy="21" r="1.2" fill="currentColor"/>',
  routePlan: '<circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="6" r="2.5"/><path d="M7.5 18h4a2.8 2.8 0 0 0 0-5.6h-1a2.8 2.8 0 0 1 0-5.6h6"/><path d="M18 14.5v6M15 17.5h6"/>',
  elevation: '<path d="m2.5 19.5 5.8-10.5 4.2 6.8 2.8-4.3 5.2 8H2.5Z"/><path d="M18.5 3v6.5M16 5.5 18.5 3 21 5.5"/>',
  horizon: '<path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.6"/><path d="M3.5 19.5c2.7-1.4 5.5-2.1 8.5-2.1s5.8.7 8.5 2.1"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".9" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".9" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".9" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".9" fill="currentColor"/><path d="M12 2a10 10 0 0 0 0 20c1.4 0 2.2-.8 2.2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a5 5 0 0 0 5-5c0-4.9-4.5-8.8-10-8.8Z"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'
};
function gIco(name, cls = '') {
  const p = G_ICO_PATHS[name] || G_ICO_PATHS.circleDot;
  return '<svg class="uiIco' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
}

/* ---------- IndexedDB (tile + rute) ---------- */
const dbp = new Promise((res, rej) => { const r = indexedDB.open('hike', 2);
  r.onupgradeneeded = () => { for (const n of ['tiles', 'tracks', 'places', 'meta']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); }; r.onerror = () => rej(r.error); });
const idb = (s, m, fn) => dbp.then(d => new Promise((res, rej) => { const t = d.transaction(s, m), q = fn(t.objectStore(s));
  t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
const dbGet = (s, k) => idb(s, 'readonly', o => o.get(k)).catch(() => null);
const dbSet = (s, k, v) => idb(s, 'readwrite', o => o.put(v, k)).catch(() => null);
const dbDel = (s, k) => idb(s, 'readwrite', o => o.delete(k)).catch(() => null);

/* ---------- Mapa + GPU / offline slojevi (MapLibre GL JS) ---------- */
coreState.topo = L.baseLayer('topo', { id: 'topo', maxZoom: 19, maxNativeZoom: 17, attribution: LAY.topo.att });
coreState.street = L.baseLayer('street', { id: 'street', maxZoom: 19, attribution: LAY.street.att });
coreState.sat = L.baseLayer('sat', { id: 'sat', maxZoom: 19, attribution: 'Tiles © Esri' });
/* ---------- Zero-dependency Canvas 2D Offline Vector Map Layer (OpenFreeMap MVT) ---------- */
const gVecDecodedCache = new Map();
const gMvtSuffixUrlMap = new Map();
let gMvtIdxReady = false, gMvtIdxPromise = null;
function gMvtCanonicalKey(z, x, y) {
  return (typeof HikeMath !== 'undefined' && HikeMath.makeCanonicalTileCacheKey)
    ? HikeMath.makeCanonicalTileCacheKey('alptopo-vec', z, x, y)
    : ('/__alptopo_cache__/alptopo-vec/' + z + '/' + x + '/' + y);
}
function gMvtUrlSuffix(u) {
  if (typeof HikeMath !== 'undefined' && HikeMath.parseCanonicalTileCacheKey) {
    const p = HikeMath.parseCanonicalTileCacheKey(u);
    if (p && p.sourceId === 'alptopo-vec') return '/' + p.z + '/' + p.x + '/' + p.y + '.pbf';
  }
  const m = String(u || '').match(/\/(\d+\/\d+\/\d+\.pbf)(?:\?|$)/);
  return m ? ('/' + m[1]) : '';
}
async function gMvtEnsureIndex(cache) {
  if (gMvtIdxReady || !cache) return;
  if (!gMvtIdxPromise) {
    gMvtIdxPromise = cache.keys().then(keys => {
      for (let i = 0; i < keys.length; i++) {
        const u = keys[i].url;
        const sfx = gMvtUrlSuffix(u);
        if (sfx) {
          // Prefer canonical key over legacy raw URL if both exist
          if (!gMvtSuffixUrlMap.has(sfx) || u.indexOf('/__alptopo_cache__/') >= 0) {
            gMvtSuffixUrlMap.set(sfx, u);
          }
        }
      }
      gMvtIdxReady = true;
    }).catch(() => { gMvtIdxReady = true; }).finally(() => { gMvtIdxPromise = null; });
  }
  await gMvtIdxPromise;
}
function gMvtTrackPut(url) {
  const sfx = gMvtUrlSuffix(url);
  if (sfx) gMvtSuffixUrlMap.set(sfx, url);
}
function gMvtTrackDelete(url) {
  const sfx = gMvtUrlSuffix(url);
  if (sfx && (!url || gMvtSuffixUrlMap.get(sfx) === url)) gMvtSuffixUrlMap.delete(sfx);
}
async function gMvtMatchCached(cache, url, z, x, y) {
  if (!cache) return null;
  const canonKey = gMvtCanonicalKey(z, x, y);
  if (canonKey) {
    const canonHit = await cache.match(canonKey);
    if (canonHit && canonHit.status === 200) return canonHit;
  }
  if (url) {
    const hit = await cache.match(url);
    if (hit && hit.status === 200) return hit;
  }
  await gMvtEnsureIndex(cache);
  const altUrl = gMvtSuffixUrlMap.get('/' + z + '/' + x + '/' + y + '.pbf');
  if (altUrl && altUrl !== url && altUrl !== canonKey) {
    const altHit = await cache.match(altUrl);
    if (altHit && altHit.status === 200) return altHit;
  }
  return null;
}
function gVecDrawTileCanvas(cvs, layers, scale, offX, offY, dispZ) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const S = 256;
  cvs.width = S * dpr;
  cvs.height = S * dpr;
  const ctx = cvs.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Outdoor topo-inspired warm parchment ground
  ctx.fillStyle = '#eef1e9';
  ctx.fillRect(0, 0, S, S);
  if (!layers || !Object.keys(layers).length) return;

  const toPx = (extent, v, off) => (v / extent) * S * scale - off;
  const traceRings = (rings, extent, close) => {
    ctx.beginPath();
    for (let r = 0; r < rings.length; r++) {
      const pts = rings[r];
      if (!pts || pts.length < 4) continue;
      ctx.moveTo(toPx(extent, pts[0], offX), toPx(extent, pts[1], offY));
      for (let i = 2; i < pts.length; i += 2) {
        ctx.lineTo(toPx(extent, pts[i], offX), toPx(extent, pts[i + 1], offY));
      }
      if (close) ctx.closePath();
    }
  };

  // 1) Landcover (forests, meadows, farmland, wetland, rock, glaciers)
  const lc = layers.landcover;
  if (lc) {
    const ext = lc.extent;
    for (let i = 0; i < lc.features.length; i++) {
      const f = lc.features[i];
      if (f.type !== 3) continue;
      const cls = f.props.class;
      let col = '';
      if (cls === 'wood') col = '#cbe2bc';
      else if (cls === 'grass') col = '#dcebc8';
      else if (cls === 'farmland') col = '#f1efda';
      else if (cls === 'wetland') col = '#cde2dc';
      else if (cls === 'rock' || cls === 'sand') col = '#dbd9d0';
      else if (cls === 'ice') col = '#e5f3fa';
      if (!col) continue;
      traceRings(f.rings, ext, true);
      ctx.fillStyle = col;
      ctx.fill('evenodd');
    }
  }

  // 2) Landuse (residential towns, parks, cemeteries, industrial)
  const lu = layers.landuse;
  if (lu) {
    const ext = lu.extent;
    for (let i = 0; i < lu.features.length; i++) {
      const f = lu.features[i];
      if (f.type !== 3) continue;
      const cls = f.props.class;
      let col = '';
      if (cls === 'residential' || cls === 'suburb' || cls === 'neighbourhood') col = '#e2e0d7';
      else if (cls === 'industrial' || cls === 'commercial' || cls === 'retail') col = '#dedae0';
      else if (cls === 'park' || cls === 'cemetery' || cls === 'pitch') col = '#cde2c0';
      if (!col) continue;
      traceRings(f.rings, ext, true);
      ctx.fillStyle = col;
      ctx.fill('evenodd');
    }
  }

  // 3) National parks & protected nature reserves
  const pk = layers.park;
  if (pk) {
    const ext = pk.extent;
    for (let i = 0; i < pk.features.length; i++) {
      const f = pk.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fillStyle = 'rgba(116, 178, 114, 0.16)';
      ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(65, 132, 71, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 4) Water bodies & rivers/streams
  const wt = layers.water;
  if (wt) {
    const ext = wt.extent;
    for (let i = 0; i < wt.features.length; i++) {
      const f = wt.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fillStyle = '#8cc4e8';
      ctx.fill('evenodd');
      ctx.strokeStyle = '#6daed9';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }
  const ww = layers.waterway;
  if (ww) {
    const ext = ww.extent;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < ww.features.length; i++) {
      const f = ww.features[i];
      if (f.type !== 2) continue;
      const cls = f.props.class;
      traceRings(f.rings, ext, false);
      ctx.strokeStyle = '#68add9';
      ctx.lineWidth = cls === 'river' ? (dispZ >= 12 ? 2.4 : 1.5) : (dispZ >= 13 ? 1.2 : 0.8);
      ctx.stroke();
    }
  }

  // 5) Buildings at high zoom
  const bld = layers.building;
  if (bld && dispZ >= 13) {
    const ext = bld.extent;
    ctx.fillStyle = '#d4cfc6';
    ctx.strokeStyle = '#bbb4a8';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < bld.features.length; i++) {
      const f = bld.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fill('evenodd');
      if (dispZ >= 14) ctx.stroke();
    }
  }

  // 6) Country & administrative borders
  const bnd = layers.boundary;
  if (bnd) {
    const ext = bnd.extent;
    for (let i = 0; i < bnd.features.length; i++) {
      const f = bnd.features[i];
      if (f.type !== 2 || f.props.maritime === 1) continue;
      const lvl = Number(f.props.admin_level) || 4;
      if (lvl > 4) continue;
      traceRings(f.rings, ext, false);
      ctx.strokeStyle = lvl <= 2 ? '#7b5c94' : 'rgba(123, 92, 148, 0.35)';
      ctx.lineWidth = lvl <= 2 ? 1.8 : 0.9;
      ctx.setLineDash(lvl <= 2 ? [6, 3] : [3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 7) Roads, forest tracks, hiking paths & railways (sorted from lowest to highest priority)
  const trp = layers.transportation;
  if (trp) {
    const ext = trp.extent;
    const zBoost = Math.max(0.75, Math.min(2.1, 0.75 + (dispZ - 9) * 0.2));
    const buckets = { trail: [], track: [], rail: [], minor: [], tertiary: [], secondary: [], primary: [], motorway: [] };
    for (let i = 0; i < trp.features.length; i++) {
      const f = trp.features[i];
      if (f.type !== 2) continue;
      const cls = f.props.class;
      if (cls === 'path') buckets.trail.push(f);
      else if (cls === 'track') buckets.track.push(f);
      else if (cls === 'rail' || cls === 'transit') buckets.rail.push(f);
      else if (cls === 'minor' || cls === 'service') buckets.minor.push(f);
      else if (cls === 'tertiary') buckets.tertiary.push(f);
      else if (cls === 'secondary') buckets.secondary.push(f);
      else if (cls === 'primary') buckets.primary.push(f);
      else if (cls === 'motorway' || cls === 'trunk') buckets.motorway.push(f);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const drawRoadBucket = (arr, color, width, casing, dash) => {
      if (!arr.length) return;
      if (casing) {
        ctx.strokeStyle = casing;
        ctx.lineWidth = width + 1.5;
        ctx.setLineDash([]);
        for (let i = 0; i < arr.length; i++) { traceRings(arr[i].rings, ext, false); ctx.stroke(); }
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash || []);
      for (let i = 0; i < arr.length; i++) { traceRings(arr[i].rings, ext, false); ctx.stroke(); }
      ctx.setLineDash([]);
    };
    drawRoadBucket(buckets.trail, '#a34a28', 1.25 * Math.min(1.4, zBoost), null, [3.5, 3]);
    drawRoadBucket(buckets.track, '#8f6f42', 1.45 * Math.min(1.5, zBoost), null, [6, 3]);
    drawRoadBucket(buckets.rail, '#666b70', 1.1, null, [5, 4]);
    drawRoadBucket(buckets.minor, '#ffffff', 1.7 * zBoost, '#b8b4aa', null);
    drawRoadBucket(buckets.tertiary, '#fff6c4', 2.2 * zBoost, '#c4b686', null);
    drawRoadBucket(buckets.secondary, '#ffd873', 2.7 * zBoost, '#be8f35', null);
    drawRoadBucket(buckets.primary, '#f5af60', 3.2 * zBoost, '#b56c22', null);
    drawRoadBucket(buckets.motorway, '#e9794c', 3.8 * zBoost, '#9f411e', null);
  }

  // 8) Mountain peaks (triangles + name + elevation) & Place labels with clean per-tile collision box
  const placed = [];
  const fits = (x, y, w, h) => {
    if (x < 3 || y < 10 || x + w > S - 3 || y + h > S - 3) return false;
    for (let i = 0; i < placed.length; i++) {
      const b = placed[i];
      if (x < b[2] && x + w > b[0] && y < b[3] && y + h > b[1]) return false;
    }
    placed.push([x - 2, y - 2, x + w + 2, y + h + 2]);
    return true;
  };
  const drawHaloText = (txt, x, y, font, fill, halo) => {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = halo || 'rgba(246, 248, 244, 0.92)';
    ctx.strokeText(txt, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(txt, x, y);
  };

  // Places (country, city, town, village, hamlet)
  const pl = layers.place;
  if (pl) {
    const ext = pl.extent;
    const prio = { country: 1, state: 2, city: 3, town: 4, village: 5, suburb: 6, hamlet: 7 };
    const sorted = pl.features.slice().sort((a, b) => (prio[a.props.class] || 9) - (prio[b.props.class] || 9));
    for (let i = 0; i < sorted.length; i++) {
      const f = sorted[i];
      if (f.type !== 1 || !f.props._label) continue;
      const cls = f.props.class;
      if (dispZ < 9 && cls !== 'country' && cls !== 'city' && cls !== 'town') continue;
      if (dispZ >= 10 && cls === 'country') continue;
      const pt = f.rings[0];
      const x = toPx(ext, pt[0], offX);
      const y = toPx(ext, pt[1], offY);
      const lbl = typeof tr === 'function' ? tr(f.props._label) : f.props._label;
      const isBig = cls === 'country' || cls === 'city';
      const fnt = isBig ? '700 11.5px system-ui, -apple-system, sans-serif'
        : (cls === 'town' ? '700 10.5px system-ui, -apple-system, sans-serif' : '600 9.5px system-ui, -apple-system, sans-serif');
      ctx.font = fnt;
      const tw = ctx.measureText(lbl).width;
      if (!fits(x - tw / 2, y - 6, tw, 12)) continue;
      drawHaloText(lbl, x, y, fnt, isBig ? '#18242e' : (cls === 'town' ? '#253542' : '#40505c'));
    }
  }

  // Mountain peaks
  const mp = layers.mountain_peak;
  if (mp && dispZ >= 10) {
    const ext = mp.extent;
    const sorted = mp.features.slice().sort((a, b) => (Number(a.props.rank) || 99) - (Number(b.props.rank) || 99));
    for (let i = 0; i < sorted.length; i++) {
      const f = sorted[i];
      if (f.type !== 1 || !f.props._label) continue;
      const pt = f.rings[0];
      const x = toPx(ext, pt[0], offX);
      const y = toPx(ext, pt[1], offY);
      if (x < 6 || x > S - 6 || y < 8 || y > S - 10) continue;
      const nm = typeof tr === 'function' ? tr(f.props._label) : f.props._label;
      const ele = f.props.ele != null && Number.isFinite(Number(f.props.ele)) ? ' ' + Math.round(Number(f.props.ele)) + 'm' : '';
      const txt = nm + ele;
      const fnt = '700 9.5px system-ui, -apple-system, sans-serif';
      ctx.font = fnt;
      const tw = ctx.measureText(txt).width;
      if (!fits(x - tw / 2, y + 4, tw, 12)) continue;
      // Summit triangle
      ctx.beginPath();
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x + 3.6, y + 2.4);
      ctx.lineTo(x - 3.6, y + 2.4);
      ctx.closePath();
      ctx.fillStyle = '#7c4521';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      drawHaloText(txt, x, y + 10, fnt, '#5b3114');
    }
  }
}

// Bounded, priority-ordered, cancellation-aware fetch pool prevents iOS Safari / Android socket saturation
// AND immediately skips stale off-screen tiles during rapid zoom-out.
function gCreateFetchPool(maxConcurrent) {
  if (typeof HikeMath !== 'undefined' && typeof HikeMath.createCancellableFetchPool === 'function') {
    return HikeMath.createCancellableFetchPool(maxConcurrent);
  }
  let active = 0;
  const q = [];
  const next = () => {
    while (active < maxConcurrent && q.length) {
      const item = q.shift();
      if (item.isAlive && !item.isAlive()) { item.resolve(null); continue; }
      active++;
      Promise.resolve().then(item.fn).then(
        v => { active--; next(); item.resolve(v); },
        e => { active--; next(); item.reject(e); }
      );
    }
  };
  const pool = (fn, opts) => new Promise((resolve, reject) => {
    const isAlive = opts && typeof opts.isAlive === 'function' ? opts.isAlive : null;
    if (isAlive && !isAlive()) { resolve(null); return; }
    q.push({ fn, isAlive, resolve, reject });
    next();
  });
  pool.purgeDead = () => 0;
  pool.stats = () => ({ active, queued: q.length, skippedDead: 0 });
  return pool;
}

const gIsMobileSafariLike = (typeof navigator !== 'undefined') && (
  /iP(hone|ad|od)|Android/i.test(navigator.userAgent || '') ||
  (navigator.maxTouchPoints > 1 && typeof window !== 'undefined' && window.innerWidth < 1024)
);
const gVecFetchPool = gCreateFetchPool(gIsMobileSafariLike ? 6 : 8);
const gVecPending = new Map();
async function gVecFetchDecodedTile(z, x, y, cacheOnly = false, timeoutMs = 5500, opts = null) {
  const o = opts || {};
  const onSource = typeof o.onSource === 'function' ? o.onSource : null;
  const isAlive = typeof o.isAlive === 'function' ? o.isAlive : null;
  const extSignal = o.signal || null;
  const priority = Number.isFinite(Number(o.priority)) ? Number(o.priority) : 100;
  const callerDead = () => (extSignal && extSignal.aborted) || (isAlive && !isAlive());

  const key = z + '/' + x + '/' + y;
  if (gVecDecodedCache.has(key)) {
    const hit = gVecDecodedCache.get(key);
    gVecDecodedCache.delete(key);
    gVecDecodedCache.set(key, hit);
    if (onSource) onSource('CACHE');
    return hit;
  }
  if (callerDead()) return null;

  // Fast shared in-flight deduplication with ref-counted abort (only aborts network if ALL waiters unload!)
  if (!cacheOnly && gVecPending.has(key)) {
    const entry = gVecPending.get(key);
    entry.waiters++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      entry.waiters = Math.max(0, entry.waiters - 1);
      if (entry.waiters === 0 && entry.ctrl) {
        try { entry.ctrl.abort(); } catch (e) {}
      }
    };
    if (extSignal) {
      if (extSignal.aborted) { release(); return null; }
      extSignal.addEventListener('abort', release, { once: true });
    }
    try {
      const res = await entry.promise;
      if (onSource && !callerDead()) onSource(res ? (res.__src || 'NETWORK') : 'ERROR');
      return res;
    } finally {
      if (extSignal) extSignal.removeEventListener('abort', release);
      release();
    }
  }

  const sharedCtrl = (!cacheOnly && typeof AbortController !== 'undefined') ? new AbortController() : null;
  const entry = { waiters: 1, ctrl: sharedCtrl, promise: null };
  let released = false;
  const releaseOwn = () => {
    if (released) return;
    released = true;
    entry.waiters = Math.max(0, entry.waiters - 1);
    if (entry.waiters === 0 && sharedCtrl) {
      try { sharedCtrl.abort(); } catch (e) {}
    }
  };
  if (extSignal && sharedCtrl) {
    extSignal.addEventListener('abort', releaseOwn, { once: true });
  }
  const jobAlive = () => entry.waiters > 0 && !(sharedCtrl && sharedCtrl.signal.aborted);

  const task = (async () => {
    const canonKey = gMvtCanonicalKey(z, x, y);
    let url = '';
    let buf = null, cache = null, loadedFrom = '';
    try {
      if ('caches' in window) {
        cache = await caches.open(G_MVT_CACHE_NAME);
        // 1) Fast O(1) canonical key check — zero network needed
        const canonHit = canonKey ? await cache.match(canonKey) : null;
        if (canonHit && canonHit.status === 200) {
          const ab = await canonHit.arrayBuffer();
          if (ab && ab.byteLength > 0) {
            buf = ab;
            loadedFrom = 'CACHE';
          } else {
            cache.delete(canonKey).catch(() => {});
          }
        }
        // 2) Suffix index check BEFORE touching gGetOpenFreeMapTileTemplate() (0ms offline/legacy hit!)
        if (!buf) {
          await gMvtEnsureIndex(cache);
          const altUrl = gMvtSuffixUrlMap.get('/' + z + '/' + x + '/' + y + '.pbf');
          if (altUrl && altUrl !== canonKey) {
            const altHit = await cache.match(altUrl);
            if (altHit && altHit.status === 200) {
              const ab = await altHit.arrayBuffer();
              if (ab && ab.byteLength > 0) {
                buf = ab;
                loadedFrom = 'CACHE';
              } else {
                cache.delete(altUrl).catch(() => {});
              }
            }
          }
        }
      }
    } catch (e) {}

    if (!buf && !cacheOnly && navigator.onLine !== false && jobAlive()) {
      if (!url) {
        const tpl = await gGetOpenFreeMapTileTemplate();
        url = tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      }
      const delays = [0, 250, 700];
      for (let attempt = 0; attempt < delays.length && !buf && jobAlive(); attempt++) {
        if (attempt > 0) {
          await new Promise(r => setTimeout(r, delays[attempt]));
          if (!jobAlive()) break;
        }
        try {
          buf = await gVecFetchPool(async () => {
            if (!jobAlive()) return null;
            const ctrl = new AbortController();
            const onSharedAbort = () => { try { ctrl.abort(); } catch (e) {} };
            if (sharedCtrl) {
              if (sharedCtrl.signal.aborted) return null;
              sharedCtrl.signal.addEventListener('abort', onSharedAbort, { once: true });
            }
            const tid = setTimeout(() => ctrl.abort(), timeoutMs);
            try {
              const r = await fetch(url, { mode: 'cors', cache: 'default', signal: ctrl.signal });
              if (r && r.ok && r.status === 200) {
                const ab = await r.arrayBuffer();
                const isValid = (typeof HikeMath !== 'undefined' && HikeMath.isValidCachedTilePayload)
                  ? HikeMath.isValidCachedTilePayload('alptopo-vec', r.status, ab)
                  : (ab && ab.byteLength > 0);
                if (isValid) {
                  if (cache && canonKey) {
                    const ct = r.headers.get('content-type') || 'application/x-protobuf';
                    cache.put(canonKey, new Response(ab.slice(0), {
                      status: 200,
                      headers: { 'Content-Type': ct }
                    })).then(() => gMvtTrackPut(canonKey)).catch(() => {});
                  }
                  loadedFrom = 'NETWORK';
                  return ab;
                }
                return null;
              }
              if (r && (r.status === 429 || r.status === 503) && jobAlive()) {
                const ra = parseInt(r.headers.get('Retry-After') || '0', 10);
                if (ra > 0 && ra <= 3) await new Promise(res => setTimeout(res, ra * 1000));
              }
              return null;
            } finally {
              clearTimeout(tid);
              if (sharedCtrl) sharedCtrl.signal.removeEventListener('abort', onSharedAbort);
            }
          }, { isAlive: jobAlive, priority });
        } catch (e) {}
      }
    }
    if (!buf || !buf.byteLength) return null;
    const decoded = HikeMath.decodeMvtVectorTile(new Uint8Array(buf));
    if (decoded && typeof decoded === 'object') {
      try { Object.defineProperty(decoded, '__src', { value: loadedFrom || 'CACHE', enumerable: false, configurable: true }); } catch (e) {}
    }
    const maxVecCache = gIsMobileSafariLike ? 96 : 160;
    if (gVecDecodedCache.size >= maxVecCache) {
      gVecDecodedCache.delete(gVecDecodedCache.keys().next().value);
    }
    gVecDecodedCache.set(key, decoded);
    return decoded;
  })();

  entry.promise = task;
  if (!cacheOnly) gVecPending.set(key, entry);
  try {
    const res = await task;
    if (onSource && !callerDead()) onSource(res ? (res.__src || 'CACHE') : 'ERROR');
    return res;
  } finally {
    if (extSignal && sharedCtrl) extSignal.removeEventListener('abort', releaseOwn);
    releaseOwn();
    if (!cacheOnly && gVecPending.get(key) === entry) gVecPending.delete(key);
  }
}

coreState.alptopo = L.baseLayer('alptopo', {
  id: 'alptopo',
  maxZoom: 19,
  attribution: '© OpenFreeMap · © OpenStreetMap · © Mapzen Terrain'
});
coreState.vec = L.baseLayer('vec', { id: 'vec', maxZoom: 19, attribution: '© OpenFreeMap · © OpenStreetMap' });
coreState.trails = L.baseLayer('trails', { id: 'trails', maxZoom: 19, maxNativeZoom: 18, opacity: 0.85, attribution: '© Waymarked Trails' });
coreState.map = L.map('map', { layers: [coreState.alptopo] }).setView([44.2, 17.9], 8);
coreState.map.on('dragstart', () => { coreState.locLock = false; });
coreState.map.on('dragend', () => { if (!coreState.locLock && coreState.map.clearFollowPadding) coreState.map.clearFollowPadding(); });
coreState.tools = L.layerGroup().addTo(coreState.map);
coreState.trk = L.layerGroup().addTo(coreState.map);
coreState.info = $('info');
coreState.prof = $('prof');

/* ---------- Elevacija & profil ---------- */
async function getElev(pts) { const out = [];
  for (let i = 0; i < pts.length; i += 100) { const c = pts.slice(i, i + 100);
    const r = await fetch('https://api.open-meteo.com/v1/elevation?latitude=' + c.map(p => p.lat.toFixed(5)).join(',') + '&longitude=' + c.map(p => p.lng.toFixed(5)).join(','));
    if (!r.ok) throw 0; out.push(...(await r.json()).elevation); } return out; }
const safeElev = p => getElev(p).catch(() => null);

function drawProfile(el, totalDistM = null) {
  const model = HikeMath.computeElevationProfile(el);
  if (!model) { coreState.lastProfData = null; coreState.prof.style.display = 'none'; return; }
  coreState.lastProfData = { el: model.values, totalDistM: totalDistM != null && isFinite(totalDistM) && totalDistM > 0 ? totalDistM : null };
  $('ip').style.display = 'block';
  $('ip').classList.toggle('route-dock', !!coreState.info.querySelector('.rtDock'));
  coreState.prof.style.display = 'block';
  const rect = coreState.prof.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.max(160, Math.round(rect.width || coreState.prof.clientWidth || 240));
  const h = Math.max(72, Math.round(rect.height || coreState.prof.clientHeight || 82));
  coreState.prof.width = Math.round(w * dpr);
  coreState.prof.height = Math.round(h * dpr);
  const g = coreState.prof.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  const isDay = (document.body.dataset.theme || 'day') === 'day';

  // Background panel
  g.clearRect(0, 0, w, h);
  g.fillStyle = isDay ? '#f1f5f9' : 'rgba(255,255,255,.045)';
  g.fillRect(0, 0, w, h);

  // Dedicated left Y-axis gutter so elevation numbers NEVER overlap the curve
  const hasDist = coreState.lastProfData.totalDistM != null;
  const padL = 48, padR = 8, padT = 10, padB = hasDist ? 18 : 10;
  const pw = Math.max(40, w - padL - padR);
  const ph = Math.max(24, h - padT - padB);

  // Subtle horizontal reference gridlines (max, mid, min)
  g.save();
  g.strokeStyle = isDay ? 'rgba(15,23,42,.13)' : 'rgba(255,255,255,.12)';
  g.lineWidth = 1;
  g.setLineDash([3, 3]);
  const gridYs = [padT, padT + ph / 2, padT + ph];
  for (const gy of gridYs) {
    g.beginPath(); g.moveTo(padL, Math.round(gy) + 0.5); g.lineTo(padL + pw, Math.round(gy) + 0.5); g.stroke();
  }
  g.restore();

  // Left Y-axis crisp right-aligned labels
  g.fillStyle = isDay ? '#1e293b' : '#cfd8d3';
  g.font = '600 10px ui-monospace, Menlo, system-ui';
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.fillText(Math.round(model.yMax) + ' m', padL - 5, padT + 1);
  g.fillStyle = isDay ? '#64748b' : '#8b9690';
  g.fillText(Math.round(model.yMid) + ' m', padL - 5, padT + ph / 2);
  g.fillStyle = isDay ? '#1e293b' : '#cfd8d3';
  g.fillText(Math.round(model.yMin) + ' m', padL - 5, padT + ph - 1);

  // Elevation area fill with vertical gradient
  const pts = model.points.map(pt => ({
    x: padL + pt.xNorm * pw,
    y: padT + (1 - pt.yNorm) * ph
  }));
  const grad = g.createLinearGradient(0, padT, 0, padT + ph);
  grad.addColorStop(0, isDay ? 'rgba(234,88,12,.36)' : 'rgba(240,98,43,.42)');
  grad.addColorStop(1, isDay ? 'rgba(234,88,12,.04)' : 'rgba(240,98,43,.04)');
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.lineTo(pts[pts.length - 1].x, padT + ph);
  g.lineTo(pts[0].x, padT + ph);
  g.closePath();
  g.fillStyle = grad;
  g.fill();

  // Crisp elevation curve
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.strokeStyle = isDay ? '#ea580c' : '#f0622b';
  g.lineWidth = 2.2;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();

  // Peak highlight dot
  const pk = pts[model.maxIdx];
  if (pk) {
    g.beginPath(); g.arc(pk.x, pk.y, 3.2, 0, Math.PI * 2);
    g.fillStyle = isDay ? '#ea580c' : '#f0622b'; g.fill();
    g.lineWidth = 1.4; g.strokeStyle = '#ffffff'; g.stroke();
  }

  // Bottom distance axis labels (0 ... total distance)
  if (hasDist) {
    g.fillStyle = isDay ? '#475569' : '#9aa6a0';
    g.font = '600 9.5px ui-monospace, Menlo, system-ui';
    g.textBaseline = 'bottom';
    g.textAlign = 'left';
    g.fillText('0', padL, h - 2);
    g.textAlign = 'right';
    g.fillText(fmtD(coreState.lastProfData.totalDistM), padL + pw, h - 2);
  }
}

const dot = (ll, col, g) => L.circleMarker(ll, { radius: 6, color: '#fff', weight: 2, fillColor: col || '#e8710a', fillOpacity: 1 }).addTo(g || coreState.tools);
const label = (ll, html) => L.tooltip({ permanent: true, direction: 'center', className: 'lbl', opacity: 1 }).setLatLng(ll).setContent('<span class="cr">' + html + '</span>').addTo(coreState.tools);
const sheet = h => {
  if (typeof gWxOn !== 'undefined') gWxOn = false;
  if (typeof gWxUnbindWin === 'function') { gWxUnbindWin(); gWxUnbindWin = null; }
  if (typeof gWxSearchTimer !== 'undefined' && gWxSearchTimer) { clearTimeout(gWxSearchTimer); gWxSearchTimer = null; }
  $('sheet').classList.remove('wx-sheet');
  $('sheet').innerHTML = (h ? '<div class="row sheetTopBar"><span class="sheetGrip" aria-hidden="true"></span></div>' + h : '');
  $('sheet').style.display = h ? 'block' : 'none';
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
};

/* ---------- Lokacija ---------- */
let watchId = null, firstFix = true;
let gpsLastPosAt = 0, gpsLastStartAt = 0, gpsLastRestartAt = 0, gpsPermDenied = false, gpsWatchdogTimer = null;
function computeCarAutoZoom(pos) {
  const curZ = coreState.map.getZoom();
  if (!coreState.gAutoZoom || typeof HikeMath === 'undefined' || !HikeMath.stepCarAutoZoom) return curZ;
  const c = pos && pos.coords ? pos.coords : {};
  const isNav = typeof navT !== 'undefined' && !!navT;
  const nt = isNav && navT.lastTurn && navT.lastTurn.idx >= 0 ? navT.lastTurn : null;
  const res = HikeMath.stepCarAutoZoom(coreState.gAutoZoomState, {
    enabled: coreState.gAutoZoom,
    locLock: !!(coreState.locLock || coreState.follow),
    calOn: typeof calOn !== 'undefined' && !!calOn,
    toolActive: !!coreState.mode,
    navActive: isNav,
    navProfile: isNav ? (navT.prof || 'trail') : '',
    recActive: typeof rec !== 'undefined' && !!rec,
    viewMode: (typeof gCarNavViewMode !== 'undefined' && isNav && navT.prof === 'car') ? gCarNavViewMode : '3d',
    speedMps: c.speed,
    accuracyM: c.accuracy,
    lat: c.latitude,
    lng: c.longitude,
    currentZoom: curZ,
    nextTurnDistM: nt ? nt.distM : null,
    nextTurnType: nt ? nt.type : null,
    manualPauseUntil: coreState.gAutoZoomPauseUntil,
    nowMs: Date.now()
  });
  coreState.gAutoZoomState = res.nextState;
  return res.zoom != null ? res.zoom : curZ;
}
function centerOnMe(z, anim = false, opts = {}) {
  if (!coreState.me) return;
  if (anim && coreState.map.isTerrainTransitioning && coreState.map.isTerrainTransitioning()) return;
  const tz = z != null ? z : coreState.map.getZoom();
  const curPad = coreState.map._ml && typeof coreState.map._ml.getPadding === 'function' ? coreState.map._ml.getPadding() : null;
  const plan = (typeof HikeMath !== 'undefined' && typeof HikeMath.computeGpsFollowCameraAction === 'function')
    ? HikeMath.computeGpsFollowCameraAction({
        viewportHeight: window.innerHeight || (coreState.map.getSize && coreState.map.getSize().y) || 800,
        calOn: !!calOn,
        isGpsTick: !!(opts && opts.isGpsTick),
        animateRequested: !!anim,
        movedM: opts && opts.movedM != null ? opts.movedM : 0,
        navActive: !!(typeof navT !== 'undefined' && navT),
        headingUp: !!coreState.mapRot,
        currentPaddingTop: curPad ? Number(curPad.top) || 0 : (coreState.map._followPaddingTop || 0)
      })
    : {
        padding: calOn ? { top: 0, bottom: 0, left: 0, right: 0 } : { top: Math.round((window.innerHeight || 800) * 0.35), bottom: 0, left: 0, right: 0 },
        mode: (anim && !(opts && opts.isGpsTick)) ? 'easeTo' : 'jumpTo',
        cancelPrev: true
      };
  setRotOrig(calOn ? 0.5 : 0.68);
  const smoothAutoZoom = !!(opts && opts.smoothAutoZoom);
  const viewOpts = {
    animate: smoothAutoZoom || plan.mode === 'easeTo',
    padding: plan.padding,
    cancelPrev: plan.cancelPrev
  };
  if (smoothAutoZoom) {
    viewOpts.duration = 550;
    if (coreState.mapRot && typeof hdg === 'number' && isFinite(hdg)) {
      viewOpts.bearing = hdg;
    }
  }
  coreState.map.setView(coreState.me, tz, viewOpts);
}
function onPos(pos) {
  const c = pos.coords;
  const prevMe = coreState.me;
  coreState.me = L.latLng(c.latitude, c.longitude); meAlt = c.altitude; meAcc = c.accuracy;
  coreState.lastGpsSpeedMps = (c.speed != null && !isNaN(c.speed) && c.speed >= 0) ? c.speed : null;
  const movedM = prevMe ? dist(prevMe, coreState.me) : 9999;
  gpsLastPosAt = Date.now(); gpsPermDenied = false; coreState.gpsWasHidden = false;
  if (coreState.info.textContent === 'Tražim lokaciju…') coreState.info.textContent = '';
  updDecl();
  const isCarNavNow = typeof navT !== 'undefined' && !!navT && !!navT.rt && navT.prof === 'car';
  if (c.heading != null && !isNaN(c.heading) && c.heading >= 0 && c.speed != null && c.speed >= 1.5 && (c.accuracy == null || c.accuracy <= 25)) {
    coreState.meCourse = c.heading; coreState.meCourseAt = Date.now();
    if (!isCarNavNow) {
      if (!gotOri) { gpsMode = true; setHdg(c.heading); }
      else if (Math.abs(lastBeta) < 70) checkGpsDrift(c.heading);
    }
  }
  if (walk) walkSample(c);
  if (!coreState.meMarker) { coreState.meCircle = L.circle(coreState.me, { radius: c.accuracy, weight: 1, color: '#d93025' }).addTo(coreState.map); coreState.meMarker = L.marker(coreState.me, { icon: ARROW, zIndexOffset: 1000, isUserLocation: true }).addTo(coreState.map); applyHdg(true); }
  else if (!isCarNavNow) { coreState.meMarker.setLatLng(coreState.me); coreState.meCircle.setLatLng(coreState.me).setRadius(c.accuracy); }
  if (coreState.gRadProt && coreState.gRadProt.followMe && coreState.me) updateRadiusCenter(coreState.me);
  if (isCarNavNow && typeof gCarNavOnGps === 'function') {
    if (firstFix) { coreState.locLock = true; firstFix = false; }
    const curZ = coreState.map.getZoom(), tz = computeCarAutoZoom(pos);
    gCarNavOnGps(pos, Math.abs(tz - curZ) > 0.01 ? tz : null);
  } else if (firstFix) { coreState.locLock = true; markAutoZoom(650); centerOnMe(15, false); firstFix = false; }
  else if (coreState.locLock || coreState.follow) {
    const busyZoom = coreState.map.isZoomAnimating && coreState.map.isZoomAnimating();
    const busy3d = coreState.map.isTerrainTransitioning && coreState.map.isTerrainTransitioning();
    if (!busyZoom && !busy3d) {
      const curZ = coreState.map.getZoom(), tz = computeCarAutoZoom(pos);
      if (Math.abs(tz - curZ) > 0.001) markAutoZoom(650);
      centerOnMe(tz, true, { isGpsTick: true, movedM });
    }
  }
  recPoint(pos); navUpdate(); sosTick(pos); travelPlaceTick(pos);
}

/* ---------- Obavijest o ulasku u mjesto / naselje / selo / regiju (10s sa strane) ---------- */
let gTpLastPos = null, gTpLastPollMs = 0, gTpInFlight = false, gTpPrevKey = '', gTpRecent = {}, gTpTimer = null, gTpReqSeq = 0;
function gHideTravelPlace() {
  if (gTpTimer) { clearTimeout(gTpTimer); gTpTimer = null; }
  const el = $('gPlaceSign');
  if (!el) return;
  el.classList.remove('on', 'run');
}
function gResetTravelPlace() {
  gTpLastPos = null; gTpLastPollMs = 0; gTpPrevKey = ''; gTpRecent = {}; gTpReqSeq++;
  gHideTravelPlace();
}
function gPositionPlaceSign() {
  const el = $('gPlaceSign');
  if (!el) return;
  const nav = $('nav');
  if (nav && nav.style.display !== 'none' && nav.offsetHeight > 0) {
    el.style.top = Math.round(nav.offsetTop + nav.offsetHeight + 10) + 'px';
  } else {
    el.style.top = '';
  }
}
function gShowTravelPlace(place) {
  const el = $('gPlaceSign');
  if (!el || !place || !place.primary) return;
  if (gTpTimer) { clearTimeout(gTpTimer); gTpTimer = null; }
  $('gPlaceKind').textContent = 'ULAZITE U · ' + (place.kind || 'MJESTO');
  $('gPlaceMain').textContent = place.primary;
  const subEl = $('gPlaceSub');
  subEl.textContent = place.secondary || '';
  subEl.style.display = place.secondary ? '' : 'none';
  el.className = 'k-' + (place.kindCode || 'naselje');
  gPositionPlaceSign();
  // Restart 10s countdown bar animation cleanly
  void el.offsetWidth;
  el.classList.add('on', 'run');
  gTpTimer = setTimeout(() => { gHideTravelPlace(); }, 10000);
}
async function travelPlaceTick(pos) {
  if (!pos || !pos.coords) return;
  const c = pos.coords;
  const now = Date.now();
  const curLL = { lat: c.latitude, lng: c.longitude };
  const movedM = gTpLastPos ? dist(gTpLastPos, curLL) : 99999;
  const pf = (navT && navT.prof) || (rec ? 'trail' : '');
  const ok = HikeMath.shouldPollTravelPlace({
    online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
    inFlight: gTpInFlight,
    navActive: !!navT,
    recActive: !!rec,
    speedMps: c.speed || 0,
    profile: pf,
    lastPollPos: gTpLastPos,
    lastPollMs: gTpLastPollMs,
    nowMs: now,
    movedM
  });
  if (!ok) return;
  gTpInFlight = true;
  gTpLastPos = curLL;
  gTpLastPollMs = now;
  const seq = ++gTpReqSeq;
  const fetchT = (url, ms) => {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms || 5000);
    return fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } }).finally(() => clearTimeout(t));
  };
  try {
    let place = null;
    try {
      const r = await fetchT(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${curLL.lat.toFixed(5)}&lon=${curLL.lng.toFixed(5)}&zoom=16&addressdetails=1&accept-language=bs,hr,sr-Latn,en`, 5000);
      if (r && r.ok) {
        const j = await r.json();
        place = HikeMath.parseTravelPlace(j && j.address, null);
      }
    } catch (e) {}
    if (!place) {
      try {
        const r2 = await fetchT(`https://photon.komoot.io/reverse?lat=${curLL.lat.toFixed(5)}&lon=${curLL.lng.toFixed(5)}&lang=default`, 4000);
        if (r2 && r2.ok) {
          const j2 = await r2.json();
          const props = j2 && j2.features && j2.features[0] && j2.features[0].properties;
          place = HikeMath.parseTravelPlace(null, props);
        }
      } catch (e) {}
    }
    if (seq !== gTpReqSeq || !place) return;
    const ev = HikeMath.evaluateTravelPlaceChange(gTpPrevKey, gTpRecent, place, Date.now());
    gTpPrevKey = ev.nextKey;
    if (ev.announce) {
      gTpRecent[place.key] = Date.now();
      gShowTravelPlace(place);
    }
  } finally {
    gTpInFlight = false;
  }
}
function onErr(e) {
  if (e && e.code === 1) gpsPermDenied = true;
  else if (e && (e.code === 2 || e.code === 3)) maybeRestartWatch('timeout');
  if ($('gMenu') && $('gMenu').classList.contains('on')) return;
  coreState.info.textContent = ({1:'Pristup lokaciji odbijen.',2:'Lokacija nedostupna – uključi GPS.',3:'Isteklo vrijeme.'})[e.code] || e.message;
  if (!isSecureContext) coreState.info.textContent += ' (Potreban je HTTPS.)';
}
function restartWatch(kickSingle = true) {
  if (!navigator.geolocation) return;
  if (watchId !== null) {
    try { navigator.geolocation.clearWatch(watchId); } catch (e) {}
    watchId = null;
  }
  const now = Date.now();
  gpsLastStartAt = now;
  gpsLastRestartAt = now;
  watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
  if (kickSingle) {
    try {
      navigator.geolocation.getCurrentPosition(onPos, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
    } catch (e) {}
  }
}
function maybeRestartWatch(reason = 'watchdog') {
  if (!navigator.geolocation || typeof HikeMath === 'undefined' || !HikeMath.shouldRestartGpsWatch) return false;
  const should = HikeMath.shouldRestartGpsWatch({
    watchActive: watchId !== null,
    permissionDenied: gpsPermDenied,
    isVisible: typeof document === 'undefined' || document.visibilityState !== 'hidden',
    wasHidden: coreState.gpsWasHidden,
    reason,
    lastPosAt: gpsLastPosAt,
    lastStartAt: gpsLastStartAt,
    lastRestartAt: gpsLastRestartAt,
    nowMs: Date.now()
  });
  if (!should) return false;
  coreState.gpsWasHidden = false;
  restartWatch(reason === 'resume');
  return true;
}
function ensureGpsWatchdog() {
  if (gpsWatchdogTimer) return;
  gpsWatchdogTimer = setInterval(() => {
    if (document.visibilityState === 'visible') maybeRestartWatch('watchdog');
  }, 5000);
}
function startWatch() {
  if (!navigator.geolocation) { coreState.info.textContent = 'Geolokacija nije podržana.'; return; }
  gpsPermDenied = false;
  ensureGpsWatchdog();
  if (watchId !== null) {
    maybeRestartWatch('resume');
    if (coreState.me) centerOnMe(Math.max(coreState.map.getZoom(), 15), true);
    return;
  }
  gpsLastStartAt = Date.now();
  coreState.info.textContent = 'Tražim lokaciju…';
  watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
}
function locGo() {
  const hadWatch = watchId !== null;
  coreState.locLock = true; markAutoZoom(650); startWatch(); coreState.gAutoZoomPauseUntil = 0;
  if (typeof gCancelCarNavResume === 'function') gCancelCarNavResume();
  if (typeof navT !== 'undefined' && navT && navT.rt && navT.prof === 'car' && typeof gCarNavResumeCamera === 'function') {
    gCarNavResumeCamera();
  } else if (coreState.me && !hadWatch) centerOnMe(Math.max(coreState.map.getZoom(), 15), true);
  if (coreState.me) coreState.info.innerHTML = '<b>Ti si ovdje:</b> ' + fmtLL(coreState.me) + ' (±' + Math.round(meAcc) + ' m)' + (meAlt != null ? '<br>GPS visina: <b>' + Math.round(meAlt) + ' m</b>' : '') + '<br>Smjer: ' + brg(hdg);
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

/* ---------- Alati: mjerenje, bearing, radius, visina ---------- */
let mPts = [], mLine = null;
function setMode(m, force = false) {
  coreState.mode = (!force && coreState.mode === m) ? null : m;
  resetTools();
  if (coreState.mode === 'route' && coreState.mapRot) setMapRot(false);
  if (typeof syncWakeLock === 'function') syncWakeLock();
  coreState.info.textContent = coreState.mode ? ({ measure: 'Označi tačke za mjerenje putanje.', bearing: coreState.me ? 'Označi tačku – azimut od tvoje lokacije.' : 'Označi početnu tačku, pa odredište.', radius: 'Označi centar, pa drugu tačku.', elev: 'Označi tačku za nadmorsku visinu (treba internet).', route: 'Planiraj rutu: označi A, pa B (' + HikeMath.getRouteProfile(rtProfVal).label + ').' })[coreState.mode] : 'Alat isključen.';
}
function resetTools() { coreState.tools.clearLayers(); if (typeof clearRadius === 'function') clearRadius(true); rPts = []; rSegs = []; mPts = []; mLine = coreState.rCenter = coreState.bStart = null; routeDestName = ''; routeViaMode = false; if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null; if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null; if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false; coreState.prof.style.display = 'none'; coreState.token++; }
function clearDrawings() { resetTools(); coreState.trk.clearLayers(); curTrack = null; if (typeof gSnapTrk !== 'undefined') gSnapTrk = null; coreState.info.textContent = 'Obrisano.'; }
coreState.map.on('click', async e => {
  if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
  if (typeof gRouteTapBlockUntil !== 'undefined' && Date.now() < gRouteTapBlockUntil) return;
  const p = e.latlng;
  if (pickCb) { const f = pickCb; pickCb = null; coreState.info.innerHTML = ''; f(p); gUpdateCross(); gTickHud(); return; }
  sheet();
  if (calOn) { if (!calSunSt) calAlignTo(p); return; }
  if (coreState.mode === 'measure') { measureAdd(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
  else if (coreState.mode === 'bearing') { await bearingTo(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
  else if (coreState.mode === 'radius') { radiusClick(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
  else if (coreState.mode === 'elev') { await elevAt(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
  else if (coreState.mode === 'route') {
    if (rPts.length > 0 && e.containerPoint) {
      const screenPts = rPts.map(pt => coreState.map.latLngToContainerPoint(L.latLng(pt.lat, pt.lng)));
      const hitIdx = HikeMath.findNearestPointIdx(e.containerPoint, screenPts, 28);
      if (hitIdx >= 0) {
        if (typeof gBeep === 'function') gBeep(true);
        routePtDelAsk(hitIdx);
        return;
      }
    }
    let targetPt = p;
    if (MK.length > 0 && e.containerPoint) {
      const freeMks = MK.filter(m => !rPts.some(rp => dist(rp, m) < 15));
      if (freeMks.length > 0) {
        const mkPts = freeMks.map(m => coreState.map.latLngToContainerPoint(L.latLng(m.lat, m.lng)));
        const hitMk = HikeMath.findNearestPointIdx(e.containerPoint, mkPts, 26);
        if (hitMk >= 0) {
          targetPt = L.latLng(freeMks[hitMk].lat, freeMks[hitMk].lng);
          if (typeof gBeep === 'function') gBeep(true);
        }
      }
    }
    if (routeViaMode) await routeInsertVia(targetPt);
    else await routeAdd(targetPt);
  } else if (!coreState.mode && MK.length > 0 && e.containerPoint) {
    const mkPts = MK.map(m => coreState.map.latLngToContainerPoint(L.latLng(m.lat, m.lng)));
    const hitMk = HikeMath.findNearestPointIdx(e.containerPoint, mkPts, 26);
    if (hitMk >= 0) {
      if (typeof gBeep === 'function') gBeep(true);
      markInfo(MK[hitMk].id);
    }
  }
});

function measureAdd(p) {
  mPts.push(p); dot(p); if (mLine) mLine.setLatLngs(mPts); else mLine = L.polyline(mPts, { color: '#e8710a', weight: 4 }).addTo(coreState.tools);
  const total = stats(mPts).d; let html = '<b class="big">Ukupno: ' + fmtD(total) + '</b>';
  if (mPts.length < 2) { coreState.info.innerHTML = html + '<br>Dodaj još tačaka.'; return; }
  const a = mPts[mPts.length - 2], d = dist(a, p), b = bearing(a, p);
  label(L.latLng((a.lat + p.lat) / 2, (a.lng + p.lng) / 2), fmtD(d) + ' · ' + brg(b));
  html += '<br>Zadnji dio: ' + fmtD(d) + ' · bearing <b>' + brg(b) + '</b><br>Start→kraj: ' + fmtD(dist(mPts[0], p)) + ' · ' + brg(bearing(mPts[0], p));
  coreState.info.innerHTML = html + '<br><i>Računam visine…</i>'; profile(total, html); }
async function profile(total, html) {
  const my = ++coreState.token, n = Math.min(100, Math.max(2, Math.ceil(total / 50) + 1)), step = total / (n - 1), S = [];
  let seg = 0, s0 = 0, sl = dist(mPts[0], mPts[1]);
  for (let i = 0; i < n; i++) { const t = i * step; while (seg < mPts.length - 2 && t > s0 + sl) { s0 += sl; seg++; sl = dist(mPts[seg], mPts[seg + 1]); }
    const f = sl ? Math.min(1, (t - s0) / sl) : 0, a = mPts[seg], b = mPts[seg + 1]; S.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f }); }
  const el = await safeElev(S); if (my !== coreState.token) return;
  if (!el) { coreState.info.innerHTML = html + '<br>Visine nedostupne (treba internet).'; return; }
  const [up, dn] = asc(el), profM = HikeMath.computeElevationProfile(el);
  coreState.info.innerHTML = html + '<br>Uspon: <b>+' + Math.round(up) + ' m</b> · Spust: <b>−' + Math.round(dn) + ' m</b>' + (profM ? '<br>Min/Max: ' + Math.round(profM.min) + ' / ' + Math.round(profM.max) + ' m' : '');
  drawProfile(el, total); }
async function bearingTo(p) {
  let from = coreState.me; if (!from) { if (!coreState.bStart) { coreState.bStart = p; coreState.tools.clearLayers(); dot(p, '#2e7d32'); label(p, 'A'); coreState.info.innerHTML = ''; return; } from = coreState.bStart; coreState.bStart = null; }
  coreState.tools.clearLayers(); dot(from, '#2e7d32'); dot(p, '#f0622b'); L.polyline([from, p], { color: '#f0622b', weight: 3.5, dashArray: '8 6' }).addTo(coreState.tools);
  const d = dist(from, p), b = bearing(from, p);
  label(L.latLng((from.lat + p.lat) / 2, (from.lng + p.lng) / 2), 'Azimut ' + brg(b) + ' · ' + fmtD(d));
  coreState.info.innerHTML = ''; coreState.prof.style.display = 'none'; }
function buildProtractorSvgHtml(spec, radiusLabel, halfLabel) {
  const { cx, cy, size, pxRadius, showHalfRing, halfRadius, showAxes, northTri, ticks, labels, edgeSpoke } = spec;
  let s = '<svg class="radProtSvg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">';
  // Subtle dark outer halo + crisp orange rim
  s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + pxRadius.toFixed(2) + '" fill="none" stroke="rgba(12,16,14,.68)" stroke-width="4.2"/>';
  s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + pxRadius.toFixed(2) + '" fill="none" stroke="#f97316" stroke-width="2"/>';
  // Half-radius reference ring (50%)
  if (showHalfRing) {
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + halfRadius + '" fill="none" stroke="rgba(12,16,14,.55)" stroke-width="2.4" stroke-dasharray="4 5"/>';
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + halfRadius + '" fill="none" stroke="rgba(253,230,138,.78)" stroke-width="1.2" stroke-dasharray="4 5"/>';
  }
  // Subtle symmetric center crosshair (no fixed North axis line; live heading sightline sweeps 360°)
  if (showAxes) {
    const arm = Math.min(14, pxRadius * 0.18);
    s += '<line x1="' + (cx - arm).toFixed(1) + '" y1="' + cy + '" x2="' + (cx + arm).toFixed(1) + '" y2="' + cy + '" stroke="rgba(248,250,252,.65)" stroke-width="1.2"/>';
    s += '<line x1="' + cx + '" y1="' + (cy - arm).toFixed(1) + '" x2="' + cx + '" y2="' + (cy + arm).toFixed(1) + '" stroke="rgba(248,250,252,.65)" stroke-width="1.2"/>';
  }
  // Degree ticks (dark casing + bright foreground for topo & satellite readability)
  for (let i = 0; i < ticks.length; i++) {
    const t = ticks[i];
    const isN = t.deg === 0;
    const isCard = t.kind === 'cardinal';
    const isMaj = t.kind === 'major';
    const wBg = isCard ? 4 : isMaj ? 3.2 : 2.2;
    const wFg = isCard ? 2 : isMaj ? 1.5 : 1;
    const col = isN ? '#ff4d4f' : isCard ? '#ffffff' : isMaj ? '#fef3c7' : 'rgba(255,237,213,.85)';
    s += '<line x1="' + t.x1 + '" y1="' + t.y1 + '" x2="' + t.x2 + '" y2="' + t.y2 + '" stroke="rgba(12,16,14,.84)" stroke-width="' + wBg + '" stroke-linecap="round"/>';
    s += '<line x1="' + t.x1 + '" y1="' + t.y1 + '" x2="' + t.x2 + '" y2="' + t.y2 + '" stroke="' + col + '" stroke-width="' + wFg + '" stroke-linecap="round"/>';
  }
  // Crisp North pointer triangle at 0°
  s += '<polygon points="' + northTri + '" fill="#ff4d4f" stroke="rgba(12,16,14,.92)" stroke-width="1.4" stroke-linejoin="round"/>';
  // Live compass heading sightline (smjer u koji gledaš) — rotated in-place at 60 FPS inside renderHdg()
  const rayLen = Math.max(10, pxRadius - 7);
  const tipY = -(pxRadius - 2).toFixed(2);
  const headBaseY = -Math.max(6, pxRadius - 12).toFixed(2);
  s += '<g id="radHdgGrp" style="display:none">';
  s += '<g id="radHdgRay" transform="translate(' + cx + ',' + cy + ') rotate(0)">';
  s += '<line x1="0" y1="0" x2="0" y2="' + (-rayLen).toFixed(2) + '" stroke="rgba(12,16,14,.86)" stroke-width="4.4" stroke-linecap="round"/>';
  s += '<line x1="0" y1="0" x2="0" y2="' + (-rayLen).toFixed(2) + '" stroke="#00e5ff" stroke-width="2.2" stroke-linecap="round"/>';
  s += '<polygon points="0,' + tipY + ' -5,' + headBaseY + ' 5,' + headBaseY + '" fill="#00e5ff" stroke="rgba(12,16,14,.92)" stroke-width="1.4" stroke-linejoin="round"/>';
  s += '</g>';
  s += '<g id="radHdgLblG" transform="translate(' + cx + ',' + cy + ')"><text id="radHdgTxt" class="pLbl hdgLbl" x="0" y="0"></text></g>';
  s += '</g>';
  // Half-radius distance tag (placed at 225° or 315° away from edge spoke)
  if (showHalfRing && halfLabel) {
    const avoidDeg = edgeSpoke ? edgeSpoke.deg : -999;
    const tagDeg = Math.abs((((avoidDeg - 225) + 540) % 360) - 180) < 35 ? 315 : 225;
    const a = (tagDeg * Math.PI) / 180;
    const tx = +(cx + halfRadius * Math.sin(a)).toFixed(1);
    const ty = +(cy - halfRadius * Math.cos(a)).toFixed(1);
    s += '<g transform="translate(' + tx + ',' + ty + ')"><text class="pLbl ringLbl" x="0" y="0">' + esc(halfLabel) + '</text></g>';
  }
  // Outer radius distance tag (placed cleanly inside rim at 150° or 210° when room allows)
  if (radiusLabel && pxRadius >= 65) {
    const rDeg = (edgeSpoke && Math.abs((((edgeSpoke.deg - 150) + 540) % 360) - 180) < 30) ? 210 : 150;
    const a = (rDeg * Math.PI) / 180;
    const rx = +(cx + (pxRadius - 17) * Math.sin(a)).toFixed(1);
    const ry = +(cy - (pxRadius - 17) * Math.cos(a)).toFixed(1);
    s += '<g transform="translate(' + rx + ',' + ry + ')"><text class="pLbl ringLbl" x="0" y="0">R ' + esc(radiusLabel) + '</text></g>';
  }
  // Edge bearing callout right along the center->edge spoke
  if (edgeSpoke && pxRadius >= 55) {
    s += '<g transform="translate(' + edgeSpoke.labelX + ',' + edgeSpoke.labelY + ')"><text class="pLbl spokeLbl" x="0" y="0">' + esc(edgeSpoke.text) + '</text></g>';
  }
  // Counter-rotating cardinal, degree, and intercardinal labels
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    s += '<g transform="translate(' + l.x + ',' + l.y + ')"><text class="pLbl ' + l.kind + '" x="0" y="0">' + esc(l.text) + '</text></g>';
  }
  s += '</svg>';
  return s;
}
function getProtractorEl() {
  if (!coreState.gRadProt || !coreState.gRadProt.marker) return null;
  return typeof coreState.gRadProt.marker.getElement === 'function' ? coreState.gRadProt.marker.getElement() : coreState.gRadProt.marker._icon;
}
function syncProtractorBearing() {
  const iconEl = getProtractorEl();
  if (!iconEl) return;
  const svg = iconEl.querySelector('.radProtSvg');
  if (!svg) return;
  const b = (coreState.map && typeof coreState.map.getBearing === 'function') ? (Number(coreState.map.getBearing()) || 0) : 0;
  svg.style.transformOrigin = '50% 50%';
  svg.style.transform = Math.abs(b) > 0.05 ? 'rotate(' + (-b).toFixed(2) + 'deg)' : '';
  svg.style.setProperty('--cr', b.toFixed(2) + 'deg');
  svg.style.setProperty('--crt', '0s');
}
function updateProtractorHeading() {
  if (!coreState.gRadProt || !coreState.gRadProt.spec || !coreState.gRadProt.marker || !coreState.tools.hasLayer(coreState.gRadProt.marker)) return;
  const iconEl = getProtractorEl();
  if (!iconEl) return;
  const grp = iconEl.querySelector('#radHdgGrp');
  if (!grp) return;
  const hasHdg = Boolean(gotOri || gpsMode || hdgAt > 0);
  if (!hasHdg) {
    grp.style.display = 'none';
    return;
  }
  const { cx, cy, pxRadius } = coreState.gRadProt.spec;
  const geom = HikeMath.calcHeadingRayGeometry(cx, cy, pxRadius, hdg);
  if (!geom) return;
  grp.style.display = '';
  const ray = iconEl.querySelector('#radHdgRay');
  if (ray) ray.setAttribute('transform', 'translate(' + cx + ',' + cy + ') rotate(' + geom.deg + ')');
  const lblG = iconEl.querySelector('#radHdgLblG');
  const txt = iconEl.querySelector('#radHdgTxt');
  if (lblG && txt) {
    lblG.setAttribute('transform', 'translate(' + geom.labelX + ',' + geom.labelY + ')');
    txt.textContent = pxRadius >= 55 ? brg(geom.angleNorm) : '';
  }
}
function removeProtractorMarker() {
  if (coreState.gRadProt && coreState.gRadProt.marker) {
    if (coreState.tools.hasLayer(coreState.gRadProt.marker)) coreState.tools.removeLayer(coreState.gRadProt.marker);
    coreState.gRadProt.marker = null;
    coreState.gRadProt.spec = null;
  }
}
function redrawRadiusProtractor() {
  if (!coreState.gRadProt) return;
  removeProtractorMarker();
  const pitch = (coreState.map && coreState.map._ml && typeof coreState.map._ml.getPitch === 'function') ? (Number(coreState.map._ml.getPitch()) || 0) : 0;
  // In 3D tilted view, hide flat screen-space SVG protractor so native 3D-draped GeoJSON circle stays accurate
  if (pitch > 5) return;
  const c = coreState.gRadProt.center;
  const r = coreState.gRadProt.radiusM;
  const east = HikeMath.destinationPoint(c.lat, c.lng, r, 90);
  const pC = coreState.map.latLngToLayerPoint(c);
  const pE = coreState.map.latLngToLayerPoint(L.latLng(east.lat, east.lng));
  const pxR = Math.hypot(pE.x - pC.x, pE.y - pC.y);
  const edgeBrg = coreState.gRadProt.edge ? bearing(c, coreState.gRadProt.edge) : null;
  const spec = HikeMath.buildProtractorSpec(pxR, { edgeBearingDeg: edgeBrg });
  if (!spec) return;
  coreState.gRadProt.spec = spec;
  const html = buildProtractorSvgHtml(spec, fmtD(r), fmtD(r / 2));
  const icon = L.divIcon({
    className: 'radProtIcon',
    html,
    iconSize: [spec.size, spec.size],
    iconAnchor: [spec.cx, spec.cy]
  });
  coreState.gRadProt.marker = L.marker(c, { icon, interactive: false, keyboard: false, zIndexOffset: 200 }).addTo(coreState.tools);
  syncProtractorBearing();
  updateProtractorHeading();
}
function syncRadiusGeoJson() {
  if (!coreState.gRadProt) {
    if (coreState.map && typeof coreState.map.clearRadiusGeoJson === 'function') coreState.map.clearRadiusGeoJson();
    return;
  }
  const fc = HikeMath.buildRadiusGeoJson(coreState.gRadProt.center, coreState.gRadProt.radiusM, {
    edge: coreState.gRadProt.edge,
    steps: 64
  });
  if (coreState.map && typeof coreState.map.setRadiusGeoJson === 'function') coreState.map.setRadiusGeoJson(fc);
}
let gRadPanelOpen = false;
let gRadPanelOpenedAt = 0;
let gRadHistoryPushed = false;
let gRadIgnorePopstateCount = 0;
function isRadiusPanelOpen() {
  const ipEl = $('ip');
  return !!(gRadPanelOpen && ipEl && ipEl.style.display !== 'none' && coreState.info.querySelector('.radPanel'));
}
function pushRadiusPanelHistory() {
  if (gRadHistoryPushed) return;
  try {
    const prev = (history.state && typeof history.state === 'object') ? history.state : {};
    history.pushState({ ...prev, hikeRadPanel: true }, '');
    gRadHistoryPushed = true;
  } catch (e) {}
}
function closeRadiusPanel(opts = {}) {
  const trigger = opts && opts.fromPopstate ? 'popstate' : ((opts && opts.trigger) || 'outside');
  const act = HikeMath.resolveRadiusPanelDismissAction({ trigger });
  const wasOpen = isRadiusPanelOpen() || gRadPanelOpen;
  gRadPanelOpen = false;
  if (coreState.info.querySelector('.radPanel')) {
    coreState.info.innerHTML = '';
    $('ip').classList.remove('rad-panel');
  }
  if (act.popHistory && gRadHistoryPushed) {
    gRadHistoryPushed = false;
    try {
      if (history.state && history.state.hikeRadPanel) {
        gRadIgnorePopstateCount++;
        history.back();
      }
    } catch (e) {}
  } else if (!act.popHistory) {
    gRadHistoryPushed = false;
  }
  if (wasOpen) {
    if (typeof gUpdateCross === 'function') gUpdateCross();
    if (typeof gTickHud === 'function') gTickHud();
  }
}
function renderRadiusInfoCard() {
  if (!coreState.gRadProt) return;
  const r = Math.round(coreState.gRadProt.radiusM);
  const presets = [
    { m: 250, l: '250m' },
    { m: 500, l: '500m' },
    { m: 1000, l: '1km' },
    { m: 2000, l: '2km' },
    { m: 5000, l: '5km' }
  ];
  let h = '<div class="radPanel">' +
    '<b class="big">Radius: ' + fmtD(r) + '</b>' +
    '<div class="radStats">Promjer: ' + fmtD(2 * r) + ' · Površina: ' + (Math.PI * r * r / 1e6).toFixed(3) + ' km²</div>';
  if (coreState.gRadProt.edge) {
    h += '<div class="radStats">Azimut centar→rub: <b>' + brg(bearing(coreState.gRadProt.center, coreState.gRadProt.edge)) + '</b></div>';
  }
  h += '<span class="radFollowNote' + (coreState.gRadProt.followMe ? '' : ' fixed') + '">' + (coreState.gRadProt.followMe ? '● Prati moju GPS lokaciju' : '○ Fiksna tačka') + '</span>';
  h += '<div class="radQuickRow">';
  for (let i = 0; i < presets.length; i++) {
    const p = presets[i];
    const cls = Math.abs(r - p.m) < 0.5 ? 'radOn' : 'gray';
    h += '<button type="button" class="' + cls + '" onclick="setRadiusSize(' + p.m + ')">' + p.l + '</button>';
  }
  h += '</div>' +
    '<div class="radCustomRow">' +
      '<button type="button" class="gray radStep" onclick="stepRadiusSize(-1)" aria-label="Smanji radijus">−</button>' +
      '<div class="radInWrap"><input id="radMetersIn" type="number" inputmode="numeric" min="10" max="500000" value="' + r + '" aria-label="Radijus u metrima" onkeydown="if(event.key===\'Enter\'){event.preventDefault();confirmRadiusPanel();}"/><span class="radUnit">m</span></div>' +
      '<button type="button" class="radApply" onclick="confirmRadiusPanel()" aria-label="Potvrdi radijus" title="Potvrdi i zatvori">✓</button>' +
      '<button type="button" class="gray radStep" onclick="stepRadiusSize(1)" aria-label="Povećaj radijus">+</button>' +
    '</div>' +
    '<div class="radActRow">' +
      '<button type="button" class="' + (coreState.gRadProt.followMe ? 'on' : 'gray') + '" onclick="toggleRadiusFollow()">' + (coreState.gRadProt.followMe ? 'GPS: DA' : 'Prati GPS') + '</button>' +
      '<button type="button" class="red off" onclick="clearRadius()">✕ Ugasi</button>' +
    '</div></div>';
  const wasOpen = gRadPanelOpen;
  coreState.info.innerHTML = h;
  gRadPanelOpen = true;
  if (!wasOpen) {
    gRadPanelOpenedAt = Date.now();
    pushRadiusPanelHistory();
  }
}
function updateRadiusCenter(ll) {
  if (!coreState.gRadProt || !ll) return;
  coreState.gRadProt.center = L.latLng(ll.lat, ll.lng);
  coreState.gRadProt.edge = null;
  syncRadiusGeoJson();
  const pitch = (coreState.map && coreState.map._ml && typeof coreState.map._ml.getPitch === 'function') ? (Number(coreState.map._ml.getPitch()) || 0) : 0;
  if (pitch <= 5) {
    if (coreState.gRadProt.marker && coreState.tools.hasLayer(coreState.gRadProt.marker)) {
      coreState.gRadProt.marker.setLatLng(coreState.gRadProt.center);
      syncProtractorBearing();
      updateProtractorHeading();
    } else {
      redrawRadiusProtractor();
    }
  } else if (coreState.gRadProt.marker) {
    removeProtractorMarker();
  }
}
function setRadiusSize(meters, opts = {}) {
  const r = Math.min(500000, Math.max(10, Math.round(Number(meters) || 0)));
  if (!r) return;
  const center = (coreState.gRadProt && coreState.gRadProt.followMe && coreState.me)
    ? coreState.me
    : (coreState.gRadProt ? coreState.gRadProt.center : (coreState.me || coreState.map.getCenter()));
  const followMe = coreState.gRadProt ? !!coreState.gRadProt.followMe : !!coreState.me;
  drawRadius(center, r, null, { followMe, fit: true, renderCard: opts.renderCard !== false });
}
function stepRadiusSize(dir) {
  const cur = coreState.gRadProt ? coreState.gRadProt.radiusM : 500;
  setRadiusSize(HikeMath.stepRadiusMeters(cur, dir));
}
function confirmRadiusPanel() {
  const el = $('radMetersIn');
  const act = HikeMath.resolveRadiusPanelDismissAction({
    trigger: 'confirm',
    inputVal: el ? el.value : null,
    currentRadiusM: coreState.gRadProt ? coreState.gRadProt.radiusM : 500
  });
  if (el && typeof el.blur === 'function') el.blur();
  if (act.applyRadiusM != null) {
    setRadiusSize(act.applyRadiusM, { renderCard: false });
  }
  closeRadiusPanel({ trigger: 'confirm' });
}
function applyRadiusInput() {
  confirmRadiusPanel();
}
function toggleRadiusFollow() {
  if (!coreState.gRadProt) return;
  if (!coreState.gRadProt.followMe) {
    if (!coreState.me) {
      startWatch();
      coreState.gRadProt.followMe = true;
    } else {
      coreState.gRadProt.followMe = true;
      coreState.gRadProt.center = L.latLng(coreState.me.lat, coreState.me.lng);
      coreState.gRadProt.edge = null;
      syncRadiusGeoJson();
      redrawRadiusProtractor();
    }
  } else {
    coreState.gRadProt.followMe = false;
  }
  renderRadiusInfoCard();
  if (typeof gTickHud === 'function') gTickHud();
}
function clearRadius(silent = false) {
  removeProtractorMarker();
  coreState.gRadProt = null;
  coreState.rCenter = null;
  if (coreState.map && typeof coreState.map.clearRadiusGeoJson === 'function') coreState.map.clearRadiusGeoJson();
  if (!silent) {
    closeRadiusPanel({ trigger: 'off' });
    coreState.info.innerHTML = '';
    if (typeof gUpdateCross === 'function') gUpdateCross();
    if (typeof gTickHud === 'function') gTickHud();
  }
}
document.addEventListener('pointerdown', e => {
  if (!isRadiusPanelOpen()) return;
  if (Date.now() - gRadPanelOpenedAt < 120) return;
  const ipEl = $('ip');
  if (ipEl && ipEl.contains(e.target)) return;
  closeRadiusPanel({ trigger: 'outside' });
}, true);
window.addEventListener('popstate', () => {
  if (gRadIgnorePopstateCount > 0) {
    gRadIgnorePopstateCount--;
    return;
  }
  if (isRadiusPanelOpen()) {
    closeRadiusPanel({ fromPopstate: true });
  } else {
    gRadHistoryPushed = false;
  }
});

coreState.map.getContainer().addEventListener('touchstart', e => {
  if (e.touches && e.touches.length >= 2) {
    const isCarNavNow = typeof navT !== 'undefined' && !!navT && !!navT.rt && navT.prof === 'car';
    const pauseMs = isCarNavNow && typeof HikeMath !== 'undefined' && HikeMath.CAR_AUTO_ZOOM_PAUSE_MS ? HikeMath.CAR_AUTO_ZOOM_PAUSE_MS : 18000;
    coreState.gAutoZoomUntil = 0; coreState.gAutoZoomPauseUntil = Date.now() + pauseMs;
  }
}, { passive: true });
coreState.map.on('zoomstart', () => {
  if (!(coreState.map && coreState.map._inCarNavJump) && Date.now() > coreState.gAutoZoomUntil) {
    const isCarNavNow = typeof navT !== 'undefined' && !!navT && !!navT.rt && navT.prof === 'car';
    const pauseMs = isCarNavNow && typeof HikeMath !== 'undefined' && HikeMath.CAR_AUTO_ZOOM_PAUSE_MS ? HikeMath.CAR_AUTO_ZOOM_PAUSE_MS : 18000;
    coreState.gAutoZoomPauseUntil = Date.now() + pauseMs;
  }
  const iconEl = getProtractorEl();
  if (iconEl) iconEl.style.opacity = '0';
});
coreState.map.on('zoomend viewreset', redrawRadiusProtractor);
coreState.map.on('rotate', () => {
  if (coreState.gRadProt && coreState.gRadProt.marker) syncProtractorBearing();
});
coreState.map.on('pitch pitchend', () => {
  if (!coreState.gRadProt) return;
  const pitch = (coreState.map && coreState.map._ml && typeof coreState.map._ml.getPitch === 'function') ? (Number(coreState.map._ml.getPitch()) || 0) : 0;
  if (pitch > 5) {
    if (coreState.gRadProt.marker) removeProtractorMarker();
  } else if (!coreState.gRadProt.marker) {
    redrawRadiusProtractor();
  }
});

function radiusClick(p) { if (!coreState.rCenter) { coreState.tools.clearLayers(); clearRadius(true); coreState.rCenter = p; dot(p, '#2e7d32'); label(p, 'C'); coreState.info.innerHTML = ''; gTickHud(); return; } drawRadius(coreState.rCenter, dist(coreState.rCenter, p), p, { followMe: false }); coreState.rCenter = null; }
function drawRadius(c, r, edge, opts = {}) {
  compassListen();
  coreState.tools.clearLayers();
  clearRadius(true);
  const center = L.latLng(c.lat, c.lng);
  const radiusM = Math.max(1, Number(r) || 0);
  if (typeof gRadStr !== 'undefined') gRadStr = String(Math.round(radiusM));
  const edgePt = edge ? L.latLng(edge.lat, edge.lng) : null;
  const followMe = !edgePt && Boolean(opts && opts.followMe);
  coreState.gRadProt = { center, radiusM, edge: edgePt, followMe, marker: null, spec: null };
  syncRadiusGeoJson();
  if (opts.renderCard !== false) renderRadiusInfoCard();
  if (!opts || opts.fit !== false) {
    const ring = HikeMath.buildGeodeticCircleRing(center, radiusM, 64);
    if (ring && ring.length >= 4) {
      const b = L.latLngBounds(ring.map(pt => L.latLng(pt[1], pt[0])));
      coreState.map.fitBounds(b, { paddingTopLeft: [50, 186], paddingBottomRight: [50, 112] });
    }
  }
  redrawRadiusProtractor();
}
async function elevAt(p) { coreState.tools.clearLayers(); dot(p); coreState.info.innerHTML = '<b>' + fmtLL(p) + '</b><br><i>Računam visinu…</i>';
  const my = ++coreState.token, el = await safeElev([p]); if (my !== coreState.token) return;
  coreState.info.innerHTML = '<b>' + fmtLL(p) + '</b><br>' + (el ? 'Nadmorska visina: <b class="big">' + Math.round(el[0]) + ' m</b>' : 'Visina nedostupna (treba internet).') + (coreState.me ? '<br>Od tebe: ' + fmtD(dist(coreState.me, p)) + ' · ' + brg(bearing(coreState.me, p)) : '');
}

// Locked public window.* contract: 13 stable references + 54 functions (zero TDZ)
Object.assign(window, {
  // 13 stable references
  LAY,
  CARD,
  gVecDecodedCache,
  alptopo: coreState.alptopo,
  vec: coreState.vec,
  street: coreState.street,
  sat: coreState.sat,
  trails: coreState.trails,
  map: coreState.map,
  tools: coreState.tools,
  trk: coreState.trk,
  info: coreState.info,
  prof: coreState.prof,
  // 54 functions
  $,
  esc,
  gIco,
  idb,
  dbGet,
  dbSet,
  dbDel,
  gMvtTrackPut,
  gMvtTrackDelete,
  gMvtMatchCached,
  setRotOrig,
  dot,
  label,
  sheet,
  rad,
  deg,
  dist,
  bearing,
  brg,
  fmtD,
  fmtLL,
  fmtT,
  asc,
  stats,
  safeElev,
  drawProfile,
  markAutoZoom,
  toggleAutoZoom,
  centerOnMe,
  gHideTravelPlace,
  gResetTravelPlace,
  gPositionPlaceSign,
  maybeRestartWatch,
  startWatch,
  locGo,
  setMode,
  resetTools,
  clearDrawings,
  measureAdd,
  bearingTo,
  elevAt,
  updateProtractorHeading,
  isRadiusPanelOpen,
  closeRadiusPanel,
  renderRadiusInfoCard,
  updateRadiusCenter,
  setRadiusSize,
  stepRadiusSize,
  confirmRadiusPanel,
  applyRadiusInput,
  toggleRadiusFollow,
  clearRadius,
  radiusClick,
  drawRadius
});

