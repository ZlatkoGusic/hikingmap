// ViaPeak — Tactical Hybrid Route Planner Segment Router (Hedged Race, LRU Cache, AbortSignal, Offline DEM & GPX)
import { queryElevationsBatch } from './dem-query.js';
import { t, getLang } from './i18n.js';

const HARD_TIMEOUT_MS = 6500;
const HEDGE_DELAY_MS = 1500;
const SEG_CACHE_MAX = 120;
const segLruCache = new Map();

function calcDirectDistM(a, b) {
  const hm = globalThis.HikeMath;
  if (hm && typeof hm.haversineApproxM === 'function') return hm.haversineApproxM(a.lat, a.lng, b.lat, b.lng);
  return 0;
}

function buildFallbackSegment(a, b, mode, fallback, fallbackReason = null) {
  const pts = [
    { lat: a.lat, lng: a.lng, eleM: a.eleM != null ? a.eleM : null },
    { lat: b.lat, lng: b.lng, eleM: b.eleM != null ? b.eleM : null }
  ];
  return {
    mode: mode === 'offtrail' ? 'offtrail' : 'trail',
    pts,
    coords: pts,
    distM: calcDirectDistM(a, b),
    fallback: Boolean(fallback),
    fallbackReason: fallback ? (fallbackReason || 'no_route') : null,
    pending: false
  };
}

function cacheGet(key) {
  if (!key || !segLruCache.has(key)) return null;
  const val = segLruCache.get(key);
  segLruCache.delete(key);
  segLruCache.set(key, val);
  return val;
}

function cacheSet(key, alts) {
  if (!key || !Array.isArray(alts) || !alts.length) return;
  if (segLruCache.has(key)) segLruCache.delete(key);
  else if (segLruCache.size >= SEG_CACHE_MAX) {
    const oldest = segLruCache.keys().next().value;
    if (oldest !== undefined) segLruCache.delete(oldest);
  }
  segLruCache.set(key, alts);
}

export function clearRoutePlanCache() {
  segLruCache.clear();
}

function collectPriorSegmentCoords(priorSegments) {
  const out = [];
  if (!Array.isArray(priorSegments)) return out;
  for (let i = 0; i < priorSegments.length; i++) {
    const pts = priorSegments[i] && Array.isArray(priorSegments[i].pts) ? priorSegments[i].pts : [];
    for (let k = 0; k < pts.length; k++) {
      if (pts[k] && Number.isFinite(pts[k].lat) && Number.isFinite(pts[k].lng)) out.push(pts[k]);
    }
  }
  return out;
}

function assembleFromValidAlts(a, b, validAlts, wantAlts, priorCoords, isClosingLoop) {
  const hm = globalThis.HikeMath;
  let picked = { alt: validAlts[0], index: 0, overlapPct: 0 };
  if (wantAlts && hm && typeof hm.pickLeastOverlapRouteAlt === 'function') {
    picked = hm.pickLeastOverlapRouteAlt(validAlts, priorCoords) || picked;
  }
  const seg = picked.alt;
  const rawPts = seg.pts.map((p) => ({
    lat: Number(p.lat),
    lng: Number(p.lng !== undefined ? p.lng : p.lon),
    eleM: p.alt != null && Number.isFinite(Number(p.alt)) ? Number(p.alt) : (p.eleM != null && Number.isFinite(Number(p.eleM)) ? Number(p.eleM) : null)
  }));
  const assembled = hm && typeof hm.assembleHybridTrailSegment === 'function'
    ? hm.assembleHybridTrailSegment(a, b, rawPts, { aIsMarker: Boolean(a.markerId), bIsMarker: Boolean(b.markerId), maxSnapRadiusM: 1000 })
    : { mode: 'trail', pts: rawPts, coords: rawPts, distM: Number.isFinite(Number(seg.d)) && seg.d > 0 ? Number(seg.d) : calcDirectDistM(a, b), fallback: false, fallbackReason: null, pending: false };
  return {
    ...assembled,
    fallbackReason: assembled.fallback ? (assembled.fallbackReason || 'no_route') : null,
    isClosingLoop,
    pickedAltIdx: picked.index,
    loopOverlapPct: picked.overlapPct,
    loopSameWay: Boolean(!assembled.fallback && wantAlts && (validAlts.length <= 1 || picked.overlapPct > 75))
  };
}

