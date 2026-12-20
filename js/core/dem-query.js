// ViaPeak — Shared Offline-First DEM Query Engine (Level 0, zero internal imports, 100% worker-side decoding)
// Uses lazy relief-worker.js ('decodeDem') -> transferred Float32Array LRU, tile-seam Horn 3x3, TPI, 10km horizon & batch API.

const DEM_QUERY_ZOOMS = [12, 11, 10, 9, 8];
const MAX_LRU_TILES = 36;
const WORKER_TIMEOUT_MS = 8000;
const TPI_RADIUS_M = 300;
const TPI_RING_POINTS = 16;
const HORIZON_MAX_DIST_M = 10000;
const TILE_PX = 256;

const tileLru = new Map();
const inFlight = new Map();
const pendingReqs = new Map();
let demWorker = null;
let demWorkerBroken = false;
let nextReqId = 1;

export function canUseDemWorker(env = globalThis) {
  if (!env || typeof env.Worker !== 'function' || typeof env.OffscreenCanvas === 'undefined' ||
      typeof env.createImageBitmap !== 'function' || typeof env.document === 'undefined') return false;
  try {
    const probe = new env.OffscreenCanvas(1, 1);
    return Boolean(probe && typeof probe.getContext === 'function' && probe.getContext('2d'));
  } catch (e) {
    return false;
  }
}

export function resolveDemWorkerUrl() {
  if (typeof document !== 'undefined' && document.baseURI) return new URL('./js/bridge/relief-worker.js', document.baseURI).href;
  if (typeof location !== 'undefined' && location.href) return new URL('./js/bridge/relief-worker.js', location.href).href;
  return './js/bridge/relief-worker.js';
}

function failAllPending(markBroken) {
  for (const [, entry] of pendingReqs) { clearTimeout(entry.timer); entry.resolve(null); }
  pendingReqs.clear();
  if (markBroken) demWorkerBroken = true;
}

function ensureDemWorker() {
  if (demWorkerBroken || !canUseDemWorker()) return null;
  if (demWorker) return demWorker;
  try {
    const w = new Worker(resolveDemWorkerUrl(), { type: 'module' });
    w.onmessage = (ev) => {
      const msg = ev && ev.data;
      if (!msg || msg.id == null) return;
      const entry = pendingReqs.get(msg.id);
      if (!entry) return;
      pendingReqs.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.miss || msg.error || !msg.buffer) {
        if (msg.workerFallback) demWorkerBroken = true;
        entry.resolve(null);
        return;
      }
      entry.resolve({ w: Number(msg.w) || TILE_PX, h: Number(msg.h) || TILE_PX, grid: new Float32Array(msg.buffer) });
    };
    w.onerror = () => {
      try { w.terminate(); } catch (e) {}
      if (demWorker === w) demWorker = null;
      failAllPending(true);
    };
    demWorker = w;
    return demWorker;
  } catch (e) {
    demWorkerBroken = true;
    return null;
  }
}

function lruGet(key) {
  if (!tileLru.has(key)) return null;
  const val = tileLru.get(key);
  tileLru.delete(key);
  tileLru.set(key, val);
  return val;
}

function lruSet(key, val) {
  if (tileLru.has(key)) tileLru.delete(key);
  tileLru.set(key, val);
  while (tileLru.size > MAX_LRU_TILES) tileLru.delete(tileLru.keys().next().value);
}

const wrapTileX = (x, z) => { const n = 1 << z; return ((x % n) + n) % n; };

function latLngToGlobalPx(lat, lng, z) {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clamped * Math.PI) / 180);
  const scale = TILE_PX * (1 << z);
  return {
    gx: ((lng + 180) / 360) * scale,
    gy: (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale
  };
}

function decodeTileFromWorker(z, x, y, cacheOnly = true) {
  const n = 1 << z;
  if (y < 0 || y >= n) return Promise.resolve(null);
  const wx = wrapTileX(x, z);
  const key = z + '/' + wx + '/' + y;
  const cached = lruGet(key);
  if (cached) return Promise.resolve(cached);
  if (inFlight.has(key)) return inFlight.get(key);

  const worker = ensureDemWorker();
  if (!worker) return Promise.resolve(null);

  const p = new Promise((resolve) => {
    const id = nextReqId++;
    const timer = setTimeout(() => {
      pendingReqs.delete(id);
      try { worker.postMessage({ type: 'cancel', id }); } catch (e) {}
      resolve(null);
    }, WORKER_TIMEOUT_MS);
    pendingReqs.set(id, { resolve, timer });
    try {
      worker.postMessage({ type: 'decodeDem', id, z, x: wx, y, cacheOnly });
    } catch (e) {
      clearTimeout(timer);
      pendingReqs.delete(id);
      resolve(null);
    }
  }).then((tile) => {
    inFlight.delete(key);
    if (!tile || !tile.grid) return null;
    const entry = { z, x: wx, y, w: tile.w, h: tile.h, grid: tile.grid };
    lruSet(key, entry);
    return entry;
  });

  inFlight.set(key, p);
  return p;
}

