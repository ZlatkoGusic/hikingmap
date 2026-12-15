// ViaPeak — Pure Bearing, Back-Azimuth, WMM-2025 Declination & Offline LOS Math
// Level 2 in js/math/ (imports only ./geo.js and ./dem-terrain.js; pure browser-free ESM)

import { normAngle360, haversineApproxM, destinationPoint } from './geo.js';
import { DEM_EARTH_RADIUS_M, DEM_REFRACTION_COEFF, aspectDegToCompass } from './dem-terrain.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * World Magnetic Model 2025 (WMM-2025) degree-12 Gauss coefficients (nT, nT/yr).
 * Shared offline single source of truth for Compass and Azimut instruments.
 */
export const WMM = {
  e: 2025,
  g: [0,-29351.8,-1410.8,-2556.6,2951.1,1649.3,1361,-2404.1,1243.8,453.6,895,799.5,55.7,-281.1,12.1,-233.2,368.9,187.2,-138.7,-142,20.9,64.4,63.8,76.9,-115.7,-40.9,14.9,-60.7,79.5,-77,-8.8,59.3,15.8,2.5,-11.1,14.2,23.2,10.8,-17.5,2,-21.7,16.9,15,-16.8,0.9,4.6,7.8,3,-0.2,-2.5,-13.1,2.4,8.6,-8.7,-12.9,-1.3,-6.4,0.2,2,-1,-0.6,-0.9,1.5,0.9,-2.7,-3.9,2.9,-1.5,-2.5,2.4,-0.6,-0.1,-0.6,-0.1,1.1,-1,-0.2,2.6,-2,-0.2,0.3,1.2,-1.3,0.6,0.6,0.5,-0.1,-0.4,-0.2,-1.3,-0.7],
  h: [0,0,4545.4,0,-3133.6,-815.1,0,-56.6,237.5,-549.5,0,278.6,-133.9,212,-375.6,0,45.4,220.2,-122.9,43,106.1,0,-18.4,16.8,48.8,-59.8,10.9,72.7,0,-48.9,-14.4,-1,23.4,-7.4,-25.1,-2.3,0,7.1,-12.6,11.4,-9.7,12.7,0.7,-5.2,3.9,0,-24.8,12.2,8.3,-3.3,-5.2,7.2,-0.6,0.8,10,0,3.3,0,2.4,5.3,-9.1,0.4,-4.2,-3.8,0.9,-9.1,0,0,2.9,-0.6,0.2,0.5,-0.3,-1.2,-1.7,-2.9,-1.8,-2.3,0,-1.3,0.7,1,-1.4,0,0.6,-0.1,0.8,0.1,-1,0.1,0.2],
  sg: [0,12,9.7,-11.6,-5.2,-8,-1.3,-4.2,0.4,-15.6,-1.6,-2.4,-6,5.6,-7,0.6,1.4,0,0.6,2.2,0.9,-0.2,-0.4,0.9,1.2,-0.9,0.3,0.9,0,-0.1,-0.1,0.5,-0.1,-0.8,-0.8,0.8,-0.1,0.2,0,0.5,-0.1,0.3,0.2,0,0.2,0,-0.1,0.1,0.3,-0.3,0,0.3,-0.1,0.1,-0.1,0.1,0,0.1,0.1,0,-0.3,0,-0.1,-0.1,0,0,0,0,0,0,0,-0.1,0,0,-0.1,-0.1,-0.1,-0.1,0,0,0,0,0,0,0.1,0,0,0,-0.1,0,-0.1],
  sh: [0,0,-21.5,0,-27.7,-12.1,0,4,-0.3,-4.1,0,-1.1,4.1,1.6,-4.4,0,-0.5,2.2,0.4,1.7,1.9,0,0.3,-1.6,-0.4,0.9,0.7,0.9,0,0.6,0.5,-0.8,0,-1,0.6,-0.2,0,-0.2,0.5,-0.4,0.4,-0.5,-0.6,0.3,0.2,0,-0.3,0.3,-0.3,0.3,0.2,-0.1,-0.2,0.4,0.1,0,0,0,-0.2,0.1,-0.1,0.1,0,-0.1,0.2,0,0,0,0.1,0,0.1,0,0,0.1,0,0,0,0,0,0,0,-0.1,0.1,0,0,0,0,0,0,0,-0.1]
};

