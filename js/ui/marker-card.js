// ViaPeak — Tactical Field Marker .vp-card Controller (0 inline styles, Glove safe, <= 350 lines)
import { uiState, gSheetItems, gSheetHighlight } from './state.js';
import {
  MARKER_COORD_MODES,
  fmtMarkerCoords,
  buildInspectHtml,
  buildEditorHtml,
  buildRelocateHtml
} from './marker-card-views.js';

let expanded = false;
let coordFmt = 'dd';
let copiedOn = false;
let copiedTimer = null;
let delConfirmId = null;
let delConfirmTimer = null;
let lastMode = null;

const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});
const getSnap = () => (typeof globalThis.gGetMarkerSnapshot === 'function' ? globalThis.gGetMarkerSnapshot() : null);
const isGloveMode = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));

function clearDelConfirm() {
  delConfirmId = null;
  clearTimeout(delConfirmTimer);
  delConfirmTimer = null;
}

function restoreGloveFocus(targetAct) {
  if (!isGloveMode()) return;
  const items = gSheetItems();
  if (!items.length) return;
  let idx = -1;
  if (targetAct) {
    for (let i = 0; i < items.length; i++) {
      if (items[i].getAttribute('data-vp-mk') === targetAct) { idx = i; break; }
    }
  }
  const nextIdx = idx >= 0 ? idx : 0;
  uiState.gSheetIdx = nextIdx;
  if (typeof gRouteKeepFocus !== 'undefined') gRouteKeepFocus = nextIdx;
  gSheetHighlight(0);
}

function copyMarkerCoords(mk) {
  if (!mk) return;
  const txt = fmtMarkerCoords(mk, coordFmt);
  const done = () => {
    copiedOn = true;
    clearTimeout(copiedTimer);
    renderMarkerCard();
    restoreGloveFocus('copy');
    copiedTimer = setTimeout(() => { copiedOn = false; renderMarkerCard(); }, 1400);
  };
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(txt).then(done).catch(done);
  } else done();
}

function handleAction(act) {
  const snap = getSnap();
  if (!snap || !snap.active) return;

  if (act === 'toggle' && snap.mode === 'inspect') {
    clearDelConfirm();
    expanded = !expanded;
    renderMarkerCard();
    if (expanded) { uiState.gSheetIdx = 0; gSheetHighlight(0); }
    return;
  }
  if (act === 'fmt' && snap.marker) {
    coordFmt = MARKER_COORD_MODES[(MARKER_COORD_MODES.indexOf(coordFmt) + 1) % MARKER_COORD_MODES.length];
    copiedOn = false;
    renderMarkerCard();
    restoreGloveFocus('fmt');
    return;
  }
  if (act === 'copy' && snap.marker) { copyMarkerCoords(snap.marker); return; }
  if (act === 'edit' && snap.marker) {
    clearDelConfirm();
    if (typeof globalThis.gOpenMarkerEdit === 'function') globalThis.gOpenMarkerEdit(snap.marker.id);
    return;
  }
  if (act === 'relocate' && snap.marker) {
    clearDelConfirm();
    expanded = false;
    if (typeof globalThis.gStartMarkerRelocate === 'function') globalThis.gStartMarkerRelocate(snap.marker.id);
    return;
  }
  if (act === 'route' && snap.marker) {
    clearDelConfirm();
    const mk = snap.marker;
    if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
    if (typeof L !== 'undefined' && typeof globalThis.startTrailRouteAB === 'function' && typeof me !== 'undefined' && me) {
      globalThis.startTrailRouteAB(me, L.latLng(mk.lat, mk.lon));
    } else if (typeof globalThis.routeToMark === 'function') {
      globalThis.routeToMark(mk.id);
    }
    return;
  }
  if (act === 'bearing' && snap.marker) {
    clearDelConfirm();
    const mk = snap.marker;
    if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
    if (typeof L !== 'undefined' && typeof setMode === 'function' && typeof bearingTo === 'function') {
      if (typeof locLock !== 'undefined') locLock = false;
      setMode('bearing', true);
      bearingTo(L.latLng(mk.lat, mk.lon));
    }
    return;
  }
  if (act === 'delete' && snap.marker) {
    if (delConfirmId === snap.marker.id) {
      clearDelConfirm();
      if (typeof globalThis.gDeleteMarkerById === 'function') globalThis.gDeleteMarkerById(snap.marker.id);
    } else {
      delConfirmId = snap.marker.id;
      clearTimeout(delConfirmTimer);
      renderMarkerCard();
      restoreGloveFocus('delete');
      delConfirmTimer = setTimeout(() => {
        if (delConfirmId === snap.marker.id) {
          clearDelConfirm();
          renderMarkerCard();
          restoreGloveFocus('delete');
        }
      }, 4000);
    }
    return;
  }
  if (act.indexOf('cat:') === 0) {
    if (typeof globalThis.gSetMarkerDraftCategory === 'function') globalThis.gSetMarkerDraftCategory(act.slice(4));
    restoreGloveFocus(act);
    return;
  }
  if (act.indexOf('col:') === 0) {
    if (typeof globalThis.gSetMarkerDraftColor === 'function') globalThis.gSetMarkerDraftColor(act.slice(4));
    restoreGloveFocus(act);
    return;
  }
  if (act === 'save') {
    expanded = false;
    if (typeof globalThis.gSaveMarkerDraft === 'function') globalThis.gSaveMarkerDraft();
    return;
  }
  if (act === 'cancel') {
    if (typeof globalThis.gCancelMarkerEdit === 'function') globalThis.gCancelMarkerEdit();
    return;
  }
  if (act === 'reloc-ok') {
    expanded = false;
    if (typeof globalThis.gConfirmMarkerRelocate === 'function') globalThis.gConfirmMarkerRelocate();
    return;
  }
  if (act === 'reloc-cancel') {
    if (typeof globalThis.gCancelMarkerRelocate === 'function') globalThis.gCancelMarkerRelocate();
  }
}

