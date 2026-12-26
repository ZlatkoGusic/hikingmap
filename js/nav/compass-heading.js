// ViaPeak — Compass heading interpolation (60 FPS), map rotation, declination & orientation listeners (Level 2)
import {
  navState,
  wmmDecl,
  norm180,
  gIsCarNavActive
} from './state.js';
import {
  gSyncSmartLocBtn,
  gSyncNorthBtn,
  gAlignNorth,
  updCalPill,
  updCalMeta,
  updRotLabel,
  updDeclBtn
} from './compass-ui.js';
import { updateTrailReturnArrow } from './nav-core.js';

export {
  gSyncSmartLocBtn,
  gSyncNorthBtn,
  gAlignNorth,
  updCalPill,
  updCalMeta,
  updRotLabel,
  updDeclBtn
};

let compassHandlers = {
  onNavUpdate: null
};

let compassHeadingBound = false;
let rotRaf = 0;
let lastArrowDeg = null;

function updateMeArrowTransform() {
  const el = meMarker && meMarker.getElement();
  if (!el || !el.firstChild || (typeof gIsCarNavActive === 'function' && gIsCarNavActive())) return;
  if (el.firstChild.style.transform === '') lastArrowDeg = null;
  const b = map && typeof map.getBearing === 'function' ? map.getBearing() : 0;
  const targetDeg = mapRot ? navState.hdg : navState.rot;
  const res = (typeof HikeMath !== 'undefined' && typeof HikeMath.computeStableArrowAngle === 'function')
    ? HikeMath.computeStableArrowAngle(targetDeg, b, lastArrowDeg, 1.5)
    : { deg: Math.round((targetDeg - b) * 2) / 2, changed: true };
  if (!res.changed) return;
  lastArrowDeg = res.deg;
  el.firstChild.style.transform = 'rotate(' + res.deg + 'deg)';
}

export function bindCompassHandlers(handlers = {}) {
  compassHandlers = { ...compassHandlers, ...handlers };
}

export function applyMapRot(smooth = false) {
  clearTimeout(rotSnapT);
  if (map && typeof map.isManualRotating === 'function' && map.isManualRotating()) return;
  if (mapRot) {
    const d = (((-navState.hdg - mapRotDeg) % 360) + 540) % 360 - 180;
    mapRotDeg += d; mapAng = rad(mapRotDeg);
    map.setBearing(navState.hdg, smooth);
  } else {
    mapRotDeg = 0; mapAng = 0; navState.lastCrDeg = 0;
    map.setBearing(0, smooth);
    if (!locLock || navState.calOn) setRotOrig(0.5);
  }
}

export function setMapRot(on) {
  mapRot = !!on; if (mapRot) compassListen();
  updRotLabel();
  if (mapRot && !navState.calOn) { setRotOrig(0.68); if (me) { locLock = true; centerOnMe(map.getZoom(), false); } }
  else if (navState.calOn) setRotOrig(0.5);
  applyMapRot(true);
}

export function gReleaseCompassBearingLock() {
  clearTimeout(rotSnapT);
  if (map && typeof map.clearPendingBearing === 'function') map.clearPendingBearing();
  if (!mapRot) return;
  mapRot = false;
  mapRotDeg = 0; mapAng = 0; navState.lastCrDeg = 0;
  updRotLabel();
}

export function updDecl() {
  const p = me || map.getCenter(), d = wmmDecl(p.lat, p.lng);
  if (Math.abs(d - navState.declDeg) > 0.02) { navState.declDeg = d; applyHdg(); }
  updDeclBtn();
}

export function renderHdg() {
  const rDeg = Math.round(navState.hdg) % 360;
  if (rDeg !== navState.lastHdgTxt) {
    navState.lastHdgTxt = rDeg;
    const ht = $('gHdgTop');
    if (ht && (navState.gotOri || navState.gpsMode)) ht.textContent = brg(navState.hdg);
  }
  if (mapRot) applyMapRot(false);
  updateMeArrowTransform();
  if (gRadProt) updateProtractorHeading();
  if (typeof gHorizOn !== 'undefined' && gHorizOn && typeof gHorizOnHeading === 'function') {
    gHorizOnHeading(navState.hdg);
  }
  if (navState.navT) {
    if (navState.navT.returnPtrOn && typeof updateTrailReturnArrow === 'function') updateTrailReturnArrow();
    const now = Date.now();
    if (now - navState.lastNavHdg > 140) {
      navState.lastNavHdg = now;
      if (typeof compassHandlers.onNavUpdate === 'function') compassHandlers.onNavUpdate();
    }
  }
  if (navState.calOn) updCalMeta();
}

export function hdgStep(ts) {
  const dt = navState.hdgTs ? Math.min(50, Math.max(4, ts - navState.hdgTs)) : 16;
  navState.hdgTs = ts;
  const err = norm180(navState.hdgTgt - navState.hdg), aErr = Math.abs(err);
  if (aErr < 0.06) {
    navState.rot += err; navState.hdg = ((navState.rot % 360) + 360) % 360;
    renderHdg(); navState.hdgRaf = 0; navState.hdgTs = 0; return;
  }
  const tau = aErr < 3 ? 260 : Math.max(70, 260 - (aErr - 3) * 10.5);
  const k = 1 - Math.exp(-dt / tau);
  navState.rot += err * k; navState.hdg = ((navState.rot % 360) + 360) % 360;
  renderHdg();
  navState.hdgRaf = requestAnimationFrame(hdgStep);
}

