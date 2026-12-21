// ViaPeak — Pure 3-layer hybrid trail segment assembler (Cases A / B / C)
import { haversineApproxM } from './geo.js';

function normHybridPt(p) {
  const lat = Number(p.lat);
  const lng = Number(p.lng !== undefined ? p.lng : p.lon);
  const eleRaw = p.eleM !== undefined ? p.eleM : (p.ele !== undefined ? p.ele : p.alt);
  const eleM = eleRaw != null && Number.isFinite(Number(eleRaw)) ? Number(eleRaw) : null;
  return { lat, lng, eleM };
}

function polylineDistM(pts) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += haversineApproxM(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
  return d;
}

/**
 * 3-layer hybrid trail segment assembler (Cases A / B / C):
 * - Case A: gap <= 35m (non-marker) or <= 20m (v157 marker) -> quiet snap to trail, no mini-tail.
 * - Case B: 35m < gap <= 1000m (or marker with 20m < gap <= 1000m) -> keep exact pin/marker coord
 *   and connect via dashed off-trail approach while main trail stays solid.
 * - Case C: trail < 15m, gap > 1000m, or gapStart + gapEnd >= dist(A, B) -> clean direct dashed line.
 */
export function assembleHybridTrailSegment(a, b, trailPts, opts = {}) {
  const ptA = normHybridPt(a);
  const ptB = normHybridPt(b);
  const directDistM = haversineApproxM(ptA.lat, ptA.lng, ptB.lat, ptB.lng);
  const directRes = (gapStartM, gapEndM) => {
    const pts = [ptA, ptB];
    return {
      mode: 'trail', fallback: true, fallbackReason: 'no_route', pending: false, pts, coords: pts,
      parts: [{ mode: 'offtrail', pts: [ptA, ptB], isApproach: false }],
      distM: directDistM, hasApproach: false,
      gapStartM: Math.round(gapStartM || 0), gapEndM: Math.round(gapEndM || 0)
    };
  };

  const cleanTrail = Array.isArray(trailPts)
    ? trailPts.filter((p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng !== undefined ? p.lng : p.lon))).map(normHybridPt)
    : [];
  if (cleanTrail.length < 2) return directRes(0, 0);

  const trailStart = cleanTrail[0];
  const trailEnd = cleanTrail[cleanTrail.length - 1];
  const gapStartM = haversineApproxM(ptA.lat, ptA.lng, trailStart.lat, trailStart.lng);
  const gapEndM = haversineApproxM(ptB.lat, ptB.lng, trailEnd.lat, trailEnd.lng);
  const trailLenM = polylineDistM(cleanTrail);
  const maxSnapM = Number.isFinite(Number(opts.maxSnapRadiusM)) && opts.maxSnapRadiusM > 0 ? Number(opts.maxSnapRadiusM) : 1000;

  if (trailLenM < 15 || gapStartM > maxSnapM || gapEndM > maxSnapM || (directDistM > 0 && gapStartM + gapEndM >= directDistM)) {
    return directRes(gapStartM, gapEndM);
  }

  const aIsMarker = opts.aIsMarker != null ? Boolean(opts.aIsMarker) : Boolean(a && a.markerId);
  const bIsMarker = opts.bIsMarker != null ? Boolean(opts.bIsMarker) : Boolean(b && b.markerId);
  const hasStartApproach = gapStartM > (aIsMarker ? 20 : 35);
  const hasEndApproach = gapEndM > (bIsMarker ? 20 : 35);

  const parts = [];
  const pts = [];
  if (hasStartApproach) {
    parts.push({ mode: 'offtrail', pts: [ptA, { ...trailStart }], isApproach: true });
    pts.push(ptA);
  }
  parts.push({ mode: 'trail', pts: cleanTrail, isApproach: false });
  for (let i = 0; i < cleanTrail.length; i++) pts.push(cleanTrail[i]);
  if (hasEndApproach) {
    parts.push({ mode: 'offtrail', pts: [{ ...trailEnd }, ptB], isApproach: true });
    pts.push(ptB);
  }

  const distM = (hasStartApproach ? gapStartM : 0) + trailLenM + (hasEndApproach ? gapEndM : 0);
  return {
    mode: 'trail', fallback: false, pending: false, pts, coords: pts, parts, distM,
    hasApproach: hasStartApproach || hasEndApproach,
    gapStartM: Math.round(gapStartM), gapEndM: Math.round(gapEndM)
  };
}
