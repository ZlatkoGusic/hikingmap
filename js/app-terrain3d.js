// ViaPeak — Gesture-Only Native MapLibre GL JS 3D Mountain Terrain Controller (ESM entry)
// - Mobile (Touch): native MapLibre touchPitch (2-finger drag up/down)
// - PC (Mouse): middle-button drag (e.button === 1, autoscroll blocked) up/down adjusts pitch [0..70°]
// - Automatic DEM terrain on pitch hysteresis (> 10° enables terrain + sky, < 3° disables terrain & snaps to 0°)
// - Full 3D navigation compatibility: GPS follow, compass bearing, panning, and +/- zoom never reset pitch
import {
  endMiddleDrag,
  bindGestures
} from './terrain3d/gestures.js';

const TERRAIN_SOURCE_ID = 'terrain-dem';
const TERRAIN_EXAGGERATION = 1.3;
const MAX_PITCH = 70;
const TERRAIN_ENABLE_PITCH = 10;
const TERRAIN_DISABLE_PITCH = 3;
const MIDDLE_MOUSE_SENSITIVITY = 0.32; // pitch deg per CSS px
const MIDDLE_MOUSE_BEARING_SENSITIVITY = 0.35; // bearing deg per CSS px
const EXIT_DURATION_MS = 380;

const constants = {
  MAX_PITCH,
  TERRAIN_ENABLE_PITCH,
  MIDDLE_MOUSE_SENSITIVITY,
  MIDDLE_MOUSE_BEARING_SENSITIVITY
};

const state = {
  active: false,
  middleDrag: null,
  rightDrag: null,
  suppressContextUntil: 0,
  touchPitching: false,
  snappingZero: false,
  boundMlMap: null,
  exitTimer: 0
};

function getMap() {
  return (typeof map !== 'undefined' && map) ? map : null;
}

function getMlMap() {
  const m = getMap();
  return (m && m._ml) ? m._ml : null;
}

function isGestureActive() {
  return !!(state.middleDrag || state.touchPitching);
}

function applySky(mlMap) {
  if (!mlMap || typeof mlMap.setSky !== 'function') return;
  try {
    const themeId = (document.body && document.body.dataset && document.body.dataset.theme) || 'day';
    const hm = globalThis.HikeMath;
    const spec = (hm && typeof hm.getTerrain3dSkySpec === 'function')
      ? hm.getTerrain3dSkySpec(themeId)
      : {
          'sky-color': themeId === 'night' ? '#101d2e' : '#8fc3ee',
          'horizon-color': themeId === 'night' ? '#233247' : '#eaf2f8',
          'fog-color': themeId === 'night' ? '#1b2636' : '#e9efe9',
          'sky-horizon-blend': 0.55,
          'horizon-fog-blend': 0.65,
          'fog-ground-blend': 0.68
        };
    mlMap.setSky(spec);
  } catch (e) {}
}

function isCarNavTerrainSuppressed(appMap) {
  return !!(appMap && appMap._carNavSuppressTerrain);
}

function applyTerrain(mlMap) {
  if (!mlMap || typeof mlMap.setTerrain !== 'function') return false;
  if (isCarNavTerrainSuppressed(getMap())) return false;
  try {
    if (!mlMap.getSource(TERRAIN_SOURCE_ID)) return false;
    const cur = typeof mlMap.getTerrain === 'function' ? mlMap.getTerrain() : null;
    if (cur && cur.source === TERRAIN_SOURCE_ID && cur.exaggeration === TERRAIN_EXAGGERATION) {
      return true;
    }
    mlMap.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration: TERRAIN_EXAGGERATION });
    return true;
  } catch (e) {
    return false;
  }
}

function disableTerrain(mlMap) {
  if (!mlMap || typeof mlMap.setTerrain !== 'function') return;
  try {
    const cur = typeof mlMap.getTerrain === 'function' ? mlMap.getTerrain() : null;
    if (cur) mlMap.setTerrain(null);
  } catch (e) {}
}

function publishState() {
  const appMap = getMap();
  const mlMap = getMlMap();
  const c = mlMap ? mlMap.getCenter() : { lat: 0, lng: 0 };
  const pitch = mlMap ? mlMap.getPitch() : 0;
  const bearing = mlMap ? mlMap.getBearing() : 0;
  const zoom = (appMap && typeof appMap.getZoom === 'function') ? appMap.getZoom() : 0;
  const ter = (mlMap && typeof mlMap.getTerrain === 'function') ? mlMap.getTerrain() : null;
  const maxPitch = (mlMap && typeof mlMap.getMaxPitch === 'function') ? mlMap.getMaxPitch() : MAX_PITCH;
  const touchPitchEnabled = !!(mlMap && mlMap.touchPitch && typeof mlMap.touchPitch.isEnabled === 'function' && mlMap.touchPitch.isEnabled());
  const dragRotateEnabled = !!(mlMap && mlMap.dragRotate && typeof mlMap.dragRotate.isEnabled === 'function' && mlMap.dragRotate.isEnabled());
  window.__terrain3dState = {
    active: state.active,
    gestureActive: isGestureActive(),
    terrainEnabled: !!ter,
    terrainSource: ter ? ter.source : null,
    exaggeration: ter ? ter.exaggeration : 0,
    maxPitch,
    touchPitchEnabled,
    dragRotateEnabled,
    activeBase: appMap ? appMap._activeBase : '',
    pitchDeg: +Number(pitch || 0).toFixed(1),
    bearingDeg: +Number(bearing || 0).toFixed(1),
    lat: +Number(c.lat || 0).toFixed(5),
    lon: +Number(c.lng || 0).toFixed(5),
    zoom: +Number(zoom || 0).toFixed(2)
  };
}

