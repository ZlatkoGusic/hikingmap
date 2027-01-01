// ViaPeak — Tactical Field Marker Slide-Sheet State, Blur, BACK Cascade & Helpers (<= 160 lines)
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from './glove-spatial-nav.js';
import { t } from '../core/i18n.js';

export const MARKER_CHEV_UP_SVG = '<svg class="vp-mk-chev-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>';
export const MARKER_CHEV_DOWN_SVG = '<svg class="vp-mk-chev-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

export function resolveMarkerDefaultExpanded(mode, touchMode = false) {
  if (touchMode) return mode !== 'relocate';
  return mode === 'create' || mode === 'edit';
}

export function resolveMarkerBackTransition(state) {
  const s = state || {};
  if (s.delConfirmId) return 'disarm-delete';
  if (s.mode === 'relocate') return 'cancel-relocate';
  if (!s.touchMode && (s.mode === 'create' || s.mode === 'edit' || s.mode === 'inspect') && s.expanded) {
    return 'collapse';
  }
  if (s.mode === 'create' || s.mode === 'edit') return 'cancel-edit';
  return 'close';
}

export function blurActiveMarkerInput(card) {
  if (!card || typeof document === 'undefined') return false;
  const active = document.activeElement;
  if (!active || (active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA')) return false;
  if (typeof card.contains === 'function' && !card.contains(active)) return false;
  if (typeof active.blur === 'function') active.blur();
  return true;
}

export function syncMarkerExpandedDom(ip, card, expanded) {
  const isExp = Boolean(expanded);
  if (ip) ip.classList.toggle('vp-expanded', isExp);
  if (!card) return;
  card.classList.toggle('is-expanded', isExp);
  const headBtn = card.querySelector('button.vp-head');
  if (headBtn) {
    headBtn.setAttribute('aria-expanded', isExp ? 'true' : 'false');
    headBtn.setAttribute('aria-label', isExp ? t('mk.collapseAria') : t('mk.expandAria'));
    const chev = headBtn.querySelector('.vp-mk-chev');
    if (chev) chev.innerHTML = isExp ? MARKER_CHEV_DOWN_SVG : MARKER_CHEV_UP_SVG;
  }
}

export function isMarkerFocusHiddenInDeep(card) {
  if (!card) return true;
  const focused = card.querySelector('.gFocus');
  if (!focused) return true;
  if (!card.classList.contains('is-expanded') && focused.closest && focused.closest('.vp-deep')) return true;
  if (focused.offsetParent === null) return true;
  if (typeof getComputedStyle === 'function') {
    const cs = getComputedStyle(focused);
    if (cs.display === 'none' || cs.visibility === 'hidden') return true;
  }
  return false;
}

export function ensureMarkerGloveFocus(card, targetAct, stageKey, isGlove) {
  if (!isGlove || !card) return;
  const stage = card.getAttribute ? card.getAttribute('data-vp-stage') : '';
  if (stage === 'relocate') return;
  const isExp = card.classList.contains('is-expanded');
  const key = String(stageKey || '') + ':' + (isExp ? 'deep' : 'glance');
  const hidden = !isExp && (!targetAct || isMarkerFocusHiddenInDeep(card));
  if (typeof card.querySelectorAll === 'function') {
    card.querySelectorAll('.gFocus').forEach((el) => el.classList.remove('gFocus'));
  }
  if (hidden) {
    resetGloveSpatialAnchor(key);
    restoreGloveSpatialFocus(card, 'data-vp-mk', 'toggle', key);
    return;
  }
  restoreGloveSpatialFocus(card, 'data-vp-mk', targetAct || 'toggle', key);
}

export function disarmMarkerDelButtonDom(info) {
  const delBtn = info ? info.querySelector('[data-vp-mk="delete"]') : null;
  if (!delBtn) return;
  delBtn.classList.remove('is-danger');
  const sp = delBtn.querySelector('span');
  if (sp) sp.textContent = t('tool.delete');
}

export function restoreMarkerInputCursor(info, activeField, selStart) {
  if (!info || !activeField) return;
  const nextIn = info.querySelector('[data-vp-mk-in="' + activeField + '"]');
  if (!nextIn) return;
  nextIn.focus();
  if (selStart != null && typeof nextIn.setSelectionRange === 'function') {
    try { nextIn.setSelectionRange(selStart, selStart); } catch (e) {}
  }
}

export function addMarkerToRoutePlanner(mk) {
  if (!mk) return;
  const wp = { lat: mk.lat, lng: mk.lon, eleM: mk.ele != null ? mk.ele : null, label: mk.name || '', markerId: mk.id || null };
  if (typeof globalThis.gIsRoutePlanToolActive === 'function' && globalThis.gIsRoutePlanToolActive() && typeof globalThis.gAddRoutePlanPoint === 'function') {
    if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
    globalThis.gAddRoutePlanPoint(wp);
    return;
  }
  if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
  if (typeof locLock !== 'undefined') locLock = false;
  if (typeof globalThis.gOpenRoutePlan === 'function') globalThis.gOpenRoutePlan({ startPt: wp });
}

export function launchMarkerBearing(mk) {
  if (!mk) return;
  if (typeof globalThis.gCloseMarkerTool === 'function') globalThis.gCloseMarkerTool();
  if (typeof L !== 'undefined' && typeof setMode === 'function' && typeof bearingTo === 'function') {
    if (typeof locLock !== 'undefined') locLock = false;
    setMode('bearing', true);
    bearingTo(L.latLng(mk.lat, mk.lon));
  }
}

export function copyMarkerTextClipboard(txt, onDone) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(txt).then(onDone).catch(onDone);
  } else {
    onDone();
  }
}

