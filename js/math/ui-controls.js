// ViaPeak — Glove D-pad search navigation, Touch Mode contextual buttons & Compass pill state machines
import { mt } from './tools-i18n.js';

/**
 * Pure 3-zone D-pad navigation state machine for Glove Mode search:
 * vertical order = 'kbd' (typing place, top priority) -> 'cats' (quick categories below) -> 'sr' (results list).
 */
export function stepGloveSearchNav(state, key, opts) {
  const catCount = Math.max(1, Number(opts && opts.catCount) || 6);
  const catCols = Math.max(1, Number(opts && opts.catCols) || 3);
  const kbdRows = Math.max(1, Number(opts && opts.kbdRows) || 6);
  const kbdCols = Math.max(1, Number(opts && opts.kbdCols) || 8);
  const srCount = Math.max(0, Number(opts && opts.srCount) || 0);

  let zone = (state && state.zone) || 'kbd';
  let prevZone = (state && state.prevZone) === 'cats' ? 'cats' : 'kbd';
  let catIdx = Math.max(0, Math.min(catCount - 1, Number(state && state.catIdx) || 0));
  let kr = Math.max(0, Math.min(kbdRows - 1, Number(state && state.kr) || 0));
  let kc = Math.max(0, Math.min(kbdCols - 1, Number(state && state.kc) || 0));
  let srIdx = srCount > 0 ? Math.max(0, Math.min(srCount - 1, Number(state && state.srIdx) || 0)) : 0;

  if (key === 'back') {
    if (zone === 'sr') {
      return { action: 'move', zone: prevZone, prevZone, catIdx, kr, kc, srIdx: 0 };
    }
    return { action: 'close', zone, prevZone, catIdx, kr, kc, srIdx };
  }

  if (zone === 'kbd') {
    if (key === 'left') {
      kc = (kc + kbdCols - 1) % kbdCols;
    } else if (key === 'right') {
      kc = (kc + 1) % kbdCols;
    } else if (key === 'down') {
      if (kr < kbdRows - 1) {
        kr += 1;
      } else {
        zone = 'cats';
        catIdx = Math.min(catCount - 1, Math.floor((kc * catCols) / kbdCols));
      }
    } else if (key === 'up') {
      if (kr > 0) {
        kr -= 1;
      } else if (srCount > 0) {
        prevZone = 'kbd';
        zone = 'sr';
        srIdx = 0;
      } else {
        const lastRowStart = Math.floor((catCount - 1) / catCols) * catCols;
        const col = Math.min(catCols - 1, Math.floor((kc * catCols) / kbdCols));
        zone = 'cats';
        catIdx = Math.min(catCount - 1, lastRowStart + col);
      }
    }
    return { action: 'move', zone, prevZone, catIdx, kr, kc, srIdx };
  }

  if (zone === 'cats') {
    if (key === 'left') {
      catIdx = (catIdx - 1 + catCount) % catCount;
    } else if (key === 'right') {
      catIdx = (catIdx + 1) % catCount;
    } else if (key === 'up') {
      if (catIdx - catCols >= 0) {
        catIdx -= catCols;
      } else {
        zone = 'kbd';
        kr = kbdRows - 1;
        kc = Math.min(kbdCols - 1, Math.floor(((catIdx % catCols) * kbdCols) / catCols));
      }
    } else if (key === 'down') {
      if (catIdx + catCols < catCount) {
        catIdx += catCols;
      } else if (srCount > 0) {
        prevZone = 'cats';
        zone = 'sr';
        srIdx = 0;
      } else {
        zone = 'kbd';
        kr = 0;
        kc = Math.min(kbdCols - 1, Math.floor(((catIdx % catCols) * kbdCols) / catCols));
      }
    }
    return { action: 'move', zone, prevZone, catIdx, kr, kc, srIdx };
  }

  // zone === 'sr'
  if (srCount === 0) {
    return { action: 'move', zone: prevZone, prevZone, catIdx, kr, kc, srIdx: 0 };
  }
  if (key === 'up') {
    if (srIdx <= 0) {
      zone = prevZone;
      srIdx = 0;
    } else {
      srIdx -= 1;
    }
  } else if (key === 'down') {
    if (srIdx >= srCount - 1) {
      zone = prevZone;
      srIdx = 0;
    } else {
      srIdx += 1;
    }
  }
  return { action: 'move', zone, prevZone, catIdx, kr, kc, srIdx };
}

/**
 * Resolves the contextual icon and accessible label for the Touch Mode
 * action button (#tOkBtn). Glove Mode keeps its physical "OK" label.
 *
 * @param {object} [opts]
 * @returns {{ kind: 'pin'|'plus'|'check', label: string }}
 */
export function getTouchOkButtonState(opts) {
  const o = opts || {};
  const l = o.lang || 'bs';
  if (o.isMenuOpen || o.isSheetOpen || o.isSearchOpen || o.isCalOn || o.isObjPick) {
    return { kind: 'check', label: mt('uc.okConfirm', l) };
  }
  if (o.snapped) {
    return { kind: 'check', label: mt('uc.okOpenSnap', l) };
  }
  if (o.hasPickCb) {
    if (o.isMarkMode) return { kind: 'plus', label: mt('uc.okPlaceMk', l) };
    return { kind: 'check', label: mt('uc.okConfirmPt', l) };
  }
  if (o.mode === 'route' || o.mode === 'routeplan') return { kind: 'plus', label: mt('uc.okAddRt', l) };
  if (o.mode === 'measure') return { kind: 'plus', label: mt('uc.okAddMsr', l) };
  if (o.mode === 'radius') return { kind: 'plus', label: mt('uc.okSetRad', l) };
  if (o.mode === 'bearing') return { kind: 'check', label: mt('uc.okBearing', l) };
  if (o.mode === 'elev') return { kind: 'check', label: mt('uc.okElev', l) };
  return { kind: 'pin', label: mt('uc.okCrossAct', l) };
}