function syncUi(changed) {
  if (document.body) {
    document.body.dataset.terrain3d = state.active ? 'on' : 'off';
    document.body.classList.toggle('terrain3d-on', state.active);
  }
  const appMap = getMap();
  if (appMap && typeof appMap.setTerrain3dState === 'function') {
    appMap.setTerrain3dState(state.active);
  }
  publishState();
  if (changed) {
    if (typeof gUpdateCross === 'function') gUpdateCross();
    else if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
    if (typeof updScale === 'function') updScale();
  }
}

function syncTerrainForPitch(mlMap, gestureNow) {
  if (!mlMap || state.snappingZero) return;
  const appMap = getMap();
  if (isCarNavTerrainSuppressed(appMap)) {
    disableTerrain(mlMap);
    if (state.active) { state.active = false; syncUi(false); }
    else publishState();
    return;
  }
  if (appMap && appMap._carNavCameraLockUntil && Date.now() < appMap._carNavCameraLockUntil) {
    publishState();
    return;
  }
  const pitch = mlMap.getPitch();
  const curTer = typeof mlMap.getTerrain === 'function' ? !!mlMap.getTerrain() : state.active;

  const hm = globalThis.HikeMath;
  const action = (hm && typeof hm.resolvePitchTerrainAction === 'function')
    ? hm.resolvePitchTerrainAction(pitch, state.active || curTer, gestureNow, {
        enablePitch: TERRAIN_ENABLE_PITCH,
        disablePitch: TERRAIN_DISABLE_PITCH
      })
    : {
        enableTerrain: pitch > TERRAIN_ENABLE_PITCH && !(state.active || curTer),
        disableTerrain: pitch < TERRAIN_DISABLE_PITCH && (state.active || curTer),
        snapToZero: !gestureNow && pitch < TERRAIN_DISABLE_PITCH && pitch > 0,
        nextActive: pitch > TERRAIN_ENABLE_PITCH ? true : (pitch < TERRAIN_DISABLE_PITCH ? false : state.active)
      };

  const prevActive = state.active;

  if (action.enableTerrain) {
    applySky(mlMap);
    applyTerrain(mlMap);
    state.active = true;
  } else if (action.disableTerrain) {
    disableTerrain(mlMap);
    state.active = false;
  } else {
    state.active = action.nextActive;
  }

  if (action.snapToZero && pitch > 0) {
    state.snappingZero = true;
    try {
      mlMap.setPitch(0);
    } catch (e) {}
    state.snappingZero = false;
    disableTerrain(mlMap);
    state.active = false;
  }

  syncUi(prevActive !== state.active);
}

const gestureCtx = {
  state,
  constants,
  getMap,
  getMlMap,
  isGestureActive,
  applySky,
  applyTerrain,
  syncUi,
  syncTerrainForPitch,
  publishState
};

function exit3d(syncToMap = true, immediate = false) {
  const mlMap = getMlMap();
  if (state.exitTimer) { clearTimeout(state.exitTimer); state.exitTimer = 0; }
  endMiddleDrag(gestureCtx, false);

  if (!mlMap) {
    state.active = false;
    syncUi(true);
    return true;
  }

  const curPitch = mlMap.getPitch();
  const hasTerrain = typeof mlMap.getTerrain === 'function' ? !!mlMap.getTerrain() : false;
  if (!state.active && !hasTerrain && curPitch < 0.5) {
    if (curPitch > 0) {
      try { mlMap.setPitch(0); } catch (e) {}
    }
    syncUi(false);
    return false;
  }

  if (immediate || curPitch < 0.5) {
    try { mlMap.stop(); } catch (e) {}
    if (curPitch > 0) {
      try { mlMap.setPitch(0); } catch (e) {}
    }
    disableTerrain(mlMap);
    state.active = false;
    syncUi(true);
    if (syncToMap && typeof updScale === 'function') updScale();
    return true;
  }

  const appMap = getMap();
  if (appMap && typeof appMap.setTerrainTransitionLock === 'function') {
    appMap.setTerrainTransitionLock(EXIT_DURATION_MS + 160);
  }

  const finishExit = () => {
    if (state.exitTimer) { clearTimeout(state.exitTimer); state.exitTimer = 0; }
    if (mlMap.getPitch() > 0.5) {
      try { mlMap.setPitch(0); } catch (e) {}
    }
    disableTerrain(mlMap);
    state.active = false;
    const m = getMap();
    if (m && typeof m.setTerrainTransitionLock === 'function') {
      m.setTerrainTransitionLock(0);
    }
    syncUi(true);
    if (syncToMap && typeof updScale === 'function') updScale();
  };

  try { mlMap.stop(); } catch (e) {}
  mlMap.once('moveend', finishExit);
  state.exitTimer = setTimeout(finishExit, EXIT_DURATION_MS + 200);
  try {
    mlMap.easeTo({ pitch: 0, duration: EXIT_DURATION_MS, essential: true });
  } catch (e) {
    finishExit();
  }
  return true;
}

/* ---------- Global Integration Hooks ---------- */
window.gTerrain3dExit = (syncMap = true, immediate = false) => exit3d(syncMap, immediate);
window.gTerrain3dIsActive = () => state.active;
window.gTerrain3dIsTransitioning = () => isGestureActive();
window.gTerrain3dSyncState = (on) => {
  state.active = !!on;
  syncUi(false);
};
window.gTerrain3dRedrawTheme = () => {
  const mlMap = getMlMap();
  if (mlMap) applySky(mlMap);
};

if (document.body) document.body.dataset.terrain3d = 'off';
publishState();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => bindGestures(gestureCtx));
} else {
  bindGestures(gestureCtx);
}
