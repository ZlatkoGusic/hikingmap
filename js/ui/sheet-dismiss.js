// ViaPeak Field — Real Swipe-Down & Tap-On-Map Panel Dismissal (Level 2)
import { uiState } from './state.js';

const SWIPE_MIN_Y = 55;
const SWIPE_RATIO = 1.4;
const SKIP_TARGET_SEL = 'input, textarea, select, [contenteditable="true"], .wxWrap, .vp-prof-wrap, [data-vp-prof-wrap], [data-rp-svg]';

let _init = false;
let _handlers = {
  onDismissTop: () => {},
  onDismissAll: () => {}
};

function isEditableFocused() {
  const ae = document.activeElement;
  if (!ae) return false;
  const tag = ae.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae.isContentEditable;
}

function getPanelScrollEl(panel) {
  if (!panel) return null;
  if (panel.id === 'vpAccountSheet') return panel.querySelector('.vp-acc-body');
  if (panel.id === 'gMenu') return panel.querySelector('#gMenuList');
  if (panel.id === 'sb') return panel.querySelector('#sr');
  if (panel.id === 'gOffHub') return panel.querySelector('#ohBody');
  return panel;
}

function isPanelHeader(panel, target) {
  if (!target || !target.closest) return false;
  if (panel.id === 'vpAccountSheet') return Boolean(target.closest('.vp-f-profbar, .vp-acc-subhd'));
  if (panel.id === 'gMenu') return Boolean(target.closest('#gMenuHd'));
  if (panel.id === 'sheet') return Boolean(target.closest('.sheetTopBar, .wxTopBar, .wxHero') || (target.tagName === 'B' && target.parentElement === panel));
  if (panel.id === 'sb') return Boolean(target.closest('.row, .qWrap'));
  if (panel.id === 'gOffHub') return Boolean(target.closest('.ohHd'));
  return false;
}

function isPanelOpen(panel) {
  if (!panel) return false;
  if (panel.id === 'vpAccountSheet') return !panel.hidden && !!uiState.gAccountOpen;
  if (panel.id === 'gMenu') return panel.classList.contains('on');
  if (panel.id === 'sheet') return panel.style.display === 'block';
  if (panel.id === 'sb') return panel.classList.contains('g-open') || panel.style.display === 'flex' || panel.style.display === 'block';
  if (panel.id === 'gOffHub') return panel.classList.contains('on');
  return false;
}

function bindPanelSwipe(panel) {
  if (!panel) return;
  let st = null;
  const canStart = (target) => {
    if (!uiState.gTouchMode || !isPanelOpen(panel)) return false;
    const onHeader = isPanelHeader(panel, target);
    if (!onHeader && isEditableFocused()) return false;
    if (!onHeader && target && target.closest && target.closest(SKIP_TARGET_SEL)) return false;
    const scrollEl = getPanelScrollEl(panel);
    const atTop = !scrollEl || scrollEl.scrollTop <= 1;
    return onHeader || atTop;
  };

  panel.addEventListener('touchstart', (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    if (!canStart(e.target)) { st = null; return; }
    const pt = e.touches[0];
    const scrollEl = getPanelScrollEl(panel);
    st = {
      x0: pt.clientX,
      y0: pt.clientY,
      dx: 0,
      dy: 0,
      scrollEl,
      scrolled: false,
      onHeader: isPanelHeader(panel, e.target)
    };
  }, { passive: true });

  panel.addEventListener('touchmove', (e) => {
    if (!st || !e.touches || e.touches.length !== 1) return;
    const pt = e.touches[0];
    st.dx = pt.clientX - st.x0;
    st.dy = pt.clientY - st.y0;
    if (!st.onHeader && st.scrollEl && st.scrollEl.scrollTop > 1) {
      st.scrolled = true;
      st = null;
    }
  }, { passive: true });

  const finishTouch = (cancelled) => {
    if (!st) return;
    const cur = st;
    st = null;
    if (cancelled || cur.scrolled) return;
    if (cur.dy > SWIPE_MIN_Y && cur.dy > Math.abs(cur.dx) * SWIPE_RATIO) {
      _handlers.onDismissAll();
    }
  };

  panel.addEventListener('touchend', () => finishTouch(false), { passive: true });
  panel.addEventListener('touchcancel', () => finishTouch(true), { passive: true });

  // Pointer drag fallback on panel headers (works on desktop touchscreens & mouse drag)
  let pSt = null;
  panel.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!uiState.gTouchMode || !isPanelOpen(panel) || !isPanelHeader(panel, e.target)) return;
    pSt = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 };
  });
  window.addEventListener('pointermove', (e) => {
    if (!pSt || e.pointerId !== pSt.id) return;
    pSt.dx = e.clientX - pSt.x0;
    pSt.dy = e.clientY - pSt.y0;
  });
  const finishPtr = (e, cancelled) => {
    if (!pSt || e.pointerId !== pSt.id) return;
    const cur = pSt;
    pSt = null;
    if (cancelled) return;
    if (cur.dy > SWIPE_MIN_Y && cur.dy > Math.abs(cur.dx) * SWIPE_RATIO) {
      _handlers.onDismissAll();
    }
  };
  window.addEventListener('pointerup', (e) => finishPtr(e, false));
  window.addEventListener('pointercancel', (e) => finishPtr(e, true));
}

export function initSheetDismiss(handlers = {}) {
  _handlers = { ..._handlers, ...handlers };
  if (_init) return;
  _init = true;

  ['vpAccountSheet', 'gMenu', 'sheet', 'sb', 'gOffHub'].forEach((id) => {
    bindPanelSwipe($(id));
  });

  const backdrop = $('vpSheetBackdrop');
  if (backdrop) {
    const swallow = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    backdrop.addEventListener('pointerdown', swallow, { passive: false });
    backdrop.addEventListener('touchstart', swallow, { passive: false });
    backdrop.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      _handlers.onDismissAll();
    });
  }
}
