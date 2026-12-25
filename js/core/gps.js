// ViaPeak — Core GPS: praćenje lokacije, auto-zum i kamera praćenja (Nivo 2)
import { coreState, $, dist, brg, fmtLL, setRotOrig, markAutoZoom } from './state.js';
import { travelPlaceTick } from './travel-place.js';

let watchId = null, firstFix = true;
let gpsLastPosAt = 0, gpsLastStartAt = 0, gpsLastRestartAt = 0, gpsPermDenied = false, gpsWatchdogTimer = null;
let onUpdateRadiusCenter = null;
const RECENT_GPS_WINDOW_MS = 30 * 60 * 1000;
const RECENT_GPS_MAX_PTS = 200;
const recentGpsPts = [];

function recordRecentGps(c, nowMs) {
  if (!c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) return;
  if (Math.abs(c.latitude) < 1e-6 && Math.abs(c.longitude) < 1e-6) return;
  const pt = { lat: c.latitude, lng: c.longitude, alt: Number.isFinite(c.altitude) ? c.altitude : null, t: nowMs };
  const prev = recentGpsPts.length ? recentGpsPts[recentGpsPts.length - 1] : null;
  if (prev) {
    const dt = nowMs - prev.t;
    const dm = dist(prev, pt);
    if (dt < 10000 && dm < 15) return;
  }
  recentGpsPts.push(pt);
  const cutoff = nowMs - RECENT_GPS_WINDOW_MS;
  while (recentGpsPts.length > 0 && recentGpsPts[0].t < cutoff) recentGpsPts.shift();
  if (recentGpsPts.length > RECENT_GPS_MAX_PTS) recentGpsPts.splice(0, recentGpsPts.length - RECENT_GPS_MAX_PTS);
}

export function getRecentGpsTrack(nowMs = Date.now()) {
  const cutoff = nowMs - RECENT_GPS_WINDOW_MS;
  if (typeof rec !== 'undefined' && rec && Array.isArray(rec.pts) && rec.pts.length >= 2) {
    const recentRec = rec.pts.filter(p => p && Number.isFinite(p.t) && p.t >= cutoff);
    if (recentRec.length >= recentGpsPts.length && recentRec.length >= 2) return recentRec;
  }
  return recentGpsPts.filter(p => p.t >= cutoff);
}

export function bindGpsHandlers(h = {}) {
  if (typeof h.onUpdateRadiusCenter === 'function') onUpdateRadiusCenter = h.onUpdateRadiusCenter;
}

export function initGpsAutoZoomListeners() {
  coreState.map.getContainer().addEventListener('touchstart', e => {
    if (e.touches && e.touches.length >= 2) {
      const isCarNavNow = typeof navT !== 'undefined' && !!navT && !!navT.rt && navT.prof === 'car';
      const pauseMs = isCarNavNow && typeof HikeMath !== 'undefined' && HikeMath.CAR_AUTO_ZOOM_PAUSE_MS ? HikeMath.CAR_AUTO_ZOOM_PAUSE_MS : 18000;
      coreState.gAutoZoomUntil = 0; coreState.gAutoZoomPauseUntil = Date.now() + pauseMs;
    }
  }, { passive: true });
  coreState.map.on('zoomstart', () => {
    if (!(coreState.map && coreState.map._inCarNavJump) && Date.now() > coreState.gAutoZoomUntil) {
      const isCarNavNow = typeof navT !== 'undefined' && !!navT && !!navT.rt && navT.prof === 'car';
      const pauseMs = isCarNavNow && typeof HikeMath !== 'undefined' && HikeMath.CAR_AUTO_ZOOM_PAUSE_MS ? HikeMath.CAR_AUTO_ZOOM_PAUSE_MS : 18000;
      coreState.gAutoZoomPauseUntil = Date.now() + pauseMs;
    }
  });
}

