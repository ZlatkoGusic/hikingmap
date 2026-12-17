// ViaPeak — Tactical Hybrid Route Planner Terrain Sampling, Trail-Route Slope Bands, Crux & Difficulty (pure math, 0 DOM/window)
import { slopeColorForPct } from './route-elevation.js';

export const ROUTE_PLAN_PACES = [
  { id: 'easy', label: 'Lagano', shortLabel: 'Lagano 0.8×', factor: 0.8 },
  { id: 'std', label: 'Planinar', shortLabel: 'Planinar 1.0×', factor: 1.0 },
  { id: 'fast', label: 'Brzo', shortLabel: 'Brzo 1.25×', factor: 1.25 }
];

export const ROUTE_PLAN_DIFFICULTY_LEVELS = {
  1: { level: 1, code: 'K1', label: 'Lako' },
  2: { level: 2, code: 'K2', label: 'Umjereno' },
  3: { level: 3, code: 'K3', label: 'Zahtjevno' },
  4: { level: 4, code: 'K4', label: 'Teško' }
};

const TRAIL_COLOR_TO_BAND = {
  '#ef4444': 'steep-up',
  '#f59e0b': 'up',
  '#22c55e': 'flat',
  '#38bdf8': 'down',
  '#a855f7': 'steep-down'
};

export function classifyRouteSlopePctBand(pct) {
  return TRAIL_COLOR_TO_BAND[slopeColorForPct(Number(pct) || 0)] || 'flat';
}

export function classifyRouteSlopeBand(absDeg) {
  const a = Math.abs(Number(absDeg) || 0);
  if (a > 30) return 'crit';
  if (a >= 22) return 'steep';
  if (a >= 12) return 'mod';
  return 'gentle';
}

export function toblerSpeedKmh(grade, paceFactor = 1.0) {
  const g = Number.isFinite(Number(grade)) ? Number(grade) : 0;
  const f = Number.isFinite(Number(paceFactor)) && paceFactor > 0 ? Number(paceFactor) : 1.0;
  const raw = 6 * Math.exp(-3.5 * Math.abs(g + 0.05)) * f;
  return Math.max(0.4, Math.min(9.5, raw));
}

export function sampleRoutePlanPoints(flatPts, opts = {}) {
  if (!Array.isArray(flatPts) || flatPts.length < 2) return [];
  const totalDistM = Number(flatPts[flatPts.length - 1].distM) || 0;
  if (totalDistM <= 0) {
    const p = flatPts[0];
    return [{ lat: p.lat, lng: p.lng, eleM: p.eleM, distM: 0, xRatio: 0, mode: p.mode || 'trail' }];
  }
  const minSamples = Math.max(8, Number(opts.minSamples) || 48);
  const maxSamples = Math.max(minSamples, Number(opts.maxSamples) || 96);
  const adaptive = Math.round(totalDistM / 75) + 1;
  const count = Math.max(minSamples, Math.min(maxSamples, adaptive));
  const out = [];
  let cursor = 0;

  for (let i = 0; i < count; i++) {
    const ratio = i / (count - 1);
    const targetD = ratio * totalDistM;
    while (cursor < flatPts.length - 2 && flatPts[cursor + 1].distM < targetD) cursor++;
    const a = flatPts[cursor];
    const b = flatPts[Math.min(flatPts.length - 1, cursor + 1)];
    const segD = b.distM - a.distM;
    const t = segD > 1e-6 ? Math.max(0, Math.min(1, (targetD - a.distM) / segD)) : 0;
    const eleM = a.eleM != null && b.eleM != null ? a.eleM + t * (b.eleM - a.eleM) : (t < 0.5 ? a.eleM : b.eleM);
    out.push({
      lat: a.lat + t * (b.lat - a.lat),
      lng: a.lng + t * (b.lng - a.lng),
      eleM: eleM != null && Number.isFinite(Number(eleM)) ? Number(eleM) : null,
      distM: targetD,
      xRatio: ratio,
      mode: b.mode === 'offtrail' ? 'offtrail' : 'trail'
    });
  }
  return out;
}

