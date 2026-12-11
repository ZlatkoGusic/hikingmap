// ViaPeak — Compass heading interpolation (60 FPS), map rotation, declination & orientation listeners (Level 2)
import {
  navState,
  wmmDecl,
  norm180,
  fmtSign,
  calErr,
  gIsCarNavActive
} from './state.js';
import { updateTrailReturnArrow } from './nav-core.js';

let compassHandlers = {
  onNavUpdate: null
};

let compassHeadingBound = false;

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

export function gSyncSmartLocBtn() {
  const lb = $('tLocBtn');
  const b = (map && typeof map.getBearing === 'function') ? Number(map.getBearing()) || 0 : 0;
  const st = (typeof HikeMath !== 'undefined' && typeof HikeMath.resolveSmartNavButtonState === 'function')
    ? HikeMath.resolveSmartNavButtonState({
        locLock: !!locLock,
        follow: !!(typeof follow !== 'undefined' && follow),
        mapRot: !!mapRot,
        bearing: b
      })
    : {
        state: !locLock ? (Math.abs(b) > 2 ? 'free-rot' : 'free-north') : (mapRot ? 'follow-heading' : 'follow-north'),
        needleDeg: ((((-b + 180) % 360) + 360) % 360) - 180,
        isRotated: Math.abs(b) > 2,
        label: 'Moja lokacija'
      };
  const rotTransform = 'rotate(' + st.needleDeg.toFixed(1) + ' 12 12)';
  const needleFree = $('tLocNeedleFree');
  if (needleFree) needleFree.setAttribute('transform', rotTransform);
  const needleFollow = $('tLocNeedleFollow');
  if (needleFollow) needleFollow.setAttribute('transform', rotTransform);
  if (lb) {
    if (lb.dataset.state !== st.state) lb.dataset.state = st.state;
    lb.dataset.bearing = String(Math.round(b));
    lb.classList.toggle('rot', st.state === 'follow-heading');
    lb.classList.toggle('loc-on', st.state === 'follow-north');
    lb.classList.toggle('rotated', !!st.isRotated);
    if (lb.getAttribute('aria-label') !== st.label) {
      lb.setAttribute('aria-label', st.label);
      lb.setAttribute('title', st.label);
    }
  }
}

export const gSyncNorthBtn = gSyncSmartLocBtn;

export function gAlignNorth() {
  clearTimeout(rotSnapT);
  if (typeof gBeep === 'function') gBeep(true);
  const plan = (typeof HikeMath !== 'undefined' && typeof HikeMath.computeNorthAlignState === 'function')
    ? HikeMath.computeNorthAlignState({ locLock: !!locLock, follow: !!(typeof follow !== 'undefined' && follow), mapRot: !!mapRot }, { duration: 300 })
    : { easeToOpts: { bearing: 0, duration: 300 }, nextMapRot: false };
  if (map && typeof map.clearPendingBearing === 'function') map.clearPendingBearing();
  if (mapRot) {
    mapRot = plan.nextMapRot;
    mapRotDeg = 0; mapAng = 0; navState.lastCrDeg = 0;
    updRotLabel();
  }
  if (map && typeof map.alignNorth === 'function') {
    map.alignNorth(plan.easeToOpts.duration);
  } else if (map && map._ml && typeof map._ml.easeTo === 'function') {
    map._ml.easeTo(plan.easeToOpts);
  }
  gSyncNorthBtn();
  if (typeof gTickHud === 'function') gTickHud();
}

export function updCalPill() {
  const pill = $('calPill'), txt = $('calPillT'); if (!pill) return;
  const st = (typeof HikeMath !== 'undefined' && HikeMath.computeCompassPillState)
    ? HikeMath.computeCompassPillState({
        mapRot,
        calOn: navState.calOn,
        calDone: navState.calDone,
        driftDeg: navState.driftDeg,
        sensAcc: navState.sensAcc,
        dismissedPermanently: navState.gCalPillHidePerm,
        dismissedSession: navState.gCalPillHideSess
      })
    : { visible: false, warn: false, text: '' };
  if (!st.visible) {
    pill.style.display = 'none';
    return;
  }
  pill.style.display = 'flex';
  pill.classList.toggle('warn', !!st.warn);
  if (txt) txt.textContent = st.text;
}

