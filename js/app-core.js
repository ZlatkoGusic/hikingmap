// ViaPeak — Core ESM Entry (12/12 modularizovano u js/core/, 0 poslovne logike)
import {
  coreState,
  LAY,
  CARD,
  initCorePersistedState,
  $,
  esc,
  rad,
  deg,
  dist,
  bearing,
  brg,
  fmtD,
  fmtLL,
  fmtT,
  asc,
  stats,
  setRotOrig,
  markAutoZoom,
  toggleAutoZoom
} from './core/state.js';
import { gIco } from './core/icons.js';
import { initCoreDb, idb, dbGet, dbSet, dbDel } from './core/idb.js';
import { gVecDecodedCache, gMvtTrackPut, gMvtTrackDelete, gMvtMatchCached } from './core/mvt-cache.js';
import { initCoreMap, dot, label, sheet } from './core/map-init.js';
import { safeElev, drawProfile } from './core/profile.js';
import {
  queryElevationOfflineFirst,
  queryElevationsBatch,
  queryPointTerrain,
  clearDemQueryCache
} from './core/dem-query.js';
import { gHideTravelPlace, gResetTravelPlace, gPositionPlaceSign } from './core/travel-place.js';
import { bindGpsHandlers, initGpsAutoZoomListeners, centerOnMe, maybeRestartWatch, startWatch, locGo } from './core/gps.js';
import { updateProtractorHeading, drawBearingMapOverlay, clearBearingMapOverlay } from './core/protractor.js';
import {
  initRadiusListeners,
  isRadiusPanelOpen,
  closeRadiusPanel,
  renderRadiusInfoCard,
  updateRadiusCenter,
  setRadiusSize,
  stepRadiusSize,
  confirmRadiusPanel,
  applyRadiusInput,
  toggleRadiusFollow,
  clearRadius,
  drawRadius
} from './core/radius.js';
import {
  openMeasureStandby,
  addMeasurePoint,
  undoMeasurePoint,
  clearMeasurePoints,
  toggleMeasureAreaMode,
  setMeasureScrubRatio,
  redrawMeasureOverlay,
  closeMeasureTool,
  getMeasureSnapshot
} from './core/measure-tool.js';
import {
  openRadiusTool,
  handleRadiusMapTap,
  setRadiusToolMeters,
  stepRadiusTool,
  startRadiusPickCenter,
  cancelRadiusPickCenter,
  recenterRadiusToGps,
  fitRadiusBounds,
  updateRadiusFromGps,
  redrawRadiusOverlay,
  closeRadiusTool,
  isRadiusToolActive,
  getRadiusSnapshot
} from './core/radius-tool.js';
import {
  initMarkerStore,
  persistMarkers,
  syncMarkerMapLayer,
  redrawMarkerLayer,
  queryMarkerAtPoint,
  openMarkerInspect,
  openMarkerCreate,
  openMarkerEdit,
  setMarkerDraftSource,
  setMarkerDraftCategory,
  setMarkerDraftColor,
  toggleMarkerDraftTag,
  toggleMarkerDraftNote,
  setMarkerDraftField,
  saveMarkerDraft,
  cancelMarkerEdit,
  startMarkerRelocate,
  confirmMarkerRelocate,
  cancelMarkerRelocate,
  deleteMarkerById,
  closeMarkerTool,
  isMarkerToolActive,
  isMarkerRelocating,
  getMarkerSnapshot,
  setMarkersList
} from './core/marker-tool.js';
import { getRoutePlanGlLayerIds } from './core/route-plan-layer.js';
import {
  openRoutePlan,
  openRoutePlanFromPoints,
  addRoutePlanPoint,
  insertRoutePlanPoint,
  moveRoutePlanPoint,
  undoRoutePlanPoint,
  reverseRoutePlan,
  returnRoutePlan,
  clearRoutePlan,
  setRoutePlanMode,
  cycleRoutePlanPace,
  setRoutePlanScrubRatio,
  savePlannedRoute,
  exportPlannedRouteGpx,
  startPlannedRouteNav,
  closeRoutePlanTool,
  isRoutePlanToolActive,
  redrawRoutePlanOverlay,
  getPlannedRouteSnapshot
} from './core/route-plan-tool.js';
import {
  initToolsMapClick,
  setMode,
  resetTools,
  clearDrawings,
  measureAdd,
  radiusClick,
  bearingTo,
  startTrailRouteAB,
  elevAt
} from './core/tools.js';

