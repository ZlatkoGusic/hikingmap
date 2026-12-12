// ViaPeak — Core: IndexedDB, Map, Offline Vector MVT Engine, Geo, GPS & Tools
import {
  coreState,
  LAY,
  CARD,
  initCorePersistedState,
  $,
  esc,
  rad,
  deg,
  dist,
  bearing,
  brg,
  fmtD,
  fmtLL,
  fmtT,
  asc,
  stats,
  setRotOrig,
  markAutoZoom,
  toggleAutoZoom
} from './core/state.js';
import { gIco } from './core/icons.js';
import { initCoreDb, idb, dbGet, dbSet, dbDel } from './core/idb.js';
import { gVecDecodedCache, gMvtTrackPut, gMvtTrackDelete, gMvtMatchCached } from './core/mvt-cache.js';
import { initCoreMap, dot, label, sheet } from './core/map-init.js';
import { safeElev, drawProfile } from './core/profile.js';
import { gHideTravelPlace, gResetTravelPlace, gPositionPlaceSign } from './core/travel-place.js';
import { bindGpsHandlers, initGpsAutoZoomListeners, centerOnMe, maybeRestartWatch, startWatch, locGo } from './core/gps.js';
import { updateProtractorHeading } from './core/protractor.js';
import {
  initRadiusListeners,
  isRadiusPanelOpen,
  closeRadiusPanel,
  renderRadiusInfoCard,
  updateRadiusCenter,
  setRadiusSize,
  stepRadiusSize,
  confirmRadiusPanel,
  applyRadiusInput,
  toggleRadiusFollow,
  clearRadius,
  radiusClick,
  drawRadius
} from './core/radius.js';

initCorePersistedState();

// Live window.* state contract (24 externally mutable properties — zero TDZ)
for (const key of [
  'trailsOn', 'mapRot', 'mapAng', 'mapRotDeg', 'rotSnapT', 'locLock',
  'lastProfData', 'me', 'meMarker', 'meCircle', 'follow', 'mode',
  'meCourse', 'meCourseAt', 'lastGpsSpeedMps', 'gpsWasHidden',
  'gAutoZoom', 'gAutoZoomState', 'gAutoZoomUntil', 'gAutoZoomPauseUntil',
  'rCenter', 'bStart', 'token', 'gRadProt'
]) {
  Object.defineProperty(window, key, {
    get: () => coreState[key],
    set: v => { coreState[key] = v; },
    configurable: true,
    enumerable: true
  });
}

initCoreDb();
initCoreMap();

/* ---------- Alati: mjerenje, bearing, radius, visina ---------- */
let mPts = [], mLine = null;
function setMode(m, force = false) {
  coreState.mode = (!force && coreState.mode === m) ? null : m;
  resetTools();
  if (coreState.mode === 'route' && coreState.mapRot) setMapRot(false);
  if (typeof syncWakeLock === 'function') syncWakeLock();
  coreState.info.textContent = coreState.mode ? ({ measure: 'Označi tačke za mjerenje putanje.', bearing: coreState.me ? 'Označi tačku – azimut od tvoje lokacije.' : 'Označi početnu tačku, pa odredište.', radius: 'Označi centar, pa drugu tačku.', elev: 'Označi tačku za nadmorsku visinu (treba internet).', route: 'Planiraj rutu: označi A, pa B (' + HikeMath.getRouteProfile(rtProfVal).label + ').' })[coreState.mode] : 'Alat isključen.';
}
function resetTools() { coreState.tools.clearLayers(); if (typeof clearRadius === 'function') clearRadius(true); rPts = []; rSegs = []; mPts = []; mLine = coreState.rCenter = coreState.bStart = null; routeDestName = ''; routeViaMode = false; if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null; if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null; if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false; coreState.prof.style.display = 'none'; coreState.token++; }
function clearDrawings() { resetTools(); coreState.trk.clearLayers(); curTrack = null; if (typeof gSnapTrk !== 'undefined') gSnapTrk = null; coreState.info.textContent = 'Obrisano.'; }
coreState.map.on('click', async e => {
  if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
  if (typeof gRouteTapBlockUntil !== 'undefined' && Date.now() < gRouteTapBlockUntil) return;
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

function measureAdd(p) {
  mPts.push(p); dot(p); if (mLine) mLine.setLatLngs(mPts); else mLine = L.polyline(mPts, { color: '#e8710a', weight: 4 }).addTo(coreState.tools);
  const total = stats(mPts).d; let html = '<b class="big">Ukupno: ' + fmtD(total) + '</b>';
  if (mPts.length < 2) { coreState.info.innerHTML = html + '<br>Dodaj još tačaka.'; return; }
  const a = mPts[mPts.length - 2], d = dist(a, p), b = bearing(a, p);
  label(L.latLng((a.lat + p.lat) / 2, (a.lng + p.lng) / 2), fmtD(d) + ' · ' + brg(b));
  html += '<br>Zadnji dio: ' + fmtD(d) + ' · bearing <b>' + brg(b) + '</b><br>Start→kraj: ' + fmtD(dist(mPts[0], p)) + ' · ' + brg(bearing(mPts[0], p));
  coreState.info.innerHTML = html + '<br><i>Računam visine…</i>'; profile(total, html); }
async function profile(total, html) {
  const my = ++coreState.token, n = Math.min(100, Math.max(2, Math.ceil(total / 50) + 1)), step = total / (n - 1), S = [];
  let seg = 0, s0 = 0, sl = dist(mPts[0], mPts[1]);
  for (let i = 0; i < n; i++) { const t = i * step; while (seg < mPts.length - 2 && t > s0 + sl) { s0 += sl; seg++; sl = dist(mPts[seg], mPts[seg + 1]); }
    const f = sl ? Math.min(1, (t - s0) / sl) : 0, a = mPts[seg], b = mPts[seg + 1]; S.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f }); }
  const el = await safeElev(S); if (my !== coreState.token) return;
  if (!el) { coreState.info.innerHTML = html + '<br>Visine nedostupne (treba internet).'; return; }
  const [up, dn] = asc(el), profM = HikeMath.computeElevationProfile(el);
  coreState.info.innerHTML = html + '<br>Uspon: <b>+' + Math.round(up) + ' m</b> · Spust: <b>−' + Math.round(dn) + ' m</b>' + (profM ? '<br>Min/Max: ' + Math.round(profM.min) + ' / ' + Math.round(profM.max) + ' m' : '');
  drawProfile(el, total); }
