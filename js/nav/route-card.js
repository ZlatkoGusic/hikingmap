// ViaPeak — Ruta do Field Swiss .vp-card Renderer & Event Controller (Glance/Deep, 5-band SVG, 2D g-glove)
import { navState } from './state.js';
import { t, getLang } from '../core/i18n.js';
import { buildRouteProfileSvg, bindRouteProfileScrub } from '../ui/route-plan-svg.js';
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from '../ui/glove-spatial-nav.js';
import {
  RT_ICO, escHtml, formatRouteCompactDist, formatRouteElevDelta,
  formatRouteAltCompactMeta, formatRouteMetricsSummary,
  buildRouteToProfileAnalysis, buildModeSegmentHtml, buildRouteToRzSnap, formatCarUnpavedNotice
} from './route-card-format.js';

export {
  formatRouteCompactDist, formatRouteElevDelta, formatRouteAltCompactMeta,
  formatRouteMetricsSummary, buildRouteToProfileAnalysis, buildRouteToRzSnap, formatCarUnpavedNotice
};

const STAGE_ROUTE = 'route-to:route', STAGE_LOADING = 'route-to:loading', STAGE_GPS_WAIT = 'route-to:gps-wait';
const handlers = {
  onPickAlt: null, onSetProfile: null, onFollow: null, onVia: null, onSave: null, onGpx: null,
  onUndo: null, onToggleDeep: null, onScrub: null, onRetryGps: null, onDirectNav: null,
  onRzToggle: null, onRzOpen: null
};

export function setRouteCardHandlers(partial) { if (partial && typeof partial === 'object') Object.assign(handlers, partial); }
const isGloveMode = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));
const isTouchMode = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-touch') && !document.body.classList.contains('g-glove'));

const getCardHost = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  infoEl: typeof $ === 'function' ? $('info') : document.getElementById('info')
});

function openCardHost(ip, deep) {
  if (!ip) return;
  if (ip.hasAttribute('style')) ip.removeAttribute('style');
  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('open', 'vp-host');
  ip.setAttribute('data-vp-tool', 'route-to');
  ip.classList.toggle('vp-expanded', Boolean(deep));
  const profEl = typeof document !== 'undefined' ? document.getElementById('prof') : null;
  if (profEl && profEl.hasAttribute('style')) profEl.removeAttribute('style');
}

function isRouteRzOn(rzSummary, pf, darkInfo = null) {
  if (darkInfo && darkInfo.isDarkNow) return false;
  return Boolean(pf !== 'car' && rzSummary && rzSummary.active && rzSummary.source === 'route');
}

function buildRzPillHtml(rzSummary, pf, darkInfo = null) {
  if (!isRouteRzOn(rzSummary, pf, darkInfo)) return '';
  const st = escHtml(rzSummary.status || 'safe');
  return '<button type="button" class="vp-rz-strip-pill is-' + st + '" data-vp-act="rz-open" data-rt-focus="rz-open" aria-label="' + escHtml(t('nav.rzOpenAria')) + '">' + escHtml(rzSummary.pillText || t('nav.rzPillFallback')) + '</button>';
}

function buildRzToggleRowHtml(rzSummary, pf, darkInfo = null) {
  if (pf === 'car') return '';
  if (darkInfo && darkInfo.isDarkNow) {
    const lbl = darkInfo.dawnHm ? t('nav.rzNight', { time: darkInfo.dawnHm }) : t('nav.rzNightShort');
    return '<div class="vp-rz-toggle-row is-night" data-vp-rz-night="1"><span class="vp-rz-toggle-lbl">' + RT_ICO.returnZone + '<span>' + escHtml(t('nav.rzBtn')) + '</span></span><span class="vp-rz-toggle-state">' + escHtml(lbl) + '</span></div>';
  }
  const on = isRouteRzOn(rzSummary, pf, darkInfo);
  return '<button type="button" class="vp-rz-toggle-row' + (on ? ' is-on' : '') + '" data-vp-act="rz-toggle" data-rt-focus="rz-toggle" aria-pressed="' + (on ? 'true' : 'false') + '">' +
    '<span class="vp-rz-toggle-lbl">' + RT_ICO.returnZone + '<span>' + escHtml(t('nav.rzBtn')) + '</span></span>' +
    '<span class="vp-rz-toggle-state">' + (on ? 'ON' : 'OFF') + '</span></button>';
}

