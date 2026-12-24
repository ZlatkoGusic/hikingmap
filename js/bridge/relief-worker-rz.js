// ViaPeak — Return Zone Worker Compute (Adaptive Z12/Z11->Z10 DEM cascade + 2D Dijkstra + Dual Horizon)
// Imported by js/bridge/relief-worker.js (bundled inside dist/js/bridge/relief-worker.js -> dist/ stays 21 files).
import { destinationPoint, haversineApproxM } from '../math/geo.js';
import { computeDemHorizonProfile } from '../math/dem-terrain.js';
import { enumerateZ12TilesInRadius, sampleTileMapElevation } from '../math/return-zone-iso.js';
import {
  computeReturnCostGrid, RETURN_ZONE_GRID_SIZE, RETURN_ZONE_GRID_CELL_M,
  RETURN_ZONE_GRID_RADIUS_M, RETURN_ZONE_MAX_RADIUS_M, RETURN_ZONE_Z11_THRESHOLD_M
} from '../math/return-zone-grid.js';

const CASCADE_ZOOMS = [12, 11, 10];
const Z11_FETCH_CONCURRENCY = 4;

function parentTile(t, targetZ) {
  const shift = t.z - targetZ;
  const x = t.x >> shift;
  const y = t.y >> shift;
  return { z: targetZ, x, y, key: targetZ + '/' + x + '/' + y };
}

async function runBatched(items, concurrency, fn, signal) {
  let idx = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      if (signal && signal.aborted) return;
      const cur = items[idx++];
      await fn(cur);
    }
  });
  await Promise.all(workers);
}

async function loadZ11WideCascade(lat, lng, radiusM, readCachedDemGrid, readDemGrid, allowNetwork, signal) {
  const tileMap = new Map();
  const z11Tiles = enumerateZ12TilesInRadius(lat, lng, radiusM, 11);
  const missZ10 = new Map();
  let z11Hits = 0;
  let z12FallbackHits = 0;
  const fetchFn = typeof readDemGrid === 'function'
    ? (z, x, y, sig) => readDemGrid(z, x, y, sig, allowNetwork)
    : (z, x, y, sig) => readCachedDemGrid(z, x, y, sig);

  await runBatched(z11Tiles, allowNetwork ? Z11_FETCH_CONCURRENCY : 2, async (t11) => {
    if (signal && signal.aborted) return;
    const dec = await fetchFn(11, t11.x, t11.y, signal);
    if (signal && signal.aborted) return;
    if (dec) {
      tileMap.set(t11.key, dec);
      z11Hits++;
      return;
    }
    // Mandatory offline/unavailable fallback: reuse cached Z12 children in hike-dem-v1 (0 network)
    let childHits = 0;
    const bx = t11.x << 1, by = t11.y << 1;
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        if (signal && signal.aborted) return;
        const cx = bx + dx, cy = by + dy;
        const cDec = await readCachedDemGrid(12, cx, cy, signal);
        if (cDec) {
          tileMap.set('12/' + cx + '/' + cy, cDec);
          childHits++;
          z12FallbackHits++;
        }
      }
    }
    if (childHits < 4) {
      const p10 = parentTile(t11, 10);
      missZ10.set(p10.key, p10);
    }
  }, signal);

  if (signal && signal.aborted) return null;
  return { tileMap, totalTiles: z11Tiles.length, z11Hits, z12FallbackHits, missZ10 };
}

async function loadCascadeTiles(lat, lng, radiusM, userPt, opts) {
  const { readCachedDemGrid, readDemGrid, preferredZoom, allowNetwork, signal } = opts;
  let tileMap, totalTiles, missZ10;

  if (preferredZoom === 11) {
    const wide = await loadZ11WideCascade(lat, lng, radiusM, readCachedDemGrid, readDemGrid, allowNetwork, signal);
    if (!wide || (signal && signal.aborted)) return null;
    tileMap = wide.tileMap;
    totalTiles = wide.totalTiles;
    missZ10 = wide.missZ10;
  } else {
    tileMap = new Map();
    const z12Tiles = enumerateZ12TilesInRadius(lat, lng, radiusM, 12);
    totalTiles = z12Tiles.length;
    const missZ11 = new Map();
    missZ10 = new Map();

    for (let i = 0; i < z12Tiles.length; i++) {
      if (signal && signal.aborted) return null;
      const t = z12Tiles[i];
      const dec = await readCachedDemGrid(12, t.x, t.y, signal);
      if (dec) {
        tileMap.set(t.key, dec);
      } else {
        const p11 = parentTile(t, 11);
        missZ11.set(p11.key, p11);
      }
    }

    for (const t11 of missZ11.values()) {
      if (signal && signal.aborted) return null;
      const dec = await readCachedDemGrid(11, t11.x, t11.y, signal);
      if (dec) {
        tileMap.set(t11.key, dec);
      } else {
        const p10 = parentTile(t11, 10);
        missZ10.set(p10.key, p10);
      }
    }
  }

  // Also check cached Z10 tiles up to 18 km for far-field mountain horizon (strictly cacheOnly, 0 fetch)
  const horZ10 = enumerateZ12TilesInRadius(lat, lng, 18000, 10);
  for (let i = 0; i < horZ10.length; i++) missZ10.set(horZ10[i].key, horZ10[i]);
  if (userPt) {
    const uZ10 = enumerateZ12TilesInRadius(userPt.lat, userPt.lng, 18000, 10);
    for (let i = 0; i < uZ10.length; i++) missZ10.set(uZ10[i].key, uZ10[i]);
  }

  let hasZ10 = false;
  for (const t10 of missZ10.values()) {
    if (signal && signal.aborted) return null;
    if (tileMap.has(t10.key)) { hasZ10 = true; continue; }
    const dec = await readCachedDemGrid(10, t10.x, t10.y, signal);
    if (dec) {
      tileMap.set(t10.key, dec);
      hasZ10 = true;
    }
  }

  return { tileMap, totalTiles, hasZ10 };
}

