// ViaPeak — Pure Geodesic Distance, Spherical Area, 3D Relief, Tobler & Elevation Profile Math (v155)
// Pure ESM math module: no globals, no DOM, synchronous only, zero NaN/Infinity on edge cases.

import { haversineApproxM } from './geo.js';

const EARTH_R_M = 6371008.8;
const DEG2RAD = Math.PI / 180;
const GAIN_DEADBAND_M = 3;
const MIN_SAMPLES = 24;
const MAX_SAMPLES = 64;

const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
const finNum = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);

function normPts(points) {
  if (!Array.isArray(points)) return [];
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))) {
      out.push({ lat: Number(p.lat), lng: Number(p.lng) });
    }
  }
  return out;
}

export function formatMeasureDist(meters) {
  if (!Number.isFinite(meters) || meters < 0) return '0 m';
  if (meters < 1000) return Math.round(meters) + ' m';
  const km = meters / 1000;
  return (km < 10 ? km.toFixed(2) : km.toFixed(1)) + ' km';
}

export function formatAreaM2(m2) {
  if (!Number.isFinite(m2) || m2 <= 0) return '0 m²';
  if (m2 < 10000) return Math.round(m2) + ' m²';
  if (m2 < 1000000) {
    const ha = m2 / 10000;
    return (ha < 10 ? ha.toFixed(2) : ha.toFixed(1)) + ' ha';
  }
  const km2 = m2 / 1000000;
  return (km2 < 10 ? km2.toFixed(2) : km2.toFixed(1)) + ' km²';
}

export function formatDurationMin(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) return '—';
  if (minutes === 0) return '0 min';
  const total = Math.round(minutes);
  if (total < 1) return '<1 min';
  if (total < 60) return total + ' min';
  const h = Math.floor(total / 60), rem = total % 60;
  return rem === 0 ? (h + 'h') : (h + 'h ' + rem + 'm');
}

export function computePolylineMetrics(points) {
  const pts = normPts(points), n = pts.length;
  const segDistsM = [], cumDistsM = n > 0 ? [0] : [];
  let dist2DM = 0;
  for (let i = 1; i < n; i++) {
    const d = haversineApproxM(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
    const safeD = Number.isFinite(d) && d > 0 ? d : 0;
    segDistsM.push(safeD);
    dist2DM += safeD;
    cumDistsM.push(dist2DM);
  }
  const direct = n >= 2 ? haversineApproxM(pts[0].lat, pts[0].lng, pts[n - 1].lat, pts[n - 1].lng) : 0;
  return { count: n, dist2DM, segDistsM, cumDistsM, directDistM: Number.isFinite(direct) ? direct : 0 };
}

// Chamberlain-Duquette spherical polygon area on WGS84 mean sphere (CW === CCW, >= 0)
export function computeGeodesicAreaM2(points) {
  const pts = normPts(points), n = pts.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const pLow = pts[i], pMid = pts[(i + 1) % n], pHigh = pts[(i + 2) % n];
    let dLon = (pHigh.lng - pLow.lng) * DEG2RAD;
    if (dLon > Math.PI) dLon -= 2 * Math.PI;
    else if (dLon < -Math.PI) dLon += 2 * Math.PI;
    sum += dLon * Math.sin(pMid.lat * DEG2RAD);
  }
  const area = Math.abs((sum * EARTH_R_M * EARTH_R_M) / 2);
  return Number.isFinite(area) ? area : 0;
}

const orient2d = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const onSeg2d = (a, b, p, e) =>
  p.x >= Math.min(a.x, b.x) - e && p.x <= Math.max(a.x, b.x) + e &&
  p.y >= Math.min(a.y, b.y) - e && p.y <= Math.max(a.y, b.y) + e;

function segmentsCross2d(a, b, c, d) {
  const e = 1e-9;
  const o1 = orient2d(a, b, c), o2 = orient2d(a, b, d);
  const o3 = orient2d(c, d, a), o4 = orient2d(c, d, b);
  if (((o1 > e && o2 < -e) || (o1 < -e && o2 > e)) && ((o3 > e && o4 < -e) || (o3 < -e && o4 > e))) return true;
  return (Math.abs(o1) <= e && onSeg2d(a, b, c, e)) || (Math.abs(o2) <= e && onSeg2d(a, b, d, e)) ||
         (Math.abs(o3) <= e && onSeg2d(c, d, a, e)) || (Math.abs(o4) <= e && onSeg2d(c, d, b, e));
}

