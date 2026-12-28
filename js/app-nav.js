// ViaPeak — Compass (WMM-2025), Route Planner, Scale, Markers, Turn-by-Turn Nav, Sunset & SOS
import { onLangChange } from './core/i18n.js';
import {
  navState,
  CAL_HINT,
  norm180,
  fmtSign,
  catOf,
  getArrowIcon,
  initNavPersistedState
} from './nav/state.js';
import {
  unlockTick,
  initNavAudio,
  calTick,
  toggleNavSound,
  turnSvg
} from './nav/audio.js';
import {
  updScale,
  initScaleBar,
  sunOpen,
  utm,
  dms,
  sosTick,
  sosOpen,
  sosCopy,
  sosShare,
  sosSms
} from './nav/scale-sun-sos.js';
import {
  bindCompassHandlers,
  setMapRot,
  gReleaseCompassBearingLock,
  gSyncSmartLocBtn,
  gAlignNorth,
  updRotLabel,
  updDecl,
  updDeclBtn,
  updCalPill,
  updCalMeta,
  applyHdg,
  checkGpsDrift,
  setHdg,
  compassListen,
  initCompassHeading
} from './nav/compass-heading.js';
import {
  setHdgOff,
  toggleDecl,
  calAlignTo,
  calWalk,
  walkSample,
  initCalDialListeners
} from './nav/compass-dial.js';
import {
  gSkyOpts,
  calAlignSky,
  calSky,
  calReset,
  calToggle,
  gStartStandardCompassCal,
  gStartWalkCompassCal,
  gStartSkyCompassCal,
  gDismissCalPill,
  gToggleCalPillReminder,
  gOpenCompassAlignPrompt,
  syncCalSkyUi,
  initCompassSkyListeners
} from './nav/compass-sky.js';
import {
  initInfoObserver,
  routePickAlt,
  routeDraw,
  routePtDelAsk,
  routeInfo,
  routeSave,
  routeExportGpx
} from './nav/route-view.js';
import { routeSegAlts } from './nav/route-api.js';
import {
  cancelActiveRouteRequest,
  rtProfNext,
  setRouteProfile,
  routeAdd,
  routeStartVia,
  routeInsertVia,
  routePtDelYes,
  routeToPoint
} from './nav/route-planner.js';
import {
  initMarkers,
  saveMarks,
  drawMarks,
  markHere,
  markPick,
  markForm,
  mkPick,
  markSave,
  markInfo,
  routeToMark,
  markEdit,
  markDel,
  markDelYes,
  markList,
  markListRefresh,
  exportMarks
} from './nav/markers.js';
import { bindGpsHandlers } from './core/gps.js';
import {
  gSyncCarViewBtn,
  gCancelCarNavResume,
  gGetCarNavState,
  gComputeCarAutoZoom
} from './nav/car-nav-ui.js';
import {
  gCarNavOnGps,
  gCarNavResumeCamera,
  gScheduleCarNavResume,
  gToggleCarNavViewMode
} from './nav/car-nav.js';
import { navUpdate } from './nav/nav-update.js';
import {
  navOpen,
  navMark,
  navPick,
  navFollow,
  navFollowRoute,
  navTo,
  navAskStop,
  navConfirmStop,
  navCancelStop
} from './nav/nav-session.js';
import { initNavRzCamera } from './nav/nav-rz-camera.js';

initNavPersistedState();

// Live window.* state contract (38 shared properties + lazy ARROW + CAL_HINT)
for (const key of [
  'pickCb', 'MK', 'mkDraft', 'navT', 'hdg', 'hdgAt', 'meAlt', 'meAcc',
  'rPts', 'rSegs', 'hdgOff', 'calOn', 'gotOri', 'declOn', 'declDeg',
  'lastBeta', 'gpsMode', 'walk', 'calTarget', 'calSunSt', 'calSkyAligned',
  'dragHoldUntil', 'lastCrDeg', 'hdgRaf', 'gCalPillHidePerm', 'tickCtx',
  'navSoundOn', 'gSkyList', 'gSkyIdx', 'oriOn', 'rtProfVal', 'routeDestName',
  'routeViaMode', 'gRouteTapBlockUntil', 'gRouteKeepFocus', 'gRetryRoutePt',
  'gCarNavViewMode', 'gCarNavResumeTimer'
]) {
  Object.defineProperty(window, key, {
    get: () => navState[key],
    set: v => { navState[key] = v; },
    configurable: true
  });
}
Object.defineProperty(window, 'ARROW', {
  get: () => getArrowIcon(),
  configurable: true
});
window.CAL_HINT = CAL_HINT;

