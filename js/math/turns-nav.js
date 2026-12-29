// ViaPeak — Next-turn navigation, active lane guidance, audio alerts & destination texts
import { turnLabelFor } from './turns-parse.js';

/**
 * Formats distance to next turn concisely for the Turn-by-Turn badge.
 */
export function fmtTurnDist(distM, lang = 'bs') {
  const d = Math.max(0, Number(distM) || 0);
  if (d < 8) return lang === 'en' ? 'NOW' : 'SAD';
  if (d < 100) return Math.max(5, Math.round(d / 5) * 5) + ' m';
  if (d < 1000) return Math.round(d / 10) * 10 + ' m';
  return (d / 1000).toFixed(1) + ' km';
}

/**
 * Resolves the next upcoming turn along a route given cumulative distances `cumD`
 * and current progress `doneD`, with profile-aware alert thresholds.
 */
export function getNextTurn(turns, cumD, doneD, totalD, profile, lang = 'bs') {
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
          label: t.type ? turnLabelFor(t.type, t.exitNo, lang) : (t.label || turnLabelFor(t.type, t.exitNo, lang)),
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
    label: turnLabelFor('finish', 0, lang),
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
    remDistText = '',
    profile = 'trail',
    lang = 'bs'
  } = opts;
  const en = lang === 'en';
  const cleanRoute = String(routeName || '').trim();
  const cleanTurnLabel = String(turnLabel || '').trim();
  const cleanTurnName = String(turnName || '').trim();
  const lowRoute = cleanRoute.toLowerCase();
  const isGenericCilj = lowRoute === 'cilj' || lowRoute === 'destination' || lowRoute === 'goal';
  const followTxt = profile === 'car'
    ? (en ? 'Continue on route' : 'Nastavi cestom')
    : (profile === 'foot'
      ? (en ? 'Follow route' : 'Prati rutu')
      : (en ? 'Follow trail' : 'Prati stazu'));

  if (atEnd) {
    return {
      turnDist: '✓',
      distMain: en ? 'You arrived!' : 'Stigao si!',
      distLbl: '',
      etaSub: '',
      footText: cleanRoute && !isGenericCilj ? cleanRoute : (en ? 'Route finished' : 'Ruta završena')
    };
  }

  const turnDist = isFinishTurn ? (en ? 'GOAL' : 'CILJ') : turnDistText;
  const distLbl = !hasFix
    ? (en ? 'TOTAL' : 'UKUPNO')
    : (isFinishTurn ? (en ? 'REMAINING' : 'PREOSTALO') : (en ? 'TO GOAL' : 'DO CILJA'));
  let footText;
  if (isFinishTurn) {
    footText = cleanRoute && !isGenericCilj ? followTxt + ' · ' + cleanRoute : followTxt;
  } else if (cleanTurnLabel) {
    const suffix = profile === 'car' ? cleanTurnName : (cleanTurnName || cleanRoute);
    const dupSuffix = suffix && suffix.toLowerCase() === cleanTurnLabel.toLowerCase();
    footText = (!hasFix && turnDistText)
      ? cleanTurnLabel + (en ? ' in ' : ' za ') + turnDistText + (cleanTurnName ? ' · ' + cleanTurnName : '')
      : cleanTurnLabel + (suffix && !dupSuffix ? ' · ' + suffix : '');
  } else {
    footText = cleanRoute ? followTxt + ' · ' + cleanRoute : followTxt;
  }

  return {
    turnDist,
    distMain: remDistText,
    distLbl,
    etaSub: null,
    footText
  };
}