initCorePersistedState();

// Live window.* state contract (24 externally mutable properties — zero TDZ)
for (const key of [
  'trailsOn', 'mapRot', 'mapAng', 'mapRotDeg', 'rotSnapT', 'locLock',
  'lastProfData', 'me', 'meMarker', 'meCircle', 'follow', 'mode',
  'meCourse', 'meCourseAt', 'lastGpsSpeedMps', 'gpsWasHidden',
  'gAutoZoom', 'gAutoZoomState', 'gAutoZoomUntil', 'gAutoZoomPauseUntil',
  'rCenter', 'bStart', 'token', 'gRadProt'
]) {
  Object.defineProperty(window, key, {
    get: () => coreState[key],
    set: v => { coreState[key] = v; },
    configurable: true,
    enumerable: true
  });
}

initCoreDb();
initCoreMap();
bindGpsHandlers({
  onUpdateRadiusCenter: (ll) => {
    if (coreState.gRadProt && coreState.gRadProt.followMe) updateRadiusCenter(ll);
    updateRadiusFromGps(ll);
  }
});
initGpsAutoZoomListeners();
initRadiusListeners();
initToolsMapClick();

// Locked public window.* contract: 13 stable references + 54 functions (zero TDZ)
Object.assign(window, {
  // 13 stable references
  LAY,
  CARD,
  gVecDecodedCache,
  alptopo: coreState.alptopo,
  vec: coreState.vec,
  street: coreState.street,
  sat: coreState.sat,
  trails: coreState.trails,
  map: coreState.map,
  tools: coreState.tools,
  trk: coreState.trk,
  info: coreState.info,
  prof: coreState.prof,
  // 54 functions
  $,
  esc,
  gIco,
  idb,
  dbGet,
  dbSet,
  dbDel,
  gMvtTrackPut,
  gMvtTrackDelete,
  gMvtMatchCached,
  setRotOrig,
  dot,
  label,
  sheet,
  rad,
  deg,
  dist,
  bearing,
  brg,
  fmtD,
  fmtLL,
  fmtT,
  asc,
  stats,
  safeElev,
  drawProfile,
  queryElevationOfflineFirst,
  queryElevationsBatch,
  queryPointTerrain,
  clearDemQueryCache,
  markAutoZoom,
  toggleAutoZoom,
  centerOnMe,
  gHideTravelPlace,
  gResetTravelPlace,
  gPositionPlaceSign,
  maybeRestartWatch,
  startWatch,
  locGo,
  setMode,
  resetTools,
  clearDrawings,
  measureAdd,
  bearingTo,
  startTrailRouteAB,
  elevAt,
  updateProtractorHeading,
  drawBearingMapOverlay,
  clearBearingMapOverlay,
  isRadiusPanelOpen,
  closeRadiusPanel,
  renderRadiusInfoCard,
  updateRadiusCenter,
  setRadiusSize,
  stepRadiusSize,
  confirmRadiusPanel,
  applyRadiusInput,
  toggleRadiusFollow,
  clearRadius,
  radiusClick,
  drawRadius,
  gOpenMeasureStandby: openMeasureStandby,
  gAddMeasurePoint: addMeasurePoint,
  gUndoMeasurePoint: undoMeasurePoint,
  gClearMeasurePoints: clearMeasurePoints,
  gToggleMeasureAreaMode: toggleMeasureAreaMode,
  gSetMeasureScrubRatio: setMeasureScrubRatio,
  gRedrawMeasureOverlay: redrawMeasureOverlay,
  gCloseMeasureTool: closeMeasureTool,
  gGetMeasureSnapshot: getMeasureSnapshot,
  gOpenRadiusTool: openRadiusTool,
  gHandleRadiusMapTap: handleRadiusMapTap,
  gSetRadiusToolMeters: setRadiusToolMeters,
  gStepRadiusTool: stepRadiusTool,
  gStartRadiusPickCenter: startRadiusPickCenter,
  gCancelRadiusPickCenter: cancelRadiusPickCenter,
  gRecenterRadiusToGps: recenterRadiusToGps,
  gFitRadiusBounds: fitRadiusBounds,
  gRedrawRadiusOverlay: redrawRadiusOverlay,
  gCloseRadiusTool: closeRadiusTool,
  gIsRadiusToolActive: isRadiusToolActive,
  gGetRadiusSnapshot: getRadiusSnapshot,
  gInitMarkerStore: initMarkerStore,
  gPersistMarkers: persistMarkers,
  gSyncMarkerMapLayer: syncMarkerMapLayer,
  gRedrawMarkerLayer: redrawMarkerLayer,
  gQueryMarkerAtPoint: queryMarkerAtPoint,
  gOpenMarkerInspect: openMarkerInspect,
  gOpenMarkerCreate: openMarkerCreate,
  gOpenMarkerEdit: openMarkerEdit,
  gSetMarkerDraftSource: setMarkerDraftSource,
  gSetMarkerDraftCategory: setMarkerDraftCategory,
  gSetMarkerDraftColor: setMarkerDraftColor,
  gToggleMarkerDraftTag: toggleMarkerDraftTag,
  gToggleMarkerDraftNote: toggleMarkerDraftNote,
  gSetMarkerDraftField: setMarkerDraftField,
  gSaveMarkerDraft: saveMarkerDraft,
  gCancelMarkerEdit: cancelMarkerEdit,
  gStartMarkerRelocate: startMarkerRelocate,
  gConfirmMarkerRelocate: confirmMarkerRelocate,
  gCancelMarkerRelocate: cancelMarkerRelocate,
  gDeleteMarkerById: deleteMarkerById,
  gCloseMarkerTool: closeMarkerTool,
  gIsMarkerToolActive: isMarkerToolActive,
  gIsMarkerRelocating: isMarkerRelocating,
  gGetMarkerSnapshot: getMarkerSnapshot,
  gSetMarkersList: setMarkersList,
  gOpenRoutePlan: openRoutePlan,
  gOpenRoutePlanFromPoints: openRoutePlanFromPoints,
  gAddRoutePlanPoint: addRoutePlanPoint,
  gInsertRoutePlanPoint: insertRoutePlanPoint,
  gMoveRoutePlanPoint: moveRoutePlanPoint,
  gUndoRoutePlanPoint: undoRoutePlanPoint,
  gReverseRoutePlan: reverseRoutePlan,
  gReturnRoutePlan: returnRoutePlan,
  gClearRoutePlan: clearRoutePlan,
  gSetRoutePlanMode: setRoutePlanMode,
  gCycleRoutePlanPace: cycleRoutePlanPace,
  gSetRoutePlanScrubRatio: setRoutePlanScrubRatio,
  gSavePlannedRoute: savePlannedRoute,
  gExportPlannedRouteGpx: exportPlannedRouteGpx,
  gStartPlannedRouteNav: startPlannedRouteNav,
  gCloseRoutePlanTool: closeRoutePlanTool,
  gIsRoutePlanToolActive: isRoutePlanToolActive,
  gRedrawRoutePlanOverlay: redrawRoutePlanOverlay,
  gGetPlannedRouteSnapshot: getPlannedRouteSnapshot,
  gGetRoutePlanGlLayerIds: getRoutePlanGlLayerIds
});
