// ViaPeak — Pure Bearing Presentation Math (Level 4: pure browser-free ESM, <= 200 lines)
// Field Swiss Instrument copy, zero-duplication Glance/Deep subtitles, clean Nazad/LOS/No-DEM/No-GPS guards.

import { formatBearingDist, formatDeclination } from './bearing-calc.js';
import { isValidPointCoords, isValidGpsFix, parseStrictFiniteNum, parseValidElevM } from './point-info-present.js';
import { mt } from './tools-i18n.js';

export const BEARING_LOS_MIN_DIST_M = 60;
export const BEARING_LOS_MAX_DIST_M = 30000;

const MINUS = '\u2212';

/**
 * Formats signed numeric metric with typographic minus ('−') and '+' for >= 0.
 */
export function formatBearingSigned(val, unit = '', decimals = 0) {
  const n = parseStrictFiniteNum(val);
  if (n === null) return '—';
  const d = Math.max(0, Math.min(3, Math.round(Number(decimals) || 0)));
  const factor = Math.pow(10, d);
  const rounded = Math.round(n * factor) / factor;
  const sign = rounded < 0 ? MINUS : '+';
  const body = d > 0 ? Math.abs(rounded).toFixed(d) : String(Math.abs(Math.round(rounded)));
  return sign + body + unit;
}

/**
 * Hero line for ready Azimut card: '261° W · 1.61 km' (zero DEM badge, zero duplicate back-azimuth).
 */
export function buildBearingHeroText(metrics) {
  if (!metrics || typeof metrics !== 'object') return '—';
  const az = typeof metrics.trueAzText === 'string' && metrics.trueAzText ? metrics.trueAzText : null;
  const distM = parseStrictFiniteNum(metrics.distM);
  const distStr = typeof metrics.distText === 'string' && metrics.distText && metrics.distText !== '—'
    ? metrics.distText
    : (distM !== null && distM >= 0 ? formatBearingDist(distM) : null);
  if (!az || !distStr) return '—';
  const dir = typeof metrics.cardinal === 'string' && metrics.cardinal && metrics.cardinal !== '—'
    ? ' ' + metrics.cardinal
    : '';
  return az + dir + ' · ' + distStr;
}

/**
 * Clean LOS pill model for data-los="clear|blocked|nodem" (zero '(DEM Z12)' or zoom tags).
 */
export function buildBearingLosPill(los, opts = {}) {
  const lang = opts.lang || 'bs';
  if (los && typeof los === 'object' && typeof los.visible === 'boolean') {
    if (los.visible) {
      const vis = mt('b.visible', lang);
      return { state: 'clear', text: vis, shortText: vis };
    }
    const obsM = parseStrictFiniteNum(los.obstructionDistM);
    if (obsM !== null && obsM >= 0) {
      const distStr = formatBearingDist(obsM);
      return { state: 'blocked', text: mt('b.blockedDist', lang, { dist: distStr }), shortText: mt('b.blockedShort', lang, { dist: distStr }) };
    }
    const blk = mt('b.blocked', lang);
    return { state: 'blocked', text: blk, shortText: blk };
  }
  const hasDem = Boolean(opts.hasDem);
  const distM = parseStrictFiniteNum(opts.distM);
  if (hasDem && distM !== null && (distM < BEARING_LOS_MIN_DIST_M || distM > BEARING_LOS_MAX_DIST_M)) {
    return { state: 'nodem', text: mt('b.losRange', lang), shortText: null };
  }
  return { state: 'nodem', text: mt('m.noDem', lang), shortText: null };
}

export function buildBearingGlanceSub(metrics, los = null, opts = {}) {
  const lang = opts.lang || 'bs';
  const prefix = opts.originMode === 'gps' ? mt('b.gpsToPt', lang) : mt('b.aToB', lang);
  if (!metrics || typeof metrics !== 'object') return prefix;
  const parts = [prefix];
  if (typeof metrics.magAzText === 'string' && metrics.magAzText) {
    parts.push('Mag ' + metrics.magAzText);
  }
  const eA = parseValidElevM(metrics.elevA);
  const eB = parseValidElevM(metrics.elevB);
  const dE = parseStrictFiniteNum(metrics.deltaElevM);
  const hasElev = eA !== null && eB !== null && dE !== null;
  if (hasElev) {
    parts.push(formatBearingSigned(dE, ' m', 0));
  }
  const losPill = buildBearingLosPill(los, { hasDem: opts.hasDem ?? hasElev, distM: metrics.distM, lang });
  if (losPill.shortText) parts.push(losPill.shortText);
  return parts.join(' · ');
}

export function buildBearingDeepSub(metrics, originMode = 'manual', lang = 'bs') {
  const prefix = originMode === 'gps' ? mt('b.gpsToPt', lang) : mt('b.aToB', lang);
  if (!metrics || typeof metrics !== 'object') return prefix;
  let decl = typeof metrics.declText === 'string' && metrics.declText.trim() ? metrics.declText.trim() : null;
  if (!decl) {
    const declDeg = parseStrictFiniteNum(metrics.declDeg);
    if (declDeg !== null) decl = formatDeclination(declDeg);
  }
  return decl ? (prefix + ' · ' + mt('b.decl', lang, { val: decl })) : prefix;
}

