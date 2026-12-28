// ViaPeak — Pure HTML/SVG View Builders for Alat #1: Info tacke (0 inline styles, <= 260 lines)
import { t, getLang } from '../core/i18n.js';

export const POINT_INFO_COORD_MODES = ['dd', 'dms', 'utm'];
const COORD_LABELS = { dd: 'DD', dms: 'DMS', utm: 'UTM' };
const DEFAULT_SVG = { width: 220, height: 34, padX: 6, baseY: 29, topY: 5 };

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');

export function formatPointInfoCoords(p, fmt) {
  if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) return '—';
  const lat = Number(p.lat);
  const lng = Number(p.lng);
  if (fmt === 'dms' && typeof dms === 'function') return dms(lat, 'N', 'S') + ' ' + dms(lng, 'E', 'W');
  if (fmt === 'utm' && typeof utm === 'function') return utm(lat, lng);
  return lat.toFixed(5) + ', ' + lng.toFixed(5);
}

function formatPointInfoElevDisplay(txt) {
  const s = String(txt == null ? '' : txt).trim();
  if (!s) return '—';
  return s.replace(/\b(\d)(\d{3})\b/g, '$1 $2');
}

function buildSolarArcSvg(solar, pres) {
  if (!solar || !Array.isArray(solar.arcPoints) || solar.arcPoints.length < 2) return '';
  const hm = globalThis.HikeMath;
  const g = (hm && hm.POINT_INFO_SOLAR_SVG) || DEFAULT_SVG;
  const spanX = g.width - 2 * g.padX;
  const maxAlt = Math.max(30, Math.min(90, Math.ceil((solar.maxSunAltDeg || 45) / 10) * 10 + 10));
  const xOf = (f) => g.padX + f * spanX;
  const yOf = (alt) => g.baseY - (Math.max(0, Math.min(maxAlt, alt)) / maxAlt) * (g.baseY - g.topY);
  const pts = solar.arcPoints;

  const astroD = pts
    .map((pt, i) => (i ? 'L' : 'M') + xOf(pt.frac).toFixed(1) + ' ' + yOf(pt.sunAlt).toFixed(1))
    .join(' ');

  let litD = '';
  let inSeg = false;
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i];
    if (pt.lit && pt.sunAlt >= 0) {
      litD += (inSeg ? 'L' : 'M') + xOf(pt.frac).toFixed(1) + ' ' + yOf(pt.sunAlt).toFixed(1) + ' ';
      inSeg = true;
    } else {
      inSeg = false;
    }
  }

  const ridgePoly = solar.hasTopo
    ? '<polygon class="vp-svg-ridge" points="' + xOf(0).toFixed(1) + ',' + g.baseY + ' ' +
      pts.map((pt) => xOf(pt.frac).toFixed(1) + ',' + yOf(pt.horizonAlt).toFixed(1)).join(' ') + ' ' +
      xOf(1).toFixed(1) + ',' + g.baseY + '"/>'
    : '';

  const sunDot = (pres && pres.sunVisible === true && Number.isFinite(pres.cx) && Number.isFinite(pres.cy))
    ? '<circle class="vp-svg-sun ' + (pres.inShade ? 'is-shade' : 'is-lit') + '" cx="' +
      pres.cx.toFixed(1) + '" cy="' + pres.cy.toFixed(1) + '" r="3.6"/>'
    : '';

  return '<svg class="vp-solar-svg vp-pi-solar-svg" viewBox="0 0 ' + g.width + ' ' + g.height + '" aria-hidden="true">' +
    '<line class="vp-pi-horizon" x1="' + g.padX + '" y1="' + g.baseY + '" x2="' + (g.width - g.padX) + '" y2="' + g.baseY + '"/>' +
    ridgePoly +
    '<path class="vp-svg-astro" d="' + astroD + '"/>' +
    (litD ? '<path class="vp-svg-lit" d="' + litD.trim() + '"/>' : '') +
    sunDot +
    '</svg>';
}

function buildSolarCardHtml(solar, pt, lang) {
  const hm = globalThis.HikeMath;
  if (!solar || !hm || typeof hm.buildPointInfoSolarPresentation !== 'function') return '';
  const pres = hm.buildPointInfoSolarPresentation(solar, pt, { lang });
  if (!pres) return '';

  return '<div class="vp-sec vp-solar vp-pi-solar">' +
    '<div class="vp-sec-hd">' +
      '<span class="vp-sec-t">' + ic('sun') + '<span>' + escHtml(t('pi.sunTitle')) + '</span></span>' +
      '<span class="vp-sec-v">' + escHtml(pres.durationText) + '</span>' +
    '</div>' +
    '<div class="vp-pi-solar-mid">' +
      '<span class="vp-pi-sun-edge vp-pi-rise">' + ic('sunrise') + '<span>' + escHtml(pres.sunriseText) + '</span></span>' +
      buildSolarArcSvg(solar, pres) +
      '<span class="vp-pi-sun-edge vp-pi-set"><span>' + escHtml(pres.sunsetText) + '</span>' + ic('sunset') + '</span>' +
    '</div>' +
    '<div class="vp-solar-meta vp-pi-solar-meta">' + escHtml(pres.metaText) + '</div>' +
  '</div>';
}

