// ViaPeak — Pure UI state machines, Touch/Glove controls, menus, OLED/WakeLock, themes & Radius panel helpers

import { APP_THEMES } from './constants.js';

/**
 * Returns a human-readable Bosnian label for the currently active map tool,
 * or null when no tool / pick mode / calibration is active.
 */
export function getActiveToolLabel(state) {
  if (!state) return null;
  if (state.objPick || state.calOn) return 'Kalibracija';
  if (state.markMode) return 'Dodaj marker';
  if (state.pickCb) return 'Odabir tačke';
  const map = {
    bearing: 'Azimut',
    measure: 'Mjerenje',
    elev: 'Visina',
    radius: 'Radius',
    route: 'Planiraj rutu'
  };
  return (state.mode && map[state.mode]) || null;
}

/**
 * Resolves what pressing MENU should do given current menu visibility and submenu depth.
 * When on a submenu (e.g. OK quick menu), MENU returns to the Main Menu instead of closing.
 */
export function resolveMenuButtonAction(isMenuOpen, stackDepth) {
  if (!isMenuOpen) return 'open_main';
  if (Number(stackDepth) > 0) return 'return_main';
  return 'close';
}

/**
 * Resolves what pressing BACK should do inside an open menu.
 * From the OK quick menu (top-level 'cross' stack), BACK closes the menu directly
 * back to the map instead of falling into the Main Menu.
 */
export function resolveMenuBackAction(stack) {
  if (!Array.isArray(stack) || stack.length === 0) return 'close';
  if (stack.length === 1 && stack[0] && stack[0].id === 'cross') return 'close';
  return 'pop';
}

/**
 * Resolves pointer/touch release on the one-handed slide menu.
 */
export function resolveMenuSlideRelease(opts) {
  const dx = Number(opts && opts.dx) || 0;
  const dy = Number(opts && opts.dy) || 0;
  const hoveredIdx = opts && typeof opts.hoveredIdx === 'number' ? opts.hoveredIdx : -1;
  const scrollable = Boolean(opts && opts.scrollable);
  const moved = Boolean(opts && opts.moved);

  if (dx > 64 && Math.abs(dx) > Math.abs(dy) * 1.35) {
    return { action: 'close' };
  }
  if (hoveredIdx >= 0 && (!scrollable || !moved)) {
    return { action: 'select', idx: hoveredIdx };
  }
  return { action: 'none' };
}

/**
 * Determines whether the app should keep Screen Wake Lock active.
 * Always holds Wake Lock while visible if keepAwake is enabled, OR whenever
 * recording, live navigation, or A->B route tracking is active.
 */
export function shouldHoldWakeLock(state) {
  if (!state || !state.isVisible) return false;
  return Boolean(state.keepAwake || state.isRecording || state.isNavigating || state.isRouting || state.isDownloading);
}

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
 * Determines whether the bottom `#gStatus` strip (`RUTA ...`) should be hidden
 * during active route navigation (`car`, `trail`, `foot`) so it does not duplicate
 * the top `#nav` card. Keeps the strip visible for transient alerts (SOS/compass),
 * active map tools, track recording, crosshair snaps, or direct marker nav.
 */
export function shouldHideCarNavStatusStrip(opts) {
  if (!opts || !opts.navActive) return false;
  const pf = opts.navProfile;
  if (pf !== 'car' && pf !== 'trail' && pf !== 'foot') return false;
  if (opts.hasTransientToast || opts.hasActiveTool || opts.isRecording || opts.hasSnap) return false;
  return true;
}

/**
 * Decides whether Auto-OLED battery saver should engage after inactivity.
 * Active during hiking/walking route navigation or unpaused track recording;
 * disabled in Car profile, when overlays are open, off-trail, or approaching a turn.
 */
