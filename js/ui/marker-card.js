// ViaPeak — Tactical Field Marker .vp-card Controller (Unified Slide-Sheet, 0 inline styles, Glove 2D D-pad, <= 285 lines)
import { resetGloveSpatialAnchor } from './glove-spatial-nav.js';
import { t } from '../core/i18n.js';
import {
  resolveMarkerDefaultExpanded,
  resolveMarkerBackTransition,
  blurActiveMarkerInput,
  syncMarkerExpandedDom,
  ensureMarkerGloveFocus,
  disarmMarkerDelButtonDom,
  restoreMarkerInputCursor,
  addMarkerToRoutePlanner,
  launchMarkerBearing,
  copyMarkerTextClipboard
} from './marker-card-sheet.js';
import {
  MARKER_COORD_MODES,
  fmtMarkerCoords,
  getQuickTagListForDraft,
  buildInspectHtml,
  buildEditorHtml,
  buildRelocateHtml
} from './marker-card-views.js';

let coordFmt = 'dd';
let copiedOn = false;
let copiedTimer = null;
let delConfirmId = null;
let delConfirmTimer = null;
let expanded = false;
let lastSessionKey = '';

const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});
const getSnap = () => (typeof globalThis.gGetMarkerSnapshot === 'function' ? globalThis.gGetMarkerSnapshot() : null);
const isGloveMode = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));
const isTouchMode = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-touch') && !document.body.classList.contains('g-glove'));
const getStageKey = (snap) => (snap ? (snap.mode + ':' + ((snap.marker && snap.marker.id) || (snap.draft && snap.draft.id) || 'new')) : '');

function clearDelConfirm() {
  delConfirmId = null;
  clearTimeout(delConfirmTimer);
  delConfirmTimer = null;
}

function restoreGloveFocus(targetAct) {
  if (!isGloveMode()) return;
  const { info } = getEls();
  const card = info ? info.querySelector('.vp-card[data-vp-tool="marker"]') : null;
  ensureMarkerGloveFocus(card, targetAct, getStageKey(getSnap()), true);
}

