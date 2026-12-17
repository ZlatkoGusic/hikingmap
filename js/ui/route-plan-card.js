// ViaPeak — Tactical Hybrid Route Planner .vp-card Controller (0 inline styles inside card, Glove focus preservation, 2-step Clear)
import { uiState, gSheetItems, gSheetHighlight } from './state.js';
import { bindRouteProfileScrub } from './route-plan-svg.js';
import {
  buildRoutePlanGlanceHtml,
  buildRoutePlanDeepHtml
} from './route-plan-views.js';

let expanded = false;
let clearArmed = false;
let clearTimer = null;

const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});
const getSnap = () => (typeof globalThis.gGetPlannedRouteSnapshot === 'function' ? globalThis.gGetPlannedRouteSnapshot() : null);
const isGlove = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));

function disarmClear() {
  clearArmed = false;
  clearTimeout(clearTimer);
  clearTimer = null;
}

function restoreGloveFocus(targetAct) {
  if (!isGlove()) return;
  const items = gSheetItems();
  if (!items.length) return;
  let idx = -1;
  if (targetAct) {
    for (let i = 0; i < items.length; i++) {
      if (items[i].getAttribute('data-vp-rp') === targetAct) { idx = i; break; }
    }
  }
  const nextIdx = idx >= 0 ? idx : 0;
  uiState.gSheetIdx = nextIdx;
  if (typeof globalThis.gRouteKeepFocus !== 'undefined') globalThis.gRouteKeepFocus = nextIdx;
  gSheetHighlight(0);
}

function handleAction(act) {
  const snap = getSnap();
  if (!snap || !snap.active) return;

  if (act === 'toggle') {
    if (snap.waypoints.length === 0) return;
    disarmClear();
    expanded = !expanded;
    renderRoutePlanCard();
    if (expanded && isGlove()) { uiState.gSheetIdx = 0; gSheetHighlight(0); }
    return;
  }
  if (act === 'mode-toggle') {
    disarmClear();
    const lastSeg = Array.isArray(snap.segments) && snap.segments.length ? snap.segments[snap.segments.length - 1] : null;
    const isBusyRetry = snap.mode === 'trail' && Boolean(lastSeg && lastSeg.fallback && lastSeg.fallbackReason === 'busy');
    const nextMode = isBusyRetry ? 'trail' : (snap.mode === 'offtrail' ? 'trail' : 'offtrail');
    if (typeof globalThis.gSetRoutePlanMode === 'function') globalThis.gSetRoutePlanMode(nextMode);
    restoreGloveFocus('mode-toggle');
    return;
  }
  if (act === 'mode:trail' || act === 'mode:offtrail') {
    disarmClear();
    const nextMode = act.slice(5);
    if (typeof globalThis.gSetRoutePlanMode === 'function') globalThis.gSetRoutePlanMode(nextMode);
    restoreGloveFocus('mode-toggle');
    return;
  }
  if (act === 'pace') {
    disarmClear();
    if (typeof globalThis.gCycleRoutePlanPace === 'function') globalThis.gCycleRoutePlanPace();
    restoreGloveFocus('pace');
    return;
  }
  if (act === 'undo') {
    disarmClear();
    if (typeof globalThis.gUndoRoutePlanPoint === 'function') globalThis.gUndoRoutePlanPoint();
    restoreGloveFocus('undo');
    return;
  }
  if (act === 'reverse') {
    disarmClear();
    if (typeof globalThis.gReverseRoutePlan === 'function') globalThis.gReverseRoutePlan();
    restoreGloveFocus('reverse');
    return;
  }
  if (act === 'return') {
    disarmClear();
    if (typeof globalThis.gReturnRoutePlan === 'function') globalThis.gReturnRoutePlan();
    restoreGloveFocus('return');
    return;
  }
  if (act === 'clear') {
    if (clearArmed) {
      disarmClear();
      expanded = false;
      if (typeof globalThis.gClearRoutePlan === 'function') globalThis.gClearRoutePlan();
    } else {
      clearArmed = true;
      clearTimeout(clearTimer);
      renderRoutePlanCard();
      restoreGloveFocus('clear');
      clearTimer = setTimeout(() => {
        if (clearArmed) {
          disarmClear();
          renderRoutePlanCard();
          restoreGloveFocus('clear');
        }
      }, 4000);
    }
    return;
  }
  if (act === 'nav') {
    disarmClear();
    if (typeof globalThis.gStartPlannedRouteNav === 'function') globalThis.gStartPlannedRouteNav();
    return;
  }
  if (act === 'save') {
    disarmClear();
    if (typeof globalThis.gSavePlannedRoute === 'function') {
      Promise.resolve(globalThis.gSavePlannedRoute()).then(() => restoreGloveFocus('save'));
    }
    return;
  }
  if (act === 'gpx') {
    disarmClear();
    if (typeof globalThis.gExportPlannedRouteGpx === 'function') globalThis.gExportPlannedRouteGpx();
    restoreGloveFocus('gpx');
  }
}

