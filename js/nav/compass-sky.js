// ViaPeak — Sky compass calibration (Sun, Shadow, Moon, Polaris), toggle & actions (Level 4)
import {
  navState,
  fmtSign,
  aimNote,
  calErr
} from './state.js';
import { t, getLang } from '../core/i18n.js';
import { calTick } from './audio.js';
import {
  setMapRot,
  updCalPill,
  updCalMeta,
  updRotLabel,
  compassListen
} from './compass-heading.js';
import {
  initCalDial,
  syncCalDial,
  setHdgOff,
  rawAim,
  calWalk
} from './compass-dial.js';
import {
  drawSunRay,
  syncCalSkyUi,
  gOpenCompassAlignPrompt
} from './compass-sky-ui.js';

export { drawSunRay, syncCalSkyUi, gOpenCompassAlignPrompt };

let compassSkyListenersBound = false;

export const sunAzPos = (lat, lng, dt) => HikeMath.calcSunPosition(lat, lng, dt);
export const moonAzPos = (lat, lng, dt) => HikeMath.calcMoonPosition(lat, lng, dt);
export const polarisAzPos = (lat, lng, dt) => HikeMath.calcPolarisPosition(lat, lng, dt);

export function gSkyOpts() {
  const ref = me || map.getCenter();
  return HikeMath.getSkyCalibrationOptions(ref.lat, ref.lng, new Date(), getLang());
}

function skyTargetLabel(kind) {
  if (kind === 'sun') return t('comp.skySun');
  if (kind === 'shadow') return t('comp.skyShadow');
  if (kind === 'moon') return t('comp.skyMoon');
  if (kind === 'polaris') return t('comp.skyPolaris');
  return t('comp.skyTarget');
}

export async function calAlignSky() {
  if (!navState.calSunSt || navState.calTarget == null) return;
  if (!navState.oriOn) await compassListen();
  if (!navState.calOn || !navState.calSunSt || navState.calTarget == null) return;
  if (!navState.gotOri || navState.gpsMode || Date.now() - navState.lastOri > 10000) {
    $('calHint').textContent = t('comp.calNoOri');
    return;
  }
  const ref = me || navState.calSunSt.ref || map.getCenter();
  const now = new Date();
  let az = navState.calTarget;
  if (navState.calSunSt.shadow === 'sun') az = sunAzPos(ref.lat, ref.lng, now).az;
  else if (navState.calSunSt.shadow === 'shadow') az = HikeMath.normAngle360(sunAzPos(ref.lat, ref.lng, now).az + 180);
  else if (navState.calSunSt.shadow === 'moon') az = moonAzPos(ref.lat, ref.lng, now).az;
  else if (navState.calSunSt.shadow === 'polaris') az = polarisAzPos(ref.lat, ref.lng, now).az;
  navState.calTarget = az;
  const aim = rawAim();
  if (navState.aimSd != null && navState.aimSd > 22) {
    $('calHint').textContent = t('comp.calMoving', { sd: Math.round(navState.aimSd) });
    return;
  }
  const off = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: az, rawHeadingDeg: aim, declDeg: navState.declDeg, declOn: navState.declOn });
  navState.calSkyAligned = true;
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, navState.calSunSt.shadow);
  setHdgOff(off, true, false, true);
  if (typeof calTick === 'function') calTick(true);
  $('calHint').textContent = t('comp.skyAlignedHint', {
    obj: skyTargetLabel(navState.calSunSt.shadow),
    az: Math.round(az),
    off: fmtSign(off),
    note: aimNote()
  });
  syncCalSkyUi();
  updCalMeta();
}

export function syncSkyListFor(kind) {
  const { opts } = gSkyOpts();
  navState.gSkyList = opts;
  const idx = opts.findIndex(o => o.k === kind);
  if (idx >= 0) navState.gSkyIdx = idx;
}

export function calMoon() {
  const ref = me || map.getCenter(), m = moonAzPos(ref.lat, ref.lng, new Date());
  if (m.alt < -1) { $('calHint').textContent = t('comp.skyMoonBelow', { alt: Math.round(m.alt) }); return; }
  if (m.alt > 68) { $('calHint').textContent = t('comp.skyMoonHigh', { alt: Math.round(m.alt) }); return; }
  const az = m.az; navState.calTarget = az; navState.calSkyAligned = false;
  syncSkyListFor('moon');
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, 'moon');
  syncCalSkyUi();
  updCalMeta();
  $('calHint').textContent = t('comp.skyMoonHint', { az: Math.round(az), alt: Math.round(m.alt) });
}

export function calPolaris() {
  const ref = me || map.getCenter();
  if (ref.lat < 5) { $('calHint').textContent = t('comp.skyPolarisSouth'); return; }
  const p = polarisAzPos(ref.lat, ref.lng, new Date()), az = p.az; navState.calTarget = az; navState.calSkyAligned = false;
  syncSkyListFor('polaris');
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, 'polaris');
  syncCalSkyUi();
  updCalMeta();
  $('calHint').textContent = t('comp.skyPolarisHint', { alt: Math.round(p.alt) });
}

export function calSun(shadow) {
  const ref = me || map.getCenter(), s = sunAzPos(ref.lat, ref.lng, new Date());
  if (shadow ? s.alt < 2 : s.alt < -1) {
    $('calHint').textContent = shadow ? t('comp.skySunLowShadow', { alt: Math.round(s.alt) }) : t('comp.skySunBelow');
    return;
  }
  if (shadow && s.alt > 78) { $('calHint').textContent = t('comp.skySunZenith', { alt: Math.round(s.alt) }); return; }
  if (!shadow && s.alt > 68) { $('calHint').textContent = t('comp.skySunHigh', { alt: Math.round(s.alt) }); return; }
  const az = HikeMath.normAngle360(s.az + (shadow ? 180 : 0)); navState.calTarget = az; navState.calSkyAligned = false;
  syncSkyListFor(shadow ? 'shadow' : 'sun');
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, shadow);
  syncCalSkyUi();
  updCalMeta();
  $('calHint').textContent = shadow
    ? t('comp.skyShadowHint', { az: Math.round(az) })
    : t('comp.skySunHint', { az: Math.round(az), alt: Math.round(s.alt) });
}

