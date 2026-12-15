// ViaPeak — Touch Action Bar, Crosshair HUD & Sheet/Info MutationObservers (Level 1, uses only ./state.js)
import {
  uiState,
  gAimActive,
  gOverlayBlocksStatus,
  gSheetHighlight
} from './state.js';

let _init = false;

export function gSyncTouchBar() {
  const tb = $('gTouchBar');
  const menuOpen = $('gMenu').classList.contains('on');
  const shOpen = $('sheet').style.display === 'block';
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const ipOpen = $('ip').style.display === 'block';
  const dockOpen = ipOpen && $('ip').classList.contains('route-dock');
  const offOpenNow = (typeof gOffHubOn !== 'undefined' && gOffHubOn) || (typeof gOffFrameOn !== 'undefined' && gOffFrameOn);
  const horizOpenNow = typeof gHorizOn !== 'undefined' && gHorizOn;
  const hasInfo = !!info.textContent.trim();
  const hasTool = !!(mode || pickCb || uiState.gMarkMode || uiState.gObjPick || calOn);
  const hasDrawings = !!(tools.getLayers().length || trk.getLayers().length);
  const menuCanPop = menuOpen && HikeMath.resolveMenuBackAction(uiState.gStack) === 'pop' && !(uiState.gStack.length === 1 && uiState.gStack[0].root);
  const actSt = (typeof HikeMath !== 'undefined' && HikeMath.getTouchActionButtonState)
    ? HikeMath.getTouchActionButtonState({
        isMenuOpen: menuOpen,
        menuCanPop,
        isSheetOpen: shOpen,
        isSearchOpen: sbOpen,
        isCalOn: calOn,
        isObjPick: uiState.gObjPick,
        isOffOpen: offOpenNow,
        isHorizOpen: horizOpenNow,
        hasInfo,
        hasTool,
        hasNav: !!navT,
        hasDrawings
      })
    : { kind: menuOpen ? 'back' : 'hidden', label: 'Nazad / Zatvori' };
  const backBtn = $('tBackBtn');
  if (backBtn) {
    if (backBtn.dataset.state !== actSt.kind) backBtn.dataset.state = actSt.kind;
    if (actSt.label && backBtn.getAttribute('aria-label') !== actSt.label) {
      backBtn.setAttribute('aria-label', actSt.label);
      backBtn.title = actSt.label;
    }
  }
  if (tb) tb.classList.toggle('has-back', actSt.kind !== 'hidden');
  if (typeof updRotLabel === 'function') updRotLabel();
  const curMenuId = menuOpen && uiState.gStack.length ? uiState.gStack[0].id : '';
  const okBtn = $('tOkBtn');
  if (okBtn) {
    const snapped = uiState.gSnapRtIdx !== null || uiState.gSnapAltIdx !== null || uiState.gSnapRouteOpen || (!gAimActive() && !!(uiState.gSnapMk || uiState.gSnapTrk));
    const toolSt = (typeof HikeMath !== 'undefined' && HikeMath.getTouchToolButtonState)
      ? HikeMath.getTouchToolButtonState({
          isMenuOpen: menuOpen,
          isSheetOpen: shOpen,
          isSearchOpen: sbOpen,
          isDockOpen: dockOpen,
          isOffOpen: offOpenNow,
          isHorizOpen: horizOpenNow,
          isCalOn: calOn,
          isObjPick: uiState.gObjPick,
          mode,
          hasPickCb: !!pickCb,
          isMarkMode: uiState.gMarkMode,
          snapped
        })
      : { kind: 'ruler', action: 'menu', label: 'Alati za tačku pod krstićem' };
    if (okBtn.dataset.kind !== toolSt.kind) okBtn.dataset.kind = toolSt.kind;
    if (okBtn.dataset.action !== toolSt.action) okBtn.dataset.action = toolSt.action;
    if (okBtn.getAttribute('aria-label') !== toolSt.label) {
      okBtn.setAttribute('aria-label', toolSt.label);
      okBtn.title = toolSt.label;
    }
    okBtn.classList.toggle('active', toolSt.action === 'menu' && ((menuOpen && curMenuId === 'cross') || uiState.gNavRulerMode));
  }
  const menuBtn = $('tMenuBtn');
  if (menuBtn) menuBtn.classList.toggle('active', menuOpen && curMenuId !== 'cross' && curMenuId !== 'folder' && curMenuId !== 'layers');
  const searchBtn = $('tSearchBtn');
  if (searchBtn) searchBtn.classList.toggle('active', sbOpen);
  const folderBtn = $('tFolderBtn');
  if (folderBtn) folderBtn.classList.toggle('active', (menuOpen && curMenuId === 'folder') || offOpenNow);
  const layersBtn = $('tLayersBtn');
  if (layersBtn) {
    const showLayers = uiState.gTouchMode && !menuOpen && !shOpen && !sbOpen && !calOn && !dockOpen && !offOpenNow && !horizOpenNow;
    layersBtn.classList.toggle('show', uiState.gTouchMode && (showLayers || (menuOpen && curMenuId === 'layers')));
    layersBtn.classList.toggle('active', uiState.gTouchMode && menuOpen && curMenuId === 'layers');
  }
  const st = $('gStatus');
  if (st) {
    // Never duplicate #gStatExit red button in Touch Mode — #tBackBtn handles Back/Exit cleanly
    st.classList.remove('has-exit');
    if (gOverlayBlocksStatus() && Date.now() >= uiState.gSosHintUntil && Date.now() >= uiState.gRotHintUntil) st.style.display = 'none';
  }
  const sc = $('gScaleBar');
  if (sc) sc.style.display = (menuOpen || (!uiState.gTouchMode && sbOpen)) ? 'none' : 'flex';
  const tZoom = $('tZoomStack');
  if (tZoom) tZoom.classList.toggle('show', uiState.gTouchMode && !menuOpen && !shOpen && !sbOpen && !calOn && !dockOpen && !offOpenNow && !horizOpenNow);
  const carViewBtn = $('tCarViewBtn');
  if (carViewBtn) {
    const showCarView = !!(typeof navT !== 'undefined' && navT && navT.rt && navT.prof === 'car') && !menuOpen && !shOpen && !sbOpen && !calOn && !dockOpen && !offOpenNow && !horizOpenNow;
    carViewBtn.classList.toggle('show', showCarView);
    if (showCarView && typeof gSyncCarViewBtn === 'function') gSyncCarViewBtn();
  }
}