export function updCalMeta() {
  const b = $('calBadge'), v = $('calVal'), sg = $('sight');
  const err = calErr();
  if (b && v) {
    let ok = false, txt = '';
    if (navState.calTarget != null && navState.calSunSt) {
      const nm = { sun: 'Sunce', shadow: 'Sjena', moon: 'Mjesec', polaris: 'Sjevernjača' }[navState.calSunSt.shadow] || 'Cilj';
      const e = Math.round(err);
      ok = !!navState.calSkyAligned;
      if (ok) {
        txt = '✓ Karta je poravnata (' + nm + ' ' + Math.round(navState.calTarget) + '° · korekcija ' + fmtSign(navState.hdgOff) + ')';
      } else if (navState.gotOri && !navState.gpsMode) {
        txt = nm + ' ' + Math.round(navState.calTarget) + '° · kompas ' + Math.round(navState.hdg) + '° (odstupanje ' + fmtSign(e) + ')';
      } else {
        txt = nm + ' ' + Math.round(navState.calTarget) + '° · usmjeri vrh telefona i klikni Poravnaj';
      }
    } else if (navState.calTarget != null) {
      const e = Math.round(err);
      ok = Math.abs(e) <= 2;
      txt = ok ? 'Karta je poravnata' : 'Cilj je ' + Math.abs(e) + '° ' + (e > 0 ? 'ulijevo' : 'udesno');
    } else if (navState.calSavedOff != null && navState.calDone) {
      const e = Math.round(err);
      ok = Math.abs(e) <= 2;
      txt = ok ? 'Karta je poravnata' : 'Pomjereno ' + Math.abs(e) + '° ' + (e > 0 ? 'udesno' : 'ulijevo');
    } else {
      ok = false;
      txt = navState.hdgOff ? 'Zakrenuto ' + Math.abs(navState.hdgOff) + '° ' + (navState.hdgOff > 0 ? 'udesno' : 'ulijevo') : 'Okreni kartu da se poklopi';
    }
    b.classList.toggle('ok', ok);
    v.textContent = txt;
    if (sg) sg.classList.toggle('ok', ok);
    const dw = $('calDialWrap'); if (dw) dw.classList.toggle('ok', ok);
  }
}

export function updRotLabel() {
  const mb = $('gMenuBtn'), mt = $('gMenuRotT');
  if (mb && mt) {
    mb.classList.toggle('rot', mapRot);
    mt.textContent = mapRot ? 'SMJER' : 'SJEVER';
    mb.setAttribute('aria-label', 'MENU · ' + (mapRot ? 'Po smjeru' : 'Po sjeveru') + ' (drži za promjenu)');
  }
  gSyncSmartLocBtn();
  updCalPill(); updCalMeta();
}

export function updDecl() {
  const p = me || map.getCenter(), d = wmmDecl(p.lat, p.lng);
  if (Math.abs(d - navState.declDeg) > 0.02) { navState.declDeg = d; applyHdg(); }
  updDeclBtn();
}

export function updDeclBtn() {
  const b = $('bDecl');
  if (b) b.textContent = 'Dekl. ' + (navState.declDeg >= 0 ? '+' : '−') + Math.abs(navState.declDeg).toFixed(1).replace('.', ',') + '° ' + (navState.declOn ? '✓' : '✗');
}

export function renderHdg() {
  const rDeg = Math.round(navState.hdg) % 360;
  if (rDeg !== navState.lastHdgTxt) {
    navState.lastHdgTxt = rDeg;
    const ht = $('gHdgTop');
    if (ht && (navState.gotOri || navState.gpsMode)) ht.textContent = brg(navState.hdg);
  }
  if (mapRot) applyMapRot(false);
  const el = meMarker && meMarker.getElement();
  if (el && el.firstChild && !(typeof gIsCarNavActive === 'function' && gIsCarNavActive())) {
    const b = map && typeof map.getBearing === 'function' ? map.getBearing() : 0;
    const arrowDeg = mapRot ? (navState.hdg - b) : (navState.rot - b);
    el.firstChild.style.transform = 'rotate(' + arrowDeg.toFixed(2) + 'deg)';
  }
  if (gRadProt) updateProtractorHeading();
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
  if (Date.now() < navState.dragHoldUntil) return;
  navState.rawHdg = ((h % 360) + 360) % 360;
  applyHdg(snap);
  if (typeof gHorizOnHeading === 'function') gHorizOnHeading(navState.hdg);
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
  map.on('rotate', () => {
    gSyncSmartLocBtn();
    const el = meMarker && meMarker.getElement();
    if (el && el.firstChild && !(typeof gIsCarNavActive === 'function' && gIsCarNavActive())) {
      const b = map && typeof map.getBearing === 'function' ? map.getBearing() : 0;
      const arrowDeg = mapRot ? (navState.hdg - b) : (navState.rot - b);
      el.firstChild.style.transform = 'rotate(' + arrowDeg.toFixed(2) + 'deg)';
    }
  });
  map.on('rotateend', () => {
    gSyncSmartLocBtn();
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
