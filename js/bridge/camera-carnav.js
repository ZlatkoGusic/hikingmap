// ViaPeak — MapLibre Bridge Car Navigation Camera Controls (Level 1: depends only on ./geometry.js)
import {
  parseSafeLatLng,
  sanitizePadding
} from './geometry.js';

export function setCarNavCamera(adapter, opts = {}) {
  if (!adapter._ml) return adapter;
  const o = opts || {};
  const camOpts = {};
  if (o.center) {
    const p = parseSafeLatLng(o.center);
    if (!p) return adapter;
    camOpts.center = [p.lng, p.lat];
  }
  if (o.zoom != null && Number.isFinite(Number(o.zoom))) {
    camOpts.zoom = Math.max(1, Math.min(18, Number(o.zoom) - 1));
  }
  if (o.bearing != null && Number.isFinite(Number(o.bearing))) {
    camOpts.bearing = ((Number(o.bearing) % 360) + 360) % 360;
  }
  if (o.pitch != null && Number.isFinite(Number(o.pitch))) {
    camOpts.pitch = Math.max(0, Math.min(70, Number(o.pitch)));
  }
  if (o.padding) {
    const cleanPad = sanitizePadding(o.padding);
    if (cleanPad) {
      camOpts.padding = cleanPad;
      adapter._followPaddingTop = cleanPad.top;
    }
  }
  const dur = o.animate === false ? 0 : (Number.isFinite(o.duration) ? Number(o.duration) : 420);
  adapter._pendingBearing = null;

  // Handle 3D terrain toggle cleanly for Car Navigation (off in Auto 2D/3D, restored on exit if previously ON)
  if (o.terrainEnabled === true) {
    adapter._terrain3dActive = true;
    try {
      if (typeof globalThis.gTerrain3dRedrawTheme === 'function') globalThis.gTerrain3dRedrawTheme();
      if (adapter._ml.getSource && adapter._ml.getSource('terrain-dem')) {
        const curTer = typeof adapter._ml.getTerrain === 'function' ? adapter._ml.getTerrain() : null;
        if (!curTer || curTer.source !== 'terrain-dem') {
          adapter._ml.setTerrain({ source: 'terrain-dem', exaggeration: 1.3 });
        }
      }
      if (typeof globalThis.gTerrain3dSyncState === 'function') globalThis.gTerrain3dSyncState(true);
    } catch (err) {}
  } else if (o.terrainEnabled === false) {
    adapter._terrain3dActive = false;
    try {
      if (typeof adapter._ml.getTerrain === 'function' && adapter._ml.getTerrain()) {
        adapter._ml.setTerrain(null);
      }
      if (typeof globalThis.gTerrain3dSyncState === 'function') globalThis.gTerrain3dSyncState(false);
    } catch (err) {}
  }

  if (typeof adapter._ml.stop === 'function') {
    try { adapter._ml.stop(); } catch (err) {}
  }

  if (dur > 0) {
    camOpts.duration = dur;
    camOpts.essential = true;
    adapter._followEaseUntil = Date.now() + dur + 60;
    adapter._carNavCameraLockUntil = Date.now() + dur + 250;
    if (o.pitch != null) {
      adapter.setTerrainTransitionLock(dur + 80);
    }
    let settled = false;
    const finishCarCam = () => {
      if (settled) return;
      settled = true;
      adapter._carNavCameraLockUntil = 0;
      adapter._mlPitching = false;
      adapter.setTerrainTransitionLock(0);
      if (o.terrainEnabled === false && adapter._ml) {
        try {
          if (typeof adapter._ml.getTerrain === 'function' && adapter._ml.getTerrain()) {
            adapter._ml.setTerrain(null);
          }
        } catch (err) {}
      }
      if (o.terrainEnabled !== undefined && typeof globalThis.gTerrain3dSyncState === 'function') {
        globalThis.gTerrain3dSyncState(!!o.terrainEnabled);
      }
    };
    adapter._ml.once('moveend', finishCarCam);
    setTimeout(finishCarCam, dur + 260);
    adapter._ml.easeTo(camOpts);
  } else {
    adapter._followEaseUntil = 0;
    adapter._carNavCameraLockUntil = 0;
    adapter._mlPitching = false;
    adapter.setTerrainTransitionLock(0);
    adapter._ml.jumpTo(camOpts);
    if (o.terrainEnabled !== undefined && typeof globalThis.gTerrain3dSyncState === 'function') {
      globalThis.gTerrain3dSyncState(!!o.terrainEnabled);
    }
  }
  return adapter;
}

export function jumpCarNavFrame(adapter, opts = {}) {
  if (!adapter._ml) return adapter;
  const o = opts || {};
  const camOpts = {};
  if (o.center) {
    const p = parseSafeLatLng(o.center);
    if (!p) return adapter;
    camOpts.center = [p.lng, p.lat];
  }
  if (o.zoom != null && Number.isFinite(Number(o.zoom))) {
    camOpts.zoom = Math.max(1, Math.min(18, Number(o.zoom) - 1));
  }
  if (o.bearing != null && Number.isFinite(Number(o.bearing))) {
    camOpts.bearing = ((Number(o.bearing) % 360) + 360) % 360;
  }
  if (o.pitch != null && Number.isFinite(Number(o.pitch))) {
    camOpts.pitch = Math.max(0, Math.min(70, Number(o.pitch)));
  }
  if (o.padding) {
    const cleanPad = sanitizePadding(o.padding);
    if (cleanPad) {
      camOpts.padding = cleanPad;
      adapter._followPaddingTop = cleanPad.top;
    }
  }

  const targetPitch = camOpts.pitch != null ? camOpts.pitch : adapter._ml.getPitch();
  adapter._carNavCameraLockUntil = Date.now() + 250;

  if (o.terrainWanted === true && targetPitch > 3) {
    if (!adapter._terrain3dActive) {
      adapter._terrain3dActive = true;
      try {
        if (typeof globalThis.gTerrain3dRedrawTheme === 'function') globalThis.gTerrain3dRedrawTheme();
        if (adapter._ml.getSource && adapter._ml.getSource('terrain-dem')) {
          const curTer = typeof adapter._ml.getTerrain === 'function' ? adapter._ml.getTerrain() : null;
          if (!curTer || curTer.source !== 'terrain-dem') {
            adapter._ml.setTerrain({ source: 'terrain-dem', exaggeration: 1.3 });
          }
        }
        if (typeof globalThis.gTerrain3dSyncState === 'function') globalThis.gTerrain3dSyncState(true);
      } catch (err) {}
    }
  } else if (o.terrainWanted === false) {
    if (adapter._terrain3dActive || (typeof adapter._ml.getTerrain === 'function' && adapter._ml.getTerrain())) {
      adapter._terrain3dActive = false;
      try {
        if (typeof adapter._ml.getTerrain === 'function' && adapter._ml.getTerrain()) {
          adapter._ml.setTerrain(null);
        }
        if (typeof globalThis.gTerrain3dSyncState === 'function') globalThis.gTerrain3dSyncState(false);
      } catch (err) {}
    }
  }

  adapter._inCarNavJump = true;
  try {
    adapter._ml.jumpTo(camOpts);
  } finally {
    adapter._inCarNavJump = false;
  }
  return adapter;
}
