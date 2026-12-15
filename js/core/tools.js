// ViaPeak — Core Tools: mjerenje, azimut, visina i klik-dispečer karte (Nivo 4)
import { coreState, dist, bearing, brg, fmtD, fmtLL, asc, stats } from './state.js';
import { dot, label, sheet } from './map-init.js';
import { safeElev, drawProfile } from './profile.js';
import { clearRadius, radiusClick } from './radius.js';

let mPts = [], mLine = null;

export function setMode(m, force = false) {
  coreState.mode = (!force && coreState.mode === m) ? null : m;
  resetTools();
  if (coreState.mode === 'route' && coreState.mapRot) setMapRot(false);
  if (typeof syncWakeLock === 'function') syncWakeLock();
  coreState.info.textContent = coreState.mode ? ({
    measure: 'Označi tačke za mjerenje putanje.',
    bearing: coreState.me ? 'GPS → Tačka: označi cilj B (dodir ili nišan + OK).' : 'Označi tačku A (dodir ili nišan + OK).',
    radius: 'Označi centar, pa drugu tačku.',
    elev: 'Dodirni tačku na karti za Info tačke.',
    route: 'Planiraj rutu: označi A, pa B (' + HikeMath.getRouteProfile(rtProfVal).label + ').'
  })[coreState.mode] : 'Alat isključen.';
}

export function resetTools() {
  if (typeof gClosePointInfo === 'function') gClosePointInfo();
  if (typeof gCloseBearingCard === 'function') gCloseBearingCard();
  if (typeof gVpMovedSincePick !== 'undefined') gVpMovedSincePick = false;
  coreState.tools.clearLayers();
  if (typeof clearRadius === 'function') clearRadius(true);
  rPts = []; rSegs = []; mPts = []; mLine = coreState.rCenter = coreState.bStart = null;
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
      if ((typeof gHandlePointInfoBack === 'function' && gHandlePointInfoBack()) ||
          (typeof gHandleBearingBack === 'function' && gHandleBearingBack())) {
        if (typeof gUpdateCross === 'function') gUpdateCross();
        if (typeof gTickHud === 'function') gTickHud();
        return;
      }
    }
    const p = e.latlng;
    if (pickCb) { const f = pickCb; pickCb = null; coreState.info.innerHTML = ''; f(p); gUpdateCross(); gTickHud(); return; }
    sheet();
    if (calOn) { if (!calSunSt) calAlignTo(p); return; }
    if (coreState.mode === 'measure') { measureAdd(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
    else if (coreState.mode === 'bearing') { await bearingTo(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
    else if (coreState.mode === 'radius') { radiusClick(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
    else if (coreState.mode === 'elev') { await elevAt(p); if (typeof gUpdateCross === 'function') gUpdateCross(); if (typeof gTickHud === 'function') gTickHud(); }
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
    } else if (!coreState.mode && MK.length > 0 && e.containerPoint) {
      const mkPts = MK.map(m => coreState.map.latLngToContainerPoint(L.latLng(m.lat, m.lng)));
      const hitMk = HikeMath.findNearestPointIdx(e.containerPoint, mkPts, 26);
      if (hitMk >= 0) {
        if (typeof gBeep === 'function') gBeep(true);
        markInfo(MK[hitMk].id);
      }
    }
  });
}

export function measureAdd(p) {
  mPts.push(p); dot(p);
  if (mLine) mLine.setLatLngs(mPts);
  else mLine = L.polyline(mPts, { color: '#e8710a', weight: 4 }).addTo(coreState.tools);
  const total = stats(mPts).d;
  let html = '<b class="big">Ukupno: ' + fmtD(total) + '</b>';
  if (mPts.length < 2) { coreState.info.innerHTML = html + '<br>Dodaj još tačaka.'; return; }
  const a = mPts[mPts.length - 2], d = dist(a, p), b = bearing(a, p);
  label(L.latLng((a.lat + p.lat) / 2, (a.lng + p.lng) / 2), fmtD(d) + ' · ' + brg(b));
  html += '<br>Zadnji dio: ' + fmtD(d) + ' · bearing <b>' + brg(b) + '</b><br>Start→kraj: ' + fmtD(dist(mPts[0], p)) + ' · ' + brg(bearing(mPts[0], p));
  coreState.info.innerHTML = html + '<br><i>Računam visine…</i>';
  profile(total, html);
}

async function profile(total, html) {
  const my = ++coreState.token, n = Math.min(100, Math.max(2, Math.ceil(total / 50) + 1)), step = total / (n - 1), S = [];
  let seg = 0, s0 = 0, sl = dist(mPts[0], mPts[1]);
  for (let i = 0; i < n; i++) {
    const t = i * step;
    while (seg < mPts.length - 2 && t > s0 + sl) { s0 += sl; seg++; sl = dist(mPts[seg], mPts[seg + 1]); }
    const f = sl ? Math.min(1, (t - s0) / sl) : 0, a = mPts[seg], b = mPts[seg + 1];
    S.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f });
  }
  const el = await safeElev(S);
  if (my !== coreState.token) return;
  if (!el) { coreState.info.innerHTML = html + '<br>Visine nedostupne (treba internet).'; return; }
  const [up, dn] = asc(el), profM = HikeMath.computeElevationProfile(el);
  coreState.info.innerHTML = html + '<br>Uspon: <b>+' + Math.round(up) + ' m</b> · Spust: <b>−' + Math.round(dn) + ' m</b>' + (profM ? '<br>Min/Max: ' + Math.round(profM.min) + ' / ' + Math.round(profM.max) + ' m' : '');
  drawProfile(el, total);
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

export async function startTrailRouteAB(a, b) {
  if (!a || !b || typeof L === 'undefined' || typeof routeAdd !== 'function') return;
  if (typeof setRouteProfile === 'function') setRouteProfile('trail', false);
  else if (typeof rtProfVal !== 'undefined') {
    rtProfVal = 'trail';
    try { localStorage.setItem('hike_rtProf', 'trail'); } catch (e) {}
  }
  coreState.locLock = false;
  setMode('route', true);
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