export async function computeHybridRouteSegment(a, b, mode, opts = {}) {
  const segMode = mode === 'offtrail' ? 'offtrail' : 'trail';
  if (!a || !b) return { aborted: true };
  if (segMode === 'offtrail') return buildFallbackSegment(a, b, 'offtrail', false, null);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return buildFallbackSegment(a, b, 'trail', true, 'offline');
  if (typeof globalThis.routeSegAlts !== 'function') return buildFallbackSegment(a, b, 'trail', true, 'no_route');

  const isClosingLoop = Boolean(opts.isClosingLoop);
  const priorCoords = isClosingLoop ? collectPriorSegmentCoords(opts.priorSegments) : [];
  const wantAlts = Boolean(isClosingLoop && priorCoords.length >= 2);
  const hm = globalThis.HikeMath;
  const cacheKey = hm && typeof hm.buildRouteSegmentCacheKey === 'function'
    ? hm.buildRouteSegmentCacheKey(a, b, 'trail', wantAlts)
    : '';

  if (!opts.bypassCache) {
    const cachedAlts = cacheGet(cacheKey);
    if (cachedAlts) {
      const assembled = assembleFromValidAlts(a, b, cachedAlts, wantAlts, priorCoords, isClosingLoop);
      if (!assembled.fallback) return { ...assembled, fromCache: true };
    }
  }

  const hardTimeoutMs = Math.min(HARD_TIMEOUT_MS, Math.max(500, Number(opts.timeoutMs) || HARD_TIMEOUT_MS));
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const extSignal = opts.signal || null;
  const onExtAbort = () => { if (ctrl) { try { ctrl.abort(); } catch (e) {} } };
  if (extSignal) {
    if (extSignal.aborted) return { aborted: true };
    extSignal.addEventListener('abort', onExtAbort, { once: true });
  }
  if (ctrl && opts.activeCtrls) opts.activeCtrls.add(ctrl);

  let timer = null;
  const raceTimeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      if (ctrl) { try { ctrl.abort(); } catch (e) {} }
      resolve('timeout');
    }, hardTimeoutMs);
  });

  try {
    const req = globalThis.routeSegAlts(
      { lat: a.lat, lng: a.lng },
      { lat: b.lat, lng: b.lng },
      'trail',
      wantAlts,
      null,
      {
        signal: ctrl ? ctrl.signal : null,
        wantAlts,
        snapRadiusM: 1000,
        maxSnapRadiusM: 1000,
        hedged: true,
        hedgeDelayMs: HEDGE_DELAY_MS,
        hardTimeoutMs
      }
    ).catch((err) => ({ __err: err }));

    const res = await Promise.race([req, raceTimeout]);
    if (typeof opts.isStale === 'function' && opts.isStale()) return { aborted: true };
    if (extSignal && extSignal.aborted) return { aborted: true };
    if (res === 'timeout') return buildFallbackSegment(a, b, 'trail', true, 'busy');
    if (res && res.__err) return buildFallbackSegment(a, b, 'trail', true, 'busy');

    const resReason = (res && res.fallbackReason) || (Array.isArray(res) && res[0] && res[0].fallbackReason) || null;
    if (resReason === 'aborted') return { aborted: true };

    const validAlts = Array.isArray(res)
      ? res.filter((s) => s && !s.direct && Array.isArray(s.pts) && s.pts.length >= 2)
      : [];
    if (validAlts.length) {
      const assembled = assembleFromValidAlts(a, b, validAlts, wantAlts, priorCoords, isClosingLoop);
      if (!assembled.fallback && cacheKey) cacheSet(cacheKey, validAlts);
      return assembled;
    }
    return buildFallbackSegment(a, b, 'trail', true, resReason || 'no_route');
  } catch (e) {
    if ((typeof opts.isStale === 'function' && opts.isStale()) || (extSignal && extSignal.aborted)) return { aborted: true };
    return buildFallbackSegment(a, b, 'trail', true, 'busy');
  } finally {
    clearTimeout(timer);
    if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
    if (ctrl && opts.activeCtrls) opts.activeCtrls.delete(ctrl);
  }
}