export function calcRouteDifficulty(metrics) {
  if (!metrics || Number(metrics.validDemCount || 0) < 2) return null;
  const distKm = Math.max(0, Number(metrics.distKm) || 0);
  const gainM = Math.max(0, Number(metrics.gainM) || 0);
  const lossM = Math.max(0, Number(metrics.lossM) || 0);
  const cruxDeg = Math.max(0, Number(metrics.cruxDeg) || 0);
  const offtrailPct = Math.max(0, Number(metrics.offtrailPct) || 0);
  const effort = distKm + gainM / 100 + lossM / 300;
  const baseLevel = effort > 28 ? 4 : effort > 18 ? 3 : effort >= 10 ? 2 : 1;
  const terrainBump = (cruxDeg >= 24 || offtrailPct >= 50) ? 1 : 0;
  const level = Math.min(4, baseLevel + terrainBump);
  const meta = ROUTE_PLAN_DIFFICULTY_LEVELS[level];
  return { level: meta.level, code: meta.code, label: meta.label, effort: +effort.toFixed(1) };
}

export function buildRouteSegmentCacheKey(a, b, mode, wantAlts) {
  if (!a || !b) return '';
  const latA = Number(a.lat);
  const lonA = Number(a.lng !== undefined ? a.lng : a.lon);
  const latB = Number(b.lat);
  const lonB = Number(b.lng !== undefined ? b.lng : b.lon);
  if (!Number.isFinite(latA) || !Number.isFinite(lonA) || !Number.isFinite(latB) || !Number.isFinite(lonB)) return '';
  const m = mode === 'offtrail' ? 'offtrail' : 'trail';
  return `${latA.toFixed(5)},${lonA.toFixed(5)}->${latB.toFixed(5)},${lonB.toFixed(5)}|${m}|${wantAlts ? 1 : 0}`;
}

function interpEleAtDist(samples, targetD) {
  const n = samples.length;
  if (!n) return null;
  if (targetD <= samples[0].distM) return samples[0].eleM;
  if (targetD >= samples[n - 1].distM) return samples[n - 1].eleM;
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].distM <= targetD) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  if (a.eleM == null || b.eleM == null) return a.eleM != null ? a.eleM : b.eleM;
  const span = b.distM - a.distM;
  const t = span > 1e-6 ? (targetD - a.distM) / span : 0;
  return a.eleM + t * (b.eleM - a.eleM);
}

function detectRouteCrux(samples, totalDistM, validDemCount) {
  if (validDemCount < 2 || totalDistM < 20 || samples.length < 2) return null;
  const winM = totalDistM >= 100 ? 100 : Math.max(20, Math.min(80, totalDistM * 0.5));
  let best = null;

  for (let i = 0; i < samples.length; i++) {
    const d0 = samples[i].distM;
    const d1 = d0 + winM;
    if (d1 > totalDistM + 1e-3) break;
    const e0 = interpEleAtDist(samples, d0);
    const e1 = interpEleAtDist(samples, d1);
    if (e0 == null || e1 == null) continue;
    const dz = e1 - e0;
    const grade = dz / winM;
    const deg = (Math.atan(Math.abs(grade)) * 180) / Math.PI;
    if (!best || deg > best.deg) {
      const midDistM = (d0 + d1) * 0.5;
      best = {
        deg: Math.round(deg), exactDeg: +deg.toFixed(1), gradePct: Math.round(grade * 100),
        sign: dz >= 0 ? 1 : -1, startDistM: d0, endDistM: d1, midDistM,
        xRatio: totalDistM > 0 ? midDistM / totalDistM : 0
      };
    }
  }
  return best;
}