function setExpandedInPlace(nextExpanded, focusAct = 'toggle') {
  const snap = getSnap();
  if (!snap || !snap.active || snap.mode === 'relocate') return;
  const { ip, info } = getEls();
  const card = info ? info.querySelector('.vp-card[data-vp-tool="marker"]') : null;
  expanded = Boolean(nextExpanded);
  if (!expanded && card) blurActiveMarkerInput(card);
  syncMarkerExpandedDom(ip, card, expanded);
  if (isGloveMode() && card) {
    ensureMarkerGloveFocus(card, expanded ? focusAct : 'toggle', getStageKey(snap), true);
  }
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

function handleAction(act) {
  const snap = getSnap();
  if (!snap || !snap.active) return;
  if (act === 'toggle') {
    if (!isTouchMode() && snap.mode !== 'relocate') setExpandedInPlace(!expanded, 'toggle');
    return;
  }
  if (act !== 'delete' && delConfirmId) clearDelConfirm();

  if (act === 'fmt' && snap.marker) {
    coordFmt = MARKER_COORD_MODES[(MARKER_COORD_MODES.indexOf(coordFmt) + 1) % MARKER_COORD_MODES.length];
    copiedOn = false;
    renderMarkerCard();
    restoreGloveFocus('fmt');
    return;
  }
  if (act === 'copy' && snap.marker) {
    copyMarkerTextClipboard(fmtMarkerCoords(snap.marker, coordFmt), () => {
      copiedOn = true;
      clearTimeout(copiedTimer);
      renderMarkerCard();
      restoreGloveFocus('copy');
      copiedTimer = setTimeout(() => { copiedOn = false; renderMarkerCard(); }, 1400);
    });
    return;
  }
  if (act === 'edit' && snap.marker) {
    if (typeof globalThis.gOpenMarkerEdit === 'function') globalThis.gOpenMarkerEdit(snap.marker.id);
    return;
  }
  if (act === 'relocate') {
    const targetId = (snap.draft && snap.draft.id) || (snap.marker && snap.marker.id) || null;
    if (targetId && typeof globalThis.gStartMarkerRelocate === 'function') globalThis.gStartMarkerRelocate(targetId);
    return;
  }
  if (act === 'route' && snap.marker) {
    const mk = snap.marker;
    if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
    if (typeof L !== 'undefined' && typeof globalThis.startTrailRouteAB === 'function' && typeof me !== 'undefined' && me) {
      globalThis.startTrailRouteAB(me, L.latLng(mk.lat, mk.lon), mk.name);
    } else if (typeof globalThis.routeToMark === 'function') {
      globalThis.routeToMark(mk.id);
    }
    return;
  }
  if (act === 'add-to-route' && snap.marker) { addMarkerToRoutePlanner(snap.marker); return; }
  if (act === 'bearing' && snap.marker) { launchMarkerBearing(snap.marker); return; }
  if (act === 'delete') {
    const targetId = (snap.draft && snap.draft.id) || (snap.marker && snap.marker.id) || null;
    if (!targetId) return;
    if (delConfirmId === targetId) {
      clearDelConfirm();
      if (typeof globalThis.gDeleteMarkerById === 'function') globalThis.gDeleteMarkerById(targetId);
    } else {
      delConfirmId = targetId;
      clearTimeout(delConfirmTimer);
      renderMarkerCard();
      restoreGloveFocus('delete');
      delConfirmTimer = setTimeout(() => {
        if (delConfirmId === targetId) {
          clearDelConfirm();
          renderMarkerCard();
          restoreGloveFocus('delete');
        }
      }, 4000);
    }
    return;
  }
  if (act.indexOf('src:') === 0) {
    if (typeof globalThis.gSetMarkerDraftSource === 'function') globalThis.gSetMarkerDraftSource(act.slice(4));
    restoreGloveFocus(act);
    return;
  }
  if (act.indexOf('cat:') === 0) {
    if (typeof globalThis.gSetMarkerDraftCategory === 'function') globalThis.gSetMarkerDraftCategory(act.slice(4));
    restoreGloveFocus(act);
    return;
  }
  if (act.indexOf('tag:') === 0 && snap.draft) {
    const idx = Number(act.slice(4));
    const list = getQuickTagListForDraft(snap.draft);
    const lbl = Number.isInteger(idx) && idx >= 0 && idx < list.length ? list[idx] : '';
    if (lbl && typeof globalThis.gToggleMarkerDraftTag === 'function') globalThis.gToggleMarkerDraftTag(lbl);
    restoreGloveFocus(act);
    return;
  }
  if (act === 'save' && typeof globalThis.gSaveMarkerDraft === 'function') globalThis.gSaveMarkerDraft();
  else if (act === 'cancel' && typeof globalThis.gCancelMarkerEdit === 'function') globalThis.gCancelMarkerEdit();
  else if (act === 'reloc-ok' && typeof globalThis.gConfirmMarkerRelocate === 'function') globalThis.gConfirmMarkerRelocate();
  else if (act === 'reloc-cancel' && typeof globalThis.gCancelMarkerRelocate === 'function') globalThis.gCancelMarkerRelocate();
}

export function renderMarkerCard() {
  const snap = getSnap();
  if (!snap || !snap.active) { closeMarkerCard(); return; }
  const { ip, info } = getEls();
  if (!ip || !info) return;

  const glove = isGloveMode();
  const touch = isTouchMode();
  const sessionKey = getStageKey(snap);
  if (sessionKey !== lastSessionKey) {
    lastSessionKey = sessionKey;
    expanded = resolveMarkerDefaultExpanded(snap.mode, touch);
  } else if (touch && snap.mode !== 'relocate') {
    expanded = true;
  }
  const isEditor = snap.mode === 'create' || snap.mode === 'edit';
  const isReloc = snap.mode === 'relocate';
  const isExp = !isReloc && expanded;
  const prevFocused = glove ? info.querySelector('.gFocus') : null;
  const prevFocusAct = prevFocused ? prevFocused.getAttribute('data-vp-mk') : null;

  const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
  const activeField = activeEl && activeEl.getAttribute ? activeEl.getAttribute('data-vp-mk-in') : null;
  const selStart = activeField && activeEl && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;

  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.setAttribute('data-vp-tool', 'marker');
  ip.setAttribute('data-vp-stage', snap.mode);
  ip.classList.toggle('vp-expanded', isExp);
  const profEl = typeof document !== 'undefined' ? document.getElementById('prof') : null;
  if (profEl) profEl.removeAttribute('style');

  if (isEditor && snap.draft) info.innerHTML = buildEditorHtml(snap, { glove, touch, delConfirmId, expanded: isExp });
  else if (isReloc) info.innerHTML = buildRelocateHtml(snap);
  else if (snap.marker) info.innerHTML = buildInspectHtml(snap, { touch, coordFmt, copiedOn, delConfirmId, expanded: isExp });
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
    if (delConfirmId) { clearDelConfirm(); disarmMarkerDelButtonDom(info); }
    if (typeof globalThis.gSetMarkerDraftField === 'function') globalThis.gSetMarkerDraftField(inp, ev.target.value);
    if (inp === 'name' && snap.mode === 'edit') {
      const titleEl = info.querySelector('.vp-mk-title');
      if (titleEl) titleEl.textContent = String(ev.target.value || '').trim() || t('mk.editTitle');
    }
  };
  ip.style.display = 'block';

  if (activeField && !glove && isExp) restoreMarkerInputCursor(info, activeField, selStart);
  else if (glove && !isReloc) restoreGloveFocus(prevFocusAct || 'toggle');
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function closeMarkerCard() {
  copiedOn = false;
  expanded = false;
  lastSessionKey = '';
  clearTimeout(copiedTimer);
  clearDelConfirm();
  resetGloveSpatialAnchor();
  const { ip, info } = getEls();
  if (info && info.querySelector('[data-vp-tool="marker"]')) {
    blurActiveMarkerInput(info);
    info.onclick = null;
    info.oninput = null;
    info.innerHTML = '';
    if (ip) { ip.classList.remove('vp-host', 'vp-expanded'); ip.removeAttribute('data-vp-tool'); ip.removeAttribute('data-vp-stage'); ip.style.display = 'none'; }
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
    if (snap.mode === 'inspect') {
      if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
      else closeMarkerCard();
      return true;
    }
    return false;
  }
  const action = resolveMarkerBackTransition({ mode: snap.mode, expanded, delConfirmId, touchMode: isTouchMode() });
  if (action === 'disarm-delete') {
    clearDelConfirm();
    renderMarkerCard();
    restoreGloveFocus('delete');
    return true;
  }
  if (action === 'collapse') {
    setExpandedInPlace(false, 'toggle');
    return true;
  }
  if (action === 'cancel-relocate') {
    if (typeof globalThis.gCancelMarkerRelocate === 'function') globalThis.gCancelMarkerRelocate();
    return true;
  }
  if (action === 'cancel-edit') {
    if (typeof globalThis.gCancelMarkerEdit === 'function') globalThis.gCancelMarkerEdit();
    return true;
  }
  if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
  else closeMarkerCard();
  return true;
}

