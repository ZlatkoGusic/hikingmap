// ViaPeak — Pure Bearing Presentation Math (Level 4: pure browser-free ESM, <= 200 lines)
// Field Swiss Instrument copy, zero-duplication Glance/Deep subtitles, clean Nazad/LOS/No-DEM/No-GPS guards.

import { formatBearingDist, formatDeclination } from './bearing-calc.js';
import { isValidPointCoords, isValidGpsFix, parseStrictFiniteNum, parseValidElevM } from './point-info-present.js';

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
  if (los && typeof los === 'object' && typeof los.visible === 'boolean') {
    if (los.visible) {
      return { state: 'clear', text: 'Vidljivo', shortText: 'Vidljivo' };
    }
    const obsM = parseStrictFiniteNum(los.obstructionDistM);
    if (obsM !== null && obsM >= 0) {
      const distStr = formatBearingDist(obsM);
      return { state: 'blocked', text: 'Zaklonjeno · ' + distStr, shortText: 'Zaklonjeno ' + distStr };
    }
    return { state: 'blocked', text: 'Zaklonjeno', shortText: 'Zaklonjeno' };
  }
  const hasDem = Boolean(opts.hasDem);
  const distM = parseStrictFiniteNum(opts.distM);
  if (hasDem && distM !== null && (distM < BEARING_LOS_MIN_DIST_M || distM > BEARING_LOS_MAX_DIST_M)) {
    return { state: 'nodem', text: 'LOS 60 m–30 km', shortText: null };
  }
  return { state: 'nodem', text: 'Bez DEM-a', shortText: null };
}

/**
 * Rich 1-line Glance subtitle: 'GPS → Tačka · Mag 255° · +421 m · Zaklonjeno 321 m'
 * Omits elevation and LOS cleanly when DEM is missing.
 */
export function buildBearingGlanceSub(metrics, los = null, opts = {}) {
  const prefix = opts.originMode === 'gps' ? 'GPS → Tačka' : 'A → B';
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
  const losPill = buildBearingLosPill(los, { hasDem: opts.hasDem ?? hasElev, distM: metrics.distM });
  if (losPill.shortText) {
    parts.push(losPill.shortText);
  }
  return parts.join(' · ');
}

/**
 * Deep Dive subtitle (zero duplication of boxes below): 'GPS → Tačka · Dekl. +5.2° E' or 'A → B · Dekl. +5.2° E'.
 */
export function buildBearingDeepSub(metrics, originMode = 'manual') {
  const prefix = originMode === 'gps' ? 'GPS → Tačka' : 'A → B';
  if (!metrics || typeof metrics !== 'object') return prefix;
  let decl = typeof metrics.declText === 'string' && metrics.declText.trim() ? metrics.declText.trim() : null;
  if (!decl) {
    const declDeg = parseStrictFiniteNum(metrics.declDeg);
    if (declDeg !== null) decl = formatDeclination(declDeg);
  }
  return decl ? (prefix + ' · Dekl. ' + decl) : prefix;
}

/**
 * Builds the 3 static metric boxes: Pravi, Magnetni, Visina.
 */
export function buildBearingBoxes(metrics, opts = {}) {
  if (!metrics || typeof metrics !== 'object' || opts.waitingGps) {
    const subFallback = opts.waitingGps ? 'Čeka GPS' : '—';
    return {
      trueBox: { label: 'Pravi', value: '—', sub: subFallback },
      magBox: { label: 'Magnetni', value: '—', sub: subFallback },
      elevBox: { label: 'Visina', value: '—', sub: opts.waitingGps ? 'Čeka GPS' : 'Bez DEM-a' }
    };
  }
  const dir = typeof metrics.cardinal === 'string' && metrics.cardinal && metrics.cardinal !== '—'
    ? ' ' + metrics.cardinal : '';
  const backDir = typeof metrics.backCardinal === 'string' && metrics.backCardinal && metrics.backCardinal !== '—'
    ? ' ' + metrics.backCardinal : '';
  const trueVal = (metrics.trueAzText || '—') + (metrics.trueAzText ? dir : '');
  const backSub = metrics.backAzText ? ('Nazad ' + metrics.backAzText + backDir) : '—';
  const magVal = metrics.magAzText || '—';
  const magBackSub = metrics.magBackAzText ? ('Nazad ' + metrics.magBackAzText) : '—';

  const eA = parseValidElevM(metrics.elevA);
  const eB = parseValidElevM(metrics.elevB);
  const dE = parseStrictFiniteNum(metrics.deltaElevM);
  const hasEl = eA !== null && eB !== null && dE !== null;

  return {
    trueBox: { label: 'Pravi', value: trueVal, sub: backSub },
    magBox: { label: 'Magnetni', value: magVal, sub: magBackSub },
    elevBox: hasEl
      ? { label: 'Visina', value: formatBearingSigned(dE, ' m', 0), sub: Math.round(eA) + ' → ' + Math.round(eB) + ' m' }
      : { label: 'Visina', value: '—', sub: 'Bez DEM-a' }
  };
}