function sampleGridAtGlobalPx(z, gx, gy) {
  const hm = globalThis.HikeMath;
  if (!hm || typeof hm.sampleBilinear !== 'function') return NaN;
  const scale = TILE_PX * (1 << z);
  const wgx = ((gx % scale) + scale) % scale;
  const cgy = Math.max(0, Math.min(scale - 1e-6, gy));
  const tx = Math.floor(wgx / TILE_PX);
  const ty = Math.floor(cgy / TILE_PX);
  const tile = lruGet(z + '/' + tx + '/' + ty);
  return tile ? hm.sampleBilinear(tile.grid, tile.w, tile.h, wgx - tx * TILE_PX, cgy - ty * TILE_PX) : NaN;
}

function sampleLatLngCached(lat, lng, z) {
  const { gx, gy } = latLngToGlobalPx(lat, lng, z);
  return sampleGridAtGlobalPx(z, gx, gy);
}

async function findBestCachedTile(lat, lng, zooms = DEM_QUERY_ZOOMS) {
  for (let i = 0; i < zooms.length; i++) {
    const z = zooms[i];
    const { gx, gy } = latLngToGlobalPx(lat, lng, z);
    const tx = Math.floor(gx / TILE_PX);
    const ty = Math.floor(gy / TILE_PX);
    const tile = await decodeTileFromWorker(z, tx, ty, true);
    if (tile) return { z, tile, gx, gy };
  }
  return null;
}

async function preloadTilesAtZoom(z, coords) {
  const seen = new Set();
  const tasks = [];
  const n = 1 << z;
  for (let i = 0; i < coords.length; i++) {
    const tx = wrapTileX(coords[i][0], z);
    const ty = coords[i][1];
    if (ty < 0 || ty >= n) continue;
    const k = z + '/' + tx + '/' + ty;
    if (seen.has(k)) continue;
    seen.add(k);
    tasks.push(decodeTileFromWorker(z, tx, ty, true));
  }
  if (tasks.length) await Promise.all(tasks);
}

export function decodeDemTileWorker(z, x, y, cacheOnly = true) { return decodeTileFromWorker(z, x, y, cacheOnly); }

export function clearDemQueryCache() {
  tileLru.clear();
  if (demWorker) {
    try { demWorker.postMessage({ type: 'clearCache' }); } catch (e) {}
  }
}

export async function queryElevationOfflineFirst(lat, lng, opts = {}) {
  const hm = globalThis.HikeMath;
  const hit = await findBestCachedTile(lat, lng, opts.zooms || DEM_QUERY_ZOOMS);
  if (hit && hm) {
    const elevM = sampleGridAtGlobalPx(hit.z, hit.gx, hit.gy);
    if (Number.isFinite(elevM)) {
      return { elevM, source: 'dem', demZoom: hit.z, mpp: hm.demMetersPerPixel(lat, hit.z, TILE_PX) };
    }
  }
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (isOnline && opts.allowOnline !== false && typeof globalThis.safeElev === 'function') {
    try {
      const arr = await globalThis.safeElev([{ lat, lng }]);
      if (arr && Number.isFinite(arr[0])) return { elevM: arr[0], source: 'online', demZoom: null, mpp: null };
    } catch (e) {}
  }
  return { elevM: null, source: 'offline-missing', demZoom: null, mpp: null };
}

export async function queryElevationsBatch(points, opts = {}) {
  if (!Array.isArray(points) || !points.length) return [];
  const hm = globalThis.HikeMath;
  const zooms = opts.zooms || DEM_QUERY_ZOOMS;
  const results = new Array(points.length).fill(null);

  for (let zi = 0; zi < zooms.length; zi++) {
    const z = zooms[zi];
    const missingIdx = [];
    for (let i = 0; i < points.length; i++) if (!results[i]) missingIdx.push(i);
    if (!missingIdx.length) break;
    const coords = missingIdx.map((idx) => {
      const { gx, gy } = latLngToGlobalPx(points[idx].lat, points[idx].lng, z);
      return [Math.floor(gx / TILE_PX), Math.floor(gy / TILE_PX)];
    });
    await preloadTilesAtZoom(z, coords);
    for (let i = 0; i < missingIdx.length; i++) {
      const idx = missingIdx[i];
      const p = points[idx];
      const v = sampleLatLngCached(p.lat, p.lng, z);
      if (Number.isFinite(v)) {
        results[idx] = { elevM: v, source: 'dem', demZoom: z, mpp: hm ? hm.demMetersPerPixel(p.lat, z, TILE_PX) : null };
      }
    }
  }
  for (let i = 0; i < points.length; i++) {
    if (!results[i]) results[i] = { elevM: null, source: 'offline-missing', demZoom: null, mpp: null };
  }
  return results;
}