/**
 * Computes offline magnetic declination in degrees (East positive +, West negative -)
 * using WMM-2025 for (lat, lng) at `date` (defaults to current date).
 */
export function wmmDecl(lat, lng, date) {
  const latN = Number(lat);
  const lngN = Number(lng);
  if (!Number.isFinite(latN) || !Number.isFinite(lngN)) return 0;
  const clampedLat = Math.max(-89.9, Math.min(89.9, latN));
  const dt = date instanceof Date && Number.isFinite(date.getTime()) ? date : new Date();
  const y = dt.getUTCFullYear();
  const dy = y + (dt.getTime() - Date.UTC(y, 0, 1)) / (365 * 864e5) - WMM.e;
  const N = 12;
  const a = 6378.137;
  const es = 0.00669437999014;
  const re = 6371.2;
  const sl = Math.sin(clampedLat * DEG2RAD);
  const cl = Math.cos(clampedLat * DEG2RAD);
  const rc = a / Math.sqrt(1 - es * sl * sl);
  const xp = rc * cl;
  const zp = rc * (1 - es) * sl;
  const r = Math.hypot(xp, zp);
  const pg = Math.asin(zp / r);
  const x = Math.sin(pg);
  const z = Math.sqrt(Math.max(0, (1 - x) * (1 + x)));
  const P = [1];
  const dP = [0];
  const q = [1];
  for (let n = 1; n <= N; n++) {
    for (let m = 0; m <= n; m++) {
      const i = (n * (n + 1)) / 2 + m;
      if (n === m) {
        const i1 = ((n - 1) * n) / 2 + m - 1;
        P[i] = z * P[i1];
        dP[i] = z * dP[i1] + x * P[i1];
      } else if (n === 1 && m === 0) {
        P[i] = x * P[0];
        dP[i] = x * dP[0] - z * P[0];
      } else {
        const i1 = ((n - 2) * (n - 1)) / 2 + m;
        const i2 = ((n - 1) * n) / 2 + m;
        if (m > n - 2) {
          P[i] = x * P[i2];
          dP[i] = x * dP[i2] - z * P[i2];
        } else {
          const k = ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3));
          P[i] = x * P[i2] - k * P[i1];
          dP[i] = x * dP[i2] - z * P[i2] - k * dP[i1];
        }
      }
    }
  }
  for (let n = 1; n <= N; n++) {
    let i = (n * (n + 1)) / 2;
    q[i] = (q[((n - 1) * n) / 2] * (2 * n - 1)) / n;
    for (let m = 1; m <= n; m++) {
      i = (n * (n + 1)) / 2 + m;
      q[i] = q[i - 1] * Math.sqrt(((n - m + 1) * (m === 1 ? 2 : 1)) / (n + m));
    }
  }
  let bx = 0;
  let by = 0;
  let bz = 0;
  const lam = lngN * DEG2RAD;
  for (let n = 1; n <= N; n++) {
    const rp = Math.pow(re / r, n + 2);
    for (let m = 0; m <= n; m++) {
      const i = (n * (n + 1)) / 2 + m;
      const g = WMM.g[i] + dy * WMM.sg[i];
      const h = WMM.h[i] + dy * WMM.sh[i];
      const c = Math.cos(m * lam);
      const s = Math.sin(m * lam);
      const p = P[i] * q[i];
      const d = -dP[i] * q[i];
      bz -= rp * (g * c + h * s) * (n + 1) * p;
      by += rp * (g * s - h * c) * m * p;
      bx -= rp * (g * c + h * s) * d;
    }
  }
  by /= Math.cos(pg);
  const psi = pg - clampedLat * DEG2RAD;
  const X = bx * Math.cos(psi) - bz * Math.sin(psi);
  const dec = Math.atan2(by, X) * RAD2DEG;
  return Number.isFinite(dec) ? dec : 0;
}

