// ViaPeak — Fallback turn detection, segment merging, next-turn navigation, lane guidance, sounds & destination texts
import { turnLabelFor } from './turns-parse.js';

/**
 * Conservative fallback turn detector for imported raw GPX files that lack router
 * junction metadata. Suppresses serpentines / alternating switchbacks and only flags
 * clear directional changes (>= 55 deg) spaced >= 80 m apart.
 */
export function extractFallbackTurns(pts, cumD) {
  if (!Array.isArray(pts) || !(Array.isArray(cumD) || ArrayBuffer.isView(cumD)) || pts.length < 5 || cumD.length !== pts.length) {
    return [];
  }
  const n = pts.length;
  const totalD = Number(cumD[n - 1]);
  if (!Number.isFinite(totalD) || totalD < 120) return [];

  const brgBetween = (a, b) => {
    const r = Math.PI / 180;
    const dLng = (b.lng - a.lng) * r;
    const lat1 = a.lat * r, lat2 = b.lat * r;
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  };

  const idxAtDist = (startIdx, deltaM) => {
    const target = cumD[startIdx] + deltaM;
    let i = startIdx;
    if (deltaM < 0) {
      while (i > 0 && cumD[i] > target) i--;
    } else {
      while (i < n - 1 && cumD[i] < target) i++;
    }
    return i;
  };

  const raw = [];
  for (let i = 1; i < n - 1; i++) {
    const dHere = cumD[i];
    if (dHere < 35 || totalD - dHere < 35) continue;
    const iPrev = idxAtDist(i, -28);
    const iNext = idxAtDist(i, 28);
    if (iPrev === i || iNext === i) continue;
    const b1 = brgBetween(pts[iPrev], pts[i]);
    const b2 = brgBetween(pts[i], pts[iNext]);
    const delta = (((b2 - b1) % 360) + 540) % 360 - 180; // + right, - left
    if (Math.abs(delta) >= 55) {
      raw.push({ ptIdx: i, d: dHere, delta });
    }
  }
  if (!raw.length) return [];

  // Cluster nearby vertices of the same bend and pick the peak angle
  const peaks = [];
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i];
    const prev = peaks[peaks.length - 1];
    if (prev && cur.d - prev.d < 45 && Math.sign(cur.delta) === Math.sign(prev.delta)) {
      if (Math.abs(cur.delta) > Math.abs(prev.delta)) peaks[peaks.length - 1] = cur;
    } else {
      peaks.push(cur);
    }
  }

  // Suppress alternating serpentine / switchback pairs (opposite turns close together)
  const drop = new Set();
  for (let i = 0; i < peaks.length - 1; i++) {
    const a = peaks[i], b = peaks[i + 1];
    if (Math.sign(a.delta) !== Math.sign(b.delta) && b.d - a.d <= 125) {
      const bothHairpin = Math.abs(a.delta) >= 95 && Math.abs(b.delta) >= 95;
      const closeSCurve = b.d - a.d <= 85 && Math.abs(a.delta) < 85 && Math.abs(b.delta) < 85;
      if (bothHairpin || closeSCurve) {
        drop.add(i);
        drop.add(i + 1);
      }
    }
  }

  const out = [];
  let lastD = -Infinity;
  for (let i = 0; i < peaks.length; i++) {
    if (drop.has(i)) continue;
    const p = peaks[i];
    if (p.d - lastD < 80) continue;
    lastD = p.d;
    const absA = Math.abs(p.delta);
    const right = p.delta > 0;
    const type = absA >= 120
      ? (right ? 'sharp-right' : 'sharp-left')
      : (right ? 'right' : 'left');
    out.push({
      ptIdx: p.ptIdx,
      type,
      label: turnLabelFor(type, 0),
      exitNo: 0,
      name: ''
    });
  }
  return out;
}

/**
 * Merges per-segment junction turns across multi-waypoint route segments (A -> B -> C)
 * using exact point-array offsets matching `rSegs.flatMap(s => s.pts)`.
 */
export function mergeSegmentTurns(segs) {
  if (!Array.isArray(segs) || !segs.length) return [];
  const out = [];
  let offset = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const len = s && Array.isArray(s.pts) ? s.pts.length : 0;
    if (s && Array.isArray(s.turns) && len > 0) {
      for (let j = 0; j < s.turns.length; j++) {
        const t = s.turns[j];
        if (!t || !Number.isInteger(t.ptIdx)) continue;
        const idx = offset + t.ptIdx;
        if (out.length && out[out.length - 1].ptIdx === idx) continue;
        const merged = {
          ptIdx: idx,
          type: t.type,
          label: t.label || turnLabelFor(t.type, t.exitNo),
          exitNo: t.exitNo || 0,
          name: t.name || ''
        };
        if (t.exitAngleDeg != null && Number.isFinite(Number(t.exitAngleDeg))) {
          merged.exitAngleDeg = Number(t.exitAngleDeg);
        }
        if (Array.isArray(t.lanes) && t.lanes.length >= 2) {
          merged.lanes = t.lanes;
        }
        out.push(merged);
      }
    }
    offset += len;
  }
  return out;
}

