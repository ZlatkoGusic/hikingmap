// ViaPeak — Ruta do Field Swiss .vp-card Renderer & Event Controller (Glance/Deep, 5-band SVG, 2D g-glove)
import { navState } from './state.js';
import { buildRouteProfileSvg, bindRouteProfileScrub } from '../ui/route-plan-svg.js';
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from '../ui/glove-spatial-nav.js';

const STAGE_ROUTE = 'route-to:route', STAGE_LOADING = 'route-to:loading', STAGE_GPS_WAIT = 'route-to:gps-wait';
const RT_ICO = {
  trail: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19l5-8 4 5 3-4 4 7H4z"/><path d="M9 11l3-6 4 7"/></svg>',
  foot: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="5" r="2"/><path d="M10 21l2-6-2-3 2-3 3 2 2 3M9 12l-2 4M14 15l2 6"/></svg>',
  car: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 14l2-5h10l2 5"/><rect x="4" y="14" width="16" height="5" rx="1.5"/><circle cx="7.5" cy="19" r="1.2"/><circle cx="16.5" cy="19" r="1.2"/></svg>',
  play: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l12 7-12 7V5z" fill="currentColor" stroke="none"/></svg>',
  returnZone: '<svg class="vp-rt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18"/><path d="M5 18 10 10.5 14 15 16.5 12 20 18"/><path d="M15.5 6.5a3 3 0 1 0-4.2 2.7"/><path d="M6.5 7.5H11a3 3 0 0 1 0 6H9.5"/><polyline points="8.5 5 6 7.5 8.5 10"/></svg>',
  chevDown: '<svg class="vp-rt-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  chevUp: '<svg class="vp-rt-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>'
};
const PROFILE_TABS = [{ id: 'trail', label: 'Staza' }, { id: 'foot', label: 'Pješke' }, { id: 'car', label: 'Auto' }];
const handlers = {
  onPickAlt: null, onSetProfile: null, onFollow: null, onVia: null, onSave: null, onGpx: null,
  onUndo: null, onToggleDeep: null, onScrub: null, onRetryGps: null, onDirectNav: null,
  onRzToggle: null, onRzOpen: null
};

export function setRouteCardHandlers(partial) { if (partial && typeof partial === 'object') Object.assign(handlers, partial); }
const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const isGloveMode = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));

export function formatRouteCompactDist(d) {
  const n = Number(d);
  if (!Number.isFinite(n) || n < 0) return '0 m';
  return n >= 1000 ? (n / 1000).toFixed(1) + ' km' : Math.round(n) + ' m';
}

export function formatRouteElevDelta(val, isDescent = false) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n) || n <= 0) return '0 m';
  return (isDescent ? '\u2212' : '+') + n + ' m';
}

export function formatRouteAltCompactMeta(al, pf) {
  const distStr = formatRouteCompactDist(al && al.d);
  if (pf === 'car') {
    const hm = globalThis.HikeMath;
    const dur = al && Number.isFinite(Number(al.ms)) && Number(al.ms) > 0 && hm && typeof hm.fmtDurationShort === 'function' ? hm.fmtDurationShort(Number(al.ms)) : '';
    return dur ? distStr + ' · ' + dur : distStr;
  }
  const up = al && al.up != null && Number.isFinite(Number(al.up)) ? Math.round(Number(al.up)) : 0;
  return up > 0 ? distStr + ' · +' + up + 'm' : distStr;
}

export function formatRouteMetricsSummary({ distM, durMs, upM, dnM, brgText, directDistM, pf }) {
  const hm = globalThis.HikeMath;
  const items = [{ cls: 'vp-rt-m vp-rt-m-dist', text: formatRouteCompactDist(distM) }];
  if (Number.isFinite(Number(durMs)) && Number(durMs) > 0 && hm && typeof hm.fmtDurationShort === 'function') {
    items.push({ cls: 'vp-rt-m', text: '~' + hm.fmtDurationShort(Number(durMs)) });
  }
  if (pf !== 'car' && upM != null && Number.isFinite(Number(upM))) {
    items.push({ cls: 'vp-rt-m vp-rt-m-up', text: formatRouteElevDelta(upM, false) });
    if (dnM != null && Number.isFinite(Number(dnM))) items.push({ cls: 'vp-rt-m vp-rt-m-dn', text: formatRouteElevDelta(dnM, true) });
  } else if (pf === 'car' && Number.isFinite(Number(directDistM)) && Number(directDistM) > 0) {
    items.push({ cls: 'vp-rt-m', text: 'Zračno ' + formatRouteCompactDist(directDistM) });
  }
  if (brgText) items.push({ cls: 'vp-rt-m vp-rt-m-brg', text: String(brgText) });
  return items;
}