export async function runReturnZoneWorkerCompute(msg, deps) {
  const { readCachedDemGrid, readDemGrid, signal } = deps;
  const lat = Number(msg.lat);
  const lng = Number(msg.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const radiusM = Math.max(1000, Math.min(RETURN_ZONE_MAX_RADIUS_M, Number(msg.radiusM) || RETURN_ZONE_GRID_RADIUS_M));
  const gridSize = Math.max(16, Math.min(RETURN_ZONE_GRID_SIZE, Math.round(Number(msg.gridSize) || RETURN_ZONE_GRID_SIZE)));
  const half = Math.max(1, gridSize >> 1);
  const explicitCellM = Number(msg.cellM);
  const cellM = Number.isFinite(explicitCellM) && explicitCellM >= 30
    ? explicitCellM
    : (radiusM > RETURN_ZONE_GRID_RADIUS_M ? Math.max(RETURN_ZONE_GRID_CELL_M, Math.ceil(radiusM / half / 10) * 10) : RETURN_ZONE_GRID_CELL_M);
  const preferredZoom = Number(msg.preferredZoom) === 11 || (!msg.preferredZoom && radiusM > RETURN_ZONE_Z11_THRESHOLD_M) ? 11 : 12;
  const allowNetwork = Boolean(msg.allowNetwork && preferredZoom === 11);

  const uLat = Number(msg.userLat);
  const uLng = Number(msg.userLng);
  const hasUser = Number.isFinite(uLat) && Number.isFinite(uLng) && haversineApproxM(lat, lng, uLat, uLng) > 300;
  const userPt = hasUser ? { lat: uLat, lng: uLng } : null;

  const loaded = await loadCascadeTiles(lat, lng, radiusM, userPt, {
    readCachedDemGrid, readDemGrid, preferredZoom, allowNetwork, signal
  });
  if (!loaded || (signal && signal.aborted)) return null;

  const { tileMap, totalTiles, hasZ10 } = loaded;
  let demMinZoomUsed = null;
  const sampleCascade = (la, lo) => {
    for (let i = 0; i < CASCADE_ZOOMS.length; i++) {
      const z = CASCADE_ZOOMS[i];
      const v = sampleTileMapElevation(tileMap, la, lo, z);
      if (Number.isFinite(v)) {
        if (demMinZoomUsed === null || z < demMinZoomUsed) demMinZoomUsed = z;
        return v;
      }
    }
    return NaN;
  };

  const costGrid = computeReturnCostGrid(lat, lng, sampleCascade, {
    size: gridSize,
    cellM,
    demMinZoomUsed
  });
  if (!costGrid || (signal && signal.aborted)) return null;
  costGrid.demMinZoomUsed = demMinZoomUsed;

  const horMaxDistM = hasZ10 ? 18000 : 10000;
  let horizonBase = null;
  if (costGrid.baseEleM !== null) {
    horizonBase = computeDemHorizonProfile(costGrid.baseEleM, (azDeg, distM) => {
      const pt = destinationPoint(lat, lng, distM, azDeg);
      return sampleCascade(pt.lat, pt.lng);
    }, { maxDistM: horMaxDistM });
  }

  let horizonUser = null;
  if (userPt) {
    const uEle = sampleCascade(userPt.lat, userPt.lng);
    if (Number.isFinite(uEle)) {
      horizonUser = computeDemHorizonProfile(uEle, (azDeg, distM) => {
        const pt = destinationPoint(userPt.lat, userPt.lng, distM, azDeg);
        return sampleCascade(pt.lat, pt.lng);
      }, { maxDistM: horMaxDistM });
    }
  }

  const transfer = [costGrid.costMin.buffer, costGrid.eleM.buffer, costGrid.ascentM.buffer];
  if (horizonBase && ArrayBuffer.isView(horizonBase.anglesDeg)) transfer.push(horizonBase.anglesDeg.buffer);
  if (horizonUser && ArrayBuffer.isView(horizonUser.anglesDeg)) transfer.push(horizonUser.anglesDeg.buffer);

  return {
    payload: {
      costGrid,
      horizonBase,
      horizonUser,
      horizon: horizonBase,
      loadedTiles: tileMap.size,
      totalTiles,
      preferredZoom,
      partialDem: Boolean(costGrid.partialDem || tileMap.size === 0)
    },
    transfer
  };
}
