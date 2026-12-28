// ViaPeak — Alat #3: Distance-Proportional Measure SVG Elevation Profile & Exact 0-px Scrubbing
// 1:1 Route Plan 5-band slope coloring (#vp-meas-slope-grad + #vp-meas-prof-grad + #vp-meas-prof-mask), 0 inline styles
import {
  buildProfileGeometry,
  sampleProfileAt,
  sampleProfileAtX,
  formatRouteProfileReadout
} from '../math/route-profile-geom.js';
import { classifyRouteSlopePctBand } from '../math/route-plan-calc.js';
import { t } from '../core/i18n.js';

const PEAK_GUARD_LO = 0.2;
const PEAK_GUARD_HI = 0.8;
const SLOPE_GRAD_ID = 'vp-meas-slope-grad';
const FADE_GRAD_ID = 'vp-meas-prof-grad';
const FADE_MASK_ID = 'vp-meas-prof-mask';

export function getMeasureProfileDims(opts = {}) {
  const compact = Boolean(opts && opts.compact);
  const glove = Boolean(opts && opts.glove);
  if (compact) {
    return { width: 340, height: 64, padLeft: 8, padRight: 8, padTop: 15, padBottom: 5 };
  }
  if (glove) {
    return { width: 340, height: 64, padLeft: 8, padRight: 8, padTop: 15, padBottom: 5 };
  }
  return { width: 340, height: 88, padLeft: 8, padRight: 8, padTop: 17, padBottom: 6 };
}

export function formatMeasureProfileReadout(sample) {
  if (!sample) return '';
  const rawPct = Number.isFinite(sample.slopePct) ? Math.round(sample.slopePct) : 0;
  const cleanPct = rawPct === 0 ? 0 : rawPct;
  return formatRouteProfileReadout({ ...sample, slopePct: cleanPct });
}

function buildMeasureSlopeStops(geom) {
  const pts = geom && Array.isArray(geom.points) ? geom.points : [];
  if (pts.length < 2) return '';
  const totalDistM = geom.totalDistM || 0;
  const startDistM = geom.startDistM || 0;
  const endDistM = geom.endDistM != null ? geom.endDistM : startDistM + totalDistM;
  const halfWin = Math.min(35, Math.max(8, totalDistM * 0.15));
  const maxStops = Math.min(15, Math.max(2, pts.length));
  const stops = [];
  for (let i = 0; i < maxStops; i++) {
    const idx = Math.min(pts.length - 1, Math.round((i / (maxStops - 1)) * (pts.length - 1)));
    const pt = pts[idx];
    const pctPos = Math.round(Math.max(0, Math.min(1, pt.ratio)) * 100);
    let band = 'flat';
    if (totalDistM > 1) {
      const d0 = Math.max(startDistM, pt.distM - halfWin);
      const d1 = Math.min(endDistM, pt.distM + halfWin);
      const span = d1 - d0;
      const s0 = sampleProfileAt(geom, d0);
      const s1 = sampleProfileAt(geom, d1);
      const slopePct = span > 0.5 && s0 && s1 ? ((s1.elevM - s0.elevM) / span) * 100 : 0;
      band = classifyRouteSlopePctBand(slopePct);
    }
    stops.push('<stop offset="' + pctPos + '%" class="vp-m-st-' + band + '"/>');
  }
  return stops.join('');
}