export function hasSelfIntersection(points) {
  const pts = normPts(points), n = pts.length;
  if (n < 4) return false;
  let lat0 = 0, lng0 = 0;
  for (let i = 0; i < n; i++) { lat0 += pts[i].lat; lng0 += pts[i].lng; }
  lat0 /= n; lng0 /= n;
  const cosLat = Math.max(0.01, Math.cos(lat0 * DEG2RAD));
  const xy = pts.map((p) => ({ x: (p.lng - lng0) * cosLat, y: p.lat - lat0 }));
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross2d(xy[i], xy[(i + 1) % n], xy[j], xy[(j + 1) % n])) return true;
    }
  }
  return false;
}

export function computePolygonMetrics(points) {
  const pts = normPts(points), n = pts.length;
  if (n < 3) {
    return { areaM2: 0, perimeterM: 0, closingSegM: 0, selfIntersects: false, areaText: '0 m²', perimeterText: '0 m' };
  }
  const poly = computePolylineMetrics(pts);
  const rawClose = haversineApproxM(pts[n - 1].lat, pts[n - 1].lng, pts[0].lat, pts[0].lng);
  const closingSegM = Number.isFinite(rawClose) ? rawClose : 0;
  const perimeterM = poly.dist2DM + closingSegM;
  const areaM2 = computeGeodesicAreaM2(pts);
  return {
    areaM2, perimeterM, closingSegM,
    selfIntersects: hasSelfIntersection(pts),
    areaText: formatAreaM2(areaM2),
    perimeterText: formatMeasureDist(perimeterM)
  };
}

export function samplePolylinePoints(points, opts = {}) {
  const pts = normPts(points);
  const closed = Boolean(opts.closed && pts.length >= 3);
  if (pts.length === 0) return [];
  if (pts.length === 1) return [{ lat: pts[0].lat, lng: pts[0].lng, distM: 0, isVertex: true }];

  const path = closed ? pts.concat([pts[0]]) : pts;
  const m = computePolylineMetrics(path), total = m.dist2DM;
  if (total <= 1e-6) return path.map((p) => ({ lat: p.lat, lng: p.lng, distM: 0, isVertex: true }));

  const autoCount = clamp(Math.round(MIN_SAMPLES + total / 250), MIN_SAMPLES, MAX_SAMPLES);
  const target = Number.isFinite(Number(opts.targetCount))
    ? clamp(Math.round(Number(opts.targetCount)), MIN_SAMPLES, MAX_SAMPLES) : autoCount;

  const raw = path.map((p, i) => ({ lat: p.lat, lng: p.lng, distM: m.cumDistsM[i], isVertex: true }));
  const step = total / (target - 1);
  let seg = 0;
  for (let i = 1; i < target - 1; i++) {
    const d = i * step;
    while (seg < m.segDistsM.length - 1 && m.cumDistsM[seg + 1] < d) seg++;
    const segLen = m.segDistsM[seg];
    const t = segLen > 1e-6 ? clamp((d - m.cumDistsM[seg]) / segLen, 0, 1) : 0;
    const a = path[seg], b = path[seg + 1];
    raw.push({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t, distM: d, isVertex: false });
  }
  raw.sort((a, b) => a.distM - b.distM || (b.isVertex ? 1 : 0) - (a.isVertex ? 1 : 0));

  const dedup = [], tolM = Math.max(0.5, total * 0.002);
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i];
    if (!dedup.length) { dedup.push(cur); continue; }
    const prev = dedup[dedup.length - 1];
    if (Math.abs(cur.distM - prev.distM) < tolM) {
      if (cur.isVertex && !prev.isVertex) dedup[dedup.length - 1] = cur;
    } else dedup.push(cur);
  }
  return dedup;
}

