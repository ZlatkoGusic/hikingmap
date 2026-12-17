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
    route: 'Planiraj rutu',
    routeplan: 'Planiraj rutu'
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

export function resolveAppTheme(id) {
  const key = String(id || '').trim().toLowerCase();
  return APP_THEMES.find(t => t.id === key) || APP_THEMES[0];
}

export function resolveInitialThemeId(savedThemeVal) {
  return String(savedThemeVal ?? '').trim().toLowerCase() === 'night' ? 'night' : 'day';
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

/**
 * Default debounce delay (ms) before the Swiss Hairline center crosshair fades back
 * from moving opacity (0.84) to calm idle opacity (0.35) after pan/zoom finishes.
 */
export const CROSSHAIR_IDLE_DELAY_MS = 500;

/**
 * Pure state machine driving the crosshair `is-moving` state from `movestart`/`zoomstart`
 * and `moveend`/`zoomend` events with zero per-frame work and zero redundant DOM writes.
 */
export function createCrosshairMotionController(opts = {}) {
  const onMovingChange = typeof opts.onMovingChange === 'function' ? opts.onMovingChange : () => {};
  const setTimer = typeof opts.setTimer === 'function' ? opts.setTimer : (fn, ms) => setTimeout(fn, ms);
  const clearTimer = typeof opts.clearTimer === 'function' ? opts.clearTimer : (id) => clearTimeout(id);
  const idleDelayMs = Number.isFinite(opts.idleDelayMs) && opts.idleDelayMs >= 0
    ? opts.idleDelayMs
    : CROSSHAIR_IDLE_DELAY_MS;
  let moving = false;
  let timerId = null;

  function cancelPending() {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  }

  return {
    onMoveStart(meta) {
      if (meta && meta.compassTick) return;
      cancelPending();
      if (!moving) {
        moving = true;
        onMovingChange(true);
      }
    },
    onMoveEnd(meta) {
      if (meta && meta.compassTick) return;
      cancelPending();
      if (!moving) return;
      timerId = setTimer(() => {
        timerId = null;
        if (moving) {
          moving = false;
          onMovingChange(false);
        }
      }, idleDelayMs);
    },
    ensureIdleScheduled() {
      if (moving && timerId === null) {
        timerId = setTimer(() => {
          timerId = null;
          if (moving) {
            moving = false;
            onMovingChange(false);
          }
        }, idleDelayMs);
      }
    },
    isMoving() {
      return moving;
    },
    dispose() {
      cancelPending();
      if (moving) {
        moving = false;
        onMovingChange(false);
      }
    }
  };
}