function computeCarAutoZoom(pos) {
  const curZ = coreState.map.getZoom();
  if (!coreState.gAutoZoom || typeof HikeMath === 'undefined' || !HikeMath.stepCarAutoZoom) return curZ;
  const c = pos && pos.coords ? pos.coords : {};
  const isNav = typeof navT !== 'undefined' && !!navT;
  const nt = isNav && navT.lastTurn && navT.lastTurn.idx >= 0 ? navT.lastTurn : null;
  const res = HikeMath.stepCarAutoZoom(coreState.gAutoZoomState, {
    enabled: coreState.gAutoZoom,
    locLock: !!(coreState.locLock || coreState.follow),
    calOn: typeof calOn !== 'undefined' && !!calOn,
    toolActive: !!coreState.mode,
    navActive: isNav,
    navProfile: isNav ? (navT.prof || 'trail') : '',
    recActive: typeof rec !== 'undefined' && !!rec,
    viewMode: (typeof gCarNavViewMode !== 'undefined' && isNav && navT.prof === 'car') ? gCarNavViewMode : '3d',
    speedMps: c.speed,
    accuracyM: c.accuracy,
    lat: c.latitude,
    lng: c.longitude,
    currentZoom: curZ,
    nextTurnDistM: nt ? nt.distM : null,
    nextTurnType: nt ? nt.type : null,
    manualPauseUntil: coreState.gAutoZoomPauseUntil,
    nowMs: Date.now()
  });
  coreState.gAutoZoomState = res.nextState;
  return res.zoom != null ? res.zoom : curZ;
}

export function centerOnMe(z, anim = false, opts = {}) {
  if (!coreState.me) return;
  if (anim && coreState.map.isTerrainTransitioning && coreState.map.isTerrainTransitioning()) return;
  const tz = z != null ? z : coreState.map.getZoom();
  const curPad = coreState.map._ml && typeof coreState.map._ml.getPadding === 'function' ? coreState.map._ml.getPadding() : null;
  const vh = (typeof innerHeight !== 'undefined' && innerHeight) || (coreState.map.getSize && coreState.map.getSize().y) || 800;
  const plan = (typeof HikeMath !== 'undefined' && typeof HikeMath.computeGpsFollowCameraAction === 'function')
    ? HikeMath.computeGpsFollowCameraAction({
        viewportHeight: vh,
        calOn: !!calOn,
        isGpsTick: !!(opts && opts.isGpsTick),
        animateRequested: !!anim,
        movedM: opts && opts.movedM != null ? opts.movedM : 0,
        navActive: !!(typeof navT !== 'undefined' && navT),
        headingUp: !!coreState.mapRot,
        currentPaddingTop: curPad ? Number(curPad.top) || 0 : (coreState.map._followPaddingTop || 0)
      })
    : {
        padding: calOn ? { top: 0, bottom: 0, left: 0, right: 0 } : { top: Math.round(((typeof innerHeight !== 'undefined' && innerHeight) || 800) * 0.35), bottom: 0, left: 0, right: 0 },
        mode: (anim && !(opts && opts.isGpsTick)) ? 'easeTo' : 'jumpTo',
        cancelPrev: true
      };
  const isPedNav = typeof navT !== 'undefined' && Boolean(navT && navT.rt && navT.prof !== 'car');
  let pad = plan.padding;
  if (isPedNav && !calOn && typeof HikeMath !== 'undefined' && typeof HikeMath.computeNavLookAheadPadding === 'function') {
    const navEl = $('nav'), navRect = navEl ? navEl.getBoundingClientRect() : null;
    const navH = navRect && navRect.height > 0 ? Math.ceil(navRect.height + (navEl.offsetTop || 6)) : 156;
    const isTouch = typeof document !== 'undefined' && document.body && document.body.classList.contains('g-touch');
    const barEl = isTouch ? $('gTouchBar') : null, barRect = barEl ? barEl.getBoundingClientRect() : null;
    const botH = barRect && barRect.height > 0 ? Math.ceil(barRect.height + 12) : (isTouch ? 60 : 0);
    const canH = (coreState.map.getSize && coreState.map.getSize().y) || vh;
    pad = HikeMath.computeNavLookAheadPadding({ navHeightPx: navH, bottomBarHeightPx: botH, canvasHeightPx: canH });
  }
  setRotOrig(calOn ? 0.5 : 0.68);
  const smoothAutoZoom = !!(opts && opts.smoothAutoZoom);
  const viewOpts = {
    animate: smoothAutoZoom || plan.mode === 'easeTo',
    padding: pad,
    cancelPrev: plan.cancelPrev
  };
  if (smoothAutoZoom) viewOpts.duration = 550;
  if ((smoothAutoZoom || isPedNav) && coreState.mapRot && typeof hdg === 'number' && isFinite(hdg)) {
    viewOpts.bearing = hdg;
  }
  coreState.map.setView(coreState.me, tz, viewOpts);
}