async function bearingTo(p) {
  let from = coreState.me; if (!from) { if (!coreState.bStart) { coreState.bStart = p; coreState.tools.clearLayers(); dot(p, '#2e7d32'); label(p, 'A'); coreState.info.innerHTML = ''; return; } from = coreState.bStart; coreState.bStart = null; }
  coreState.tools.clearLayers(); dot(from, '#2e7d32'); dot(p, '#f0622b'); L.polyline([from, p], { color: '#f0622b', weight: 3.5, dashArray: '8 6' }).addTo(coreState.tools);
  const d = dist(from, p), b = bearing(from, p);
  label(L.latLng((from.lat + p.lat) / 2, (from.lng + p.lng) / 2), 'Azimut ' + brg(b) + ' · ' + fmtD(d));
  coreState.info.innerHTML = ''; coreState.prof.style.display = 'none'; }
async function elevAt(p) { coreState.tools.clearLayers(); dot(p); coreState.info.innerHTML = '<b>' + fmtLL(p) + '</b><br><i>Računam visinu…</i>';
  const my = ++coreState.token, el = await safeElev([p]); if (my !== coreState.token) return;
  coreState.info.innerHTML = '<b>' + fmtLL(p) + '</b><br>' + (el ? 'Nadmorska visina: <b class="big">' + Math.round(el[0]) + ' m</b>' : 'Visina nedostupna (treba internet).') + (coreState.me ? '<br>Od tebe: ' + fmtD(dist(coreState.me, p)) + ' · ' + brg(bearing(coreState.me, p)) : '');
}

bindGpsHandlers({ onUpdateRadiusCenter: updateRadiusCenter });
initGpsAutoZoomListeners();
initRadiusListeners();

// Locked public window.* contract: 13 stable references + 54 functions (zero TDZ)
Object.assign(window, {
  // 13 stable references
  LAY,
  CARD,
  gVecDecodedCache,
  alptopo: coreState.alptopo,
  vec: coreState.vec,
  street: coreState.street,
  sat: coreState.sat,
  trails: coreState.trails,
  map: coreState.map,
  tools: coreState.tools,
  trk: coreState.trk,
  info: coreState.info,
  prof: coreState.prof,
  // 54 functions
  $,
  esc,
  gIco,
  idb,
  dbGet,
  dbSet,
  dbDel,
  gMvtTrackPut,
  gMvtTrackDelete,
  gMvtMatchCached,
  setRotOrig,
  dot,
  label,
  sheet,
  rad,
  deg,
  dist,
  bearing,
  brg,
  fmtD,
  fmtLL,
  fmtT,
  asc,
  stats,
  safeElev,
  drawProfile,
  markAutoZoom,
  toggleAutoZoom,
  centerOnMe,
  gHideTravelPlace,
  gResetTravelPlace,
  gPositionPlaceSign,
  maybeRestartWatch,
  startWatch,
  locGo,
  setMode,
  resetTools,
  clearDrawings,
  measureAdd,
  bearingTo,
  elevAt,
  updateProtractorHeading,
  isRadiusPanelOpen,
  closeRadiusPanel,
  renderRadiusInfoCard,
  updateRadiusCenter,
  setRadiusSize,
  stepRadiusSize,
  confirmRadiusPanel,
  applyRadiusInput,
  toggleRadiusFollow,
  clearRadius,
  radiusClick,
  drawRadius
});

