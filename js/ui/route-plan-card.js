// ViaPeak — Tactical Hybrid Route Planner .vp-card Controller (inline Glance+Deep scrub, 2D g-glove D-pad, 2-step Clear)
import { coreState } from '../core/state.js';
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from './glove-spatial-nav.js';
import { bindRouteProfileScrub } from './route-plan-svg.js';
import { resolveNextRoutePlanMode } from '../math/route-profile-geom.js';
import {
  buildRoutePlanGlanceHtml,
  buildRoutePlanDeepHtml,
  updatePlanCardRzUi
} from './route-plan-views.js';

const STAGE_DEEP = 'route-plan:deep';

let expanded = false;
let clearArmed = false;
let clearTimer = null;
let rzSubBound = false;
let inRender = false;
let promotingToRz = false;
const rzApi = () => coreState.returnZoneApi;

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

function getCardEl() {
  const { info } = getEls();
  return info ? info.querySelector('.vp-card[data-vp-tool="route-plan"]') : null;
}

function restoreGloveFocus(targetAct) {
  if (!isGlove() || !expanded) return;
  const card = getCardEl();
  if (!card) return;
  restoreGloveSpatialFocus(card, 'data-vp-rp', targetAct || null, STAGE_DEEP);
}

function syncPlanRzDom(rzSummary) {
  const snap = getSnap();
  const hasRoute = Boolean(snap && snap.active && Array.isArray(snap.waypoints) && snap.waypoints.length >= 2);
  updatePlanCardRzUi(getCardEl(), hasRoute, rzSummary, () => { if (expanded) restoreGloveFocus('rz-toggle'); });
}

function ensureRzSub() {
  const api = rzApi();
  if (rzSubBound || !api || typeof api.subscribeOverlay !== 'function') return;
  rzSubBound = true;
  api.subscribeOverlay((sum) => { if (!inRender && !promotingToRz) syncPlanRzDom(sum); });
}

function handleAction(act) {
  const snap = getSnap();
  if (!snap || !snap.active) return;

  if (act === 'toggle') {
    if (snap.waypoints.length === 0) return;
    disarmClear();
    expanded = !expanded;
    if (expanded) resetGloveSpatialAnchor('');
    else resetGloveSpatialAnchor('');
    renderRoutePlanCard();
    if (expanded && isGlove()) restoreGloveFocus(null);
    return;
  }
  if (act === 'mode-toggle') {
    disarmClear();
    const nextMode = resolveNextRoutePlanMode(snap.mode);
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
      resetGloveSpatialAnchor('');
      if (rzApi()) rzApi().stopOverlayOnly('route-plan');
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
    resetGloveSpatialAnchor('');
    const api = rzApi();
    if (api && typeof api.isOverlayActive === 'function' && api.isOverlayActive() && typeof api.transferOverlaySource === 'function') {
      api.transferOverlaySource('route-plan', 'nav', snap);
    } else if (api) {
      api.stopOverlayOnly('route-plan');
    }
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
    return;
  }
  if (act === 'rz-toggle') {
    disarmClear();
    ensureRzSub();
    const api = rzApi();
    if (!api || snap.waypoints.length < 2) return;
    const cur = api.getOverlaySummary();
    if (cur && cur.active && cur.source === 'route-plan') api.stopOverlayOnly('route-plan');
    else api.setOverlayOnly(true, { source: 'route-plan', routeSnap: snap, baseName: 'Početak rute' });
    syncPlanRzDom(api.getOverlaySummary());
    restoreGloveFocus('rz-toggle');
    return;
  }
  if (act === 'rz-open') {
    disarmClear();
    const api = rzApi();
    if (!api) return;
    promotingToRz = true;
    try {
      if (typeof globalThis.gCloseRoutePlanTool === 'function') globalThis.gCloseRoutePlanTool();
      closeRoutePlanCard();
    } finally {
      promotingToRz = false;
    }
    api.promoteOverlayToCard();
  }
}

export function renderRoutePlanCard() {
  const snap = getSnap();
  if (!snap || !snap.active) { closeRoutePlanCard(); return; }
  const { ip, info } = getEls();
  if (!ip || !info) return;

  ensureRzSub();
  const api = rzApi();
  inRender = true;
  let rzSummary = null;
  try {
    if (api) {
      if (snap.waypoints.length >= 2) api.syncOverlayRoute('route-plan', snap);
      else api.stopOverlayOnly('route-plan');
      rzSummary = api.getOverlaySummary();
    }
  } finally {
    inRender = false;
  }

  if (snap.waypoints.length === 0 && expanded) {
    expanded = false;
    resetGloveSpatialAnchor('');
  }
  const glove = isGlove();
  const prevFocused = glove ? info.querySelector('.gFocus') : null;
  const prevAct = prevFocused ? prevFocused.getAttribute('data-vp-rp') : null;

  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', expanded);
  const profEl = typeof document !== 'undefined' ? document.getElementById('prof') : null;
  if (profEl) profEl.removeAttribute('style');

  info.innerHTML = expanded
    ? buildRoutePlanDeepHtml(snap, { glove, clearArmed, rzSummary })
    : buildRoutePlanGlanceHtml(snap, { glove, rzSummary });

  info.onclick = (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest('[data-rp-prof-box="1"], [data-rp-svg="1"]')) {
      ev.stopPropagation();
      return;
    }
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-rp]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-rp'));
  };
  info.oninput = null;
  ip.style.display = 'block';

  if (snap.waypoints.length >= 2 && snap.analysis && snap.analysis.hasDem) {
    const svgEl = info.querySelector('[data-rp-svg="1"]');
    const hdEl = info.querySelector('[data-rp-hd="1"]');
    const defText = hdEl ? (hdEl.getAttribute('data-rp-default') || hdEl.textContent || '') : '';
    bindRouteProfileScrub(svgEl, hdEl, defText, snap.analysis, snap.paceId, (ratio) => (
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
  resetGloveSpatialAnchor('');
  if (!promotingToRz && rzApi()) rzApi().stopOverlayOnly('route-plan');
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
      resetGloveSpatialAnchor('');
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
    resetGloveSpatialAnchor('');
    renderRoutePlanCard();
    return true;
  }
  if (typeof globalThis.gCloseRoutePlanTool === 'function') globalThis.gCloseRoutePlanTool();
  closeRoutePlanCard();
  return true;
}
