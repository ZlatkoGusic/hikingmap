// ViaPeak — Dual-resolution Terrarium DEM tile cache & sampler (100% worker-side decoding, 0 main-thread getImageData)
import { decodeDemTileWorker } from '../core/dem-query.js';

export const gDemTileCache = new Map();
export const G_DEM_ZOOM_NEAR = 12; // ~27 m/px ultra-sharp nearby hills & ridges (0..12 km)
export const G_DEM_ZOOM_FAR = 10;  // ~110 m/px wide alpine horizon (12..80 km)
export const G_DEM_CACHE_NAME = 'hike-dem-v1';

const DEM_TILE_PX = 256;
const DEM_CACHE_LIMIT = 140;

function sampleTilePx(z, tx, ty, px, py) {
  const n = 1 << z;
  if (ty < 0 || ty >= n) return null;
  const wtx = ((tx % n) + n) % n;
  const grid = gDemTileCache.get(z + '/' + wtx + '/' + ty);
  if (!grid || grid.length < DEM_TILE_PX * DEM_TILE_PX) return null;
  const v = grid[py * DEM_TILE_PX + px];
  return Number.isFinite(v) ? v : null;
}

/**
 * Bilinear elevation sampler across decoded Float32Array Terrarium grids,
 * with seamless cross-tile interpolation at tile seams (x = 255 / y = 255).
 */
export function gSampleDemElevAtZoom(lat, lng, z) {
  const hm = globalThis.HikeMath;
  if (!hm || typeof hm.latLngToTilePx !== 'function') return null;
  const p = hm.latLngToTilePx(lat, lng, z);
  const x0 = p.px, y0 = p.py;
  const e00 = sampleTilePx(z, p.tx, p.ty, x0, y0);
  if (e00 == null) return null;

  const fx = Math.max(0, Math.min(1, p.pxF - x0));
  const fy = Math.max(0, Math.min(1, p.pyF - y0));

  const x1Tx = x0 + 1 < DEM_TILE_PX ? p.tx : p.tx + 1;
  const x1Px = x0 + 1 < DEM_TILE_PX ? x0 + 1 : 0;
  const y1Ty = y0 + 1 < DEM_TILE_PX ? p.ty : p.ty + 1;
  const y1Py = y0 + 1 < DEM_TILE_PX ? y0 + 1 : 0;

  const e10 = sampleTilePx(z, x1Tx, p.ty, x1Px, y0);
  const e01 = sampleTilePx(z, p.tx, y1Ty, x0, y1Py);
  const e11 = sampleTilePx(z, x1Tx, y1Ty, x1Px, y1Py);

  const v10 = e10 != null ? e10 : e00;
  const v01 = e01 != null ? e01 : e00;
  const v11 = e11 != null ? e11 : (e10 != null ? e10 : v01);
  const top = e00 + (v10 - e00) * fx;
  const bot = v01 + (v11 - v01) * fx;
  return top + (bot - top) * fy;
}

export function gSampleDemElev(lat, lng) {
  // Dual-resolution sampler: ultra-sharp z=12 near observer, seamless fallback to z=10 out to 80 km
  const near = gSampleDemElevAtZoom(lat, lng, G_DEM_ZOOM_NEAR);
  if (near != null) return near;
  return gSampleDemElevAtZoom(lat, lng, G_DEM_ZOOM_FAR);
}

/**
 * Loads and decodes a DEM tile off-main-thread via relief-worker.js (`decodeDem`).
 * Strictly offline-safe: tries Cache Storage first (`cacheOnly: true`); only allows
 * worker network fetch when `navigator.onLine !== false`.
 */
export async function gLoadDemTile(z, tx, ty) {
  const n = 1 << z;
  if (ty < 0 || ty >= n) return false;
  const wtx = ((tx % n) + n) % n;
  const key = z + '/' + wtx + '/' + ty;
  if (gDemTileCache.has(key)) return true;

  let tile = await decodeDemTileWorker(z, wtx, ty, true);
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!tile && isOnline) {
    tile = await decodeDemTileWorker(z, wtx, ty, false);
  }
  if (!tile || !tile.grid || tile.grid.length < DEM_TILE_PX * DEM_TILE_PX) return false;

  if (gDemTileCache.size >= DEM_CACHE_LIMIT) {
    const firstKey = gDemTileCache.keys().next().value;
    gDemTileCache.delete(firstKey);
  }
  gDemTileCache.set(key, tile.grid);
  return true;
}

export async function gLoadDemGridProgressive(obsLat, obsLng, onInnerReady) {
  const hm = globalThis.HikeMath;
  const cNear = hm.latLngToTilePx(obsLat, obsLng, G_DEM_ZOOM_NEAR);
  const maxNear = (1 << G_DEM_ZOOM_NEAR) - 1;
  const cFar = hm.latLngToTilePx(obsLat, obsLng, G_DEM_ZOOM_FAR);
  const maxFar = (1 << G_DEM_ZOOM_FAR) - 1;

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
