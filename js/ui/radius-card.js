// ViaPeak — Alat #4: Radius (.vp-card Glance -> Deep Dive, 2D g-glove D-pad, 0 inline styles)
// Delegates pure HTML rendering to radius-card-view.js and 2D spatial focus to glove-spatial-nav.js.
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from './glove-spatial-nav.js';
import { buildRadiusCardHtml } from './radius-card-view.js';
import { getLang } from '../core/i18n.js';

let expanded = false;
let copiedOn = false;
let copiedTimer = null;

const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});
const getSnap = () => (typeof globalThis.gGetRadiusSnapshot === 'function' ? globalThis.gGetRadiusSnapshot() : null);

function isGloveActive() {
  return typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));
}

function getStageKey(snap) {
  if (!snap || !snap.active) return '';
  if (snap.pickCenter) return 'radius:pick';
  return expanded ? 'radius:deep' : 'radius:glance';
}

function restoreRadiusGloveFocus(targetAct, snap) {
  if (!expanded || !isGloveActive()) return;
  const { info } = getEls();
  const card = info ? info.querySelector('.vp-card[data-vp-tool="radius"]') : null;
  if (!card) return;
  restoreGloveSpatialFocus(card, 'data-vp-rad', targetAct || null, getStageKey(snap));
}

