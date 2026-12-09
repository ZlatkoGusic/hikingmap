// ViaPeak — Roundabout exit angle computation & SVG icon geometry (Layer 0, zero imports)

/**
 * Snaps a raw clockwise exit angle (-180..180, 0 = straight ahead, +90 = right,
 * -90 = left, 180 = U-turn) to clean 45-degree roundabout compass directions.
 */
export function snapRoundaboutAngle(rawDeg) {
  const d = Number(rawDeg);
  if (!Number.isFinite(d)) return null;
  const norm = (((d % 360) + 540) % 360) - 180; // [-180, 180)
  const snapped = Math.round(norm / 45) * 45;
  if (snapped === -180 || snapped === 180) return 180;
  return snapped === 0 ? 0 : snapped;
}

/**
 * Computes the true geometric roundabout exit direction (clockwise degrees
 * relative to entry heading, snapped to 45° steps: 0=straight, +90=right,
 * -90=left, 180=U-turn) from the route polyline approaching `enterIdx` and
 * leaving `exitIdx`. Skips immediate ~5m yield-line flare when enough road
 * geometry is present.
 */
export function calcRoundaboutExitAngle(pts, enterIdx, exitIdx) {
  if (!Array.isArray(pts) || pts.length < 3) return null;
  const n = pts.length;
  const eIdx = Math.max(0, Math.min(n - 1, Number(enterIdx) || 0));
  const xIdx = Math.max(eIdx, Math.min(n - 1, Number(exitIdx) || eIdx));

  const dM = (p1, p2) => {
    const dLat = (p2.lat - p1.lat) * 111320;
    const dLng = (p2.lng - p1.lng) * 111320 * Math.cos(((p1.lat + p2.lat) * 0.5 * Math.PI) / 180);
    return Math.hypot(dLat, dLng);
  };
  const brg = (a, b) => {
    const r = Math.PI / 180;
    const dLng = (b.lng - a.lng) * r;
    const la1 = a.lat * r, la2 = b.lat * r;
    const y = Math.sin(dLng) * Math.cos(la2);
    const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLng);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  };

  // Walk backward from enterIdx (~28m) to capture true approach bearing
  let iPrev = eIdx, iEnterRef = eIdx, accIn = 0;
  while (iPrev > 0 && accIn < 28) {
    const step = dM(pts[iPrev - 1], pts[iPrev]);
    accIn += step;
    iPrev--;
    if (iEnterRef === eIdx && accIn >= 5 && accIn < 18) iEnterRef = iPrev;
  }
  if (iEnterRef <= iPrev || dM(pts[iPrev], pts[iEnterRef]) < 6) iEnterRef = eIdx;

  // Walk forward from exitIdx (~28m) to capture true exit bearing
  let iNext = xIdx, iExitRef = xIdx, accOut = 0;
  while (iNext < n - 1 && accOut < 28) {
    const step = dM(pts[iNext], pts[iNext + 1]);
    accOut += step;
    iNext++;
    if (iExitRef === xIdx && accOut >= 5 && accOut < 18) iExitRef = iNext;
  }
  if (iExitRef >= iNext || dM(pts[iExitRef], pts[iNext]) < 6) iExitRef = xIdx;

  if (iPrev === iEnterRef || iExitRef === iNext) return null;
  if (dM(pts[iPrev], pts[iEnterRef]) < 2 || dM(pts[iExitRef], pts[iNext]) < 2) return null;

  const bIn = brg(pts[iPrev], pts[iEnterRef]);
  const bOut = brg(pts[iExitRef], pts[iNext]);
  const delta = (((bOut - bIn) % 360) + 540) % 360 - 180;
  return snapRoundaboutAngle(delta);
}

/**
 * Builds crisp SVG geometry for a right-hand-traffic (CCW) roundabout icon in a
 * 28x28 viewBox using the true exit direction (`exitAngleDeg`, clockwise from
 * straight ahead = 0°), falling back to standard 4-arm exit angles when absent.
 */
export function buildRoundaboutIconSpec(exitNo, exitAngleDeg) {
  const ex = Math.max(1, Math.min(9, Math.round(Number(exitNo) || 1)));
  let angleDeg = exitAngleDeg != null && Number.isFinite(Number(exitAngleDeg))
    ? snapRoundaboutAngle(Number(exitAngleDeg))
    : null;
  if (angleDeg == null) {
    angleDeg = ex === 1 ? 90 : ex === 2 ? 0 : ex === 3 ? -90 : 180;
  }

  const r2 = v => Math.round(v * 100) / 100;
  const cx = 14, cy = 14, r = 6.4;

  if (angleDeg === 180) {
    // U-turn roundabout: enter cleanly right of bottom center, loop CCW almost full
    // circle around the ring, and exit straight down on the left side with clear spacing.
    const enA = (152 * Math.PI) / 180;
    const exA = (-152 * Math.PI) / 180;
    const enX = r2(cx + r * Math.sin(enA));
    const enY = r2(cy - r * Math.cos(enA));
    const exX = r2(cx + r * Math.sin(exA));
    const exY = r2(cy - r * Math.cos(exA));
    const tipX = exX, tipY = 25.8;
    return {
      exitNo: ex,
      angleDeg: 180,
      cx,
      cy,
      r,
      entryPath: `M${enX} 26.2L${enX} ${enY}`,
      arcPath: `M${enX} ${enY}A${r} ${r} 0 1 0 ${exX} ${exY}`,
      stemPath: `M${exX} ${exY}L${tipX} ${tipY}`,
      headPath: `M${r2(tipX - 2.2)} ${r2(tipY - 2.6)}L${tipX} ${tipY}L${r2(tipX + 2.2)} ${r2(tipY - 2.6)}`
    };
  }

  const rad = (angleDeg * Math.PI) / 180;
  const ux = Math.sin(rad);
  const uy = -Math.cos(rad);
  const px = -uy;
  const py = ux;

  const startX = cx;
  const startY = r2(cy + r);
  const endX = r2(cx + r * ux);
  const endY = r2(cy + r * uy);

  const isDiag = Math.abs(angleDeg) % 90 !== 0;
  const rTip = isDiag ? 12.6 : 12.1;
  const tipX = r2(cx + rTip * ux);
  const tipY = r2(cy + rTip * uy);

  const wLen = 2.9, wHalf = 2.3;
  const w1X = r2(tipX - wLen * ux + wHalf * px);
  const w1Y = r2(tipY - wLen * uy + wHalf * py);
  const w2X = r2(tipX - wLen * ux - wHalf * px);
  const w2Y = r2(tipY - wLen * uy - wHalf * py);

  const ccwSpan = (((180 - angleDeg) % 360) + 360) % 360;
  const largeArc = ccwSpan > 180 ? 1 : 0;

  return {
    exitNo: ex,
    angleDeg,
    cx,
    cy,
    r,
    entryPath: `M${cx} 26.2L${startX} ${startY}`,
    arcPath: `M${startX} ${startY}A${r} ${r} 0 ${largeArc} 0 ${endX} ${endY}`,
    stemPath: `M${endX} ${endY}L${tipX} ${tipY}`,
    headPath: `M${w1X} ${w1Y}L${tipX} ${tipY}L${w2X} ${w2Y}`
  };
}