export function renderMarkerCard() {
  const snap = getSnap();
  if (!snap || !snap.active) { closeMarkerCard(); return; }
  const { ip, info } = getEls();
  if (!ip || !info) return;

  const isEditor = snap.mode === 'create' || snap.mode === 'edit';
  const isReloc = snap.mode === 'relocate';
  const isDeep = isEditor || (snap.mode === 'inspect' && expanded);
  const glove = isGloveMode();
  const prevFocused = glove ? info.querySelector('.gFocus') : null;
  const prevFocusAct = prevFocused ? prevFocused.getAttribute('data-vp-mk') : null;

  if (snap.mode === 'inspect' && !expanded && lastMode !== 'inspect') {
    uiState.gVpMovedSincePick = false;
  }
  lastMode = snap.mode;

  const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
  const activeField = activeEl && activeEl.getAttribute ? activeEl.getAttribute('data-vp-mk-in') : null;
  const selStart = activeField && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;

  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', isDeep);
  const profEl = typeof document !== 'undefined' ? document.getElementById('prof') : null;
  if (profEl) profEl.removeAttribute('style');

  if (isEditor && snap.draft) info.innerHTML = buildEditorHtml(snap, glove);
  else if (isReloc) info.innerHTML = buildRelocateHtml(snap);
  else if (snap.marker) info.innerHTML = buildInspectHtml(snap, { expanded, coordFmt, copiedOn, delConfirmId });
  else { closeMarkerCard(); return; }

  info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-mk]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-mk'));
  };
  info.oninput = (ev) => {
    const inp = ev.target && ev.target.getAttribute ? ev.target.getAttribute('data-vp-mk-in') : null;
    if (!inp) return;
    if (typeof globalThis.gSetMarkerDraftField === 'function') globalThis.gSetMarkerDraftField(inp, ev.target.value);
  };
  ip.style.display = 'block';

  if (activeField) {
    const nextIn = info.querySelector('[data-vp-mk-in="' + activeField + '"]');
    if (nextIn) {
      nextIn.focus();
      if (selStart != null && typeof nextIn.setSelectionRange === 'function') {
        try { nextIn.setSelectionRange(selStart, selStart); } catch (e) {}
      }
    }
  } else if (glove && isDeep) {
    restoreGloveFocus(prevFocusAct);
  }
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function closeMarkerCard() {
  expanded = false;
  copiedOn = false;
  lastMode = null;
  clearTimeout(copiedTimer);
  clearDelConfirm();
  const { ip, info } = getEls();
  if (info && info.querySelector('[data-vp-tool="marker"]')) {
    info.onclick = null;
    info.oninput = null;
    info.innerHTML = '';
    if (ip) { ip.classList.remove('vp-host', 'vp-expanded'); ip.style.display = 'none'; }
    if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
    if (typeof gTickHud === 'function') gTickHud();
  }
}

export function handleMarkerBack(fromMapTap = false) {
  const { ip, info } = getEls();
  if (!ip || !ip.classList.contains('vp-host') || !info || !info.querySelector('[data-vp-tool="marker"]')) return false;
  const snap = getSnap();
  if (!snap || !snap.active) return false;
  if (fromMapTap) {
    if (snap.mode === 'inspect' && expanded) {
      clearDelConfirm();
      expanded = false;
      renderMarkerCard();
      return true;
    }
    return false;
  }
  if (delConfirmId) {
    clearDelConfirm();
    renderMarkerCard();
    restoreGloveFocus('delete');
    return true;
  }
  if (snap.mode === 'relocate') {
    if (typeof globalThis.gCancelMarkerRelocate === 'function') globalThis.gCancelMarkerRelocate();
    return true;
  }
  if (snap.mode === 'create' || snap.mode === 'edit') {
    if (typeof globalThis.gCancelMarkerEdit === 'function') globalThis.gCancelMarkerEdit();
    return true;
  }
  if (expanded) { expanded = false; renderMarkerCard(); return true; }
  if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
  else closeMarkerCard();
  return true;
}
