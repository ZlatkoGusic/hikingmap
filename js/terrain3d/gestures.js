// ViaPeak — 3D Mountain Terrain MapLibre Lifecycle & PC/Touch Gesture Bindings (Level 0: no internal imports)

export function endMiddleDrag(ctx, settlePitch = true) {
  const { state } = ctx;
  if (!state.middleDrag) return;
  state.middleDrag = null;
  const mapEl = document.getElementById('map');
  if (mapEl) mapEl.style.cursor = '';
  const m = ctx.getMap();
  if (m && typeof m.setPitchDragging === 'function') {
    m.setPitchDragging(false);
  }
  if (settlePitch) {
    const mlMap = ctx.getMlMap();
    if (mlMap) ctx.syncTerrainForPitch(mlMap, false);
  }
}

export function bindMlLifecycle(ctx, mlMap) {
  const { state, constants } = ctx;
  if (!mlMap || state.boundMlMap === mlMap) return;
  state.boundMlMap = mlMap;

  // Ensure maxPitch=70, native touchPitch (mobile), and dragRotate (PC) are enabled
  try {
    if (typeof mlMap.setMaxPitch === 'function') mlMap.setMaxPitch(constants.MAX_PITCH);
    if (mlMap.touchPitch && typeof mlMap.touchPitch.enable === 'function') mlMap.touchPitch.enable();
    if (mlMap.dragRotate && typeof mlMap.dragRotate.enable === 'function') mlMap.dragRotate.enable();
  } catch (e) {}

  // Re-apply sky & 3D terrain automatically if style ever reloads while tilted in 3D
  mlMap.on('style.load', () => {
    ctx.applySky(mlMap);
    if (state.active || mlMap.getPitch() > constants.TERRAIN_ENABLE_PITCH) {
      ctx.applyTerrain(mlMap);
      state.active = true;
    }
    ctx.syncUi(false);
  });

  mlMap.on('pitchstart', () => {
    if (!state.middleDrag) state.touchPitching = true;
    ctx.publishState();
  });

  mlMap.on('pitch', () => {
    ctx.syncTerrainForPitch(mlMap, ctx.isGestureActive());
  });

  mlMap.on('pitchend', () => {
    state.touchPitching = false;
    ctx.syncTerrainForPitch(mlMap, !!state.middleDrag);
  });

  mlMap.on('moveend', () => {
    ctx.publishState();
  });
}

export function bindGestures(ctx) {
  const { state, constants } = ctx;
  const mlMap = ctx.getMlMap();
  if (mlMap) bindMlLifecycle(ctx, mlMap);

  const mapEl = document.getElementById('map');
  if (!mapEl) return;

  // PC (Mouse):
  // - Middle button (e.button === 1): block autoscroll; vertical drag adjusts pitch, horizontal drag rotates bearing
  // - Right button (e.button === 2): track drag displacement so contextmenu is blocked ONLY during/after drag
  mapEl.addEventListener('mousedown', (e) => {
    if (e.button === 2) {
      state.rightDrag = { startX: e.clientX, startY: e.clientY, dragged: false };
      return;
    }
    if (e.button !== 1) return;
    const m = ctx.getMlMap();
    if (!m) return;
    bindMlLifecycle(ctx, m);
    e.preventDefault();
    e.stopPropagation();
    try { m.stop(); } catch (err) {}
    state.middleDrag = {
      startX: e.clientX,
      startY: e.clientY,
      startBearing: m.getBearing(),
      startPitch: m.getPitch(),
      rotated: false
    };
    mapEl.style.cursor = 'grabbing';
    const appMap = ctx.getMap();
    if (appMap) {
      if (typeof appMap.clearPendingBearing === 'function') appMap.clearPendingBearing();
      if (typeof appMap.setPitchDragging === 'function') appMap.setPitchDragging(true);
    }
    ctx.publishState();
  }, true);

  // Suppress browser contextmenu strictly when right-clicking was used to drag-rotate the map
  mapEl.addEventListener('contextmenu', (e) => {
    if ((state.rightDrag && state.rightDrag.dragged) || Date.now() < state.suppressContextUntil) {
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
    if (state.rightDrag && !state.rightDrag.dragged) {
      if (Math.hypot(e.clientX - state.rightDrag.startX, e.clientY - state.rightDrag.startY) >= 3) {
        state.rightDrag.dragged = true;
      }
    }
    if (!state.middleDrag) return;
    const m = ctx.getMlMap();
    if (!m) { endMiddleDrag(ctx, false); return; }
    e.preventDefault();

    const dx = e.clientX - state.middleDrag.startX;
    const dy = e.clientY - state.middleDrag.startY;
    if (dx === 0 && dy === 0) return;

    if (!state.middleDrag.rotated && Math.abs(dx) >= 1.5) {
      state.middleDrag.rotated = true;
      if (typeof window.gReleaseCompassBearingLock === 'function') {
        try { window.gReleaseCompassBearingLock(); } catch (err) {}
      }
    }

    const hm = globalThis.HikeMath;
    const cam = (hm && typeof hm.calcMiddleMouseCamera === 'function')
      ? hm.calcMiddleMouseCamera(state.middleDrag.startBearing, state.middleDrag.startPitch, dx, dy, {
          maxPitch: constants.MAX_PITCH,
          bearingSensitivity: constants.MIDDLE_MOUSE_BEARING_SENSITIVITY,
          pitchSensitivity: constants.MIDDLE_MOUSE_SENSITIVITY
        })
      : {
          bearing: state.middleDrag.startBearing + dx * constants.MIDDLE_MOUSE_BEARING_SENSITIVITY,
          pitch: Math.max(0, Math.min(constants.MAX_PITCH, state.middleDrag.startPitch - dy * constants.MIDDLE_MOUSE_SENSITIVITY))
        };

    try {
      m.jumpTo({ bearing: cam.bearing, pitch: cam.pitch });
    } catch (err) {}
    ctx.syncTerrainForPitch(m, true);
  }, { capture: true, passive: false });

  window.addEventListener('mouseup', (e) => {
    if (state.rightDrag && e.button === 2) {
      if (state.rightDrag.dragged) state.suppressContextUntil = Date.now() + 250;
      state.rightDrag = null;
    }
    if (state.middleDrag && e.button === 1) {
      e.preventDefault();
      endMiddleDrag(ctx, true);
    }
  }, true);

  window.addEventListener('blur', () => {
    state.rightDrag = null;
    if (state.middleDrag) endMiddleDrag(ctx, true);
  });
}