export function buildBearingBoxes(metrics, opts = {}) {
  const lang = opts.lang || 'bs';
  const trueLbl = mt('b.trueLbl', lang);
  const magLbl = mt('b.magLbl', lang);
  const elevLbl = mt('b.elevLbl', lang);
  if (!metrics || typeof metrics !== 'object' || opts.waitingGps) {
    const wait = mt('b.waitGps', lang);
    const subFallback = opts.waitingGps ? wait : '—';
    return {
      trueBox: { label: trueLbl, value: '—', sub: subFallback },
      magBox: { label: magLbl, value: '—', sub: subFallback },
      elevBox: { label: elevLbl, value: '—', sub: opts.waitingGps ? wait : mt('m.noDem', lang) }
    };
  }
  const dir = typeof metrics.cardinal === 'string' && metrics.cardinal && metrics.cardinal !== '—' ? ' ' + metrics.cardinal : '';
  const backDir = typeof metrics.backCardinal === 'string' && metrics.backCardinal && metrics.backCardinal !== '—' ? ' ' + metrics.backCardinal : '';
  const trueVal = (metrics.trueAzText || '—') + (metrics.trueAzText ? dir : '');
  const backSub = metrics.backAzText ? mt('b.back', lang, { val: metrics.backAzText + backDir }) : '—';
  const magVal = metrics.magAzText || '—';
  const magBackSub = metrics.magBackAzText ? mt('b.back', lang, { val: metrics.magBackAzText }) : '—';

  const eA = parseValidElevM(metrics.elevA);
  const eB = parseValidElevM(metrics.elevB);
  const dE = parseStrictFiniteNum(metrics.deltaElevM);
  const hasEl = eA !== null && eB !== null && dE !== null;

  return {
    trueBox: { label: trueLbl, value: trueVal, sub: backSub },
    magBox: { label: magLbl, value: magVal, sub: magBackSub },
    elevBox: hasEl
      ? { label: elevLbl, value: formatBearingSigned(dE, ' m', 0), sub: Math.round(eA) + ' → ' + Math.round(eB) + ' m' }
      : { label: elevLbl, value: '—', sub: mt('m.noDem', lang) }
  };
}

export function buildBearingStrip(metrics, los = null, opts = {}) {
  const lang = opts.lang || 'bs';
  if (!metrics || typeof metrics !== 'object' || opts.waitingGps) {
    return { leftText: '—', losState: 'nodem', losText: mt('m.noDem', lang) };
  }
  const eA = parseValidElevM(metrics.elevA);
  const eB = parseValidElevM(metrics.elevB);
  const distM = parseStrictFiniteNum(metrics.distM);
  const gDeg = parseStrictFiniteNum(metrics.gradeDeg);
  const gPct = parseStrictFiniteNum(metrics.gradePct);
  const hasElev = eA !== null && eB !== null;
  const hasSlope = hasElev && distM !== null && distM >= 1 && gDeg !== null && gPct !== null;

  let leftText;
  if (hasSlope) {
    const slope3d = (typeof metrics.slopeDistText === 'string' && metrics.slopeDistText && metrics.slopeDistText !== '—')
      ? metrics.slopeDistText
      : formatBearingDist(Math.hypot(distM, eB - eA));
    leftText = mt('b.slopeStrip', lang, { deg: formatBearingSigned(gDeg, '°', 1), pct: formatBearingSigned(gPct, '%', 0), d3: slope3d });
  } else {
    const d2 = (typeof metrics.distText === 'string' && metrics.distText && metrics.distText !== '—')
      ? metrics.distText
      : (distM !== null && distM >= 0 ? formatBearingDist(distM) : '—');
    leftText = d2 === '—' ? '—' : ('2D ' + d2);
  }

  const losPill = buildBearingLosPill(los, { hasDem: opts.hasDem ?? hasElev, distM, lang });
  return { leftText, losState: losPill.state, losText: losPill.text };
}