export function analyzeElevationProfile(samples) {
  const empty = (validCount, totalCount, dist2DM, single = null) => ({
    hasDem: false, validCount, totalCount, dist2DM, dist3DM: null,
    gainM: null, lossM: null, minElevM: single, maxElevM: single,
    maxGradePct: null, avgGradePct: null, netElevM: null
  });
  if (!Array.isArray(samples) || samples.length === 0) return empty(0, 0, 0);

  const lastDist = Number(samples[samples.length - 1].distM);
  const dist2DM = Number.isFinite(lastDist) && lastDist > 0 ? lastDist : 0;
  const valid = [];
  for (let i = 0; i < samples.length; i++) {
    const e = finNum(samples[i] && samples[i].elevM), d = finNum(samples[i] && samples[i].distM);
    if (e != null && d != null) valid.push({ distM: d, elevM: e });
  }
  if (valid.length < 2) return empty(valid.length, samples.length, dist2DM, valid.length === 1 ? valid[0].elevM : null);

  let dist3DM = 0, gainM = 0, lossM = 0, maxGradePct = 0, hasLongSeg = false;
  let minElevM = valid[0].elevM, maxElevM = valid[0].elevM, anchor = valid[0].elevM;
  for (let i = 1; i < valid.length; i++) {
    const prev = valid[i - 1], cur = valid[i];
    const dd = Math.max(0, cur.distM - prev.distM), de = cur.elevM - prev.elevM;
    dist3DM += Math.hypot(dd, de);
    if (cur.elevM < minElevM) minElevM = cur.elevM;
    if (cur.elevM > maxElevM) maxElevM = cur.elevM;
    const delta = cur.elevM - anchor;
    if (delta >= GAIN_DEADBAND_M) { gainM += delta; anchor = cur.elevM; }
    else if (-delta >= GAIN_DEADBAND_M) { lossM += -delta; anchor = cur.elevM; }
    if (dd >= 5) { hasLongSeg = true; maxGradePct = Math.max(maxGradePct, Math.abs(de / dd) * 100); }
  }
  if (!hasLongSeg) {
    for (let i = 1; i < valid.length; i++) {
      const dd = Math.max(0, valid[i].distM - valid[i - 1].distM);
      if (dd >= 0.5) maxGradePct = Math.max(maxGradePct, Math.abs((valid[i].elevM - valid[i - 1].elevM) / dd) * 100);
    }
  }
  return {
    hasDem: true, validCount: valid.length, totalCount: samples.length,
    dist2DM, dist3DM, gainM, lossM, minElevM, maxElevM, maxGradePct,
    avgGradePct: dist2DM >= 1 ? ((gainM + lossM) / dist2DM) * 100 : 0,
    netElevM: valid[valid.length - 1].elevM - valid[0].elevM
  };
}

// Tobler's hiking function: v(s) = 6 * exp(-3.5 * |s + 0.05|) km/h
export function estimateToblerMinutes(samples) {
  if (!Array.isArray(samples) || samples.length < 2) return 0;
  let hours = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    const dd = Math.max(0, (Number(b.distM) || 0) - (Number(a.distM) || 0));
    if (dd <= 0) continue;
    const ea = finNum(a.elevM), eb = finNum(b.elevM);
    const slope = ea != null && eb != null ? clamp((eb - ea) / dd, -2, 2) : 0;
    const speedKmh = 6 * Math.exp(-3.5 * Math.abs(slope + 0.05));
    if (speedKmh > 0.05) hours += (dd / 1000) / speedKmh;
  }
  const min = hours * 60;
  return Number.isFinite(min) ? min : 0;
}

export function interpolateProfileAtRatio(samples, ratio01) {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  const ratio = clamp(Number.isFinite(Number(ratio01)) ? Number(ratio01) : 0, 0, 1);
  const first = samples[0], last = samples[samples.length - 1];
  const totalDistM = Math.max(0, Number(last.distM) || 0);
  if (samples.length === 1 || totalDistM <= 1e-6) {
    return { ratio, lat: first.lat, lng: first.lng, distM: 0, remainM: 0, elevM: finNum(first.elevM), gradePct: null };
  }
  const targetDistM = ratio * totalDistM;
  let idx = 0;
  for (let i = 0; i < samples.length - 1; i++) {
    idx = i;
    if ((Number(samples[i + 1].distM) || 0) >= targetDistM) break;
  }
  const a = samples[idx], b = samples[Math.min(idx + 1, samples.length - 1)];
  const da = Number(a.distM) || 0, db = Number(b.distM) || 0, segD = Math.max(0, db - da);
  const t = segD > 1e-6 ? clamp((targetDistM - da) / segD, 0, 1) : 0;
  const ea = finNum(a.elevM), eb = finNum(b.elevM);
  return {
    ratio,
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t,
    distM: targetDistM,
    remainM: Math.max(0, totalDistM - targetDistM),
    elevM: ea != null && eb != null ? ea + (eb - ea) * t : (ea != null ? ea : eb),
    gradePct: ea != null && eb != null && segD >= 0.5 ? ((eb - ea) / segD) * 100 : null
  };
}

