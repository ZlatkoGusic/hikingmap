// ViaPeak — Zona povratka Card Controller (.vp-card Glance -> Deep Dive, 2D g-glove D-pad, 0 inline styles)
import { coreState } from '../core/state.js';
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from './glove-spatial-nav.js';
import { buildReturnZoneCardHtml } from './return-zone-view.js';
import { getLang } from '../core/i18n.js';

let expanded = false;

const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});

const getApi = () => (coreState && coreState.returnZoneApi ? coreState.returnZoneApi : null);

function isGloveActive() {
  return typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));
}

function getStageKey(snap) {
  if (!snap || !snap.active) return '';
  if (snap.pickingBase) return 'return-zone:pick';
  return expanded ? 'return-zone:deep' : 'return-zone:glance';
}

function restoreFocus(targetAct, snap) {
  if (!expanded || !isGloveActive()) return;
  const { info } = getEls();
  const card = info ? info.querySelector('.vp-card[data-vp-tool="return-zone"]') : null;
  if (!card) return;
  restoreGloveSpatialFocus(card, 'data-vp-rz', targetAct || null, getStageKey(snap));
}

function handleAction(act) {
  const api = getApi();
  if (!act || !api) return;
  const snap = api.getState();

  if (act === 'toggle') {
    if (!snap || !snap.active || snap.pickingBase) return;
    expanded = !expanded;
    resetGloveSpatialAnchor(getStageKey(snap));
    renderReturnZoneCard(snap);
    if (expanded) restoreFocus(null, snap);
    return;
  }
  if (act.indexOf('pace:') === 0) {
    api.setPace(act.slice(5));
    restoreFocus(act, api.getState());
    return;
  }
  if (act.indexOf('margin:') === 0) {
    api.setMargin(Number(act.slice(7)));
    restoreFocus(act, api.getState());
    return;
  }
  if (act === 'pick-base') {
    expanded = false;
    resetGloveSpatialAnchor('return-zone:pick');
    api.startPickBase();
    return;
  }
  if (act === 'toggle-sim') {
    api.toggleSim();
    restoreFocus(act, api.getState());
    return;
  }
  if (act === 'toggle-storm') {
    api.toggleStorm();
    restoreFocus(act, api.getState());
    return;
  }
  if (act === 'fit') {
    api.fit();
    restoreFocus(act, api.getState());
  }
}

export function renderReturnZoneCard(passedSnap = null) {
  const api = getApi();
  const snap = passedSnap || (api ? api.getState() : null);
  if (!snap || !snap.active || !snap.cardOpen) {
    closeReturnZoneCard();
    return;
  }
  if (snap.pickingBase) expanded = false;
  const { ip, info } = getEls();
  if (!ip || !info) return;

  const prevFocused = isGloveActive() && expanded ? info.querySelector('.gFocus') : null;
  const prevFocusAct = prevFocused ? prevFocused.getAttribute('data-vp-rz') : null;

  const hm = globalThis.HikeMath;
  const viewSnap = hm && typeof hm.buildReturnZonePresentation === 'function'
    ? { ...snap, presentation: hm.buildReturnZonePresentation(snap, getLang()) }
    : snap;
  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', Boolean(expanded && !snap.pickingBase));
  info.innerHTML = buildReturnZoneCardHtml(viewSnap, { expanded: Boolean(expanded && !snap.pickingBase) });
  info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-rz]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-rz'));
  };
  ip.style.display = 'block';
  if (expanded && !snap.pickingBase && isGloveActive()) {
    restoreFocus(prevFocusAct, snap);
  }
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function closeReturnZoneCard() {
  expanded = false;
  resetGloveSpatialAnchor();
  const { ip, info } = getEls();
  if (info && info.querySelector('[data-vp-tool="return-zone"]')) {
    info.onclick = null;
    info.innerHTML = '';
    if (ip) {
      ip.classList.remove('vp-host', 'vp-expanded');
      ip.style.display = 'none';
    }
    if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
    if (typeof gTickHud === 'function') gTickHud();
  }
}

export function handleReturnZoneBack() {
  const { ip, info } = getEls();
  if (!ip || !ip.classList.contains('vp-host') || !info || !info.querySelector('[data-vp-tool="return-zone"]')) {
    return false;
  }
  const api = getApi();
  if (api && api.isPickingBase()) {
    api.cancelPickBase();
    return true;
  }
  if (expanded) {
    expanded = false;
    resetGloveSpatialAnchor('return-zone:glance');
    renderReturnZoneCard();
    return true;
  }
  if (api) api.close();
  else closeReturnZoneCard();
  return true;
}
