// ViaPeak — Touch/Glove Mode Controller, Smart GPS/North Cycle & Map Gesture Listeners (Level 4)
import {
  uiState,
  gBeep,
  gAimActive
} from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gCheckSnap } from './snap.js';
import { gMenuClose, gTickHud } from './hud.js';
import { resumePedestrianNavCourseUp } from '../nav/nav-rz-camera.js';

let _init = false;
let _onMenuRender = null;
let _onCloseAccountSheet = null;

export function bindTouchModeHandlers({ onMenuRender, onCloseAccountSheet } = {}) {
  _onMenuRender = typeof onMenuRender === 'function' ? onMenuRender : null;
  _onCloseAccountSheet = typeof onCloseAccountSheet === 'function' ? onCloseAccountSheet : null;
}

export function initTouchMode() {
  if (_init) return;
  _init = true;
  if (!uiState.gTouchMode) {
    ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'tapHold'].forEach(h => map[h] && map[h].disable());
    $('q').setAttribute('readonly', 'readonly'); $('q').setAttribute('inputmode', 'none');
  }
  map.on('dragstart', () => {
    if (!uiState.gTouchMode) return;
    locLock = false;
    if (typeof follow !== 'undefined') follow = false;
    if (typeof mapRot !== 'undefined' && mapRot) {
      if (typeof gReleaseCompassBearingLock === 'function') gReleaseCompassBearingLock();
      else { mapRot = false; mapRotDeg = 0; mapAng = 0; lastCrDeg = 0; }
    }
    const hadRt = uiState.gSnapRtIdx !== null || uiState.gSnapAltIdx !== null || uiState.gSnapRouteOpen;
    const hadMk = !!uiState.gSnapMk;
    if (hadRt || hadMk || uiState.gSnapTrk) {
      uiState.gSnapMk = null; uiState.gSnapTrk = null; uiState.gSnapRtIdx = null; uiState.gSnapAltIdx = null; uiState.gSnapRouteOpen = false;
      if (hadRt && rPts.length) routeDraw();
      if (hadMk) drawMarks();
    }
    if (typeof navT !== 'undefined' && navT && navT.rt && navT.prof === 'car' && typeof gScheduleCarNavResume === 'function') {
      gScheduleCarNavResume();
    }
    if (typeof updRotLabel === 'function') updRotLabel();
    gTickHud();
  });
  map.on('moveend', () => {
    if (!uiState.gTouchMode) return;
    if ($('sheet').style.display === 'block' || $('gMenu').classList.contains('on') || uiState.gAccountOpen) return;
    if ($('ip').style.display === 'block' && $('ip').classList.contains('route-dock')) return;
    const canSnapRoute = mode === 'route' && rPts.length > 0;
    const canSnapMapObj = !locLock && !gAimActive() && (MK.length > 0 || (curTrack && trk.getLayers().length > 0));
    if (!canSnapRoute && !canSnapMapObj) return;
    gCheckSnap(); gUpdateCross(); gTickHud();
  });
}

export function gSetTouchMode(on, silent = false) {
  uiState.gTouchMode = !!on;
  try { localStorage.setItem('hike_touch', uiState.gTouchMode ? '1' : '0'); } catch (e) {}
  document.body.classList.toggle('g-touch', uiState.gTouchMode);
  document.body.classList.toggle('g-glove', !uiState.gTouchMode);
  const deck = $('gDeck');
  if (deck) deck.hidden = uiState.gTouchMode;
  if (!uiState.gTouchMode && uiState.gAccountOpen && _onCloseAccountSheet) _onCloseAccountSheet(false);
  if (!uiState.gTouchMode && uiState.gStack.length && uiState.gStack[uiState.gStack.length - 1].id === 'layers') {
    uiState.gStack.pop();
    if (!uiState.gStack.length) gMenuClose();
  }
  ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom'].forEach(h => {
    if (!map[h]) return;
    if (uiState.gTouchMode) map[h].enable(); else map[h].disable();
  });
  if (uiState.gTouchMode) { $('q').removeAttribute('readonly'); $('q').removeAttribute('inputmode'); }
  else { $('q').setAttribute('readonly', 'readonly'); $('q').setAttribute('inputmode', 'none'); }
  if (uiState.gSnapAltIdx !== null || uiState.gSnapRouteOpen) {
    uiState.gSnapAltIdx = null; uiState.gSnapRouteOpen = false;
    if (rSegs.length) routeDraw();
  }
  if (!silent) gBeep(true);
  if ($('gMenu').classList.contains('on') && _onMenuRender) _onMenuRender();
  if ($('ip').style.display === 'block' && $('ip').classList.contains('route-dock') && rSegs.length) routeInfo();
  gUpdateCross(); gTickHud();
  setTimeout(gRefit, 80);
}

