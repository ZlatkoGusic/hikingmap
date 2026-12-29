// ViaPeak — Turn instruction parsers (BRouter, Valhalla), labels & lane normalization
import { TURN_LABELS, TURN_LABELS_EN } from './constants.js';
import { snapRoundaboutAngle, calcRoundaboutExitAngle } from './roundabout.js';

export function turnLabelFor(type, exitNo, lang = 'bs') {
  const en = lang === 'en';
  if (type === 'roundabout' && exitNo > 0) {
    return en ? ('Roundabout · Exit ' + exitNo) : ('Kružni tok · ' + exitNo + '. izlaz');
  }
  return (en ? TURN_LABELS_EN[type] : TURN_LABELS[type]) || (en ? 'Continue' : 'Nastavi');
}

/**
 * Normalizes OSRM / Valhalla-OSRM `intersections[].lanes` into a compact array
 * of lane descriptors for turn-by-turn lane guidance. Returns null when fewer
 * than 2 lanes exist, no lane is valid, or all lanes are identical straight-only
 * lanes with no separation choice.
 */
export function normalizeTurnLanes(rawLanes) {
  if (!Array.isArray(rawLanes) || rawLanes.length < 2) return null;
  const normInd = (raw) => {
    const s = String(raw || '').toLowerCase().trim();
    if (!s || s === 'none') return null;
    if (s === 'straight') return 'straight';
    if (s === 'left') return 'left';
    if (s === 'slight left' || s === 'slight_left') return 'slight-left';
    if (s === 'sharp left' || s === 'sharp_left') return 'sharp-left';
    if (s === 'right') return 'right';
    if (s === 'slight right' || s === 'slight_right') return 'slight-right';
    if (s === 'sharp right' || s === 'sharp_right') return 'sharp-right';
    if (s === 'uturn' || s === 'u-turn' || s === 'reverse') return 'uturn';
    return null;
  };

  const lanes = [];
  for (let i = 0; i < rawLanes.length && lanes.length < 7; i++) {
    const l = rawLanes[i];
    if (!l || typeof l !== 'object') continue;
    const inds = [];
    if (Array.isArray(l.indications)) {
      for (let j = 0; j < l.indications.length; j++) {
        const tok = normInd(l.indications[j]);
        if (tok && !inds.includes(tok)) inds.push(tok);
      }
    }
    if (!inds.length) inds.push('straight');
    const valid = Boolean(l.valid);
    const active = l.active != null ? Boolean(l.active) : valid;
    const validIndication = normInd(l.valid_indication) || (valid && inds.length === 1 ? inds[0] : null);
    lanes.push({
      indications: inds,
      valid,
      active: valid && active,
      validIndication
    });
  }

  if (lanes.length < 2) return null;
  const hasValid = lanes.some(l => l.valid);
  if (!hasValid) return null;
  // Skip redundant straight-only lanes where every lane goes straight with no choice
  const allIdenticalStraight = lanes.every(l => l.valid && l.indications.length === 1 && l.indications[0] === 'straight');
  if (allIdenticalStraight) return null;
  return lanes;
}

/**
 * Parses BRouter GeoJSON `properties.voicehints` (from `&turnInstructionMode=3`)
 * into normalized junction-only turn instructions.
 * Each voicehint entry is [coordIdx, cmdCode, exitNo, distanceM, angleDeg].
 */
export function parseBrouterTurns(voicehints, pts) {
  if (!Array.isArray(voicehints) || !Array.isArray(pts) || pts.length < 3) return [];
  const cmdMap = {
    2: 'left',
    3: 'slight-left',
    4: 'sharp-left',
    5: 'right',
    6: 'slight-right',
    7: 'sharp-right',
    8: 'keep-left',
    9: 'keep-right',
    10: 'uturn',
    11: 'uturn',
    13: 'roundabout',
    14: 'roundabout',
    15: 'uturn',
    17: 'keep-left',
    18: 'keep-right'
  };
  const maxIdx = pts.length - 2;
  const out = [];
  const seen = new Set();
  for (let i = 0; i < voicehints.length; i++) {
    const vh = voicehints[i];
    if (!Array.isArray(vh) || vh.length < 2) continue;
    const ptIdx = Number(vh[0]);
    const cmd = Number(vh[1]);
    const type = cmdMap[cmd];
    if (!type) continue; // skips 1 (Continue/straight) and unknown codes
    if (!Number.isInteger(ptIdx) || ptIdx < 1 || ptIdx > maxIdx || seen.has(ptIdx)) continue;
    seen.add(ptIdx);
    const exitNo = type === 'roundabout' ? Math.max(1, Number(vh[2]) || 1) : 0;
    const rawAng = type === 'roundabout' && vh.length >= 5 && Number.isFinite(Number(vh[4]))
      ? Number(vh[4])
      : null;
    const item = {
      ptIdx,
      type,
      label: turnLabelFor(type, exitNo),
      exitNo,
      name: ''
    };
    if (type === 'roundabout' && rawAng != null) {
      item.exitAngleDeg = snapRoundaboutAngle(rawAng);
    }
    out.push(item);
  }
  out.sort((a, b) => a.ptIdx - b.ptIdx);
  return out;
}

