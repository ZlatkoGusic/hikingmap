// ViaPeak — Pure Route Alternative Ranking, Geometric Deduplication & Pill Duration Formatting (Level 1: geo.js only)
import { haversineApproxM } from './geo.js';

function getValidDurationSec(r) {
  if (!r || typeof r !== 'object') return Infinity;
  const ms = r.ms !== null && r.ms !== undefined && r.ms !== '' ? Number(r.ms) : NaN;
  if (Number.isFinite(ms) && ms > 0) return ms / 1000;
  const dur = r.durSec !== null && r.durSec !== undefined && r.durSec !== '' ? Number(r.durSec) : NaN;
  if (Number.isFinite(dur) && dur > 0) return dur;
  return Infinity;
}

function getValidDistM(r, fallbackGeomM) {
  const d = r && r.d !== null && r.d !== undefined && r.d !== '' ? Number(r.d) : NaN;
  if (Number.isFinite(d) && d > 0) return d;
  return Number.isFinite(fallbackGeomM) && fallbackGeomM > 0 ? fallbackGeomM : Infinity;
}

function sampleRouteArc(pts, count, startFrac, endFrac) {
  const n = pts.length;
  const cum = new Array(n);
  cum[0] = 0;
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1], b = pts[i];
    const aLng = a.lng !== undefined ? a.lng : a.lon;
    const bLng = b.lng !== undefined ? b.lng : b.lon;
    cum[i] = cum[i - 1] + haversineApproxM(a.lat, aLng, b.lat, bLng);
  }
  const totalM = cum[n - 1];
  const samples = [];
  const denom = Math.max(1, count - 1);
  for (let k = 0; k < count; k++) {
    const frac = startFrac + (k / denom) * (endFrac - startFrac);
    const target = totalM * frac;
    let j = 0;
    while (j < n - 2 && cum[j + 1] < target) j++;
    const segLen = cum[j + 1] - cum[j];
    const t = segLen > 1e-9 ? Math.max(0, Math.min(1, (target - cum[j]) / segLen)) : 0;
    const p0 = pts[j], p1 = pts[j + 1];
    const p0Lng = p0.lng !== undefined ? p0.lng : p0.lon;
    const p1Lng = p1.lng !== undefined ? p1.lng : p1.lon;
    samples.push({ lat: p0.lat + (p1.lat - p0.lat) * t, lng: p0Lng + (p1Lng - p0Lng) * t });
  }
  const mid = samples[samples.length >> 1] || samples[0];
  return { samples, mid, totalM };
}

function pointToSegDistM(p, a, b) {
  const cosLat = Math.cos(((a.lat + b.lat) * 0.5) * Math.PI / 180);
  const mLat = 111320;
  const mLng = 111320 * cosLat;
  const bx = (b.lng - a.lng) * mLng;
  const by = (b.lat - a.lat) * mLat;
  const px = (p.lng - a.lng) * mLng;
  const py = (p.lat - a.lat) * mLat;
  const len2 = bx * bx + by * by;
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
  return Math.hypot(px - bx * t, py - by * t);
}

function measureOverlap(samplesA, denseB, tolM) {
  if (!samplesA.length || denseB.length < 2) return { overlap: 0, meanDistM: Infinity };
  let sum = 0;
  let hits = 0;
  for (let i = 0; i < samplesA.length; i++) {
    const p = samplesA[i];
    let best = Infinity;
    for (let j = 0; j < denseB.length - 1; j++) {
      const d = pointToSegDistM(p, denseB[j], denseB[j + 1]);
      if (d < best) best = d;
    }
    sum += best;
    if (best <= tolM) hits++;
  }
  return { overlap: hits / samplesA.length, meanDistM: sum / samplesA.length };
}