export function buildRouteToProfileAnalysis(pts, totalDistM = null) {
  const hm = globalThis.HikeMath;
  if (!hm || typeof hm.sampleRoutePlanPoints !== 'function' || typeof hm.analyzePlannedRoute !== 'function') return null;
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const flat = [];
  let cumM = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) continue;
    const lat = Number(p.lat), lng = Number(p.lng);
    if (flat.length > 0) {
      const prev = flat[flat.length - 1];
      const stepM = typeof hm.haversineApproxM === 'function'
        ? Number(hm.haversineApproxM(prev.lat, prev.lng, lat, lng))
        : (typeof globalThis.dist === 'function' ? Number(globalThis.dist(prev, { lat, lng })) : 0);
      if (Number.isFinite(stepM) && stepM > 0) cumM += stepM;
    }
    const rawAlt = p.alt;
    const eleM = (rawAlt != null && rawAlt !== '' && Number.isFinite(Number(rawAlt))) ? Number(rawAlt) : null;
    flat.push({ lat, lng, eleM, distM: cumM, mode: 'trail' });
  }
  if (flat.length < 2) return null;
  if (cumM <= 0 && Number.isFinite(Number(totalDistM)) && Number(totalDistM) > 0) {
    for (let i = 0; i < flat.length; i++) flat[i].distM = (i / (flat.length - 1)) * Number(totalDistM);
  }
  const samples = hm.sampleRoutePlanPoints(flat, { minSamples: 48, maxSamples: 96 });
  if (!samples || samples.length < 2) return null;
  const analysis = hm.analyzePlannedRoute(samples, { paceId: 'std' });
  return analysis && analysis.hasDem && analysis.samples && analysis.samples.length >= 2 ? analysis : null;
}

function buildModeSegmentHtml(activePf) {
  return '<div class="vp-rt-seg-group" role="radiogroup" aria-label="Način kretanja">' +
    PROFILE_TABS.map(t => {
      const on = t.id === activePf;
      return '<button type="button" class="vp-rt-seg' + (on ? ' is-active' : '') + '" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" data-rt-act="prof" data-rt-prof="' + t.id + '" data-rt-focus="prof-' + t.id + '">' + t.label + '</button>';
    }).join('') + '</div>';
}

const getCardHost = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  infoEl: typeof $ === 'function' ? $('info') : document.getElementById('info')
});

function openCardHost(ip, deep) {
  if (!ip) return;
  if (ip.hasAttribute('style')) ip.removeAttribute('style');
  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('open', 'vp-host');
  ip.classList.toggle('vp-expanded', Boolean(deep));
  const profEl = typeof document !== 'undefined' ? document.getElementById('prof') : null;
  if (profEl && profEl.hasAttribute('style')) profEl.removeAttribute('style');
}

export function buildRouteToRzSnap(rSegs, rPts, pf) {
  if (pf === 'car' || !Array.isArray(rSegs) || !rSegs.length) return null;
  return { kind: 'route-to', prof: pf, rSegs, rPts };
}

function isRouteRzOn(rzSummary, pf) {
  return Boolean(pf !== 'car' && rzSummary && rzSummary.active && rzSummary.source === 'route');
}

function buildRzPillHtml(rzSummary, pf) {
  if (!isRouteRzOn(rzSummary, pf)) return '';
  const st = escHtml(rzSummary.status || 'safe');
  return '<button type="button" class="vp-rz-strip-pill is-' + st + '" data-vp-act="rz-open" data-rt-focus="rz-open" aria-label="Otvori Zonu povratka">' + escHtml(rzSummary.pillText || 'Zona povratka ›') + '</button>';
}

function buildRzToggleRowHtml(rzSummary, pf) {
  if (pf === 'car') return '';
  const on = isRouteRzOn(rzSummary, pf);
  return '<button type="button" class="vp-rz-toggle-row' + (on ? ' is-on' : '') + '" data-vp-act="rz-toggle" data-rt-focus="rz-toggle" aria-pressed="' + (on ? 'true' : 'false') + '">' +
    '<span class="vp-rz-toggle-lbl">' + RT_ICO.returnZone + '<span>Zona povratka</span></span>' +
    '<span class="vp-rz-toggle-state">' + (on ? 'ON' : 'OFF') + '</span></button>';
}