function buildRouteProfileHtml(model, pf, deep, glove) {
  if (pf === 'car') return '';
  const hasDem = Boolean(model.analysis && model.analysis.hasDem);
  if (deep) {
    if (hasDem) {
      return '<div class="vp-rt-prof-mini" data-rp-prof-mini="1">' +
        '<span class="vp-rt-prof-mini-lbl">' + escHtml(t('nav.profileTitle')) + '</span>' +
        '<span class="vp-rt-prof-mini-val"><span class="vp-rt-m-up">' + escHtml(formatRouteElevDelta(model.upM, false)) + '</span>' +
        '<span class="vp-rt-dot" aria-hidden="true">/</span>' +
        '<span class="vp-rt-m-dn">' + escHtml(formatRouteElevDelta(model.dnM, true)) + '</span></span></div>';
    }
    return '<div class="vp-rt-prof-mini is-muted">' + escHtml(model.demLoading ? t('nav.profileLoading') : t('nav.profileOffline')) + '</div>';
  }
  if (hasDem) {
    const profTitle = t('nav.profileTitle') + ' · ' + formatRouteElevDelta(model.upM, false) + ' / ' + formatRouteElevDelta(model.dnM, true);
    return '<div class="vp-rp-prof-box" data-rp-prof-box="1"><div class="vp-rp-prof-hd" data-rp-hd="1" data-rp-default="' + escHtml(profTitle) + '">' + escHtml(profTitle) + '</div>' +
      buildRouteProfileSvg(model.analysis, [], { compact: true, glove }) + '</div>';
  }
  return '<div class="vp-rp-prof-empty">' + escHtml(model.demLoading ? t('nav.profileLoading') : t('nav.profileOffline')) + '</div>';
}

export function updateRouteCardRzUi(rzSummary) {
  const { infoEl } = getCardHost();
  const card = infoEl ? infoEl.querySelector('.vp-card[data-vp-tool="route-to"]') : null;
  if (!card) return;
  const st = card.getAttribute('data-vp-state');
  const pf = card.getAttribute('data-rt-prof-active') || 'trail';
  const darkNow = card.getAttribute('data-rt-dark') === '1';
  if (st === 'loading' || st === 'gps-wait' || pf === 'car') return;
  const on = !darkNow && isRouteRzOn(rzSummary, pf);
  const hd = card.querySelector('.vp-rt-hd');
  if (hd) {
    const prevPill = hd.querySelector('button.vp-rz-strip-pill');
    if (on) {
      const nextStatus = 'vp-rz-strip-pill is-' + (rzSummary.status || 'safe');
      const nextText = rzSummary.pillText || t('nav.rzPillFallback');
      if (prevPill) {
        prevPill.className = prevPill.classList.contains('gFocus') ? nextStatus + ' gFocus' : nextStatus;
        prevPill.textContent = nextText;
      } else {
        hd.insertAdjacentHTML('beforeend', buildRzPillHtml(rzSummary, pf));
      }
    } else if (prevPill) {
      const hadFocus = prevPill.classList.contains('gFocus');
      prevPill.remove();
      if (hadFocus) syncGloveFocus(card, STAGE_ROUTE, 'rz-toggle', 'go');
    }
  }
  const tog = card.querySelector('button.vp-rz-toggle-row');
  if (tog) {
    tog.classList.toggle('is-on', on);
    tog.setAttribute('aria-pressed', on ? 'true' : 'false');
    const stEl = tog.querySelector('.vp-rz-toggle-state');
    if (stEl) stEl.textContent = on ? 'ON' : 'OFF';
  }
}

