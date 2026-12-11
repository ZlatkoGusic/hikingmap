// ViaPeak — 60 FPS car navigation camera loop, GPS snapping and 2D/3D mode switching (Level 3)
import { navState, gIsCarNavActive } from './state.js';
import { updRotLabel, gSyncSmartLocBtn } from './compass-heading.js';
import {
  gSyncCarViewBtn,
  gCancelCarNavResume,
  gStopCarNavLoop,
  gGetCarNavPadding,
  gSyncCarNavArrowMode,
  gCarNavSyncArrowRotation
} from './car-nav-ui.js';

export function gCarNavTick() {
  if (!gIsCarNavActive() || !navState.gCarNavEngine) {
    gStopCarNavLoop();
    return;
  }
  const desiredPad = gGetCarNavPadding(navState.gCarNavViewMode);
  if (navState.gCarNavEngine.targetPaddingTop !== desiredPad.top) {
    navState.gCarNavEngine.targetPaddingTop = desiredPad.top;
    navState.gCarNavEngine._wasSettled = false;
  }
  const now = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const prevSettled = !!navState.gCarNavEngine._wasSettled;
  const frame = HikeMath.stepCarNavInterpolator(navState.gCarNavEngine, now);
  if (!frame) {
    gStopCarNavLoop();
    return;
  }
  navState.gCarNavFrameCount++;
  navState.gCarNavEngine._wasSettled = !!frame.settled;

  // Keep heading globals cleanly aligned to interpolated car bearing without spawning legacy hdgRaf
  navState.hdg = frame.bearing;
  navState.rot = frame.bearing;
  navState.rawHdg = frame.bearing;
  navState.hdgTgt = frame.bearing;
  navState.hdgAt = Date.now();

  const canDriveCam = !!(locLock && !navState.calOn && map && typeof map.jumpCarNavFrame === 'function');
  const padTop = frame.paddingTop != null ? Math.round(frame.paddingTop) : desiredPad.top;
  const curPadTop = map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : 0;
  const needUpdate = !frame.settled || !prevSettled || (canDriveCam && Math.abs(curPadTop - padTop) > 2);

  if (needUpdate) {
    // Smoothly glide HTML user location marker every frame at 60 FPS while moving/transitioning
    if (meMarker && Number.isFinite(frame.lat) && Number.isFinite(frame.lng)) {
      meMarker.setLatLng([frame.lat, frame.lng]);
    }

    // Unified single-jumpTo camera update when following (skips camera override while user manually pans)
    if (canDriveCam) {
      const manualZoomPaused = Date.now() < gAutoZoomPauseUntil;
      const liveZoom = map.getZoom();
      if (manualZoomPaused && Number.isFinite(liveZoom)) {
        navState.gCarNavEngine.zoom = liveZoom;
        navState.gCarNavEngine.targetZoom = liveZoom;
      }
      const desiredZoom = manualZoomPaused ? liveZoom : frame.zoom;
      map.jumpCarNavFrame({
        center: [frame.lat, frame.lng],
        bearing: mapRot ? frame.bearing : map.getBearing(),
        zoom: desiredZoom,
        pitch: frame.pitch,
        padding: { top: padTop, bottom: 0, left: 0, right: 0 },
        terrainWanted: navState.gCarNavViewMode === '3d'
      });
    }

    gCarNavSyncArrowRotation(frame.bearing);
    gSyncSmartLocBtn();
  }
  navState.gCarNavRafId = requestAnimationFrame(gCarNavTick);
}

export function gStartCarNavLoop() {
  if (navState.gCarNavRafId) cancelAnimationFrame(navState.gCarNavRafId);
  navState.gCarNavFrameCount = 0;
  navState.gCarNavRafId = requestAnimationFrame(gCarNavTick);
}

