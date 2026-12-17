// ViaPeak — Tactical Hybrid Route Planner Immutable Model, Marker Projection & GL GeoJSON (pure math, 0 DOM/window)
import { haversineApproxM } from './geo.js';

export const ROUTE_PLAN_LIMITS = {
  maxWaypoints: 40,
  closeLoopToleranceM: 25,
  markerCorridorM: 150,
  markerMinDx: 0.075
};

const MARKER_CAT_PRIORITY = {
  hazard: 8, water: 7, shelter: 6, peak: 5, camp: 4, junction: 3, view: 2, pin: 1
};

export function routePlanPinLabel(idx) {
  const n = Math.max(0, Math.floor(Number(idx) || 0));
  if (n < 26) return String.fromCharCode(65 + n);
  return String.fromCharCode(65 + Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26));
}

function normPt(pt) {
  if (!pt) return null;
  const lat = Number(pt.lat);
  const lng = Number(pt.lng !== undefined ? pt.lng : pt.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const eleRaw = pt.eleM !== undefined ? pt.eleM : (pt.ele !== undefined ? pt.ele : pt.alt);
  const eleM = eleRaw != null && Number.isFinite(Number(eleRaw)) ? Number(eleRaw) : null;
  return {
    lat: +lat.toFixed(7),
    lng: +lng.toFixed(7),
    eleM,
    label: typeof pt.label === 'string' ? pt.label.trim().slice(0, 60) : '',
    markerId: typeof pt.markerId === 'string' ? pt.markerId : null
  };
}

function makeDirectSegment(a, b, mode, pending) {
  const segMode = mode === 'offtrail' ? 'offtrail' : 'trail';
  return {
    mode: segMode,
    pts: [{ lat: a.lat, lng: a.lng, eleM: a.eleM }, { lat: b.lat, lng: b.lng, eleM: b.eleM }],
    distM: haversineApproxM(a.lat, a.lng, b.lat, b.lng),
    fallback: false,
    pending: Boolean(pending && segMode === 'trail')
  };
}

export function createRoutePlanState(opts = {}) {
  return {
    waypoints: [],
    segments: [],
    mode: opts.mode === 'offtrail' ? 'offtrail' : 'trail',
    paceId: opts.paceId === 'easy' || opts.paceId === 'fast' ? opts.paceId : 'std'
  };
}

export function addRoutePlanWaypoint(state, pt, opts = {}) {
  const base = state || createRoutePlanState();
  const wp = normPt(pt);
  if (!wp || base.waypoints.length >= ROUTE_PLAN_LIMITS.maxWaypoints) {
    return { state: base, changed: false, segIndex: -1 };
  }
  const waypoints = base.waypoints.concat([wp]);
  const segments = base.segments.slice();
  let segIndex = -1;
  if (waypoints.length >= 2) {
    const segMode = opts.mode === 'offtrail' || opts.mode === 'trail' ? opts.mode : base.mode;
    segments.push(makeDirectSegment(waypoints[waypoints.length - 2], wp, segMode, opts.pending !== false));
    segIndex = segments.length - 1;
  }
  return { state: { ...base, waypoints, segments }, changed: true, segIndex };
}

export function moveRoutePlanWaypoint(state, idx, pt) {
  if (!state || !Array.isArray(state.waypoints) || idx < 0 || idx >= state.waypoints.length) {
    return { state, changed: false, dirtySegments: [] };
  }
  const wp = normPt(pt);
  if (!wp) return { state, changed: false, dirtySegments: [] };
  const waypoints = state.waypoints.slice();
  waypoints[idx] = { ...waypoints[idx], lat: wp.lat, lng: wp.lng, eleM: wp.eleM, markerId: wp.markerId || null };
  const segments = state.segments.slice();
  const dirtySegments = [];
  if (idx > 0 && segments[idx - 1]) {
    const mode = segments[idx - 1].mode;
    segments[idx - 1] = makeDirectSegment(waypoints[idx - 1], waypoints[idx], mode, mode === 'trail');
    dirtySegments.push(idx - 1);
  }
  if (idx < segments.length && segments[idx]) {
    const mode = segments[idx].mode;
    segments[idx] = makeDirectSegment(waypoints[idx], waypoints[idx + 1], mode, mode === 'trail');
    dirtySegments.push(idx);
  }
  return { state: { ...state, waypoints, segments }, changed: true, dirtySegments };
}

export function insertRoutePlanWaypoint(state, segIdx, pt) {
  if (!state || !Array.isArray(state.segments) || segIdx < 0 || segIdx >= state.segments.length) {
    return { state, changed: false, dirtySegments: [] };
  }
  if (state.waypoints.length >= ROUTE_PLAN_LIMITS.maxWaypoints) {
    return { state, changed: false, dirtySegments: [] };
  }
  const wp = normPt(pt);
  if (!wp) return { state, changed: false, dirtySegments: [] };
  const inheritedMode = state.segments[segIdx].mode === 'offtrail' ? 'offtrail' : 'trail';
  const waypoints = state.waypoints.slice();
  waypoints.splice(segIdx + 1, 0, wp);
  const segA = makeDirectSegment(waypoints[segIdx], wp, inheritedMode, inheritedMode === 'trail');
  const segB = makeDirectSegment(wp, waypoints[segIdx + 2], inheritedMode, inheritedMode === 'trail');
  const segments = state.segments.slice();
  segments.splice(segIdx, 1, segA, segB);
  return { state: { ...state, waypoints, segments }, changed: true, insertedIdx: segIdx + 1, dirtySegments: [segIdx, segIdx + 1] };
}

export function undoRoutePlanWaypoint(state) {
  if (!state || !Array.isArray(state.waypoints) || state.waypoints.length === 0) {
    return { state, changed: false };
  }
  const waypoints = state.waypoints.slice(0, -1);
  const segments = waypoints.length >= 2 ? state.segments.slice(0, waypoints.length - 1) : [];
  return { state: { ...state, waypoints, segments }, changed: true };
}

function reverseSeg(seg) {
  const revPts = (arr) => (Array.isArray(arr) ? arr.slice().reverse().map((p) => ({ ...p })) : []);
  const pts = revPts(seg.pts);
  const parts = Array.isArray(seg.parts) ? seg.parts.slice().reverse().map((pt) => ({ ...pt, pts: revPts(pt.pts) })) : undefined;
  return parts ? { ...seg, pts, coords: pts, parts } : { ...seg, pts };
}

export function reverseRoutePlanState(state) {
  if (!state || !Array.isArray(state.waypoints) || state.waypoints.length < 2) return { state, changed: false };
  const waypoints = state.waypoints.slice().reverse();
  const segments = state.segments.slice().reverse().map(reverseSeg);
  return { state: { ...state, waypoints, segments }, changed: true };
}

export function closeOrReturnRoutePlan(state) {
  if (!state || !Array.isArray(state.waypoints) || state.waypoints.length < 2) return { state, changed: false, action: 'noop', segIndex: -1 };
  if (state.waypoints.length >= ROUTE_PLAN_LIMITS.maxWaypoints) return { state, changed: false, action: 'limit', segIndex: -1 };
  const first = state.waypoints[0], last = state.waypoints[state.waypoints.length - 1], retWp = { ...first };
  if (state.waypoints.length === 2) {
    const s0 = state.segments[0];
    const retSeg = s0 ? { ...reverseSeg(s0), pending: false } : makeDirectSegment(last, retWp, state.mode, false);
    return { state: { ...state, waypoints: state.waypoints.concat([retWp]), segments: state.segments.concat([retSeg]) }, changed: true, action: 'return', segIndex: -1 };
  }
  if (haversineApproxM(last.lat, last.lng, first.lat, first.lng) <= ROUTE_PLAN_LIMITS.closeLoopToleranceM) {
    return { state, changed: false, action: 'already-closed', segIndex: -1 };
  }
  const closeSeg = { ...makeDirectSegment(last, retWp, state.mode, state.mode === 'trail'), isClosingLoop: true };
  return { state: { ...state, waypoints: state.waypoints.concat([retWp]), segments: state.segments.concat([closeSeg]) }, changed: true, action: 'close', segIndex: state.segments.length };
}

export function setRoutePlanSegmentMode(state, mode, segIdx) {
  const base = state || createRoutePlanState();
  const nextMode = mode === 'offtrail' ? 'offtrail' : 'trail';
  if (segIdx == null || segIdx < 0 || segIdx >= base.segments.length) {
    return { state: { ...base, mode: nextMode }, changed: base.mode !== nextMode, dirtySegments: [] };
  }
  const cur = base.segments[segIdx];
  if (cur.mode === nextMode && !cur.fallback) {
    return { state: { ...base, mode: nextMode }, changed: base.mode !== nextMode, dirtySegments: [] };
  }
  const segments = base.segments.slice();
  segments[segIdx] = makeDirectSegment(base.waypoints[segIdx], base.waypoints[segIdx + 1], nextMode, nextMode === 'trail');
  return { state: { ...base, mode: nextMode, segments }, changed: true, dirtySegments: [segIdx] };
}

export function flattenRoutePlanPolyline(state) {
  const out = [];
  let totalDistM = 0, trailDistM = 0, offtrailDistM = 0;
  const segs = state && Array.isArray(state.segments) ? state.segments : [];
  for (let s = 0; s < segs.length; s++) {
    const seg = segs[s];
    if (!seg) continue;
    const subParts = Array.isArray(seg.parts) && seg.parts.length
      ? seg.parts
      : [{ mode: seg.mode === 'offtrail' || seg.fallback ? 'offtrail' : 'trail', pts: seg.pts }];
    for (let pIdx = 0; pIdx < subParts.length; pIdx++) {
      const part = subParts[pIdx];
      const pts = part && Array.isArray(part.pts) ? part.pts : [];
      const isOff = part && part.mode === 'offtrail';
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
        if (out.length > 0 && i === 0 && haversineApproxM(out[out.length - 1].lat, out[out.length - 1].lng, p.lat, p.lng) < 0.5) continue;
        if (out.length > 0) {
          const d = haversineApproxM(out[out.length - 1].lat, out[out.length - 1].lng, p.lat, p.lng);
          totalDistM += d;
          if (isOff) offtrailDistM += d; else trailDistM += d;
        }
        out.push({ lat: p.lat, lng: p.lng, eleM: p.eleM != null && Number.isFinite(Number(p.eleM)) ? Number(p.eleM) : null, distM: totalDistM, segIdx: s, mode: isOff ? 'offtrail' : 'trail' });
      }
    }
  }
  return { pts: out, totalDistM, trailDistM, offtrailDistM };
}

