// ViaPeak — Pure Distance-Proportional Elevation Profile Geometry & Exact Polyline Sampling (0 DOM/window/fetch)

const MINUS = '\u2212';
const toNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const round2 = (v) => Math.round(v * 100) / 100;

function calcElevBounds(minElevM, maxElevM) {
  const span = Math.max(0, maxElevM - minElevM);
  if (span < 20) {
    const mid = (minElevM + maxElevM) * 0.5;
    return { yMin: mid - 10, yMax: mid + 10 };
  }
  const pad = Math.max(4, span * 0.12);
  return { yMin: minElevM - pad, yMax: maxElevM + pad };
}

export function buildProfileGeometry(samples, opts = {}) {
  const width = Math.max(40, Number(opts.width) || 340);
  const height = Math.max(24, Number(opts.height) || 66);
  const padLeft = Math.max(0, Number.isFinite(Number(opts.padLeft)) ? Number(opts.padLeft) : 8);
  const padRight = Math.max(0, Number.isFinite(Number(opts.padRight)) ? Number(opts.padRight) : 8);
  const padTop = Math.max(0, Number.isFinite(Number(opts.padTop)) ? Number(opts.padTop) : 14);
  const padBottom = Math.max(0, Number.isFinite(Number(opts.padBottom)) ? Number(opts.padBottom) : 6);
  const plotLeft = padLeft;
  const plotRight = Math.max(plotLeft + 1, width - padRight);
  const plotTop = padTop;
  const plotBottom = Math.max(plotTop + 1, height - padBottom);
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;
  const base = {
    width, height, padLeft, padRight, padTop, padBottom,
    plotLeft, plotRight, plotTop, plotBottom, plotWidth, plotHeight
  };
  const empty = { ...base, valid: false, minElevM: null, maxElevM: null, yMin: null, yMax: null, totalDistM: 0, peakIndex: -1, points: [] };

  if (!Array.isArray(samples) || samples.length < 2) return empty;
  const cleaned = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!s || typeof s !== 'object') continue;
    const rawEle = s.elevM !== undefined ? s.elevM : s.eleM;
    const elevM = rawEle == null ? null : toNum(rawEle);
    const distM = toNum(s.distM);
    if (elevM == null || distM == null || distM < 0) continue;
    cleaned.push({
      distM, elevM, lat: toNum(s.lat), lng: toNum(s.lng),
      slopePct: toNum(s.slopePct), slopeDeg: toNum(s.slopeDeg),
      slopeBand: typeof s.slopeBand === 'string' ? s.slopeBand : 'flat',
      cumMs: s.cumMs && typeof s.cumMs === 'object' ? s.cumMs : null
    });
  }
  if (cleaned.length < 2) return empty;

  cleaned.sort((a, b) => a.distM - b.distM);
  const startDistM = cleaned[0].distM;
  const endDistM = cleaned[cleaned.length - 1].distM;
  const totalDistM = endDistM - startDistM;
  if (!Number.isFinite(totalDistM) || totalDistM <= 0) return empty;

  let minElevM = Infinity;
  let maxElevM = -Infinity;
  let peakIndex = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const e = cleaned[i].elevM;
    if (e < minElevM) minElevM = e;
    if (e > maxElevM) { maxElevM = e; peakIndex = i; }
  }

  const { yMin, yMax } = calcElevBounds(minElevM, maxElevM);
  const ySpan = Math.max(1e-6, yMax - yMin);
  const points = cleaned.map((s) => {
    const ratio = Math.max(0, Math.min(1, (s.distM - startDistM) / totalDistM));
    const x = round2(plotLeft + ratio * plotWidth);
    const y = round2(plotTop + (1 - (s.elevM - yMin) / ySpan) * plotHeight);
    return { ...s, ratio, x, y };
  });

  return {
    ...base, valid: true, minElevM, maxElevM, yMin, yMax,
    totalDistM, startDistM, endDistM, peakIndex, points
  };
}

