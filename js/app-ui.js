// ViaPeak — Handheld/Touch UI, Main Menu, 5-Day Weather Ensemble & PWA/Native Platform Bridge
import {
  uiState,
  gLayers,
  gKbdRows,
  gKbdCols,
  initUiPersistedState,
  gHaptic,
  gBeep,
  gAimActive,
  gViewAtCross,
  gOverlayBlocksStatus,
  gSrItems,
  gQuickCatBtns,
  gSheetItems,
  gSheetHighlight,
  gVpMarkGloveMoved,
  gVpTryGloveExpand
} from './ui/state.js';
import { HikePlatform, initPlatform } from './ui/platform.js';
import { gSelectLayerById, initUiLayers } from './ui/layers.js';
import { gSyncTouchBar, gUpdateCross, initSheetObservers } from './ui/hud-bar.js';
import {
  gTickHud,
  gPanDir,
  gPickCenter,
  gMenuClose,
  initHudMapListeners
} from './ui/hud.js';
import {
  openPointInfo,
  closePointInfo,
  handlePointInfoBack,
  redrawPointInfoPin,
  getLastPointInfoResult
} from './ui/point-info.js';
import {
  openBearingStandby,
  pickBearingPoint,
  closeBearingCard,
  handleBearingBack,
  redrawBearingOverlay,
  getLastBearingResult,
  hasBearingStart
} from './ui/bearing-card.js';
import {
  renderMeasureCard,
  closeMeasureCard,
  handleMeasureBack
} from './ui/measure-card.js';
import {
  renderRadiusCard,
  closeRadiusCard,
  handleRadiusBack
} from './ui/radius-card.js';
import {
  renderMarkerCard,
  closeMarkerCard,
  handleMarkerBack
} from './ui/marker-card.js';
import {
  renderRoutePlanCard,
  closeRoutePlanCard,
  handleRoutePlanBack
} from './ui/route-plan-card.js';
import {
  gRadTap,
  gRadRender,
  gRadPress,
  trkCard,
  trkHideMap,
  trkDelAsk,
  trkDelYes
} from './ui/radius-tracks.js';
import {
  gMkKbdRender,
  gMkKbdToggle,
  gMkKbdTap,
  gMkKbdPress,
  gRenKbdRender,
  gRenKbdToggle,
  gRenKbdTap,
  gRenKbdPress,
  gSearchRenderFocus,
  gKbdTap,
  gKbdRender,
  gOpenSearch,
  gCloseSearch,
  gKbdPress,
  initKeyboardObservers
} from './ui/keyboards.js';
import {
  bindTouchModeHandlers,
  gSetTouchMode,
  gLocCycle,
  initTouchMode
} from './ui/touch-mode.js';
import { wxResetNow, wxSetModel, wxHandleKey } from './ui/weather-chart.js';
import { gOpenWeather } from './ui/weather-open.js';
import {
  wxClearSearch,
  wxUseMyLoc,
  wxPickSearch,
  wxOnSearchInput,
  wxOnSearchKey
} from './ui/weather-search.js';
import { bindMenuItemsHandlers, gCurMenu } from './ui/menu-items.js';
import {
  initTheme,
  gApplyTheme,
  gOpenFolderMenu,
  gOpenLayersMenu,
  gOpenCrossMenu,
  gToggleCrossMenu,
  gMenuTap,
  gMenuSetSlideIdx,
  gMenuRender,
  gMenuToggle,
  gMenuActivate,
  gStatusTap
} from './ui/menu-core.js';

initUiPersistedState();

