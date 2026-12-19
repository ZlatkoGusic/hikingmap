// ViaPeak — Alat #4: Offline Peak & Spot-Elevation Reader (Level 0, 0 internal imports)
// Reads strictly from offline HikeMath Balkan peak catalog + already-loaded MapLibre openmaptiles/mountain_peak tiles.
// Zero network requests; strictly Point geometry; excludes contours/saddles/passes; deduplicates < 80 m.

const PEAK_LAYER_IDS = ['at-peak-tier1', 'at-peak-tier2', 'at-peak-tier3'];
const EXCLUDED_KINDS = new Set(['contour', 'saddle', 'mountain_pass', 'pass', 'col']);
const DEDUP_RADIUS_M = 80;

function isExcludedKind(props, subKind) {
  const sk = typeof subKind === 'string' ? subKind.trim().toLowerCase() : '';
  if (sk && EXCLUDED_KINDS.has(sk)) return true;
  if (!props || typeof props !== 'object') return false;
  const fields = [props.class, props.subclass, props.natural, props.sourceLayer];
  for (let i = 0; i < fields.length; i++) {
    const v = typeof fields[i] === 'string' ? fields[i].trim().toLowerCase() : '';
    if (v && EXCLUDED_KINDS.has(v)) return true;
  }
  return false;
}

function extractPeakName(props) {
  if (!props || typeof props !== 'object') return '';
  const keys = ['name:bs', 'name:hr', 'name:sr-Latn', 'name', 'name:en', 'name:latin', 'name_int'];
  for (let i = 0; i < keys.length; i++) {
    const raw = props[keys[i]];
    if (typeof raw !== 'string') continue;
    let s = raw.trim();
    if (!s) continue;
    if (s.includes('\n')) s = s.split('\n')[0].trim();
    if (s.includes(' / ')) s = s.split(' / ')[0].trim();
    if (s) return s;
  }
  return '';
}

function normCenter(center) {
  if (!center || typeof center !== 'object') return null;
  const lat = Number(center.lat);
  const lon = Number(center.lng !== undefined ? center.lng : center.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  if (Math.abs(lat) < 1e-6 && Math.abs(lon) < 1e-6) return null;
  return { lat, lon };
}

export function readKnownPeaksInRadius(map, center, radiusM) {
  const hm = globalThis.HikeMath;
  const c = normCenter(center);
  if (!hm || !c || typeof hm.haversineApproxM !== 'function' || typeof hm.parsePeakElevationM !== 'function') return [];
  const r = typeof hm.clampRadiusM === 'function' ? hm.clampRadiusM(radiusM) : Math.max(50, Math.min(50000, Number(radiusM) || 1000));
  const out = [];

  const addCandidate = (rawLat, rawLon, rawEle, rawName) => {
    const lat = Number(rawLat), lon = Number(rawLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return;
    if (Math.abs(lat) < 1e-6 && Math.abs(lon) < 1e-6) return;
    const elevM = hm.parsePeakElevationM(rawEle);
    if (elevM == null) return;
    const distM = hm.haversineApproxM(c.lat, c.lon, lat, lon);
    if (!Number.isFinite(distM) || distM > r) return;
    const name = typeof rawName === 'string' ? rawName.trim() : '';

    for (let i = 0; i < out.length; i++) {
      const prev = out[i];
      if (hm.haversineApproxM(prev.lat, prev.lon, lat, lon) < DEDUP_RADIUS_M) {
        if (elevM > prev.elevM + 1e-6) {
          out[i] = { lat, lon, elevM, name: name || prev.name };
        } else if (Math.abs(elevM - prev.elevM) <= 2 && name && !prev.name) {
          out[i] = { lat: prev.lat, lon: prev.lon, elevM: prev.elevM, name };
        }
        return;
      }
    }
    out.push({ lat, lon, elevM, name });
  };

  if (Array.isArray(hm.BALKAN_MOUNTAINS)) {
    for (let i = 0; i < hm.BALKAN_MOUNTAINS.length; i++) {
      const m = hm.BALKAN_MOUNTAINS[i];
      if (!m || typeof m !== 'object') continue;
      addCandidate(m.lat, m.lng !== undefined ? m.lng : m.lon, m.ele, m.peakName || m.name || '');
    }
  }
  if (Array.isArray(hm.BALKAN_PEAKS)) {
    for (let i = 0; i < hm.BALKAN_PEAKS.length; i++) {
      const p = hm.BALKAN_PEAKS[i];
      if (!p || typeof p !== 'object' || isExcludedKind(null, p.subKind)) continue;
      addCandidate(p.lat, p.lng !== undefined ? p.lng : p.lon, p.ele, p.name || '');
    }
  }

  const ml = map && map._ml ? map._ml : map;
  if (ml && typeof ml === 'object') {
    const ingestFeatures = (feats) => {
      if (!Array.isArray(feats)) return;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (!f || !f.geometry || f.geometry.type !== 'Point' || !Array.isArray(f.geometry.coordinates) || f.geometry.coordinates.length < 2) continue;
        if (f.sourceLayer && String(f.sourceLayer).toLowerCase() === 'contour') continue;
        const props = f.properties || {};
        if (isExcludedKind(props, null)) continue;
        const rawEle = props.ele !== undefined ? props.ele : props.elevation;
        addCandidate(f.geometry.coordinates[1], f.geometry.coordinates[0], rawEle, extractPeakName(props));
      }
    };

    try {
      if (typeof ml.querySourceFeatures === 'function' && (!ml.getSource || ml.getSource('openmaptiles'))) {
        ingestFeatures(ml.querySourceFeatures('openmaptiles', { sourceLayer: 'mountain_peak' }));
      }
    } catch (e) {}

    try {
      if (typeof ml.queryRenderedFeatures === 'function') {
        const layers = typeof ml.getLayer === 'function'
          ? PEAK_LAYER_IDS.filter((id) => Boolean(ml.getLayer(id)))
          : PEAK_LAYER_IDS;
        if (layers.length) ingestFeatures(ml.queryRenderedFeatures({ layers }));
      }
    } catch (e) {}
  }

  return out;
}
