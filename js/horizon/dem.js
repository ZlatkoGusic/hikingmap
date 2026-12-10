// ViaPeak — Dual-resolution Terrarium DEM tile cache, decoder & sampler (Nivo 0)
export const gDemTileCache = new Map();
export const G_DEM_ZOOM_NEAR = 12; // ~27 m/px ultra-sharp nearby hills & ridges (0..12 km)
export const G_DEM_ZOOM_FAR = 10;  // ~110 m/px wide alpine horizon (12..80 km)
export const G_DEM_CACHE_NAME = 'hike-dem-v1';

let gDemDecodeCvs = null, gDemDecodeCtx = null;

export function gSampleDemElevAtZoom(lat, lng, z) {
  const hm = globalThis.HikeMath;
  const p = hm.latLngToTilePx(lat, lng, z);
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
  const e00 = hm.decodeTerrariumElev(buf[i00], buf[i00 + 1], buf[i00 + 2]);
  if (e00 == null) return null;
  const e10 = hm.decodeTerrariumElev(buf[i10], buf[i10 + 1], buf[i10 + 2]);
  const e01 = hm.decodeTerrariumElev(buf[i01], buf[i01 + 1], buf[i01 + 2]);
  const e11 = hm.decodeTerrariumElev(buf[i11], buf[i11 + 1], buf[i11 + 2]);
  if (e10 == null || e01 == null || e11 == null) return e00;
  const top = e00 + (e10 - e00) * fx;
  const bot = e01 + (e11 - e01) * fx;
  return top + (bot - top) * fy;
}

export function gSampleDemElev(lat, lng) {
  // Dual-resolution sampler: ultra-sharp z=12 near observer, seamless fallback to z=10 out to 80 km
  const near = gSampleDemElevAtZoom(lat, lng, G_DEM_ZOOM_NEAR);
  if (near != null) return near;
  return gSampleDemElevAtZoom(lat, lng, G_DEM_ZOOM_FAR);
}

export function gDecodeDemBlob(blob) {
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

export async function gLoadDemTile(z, tx, ty) {
  const key = z + '/' + tx + '/' + ty;
  if (gDemTileCache.has(key)) return true;
  const hm = globalThis.HikeMath;
  const tileUrl = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + z + '/' + tx + '/' + ty + '.png';
  const canonDemKey = (hm && hm.makeCanonicalTileCacheKey)
    ? hm.makeCanonicalTileCacheKey('alptopo-dem', z, tx, ty)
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
        const ok = (hm && hm.isValidCachedTilePayload)
          ? hm.isValidCachedTilePayload('alptopo-dem', hit.status, ab)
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
        const ok = (hm && hm.isValidCachedTilePayload)
          ? hm.isValidCachedTilePayload('alptopo-dem', res.status, ab)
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

export async function gLoadDemGridProgressive(obsLat, obsLng, onInnerReady) {
  const hm = globalThis.HikeMath;
  const cNear = hm.latLngToTilePx(obsLat, obsLng, G_DEM_ZOOM_NEAR);
  const maxNear = Math.pow(2, G_DEM_ZOOM_NEAR) - 1;
  const cFar = hm.latLngToTilePx(obsLat, obsLng, G_DEM_ZOOM_FAR);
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
