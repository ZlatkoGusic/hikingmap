// ViaPeak — Car navigation UI helpers, padding, arrow alignment and diagnostics (Level 1)
import { navState, gIsCarNavActive } from './state.js';

export function gSyncCarViewBtn() {
  const btn = $('tCarViewBtn'), lbl = $('tCarViewLbl');
  if (!btn) return;
  const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode)
    : { mode: navState.gCarNavViewMode === '2d' ? '2d' : '3d', label: navState.gCarNavViewMode === '2d' ? '2D' : '3D', title: 'Režim auto navigacije' };
  if (btn.dataset.mode !== cfg.mode) btn.dataset.mode = cfg.mode;
  if (lbl) lbl.textContent = cfg.label;
  if (btn.getAttribute('aria-label') !== cfg.title) {
    btn.setAttribute('aria-label', cfg.title);
    btn.setAttribute('title', cfg.title);
  }
}

export function gCancelCarNavResume() {
  if (navState.gCarNavResumeTimer) {
    clearTimeout(navState.gCarNavResumeTimer);
    navState.gCarNavResumeTimer = null;
  }
}

export function gStopCarNavLoop() {
  if (navState.gCarNavRafId) {
    cancelAnimationFrame(navState.gCarNavRafId);
    navState.gCarNavRafId = 0;
  }
  navState.gCarNavEngine = null;
  navState.gCarNavLastSnap = null;
  if (map) {
    map._carNavCameraLockUntil = 0;
    map._inCarNavJump = false;
  }
}

export function gGetCarNavBottomUiHeight() {
  const vh = window.innerHeight || (map && map.getSize && map.getSize().y) || 800;
  const vw = window.innerWidth || (map && map.getSize && map.getSize().x) || 400;
  let maxBottomH = 0;
  const checkEl = (el) => {
    if (!el) return;
    const cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)) return;
    const r = el.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return;
    // Measure only visible bottom bars/controls that overlap the horizontal center corridor
    if (r.top > vh * 0.55 && r.left < vw * 0.65 && r.right > vw * 0.35) {
      const h = Math.max(0, vh - r.top);
      if (h > maxBottomH) maxBottomH = h;
    }
  };
  checkEl($('gStatus'));
  checkEl($('nav'));
  checkEl($('gKeys'));
  const touchBar = $('gTouchBar');
  if (touchBar) {
    const btns = touchBar.querySelectorAll('button');
    for (let i = 0; i < btns.length; i++) checkEl(btns[i]);
  }
  return Math.round(maxBottomH);
}

export function gGetCarNavPadding(mode) {
  const m = mode || navState.gCarNavViewMode || '3d';
  const vh = window.innerHeight || (map && map.getSize && map.getSize().y) || 800;
  const bottomUiHeightPx = gGetCarNavBottomUiHeight();
  if (typeof HikeMath !== 'undefined' && HikeMath.computeCarNavPadding) {
    return HikeMath.computeCarNavPadding({
      viewportHeight: vh,
      viewMode: m,
      bottomUiHeightPx,
      clearancePx: 44
    });
  }
  const frac = m === '2d' ? 0.52 : 0.58;
  return { top: Math.round(vh * frac), bottom: 0, left: 0, right: 0 };
}

export function gSyncCarNavArrowMode(active) {
  if (!meMarker) return;
  const el = meMarker.getElement();
  if (active) {
    if (el) {
      el.classList.add('car-nav-marker');
      if (el.firstChild) el.firstChild.style.transform = '';
    }
    if (typeof meMarker.setAlignment === 'function') {
      meMarker.setAlignment({ pitchAlignment: 'map', rotationAlignment: 'map' });
    }
  } else {
    if (el) {
      el.classList.remove('car-nav-marker');
    }
    if (typeof meMarker.setAlignment === 'function') {
      meMarker.setAlignment({ pitchAlignment: 'viewport', rotationAlignment: 'viewport', rotation: 0 });
    }
  }
}

export function gCarNavSyncArrowRotation(carBearingDeg) {
  if (!meMarker) return;
  gSyncCarNavArrowMode(true);
  if (typeof meMarker.setRotation === 'function') {
    meMarker.setRotation(carBearingDeg);
  }
}

export function gGetCarNavState() {
  const align = meMarker && typeof meMarker.getAlignment === 'function' ? meMarker.getAlignment() : { pitchAlignment: 'viewport', rotationAlignment: 'viewport', rotation: 0 };
  const mkEl = meMarker && typeof meMarker.getElement === 'function' ? meMarker.getElement() : null;
  const rect = mkEl ? mkEl.getBoundingClientRect() : null;
  const vh = window.innerHeight || 1;
  const markerYRatio = rect && rect.height > 0 ? +((rect.top + rect.height / 2) / vh).toFixed(3) : null;
  return {
    active: gIsCarNavActive(),
    rafRunning: !!navState.gCarNavRafId,
    frameCount: navState.gCarNavFrameCount,
    snapped: !!(navState.gCarNavEngine && navState.gCarNavEngine.snapped),
    lockedBearing: navState.gCarNavEngine ? +Number(navState.gCarNavEngine.lockedBearing || 0).toFixed(1) : 0,
    viewMode: navState.gCarNavViewMode,
    headingUp: !!mapRot,
    bearingDeg: map && typeof map.getBearing === 'function' ? +Number(map.getBearing()).toFixed(1) : 0,
    pitchDeg: map && map._ml && typeof map._ml.getPitch === 'function' ? +Number(map._ml.getPitch()).toFixed(1) : 0,
    paddingTop: map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : 0,
    bottomUiHeightPx: gGetCarNavBottomUiHeight(),
    terrainEnabled: !!(map && map._ml && typeof map._ml.getTerrain === 'function' && map._ml.getTerrain()),
    zoom: map && typeof map.getZoom === 'function' ? +Number(map.getZoom()).toFixed(2) : 0,
    autoZoomPaused: Date.now() < gAutoZoomPauseUntil,
    markerPitchAlignment: align.pitchAlignment,
    markerRotationAlignment: align.rotationAlignment,
    markerRotation: +Number(align.rotation || 0).toFixed(1),
    markerChildTransform: mkEl && mkEl.firstChild ? (mkEl.firstChild.style.transform || '') : '',
    markerCarClass: !!(mkEl && mkEl.classList.contains('car-nav-marker')),
    markerYRatio,
    settled: !!(navState.gCarNavEngine && navState.gCarNavEngine._wasSettled)
  };
}
