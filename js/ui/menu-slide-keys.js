// ViaPeak UI — One-handed menu thumb-slide & global keyboard shortcuts (extracted 1:1 from js/app-ui.js)
import { uiState, gBeep } from './state.js';
import { gMenuSetSlideIdx, gMenuActivate } from './menu-core.js';

export function initMenuThumbSlide(gKey) {
  // One-handed thumb-slide inside #gMenuList (single-item highlight, single click sound, swipe right to close)
  const menuEl = $('gMenu'), listEl = $('gMenuList');
  if (!menuEl || !listEl) return;
  const itemIdxAt = (x, y) => {
    const hit = document.elementFromPoint(x, y);
    const row = hit && hit.closest ? hit.closest('#gMenuList .gItem') : null;
    const raw = row ? (row.dataset.i ?? row.dataset.idx) : null;
    return raw != null && raw !== '' ? Number(raw) : -1;
  };
  let st = null;
  listEl.addEventListener('pointerdown', e => {
    if (!uiState.gTouchMode || !menuEl.classList.contains('on')) return;
    const isCross = menuEl.classList.contains('cross-menu');
    const scrollable = listEl.scrollHeight > listEl.clientHeight + 4;
    const idx = itemIdxAt(e.clientX, e.clientY);
    st = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false, scrollable, isCross, startIdx: idx, idx };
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
    const endIdx = !cur.scrollable && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)
      ? itemIdxAt(e.clientX, e.clientY)
      : cur.idx;
    const hoveredIdx = cur.isCross ? endIdx : (endIdx >= 0 ? endIdx : cur.idx);
    const res = HikeMath.resolveMenuSlideRelease({
      dx: cur.dx, dy: cur.dy, hoveredIdx, scrollable: cur.scrollable, moved: cur.moved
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

export function initKeyboardShortcuts(gKey) {
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && typeof isRadiusPanelOpen === 'function' && isRadiusPanelOpen()) {
      e.preventDefault();
      if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
      closeRadiusPanel({ trigger: 'escape' });
      return;
    }
    if (e.key === 'Escape') {
      if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
      e.preventDefault();
      gKey('back');
      return;
    }
    if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    const mapKey = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', '+': 'zin', '=': 'zin', '-': 'zout', m: 'menu', M: 'menu' };
    if (mapKey[e.key]) { e.preventDefault(); gKey(mapKey[e.key]); }
  });
}
