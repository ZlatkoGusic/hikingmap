// ViaPeak — Compass HUD buttons, calibration pill & north-alignment UI helpers (Level 1)
import { navState, fmtSign, calErr } from './state.js';

let lastLocTransform = '';
let lastLocState = '';
let lastLocBearing = '';
let lastLocRot = null;
let lastLocOn = null;
let lastLocRotated = null;
let lastLocLabel = '';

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
  if (rotTransform !== lastLocTransform) {
    lastLocTransform = rotTransform;
    const needleFree = $('tLocNeedleFree');
    if (needleFree) needleFree.setAttribute('transform', rotTransform);
    const needleFollow = $('tLocNeedleFollow');
    if (needleFollow) needleFollow.setAttribute('transform', rotTransform);
  }
  if (lb) {
    const brgStr = String(Math.round(b));
    if (st.state !== lastLocState || lb.dataset.state !== st.state) {
      lastLocState = st.state;
      lb.dataset.state = st.state;
    }
    if (brgStr !== lastLocBearing) {
      lastLocBearing = brgStr;
      lb.dataset.bearing = brgStr;
    }
    const isRot = st.state === 'follow-heading';
    const isLocOn = st.state === 'follow-north';
    const isRotated = !!st.isRotated;
    if (isRot !== lastLocRot) { lastLocRot = isRot; lb.classList.toggle('rot', isRot); }
    if (isLocOn !== lastLocOn) { lastLocOn = isLocOn; lb.classList.toggle('loc-on', isLocOn); }
    if (isRotated !== lastLocRotated) { lastLocRotated = isRotated; lb.classList.toggle('rotated', isRotated); }
    if (st.label !== lastLocLabel) {
      lastLocLabel = st.label;
      lb.setAttribute('aria-label', st.label);
      lb.setAttribute('title', st.label);
    }
  }
}

export const gSyncNorthBtn = gSyncSmartLocBtn;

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

export function updDeclBtn() {
  const b = $('bDecl');
  if (b) b.textContent = 'Dekl. ' + (navState.declDeg >= 0 ? '+' : '−') + Math.abs(navState.declDeg).toFixed(1).replace('.', ',') + '° ' + (navState.declOn ? '✓' : '✗');
}
