// ViaPeak Field — Active Map Tool Bottom Bar Resolver & Direct Crosshair Executors (Level 2)
import { coreState, dist } from '../core/state.js';
import { uiState, gCrossLatLng } from './state.js';

export function resolveActiveToolBar(s) {
  if (!s) return { active: false, kind: '', primaryAct: null, primaryKey: '', primaryIcon: '', canUndo: false, exitKey: 'shell.ctxExit' };
  if (s.mode === 'measure' || s.msActive) {
    return { active: true, kind: 'measure', primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus', canUndo: Number(s.msPts) >= 2, exitKey: 'shell.ctxExit' };
  }
  if (s.mode === 'bearing' || s.brgActive) {
    return {
      active: true,
      kind: 'bearing',
      primaryAct: 'primary',
      primaryKey: s.brgHasStart ? 'shell.ctxAddTarget' : 'shell.ctxAddPt',
      primaryIcon: 'plus',
      canUndo: Boolean(s.brgHasEnd),
      exitKey: 'shell.ctxExit'
    };
  }
  if (s.mode === 'radius' || s.radActive) {
    if (s.radPickCenter) {
      return { active: true, kind: 'radius-center', primaryAct: 'primary', primaryKey: 'shell.ctxSetCenter', primaryIcon: 'check', canUndo: true, exitKey: 'shell.ctxExit' };
    }
    return { active: true, kind: 'radius', primaryAct: 'primary', primaryKey: 'shell.ctxSetEdge', primaryIcon: 'plus', canUndo: false, exitKey: 'shell.ctxExit' };
  }
  if (s.mode === 'routeplan' || s.rpActive) {
    return { active: true, kind: 'routeplan', primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus', canUndo: Number(s.rpPts) >= 2, exitKey: 'shell.ctxExit' };
  }
  if (s.mode === 'route') {
    return { active: true, kind: 'route', primaryAct: 'primary', primaryKey: 'shell.ctxAddPt', primaryIcon: 'plus', canUndo: Number(s.rtPts) >= 2, exitKey: 'shell.ctxExit' };
  }
  if (s.mkRelocating) {
    return { active: true, kind: 'marker-reloc', primaryAct: 'primary', primaryKey: 'shell.ctxConfirm', primaryIcon: 'check', canUndo: false, exitKey: 'shell.ctxExit' };
  }
  if (s.rzPickingBase) {
    return { active: true, kind: 'rz-pick', primaryAct: 'primary', primaryKey: 'shell.ctxConfirm', primaryIcon: 'check', canUndo: false, exitKey: 'shell.ctxExit' };
  }
  if (s.objPick) {
    return { active: true, kind: 'cal-obj', primaryAct: 'primary', primaryKey: 'shell.ctxConfirm', primaryIcon: 'check', canUndo: false, exitKey: 'shell.ctxExit' };
  }
  if (s.hasPickCb || s.markMode) {
    return {
      active: true,
      kind: 'pick',
      primaryAct: 'primary',
      primaryKey: s.markMode ? 'shell.ctxAddPt' : 'shell.ctxConfirm',
      primaryIcon: s.markMode ? 'plus' : 'check',
      canUndo: false,
      exitKey: 'shell.ctxExit'
    };
  }
  if (s.mode === 'elev') {
    return { active: true, kind: 'elev', primaryAct: 'primary', primaryKey: 'shell.ctxConfirm', primaryIcon: 'check', canUndo: false, exitKey: 'shell.ctxExit' };
  }
  if (s.calOn) {
    return { active: true, kind: 'cal', primaryAct: null, primaryKey: '', primaryIcon: '', canUndo: false, exitKey: 'shell.ctxExit' };
  }
  if (s.rzActive) {
    return { active: true, kind: 'rz', primaryAct: null, primaryKey: '', primaryIcon: '', canUndo: false, exitKey: 'shell.ctxExit' };
  }
  return { active: false, kind: '', primaryAct: null, primaryKey: '', primaryIcon: '', canUndo: false, exitKey: 'shell.ctxExit' };
}

export function collectToolRuntimeState() {
  const curMode = typeof mode !== 'undefined' ? mode : null;
  const msSnap = typeof gGetMeasureSnapshot === 'function' ? gGetMeasureSnapshot() : null;
  const radSnap = typeof gGetRadiusSnapshot === 'function' ? gGetRadiusSnapshot() : null;
  const rpSnap = typeof gGetPlannedRouteSnapshot === 'function' ? gGetPlannedRouteSnapshot() : null;
  const brgRes = typeof gLastBearingResult === 'function' ? gLastBearingResult() : null;
  const brgHasStart = typeof gHasBearingStart === 'function' ? gHasBearingStart() : Boolean(brgRes && brgRes.a);
  const brgHasEnd = Boolean(brgRes && brgRes.b);
  const infoEl = typeof $ === 'function' ? $('info') : null;
  const brgCardOpen = Boolean(infoEl && infoEl.querySelector && infoEl.querySelector('[data-vp-tool="bearing"]'));
  const rzApi = coreState.returnZoneApi;
  return {
    mode: curMode,
    msActive: Boolean(msSnap && msSnap.active),
    msPts: msSnap && Array.isArray(msSnap.points) ? msSnap.points.length : 0,
    brgActive: Boolean(brgCardOpen || brgHasStart),
    brgHasStart,
    brgHasEnd,
    radActive: Boolean(radSnap && radSnap.active),
    radPickCenter: Boolean(radSnap && radSnap.pickCenter),
    rpActive: Boolean((typeof gIsRoutePlanToolActive === 'function' && gIsRoutePlanToolActive()) || (rpSnap && rpSnap.active)),
    rpPts: rpSnap && Array.isArray(rpSnap.waypoints) ? rpSnap.waypoints.length : 0,
    rtPts: typeof rPts !== 'undefined' && Array.isArray(rPts) ? rPts.length : 0,
    mkRelocating: typeof gIsMarkerRelocating === 'function' && gIsMarkerRelocating(),
    rzActive: Boolean(rzApi && rzApi.isActive()),
    rzPickingBase: Boolean(rzApi && typeof rzApi.isPickingBase === 'function' && rzApi.isPickingBase()),
    objPick: !!uiState.gObjPick,
    calOn: typeof calOn !== 'undefined' && !!calOn,
    hasPickCb: typeof pickCb !== 'undefined' && !!pickCb,
    markMode: !!uiState.gMarkMode
  };
}

export async function executeToolPrimary(deps) {
  const tool = resolveActiveToolBar(collectToolRuntimeState());
  if (!tool.active || !tool.primaryAct) return false;
  const pt = gCrossLatLng();
  if (tool.kind === 'measure') {
    if (typeof measureAdd === 'function') measureAdd(pt);
    else if (typeof gAddMeasurePoint === 'function') gAddMeasurePoint(pt);
  } else if (tool.kind === 'bearing') {
    if (typeof bearingTo === 'function') await bearingTo(pt);
    else if (typeof gPickBearingPoint === 'function') await gPickBearingPoint(pt);
  } else if (tool.kind === 'radius-center') {
    if (typeof radiusClick === 'function') radiusClick(pt);
    else if (typeof gHandleRadiusMapTap === 'function') gHandleRadiusMapTap(pt);
  } else if (tool.kind === 'radius') {
    const snap = typeof gGetRadiusSnapshot === 'function' ? gGetRadiusSnapshot() : null;
    const dM = snap && snap.center ? dist(snap.center, pt) : 9999;
    if (dM < 30 && typeof gStepRadiusTool === 'function') {
      gStepRadiusTool(1);
    } else if (typeof radiusClick === 'function') {
      radiusClick(pt);
    } else if (typeof gHandleRadiusMapTap === 'function') {
      gHandleRadiusMapTap(pt);
    }
  } else if (tool.kind === 'routeplan') {
    if (typeof gAddRoutePlanPoint === 'function') {
      const mk = typeof map !== 'undefined' && map && typeof gQueryMarkerAtPoint === 'function'
        ? gQueryMarkerAtPoint(map.latLngToContainerPoint(pt)) : null;
      gAddRoutePlanPoint(mk
        ? { lat: mk.lat, lng: mk.lng !== undefined ? mk.lng : mk.lon, eleM: mk.eleM, label: mk.name || '', markerId: mk.id }
        : { lat: pt.lat, lng: pt.lng });
    }
  } else if (tool.kind === 'marker-reloc') {
    if (typeof gConfirmMarkerRelocate === 'function') gConfirmMarkerRelocate();
  } else if (tool.kind === 'rz-pick') {
    if (coreState.returnZoneApi && typeof coreState.returnZoneApi.confirmBaseAt === 'function') {
      coreState.returnZoneApi.confirmBaseAt(pt);
    }
  } else if (typeof deps.gPickCenter === 'function') {
    await deps.gPickCenter();
  }
  deps.gUpdateCross();
  deps.gTickHud();
  return true;
}

export function executeToolUndo(deps) {
  const tool = resolveActiveToolBar(collectToolRuntimeState());
  if (!tool.active || !tool.canUndo) return false;
  if (tool.kind === 'measure' && typeof gUndoMeasurePoint === 'function') {
    gUndoMeasurePoint();
  } else if (tool.kind === 'bearing' && typeof gUndoBearingPoint === 'function') {
    gUndoBearingPoint();
  } else if (tool.kind === 'radius-center' && typeof gCancelRadiusPickCenter === 'function') {
    gCancelRadiusPickCenter();
  } else if (tool.kind === 'routeplan' && typeof gUndoRoutePlanPoint === 'function') {
    gUndoRoutePlanPoint();
  } else if (tool.kind === 'route' && typeof rPts !== 'undefined' && Array.isArray(rPts) && rPts.length > 0 && typeof routePtDelYes === 'function') {
    routePtDelYes(rPts.length - 1);
  }
  deps.gUpdateCross();
  deps.gTickHud();
  return true;
}

export function executeToolSmartBack(deps, clearInfoPanel) {
  const tool = resolveActiveToolBar(collectToolRuntimeState());
  if (tool.active && tool.canUndo) {
    return executeToolUndo(deps);
  }
  executeToolExit(deps, clearInfoPanel);
  return true;
}

export function executeToolExit(deps, clearInfoPanel) {
  uiState.gReturnMenu = null;
  uiState.gReturnAccount = false;
  uiState.gObjPick = false;
  if (typeof calOn !== 'undefined' && calOn && typeof calToggle === 'function') calToggle(false);
  const msSnap = typeof gGetMeasureSnapshot === 'function' ? gGetMeasureSnapshot() : null;
  if (msSnap && msSnap.active && typeof gCloseMeasureTool === 'function') gCloseMeasureTool();
  if (typeof gIsRoutePlanToolActive === 'function' && gIsRoutePlanToolActive() && typeof gCloseRoutePlanTool === 'function') gCloseRoutePlanTool();
  if (typeof gIsRadiusToolActive === 'function' && gIsRadiusToolActive() && typeof gCloseRadiusTool === 'function') gCloseRadiusTool();
  if (typeof gIsMarkerRelocating === 'function' && gIsMarkerRelocating() && typeof gCancelMarkerRelocate === 'function') {
    gCancelMarkerRelocate();
  } else if (typeof gIsMarkerToolActive === 'function' && gIsMarkerToolActive() && typeof gCloseMarkerTool === 'function') {
    gCloseMarkerTool();
  }
  if (deps.hasBearingStart() || (typeof mode !== 'undefined' && mode === 'bearing')) deps.closeBearingCard();
  if (coreState.returnZoneApi && coreState.returnZoneApi.isActive()) coreState.returnZoneApi.close();
  deps.closePointInfo();
  if (typeof mode !== 'undefined' && mode) {
    mode = null; uiState.gSnapRtIdx = null; uiState.gNavRulerMode = false;
    if (typeof resetTools === 'function') resetTools();
  }
  if (typeof pickCb !== 'undefined' && pickCb) pickCb = null;
  uiState.gMarkMode = false; uiState.gMarkDraftPaused = false;
  clearInfoPanel();
  deps.gSheetHighlight(0);
  deps.gUpdateCross();
  deps.gTickHud();
}