/**
 * Resolves the state of the single Red Back / Exit button (#tBackBtn)
 * in Touch Mode across menus, sheets, search, map tools, and calibration.
 *
 * @param {object} [opts]
 * @returns {{ kind: 'hidden'|'back', label: string }}
 */
export function getTouchActionButtonState(opts) {
  const o = opts || {};
  const l = o.lang || 'bs';
  if (o.isOffOpen) return { kind: 'back', label: mt('uc.actOff', l) };
  if (o.isHorizOpen) return { kind: 'back', label: mt('uc.actHoriz', l) };
  if (o.isMenuOpen) return { kind: 'back', label: o.menuCanPop ? mt('uc.actMenuBack', l) : mt('uc.actMenuClose', l) };
  if (o.isSheetOpen) return { kind: 'back', label: mt('uc.actSheet', l) };
  if (o.isSearchOpen) return { kind: 'back', label: mt('uc.actSearch', l) };
  if (o.isObjPick) return { kind: 'back', label: mt('uc.actObj', l) };
  if (o.isCalOn) return { kind: 'back', label: mt('uc.actCal', l) };
  if (o.hasInfo) return { kind: 'back', label: mt('uc.actInfo', l) };
  if (o.hasTool) return { kind: 'back', label: mt('uc.actTool', l) };
  if (o.hasNav) return { kind: 'back', label: mt('uc.actNav', l) };
  if (o.hasDrawings) return { kind: 'back', label: mt('uc.actDraw', l) };
  return { kind: 'hidden', label: '' };
}

/**
 * Resolves the contextual state of the Touch Mode Ruler / Confirm button
 * (#tOkBtn): acts as a Ruler menu toggle on idle map, menus, sheets, search,
 * and route dock; switches to Confirm (✓ / +) ONLY while actively aiming a
 * map tool, calibration, or snapped target under the crosshair.
 *
 * @param {object} [opts]
 * @returns {{ kind: 'ruler'|'plus'|'check', action: 'menu'|'confirm', label: string }}
 */
export function getTouchToolButtonState(opts) {
  const o = opts || {};
  const l = o.lang || 'bs';
  if (o.isMenuOpen || o.isSheetOpen || o.isSearchOpen || o.isDockOpen || o.isOffOpen || o.isHorizOpen) {
    return { kind: 'ruler', action: 'menu', label: mt('uc.toolMenu', l) };
  }
  if (o.isObjPick) return { kind: 'check', action: 'confirm', label: mt('uc.toolObj', l) };
  if (o.isCalOn) return { kind: 'check', action: 'confirm', label: mt('uc.toolCal', l) };
  if (o.snapped) return { kind: 'check', action: 'confirm', label: mt('uc.okOpenSnap', l) };
  if (o.hasPickCb) {
    if (o.isMarkMode) return { kind: 'plus', action: 'confirm', label: mt('uc.toolMk', l) };
    return { kind: 'check', action: 'confirm', label: mt('uc.toolPt', l) };
  }
  if (o.mode === 'route' || o.mode === 'routeplan') return { kind: 'plus', action: 'confirm', label: mt('uc.toolRt', l) };
  if (o.mode === 'measure') return { kind: 'plus', action: 'confirm', label: mt('uc.toolMsr', l) };
  if (o.mode === 'radius') return { kind: 'plus', action: 'confirm', label: mt('uc.toolRad', l) };
  if (o.mode === 'bearing') return { kind: 'check', action: 'confirm', label: mt('uc.toolBrg', l) };
  if (o.mode === 'elev') return { kind: 'check', action: 'confirm', label: mt('uc.toolElev', l) };
  return { kind: 'ruler', action: 'menu', label: mt('uc.toolMenu', l) };
}

/**
 * Pure visibility/text state machine for the main-screen "Poravnaj kompas" pill (#calPill).
 * Respects both permanent ("Ne prikazuj ponovo") and current-session dismissals.
 */
export function computeCompassPillState(opts = {}) {
  const l = opts.lang || 'bs';
  const mapRot = Boolean(opts.mapRot);
  const calOn = Boolean(opts.calOn);
  const calDone = Boolean(opts.calDone);
  const dismissedPermanently = Boolean(opts.dismissedPermanently);
  const dismissedSession = Boolean(opts.dismissedSession);
  if (!mapRot || calOn || dismissedPermanently || dismissedSession) {
    return { visible: false, warn: false, text: '' };
  }
  const driftDeg = opts.driftDeg != null && Number.isFinite(Number(opts.driftDeg))
    ? Number(opts.driftDeg)
    : null;
  const sensAcc = opts.sensAcc != null && Number.isFinite(Number(opts.sensAcc))
    ? Number(opts.sensAcc)
    : null;
  const badAcc = !calDone && sensAcc != null && (sensAcc < 0 || sensAcc > 35);
  if (driftDeg != null) {
    const r = Math.round(driftDeg);
    const signed = (r > 0 ? '+' : '') + r + '°';
    return { visible: true, warn: true, text: mt('uc.calDrift', l, { val: signed }) };
  }
  if (badAcc) {
    return { visible: true, warn: true, text: mt('uc.calNeed', l) };
  }
  if (calDone) {
    return { visible: true, warn: false, text: mt('uc.calDone', l) };
  }
  return { visible: false, warn: false, text: '' };
}
