// ViaPeak — Cartographic compass protractor & live heading ray SVG geometry

/**
 * Generates adaptive SVG geometry for a cartographic compass protractor
 * around a radius circle of pixel radius `pxRadius`.
 * Automatically scales tick/label density by zoom so marks never collide.
 */
export function buildProtractorSpec(pxRadius, opts) {
  const r = Number(pxRadius);
  if (!Number.isFinite(r) || r < 14 || r > 1400) return null;
  const o = opts || {};

  let tier = 'full';
  let tickStepDeg = 5;
  let showDegrees = true;
  let showIntercardinals = true;
  let showHalfRing = true;
  let showAxes = true;
  let padPx = 44;

  if (r < 34) {
    tier = 'minimal';
    tickStepDeg = 90;
    showDegrees = false;
    showIntercardinals = false;
    showHalfRing = false;
    showAxes = false;
    padPx = 24;
  } else if (r < 70) {
    tier = 'compact';
    tickStepDeg = 30;
    showDegrees = false;
    showIntercardinals = false;
    showHalfRing = false;
    showAxes = true;
    padPx = 30;
  } else if (r < 115) {
    tier = 'medium';
    tickStepDeg = 10;
    showDegrees = true;
    showIntercardinals = false;
    showHalfRing = true;
    showAxes = true;
    padPx = 39;
  }

  const cx = Math.ceil(r + padPx);
  const cy = cx;
  const size = cx * 2;
  const ptAt = (radLen, deg) => {
    const a = (deg * Math.PI) / 180;
    return { x: +(cx + radLen * Math.sin(a)).toFixed(2), y: +(cy - radLen * Math.cos(a)).toFixed(2) };
  };

  const ticks = [];
  for (let deg = 0; deg < 360; deg += tickStepDeg) {
    let kind = 'minor';
    let inner = r - 3.5;
    let outer = r + 0.5;
    if (deg % 90 === 0) {
      kind = 'cardinal';
      inner = r - (r < 50 ? 6 : 10);
      outer = r + 4;
    } else if (deg % 30 === 0) {
      kind = 'major';
      inner = r - (r < 50 ? 5 : 7.5);
      outer = r + 3;
    } else if (deg % 10 === 0) {
      kind = 'mid';
      inner = r - 5.5;
      outer = r + 1.5;
    }
    const p1 = ptAt(inner, deg);
    const p2 = ptAt(outer, deg);
    ticks.push({ deg, kind, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
  }

  const labels = [];
  const cardinals = [
    { deg: 0, text: 'N', kind: 'north' },
    { deg: 90, text: 'E', kind: 'cardinal' },
    { deg: 180, text: 'S', kind: 'cardinal' },
    { deg: 270, text: 'W', kind: 'cardinal' }
  ];
  const cardDist = r + (tier === 'minimal' ? 13 : 20);
  for (let i = 0; i < cardinals.length; i++) {
    const c = cardinals[i];
    if (tier === 'minimal' && c.deg !== 0) continue;
    const p = ptAt(cardDist, c.deg);
    labels.push({ deg: c.deg, text: c.text, kind: c.kind, x: p.x, y: p.y });
  }

  if (showDegrees) {
    const degDist = r + (tier === 'medium' ? 19 : 23);
    for (let deg = 30; deg < 360; deg += 30) {
      if (deg % 90 === 0) continue;
      const p = ptAt(degDist, deg);
      labels.push({ deg, text: deg + '°', kind: 'degree', x: p.x, y: p.y });
    }
  }

  if (showIntercardinals) {
    const inter = [
      { deg: 45, text: 'NE' },
      { deg: 135, text: 'SE' },
      { deg: 225, text: 'SW' },
      { deg: 315, text: 'NW' }
    ];
    const interDist = r - 19;
    for (let i = 0; i < inter.length; i++) {
      const p = ptAt(interDist, inter[i].deg);
      labels.push({ deg: inter[i].deg, text: inter[i].text, kind: 'intercardinal', x: p.x, y: p.y });
    }
  }

  // Crisp North pointer triangle sitting on outer rim at 0°
  const nTip = ptAt(r + 8.5, 0);
  const nBaseL = ptAt(r + 1.5, -2.6);
  const nBaseR = ptAt(r + 1.5, 2.6);
  const northTri = nTip.x + ',' + nTip.y + ' ' + nBaseL.x + ',' + nBaseL.y + ' ' + nBaseR.x + ',' + nBaseR.y;

  let edgeSpoke = null;
  if (o.edgeBearingDeg != null && Number.isFinite(Number(o.edgeBearingDeg))) {
    const ed = ((Number(o.edgeBearingDeg) % 360) + 360) % 360;
    const pEnd = ptAt(r, ed);
    const pLbl = ptAt(r * 0.56, ed);
    edgeSpoke = {
      deg: ed,
      x1: cx,
      y1: cy,
      x2: pEnd.x,
      y2: pEnd.y,
      labelX: pLbl.x,
      labelY: pLbl.y,
      text: Math.round(ed) + '°'
    };
  }

  return {
    tier,
    pxRadius: r,
    cx,
    cy,
    size,
    padPx,
    showHalfRing,
    halfRadius: +(r * 0.5).toFixed(2),
    showAxes,
    northTri,
    ticks,
    labels,
    edgeSpoke
  };
}

/**
 * Computes SVG coordinates and normalized bearing text for the live compass
 * heading sightline ray inside the radius protractor.
 */
export function calcHeadingRayGeometry(cx, cy, pxRadius, headingDeg) {
  const cX = Number(cx), cY = Number(cy), r = Number(pxRadius), h = Number(headingDeg);
  if (!Number.isFinite(cX) || !Number.isFinite(cY) || !Number.isFinite(r) || r <= 0 || !Number.isFinite(h)) {
    return null;
  }
  const angleNorm = ((h % 360) + 360) % 360;
  const rounded = Math.round(angleNorm) % 360;
  const radA = (angleNorm * Math.PI) / 180;
  const tipDist = Math.max(4, r - 2);
  const lblDist = r * 0.62;
  return {
    deg: +angleNorm.toFixed(2),
    angleNorm,
    rounded,
    tipX: +(cX + tipDist * Math.sin(radA)).toFixed(2),
    tipY: +(cY - tipDist * Math.cos(radA)).toFixed(2),
    labelX: +(cX + lblDist * Math.sin(radA)).toFixed(2),
    labelY: +(cY - lblDist * Math.cos(radA)).toFixed(2),
    text: rounded + '°'
  };
}