/**
 * Builds the slope + 3D distance + LOS pill strip (zero zoom tags, zero NaN).
 */
export function buildBearingStrip(metrics, los = null, opts = {}) {
  if (!metrics || typeof metrics !== 'object' || opts.waitingGps) {
    return { leftText: '—', losState: 'nodem', losText: 'Bez DEM-a' };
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
    leftText = 'Nagib ' + formatBearingSigned(gDeg, '°', 1) + ' (' + formatBearingSigned(gPct, '%', 0) + ') · 3D ' + slope3d;
  } else {
    const d2 = (typeof metrics.distText === 'string' && metrics.distText && metrics.distText !== '—')
      ? metrics.distText
      : (distM !== null && distM >= 0 ? formatBearingDist(distM) : '—');
    leftText = d2 === '—' ? '—' : ('2D ' + d2);
  }

  const losPill = buildBearingLosPill(los, { hasDem: opts.hasDem ?? hasElev, distM });
  return { leftText, losState: losPill.state, losText: losPill.text };
}

/**
 * Unified presentation view-model for Azimut stages: pick-a, pick-b, waiting-gps, ready.
 */
export function buildBearingPresentation(input = {}) {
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
      heroText: 'Čeka GPS',
      glanceSub: ptBValid ? 'GPS → Tačka · Ručna A dostupna' : 'Označi tačku A ručno ili sačekaj GPS',
      deepSub: 'GPS → Tačka',
      boxes: buildBearingBoxes(null, { waitingGps: true }),
      strip: buildBearingStrip(null, null, { waitingGps: true })
    };
  }

  if (!ptAValid) {
    return {
      stage: 'pick-a',
      originMode: 'manual',
      waitingGps: !hasGps,
      heroText: hasGps ? 'Tačka A' : 'Čeka GPS',
      glanceSub: hasGps ? 'Označi tačku A (dodir ili nišan + OK)' : 'Označi ručnu tačku A (dodir ili nišan + OK)',
      deepSub: 'A → B',
      boxes: buildBearingBoxes(null, { waitingGps: !hasGps }),
      strip: buildBearingStrip(null, null, { waitingGps: !hasGps })
    };
  }

  if (!ptBValid || !metrics) {
    const isGps = originMode === 'gps';
    const meta = isGps
      ? (elevA !== null ? 'GPS · ' + Math.round(elevA) + ' m' : 'Moja lokacija')
      : (elevA !== null ? 'A · ' + Math.round(elevA) + ' m' : Number(input.ptA.lat).toFixed(4) + ', ' + Number(input.ptA.lng).toFixed(4));
    return {
      stage: 'pick-b',
      originMode,
      waitingGps: false,
      heroText: isGps ? 'GPS → Tačka' : 'Tačka A postavljena',
      glanceSub: 'Označi cilj B (dodir ili nišan + OK) · ' + meta,
      deepSub: isGps ? 'GPS → Tačka' : 'A → B',
      boxes: buildBearingBoxes(null),
      strip: buildBearingStrip(null)
    };
  }

  const hasElev = parseValidElevM(metrics.elevA) !== null && parseValidElevM(metrics.elevB) !== null;
  const hasDem = input.hasDem !== undefined ? Boolean(input.hasDem) : hasElev;
  return {
    stage: 'ready',
    originMode,
    waitingGps: false,
    heroText: buildBearingHeroText(metrics),
    glanceSub: buildBearingGlanceSub(metrics, los, { originMode, hasDem }),
    deepSub: buildBearingDeepSub(metrics, originMode),
    boxes: buildBearingBoxes(metrics),
    strip: buildBearingStrip(metrics, los, { hasDem })
  };
}