function bindCardEvents(infoEl, retryArgs) {
  infoEl.onclick = (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest('[data-rp-prof-box="1"], [data-rp-svg="1"]')) { ev.stopPropagation(); return; }
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-rt-act], [data-vp-act]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    const act = btn.getAttribute('data-rt-act') || btn.getAttribute('data-vp-act'), focusKey = btn.getAttribute('data-rt-focus') || '';
    if (act === 'alt' && handlers.onPickAlt) handlers.onPickAlt(Number(btn.getAttribute('data-rt-idx')), true, focusKey);
    else if (act === 'go' && handlers.onFollow) handlers.onFollow();
    else if (act === 'deep' && handlers.onToggleDeep) handlers.onToggleDeep(focusKey);
    else if (act === 'prof' && handlers.onSetProfile) handlers.onSetProfile(btn.getAttribute('data-rt-prof'), focusKey);
    else if (act === 'via' && handlers.onVia) handlers.onVia();
    else if (act === 'save' && handlers.onSave) handlers.onSave(focusKey);
    else if (act === 'gpx' && handlers.onGpx) handlers.onGpx(focusKey);
    else if (act === 'undo' && handlers.onUndo) handlers.onUndo();
    else if (act === 'retry' && handlers.onRetryGps) handlers.onRetryGps(retryArgs);
    else if (act === 'direct' && handlers.onDirectNav) handlers.onDirectNav(retryArgs);
    else if (act === 'rz-toggle' && handlers.onRzToggle) handlers.onRzToggle(focusKey);
    else if (act === 'rz-open' && handlers.onRzOpen) handlers.onRzOpen();
  };
  infoEl.oninput = null;
}

function syncGloveFocus(cardEl, stageKey, prevFocusKey, fallbackFocusKey) {
  if (!isGloveMode() || !cardEl) return;
  const hasPrev = Boolean(prevFocusKey && cardEl.querySelector('[data-rt-focus="' + prevFocusKey + '"]'));
  resetGloveSpatialAnchor(stageKey);
  restoreGloveSpatialFocus(cardEl, 'data-rt-focus', hasPrev ? prevFocusKey : (fallbackFocusKey || 'go'), stageKey);
}

function notifyUiSync() {
  if (typeof globalThis.gSyncTouchBar === 'function') globalThis.gSyncTouchBar();
  if (typeof globalThis.gUpdateCross === 'function') globalThis.gUpdateCross();
  if (typeof globalThis.gTickHud === 'function') globalThis.gTickHud();
}

