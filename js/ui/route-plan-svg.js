// ViaPeak — Distance-Proportional SVG Elevation Profile & Exact 0-px Scrubbing (0 inline styles, no aspect distortion)
import {
  buildProfileGeometry,
  sampleProfileAt,
  sampleProfileAtX,
  formatRouteProfileReadout
} from '../math/route-profile-geom.js';
import { t } from '../core/i18n.js';

const PEAK_GUARD_LO = 0.2;
const PEAK_GUARD_HI = 0.8;

export function getRouteProfileDims(opts = {}) {
  const compact = Boolean(opts.compact);
  const glove = Boolean(opts.glove);
  if (compact) {
    return { width: 340, height: 64, padLeft: 8, padRight: 8, padTop: 15, padBottom: 6 };
  }
  if (glove) {
    return { width: 340, height: 70, padLeft: 8, padRight: 8, padTop: 15, padBottom: 5 };
  }
  return { width: 340, height: 96, padLeft: 8, padRight: 8, padTop: 18, padBottom: 6 };
}

function buildSlopeGradientStops(points) {
  if (!points.length) return '';
  const maxStops = Math.min(15, Math.max(2, points.length));
  const stops = [];
  for (let i = 0; i < maxStops; i++) {
    const idx = Math.min(points.length - 1, Math.round((i / (maxStops - 1)) * (points.length - 1)));
    const pt = points[idx];
    const pct = Math.round(Math.max(0, Math.min(1, pt.ratio)) * 100);
    const band = pt.slopeBand || 'flat';
    stops.push('<stop offset="' + pct + '%" class="vp-rp-st-' + band + '"/>');
  }
  return stops.join('');
}