function areRoutesGeometricallyDuplicate(a, b) {
  const maxDist = Math.max(a.distM, b.distM);
  if (!Number.isFinite(maxDist) || maxDist <= 0) return false;
  const distDiffRatio = Math.abs(a.distM - b.distM) / maxDist;
  const midDistM = haversineApproxM(a.mid.lat, a.mid.lng, b.mid.lat, b.mid.lng);

  // Strict same-corridor provider duplicate (e.g. Valhalla vs OSRM returning identical geometry with slight length/ETA drift)
  if (distDiffRatio <= 0.05 && midDistM <= 120) {
    const ab60 = measureOverlap(a.samples12, b.dense24, 60);
    const ba60 = measureOverlap(b.samples12, a.dense24, 60);
    if (Math.min(ab60.overlap, ba60.overlap) >= 0.90 && Math.max(ab60.meanDistM, ba60.meanDistM) < 60) {
      return true;
    }
  }

  // Standard duplicate rule: BOTH distance and duration within ~1.5% AND practically identical geometry
  if (distDiffRatio > 0.015) return false;
  const hasBothDur = Number.isFinite(a.durSec) && Number.isFinite(b.durSec);
  if (hasBothDur) {
    const maxDur = Math.max(a.durSec, b.durSec);
    if (maxDur > 0 && Math.abs(a.durSec - b.durSec) / maxDur > 0.015) return false;
  }

  const ab = measureOverlap(a.samples12, b.dense24, 150);
  const ba = measureOverlap(b.samples12, a.dense24, 150);
  const overlap = Math.min(ab.overlap, ba.overlap);
  const meanDistM = Math.max(ab.meanDistM, ba.meanDistM);
  if (overlap > 0.85 && (midDistM < 300 || meanDistM < 150)) return true;
  if (midDistM < 300 && meanDistM < 120 && overlap >= 0.80) return true;
  return false;
}

export const MAJOR_ROAD_RE = /\b(?:(?:I|US|SR|SH|HWY|TC)[\s-]?\d+[a-z]?|(?:A|M|E)[\s-]?\d+(?:\.\d+)?[a-z]?|(?:B|D|N|S)-?\d+[a-z]?|Interstate\s+\d+|Autobahn\s+\d+|Autocesta\s+\w+|Motorway\s+\w+)\b/i;

/**
 * Scores a car route alternative in effective seconds (lower is better).
 * Penalizes zig-zag turns, unnamed alley turns, U-turns, pointless detours,
 * and unpaved shortcuts (when a paved route is within +5 min), while rewarding
 * major 4-continent corridors and Valhalla routes.
 */
export function scoreCarRouteAlt(alt, refs) {
  const baseSec = getValidDurationSec(alt);
  if (!Number.isFinite(baseSec)) return Infinity;
  const distM = getValidDistM(alt, NaN);
  const turnsArr = Array.isArray(alt && alt.turns) ? alt.turns : [];
  let turnCount = 0;
  let uturnCount = 0;
  for (let i = 0; i < turnsArr.length; i++) {
    const t = turnsArr[i];
    if (!t || t.type === 'lane-hint') continue;
    turnCount++;
    if (t.type === 'uturn') uturnCount++;
  }
  const extraTurns = Math.max(0, turnCount - 2);
  const unnamedTurns = Math.max(0, Number(alt && alt.unnamedTurns) || 0);
  const via = String((alt && alt.via) || '');
  const hasMajor = Boolean((alt && alt.hasHighway) || MAJOR_ROAD_RE.test(via));

  let score = baseSec + extraTurns * 8 + unnamedTurns * 22 + uturnCount * 45;
  if (hasMajor) score -= Math.min(40, baseSec * 0.04);
  if (alt && alt.engine === 'valhalla') score -= 50;

  const list = Array.isArray(refs) ? refs : [];
  const isUnpaved = (Number(alt && alt.unpavedM) || 0) >= 200 || Boolean(alt && alt.unpavedHint);
  let detourPenalized = false;
  let unpavedPenalized = false;
  for (let i = 0; i < list.length; i++) {
    const other = list[i];
    if (!other || other === alt) continue;
    const oDur = getValidDurationSec(other);
    const oDist = getValidDistM(other, NaN);
    if (!Number.isFinite(oDur)) continue;
    if (!detourPenalized && Number.isFinite(distM) && Number.isFinite(oDist) && oDist > 0) {
      if (distM >= 1.25 * oDist && (oDur - baseSec) < 45) {
        score += 90;
        detourPenalized = true;
      }
    }
    if (isUnpaved && !unpavedPenalized) {
      const oUnpaved = (Number(other.unpavedM) || 0) >= 200 || Boolean(other.unpavedHint);
      if (!oUnpaved && (oDur - baseSec) < 300) {
        score += 75;
        unpavedPenalized = true;
      }
    }
    if (detourPenalized && (!isUnpaved || unpavedPenalized)) break;
  }
  return score;
}

