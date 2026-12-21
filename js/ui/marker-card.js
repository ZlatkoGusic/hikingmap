// ViaPeak — Tactical Field Marker .vp-card Controller (0 inline styles, Glove 2D D-pad, <= 305 lines)
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from './glove-spatial-nav.js';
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
let pendingFocusField = null;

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

function disarmDelConfirmInPlace() {
  if (!delConfirmId) return;
  clearDelConfirm();
  const { info } = getEls();
  const delBtn = info ? info.querySelector('[data-vp-mk="delete"]') : null;
  if (delBtn) {
    delBtn.classList.remove('is-danger');
    const sp = delBtn.querySelector('span');
    if (sp) sp.textContent = 'Obriši';
  }
}

function restoreGloveFocus(targetAct) {
  if (!isGloveMode()) return;
  const { info } = getEls();
  const card = info ? info.querySelector('.vp-card[data-vp-tool="marker"]') : null;
  if (!card) return;
  const snap = getSnap();
  const stageKey = snap ? (snap.mode + ':' + ((snap.marker && snap.marker.id) || (snap.draft && snap.draft.id) || '')) : '';
  restoreGloveSpatialFocus(card, 'data-vp-mk', targetAct, stageKey);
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

function addMarkerToRoutePlanner(mk) {
  if (!mk) return;
  const wp = {
    lat: mk.lat,
    lng: mk.lon,
    eleM: mk.ele != null ? mk.ele : null,
    label: mk.name || '',
    markerId: mk.id || null
  };
  if (typeof globalThis.gIsRoutePlanToolActive === 'function' && globalThis.gIsRoutePlanToolActive() && typeof globalThis.gAddRoutePlanPoint === 'function') {
    if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
    globalThis.gAddRoutePlanPoint(wp);
    return;
  }
  if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
  if (typeof locLock !== 'undefined') locLock = false;
  if (typeof globalThis.gOpenRoutePlan === 'function') {
    globalThis.gOpenRoutePlan({ startPt: wp });
  }
}

function handleAction(act) {
  const snap = getSnap();
  if (!snap || !snap.active) return;

  if (act !== 'delete' && delConfirmId) clearDelConfirm();

  if (act === 'fmt' && snap.marker) {
    coordFmt = MARKER_COORD_MODES[(MARKER_COORD_MODES.indexOf(coordFmt) + 1) % MARKER_COORD_MODES.length];
    copiedOn = false;
    renderMarkerCard();
    restoreGloveFocus('fmt');
    return;
  }
  if (act === 'copy' && snap.marker) { copyMarkerCoords(snap.marker); return; }
  if (act === 'edit' && snap.marker) {
    if (typeof globalThis.gOpenMarkerEdit === 'function') globalThis.gOpenMarkerEdit(snap.marker.id);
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
  if (act === 'add-to-route' && snap.marker) {
    addMarkerToRoutePlanner(snap.marker);
    return;
  }
  if (act === 'bearing' && snap.marker) {
    const mk = snap.marker;
    if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
    if (typeof L !== 'undefined' && typeof setMode === 'function' && typeof bearingTo === 'function') {
      if (typeof locLock !== 'undefined') locLock = false;
      setMode('bearing', true);
      bearingTo(L.latLng(mk.lat, mk.lon));
    }
    return;
  }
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
  if (act === 'toggle-note') {
    pendingFocusField = 'note';
    if (typeof globalThis.gToggleMarkerDraftNote === 'function') globalThis.gToggleMarkerDraftNote(true);
    return;
  }
  if (act === 'save') {
    if (typeof globalThis.gSaveMarkerDraft === 'function') globalThis.gSaveMarkerDraft();
    return;
  }
  if (act === 'cancel') {
    if (typeof globalThis.gCancelMarkerEdit === 'function') globalThis.gCancelMarkerEdit();
    return;
  }
  if (act === 'reloc-ok') {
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
  const isDeep = isEditor || snap.mode === 'inspect';
  const glove = isGloveMode();
  const prevFocused = glove ? info.querySelector('.gFocus') : null;
  const prevFocusAct = prevFocused ? prevFocused.getAttribute('data-vp-mk') : null;

  const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
  const activeField = pendingFocusField || (activeEl && activeEl.getAttribute ? activeEl.getAttribute('data-vp-mk-in') : null);
  const selStart = !pendingFocusField && activeField && activeEl && typeof activeEl.selectionStart === 'number'
    ? activeEl.selectionStart
    : null;
  pendingFocusField = null;

  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', isDeep);
  const profEl = typeof document !== 'undefined' ? document.getElementById('prof') : null;
  if (profEl) profEl.removeAttribute('style');

  if (isEditor && snap.draft) info.innerHTML = buildEditorHtml(snap, { glove, delConfirmId });
  else if (isReloc) info.innerHTML = buildRelocateHtml(snap);
  else if (snap.marker) info.innerHTML = buildInspectHtml(snap, { coordFmt, copiedOn });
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
    disarmDelConfirmInPlace();
    if (typeof globalThis.gSetMarkerDraftField === 'function') globalThis.gSetMarkerDraftField(inp, ev.target.value);
  };
  ip.style.display = 'block';

  if (activeField && !glove) {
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
  copiedOn = false;
  pendingFocusField = null;
  clearTimeout(copiedTimer);
  clearDelConfirm();
  resetGloveSpatialAnchor();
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
    if (snap.mode === 'inspect') {
      if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
      else closeMarkerCard();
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
  if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
  else closeMarkerCard();
  return true;
}
