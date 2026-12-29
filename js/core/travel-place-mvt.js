// ViaPeak — 3D-Resilient MVT Place & Urban Context Helper (Level 1, 100% try/catch safe)
import { dist } from './state.js';

const MVT_PLACE_LAYERS = ['at-place-village', 'at-place-hamlet', 'at-place-town-all', 'at-place-town-major', 'at-place-city'];
const MVT_CITY_LAYERS = ['at-place-city', 'at-place-town-major', 'at-place-town-all'];
const URBAN_LANDUSE = new Set(['residential', 'commercial', 'industrial', 'retail', 'suburb', 'neighbourhood']);
const CITY_CLASSES = new Set(['city', 'town']);

function matchPlaceFeatures(feats, target, refPos, preferCity) {
  if (!Array.isArray(feats) || !feats.length) return null;
  let best = null, bestD = Infinity, bestPref = null, bestPrefD = Infinity;
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i], geom = f && f.geometry;
    if (!geom || geom.type !== 'Point' || !Array.isArray(geom.coordinates)) continue;
    const p = f.properties || {};
    const cand = [p.name, p['name:latin'], p['name:en'], p['name:bs'], p['name:hr'], p['name:de'], p['name:fr']];
    if (!cand.some((n) => n && HikeMath.normTravelPlaceName(n) === target)) continue;
    const pt = { lat: Number(geom.coordinates[1]), lng: Number(geom.coordinates[0]) };
    if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) continue;
    const d = dist(refPos, pt);
    if (d < bestD) { bestD = d; best = pt; }
    if (preferCity && CITY_CLASSES.has(String(p.class || '').toLowerCase()) && d < bestPrefD) {
      bestPrefD = d; bestPref = pt;
    }
  }
  return bestPref || best;
}

// Fast queryRenderedFeatures -> 3D-resilient fallback to querySourceFeatures('openmaptiles', { sourceLayer: 'place' })
export function findMvtPlaceCoords(ml, placeName, rank, refLat, refLon) {
  try {
    if (!ml || !placeName) return null;
    const target = HikeMath.normTravelPlaceName(placeName);
    const lat = Number(refLat), lon = Number(refLon);
    if (!target || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const refPos = { lat, lng: lon };
    const preferCity = Number(rank) >= 3;
    if (typeof ml.queryRenderedFeatures === 'function' && typeof ml.getLayer === 'function') {
      const layers = (preferCity ? MVT_CITY_LAYERS : MVT_PLACE_LAYERS).filter((id) => Boolean(ml.getLayer(id)));
      if (layers.length) {
        const hit = matchPlaceFeatures(ml.queryRenderedFeatures(undefined, { layers }), target, refPos, preferCity);
        if (hit) return hit;
      }
    }
    if (typeof ml.querySourceFeatures === 'function' && typeof ml.getSource === 'function' && ml.getSource('openmaptiles')) {
      return matchPlaceFeatures(ml.querySourceFeatures('openmaptiles', { sourceLayer: 'place' }), target, refPos, preferCity);
    }
    return null;
  } catch (e) { return null; }
}

function ringNearPoint(ring, lat, lon, dLat, dLon) {
  if (!Array.isArray(ring) || !ring.length) return false;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const pt = ring[i];
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const x = Number(pt[0]), y = Number(pt[1]);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return lon >= (minX - dLon) && lon <= (maxX + dLon) && lat >= (minY - dLat) && lat <= (maxY + dLat);
}

function geomNearPoint(geom, lat, lon, dLat, dLon) {
  if (!geom || !geom.coordinates) return false;
  if (geom.type === 'Point') {
    return Math.abs(Number(geom.coordinates[0]) - lon) <= dLon && Math.abs(Number(geom.coordinates[1]) - lat) <= dLat;
  }
  if (geom.type === 'Polygon') return ringNearPoint(geom.coordinates[0], lat, lon, dLat, dLon);
  if (geom.type === 'MultiPolygon') {
    for (let i = 0; i < geom.coordinates.length; i++) {
      if (ringNearPoint(geom.coordinates[i] && geom.coordinates[i][0], lat, lon, dLat, dLon)) return true;
    }
  }
  return false;
}

// Checks building + urban landuse within ~350m on loaded openmaptiles; returns null on satellite/unloaded map
export function detectLocalUrbanContext(ml, lat, lon) {
  try {
    if (!ml || typeof ml.getSource !== 'function' || typeof ml.querySourceFeatures !== 'function') return null;
    if (!ml.getSource('openmaptiles')) return null;
    if (typeof ml.getLayer === 'function' && typeof ml.getLayoutProperty === 'function' && ml.getLayer('at-buildings')) {
      if (ml.getLayoutProperty('at-buildings', 'visibility') === 'none') return null;
    }
    const la = Number(lat), lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
    const dLat = 0.0032; // ~355m
    const dLon = dLat / Math.max(0.2, Math.cos((la * Math.PI) / 180));
    const bld = ml.querySourceFeatures('openmaptiles', { sourceLayer: 'building' }) || [];
    for (let i = 0; i < bld.length; i++) if (geomNearPoint(bld[i] && bld[i].geometry, la, lo, dLat, dLon)) return true;
    const lu = ml.querySourceFeatures('openmaptiles', { sourceLayer: 'landuse' }) || [];
    for (let i = 0; i < lu.length; i++) {
      const f = lu[i];
      if (!URBAN_LANDUSE.has(String((f && f.properties && f.properties.class) || '').toLowerCase())) continue;
      if (geomNearPoint(f.geometry, la, lo, dLat, dLon)) return true;
    }
    if (bld.length > 0 || lu.length > 0) return false;
    if ((ml.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation' }) || []).length > 0) return false;
    if ((ml.querySourceFeatures('openmaptiles', { sourceLayer: 'landcover' }) || []).length > 0) return false;
    return null;
  } catch (e) { return null; }
}