const UI_WINDOW_STATE_KEYS = [
  'gTouchMode', 'gStack', 'gIdx', 'gLayIdx', 'gSheetIdx', 'gObjPick',
  'gNavExitUntil', 'gTrkClearUntil',
  'gSnapMk', 'gSnapTrk', 'gSnapRtIdx', 'gSnapAltIdx', 'gSnapRouteOpen', 'gSnapCool',
  'gReturnMenu', 'gSearchZone', 'gSearchPrevZone', 'gActiveQuickCat',
  'gMkKbdOn', 'gMkKr', 'gMkKc', 'gRadStr',
  'gWxOn', 'gWxUnbindWin', 'gWxSearchTimer',
  'gThemeId', 'gMarkMode', 'gMarkDraftPaused', 'gNavRulerMode', 'gVpMovedSincePick'
];
for (const key of UI_WINDOW_STATE_KEYS) {
  Object.defineProperty(window, key, {
    get: () => uiState[key],
    set: (v) => { uiState[key] = v; },
    configurable: true
  });
}
window.gLayers = gLayers;

/* === HANDHELD BUTTON-DECK + FULLSCREEN TOUCH MODE CONTROLLER === */
function gTouchToolTap() {
  if (typeof navT !== 'undefined' && navT && navT.prof === 'car') return;
  const okBtn = $('tOkBtn');
  if (okBtn && okBtn.dataset.action === 'confirm') {
    gKey('ok');
    return;
  }
  const menuOpen = $('gMenu') && $('gMenu').classList.contains('on');
  if (typeof navT !== 'undefined' && navT && navT.prof !== 'car' && !uiState.gNavRulerMode && !gAimActive() && !menuOpen) {
    uiState.gNavRulerMode = true;
    gBeep(true);
    gUpdateCross();
    gTickHud();
    return;
  }
  gToggleCrossMenu();
}
function gKey(k, fast = false) {
  unlockTick();
  if (gOledOn) { gOledToggle(false); gBeep(false); return; }
  const menuOpen = $('gMenu').classList.contains('on');
  const shItems = gSheetItems();
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const shOpen = $('sheet').style.display === 'block' || (!sbOpen && shItems.length > 0);
  if (typeof gTerrain3dIsActive === 'function' && gTerrain3dIsActive() && typeof gTerrain3dHandleKey === 'function') {
    if (gTerrain3dHandleKey(k)) return;
  }
  if (k === 'sos') { gHaptic('sos'); calTick(true); gMenuClose(); if (typeof gHorizOn !== 'undefined' && gHorizOn) gCloseHorizon(); if (typeof gOffFrameOn !== 'undefined' && gOffFrameOn) offCloseFrame(false); if (typeof gOffHubOn !== 'undefined' && gOffHubOn) offHubClose(); uiState.gObjPick = false; if (calOn) calToggle(false); sosOpen(); return; }
  if (k === 'menu') { gBeep(true); if (typeof gHorizOn !== 'undefined' && gHorizOn) gCloseHorizon(); if (typeof gOffFrameOn !== 'undefined' && gOffFrameOn) offCloseFrame(false); if (typeof gOffHubOn !== 'undefined' && gOffHubOn) offHubClose(); gMenuToggle(); return; }
  if (typeof gOffFrameOn !== 'undefined' && gOffFrameOn && !menuOpen && !shOpen && !sbOpen) {
    if (typeof offFrameKey === 'function') offFrameKey(k, fast);
    return;
  }
  if (typeof gOffHubOn !== 'undefined' && gOffHubOn && !menuOpen && !shOpen && !sbOpen) {
    if (k === 'back') {
      gBeep(false);
      if (gOffQuery) { gOffQuery = ''; gOffHubIdx = 0; offHubRender(); }
      else if (gOffCountry) { gOffCountry = null; gOffHubIdx = 2; offHubRender(); }
      else if (gOffCont) { gOffCont = null; gOffHubIdx = 2; offHubRender(); }
      else offHubClose();
      return;
    }
    if (k === 'up' || k === 'left') { gBeep(false); if (typeof offHubHighlight === 'function') offHubHighlight(-1); return; }
    if (k === 'down' || k === 'right') { gBeep(false); if (typeof offHubHighlight === 'function') offHubHighlight(1); return; }
    if (k === 'ok') { gBeep(true); if (typeof offHubActivate === 'function') offHubActivate(); return; }
    if (k === 'zin' || k === 'zout') {
      const b = $('ohBody');
      if (b) b.scrollTop += (k === 'zout' ? 160 : -160);
      return;
    }
    return;
  }
  if (typeof gHorizOn !== 'undefined' && gHorizOn && !menuOpen && !shOpen && !sbOpen) {
    if (typeof gHorizGloveKey === 'function') {
      gHorizGloveKey(k, fast);
    }
    return;
  }
  if (k === 'zin') {
    if (map.isTerrainTransitioning && map.isTerrainTransitioning()) return;
    gBeep(false); gAutoZoomUntil = 0; gAutoZoomPauseUntil = Date.now() + 18000;
    if (!locLock && map.clearFollowPadding) map.clearFollowPadding();
    map.zoomIn(1, { duration: 250 });
    return;
  }
  if (k === 'zout') {
    if (map.isTerrainTransitioning && map.isTerrainTransitioning()) return;
    gBeep(false); gAutoZoomUntil = 0; gAutoZoomPauseUntil = Date.now() + 18000;
    if (!locLock && map.clearFollowPadding) map.clearFollowPadding();
    map.zoomOut(1, { duration: 250 });
    return;
  }
  if (k === 'back') {
    gBeep(false);
    if (menuOpen) {
      if (HikeMath.resolveMenuBackAction(uiState.gStack) === 'pop' && !(uiState.gStack.length === 1 && uiState.gStack[0].root)) {
        const p = uiState.gStack.pop(); uiState.gIdx = p.prevIdx || 0; gMenuRender();
      } else {
        gMenuClose();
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
      }
      return;
    }
    if ($('ip').classList.contains('vp-host') && (handlePointInfoBack() || handleBearingBack() || handleMeasureBack() || handleRadiusBack() || handleMarkerBack() || handleRoutePlanBack())) {
      uiState.gVpMovedSincePick = false;
      gSheetHighlight(0); gUpdateCross(); gTickHud(); return;
    }
    if (info.textContent.trim() && (!mode || $('ip').classList.contains('route-dock'))) {
      if (info.querySelector('.radPanel') && typeof closeRadiusPanel === 'function') {
        closeRadiusPanel({ trigger: 'escape' });
        return;
      }
      token++;
      info.innerHTML = ''; prof.style.display = 'none'; $('ip').classList.remove('route-dock', 'rad-panel');
      if (!mode) uiState.gNavRulerMode = false;
      gSheetHighlight(0); gUpdateCross(); gTickHud(); return;
    }
    if (pickCb || uiState.gMarkMode) { pickCb = null; uiState.gMarkMode = false; uiState.gMarkDraftPaused = false; uiState.gNavRulerMode = false; gUpdateCross(); gTickHud(); return; }
    if (mode === 'route' && routeViaMode && rSegs.length > 0) {
      routeViaMode = false;
      routeInfo(); gUpdateCross(); gTickHud(); return;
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
    return;
  }
  if (menuOpen) {
    const n = gCurMenu().items.length;
    if (k === 'up') { uiState.gIdx = (uiState.gIdx - 1 + n) % n; gBeep(false); gMenuRender(); }
    else if (k === 'down') { uiState.gIdx = (uiState.gIdx + 1) % n; gBeep(false); gMenuRender(); }
    else if (k === 'ok' || k === 'right') { gBeep(true); gMenuActivate(); }
    else if (k === 'left') { gKey('back'); }
    return;
  }
  if (sbOpen) {
    const res = gSrItems(), cats = gQuickCatBtns();
    if (k === 'ok') {
      if (uiState.gSearchZone === 'cats') {
        const btn = cats[uiState.gCatIdx];
        if (btn) { gBeep(true); gQuickSearch(btn.dataset.term); }
      } else if (uiState.gSearchZone === 'kbd') {
        gBeep(true); gKbdPress();
      } else {
        const it = res[uiState.gSheetIdx];
        if (it) { gBeep(true); locLock = false; it.click(); $('sb').classList.remove('g-open'); gUpdateCross(); gTickHud(); }
        else { uiState.gSearchZone = uiState.gSearchPrevZone; gSearchRenderFocus(); }
      }
      return;
    }
    if (k === 'left' || k === 'right' || k === 'up' || k === 'down') {
      const nxt = HikeMath.stepGloveSearchNav(
        { zone: uiState.gSearchZone, prevZone: uiState.gSearchPrevZone, catIdx: uiState.gCatIdx, kr: uiState.gKr, kc: uiState.gKc, srIdx: uiState.gSheetIdx },
        k,
        { catCount: cats.length, catCols: 3, kbdRows: gKbdRows.length, kbdCols: gKbdCols, srCount: res.length }
      );
      uiState.gSearchZone = nxt.zone; uiState.gSearchPrevZone = nxt.prevZone; uiState.gCatIdx = nxt.catIdx; uiState.gKr = nxt.kr; uiState.gKc = nxt.kc; uiState.gSheetIdx = nxt.srIdx;
      gBeep(false);
      gSearchRenderFocus();
    }
    return;
  }
  if (shOpen) {
    if ($('sheet').style.display === 'block' && uiState.gWxOn) {
      wxHandleKey(k, fast);
      return;
    }
    if ($('sheet').style.display === 'block' && uiState.gRadOn && $('gNumKbd')) {
      if (k === 'left') { if (uiState.gRadR < 4) uiState.gRadC = (uiState.gRadC + 2) % 3; gBeep(false); gRadRender(); }
      else if (k === 'right') { if (uiState.gRadR < 4) uiState.gRadC = (uiState.gRadC + 1) % 3; gBeep(false); gRadRender(); }
      else if (k === 'up') { uiState.gRadR = (uiState.gRadR + 4) % 5; gBeep(false); gRadRender(); }
      else if (k === 'down') { uiState.gRadR = (uiState.gRadR + 1) % 5; gBeep(false); gRadRender(); }
      else if (k === 'ok') { gBeep(true); gRadPress(); }
      return;
    }
    if ($('sheet').style.display === 'block' && $('gRenKbd') && gRenKbdOn) {
      if (k === 'left') { gRenKc = (gRenKc + gKbdCols - 1) % gKbdCols; gBeep(false); gRenKbdRender(); }
      else if (k === 'right') { gRenKc = (gRenKc + 1) % gKbdCols; gBeep(false); gRenKbdRender(); }
      else if (k === 'up') { gRenKr = (gRenKr + gKbdRows.length - 1) % gKbdRows.length; gBeep(false); gRenKbdRender(); }
      else if (k === 'down') { gRenKr = (gRenKr + 1) % gKbdRows.length; gBeep(false); gRenKbdRender(); }
      else if (k === 'ok') { gBeep(true); gRenKbdPress(); }
      return;
    }
    if ($('sheet').style.display === 'block' && $('mkC')) {
      if (uiState.gMkKbdOn) {
        if (k === 'left') { uiState.gMkKc = (uiState.gMkKc + gKbdCols - 1) % gKbdCols; gBeep(false); gMkKbdRender(); }
        else if (k === 'right') { uiState.gMkKc = (uiState.gMkKc + 1) % gKbdCols; gBeep(false); gMkKbdRender(); }
        else if (k === 'up') { uiState.gMkKr = (uiState.gMkKr + gKbdRows.length - 1) % gKbdRows.length; gBeep(false); gMkKbdRender(); }
        else if (k === 'down') { uiState.gMkKr = (uiState.gMkKr + 1) % gKbdRows.length; gBeep(false); gMkKbdRender(); }
        else if (k === 'ok') { gBeep(true); gMkKbdPress(); }
        return;
      }
      const icons = [...$('sheet').querySelectorAll('.icb')];
      if (k === 'left' || k === 'right') {
        let cur = icons.findIndex(b => b.classList.contains('sel'));
        if (cur < 0) cur = 0;
        const nxt = (cur + (k === 'right' ? 1 : -1) + icons.length) % icons.length;
        gBeep(false); mkPick(icons[nxt].dataset.k);
        const strip = icons[nxt].parentElement;
        if (strip) strip.scrollLeft = Math.max(0, icons[nxt].offsetLeft - (strip.clientWidth - icons[nxt].offsetWidth) / 2);
        return;
      }
      if (k === 'up' || k === 'down') { gBeep(false); gSheetHighlight(k === 'down' ? 1 : -1); return; }
      if (k === 'ok') {
        const btnsMk = gSheetItems();
        gBeep(true);
        if (btnsMk[uiState.gSheetIdx]) btnsMk[uiState.gSheetIdx].click();
        else markSave();
        return;
      }
      return;
    }
    if (k === 'up' || k === 'left') { gBeep(false); gSheetHighlight(-1); }
    else if (k === 'down' || k === 'right') { gBeep(false); gSheetHighlight(1); }
    else if (k === 'ok') {
      if (shItems[uiState.gSheetIdx]) { gBeep(true); shItems[uiState.gSheetIdx].click(); }
    }
    return;
  }
  if (calOn && !uiState.gObjPick) {
    if (k === 'left' || k === 'right') {
      const nv = norm180(Math.round(hdgOff) + (k === 'right' ? 1 : -1));
      dragHoldUntil = Date.now() + 1200;
      if (!calSunSt) calTarget = null;
      gBeep(nv % 5 === 0);
      setHdgOff(nv, false, false);
      return;
    }
    if ((k === 'up' || k === 'down') && calSunSt && gSkyList.length > 1) {
      gBeep(false); calSky(gSkyIdx + (k === 'down' ? 1 : -1)); return;
    }
    if (k === 'ok') {
      gBeep(true);
      if (calSunSt && !calSkyAligned) { calAlignSky(); return; }
      calToggle(false); gUpdateCross(); return;
    }
    return;
  }
  if (k === 'up') { gBeep(false); gVpMarkGloveMoved(); gPanDir(0, -1, fast); }
  else if (k === 'down') { gBeep(false); gVpMarkGloveMoved(); gPanDir(0, 1, fast); }
  else if (k === 'left') { gBeep(false); gVpMarkGloveMoved(); gPanDir(-1, 0, fast); }
  else if (k === 'right') { gBeep(false); gVpMarkGloveMoved(); gPanDir(1, 0, fast); }
  else if (k === 'ok') {
    if (gVpTryGloveExpand()) { gBeep(true); gUpdateCross(); gTickHud(); }
    else if (mode === 'route' && routeViaMode) { gBeep(true); gPickCenter(); }
    else if (uiState.gSnapRtIdx !== null && rPts[uiState.gSnapRtIdx]) { gBeep(true); routePtDelAsk(uiState.gSnapRtIdx); }
    else if (uiState.gSnapAltIdx !== null) { gBeep(true); routePickAlt(uiState.gSnapAltIdx); }
    else if (uiState.gSnapRouteOpen && rSegs.length > 0) { gBeep(true); uiState.gSnapRouteOpen = false; routeDraw(); routeInfo(); }
    else if (gAimActive()) { uiState.gVpMovedSincePick = false; gBeep(true); gPickCenter(); }
    else if (uiState.gSnapMk) { gBeep(true); markInfo(uiState.gSnapMk.id); }
    else if (uiState.gSnapTrk) { gBeep(true); trkCard(uiState.gSnapTrk); }
    else {
      if (!oriOn && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) compassListen();
      gBeep(true);
      gOpenCrossMenu();
    }
  }
}

/* Bulletproof Mobile (iOS/Android) + PC Deck Controls */
(() => {
  let repT = 0, repI = 0, lastTouch = 0;
  const stopRep = () => { clearTimeout(repT); clearInterval(repI); repT = 0; repI = 0; };
  document.querySelectorAll('#gDeck [data-k]').forEach(btn => {
    const k = btn.dataset.k, canRep = btn.dataset.rep === '1';
    if (!canRep) {
      if (k === 'ok') {
        let okT = 0, okLong = false, okBlockClickUntil = 0;
        const clearOk = () => {
          clearTimeout(okT); okT = 0;
          btn.classList.remove('hold');
          if (okLong) okBlockClickUntil = Math.max(okBlockClickUntil, Date.now() + 650);
        };
        const startOk = () => {
          clearTimeout(okT); okT = 0;
          okLong = false;
          btn.classList.add('hold');
          okT = setTimeout(() => {
            okLong = true; okT = 0;
            okBlockClickUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            btn.classList.add('flash');
            setTimeout(() => btn.classList.remove('flash'), 240);
            gHaptic('ok'); calTick(true);
            gMenuClose(); sheet(); closeSearch();
            if (calOn) calToggle(false);
            if (mode) resetTools();
            uiState.gObjPick = false; pickCb = null; mode = null;
            info.innerHTML = ''; prof.style.display = 'none'; $('ip').classList.remove('route-dock');
            locGo(); gUpdateCross(); gTickHud();
          }, 550);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startOk();
        });
        btn.addEventListener('pointerup', clearOk);
        btn.addEventListener('pointercancel', clearOk);
        btn.addEventListener('pointerleave', clearOk);
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (okLong || Date.now() < okBlockClickUntil) {
            e.preventDefault();
            okLong = false;
            return;
          }
          if (mapRot && !oriOn) compassListen();
          gKey(k);
        });
        return;
      }
      if (k === 'menu') {
        let mT = 0, mLong = false, mBlockClickUntil = 0;
        const clearM = () => {
          clearTimeout(mT); mT = 0;
          btn.classList.remove('hold');
          if (mLong) {
            mBlockClickUntil = Math.max(mBlockClickUntil, Date.now() + 650);
            if (mapRot && !oriOn) compassListen();
          }
        };
        const startM = () => {
          clearTimeout(mT); mT = 0; mLong = false;
          btn.classList.add('hold');
          mT = setTimeout(() => {
            mLong = true; mT = 0;
            mBlockClickUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            btn.classList.add('flash');
            setTimeout(() => btn.classList.remove('flash'), 240);
            gHaptic('ok'); calTick(true);
            setMapRot(!mapRot);
            uiState.gRotHintUntil = Date.now() + 2400;
            if ($('gMenu').classList.contains('on')) gMenuRender();
            gTickHud();
          }, 500);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startM();
        });
        btn.addEventListener('pointerup', clearM);
        btn.addEventListener('pointercancel', clearM);
        btn.addEventListener('pointerleave', clearM);
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (mLong || Date.now() < mBlockClickUntil) {
            e.preventDefault();
            mLong = false;
            return;
          }
          if (mapRot && !oriOn) compassListen();
          gKey(k);
        });
        return;
      }
      if (k === 'back') {
        let bT = 0, bLong = false, bBlockClickUntil = 0;
        const clearB = () => {
          clearTimeout(bT); bT = 0;
          btn.classList.remove('hold');
          if (bLong) bBlockClickUntil = Math.max(bBlockClickUntil, Date.now() + 650);
        };
        const startB = () => {
          clearTimeout(bT); bT = 0; bLong = false;
          btn.classList.add('hold');
          bT = setTimeout(() => {
            bLong = true; bT = 0;
            bBlockClickUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            btn.classList.add('flash');
            setTimeout(() => btn.classList.remove('flash'), 240);
            gHaptic('ok'); calTick(true);
            gMenuClose(); sheet(); closeSearch();
            gOledToggle(!gOledOn, true);
          }, 500);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startB();
        });
        btn.addEventListener('pointerup', clearB);
        btn.addEventListener('pointercancel', clearB);
        btn.addEventListener('pointerleave', clearB);
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (bLong || Date.now() < bBlockClickUntil) {
            e.preventDefault();
            bLong = false;
            return;
          }
          gKey(k);
        });
        return;
      }
      if (k === 'sos') {
        let sT = 0, sLong = false, sDown = false, sBlockUntil = 0;
        const cancelS = (showHint = false) => {
          clearTimeout(sT); sT = 0;
          btn.classList.remove('hold');
          if (sDown && !sLong && showHint) {
            gBeep(false);
            uiState.gSosHintUntil = Date.now() + 2600;
            gTickHud();
          }
          sDown = false;
          if (sLong) sBlockUntil = Math.max(sBlockUntil, Date.now() + 650);
        };
        const startS = () => {
          clearTimeout(sT); sT = 0; sLong = false; sDown = true;
          btn.classList.add('hold');
          uiState.gSosHintUntil = Date.now() + 1800;
          gTickHud();
          sT = setTimeout(() => {
            sLong = true; sDown = false; sT = 0;
            sBlockUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            uiState.gSosHintUntil = 0;
            gKey('sos');
            gTickHud();
          }, 1000);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startS();
        });
        btn.addEventListener('pointerup', () => cancelS(true));
        btn.addEventListener('pointercancel', () => cancelS(false));
        btn.addEventListener('pointerleave', () => cancelS(false));
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          e.preventDefault();
          if (sLong || Date.now() < sBlockUntil) { sLong = false; return; }
          if (Date.now() >= uiState.gSosHintUntil) {
            gBeep(false);
            uiState.gSosHintUntil = Date.now() + 2600;
            gTickHud();
          }
        });
        return;
      }
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (mapRot && !oriOn) compassListen();
        gKey(k);
      });
      return;
    }
    const startHold = () => {
      stopRep(); gKey(k);
      repT = setTimeout(() => { repI = setInterval(() => gKey(k, true), 115); }, 300);
    };
    btn.addEventListener('touchstart', e => {
      lastTouch = Date.now();
      e.preventDefault();
      startHold();
    }, { passive: false });
    btn.addEventListener('touchend', stopRep, { passive: true });
    btn.addEventListener('touchcancel', stopRep, { passive: true });
    btn.addEventListener('mousedown', e => {
      if (Date.now() - lastTouch < 700) return;
      e.preventDefault();
      startHold();
    });
    btn.addEventListener('mouseup', stopRep);
    btn.addEventListener('mouseleave', stopRep);
  });

  // One-handed thumb-slide inside #gMenuList (single-item highlight, single click sound, swipe right to close)
  const menuEl = $('gMenu'), listEl = $('gMenuList');
  if (menuEl && listEl) {
    const itemIdxAt = (x, y) => {
      const hit = document.elementFromPoint(x, y);
      const row = hit && hit.closest ? hit.closest('#gMenuList .gItem') : null;
      return row && row.dataset.idx != null ? Number(row.dataset.idx) : -1;
    };
    let st = null;
    listEl.addEventListener('pointerdown', e => {
      if (!uiState.gTouchMode || !menuEl.classList.contains('on')) return;
      const scrollable = listEl.scrollHeight > listEl.clientHeight + 4;
      const idx = itemIdxAt(e.clientX, e.clientY);
      st = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false, scrollable, idx };
      listEl.classList.add('is-sliding');
      if (idx >= 0) gMenuSetSlideIdx(idx, true);
    });
    window.addEventListener('pointermove', e => {
      if (!st || e.pointerId !== st.id) return;
      st.dx = e.clientX - st.x0;
      st.dy = e.clientY - st.y0;
      if (Math.hypot(st.dx, st.dy) > 7) st.moved = true;
      if (!st.scrollable) {
        const idx = itemIdxAt(e.clientX, e.clientY);
        if (idx !== st.idx) {
          st.idx = idx;
          gMenuSetSlideIdx(idx, false);
        }
      } else if (st.moved) {
        gMenuSetSlideIdx(-1, true);
      }
    });
    const finishMenuSlide = e => {
      if (!st || e.pointerId !== st.id) return;
      const cur = st; st = null;
      listEl.classList.remove('is-sliding');
      listEl.querySelectorAll('.gItem.slide-hot').forEach(el => el.classList.remove('slide-hot'));
      uiState.gSlideHoverIdx = -1;
      if (e.type === 'pointercancel') return;
      const res = HikeMath.resolveMenuSlideRelease({
        dx: cur.dx, dy: cur.dy, hoveredIdx: cur.idx, scrollable: cur.scrollable, moved: cur.moved
      });
      if (res.action === 'close') {
        uiState.gMenuSlideBlockUntil = Date.now() + 450;
        gKey('back');
      } else if (res.action === 'select' && cur.moved) {
        uiState.gMenuSlideBlockUntil = Date.now() + 450;
        uiState.gIdx = res.idx; gBeep(true); gMenuActivate();
      }
    };
    window.addEventListener('pointerup', finishMenuSlide);
    window.addEventListener('pointercancel', finishMenuSlide);
  }
})();