export function renderRoutePlanCard() {
  const snap = getSnap();
  if (!snap || !snap.active) { closeRoutePlanCard(); return; }
  const { ip, info } = getEls();
  if (!ip || !info) return;

  if (snap.waypoints.length === 0 && expanded) expanded = false;
  const glove = isGlove();
  const prevFocused = glove ? info.querySelector('.gFocus') : null;
  const prevAct = prevFocused ? prevFocused.getAttribute('data-vp-rp') : null;

  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', expanded);
  const profEl = typeof document !== 'undefined' ? document.getElementById('prof') : null;
  if (profEl) profEl.removeAttribute('style');

  info.innerHTML = expanded
    ? buildRoutePlanDeepHtml(snap, { glove, clearArmed })
    : buildRoutePlanGlanceHtml(snap, { glove });

  info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-rp]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-rp'));
  };
  info.oninput = null;
  ip.style.display = 'block';

  if (expanded && snap.analysis && snap.analysis.hasDem) {
    const svgEl = info.querySelector('[data-rp-svg="1"]');
    const hdEl = info.querySelector('[data-rp-hd="1"]');
    bindRouteProfileScrub(svgEl, hdEl, 'PROFIL VISINE', snap.analysis, snap.paceId, (ratio) => (
      typeof globalThis.gSetRoutePlanScrubRatio === 'function' ? globalThis.gSetRoutePlanScrubRatio(ratio) : null
    ));
  }

  if (glove && expanded) restoreGloveFocus(prevAct);
  if (typeof globalThis.gSyncTouchBar === 'function') globalThis.gSyncTouchBar();
  if (typeof globalThis.gTickHud === 'function') globalThis.gTickHud();
}

export function closeRoutePlanCard() {
  expanded = false;
  disarmClear();
  const { ip, info } = getEls();
  if (info && info.querySelector('[data-vp-tool="route-plan"]')) {
    info.onclick = null;
    info.oninput = null;
    info.innerHTML = '';
    if (ip) { ip.classList.remove('vp-host', 'vp-expanded'); ip.style.display = 'none'; }
    if (typeof globalThis.gSyncTouchBar === 'function') globalThis.gSyncTouchBar();
    if (typeof globalThis.gUpdateCross === 'function') globalThis.gUpdateCross();
    if (typeof globalThis.gTickHud === 'function') globalThis.gTickHud();
  }
}

export function handleRoutePlanBack(fromMapTap = false) {
  const { ip, info } = getEls();
  if (!ip || !ip.classList.contains('vp-host') || !info || !info.querySelector('[data-vp-tool="route-plan"]')) return false;
  const snap = getSnap();
  if (!snap || !snap.active) {
    if (fromMapTap) return false;
    closeRoutePlanCard();
    return true;
  }
  if (fromMapTap) {
    if (expanded) {
      disarmClear();
      expanded = false;
      renderRoutePlanCard();
      return true;
    }
    return false;
  }
  if (clearArmed) {
    disarmClear();
    renderRoutePlanCard();
    restoreGloveFocus('clear');
    return true;
  }
  if (expanded) {
    expanded = false;
    renderRoutePlanCard();
    return true;
  }
  if (typeof globalThis.gCloseRoutePlanTool === 'function') globalThis.gCloseRoutePlanTool();
  closeRoutePlanCard();
  return true;
}
