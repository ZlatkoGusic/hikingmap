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
