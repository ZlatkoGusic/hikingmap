// ViaPeak — Core GPS: praćenje lokacije, pametni Locate zum i kamera praćenja (Nivo 2)
import { coreState, $, dist, setRotOrig, markAutoZoom } from './state.js';
import { travelPlaceTick } from './travel-place.js';
import { renderGpsLocCard } from './gps-card.js';
import { t } from './i18n.js';

let watchId = null, firstFix = true, coarseRefineUntil = 0, showingGpsSearch = false;
let gpsLastPosAt = 0, gpsLastStartAt = 0, gpsLastRestartAt = 0, gpsPermDenied = false, gpsWatchdogTimer = null;
let onUpdateRadiusCenter = null, onComputeCarAutoZoom = null;
const RECENT_GPS_WINDOW_MS = 30 * 60 * 1000;
const RECENT_GPS_MAX_PTS = 200;
const recentGpsPts = [];

function smartLocateZoom(accOverride) {
  const map = coreState.map;
  const curZ = map && typeof map.getZoom === 'function' ? map.getZoom() : 15;
  const maxZ = map && typeof map.getMaxZoom === 'function' ? map.getMaxZoom() : 19;
  const sz = map && typeof map.getSize === 'function' ? map.getSize() : null;
  const vpMin = sz && sz.x > 0 && sz.y > 0
    ? Math.min(sz.x, sz.y)
    : Math.min((typeof innerWidth === 'number' && innerWidth) || 390, (typeof innerHeight === 'number' && innerHeight) || 664);
  const acc = accOverride !== undefined ? accOverride : (typeof meAcc === 'number' ? meAcc : null);
  const lat = coreState.me ? coreState.me.lat : 44;
  if (typeof HikeMath !== 'undefined' && typeof HikeMath.computeSmartLocateZoom === 'function') {
    return HikeMath.computeSmartLocateZoom({ accuracyM: acc, latDeg: lat, viewportMinPx: vpMin, currentZoom: curZ, maxZoom: maxZ });
  }
  return Math.min(maxZ, Math.max(curZ, 17));
}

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
  if (typeof h.onComputeCarAutoZoom === 'function') onComputeCarAutoZoom = h.onComputeCarAutoZoom;
}