/**
 * Formats distance to next turn concisely for the Turn-by-Turn badge.
 */
export function fmtTurnDist(distM) {
  const d = Math.max(0, Number(distM) || 0);
  if (d < 8) return 'SAD';
  if (d < 100) return Math.max(5, Math.round(d / 5) * 5) + ' m';
  if (d < 1000) return Math.round(d / 10) * 10 + ' m';
  return (d / 1000).toFixed(1) + ' km';
}

/**
 * Resolves the next upcoming turn along a route given cumulative distances `cumD`
 * and current progress `doneD`, with profile-aware alert thresholds.
 */
export function getNextTurn(turns, cumD, doneD, totalD, profile) {
  const curD = Math.max(0, Number(doneD) || 0);
  const totD = Math.max(0, Number(totalD) || 0);
  const isCar = profile === 'car';
  const preM = isCar ? 180 : 70;
  const nowM = isCar ? 45 : 22;

  if (Array.isArray(turns) && (Array.isArray(cumD) || ArrayBuffer.isView(cumD)) && cumD.length > 0) {
    for (let i = 0; i < turns.length; i++) {
      const t = turns[i];
      if (!t || t.type === 'lane-hint' || !Number.isInteger(t.ptIdx) || t.ptIdx < 0 || t.ptIdx >= cumD.length) continue;
      const turnD = Number(cumD[t.ptIdx]);
      if (!Number.isFinite(turnD)) continue;
      if (turnD >= curD - 8) {
        const distM = Math.max(0, turnD - curD);
        const urgency = distM <= nowM ? 'imminent' : (distM <= preM ? 'approach' : 'far');
        const nextObj = {
          idx: i,
          ptIdx: t.ptIdx,
          type: t.type,
          label: t.label || turnLabelFor(t.type, t.exitNo),
          name: t.name || '',
          exitNo: t.exitNo || 0,
          distM,
          turnD,
          urgency,
          preM,
          nowM
        };
        if (t.exitAngleDeg != null && Number.isFinite(Number(t.exitAngleDeg))) {
          nextObj.exitAngleDeg = Number(t.exitAngleDeg);
        }
        if (Array.isArray(t.lanes) && t.lanes.length >= 2) {
          nextObj.lanes = t.lanes;
        }
        return nextObj;
      }
    }
  }

  const remD = Math.max(0, totD - curD);
  return {
    idx: -1,
    ptIdx: cumD && cumD.length ? cumD.length - 1 : 0,
    type: 'finish',
    label: 'Cilj',
    name: '',
    exitNo: 0,
    distM: remD,
    turnD: totD,
    urgency: remD <= 30 ? 'imminent' : 'far',
    preM,
    nowM: 25
  };
}

/**
 * Selects active lane guidance for car navigation without spamming the driver:
 * - Highway exits / forks (`keep-left`, `keep-right`): shows up to 1400 m ahead
 *   so drivers at 100-130 km/h have ~40 s to move lanes calmly.
 * - Regular city turns / roundabouts: shows up to 650 m ahead.
 * - Straight-through boulevard lane traps (`type: 'lane-hint'`, where at least
 *   one lane forces a turn): shows calmly up to 300 m ahead when no closer real
 *   turn owns the guidance, without urgent imminent flashing.
 */
export function selectActiveLaneGuidance(opts) {
  if (!opts || opts.navProfile !== 'car' || opts.atEnd) return null;
  const nt = opts.nextTurn || null;
  const hasTurnLanes = Boolean(
    nt && nt.type !== 'finish' && Array.isArray(nt.lanes) && nt.lanes.length >= 2
  );
  if (hasTurnLanes) {
    const isHighwaySplit = nt.type === 'keep-left' || nt.type === 'keep-right';
    const maxDistM = isHighwaySplit ? 1400 : 650;
    if (Number(nt.distM) <= maxDistM) {
      return {
        lanes: nt.lanes,
        imminent: nt.urgency === 'imminent',
        source: 'turn',
        distM: Number(nt.distM) || 0
      };
    }
  }

  const turns = opts.turns;
  const cumD = opts.cumD;
  const curD = Math.max(0, Number(opts.doneD) || 0);
  if (Array.isArray(turns) && (Array.isArray(cumD) || ArrayBuffer.isView(cumD)) && cumD.length > 0) {
    const turnDistCap = nt && nt.type !== 'finish' && Number.isFinite(Number(nt.distM))
      ? Number(nt.distM) - 25
      : Infinity;
    for (let i = 0; i < turns.length; i++) {
      const t = turns[i];
      if (!t || t.type !== 'lane-hint' || !Array.isArray(t.lanes) || t.lanes.length < 2) continue;
      if (!Number.isInteger(t.ptIdx) || t.ptIdx < 0 || t.ptIdx >= cumD.length) continue;
      const hintD = Number(cumD[t.ptIdx]);
      if (!Number.isFinite(hintD) || hintD < curD - 6) continue;
      const distM = Math.max(0, hintD - curD);
      if (distM <= 300 && distM <= turnDistCap) {
        return {
          lanes: t.lanes,
          imminent: false,
          source: 'through',
          distM
        };
      }
      break;
    }
  }
  return null;
}