function openPeakInPointInfo(snap) {
  const hp = snap && snap.terrain && snap.terrain.highestPoint;
  if (!hp || !Number.isFinite(hp.lat) || !Number.isFinite(hp.lng)) return;
  if (Math.abs(hp.lat) < 1e-6 && Math.abs(hp.lng) < 1e-6) return;
  const target = { lat: Number(hp.lat), lng: Number(hp.lng) };
  const prevCenter = snap && snap.center && Number.isFinite(Number(snap.center.lat)) && Number.isFinite(Number(snap.center.lng))
    ? { lat: Number(snap.center.lat), lng: Number(snap.center.lng) } : null;
  const peakName = typeof hp.name === 'string' ? hp.name.trim() : '';
  if (typeof globalThis.gCloseRadiusTool === 'function') globalThis.gCloseRadiusTool();
  else closeRadiusCard();
  if (typeof globalThis.locLock !== 'undefined') globalThis.locLock = false;
  if (typeof globalThis.setMode === 'function') globalThis.setMode('elev', true);
  if (typeof globalThis.map !== 'undefined' && globalThis.map && typeof L !== 'undefined') {
    const curZ = typeof globalThis.map.getZoom === 'function' ? Number(globalThis.map.getZoom()) : 14;
    const z = Number.isFinite(curZ) ? Math.max(curZ, 14) : 14;
    if (typeof globalThis.map.setView === 'function') globalThis.map.setView(L.latLng(target.lat, target.lng), z, { animate: true });
    const ll = L.latLng(target.lat, target.lng);
    if (prevCenter) ll.originPt = prevCenter;
    if (peakName) ll.peakName = peakName;
    if (typeof globalThis.elevAt === 'function') globalThis.elevAt(ll);
  }
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

function clearAndCloseRadius() {
  if (typeof globalThis.gCloseRadiusTool === 'function') globalThis.gCloseRadiusTool();
  else closeRadiusCard();
  if (typeof mode !== 'undefined' && mode === 'radius') {
    mode = null;
    if (typeof resetTools === 'function') resetTools();
  }
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

function handleAction(act) {
  if (!act) return;
  const snap = getSnap();
  if (act === 'toggle') {
    if (!snap || !snap.active || snap.pickCenter) return;
    expanded = !expanded;
    resetGloveSpatialAnchor(getStageKey(snap));
    renderRadiusCard();
    if (expanded) restoreRadiusGloveFocus(null, snap);
    return;
  }
  if (act === 'step-down' || act === 'step-up') {
    copiedOn = false;
    if (typeof globalThis.gStepRadiusTool === 'function') globalThis.gStepRadiusTool(act === 'step-up' ? 1 : -1);
    restoreRadiusGloveFocus(act, getSnap());
    return;
  }
  if (act.indexOf('preset:') === 0) {
    copiedOn = false;
    const m = Number(act.slice(7));
    if (Number.isFinite(m) && typeof globalThis.gSetRadiusToolMeters === 'function') {
      globalThis.gSetRadiusToolMeters(m, { fit: true });
    }
    restoreRadiusGloveFocus(act, getSnap());
    return;
  }
  if (act === 'peak-info') {
    openPeakInPointInfo(snap);
    return;
  }
  if (act === 'pick-center') {
    copiedOn = false;
    expanded = false;
    resetGloveSpatialAnchor('radius:pick');
    if (typeof globalThis.gStartRadiusPickCenter === 'function') globalThis.gStartRadiusPickCenter();
    if (typeof gUpdateCross === 'function') gUpdateCross();
    return;
  }
  if (act === 'gps') {
    copiedOn = false;
    if (typeof globalThis.gRecenterRadiusToGps === 'function') globalThis.gRecenterRadiusToGps();
    restoreRadiusGloveFocus(act, getSnap());
    return;
  }
  if (act === 'clear') {
    clearAndCloseRadius();
    return;
  }
  if (act === 'copy') {
    const hm = globalThis.HikeMath;
    const lang = getLang();
    const txt = snap && hm && typeof hm.formatRadiusSummaryCopyText === 'function'
      ? hm.formatRadiusSummaryCopyText(snap, lang)
      : (snap && hm && typeof hm.formatRadiusCopyText === 'function'
        ? hm.formatRadiusCopyText(snap.center, snap.metrics, snap.terrain, snap.markersInCount, lang) : '');
    if (!txt) return;
    const done = () => {
      copiedOn = true;
      clearTimeout(copiedTimer);
      renderRadiusCard();
      restoreRadiusGloveFocus('copy', getSnap());
      copiedTimer = setTimeout(() => {
        copiedOn = false;
        const curSnap = getSnap();
        if (curSnap && curSnap.active) {
          const { info } = getEls();
          const curF = info ? info.querySelector('.gFocus') : null;
          const prevA = curF ? curF.getAttribute('data-vp-rad') : null;
          renderRadiusCard();
          if (prevA) restoreRadiusGloveFocus(prevA, curSnap);
        }
      }, 1600);
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(txt).then(done).catch(done);
    } else done();
  }
}

export function renderRadiusCard() {
  const snap = getSnap();
  if (!snap || !snap.active) { closeRadiusCard(); return; }
  if (snap.pickCenter) expanded = false;
  const { ip, info } = getEls();
  if (!ip || !info) return;

  const prevFocused = isGloveActive() && expanded ? info.querySelector('.gFocus') : null;
  const prevFocusAct = prevFocused ? prevFocused.getAttribute('data-vp-rad') : null;

  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', Boolean(expanded && !snap.pickCenter));
  info.innerHTML = buildRadiusCardHtml(snap, { expanded: Boolean(expanded && !snap.pickCenter), copiedOn });
  info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-rad]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-rad'));
  };
  ip.style.display = 'block';
  if (expanded && !snap.pickCenter && isGloveActive()) {
    restoreRadiusGloveFocus(prevFocusAct, snap);
  }
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function closeRadiusCard() {
  expanded = false;
  copiedOn = false;
  clearTimeout(copiedTimer);
  resetGloveSpatialAnchor();
  const { ip, info } = getEls();
  if (info && info.querySelector('[data-vp-tool="radius"]')) {
    info.onclick = null;
    info.innerHTML = '';
    if (ip) { ip.classList.remove('vp-host', 'vp-expanded'); ip.style.display = 'none'; }
    if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
    if (typeof gTickHud === 'function') gTickHud();
  }
}

export function handleRadiusBack() {
  const { ip, info } = getEls();
  if (!ip || !ip.classList.contains('vp-host') || !info || !info.querySelector('[data-vp-tool="radius"]')) return false;
  const snap = getSnap();
  if (snap && snap.pickCenter) {
    if (typeof globalThis.gCancelRadiusPickCenter === 'function') globalThis.gCancelRadiusPickCenter();
    return true;
  }
  if (expanded) {
    expanded = false;
    resetGloveSpatialAnchor('radius:glance');
    renderRadiusCard();
    return true;
  }
  clearAndCloseRadius();
  return true;
}