export function gLocCycle() {
  if (uiState.gAccountOpen && _onCloseAccountSheet) _onCloseAccountSheet(true);
  const isPedNav = typeof navT !== 'undefined' && Boolean(navT && navT.rt && navT.prof !== 'car');
  if (isPedNav && (!locLock || !mapRot)) {
    gBeep(true);
    resumePedestrianNavCourseUp();
    uiState.gRotHintUntil = Date.now() + 2200;
    gUpdateCross();
    gTickHud();
    return;
  }
  const b = (map && typeof map.getBearing === 'function') ? Number(map.getBearing()) || 0 : 0;
  const plan = (typeof HikeMath !== 'undefined' && typeof HikeMath.computeSmartNavButtonAction === 'function')
    ? HikeMath.computeSmartNavButtonAction({
        locLock: !!locLock,
        follow: !!(typeof follow !== 'undefined' && follow),
        mapRot: !!mapRot,
        bearing: b,
        duration: 300
      })
    : {
        action: !locLock ? (Math.abs(b) > 2 ? 'align-north-only' : 'enable-follow-north') : (!mapRot ? 'enable-heading-up' : 'disable-heading-up-keep-follow'),
        easeToOpts: { bearing: 0, duration: 300 }
      };

  // State A (free-rot): ONLY rotate current view to North, strictly preserving center, zoom & 3D pitch
  if (plan.action === 'align-north-only') {
    if (typeof gAlignNorth === 'function') {
      gAlignNorth();
    } else {
      gBeep(true);
      if (map && typeof map.alignNorth === 'function') map.alignNorth(300);
      else if (map && map._ml && typeof map._ml.easeTo === 'function') map._ml.easeTo({ bearing: 0, duration: 300 });
      if (typeof updRotLabel === 'function') updRotLabel();
      gTickHud();
    }
    return;
  }

  gBeep(true);

  // State B (free-north): enable GPS follow (North-Up), center in lower third preserving 3D pitch
  if (plan.action === 'enable-follow-north') {
    if (typeof mapRot !== 'undefined' && mapRot) {
      if (typeof gReleaseCompassBearingLock === 'function') gReleaseCompassBearingLock();
      else { mapRot = false; mapRotDeg = 0; mapAng = 0; lastCrDeg = 0; }
    }
    if (Math.abs(b) > 0.1 && map && map._ml && typeof map._ml.setBearing === 'function') {
      map._ml.setBearing(0);
    }
    locGo();
    if (typeof updRotLabel === 'function') updRotLabel();
    gUpdateCross();
    gTickHud();
    return;
  }

  // State C (follow-north): enable Compass / Heading-Up while keeping GPS in lower third
  if (plan.action === 'enable-heading-up') {
    compassListen();
    setMapRot(true);
    uiState.gRotHintUntil = Date.now() + 2200;
    gTickHud();
    return;
  }

  // State D (follow-heading): disable Heading-Up and ease bearing to 0, KEEPING GPS follow active
  if (typeof rotSnapT !== 'undefined') clearTimeout(rotSnapT);
  mapRot = false;
  mapRotDeg = 0; mapAng = 0; lastCrDeg = 0;
  if (map && typeof map.clearPendingBearing === 'function') map.clearPendingBearing();
  if (map && typeof map.alignNorth === 'function') {
    map.alignNorth(plan.easeToOpts ? plan.easeToOpts.duration : 300);
  } else if (map && map._ml && typeof map._ml.easeTo === 'function') {
    map._ml.easeTo(plan.easeToOpts || { bearing: 0, duration: 300 });
  }
  if (typeof updRotLabel === 'function') updRotLabel();
  uiState.gRotHintUntil = Date.now() + 2200;
  gTickHud();
}
