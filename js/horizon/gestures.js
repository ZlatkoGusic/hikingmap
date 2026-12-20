// ViaPeak — 2.5D Horizon touch optical zoom, 2-finger pinch, 360° pan & swipe-up map toggle (Nivo 3)
import { G_HORIZ_FOV, G_HORIZ_DEFAULT_ZOOM, hz, gHorizSyncFitBtn, gHorizSyncCompBtn, gHorizSyncZoomUi, gHorizSyncMapToggleUi } from './state.js';
import { gHorizSyncMap, gHorizFrameMap } from './map-sync.js';
import { gHorizReproject, gHorizDraw } from './render.js';
import { gHorizOpenDetail } from './drawer.js';

let _onViewportResize = null, _onGloveRenderFocus = null;
let _mapResizeTimer = null, _mapTransitionHandler = null;
const isGlove = () => typeof document !== 'undefined' && document.body && document.body.classList.contains('g-glove');

export function gHorizBindGestureHandlers(handlers = {}) {
  _onViewportResize = typeof handlers.onViewportResize === 'function' ? handlers.onViewportResize : null;
  _onGloveRenderFocus = typeof handlers.onGloveRenderFocus === 'function' ? handlers.onGloveRenderFocus : null;
}

export function gHorizApplyZoom(nextZoom, immediateReproject = true) {
  if (!hz.on) return;
  const z = globalThis.HikeMath.calcHorizonZoomFov(G_HORIZ_FOV, nextZoom);
  hz.zoom = z.zoom;
  hz.fov = z.fovDeg;
  gHorizSyncZoomUi();
  if (immediateReproject) { gHorizReproject(); if (hz.mapOpen) gHorizSyncMap(true); }
  else { gHorizDraw(false); if (hz.mapOpen) gHorizSyncMap(false); }
}

export function gHorizStepZoom(dir = 0) {
  if (!hz.on || isGlove()) return;
  const next = dir === 0 ? G_HORIZ_DEFAULT_ZOOM : globalThis.HikeMath.stepHorizonZoom(hz.zoom, dir);
  gHorizApplyZoom(next, true);
}

export function gHorizCancelMapResize() {
  clearTimeout(_mapResizeTimer);
  _mapResizeTimer = null;
  const elHz = $('gHoriz');
  if (elHz && _mapTransitionHandler) {
    elHz.removeEventListener('transitionend', _mapTransitionHandler);
    _mapTransitionHandler = null;
  }
}

export function gHorizSetMapOpen(open) {
  hz.mapOpen = Boolean(open);
  gHorizSyncMapToggleUi();
  gHorizCancelMapResize();
  const finalizeLayout = () => {
    gHorizCancelMapResize();
    if (!hz.on) return;
    if (typeof map !== 'undefined' && map && typeof map.invalidateSize === 'function') map.invalidateSize();
    if (_onViewportResize) _onViewportResize();
    else gHorizDraw(true);
    if (hz.mapOpen) { hz.mapManualZoom = false; gHorizSyncFitBtn(); gHorizSyncMap(true); gHorizFrameMap(); }
  };
  requestAnimationFrame(() => {
    if (!hz.on) return;
    gHorizDraw(false);
    if (hz.mapOpen) {
      if (typeof map !== 'undefined' && map && typeof map.invalidateSize === 'function') map.invalidateSize();
      gHorizSyncMap(true);
    }
  });
  const elHz = $('gHoriz');
  if (elHz) {
    _mapTransitionHandler = ev => { if (ev.target === elHz && ev.propertyName === 'height') finalizeLayout(); };
    elHz.addEventListener('transitionend', _mapTransitionHandler);
  }
  _mapResizeTimer = setTimeout(finalizeLayout, 290);
  if (_onGloveRenderFocus) _onGloveRenderFocus();
}

export function gHorizToggleMap() { if (hz.on) gHorizSetMapOpen(!hz.mapOpen); }

