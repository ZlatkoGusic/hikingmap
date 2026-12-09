// ViaPeak — Offline tile enumeration, download/deletion planning & frame selection bounds
import { ALPTOPO_DEM_SOURCE } from './constants.js';
import { haversineApproxM, latLngToTilePx } from './geo.js';
import { ALPTOPO_OFFLINE_PRESETS } from './offline-catalog.js';

/**
 * Estimates Web Mercator tile count for a geographic bounding box.
 */
export function estimateTileCount(bounds, z0, z1, layerMaxList) {
  const rad = d => (d * Math.PI) / 180;
  const t2x = (lng, z) => Math.floor(((lng + 180) / 360) * Math.pow(2, z));
  const t2y = (lat, z) => {
    const r = rad(Math.max(-85, Math.min(85, lat)));
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * Math.pow(2, z));
  };
  let count = 0;
  for (const maxZ of layerMaxList) {
    const hi = Math.min(z1, maxZ);
    for (let z = z0; z <= hi; z++) {
      const x0 = t2x(bounds.west, z), x1 = t2x(bounds.east, z);
      const y0 = t2y(bounds.north, z), y1 = t2y(bounds.south, z);
      if (x1 >= x0 && y1 >= y0) count += (x1 - x0 + 1) * (y1 - y0 + 1);
    }
  }
  return count;
}

/**
 * Enumerates Web Mercator `{ z, x, y }` tile coordinates covering `bbox = [s, w, n, e]`
 * across zoom range `[zMin, zMax]`.
 */
export function enumerateBboxTiles(bbox, zMin, zMax) {
  const [s, w, n, e] = bbox;
  const out = [];
  for (let z = zMin; z <= zMax; z++) {
    const lim = Math.pow(2, z) - 1;
    const nw = latLngToTilePx(n, w, z);
    const se = latLngToTilePx(s, e, z);
    const x0 = Math.max(0, Math.min(lim, nw.tx));
    const x1 = Math.max(0, Math.min(lim, se.tx));
    const y0 = Math.max(0, Math.min(lim, nw.ty));
    const y1 = Math.max(0, Math.min(lim, se.ty));
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        out.push({ z, x, y });
      }
    }
  }
  return out;
}

/**
 * Enumerates Web Mercator tiles covering `bbox = [s, w, n, e]` across `[zMin, zMax]`.
 * Optional `haloPad` adds a neighbor ring (e.g. +1 tile on DEM maxzoom so border hillshade stitches seamlessly).
 */
export function enumerateBboxTilesWithHalo(bbox, zMin, zMax, haloPad = 0) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return [];
  const [s, w, n, e] = bbox;
  const pad = Math.max(0, Math.min(2, Math.floor(Number(haloPad) || 0)));
  const out = [];
  for (let z = zMin; z <= zMax; z++) {
    const lim = Math.pow(2, z) - 1;
    const nw = latLngToTilePx(n, w, z);
    const se = latLngToTilePx(s, e, z);
    const p = z === zMax ? pad : 0;
    const x0 = Math.max(0, Math.min(lim, nw.tx - p));
    const x1 = Math.max(0, Math.min(lim, se.tx + p));
    const y0 = Math.max(0, Math.min(lim, nw.ty - p));
    const y1 = Math.max(0, Math.min(lim, se.ty + p));
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        out.push({ z, x, y });
      }
    }
  }
  return out;
}

/**
 * Computes exact tile counts and storage estimate (MB) for downloading a country's
 * complete offline Vector map (z=6..vecMaxZ) + 2.5D Horizon DEM tiles (z=10).
 */
