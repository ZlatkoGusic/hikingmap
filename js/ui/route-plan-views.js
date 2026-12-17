// ViaPeak — Tactical Hybrid Route Planner .vp-card Pure HTML View Builders (0 inline styles, 0 nested buttons, 0 close X)
import { buildRouteProfileSvg } from './route-plan-svg.js';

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

function fmtDist(m) {
  const v = Math.max(0, Number(m) || 0);
  return v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + ' km' : Math.round(v) + ' m';
}

function fmtCompactTime(ms) {
  const mins = Math.max(1, Math.round((Number(ms) || 0) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? h + 'h ' + String(m).padStart(2, '0') + 'm' : m + ' min';
}

function buildDiffBadge(diff) {
  if (!diff || !diff.level || !diff.label) return '';
  return '<span class="vp-rp-diff" data-rtdiff="' + diff.level + '">' + escHtml(diff.label) + '</span>';
}

function buildStatusNotice(snap) {
  if (snap.routing) return 'Tražim stazu…';
  if (snap.loopSameWay) return 'Nema druge staze · povratak istim putem';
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

export function buildRoutePlanMetaHtml(snap) {
  const a = snap.analysis;
  const parts = [];
  if (a && a.hasDem && a.lossM != null) parts.push('<span>▼ −' + a.lossM + ' m</span>');
  if (a && a.crux) parts.push('<span>Max nagib ' + a.crux.deg + '°</span>');
  const mkCount = Array.isArray(snap.projectedMarkers) ? snap.projectedMarkers.length : 0;
  if (mkCount > 0) parts.push('<span>' + mkCount + (mkCount === 1 ? ' marker' : ' markera') + '</span>');
  if (!parts.length) parts.push('<span>' + escHtml(buildModeSummary(snap)) + '</span>');
  return parts.join('<span class="vp-rp-sep">·</span>');
}

function buildHeroLine(snap) {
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
  const chunks = ['<strong class="vp-hero">' + fmtDist(distM) + '</strong>'];
  if (a && a.hasDem && a.gainM != null) {
    chunks.push('<span class="vp-pill vp-rp-pill">▲ +' + a.gainM + ' m</span>');
  }
  if (a && a.etaMs > 0) {
    chunks.push('<span class="vp-pill vp-rp-pill">' + fmtCompactTime(a.etaMs) + '</span>');
  }
  if (a && a.difficulty) {
    chunks.push(buildDiffBadge(a.difficulty));
  }
  return '<span class="vp-hero-row">' + chunks.join('') + '</span>';
}

export function buildRoutePlanGlanceHtml(snap, opts = {}) {
  const glove = Boolean(opts.glove);
  const count = snap.waypoints.length;
  const hero = buildHeroLine(snap);

  if (count === 0) {
    const hint = glove ? 'Pomjeri nišan · OK postavlja tačku A' : 'Dodirni kartu za tačku A';
    return '<div class="vp-card" data-vp-tool="route-plan">' +
      '<div class="vp-head-row"><div class="vp-head-static">' + hero + '</div></div>' +
      '<div class="vp-sub"><span>' + hint + '</span></div>' +
    '</div>';
  }

  const subParts = [
    count + (count === 1 ? ' tačka' : (count < 5 ? ' tačke' : ' tačaka')),
    buildModeSummary(snap)
  ];
  if (count === 1) subParts.push(glove ? 'OK dodaje B' : 'Dodaj tačku B');

  return '<div class="vp-card" data-vp-tool="route-plan">' +
    '<div class="vp-grab" data-vp-rp="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head" data-vp-rp="toggle" aria-expanded="false">' +
        hero +
      '</button>' +
    '</div>' +
    '<div class="vp-sub"><span>' + escHtml(subParts.join(' · ')) + '</span></div>' +
  '</div>';
}

export function buildRoutePlanDeepHtml(snap, opts = {}) {
  const glove = Boolean(opts.glove);
  const clearArmed = Boolean(opts.clearArmed);
  const count = snap.waypoints.length;
  const hasRoute = count >= 2;
  const hasDem = Boolean(snap.analysis && snap.analysis.hasDem);
  const isTrail = snap.mode !== 'offtrail';
  const pace = PACE_META[snap.paceId] || PACE_META.std;
  const hero = buildHeroLine(snap);
  const metaHtml = buildRoutePlanMetaHtml(snap);
  const notice = buildStatusNotice(snap);
  const svgHtml = hasRoute && hasDem ? buildRouteProfileSvg(snap.analysis, snap.projectedMarkers, { glove }) : '';
  const saveLbl = snap.savedState === 'saved' ? 'Sačuvano ✓' : 'Sačuvaj';
  const clearLbl = clearArmed ? 'Potvrdi?' : 'Očisti';
  const modeLbl = isTrail ? 'Po stazi' : 'Prava linija';
  const modeAria = isTrail ? 'Način crtanja: Po stazi (promijeni na Prava linija)' : 'Način crtanja: Prava linija (promijeni na Po stazi)';

  let profSection;
  if (!hasRoute) {
    profSection = '<div class="vp-rp-meta"><span>Dodaj još jednu tačku za profil visine</span></div>';
  } else if (hasDem && svgHtml) {
    profSection = '<div class="vp-rp-prof-box">' +
      '<div class="vp-rp-prof-hd" data-rp-hd="1">PROFIL VISINE</div>' +
      svgHtml +
      '<div class="vp-rp-meta" data-rp-readout="1">' + metaHtml + '</div>' +
    '</div>';
  } else {
    const noDemTxt = 'Bez offline DEM-a · profil nedostupan';
    profSection = '<div class="vp-rp-prof-empty" data-rp-readout="1"><span>' + noDemTxt + '</span>' +
      '<span class="vp-rp-empty-sub">' + escHtml(buildModeSummary(snap)) + '</span></div>';
  }

  const noticeHtml = notice && (!hasRoute || hasDem)
    ? '<div class="vp-rp-status" data-rp-status="1">' + escHtml(notice) + '</div>'
    : '';

  return '<div class="vp-card is-expanded" data-vp-tool="route-plan">' +
    '<div class="vp-grab" data-vp-rp="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head" data-vp-rp="toggle" aria-expanded="true">' +
        hero +
      '</button>' +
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
      noticeHtml +
      profSection +
      '<div class="vp-rp-tools">' +
        '<button type="button" class="vp-btn vp-rp-tool" data-vp-rp="undo"' + (count === 0 ? ' disabled' : '') + '>' + ico('undo', 'sm') + '<span>Undo</span></button>' +
        '<button type="button" class="vp-btn vp-rp-tool" data-vp-rp="reverse"' + (!hasRoute ? ' disabled' : '') + '>' + ico('swap', 'sm') + '<span>Obrni</span></button>' +
        '<button type="button" class="vp-btn vp-rp-tool" data-vp-rp="return"' + (!hasRoute ? ' disabled' : '') + '>' + ico('refresh', 'sm') + '<span>Krug</span></button>' +
        '<button type="button" class="vp-btn vp-rp-tool' + (clearArmed ? ' is-danger' : '') + '" data-vp-rp="clear"' + (count === 0 ? ' disabled' : '') + '>' + ico('trash', 'sm') + '<span>' + clearLbl + '</span></button>' +
      '</div>' +
      '<div class="vp-acts vp-acts-3">' +
        '<button type="button" class="vp-btn vp-act is-primary" data-vp-rp="nav"' + (!hasRoute ? ' disabled' : '') + '>' + ico('play') + '<span>Kreni</span></button>' +
        '<button type="button" class="vp-btn vp-act' + (snap.savedState === 'saved' ? ' is-ok' : '') + '" data-vp-rp="save"' + (!hasRoute ? ' disabled' : '') + '>' + ico('save') + '<span>' + saveLbl + '</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-rp="gpx"' + (!hasRoute ? ' disabled' : '') + '>' + ico('download') + '<span>GPX</span></button>' +
      '</div>' +
    '</div>' +
  '</div>';
}
