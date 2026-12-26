// ViaPeak — Core angle, geodetic, tile, polyline & radius geometry math (Layer 0, zero imports)

export function normAngle180(a) {
  const n = Number(a);
  if (!Number.isFinite(n)) return 0;
  return ((((n + 180) % 360) + 360) % 360) - 180;
}

export function normAngle360(a) {
  const n = Number(a);
  if (!Number.isFinite(n)) return 0;
  return ((n % 360) + 360) % 360;
}

/**
 * Signed shortest angular delta in [-180, 180] from fromDeg to toDeg.
 * Prevents 359° <-> 0° full-circle wraparound spin.
 */
export function shortestAngleDelta(fromDeg, toDeg) {
  const f = Number.isFinite(Number(fromDeg)) ? Number(fromDeg) : 0;
  const t = Number.isFinite(Number(toDeg)) ? Number(toDeg) : 0;
  return ((((t - f) % 360) + 540) % 360) - 180;
}

/**
 * Shortest-arc angle interpolation in [0, 360).
 */
export function lerpAngleDeg(fromDeg, toDeg, t) {
  const k = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  const f = Number.isFinite(Number(fromDeg)) ? Number(fromDeg) : 0;
  const raw = f + shortestAngleDelta(f, toDeg) * k;
  return ((raw % 360) + 360) % 360;
}

export function t3dClamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

export function haversineApproxM(lat1, lng1, lat2, lng2) {
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Computes destination coordinate from (latDeg, lngDeg) moving distM meters along bearingDeg.
 */
export function destinationPoint(latDeg, lngDeg, distM, bearingDeg) {
  const R = 6371008.8;
  const d = (Number(distM) || 0) / R;
  const brg = ((Number(bearingDeg) || 0) * Math.PI) / 180;
  const lat1 = (Number(latDeg) * Math.PI) / 180;
  const lng1 = (Number(lngDeg) * Math.PI) / 180;
  const sinLat1 = Math.sin(lat1), cosLat1 = Math.cos(lat1);
  const sinD = Math.sin(d), cosD = Math.cos(d);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat1 * cosD + cosLat1 * sinD * Math.cos(brg))));
  const lng2 = lng1 + Math.atan2(Math.sin(brg) * sinD * cosLat1, cosD - sinLat1 * Math.sin(lat2));
  return { lat: (lat2 * 180) / Math.PI, lng: (lng2 * 180) / Math.PI };
}

/**
 * Decodes Mapzen / AWS Terrarium RGB pixel values into elevation in meters.
 */
export function decodeTerrariumElev(r, g, b) {
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
  const ele = (r * 256 + g + b / 256) - 32768;
  if (!Number.isFinite(ele) || ele < -500 || ele > 9000) return null;
  return ele;
}

/**
 * Converts WGS84 (lat, lng) into Web Mercator tile index (tx, ty) and pixel (px, py)
 * within a 256x256 tile at zoom `z`.
 */
export function latLngToTilePx(lat, lng, z) {
  const n = Math.pow(2, z);
  const latClamped = Math.max(-85.0511, Math.min(85.0511, Number(lat) || 0));
  const latRad = (latClamped * Math.PI) / 180;
  const fx = (((Number(lng) || 0) + 180) / 360) * n;
  const fy = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const tx = Math.floor(fx);
  const ty = Math.floor(fy);
  const pxF = (fx - tx) * 256;
  const pyF = (fy - ty) * 256;
  const px = Math.max(0, Math.min(255, Math.floor(pxF)));
  const py = Math.max(0, Math.min(255, Math.floor(pyF)));
  return { tx, ty, px, py, pxF, pyF };
}

/**
 * Computes a rounded metric scale bar (label, pixel width, and 1:N ratio).
 */
export function calcScaleBar(latDeg, zoom, maxPx) {
  const limitPx = maxPx || 88;
  const mpp = (156543.03392 * Math.cos((latDeg * Math.PI) / 180)) / Math.pow(2, zoom);
  const maxMeters = mpp * limitPx;
  if (!isFinite(maxMeters) || maxMeters <= 0) {
    return { meters: 100, widthPx: 50, label: '100 m', ratio: 25000 };
  }
  const pow10 = Math.pow(10, Math.floor(Math.log10(maxMeters)));
  const d = maxMeters / pow10;
  const mult = d >= 5 ? 5 : d >= 2 ? 2 : 1;
  const meters = pow10 * mult;
  const widthPx = Math.max(24, Math.round(meters / mpp));
  const label = meters >= 1000 ? (meters / 1000) + ' km' : meters + ' m';
  const rawRatio = mpp / (0.0254 / 96);
  const rp = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(10, rawRatio))) - 1));
  const ratio = Math.round(rawRatio / rp) * rp;
  return { meters, widthPx, label, ratio };
}

/**
 * Decodes a Valhalla precision-6 (1e6) encoded polyline string into
 * [{ lat, lng, alt: null }, ...].
 */