export function updateRouteCardRzUi(rzSummary) {
  const { infoEl } = getCardHost();
  const card = infoEl ? infoEl.querySelector('.vp-card[data-vp-tool="route-to"]') : null;
  if (!card) return;
  const st = card.getAttribute('data-vp-state');
  const pf = card.getAttribute('data-rt-prof-active') || 'trail';
  if (st === 'loading' || st === 'gps-wait' || pf === 'car') return;
  const on = isRouteRzOn(rzSummary, pf);
  const hd = card.querySelector('.vp-rt-hd');
  if (hd) {
    const prevPill = hd.querySelector('button.vp-rz-strip-pill');
    if (on) {
      const nextStatus = 'vp-rz-strip-pill is-' + (rzSummary.status || 'safe');
      const nextText = rzSummary.pillText || 'Zona povratka ›';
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

  const badgeHtml = model.directFallback ? '<span class="vp-rt-badge">Offline</span>' : '';
  const metricsHtml = formatRouteMetricsSummary(model).map((m, i) =>
    (i > 0 ? '<span class="vp-rt-dot" aria-hidden="true">·</span>' : '') + '<span class="' + m.cls + '">' + escHtml(m.text) + '</span>'
  ).join('');
  const alts = Array.isArray(model.alts) && model.alts.length >= 2 ? model.alts : null;
  const altsHtml = alts ? '<div class="vp-rt-alts" data-alts="' + Math.min(3, alts.length) + '">' +
    alts.slice(0, 3).map((al, i) => {
      const sel = i === model.selIdx, lbl = (pf === 'trail' ? 'Staza ' : 'Ruta ') + (i + 1);
      return '<button type="button" class="vp-rt-alt' + (sel ? ' is-active' : '') + '" data-rt-act="alt" data-rt-idx="' + i + '" data-rt-focus="alt-' + i + '" aria-pressed="' + (sel ? 'true' : 'false') + '"><span class="vp-rt-alt-lbl">' + lbl + '</span><span class="vp-rt-alt-meta">' + escHtml(formatRouteAltCompactMeta(al, pf)) + '</span></button>';
    }).join('') + '</div>' : '';

  let profHtml = '';
  if (pf !== 'car') {
    if (model.analysis && model.analysis.hasDem) {
      const profTitle = 'Profil visine · ' + formatRouteElevDelta(model.upM, false) + ' / ' + formatRouteElevDelta(model.dnM, true);
      profHtml = '<div class="vp-rp-prof-box" data-rp-prof-box="1"><div class="vp-rp-prof-hd" data-rp-hd="1" data-rp-default="' + escHtml(profTitle) + '">' + escHtml(profTitle) + '</div>' +
        buildRouteProfileSvg(model.analysis, [], { compact: !deep, glove }) + '</div>';
    } else {
      profHtml = '<div class="vp-rp-prof-empty">' + (model.demLoading ? 'Računam visinski profil…' : 'Visinski profil nije dostupan offline') + '</div>';
    }
  }
  const deepHtml = deep ? '<div class="vp-rt-deep">' + buildModeSegmentHtml(pf) + buildRzToggleRowHtml(model.rzSummary, pf) +
    '<div class="vp-rt-sec"><button type="button" class="vp-rt-btn" data-rt-act="via" data-rt-focus="via">+ Tačka</button>' +
    '<button type="button" class="vp-rt-btn" data-rt-act="save" data-rt-focus="save">Spremi</button>' +
    '<button type="button" class="vp-rt-btn" data-rt-act="gpx" data-rt-focus="gpx">GPX</button>' +
    '<button type="button" class="vp-rt-btn is-danger" data-rt-act="undo" data-rt-focus="undo">Ukloni ' + escHtml(model.lastPtLbl || 'B') + '</button></div></div>' : '';
  const statusMsg = navState.routeStatusMsg || (model.directFallback ? 'Offline · zračna linija' : '');
  const statusHtml = statusMsg ? '<div class="vp-rt-status' + (navState.routeStatusOk ? ' is-ok' : '') + '" id="rtFootMsg" role="status">' + escHtml(statusMsg) + '</div>' : '';

  infoEl.innerHTML = '<div class="vp-card vp-rt-card' + (deep ? ' is-expanded' : '') + '" data-vp-tool="route-to" data-vp-state="' + (deep ? 'deep' : 'glance') + '" data-rt-prof-active="' + escHtml(pf) + '">' +
    '<div class="vp-rt-hd"><div class="vp-rt-title-wrap"><span class="vp-rt-mode-ico">' + (RT_ICO[pf] || RT_ICO.trail) + '</span><span class="vp-rt-title">' + escHtml(model.title || 'Ruta A → B') + '</span>' + badgeHtml + '</div>' +
    buildRzPillHtml(model.rzSummary, pf) + '</div>' +
    '<div class="vp-rt-metrics">' + metricsHtml + '</div>' + altsHtml + profHtml +
    '<div class="vp-rt-cta"><button type="button" class="vp-rt-go" data-rt-act="go" data-rt-focus="go">' + RT_ICO.play + '<span>Prati</span></button>' +
    '<button type="button" id="rtDeepBtn" class="vp-rt-deep-btn" data-rt-act="deep" data-rt-focus="deep" aria-expanded="' + (deep ? 'true' : 'false') + '"><span>' + (deep ? 'Sakrij' : 'Opcije') + '</span>' + (deep ? RT_ICO.chevUp : RT_ICO.chevDown) + '</button></div>' +
    deepHtml + statusHtml + '</div>';

  const cardEl = infoEl.querySelector('.vp-card[data-vp-tool="route-to"]');
  bindCardEvents(infoEl, null);
  if (pf !== 'car' && model.analysis && model.analysis.hasDem) {
    const svgEl = infoEl.querySelector('[data-rp-svg="1"]'), hdEl = infoEl.querySelector('[data-rp-hd="1"]');
    bindRouteProfileScrub(svgEl, hdEl, hdEl ? (hdEl.getAttribute('data-rp-default') || hdEl.textContent || '') : '', model.analysis, 'std', (r) => { if (handlers.onScrub) handlers.onScrub(r); });
  }
  syncGloveFocus(cardEl, STAGE_ROUTE, prevKey, 'go');
  notifyUiSync();
}

export function renderRouteLoadingCard(label, pf = navState.rtProfVal) {
  const { ip, infoEl } = getCardHost();
  if (!ip || !infoEl) return;
  const title = navState.routeDestName || 'Ruta A → B';
  openCardHost(ip, false);
  infoEl.innerHTML = '<div class="vp-card vp-rt-card vp-rt-loading" data-vp-tool="route-to" data-vp-state="loading">' +
    '<div class="vp-rt-hd"><div class="vp-rt-title-wrap"><span class="vp-rt-mode-ico">' + (RT_ICO[pf] || RT_ICO.trail) + '</span><span class="vp-rt-title">' + escHtml(title) + '</span></div></div>' +
    '<div class="vp-rt-load-sub">' + escHtml(label || 'Tražim rute…') + '</div>' +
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
    '<div class="vp-rt-hd"><div class="vp-rt-title-wrap"><span class="vp-rt-mode-ico">' + RT_ICO.trail + '</span><span class="vp-rt-title">Ruta → ' + escHtml(destLbl || 'Tačka s karte') + '</span></div></div>' +
    '<div class="vp-rt-wait-msg">Čekam tvoju GPS lokaciju (ili pomjeri kartu na polazište pa pokušaj opet).</div>' +
    '<div class="vp-rt-wait-acts"><button type="button" class="vp-rt-go" data-rt-act="retry" data-rt-focus="retry">Pokušaj opet</button>' +
    '<button type="button" class="vp-rt-btn" data-rt-act="direct" data-rt-focus="direct">Pravac (zračno)</button></div></div>';
  bindCardEvents(infoEl, { destLbl, pt, retryMarkId });
  syncGloveFocus(infoEl.querySelector('.vp-card[data-vp-tool="route-to"]'), STAGE_GPS_WAIT, null, 'retry');
  notifyUiSync();
}

export function clearRouteToCardDom() {
  const { ip, infoEl } = getCardHost();
  resetGloveSpatialAnchor('');
  if (infoEl && infoEl.querySelector('[data-vp-tool="route-to"]')) { infoEl.onclick = null; infoEl.oninput = null; infoEl.innerHTML = ''; }
  if (ip) { ip.classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel'); if (ip.hasAttribute('style')) ip.removeAttribute('style'); }
  notifyUiSync();
}