// Public window.* function contract (84 functions, registered after all declarations — zero TDZ)
Object.assign(window, {
  // Compass, rotation & calibration (28)
  setMapRot,
  gReleaseCompassBearingLock,
  gSyncSmartLocBtn,
  gAlignNorth,
  gOpenCompassAlignPrompt,
  gStartStandardCompassCal,
  gStartWalkCompassCal,
  gStartSkyCompassCal,
  gDismissCalPill,
  gToggleCalPillReminder,
  updRotLabel,
  applyHdg,
  checkGpsDrift,
  setHdg,
  norm180,
  fmtSign,
  setHdgOff,
  calReset,
  updDecl,
  toggleDecl,
  calAlignTo,
  calWalk,
  walkSample,
  calAlignSky,
  gSkyOpts,
  calSky,
  calToggle,
  compassListen,
  // Audio & turn icons (4)
  unlockTick,
  calTick,
  toggleNavSound,
  turnSvg,
  // Route planner (12)
  rtProfNext,
  setRouteProfile,
  routePickAlt,
  routeDraw,
  routeAdd,
  routeStartVia,
  routeInsertVia,
  routePtDelAsk,
  routePtDelYes,
  routeInfo,
  routeSave,
  routeExportGpx,
  routeSegAlts,
  gAbortRouteRequest: cancelActiveRouteRequest,
  // Markers & route-to-point (16)
  catOf,
  saveMarks,
  drawMarks,
  markHere,
  markPick,
  markForm,
  mkPick,
  markSave,
  markInfo,
  routeToPoint,
  routeToMark,
  markEdit,
  markDel,
  markDelYes,
  markList,
  exportMarks,
  // Car navigation camera (7)
  gSyncCarViewBtn,
  gCancelCarNavResume,
  gCarNavOnGps,
  gCarNavResumeCamera,
  gScheduleCarNavResume,
  gToggleCarNavViewMode,
  gGetCarNavState,
  // Turn-by-turn & direct navigation (10)
  navOpen,
  navMark,
  navPick,
  navFollow,
  navFollowRoute,
  navTo,
  navAskStop,
  navConfirmStop,
  navCancelStop,
  navUpdate,
  // Scale, sun, coords & SOS (9)
  updScale,
  sunOpen,
  utm,
  dms,
  sosTick,
  sosOpen,
  sosCopy,
  sosShare,
  sosSms
});

// Synchronous handler binding & module initialization (after all declarations & window.* exports — zero TDZ)
bindCompassHandlers({ onNavUpdate: navUpdate });
bindGpsHandlers({ onComputeCarAutoZoom: gComputeCarAutoZoom });
initNavAudio();
initCalDialListeners();
initCompassHeading();
initCompassSkyListeners();
initInfoObserver();
initMarkers();
initScaleBar();
initNavRzCamera();

onLangChange(() => {
  updRotLabel();
  updDeclBtn();
  updCalPill();
  if (navState.calOn) { updCalMeta(); syncCalSkyUi(); }
  const infoEl = $('info');
  if (infoEl && infoEl.querySelector('[data-vp-tool="route-to"]') && navState.rPts.length >= 2 && navState.rSegs.length) {
    routeDraw();
    routeInfo();
  }
  if (navState.navT) {
    navState.navT.lastTxtT = 0;
    navUpdate();
    gSyncCarViewBtn();
  }
  if ($('sDD')) {
    sosOpen();
  } else if ($('sheet') && $('sheet').style.display === 'block') {
    const sh = $('sheet');
    if (sh.querySelector('[data-vp-sheet="sun"]')) sunOpen(navState.sunOff);
    else if (sh.querySelector('[data-vp-sheet="cal-align"]')) gOpenCompassAlignPrompt();
    else if (sh.querySelector('[data-vp-sheet="marks"]')) markListRefresh();
    else if (sh.querySelector('[data-vp-sheet="nav-open"]')) navOpen();
    else if (sh.querySelector('[data-vp-sheet="nav-stop"]')) navAskStop();
  }
});
