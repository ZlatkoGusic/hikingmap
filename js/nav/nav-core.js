// ViaPeak — Route Navigation Core Geometry, Snapping, Remaining Track Rendering & Return Pointer (Level 1)
import { navState } from './state.js';

export function navRenderAhead(rt, snap, pf) {
  if (!navState.navTrkCasing || !navState.navTrkSegs || !rt || !rt.pts || rt.pts.length < 2) return;
  const aheadLL = HikeMath.sliceRemainingRoute(rt.pts, snap);
  navState.navTrkCasing.setLatLngs(aheadLL);
  navState.navTrkSegs.clearLayers();
  if (pf === 'car' || !rt.hasAlt) {
    L.polyline(aheadLL, { color: '#00e5ff', weight: 4.5, opacity: .98, interactive: false }).addTo(navState.navTrkSegs);
    return;
  }
  const runs = HikeMath.buildSlopeColoredSegments(rt.pts, rt.cumD, snap);
  for (let i = 0; i < runs.length; i++) {
    L.polyline(runs[i].latlngs, {
      color: runs[i].color, weight: 4.8, opacity: .98, lineCap: 'round', lineJoin: 'round', interactive: false
    }).addTo(navState.navTrkSegs);
  }
}

export function prepRouteNav(t) {
  const pts = t.pts.map(p => ({ lat: p.lat, lng: p.lng, alt: p.alt != null ? +p.alt : null }));
  const n = pts.length, cumD = new Float64Array(n), remUp = new Float64Array(n), remDn = new Float64Array(n);
  for (let i = 1; i < n; i++) cumD[i] = cumD[i - 1] + dist(pts[i - 1], pts[i]);
  let up = 0, dn = 0, ref = null;
  for (let i = n - 1; i >= 0; i--) {
    const e = pts[i].alt;
    if (e != null) {
      if (ref == null) ref = e;
      else if (Math.abs(e - ref) >= 3) { e < ref ? up += ref - e : dn += e - ref; ref = e; }
    }
    remUp[i] = up; remDn[i] = dn;
  }
  const turns = HikeMath.resolveNavTurns(t.turns, pts, cumD);
  return { pts, cumD, remUp, remDn, totalD: cumD[n - 1], hasAlt: pts.some(p => p.alt != null), turns };
}

export function snapToRoute(pos, rt, hintIdx) {
  const pts = rt.pts, n = pts.length, ky = 111320, kx = Math.cos(rad(pos.lat)) * 111320;
  const scan = (i0, i1) => {
    let best = { idx: 0, t: 0, d: Infinity, pt: pts[0] };
    for (let i = i0; i < i1; i++) {
      const a = pts[i], b = pts[i + 1], dx = (b.lng - a.lng) * kx, dy = (b.lat - a.lat) * ky, l2 = dx * dx + dy * dy;
      const px = (pos.lng - a.lng) * kx, py = (pos.lat - a.lat) * ky;
      const u = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
      const qx = px - u * dx, qy = py - u * dy, d = Math.hypot(qx, qy);
      if (d < best.d) best = { idx: i, t: u, d, pt: { lat: a.lat + u * (b.lat - a.lat), lng: a.lng + u * (b.lng - a.lng) } };
    }
    return best;
  };
  let res = hintIdx != null ? scan(Math.max(0, hintIdx - 4), Math.min(n - 2, hintIdx + 35)) : null;
  if (!res || res.d > 110) {
    const endCap = (hintIdx == null || hintIdx < n * 0.55) && dist(pts[0], pts[n - 1]) < 250 ? Math.max(1, Math.floor(n * 0.85)) : n - 1;
    const full = scan(0, endCap);
    if (!res || full.d + 25 < res.d) res = full;
  }
  const segLen = res.idx < n - 1 ? rt.cumD[res.idx + 1] - rt.cumD[res.idx] : 0;
  const doneD = rt.cumD[res.idx] + res.t * segLen, remD = Math.max(0, rt.totalD - doneD);
  const aA = pts[res.idx].alt, bA = res.idx + 1 < n ? pts[res.idx + 1].alt : aA;
  const routeAlt = aA != null && bA != null ? aA + res.t * (bA - aA) : (aA != null ? aA : bA);
  const rUp = res.idx + 1 < n ? rt.remUp[res.idx] + res.t * (rt.remUp[res.idx + 1] - rt.remUp[res.idx]) : 0;
  const rDn = res.idx + 1 < n ? rt.remDn[res.idx] + res.t * (rt.remDn[res.idx + 1] - rt.remDn[res.idx]) : 0;
  let aim = pts[n - 1], targetD = doneD + 40;
  for (let i = res.idx + 1; i < n; i++) { if (rt.cumD[i] >= targetD) { aim = pts[i]; break; } }
  return { ...res, doneD, remD, routeAlt, rUp: Math.max(0, rUp), rDn: Math.max(0, rDn), aim };
}

export function updateTrailReturnArrow() {
  if (!navState.navT || !navState.navT.rt || !navState.navT.returnPtrOn || !me || !navState.navT.lastSnap || !navState.navT.lastSnap.pt) return;
  const pf = navState.navT.prof || 'trail';
  const retTgt = (pf !== 'car' && HikeMath.pickTrailReturnTarget(me, navState.navT.lastSnap)) || navState.navT.lastSnap.pt;
  const ptr = HikeMath.getTrailReturnPointer({
    navProfile: pf,
    atEnd: false,
    offDistM: navState.navT.lastSnap.d,
    redLineThresholdM: 15,
    bearingToTrailDeg: bearing(me, retTgt),
    headingDeg: navState.hdg,
    headingFresh: Date.now() - navState.hdgAt < 8000,
    prevRotDeg: navState.navT.retRot || 0
  });
  if (!ptr.active) return;
  navState.navT.retRot = ptr.rotDeg;
  const g = $('navTurnIco') && $('navTurnIco').querySelector('.retPtrArrow');
  if (g) g.setAttribute('transform', 'rotate(' + ptr.rotDeg.toFixed(1) + ')');
}