export function gUpdateCross() {
  const cr = $('gCross'), menuOpen = $('gMenu').classList.contains('on'), shOpen = $('sheet').style.display === 'block';
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const dockOpen = $('ip').style.display === 'block' && $('ip').classList.contains('route-dock');
  const hasNav = typeof navT !== 'undefined' && !!navT;
  if (!hasNav && uiState.gNavRulerMode) uiState.gNavRulerMode = false;
  const navRulerActive = hasNav && navT.prof !== 'car' && (uiState.gNavRulerMode || gAimActive());
  document.body.classList.toggle('nav-ruler-aim', navRulerActive);
  const navHidesCross = !!(hasNav && !gAimActive() && !uiState.gNavRulerMode);
  const horizOpen = typeof gHorizOn !== 'undefined' && gHorizOn;
  const show = !menuOpen && !shOpen && !sbOpen && !dockOpen && !navHidesCross && !horizOpen && (!calOn || uiState.gObjPick);
  const snapped = uiState.gSnapRtIdx !== null || uiState.gSnapAltIdx !== null || uiState.gSnapRouteOpen || (!gAimActive() && !!(uiState.gSnapMk || uiState.gSnapTrk));
  cr.classList.toggle('on', show);
  cr.classList.toggle('aim', (gAimActive() || uiState.gNavRulerMode) && !snapped);
  cr.classList.toggle('snap', snapped);
  cr.classList.toggle('mini', !gAimActive() && !uiState.gNavRulerMode && !snapped);
  gSyncTouchBar();
}

export function initSheetObservers() {
  if (_init) return;
  _init = true;
  let wasVpHost = false;
  new MutationObserver(() => {
    uiState.gSheetIdx = $('mkC') ? 1 : 0;
    setTimeout(() => { gSheetHighlight(0); gUpdateCross(); }, 25);
  }).observe($('sheet'), { childList: true, attributes: true, attributeFilter: ['style'] });
  new MutationObserver(() => {
    const ipEl = $('ip');
    const isVpHost = Boolean(ipEl && ipEl.classList.contains('vp-host') && ipEl.style.display === 'block');
    if (isVpHost && !wasVpHost) uiState.gVpMovedSincePick = false;
    wasVpHost = isVpHost;
    if ($('sheet').style.display !== 'block' && $('sb').style.display !== 'block') {
      const keep = gRouteKeepFocus;
      uiState.gSheetIdx = keep != null ? keep : 0;
      setTimeout(() => { gSheetHighlight(0); if (gRouteKeepFocus === keep) gRouteKeepFocus = null; }, 25);
    }
  }).observe(info, { childList: true, subtree: true });
}