export async function enrichRoutePlanSamplesOfflineDem(samples) {
  if (!Array.isArray(samples) || !samples.length) return [];
  try {
    const res = await queryElevationsBatch(samples.map((s) => ({ lat: s.lat, lng: s.lng })), { cacheOnly: true });
    const rows = Array.isArray(res) ? res : (res && Array.isArray(res.elevations) ? res.elevations : []);
    return samples.map((s, i) => {
      const item = rows[i];
      const raw = item && typeof item === 'object' ? item.elevM : item;
      const eleM = raw != null && Number.isFinite(Number(raw)) ? Number(raw) : (s.eleM != null ? s.eleM : null);
      return { ...s, eleM };
    });
  } catch (e) {
    return samples.map((s) => ({ ...s }));
  }
}

export function buildFinalRouteTrack(plan, analysis, projectedMarkers) {
  const hm = globalThis.HikeMath;
  if (!plan || !hm || !Array.isArray(plan.waypoints) || plan.waypoints.length < 2) return null;
  const flat = hm.flattenRoutePlanPolyline(plan);
  if (flat.pts.length < 2) return null;
  const samples = analysis && analysis.samples ? analysis.samples : [];
  const totalD = flat.totalDistM || 1;
  const pts = flat.pts.map((p) => {
    let alt = p.eleM;
    if (alt == null && samples.length >= 2) {
      const sp = hm.findRouteSampleAtRatio(analysis, p.distM / totalD, plan.paceId);
      if (sp && sp.eleM != null) alt = sp.eleM;
    }
    return { lat: p.lat, lng: p.lng, alt: alt != null ? Math.round(alt) : null };
  });
  const rawName = hm.buildRoutePlanAutoName(plan.waypoints, projectedMarkers, analysis || { totalDistM: flat.totalDistM });
  let name = rawName;
  if (rawName === 'Planirana ruta') name = t('plan.autoRouteDefault');
  else if (/^Ruta\s+([\d.]+)\s*km$/.test(rawName)) name = t('plan.autoRouteKm', { km: rawName.match(/^Ruta\s+([\d.]+)\s*km$/)[1] });
  const hasOfftrail = plan.segments.some((s) => s.mode === 'offtrail' || s.fallback || s.hasApproach);
  const now = Date.now();
  return {
    id: 'trk' + now, syncType: 'route', name, pts, turns: [], date: now, updatedAt: now, prof: 'trail',
    estMs: analysis ? analysis.etaMs : null, hybrid: hasOfftrail, noReroute: hasOfftrail,
    waypoints: plan.waypoints.map((w) => ({ ...w })),
    segments: plan.segments.map((s) => ({ mode: s.mode, distM: s.distM, fallback: !!s.fallback })),
    difficulty: analysis ? analysis.difficulty : null
  };
}

export function triggerRouteGpxDownload(track, waypoints, projectedMarkers) {
  const hm = globalThis.HikeMath;
  if (!track || !hm || typeof hm.serializePlannedRouteGpx !== 'function') return false;
  const xml = hm.serializePlannedRouteGpx({ name: track.name, waypoints, projectedMarkers, pts: track.pts, lang: getLang() });
  const blob = new Blob([xml], { type: 'application/gpx+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = track.name.replace(/[^\w\-]+/g, '_') + '.gpx';
  a.click();
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
  return true;
}