export function bindHorizonStageGestures() {
  const stg = $('hzStage');
  if (!stg) return;
  const ptrs = new Map();
  let dragging = false, pinching = false, pinchCooldown = false, moved = false;
  let startX = 0, startY = 0, startAz = 0, startPitch = 0, pinchStartDist = 0, pinchStartZoom = G_HORIZ_DEFAULT_ZOOM;
  const getPinchDist = () => {
    const a = [...ptrs.values()];
    return a.length < 2 ? 0 : Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y);
  };

  stg.addEventListener('pointerdown', e => {
    if (!hz.on || e.target.closest('button, .hzZoomPill')) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { stg.setPointerCapture(e.pointerId); } catch (err) {}
    if (ptrs.size >= 2 && !isGlove()) {
      dragging = false; moved = true; pinching = true; pinchCooldown = true;
      pinchStartDist = Math.max(20, getPinchDist());
      pinchStartZoom = hz.zoom || G_HORIZ_DEFAULT_ZOOM;
      return;
    }
    if (ptrs.size === 1 && !pinchCooldown) {
      dragging = true; moved = false;
      startX = e.clientX; startY = e.clientY; startAz = hz.az; startPitch = hz.pitchOff;
    }
  });

  stg.addEventListener('pointermove', e => {
    if (!hz.on || !ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinching && ptrs.size >= 2 && !isGlove()) {
      const dist = getPinchDist();
      if (dist > 10 && pinchStartDist > 10) gHorizApplyZoom(pinchStartZoom * (dist / pinchStartDist), false);
      return;
    }
    if (!dragging || pinchCooldown) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 4) moved = true;
    if (!moved) return;
    hz.followComp = false;
    gHorizSyncCompBtn();
    const W = stg.clientWidth || 360;
    hz.az = (((startAz - (dx / W) * hz.fov) % 360) + 360) % 360;
    hz.pitchOff = Math.max(-14, Math.min(18, startPitch + (dy / W) * hz.fov));
    gHorizDraw(false);
  });

  const endPtr = e => {
    const wasDragging = dragging, wasPinching = pinching;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2 && pinching) { pinching = false; pinchCooldown = true; gHorizReproject(); }
    if (ptrs.size === 0) {
      dragging = false; pinching = false;
      const hadCooldown = pinchCooldown;
      pinchCooldown = false;
      if (hadCooldown || wasPinching) return;
    }
    if (!wasDragging) return;
    dragging = false;
    const tapPool = hz.placed.concat(hz.extraDots);
    if (!moved && hz.on && tapPool.length) {
      const rect = stg.getBoundingClientRect(), px = e.clientX - rect.left, py = e.clientY - rect.top;
      let best = null, bestD = 42;
      for (let i = 0; i < tapPool.length; i++) {
        const it = tapPool[i];
        const d = Math.min(it.lx != null && it.ly != null ? Math.hypot(px - it.lx, py - it.ly) : Infinity, Math.hypot(px - it.x, py - it.y));
        if (d < bestD) { bestD = d; best = it; }
      }
      if (best) {
        if (hz.locked && best.name === hz.locked.name && Math.abs(best.azDeg - hz.locked.azDeg) < 0.4) gHorizOpenDetail(best);
        else { hz.followComp = false; hz.az = best.azDeg; hz.pitchOff = 0; gHorizSyncCompBtn(); gHorizDraw(true); }
      }
    } else if (moved) gHorizSyncMap(true);
  };
  stg.addEventListener('pointerup', endPtr);
  stg.addEventListener('pointercancel', endPtr);
  stg.addEventListener('dblclick', e => {
    if (!hz.on || e.target.closest('button, .hzZoomPill')) return;
    if (Math.abs(hz.pitchOff) > 0.2) { hz.pitchOff = 0; gHorizDraw(false); }
  });
}

export function bindHorizonMapSwipe() {
  const foot = $('hzFoot');
  if (!foot) return;
  let ptrId = null, startX = 0, startY = 0, suppressClickUntil = 0;
  foot.addEventListener('click', e => {
    if (Date.now() < suppressClickUntil && e.target && e.target.closest('#hzMapToggle')) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  foot.addEventListener('pointerdown', e => {
    if (!hz.on || isGlove() || (e.target && e.target.closest('.hzAct'))) return;
    ptrId = e.pointerId; startX = e.clientX; startY = e.clientY; e.stopPropagation();
  });
  const finishSwipe = (e, cancelled) => {
    if (ptrId === null || e.pointerId !== ptrId) return;
    ptrId = null;
    if (cancelled || !hz.on) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.abs(dy) > Math.abs(dx) * 1.25 && Math.abs(dy) >= 22) {
      suppressClickUntil = Date.now() + 320;
      if (dy < 0 && !hz.mapOpen) gHorizSetMapOpen(true);
      else if (dy > 0 && hz.mapOpen) gHorizSetMapOpen(false);
    }
  };
  foot.addEventListener('pointerup', e => finishSwipe(e, false));
  foot.addEventListener('pointercancel', e => finishSwipe(e, true));
}