export function analyzePlannedRoute(rawSamples, opts = {}) {
  const list = Array.isArray(rawSamples) ? rawSamples : [];
  const deadbandM = Number.isFinite(opts.deadbandM) ? opts.deadbandM : 3;
  const paceId = opts.paceId === 'easy' || opts.paceId === 'fast' ? opts.paceId : 'std';
  const totalDistM = list.length ? Number(list[list.length - 1].distM) || 0 : 0;

  let validDemCount = 0;
  let minEleM = Infinity;
  let maxEleM = -Infinity;
  let gainM = 0;
  let lossM = 0;
  let trailDistM = 0;
  let offtrailDistM = 0;
  let anchorEle = null;

  const samples = list.map((s) => ({
    lat: s.lat,
    lng: s.lng,
    distM: Number(s.distM) || 0,
    xRatio: totalDistM > 0 ? (Number(s.distM) || 0) / totalDistM : 0,
    eleM: s.eleM != null && Number.isFinite(Number(s.eleM)) ? Number(s.eleM) : null,
    mode: s.mode === 'offtrail' ? 'offtrail' : 'trail',
    slopeDeg: 0,
    slopePct: 0,
    slopeBand: 'flat',
    gainToHereM: 0,
    cumMs: { easy: 0, std: 0, fast: 0 }
  }));

  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i];
    if (cur.eleM != null) {
      validDemCount++;
      if (cur.eleM < minEleM) minEleM = cur.eleM;
      if (cur.eleM > maxEleM) maxEleM = cur.eleM;
      if (anchorEle == null) anchorEle = cur.eleM;
      else {
        const diff = cur.eleM - anchorEle;
        if (diff >= deadbandM) { gainM += diff; anchorEle = cur.eleM; }
        else if (diff <= -deadbandM) { lossM += -diff; anchorEle = cur.eleM; }
      }
    }
    cur.gainToHereM = Math.round(gainM);
    if (i > 0) {
      const prev = samples[i - 1];
      const dd = Math.max(0, cur.distM - prev.distM);
      if (cur.mode === 'offtrail') offtrailDistM += dd; else trailDistM += dd;
      const grade = dd > 0.5 && cur.eleM != null && prev.eleM != null ? (cur.eleM - prev.eleM) / dd : 0;
      const deg = (Math.atan(Math.abs(grade)) * 180) / Math.PI;
      cur.slopeDeg = Math.round(grade >= 0 ? deg : -deg);
      for (let p = 0; p < ROUTE_PLAN_PACES.length; p++) {
        const pc = ROUTE_PLAN_PACES[p];
        const dtMs = dd > 0 ? (dd / (toblerSpeedKmh(grade, pc.factor) * 1000)) * 3600000 : 0;
        cur.cumMs[pc.id] = prev.cumMs[pc.id] + dtMs;
      }
    }
  }
  if (validDemCount >= 2 && totalDistM > 1) {
    const halfWin = Math.min(35, Math.max(8, totalDistM * 0.15));
    for (let i = 0; i < samples.length; i++) {
      const d0 = Math.max(0, samples[i].distM - halfWin);
      const d1 = Math.min(totalDistM, samples[i].distM + halfWin);
      const e0 = interpEleAtDist(samples, d0);
      const e1 = interpEleAtDist(samples, d1);
      const span = d1 - d0;
      const pct = span > 0.5 && e0 != null && e1 != null ? ((e1 - e0) / span) * 100 : 0;
      samples[i].slopePct = +pct.toFixed(1);
      samples[i].slopeBand = classifyRouteSlopePctBand(pct);
    }
  }

  const hasDem = validDemCount >= 2;
  const distSum = trailDistM + offtrailDistM;
  const offtrailPct = distSum > 0 ? Math.round((offtrailDistM / distSum) * 100) : 0;
  const trailPct = distSum > 0 ? 100 - offtrailPct : 100;
  const crux = detectRouteCrux(samples, totalDistM, validDemCount);
  const lastSample = samples[samples.length - 1];
  const pacesMs = {
    easy: lastSample ? Math.round(lastSample.cumMs.easy) : 0,
    std: lastSample ? Math.round(lastSample.cumMs.std) : 0,
    fast: lastSample ? Math.round(lastSample.cumMs.fast) : 0
  };

  const difficulty = calcRouteDifficulty({
    validDemCount, distKm: totalDistM / 1000, gainM, lossM, cruxDeg: crux ? crux.exactDeg : 0, offtrailPct
  });
  return {
    samples, totalDistM, trailPct, offtrailPct, validDemCount, hasDem,
    gainM: hasDem ? Math.round(gainM) : null, lossM: hasDem ? Math.round(lossM) : null,
    minEleM: hasDem && Number.isFinite(minEleM) ? Math.round(minEleM) : null,
    maxEleM: hasDem && Number.isFinite(maxEleM) ? Math.round(maxEleM) : null,
    crux, paceId, pacesMs, etaMs: pacesMs[paceId] || 0, difficulty
  };
}