export function projectMarkersOntoRoute(routePts, markers, opts = {}) {
  if (!Array.isArray(routePts) || routePts.length < 2 || !Array.isArray(markers) || !markers.length) return [];
  const totalDistM = Number(routePts[routePts.length - 1].distM) || 0;
  if (totalDistM <= 0) return [];
  const maxDistM = Number.isFinite(opts.maxDistM) ? opts.maxDistM : ROUTE_PLAN_LIMITS.markerCorridorM;
  const minDx = Number.isFinite(opts.minDx) ? opts.minDx : ROUTE_PLAN_LIMITS.markerMinDx;
  const rawHits = [];

  for (let m = 0; m < markers.length; m++) {
    const mk = markers[m];
    if (!mk) continue;
    const mLat = Number(mk.lat);
    const mLng = Number(mk.lng !== undefined ? mk.lng : mk.lon);
    if (!Number.isFinite(mLat) || !Number.isFinite(mLng)) continue;
    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * Math.max(0.15, Math.cos((mLat * Math.PI) / 180));
    let bestD = Infinity;
    let bestRouteD = 0;

    for (let i = 0; i < routePts.length - 1; i++) {
      const a = routePts[i], b = routePts[i + 1];
      const ax = (a.lng - mLng) * mPerDegLng, ay = (a.lat - mLat) * mPerDegLat;
      const dx = (b.lng - mLng) * mPerDegLng - ax, dy = (b.lat - mLat) * mPerDegLat - ay;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
      const dM = Math.hypot(ax + t * dx, ay + t * dy);
      if (dM < bestD) { bestD = dM; bestRouteD = a.distM + t * (b.distM - a.distM); }
    }
    if (bestD <= maxDistM) {
      const cat = typeof mk.cat === 'string' ? mk.cat : (typeof mk.category === 'string' ? mk.category : 'pin');
      const eleRaw = mk.eleM !== undefined ? mk.eleM : mk.ele;
      rawHits.push({
        id: mk.id || ('mk-' + m),
        name: typeof mk.name === 'string' ? mk.name : '',
        category: cat,
        color: typeof mk.color === 'string' ? mk.color : 'amber',
        priority: MARKER_CAT_PRIORITY[cat] || 1,
        distFromRouteM: Math.round(bestD),
        routeDistM: bestRouteD,
        xRatio: Math.max(0, Math.min(1, bestRouteD / totalDistM)),
        eleM: eleRaw != null && Number.isFinite(Number(eleRaw)) ? Number(eleRaw) : null,
        lat: mLat,
        lng: mLng
      });
    }
  }

  rawHits.sort((a, b) => (b.priority - a.priority) || (a.distFromRouteM - b.distFromRouteM) || (a.xRatio - b.xRatio));
  const accepted = [];
  for (let i = 0; i < rawHits.length; i++) {
    if (!accepted.some((ex) => Math.abs(ex.xRatio - rawHits[i].xRatio) < minDx)) accepted.push(rawHits[i]);
  }
  accepted.sort((a, b) => a.xRatio - b.xRatio);
  return accepted;
}