export function shouldAutoOled(state) {
  if (!state || state.enabled === false) return false;
  if (!state.isVisible || state.oledOn || state.overlayOpen) return false;
  const activeRec = Boolean(state.isRecording && !state.isRecPaused);
  const activeFootNav = Boolean(state.isRouteNav && state.profile !== 'car');
  if (!activeRec && !activeFootNav) return false;
  if (state.isOffTrail) return false;
  if (state.turnUrgency === 'approach' || state.turnUrgency === 'imminent') return false;
  const timeoutMs = Number(state.timeoutMs) > 0 ? Number(state.timeoutMs) : 45000;
  return Number(state.idleMs) >= timeoutMs;
}

/**
 * Decides whether an active OLED screen should automatically wake back to the map
 * when approaching a junction or drifting off-trail (firing at most once per turn/event).
 */
export function shouldWakeOledForNav(state) {
  if (!state || !state.oledOn) return { wake: false, reason: null };
  if (state.isOffTrail && !state.lastWokeOffTrail) {
    return { wake: true, reason: 'off-trail' };
  }
  if (
    (state.turnUrgency === 'approach' || state.turnUrgency === 'imminent') &&
    Number.isInteger(state.turnIdx) &&
    state.turnIdx >= 0 &&
    state.turnIdx !== state.lastWokeTurnIdx
  ) {
    return { wake: true, reason: 'turn' };
  }
  return { wake: false, reason: null };
}

/**
 * Decides whether hiding/locking the screen should immediately emit a warning
 * tone + vibration + alert card because GPS recording or navigation will pause.
 */
export function shouldWarnOnBackground(state) {
  if (!state || !state.isHidden) return false;
  const activeRec = Boolean(state.isRecording && !state.isRecPaused);
  return activeRec || Boolean(state.isNavigating);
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
  if (o.isMenuOpen || o.isSheetOpen || o.isSearchOpen || o.isCalOn || o.isObjPick) {
    return { kind: 'check', label: 'Potvrdi' };
  }
  if (o.snapped) {
    return { kind: 'check', label: 'Otvori ili potvrdi označeno' };
  }
  if (o.hasPickCb) {
    if (o.isMarkMode) return { kind: 'plus', label: 'Postavi marker ovdje' };
    return { kind: 'check', label: 'Potvrdi odabranu tačku' };
  }
  if (o.mode === 'route') return { kind: 'plus', label: 'Dodaj tačku rute' };
  if (o.mode === 'measure') return { kind: 'plus', label: 'Dodaj tačku mjerenja' };
  if (o.mode === 'radius') return { kind: 'plus', label: 'Postavi tačku kruga' };
  if (o.mode === 'bearing') return { kind: 'check', label: 'Izmjeri azimut do tačke' };
  if (o.mode === 'elev') return { kind: 'check', label: 'Prikaži visinu tačke' };
  return { kind: 'pin', label: 'Akcije za tačku pod krstićem' };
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
  if (o.isOffOpen) return { kind: 'back', label: 'Zatvori offline mape' };
  if (o.isHorizOpen) return { kind: 'back', label: 'Zatvori horizont' };
  if (o.isMenuOpen) return { kind: 'back', label: o.menuCanPop ? 'Nazad u prethodni meni' : 'Zatvori meni' };
  if (o.isSheetOpen) return { kind: 'back', label: 'Zatvori prozor' };
  if (o.isSearchOpen) return { kind: 'back', label: 'Zatvori pretragu' };
  if (o.isObjPick) return { kind: 'back', label: 'Odustani od objekta' };
  if (o.isCalOn) return { kind: 'back', label: 'Zatvori kalibraciju' };
  if (o.hasInfo) return { kind: 'back', label: 'Zatvori informacije' };
  if (o.hasTool) return { kind: 'back', label: 'Izađi iz alata' };
  if (o.hasNav) return { kind: 'back', label: 'Prekini navigaciju' };
  if (o.hasDrawings) return { kind: 'back', label: 'Ukloni crtež ili trag' };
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
  if (o.isMenuOpen || o.isSheetOpen || o.isSearchOpen || o.isDockOpen || o.isOffOpen || o.isHorizOpen) {
    return { kind: 'ruler', action: 'menu', label: 'Alati za tačku pod krstićem' };
  }
  if (o.isObjPick) return { kind: 'check', action: 'confirm', label: 'Potvrdi objekat pod krstićem' };
  if (o.isCalOn) return { kind: 'check', action: 'confirm', label: 'Potvrdi kalibraciju i izađi' };
  if (o.snapped) return { kind: 'check', action: 'confirm', label: 'Otvori ili potvrdi označeno' };
  if (o.hasPickCb) {
    if (o.isMarkMode) return { kind: 'plus', action: 'confirm', label: 'Postavi marker pod krstićem' };
    return { kind: 'check', action: 'confirm', label: 'Potvrdi tačku pod krstićem' };
  }
  if (o.mode === 'route') return { kind: 'plus', action: 'confirm', label: 'Dodaj tačku rute pod krstićem' };
  if (o.mode === 'measure') return { kind: 'plus', action: 'confirm', label: 'Dodaj tačku mjerenja pod krstićem' };
  if (o.mode === 'radius') return { kind: 'plus', action: 'confirm', label: 'Postavi tačku kruga pod krstićem' };
  if (o.mode === 'bearing') return { kind: 'check', action: 'confirm', label: 'Izmjeri azimut do krstića' };
  if (o.mode === 'elev') return { kind: 'check', action: 'confirm', label: 'Prikaži visinu pod krstićem' };
  return { kind: 'ruler', action: 'menu', label: 'Alati za tačku pod krstićem' };
}

