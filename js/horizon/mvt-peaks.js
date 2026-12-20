// ViaPeak — OpenFreeMap MVT tile template & mountain peak vector tile loader (Nivo 0)
export const G_MVT_CACHE_NAME = 'hike-mvt-v1';
export const G_OFM_TPL_KEY = 'hike_ofm_tpl_v1';
export const G_OFM_DEFAULT_TPL = 'https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf';

const gMvtPeakTileCache = new Map();
let gOfmTplPromise = null;

export async function gGetOpenFreeMapTileTemplate() {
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

export async function gLoadMvtPeakTile(tpl, z, tx, ty) {
  const key = z + '/' + tx + '/' + ty;
  if (gMvtPeakTileCache.has(key)) return gMvtPeakTileCache.get(key);
  const hm = globalThis.HikeMath;
  const url = tpl.replace('{z}', z).replace('{x}', tx).replace('{y}', ty);
  const canonMvtKey = (hm && hm.makeCanonicalTileCacheKey)
    ? hm.makeCanonicalTileCacheKey('alptopo-vec', z, tx, ty)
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
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];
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
    peaks = hm.decodeMvtMountainPeaks(new Uint8Array(buf), z, tx, ty);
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

export async function gFetchOpenFreeMapPeaks(obsLat, obsLng, onBatch) {
  const hm = globalThis.HikeMath;
  const tpl = await gGetOpenFreeMapTileTemplate();
  const zNear = 12, maxNear = Math.pow(2, zNear) - 1;
  const zFar = 10, maxFar = Math.pow(2, zFar) - 1;
  const cNear = hm.latLngToTilePx(obsLat, obsLng, zNear);
  const cFar = hm.latLngToTilePx(obsLat, obsLng, zFar);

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
