// ViaPeak — Active Navigation .vp-card Controller (Incremental Updates, Arrow Dirty-Check, Back Cascade & g-glove)
import { coreState, $ } from '../core/state.js';
import { uiState, gSheetHighlight } from './state.js';
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from './glove-spatial-nav.js';
import { buildActiveNavCardHtml, computeActiveNavMetrics } from './active-nav-view.js';

let expanded = false;
let confirmStop = false;
let lastSnap = null;
let profMeta = null;
let lastArrowDeg = null;

function getCardEl() {
  const infoEl = $('info');
  return infoEl ? infoEl.querySelector('.vp-card[data-vp-tool="active-nav"]') : null;
}

function applyArrowDeg(card, deg) {
  if (!card || !Number.isFinite(deg)) return;
  const rounded = Math.round(deg);
  if (lastArrowDeg !== null && Math.abs(rounded - lastArrowDeg) < 1) return;
  const g = card.querySelector('[data-anav-arrow-g="1"]');
  if (!g) return;
  g.setAttribute('transform', 'rotate(' + rounded + ' 12 12)');
  lastArrowDeg = rounded;
}

function updateProfileCursor(card, snap) {
  if (!card || !profMeta || !snap || !snap.route || !snap.route.hasElev) return;
  const line = card.querySelector('[data-anav-cur-x="1"]');
  const dot = card.querySelector('[data-anav-cur-pt="1"]');
  if (!line || !dot) return;

  const progM = snap.kin && Number.isFinite(snap.kin.progressM) ? snap.kin.progressM : 0;
  const frac = Math.max(0, Math.min(1, progM / profMeta.totalD));
  const cx = profMeta.padX + frac * profMeta.innerW;

  const rt = snap.route;
  let elev = null;
  if (snap.kin && snap.kin.snap && rt.elevations) {
    const idx = Math.max(0, Math.min(rt.elevations.length - 1, snap.kin.snap.segIdx));
    if (Number.isFinite(rt.elevations[idx])) elev = rt.elevations[idx];
  }
  if (elev === null && rt.elevations) {
    for (let i = 0; i < rt.elevations.length; i++) {
      if (Number.isFinite(rt.elevations[i])) { elev = rt.elevations[i]; break; }
    }
  }
  const cy = elev !== null
    ? profMeta.padY + profMeta.innerH - ((elev - profMeta.minE) / profMeta.spanE) * profMeta.innerH
    : profMeta.padY + profMeta.innerH * 0.5;

  const xStr = cx.toFixed(1);
  line.setAttribute('x1', xStr);
  line.setAttribute('x2', xStr);
  dot.setAttribute('cx', xStr);
  dot.setAttribute('cy', cy.toFixed(1));
}

function syncGloveFocus(card, preferredAct = '') {
  if (uiState.gTouchMode || !card) return;
  const stage = confirmStop ? 'confirm' : (expanded ? 'deep' : 'glance');
  if (stage === 'glance' && !card.classList.contains('is-offtrack') && !card.classList.contains('is-arrived')) {
    gSheetHighlight(0);
    return;
  }
  restoreGloveSpatialFocus(card, 'data-anav-act', preferredAct, 'active-nav-' + stage);
}

function onCardClick(ev) {
  const btn = ev.target && ev.target.closest ? ev.target.closest('[data-anav-act]') : null;
  if (!btn) return;
  ev.preventDefault();
  ev.stopPropagation();
  const act = btn.getAttribute('data-anav-act');
  const api = coreState.activeNavApi;
  if (!api) return;

  if (act === 'toggle') {
    expanded = !expanded;
    if (!expanded) confirmStop = false;
    if (lastSnap) renderActiveNavCard(lastSnap);
    return;
  }
  if (act === 'recenter') { api.recenter(); return; }
  if (act === 'orient') { api.toggleOrientation(); return; }
  if (act === 'reverse') { api.reverseDirection(); return; }
  if (act === 'mute') { api.toggleOffTrackMute(); return; }
  if (act === 'stop-ask') {
    confirmStop = true;
    if (lastSnap) renderActiveNavCard(lastSnap, 'stop-yes');
    return;
  }
  if (act === 'stop-no') {
    confirmStop = false;
    if (lastSnap) renderActiveNavCard(lastSnap);
    return;
  }
  if (act === 'stop-yes' || act === 'stop-now') {
    confirmStop = false;
    expanded = false;
    api.stop();
    if (typeof globalThis.gUpdateCross === 'function') globalThis.gUpdateCross();
    if (typeof globalThis.gTickHud === 'function') globalThis.gTickHud();
  }
}