export function buildRoutePlanGeoJson(state, opts = {}) {
  const lineFeatures = [], pinFeatures = [], scrubFeatures = [];
  const segs = state && Array.isArray(state.segments) ? state.segments : [];
  const wps = state && Array.isArray(state.waypoints) ? state.waypoints : [];

  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (!seg) continue;
    const subParts = Array.isArray(seg.parts) && seg.parts.length
      ? seg.parts
      : [{ mode: seg.mode === 'offtrail' || seg.fallback ? 'offtrail' : 'trail', pts: seg.pts, isApproach: false }];
    for (let pIdx = 0; pIdx < subParts.length; pIdx++) {
      const part = subParts[pIdx];
      if (!part || !Array.isArray(part.pts) || part.pts.length < 2) continue;
      const coords = [];
      for (let k = 0; k < part.pts.length; k++) {
        const p = part.pts[k];
        if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) coords.push([p.lng, p.lat]);
      }
      if (coords.length < 2) continue;
      const isOff = part.mode === 'offtrail';
      lineFeatures.push({
        type: 'Feature',
        properties: { segIdx: i, mode: isOff ? 'offtrail' : 'trail', dashed: isOff ? 1 : 0, pending: seg.pending ? 1 : 0, isApproach: part.isApproach ? 1 : 0 },
        geometry: { type: 'LineString', coordinates: coords }
      });
    }
  }

  for (let i = 0; i < wps.length; i++) {
    const wp = wps[i];
    if (!wp || !Number.isFinite(wp.lat) || !Number.isFinite(wp.lng)) continue;
    pinFeatures.push({
      type: 'Feature',
      properties: { idx: i, label: routePlanPinLabel(i), kind: i === 0 ? 'start' : (i === wps.length - 1 ? 'end' : 'via'), active: opts.dragIdx === i ? 1 : 0 },
      geometry: { type: 'Point', coordinates: [wp.lng, wp.lat] }
    });
  }

  const sp = opts && opts.scrubPt;
  if (sp && Number.isFinite(sp.lat) && Number.isFinite(sp.lng)) {
    scrubFeatures.push({ type: 'Feature', properties: { band: sp.slopeBand || 'flat' }, geometry: { type: 'Point', coordinates: [sp.lng, sp.lat] } });
  }

  return {
    lines: { type: 'FeatureCollection', features: lineFeatures },
    pins: { type: 'FeatureCollection', features: pinFeatures },
    scrub: { type: 'FeatureCollection', features: scrubFeatures }
  };
}

