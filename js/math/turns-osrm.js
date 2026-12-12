// ViaPeak — OSRM / Valhalla-OSRM turn instruction & boulevard lane-hint parser
import { haversineApproxM } from './geo.js';
import { snapRoundaboutAngle, calcRoundaboutExitAngle } from './roundabout.js';
import { turnLabelFor, normalizeTurnLanes } from './turns-parse.js';

/**
 * Parses OSRM `legs[].steps[]` (from `&steps=true`) into normalized junction-only
 * turn instructions aligned monotonically to the full geometry `pts`.
 */
export function parseOsrmTurns(legs, pts) {
  if (!Array.isArray(legs) || !Array.isArray(pts) || pts.length < 3) return [];
  const n = pts.length;
  const maxIdx = n - 2;
  const modMap = {
    left: 'left',
    'slight left': 'slight-left',
    'sharp left': 'sharp-left',
    right: 'right',
    'slight right': 'slight-right',
    'sharp right': 'sharp-right',
    uturn: 'uturn'
  };
  const out = [];
  let cursor = 1;
  for (let l = 0; l < legs.length; l++) {
    const steps = legs[l] && Array.isArray(legs[l].steps) ? legs[l].steps : [];
    for (let s = 0; s < steps.length; s++) {
      const st = steps[s];
      const m = st && st.maneuver;
      if (!m || !Array.isArray(m.location) || m.location.length < 2) continue;
      const mType = String(m.type || '').toLowerCase();
      const mod = String(m.modifier || '').toLowerCase();
      if (mType === 'depart' || mType === 'arrive' || mType === 'exit roundabout' || mType === 'exit rotary') continue;

      let type = null;
      let exitNo = 0;
      if (mType === 'roundabout' || mType === 'rotary' || mType === 'roundabout turn') {
        type = 'roundabout';
        exitNo = Math.max(1, Number(m.exit) || 1);
      } else if (mType === 'fork' || mType === 'off ramp' || mType === 'merge') {
        if (mod.indexOf('left') !== -1) type = 'keep-left';
        else if (mod.indexOf('right') !== -1) type = 'keep-right';
        else continue;
      } else {
        if (mod === 'straight' || !modMap[mod]) continue;
        // Ignore trivial straight-ish "new name" bends under 25 deg
        if ((mType === 'new name' || mType === 'continue') &&
            Number.isFinite(m.bearing_before) && Number.isFinite(m.bearing_after)) {
          const diff = Math.abs((((m.bearing_after - m.bearing_before) % 360) + 540) % 360 - 180);
          if (diff < 25) continue;
        }
        type = modMap[mod];
      }

      const lng = Number(m.location[0]), lat = Number(m.location[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const kx = Math.cos((lat * Math.PI) / 180);
      let bestIdx = cursor;
      let bestD2 = Infinity;
      for (let i = cursor; i <= maxIdx; i++) {
        const dx = (pts[i].lng - lng) * kx;
        const dy = pts[i].lat - lat;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
      cursor = Math.max(cursor, bestIdx);
      if (out.length && out[out.length - 1].ptIdx === bestIdx) continue;
      let name = typeof st.name === 'string' ? st.name.trim() : '';
      const nextSt = steps[s + 1];
      if (type === 'roundabout' && !name && nextSt && typeof nextSt.name === 'string') {
        name = nextSt.name.trim();
      }
      const item = {
        ptIdx: bestIdx,
        type,
        label: turnLabelFor(type, exitNo),
        exitNo,
        name
      };
      if (type === 'roundabout') {
        let exitAngleDeg = null;
        const nextM = nextSt && nextSt.maneuver;
        if (Number.isFinite(m.bearing_before) && nextM && Number.isFinite(nextM.bearing_after)) {
          const delta = (((nextM.bearing_after - m.bearing_before) % 360) + 540) % 360 - 180;
          exitAngleDeg = snapRoundaboutAngle(delta);
        } else if (nextM && Array.isArray(nextM.location) && nextM.location.length >= 2) {
          const exLng = Number(nextM.location[0]), exLat = Number(nextM.location[1]);
          let exIdx = bestIdx, exBestD2 = Infinity;
          for (let i = bestIdx; i <= maxIdx; i++) {
            const dx = (pts[i].lng - exLng) * kx;
            const dy = pts[i].lat - exLat;
            const d2 = dx * dx + dy * dy;
            if (d2 < exBestD2) { exBestD2 = d2; exIdx = i; }
          }
          exitAngleDeg = calcRoundaboutExitAngle(pts, bestIdx, exIdx);
        }
        if (exitAngleDeg != null) item.exitAngleDeg = exitAngleDeg;
      }
      // Extract real OSM lane guidance from this maneuver's entry intersection
      // (or the immediately preceding approach intersection if absent on entry).
      const curIxs = Array.isArray(st.intersections) ? st.intersections : [];
      const prevSt = s > 0 ? steps[s - 1] : null;
      const prevIxs = prevSt && Array.isArray(prevSt.intersections) ? prevSt.intersections : [];
      const rawLanes = (curIxs[0] && Array.isArray(curIxs[0].lanes) && curIxs[0].lanes.length >= 2)
        ? curIxs[0].lanes
        : (prevIxs.length && Array.isArray(prevIxs[prevIxs.length - 1].lanes) && prevIxs[prevIxs.length - 1].lanes.length >= 2
            ? prevIxs[prevIxs.length - 1].lanes
            : null);
      const lanes = normalizeTurnLanes(rawLanes);
      if (lanes) item.lanes = lanes;
      item._stepRef = st;
      out.push(item);
    }
  }

  // Second pass: capture genuinely useful straight-through lane-trap intersections
  // (where at least one lane is turn-only / disallowed, e.g. left | *straight | *straight)
  // so boulevard drivers know not to enter a mandatory turn lane without creating fake turns.
  const turnedSteps = new Set();
  for (let i = 0; i < out.length; i++) {
    if (out[i]._stepRef) {
      turnedSteps.add(out[i]._stepRef);
      delete out[i]._stepRef;
    }
  }
  const laneSig = (ls) => ls.map(l => (l.valid ? '1' : '0') + ':' + l.indications.join('+')).join('|');
  const throughHints = [];
  let hintCursor = 1;
  for (let l = 0; l < legs.length; l++) {
    const steps = legs[l] && Array.isArray(legs[l].steps) ? legs[l].steps : [];
    for (let s = 0; s < steps.length; s++) {
      const st = steps[s];
      const ixs = st && Array.isArray(st.intersections) ? st.intersections : [];
      const hasOwnTurn = turnedSteps.has(st);
      const stName = typeof st.name === 'string' ? st.name.trim() : '';
      for (let j = 0; j < ixs.length; j++) {
        if (j === 0 && hasOwnTurn) continue;
        const ix = ixs[j];
        if (!ix || !Array.isArray(ix.location) || ix.location.length < 2) continue;
        if (!Array.isArray(ix.lanes) || ix.lanes.length < 2) continue;
        const lanes = normalizeTurnLanes(ix.lanes);
        if (!lanes || !lanes.some(ln => !ln.valid)) continue;
        const lng = Number(ix.location[0]), lat = Number(ix.location[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const kx = Math.cos((lat * Math.PI) / 180);
        let bestIdx = hintCursor;
        let bestD2 = Infinity;
        for (let i = hintCursor; i <= maxIdx; i++) {
          const dx = (pts[i].lng - lng) * kx;
          const dy = pts[i].lat - lat;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
        hintCursor = Math.max(hintCursor, bestIdx);
        // Skip if too close (< 50 m) to a real maneuver turn (the maneuver owns that approach)
        let nearRealTurn = false;
        for (let k = 0; k < out.length; k++) {
          const tp = pts[out[k].ptIdx];
          if (tp && haversineApproxM(pts[bestIdx].lat, pts[bestIdx].lng, tp.lat, tp.lng) < 50) {
            nearRealTurn = true;
            break;
          }
        }
        if (nearRealTurn) continue;
        const sig = laneSig(lanes);
        const prev = throughHints.length ? throughHints[throughHints.length - 1] : null;
        if (prev) {
          if (prev.ptIdx === bestIdx) continue;
          if (prev._sig === sig) {
            const pp = pts[prev.ptIdx];
            if (pp && haversineApproxM(pts[bestIdx].lat, pts[bestIdx].lng, pp.lat, pp.lng) < 140) continue;
          }
        }
        throughHints.push({
          ptIdx: bestIdx,
          type: 'lane-hint',
          label: '',
          exitNo: 0,
          name: stName,
          lanes,
          _sig: sig
        });
      }
    }
  }
  if (!throughHints.length) return out;
  for (let i = 0; i < throughHints.length; i++) delete throughHints[i]._sig;
  const combined = out.concat(throughHints);
  combined.sort((a, b) => (a.ptIdx - b.ptIdx) || ((a.type === 'lane-hint' ? 1 : 0) - (b.type === 'lane-hint' ? 1 : 0)));
  return combined;
}