export function planCountryOfflineDownload(country, opts = {}) {
  if (!country || !Array.isArray(country.bbox)) return null;
  const vecMinZ = Number.isFinite(opts.vecMinZ) ? opts.vecMinZ : 6;
  const vecMaxZ = Number.isFinite(opts.vecMaxZ) ? opts.vecMaxZ : (country.vecMaxZ || 11);
  const demZ = Number.isFinite(opts.demZ) ? opts.demZ : (country.demZ || 10);
  const includeDem = opts.includeDem !== false;
  const [s, w, n, e] = country.bbox;

  const countRange = (z0, z1) => {
    let tot = 0;
    for (let z = z0; z <= z1; z++) {
      const lim = Math.pow(2, z) - 1;
      const nw = latLngToTilePx(n, w, z);
      const se = latLngToTilePx(s, e, z);
      const x0 = Math.max(0, Math.min(lim, nw.tx));
      const x1 = Math.max(0, Math.min(lim, se.tx));
      const y0 = Math.max(0, Math.min(lim, nw.ty));
      const y1 = Math.max(0, Math.min(lim, se.ty));
      tot += (x1 - x0 + 1) * (y1 - y0 + 1);
    }
    return tot;
  };

  const vecTilesCount = countRange(vecMinZ, vecMaxZ);
  const demTilesCount = includeDem ? countRange(demZ, demZ) : 0;
  const totalTiles = vecTilesCount + demTilesCount;
  // Empirical average for OpenFreeMap rural+urban tiles (~19 KB) + Terrarium DEM z=10 (~42 KB)
  const estMb = Math.max(2, Math.round(vecTilesCount * 0.019 + demTilesCount * 0.042));
  return {
    id: country.id,
    name: country.name,
    vecMinZ,
    vecMaxZ,
    demZ,
    vecTilesCount,
    demTilesCount,
    totalTiles,
    estMb
  };
}

/**
 * Offline package planner for Alpska Topo:
 * - Vector MVT tiles up to Z14 (crisp overzoom on Z15-Z18)
 * - Terrarium DEM tiles up to Z12 (256px, encoding='terrarium') + 1-tile border halo for seamless hillshade
 * - Font glyphs (Noto Sans / Noto Serif) + procedural icons/style metadata
 */
export function planAlpTopoCountryDownload(country, opts = {}) {
  if (!country || !Array.isArray(country.bbox)) return null;
  const presetId = String(opts.preset || 'full');
  const preset = ALPTOPO_OFFLINE_PRESETS.find(p => p.id === presetId) || ALPTOPO_OFFLINE_PRESETS[0];
  const vecMinZ = Number.isFinite(opts.vecMinZ) ? opts.vecMinZ : preset.vecMinZ;
  const vecMaxZ = Math.max(vecMinZ, Math.min(14, Number.isFinite(opts.vecMaxZ) ? opts.vecMaxZ : preset.vecMaxZ));
  const demMinZ = Number.isFinite(opts.demMinZ) ? opts.demMinZ : preset.demMinZ;
  const demMaxZ = Math.max(demMinZ, Math.min(ALPTOPO_DEM_SOURCE.maxzoom, Number.isFinite(opts.demMaxZ) ? opts.demMaxZ : preset.demMaxZ));
  const demHalo = opts.demHalo === false ? 0 : 1;
  const [s, w, n, e] = country.bbox;

  const countRange = (z0, z1, padAtMax) => {
    let tot = 0;
    for (let z = z0; z <= z1; z++) {
      const lim = Math.pow(2, z) - 1;
      const nw = latLngToTilePx(n, w, z);
      const se = latLngToTilePx(s, e, z);
      const p = (z === z1) ? padAtMax : 0;
      const x0 = Math.max(0, Math.min(lim, nw.tx - p));
      const x1 = Math.max(0, Math.min(lim, se.tx + p));
      const y0 = Math.max(0, Math.min(lim, nw.ty - p));
      const y1 = Math.max(0, Math.min(lim, se.ty + p));
      tot += (x1 - x0 + 1) * (y1 - y0 + 1);
    }
    return tot;
  };

  const vecTilesCount = countRange(vecMinZ, vecMaxZ, 0);
  const demTilesCount = countRange(demMinZ, demMaxZ, demHalo);
  const totalTiles = vecTilesCount + demTilesCount;
  // Empirical averages: OpenFreeMap MVT (~19 KB) + AWS Terrarium DEM PNG (~95 KB) + Noto font glyphs (~0.3 MB)
  const vecMb = Math.round(vecTilesCount * 0.019 * 10) / 10;
  const demMb = Math.round(demTilesCount * 0.095 * 10) / 10;
  const rawMb = vecMb + demMb + 0.3;
  const estMb = rawMb < 10 ? Math.max(0.4, Math.round(rawMb * 10) / 10) : Math.round(rawMb);
  return {
    id: country.id,
    name: country.name,
    preset: preset.id,
    presetLabel: preset.label,
    vecMinZ,
    vecMaxZ,
    overzoomMaxZ: 18,
    demMinZ,
    demMaxZ,
    demHalo,
    demTileSize: ALPTOPO_DEM_SOURCE.tileSize,
    demEncoding: ALPTOPO_DEM_SOURCE.encoding,
    vecTilesCount,
    demTilesCount,
    totalTiles,
    vecMb,
    demMb,
    estMb
  };
}