/**
 * Maps Valhalla legs[].maneuvers[] directly onto normalized turn instructions
 * using exact begin_shape_index (zero geometric drift).
 */
export function parseValhallaTurns(legs, pts) {
  if (!Array.isArray(legs) || !Array.isArray(pts) || pts.length < 3) return [];
  const maxIdx = pts.length - 2;
  // Official Valhalla Maneuver Type enum:
  // 9=slight_right, 10=right, 11=sharp_right, 12=uturn_right, 13=uturn_left,
  // 14=sharp_left, 15=left, 16=slight_left, 17=ramp_straight(skip),
  // 18=ramp_right, 19=ramp_left, 20=exit_right, 21=exit_left,
  // 22=stay_straight(skip), 23=stay_right, 24=stay_left, 25=merge(skip unless angled),
  // 26=roundabout_enter, 27=roundabout_exit(skip)
  const typeMap = {
    9: 'slight-right',
    10: 'right',
    11: 'sharp-right',
    12: 'uturn',
    13: 'uturn',
    14: 'sharp-left',
    15: 'left',
    16: 'slight-left',
    18: 'keep-right',
    19: 'keep-left',
    20: 'keep-right',
    21: 'keep-left',
    23: 'keep-right',
    24: 'keep-left',
    26: 'roundabout'
  };
  const extractValhallaSign = (m) => {
    if (Array.isArray(m.street_names) && m.street_names.length) return String(m.street_names[0] || '').trim();
    const sg = m.sign;
    if (sg && typeof sg === 'object') {
      const lists = [sg.exit_toward_elements, sg.exit_branch_elements, sg.exit_name_elements, sg.exit_number_elements];
      for (let k = 0; k < lists.length; k++) {
        if (Array.isArray(lists[k]) && lists[k].length && lists[k][0] && lists[k][0].text) {
          return String(lists[k][0].text).trim();
        }
      }
    }
    return '';
  };

  const out = [];
  const seen = new Set();
  for (let l = 0; l < legs.length; l++) {
    const man = legs[l] && Array.isArray(legs[l].maneuvers) ? legs[l].maneuvers : [];
    for (let i = 0; i < man.length; i++) {
      const m = man[i];
      if (!m) continue;
      const mCode = Number(m.type);
      let type = typeMap[mCode] || null;
      const signName = extractValhallaSign(m);
      if (!type && (mCode === 17 || mCode === 22 || mCode === 25)) {
        const hasInfo = Boolean(signName || m.sign || (typeof m.instruction === 'string' && /\b(exit|ramp|merge|stay|keep)\b/i.test(m.instruction)));
        if (hasInfo) {
          const instr = String(m.instruction || '').toLowerCase();
          if (instr.indexOf('left') !== -1) type = 'keep-left';
          else if (instr.indexOf('right') !== -1) type = 'keep-right';
          else type = 'straight';
        }
      }
      if (!type) continue;
      const ptIdx = Number(m.begin_shape_index);
      if (!Number.isInteger(ptIdx) || ptIdx < 1 || ptIdx > maxIdx || seen.has(ptIdx)) continue;
      seen.add(ptIdx);
      const exitNo = type === 'roundabout' ? Math.max(1, Number(m.roundabout_exit_count) || 1) : 0;
      let name = signName;
      if (type === 'roundabout' && !name && man[i + 1]) {
        name = extractValhallaSign(man[i + 1]);
      }
      const item = {
        ptIdx,
        type,
        label: turnLabelFor(type, exitNo),
        exitNo,
        name
      };
      if (type === 'roundabout') {
        const nextM = man[i + 1];
        const exitIdx = nextM && Number(nextM.type) === 27 && Number.isInteger(Number(nextM.begin_shape_index))
          ? Number(nextM.begin_shape_index)
          : (Number.isInteger(Number(m.end_shape_index)) ? Number(m.end_shape_index) : ptIdx);
        const ang = calcRoundaboutExitAngle(pts, ptIdx, exitIdx);
        if (ang != null) item.exitAngleDeg = ang;
      }
      out.push(item);
    }
  }
  out.sort((a, b) => a.ptIdx - b.ptIdx);
  return out;
}