export function renderActiveNavCard(snap, focusAct = '', opts = null) {
  if (!snap || !snap.active) { closeActiveNavCard(); return; }
  if (opts && opts.collapse) { expanded = false; confirmStop = false; }
  lastSnap = snap;
  lastArrowDeg = null;
  const ipEl = $('ip');
  const infoEl = $('info');
  if (!ipEl || !infoEl) return;

  const built = buildActiveNavCardHtml(snap, { expanded, confirmStop });
  profMeta = built.profMeta;
  infoEl.innerHTML = built.html;
  ipEl.classList.remove('route-dock');
  ipEl.classList.add('open', 'vp-host', 'is-anav-open');
  ipEl.classList.toggle('vp-expanded', expanded);
  if (ipEl.hasAttribute('style')) ipEl.removeAttribute('style');

  const card = getCardEl();
  if (card) {
    card.addEventListener('click', onCardClick);
    applyArrowDeg(card, snap.arrowDeg);
    updateProfileCursor(card, snap);
    syncGloveFocus(card, focusAct);
  }
  if (typeof globalThis.gSyncTouchBar === 'function') globalThis.gSyncTouchBar();
}

export function updateActiveNavCard(snap, arrowOnly = false) {
  if (!snap || !snap.active) { closeActiveNavCard(); return; }
  lastSnap = snap;
  const card = getCardEl();
  if (!card) { renderActiveNavCard(snap); return; }

  applyArrowDeg(card, snap.arrowDeg);
  if (arrowOnly) return;

  const m = computeActiveNavMetrics(snap);
  const setTxt = (sel, val) => { const el = card.querySelector(sel); if (el && el.textContent !== val) el.textContent = val; };
  setTxt('[data-anav-dist="1"]', m.distTxt);
  setTxt('[data-anav-asc="1"]', m.elevGlance);
  setTxt('[data-anav-eta="1"]', m.etaTxt);
  setTxt('[data-anav-k-vmg="1"]', m.vmgCell);
  setTxt('[data-anav-k-pace="1"]', m.paceCell);
  setTxt('[data-anav-k-elev="1"]', m.elevCell);
  setTxt('[data-anav-k-xte="1"]', m.xteCell);
  setTxt('[data-anav-k-sun="1"]', m.sunCell);

  const pill = card.querySelector('[data-anav-pill="1"]');
  if (pill) {
    if (pill.textContent !== m.pillText) pill.textContent = m.pillText;
    pill.className = 'vp-anav-pill is-' + m.pillTone;
  }
  const sunCell = card.querySelector('[data-anav-sun-cell="1"]');
  if (sunCell) sunCell.className = 'vp-cell vp-anav-sun-cell is-' + m.sunTone;

  card.classList.toggle('is-offtrack', m.offTrack);
  card.classList.toggle('is-arrived', m.arrived);
  const offBar = card.querySelector('[data-anav-off-bar="1"]');
  if (offBar) {
    offBar.hidden = !m.offTrack;
    setTxt('[data-anav-off-txt="1"]', m.offText);
    const muteBtn = offBar.querySelector('[data-anav-act="mute"]');
    if (muteBtn) {
      muteBtn.textContent = snap.offTrackMuted ? 'Utišano' : 'Utišaj';
      muteBtn.classList.toggle('is-muted', Boolean(snap.offTrackMuted));
    }
  }
  const arrBar = card.querySelector('[data-anav-arr-bar="1"]');
  if (arrBar) arrBar.hidden = !m.arrived;

  const fBtn = card.querySelector('[data-anav-follow-btn="1"]');
  if (fBtn) {
    fBtn.textContent = snap.followCam ? 'Prati' : 'Centriraj';
    fBtn.classList.toggle('is-on', Boolean(snap.followCam));
  }
  const oBtn = card.querySelector('[data-anav-orient-btn="1"]');
  if (oBtn) {
    oBtn.textContent = snap.mapRot ? 'Smjer' : 'Sjever';
    oBtn.classList.toggle('is-on', Boolean(snap.mapRot));
  }

  updateProfileCursor(card, snap);
}

export function closeActiveNavCard() {
  expanded = false;
  confirmStop = false;
  lastSnap = null;
  profMeta = null;
  lastArrowDeg = null;
  resetGloveSpatialAnchor();
  const card = getCardEl();
  if (!card) return;
  const ipEl = $('ip');
  const infoEl = $('info');
  if (infoEl) infoEl.innerHTML = '';
  if (ipEl) {
    ipEl.classList.remove('open', 'vp-host', 'vp-expanded', 'is-anav-open');
    if (ipEl.hasAttribute('style')) ipEl.removeAttribute('style');
  }
  if (typeof globalThis.gSyncTouchBar === 'function') globalThis.gSyncTouchBar();
}

export function handleActiveNavBack(fromMapTap = false) {
  const card = getCardEl();
  if (!card || !lastSnap || !lastSnap.active) return false;
  if (confirmStop) {
    confirmStop = false;
    renderActiveNavCard(lastSnap);
    return true;
  }
  if (expanded) {
    expanded = false;
    renderActiveNavCard(lastSnap);
    return true;
  }
  if (fromMapTap) return false;
  confirmStop = true;
  renderActiveNavCard(lastSnap, 'stop-yes');
  return true;
}