function compareRouteMeta(a, b, pf) {
  const aValid = Number.isFinite(a.durSec);
  const bValid = Number.isFinite(b.durSec);
  if (aValid !== bValid) return aValid ? -1 : 1;

  if (aValid && bValid) {
    if (pf === 'car') {
      if (Math.abs(a.carScore - b.carScore) > 1e-6) return a.carScore - b.carScore;
      if (Math.abs(a.durSec - b.durSec) > 1e-6) return a.durSec - b.durSec;
    } else if (pf === 'trail') {
      // Preserve modest hiking-trail preference for BRouter mountain trails without letting multi-fold detours win
      const aScore = a.durSec * (a.route.engine === 'brouter' ? 0.92 : 1);
      const bScore = b.durSec * (b.route.engine === 'brouter' ? 0.92 : 1);
      if (Math.abs(aScore - bScore) > 1e-6) return aScore - bScore;
    } else if (Math.abs(a.durSec - b.durSec) > 1e-6) {
      return a.durSec - b.durSec;
    }
  }

  if (Math.abs(a.distM - b.distM) > 1e-6) return a.distM - b.distM;
  return a.origIdx - b.origIdx;
}

/**
 * Pure Level-0 route alternative ranker & geometric deduplicator (never mutates inputs).
 * - Invalid/<= 0 durations sort as Infinity (never ahead of valid routes).
 * - car: smart road-quality score (ETA + anti-zig-zag/detour/unpaved + highway/Valhalla trust).
 * - foot/trail: realistic walking/hiking priority without letting multi-fold detours take slot 0.
 * - Drops duplicates only when distance & duration match AND geometry overlaps (>85% / <300m midpoint).
 * - Extreme detour filter: when >= 2 normal routes exist, drops routes with
 *   duration > 2.2 * bestDuration && distance > 1.7 * bestDistance (else places last, never 0 routes).
 */
export function rankAndDedupeRouteAlts(routes, profileId = 'car') {
  if (!Array.isArray(routes) || !routes.length) return [];
  const pf = profileId === 'trail' || profileId === 'foot' ? profileId : 'car';

  const entries = [];
  for (let i = 0; i < routes.length; i++) {
    const r = routes[i];
    if (!r || !Array.isArray(r.pts) || r.pts.length < 2) continue;
    const s12 = sampleRouteArc(r.pts, 12, 0.08, 0.92);
    const s24 = sampleRouteArc(r.pts, 24, 0.06, 0.94);
    entries.push({
      route: r,
      origIdx: i,
      durSec: getValidDurationSec(r),
      distM: getValidDistM(r, s12.totalM),
      carScore: Infinity,
      samples12: s12.samples,
      dense24: s24.samples,
      mid: s12.mid
    });
  }
  if (!entries.length) return [];

  if (pf === 'car') {
    const validRefs = entries.map((e) => e.route);
    for (let i = 0; i < entries.length; i++) {
      entries[i].carScore = scoreCarRouteAlt(entries[i].route, validRefs);
    }
  }

  entries.sort((a, b) => compareRouteMeta(a, b, pf));

  const uniq = [];
  for (let i = 0; i < entries.length; i++) {
    const cand = entries[i];
    let dup = false;
    for (let k = 0; k < uniq.length; k++) {
      if (areRoutesGeometricallyDuplicate(cand, uniq[k])) {
        dup = true;
        break;
      }
    }
    if (!dup) uniq.push(cand);
  }

  let finalMeta = uniq;
  if (uniq.length >= 2 && Number.isFinite(uniq[0].durSec) && uniq[0].durSec > 0 && Number.isFinite(uniq[0].distM) && uniq[0].distM > 0) {
    const bestDur = uniq[0].durSec;
    const bestDist = uniq[0].distM;
    const normal = [uniq[0]];
    const extreme = [];
    for (let i = 1; i < uniq.length; i++) {
      const e = uniq[i];
      const isExtreme = Number.isFinite(e.durSec) && Number.isFinite(e.distM) &&
        e.durSec > 2.2 * bestDur && e.distM > 1.7 * bestDist;
      if (isExtreme) extreme.push(e);
      else normal.push(e);
    }
    finalMeta = normal.length >= 2 ? normal : normal.concat(extreme);
  }

  const out = finalMeta.slice(0, 3).map((e) => e.route);
  if (routes.fallbackReason) out.fallbackReason = routes.fallbackReason;
  if (routes.supplementActive) out.supplementActive = routes.supplementActive;
  return out;
}

/**
 * Compact duration formatter for 2/3-column route alternative pills ONLY
 * (e.g. "3h 12m", "2h", "44 min" — prevents horizontal overflow on 360px screens).
 */
export function formatCompactRoutePillDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '';
  const mins = Math.max(1, Math.round(n / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return m + ' min';
  if (m === 0) return h + 'h';
  return h + 'h ' + String(m).padStart(2, '0') + 'm';
}
