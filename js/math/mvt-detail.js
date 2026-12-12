// ViaPeak — Alpska Topo detail GeoJSON extractor over decoded OpenMapTiles MVT tiles
import {
  ALPTOPO_DETAIL_TRAIL_SUBS,
  ALPTOPO_DETAIL_POI_ALLOWED,
  ALPTOPO_DETAIL_ROAD_CLASSES
} from './constants.js';
import { decodeMvtVectorTile } from './mvt-decoder.js';

/**
 * Fast O(1)-skip extractor converting ONLY hiking trails, forest tracks, and alpine/civic POIs
 * from a cached OpenFreeMap MVT PBF tile (z, x, y) into WGS84 GeoJSON features for mid-zoom
 * display (Z11-Z13.99 trails & tracks, Z12-Z13.99 POIs) where OpenMapTiles omits them from
 * lower-zoom vector tiles.
 */
export function extractAlpTopoDetailGeoJson(rawBytes, z, x, y) {
  const trails = [];
  const pois = [];
  const roads = [];
  if (!rawBytes || !Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y)) {
    return { trails, pois, roads };
  }
  const decoded = decodeMvtVectorTile(rawBytes, { transportation: 1, poi: 1 });
  const n = Math.pow(2, z);
  const radToDeg = 180 / Math.PI;
  const toLngLat = (tx, ty, ext) => {
    const lng = ((x + tx / ext) / n) * 360 - 180;
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + ty / ext) / n))) * radToDeg;
    return [lng, lat];
  };

  const trans = decoded.transportation;
  if (trans && Array.isArray(trans.features)) {
    const ext = trans.extent || 4096;
    for (let i = 0; i < trans.features.length; i++) {
      const f = trans.features[i];
      if (f.type !== 2 || !f.rings || !f.rings.length) continue;
      const p = f.props || {};
      const cls = p.class || '';
      const sub = p.subclass || '';
      const isTrail = cls === 'path' || !!ALPTOPO_DETAIL_TRAIL_SUBS[sub];
      const isTrack = !isTrail && cls === 'track';
      const isRoad = !isTrail && !isTrack && !!ALPTOPO_DETAIL_ROAD_CLASSES[cls];
      if (!isTrail && !isTrack && !isRoad) continue;
      const props = { class: cls, subclass: sub };
      for (let r = 0; r < f.rings.length; r++) {
        const ring = f.rings[r];
        if (!ring || ring.length < 4) continue;
        const coords = [];
        for (let j = 0; j + 1 < ring.length; j += 2) {
          coords.push(toLngLat(ring[j], ring[j + 1], ext));
        }
        if (coords.length >= 2) {
          const feat = {
            type: 'Feature',
            properties: props,
            geometry: { type: 'LineString', coordinates: coords }
          };
          if (isRoad) roads.push(feat);
          else trails.push(feat);
        }
      }
    }
  }

  const poiLayer = decoded.poi;
  if (poiLayer && Array.isArray(poiLayer.features)) {
    const ext = poiLayer.extent || 4096;
    for (let i = 0; i < poiLayer.features.length; i++) {
      const f = poiLayer.features[i];
      if (f.type !== 1 || !f.rings || !f.rings.length) continue;
      const p = f.props || {};
      const key = p.subclass || p.class || '';
      if (!ALPTOPO_DETAIL_POI_ALLOWED[key]) continue;
      const props = {
        class: p.class || '',
        subclass: p.subclass || ''
      };
      if (p['name:bs']) props['name:bs'] = p['name:bs'];
      if (p['name:hr']) props['name:hr'] = p['name:hr'];
      if (p['name:sr-Latn']) props['name:sr-Latn'] = p['name:sr-Latn'];
      if (p['name:latin']) props['name:latin'] = p['name:latin'];
      if (p.name) props.name = p.name;
      for (let r = 0; r < f.rings.length; r++) {
        const pt = f.rings[r];
        if (!pt || pt.length < 2) continue;
        // Exclude tile-buffer duplicates outside [0, extent) so adjacent Z14 tiles never double-place POIs
        if (pt[0] < 0 || pt[0] >= ext || pt[1] < 0 || pt[1] >= ext) continue;
        pois.push({
          type: 'Feature',
          properties: props,
          geometry: { type: 'Point', coordinates: toLngLat(pt[0], pt[1], ext) }
        });
      }
    }
  }

  return { trails, pois, roads };
}