export function decodePolyline6(encoded) {
  if (typeof encoded !== 'string' || !encoded.length) return [];
  const pts = [];
  let idx = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;
  while (idx < len) {
    let b = 0;
    let shift = 0;
    let res = 0;
    do {
      b = encoded.charCodeAt(idx++) - 63;
      res |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && idx < len);
    lat += (res & 1) ? ~(res >> 1) : (res >> 1);

    shift = 0;
    res = 0;
    do {
      b = encoded.charCodeAt(idx++) - 63;
      res |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && idx < len);
    lng += (res & 1) ? ~(res >> 1) : (res >> 1);

    pts.push({ lat: lat / 1e6, lng: lng / 1e6, alt: null });
  }
  return pts;
}

/**
 * Computes an exact spherical geodetic circle ring of `steps` segments (default 64)
 * around `{ lat, lng }` with radius `radiusM` in meters.
 * Returns a closed array of `[lng, lat]` GeoJSON coordinates (length = `steps + 1`).
 */
export function buildGeodeticCircleRing(center, radiusM, steps = 64) {
  const lat = Number(center && center.lat);
  const lng = Number(center && center.lng);
  const r = Math.max(0, Number(radiusM) || 0);
  const n = Math.max(12, Math.min(256, Math.round(Number(steps) || 64)));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || r <= 0) return [];
  const ring = [];
  for (let i = 0; i < n; i++) {
    const brgDeg = (i / n) * 360;
    const pt = destinationPoint(lat, lng, r, brgDeg);
    ring.push([+pt.lng.toFixed(7), +pt.lat.toFixed(7)]);
  }
  ring.push([ring[0][0], ring[0][1]]);
  return ring;
}

/**
 * Builds a native MapLibre GeoJSON FeatureCollection for the Radius circle tool:
 * - `kind: 'outer'`: 64-point geodetic Polygon for translucent fill + crisp perimeter line
 * - `kind: 'half'`:  64-point geodetic LineString at 50% radius for dashed reference ring
 * - `kind: 'spoke'`: optional center -> edge bearing LineString
 * - `kind: 'center'` & optional `kind: 'edge'`: anchor Point markers
 */
export function buildRadiusGeoJson(center, radiusM, opts = {}) {
  const empty = { type: 'FeatureCollection', features: [] };
  if (!center) return empty;
  const lat = Number(center.lat);
  const lng = Number(center.lng);
  const r = Math.max(0, Number(radiusM) || 0);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || r <= 0) return empty;
  const steps = Math.max(12, Math.min(256, Math.round(Number(opts.steps) || 64)));
  const outerRing = buildGeodeticCircleRing({ lat, lng }, r, steps);
  if (outerRing.length < 4) return empty;

  const features = [
    {
      type: 'Feature',
      properties: { kind: 'outer', radiusM: r },
      geometry: { type: 'Polygon', coordinates: [outerRing] }
    }
  ];

  if (opts.includeHalf !== false && r >= 20) {
    const halfRing = buildGeodeticCircleRing({ lat, lng }, r * 0.5, steps);
    if (halfRing.length >= 4) {
      features.push({
        type: 'Feature',
        properties: { kind: 'half', radiusM: r * 0.5 },
        geometry: { type: 'LineString', coordinates: halfRing }
      });
    }
  }

  const edge = opts && opts.edge;
  if (edge && Number.isFinite(Number(edge.lat)) && Number.isFinite(Number(edge.lng))) {
    const eLat = Number(edge.lat), eLng = Number(edge.lng);
    features.push({
      type: 'Feature',
      properties: { kind: 'spoke', radiusM: r },
      geometry: { type: 'LineString', coordinates: [[lng, lat], [eLng, eLat]] }
    });
    features.push({
      type: 'Feature',
      properties: { kind: 'edge' },
      geometry: { type: 'Point', coordinates: [eLng, eLat] }
    });
  }

  features.push({
    type: 'Feature',
    properties: { kind: 'center' },
    geometry: { type: 'Point', coordinates: [lng, lat] }
  });

  return { type: 'FeatureCollection', features };
}

/**
 * Computes optimal bridge-scale (Z_L = Z_ML + 1) Locate zoom from GPS accuracy radius.
 * Fits accuracy diameter (2 * accuracyM) within 45% of shortest viewport side S,
 * clamped to [12.0, 17.5], fallback 17.0 when accuracy is missing/invalid,
 * never zooms out below currentZoom, and respects maxZoom.
 */
export function computeSmartLocateZoom(opts) {
  const o = opts || {};
  const fallbackZoom = 17.0;
  const maxZ = Number.isFinite(Number(o.maxZoom)) && Number(o.maxZoom) > 0 ? Number(o.maxZoom) : 19;
  const curZ = Number.isFinite(Number(o.currentZoom)) ? Number(o.currentZoom) : 0;
  const acc = o.accuracyM == null ? NaN : Number(o.accuracyM);
  let targetZ = fallbackZoom;
  if (Number.isFinite(acc) && acc > 0) {
    const lat = Number.isFinite(Number(o.latDeg)) ? t3dClamp(Number(o.latDeg), -85, 85) : 44;
    const minPx = Number.isFinite(Number(o.viewportMinPx)) && Number(o.viewportMinPx) > 0 ? Number(o.viewportMinPx) : 390;
    const rawZ = Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180) * 0.45 * minPx) / (2 * acc));
    targetZ = Number.isFinite(rawZ) ? t3dClamp(Math.round(rawZ * 10) / 10, 12.0, 17.5) : fallbackZoom;
  }
  return Math.min(maxZ, Math.max(curZ, targetZ));
}

