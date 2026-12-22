// ViaPeak — Tactical Hybrid Route Planner .vp-card Pure HTML View Builders (0 inline styles, 0 nested buttons, 0 close X)
import { buildRouteProfileSvg } from './route-plan-svg.js';
import { formatRoutePlanDist, formatRoutePlanDuration } from '../math/route-profile-geom.js';

const MINUS = '\u2212';

const PACE_META = {
  easy: { label: 'Lagano', aria: 'Tempo: Lagano (0.8×)' },
  std:  { label: 'Srednji', aria: 'Tempo: Srednji (1.0×)' },
  fast: { label: 'Brzo', aria: 'Tempo: Brzo (1.25×)' }
};

function escHtml(s) {
  if (typeof globalThis.esc === 'function') return globalThis.esc(s);
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function ico(name, cls = '') {
  return typeof globalThis.gIco === 'function' ? globalThis.gIco(name, cls) : '';
}

function fmtPointsCount(n) {
  if (n === 1) return '1 tačka';
  if (n >= 2 && n <= 4) return n + ' tačke';
  return n + ' tačaka';
}

function buildDiffBadge(diff) {
  if (!diff || !diff.level || !diff.label) return '';
  return '<span class="vp-rp-diff" data-rtdiff="' + diff.level + '">' + escHtml(diff.label) + '</span>';
}

function isPlanRzOn(rzSummary) {
  return Boolean(rzSummary && rzSummary.active && rzSummary.source === 'route-plan');
}

export function buildPlanRzHeaderPill(rzSummary) {
  if (!isPlanRzOn(rzSummary)) return '';
  const st = escHtml(rzSummary.status || 'safe');
  return '<button type="button" class="vp-rz-strip-pill is-' + st + '" data-vp-rp="rz-open" data-vp-act="rz-open" aria-label="Otvori Zonu povratka">' +
    escHtml(rzSummary.pillText || 'Zona povratka ›') +
  '</button>';
}

export function updatePlanCardRzUi(card, hasRoute, rzSummary, onLostPillFocus) {
  if (!card) return;
  const on = Boolean(hasRoute && isPlanRzOn(rzSummary));
  const row = card.querySelector('.vp-head-row');
  if (row) {
    const prevPill = row.querySelector('button.vp-rz-strip-pill');
    if (on) {
      const nextCls = 'vp-rz-strip-pill is-' + (rzSummary.status || 'safe');
      const nextText = rzSummary.pillText || 'Zona povratka ›';
      if (prevPill) {
        prevPill.className = prevPill.classList.contains('gFocus') ? nextCls + ' gFocus' : nextCls;
        prevPill.textContent = nextText;
      } else {
        row.insertAdjacentHTML('beforeend', buildPlanRzHeaderPill(rzSummary));
      }
    } else if (prevPill) {
      const hadFocus = prevPill.classList.contains('gFocus');
      prevPill.remove();
      if (hadFocus && typeof onLostPillFocus === 'function') onLostPillFocus();
    }
  }
  const btn = card.querySelector('button.vp-rp-rz-btn');
  if (btn) {
    btn.classList.toggle('is-rz-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

function buildStatusNotice(snap) {
  if (snap.routing) return 'Tražim stazu…';
  if (snap.loopSameWay) return 'Nema druge staze · povratak istim putem';
  if (snap.mode === 'offtrail') return '';
  if (snap.fallbackReason === 'offline') return 'Offline · prava linija';
  if (snap.fallbackReason === 'busy') return 'Ruter zauzet · prava linija';
  if (snap.fallbackReason === 'no_route') return 'Nema staze · prava linija';
  if (snap.offlineFallback) return snap.isOffline ? 'Offline · prava linija' : 'Nema staze · prava linija';
  return '';
}

function buildModeSummary(snap) {
  const a = snap.analysis;
  const notice = buildStatusNotice(snap);
  if (notice) return notice;
  if (snap.mode === 'offtrail') return 'Prava linija';
  if (a && a.trailPct > 0 && a.offtrailPct > 0) return 'Hibrid ' + a.trailPct + '% staza';
  return 'Po stazi';
}

function buildHeaderSubLine(snap) {
  const a = snap.analysis;
  const count = snap.waypoints.length;
  const parts = [];
  if (a && a.hasDem && a.gainM != null && a.lossM != null) {
    parts.push('+' + a.gainM + ' m');
    parts.push(MINUS + a.lossM + ' m');
  }
  parts.push(fmtPointsCount(count));
  const notice = buildStatusNotice(snap);
  if (notice) parts.push(notice);
  else if (!a || !a.hasDem) parts.push(buildModeSummary(snap));
  return parts.join(' · ');
}

function buildProfileDefaultHeader(snap, compact) {
  const a = snap.analysis;
  if (!a || !a.hasDem) return 'Profil visine';
  const parts = [];
  if (a.minEleM != null && a.maxEleM != null) {
    parts.push(a.minEleM + '–' + a.maxEleM + ' m');
  }
  if (!compact && a.crux && Number.isFinite(a.crux.deg)) {
    parts.push('Max ' + a.crux.deg + '°');
  }
  if (!compact) {
    const mkCount = Array.isArray(snap.projectedMarkers) ? snap.projectedMarkers.length : 0;
    if (mkCount > 0) parts.push(mkCount + (mkCount === 1 ? ' marker' : ' markera'));
    else parts.push(buildModeSummary(snap));
  } else {
    parts.push('Povuci za visinu');
  }
  return parts.join(' · ');
}

export function buildRoutePlanMetaHtml(snap) {
  const a = snap.analysis;
  const parts = [];
  if (a && a.hasDem && a.minEleM != null && a.maxEleM != null) {
    parts.push('<span>' + a.minEleM + '–' + a.maxEleM + ' m</span>');
  }
  if (a && a.crux) parts.push('<span>Max nagib ' + a.crux.deg + '°</span>');
  const mkCount = Array.isArray(snap.projectedMarkers) ? snap.projectedMarkers.length : 0;
  if (mkCount > 0) parts.push('<span>' + mkCount + (mkCount === 1 ? ' marker' : ' markera') + '</span>');
  if (!parts.length) parts.push('<span>' + escHtml(buildModeSummary(snap)) + '</span>');
  return parts.join('<span class="vp-rp-sep">·</span>');
}

function buildHeroBlock(snap) {
  const a = snap.analysis;
  const count = snap.waypoints.length;
  if (count === 0) {
    return '<span class="vp-hero-row">' +
      '<strong class="vp-hero vp-hero-sm">Planiraj rutu</strong>' +
      '<span class="vp-badge vp-b-miss">' + escHtml(buildModeSummary(snap)) + '</span>' +
    '</span>';
  }
  if (count === 1) {
    return '<span class="vp-hero-row">' +
      '<strong class="vp-hero vp-hero-sm">Tačka A postavljena</strong>' +
      '<span class="vp-badge vp-b-miss">' + escHtml(buildModeSummary(snap)) + '</span>' +
    '</span>';
  }
  const distM = a ? a.totalDistM : snap.segments.reduce((s, g) => s + (g.distM || 0), 0);
  const durTxt = a && a.etaMs > 0 ? formatRoutePlanDuration(a.etaMs) : '';
  const chunks = ['<strong class="vp-hero">' + escHtml(formatRoutePlanDist(distM)) + '</strong>'];
  if (durTxt) {
    chunks.push('<span class="vp-rp-dur">' + escHtml(durTxt) + '</span>');
  }
  if (a && a.difficulty) {
    chunks.push(buildDiffBadge(a.difficulty));
  }
  return '<span class="vp-rp-head-stack">' +
    '<span class="vp-hero-row">' + chunks.join('') + '</span>' +
    '<span class="vp-rp-head-sub">' + escHtml(buildHeaderSubLine(snap)) + '</span>' +
  '</span>';
}

function buildInlineProfileBlock(snap, opts) {
  const compact = Boolean(opts.compact);
  const glove = Boolean(opts.glove);
  const hasDem = Boolean(snap.analysis && snap.analysis.hasDem);
  const boxCls = compact ? 'vp-rp-prof-glance' : 'vp-rp-prof-deep';

  if (hasDem) {
    const svgHtml = buildRouteProfileSvg(snap.analysis, snap.projectedMarkers, { compact, glove });
    if (svgHtml) {
      const defHd = buildProfileDefaultHeader(snap, compact);
      return '<div class="vp-rp-prof-box ' + boxCls + '" data-rp-prof-box="1">' +
        '<div class="vp-rp-prof-hd" data-rp-hd="1" data-rp-default="' + escHtml(defHd) + '">' + escHtml(defHd) + '</div>' +
        svgHtml +
      '</div>';
    }
  }
  return '<div class="vp-rp-prof-empty ' + boxCls + '" data-rp-readout="1">' +
    '<span>Profil čeka offline DEM</span>' +
    '<span class="vp-rp-empty-sub">' + escHtml(buildModeSummary(snap)) + '</span>' +
  '</div>';
}

export function buildRoutePlanGlanceHtml(snap, opts = {}) {
  const glove = Boolean(opts.glove);
  const count = snap.waypoints.length;
  const hero = buildHeroBlock(snap);

  if (count === 0) {
    const hint = glove ? 'Pomjeri nišan · OK postavlja tačku A' : 'Dodirni kartu za tačku A';
    return '<div class="vp-card vp-rp-standby" data-vp-tool="route-plan">' +
      '<div class="vp-head-row"><div class="vp-head-static">' + hero + '</div></div>' +
      '<div class="vp-sub"><span>' + hint + '</span></div>' +
    '</div>';
  }

  if (count === 1) {
    const subTxt = fmtPointsCount(1) + ' · ' + (glove ? 'OK dodaje tačku B' : 'Dodaj tačku B');
    return '<div class="vp-card vp-rp-onept" data-vp-tool="route-plan">' +
      '<div class="vp-grab" data-vp-rp="toggle" aria-hidden="true"><span></span></div>' +
      '<div class="vp-head-row">' +
        '<button type="button" class="vp-btn vp-head" data-vp-rp="toggle" aria-expanded="false">' +
          hero +
        '</button>' +
      '</div>' +
      '<div class="vp-sub"><span>' + escHtml(subTxt) + '</span></div>' +
    '</div>';
  }

  const profHtml = buildInlineProfileBlock(snap, { compact: true, glove });
  const rzPill = buildPlanRzHeaderPill(opts.rzSummary);
  return '<div class="vp-card vp-rp-glance" data-vp-tool="route-plan">' +
    '<div class="vp-grab" data-vp-rp="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head" data-vp-rp="toggle" aria-expanded="false">' +
        hero +
      '</button>' +
      rzPill +
    '</div>' +
    profHtml +
  '</div>';
}

export function buildRoutePlanDeepHtml(snap, opts = {}) {
  const glove = Boolean(opts.glove);
  const clearArmed = Boolean(opts.clearArmed);
  const count = snap.waypoints.length;
  const hasRoute = count >= 2;
  const isTrail = snap.mode !== 'offtrail';
  const pace = PACE_META[snap.paceId] || PACE_META.std;
  const hero = buildHeroBlock(snap);
  const saveLbl = snap.savedState === 'saved' ? 'Sačuvano ✓' : 'Sačuvaj';
  const clearLbl = clearArmed ? 'Potvrdi?' : 'Očisti';
  const modeLbl = isTrail ? 'Po stazi' : 'Prava linija';
  const modeAria = isTrail
    ? 'Način crtanja: Po stazi (promijeni na Prava linija)'
    : 'Način crtanja: Prava linija (promijeni na Po stazi)';
  const rzOn = hasRoute && isPlanRzOn(opts.rzSummary);
  const rzPill = hasRoute ? buildPlanRzHeaderPill(opts.rzSummary) : '';

  const profSection = hasRoute
    ? buildInlineProfileBlock(snap, { compact: false, glove })
    : '<div class="vp-rp-prof-empty" data-rp-readout="1"><span>Dodaj tačku B za profil visine</span></div>';

  return '<div class="vp-card is-expanded vp-rp-deep" data-vp-tool="route-plan">' +
    '<div class="vp-grab" data-vp-rp="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head" data-vp-rp="toggle" aria-expanded="true">' +
        hero +
      '</button>' +
      rzPill +
    '</div>' +
    '<div class="vp-body">' +
      '<div class="vp-rp-top-ctl">' +
        '<button type="button" class="vp-btn vp-rp-seg' + (!isTrail ? ' is-active' : '') + '" data-vp-rp="mode-toggle" aria-label="' + escHtml(modeAria) + '">' +
          ico(isTrail ? 'route' : 'ruler', 'sm') + '<span>' + modeLbl + '</span>' +
        '</button>' +
        '<button type="button" class="vp-btn vp-rp-pace" data-vp-rp="pace" aria-label="' + escHtml(pace.aria) + '" title="' + escHtml(pace.aria) + '">' +
          ico('footprints', 'sm') + '<span>Tempo: ' + escHtml(pace.label) + '</span>' +
        '</button>' +
      '</div>' +
      profSection +
      '<div class="vp-rp-tools">' +
        '<button type="button" class="vp-btn vp-rp-tool" data-vp-rp="undo"' + (count === 0 ? ' disabled' : '') + '>' + ico('undo', 'sm') + '<span>Undo</span></button>' +
        '<button type="button" class="vp-btn vp-rp-tool" data-vp-rp="reverse"' + (!hasRoute ? ' disabled' : '') + '>' + ico('swap', 'sm') + '<span>Obrni</span></button>' +
        '<button type="button" class="vp-btn vp-rp-tool" data-vp-rp="return"' + (!hasRoute ? ' disabled' : '') + '>' + ico('refresh', 'sm') + '<span>Krug</span></button>' +
        '<button type="button" class="vp-btn vp-rp-tool' + (clearArmed ? ' is-danger' : '') + '" data-vp-rp="clear"' + (count === 0 ? ' disabled' : '') + '>' + ico('trash', 'sm') + '<span>' + clearLbl + '</span></button>' +
      '</div>' +
      '<div class="vp-acts vp-acts-4">' +
        '<button type="button" class="vp-btn vp-act is-primary" data-vp-rp="nav"' + (!hasRoute ? ' disabled' : '') + '>' + ico('play') + '<span>Kreni</span></button>' +
        '<button type="button" class="vp-btn vp-act' + (snap.savedState === 'saved' ? ' is-ok' : '') + '" data-vp-rp="save"' + (!hasRoute ? ' disabled' : '') + '>' + ico('save') + '<span>' + saveLbl + '</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-rp="gpx"' + (!hasRoute ? ' disabled' : '') + '>' + ico('download') + '<span>GPX</span></button>' +
        '<button type="button" class="vp-btn vp-act vp-rp-rz-btn' + (rzOn ? ' is-rz-on' : '') + '" data-vp-rp="rz-toggle" data-vp-act="rz-toggle" aria-pressed="' + (rzOn ? 'true' : 'false') + '"' + (!hasRoute ? ' disabled' : '') + '>' + ico('returnZone') + '<span>Zona</span></button>' +
      '</div>' +
    '</div>' +
  '</div>';
}