export function applyHdg(snap = false) {
  navState.hdgAt = Date.now();
  navState.hdgTgt = HikeMath.applyCompassHeading({ rawHeadingDeg: navState.rawHdg, hdgOff: navState.hdgOff, declDeg: navState.declDeg, declOn: navState.declOn, gpsMode: navState.gpsMode });
  if (snap) {
    if (navState.hdgRaf) { cancelAnimationFrame(navState.hdgRaf); navState.hdgRaf = 0; navState.hdgTs = 0; }
    const d = norm180(navState.hdgTgt - navState.hdg);
    navState.rot += d; navState.hdg = ((navState.rot % 360) + 360) % 360;
    renderHdg(); return;
  }
  if (!navState.hdgRaf) { navState.hdgTs = 0; navState.hdgRaf = requestAnimationFrame(hdgStep); }
}

export function checkGpsDrift(gpsH) {
  const diff = norm180(gpsH - navState.hdg);
  navState.gpsDiff = navState.gpsBadN || navState.driftDeg != null ? norm180(navState.gpsDiff + norm180(diff - navState.gpsDiff) * 0.35) : diff;
  if (Math.abs(navState.gpsDiff) >= 18) {
    if (++navState.gpsBadN >= 4) { navState.driftDeg = Math.round(navState.gpsDiff); updCalPill(); updCalMeta(); }
  } else {
    navState.gpsBadN = 0;
    if (navState.driftDeg != null && Math.abs(navState.gpsDiff) < 10) { navState.driftDeg = null; updCalPill(); updCalMeta(); }
  }
}

export function setHdg(h, snap = false) {
  if (!Number.isFinite(h) || Date.now() < navState.dragHoldUntil) return;
  navState.rawHdg = ((h % 360) + 360) % 360;
  applyHdg(snap);
}

export function oriEvt(e) {
  let h = null;
  if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) navState.hasWebkitOri = true;
  if (e.type === 'deviceorientationabsolute' && e.alpha != null) {
    if (!navState.hasAbs && navState.usingRelOri) { navState.rawBuf = []; navState.usingRelOri = false; }
    navState.hasAbs = true;
  } else if (navState.hasAbs && e.webkitCompassHeading == null) return;
  if (e.webkitCompassAccuracy != null) { navState.sensAcc = e.webkitCompassAccuracy; updCalPill(); if (e.webkitCompassAccuracy < 0) return; }
  const scrAng = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) {
    h = HikeMath.normAngle360(e.webkitCompassHeading + scrAng);
  } else if ((e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null) {
    if (navState.usingRelOri) { navState.rawBuf = []; navState.usingRelOri = false; }
    h = HikeMath.calcDeviceOrientationHeading({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, screenAngle: scrAng });
  } else if (!navState.hasAbs && !navState.hasWebkitOri && e.alpha != null && navState.oriListenAt > 0 && (Date.now() - navState.oriListenAt) > 900) {
    navState.usingRelOri = true;
    h = HikeMath.calcDeviceOrientationHeading({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, screenAngle: scrAng });
  }
  if (h == null) return;
  navState.rawBuf.push([Date.now(), h]); if (navState.rawBuf.length > 60) navState.rawBuf.shift(); if (e.beta != null) navState.lastBeta = e.beta;
  if (navState.navT && navState.navT.rt && navState.navT.prof === 'car') return;
  const gpsCourseTs = Math.max(
    Number.isFinite(navState.lastGpsCourseAt) ? navState.lastGpsCourseAt : 0,
    typeof meCourseAt === 'number' && Number.isFinite(meCourseAt) ? meCourseAt : 0
  );
  const gpsSpd = typeof lastGpsSpeedMps === 'number' ? lastGpsSpeedMps : null;
  if (navState.gpsMode && gpsCourseTs > 0 && (Date.now() - gpsCourseTs) < 4500 && Number.isFinite(gpsSpd) && gpsSpd >= 0.7) {
    return;
  }
  navState.gpsMode = false; const first = !navState.gotOri; navState.gotOri = true; navState.lastOri = Date.now(); setHdg(h, first);
}

export async function compassListen() {
  if (navState.oriOn) return;
  try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return; } catch (e) { return; }
  navState.oriOn = true; navState.oriListenAt = Date.now(); addEventListener('deviceorientationabsolute', oriEvt, true); addEventListener('deviceorientation', oriEvt, true);
}

export function initCompassHeading() {
  if (compassHeadingBound) return;
  compassHeadingBound = true;
  const flushRot = () => {
    rotRaf = 0;
    gSyncSmartLocBtn();
    updateMeArrowTransform();
  };
  map.on('rotate', () => {
    if (typeof requestAnimationFrame !== 'function') { flushRot(); return; }
    if (!rotRaf) rotRaf = requestAnimationFrame(flushRot);
  });
  map.on('rotateend', () => {
    if (rotRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(rotRaf); rotRaf = 0; }
    flushRot();
  });
  map.on('moveend', () => {
    gSyncSmartLocBtn();
  });
  map.on('moveend', () => { if (!me) updDecl(); });
  updDeclBtn();
  updRotLabel();
  if (navState.hdgOff) applyHdg(true);
  if (!(window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission)) compassListen();
}
