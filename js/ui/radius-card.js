// ViaPeak — Alat #4: Radius (.vp-card Glance -> Deep Dive, 0 inline styles, 0 'x' button)
// Geodesic range presets, offline DEM elevation envelope, local marker count, Alpine Day/Sat/Night + Glove safe.
import { uiState, gSheetItems, gSheetHighlight } from './state.js';

const PRESET_DEFS = [
  { m: 500, lbl: '500m' },
  { m: 1000, lbl: '1km' },
  { m: 2000, lbl: '2km' },
  { m: 5000, lbl: '5km' },
  { m: 10000, lbl: '10km' }
];

let expanded = false;
let copiedOn = false;
let copiedTimer = null;

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');
const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});
const getSnap = () => (typeof globalThis.gGetRadiusSnapshot === 'function' ? globalThis.gGetRadiusSnapshot() : null);

function fmtIntSpace(n) {
  if (!Number.isFinite(n)) return '—';
  const r = Math.round(n);
  return String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function fmtMarkerCount(n) {
  const c = Math.max(0, Math.round(Number(n) || 0));
  return c + ((c % 10 === 1 && c % 100 !== 11) ? ' marker' : ' markera');
}

function getDemBadge(snap) {
  if (!snap || snap.demStatus === 'loading') return { id: 'loading', cls: 'vp-b-wait', text: 'DEM…' };
  if (snap.demStatus === 'dem') return { id: 'dem', cls: 'vp-b-dem', text: snap.demZoom ? 'DEM Z' + snap.demZoom : 'DEM' };
  return { id: 'missing', cls: 'vp-b-miss', text: 'Bez DEM' };
}

function buildPresetStripHtml(snap) {
  const hm = globalThis.HikeMath;
  const minM = hm && hm.RADIUS_MIN_M ? hm.RADIUS_MIN_M : 50;
  const maxM = hm && hm.RADIUS_MAX_M ? hm.RADIUS_MAX_M : 50000;
  const atMin = snap.radiusM <= minM + 1e-6;
  const atMax = snap.radiusM >= maxM - 1e-6;

  let html = '<div class="vp-rad-strip" role="group" aria-label="Radijus">' +
    '<button type="button" class="vp-btn vp-rad-ctl vp-rad-step" data-vp-rad="step-down" aria-label="Smanji radijus"' + (atMin ? ' disabled' : '') + '>−</button>';
  for (let i = 0; i < PRESET_DEFS.length; i++) {
    const p = PRESET_DEFS[i];
    const isAct = Math.abs(snap.radiusM - p.m) < 1;
    html += '<button type="button" class="vp-btn vp-rad-ctl' + (isAct ? ' is-active' : '') + '" data-vp-rad="preset:' + p.m + '">' + p.lbl + '</button>';
  }
  html += '<button type="button" class="vp-btn vp-rad-ctl vp-rad-step" data-vp-rad="step-up" aria-label="Povećaj radijus"' + (atMax ? ' disabled' : '') + '>+</button></div>';
  return html;
}

function buildPeakStripHtml(snap, badge) {
  const hm = globalThis.HikeMath;
  if (snap.demStatus === 'loading') {
    return '<div class="vp-rad-peak-row is-muted"><span class="vp-rad-peak-txt">Učitavam lokalni offline DEM…</span><span class="vp-badge vp-b-wait">DEM…</span></div>';
  }
  if (!snap.terrain || !snap.terrain.highestPoint) {
    return '<div class="vp-rad-peak-row is-muted"><span class="vp-rad-peak-txt">Offline DEM nije preuzet za ovo područje</span><span class="vp-badge vp-b-miss">Bez DEM</span></div>';
  }
  const hp = snap.terrain.highestPoint;
  const elevTxt = fmtIntSpace(hp.elevM) + ' m';
  const distTxt = hm ? hm.formatMeasureDist(hp.distM) : (Math.round(hp.distM) + ' m');
  const mainTxt = hp.distM < 40
    ? ('▲ ' + elevTxt + ' · Centar')
    : ('▲ ' + elevTxt + ' · ' + hp.cardinal + ' · ' + distTxt);
  return '<div class="vp-rad-peak-row"><span class="vp-rad-peak-txt">' + escHtml(mainTxt) + '</span>' +
    '<span class="vp-badge ' + badge.cls + '">' + escHtml(badge.text) + '</span></div>';
}

function buildDeepHtml(snap, badge) {
  if (!expanded || snap.pickCenter || !snap.metrics) return '';
  const m = snap.metrics;
  const hasDem = Boolean(snap.terrain && snap.terrain.validCount > 0);
  const relVal = hasDem ? ('Δ ' + Math.round(snap.terrain.reliefSpanM) + ' m') : '—';
  const relSub = hasDem ? (Math.round(snap.terrain.minElevM) + '–' + Math.round(snap.terrain.maxElevM) + ' m') : 'Bez DEM';
  const hasCtr = Boolean(snap.terrain && Number.isFinite(snap.terrain.centerElevM));
  const ctrVal = hasCtr ? (Math.round(snap.terrain.centerElevM) + ' m') : '—';
  const ctrSub = hasCtr
    ? (Number.isFinite(snap.terrain.deltaToMaxM) && snap.terrain.deltaToMaxM >= 1
      ? ('▲ +' + Math.round(snap.terrain.deltaToMaxM) + ' m')
      : '▲ Najviši')
    : 'Bez DEM';
  const isGps = snap.originMode === 'gps';

  return '<div class="vp-body">' +
    buildPresetStripHtml(snap) +
    '<div class="vp-grid">' +
      '<div class="vp-cell"><span class="vp-k">Krug</span><strong class="vp-v">' + escHtml(m.areaText) + '</strong><span class="vp-m">O ' + escHtml(m.circumferenceText) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">Reljef</span><strong class="vp-v">' + escHtml(relVal) + '</strong><span class="vp-m">' + escHtml(relSub) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">Centar</span><strong class="vp-v">' + escHtml(ctrVal) + '</strong><span class="vp-m">' + escHtml(ctrSub) + '</span></div>' +
    '</div>' +
    buildPeakStripHtml(snap, badge) +
    '<div class="vp-acts vp-acts-4">' +
      '<button type="button" class="vp-btn vp-act" data-vp-rad="pick-center">' + ic('target') + '<span>Novi centar</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (isGps ? ' is-active' : '') + '" data-vp-rad="gps"' + (snap.hasGps ? '' : ' disabled') + '>' + ic('locate') + '<span>Na GPS</span></button>' +
      '<button type="button" class="vp-btn vp-act" data-vp-rad="fit">' + ic('maximize') + '<span>Uklopi</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (copiedOn ? ' is-ok' : '') + '" data-vp-rad="copy">' + ic(copiedOn ? 'check' : 'copy') + '<span>' + (copiedOn ? 'Kopirano ✓' : 'Kopiraj') + '</span></button>' +
    '</div></div>';
}

function buildCardHtml(snap) {
  const badge = getDemBadge(snap);
  const originLbl = snap.originMode === 'gps' ? 'GPS' : 'Ručni';

  if (snap.pickCenter) {
    return '<div class="vp-card" data-vp-tool="radius" data-vp-stage="pick-center" data-vp-origin="' + escHtml(snap.originMode) + '">' +
      '<div class="vp-head-row"><div class="vp-head-static">' +
        '<strong class="vp-hero vp-hero-sm">Odaberi novi centar</strong>' +
        '<span class="vp-badge vp-b-wait">Centar</span>' +
      '</div></div>' +
      '<div class="vp-sub"><span>Dodirni kartu ili OK za novi centar</span></div></div>';
  }

  const m = snap.metrics;
  const hero = m ? ('R ' + m.radiusText + ' · ' + m.areaText) : 'Radius';
  const sub = m
    ? (snap.markersInCount > 0
      ? ('Ø ' + m.diameterText + ' · O ' + m.circumferenceText + ' · ' + fmtMarkerCount(snap.markersInCount))
      : ('Ø ' + m.diameterText + ' · Obim ' + m.circumferenceText + ' · ' + originLbl))
    : '';

  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="radius" data-vp-stage="active" data-vp-origin="' + escHtml(snap.originMode) + '" data-vp-source="' + escHtml(badge.id) + '">' +
    '<div class="vp-grab" data-vp-rad="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row"><button type="button" class="vp-btn vp-head" data-vp-rad="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
      '<span class="vp-hero-row"><strong class="vp-hero vp-hero-rad">' + escHtml(hero) + '</strong>' +
      '<span class="vp-badge ' + badge.cls + '">' + escHtml(badge.text) + '</span></span></button></div>' +
    '<div class="vp-sub"><span>' + escHtml(sub) + '</span></div>' +
    buildDeepHtml(snap, badge) + '</div>';
}

function restoreGloveFocus(targetAct) {
  if (!expanded || typeof document === 'undefined' || !document.body || !document.body.classList.contains('g-glove')) return;
  const items = gSheetItems();
  if (!items.length) return;
  let idx = -1;
  if (targetAct) {
    for (let i = 0; i < items.length; i++) {
      if (items[i].getAttribute('data-vp-rad') === targetAct) { idx = i; break; }
    }
  }
  const nextIdx = idx >= 0 ? idx : 0;
  uiState.gSheetIdx = nextIdx;
  if (typeof gRouteKeepFocus !== 'undefined') gRouteKeepFocus = nextIdx;
  gSheetHighlight(0);
}

function handleAction(act) {
  if (!act) return;
  if (act === 'toggle') {
    const snap = getSnap();
    if (!snap || !snap.active || snap.pickCenter) return;
    expanded = !expanded;
    renderRadiusCard();
    if (expanded) { uiState.gSheetIdx = 0; gSheetHighlight(0); }
    return;
  }
  if (act === 'step-down' || act === 'step-up') {
    copiedOn = false;
    if (typeof globalThis.gStepRadiusTool === 'function') globalThis.gStepRadiusTool(act === 'step-up' ? 1 : -1);
    restoreGloveFocus(act);
    return;
  }
  if (act.indexOf('preset:') === 0) {
    copiedOn = false;
    const m = Number(act.slice(7));
    if (Number.isFinite(m) && typeof globalThis.gSetRadiusToolMeters === 'function') globalThis.gSetRadiusToolMeters(m);
    restoreGloveFocus(act);
    return;
  }
  if (act === 'pick-center') {
    copiedOn = false;
    expanded = false;
    if (typeof globalThis.gStartRadiusPickCenter === 'function') globalThis.gStartRadiusPickCenter();
    if (typeof gUpdateCross === 'function') gUpdateCross();
    return;
  }
  if (act === 'gps') {
    copiedOn = false;
    if (typeof globalThis.gRecenterRadiusToGps === 'function') globalThis.gRecenterRadiusToGps();
    restoreGloveFocus(act);
    return;
  }
  if (act === 'fit') {
    if (typeof globalThis.gFitRadiusBounds === 'function') globalThis.gFitRadiusBounds();
    restoreGloveFocus(act);
    return;
  }
  if (act === 'copy') {
    const snap = getSnap(), hm = globalThis.HikeMath;
    const txt = snap && hm && typeof hm.formatRadiusCopyText === 'function'
      ? hm.formatRadiusCopyText(snap.center, snap.metrics, snap.terrain, snap.markersInCount) : '';
    if (!txt) return;
    const done = () => {
      copiedOn = true;
      clearTimeout(copiedTimer);
      renderRadiusCard();
      restoreGloveFocus('copy');
      copiedTimer = setTimeout(() => {
        copiedOn = false;
        if (getSnap() && getSnap().active) renderRadiusCard();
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

  const isGlove = typeof document !== 'undefined' && document.body && document.body.classList.contains('g-glove');
  const prevFocused = isGlove && expanded ? info.querySelector('.gFocus') : null;
  const prevFocusAct = prevFocused ? prevFocused.getAttribute('data-vp-rad') : null;

  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', Boolean(expanded && !snap.pickCenter));
  info.innerHTML = buildCardHtml(snap);
  info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-rad]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-rad'));
  };
  ip.style.display = 'block';
  if (prevFocusAct) restoreGloveFocus(prevFocusAct);
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function closeRadiusCard() {
  expanded = false;
  copiedOn = false;
  clearTimeout(copiedTimer);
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
    renderRadiusCard();
    return true;
  }
  if (typeof globalThis.gCloseRadiusTool === 'function') globalThis.gCloseRadiusTool();
  else closeRadiusCard();
  if (typeof mode !== 'undefined' && mode === 'radius') {
    mode = null;
    if (typeof resetTools === 'function') resetTools();
  }
  return true;
}