export function resolveAppTheme(id) {
  const key = String(id || '').trim().toLowerCase();
  return APP_THEMES.find(t => t.id === key) || APP_THEMES[0];
}

export function nextAppTheme(id) {
  const cur = resolveAppTheme(id);
  const idx = APP_THEMES.findIndex(t => t.id === cur.id);
  return APP_THEMES[(idx + 1) % APP_THEMES.length];
}

/**
 * Resolves the initial base layer ID on startup.
 * Always defaults to 'alptopo' (Alpska Topo) and falls back to 'alptopo' if legacy
 * OpenTopoMap ('topo' or legacy hike_lay_idx === '0') was previously stored.
 */
export function resolveInitialBaseLayerId(savedLayId, savedLegacyIdx, visibleIds = ['alptopo', 'vec', 'street', 'sat']) {
  const allowed = Array.isArray(visibleIds) && visibleIds.length ? visibleIds : ['alptopo'];
  const fallback = allowed.includes('alptopo') ? 'alptopo' : allowed[0];

  const idStr = typeof savedLayId === 'string' ? savedLayId.trim().toLowerCase() : '';
  if (idStr) {
    if (idStr === 'topo') return fallback;
    if (allowed.includes(idStr)) return idStr;
    return fallback;
  }

  if (savedLegacyIdx != null && String(savedLegacyIdx).trim() !== '') {
    const idx = parseInt(String(savedLegacyIdx), 10);
    const legacyMap = ['topo', 'vec', 'street', 'sat', 'alptopo'];
    if (Number.isFinite(idx) && idx >= 0 && idx < legacyMap.length) {
      const mapped = legacyMap[idx];
      if (mapped !== 'topo' && allowed.includes(mapped)) return mapped;
    }
  }

  return fallback;
}

/**
 * Returns true ONLY when the user explicitly opted into Glove Mode ('0' in localStorage).
 * Prevents accidental Glove Mode activation or startup flash when unset or in Touch Mode ('1').
 */
export function resolveInitialGloveMode(savedTouchVal) {
  return String(savedTouchVal ?? '') === '0';
}

/**
 * Pure visibility/text state machine for the main-screen "Poravnaj kompas" pill (#calPill).
 * Respects both permanent ("Ne prikazuj ponovo") and current-session dismissals.
 */
