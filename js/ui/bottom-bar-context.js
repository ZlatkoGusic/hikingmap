// ViaPeak Field — Icon-Only Contextual Bottom Bar State Machine & Renderer (Level 3)
import { uiState, gBeep, isIpOpen } from './state.js';
import { t } from '../core/i18n.js';
import {
  resolveActiveToolBar,
  collectToolRuntimeState,
  executeToolPrimary,
  executeToolSmartBack,
  executeToolExit
} from './bottom-bar-tools.js';

const SVG_BACK = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5"/><path d="m11 6-6 6 6 6"/></svg>';
const SVG_MAP = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>';
const SVG_UNDO = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
const SVG_PLUS = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const SVG_CHECK = '<svg class="uiIco vp-ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.8 12.6l4.7 4.7L19.4 7.2"/></svg>';

const LONG_PRESS_MS = 450;

let _bound = false;
let _lastKey = '';
let _lpTimer = 0;
let _lpFired = false;
let _suppressClickUntil = 0;

let _handlers = {
  getAccountView: () => 'main',
  onBackOne: () => {},
  onGoToMap: () => {},
  onToolPrimary: () => {},
  onToolSmartBack: () => {},
  onToolExit: () => {}
};

function escAttr(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function bindBottomBarHandlers(handlers = {}) {
  _handlers = { ..._handlers, ...handlers };
}

export function resolveBottomBarContext(s) {
  if (!s || !s.touchMode || s.horizOpen) {
    return { mode: 'idle', panelOpen: false, backdrop: false, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  if (s.accountOpen) {
    const isSub = s.accountView && s.accountView !== 'main';
    return { mode: isSub ? 'panel-l2' : 'panel-l1', panelOpen: true, backdrop: true, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  if (s.offFrameOpen) {
    return { mode: 'panel-l2', panelOpen: true, backdrop: false, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  if (s.offHubOpen) {
    const isSub = Boolean(s.hasReturnParent || s.offDrill);
    return { mode: isSub ? 'panel-l2' : 'panel-l1', panelOpen: true, backdrop: true, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  if (s.searchOpen) {
    return { mode: 'panel-l1', panelOpen: true, backdrop: true, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  if (s.sheetOpen) {
    return { mode: s.hasReturnParent ? 'panel-l2' : 'panel-l1', panelOpen: true, backdrop: true, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  if (s.menuOpen) {
    const isSub = Boolean(s.menuDepth > 1 || s.hasReturnParent);
    return { mode: isSub ? 'panel-l2' : 'panel-l1', panelOpen: true, backdrop: true, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  if (s.ipExpanded && s.ipPointInfo) {
    return { mode: s.hasReturnParent ? 'panel-l2' : 'panel-l1', panelOpen: true, backdrop: true, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  const tool = s.toolBar || resolveActiveToolBar(s.toolState || null);
  if (s.calOn && (!tool || !tool.active)) {
    return { mode: 'tool', panelOpen: true, backdrop: false, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  if (tool && tool.active) {
    return {
      mode: 'tool',
      panelOpen: tool.kind === 'cal',
      backdrop: false,
      canUndo: !!tool.canUndo,
      primaryAct: tool.primaryAct || null,
      primaryKey: tool.primaryKey || '',
      primaryIcon: tool.primaryIcon || (tool.primaryKey === 'shell.ctxConfirm' ? 'check' : (tool.primaryAct ? 'plus' : ''))
    };
  }
  if (s.toolActive) {
    return { mode: 'tool', panelOpen: false, backdrop: false, canUndo: !!s.toolCanUndo, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  if (s.ipOpen) {
    return { mode: s.hasReturnParent ? 'panel-l2' : 'panel-l1', panelOpen: false, backdrop: false, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
  }
  return { mode: 'idle', panelOpen: false, backdrop: false, canUndo: false, primaryAct: null, primaryKey: '', primaryIcon: '' };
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
  const ipExpanded = Boolean(ipOpen && ipEl && (ipEl.classList.contains('vp-expanded') || ipEl.querySelector('.vp-card.is-expanded')));
  const ipPointInfo = Boolean(ipOpen && ipEl && ipEl.querySelector('[data-vp-tool="point-info"]'));
  const toolState = collectToolRuntimeState();
  const toolBar = resolveActiveToolBar(toolState);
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
    toolState,
    toolBar,
    toolActive: toolBar.active,
    toolCanUndo: toolBar.canUndo,
    ipOpen,
    ipExpanded,
    ipPointInfo,
    hasReturnParent
  };
}

function buildCtxHtml(ctx) {
  const backAria = escAttr(t('shell.ctxBack'));
  const mapAria = escAttr(t('shell.ctxMap'));
  if (ctx.mode === 'panel-l1') {
    return '<button type="button" class="vp-ctx-btn is-full" data-ctx-act="back" aria-label="' + backAria + '" title="' + backAria + '">' +
      SVG_BACK + '</button>';
  }
  if (ctx.mode === 'panel-l2') {
    return '<button type="button" class="vp-ctx-btn" data-ctx-act="back" aria-label="' + backAria + '" title="' + backAria + '">' +
      SVG_BACK + '</button>' +
      '<button type="button" class="vp-ctx-btn" data-ctx-act="map" aria-label="' + mapAria + '" title="' + mapAria + '">' +
      SVG_MAP + '</button>';
  }
  if (ctx.mode === 'tool') {
    const cells = [];
    if (ctx.primaryAct && ctx.primaryKey) {
      const ico = ctx.primaryIcon === 'check' ? SVG_CHECK : SVG_PLUS;
      const priAria = escAttr(t(ctx.primaryKey));
      cells.push(
        '<button type="button" class="vp-ctx-btn is-primary" data-ctx-act="primary" aria-label="' + priAria + '" title="' + priAria + '">' +
        ico + '</button>'
      );
    }
    const smartAria = escAttr(ctx.canUndo ? t('shell.ctxUndoHoldExit') : t('shell.ctxExit'));
    const smartCls = 'vp-ctx-btn is-smart-undo' + (ctx.canUndo ? '' : ' is-exit-next') + (cells.length === 0 ? ' is-full' : '');
    cells.push(
      '<button type="button" class="' + smartCls + '" data-ctx-act="smart-undo" data-can-undo="' + (ctx.canUndo ? '1' : '0') + '" aria-label="' + smartAria + '" title="' + smartAria + '">' +
      SVG_UNDO + '</button>'
    );
    return cells.join('');
  }
  return '';
}

function clearLongPress() {
  if (_lpTimer) {
    clearTimeout(_lpTimer);
    _lpTimer = 0;
  }
}

function bindCtxClicksOnce() {
  if (_bound) return;
  const ctxEl = $('vpCtxBar');
  if (!ctxEl) return;
  _bound = true;

  ctxEl.addEventListener('contextmenu', (e) => {
    if (e.target && e.target.closest && e.target.closest('button[data-ctx-act]')) {
      e.preventDefault();
    }
  });

  ctxEl.addEventListener('pointerdown', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('button[data-ctx-act="smart-undo"]') : null;
    if (!btn) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearLongPress();
    _lpFired = false;
    _lpTimer = setTimeout(() => {
      _lpTimer = 0;
      _lpFired = true;
      _suppressClickUntil = Date.now() + 650;
      gBeep(false);
      _handlers.onToolExit();
    }, LONG_PRESS_MS);
  });

  ctxEl.addEventListener('pointerup', clearLongPress);
  ctxEl.addEventListener('pointercancel', clearLongPress);
  ctxEl.addEventListener('pointerleave', clearLongPress);

  ctxEl.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('button[data-ctx-act]') : null;
    if (!btn) return;
    const act = btn.dataset.ctxAct;
    if (act === 'smart-undo') {
      clearLongPress();
      if (_lpFired || Date.now() < _suppressClickUntil) {
        _lpFired = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      gBeep(false);
      _handlers.onToolSmartBack();
      return;
    }
    if (act === 'back') { _handlers.onBackOne(); return; }
    if (act === 'map') { gBeep(false); _handlers.onGoToMap(); return; }
    if (act === 'primary') { gBeep(true); _handlers.onToolPrimary(); }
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
  const toolCells = ctx.mode === 'tool' ? (1 + (ctx.primaryAct ? 1 : 0)) : 0;
  ctxEl.classList.toggle('is-split', ctx.mode === 'panel-l2' || toolCells === 2);
  ctxEl.classList.remove('is-triple');
  const priLbl = ctx.primaryKey ? t(ctx.primaryKey) : '';
  const renderKey = ctx.mode + '|' + (ctx.canUndo ? '1' : '0') + '|' + ctx.primaryIcon + '|' + priLbl + '|' + t('shell.ctxBack') + '|' + t('shell.ctxMap') + '|' + t('shell.ctxExit');
  if (renderKey !== _lastKey) {
    _lastKey = renderKey;
    clearLongPress();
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

  const handleToolPrimary = () => executeToolPrimary(deps);
  const handleToolSmartBack = () => executeToolSmartBack(deps, clearInfoPanel);
  const handleToolExit = () => executeToolExit(deps, clearInfoPanel);

  return { goToCleanMap, handleToolPrimary, handleToolSmartBack, handleToolExit };
}
