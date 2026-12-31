// ViaPeak Field — Variant B Contextual Bottom Bar State Machine & Renderer (Level 2)
import { coreState } from '../core/state.js';
import { uiState, gBeep, isIpOpen } from './state.js';
import { t } from '../core/i18n.js';

const SVG_BACK = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5"/><path d="m11 6-6 6 6 6"/></svg>';
const SVG_UNDO = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';

let _bound = false;
let _lastKey = '';
let _handlers = {
  getAccountView: () => 'main',
  onBackOne: () => {},
  onGoToMap: () => {},
  onToolUndo: () => {},
  onToolExit: () => {}
};

export function bindBottomBarHandlers(handlers = {}) {
  _handlers = { ..._handlers, ...handlers };
}

export function resolveBottomBarContext(s) {
  if (!s || !s.touchMode || s.horizOpen) {
    return { mode: 'idle', panelOpen: false, backdrop: false, canUndo: false };
  }
  if (s.accountOpen) {
    const isSub = s.accountView && s.accountView !== 'main';
    return { mode: isSub ? 'panel-l2' : 'panel-l1', panelOpen: true, backdrop: true, canUndo: false };
  }
  if (s.offFrameOpen) {
    return { mode: 'panel-l2', panelOpen: true, backdrop: false, canUndo: false };
  }
  if (s.offHubOpen) {
    const isSub = Boolean(s.hasReturnParent || s.offDrill);
    return { mode: isSub ? 'panel-l2' : 'panel-l1', panelOpen: true, backdrop: false, canUndo: false };
  }
  if (s.searchOpen) {
    return { mode: 'panel-l1', panelOpen: true, backdrop: true, canUndo: false };
  }
  if (s.sheetOpen) {
    return { mode: s.hasReturnParent ? 'panel-l2' : 'panel-l1', panelOpen: true, backdrop: true, canUndo: false };
  }
  if (s.menuOpen) {
    const isSub = Boolean(s.menuDepth > 1 || s.hasReturnParent);
    return { mode: isSub ? 'panel-l2' : 'panel-l1', panelOpen: true, backdrop: true, canUndo: false };
  }
  if (s.calOn) {
    return { mode: 'tool', panelOpen: true, backdrop: false, canUndo: false };
  }
  if (s.toolActive) {
    return { mode: 'tool', panelOpen: false, backdrop: false, canUndo: !!s.toolCanUndo };
  }
  if (s.ipOpen) {
    return { mode: s.hasReturnParent ? 'panel-l2' : 'panel-l1', panelOpen: false, backdrop: false, canUndo: false };
  }
  return { mode: 'idle', panelOpen: false, backdrop: false, canUndo: false };
}

function collectRuntimeState() {
  const menuEl = $('gMenu');
  const shEl = $('sheet');
  const sbEl = $('sb');
  const ipEl = $('ip');
  const accOpen = !!uiState.gAccountOpen;
  const menuOpen = Boolean(menuEl && menuEl.classList.contains('on'));
  const sheetOpen = Boolean(shEl && shEl.style.display === 'block');
  const searchOpen = Boolean(sbEl && (sbEl.classList.contains('g-open') || sbEl.style.display === 'flex' || sbEl.style.display === 'block'));
  const offHubOpen = typeof gOffHubOn !== 'undefined' && !!gOffHubOn;
  const offFrameOpen = typeof gOffFrameOn !== 'undefined' && !!gOffFrameOn;
  const horizOpen = typeof gHorizOn !== 'undefined' && !!gHorizOn;
  const calActive = typeof calOn !== 'undefined' && !!calOn;
  const ipOpen = Boolean(
    isIpOpen(ipEl) &&
    ipEl && (ipEl.classList.contains('vp-host') || ipEl.classList.contains('route-dock') || ipEl.classList.contains('rad-panel'))
  );
  const rzActive = Boolean(coreState.returnZoneApi && coreState.returnZoneApi.isActive());
  const mkToolActive = typeof gIsMarkerToolActive === 'function' && gIsMarkerToolActive();
  const rpToolActive = typeof gIsRoutePlanToolActive === 'function' && gIsRoutePlanToolActive();
  const radToolActive = typeof gIsRadiusToolActive === 'function' && gIsRadiusToolActive();
  const msSnap = typeof gGetMeasureSnapshot === 'function' ? gGetMeasureSnapshot() : null;
  const msToolActive = Boolean(msSnap && msSnap.active);
  const curMode = typeof mode !== 'undefined' ? mode : null;
  const hasPick = typeof pickCb !== 'undefined' && !!pickCb;
  const toolActive = Boolean(
    curMode || hasPick || uiState.gMarkMode || uiState.gObjPick ||
    rzActive || rpToolActive || radToolActive || msToolActive ||
    (mkToolActive && typeof gIsMarkerRelocating === 'function' && gIsMarkerRelocating())
  );

  let toolCanUndo = false;
  if ((curMode === 'measure' || msToolActive) && msSnap && Array.isArray(msSnap.points)) {
    toolCanUndo = msSnap.points.length > 0;
  } else if ((curMode === 'routeplan' || rpToolActive) && typeof gGetPlannedRouteSnapshot === 'function') {
    const rp = gGetPlannedRouteSnapshot();
    toolCanUndo = Boolean(rp && Array.isArray(rp.waypoints) && rp.waypoints.length > 0);
  } else if (curMode === 'route' && typeof rPts !== 'undefined' && Array.isArray(rPts)) {
    toolCanUndo = rPts.length > 0;
  }

  const offDrill = Boolean(
    (typeof gOffQuery !== 'undefined' && gOffQuery) ||
    (typeof gOffCountry !== 'undefined' && gOffCountry) ||
    (typeof gOffCont !== 'undefined' && gOffCont)
  );
  const hasReturnParent = Boolean(uiState.gReturnMenu || uiState.gReturnAccount);
  const menuDepth = menuOpen ? Math.max(1, uiState.gStack.length) : 0;

  return {
    touchMode: !!uiState.gTouchMode,
    accountOpen: accOpen,
    accountView: accOpen ? _handlers.getAccountView() : 'main',
    menuOpen,
    menuDepth,
    sheetOpen,
    searchOpen,
    offHubOpen,
    offFrameOpen,
    offDrill,
    horizOpen,
    calOn: calActive,
    toolActive,
    toolCanUndo,
    ipOpen,
    hasReturnParent
  };
}