export async function queryPointTerrain(lat, lng, opts = {}) {
  const hm = globalThis.HikeMath;
  const date = opts.date || new Date();
  const base = await queryElevationOfflineFirst(lat, lng, opts);

  if (base.source !== 'dem' || !hm) {
    const solar = hm && typeof hm.computeSolarHorizon === 'function' ? hm.computeSolarHorizon(lat, lng, date, null) : null;
    return {
      lat, lng, elevM: base.elevM, source: base.source, demZoom: null, mpp: null,
      pressureHpa: Number.isFinite(base.elevM) && hm ? hm.stdPressureHpa(base.elevM) : null,
      slope: null, tpi: null, horizon: null, solar
    };
  }

  const z = base.demZoom;
  const { gx, gy } = latLngToGlobalPx(lat, lng, z);
  const seamCoords = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) seamCoords.push([Math.floor((gx + dx) / TILE_PX), Math.floor((gy + dy) / TILE_PX)]);
  }
  const tpiPts = [];
  for (let i = 0; i < TPI_RING_POINTS; i++) tpiPts.push(hm.destinationPoint(lat, lng, TPI_RADIUS_M, (i * 360) / TPI_RING_POINTS));
  const tpiCoords = tpiPts.map((pt) => {
    const g = latLngToGlobalPx(pt.lat, pt.lng, z);
    return [Math.floor(g.gx / TILE_PX), Math.floor(g.gy / TILE_PX)];
  });
  await preloadTilesAtZoom(z, seamCoords.concat(tpiCoords));

  const z3x3 = new Float64Array(9);
  for (let r = -1; r <= 1; r++) {
    for (let c = -1; c <= 1; c++) z3x3[(r + 1) * 3 + (c + 1)] = sampleGridAtGlobalPx(z, gx + c, gy + r);
  }
  const slope = hm.computeSlopeAspectHorn(z3x3, base.mpp);

  const ringElevs = [];
  for (let i = 0; i < tpiPts.length; i++) {
    const rv = sampleLatLngCached(tpiPts[i].lat, tpiPts[i].lng, z);
    if (Number.isFinite(rv)) ringElevs.push(rv);
  }
  const tpi = hm.computeTpiAndClass(base.elevM, ringElevs);

  const maxDistM = Number(opts.horizonMaxDistM) > 0 ? Number(opts.horizonMaxDistM) : HORIZON_MAX_DIST_M;
  const nPt = hm.destinationPoint(lat, lng, maxDistM, 0);
  const ePt = hm.destinationPoint(lat, lng, maxDistM, 90);
  const sPt = hm.destinationPoint(lat, lng, maxDistM, 180);
  const wPt = hm.destinationPoint(lat, lng, maxDistM, 270);
  const nw = latLngToGlobalPx(Math.max(lat, nPt.lat), Math.min(lng, wPt.lng), z);
  const se = latLngToGlobalPx(Math.min(lat, sPt.lat), Math.max(lng, ePt.lng), z);
  const horizCoords = [];
  for (let ty = Math.floor(nw.gy / TILE_PX); ty <= Math.floor(se.gy / TILE_PX); ty++) {
    for (let tx = Math.floor(nw.gx / TILE_PX); tx <= Math.floor(se.gx / TILE_PX); tx++) horizCoords.push([tx, ty]);
  }
  if (horizCoords.length <= 25) await preloadTilesAtZoom(z, horizCoords);

  const horizon = hm.computeDemHorizonProfile(base.elevM, (azDeg, distM) => {
    const pt = hm.destinationPoint(lat, lng, distM, azDeg);
    return sampleLatLngCached(pt.lat, pt.lng, z);
  }, { maxDistM });

  return {
    lat, lng, elevM: base.elevM, source: 'dem', demZoom: z, mpp: base.mpp,
    pressureHpa: hm.stdPressureHpa(base.elevM),
    slope, tpi, horizon,
    solar: hm.computeSolarHorizon(lat, lng, date, horizon)
  };
}