export function buildProfileChartGeometry(samples, viewW = 320, viewH = 92, pad = {}) {
  const W = Number.isFinite(Number(viewW)) && Number(viewW) > 10 ? Number(viewW) : 320;
  const H = Number.isFinite(Number(viewH)) && Number(viewH) > 10 ? Number(viewH) : 92;
  const pT = Number.isFinite(Number(pad.top)) ? Number(pad.top) : 10;
  const pR = Number.isFinite(Number(pad.right)) ? Number(pad.right) : 8;
  const pB = Number.isFinite(Number(pad.bottom)) ? Number(pad.bottom) : 10;
  const pL = Number.isFinite(Number(pad.left)) ? Number(pad.left) : 8;
  const plotW = Math.max(1, W - pL - pR), plotH = Math.max(1, H - pT - pB);
  const bounds = { plotLeft: pL, plotRight: W - pR, plotTop: pT, plotBottom: H - pB };

  const valid = [];
  const totalDistM = Array.isArray(samples) && samples.length > 0 ? Math.max(0, Number(samples[samples.length - 1].distM) || 0) : 0;
  if (Array.isArray(samples)) {
    for (let i = 0; i < samples.length; i++) {
      const e = finNum(samples[i] && samples[i].elevM), d = finNum(samples[i] && samples[i].distM);
      if (e != null && d != null) valid.push({ distM: d, elevM: e });
    }
  }
  if (valid.length < 2 || totalDistM <= 1e-6) {
    return { hasData: false, linePath: '', areaPath: '', xOf: () => pL, yOf: () => pT + plotH / 2, minElevM: null, maxElevM: null, totalDistM, ...bounds };
  }

  let minE = valid[0].elevM, maxE = valid[0].elevM;
  for (let i = 1; i < valid.length; i++) {
    if (valid[i].elevM < minE) minE = valid[i].elevM;
    if (valid[i].elevM > maxE) maxE = valid[i].elevM;
  }
  const padE = (maxE - minE) < 1 ? 10 : (maxE - minE) * 0.08;
  const loE = minE - padE, spanE = Math.max(1e-3, (maxE + padE) - loE);
  const xOf = (d) => pL + clamp((Number(d) || 0) / totalDistM, 0, 1) * plotW;
  const yOf = (e) => pT + (1 - clamp((Number(e) - loE) / spanE, 0, 1)) * plotH;

  const ptsXY = valid.map((v) => [xOf(v.distM), yOf(v.elevM)]);
  const linePath = ptsXY.map((p, i) => (i === 0 ? 'M' : 'L') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  const baseY = (H - pB).toFixed(1);
  const areaPath = linePath + ' L' + ptsXY[ptsXY.length - 1][0].toFixed(1) + ',' + baseY + ' L' + ptsXY[0][0].toFixed(1) + ',' + baseY + ' Z';
  return { hasData: true, linePath, areaPath, xOf, yOf, minElevM: minE, maxElevM: maxE, totalDistM, ...bounds };
}

export function formatMeasureCopyText(snap) {
  if (!snap || !snap.points || snap.points.length === 0) return '';
  const lines = [];
  if (snap.areaMode && snap.polygon && snap.points.length >= 3) {
    lines.push('ViaPeak Mjerenje (Površina): ' + snap.polygon.areaText + ' · Obim ' + snap.polygon.perimeterText);
    if (snap.polygon.selfIntersects) lines.push('Upozorenje: poligon se siječe');
  } else {
    const d2 = formatMeasureDist(snap.polyline ? snap.polyline.dist2DM : 0);
    const d3 = snap.profile && snap.profile.hasDem ? ' · 3D ' + formatMeasureDist(snap.profile.dist3DM) : '';
    lines.push('ViaPeak Mjerenje: ' + d2 + d3);
  }
  if (snap.profile && snap.profile.hasDem) {
    lines.push('Reljef: +' + Math.round(snap.profile.gainM) + ' m / −' + Math.round(snap.profile.lossM) + ' m · Min/Max ' +
      Math.round(snap.profile.minElevM) + '/' + Math.round(snap.profile.maxElevM) + ' m · Maks nagib ' + Math.round(snap.profile.maxGradePct) + '%');
  }
  if (Number.isFinite(snap.toblerMin) && snap.points.length >= 2) {
    lines.push('Tempo (Tobler): ~' + formatDurationMin(snap.toblerMin) + ' · ' + snap.points.length + ' tačaka');
  }
  return lines.join('\n');
}
