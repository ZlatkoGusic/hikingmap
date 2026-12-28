// ViaPeak — Compass calibration dial, offset, declination toggle, object & walk alignment (Level 3)
import {
  navState,
  DIAL_STEP,
  norm180,
  fmtSign,
  aimNote
} from './state.js';
import { t } from '../core/i18n.js';
import { unlockTick, calTick } from './audio.js';
import { updRotLabel, updDeclBtn, applyHdg } from './compass-heading.js';

let calDialListenersBound = false;

export function initCalDial() {
  const trkEl = $('calInner'); if (!trkEl || trkEl.childElementCount) return;
  trkEl.style.width = (360 * DIAL_STEP) + 'px';
  const frag = document.createDocumentFragment();
  for (let d = -180; d <= 180; d++) {
    const x = (d + 180) * DIAL_STEP, tick = document.createElement('i');
    tick.style.left = x + 'px';
    if (d % 15 === 0) {
      tick.className = 'm15';
      const lb = document.createElement('b'); lb.style.left = x + 'px';
      lb.textContent = (d > 0 ? '+' : '') + d + '°'; frag.appendChild(lb);
    } else if (d % 5 === 0) tick.className = 'm5';
    frag.appendChild(tick);
  }
  trkEl.appendChild(frag);
}

export function syncCalDial() {
  const w = $('calWheel'); if (!w) return;
  navState.dialSync = true; navState.lastDialDeg = Math.round(navState.hdgOff);
  w.scrollLeft = (navState.hdgOff + 180) * DIAL_STEP;
  requestAnimationFrame(() => { navState.dialSync = false; });
}

export function setHdgOff(v, fromRef = false, fromDial = false, snapHdg = false) {
  navState.hdgOff = norm180(fromDial ? Math.round(v) : Math.round(v * 10) / 10);
  if (fromRef) { navState.calDone = true; navState.calSavedOff = navState.hdgOff; navState.driftDeg = null; navState.gpsDiff = 0; navState.gpsBadN = 0; }
  try { localStorage.setItem('hike_hdgOff', String(navState.hdgOff)); } catch (e) {}
  if (!fromDial) syncCalDial();
  updRotLabel(); applyHdg(fromDial || snapHdg);
}

export function cmean(a) {
  let sn = 0, cs = 0;
  a.forEach(x => { sn += Math.sin(rad(x)); cs += Math.cos(rad(x)); });
  const n = a.length || 1;
  return { m: (deg(Math.atan2(sn, cs)) + 360) % 360, sd: deg(Math.sqrt(-2 * Math.log(Math.max(Math.hypot(sn, cs) / n, 1e-6)))) };
}

export function rawAim() {
  const t0 = Date.now(), b = navState.rawBuf.filter(x => t0 - x[0] < 1000);
  if (b.length < 3) { navState.aimSd = null; return navState.rawHdg; }
  const r = cmean(b.map(x => x[1])); navState.aimSd = r.sd; return r.m;
}

export function toggleDecl() {
  navState.declOn = !navState.declOn;
  try { localStorage.setItem('hike_decl', navState.declOn ? '1' : '0'); } catch (e) {}
  if (navState.calDone) {
    navState.hdgOff = norm180(Math.round((navState.hdgOff + (navState.declOn ? -navState.declDeg : navState.declDeg)) * 10) / 10);
    navState.calSavedOff = navState.hdgOff;
    try { localStorage.setItem('hike_hdgOff', String(navState.hdgOff)); } catch (e) {}
    syncCalDial(); updRotLabel();
  }
  updDeclBtn(); applyHdg();
  $('calHint').textContent = (navState.declOn ? t('comp.declOnMsg', { val: fmtSign(navState.declDeg) }) : t('comp.declOffMsg')) + (navState.calDone ? t('comp.declKept') : '');
}

