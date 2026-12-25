// ViaPeak — Core Tools: mjerenje, azimut, visina i klik-dispečer karte (Nivo 4)
import { coreState, dist, bearing, brg, fmtD, fmtLL } from './state.js';
import { dot, label, sheet } from './map-init.js';
import { clearRadius } from './radius.js';
import { addMeasurePoint, closeMeasureTool } from './measure-tool.js';
import { handleRadiusMapTap, closeRadiusTool } from './radius-tool.js';
import { closeRoutePlanTool, handleRoutePlanMapClick, isRoutePlanToolActive } from './route-plan-tool.js';

export function setMode(m, force = false) {
  coreState.mode = (!force && coreState.mode === m) ? null : m;
  resetTools();
  if (coreState.mode === 'route' && coreState.mapRot) setMapRot(false);
  if (typeof syncWakeLock === 'function') syncWakeLock();
  coreState.info.textContent = coreState.mode ? ({
    measure: 'Označi tačke za mjerenje putanje.',
    bearing: coreState.me ? 'GPS → Tačka: označi cilj B (dodir ili nišan + OK).' : 'Označi tačku A (dodir ili nišan + OK).',
    radius: 'Dodirni kartu za promjenu radijusa (ili krstić + OK).',
    elev: 'Dodirni tačku na karti za Info tačke.',
    route: 'Planiraj rutu: označi A, pa B (' + HikeMath.getRouteProfile(rtProfVal).label + ').'
  })[coreState.mode] : 'Alat isključen.';
}

export function resetTools(opts = null) {
  if (typeof gClosePointInfo === 'function') gClosePointInfo();
  if (typeof gCloseBearingCard === 'function') gCloseBearingCard();
  if (typeof gCloseMarkerTool === 'function') gCloseMarkerTool();
  closeMeasureTool();
  closeRadiusTool();
  closeRoutePlanTool();
  const keepNavRz = Boolean(opts && opts.keepNavReturnZone && coreState.returnZoneApi && typeof coreState.returnZoneApi.isNavOverlay === 'function' && coreState.returnZoneApi.isNavOverlay());
  if (coreState.returnZoneApi && !keepNavRz) coreState.returnZoneApi.close();
  if (typeof gVpMovedSincePick !== 'undefined') gVpMovedSincePick = false;
  coreState.tools.clearLayers();
  if (typeof clearRadius === 'function') clearRadius(true);
  if (typeof gAbortRouteRequest === 'function') gAbortRouteRequest();
  rPts = []; rSegs = []; coreState.rCenter = coreState.bStart = null;
  routeDestName = ''; routeViaMode = false;
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  coreState.prof.style.display = 'none';
  coreState.token++;
}

export function clearDrawings() {
  resetTools();
  coreState.trk.clearLayers();
  curTrack = null;
  if (typeof gSnapTrk !== 'undefined') gSnapTrk = null;
  coreState.info.textContent = 'Obrisano.';
}

