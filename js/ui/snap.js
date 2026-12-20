// ViaPeak — Crosshair Snap Engine for Route Points, Alternatives, Markers & Tracks (Level 1, uses only ./state.js)
import {
  uiState,
  gAimActive,
  gCrossLatLng,
  gViewAtCross,
  gHaptic
} from './state.js';

export function gCheckSnap() {
  const prevRt = uiState.gSnapRtIdx, prevAlt = uiState.gSnapAltIdx, prevOpen = uiState.gSnapRouteOpen, prevMk = uiState.gSnapMk;
  if (calOn || Date.now() < uiState.gSnapCool) {
    uiState.gSnapMk = null; uiState.gSnapTrk = null; uiState.gSnapRtIdx = null; uiState.gSnapAltIdx = null; uiState.gSnapRouteOpen = false;
    if (prevRt !== null || prevAlt !== null || prevOpen) routeDraw();
    if (prevMk) drawMarks();
    return;
  }
  const c = gCrossLatLng(), cp = map.latLngToContainerPoint(c);
  if (!routeViaMode && rPts.length > 0 && (mode === 'route' || (!locLock && !gAimActive()))) {
    let bestIdx = -1, bestRD = 26;
    for (let i = 0; i < rPts.length; i++) {
      const rp = map.latLngToContainerPoint(L.latLng(rPts[i].lat, rPts[i].lng));
      const d = cp.distanceTo(rp);
      if (d < bestRD) { bestRD = d; bestIdx = i; }
    }
    if (bestIdx >= 0) {
      uiState.gSnapMk = null; uiState.gSnapTrk = null; uiState.gSnapAltIdx = null; uiState.gSnapRouteOpen = false;
      const changed = bestIdx !== prevRt || prevAlt !== null || prevOpen;
      if (bestIdx !== uiState.gSnapRtIdx) {
        uiState.gSnapRtIdx = bestIdx;
        gViewAtCross(L.latLng(rPts[bestIdx].lat, rPts[bestIdx].lng), map.getZoom(), true);
        gHaptic('tap');
      }
      if (changed) routeDraw();
      if (prevMk) drawMarks();
      return;
    }
  }
  uiState.gSnapRtIdx = null;
  if (prevRt !== null) routeDraw();
  const ipEl = $('ip');
  const dockOpen = Boolean(ipEl && (ipEl.classList.contains('open') || ipEl.style.display === 'block') && ipEl.style.display !== 'none' && (ipEl.classList.contains('route-dock') || info.querySelector('[data-vp-tool="route-to"]')));
  if (mode === 'route' && !routeViaMode && rSegs.length > 0 && !dockOpen) {
    const projPts = pts => {
      const step = Math.max(1, Math.floor(pts.length / 90)), out = [];
      for (let i = 0; i < pts.length; i += step) {
        const pt = map.latLngToContainerPoint(L.latLng(pts[i].lat, pts[i].lng));
        out.push({ x: pt.x, y: pt.y, lat: pts[i].lat, lng: pts[i].lng });
      }
      if (pts.length > 1) {
        const last = pts[pts.length - 1], pt = map.latLngToContainerPoint(L.latLng(last.lat, last.lng));
        out.push({ x: pt.x, y: pt.y, lat: last.lat, lng: last.lng });
      }
      return out;
    };
    const cands = [];
    const lastSeg = rSegs[rSegs.length - 1];
    if (rSegs.length === 1 && lastSeg && lastSeg.alts && lastSeg.alts.length > 1) {
      lastSeg.alts.forEach((al, idx) => {
        if (idx === (lastSeg.altIdx || 0)) return;
        cands.push({ kind: 'alt', altIdx: idx, points: projPts(al.pts) });
      });
    }
    const selAll = rSegs.flatMap(s => s.pts);
    if (selAll.length > 1) cands.push({ kind: 'selected', altIdx: null, points: projPts(selAll) });
    const hit = HikeMath.findBestRouteSnap({ x: cp.x, y: cp.y }, cands, 24);
    if (hit && hit.kind === 'alt') {
      uiState.gSnapMk = null; uiState.gSnapTrk = null; uiState.gSnapAltIdx = hit.altIdx; uiState.gSnapRouteOpen = false;
      if (prevAlt !== uiState.gSnapAltIdx || prevOpen) {
        gViewAtCross(L.latLng(hit.point.lat, hit.point.lng), map.getZoom(), true);
        gHaptic('tap');
        routeDraw();
      }
      return;
    }
    if (hit && hit.kind === 'selected') {
      uiState.gSnapMk = null; uiState.gSnapTrk = null; uiState.gSnapAltIdx = null; uiState.gSnapRouteOpen = true;
      if (!prevOpen || prevAlt !== null) {
        gViewAtCross(L.latLng(hit.point.lat, hit.point.lng), map.getZoom(), true);
        gHaptic('tap');
        routeDraw();
      }
      return;
    }
  }
  uiState.gSnapAltIdx = null; uiState.gSnapRouteOpen = false;
  if (prevAlt !== null || prevOpen) routeDraw();
  if (locLock || gAimActive()) { uiState.gSnapMk = null; uiState.gSnapTrk = null; if (prevMk) drawMarks(); return; }
  let best = null, bestD = 26;
  for (const m of MK) {
    const mp = map.latLngToContainerPoint(L.latLng(m.lat, m.lng));
    const d = cp.distanceTo(mp);
    if (d < bestD) { bestD = d; best = m; }
  }
  if (best) {
    uiState.gSnapTrk = null;
    if (best !== uiState.gSnapMk) {
      uiState.gSnapMk = best;
      if (!uiState.gTouchMode) gViewAtCross(L.latLng(best.lat, best.lng), map.getZoom(), true);
      gHaptic('tap');
      drawMarks();
    }
    return;
  }
  uiState.gSnapMk = null;
  if (prevMk) drawMarks();
  if (curTrack && curTrack.pts && curTrack.pts.length > 1 && trk.getLayers().length && !navT) {
    const pts = curTrack.pts, step = Math.max(1, Math.floor(pts.length / 220));
    let bestP = null, bestTD = 24;
    for (let i = 0; i < pts.length; i += step) {
      const pp = map.latLngToContainerPoint(L.latLng(pts[i].lat, pts[i].lng));
      const d = cp.distanceTo(pp);
      if (d < bestTD) { bestTD = d; bestP = pts[i]; }
    }
    if (bestP) {
      if (!uiState.gSnapTrk) { uiState.gSnapTrk = curTrack; if (!uiState.gTouchMode) gViewAtCross(L.latLng(bestP.lat, bestP.lng), map.getZoom(), true); gHaptic('tap'); }
      return;
    }
  }
  uiState.gSnapTrk = null;
}