function buildCtxHtml(ctx) {
  const backTxt = t('shell.ctxBack');
  const mapTxt = t('shell.ctxMap');
  const undoTxt = t('shell.ctxUndo');
  const exitTxt = t('shell.ctxExit');
  if (ctx.mode === 'panel-l1') {
    return '<button type="button" class="vp-ctx-btn is-full" data-ctx-act="back">' +
      SVG_BACK + '<span>' + backTxt + '</span></button>';
  }
  if (ctx.mode === 'panel-l2') {
    return '<button type="button" class="vp-ctx-btn" data-ctx-act="back">' +
      SVG_BACK + '<span>' + backTxt + '</span></button>' +
      '<button type="button" class="vp-ctx-btn" data-ctx-act="map">' +
      '<span>' + mapTxt + '</span></button>';
  }
  if (ctx.mode === 'tool') {
    if (ctx.canUndo) {
      return '<button type="button" class="vp-ctx-btn" data-ctx-act="undo">' +
        SVG_UNDO + '<span>' + undoTxt + '</span></button>' +
        '<button type="button" class="vp-ctx-btn is-exit" data-ctx-act="exit">' +
        '<span>' + exitTxt + '</span></button>';
    }
    return '<button type="button" class="vp-ctx-btn is-full is-exit" data-ctx-act="exit">' +
      '<span>' + exitTxt + '</span></button>';
  }
  return '';
}

function bindCtxClicksOnce() {
  if (_bound) return;
  const ctxEl = $('vpCtxBar');
  if (!ctxEl) return;
  _bound = true;
  ctxEl.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('button[data-ctx-act]') : null;
    if (!btn) return;
    const act = btn.dataset.ctxAct;
    if (act === 'back') { _handlers.onBackOne(); return; }
    if (act === 'map') { gBeep(false); _handlers.onGoToMap(); return; }
    if (act === 'undo') { gBeep(false); _handlers.onToolUndo(); return; }
    if (act === 'exit') { gBeep(false); _handlers.onToolExit(); }
  });
}

export function syncBottomBarContext() {
  bindCtxClicksOnce();
  const tb = $('gTouchBar');
  const ctxEl = $('vpCtxBar');
  const backdrop = $('vpSheetBackdrop');
  if (!tb || !ctxEl) return;
  const ctx = resolveBottomBarContext(collectRuntimeState());
  const isIdle = ctx.mode === 'idle';
  if (tb.dataset.barMode !== ctx.mode) tb.dataset.barMode = ctx.mode;
  ctxEl.hidden = isIdle;
  ctxEl.classList.toggle('is-split', ctx.mode === 'panel-l2' || (ctx.mode === 'tool' && ctx.canUndo));
  const renderKey = ctx.mode + '|' + (ctx.canUndo ? '1' : '0') + '|' + t('shell.ctxBack') + '|' + t('shell.ctxExit');
  if (renderKey !== _lastKey) {
    _lastKey = renderKey;
    ctxEl.innerHTML = isIdle ? '' : buildCtxHtml(ctx);
  }
  document.body.classList.toggle('vp-panel-open', !!ctx.panelOpen);
  document.body.classList.toggle('vp-tool-bar', ctx.mode === 'tool');
  if (backdrop) backdrop.hidden = !ctx.backdrop;
}