export function buildMeasureProfileSvg(samples, opts = {}) {
  if (!Array.isArray(samples) || samples.length < 2) return '';
  const compact = Boolean(opts && opts.compact);
  const glove = Boolean(opts && opts.glove);
  const dims = getMeasureProfileDims({ compact, glove });
  const geom = buildProfileGeometry(samples, dims);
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
  const stopsHtml = buildMeasureSlopeStops(geom);

  const peakPt = geom.peakIndex >= 0 ? pts[geom.peakIndex] : null;
  const elevSpan = geom.maxElevM - geom.minElevM;
  const showPeak = Boolean(
    peakPt &&
    elevSpan >= 15 &&
    peakPt.ratio >= PEAK_GUARD_LO &&
    peakPt.ratio <= PEAK_GUARD_HI
  );

  const lblMinY = (compact || glove) ? 10 : 12;
  const startLblY = Math.max(lblMinY, +(first.y - 6).toFixed(1));
  const endLblY = Math.max(lblMinY, +(last.y - 6).toFixed(1));
  const peakLblX = showPeak
    ? +Math.max(geom.plotLeft + 34, Math.min(geom.plotRight - 34, peakPt.x)).toFixed(1)
    : 0;
  const peakLblY = showPeak ? Math.max(lblMinY, +(peakPt.y - 6).toFixed(1)) : 0;

  const keyPtsHtml =
    '<circle class="vp-m-dot-start" cx="' + first.x + '" cy="' + first.y + '" r="3"/>' +
    '<text class="vp-m-lbl vp-m-lbl-start" data-vp-prof-lbl="start" x="' + geom.plotLeft + '" y="' + startLblY + '" text-anchor="start">' + Math.round(first.elevM) + 'm</text>' +
    (showPeak
      ? '<circle class="vp-m-dot-peak" cx="' + peakPt.x + '" cy="' + peakPt.y + '" r="3.2"/>' +
        '<text class="vp-m-lbl vp-m-lbl-peak" data-vp-prof-lbl="peak" x="' + peakLblX + '" y="' + peakLblY + '" text-anchor="middle">' + Math.round(peakPt.elevM) + 'm</text>'
      : '') +
    '<circle class="vp-m-dot-end" cx="' + last.x + '" cy="' + last.y + '" r="3"/>' +
    '<text class="vp-m-lbl vp-m-lbl-end" data-vp-prof-lbl="end" x="' + geom.plotRight + '" y="' + endLblY + '" text-anchor="end">' + Math.round(last.elevM) + 'm</text>';

  const modeCls = compact ? ' vp-m-svg-glance' : ' vp-m-svg-deep';
  return '<svg class="vp-m-svg' + modeCls + (glove ? ' is-glove' : '') + '" data-vp-prof-svg="1" data-vp-compact="' + (compact ? '1' : '0') + '" data-vp-glove="' + (glove ? '1' : '0') + '" viewBox="0 0 ' + geom.width + ' ' + geom.height + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + t('msr.svgAria') + '">' +
    '<defs>' +
      '<linearGradient id="' + SLOPE_GRAD_ID + '" gradientUnits="userSpaceOnUse" x1="' + geom.plotLeft + '" y1="0" x2="' + geom.plotRight + '" y2="0">' + stopsHtml + '</linearGradient>' +
      '<linearGradient id="' + FADE_GRAD_ID + '" x1="0%" y1="0%" x2="0%" y2="100%">' +
        '<stop offset="0%" class="vp-m-fade-top"/>' +
        '<stop offset="100%" class="vp-m-fade-bot"/>' +
      '</linearGradient>' +
      '<mask id="' + FADE_MASK_ID + '"><rect x="0" y="0" width="' + geom.width + '" height="' + geom.height + '" fill="url(#' + FADE_GRAD_ID + ')"/></mask>' +
    '</defs>' +
    '<line class="vp-m-gridline" x1="' + geom.plotLeft + '" y1="' + geom.plotTop + '" x2="' + geom.plotRight + '" y2="' + geom.plotTop + '"/>' +
    '<line class="vp-m-gridline" x1="' + geom.plotLeft + '" y1="' + midY + '" x2="' + geom.plotRight + '" y2="' + midY + '"/>' +
    '<line class="vp-m-gridline" x1="' + geom.plotLeft + '" y1="' + baseY + '" x2="' + geom.plotRight + '" y2="' + baseY + '"/>' +
    '<path class="vp-m-area" d="' + areaD + '" fill="url(#' + SLOPE_GRAD_ID + ')" mask="url(#' + FADE_MASK_ID + ')"/>' +
    '<polyline class="vp-m-curve" data-vp-prof-line="1" points="' + polyPtsAttr + '" stroke="url(#' + SLOPE_GRAD_ID + ')"/>' +
    keyPtsHtml +
    '<line class="vp-m-scrub-line is-off" data-vp-prof-scrub="line" x1="' + first.x + '" y1="' + geom.plotTop + '" x2="' + first.x + '" y2="' + baseY + '"/>' +
    '<circle class="vp-m-scrub-dot is-off" data-vp-prof-scrub="dot" cx="' + first.x + '" cy="' + first.y + '" r="4"/>' +
  '</svg>';
}

export function bindMeasureProfileScrub(svgEl, headerEl, defaultHeaderText, samples, onRatio) {
  if (!svgEl || !Array.isArray(samples) || samples.length < 2) return;
  const lineEl = svgEl.querySelector('[data-vp-prof-scrub="line"]');
  const dotEl = svgEl.querySelector('[data-vp-prof-scrub="dot"]');
  if (!lineEl || !dotEl) return;

  const compact = svgEl.getAttribute('data-vp-compact') === '1';
  const glove = svgEl.getAttribute('data-vp-glove') === '1';
  const dims = getMeasureProfileDims({ compact, glove });
  const geom = buildProfileGeometry(samples, dims);
  if (!geom.valid) return;

  const fallbackText = (headerEl && headerEl.getAttribute('data-vp-default')) || defaultHeaderText || '';
  const boxEl = svgEl.closest ? svgEl.closest('[data-vp-prof-box="1"]') : null;
  let activeId = null;

  const stopEvt = (e) => {
    if (e) e.stopPropagation();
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
      headerEl.textContent = formatMeasureProfileReadout(hit);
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
  svgEl.addEventListener('touchstart', stopEvt, { passive: true });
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
