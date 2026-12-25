// ViaPeak — Active Navigation Helpers: Offline DEM Enrichment, Arrow Heading & Solar Context
import { coreState, bearing, dist } from '../core/state.js';
import { queryElevationsBatch } from '../core/dem-query.js';
import { navState } from './state.js';
import { sunTimes } from './scale-sun-sos.js';

export function getActiveNavSunsetMs(pt) {
  if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) return null;
  try {
    const s = sunTimes(new Date(), pt.lat, pt.lng);
    return s && s.ss && Number.isFinite(s.ss.getTime()) ? s.ss.getTime() : null;
  } catch (e) { return null; }
}

export function computeActiveNavArrowDeg(st) {
  const pos = (st.kin && st.kin.pos) || coreState.me;
  if (!pos) return 0;
  let targetBrg = 0;
  if (st.mode === 'goto' && st.targetPt) {
    targetBrg = bearing(pos, st.targetPt);
  } else if (st.mode === 'route' && st.route && st.route.pts.length >= 2) {
    const off = st.kin && st.kin.offTrackState && st.kin.offTrackState.offTrack;
    if (off && st.kin.snap && Number.isFinite(st.kin.snap.returnBearingDeg)) {
      targetBrg = st.kin.snap.returnBearingDeg;
    } else if (st.kin && st.kin.snap) {
      const idx = Math.min(st.route.pts.length - 1, st.kin.snap.segIdx + 1);
      const aim = st.route.pts[idx];
      targetBrg = dist(pos, aim) >= 3
        ? bearing(pos, aim)
        : bearing(pos, st.route.pts[st.route.pts.length - 1]);
    } else {
      targetBrg = bearing(pos, st.route.pts[st.route.pts.length - 1]);
    }
  }
  const now = Date.now();
  const magFresh = navState.hdgAt && (now - navState.hdgAt < 8000) && Number.isFinite(navState.hdg);
  const spd = coreState.lastGpsSpeedMps;
  const cogFresh = spd != null && spd >= 0.8 && coreState.meCourse != null && (now - coreState.meCourseAt < 10000);
  const myHeading = magFresh ? navState.hdg : (cogFresh ? coreState.meCourse : null);
  return myHeading === null ? targetBrg : (((targetBrg - myHeading) % 360) + 360) % 360;
}

export async function sampleOfflineRouteElevations(pts) {
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const step = Math.max(1, Math.floor(pts.length / 80));
  const sampleIdx = [];
  const samplePts = [];
  for (let i = 0; i < pts.length; i += step) {
    sampleIdx.push(i);
    samplePts.push(pts[i]);
  }
  if (sampleIdx[sampleIdx.length - 1] !== pts.length - 1) {
    sampleIdx.push(pts.length - 1);
    samplePts.push(pts[pts.length - 1]);
  }
  const res = await queryElevationsBatch(samplePts);
  const filled = new Array(pts.length).fill(null);
  let ok = 0;
  for (let i = 0; i < sampleIdx.length; i++) {
    const v = res[i] && Number.isFinite(res[i].elevM) ? res[i].elevM : null;
    if (v !== null) { filled[sampleIdx[i]] = v; ok++; }
  }
  if (ok < 2) return null;
  let prevI = -1;
  for (let i = 0; i < filled.length; i++) {
    if (filled[i] !== null) {
      if (prevI >= 0 && i > prevI + 1) {
        for (let j = prevI + 1; j < i; j++) {
          filled[j] = filled[prevI] + ((filled[i] - filled[prevI]) * (j - prevI)) / (i - prevI);
        }
      }
      prevI = i;
    }
  }
  return filled;
}

export async function sampleOfflinePointElevation(pt) {
  if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) return null;
  const res = await queryElevationsBatch([pt]);
  return res[0] && Number.isFinite(res[0].elevM) ? res[0].elevM : null;
}