export function createContextActions(deps) {
  const clearInfoPanel = () => {
    if (typeof gAbortRouteRequest === 'function') gAbortRouteRequest();
    if (typeof token !== 'undefined') token++;
    if (typeof info !== 'undefined' && info) { info.onclick = null; info.innerHTML = ''; }
    if (typeof prof !== 'undefined' && prof) prof.style.display = 'none';
    const ipEl = $('ip');
    if (ipEl) {
      ipEl.classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel');
      if (ipEl.hasAttribute('style')) ipEl.removeAttribute('style');
    }
  };

  const goToCleanMap = () => {
    uiState.gReturnMenu = null;
    uiState.gReturnAccount = false;
    uiState.gWxOn = false;
    deps.closeAccountSheet(false);
    if ($('gMenu') && $('gMenu').classList.contains('on')) deps.gMenuClose(false);
    if (typeof gOffFrameOn !== 'undefined' && gOffFrameOn && typeof offCloseFrame === 'function') offCloseFrame(false);
    if (typeof gOffHubOn !== 'undefined' && gOffHubOn && typeof offHubClose === 'function') offHubClose();
    const sbEl = $('sb');
    if (sbEl && (sbEl.classList.contains('g-open') || sbEl.style.display === 'flex' || sbEl.style.display === 'block')) deps.gCloseSearch();
    const shEl = $('sheet');
    if (shEl && shEl.style.display === 'block') {
      if (uiState.gMkKbdOn) deps.gMkKbdToggle(false);
      if (typeof gRenKbdOn !== 'undefined' && gRenKbdOn) deps.gRenKbdToggle(false);
      uiState.gRadOn = false; uiState.gRadCenter = null;
      sheet();
    }
    const ipEl = $('ip');
    if (ipEl && (ipEl.classList.contains('open') || (typeof info !== 'undefined' && info && info.textContent.trim()))) {
      deps.closePointInfo();
      clearInfoPanel();
    }
    deps.gSheetHighlight(0);
    deps.gUpdateCross();
    deps.gTickHud();
  };

  const handleToolUndo = () => {
    const curMode = typeof mode !== 'undefined' ? mode : null;
    const msSnap = typeof gGetMeasureSnapshot === 'function' ? gGetMeasureSnapshot() : null;
    if ((curMode === 'measure' || (msSnap && msSnap.active)) && typeof gUndoMeasurePoint === 'function') {
      gUndoMeasurePoint();
    } else if ((curMode === 'routeplan' || (typeof gIsRoutePlanToolActive === 'function' && gIsRoutePlanToolActive())) && typeof gUndoRoutePlanPoint === 'function') {
      gUndoRoutePlanPoint();
    } else if (curMode === 'route' && typeof rPts !== 'undefined' && Array.isArray(rPts) && rPts.length > 0 && typeof routePtDelYes === 'function') {
      routePtDelYes(rPts.length - 1);
    }
    deps.gUpdateCross();
    deps.gTickHud();
  };

  const handleToolExit = () => {
    uiState.gReturnMenu = null;
    uiState.gReturnAccount = false;
    uiState.gObjPick = false;
    if (typeof calOn !== 'undefined' && calOn && typeof calToggle === 'function') calToggle(false);
    const msSnap = typeof gGetMeasureSnapshot === 'function' ? gGetMeasureSnapshot() : null;
    if (msSnap && msSnap.active && typeof gCloseMeasureTool === 'function') gCloseMeasureTool();
    if (typeof gIsRoutePlanToolActive === 'function' && gIsRoutePlanToolActive() && typeof gCloseRoutePlanTool === 'function') gCloseRoutePlanTool();
    if (typeof gIsRadiusToolActive === 'function' && gIsRadiusToolActive() && typeof gCloseRadiusTool === 'function') gCloseRadiusTool();
    if (typeof gIsMarkerToolActive === 'function' && gIsMarkerToolActive() && typeof gCloseMarkerTool === 'function') gCloseMarkerTool();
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
  };

  return { goToCleanMap, handleToolUndo, handleToolExit };
}