export function computeCompassPillState(opts = {}) {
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
    return { visible: true, warn: true, text: 'Poravnaj kompas · skrenuto ' + signed };
  }
  if (badAcc) {
    return { visible: true, warn: true, text: 'Poravnaj kompas' };
  }
  if (calDone) {
    return { visible: true, warn: false, text: 'Poravnano' };
  }
  return { visible: false, warn: false, text: '' };
}

/**
 * Resolves the initial radius in meters when launching the single-window Radius tool
 * directly without an intermediate keypad sheet.
 */
export function resolveInitialRadiusMeters(savedStr, currentRadiusM) {
  const cur = Number(currentRadiusM);
  if (Number.isFinite(cur) && cur >= 10) {
    return Math.min(500000, Math.max(10, Math.round(cur)));
  }
  const parsed = parseInt(String(savedStr == null ? '' : savedStr).trim(), 10);
  if (Number.isFinite(parsed) && parsed >= 10) {
    return Math.min(500000, Math.max(10, parsed));
  }
  return 500;
}

/**
 * Adjusts an active radius in clean human-friendly increments for inline +/- controls.
 */
export function stepRadiusMeters(currentM, dir) {
  const cur = resolveInitialRadiusMeters(null, currentM);
  const sign = dir < 0 ? -1 : 1;
  let step;
  if (sign < 0) {
    step = cur <= 500 ? 50 : (cur <= 2000 ? 100 : (cur <= 10000 ? 500 : 1000));
  } else {
    step = cur < 500 ? 50 : (cur < 2000 ? 100 : (cur < 10000 ? 500 : 1000));
  }
  const next = Math.round((cur + sign * step) / step) * step;
  return Math.min(500000, Math.max(50, next));
}

/**
 * Resolves what should happen when the Radius control window is dismissed via
 * outside click, Escape, browser Back (popstate), green confirm button, or red Off button.
 */
export function resolveRadiusPanelDismissAction(opts = {}) {
  const { trigger = 'outside', inputVal = null, currentRadiusM = 500 } = opts;
  if (trigger === 'off') {
    return { closePanel: true, clearCircle: true, applyRadiusM: null, popHistory: true };
  }
  if (trigger === 'confirm') {
    const parsed = parseInt(String(inputVal == null ? '' : inputVal).trim(), 10);
    const valid = Number.isFinite(parsed) && parsed >= 10
      ? Math.min(500000, Math.max(10, parsed))
      : resolveInitialRadiusMeters(null, currentRadiusM);
    return { closePanel: true, clearCircle: false, applyRadiusM: valid, popHistory: true };
  }
  if (trigger === 'popstate') {
    return { closePanel: true, clearCircle: false, applyRadiusM: null, popHistory: false };
  }
  return { closePanel: true, clearCircle: false, applyRadiusM: null, popHistory: true };
}

/**
 * Formats sunset / darkness ("Mrak") indicator for the trail navigation banner so it is
 * always visible when astronomical times are valid and cleanly omitted when unavailable.
 */
export function buildTrailNavSunDisplay(opts = {}) {
  const { etaMs, sunsetMs, duskMs, hasFix, fmtHm } = opts;
  const format = typeof fmtHm === 'function'
    ? fmtHm
    : (ms => {
        const d = new Date(ms);
        return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      });
  const hasSs = Number.isFinite(sunsetMs);
  const hasDusk = Number.isFinite(duskMs);
  if (!hasSs && !hasDusk) return { text: '', tone: '' };
  if (hasFix && Number.isFinite(etaMs)) {
    if (hasDusk && etaMs > duskMs) {
      return { text: 'Mrak ' + format(duskMs), tone: 'danger' };
    }
    if (hasSs && etaMs > sunsetMs) {
      return { text: 'Zalazak ' + format(sunsetMs), tone: 'warn' };
    }
  }
  const darkMs = hasDusk ? duskMs : sunsetMs;
  return { text: 'Mrak ' + format(darkMs), tone: 'info' };
}