export function renderRouteToCard(model) {
  const { ip, infoEl } = getCardHost();
  if (!ip || !infoEl || !model) return;
  const glove = isGloveMode(), deep = Boolean(model.deep), pf = model.pf || 'trail';
  const prevCard = infoEl.querySelector('[data-vp-tool="route-to"]');
  const prevState = prevCard ? prevCard.getAttribute('data-vp-state') : '';
  const fromTransient = prevState === 'loading' || prevState === 'gps-wait';
  const prevFocused = glove && !fromTransient ? infoEl.querySelector('.gFocus') : null;
  const prevKey = model.preserveFocusKey || (prevFocused ? prevFocused.getAttribute('data-rt-focus') : null);
  openCardHost(ip, deep);

  const lang = getLang();
  const badgeHtml = model.directFallback ? '<span class="vp-rt-badge">Offline</span>' : '';
  const metricsHtml = formatRouteMetricsSummary({ ...model, lang }).map((m, i) =>
    (i > 0 ? '<span class="vp-rt-dot" aria-hidden="true">·</span>' : '') + '<span class="' + m.cls + '">' + escHtml(m.text) + '</span>'
  ).join('');
  const alts = Array.isArray(model.alts) && model.alts.length >= 2 ? model.alts : null;
  const altsHtml = alts ? '<div class="vp-rt-alts" data-alts="' + Math.min(3, alts.length) + '">' +
    alts.slice(0, 3).map((al, i) => {
      const sel = i === model.selIdx, lbl = pf === 'trail' ? t('nav.altTrail', { i: i + 1 }) : t('nav.altOne', { i: i + 1 });
      return '<button type="button" class="vp-rt-alt' + (sel ? ' is-active' : '') + '" data-rt-act="alt" data-rt-idx="' + i + '" data-rt-focus="alt-' + i + '" aria-pressed="' + (sel ? 'true' : 'false') + '"><span class="vp-rt-alt-lbl">' + escHtml(lbl) + '</span><span class="vp-rt-alt-meta">' + escHtml(formatRouteAltCompactMeta(al, pf)) + '</span></button>';
    }).join('') + '</div>' : '';

  const darkInfo = model.darkInfo || null;
  const profHtml = buildRouteProfileHtml(model, pf, deep, glove);
  const deepHtml = deep ? '<div class="vp-rt-deep">' + buildModeSegmentHtml(pf, lang) + buildRzToggleRowHtml(model.rzSummary, pf, darkInfo) +
    '<div class="vp-rt-sec"><button type="button" class="vp-rt-btn" data-rt-act="via" data-rt-focus="via">' + escHtml(t('nav.viaAdd')) + '</button>' +
    '<button type="button" class="vp-rt-btn" data-rt-act="save" data-rt-focus="save">' + escHtml(t('nav.save')) + '</button>' +
    '<button type="button" class="vp-rt-btn" data-rt-act="gpx" data-rt-focus="gpx">' + escHtml(t('nav.exportGpx')) + '</button>' +
    '<button type="button" class="vp-rt-btn is-danger" data-rt-act="undo" data-rt-focus="undo">' + escHtml(t('nav.removePt', { lbl: model.lastPtLbl || 'B' })) + '</button></div></div>' : '';
  const unpavedMsg = pf === 'car' && !model.directFallback ? formatCarUnpavedNotice(model.unpavedM, model.unpavedHint, lang) : '';
  const unpavedHtml = unpavedMsg ? '<div class="vp-rt-status is-warn" data-rt-unpaved="1" role="status">' + escHtml(unpavedMsg) + '</div>' : '';
  const statusMsg = navState.routeStatusMsg || (model.directFallback ? t('nav.offlineDirectStatus') : '');
  const statusHtml = statusMsg ? '<div class="vp-rt-status' + (navState.routeStatusOk ? ' is-ok' : '') + '" id="rtFootMsg" role="status">' + escHtml(statusMsg) + '</div>' : '';

  const touch = isTouchMode();
  infoEl.innerHTML = '<div class="vp-card vp-rt-card' + (deep ? ' is-expanded' : '') + '" data-vp-tool="route-to" data-vp-state="' + (deep ? 'deep' : 'glance') + '" data-rt-prof-active="' + escHtml(pf) + '" data-rt-dark="' + (darkInfo && darkInfo.isDarkNow ? '1' : '0') + '">' +
    (touch ? '' : '<div class="vp-grab" data-rt-act="deep" aria-hidden="true"><span></span></div>') +
    '<div class="vp-head-row vp-rt-hd">' +
      '<button type="button" class="vp-head vp-rt-head" data-rt-act="deep" data-rt-focus="deep" aria-expanded="' + (deep ? 'true' : 'false') + '" aria-label="' + escHtml(deep ? t('nav.hideOptsAria') : t('nav.showOptsAria')) + '">' +
        '<span class="vp-rt-title-wrap"><span class="vp-rt-mode-ico">' + (RT_ICO[pf] || RT_ICO.trail) + '</span><span class="vp-rt-title">' + escHtml(model.title || t('nav.routeABDefault')) + '</span>' + badgeHtml + '</span>' +
        (touch ? '' : '<span class="vp-rt-head-chev" aria-hidden="true">' + (deep ? RT_ICO.chevUp : RT_ICO.chevDown) + '</span>') +
      '</button>' +
      buildRzPillHtml(model.rzSummary, pf, darkInfo) +
    '</div>' +
    '<div class="vp-rt-metrics">' + metricsHtml + '</div>' + altsHtml + unpavedHtml + profHtml +
    '<div class="vp-rt-cta"><button type="button" class="vp-rt-go" data-rt-act="go" data-rt-focus="go">' + RT_ICO.play + '<span>' + escHtml(t('nav.startBtn')) + '</span></button></div>' +
    deepHtml + statusHtml + '</div>';

  const cardEl = infoEl.querySelector('.vp-card[data-vp-tool="route-to"]');
  bindCardEvents(infoEl, null);
  if (!deep && pf !== 'car' && model.analysis && model.analysis.hasDem) {
    const svgEl = infoEl.querySelector('[data-rp-svg="1"]'), hdEl = infoEl.querySelector('[data-rp-hd="1"]');
    bindRouteProfileScrub(svgEl, hdEl, hdEl ? (hdEl.getAttribute('data-rp-default') || hdEl.textContent || '') : '', model.analysis, 'std', (r) => { if (handlers.onScrub) handlers.onScrub(r); });
  }
  syncGloveFocus(cardEl, STAGE_ROUTE, prevKey, 'go');
  notifyUiSync();
}