export function buildRoutePlanAutoName(waypoints, projectedMarkers, stats) {
  const wps = Array.isArray(waypoints) ? waypoints : [];
  const firstLbl = wps[0] && wps[0].label ? wps[0].label.trim() : '';
  const lastLbl = wps.length > 1 && wps[wps.length - 1] && wps[wps.length - 1].label ? wps[wps.length - 1].label.trim() : '';
  if (firstLbl && lastLbl && firstLbl !== lastLbl) return firstLbl + ' → ' + lastLbl;
  if (firstLbl && lastLbl && firstLbl === lastLbl) return firstLbl + ' (krug)';
  const mks = Array.isArray(projectedMarkers) ? projectedMarkers.filter((m) => m && m.name) : [];
  const distKm = stats && Number.isFinite(stats.totalDistM) ? (stats.totalDistM / 1000).toFixed(1) : null;
  if (mks.length) {
    const top = mks.slice().sort((a, b) => (b.priority || 0) - (a.priority || 0))[0];
    return top.name + (distKm ? ' · ' + distKm + ' km' : '');
  }
  if (firstLbl || lastLbl) return (firstLbl || lastLbl) + (distKm ? ' · ' + distKm + ' km' : '');
  if (distKm && Number(distKm) > 0) {
    const gain = stats && Number.isFinite(stats.gainM) && stats.gainM > 0 ? ' · +' + Math.round(stats.gainM) + ' m' : '';
    return 'Ruta ' + distKm + ' km' + gain;
  }
  return 'Planirana ruta';
}
