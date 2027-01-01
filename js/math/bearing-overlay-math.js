// ViaPeak — Pure Bearing Screen-Space Arrow & Top-Label Geometry (Level 0, browser-free ESM)
// Zero DOM/storage/fetch/top-level await. Re-exported through hike-math.js.

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

/**
 * Normalizes a screen-space segment vector (dx, dy) into a readable label rotation angle
 * strictly within (-90, 90] degrees so text is never upside-down.
 */
export function normalizeScreenLabelAngleDeg(dx, dy) {
  const x = Number(dx);
  const y = Number(dy);
  if (!Number.isFinite(x) || !Number.isFinite(y) || (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9)) {
    return 0;
  }
  let deg = Math.atan2(y, x) * RAD2DEG;
  while (deg <= -90) deg += 180;
  while (deg > 90) deg -= 180;
  return Math.abs(deg) < 1e-9 ? 0 : deg;
}

/**
 * Computes screen-space rotation for the red arrowhead at B and top-end label placement
 * relative to point B, aligned with segment A -> B without overlapping the arrow or point A.
 */
export function computeBearingArrowAndLabelPlacement(pA, pB, opts = {}) {
  const ax = pA ? Number(pA.x) : NaN;
  const ay = pA ? Number(pA.y) : NaN;
  const bx = pB ? Number(pB.x) : NaN;
  const by = pB ? Number(pB.y) : NaN;
  if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(bx) || !Number.isFinite(by)) {
    return {
      visible: false,
      lenPx: 0,
      arrowAngleDeg: -90,
      labelAngleDeg: 0,
      backFromBPx: 0,
      perpOffsetPx: 0,
      offsetFromBPx: { x: 0, y: 0 },
      labelScreenPt: { x: 0, y: 0 }
    };
  }

  const dx = bx - ax;
  const dy = by - ay;
  const lenPx = Math.hypot(dx, dy);
  const minSpanPx = Number.isFinite(Number(opts.minSpanPx)) ? Number(opts.minSpanPx) : 44;
  if (lenPx < 1e-3) {
    return {
      visible: false,
      lenPx: 0,
      arrowAngleDeg: -90,
      labelAngleDeg: 0,
      backFromBPx: 0,
      perpOffsetPx: 0,
      offsetFromBPx: { x: 0, y: 0 },
      labelScreenPt: { x: bx, y: by }
    };
  }

  const arrowAngleDeg = Math.atan2(dy, dx) * RAD2DEG;
  const labelAngleDeg = normalizeScreenLabelAngleDeg(dx, dy);
  const ux = dx / lenPx;
  const uy = dy / lenPx;

  const halfW = Number.isFinite(Number(opts.labelHalfWidthPx))
    ? Math.max(24, Math.min(84, Number(opts.labelHalfWidthPx)))
    : 44;
  const tipGapPx = Number.isFinite(Number(opts.tipGapPx)) ? Math.max(12, Number(opts.tipGapPx)) : 18;
  const basePerpPx = Number.isFinite(Number(opts.perpOffsetPx)) ? Number(opts.perpOffsetPx) : 16;

  // Place label near the top end (B), safely backed off from the arrowhead and clamped on short lines.
  const idealBackPx = halfW + tipGapPx;
  const tightLine = lenPx < idealBackPx + 36;
  const backFromBPx = tightLine
    ? Math.min(idealBackPx, lenPx * 0.44)
    : idealBackPx;
  const perpOffsetPx = tightLine ? Math.max(basePerpPx, 20) : basePerpPx;

  // Reading-frame "up" normal (ry, -rx) floats the label cleanly above/beside the line in screen coords.
  const rad = labelAngleDeg * DEG2RAD;
  const rx = Math.cos(rad);
  const ry = Math.sin(rad);
  const nx = ry;
  const ny = -rx;

  const ox = -ux * backFromBPx + nx * perpOffsetPx;
  const oy = -uy * backFromBPx + ny * perpOffsetPx;

  return {
    visible: lenPx >= minSpanPx,
    lenPx,
    arrowAngleDeg,
    labelAngleDeg,
    backFromBPx,
    perpOffsetPx,
    offsetFromBPx: { x: ox, y: oy },
    labelScreenPt: { x: bx + ox, y: by + oy }
  };
}

