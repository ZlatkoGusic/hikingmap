// ViaPeak UI — Handheld/Touch key dispatcher & tool tap (extracted 1:1 from js/app-ui.js)
import { coreState } from '../core/state.js';
import {
  uiState,
  gKbdRows,
  gKbdCols,
  gHaptic,
  gBeep,
  gAimActive,
  gCrossLatLng,
  gSrItems,
  gQuickCatBtns,
  gSheetItems,
  gSheetHighlight,
  gVpMarkGloveMoved,
  gVpTryGloveExpand
} from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gTickHud, gPanDir, gPickCenter, gMenuClose } from './hud.js';
import { gRadRender, gRadPress, trkCard } from './radius-tracks.js';
import {
  gMkKbdRender,
  gMkKbdPress,
  gRenKbdRender,
  gRenKbdPress,
  gSearchRenderFocus,
  gKbdPress
} from './keyboards.js';
import { wxHandleKey } from './weather-chart.js';
import { gCurMenu } from './menu-items.js';
import {
  gOpenCrossMenu,
  gToggleCrossMenu,
  gMenuRender,
  gMenuToggle,
  gMenuActivate
} from './menu-core.js';
import { handleBackKey } from './key-back.js';
import { openAccountSheet } from './account-sheet.js';
import { isSpatialNavCardOpen, stepGloveSpatialNav } from './glove-spatial-nav.js';

export function gTouchToolTap() {
  if (typeof navT !== 'undefined' && navT && navT.prof === 'car') return;
  const okBtn = $('tOkBtn');
  if (okBtn && okBtn.dataset.action === 'confirm') {
    gKey('ok');
    return;
  }
  const menuOpen = ($('gMenu') && $('gMenu').classList.contains('on')) || !!uiState.gAccountOpen;
  if (typeof navT !== 'undefined' && navT && navT.prof !== 'car' && !uiState.gNavRulerMode && !gAimActive() && !menuOpen) {
    uiState.gNavRulerMode = true;
    gBeep(true);
    gUpdateCross();
    gTickHud();
    return;
  }
  gToggleCrossMenu();
}

export function gKey(k, fast = false) {
  unlockTick();
  const menuOpen = $('gMenu').classList.contains('on');
  const shItems = gSheetItems();
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const sheetDisp = $('sheet').style.display === 'block';
  const shOpen = sheetDisp || (!sbOpen && shItems.length > 0);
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
      else {
        offHubClose();
        if (uiState.gReturnMenu) {
          uiState.gStack = uiState.gReturnMenu.stack; uiState.gIdx = uiState.gReturnMenu.idx; uiState.gReturnMenu = null;
          $('gMenu').classList.add('on'); gMenuRender(); gUpdateCross();
        } else if (uiState.gReturnAccount && uiState.gTouchMode) {
          uiState.gReturnAccount = false;
          openAccountSheet();
        }
      }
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
  if (typeof gHorizOn !== 'undefined' && gHorizOn && !menuOpen && !sheetDisp && !sbOpen) {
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
    handleBackKey(menuOpen);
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
    const spatialCard = $('sheet').style.display !== 'block' ? isSpatialNavCardOpen() : null;
    if (spatialCard) {
      if (k === 'left' || k === 'right' || k === 'up' || k === 'down') {
        gBeep(false);
        stepGloveSpatialNav(spatialCard, k);
      } else if (k === 'ok') {
        const cur = spatialCard.querySelector('.gFocus') || shItems[uiState.gSheetIdx];
        if (cur && !cur.disabled) { gBeep(true); cur.click(); }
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
  const navRzBtn = (!uiState.gTouchMode && document.body.classList.contains('nav-on')) ? $('navRzBtn') : null;
  const navRzFocused = Boolean(navRzBtn && !navRzBtn.classList.contains('hide') && !navRzBtn.classList.contains('is-blocked') && navRzBtn.classList.contains('gFocus'));
  if (k === 'up' || k === 'down' || k === 'left' || k === 'right') {
    if (navRzFocused) navRzBtn.classList.remove('gFocus');
    gBeep(false); gVpMarkGloveMoved();
    gPanDir(k === 'left' ? -1 : (k === 'right' ? 1 : 0), k === 'up' ? -1 : (k === 'down' ? 1 : 0), fast);
  } else if (k === 'ok') {
    if (navRzFocused) { gBeep(true); navRzBtn.click(); }
    else if (gVpTryGloveExpand()) { gBeep(true); gUpdateCross(); gTickHud(); }
    else if (coreState.returnZoneApi && coreState.returnZoneApi.isPickingBase()) { uiState.gVpMovedSincePick = false; gBeep(true); coreState.returnZoneApi.confirmBaseAt(gCrossLatLng()); }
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
