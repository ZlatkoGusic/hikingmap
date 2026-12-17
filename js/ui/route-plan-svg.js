// ViaPeak — Smooth Gradient SVG Elevation Profile & Pointer-Capture Scrubbing (Level 0 UI, 0 inline styles)

const VB_W = 320;
const PAD_L = 8;
const PAD_R = 8;
const PAD_T = 20;
const PAD_B = 5;
const PEAK_GUARD_LO = 0.18;
const PEAK_GUARD_HI = 0.82;

function fmtDistShort(m) {
  const v = Math.max(0, Number(m) || 0);
  return v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + ' km' : Math.round(v) + ' m';
}

function fmtCompactTime(ms) {
  const mins = Math.max(1, Math.round((Number(ms) || 0) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? h + 'h ' + String(m).padStart(2, '0') + 'm' : m + ' min';
}

function calcYBounds(minEleM, maxEleM) {
  const lo = Number.isFinite(minEleM) ? minEleM : 0;
  const hi = Number.isFinite(maxEleM) ? maxEleM : lo;
  const span = Math.max(0, hi - lo);
  if (span < 24) {
    const mid = (lo + hi) * 0.5;
    return { yMin: Math.floor(mid - 12), yMax: Math.ceil(mid + 12) };
  }
  const pad = Math.max(4, span * 0.1);
  return { yMin: Math.floor(lo - pad), yMax: Math.ceil(hi + pad) };
}

function downsampleForSmoothCurve(pts, peakIdx, maxNodes = 28) {
  if (pts.length <= maxNodes) return pts;
  const keep = new Set([0, pts.length - 1]);
  if (peakIdx > 0 && peakIdx < pts.length - 1) keep.add(peakIdx);
  const step = (pts.length - 1) / (maxNodes - 1);
  for (let i = 1; i < maxNodes - 1; i++) keep.add(Math.round(i * step));
  return Array.from(keep).sort((a, b) => a - b).map((idx) => pts[idx]);
}

function buildSmoothBezierPath(pts, minY, maxY) {
  if (!pts.length) return '';
  if (pts.length === 1) return 'M ' + pts[0].x + ',' + pts[0].y;
  const clampY = (v) => +Math.max(minY, Math.min(maxY, v)).toFixed(1);
  const t = 0.18;
  let d = 'M ' + pts[0].x + ',' + pts[0].y;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cx1 = +(p1.x + (p2.x - p0.x) * t).toFixed(1);
    const cy1 = clampY(p1.y + (p2.y - p0.y) * t);
    const cx2 = +(p2.x - (p3.x - p1.x) * t).toFixed(1);
    const cy2 = clampY(p2.y - (p3.y - p1.y) * t);
    d += ' C ' + cx1 + ',' + cy1 + ' ' + cx2 + ',' + cy2 + ' ' + p2.x + ',' + p2.y;
  }
  return d;
}

function buildSlopeGradientStops(validPts) {
  const stopCount = Math.min(13, Math.max(2, validPts.length));
  const stops = [];
  for (let i = 0; i < stopCount; i++) {
    const ratio = i / (stopCount - 1);
    const idx = Math.min(validPts.length - 1, Math.round(ratio * (validPts.length - 1)));
    const band = validPts[idx].band || 'flat';
    stops.push('<stop offset="' + Math.round(ratio * 100) + '%" class="vp-rp-st-' + band + '"/>');
  }
  return stops.join('');
}

export function buildRouteProfileSvg(analysis, projectedMarkers, opts = {}) {
  const glove = Boolean(opts.glove);
  const vbH = glove ? 62 : 76;
  const plotW = VB_W - PAD_L - PAD_R;
  const plotH = vbH - PAD_T - PAD_B;

  if (!analysis || !analysis.hasDem || !Array.isArray(analysis.samples) || analysis.samples.length < 2) {
    return '';
  }

  const { yMin, yMax } = calcYBounds(analysis.minEleM, analysis.maxEleM);
  const ySpan = Math.max(1, yMax - yMin);
  const toX = (r) => +(PAD_L + Math.max(0, Math.min(1, r)) * plotW).toFixed(1);
  const toY = (ele) => +(PAD_T + (1 - (ele - yMin) / ySpan) * plotH).toFixed(1);

  const validPts = [];
  let peakIdx = 0;
  for (let i = 0; i < analysis.samples.length; i++) {
    const s = analysis.samples[i];
    if (s.eleM == null || !Number.isFinite(Number(s.eleM))) continue;
    const ele = Number(s.eleM);
    const pt = { x: toX(s.xRatio), y: toY(ele), eleM: ele, band: s.slopeBand || 'flat', xRatio: s.xRatio };
    if (!validPts.length || ele > validPts[peakIdx].eleM) peakIdx = validPts.length;
    validPts.push(pt);
  }
  if (validPts.length < 2) return '';

  const baseY = +(PAD_T + plotH).toFixed(1);
  const midY = +(PAD_T + plotH * 0.5).toFixed(1);
  const curvePts = downsampleForSmoothCurve(validPts, peakIdx, 28);
  const curveD = buildSmoothBezierPath(curvePts, PAD_T, baseY);
  const first = curvePts[0];
  const last = curvePts[curvePts.length - 1];
  const areaD = curveD + ' L ' + last.x + ',' + baseY + ' L ' + first.x + ',' + baseY + ' Z';
  const stopsHtml = buildSlopeGradientStops(validPts);

  const startPt = validPts[0];
  const endPt = validPts[validPts.length - 1];
  const peakPt = validPts[peakIdx];
  const showPeak = peakPt && peakPt.xRatio >= PEAK_GUARD_LO && peakPt.xRatio <= PEAK_GUARD_HI;

  const startLblY = Math.max(12, +(startPt.y - 7).toFixed(1));
  const endLblY = Math.max(12, +(endPt.y - 7).toFixed(1));
  const peakLblX = showPeak ? +Math.max(PAD_L + 38, Math.min(VB_W - PAD_R - 38, peakPt.x)).toFixed(1) : 0;
  const peakLblY = showPeak ? Math.max(12, +(peakPt.y - 7).toFixed(1)) : 0;

  const keyPtsHtml =
    '<circle class="vp-rp-dot-start" cx="' + startPt.x + '" cy="' + startPt.y + '" r="3.2"/>' +
    '<text class="vp-rp-lbl vp-rp-lbl-start" data-rp-lbl="start" x="' + PAD_L + '" y="' + startLblY + '" text-anchor="start">' + Math.round(startPt.eleM) + 'm</text>' +
    (showPeak
      ? '<circle class="vp-rp-dot-peak" cx="' + peakPt.x + '" cy="' + peakPt.y + '" r="3.4"/>' +
        '<text class="vp-rp-lbl vp-rp-lbl-peak" data-rp-lbl="peak" x="' + peakLblX + '" y="' + peakLblY + '" text-anchor="middle">' + Math.round(peakPt.eleM) + 'm</text>'
      : '') +
    '<circle class="vp-rp-dot-end" cx="' + endPt.x + '" cy="' + endPt.y + '" r="3.2"/>' +
    '<text class="vp-rp-lbl vp-rp-lbl-end" data-rp-lbl="end" x="' + (VB_W - PAD_R) + '" y="' + endLblY + '" text-anchor="end">' + Math.round(endPt.eleM) + 'm</text>';

  const mks = Array.isArray(projectedMarkers) ? projectedMarkers : [];
  const mkNodes = mks.map((mk) => {
    const mx = toX(mk.xRatio);
    const near = validPts.reduce((best, p) => (Math.abs(p.xRatio - mk.xRatio) < Math.abs(best.xRatio - mk.xRatio) ? p : best), validPts[0]);
    const color = typeof mk.color === 'string' ? mk.color : 'amber';
    return '<g class="vp-rp-mk" data-mcolor="' + color + '">' +
      '<line class="vp-rp-mk-stem" x1="' + mx + '" y1="' + PAD_T + '" x2="' + mx + '" y2="' + near.y + '"/>' +
      '<circle class="vp-rp-mk-dot" cx="' + mx + '" cy="' + near.y + '" r="3"/>' +
    '</g>';
  }).join('');

  return '<svg class="vp-rp-svg" data-rp-svg="1" viewBox="0 0 ' + VB_W + ' ' + vbH + '" preserveAspectRatio="none" role="img" aria-label="Profil visine rute">' +
    '<defs>' +
      '<linearGradient id="vpRpStrokeGrad" x1="0%" y1="0%" x2="100%" y2="0%">' + stopsHtml + '</linearGradient>' +
      '<linearGradient id="vpRpFadeGrad" x1="0%" y1="0%" x2="0%" y2="100%">' +
        '<stop offset="0%" class="vp-rp-fade-top"/>' +
        '<stop offset="100%" class="vp-rp-fade-bot"/>' +
      '</linearGradient>' +
      '<mask id="vpRpFadeMask"><rect x="0" y="0" width="' + VB_W + '" height="' + vbH + '" fill="url(#vpRpFadeGrad)"/></mask>' +
    '</defs>' +
    '<line class="vp-rp-grid" x1="' + PAD_L + '" y1="' + PAD_T + '" x2="' + (VB_W - PAD_R) + '" y2="' + PAD_T + '"/>' +
    '<line class="vp-rp-grid" x1="' + PAD_L + '" y1="' + midY + '" x2="' + (VB_W - PAD_R) + '" y2="' + midY + '"/>' +
    '<line class="vp-rp-grid" x1="' + PAD_L + '" y1="' + baseY + '" x2="' + (VB_W - PAD_R) + '" y2="' + baseY + '"/>' +
    '<path class="vp-rp-area" d="' + areaD + '" fill="url(#vpRpStrokeGrad)" mask="url(#vpRpFadeMask)"/>' +
    '<path class="vp-rp-curve" d="' + curveD + '" stroke="url(#vpRpStrokeGrad)"/>' +
    mkNodes +
    keyPtsHtml +
    '<line class="vp-rp-scrub-line is-off" data-rp-scrub="line" x1="' + PAD_L + '" y1="' + PAD_T + '" x2="' + PAD_L + '" y2="' + baseY + '"/>' +
    '<circle class="vp-rp-scrub-dot is-off" data-rp-scrub="dot" cx="' + PAD_L + '" cy="' + baseY + '" r="4.2"/>' +
  '</svg>';
}

export function bindRouteProfileScrub(svgEl, headerEl, defaultHeaderText, analysis, paceId, onRatio) {
  if (!svgEl || !analysis || !analysis.hasDem) return;
  const lineEl = svgEl.querySelector('[data-rp-scrub="line"]');
  const dotEl = svgEl.querySelector('[data-rp-scrub="dot"]');
  if (!lineEl || !dotEl) return;

  const vb = (svgEl.getAttribute('viewBox') || '0 0 320 76').split(/\s+/).map(Number);
  const vbH = vb[3] || 76;
  const plotW = VB_W - PAD_L - PAD_R;
  const plotH = vbH - PAD_T - PAD_B;
  const { yMin, yMax } = calcYBounds(analysis.minEleM, analysis.maxEleM);
  const ySpan = Math.max(1, yMax - yMin);
  let activeId = null;

  const updateAtClientX = (clientX) => {
    const rect = svgEl.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const rawX = ((clientX - rect.left) / rect.width) * VB_W;
    const ratio = Math.max(0, Math.min(1, (rawX - PAD_L) / plotW));
    const pt = typeof onRatio === 'function' ? onRatio(ratio) : null;
    if (!pt) return;
    const sx = (PAD_L + ratio * plotW).toFixed(1);
    const sy = pt.eleM != null
      ? (PAD_T + (1 - (pt.eleM - yMin) / ySpan) * plotH).toFixed(1)
      : (PAD_T + plotH * 0.5).toFixed(1);
    lineEl.setAttribute('x1', sx);
    lineEl.setAttribute('x2', sx);
    dotEl.setAttribute('cx', sx);
    dotEl.setAttribute('cy', sy);
    lineEl.classList.remove('is-off');
    dotEl.classList.remove('is-off');
    if (headerEl) {
      const sign = pt.slopeDeg > 0 ? '+' : '';
      headerEl.classList.add('is-scrub');
      headerEl.textContent = [
        fmtDistShort(pt.distM),
        pt.eleM != null ? pt.eleM + ' m' : '—',
        sign + pt.slopeDeg + '°',
        fmtCompactTime(pt.elapsedMs)
      ].join(' · ');
    }
  };

  const endScrub = () => {
    if (activeId == null) return;
    activeId = null;
    lineEl.classList.add('is-off');
    dotEl.classList.add('is-off');
    if (headerEl) {
      headerEl.classList.remove('is-scrub');
      headerEl.textContent = defaultHeaderText;
    }
    if (typeof onRatio === 'function') onRatio(null);
  };

  svgEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    activeId = e.pointerId;
    try { svgEl.setPointerCapture(e.pointerId); } catch (err) {}
    updateAtClientX(e.clientX);
  });
  svgEl.addEventListener('pointermove', (e) => {
    if (activeId == null || e.pointerId !== activeId) return;
    e.stopPropagation();
    updateAtClientX(e.clientX);
  });
  svgEl.addEventListener('pointerup', (e) => { if (e.pointerId === activeId) endScrub(); });
  svgEl.addEventListener('pointercancel', (e) => { if (e.pointerId === activeId) endScrub(); });
}