export function gCarNavOnGps(pos, autoZoomTarget) {
  if (!gIsCarNavActive() || !pos || !pos.coords) return;
  const c = pos.coords;
  const rt = navState.navT.rt;
  const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const prevLocked = navState.gCarNavEngine ? navState.gCarNavEngine.lockedBearing : navState.hdg;
  const snap = HikeMath.snapCarToRoute({
    pos: { lat: c.latitude, lng: c.longitude },
    routePts: rt.pts,
    cumD: rt.cumD,
    hintIdx: navState.navT.idx,
    prevSnapped: navState.gCarNavEngine ? navState.gCarNavEngine.snapped : false,
    headingDeg: (c.heading != null && !isNaN(c.heading) && c.heading >= 0) ? c.heading : null,
    speedMps: (c.speed != null && !isNaN(c.speed) && c.speed >= 0) ? c.speed : null,
    lastLockedBearingDeg: prevLocked
  });
  navState.gCarNavLastSnap = snap;
  navState.navT.idx = snap.idx;

  // Update accuracy circle on 1 Hz GPS ticks only (avoids 60 FPS GeoJSON source rebuilds)
  if (meCircle && snap.displayPos) {
    meCircle.setLatLng(snap.displayPos).setRadius(snap.snapped ? Math.min(c.accuracy || 15, 18) : (c.accuracy || 15));
  }

  if (!navState.gCarNavEngine) {
    const cfg = HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode);
    const pad = gGetCarNavPadding(navState.gCarNavViewMode);
    const curPadTop = map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : pad.top;
    navState.gCarNavEngine = HikeMath.createCarNavInterpolator({
      lat: snap.displayPos.lat,
      lng: snap.displayPos.lng,
      bearing: snap.displayBearing,
      zoom: autoZoomTarget != null ? autoZoomTarget : (cfg.startupZoom || 17.9),
      pitch: cfg.pitch,
      paddingTop: curPadTop,
      targetPaddingTop: pad.top,
      snapped: snap.snapped,
      nowMs: nowPerf
    });
    gSyncCarNavArrowMode(true);
    gStartCarNavLoop();
  } else {
    navState.gCarNavEngine._wasSettled = false;
    HikeMath.pushCarNavGpsTarget(navState.gCarNavEngine, {
      lat: snap.displayPos.lat,
      lng: snap.displayPos.lng,
      bearing: snap.displayBearing,
      lockedBearing: snap.lockedBearing,
      zoom: (autoZoomTarget != null && Date.now() >= gAutoZoomPauseUntil) ? autoZoomTarget : null,
      speedMps: (c.speed != null && !isNaN(c.speed) && c.speed >= 0) ? c.speed : null,
      snapped: snap.snapped,
      nowMs: nowPerf
    });
  }
}

export function gCarNavResumeCamera() {
  if (!gIsCarNavActive() || !navState.gCarNavEngine) return;
  gCancelCarNavResume();
  gAutoZoomPauseUntil = 0;
  const cfg = HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode);
  const pad = gGetCarNavPadding(navState.gCarNavViewMode);
  const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const c = map && typeof map.getCenter === 'function' ? map.getCenter() : null;
  const curPadTop = map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : pad.top;
  const targetPt = navState.gCarNavLastSnap && navState.gCarNavLastSnap.displayPos
    ? navState.gCarNavLastSnap.displayPos
    : (me || (navState.navT && navState.navT.rt && navState.navT.rt.pts && navState.navT.rt.pts[0]));
  mapRot = true;
  locLock = true;
  setRotOrig(navState.gCarNavViewMode === '2d' ? 0.76 : 0.79);
  navState.gCarNavEngine._wasSettled = false;
  HikeMath.setCarNavInterpolatorTargets(navState.gCarNavEngine, {
    syncCamera: c ? {
      lat: c.lat,
      lng: c.lng,
      bearing: map.getBearing(),
      zoom: map.getZoom(),
      pitch: map._ml && map._ml.getPitch ? map._ml.getPitch() : cfg.pitch,
      paddingTop: curPadTop
    } : null,
    targetLat: targetPt ? targetPt.lat : navState.gCarNavEngine.targetLat,
    targetLng: targetPt ? targetPt.lng : navState.gCarNavEngine.targetLng,
    targetBearing: navState.gCarNavEngine.lockedBearing,
    targetPitch: cfg.pitch,
    targetPaddingTop: pad.top,
    durationMs: 420,
    nowMs: nowPerf
  });
  updRotLabel();
  gSyncSmartLocBtn();
  if (typeof gTickHud === 'function') gTickHud();
}