export function buildRouteProfileSvg(analysis, projectedMarkers, opts = {}) {
  if (!analysis || !analysis.hasDem || !Array.isArray(analysis.samples) || analysis.samples.length < 2) {
    return '';
  }
  const compact = Boolean(opts.compact);
  const glove = Boolean(opts.glove);
  const dims = getRouteProfileDims({ compact, glove });
  const geom = buildProfileGeometry(analysis.samples, dims);
  if (!geom.valid || geom.points.length < 2) return '';

  const pts = geom.points;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const baseY = geom.plotBottom;
  const midY = +(geom.plotTop + geom.plotHeight * 0.5).toFixed(2);
  const polyPtsAttr = pts.map((p) => p.x + ',' + p.y).join(' ');
  const areaD = 'M ' + first.x + ',' + first.y +
    pts.slice(1).map((p) => ' L ' + p.x + ',' + p.y).join('') +
    ' L ' + last.x + ',' + baseY + ' L ' + first.x + ',' + baseY + ' Z';
  const stopsHtml = buildSlopeGradientStops(pts);

  const peakPt = geom.peakIndex >= 0 ? pts[geom.peakIndex] : null;
  const elevSpan = geom.maxElevM - geom.minElevM;
  const showPeak = Boolean(
    peakPt &&
    elevSpan >= 15 &&
    peakPt.ratio >= PEAK_GUARD_LO &&
    peakPt.ratio <= PEAK_GUARD_HI
  );

  const lblMinY = compact ? 10 : 12;
  const startLblY = Math.max(lblMinY, +(first.y - 6).toFixed(1));
  const endLblY = Math.max(lblMinY, +(last.y - 6).toFixed(1));
  const peakLblX = showPeak
    ? +Math.max(geom.plotLeft + 34, Math.min(geom.plotRight - 34, peakPt.x)).toFixed(1)
    : 0;
  const peakLblY = showPeak ? Math.max(lblMinY, +(peakPt.y - 6).toFixed(1)) : 0;

  const keyPtsHtml =
    '<circle class="vp-rp-dot-start" cx="' + first.x + '" cy="' + first.y + '" r="3"/>' +
    '<text class="vp-rp-lbl vp-rp-lbl-start" data-rp-lbl="start" x="' + geom.plotLeft + '" y="' + startLblY + '" text-anchor="start">' + Math.round(first.elevM) + 'm</text>' +
    (showPeak
      ? '<circle class="vp-rp-dot-peak" cx="' + peakPt.x + '" cy="' + peakPt.y + '" r="3.2"/>' +
        '<text class="vp-rp-lbl vp-rp-lbl-peak" data-rp-lbl="peak" x="' + peakLblX + '" y="' + peakLblY + '" text-anchor="middle">' + Math.round(peakPt.elevM) + 'm</text>'
      : '') +
    '<circle class="vp-rp-dot-end" cx="' + last.x + '" cy="' + last.y + '" r="3"/>' +
    '<text class="vp-rp-lbl vp-rp-lbl-end" data-rp-lbl="end" x="' + geom.plotRight + '" y="' + endLblY + '" text-anchor="end">' + Math.round(last.elevM) + 'm</text>';

  const mks = !compact && Array.isArray(projectedMarkers) ? projectedMarkers : [];
  const mkNodes = mks.map((mk) => {
    const targetDist = (geom.startDistM || 0) + Math.max(0, Math.min(1, Number(mk.xRatio) || 0)) * geom.totalDistM;
    const hit = sampleProfileAt(geom, targetDist);
    if (!hit) return '';
    const mx = +hit.x.toFixed(2);
    const my = +hit.y.toFixed(2);
    const color = typeof mk.color === 'string' ? mk.color : 'amber';
    return '<g class="vp-rp-mk" data-mcolor="' + color + '">' +
      '<line class="vp-rp-mk-stem" x1="' + mx + '" y1="' + geom.plotTop + '" x2="' + mx + '" y2="' + my + '"/>' +
      '<circle class="vp-rp-mk-dot" cx="' + mx + '" cy="' + my + '" r="2.8"/>' +
    '</g>';
  }).join('');

  const sizeCls = compact ? 'vp-rp-svg-glance' : 'vp-rp-svg-deep';
  const strokeId = compact ? 'vpRpStrokeGradG' : 'vpRpStrokeGradD';
  const fadeId = compact ? 'vpRpFadeGradG' : 'vpRpFadeGradD';
  const maskId = compact ? 'vpRpFadeMaskG' : 'vpRpFadeMaskD';

  return '<svg class="vp-rp-svg ' + sizeCls + '" data-rp-svg="1" data-rp-compact="' + (compact ? '1' : '0') + '" data-rp-glove="' + (glove ? '1' : '0') + '" viewBox="0 0 ' + geom.width + ' ' + geom.height + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + t('plan.svgAria') + '">' +
    '<defs>' +
      '<linearGradient id="' + strokeId + '" x1="0%" y1="0%" x2="100%" y2="0%">' + stopsHtml + '</linearGradient>' +
      '<linearGradient id="' + fadeId + '" x1="0%" y1="0%" x2="0%" y2="100%">' +
        '<stop offset="0%" class="vp-rp-fade-top"/>' +
        '<stop offset="100%" class="vp-rp-fade-bot"/>' +
      '</linearGradient>' +
      '<mask id="' + maskId + '"><rect x="0" y="0" width="' + geom.width + '" height="' + geom.height + '" fill="url(#' + fadeId + ')"/></mask>' +
    '</defs>' +
    '<line class="vp-rp-grid" x1="' + geom.plotLeft + '" y1="' + geom.plotTop + '" x2="' + geom.plotRight + '" y2="' + geom.plotTop + '"/>' +
    '<line class="vp-rp-grid" x1="' + geom.plotLeft + '" y1="' + midY + '" x2="' + geom.plotRight + '" y2="' + midY + '"/>' +
    '<line class="vp-rp-grid" x1="' + geom.plotLeft + '" y1="' + baseY + '" x2="' + geom.plotRight + '" y2="' + baseY + '"/>' +
    '<path class="vp-rp-area" d="' + areaD + '" fill="url(#' + strokeId + ')" mask="url(#' + maskId + ')"/>' +
    '<polyline class="vp-rp-curve" data-rp-polyline="1" points="' + polyPtsAttr + '" stroke="url(#' + strokeId + ')"/>' +
    mkNodes +
    keyPtsHtml +
    '<line class="vp-rp-scrub-line is-off" data-rp-scrub="line" x1="' + first.x + '" y1="' + geom.plotTop + '" x2="' + first.x + '" y2="' + baseY + '"/>' +
    '<circle class="vp-rp-scrub-dot is-off" data-rp-scrub="dot" cx="' + first.x + '" cy="' + first.y + '" r="4"/>' +
  '</svg>';
}