addEventListener('keydown', e => {
  if (e.key === 'Escape' && typeof isRadiusPanelOpen === 'function' && isRadiusPanelOpen()) {
    e.preventDefault();
    if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
    closeRadiusPanel({ trigger: 'escape' });
    return;
  }
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
  const mapKey = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Escape: 'back', '+': 'zin', '=': 'zin', '-': 'zout', m: 'menu', M: 'menu' };
  if (mapKey[e.key]) { e.preventDefault(); gKey(mapKey[e.key]); }
});
window.HikePlatform = HikePlatform;
Object.assign(window, {
  gSetTouchMode,
  gLocCycle,
  gApplyTheme,
  gSelectLayerById,
  gTouchToolTap,
  gBeep,
  gAimActive,
  gViewAtCross,
  gOverlayBlocksStatus,
  gSyncTouchBar,
  gUpdateCross,
  gTickHud,
  gStatusTap,
  gMkKbdToggle,
  gMkKbdTap,
  gRenKbdRender,
  gRenKbdToggle,
  gRenKbdTap,
  gSearchRenderFocus,
  gKbdRender,
  gKbdTap,
  gOpenSearch,
  gSheetHighlight,
  gOpenFolderMenu,
  gOpenLayersMenu,
  gMenuTap,
  gMenuRender,
  gMenuToggle,
  gMenuClose,
  gPanDir,
  gKey,
  gRadTap,
  trkHideMap,
  trkDelAsk,
  trkDelYes,
  gOpenWeather,
  wxPickSearch,
  wxSetModel,
  wxOnSearchInput,
  wxOnSearchKey,
  wxClearSearch,
  wxUseMyLoc,
  wxResetNow,
  gOpenPointInfo: openPointInfo,
  gClosePointInfo: closePointInfo,
  gHandlePointInfoBack: handlePointInfoBack,
  gRedrawPointInfoPin: redrawPointInfoPin,
  gLastPointInfoResult: getLastPointInfoResult,
  gOpenBearingStandby: openBearingStandby,
  gPickBearingPoint: pickBearingPoint,
  gCloseBearingCard: closeBearingCard,
  gHandleBearingBack: handleBearingBack,
  gRedrawBearingOverlay: redrawBearingOverlay,
  gLastBearingResult: getLastBearingResult,
  gHasBearingStart: hasBearingStart,
  gRenderMeasureCard: renderMeasureCard,
  gCloseMeasureCard: closeMeasureCard,
  gHandleMeasureBack: handleMeasureBack,
  gRenderRadiusCard: renderRadiusCard,
  gCloseRadiusCard: closeRadiusCard,
  gHandleRadiusBack: handleRadiusBack,
  gRenderMarkerCard: renderMarkerCard,
  gCloseMarkerCard: closeMarkerCard,
  gHandleMarkerBack: handleMarkerBack,
  gRenderRoutePlanCard: renderRoutePlanCard,
  gCloseRoutePlanCard: closeRoutePlanCard,
  gHandleRoutePlanBack: handleRoutePlanBack
});

bindTouchModeHandlers({ onMenuRender: () => gMenuRender() });
bindMenuItemsHandlers({
  onMenuRender: () => gMenuRender(),
  onApplyTheme: (id, save) => gApplyTheme(id, save)
});
initPlatform({ onMenuRender: () => gMenuRender() });
initUiLayers();
initSheetObservers();
initKeyboardObservers();
initHudMapListeners();
initTouchMode();
initTheme();
