// ViaPeak — Native MapLibre GL JS 3D Mountain Terrain Controller
// Runs directly on the single active MapLibre instance (preserving Alpska Topo style, contours, trails & POIs)
// with dedicated 'terrain-dem' source, smooth pitch transitions, double-click lock, and GPS/zoom coordination.
(function () {
  'use strict';

  const TERRAIN_SOURCE_ID = 'terrain-dem';
  const TERRAIN_EXAGGERATION = 1.3;
  const ENTER_PITCH = 60;
  const ENTER_DURATION_MS = 500;
  const EXIT_DURATION_MS = 400;

  let active = false;
  let isToggling3D = false;
  let transitionSeq = 0;
  let enteredAt = 0;
  let fallbackTimer = 0;
  let moveEndHandler = null;
  let styleWaitHandler = null;
  let boundMlMap = null;
  let mapMouseTilt = null;
  let mapTouchTrack = null;
  let suppressCtxUntil = 0;

  function getMlMap() {
    return (typeof map !== 'undefined' && map && map._ml) ? map._ml : null;
  }

  function getFreeModeSnapshot() {
    const gMenu = typeof $ === 'function' ? $('gMenu') : document.getElementById('gMenu');
    const sb = typeof $ === 'function' ? $('sb') : document.getElementById('sb');
    const sh = typeof $ === 'function' ? $('sheet') : document.getElementById('sheet');
    const ip = typeof $ === 'function' ? $('ip') : document.getElementById('ip');
    return {
      navActive: typeof navT !== 'undefined' && !!navT,
      recActive: typeof rec !== 'undefined' && !!rec,
      mode: typeof mode !== 'undefined' ? mode : null,
      pickCb: typeof pickCb !== 'undefined' && !!pickCb,
      markMode: typeof gMarkMode !== 'undefined' && !!gMarkMode,
      objPick: typeof gObjPick !== 'undefined' && !!gObjPick,
      calOn: typeof calOn !== 'undefined' && !!calOn,
      radOn: typeof gRadOn !== 'undefined' && !!gRadOn,
      wxOn: typeof gWxOn !== 'undefined' && !!gWxOn,
      menuOpen: !!(gMenu && gMenu.classList.contains('on')),
      searchOpen: !!(sb && (sb.classList.contains('g-open') || sb.style.display === 'flex' || sb.style.display === 'block')),
      sheetOpen: !!(sh && sh.style.display === 'block'),
      dockOpen: !!(ip && ip.style.display === 'block' && ip.classList.contains('route-dock')),
      horizOpen: typeof gHorizOn !== 'undefined' && !!gHorizOn,
      offOpen: (typeof gOffHubOn !== 'undefined' && !!gOffHubOn) || (typeof gOffFrameOn !== 'undefined' && !!gOffFrameOn),
      oledOn: typeof gOledOn !== 'undefined' && !!gOledOn
    };
  }

  function isFreeMode() {
    if (typeof HikeMath !== 'undefined' && typeof HikeMath.isTerrain3dFreeMode === 'function') {
      return HikeMath.isTerrain3dFreeMode(getFreeModeSnapshot());
    }
    const s = getFreeModeSnapshot();
    return !s.navActive && !s.recActive && !s.mode && !s.menuOpen && !s.searchOpen && !s.sheetOpen && !s.horizOpen && !s.offOpen && !s.calOn && !s.oledOn;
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
      mlMap.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration: TERRAIN_EXAGGERATION });
      return true;
    } catch (e) {
      return false;
    }
  }

  function set3dGestureHandlers(mlMap, enabled) {
    if (!mlMap) return;
    try {
      if (enabled) {
        if (mlMap.dragRotate && typeof mlMap.dragRotate.enable === 'function') mlMap.dragRotate.enable();
        if (mlMap.touchPitch && typeof mlMap.touchPitch.enable === 'function') mlMap.touchPitch.enable();
      } else {
        if (mlMap.dragRotate && typeof mlMap.dragRotate.disable === 'function') mlMap.dragRotate.disable();
        if (mlMap.touchPitch && typeof mlMap.touchPitch.disable === 'function') mlMap.touchPitch.disable();
      }
    } catch (e) {}
  }

  function clearPendingTransition(mlMap) {
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = 0;
    }
    if (mlMap) {
      if (moveEndHandler) {
        try { mlMap.off('moveend', moveEndHandler); } catch (e) {}
      }
      if (styleWaitHandler) {
        try { mlMap.off('style.load', styleWaitHandler); } catch (e) {}
      }
    }
    moveEndHandler = null;
    styleWaitHandler = null;
  }

  function publishState() {
    const mlMap = getMlMap();
    const c = mlMap ? mlMap.getCenter() : { lat: 0, lng: 0 };
    const pitch = mlMap ? mlMap.getPitch() : 0;
    const bearing = mlMap ? mlMap.getBearing() : 0;
    const zoom = (typeof map !== 'undefined' && map && typeof map.getZoom === 'function') ? map.getZoom() : 0;
    const ter = (mlMap && typeof mlMap.getTerrain === 'function') ? mlMap.getTerrain() : null;
    window.__terrain3dState = {
      active,
      isToggling3D,
      terrainEnabled: !!ter,
      terrainSource: ter ? ter.source : null,
      exaggeration: ter ? ter.exaggeration : 0,
      activeBase: (typeof map !== 'undefined' && map) ? map._activeBase : '',
      pitchDeg: +Number(pitch || 0).toFixed(1),
      bearingDeg: +Number(bearing || 0).toFixed(1),
      lat: +Number(c.lat || 0).toFixed(5),
      lon: +Number(c.lng || 0).toFixed(5),
      zoom: +Number(zoom || 0).toFixed(2)
    };
  }

  function syncUi() {
    if (document.body) {
      document.body.dataset.terrain3d = active ? 'on' : 'off';
      document.body.classList.toggle('terrain3d-on', active);
    }
    const btn = typeof $ === 'function' ? $('t3dBtn') : document.getElementById('t3dBtn');
    if (btn) {
      btn.classList.toggle('active', active);
      btn.classList.toggle('t3d-busy', isToggling3D);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.setAttribute('aria-busy', isToggling3D ? 'true' : 'false');
      const lbl = active ? 'Vrati u 2D prikaz' : 'Uključi 3D prikaz terena';
      btn.setAttribute('aria-label', lbl);
      btn.title = lbl;
    }
    publishState();
    if (typeof gUpdateCross === 'function') gUpdateCross();
    else if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  }

  function bindMlLifecycle(mlMap) {
    if (!mlMap || boundMlMap === mlMap) return;
    boundMlMap = mlMap;

    // Automatically re-apply 3D terrain & sky if the style ever reloads while 3D is active
    mlMap.on('style.load', () => {
      applySky(mlMap);
      if (active) {
        applyTerrain(mlMap);
      }
      publishState();
    });

    // Keep state synced when user manually tilts/orbits in 3D; auto-exit cleanly only after a real user pitchend flat
    mlMap.on('pitchend', () => {
      if (active && !isToggling3D && (performance.now() - enteredAt) > 600 && mlMap.getPitch() < 3) {
        exit3d(true, true);
        return;
      }
      publishState();
    });
    mlMap.on('moveend', () => {
      publishState();
    });
  }

  function enter3d(targetPitch = ENTER_PITCH) {
    const mlMap = getMlMap();
    if (!mlMap || isToggling3D || active) return false;
    bindMlLifecycle(mlMap);

    // Block rapid double-clicks & pause GPS/zoom/compass interference during 2D -> 3D animation
    clearPendingTransition(mlMap);
    isToggling3D = true;
    active = true;
    const seq = ++transitionSeq;
    const pitch = Math.max(15, Math.min(75, Number(targetPitch) || ENTER_PITCH));

    if (typeof map !== 'undefined' && map) {
      if (typeof map.setTerrain3dState === 'function') map.setTerrain3dState(true);
      if (typeof map.setTerrainTransitionLock === 'function') map.setTerrainTransitionLock(ENTER_DURATION_MS + 1200);
    }
    syncUi();

    const finishEnter = (fromFallback = false) => {
      if (seq !== transitionSeq) return;
      clearPendingTransition(mlMap);
      if (fromFallback && active && mlMap.getPitch() < 10) {
        try { mlMap.jumpTo({ pitch }); } catch (e) {}
      }
      enteredAt = performance.now();
      isToggling3D = false;
      if (typeof map !== 'undefined' && map && typeof map.setTerrainTransitionLock === 'function') {
        map.setTerrainTransitionLock(0);
      }
      // Resume compass heading smoothly if map rotation is active
      if (typeof mapRot !== 'undefined' && mapRot && typeof applyMapRot === 'function') {
        try { applyMapRot(false); } catch (e) {}
      }
      syncUi();
      if (typeof updScale === 'function') updScale();
      if (typeof gTickHud === 'function') gTickHud();
    };

    const runEnterAnimation = () => {
      if (seq !== transitionSeq || !active) return;
      requestAnimationFrame(() => {
        if (seq !== transitionSeq || !active) return;
        try { mlMap.stop(); } catch (e) {}
        applySky(mlMap);
        applyTerrain(mlMap);
        set3dGestureHandlers(mlMap, true);

        moveEndHandler = () => finishEnter(false);
        mlMap.once('moveend', moveEndHandler);
        fallbackTimer = setTimeout(() => finishEnter(true), ENTER_DURATION_MS + 1200);

        try {
          mlMap.easeTo({
            pitch,
            duration: ENTER_DURATION_MS,
            essential: true
          });
        } catch (e) {
          finishEnter(true);
        }
      });
    };

    const styleReady = (typeof mlMap.isStyleLoaded === 'function' ? mlMap.isStyleLoaded() : true) ||
      !!mlMap.getSource(TERRAIN_SOURCE_ID);

    if (styleReady) {
      runEnterAnimation();
    } else {
      styleWaitHandler = () => {
        if (seq !== transitionSeq || !active) return;
        clearPendingTransition(mlMap);
        runEnterAnimation();
      };
      mlMap.once('style.load', styleWaitHandler);
      fallbackTimer = setTimeout(() => {
        if (seq !== transitionSeq || !active) return;
        clearPendingTransition(mlMap);
        runEnterAnimation();
      }, 1500);
    }
    return true;
  }

  function exit3d(syncToMap = true, immediate = false) {
    const mlMap = getMlMap();
    if (!active && !isToggling3D) return false;
    if (isToggling3D && !immediate) return false;
    if (mlMap) bindMlLifecycle(mlMap);

    clearPendingTransition(mlMap);
    active = false;
    isToggling3D = !immediate;
    const seq = ++transitionSeq;

    if (typeof map !== 'undefined' && map) {
      if (typeof map.setTerrain3dState === 'function') map.setTerrain3dState(false);
      if (typeof map.setTerrainTransitionLock === 'function') {
        map.setTerrainTransitionLock(immediate ? 0 : (EXIT_DURATION_MS + 180));
      }
    }

    if (mlMap) set3dGestureHandlers(mlMap, false);
    syncUi();

    const finishExit = () => {
      if (seq !== transitionSeq) return;
      clearPendingTransition(mlMap);
      // Disable DEM terrain ONLY AFTER pitch has cleanly returned to 0 to avoid visual jump/stall
      if (!active && mlMap && typeof mlMap.setTerrain === 'function') {
        try { mlMap.setTerrain(null); } catch (e) {}
      }
      isToggling3D = false;
      if (typeof map !== 'undefined' && map && typeof map.setTerrainTransitionLock === 'function') {
        map.setTerrainTransitionLock(0);
      }
      if (typeof mapRot !== 'undefined' && mapRot && typeof applyMapRot === 'function') {
        try { applyMapRot(false); } catch (e) {}
      }
      syncUi();
      if (syncToMap && typeof updScale === 'function') updScale();
      if (typeof gTickHud === 'function') gTickHud();
    };

    if (!mlMap) {
      finishExit();
      return true;
    }

    try { mlMap.stop(); } catch (e) {}

    const curPitch = mlMap.getPitch();
    const curBearing = mlMap.getBearing();
    const keepBearing = (typeof mapRot !== 'undefined' && !!mapRot);
    const alreadyFlat = curPitch < 0.5 && (keepBearing || Math.abs(curBearing) < 0.5);

    if (immediate || alreadyFlat) {
      if (!alreadyFlat) {
        const snapOpts = { pitch: 0 };
        if (!keepBearing) snapOpts.bearing = 0;
        try { mlMap.jumpTo(snapOpts); } catch (e) {}
      }
      finishExit();
      return true;
    }

    // Safe exit order: smoothly ease pitch back to 0 FIRST, then turn off terrain on moveend (+ fallback)
    const easeOpts = { pitch: 0, duration: EXIT_DURATION_MS, essential: true };
    if (!keepBearing) easeOpts.bearing = 0;

    moveEndHandler = () => finishExit();
    mlMap.once('moveend', moveEndHandler);
    fallbackTimer = setTimeout(() => {
      if (!active && mlMap && mlMap.getPitch() > 0.5) {
        try { mlMap.jumpTo(keepBearing ? { pitch: 0 } : { pitch: 0, bearing: 0 }); } catch (e) {}
      }
      finishExit();
    }, EXIT_DURATION_MS + 800);

    try {
      mlMap.easeTo(easeOpts);
    } catch (e) {
      finishExit();
    }
    return true;
  }

  function toggle3d() {
    if (isToggling3D) return false;
    if (active) return exit3d(true, false);
    return enter3d(ENTER_PITCH);
  }

  /* ---------- Free-Mode Entry Gestures & Keyboard Escape ---------- */
  function bindEntryGestures() {
    const mlMap = getMlMap();
    if (mlMap) bindMlLifecycle(mlMap);

    const mapEl = document.getElementById('map');
    if (!mapEl) return;

    mapEl.addEventListener('contextmenu', (e) => {
      if (active || performance.now() < suppressCtxUntil) {
        e.preventDefault();
      }
    }, true);

    // PC: Right-click or Ctrl+Left drag upward in free mode smoothly enters native MapLibre 3D
    mapEl.addEventListener('mousedown', (e) => {
      if (active || isToggling3D) return;
      const isTiltBtn = (e.button === 2) || (e.button === 1) || (e.button === 0 && e.ctrlKey);
      if (!isTiltBtn || !isFreeMode()) return;
      mapMouseTilt = {
        button: e.button,
        startX: e.clientX,
        startY: e.clientY,
        moved: false
      };
    }, true);

    window.addEventListener('mousemove', (e) => {
      if (!mapMouseTilt || active || isToggling3D) return;
      const dy = e.clientY - mapMouseTilt.startY;
      const dist = Math.hypot(e.clientX - mapMouseTilt.startX, dy);
      if (dist >= 14 && dy <= -8) {
        if (mapMouseTilt.button === 2) suppressCtxUntil = performance.now() + 500;
        mapMouseTilt = null;
        enter3d(ENTER_PITCH);
      }
    }, true);

    window.addEventListener('mouseup', (e) => {
      if (mapMouseTilt && e.button === mapMouseTilt.button) {
        mapMouseTilt = null;
      }
    }, true);

    // Mobile Touch: Two-finger parallel vertical drag UP in free mode enters native MapLibre 3D
    mapEl.addEventListener('touchstart', (e) => {
      if (active || isToggling3D) return;
      if (e.touches.length === 2 && isFreeMode()) {
        mapTouchTrack = {
          p0a: { x: e.touches[0].clientX, y: e.touches[0].clientY },
          p0b: { x: e.touches[1].clientX, y: e.touches[1].clientY },
          decided: 'undecided'
        };
      } else {
        mapTouchTrack = null;
      }
    }, { capture: true, passive: true });

    mapEl.addEventListener('touchmove', (e) => {
      if (active || isToggling3D || !mapTouchTrack || e.touches.length < 2) return;
      if (mapTouchTrack.decided === 'pinch') return;
      if (typeof HikeMath === 'undefined' || typeof HikeMath.classifyTwoFingerGesture !== 'function') return;
      const p1a = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      const p1b = { x: e.touches[1].clientX, y: e.touches[1].clientY };
      const res = HikeMath.classifyTwoFingerGesture(mapTouchTrack.p0a, mapTouchTrack.p0b, p1a, p1b);
      if (res.kind === 'pinch') {
        mapTouchTrack.decided = 'pinch';
        return;
      }
      if (res.kind === 'tilt' && res.avgDy <= -14) {
        mapTouchTrack = null;
        enter3d(ENTER_PITCH);
      }
    }, { capture: true, passive: true });

    mapEl.addEventListener('touchend', (e) => {
      if (e.touches.length < 2) mapTouchTrack = null;
    }, { capture: true, passive: true });

    window.addEventListener('keydown', (e) => {
      if (!active || isToggling3D) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        exit3d(true, false);
      }
    });
  }

  /* ---------- Global Integration Hooks ---------- */
  window.gTerrain3dToggle = toggle3d;
  window.gTerrain3dEnter = (pitch) => enter3d(pitch);
  window.gTerrain3dExit = (syncMap = true, immediate = false) => exit3d(syncMap, immediate);
  window.gTerrain3dIsActive = () => active;
  window.gTerrain3dIsTransitioning = () => isToggling3D;
  window.gTerrain3dRedrawTheme = () => {
    const mlMap = getMlMap();
    if (mlMap) applySky(mlMap);
  };
  window.gTerrain3dHandleKey = (k) => {
    if (!active) return false;
    if (k === 'back') {
      exit3d(true, false);
      return true;
    }
    return false;
  };

  if (document.body) document.body.dataset.terrain3d = 'off';
  publishState();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEntryGestures);
  } else {
    bindEntryGestures();
  }
})();