export function findRouteSampleAtRatio(analysis, ratio, paceId) {
  if (!analysis || !Array.isArray(analysis.samples) || !analysis.samples.length) return null;
  const samples = analysis.samples;
  const r = Math.max(0, Math.min(1, Number(ratio) || 0));
  const pid = paceId === 'easy' || paceId === 'fast' ? paceId : (analysis.paceId || 'std');
  if (samples.length === 1) {
    const s = samples[0];
    return { ...s, elapsedMs: Math.round(s.cumMs[pid] || 0) };
  }
  const idxF = r * (samples.length - 1);
  const i0 = Math.floor(idxF);
  const i1 = Math.min(samples.length - 1, i0 + 1);
  const t = idxF - i0;
  const a = samples[i0];
  const b = samples[i1];
  const eleM = a.eleM != null && b.eleM != null ? Math.round(a.eleM + t * (b.eleM - a.eleM)) : (t < 0.5 ? a.eleM : b.eleM);
  return {
    lat: a.lat + t * (b.lat - a.lat),
    lng: a.lng + t * (b.lng - a.lng),
    distM: a.distM + t * (b.distM - a.distM),
    xRatio: r,
    eleM: eleM != null ? Math.round(eleM) : null,
    slopeDeg: t < 0.5 ? a.slopeDeg : b.slopeDeg,
    slopeBand: t < 0.5 ? a.slopeBand : b.slopeBand,
    gainToHereM: Math.round(a.gainToHereM + t * (b.gainToHereM - a.gainToHereM)),
    elapsedMs: Math.round((a.cumMs[pid] || 0) + t * ((b.cumMs[pid] || 0) - (a.cumMs[pid] || 0)))
  };
}

function minDistToPolylineM(lat, lng, poly) {
  if (!Array.isArray(poly) || !poly.length) return Infinity;
  const mLat = 111320, mLng = 111320 * Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  if (poly.length === 1) return Math.hypot((poly[0].lng - lng) * mLng, (poly[0].lat - lat) * mLat);
  let best = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i], b = poly[i + 1];
    const ax = (a.lng - lng) * mLng, ay = (a.lat - lat) * mLat;
    const dx = (b.lng - lng) * mLng - ax, dy = (b.lat - lat) * mLat - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
    const dM = Math.hypot(ax + t * dx, ay + t * dy);
    if (dM < best) best = dM;
  }
  return best;
}

export function pickLeastOverlapRouteAlt(alts, existingCoords, opts = {}) {
  const list = Array.isArray(alts) ? alts : [];
  const valid = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a || !Array.isArray(a.pts) || a.pts.length < 2) continue;
    let distM = Number(a.d);
    if (!Number.isFinite(distM) || distM <= 0) {
      distM = 0;
      for (let k = 1; k < a.pts.length; k++) {
        const p0 = a.pts[k - 1], p1 = a.pts[k];
        const mLng = 111320 * Math.max(0.15, Math.cos(((p0.lat + p1.lat) * Math.PI) / 360));
        distM += Math.hypot((p1.lng - p0.lng) * mLng, (p1.lat - p0.lat) * 111320);
      }
    }
    valid.push({ alt: a, index: i, distM });
  }
  if (!valid.length) return null;
  const refPoly = Array.isArray(existingCoords)
    ? existingCoords.map((p) => p && { lat: Number(p.lat), lng: Number(p.lng !== undefined ? p.lng : p.lon) })
        .filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng))
    : [];
  const tolM = Number.isFinite(opts.tolM) && opts.tolM > 0 ? opts.tolM : 35;
  const maxRatio = Number.isFinite(opts.maxLenRatio) && opts.maxLenRatio >= 1 ? opts.maxLenRatio : 2.2;
  const shortestM = valid.reduce((m, c) => (c.distM > 0 && c.distM < m ? c.distM : m), Infinity);
  const maxAllowedM = Number.isFinite(shortestM) && shortestM > 0 ? shortestM * maxRatio : Infinity;
  let best = null;
  for (const item of valid) {
    if (item.distM > maxAllowedM + 1e-6) continue;
    const pts = item.alt.pts;
    const sample = pts.length >= 3 ? pts.slice(1, -1) : [{ lat: (pts[0].lat + pts[1].lat) * 0.5, lng: ((pts[0].lng ?? pts[0].lon) + (pts[1].lng ?? pts[1].lon)) * 0.5 }];
    let hits = 0, checked = 0;
    for (const p of sample) {
      const lat = Number(p.lat), lng = Number(p.lng !== undefined ? p.lng : p.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      checked++;
      if (refPoly.length >= 2 && minDistToPolylineM(lat, lng, refPoly) <= tolM) hits++;
    }
    const overlapPct = checked > 0 ? Math.round((hits / checked) * 100) : 0;
    if (!best || overlapPct < best.overlapPct || (overlapPct === best.overlapPct && item.distM < best.distM)) {
      best = { alt: item.alt, index: item.index, overlapPct, distM: item.distM };
    }
  }
  return best ? { alt: best.alt, index: best.index, overlapPct: best.overlapPct } : { alt: valid[0].alt, index: valid[0].index, overlapPct: 0 };
}
