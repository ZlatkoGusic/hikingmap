// ViaPeak — Car navigation UI helpers, padding, arrow alignment, terrain snapshot & auto-zoom (Level 1)
import { coreState } from '../core/state.js';
import { t, getLang } from '../core/i18n.js';
import { navState, gIsCarNavActive } from './state.js';

let preCarTerrainSnap = null;

export function gCarNavCapturePreTerrain(mapObj) {
  const m = mapObj || (typeof map !== 'undefined' ? map : null);
  const ml = m && m._ml ? m._ml : null;
  const hadTerrain3d = Boolean(
    (typeof window !== 'undefined' && typeof window.gTerrain3dIsActive === 'function' && window.gTerrain3dIsActive()) ||
    (ml && typeof ml.getTerrain === 'function' && ml.getTerrain())
  );
  const pitch = ml && typeof ml.getPitch === 'function' ? (Number(ml.getPitch()) || 0) : 0;
  preCarTerrainSnap = { hadTerrain3d, pitch };
  if (m) { m._carNavSuppressTerrain = true; m._terrain3dActive = false; }
  if (ml && typeof ml.getTerrain === 'function' && ml.getTerrain()) {
    try { ml.setTerrain(null); } catch (e) {}
  }
  if (typeof globalThis.gTerrain3dSyncState === 'function') globalThis.gTerrain3dSyncState(false);
  return preCarTerrainSnap;
}

export function gCarNavRestorePostTerrain(mapObj) {
  const m = mapObj || (typeof map !== 'undefined' ? map : null);
  const snap = preCarTerrainSnap;
  preCarTerrainSnap = null;
  if (m) m._carNavSuppressTerrain = false;
  if (m && typeof m.invalidateSize === 'function') m.invalidateSize();
  if (m && typeof m.setCarNavCamera === 'function') {
    if (snap && snap.hadTerrain3d) {
      const restorePitch = Math.max(20, Math.min(70, Number(snap.pitch) || 45));
      m.setCarNavCamera({
        pitch: restorePitch,
        bearing: 0,
        terrainEnabled: true,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 360,
        animate: true
      });
    } else {
      m.setCarNavCamera({
        pitch: 0,
        bearing: 0,
        terrainEnabled: false,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 350,
        animate: true
      });
    }
  }
}

export function gComputeCarAutoZoom(pos, turnOverride) {
  const curZ = coreState.map && typeof coreState.map.getZoom === 'function' ? coreState.map.getZoom() : 15;
  if (!coreState.gAutoZoom || typeof HikeMath === 'undefined' || !HikeMath.stepCarAutoZoom) return curZ;
  const c = pos && pos.coords ? pos.coords : {};
  const isNav = Boolean(navState.navT);
  const nt = turnOverride !== undefined
    ? turnOverride
    : (isNav && navState.navT.lastTurn && navState.navT.lastTurn.idx >= 0 ? navState.navT.lastTurn : null);
  const maxZ = coreState.map && typeof coreState.map.getMaxZoom === 'function' ? coreState.map.getMaxZoom() : 19;
  const accM = c.accuracy != null && Number.isFinite(Number(c.accuracy)) && Number(c.accuracy) > 0 ? Number(c.accuracy) : null;
  const spdMps = c.speed != null && Number.isFinite(Number(c.speed)) && Number(c.speed) >= 0 ? Number(c.speed) : null;
  const res = HikeMath.stepCarAutoZoom(coreState.gAutoZoomState, {
    enabled: coreState.gAutoZoom,
    locLock: !!(coreState.locLock || coreState.follow),
    calOn: !!navState.calOn,
    toolActive: !!coreState.mode,
    navActive: isNav,
    navProfile: isNav ? (navState.navT.prof || 'trail') : '',
    recActive: typeof rec !== 'undefined' && !!rec,
    viewMode: (isNav && navState.navT.prof === 'car') ? navState.gCarNavViewMode : '3d',
    speedMps: spdMps,
    accuracyM: accM,
    lat: c.latitude,
    lng: c.longitude,
    currentZoom: curZ,
    maxZoom: maxZ,
    nextTurnDistM: nt ? nt.distM : null,
    nextTurnType: nt ? nt.type : null,
    manualPauseUntil: coreState.gAutoZoomPauseUntil,
    nowMs: Date.now()
  });
  coreState.gAutoZoomState = res.nextState;
  return res.zoom != null ? res.zoom : curZ;
}

export function gSyncCarViewBtn() {
  const btn = $('tCarViewBtn'), lbl = $('tCarViewLbl');
  if (!btn) return;
  const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode, getLang())
    : { mode: navState.gCarNavViewMode === '2d' ? '2d' : '3d', label: navState.gCarNavViewMode === '2d' ? '2D' : '3D', title: t('nav.carNavMode') };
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

let lastCarMode = null;
let lastCarMarker = null;
let lastCarRotDeg = null;

export function gSyncCarNavArrowMode(active) {
  if (!meMarker) return;
  const on = Boolean(active);
  if (meMarker === lastCarMarker && on === lastCarMode) return;
  lastCarMarker = meMarker;
  lastCarMode = on;
  if (!on) lastCarRotDeg = null;
  const el = meMarker.getElement();
  if (on) {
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
  const raw = Number(carBearingDeg);
  const rot = Number.isFinite(raw) ? (((raw % 360) + 360) % 360) : 0;
  const diff = lastCarRotDeg === null
    ? 999
    : Math.abs(typeof HikeMath !== 'undefined' && HikeMath.shortestAngleDelta ? HikeMath.shortestAngleDelta(lastCarRotDeg, rot) : (rot - lastCarRotDeg));
  if (diff < 0.5) return;
  lastCarRotDeg = rot;
  if (typeof meMarker.setRotation === 'function') {
    meMarker.setRotation(rot);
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
