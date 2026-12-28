// ViaPeak — Compass HUD buttons, calibration pill & north-alignment UI helpers (Level 1)
import { navState, fmtSign, calErr } from './state.js';
import { t, getLang } from '../core/i18n.js';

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
        label: ''
      };
  const locLbl = t('comp.locState.' + st.state);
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
    if (locLbl !== lastLocLabel) {
      lastLocLabel = locLbl;
      lb.setAttribute('aria-label', locLbl);
      lb.setAttribute('title', locLbl);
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
        dismissedSession: navState.gCalPillHideSess,
        lang: getLang()
      })
    : { visible: false, warn: false, text: '' };
  if (!st.visible) {
    pill.style.display = 'none';
    return;
  }
  pill.style.display = 'flex';
  pill.classList.toggle('warn', !!st.warn);
  if (txt) {
    txt.textContent = (st.warn && navState.driftDeg != null)
      ? t('comp.calPillWarn', { val: fmtSign(navState.driftDeg) })
      : t('comp.calPillNeed');
  }
}

export function updCalMeta() {
  const b = $('calBadge'), v = $('calVal'), sg = $('sight');
  const err = calErr();
  if (b && v) {
    let ok = false, txt = '';
    if (navState.calTarget != null && navState.calSunSt) {
      const nm = {
        sun: t('comp.skySun'),
        shadow: t('comp.skyShadow'),
        moon: t('comp.skyMoon'),
        polaris: t('comp.skyPolaris')
      }[navState.calSunSt.shadow] || t('comp.skyTarget');
      const e = Math.round(err);
      ok = !!navState.calSkyAligned;
      if (ok) {
        txt = t('comp.calAlignedBadge', { obj: nm, az: Math.round(navState.calTarget), off: fmtSign(navState.hdgOff) });
      } else if (navState.gotOri && !navState.gpsMode) {
        txt = t('comp.calSkyLiveBadge', { obj: nm, az: Math.round(navState.calTarget), hdg: Math.round(navState.hdg), err: fmtSign(e) });
      } else {
        txt = t('comp.calSkyAimBadge', { obj: nm, az: Math.round(navState.calTarget) });
      }
    } else if (navState.calTarget != null) {
      const e = Math.round(err);
      ok = Math.abs(e) <= 2;
      txt = ok ? t('comp.calMapAligned') : t('comp.calTargetOff', { deg: Math.abs(e), dir: e > 0 ? t('comp.dirLeft') : t('comp.dirRight') });
    } else if (navState.calSavedOff != null && navState.calDone) {
      const e = Math.round(err);
      ok = Math.abs(e) <= 2;
      txt = ok ? t('comp.calMapAligned') : t('comp.calShiftedOff', { deg: Math.abs(e), dir: e > 0 ? t('comp.dirRight') : t('comp.dirLeft') });
    } else {
      ok = false;
      txt = navState.hdgOff
        ? t('comp.calTurnedOff', { deg: Math.abs(navState.hdgOff), dir: navState.hdgOff > 0 ? t('comp.dirRight') : t('comp.dirLeft') })
        : t('comp.calTurnHint');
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
    mt.textContent = mapRot ? t('comp.rotHeadingShort') : t('comp.rotNorthShort');
    mb.setAttribute('aria-label', t('comp.menuRotAria', { mode: mapRot ? t('comp.headingUp') : t('comp.northUp') }));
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
  if (!b) return;
  const numStr = Math.abs(navState.declDeg).toFixed(1);
  const dec = getLang() === 'en' ? numStr : numStr.replace('.', ',');
  const val = (navState.declDeg >= 0 ? '+' : '−') + dec + '°';
  b.textContent = t('comp.declBtn', { val, state: navState.declOn ? '✓' : '✗' });
}