/**
 * Shared screen-space segment orientation from projected points pA -> pB.
 * - rawDeg: atan2(dy, dx) in degrees, strictly (-180, +180]
 * - pointsRight: true iff rawDeg is in (-90, +90] (rightward half-plane, stable at ±90°)
 * - normDeg: readable L->R rotation strictly in (-90, +90]
 */
export function computeScreenAxisOrientation(pA, pB) {
  const ax = pA ? Number(pA.x) : NaN;
  const ay = pA ? Number(pA.y) : NaN;
  const bx = pB ? Number(pB.x) : NaN;
  const by = pB ? Number(pB.y) : NaN;
  if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(bx) || !Number.isFinite(by)) {
    return { valid: false, lenPx: 0, rawDeg: 0, pointsRight: true, normDeg: 0 };
  }
  const dx = bx - ax;
  const dy = by - ay;
  const lenPx = Math.hypot(dx, dy);
  if (lenPx < 1e-3) {
    return { valid: false, lenPx: 0, rawDeg: 0, pointsRight: true, normDeg: 0 };
  }
  let rawDeg = Math.atan2(dy, dx) * RAD2DEG;
  if (Math.abs(rawDeg) < 1e-9) rawDeg = 0;
  const pointsRight = rawDeg > -90 && rawDeg <= 90;
  let normDeg = pointsRight ? rawDeg : (rawDeg > 90 ? rawDeg - 180 : rawDeg + 180);
  if (Math.abs(normDeg) < 1e-9) normDeg = 0;
  return { valid: true, lenPx, rawDeg, pointsRight, normDeg };
}

/**
 * Computes aligned Measure segment pill rotation and zoom-out crowding visibility.
 * Hides non-destructively when screen segment length < cachedPillWidth + 28px.
 */
export function computeMeasureSegmentPillLayout(pA, pB, pillWidthPx = 56, opts = {}) {
  const ori = computeScreenAxisOrientation(pA, pB);
  const pillW = Number.isFinite(Number(pillWidthPx)) && Number(pillWidthPx) > 0 ? Number(pillWidthPx) : 56;
  const marginPx = Number.isFinite(Number(opts.marginPx)) ? Math.max(0, Number(opts.marginPx)) : 28;
  return {
    valid: ori.valid,
    lenPx: ori.lenPx,
    rawDeg: ori.rawDeg,
    normDeg: ori.normDeg,
    pointsRight: ori.pointsRight,
    hidden: !ori.valid || ori.lenPx < (pillW + marginPx)
  };
}

/**
 * Computes integrated Bearing arrow-pill layout anchored with its red tip at point B.
 * - side: 'right' when pointsRight (pill extends left of B, red tip on right at B),
 *         'left' otherwise (red tip on left at B, pill extends right of B).
 * - compact: true when screen line length < cachedPillWidth + 44px (text hides, red tip stays at B).
 */
export function computeBearingArrowPillLayout(pA, pB, pillWidthPx = 92, opts = {}) {
  const ori = computeScreenAxisOrientation(pA, pB);
  const pillW = Number.isFinite(Number(pillWidthPx)) && Number(pillWidthPx) > 0 ? Number(pillWidthPx) : 92;
  const marginPx = Number.isFinite(Number(opts.marginPx)) ? Math.max(0, Number(opts.marginPx)) : 44;
  return {
    valid: ori.valid,
    lenPx: ori.lenPx,
    rawDeg: ori.rawDeg,
    normDeg: ori.normDeg,
    pointsRight: ori.pointsRight,
    side: ori.pointsRight ? 'right' : 'left',
    compact: !ori.valid || ori.lenPx < (pillW + marginPx)
  };
}

