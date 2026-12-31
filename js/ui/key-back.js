// ViaPeak UI — Contextual BACK key state machine (extracted 1:1 from js/app-ui.js)
import {
  uiState,
  gKbdRows,
  gKbdCols,
  gBeep,
  gSrItems,
  gQuickCatBtns,
  gSheetHighlight
} from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gTickHud, gMenuClose } from './hud.js';
import { handlePointInfoBack } from './point-info.js';
import { handleBearingBack } from './bearing-card.js';
import { handleMeasureBack } from './measure-card.js';
import { handleRadiusBack } from './radius-card.js';
import { handleMarkerBack } from './marker-card.js';
import { handleRoutePlanBack } from './route-plan-card.js';
import { handleReturnZoneBack } from './return-zone-card.js';
import { handleRouteToBack } from '../nav/route-view.js';
import { trkHideMap } from './radius-tracks.js';
import {
  gMkKbdToggle,
  gRenKbdToggle,
  gSearchRenderFocus,
  gCloseSearch
} from './keyboards.js';
import { gMenuRender } from './menu-core.js';
import { handleAccountSheetBack, openAccountSheet } from './account-sheet.js';

export function handleBackKey(menuOpen) {
  gBeep(false);
  if (uiState.gAccountOpen && handleAccountSheetBack()) return;
  if (menuOpen) {
    if (HikeMath.resolveMenuBackAction(uiState.gStack) === 'pop' && !(uiState.gStack.length === 1 && uiState.gStack[0].root)) {
      const p = uiState.gStack.pop(); uiState.gIdx = p.prevIdx || 0; gMenuRender(); gUpdateCross();
    } else {
      const returnAcc = !!uiState.gReturnAccount;
      uiState.gReturnAccount = false;
      gMenuClose();
      if (returnAcc && uiState.gTouchMode) openAccountSheet();
    }
    return;
  }
  if (uiState.gObjPick) { uiState.gObjPick = false; $('calHint').textContent = CAL_HINT; gUpdateCross(); gTickHud(); return; }
  if (calOn) { calToggle(false); gUpdateCross(); return; }
  if ($('sb').classList.contains('g-open') || $('sb').style.display === 'block' || $('sb').style.display === 'flex') {
    if (!uiState.gTouchMode) {
      const res = gSrItems();
      const nxt = HikeMath.stepGloveSearchNav(
        { zone: uiState.gSearchZone, prevZone: uiState.gSearchPrevZone, catIdx: uiState.gCatIdx, kr: uiState.gKr, kc: uiState.gKc, srIdx: uiState.gSheetIdx },
        'back',
        { catCount: gQuickCatBtns().length, catCols: 3, kbdRows: gKbdRows.length, kbdCols: gKbdCols, srCount: res.length }
      );
      if (nxt.action === 'move') {
        uiState.gSearchZone = nxt.zone; uiState.gSearchPrevZone = nxt.prevZone; uiState.gCatIdx = nxt.catIdx; uiState.gKr = nxt.kr; uiState.gKc = nxt.kc; uiState.gSheetIdx = nxt.srIdx;
        gSearchRenderFocus(); return;
      }
    }
    gCloseSearch(); return;
  }
  if ($('sheet').style.display === 'block') {
    if (uiState.gMkKbdOn) { gMkKbdToggle(false); return; }
    if (gRenKbdOn) { gRenKbdToggle(false); return; }
    if ($('mkC')) { uiState.gMarkMode = false; uiState.gMarkDraftPaused = false; mkDraft = null; }
    uiState.gRadOn = false; uiState.gRadCenter = null;
    sheet();
    if (uiState.gReturnMenu) {
      uiState.gStack = uiState.gReturnMenu.stack; uiState.gIdx = uiState.gReturnMenu.idx; uiState.gReturnMenu = null;
      $('gMenu').classList.add('on'); gMenuRender(); gUpdateCross();
    } else if (uiState.gReturnAccount && uiState.gTouchMode) {
      uiState.gReturnAccount = false;
      openAccountSheet();
    }
    return;
  }
  if ($('ip').classList.contains('vp-host') && (handlePointInfoBack() || handleBearingBack() || handleMeasureBack() || handleRadiusBack() || handleMarkerBack() || handleRoutePlanBack() || handleReturnZoneBack() || handleRouteToBack())) {
    uiState.gVpMovedSincePick = false;
    if (!info.querySelector('[data-vp-tool="route-to"], [data-vp-tool="marker"]')) gSheetHighlight(0);
    gUpdateCross(); gTickHud(); return;
  }
  if (info.textContent.trim() && (!mode || $('ip').classList.contains('route-dock'))) {
    if (info.querySelector('.radPanel') && typeof closeRadiusPanel === 'function') {
      closeRadiusPanel({ trigger: 'escape' });
      return;
    }
    if (typeof gAbortRouteRequest === 'function') gAbortRouteRequest();
    token++;
    info.onclick = null; info.innerHTML = ''; prof.style.display = 'none';
    $('ip').classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel');
    if ($('ip').hasAttribute('style')) $('ip').removeAttribute('style');
    if (!mode) uiState.gNavRulerMode = false;
    gSheetHighlight(0); gUpdateCross(); gTickHud(); return;
  }
  if (pickCb || uiState.gMarkMode) { pickCb = null; uiState.gMarkMode = false; uiState.gMarkDraftPaused = false; uiState.gNavRulerMode = false; gUpdateCross(); gTickHud(); return; }
  if (mode === 'route' && routeViaMode && rSegs.length > 0) {
    routeViaMode = false;
    routeInfo('via'); gUpdateCross(); gTickHud(); return;
  }
  if (mode) { mode = null; uiState.gSnapRtIdx = null; uiState.gNavRulerMode = false; resetTools(); info.innerHTML = ''; $('ip').classList.remove('route-dock'); gUpdateCross(); gTickHud(); return; }
  if (uiState.gNavRulerMode) {
    uiState.gNavRulerMode = false;
    gUpdateCross(); gTickHud(); return;
  }
  if (navT) {
    navAskStop();
    return;
  }
  if (typeof gRadProt !== 'undefined' && gRadProt) {
    clearRadius();
    return;
  }
  if (trk.getLayers().length) {
    if (Date.now() < uiState.gTrkClearUntil) {
      uiState.gTrkClearUntil = 0; trkHideMap();
      if (me) { locLock = true; centerOnMe(map.getZoom(), true); }
      gUpdateCross(); gTickHud();
    } else { uiState.gTrkClearUntil = Date.now() + 3500; gTickHud(); }
    return;
  }
  if (!locLock || tools.getLayers().length) {
    if (tools.getLayers().length) resetTools();
    if (me) { locLock = true; centerOnMe(map.getZoom(), true); }
    gUpdateCross(); gTickHud(); return;
  }
}
