// ViaPeak — Touch Action Bar, Crosshair HUD & Sheet/Info MutationObservers
import { coreState } from '../core/state.js';
import { t, getLang, onLangChange } from '../core/i18n.js';
import {
  uiState,
  gAimActive,
  gOverlayBlocksStatus,
  gSheetHighlight,
  isIpOpen
} from './state.js';

let _init = false;
let _onRecQuickTap = () => {};

export function gSyncTouchBar() {
  const tb = $('gTouchBar');
  const accOpen = !!uiState.gAccountOpen;
  const menuOpen = $('gMenu').classList.contains('on');
  const anyMenuOpen = menuOpen || accOpen;
  const shOpen = $('sheet').style.display === 'block';
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const ipOpen = isIpOpen($('ip'));
  const dockOpen = ipOpen && $('ip').classList.contains('route-dock');
  const offOpenNow = (typeof gOffHubOn !== 'undefined' && gOffHubOn) || (typeof gOffFrameOn !== 'undefined' && gOffFrameOn);
  const horizOpenNow = typeof gHorizOn !== 'undefined' && gHorizOn;
  const hasInfo = !!info.textContent.trim();
  const hasRz = Boolean(coreState.returnZoneApi && coreState.returnZoneApi.isActive());
  const hasTool = !!(mode || pickCb || uiState.gMarkMode || uiState.gObjPick || calOn || hasRz || (typeof gIsMarkerToolActive === 'function' && gIsMarkerToolActive()) || (typeof gIsRoutePlanToolActive === 'function' && gIsRoutePlanToolActive()));
  const hasDrawings = !!(tools.getLayers().length || trk.getLayers().length);
  const menuCanPop = menuOpen && HikeMath.resolveMenuBackAction(uiState.gStack) === 'pop' && !(uiState.gStack.length === 1 && uiState.gStack[0].root);
  const lang = getLang();
  const actSt = (typeof HikeMath !== 'undefined' && HikeMath.getTouchActionButtonState)
    ? HikeMath.getTouchActionButtonState({
        isMenuOpen: anyMenuOpen,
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
        hasDrawings,
        lang
      })
    : { kind: menuOpen ? 'back' : 'hidden', label: t('hud.barBackClose') };
  const backKind = (horizOpenNow || accOpen) ? 'hidden' : actSt.kind;
  const backLbl = actSt.label || (backKind === 'back' ? t('hud.barBack') : (backKind === 'close' ? t('hud.barClose') : t('hud.barBackClose')));
  const backBtn = $('tBackBtn');
  if (backBtn) {
    if (backBtn.dataset.state !== backKind) backBtn.dataset.state = backKind;
    if (backBtn.getAttribute('aria-label') !== backLbl) {
      backBtn.setAttribute('aria-label', backLbl);
      backBtn.title = backLbl;
    }
  }
  if (tb) tb.classList.toggle('has-back', backKind !== 'hidden');
  document.body.classList.toggle('has-back-btn', backKind !== 'hidden');
  if (typeof updRotLabel === 'function') updRotLabel();
  const curMenuId = menuOpen && uiState.gStack.length ? uiState.gStack[0].id : '';
  const okBtn = $('tOkBtn');
  if (okBtn) {
    const snapped = uiState.gSnapRtIdx !== null || uiState.gSnapAltIdx !== null || uiState.gSnapRouteOpen || (!gAimActive() && !!(uiState.gSnapMk || uiState.gSnapTrk));
    const toolSt = (typeof HikeMath !== 'undefined' && HikeMath.getTouchToolButtonState)
      ? HikeMath.getTouchToolButtonState({
          isMenuOpen: anyMenuOpen,
          isSheetOpen: shOpen,
          isSearchOpen: sbOpen,
          isDockOpen: dockOpen,
          isOffOpen: offOpenNow,
          isHorizOpen: horizOpenNow,
          isCalOn: calOn,
          isObjPick: uiState.gObjPick,
          mode,
          hasPickCb: !!(pickCb || (coreState.returnZoneApi && coreState.returnZoneApi.isPickingBase())),
          isMarkMode: uiState.gMarkMode,
          snapped,
          lang
        })
      : { kind: 'ruler', action: 'menu', label: t('hud.barToolCross') };
    const toolLbl = toolSt.label || (toolSt.kind === 'plus' ? t('hud.barAddPt') : (toolSt.kind === 'check' ? t('hud.barConfirm') : t('hud.barToolCross')));
    if (okBtn.dataset.kind !== toolSt.kind) okBtn.dataset.kind = toolSt.kind;
    if (okBtn.dataset.action !== toolSt.action) okBtn.dataset.action = toolSt.action;
    if (okBtn.getAttribute('aria-label') !== toolLbl) {
      okBtn.setAttribute('aria-label', toolLbl);
      okBtn.title = toolLbl;
    }
    const okLblEl = okBtn.querySelector('.vp-f-bar-lbl');
    if (okLblEl) {
      const shortLbl = toolSt.kind === 'plus' ? t('shell.barAdd') : (toolSt.kind === 'check' ? t('shell.barOk') : t('shell.barRoute'));
      if (okLblEl.textContent !== shortLbl) okLblEl.textContent = shortLbl;
    }
    okBtn.classList.toggle('active', toolSt.action === 'menu' && ((menuOpen && curMenuId === 'cross') || uiState.gNavRulerMode));
  }
  const recBtn = $('tRecBtn');
  if (recBtn) {
    const recOn = typeof rec !== 'undefined' && !!rec;
    const recPaused = Boolean(recOn && rec.paused);
    recBtn.classList.toggle('is-rec', recOn);
    recBtn.classList.toggle('is-paused', recPaused);
    recBtn.setAttribute('aria-pressed', recOn ? 'true' : 'false');
    const recAria = t(recOn ? 'shell.barRecStopAria' : 'shell.barRecAria');
    if (recBtn.getAttribute('aria-label') !== recAria) {
      recBtn.setAttribute('aria-label', recAria);
      recBtn.title = recAria;
    }
    const recLblEl = recBtn.querySelector('.vp-f-bar-lbl');
    if (recLblEl) {
      const recLbl = t(recPaused ? 'shell.barRecPaused' : (recOn ? 'shell.barRecActive' : 'shell.barRec'));
      if (recLblEl.textContent !== recLbl) recLblEl.textContent = recLbl;
    }
  }
  const menuBtn = $('tMenuBtn');
  if (menuBtn) menuBtn.classList.toggle('active', accOpen || (menuOpen && curMenuId !== 'cross' && curMenuId !== 'folder' && curMenuId !== 'layers'));
  const searchBtn = $('tSearchBtn');
  if (searchBtn) searchBtn.classList.toggle('active', sbOpen);
  const folderBtn = $('tFolderBtn');
  if (folderBtn) folderBtn.classList.toggle('active', (menuOpen && curMenuId === 'folder') || offOpenNow);
  const layersBtn = $('tLayersBtn');
  if (layersBtn) {
    const showLayers = uiState.gTouchMode && !anyMenuOpen && !shOpen && !sbOpen && !calOn && !dockOpen && !offOpenNow && !horizOpenNow;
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
  if (sc) sc.style.display = (anyMenuOpen || (!uiState.gTouchMode && sbOpen)) ? 'none' : 'flex';
  const tZoom = $('tZoomStack');
  if (tZoom) tZoom.classList.toggle('show', uiState.gTouchMode && !anyMenuOpen && !shOpen && !sbOpen && !calOn && !dockOpen && !offOpenNow && !horizOpenNow);
  const carViewBtn = $('tCarViewBtn');
  if (carViewBtn) {
    const showCarView = !!(typeof navT !== 'undefined' && navT && navT.rt && navT.prof === 'car') && !anyMenuOpen && !shOpen && !sbOpen && !calOn && !dockOpen && !offOpenNow && !horizOpenNow;
    carViewBtn.classList.toggle('show', showCarView);
    if (showCarView && typeof gSyncCarViewBtn === 'function') gSyncCarViewBtn();
  }
  const navRzBtn = $('navRzBtn');
  if (navRzBtn) {
    const rzBlocked = Boolean(anyMenuOpen || shOpen || sbOpen || calOn || dockOpen || offOpenNow || horizOpenNow || ipOpen);
    navRzBtn.classList.toggle('is-blocked', rzBlocked);
    if (rzBlocked) navRzBtn.classList.remove('gFocus');
  }
  syncVpCardBodyClasses();
}

function syncVpCardBodyClasses() {
  const ipEl = $('ip');
  const open = Boolean(ipEl && ipEl.classList.contains('vp-host') && isIpOpen(ipEl));
  const deep = Boolean(open && (ipEl.classList.contains('vp-expanded') || ipEl.querySelector('.vp-card.is-expanded')));
  const rpGlanceProf = Boolean(open && !deep && ipEl.querySelector('.vp-card.vp-rp-glance[data-vp-tool="route-plan"] .vp-rp-prof-box'));
  const msrGlanceProf = Boolean(open && !deep && ipEl.querySelector('.vp-card[data-vp-tool="measure"] .vp-m-prof-box'));
  const rtGlanceProf = Boolean(open && !deep && ipEl.querySelector('.vp-card[data-vp-tool="route-to"]'));
  document.body.classList.toggle('vp-card-open', open);
  document.body.classList.toggle('vp-card-deep', deep);
  document.body.classList.toggle('vp-rp-glance-prof', rpGlanceProf);
  document.body.classList.toggle('vp-msr-glance-prof', msrGlanceProf);
  document.body.classList.toggle('vp-rt-glance-prof', rtGlanceProf);
}

export function gUpdateCross() {
  const cr = $('gCross'), menuOpen = $('gMenu').classList.contains('on') || !!uiState.gAccountOpen, shOpen = $('sheet').style.display === 'block';
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const dockOpen = isIpOpen($('ip')) && ($('ip').classList.contains('route-dock') || !!info.querySelector('[data-vp-tool="route-to"]'));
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

const VP_SWIPE_SKIP_SEL = '.vp-prof-wrap, [data-vp-prof-wrap], .vp-prof-box, [data-vp-prof-box], [data-vp-prof-svg], [data-vp-prof-empty], .vp-rp-prof-box, [data-rp-svg], .vp-coord-val, input, textarea, .vp-mk-src, .vp-mk-cat, .vp-mk-tag, .vp-mk-col, .vp-mk-note-toggle, .vp-mk-reloc-btn, button[data-act], button.vp-act, button.vp-head-undo, button.vp-mini, button.vp-seg, button.vp-copy, button.vp-fmt-btn, button.vp-copy-ico, button.vp-rad-ctl, button.vp-rp-seg, button.vp-rp-pace, button.vp-rp-tool, button.vp-rp-q-undo, button.vp-rz-pill, button.vp-rz-strip-pill, button.vp-rz-toggle-row, button.vp-rt-alt, button.vp-rt-go, button.vp-rt-seg, button.vp-rt-btn';

function attachVpSwipe(ipEl) {
  if (!ipEl) return;
  let ptrId = null, startX = 0, startY = 0, startT = 0, fromHandle = false, pullCls = '';
  let suppressClickUntil = 0, selfClick = false;
  const atScrollTop = () => {
    const body = ipEl.querySelector('.vp-body');
    return ipEl.scrollTop <= 0 && (!body || body.scrollTop <= 0);
  };

  const clearPull = () => {
    const c = ipEl.querySelector('.vp-card');
    if (c && pullCls) c.classList.remove('vp-pull-up', 'vp-pull-down');
    pullCls = '';
  };
  const triggerHeadToggle = (headBtn) => {
    suppressClickUntil = Date.now() + 320;
    selfClick = true;
    try { headBtn.click(); } finally { selfClick = false; }
  };

  ipEl.addEventListener('click', (ev) => {
    if (selfClick) return;
    if (Date.now() < suppressClickUntil && ev.target && ev.target.closest && ev.target.closest('.vp-head, .vp-grab')) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  }, true);

  ipEl.addEventListener('pointerdown', (ev) => {
    if (document.body.classList.contains('g-glove')) return;
    if (!ipEl.classList.contains('vp-host') || !isIpOpen(ipEl)) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const card = ipEl.querySelector('.vp-card');
    const headBtn = card ? card.querySelector('button.vp-head') : null;
    if (!card || !headBtn) return;
    const t = ev.target;
    if (t && t.closest) {
      if (t.closest(VP_SWIPE_SKIP_SEL)) return;
      if (t.closest('svg') && !t.closest('.vp-head, .vp-grab')) return;
    }
    const isHandle = Boolean(t && t.closest && t.closest('.vp-grab, .vp-head, .vp-head-row'));
    const mkStage = card.getAttribute('data-vp-tool') === 'marker' ? card.getAttribute('data-vp-stage') : '';
    if ((mkStage === 'create' || mkStage === 'edit') && !isHandle) return;
    ptrId = ev.pointerId;
    startX = ev.clientX;
    startY = ev.clientY;
    startT = Date.now();
    fromHandle = isHandle;
    pullCls = '';
  });

  window.addEventListener('pointermove', (ev) => {
    if (ptrId === null || ev.pointerId !== ptrId) return;
    const card = ipEl.querySelector('.vp-card');
    if (!card) { ptrId = null; pullCls = ''; return; }
    const dx = ev.clientX - startX, dy = ev.clientY - startY;
    const isExp = card.classList.contains('is-expanded');
    const vert = Math.abs(dy) > Math.abs(dx) * 1.3 && Math.abs(dy) >= 12;
    let nextCls = '';
    if (vert && !isExp && dy < 0) nextCls = 'vp-pull-up';
    else if (vert && isExp && dy > 0 && (fromHandle || atScrollTop())) nextCls = 'vp-pull-down';
    if (nextCls !== pullCls) {
      card.classList.remove('vp-pull-up', 'vp-pull-down');
      if (nextCls) card.classList.add(nextCls);
      pullCls = nextCls;
    }
  });

  const finishSwipe = (ev, cancelled) => {
    if (ptrId === null || ev.pointerId !== ptrId) return;
    ptrId = null;
    const dx = ev.clientX - startX, dy = ev.clientY - startY, dt = Math.max(1, Date.now() - startT);
    clearPull();
    if (cancelled || document.body.classList.contains('g-glove')) return;
    const card = ipEl.querySelector('.vp-card');
    const headBtn = card ? card.querySelector('button.vp-head') : null;
    if (!card || !headBtn) return;
    const vert = Math.abs(dy) > Math.abs(dx) * 1.3;
    const isExp = card.classList.contains('is-expanded');
    const isUp = vert && (dy <= -28 || (dy <= -18 && dt < 250));
    const isDown = vert && (dy >= 28 || (dy >= 18 && dt < 250));
    if (!isExp && isUp) {
      triggerHeadToggle(headBtn);
    } else if (isExp && isDown && (fromHandle || atScrollTop())) {
      triggerHeadToggle(headBtn);
    } else if (Math.abs(dy) >= 12) {
      suppressClickUntil = Date.now() + 320;
    }
  };

  window.addEventListener('pointerup', (ev) => finishSwipe(ev, false));
  window.addEventListener('pointercancel', (ev) => finishSwipe(ev, true));
}

export function initSheetObservers(opts = {}) {
  if (typeof opts.onRecQuickTap === 'function') _onRecQuickTap = opts.onRecQuickTap;
  if (_init) return;
  _init = true;
  const recBtn = $('tRecBtn');
  if (recBtn) recBtn.addEventListener('click', () => { _onRecQuickTap(); });
  let wasVpHost = false;
  const ipElRoot = $('ip');
  syncVpCardBodyClasses();
  attachVpSwipe(ipElRoot);
  onLangChange(() => { gSyncTouchBar(); });
  new MutationObserver(() => {
    uiState.gSheetIdx = $('mkC') ? 1 : 0;
    setTimeout(() => {
      if ($('sheet').style.display === 'block' || isIpOpen($('ip'))) gSheetHighlight(0);
      gUpdateCross();
    }, 25);
  }).observe($('sheet'), { childList: true, attributes: true, attributeFilter: ['style'] });
  new MutationObserver(() => {
    syncVpCardBodyClasses();
  }).observe(ipElRoot, { attributes: true, attributeFilter: ['class', 'style'] });
  new MutationObserver(() => {
    const ipEl = $('ip');
    const isVpHost = Boolean(ipEl && ipEl.classList.contains('vp-host') && isIpOpen(ipEl));
    if (isVpHost && !wasVpHost) uiState.gVpMovedSincePick = false;
    wasVpHost = isVpHost;
    syncVpCardBodyClasses();
    if ($('sheet').style.display !== 'block' && $('sb').style.display !== 'block') {
      if (!isIpOpen(ipEl) || !info.children.length || info.querySelector('[data-vp-tool="route-to"], [data-vp-tool="marker"]')) return;
      const keep = gRouteKeepFocus;
      uiState.gSheetIdx = keep != null ? keep : 0;
      setTimeout(() => { if (isIpOpen($('ip')) && info.children.length) gSheetHighlight(0); if (gRouteKeepFocus === keep) gRouteKeepFocus = null; }, 25);
    }
  }).observe(info, { childList: true, subtree: true });
}