/**
 * Resolves route turn instructions: uses router-provided turns when present,
 * and falls back to geometry-based junction detection when router turns are
 * missing or empty (e.g. mountain singletracks with no BRouter voicehints).
 */
export function resolveNavTurns(rawTurns, pts, cumD) {
  if (Array.isArray(rawTurns) && rawTurns.length > 0) return rawTurns;
  return extractFallbackTurns(pts, cumD);
}

/**
 * Returns distinct, outdoor-audible Web Audio tone sequences and haptic
 * vibration patterns for route-following alerts.
 */
export function getNavSoundPattern(kind) {
  switch (kind) {
    case 'pre':
      return {
        tones: [
          { freq: 880, startOff: 0, dur: 0.11, gain: 0.26, type: 'triangle' },
          { freq: 1175, startOff: 0.13, dur: 0.13, gain: 0.26, type: 'triangle' }
        ],
        vibrate: 80
      };
    case 'now':
      return {
        tones: [
          { freq: 1397, startOff: 0, dur: 0.11, gain: 0.30, type: 'triangle' },
          { freq: 1397, startOff: 0.15, dur: 0.14, gain: 0.30, type: 'triangle' }
        ],
        vibrate: [130, 70, 130]
      };
    case 'off':
      return {
        tones: [
          { freq: 784, startOff: 0, dur: 0.12, gain: 0.30, type: 'sawtooth' },
          { freq: 523, startOff: 0.14, dur: 0.12, gain: 0.30, type: 'sawtooth' },
          { freq: 440, startOff: 0.28, dur: 0.16, gain: 0.28, type: 'triangle' }
        ],
        vibrate: [200, 90, 200],
        vibrateWhenMuted: true
      };
    case 'back':
      return {
        tones: [
          { freq: 659, startOff: 0, dur: 0.09, gain: 0.22, type: 'triangle' },
          { freq: 988, startOff: 0.11, dur: 0.12, gain: 0.22, type: 'triangle' }
        ],
        vibrate: 60
      };
    case 'done':
      return {
        tones: [
          { freq: 880, startOff: 0, dur: 0.10, gain: 0.26, type: 'triangle' },
          { freq: 1175, startOff: 0.12, dur: 0.10, gain: 0.26, type: 'triangle' },
          { freq: 1568, startOff: 0.24, dur: 0.18, gain: 0.28, type: 'triangle' }
        ],
        vibrate: [200, 80, 200]
      };
    default:
      return null;
  }
}

/**
 * Produces non-duplicative labels for the navigation banner (#nav) across active hiking,
 * final-stretch ("finish" turn), and destination arrival ("Stigao si!") states.
 */
export function buildNavDestinationTexts(opts = {}) {
  const {
    atEnd = false,
    isFinishTurn = false,
    hasFix = true,
    routeName = '',
    turnLabel = '',
    turnName = '',
    turnDistText = '',
    remDistText = ''
  } = opts;
  const cleanRoute = String(routeName || '').trim();
  const cleanTurnLabel = String(turnLabel || '').trim();
  const cleanTurnName = String(turnName || '').trim();
  const isGenericCilj = cleanRoute.toLowerCase() === 'cilj';

  if (atEnd) {
    return {
      turnDist: '✓',
      distMain: 'Stigao si!',
      distLbl: '',
      etaSub: '',
      footText: cleanRoute && !isGenericCilj ? cleanRoute : 'Ruta završena'
    };
  }

  const turnDist = isFinishTurn ? 'CILJ' : turnDistText;
  const distLbl = !hasFix ? 'UKUPNO' : (isFinishTurn ? 'PREOSTALO' : 'DO CILJA');
  let footText;
  if (isFinishTurn) {
    footText = cleanRoute && !isGenericCilj ? 'Prati stazu · ' + cleanRoute : 'Prati stazu';
  } else if (cleanTurnLabel) {
    const suffix = cleanTurnName || cleanRoute;
    const dupSuffix = suffix && suffix.toLowerCase() === cleanTurnLabel.toLowerCase();
    footText = (!hasFix && turnDistText)
      ? cleanTurnLabel + ' za ' + turnDistText + (cleanTurnName ? ' · ' + cleanTurnName : '')
      : cleanTurnLabel + (suffix && !dupSuffix ? ' · ' + suffix : '');
  } else {
    footText = cleanRoute ? 'Prati stazu · ' + cleanRoute : 'Prati stazu';
  }

  return {
    turnDist,
    distMain: remDistText,
    distLbl,
    etaSub: null,
    footText
  };
}