/**
 * Exact spherical initial bearing A -> B in [0, 360).
 */
export function initialBearingDeg(a, b) {
  if (!a || !b) return 0;
  const lat1 = Number(a.lat);
  const lng1 = Number(a.lng);
  const lat2 = Number(b.lat);
  const lng2 = Number(b.lng);
  if (!Number.isFinite(lat1) || !Number.isFinite(lng1) || !Number.isFinite(lat2) || !Number.isFinite(lng2)) return 0;
  if (Math.abs(lat1 - lat2) < 1e-12 && Math.abs(lng1 - lng2) < 1e-12) return 0;
  const p1 = lat1 * DEG2RAD;
  const p2 = lat2 * DEG2RAD;
  const dL = (lng2 - lng1) * DEG2RAD;
  const y = Math.sin(dL) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dL);
  return normAngle360(Math.atan2(y, x) * RAD2DEG);
}

/**
 * Formats an azimuth angle in 3-digit Swiss compass format ('000°'..'359°').
 */
export function formatAzimuth3(deg) {
  const n = Number(deg);
  if (!Number.isFinite(n)) return '---°';
  const rounded = Math.round(normAngle360(n)) % 360;
  return String(rounded).padStart(3, '0') + '°';
}

/**
 * Formats horizontal or 3D slope distance: meters (<1000m), 2-dec km (1-100km), 1-dec km (>=100km).
 */
export function formatBearingDist(distM) {
  const d = Number(distM);
  if (!Number.isFinite(d) || d < 0) return '—';
  if (d < 1000) return Math.round(d) + ' m';
  const km = d / 1000;
  if (km < 100) return km.toFixed(2) + ' km';
  return km.toFixed(1) + ' km';
}

/**
 * Formats magnetic declination with sign and E/W hemisphere (e.g. '+4.8° E', '−2.3° W').
 */
export function formatDeclination(declDeg) {
  const d = Number(declDeg);
  if (!Number.isFinite(d)) return '0.0° E';
  const abs = Math.abs(d);
  if (abs < 0.05) return '0.0°';
  return (d > 0 ? '+' : '−') + abs.toFixed(1) + '° ' + (d > 0 ? 'E' : 'W');
}

/**
 * Computes complete Swiss Alpine bearing, back-azimuth, WMM magnetic bearing
 * ("East is least, West is best"), horizontal/3D slope distance, and grade metrics.
 */