function interpSegment(a, b, u, totalDistM, startDistM) {
  const t = Math.max(0, Math.min(1, u));
  const distM = a.distM + t * (b.distM - a.distM);
  const elevM = a.elevM + t * (b.elevM - a.elevM);
  const x = a.x + t * (b.x - a.x);
  const y = a.y + t * (b.y - a.y);
  const dd = b.distM - a.distM;
  const segSlopePct = dd > 0.5 ? ((b.elevM - a.elevM) / dd) * 100 : 0;
  const slopePct = a.slopePct != null && b.slopePct != null ? a.slopePct + t * (b.slopePct - a.slopePct) : segSlopePct;
  const slopeDeg = a.slopeDeg != null && b.slopeDeg != null
    ? a.slopeDeg + t * (b.slopeDeg - a.slopeDeg)
    : (Math.atan(slopePct / 100) * 180) / Math.PI;
  const ratio = totalDistM > 0 ? Math.max(0, Math.min(1, (distM - startDistM) / totalDistM)) : 0;
  return {
    distM, elevM, x, y, ratio,
    slopePct: Math.round(slopePct),
    slopeDeg: Math.round(slopeDeg),
    slopeBand: t < 0.5 ? a.slopeBand : b.slopeBand,
    lat: a.lat != null && b.lat != null ? a.lat + t * (b.lat - a.lat) : a.lat,
    lng: a.lng != null && b.lng != null ? a.lng + t * (b.lng - a.lng) : a.lng,
    cumMs: a.cumMs && b.cumMs
      ? {
          easy: Math.round((a.cumMs.easy || 0) + t * ((b.cumMs.easy || 0) - (a.cumMs.easy || 0))),
          std: Math.round((a.cumMs.std || 0) + t * ((b.cumMs.std || 0) - (a.cumMs.std || 0))),
          fast: Math.round((a.cumMs.fast || 0) + t * ((b.cumMs.fast || 0) - (a.cumMs.fast || 0)))
        }
      : null
  };
}

export function sampleProfileAt(geom, distM) {
  if (!geom || !geom.valid || !Array.isArray(geom.points) || geom.points.length < 2) return null;
  const pts = geom.points;
  const d = Number(distM);
  const clamped = Number.isFinite(d) ? Math.max(pts[0].distM, Math.min(pts[pts.length - 1].distM, d)) : pts[0].distM;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].distM <= clamped) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const span = b.distM - a.distM;
  return interpSegment(a, b, span > 1e-9 ? (clamped - a.distM) / span : 0, geom.totalDistM, geom.startDistM || 0);
}

export function sampleProfileAtX(geom, svgX) {
  if (!geom || !geom.valid || !Array.isArray(geom.points) || geom.points.length < 2) return null;
  const pts = geom.points;
  const xIn = Number(svgX);
  const clampedX = Number.isFinite(xIn) ? Math.max(pts[0].x, Math.min(pts[pts.length - 1].x, xIn)) : pts[0].x;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].x <= clampedX) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const dx = b.x - a.x;
  return interpSegment(a, b, dx > 1e-9 ? (clampedX - a.x) / dx : 0, geom.totalDistM, geom.startDistM || 0);
}

export function evaluatePolylineYAtX(geom, svgX) {
  const hit = sampleProfileAtX(geom, svgX);
  return hit ? hit.y : null;
}

export function formatRoutePlanDist(distM) {
  const v = Math.max(0, Number(distM) || 0);
  return v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + ' km' : Math.round(v) + ' m';
}

export function formatRoutePlanDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '';
  const mins = Math.max(1, Math.round(n / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? '~' + h + 'h ' + String(m).padStart(2, '0') + 'm' : '~' + m + ' min';
}

export function formatRouteProfileReadout(sample) {
  if (!sample) return '';
  const distTxt = sample.distM >= 1000 ? (sample.distM / 1000).toFixed(1) + ' km' : Math.round(sample.distM) + ' m';
  const eleTxt = sample.elevM != null && Number.isFinite(sample.elevM) ? Math.round(sample.elevM) + ' m' : '—';
  const pct = Number.isFinite(sample.slopePct) ? Math.round(sample.slopePct) : 0;
  const pctTxt = pct > 0 ? '+' + pct + '%' : (pct < 0 ? MINUS + Math.abs(pct) + '%' : '0%');
  return distTxt + ' · ' + eleTxt + ' · ' + pctTxt;
}

export function resolveNextRoutePlanMode(currentMode) {
  return currentMode === 'offtrail' ? 'trail' : 'offtrail';
}