export function renderRouteLoadingCard(label, pf = navState.rtProfVal) {
  const { ip, infoEl } = getCardHost();
  if (!ip || !infoEl) return;
  const title = navState.routeDestName || t('nav.routeABDefault');
  openCardHost(ip, false);
  infoEl.innerHTML = '<div class="vp-card vp-rt-card vp-rt-loading" data-vp-tool="route-to" data-vp-state="loading">' +
    '<div class="vp-rt-hd"><div class="vp-rt-title-wrap"><span class="vp-rt-mode-ico">' + (RT_ICO[pf] || RT_ICO.trail) + '</span><span class="vp-rt-title">' + escHtml(title) + '</span></div></div>' +
    '<div class="vp-rt-load-sub">' + escHtml(label || t('nav.calcRoute')) + '</div>' +
    '<div class="vp-rt-load-bar" aria-hidden="true"><span></span></div></div>';
  bindCardEvents(infoEl, null);
  resetGloveSpatialAnchor(STAGE_LOADING);
  notifyUiSync();
}

export function renderRouteGpsWaitCard({ destLbl, pt, retryMarkId }) {
  const { ip, infoEl } = getCardHost();
  if (!ip || !infoEl) return;
  openCardHost(ip, false);
  infoEl.innerHTML = '<div class="vp-card vp-rt-card vp-rt-wait" data-vp-tool="route-to" data-vp-state="gps-wait">' +
    '<div class="vp-rt-hd"><div class="vp-rt-title-wrap"><span class="vp-rt-mode-ico">' + RT_ICO.trail + '</span><span class="vp-rt-title">' + escHtml(t('nav.routeToDest', { dest: destLbl || t('nav.mapPoint') })) + '</span></div></div>' +
    '<div class="vp-rt-wait-msg">' + escHtml(t('nav.gpsWaitHint')) + '</div>' +
    '<div class="vp-rt-wait-acts"><button type="button" class="vp-rt-go" data-rt-act="retry" data-rt-focus="retry">' + escHtml(t('nav.retry')) + '</button>' +
    '<button type="button" class="vp-rt-btn" data-rt-act="direct" data-rt-focus="direct">' + escHtml(t('nav.directLineBtn')) + '</button></div></div>';
  bindCardEvents(infoEl, { destLbl, pt, retryMarkId });
  syncGloveFocus(infoEl.querySelector('.vp-card[data-vp-tool="route-to"]'), STAGE_GPS_WAIT, null, 'retry');
  notifyUiSync();
}

export function clearRouteToCardDom() {
  const { ip, infoEl } = getCardHost();
  resetGloveSpatialAnchor('');
  if (infoEl && infoEl.querySelector('[data-vp-tool="route-to"]')) { infoEl.onclick = null; infoEl.oninput = null; infoEl.innerHTML = ''; }
  if (ip) { ip.classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel'); ip.removeAttribute('data-vp-tool'); if (ip.hasAttribute('style')) ip.removeAttribute('style'); }
  notifyUiSync();
}