function onPos(pos) {
  const c = pos.coords;
  const prevMe = coreState.me;
  coreState.me = L.latLng(c.latitude, c.longitude); meAlt = c.altitude; meAcc = c.accuracy;
  coreState.lastGpsSpeedMps = (c.speed != null && !isNaN(c.speed) && c.speed >= 0) ? c.speed : null;
  const movedM = prevMe ? dist(prevMe, coreState.me) : 9999;
  gpsLastPosAt = Date.now(); gpsPermDenied = false; coreState.gpsWasHidden = false;
  if (coreState.info.textContent === 'Tražim lokaciju…') coreState.info.textContent = '';
  updDecl();
  const isCarNavNow = typeof navT !== 'undefined' && !!navT && !!navT.rt && navT.prof === 'car';
  if (c.heading != null && !isNaN(c.heading) && c.heading >= 0 && c.speed != null && c.speed >= 1.5 && (c.accuracy == null || c.accuracy <= 25)) {
    coreState.meCourse = c.heading; coreState.meCourseAt = Date.now();
    if (!isCarNavNow) {
      if (!gotOri) { gpsMode = true; setHdg(c.heading); }
      else if (Math.abs(lastBeta) < 70) checkGpsDrift(c.heading);
    }
  }
  if (walk) walkSample(c);
  if (!coreState.meMarker) { coreState.meCircle = L.circle(coreState.me, { radius: c.accuracy, weight: 1, color: '#d93025' }).addTo(coreState.map); coreState.meMarker = L.marker(coreState.me, { icon: ARROW, zIndexOffset: 1000, isUserLocation: true }).addTo(coreState.map); applyHdg(true); }
  else if (!isCarNavNow) { coreState.meMarker.setLatLng(coreState.me); coreState.meCircle.setLatLng(coreState.me).setRadius(c.accuracy); }
  if (coreState.me && typeof onUpdateRadiusCenter === 'function') onUpdateRadiusCenter(coreState.me);
  if (isCarNavNow && typeof gCarNavOnGps === 'function') {
    if (firstFix) { coreState.locLock = true; firstFix = false; }
    const curZ = coreState.map.getZoom(), tz = computeCarAutoZoom(pos);
    gCarNavOnGps(pos, Math.abs(tz - curZ) > 0.01 ? tz : null);
  } else if (firstFix) { coreState.locLock = true; markAutoZoom(650); centerOnMe(15, false); firstFix = false; }
  else if (coreState.locLock || coreState.follow) {
    const busyZoom = coreState.map.isZoomAnimating && coreState.map.isZoomAnimating();
    const busy3d = coreState.map.isTerrainTransitioning && coreState.map.isTerrainTransitioning();
    if (!busyZoom && !busy3d) {
      const curZ = coreState.map.getZoom(), tz = computeCarAutoZoom(pos);
      if (Math.abs(tz - curZ) > 0.001) markAutoZoom(650);
      centerOnMe(tz, true, { isGpsTick: true, movedM });
    }
  }
  recordRecentGps(c, gpsLastPosAt);
  coreState.lastGpsAt = gpsLastPosAt;
  recPoint(pos); navUpdate(); sosTick(pos); travelPlaceTick(pos);
  if (coreState.returnZoneApi && typeof coreState.returnZoneApi.onGpsTick === 'function') {
    coreState.returnZoneApi.onGpsTick(coreState.me);
  }
}

function onErr(e) {
  if (e && e.code === 1) gpsPermDenied = true;
  else if (e && (e.code === 2 || e.code === 3)) maybeRestartWatch('timeout');
  if ($('gMenu') && $('gMenu').classList.contains('on')) return;
  coreState.info.textContent = ({ 1: 'Pristup lokaciji odbijen.', 2: 'Lokacija nedostupna – uključi GPS.', 3: 'Isteklo vrijeme.' })[e.code] || e.message;
  if (!isSecureContext) coreState.info.textContent += ' (Potreban je HTTPS.)';
}