export function calSky(idx = 0) {
  const { opts } = gSkyOpts();
  navState.gSkyList = opts;
  if (!opts.length) { $('calHint').textContent = t('comp.skyNone'); syncCalSkyUi(); return; }
  navState.gSkyIdx = ((idx % opts.length) + opts.length) % opts.length;
  const cur = opts[navState.gSkyIdx];
  if (cur.k === 'sun') calSun(false);
  else if (cur.k === 'shadow') calSun(true);
  else if (cur.k === 'moon') calMoon();
  else calPolaris();
}

export function calReset() {
  navState.calDone = false; navState.calSavedOff = null; navState.calTarget = null; navState.calSkyAligned = false; navState.driftDeg = null; navState.gpsDiff = 0; navState.gpsBadN = 0; navState.walk = null;
  if (navState.calLine) { map.removeLayer(navState.calLine); navState.calLine = null; } if (navState.calPin) { map.removeLayer(navState.calPin); navState.calPin = null; } navState.calSunSt = null;
  syncCalSkyUi();
  setHdgOff(0, false, false, true);
  $('calHint').textContent = t('comp.calResetDone');
}

export function calToggle(on) {
  navState.calOn = on == null ? !navState.calOn : !!on;
  if (navState.calOn) {
    if (typeof gTerrain3dIsActive === 'function' && gTerrain3dIsActive() && typeof gTerrain3dExit === 'function') {
      gTerrain3dExit(true, true);
    }
    navState.calInitOff = navState.hdgOff;
    navState.calSkyAligned = false;
    sheet(); closeSearch(); $('ip').style.display = 'none'; $('nav').style.display = 'none';
    setRotOrig(0.5); compassListen(); if (!mapRot) setMapRot(true);
    if (me) map.setView(me, map.getZoom(), { animate: false, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    else if (map.clearFollowPadding) map.clearFollowPadding();
    $('calHint').textContent = (typeof gTouchMode !== 'undefined' && gTouchMode) ? t('comp.calHintTouch') : t('comp.calHintGlove');
  } else {
    if (me && locLock) { setRotOrig(0.68); centerOnMe(map.getZoom(), false); }
    else if (mapRot) { setRotOrig(0.68); }
    if (info.textContent.trim()) $('ip').style.display = 'block';
    if (navState.navT) $('nav').style.display = 'flex';
    const wasAligned = navState.calSkyAligned || Math.abs(navState.hdgOff - navState.calInitOff) >= 0.5 || (navState.calTarget != null && !navState.calSunSt && Math.abs(calErr()) <= 4);
    if (navState.calLine) { map.removeLayer(navState.calLine); navState.calLine = null; } if (navState.calPin) { map.removeLayer(navState.calPin); navState.calPin = null; } navState.calSunSt = null;
    navState.walk = null;
    navState.calTarget = null;
    navState.calSkyAligned = false;
    if (wasAligned) { navState.calDone = true; navState.calSavedOff = navState.hdgOff; navState.driftDeg = null; }
  }
  $('sight').style.display = navState.calOn ? 'block' : 'none';
  $('calBar').style.display = navState.calOn ? 'block' : 'none';
  syncCalSkyUi();
  if (navState.calOn) { initCalDial(); requestAnimationFrame(() => syncCalDial()); }
  updRotLabel();
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
}

export function gStartStandardCompassCal() {
  sheet();
  if (typeof gObjPick !== 'undefined') gObjPick = false;
  calToggle(true);
  const hint = $('calHint');
  if (hint) {
    hint.textContent = (typeof gTouchMode !== 'undefined' && gTouchMode) ? t('comp.calStdTouch') : t('comp.calStdGlove');
  }
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function gStartWalkCompassCal() {
  sheet();
  if (typeof gObjPick !== 'undefined') gObjPick = false;
  calToggle(true);
  setTimeout(() => calWalk(), 80);
}

export function gStartSkyCompassCal() {
  sheet();
  if (typeof gObjPick !== 'undefined') gObjPick = false;
  calToggle(true);
  setTimeout(() => calSky(0), 80);
}

export function gDismissCalPill(permanent = false) {
  if (permanent) {
    navState.gCalPillHidePerm = true;
    try { localStorage.setItem('hike_cal_pill_hide', '1'); } catch (e) {}
  } else {
    navState.gCalPillHideSess = true;
  }
  sheet();
  updCalPill();
  if (typeof gTickHud === 'function') gTickHud();
}

export function gToggleCalPillReminder() {
  navState.gCalPillHidePerm = !navState.gCalPillHidePerm;
  if (!navState.gCalPillHidePerm) navState.gCalPillHideSess = false;
  try { localStorage.setItem('hike_cal_pill_hide', navState.gCalPillHidePerm ? '1' : '0'); } catch (e) {}
  updCalPill();
}

export function initCompassSkyListeners() {
  if (compassSkyListenersBound) return;
  compassSkyListenersBound = true;
  map.on('zoomend', () => {
    if (navState.calOn && navState.calSunSt) drawSunRay(navState.calSunSt.ref, navState.calSunSt.az, navState.calSunSt.shadow);
  });
}
