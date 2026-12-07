// ViaPeak — Gesture-Only Native MapLibre GL JS 3D Mountain Terrain Controller
// - Mobile (Touch): native MapLibre touchPitch (2-finger drag up/down)
// - PC (Mouse): middle-button drag (e.button === 1, autoscroll blocked) up/down adjusts pitch [0..70°]
// - Automatic DEM terrain on pitch hysteresis (> 10° enables terrain + sky, < 3° disables terrain & snaps to 0°)
// - Full 3D navigation compatibility: GPS follow, compass bearing, panning, and +/- zoom never reset pitch
(function () {
  'use strict';

  const TERRAIN_SOURCE_ID = 'terrain-dem';
  const TERRAIN_EXAGGERATION = 1.3;
  const MAX_PITCH = 70;
  const TERRAIN_ENABLE_PITCH = 10;
  const TERRAIN_DISABLE_PITCH = 3;
  const MIDDLE_MOUSE_SENSITIVITY = 0.32; // pitch deg per CSS px
  const MIDDLE_MOUSE_BEARING_SENSITIVITY = 0.35; // bearing deg per CSS px
  const EXIT_DURATION_MS = 380;

  let active = false;
  let middleDrag = null;
  let rightDrag = null;
  let suppressContextUntil = 0;
  let touchPitching = false;
  let snappingZero = false;
  let boundMlMap = null;
  let exitTimer = 0;

  function getMlMap() {
    return (typeof map !== 'undefined' && map && map._ml) ? map._ml : null;
  }

  function isGestureActive() {
    return !!(middleDrag || touchPitching);
  }

  function applySky(mlMap) {
    if (!mlMap || typeof mlMap.setSky !== 'function') return;
    try {
      const themeId = (document.body && document.body.dataset && document.body.dataset.theme) || 'day';
      const spec = (typeof HikeMath !== 'undefined' && typeof HikeMath.getTerrain3dSkySpec === 'function')
        ? HikeMath.getTerrain3dSkySpec(themeId)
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

  function applyTerrain(mlMap) {
    if (!mlMap || typeof mlMap.setTerrain !== 'function') return false;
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
    const mlMap = getMlMap();
    const c = mlMap ? mlMap.getCenter() : { lat: 0, lng: 0 };
    const pitch = mlMap ? mlMap.getPitch() : 0;
    const bearing = mlMap ? mlMap.getBearing() : 0;
    const zoom = (typeof map !== 'undefined' && map && typeof map.getZoom === 'function') ? map.getZoom() : 0;
    const ter = (mlMap && typeof mlMap.getTerrain === 'function') ? mlMap.getTerrain() : null;
    const maxPitch = (mlMap && typeof mlMap.getMaxPitch === 'function') ? mlMap.getMaxPitch() : MAX_PITCH;
    const touchPitchEnabled = !!(mlMap && mlMap.touchPitch && typeof mlMap.touchPitch.isEnabled === 'function' && mlMap.touchPitch.isEnabled());
    const dragRotateEnabled = !!(mlMap && mlMap.dragRotate && typeof mlMap.dragRotate.isEnabled === 'function' && mlMap.dragRotate.isEnabled());
    window.__terrain3dState = {
      active,
      gestureActive: isGestureActive(),
      terrainEnabled: !!ter,
      terrainSource: ter ? ter.source : null,
      exaggeration: ter ? ter.exaggeration : 0,
      maxPitch,
      touchPitchEnabled,
      dragRotateEnabled,
      activeBase: (typeof map !== 'undefined' && map) ? map._activeBase : '',
      pitchDeg: +Number(pitch || 0).toFixed(1),
      bearingDeg: +Number(bearing || 0).toFixed(1),
      lat: +Number(c.lat || 0).toFixed(5),
      lon: +Number(c.lng || 0).toFixed(5),
      zoom: +Number(zoom || 0).toFixed(2)
    };
  }

  function syncUi(changed) {
    if (document.body) {
      document.body.dataset.terrain3d = active ? 'on' : 'off';
      document.body.classList.toggle('terrain3d-on', active);
    }
    if (typeof map !== 'undefined' && map && typeof map.setTerrain3dState === 'function') {
      map.setTerrain3dState(active);
    }
    publishState();
    if (changed) {
      if (typeof gUpdateCross === 'function') gUpdateCross();
      else if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
      if (typeof updScale === 'function') updScale();
    }
  }

  function syncTerrainForPitch(mlMap, gestureNow) {
    if (!mlMap || snappingZero) return;
    if (typeof map !== 'undefined' && map && map._carNavCameraLockUntil && Date.now() < map._carNavCameraLockUntil) {
      publishState();
      return;
    }
    const pitch = mlMap.getPitch();
    const curTer = typeof mlMap.getTerrain === 'function' ? !!mlMap.getTerrain() : active;

    const action = (typeof HikeMath !== 'undefined' && typeof HikeMath.resolvePitchTerrainAction === 'function')
      ? HikeMath.resolvePitchTerrainAction(pitch, active || curTer, gestureNow, {
          enablePitch: TERRAIN_ENABLE_PITCH,
          disablePitch: TERRAIN_DISABLE_PITCH
        })
      : {
          enableTerrain: pitch > TERRAIN_ENABLE_PITCH && !(active || curTer),
          disableTerrain: pitch < TERRAIN_DISABLE_PITCH && (active || curTer),
          snapToZero: !gestureNow && pitch < TERRAIN_DISABLE_PITCH && pitch > 0,
          nextActive: pitch > TERRAIN_ENABLE_PITCH ? true : (pitch < TERRAIN_DISABLE_PITCH ? false : active)
        };

    const prevActive = active;

    if (action.enableTerrain) {
      applySky(mlMap);
      applyTerrain(mlMap);
      active = true;
    } else if (action.disableTerrain) {
      disableTerrain(mlMap);
      active = false;
    } else {
      active = action.nextActive;
    }

    if (action.snapToZero && pitch > 0) {
      snappingZero = true;
      try {
        mlMap.setPitch(0);
      } catch (e) {}
      snappingZero = false;
      disableTerrain(mlMap);
      active = false;
    }

    syncUi(prevActive !== active);
  }

  function exit3d(syncToMap = true, immediate = false) {
    const mlMap = getMlMap();
    if (exitTimer) { clearTimeout(exitTimer); exitTimer = 0; }
    endMiddleDrag(false);

    if (!mlMap) {
      active = false;
      syncUi(true);
      return true;
    }

    const curPitch = mlMap.getPitch();
    const hasTerrain = typeof mlMap.getTerrain === 'function' ? !!mlMap.getTerrain() : false;
    if (!active && !hasTerrain && curPitch < 0.5) {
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
      active = false;
      syncUi(true);
      if (syncToMap && typeof updScale === 'function') updScale();
      return true;
    }

    if (typeof map !== 'undefined' && map && typeof map.setTerrainTransitionLock === 'function') {
      map.setTerrainTransitionLock(EXIT_DURATION_MS + 160);
    }

    const finishExit = () => {
      if (exitTimer) { clearTimeout(exitTimer); exitTimer = 0; }
      if (mlMap.getPitch() > 0.5) {
        try { mlMap.setPitch(0); } catch (e) {}
      }
      disableTerrain(mlMap);
      active = false;
      if (typeof map !== 'undefined' && map && typeof map.setTerrainTransitionLock === 'function') {
        map.setTerrainTransitionLock(0);
      }
      syncUi(true);
      if (syncToMap && typeof updScale === 'function') updScale();
    };

    try { mlMap.stop(); } catch (e) {}
    mlMap.once('moveend', finishExit);
    exitTimer = setTimeout(finishExit, EXIT_DURATION_MS + 200);
    try {
      mlMap.easeTo({ pitch: 0, duration: EXIT_DURATION_MS, essential: true });
    } catch (e) {
      finishExit();
    }
    return true;
  }

  function endMiddleDrag(settlePitch = true) {
    if (!middleDrag) return;
    middleDrag = null;
    const mapEl = document.getElementById('map');
    if (mapEl) mapEl.style.cursor = '';
    if (typeof map !== 'undefined' && map && typeof map.setPitchDragging === 'function') {
      map.setPitchDragging(false);
    }
    if (settlePitch) {
      const mlMap = getMlMap();
      if (mlMap) syncTerrainForPitch(mlMap, false);
    }
  }

  function bindMlLifecycle(mlMap) {
    if (!mlMap || boundMlMap === mlMap) return;
    boundMlMap = mlMap;

    // Ensure maxPitch=70, native touchPitch (mobile), and dragRotate (PC) are enabled
    try {
      if (typeof mlMap.setMaxPitch === 'function') mlMap.setMaxPitch(MAX_PITCH);
      if (mlMap.touchPitch && typeof mlMap.touchPitch.enable === 'function') mlMap.touchPitch.enable();
      if (mlMap.dragRotate && typeof mlMap.dragRotate.enable === 'function') mlMap.dragRotate.enable();
    } catch (e) {}

    // Re-apply sky & 3D terrain automatically if style ever reloads while tilted in 3D
    mlMap.on('style.load', () => {
      applySky(mlMap);
      if (active || mlMap.getPitch() > TERRAIN_ENABLE_PITCH) {
        applyTerrain(mlMap);
        active = true;
      }
      syncUi(false);
    });

    mlMap.on('pitchstart', () => {
      if (!middleDrag) touchPitching = true;
      publishState();
    });

    mlMap.on('pitch', () => {
      syncTerrainForPitch(mlMap, isGestureActive());
    });

    mlMap.on('pitchend', () => {
      touchPitching = false;
      syncTerrainForPitch(mlMap, !!middleDrag);
    });

    mlMap.on('moveend', () => {
      publishState();
    });
  }

  function bindGestures() {
    const mlMap = getMlMap();
    if (mlMap) bindMlLifecycle(mlMap);

    const mapEl = document.getElementById('map');
    if (!mapEl) return;

    // PC (Mouse):
    // - Middle button (e.button === 1): block autoscroll; vertical drag adjusts pitch, horizontal drag rotates bearing
    // - Right button (e.button === 2): track drag displacement so contextmenu is blocked ONLY during/after drag
    mapEl.addEventListener('mousedown', (e) => {
      if (e.button === 2) {
        rightDrag = { startX: e.clientX, startY: e.clientY, dragged: false };
        return;
      }
      if (e.button !== 1) return;
      const m = getMlMap();
      if (!m) return;
      bindMlLifecycle(m);
      e.preventDefault();
      e.stopPropagation();
      try { m.stop(); } catch (err) {}
      middleDrag = {
        startX: e.clientX,
        startY: e.clientY,
        startBearing: m.getBearing(),
        startPitch: m.getPitch(),
        rotated: false
      };
      mapEl.style.cursor = 'grabbing';
      if (typeof map !== 'undefined' && map) {
        if (typeof map.clearPendingBearing === 'function') map.clearPendingBearing();
        if (typeof map.setPitchDragging === 'function') map.setPitchDragging(true);
      }
      publishState();
    }, true);

    // Suppress browser contextmenu strictly when right-clicking was used to drag-rotate the map
    mapEl.addEventListener('contextmenu', (e) => {
      if ((rightDrag && rightDrag.dragged) || Date.now() < suppressContextUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    // Block default browser auxclick behavior (e.g. Linux middle-click paste / autoscroll release)
    mapEl.addEventListener('auxclick', (e) => {
      if (e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    window.addEventListener('mousemove', (e) => {
      if (rightDrag && !rightDrag.dragged) {
        if (Math.hypot(e.clientX - rightDrag.startX, e.clientY - rightDrag.startY) >= 3) {
          rightDrag.dragged = true;
        }
      }
      if (!middleDrag) return;
      const m = getMlMap();
      if (!m) { endMiddleDrag(false); return; }
      e.preventDefault();

      const dx = e.clientX - middleDrag.startX;
      const dy = e.clientY - middleDrag.startY;
      if (dx === 0 && dy === 0) return;

      if (!middleDrag.rotated && Math.abs(dx) >= 1.5) {
        middleDrag.rotated = true;
        if (typeof window.gReleaseCompassBearingLock === 'function') {
          try { window.gReleaseCompassBearingLock(); } catch (err) {}
        }
      }

      const cam = (typeof HikeMath !== 'undefined' && typeof HikeMath.calcMiddleMouseCamera === 'function')
        ? HikeMath.calcMiddleMouseCamera(middleDrag.startBearing, middleDrag.startPitch, dx, dy, {
            maxPitch: MAX_PITCH,
            bearingSensitivity: MIDDLE_MOUSE_BEARING_SENSITIVITY,
            pitchSensitivity: MIDDLE_MOUSE_SENSITIVITY
          })
        : {
            bearing: middleDrag.startBearing + dx * MIDDLE_MOUSE_BEARING_SENSITIVITY,
            pitch: Math.max(0, Math.min(MAX_PITCH, middleDrag.startPitch - dy * MIDDLE_MOUSE_SENSITIVITY))
          };

      try {
        m.jumpTo({ bearing: cam.bearing, pitch: cam.pitch });
      } catch (err) {}
      syncTerrainForPitch(m, true);
    }, { capture: true, passive: false });

    window.addEventListener('mouseup', (e) => {
      if (rightDrag && e.button === 2) {
        if (rightDrag.dragged) suppressContextUntil = Date.now() + 250;
        rightDrag = null;
      }
      if (middleDrag && e.button === 1) {
        e.preventDefault();
        endMiddleDrag(true);
      }
    }, true);

    window.addEventListener('blur', () => {
      rightDrag = null;
      if (middleDrag) endMiddleDrag(true);
    });
  }

  /* ---------- Global Integration Hooks ---------- */
  window.gTerrain3dExit = (syncMap = true, immediate = false) => exit3d(syncMap, immediate);
  window.gTerrain3dIsActive = () => active;
  window.gTerrain3dIsTransitioning = () => isGestureActive();
  window.gTerrain3dSyncState = (on) => {
    active = !!on;
    syncUi(false);
  };
  window.gTerrain3dRedrawTheme = () => {
    const mlMap = getMlMap();
    if (mlMap) applySky(mlMap);
  };

  if (document.body) document.body.dataset.terrain3d = 'off';
  publishState();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindGestures);
  } else {
    bindGestures();
  }
})();