function restartWatch(kickSingle = true) {
  if (!navigator.geolocation) return;
  if (watchId !== null) {
    try { navigator.geolocation.clearWatch(watchId); } catch (e) {}
    watchId = null;
  }
  const now = Date.now();
  gpsLastStartAt = now;
  gpsLastRestartAt = now;
  watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
  if (kickSingle) {
    try {
      navigator.geolocation.getCurrentPosition(onPos, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
    } catch (e) {}
  }
}

export function maybeRestartWatch(reason = 'watchdog') {
  if (!navigator.geolocation || typeof HikeMath === 'undefined' || !HikeMath.shouldRestartGpsWatch) return false;
  const should = HikeMath.shouldRestartGpsWatch({
    watchActive: watchId !== null,
    permissionDenied: gpsPermDenied,
    isVisible: typeof document === 'undefined' || document.visibilityState !== 'hidden',
    wasHidden: coreState.gpsWasHidden,
    reason,
    lastPosAt: gpsLastPosAt,
    lastStartAt: gpsLastStartAt,
    lastRestartAt: gpsLastRestartAt,
    nowMs: Date.now()
  });
  if (!should) return false;
  coreState.gpsWasHidden = false;
  restartWatch(reason === 'resume');
  return true;
}

function ensureGpsWatchdog() {
  if (gpsWatchdogTimer) return;
  gpsWatchdogTimer = setInterval(() => {
    if (document.visibilityState === 'visible') maybeRestartWatch('watchdog');
  }, 5000);
}

export function startWatch() {
  if (!navigator.geolocation) { coreState.info.textContent = 'Geolokacija nije podržana.'; return; }
  gpsPermDenied = false;
  ensureGpsWatchdog();
  if (watchId !== null) {
    maybeRestartWatch('resume');
    if (coreState.me) centerOnMe(Math.max(coreState.map.getZoom(), 15), true);
    return;
  }
  gpsLastStartAt = Date.now();
  coreState.info.textContent = 'Tražim lokaciju…';
  watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
}

function closeGpsLocCard() {
  const ip = $('ip');
  if (coreState.info && coreState.info.querySelector('[data-vp-tool="gps-loc"]')) {
    coreState.info.onclick = null;
    coreState.info.innerHTML = '';
  }
  if (ip) {
    ip.classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel');
    if (ip.hasAttribute('style')) ip.removeAttribute('style');
  }
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

function renderGpsLocCard() {
  const ip = $('ip');
  if (!ip || !coreState.info || !coreState.me) return;
  if (ip.hasAttribute('style')) ip.removeAttribute('style');
  ip.classList.remove('route-dock', 'rad-panel', 'vp-expanded');
  ip.classList.add('open', 'vp-host');
  const accStr = meAcc != null && Number.isFinite(Number(meAcc)) ? ' (±' + Math.round(Number(meAcc)) + ' m)' : '';
  const altRow = meAlt != null && Number.isFinite(Number(meAlt))
    ? '<div class="vp-gps-row"><span>GPS visina</span><b>' + Math.round(Number(meAlt)) + ' m</b></div>'
    : '';
  coreState.info.innerHTML =
    '<div class="vp-card vp-gps-card" data-vp-tool="gps-loc">' +
      '<div class="vp-gps-hd">' +
        '<span class="vp-gps-title">Ti si ovdje</span>' +
        '<button type="button" class="vp-gps-x" data-vp-act="gps-close" aria-label="Zatvori">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
        '</button>' +
      '</div>' +
      '<div class="vp-gps-rows">' +
        '<div class="vp-gps-row"><span>Koordinate</span><b>' + fmtLL(coreState.me) + accStr + '</b></div>' +
        altRow +
        '<div class="vp-gps-row"><span>Smjer</span><b>' + brg(hdg) + '</b></div>' +
      '</div>' +
    '</div>';
  coreState.info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-act="gps-close"]') : null;
    if (!btn) return;
    ev.stopPropagation();
    closeGpsLocCard();
  };
}

export function locGo() {
  const hadWatch = watchId !== null;
  const isNavNow = typeof navT !== 'undefined' && Boolean(navT);
  coreState.locLock = true; markAutoZoom(650); startWatch(); coreState.gAutoZoomPauseUntil = 0;
  if (typeof gCancelCarNavResume === 'function') gCancelCarNavResume();
  if (isNavNow && navT.rt && navT.prof === 'car' && typeof gCarNavResumeCamera === 'function') {
    gCarNavResumeCamera();
  } else if (coreState.me && !hadWatch) centerOnMe(Math.max(coreState.map.getZoom(), 15), true);
  if (coreState.me && !isNavNow) renderGpsLocCard();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