export function computeBearingMetrics(a, b, opts = {}) {
  if (!a || !b) return null;
  const latA = Number(a.lat);
  const lngA = Number(a.lng);
  const latB = Number(b.lat);
  const lngB = Number(b.lng);
  if (!Number.isFinite(latA) || !Number.isFinite(lngA) || !Number.isFinite(latB) || !Number.isFinite(lngB)) return null;

  const distM = haversineApproxM(latA, lngA, latB, lngB);
  const trueAzDeg = distM < 0.5 ? 0 : initialBearingDeg(a, b);
  const backAzDeg = normAngle360(trueAzDeg + 180);
  const cardinal = aspectDegToCompass(trueAzDeg);
  const backCardinal = aspectDegToCompass(backAzDeg);

  const declDeg = opts.declDeg != null && opts.declDeg !== '' && Number.isFinite(Number(opts.declDeg))
    ? Number(opts.declDeg)
    : wmmDecl(latA, lngA, opts.date);
  // "East is least, West is best": Magnetic = True - Declination (East positive)
  const magAzDeg = normAngle360(trueAzDeg - declDeg);
  const magBackAzDeg = normAngle360(magAzDeg + 180);

  const elevA = opts.elevA != null && opts.elevA !== '' && Number.isFinite(Number(opts.elevA)) ? Number(opts.elevA) : null;
  const elevB = opts.elevB != null && opts.elevB !== '' && Number.isFinite(Number(opts.elevB)) ? Number(opts.elevB) : null;
  let deltaElevM = null;
  let slopeDistM = null;
  let gradePct = null;
  let gradeDeg = null;
  if (elevA !== null && elevB !== null) {
    deltaElevM = elevB - elevA;
    slopeDistM = Math.hypot(distM, deltaElevM);
    if (distM >= 0.5) {
      gradePct = (deltaElevM / distM) * 100;
      gradeDeg = Math.atan2(deltaElevM, distM) * RAD2DEG;
    }
  }

  return {
    trueAzDeg,
    trueAzText: formatAzimuth3(trueAzDeg),
    cardinal,
    backAzDeg,
    backAzText: formatAzimuth3(backAzDeg),
    backCardinal,
    declDeg,
    declText: formatDeclination(declDeg),
    magAzDeg,
    magAzText: formatAzimuth3(magAzDeg),
    magBackAzDeg,
    magBackAzText: formatAzimuth3(magBackAzDeg),
    distM,
    distText: formatBearingDist(distM),
    elevA,
    elevB,
    deltaElevM,
    slopeDistM,
    slopeDistText: slopeDistM !== null ? formatBearingDist(slopeDistM) : null,
    gradePct,
    gradeDeg
  };
}

/**
 * Generates `count` (clamped 16..32) geodetic intermediate sample points strictly between A and B.
 */
export function buildLosSamplePoints(a, b, count = 24) {
  if (!a || !b) return [];
  const latA = Number(a.lat);
  const lngA = Number(a.lng);
  const latB = Number(b.lat);
  const lngB = Number(b.lng);
  if (!Number.isFinite(latA) || !Number.isFinite(lngA) || !Number.isFinite(latB) || !Number.isFinite(lngB)) return [];
  const distM = haversineApproxM(latA, lngA, latB, lngB);
  if (!Number.isFinite(distM) || distM < 1) return [];
  const n = Math.max(16, Math.min(32, Math.round(Number(count) || 24)));
  const az = initialBearingDeg(a, b);
  const out = [];
  for (let i = 1; i <= n; i++) {
    const frac = i / (n + 1);
    const d = distM * frac;
    const pt = destinationPoint(latA, lngA, d, az);
    out.push({ lat: pt.lat, lng: pt.lng, distM: d, frac });
  }
  return out;
}

/**
 * Evaluates optical Line-of-Sight (A -> B) over intermediate DEM samples with Earth curvature
 * and standard atmospheric refraction (k = 0.13). Returns null if any elevation is missing.
 */