export function bindRouteProfileScrub(svgEl, headerEl, defaultHeaderText, analysis, paceId, onRatio) {
  if (!svgEl || !analysis || !analysis.hasDem) return;
  const lineEl = svgEl.querySelector('[data-rp-scrub="line"]');
  const dotEl = svgEl.querySelector('[data-rp-scrub="dot"]');
  if (!lineEl || !dotEl) return;

  const compact = svgEl.getAttribute('data-rp-compact') === '1';
  const glove = svgEl.getAttribute('data-rp-glove') === '1';
  const dims = getRouteProfileDims({ compact, glove });
  const geom = buildProfileGeometry(analysis.samples, dims);
  if (!geom.valid) return;

  const fallbackText = (headerEl && headerEl.getAttribute('data-rp-default')) || defaultHeaderText || '';
  const boxEl = svgEl.closest ? svgEl.closest('[data-rp-prof-box="1"]') : null;
  let activeId = null;

  const stopEvt = (e) => {
    if (!e) return;
    e.stopPropagation();
  };

  if (boxEl) {
    boxEl.addEventListener('click', stopEvt);
    boxEl.addEventListener('pointerdown', stopEvt);
    boxEl.addEventListener('touchstart', stopEvt, { passive: true });
  }

  const updateAtClientX = (clientX) => {
    const rect = svgEl.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * geom.width;
    const hit = sampleProfileAtX(geom, svgX);
    if (!hit) return;

    const sx = hit.x.toFixed(2);
    const sy = hit.y.toFixed(2);
    lineEl.setAttribute('x1', sx);
    lineEl.setAttribute('x2', sx);
    dotEl.setAttribute('cx', sx);
    dotEl.setAttribute('cy', sy);
    lineEl.classList.remove('is-off');
    dotEl.classList.remove('is-off');

    if (headerEl) {
      headerEl.classList.add('is-scrub');
      headerEl.textContent = formatRouteProfileReadout(hit);
    }
    if (typeof onRatio === 'function') onRatio(hit.ratio);
  };

  const endScrub = (e) => {
    if (e) e.stopPropagation();
    if (activeId == null) return;
    activeId = null;
    lineEl.classList.add('is-off');
    dotEl.classList.add('is-off');
    if (headerEl) {
      headerEl.classList.remove('is-scrub');
      headerEl.textContent = fallbackText;
    }
    if (typeof onRatio === 'function') onRatio(null);
  };

  svgEl.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  svgEl.addEventListener('touchstart', (e) => {
    e.stopPropagation();
  }, { passive: true });
  svgEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    activeId = e.pointerId;
    try { svgEl.setPointerCapture(e.pointerId); } catch (err) {}
    updateAtClientX(e.clientX);
  });
  svgEl.addEventListener('pointermove', (e) => {
    if (activeId == null || e.pointerId !== activeId) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    updateAtClientX(e.clientX);
  });
  svgEl.addEventListener('pointerup', (e) => { if (e.pointerId === activeId) endScrub(e); });
  svgEl.addEventListener('pointercancel', (e) => { if (e.pointerId === activeId) endScrub(e); });
}