/**
 * Enumerates exact IndexedDB tile keys (`"topo/z/x/y"`, `"street/z/x/y"`) for a saved
 * OpenTopoMap / Street offline region record.
 */
export function computeTopoRegionTileKeys(region, layerMaxMap = { topo: 16, street: 19 }) {
  if (!region || !Array.isArray(region.bounds) || region.bounds.length !== 4) return [];
  const layers = region.layerId === 'both' ? ['topo', 'street'] : [region.layerId || 'topo'];
  const minZ = Math.max(6, Math.floor(Number(region.minZ) || 8));
  const maxZ = Math.max(minZ, Math.floor(Number(region.maxZ) || 15));
  const out = [];
  for (let li = 0; li < layers.length; li++) {
    const lid = layers[li];
    const cap = Number.isFinite(layerMaxMap && layerMaxMap[lid]) ? layerMaxMap[lid] : 16;
    const hiZ = Math.min(maxZ, cap);
    if (hiZ < minZ) continue;
    const tiles = enumerateBboxTiles(region.bounds, minZ, hiZ);
    for (let i = 0; i < tiles.length; i++) {
      out.push(lid + '/' + tiles[i].z + '/' + tiles[i].x + '/' + tiles[i].y);
    }
  }
  return out;
}

/**
 * Returns only the IndexedDB tile keys from `targetRegion` that are NOT shared by any
 * remaining region in `otherRegions`, enabling safe individual Topo region deletion.
 */
export function computeDeletableTopoTileKeys(targetRegion, otherRegions = [], layerMaxMap = { topo: 16, street: 19 }) {
  const targetKeys = computeTopoRegionTileKeys(targetRegion, layerMaxMap);
  if (!targetKeys.length) return [];
  const keepSet = new Set();
  if (Array.isArray(otherRegions)) {
    for (let i = 0; i < otherRegions.length; i++) {
      const reg = otherRegions[i];
      if (!reg || (targetRegion && reg.id && reg.id === targetRegion.id)) continue;
      const rk = computeTopoRegionTileKeys(reg, layerMaxMap);
      for (let j = 0; j < rk.length; j++) keepSet.add(rk[j]);
    }
  }
  const del = [];
  for (let i = 0; i < targetKeys.length; i++) {
    if (!keepSet.has(targetKeys[i])) del.push(targetKeys[i]);
  }
  return del;
}

/**
 * Computes exact geographic bounds of the interactive on-screen framing rectangle
 * used to select an OpenTopoMap hiking region (with contour lines) for offline download.
 */
export function computeFrameSelectionBounds(mapBounds, insetX = 0.12, insetY = 0.16) {
  if (!mapBounds) return null;
  const s = Number(mapBounds.south);
  const w = Number(mapBounds.west);
  const n = Number(mapBounds.north);
  const e = Number(mapBounds.east);
  if (!Number.isFinite(s) || !Number.isFinite(w) || !Number.isFinite(n) || !Number.isFinite(e)) return null;
  const ix = Math.max(0, Math.min(0.42, Number(insetX) || 0));
  const iy = Math.max(0, Math.min(0.42, Number(insetY) || 0));
  const dLat = Math.max(0, n - s);
  const dLng = Math.max(0, e - w);
  const south = s + dLat * iy;
  const north = n - dLat * iy;
  const west = w + dLng * ix;
  const east = e - dLng * ix;
  const midLat = (south + north) / 2;
  const widthKm = haversineApproxM(midLat, west, midLat, east) / 1000;
  const heightKm = haversineApproxM(south, (west + east) / 2, north, (west + east) / 2) / 1000;
  return {
    south,
    west,
    north,
    east,
    widthKm: Math.round(widthKm * 10) / 10,
    heightKm: Math.round(heightKm * 10) / 10
  };
}