function buildMetricsGridHtml(data, userElevM, hasGps, lang) {
  const hm = globalThis.HikeMath;
  const slope = hm && typeof hm.classifyPointInfoSlope === 'function'
    ? hm.classifyPointInfoSlope(data && data.slope, lang)
    : { value: '—', sub: t('tool.noDem'), level: 'unknown' };
  const relief = hm && typeof hm.classifyPointInfoRelief === 'function'
    ? hm.classifyPointInfoRelief(data && data.tpi, data && data.slope, lang)
    : { value: '—', sub: t('tool.noDem') };
  const tempDiff = hm && typeof hm.computePointInfoTempDiff === 'function'
    ? hm.computePointInfoTempDiff(data ? data.elevM : null, userElevM, hasGps, lang)
    : { value: '—', sub: hasGps ? t('tool.noElev') : t('tool.waitGps') };

  return '<div class="vp-grid vp-pi-grid">' +
    '<div class="vp-cell vp-pi-slope" data-slope="' + escHtml(slope.level) + '">' +
      '<span class="vp-k">' + escHtml(t('pi.slopeLbl')) + '</span>' +
      '<strong class="vp-v">' + escHtml(slope.value) + '</strong>' +
      '<span class="vp-m">' + escHtml(slope.sub) + '</span>' +
    '</div>' +
    '<div class="vp-cell">' +
      '<span class="vp-k">' + escHtml(t('pi.reliefLbl')) + '</span>' +
      '<strong class="vp-v">' + escHtml(relief.value) + '</strong>' +
      '<span class="vp-m">' + escHtml(relief.sub) + '</span>' +
    '</div>' +
    '<div class="vp-cell">' +
      '<span class="vp-k">' + escHtml(t('pi.tempLbl')) + '</span>' +
      '<strong class="vp-v">' + escHtml(tempDiff.value) + '</strong>' +
      '<span class="vp-m">' + escHtml(tempDiff.sub) + '</span>' +
    '</div>' +
  '</div>';
}

function buildCoordsBarHtml(pt, coordFmt, copiedOn) {
  const coordTxt = formatPointInfoCoords(pt, coordFmt);
  const fmtLbl = COORD_LABELS[coordFmt] || 'DD';
  return '<div class="vp-coords" data-vp-coords-row="deep">' +
    '<span class="vp-coord-txt vp-coord-val' + (copiedOn ? ' is-copied' : '') + '" data-vp-act="copy">' +
      escHtml(copiedOn ? t('tool.copied') : coordTxt) +
    '</span>' +
    '<div class="vp-coords-ctls">' +
      '<button type="button" class="vp-btn vp-fmt-btn" data-vp-fmt="cycle" aria-label="' + escHtml(t('tool.coordFmtAria')) + '">' + escHtml(fmtLbl) + '</button>' +
      '<button type="button" class="vp-btn vp-copy-ico' + (copiedOn ? ' is-ok' : '') + '" data-vp-act="copy" aria-label="' + escHtml(t('tool.copyCoordsAria')) + '">' +
        ic(copiedOn ? 'check' : 'copy') +
      '</button>' +
    '</div>' +
  '</div>';
}

function buildActionsRowHtml() {
  return '<div class="vp-acts vp-pi-acts">' +
    '<button type="button" class="vp-btn vp-act" data-vp-act="marker">' + ic('pin') + '<span>' + escHtml(t('pi.actMarker')) + '</span></button>' +
    '<button type="button" class="vp-btn vp-act" data-vp-act="route">' + ic('routeTo') + '<span>' + escHtml(t('pi.actRoute')) + '</span></button>' +
    '<button type="button" class="vp-btn vp-act" data-vp-act="bearing">' + ic('compass') + '<span>' + escHtml(t('pi.actBearing')) + '</span></button>' +
    '<button type="button" class="vp-btn vp-act" data-vp-act="horizon">' + ic('horizon') + '<span>' + escHtml(t('pi.actHorizon')) + '</span></button>' +
    '<button type="button" class="vp-btn vp-act" data-vp-act="weather">' + ic('cloudSun') + '<span>' + escHtml(t('pi.actWeather')) + '</span></button>' +
  '</div>';
}

export function buildPointInfoCardHtml(opts) {
  const { pt, data, loading, expanded, coordFmt, copiedOn, userFix, userElevM, locationName } = opts || {};
  const hm = globalThis.HikeMath;
  const lang = (opts && opts.lang) || getLang();
  const header = hm && typeof hm.buildPointInfoHeader === 'function'
    ? hm.buildPointInfoHeader(pt, data ? data.elevM : null, userFix, userElevM, loading, lang)
    : { heroText: loading ? '…' : '—', subText: t('tool.waitGps'), hasGps: false };

  const fallbackLoc = (hm && hm.OFFLINE_LOCATION_FALLBACK) || 'Tačka na karti';
  const rawLoc = (locationName && String(locationName).trim()) ? String(locationName).trim() : fallbackLoc;
  const locTxt = rawLoc === fallbackLoc ? t('pi.mapPoint') : rawLoc;
  const elevTxt = formatPointInfoElevDisplay(header.heroText);

  const deepHtml = expanded
    ? '<div class="vp-body">' +
        buildSolarCardHtml(data && data.solar, pt, lang) +
        buildMetricsGridHtml(data, userElevM, header.hasGps, lang) +
        buildCoordsBarHtml(pt, coordFmt, copiedOn) +
        buildActionsRowHtml() +
      '</div>'
    : '';

  const source = data && data.source ? data.source : (loading ? 'loading' : 'offline-missing');
  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="point-info" data-vp-source="' + escHtml(source) + '">' +
    '<div class="vp-grab" data-vp-act="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head vp-pi-head" data-vp-act="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
        '<span class="vp-pi-head-l">' +
          '<strong class="vp-pi-loc">' + escHtml(locTxt) + '</strong>' +
          '<span class="vp-sub vp-pi-sub">' + escHtml(header.subText) + '</span>' +
        '</span>' +
        '<strong class="vp-hero vp-pi-elev">' + escHtml(elevTxt) + '</strong>' +
      '</button>' +
    '</div>' +
    deepHtml +
  '</div>';
}