export function calAlignTo(p) {
  if (!me) { $('calHint').textContent = t('comp.calNoGpsObj'); return; }
  if (!navState.gotOri || navState.gpsMode || Date.now() - navState.lastOri > 10000) { $('calHint').textContent = t('comp.calNoOri'); return; }
  const d = dist(me, p), tb = bearing(me, p), exp = deg(Math.atan((navState.meAcc || 10) / d));
  if (d < 150) { $('calHint').textContent = t('comp.calObjTooClose', { dist: fmtD(d) }); return; }
  map.panTo(me, { animate: false }); navState.calTarget = tb;
  if (navState.calLine) map.removeLayer(navState.calLine);
  navState.calLine = L.polyline([me, p], { color: '#6b8f4e', weight: 2.5, dashArray: '5 5', opacity: .9 }).addTo(map);
  const aim = rawAim(); if (navState.aimSd != null && navState.aimSd > 12) { $('calHint').textContent = t('comp.calMoving', { sd: Math.round(navState.aimSd) }); return; }
  const off = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: tb, rawHeadingDeg: aim, declDeg: navState.declDeg, declOn: navState.declOn });
  setHdgOff(off, true, false, true);
  $('calHint').textContent = t('comp.calAlignedObj', { dist: fmtD(d), brg: brg(tb), err: exp.toFixed(1), note: aimNote() });
  const f = L.circleMarker(p, { radius: 13, color: '#6b8f4e', weight: 2.5, fill: false }).addTo(map);
  setTimeout(() => map.removeLayer(f), 1400);
}

export function calWalk() {
  if (!me) { $('calHint').textContent = t('comp.calWalkNoGps'); return; }
  navState.walk = { g: [], r: [], t0: Date.now() };
  $('calHint').textContent = t('comp.calWalkStart');
}

export function walkSample(c) {
  if (Date.now() - navState.walk.t0 > 60000) { navState.walk = null; $('calHint').textContent = t('comp.calWalkTimeout'); return; }
  if (c.heading == null || isNaN(c.heading) || c.speed == null || c.speed < 1.2 || (c.accuracy != null && c.accuracy > 25) || Date.now() - navState.lastOri > 5000) return;
  navState.walk.g.push(c.heading); navState.walk.r.push(rawAim()); if (navState.walk.g.length > 8) { navState.walk.g.shift(); navState.walk.r.shift(); }
  if (navState.walk.g.length < 8) { $('calHint').textContent = t('comp.calWalkProg', { n: navState.walk.g.length }); return; }
  const G = cmean(navState.walk.g), Rw = cmean(navState.walk.r);
  if (G.sd > 8 || Rw.sd > 8) { $('calHint').textContent = t('comp.calWalkUnsteady', { sd: Math.round(Math.max(G.sd, Rw.sd)) }); return; }
  navState.calTarget = null;
  const off = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: G.m, rawHeadingDeg: Rw.m, declDeg: navState.declDeg, declOn: navState.declOn });
  setHdgOff(off, true, false, true); navState.walk = null;
  $('calHint').textContent = t('comp.calWalkDone', { brg: brg(G.m), sd: G.sd.toFixed(1) });
}

export function initCalDialListeners() {
  if (calDialListenersBound) return;
  const w = $('calWheel');
  if (!w) return;
  calDialListenersBound = true;
  w.addEventListener('scroll', () => {
    if (navState.dialSync || !navState.calOn) return;
    const v = Math.max(-180, Math.min(180, Math.round(w.scrollLeft / DIAL_STEP) - 180));
    if (v !== navState.lastDialDeg) {
      navState.lastDialDeg = v; navState.dragHoldUntil = Date.now() + 1200;
      if (!navState.calSunSt) navState.calTarget = null;
      calTick(v % 5 === 0);
      setHdgOff(v, false, true);
    }
  }, { passive: true });
  w.addEventListener('wheel', e => { e.preventDefault(); w.scrollLeft += (e.deltaX || e.deltaY) * 0.4; }, { passive: false });
  let md = false, sx = 0, sl = 0;
  w.addEventListener('pointerdown', e => { unlockTick(); if (e.pointerType !== 'mouse') return; md = true; sx = e.clientX; sl = w.scrollLeft; w.setPointerCapture(e.pointerId); });
  w.addEventListener('touchstart', unlockTick, { passive: true });
  w.addEventListener('pointermove', e => { if (!md) return; w.scrollLeft = sl - (e.clientX - sx); });
  w.addEventListener('pointerup', () => { md = false; }); w.addEventListener('pointercancel', () => { md = false; });
}