export function gScheduleCarNavResume() {
  if (!gIsCarNavActive()) return;
  const pauseMs = (typeof HikeMath !== 'undefined' && HikeMath.CAR_AUTO_ZOOM_PAUSE_MS) ? HikeMath.CAR_AUTO_ZOOM_PAUSE_MS : 9000;
  gAutoZoomUntil = 0;
  gAutoZoomPauseUntil = Date.now() + pauseMs;
  gCancelCarNavResume();
  navState.gCarNavResumeTimer = setTimeout(() => {
    navState.gCarNavResumeTimer = null;
    if (!gIsCarNavActive()) return;
    if (typeof gOverlayBlocksStatus === 'function' && gOverlayBlocksStatus()) return;
    gCarNavResumeCamera();
  }, pauseMs);
}

export function gToggleCarNavViewMode() {
  if (!gIsCarNavActive()) return;
  if (typeof gBeep === 'function') gBeep(true);
  const curCfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode)
    : { nextMode: navState.gCarNavViewMode === '2d' ? '3d' : '2d' };
  navState.gCarNavViewMode = curCfg.nextMode;
  const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode)
    : { mode: navState.gCarNavViewMode, pitch: navState.gCarNavViewMode === '2d' ? 0 : 62, terrainEnabled: navState.gCarNavViewMode !== '2d', headingUp: true, startupZoom: navState.gCarNavViewMode === '2d' ? 17.4 : 17.9 };
  const pad = gGetCarNavPadding(navState.gCarNavViewMode);
  mapRot = true;
  setRotOrig(navState.gCarNavViewMode === '2d' ? 0.76 : 0.79);
  gAutoZoomState = null;
  const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const manualZoomPaused = Date.now() < gAutoZoomPauseUntil;
  let nextZoom = null;
  if (!manualZoomPaused && typeof HikeMath !== 'undefined' && HikeMath.calcCarSpeedZoomTarget) {
    const hasSpd = typeof lastGpsSpeedMps !== 'undefined' && lastGpsSpeedMps != null && Number.isFinite(lastGpsSpeedMps) && lastGpsSpeedMps >= 0.8;
    const nt = navState.navT && navState.navT.lastTurn && navState.navT.lastTurn.idx >= 0 ? navState.navT.lastTurn : null;
    nextZoom = hasSpd
      ? HikeMath.calcCarSpeedZoomTarget(lastGpsSpeedMps * 3.6, nt ? nt.distM : null, nt ? nt.type : null, navState.gCarNavViewMode)
      : (cfg.startupZoom || (navState.gCarNavViewMode === '2d' ? 17.4 : 17.9));
  }
  if (navState.gCarNavEngine) {
    if (!locLock) {
      gCarNavResumeCamera();
    }
    navState.gCarNavEngine._wasSettled = false;
    HikeMath.setCarNavInterpolatorTargets(navState.gCarNavEngine, {
      targetPitch: cfg.pitch,
      targetPaddingTop: pad.top,
      targetZoom: nextZoom != null ? nextZoom : undefined,
      nowMs: nowPerf
    });
  } else if (map && typeof map.setCarNavCamera === 'function') {
    map.setCarNavCamera({
      center: locLock && me ? me : undefined,
      bearing: navState.hdg,
      zoom: nextZoom != null ? nextZoom : undefined,
      pitch: cfg.pitch,
      terrainEnabled: cfg.terrainEnabled,
      padding: { top: pad.top, bottom: 0, left: 0, right: 0 },
      duration: 380,
      animate: true
    });
  }
  gSyncCarViewBtn();
  updRotLabel();
  if (typeof gTickHud === 'function') gTickHud();
}