export function buildBearingPresentation(input = {}) {
  const lang = input.lang || 'bs';
  const originMode = input.originMode === 'gps' ? 'gps' : 'manual';
  const hasGps = Boolean(input.hasGps);
  const ptAValid = originMode === 'gps' ? isValidGpsFix(input.ptA) : isValidPointCoords(input.ptA);
  const ptBValid = isValidPointCoords(input.ptB);
  const elevA = parseValidElevM(input.elevA);
  const metrics = input.metrics && typeof input.metrics === 'object' ? input.metrics : null;
  const los = input.los && typeof input.los === 'object' ? input.los : null;

  if (originMode === 'gps' && (!hasGps || !ptAValid)) {
    return {
      stage: ptBValid ? 'ready' : 'pick-a',
      originMode: 'gps',
      waitingGps: true,
      heroText: mt('b.waitGps', lang),
      glanceSub: ptBValid ? mt('b.gpsManualAvail', lang) : mt('b.pickAManualOrGps', lang),
      deepSub: mt('b.gpsToPt', lang),
      boxes: buildBearingBoxes(null, { waitingGps: true, lang }),
      strip: buildBearingStrip(null, null, { waitingGps: true, lang })
    };
  }

  if (!ptAValid) {
    return {
      stage: 'pick-a',
      originMode: 'manual',
      waitingGps: !hasGps,
      heroText: hasGps ? mt('b.pointA', lang) : mt('b.waitGps', lang),
      glanceSub: hasGps ? mt('b.pickA', lang) : mt('b.pickAManual', lang),
      deepSub: mt('b.aToB', lang),
      boxes: buildBearingBoxes(null, { waitingGps: !hasGps, lang }),
      strip: buildBearingStrip(null, null, { waitingGps: !hasGps, lang })
    };
  }

  if (!ptBValid || !metrics) {
    const isGps = originMode === 'gps';
    const meta = isGps
      ? (elevA !== null ? 'GPS · ' + Math.round(elevA) + ' m' : mt('b.myLoc', lang))
      : (elevA !== null ? 'A · ' + Math.round(elevA) + ' m' : Number(input.ptA.lat).toFixed(4) + ', ' + Number(input.ptA.lng).toFixed(4));
    return {
      stage: 'pick-b',
      originMode,
      waitingGps: false,
      heroText: isGps ? mt('b.gpsToPt', lang) : mt('b.pointASet', lang),
      glanceSub: mt('b.pickB', lang, { meta }),
      deepSub: isGps ? mt('b.gpsToPt', lang) : mt('b.aToB', lang),
      boxes: buildBearingBoxes(null, { lang }),
      strip: buildBearingStrip(null, null, { lang })
    };
  }

  const hasElev = parseValidElevM(metrics.elevA) !== null && parseValidElevM(metrics.elevB) !== null;
  const hasDem = input.hasDem !== undefined ? Boolean(input.hasDem) : hasElev;
  return {
    stage: 'ready',
    originMode,
    waitingGps: false,
    heroText: buildBearingHeroText(metrics),
    glanceSub: buildBearingGlanceSub(metrics, los, { originMode, hasDem, lang }),
    deepSub: buildBearingDeepSub(metrics, originMode, lang),
    boxes: buildBearingBoxes(metrics, { lang }),
    strip: buildBearingStrip(metrics, los, { hasDem, lang })
  };
}

export function formatBearingSummaryCopyText(metrics, ptA, ptB, los = null, lang = 'bs') {
  if (!metrics || typeof metrics !== 'object') return '';
  const card = metrics.cardinal ? ' ' + metrics.cardinal : '';
  const backCard = metrics.backCardinal ? ' ' + metrics.backCardinal : '';
  const lines = [
    mt('b.copyHdr', lang, { trueAz: metrics.trueAzText || '—', card, magAz: metrics.magAzText || '—', decl: metrics.declText || '—' }),
    mt('b.copyBack', lang, { backAz: metrics.backAzText || '—', backCard, magBack: metrics.magBackAzText || '—' }),
    mt('b.copyDist', lang, { d2: metrics.distText || '—', d3: metrics.slopeDistText ? (' (3D ' + metrics.slopeDistText + ')') : '' })
  ];
  const eA = parseValidElevM(metrics.elevA), eB = parseValidElevM(metrics.elevB), dE = parseStrictFiniteNum(metrics.deltaElevM);
  if (eA !== null && eB !== null && dE !== null) {
    const gDeg = parseStrictFiniteNum(metrics.gradeDeg), gPct = parseStrictFiniteNum(metrics.gradePct);
    lines.push(mt('b.copyElev', lang, {
      eA: Math.round(eA), eB: Math.round(eB),
      dE: formatBearingSigned(dE, ' m', 0),
      gDeg: gDeg !== null ? formatBearingSigned(gDeg, '', 1) : '0.0',
      gPct: gPct !== null ? formatBearingSigned(gPct, '', 0) : '0'
    }));
  }
  if (los && typeof los.visible === 'boolean') {
    lines.push(los.visible
      ? mt('b.copyLosClear', lang, { m: Math.round(parseStrictFiniteNum(los.minClearanceM) || 0) })
      : mt('b.copyLosBlocked', lang, { dist: formatBearingDist(parseStrictFiniteNum(los.obstructionDistM) || 0) }));
  }
  if (isValidPointCoords(ptA) && isValidPointCoords(ptB)) {
    lines.push('A: ' + Number(ptA.lat).toFixed(5) + ', ' + Number(ptA.lng).toFixed(5) + ' → B: ' + Number(ptB.lat).toFixed(5) + ', ' + Number(ptB.lng).toFixed(5));
  }
  return lines.join('\n');
}