export function initGpsAutoZoomListeners() {
  coreState.map.getContainer().addEventListener('touchstart', e => {
    if (e.touches && e.touches.length >= 2) {
      const isCarNavNow = typeof navT !== 'undefined' && !!navT && !!navT.rt && navT.prof === 'car';
      const pauseMs = isCarNavNow && typeof HikeMath !== 'undefined' && HikeMath.CAR_AUTO_ZOOM_PAUSE_MS ? HikeMath.CAR_AUTO_ZOOM_PAUSE_MS : 18000;
      coarseRefineUntil = 0;
      coreState.gAutoZoomUntil = 0; coreState.gAutoZoomPauseUntil = Date.now() + pauseMs;
    }
  }, { passive: true });
  coreState.map.on('zoomstart', () => {
    if (!(coreState.map && coreState.map._inCarNavJump) && Date.now() > coreState.gAutoZoomUntil) {
      const isCarNavNow = typeof navT !== 'undefined' && !!navT && !!navT.rt && navT.prof === 'car';
      const pauseMs = isCarNavNow && typeof HikeMath !== 'undefined' && HikeMath.CAR_AUTO_ZOOM_PAUSE_MS ? HikeMath.CAR_AUTO_ZOOM_PAUSE_MS : 18000;
      coarseRefineUntil = 0;
      coreState.gAutoZoomPauseUntil = Date.now() + pauseMs;
    }
  });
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

function syncMeMarker(circleR, isCarNavNow) {
  if (!coreState.meMarker) {
    coreState.meCircle = L.circle(coreState.me, { radius: circleR, weight: 1, color: '#d93025' }).addTo(coreState.map);
    coreState.meMarker = L.marker(coreState.me, { icon: ARROW, zIndexOffset: 1000, isUserLocation: true }).addTo(coreState.map);
    applyHdg(true);
  } else if (!isCarNavNow) {
    coreState.meMarker.setLatLng(coreState.me);
    coreState.meCircle.setLatLng(coreState.me).setRadius(circleR);
  }
}

function onPos(pos) {
  const c = pos && pos.coords;
  if (!c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) return;
  const prevMe = coreState.me;
  const accVal = c.accuracy != null && Number.isFinite(Number(c.accuracy)) && Number(c.accuracy) > 0 ? Number(c.accuracy) : null;
  const altVal = c.altitude != null && Number.isFinite(Number(c.altitude)) ? Number(c.altitude) : null;
  const spdVal = c.speed != null && Number.isFinite(Number(c.speed)) && Number(c.speed) >= 0 ? Number(c.speed) : null;
  const hdgVal = c.heading != null && Number.isFinite(Number(c.heading)) && Number(c.heading) >= 0 ? Number(c.heading) : null;
  coreState.me = L.latLng(c.latitude, c.longitude); meAlt = altVal; meAcc = accVal;
  coreState.lastGpsSpeedMps = spdVal;
  const movedM = prevMe ? dist(prevMe, coreState.me) : 9999;
  gpsLastPosAt = Date.now(); gpsPermDenied = false; coreState.gpsWasHidden = false;
  if (showingGpsSearch) {
    showingGpsSearch = false;
    if (coreState.info.textContent === t('gps.searching')) coreState.info.textContent = '';
  }
  updDecl();
  const isCarNavNow = typeof navT !== 'undefined' && !!navT && !!navT.rt && navT.prof === 'car';
  if (hdgVal != null && spdVal != null && spdVal >= 1.5 && (accVal == null || accVal <= 25)) {
    coreState.meCourse = hdgVal; coreState.meCourseAt = gpsLastPosAt;
    if (!isCarNavNow) {
      if (!gotOri) { gpsMode = true; setHdg(hdgVal); }
      else if (Math.abs(lastBeta) < 70) checkGpsDrift(hdgVal);
    }
  }
  if (walk) walkSample(c);
  if (coreState.me && typeof onUpdateRadiusCenter === 'function') onUpdateRadiusCenter(coreState.me);
  const circleR = accVal != null ? accVal : 0;
  if (isCarNavNow && typeof gCarNavOnGps === 'function') {
    syncMeMarker(circleR, true);
    if (firstFix) { coreState.locLock = true; firstFix = false; coarseRefineUntil = 0; }
    gCarNavOnGps(pos);
  } else {
    if (firstFix) {
      coreState.locLock = true;
      coarseRefineUntil = (accVal != null && accVal > 100) ? (gpsLastPosAt + 15000) : 0;
      markAutoZoom(650);
      centerOnMe(smartLocateZoom(accVal), false);
      firstFix = false;
    } else {
      const canRefine = coarseRefineUntil > 0 && gpsLastPosAt <= coarseRefineUntil && coreState.locLock
        && accVal != null && accVal <= 35 && gpsLastPosAt > coreState.gAutoZoomPauseUntil;
      if (coarseRefineUntil > 0 && (!coreState.locLock || gpsLastPosAt > coarseRefineUntil)) coarseRefineUntil = 0;
      if (canRefine) {
        coarseRefineUntil = 0;
        markAutoZoom(650);
        centerOnMe(smartLocateZoom(accVal), true);
      } else if (coreState.locLock || coreState.follow) {
        const busyZoom = coreState.map.isZoomAnimating && coreState.map.isZoomAnimating();
        const busy3d = coreState.map.isTerrainTransitioning && coreState.map.isTerrainTransitioning();
        if (!busyZoom && !busy3d) {
          const curZ = coreState.map.getZoom(), tz = onComputeCarAutoZoom ? onComputeCarAutoZoom(pos) : curZ;
          if (Math.abs(tz - curZ) > 0.001) markAutoZoom(650);
          centerOnMe(tz, true, { isGpsTick: true, movedM });
        }
      }
    }
    syncMeMarker(circleR, false);
  }
  recordRecentGps(c, gpsLastPosAt);
  recPoint(pos); navUpdate(); sosTick(pos); travelPlaceTick(pos);
  if (coreState.returnZoneApi && typeof coreState.returnZoneApi.onGpsTick === 'function') {
    coreState.returnZoneApi.onGpsTick(coreState.me);
  }
}

function onErr(e) {
  if (e && e.code === 1) gpsPermDenied = true;
  else if (e && (e.code === 2 || e.code === 3)) maybeRestartWatch('timeout');
  if ($('gMenu') && $('gMenu').classList.contains('on')) return;
  showingGpsSearch = false;
  coreState.info.textContent = ({ 1: t('gps.errDenied'), 2: t('gps.errUnavail'), 3: t('gps.errTimeout') })[e.code] || e.message;
  if (!isSecureContext) coreState.info.textContent += t('gps.needHttps');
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
  if (!navigator.geolocation) { coreState.info.textContent = t('gps.unsupported'); return; }
  gpsPermDenied = false;
  ensureGpsWatchdog();
  if (watchId !== null) {
    maybeRestartWatch('resume');
    if (coreState.me) { markAutoZoom(650); centerOnMe(smartLocateZoom(), true); }
    return;
  }
  gpsLastStartAt = Date.now();
  showingGpsSearch = true;
  coreState.info.textContent = t('gps.searching');
  watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
}

export function locGo() {
  const hadWatch = watchId !== null;
  const isNavNow = typeof navT !== 'undefined' && Boolean(navT);
  coreState.locLock = true; markAutoZoom(650); startWatch(); coreState.gAutoZoomPauseUntil = 0;
  if (typeof gCancelCarNavResume === 'function') gCancelCarNavResume();
  if (isNavNow && navT.rt && navT.prof === 'car' && typeof gCarNavResumeCamera === 'function') {
    gCarNavResumeCamera();
  } else if (coreState.me && !hadWatch) centerOnMe(smartLocateZoom(), true);
  if (coreState.me && !isNavNow) renderGpsLocCard();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