export function analyzeLineOfSight(samples, elevA, elevB, opts = {}) {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  if (elevA == null || elevB == null || elevA === '' || elevB === '') return null;
  const hA = Number(elevA);
  const hB = Number(elevB);
  if (!Number.isFinite(hA) || !Number.isFinite(hB)) return null;

  const eyeHeightM = opts.eyeHeightM != null && Number.isFinite(Number(opts.eyeHeightM)) ? Number(opts.eyeHeightM) : 1.7;
  const targetHeightM = opts.targetHeightM != null && Number.isFinite(Number(opts.targetHeightM)) ? Number(opts.targetHeightM) : 0;
  const k = opts.refractionCoeff != null && Number.isFinite(Number(opts.refractionCoeff)) ? Number(opts.refractionCoeff) : DEM_REFRACTION_COEFF;
  const curvFactor = (1 - k) / (2 * DEM_EARTH_RADIUS_M);

  let totalDistM = opts.totalDistM != null ? Number(opts.totalDistM) : NaN;
  if (!Number.isFinite(totalDistM) || totalDistM <= 0) {
    const last = samples[samples.length - 1];
    if (last && last.distM != null && last.frac != null && Number.isFinite(Number(last.distM)) && Number(last.frac) > 0) {
      totalDistM = Number(last.distM) / Number(last.frac);
    } else return null;
  }

  const startH = hA + eyeHeightM;
  const endH = hB + targetHeightM;
  let maxObstructionM = 0;
  let obstructionDistM = null;
  let clearanceMinM = Infinity;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!s || s.elevM == null || s.distM == null || !Number.isFinite(Number(s.elevM)) || !Number.isFinite(Number(s.distM))) return null;
    const d1 = Number(s.distM);
    const sElev = Number(s.elevM);
    const d2 = totalDistM - d1;
    if (d1 <= 0 || d2 <= 0) continue;
    const frac = d1 / totalDistM;
    // Bulge of curved Earth relative to straight chord A->B: d1*d2 * (1-k) / (2*R)
    const bulgeM = d1 * d2 * curvFactor;
    const sightlineH = startH + (endH - startH) * frac;
    const terrainEffectiveH = sElev + bulgeM;
    const clearance = sightlineH - terrainEffectiveH;
    if (clearance < clearanceMinM) clearanceMinM = clearance;
    const obstruction = terrainEffectiveH - sightlineH;
    if (obstruction > maxObstructionM) {
      maxObstructionM = obstruction;
      obstructionDistM = d1;
    }
  }

  if (!Number.isFinite(clearanceMinM)) return null;
  const visible = maxObstructionM <= 0;
  return {
    visible,
    maxObstructionM: visible ? 0 : maxObstructionM,
    obstructionDistM: visible ? null : obstructionDistM,
    clearanceMinM,
    sampleCount: samples.length
  };
}

/**
 * Formats compact Glance hero line: e.g. '084° E · 1.42 km · ↔ 264°'.
 */
export function formatBearingGlance(m) {
  if (!m) return '—';
  const dir = m.cardinal && m.cardinal !== '—' ? ' ' + m.cardinal : '';
  return m.trueAzText + dir + ' · ' + m.distText + ' · ↔ ' + m.backAzText;
}

/**
 * Formats clean field clipboard summary (1–2 lines) for Azimut A -> B.
 */
export function formatBearingCopyText(m, a, b, los = null) {
  if (!m) return '';
  const dir = m.cardinal && m.cardinal !== '—' ? ' ' + m.cardinal : '';
  const line1 = 'Azimut ' + m.trueAzText + dir + ' (Mag ' + m.magAzText + ', ' + m.declText + ') · ↔ ' + m.backAzText + ' · ' + m.distText;
  const extras = [];
  if (m.deltaElevM !== null && m.elevA !== null && m.elevB !== null) {
    const sign = m.deltaElevM >= 0 ? '+' : '−';
    const pct = m.gradePct !== null ? ' (' + (m.gradePct >= 0 ? '+' : '−') + Math.abs(Math.round(m.gradePct)) + '%)' : '';
    extras.push(Math.round(m.elevA) + '→' + Math.round(m.elevB) + ' m (Δ ' + sign + Math.abs(Math.round(m.deltaElevM)) + ' m' + pct + ')');
  }
  if (los) {
    extras.push(los.visible ? 'LOS: Vidljivo' : 'LOS: Zaklonjeno na ' + formatBearingDist(los.obstructionDistM));
  }
  if (a && b && Number.isFinite(a.lat) && Number.isFinite(b.lat)) {
    extras.push('A ' + a.lat.toFixed(5) + ',' + a.lng.toFixed(5) + ' → B ' + b.lat.toFixed(5) + ',' + b.lng.toFixed(5));
  }
  return extras.length ? line1 + '\n' + extras.join(' · ') : line1;
}