export function initToolsMapClick() {
  coreState.map.on('click', async e => {
    if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
    if (typeof gRouteTapBlockUntil !== 'undefined' && Date.now() < gRouteTapBlockUntil) return;
    const ipEl = typeof document !== 'undefined' ? document.getElementById('ip') : null;
    if (ipEl && ipEl.classList.contains('vp-host') && ipEl.classList.contains('vp-expanded')) {
      const rtHeadBtn = ipEl.querySelector('[data-vp-tool="route-to"][data-vp-state="deep"] button.vp-rt-head');
      if (rtHeadBtn) { rtHeadBtn.click(); return; }
      if ((typeof gHandlePointInfoBack === 'function' && gHandlePointInfoBack()) ||
          (typeof gHandleBearingBack === 'function' && gHandleBearingBack()) ||
          (typeof gHandleMeasureBack === 'function' && gHandleMeasureBack()) ||
          (typeof gHandleRadiusBack === 'function' && gHandleRadiusBack()) ||
          (typeof gHandleMarkerBack === 'function' && gHandleMarkerBack(true)) ||
          (typeof gHandleRoutePlanBack === 'function' && gHandleRoutePlanBack(true)) ||
          (coreState.returnZoneApi && typeof coreState.returnZoneApi.handleBack === 'function' && coreState.returnZoneApi.handleBack()) ||
          (coreState.activeNavApi && typeof coreState.activeNavApi.handleBack === 'function' && coreState.activeNavApi.handleBack(true))) {
        if (typeof gUpdateCross === 'function') gUpdateCross();
        if (typeof gTickHud === 'function') gTickHud();
        return;
      }
    }
    if (typeof gIsMarkerRelocating === 'function' && gIsMarkerRelocating()) return;
    const p = e.latlng;
    if (coreState.returnZoneApi && coreState.returnZoneApi.isPickingBase()) { coreState.returnZoneApi.confirmBaseAt(p); return; }
    if (pickCb) { const f = pickCb; pickCb = null; coreState.info.innerHTML = ''; f(p); gUpdateCross(); gTickHud(); return; }
    sheet();
    if (calOn) { if (!calSunSt) calAlignTo(p); return; }
    if (coreState.mode === 'measure') { measureAdd(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
    else if (coreState.mode === 'bearing') { await bearingTo(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
    else if (coreState.mode === 'radius') { radiusClick(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
    else if (coreState.mode === 'elev') { await elevAt(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
    else if (coreState.mode === 'routeplan') { handleRoutePlanMapClick(e); }
    else if (coreState.mode === 'route') {
      if (rPts.length > 0 && e.containerPoint) {
        const screenPts = rPts.map(pt => coreState.map.latLngToContainerPoint(L.latLng(pt.lat, pt.lng)));
        const hitIdx = HikeMath.findNearestPointIdx(e.containerPoint, screenPts, 28);
        if (hitIdx >= 0) {
          if (typeof gBeep === 'function') gBeep(true);
          routePtDelAsk(hitIdx);
          return;
        }
      }
      let targetPt = p;
      if (MK.length > 0 && e.containerPoint) {
        const freeMks = MK.filter(m => !rPts.some(rp => dist(rp, m) < 15));
        if (freeMks.length > 0) {
          const mkPts = freeMks.map(m => coreState.map.latLngToContainerPoint(L.latLng(m.lat, m.lng)));
          const hitMk = HikeMath.findNearestPointIdx(e.containerPoint, mkPts, 26);
          if (hitMk >= 0) {
            targetPt = L.latLng(freeMks[hitMk].lat, freeMks[hitMk].lng);
            if (typeof gBeep === 'function') gBeep(true);
          }
        }
      }
      if (routeViaMode) await routeInsertVia(targetPt);
      else await routeAdd(targetPt);
    } else if (!coreState.mode && !(typeof gIsRadiusToolActive === 'function' && gIsRadiusToolActive()) && !(typeof gIsMeasureToolActive === 'function' && gIsMeasureToolActive()) && !isRoutePlanToolActive() && !(coreState.returnZoneApi && coreState.returnZoneApi.isActive()) && MK.length > 0 && e.containerPoint) {
      const hit = typeof gQueryMarkerAtPoint === 'function' ? gQueryMarkerAtPoint(e.containerPoint, MK) : null;
      if (hit) {
        if (typeof gBeep === 'function') gBeep(true);
        markInfo(hit.id);
      }
    }
  });
}

export function measureAdd(p) {
  if (typeof gVpMovedSincePick !== 'undefined') gVpMovedSincePick = false;
  return addMeasurePoint(p);
}

export function radiusClick(p) {
  if (typeof gVpMovedSincePick !== 'undefined') gVpMovedSincePick = false;
  return handleRadiusMapTap(p);
}

export async function bearingTo(p) {
  if (typeof gVpMovedSincePick !== 'undefined') gVpMovedSincePick = false;
  if (typeof gPickBearingPoint === 'function') {
    return gPickBearingPoint(p);
  }
  if (!coreState.bStart) {
    coreState.bStart = p; coreState.tools.clearLayers(); dot(p, '#2e7d32'); label(p, 'A'); coreState.info.innerHTML = ''; return null;
  }
  const from = coreState.bStart;
  coreState.tools.clearLayers(); dot(from, '#2e7d32'); dot(p, '#d96b1f');
  L.polyline([from, p], { color: '#d96b1f', weight: 3.5, dashArray: '8 6' }).addTo(coreState.tools);
  const d = dist(from, p), b = bearing(from, p);
  label(L.latLng((from.lat + p.lat) / 2, (from.lng + p.lng) / 2), 'Azimut ' + brg(b) + ' · ' + fmtD(d));
  coreState.info.innerHTML = ''; coreState.prof.style.display = 'none';
  return null;
}

export async function startTrailRouteAB(a, b, destName = '') {
  if (!a || !b || typeof L === 'undefined' || typeof routeAdd !== 'function') return;
  const pf = typeof HikeMath !== 'undefined' && typeof HikeMath.resolveDefaultRouteProfile === 'function'
    ? HikeMath.resolveDefaultRouteProfile(a, b, 25000) : 'trail';
  if (typeof setRouteProfile === 'function') setRouteProfile(pf, false);
  else if (typeof rtProfVal !== 'undefined') {
    rtProfVal = pf;
    try { localStorage.setItem('hike_rtProf', pf); } catch (e) {}
  }
  coreState.locLock = false;
  setMode('route', true);
  if (destName) routeDestName = destName;
  await routeAdd(L.latLng(a.lat, a.lng));
  await routeAdd(L.latLng(b.lat, b.lng));
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export async function elevAt(p) {
  if (typeof gVpMovedSincePick !== 'undefined') gVpMovedSincePick = false;
  if (typeof gOpenPointInfo === 'function') {
    return gOpenPointInfo(p);
  }
  coreState.tools.clearLayers(); dot(p);
  coreState.info.innerHTML = '<b>' + fmtLL(p) + '</b><br><i>Računam visinu…</i>';
  const my = ++coreState.token;
  const q = typeof queryElevationOfflineFirst === 'function' ? await queryElevationOfflineFirst(p.lat, p.lng) : null;
  if (my !== coreState.token) return null;
  const elevM = q && Number.isFinite(q.elevM) ? q.elevM : null;
  coreState.info.innerHTML = '<b>' + fmtLL(p) + '</b><br>' + (elevM != null ? 'Nadmorska visina: <b class="big">' + Math.round(elevM) + ' m</b>' : 'Visina nije u offline kešu.') + (coreState.me ? '<br>Od tebe: ' + fmtD(dist(coreState.me, p)) + ' · ' + brg(bearing(coreState.me, p)) : '');
  return q;
}
