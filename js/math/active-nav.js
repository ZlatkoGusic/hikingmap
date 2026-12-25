// ViaPeak — Active Navigation Pure Math: Off-Track Hysteresis, VMG, Stable ETA & Go-To XTE (Level 0)
import {
  normActiveNavProfile,
  getActiveNavProfileCfg,
  toNavLatLng,
  navDistM,
  navBearingDeg,
  estimateNavBaseSec,
  snapToNavRoute
} from './active-nav-route.js';

const LOOP_ARRIVE_RATIO = 0.75;
const APPROACH_DIST_M = 250;
const PAUSE_SPEED_MPS = 0.35;
const BACKWARD_VMG_MPS = -0.25;
const VMG_MIN_WIN_MS = 180000;
const VMG_MAX_WIN_MS = 600000;
const SHORT_MIN_WIN_MS = 25000;
const SHORT_MAX_WIN_MS = 60000;
const VMG_MAX_SAMPLES = 20;
const DEG_TO_RAD = Math.PI / 180;

export function evalOffTrackState(prevState, distToRouteM, accuracyM = null, profile = 'trail') {
  const cfg = getActiveNavProfileCfg(profile);
  const prev = prevState || { offTrack: false, approach: false, wasOnRoute: false, badCount: 0, lowGpsAccuracy: false };
  const d = Number.isFinite(distToRouteM) ? distToRouteM : 0;
  const acc = Number.isFinite(accuracyM) && accuracyM > 0 ? accuracyM : 0;

  let wasOnRoute = Boolean(prev.wasOnRoute);
  if (d <= cfg.enterM) wasOnRoute = true;

  if (!wasOnRoute && d > APPROACH_DIST_M) {
    return {
      offTrack: false, approach: true, wasOnRoute: false, badCount: 0,
      lowGpsAccuracy: acc > 35, enterM: cfg.enterM, exitM: cfg.exitM
    };
  }

  if (acc > 35 && d <= Math.max(cfg.enterM, acc * 1.1)) {
    return {
      offTrack: Boolean(prev.offTrack), approach: false, wasOnRoute,
      badCount: prev.badCount || 0, lowGpsAccuracy: true, enterM: cfg.enterM, exitM: cfg.exitM
    };
  }

  if (prev.offTrack) {
    const recovered = d <= cfg.exitM;
    return {
      offTrack: !recovered, approach: false, wasOnRoute: recovered ? true : wasOnRoute,
      badCount: recovered ? 0 : (prev.badCount || 2), lowGpsAccuracy: false, enterM: cfg.enterM, exitM: cfg.exitM
    };
  }

  if (d > cfg.enterM) {
    const extremeClear = d > cfg.enterM * 2 && (acc === 0 || acc <= 20);
    const badCount = (prev.badCount || 0) + 1;
    return {
      offTrack: extremeClear || badCount >= 2, approach: false, wasOnRoute,
      badCount, lowGpsAccuracy: false, enterM: cfg.enterM, exitM: cfg.exitM
    };
  }

  return {
    offTrack: false, approach: false, wasOnRoute: true, badCount: 0,
    lowGpsAccuracy: false, enterM: cfg.enterM, exitM: cfg.exitM
  };
}

function computeSignedXteM(startPt, targetPt, curPt) {
  const totalD = navDistM(startPt, targetPt);
  if (totalD < 1) return 0;
  const dCur = navDistM(startPt, curPt);
  if (dCur < 0.5) return 0;
  const brgLine = navBearingDeg(startPt, targetPt);
  const brgCur = navBearingDeg(startPt, curPt);
  const diff = ((brgCur - brgLine + 540) % 360) - 180;
  return Math.sin(diff * DEG_TO_RAD) * dCur;
}

export function updateNavKinematics(prevState, sample, navTarget, nowMs = Date.now(), sunsetMs = null) {
  const mode = navTarget && navTarget.mode === 'goto' ? 'goto' : 'route';
  const profile = normActiveNavProfile(navTarget && navTarget.profile);
  const cfg = getActiveNavProfileCfg(profile);
  const prev = prevState || {
    samples: [], lastSample: null, lastValidVmgMps: null,
    offTrackState: null, progressM: null, arrived: false
  };

  const p = toNavLatLng(sample);
  const ts = Number.isFinite(sample && sample.ts) ? sample.ts : nowMs;
  const acc = Number.isFinite(sample && sample.accuracyM) ? sample.accuracyM : 0;

  if (!p) return prev;
  if (acc > 45) return { ...prev, outlierRejected: true, lowGpsAccuracy: true };
  if (prev.lastSample) {
    const dt = (ts - prev.lastSample.ts) / 1000;
    if (dt <= 0) return { ...prev, outlierRejected: true };
    if (navDistM(prev.lastSample, p) / dt > cfg.maxSpeedMps) {
      return { ...prev, outlierRejected: true };
    }
  }

  let snap = null;
  let remainingM = 0;
  let remainingAscentM = 0;
  let remainingDescentM = 0;
  let progressM = 0;
  let xteM = 0;
  let distToTargetM = 0;
  let bearingToTargetDeg = 0;
  let offTrackState = prev.offTrackState;
  let basePaceMps = cfg.baseMps;
  let arrived = false;

  if (mode === 'route' && navTarget && navTarget.route) {
    const rt = navTarget.route;
    basePaceMps = rt.basePaceMps || cfg.baseMps;
    snap = snapToNavRoute(rt, p, prev.progressM, acc);
    progressM = snap.progressM;
    remainingM = snap.remainingM;
    remainingAscentM = snap.remainingAscentM;
    remainingDescentM = snap.remainingDescentM;
    offTrackState = evalOffTrackState(prev.offTrackState, snap.distToRouteM, acc, profile);
    const loopOk = !rt.isLoop || progressM >= rt.totalDistM * LOOP_ARRIVE_RATIO;
    arrived = remainingM <= cfg.arriveM && loopOk;
  } else {
    const targetPt = toNavLatLng(navTarget && navTarget.targetPt) || p;
    const startPt = toNavLatLng(navTarget && navTarget.startPt) || p;
    distToTargetM = navDistM(p, targetPt);
    remainingM = distToTargetM;
    progressM = -distToTargetM;
    xteM = computeSignedXteM(startPt, targetPt, p);
    bearingToTargetDeg = distToTargetM >= 0.5 ? navBearingDeg(p, targetPt) : 0;
    const curAlt = Number.isFinite(sample && sample.altM) ? sample.altM : null;
    const tgtAlt = Number.isFinite(navTarget && navTarget.targetAltM) ? navTarget.targetAltM : null;
    if (curAlt !== null && tgtAlt !== null) {
      const dz = tgtAlt - curAlt;
      remainingAscentM = dz > 0 ? Math.round(dz) : 0;
      remainingDescentM = dz < 0 ? Math.round(-dz) : 0;
    }
    arrived = distToTargetM <= cfg.arriveM;
  }

  const hist = (prev.samples || []).filter((s) => ts - s.ts <= VMG_MAX_WIN_MS);
  hist.push({ ts, progressM, distToTargetM, lat: p.lat, lng: p.lng });
  while (hist.length > VMG_MAX_SAMPLES) hist.shift();

  let instSpeedMps = 0;
  if (prev.lastSample) {
    const dt = (ts - prev.lastSample.ts) / 1000;
    if (dt > 0) instSpeedMps = navDistM(prev.lastSample, p) / dt;
  }

  let vmgMps = 0;
  let hasVmgWindow = false;
  if (hist.length >= 2) {
    let baseIdx = 0;
    for (let i = hist.length - 2; i >= 0; i--) {
      baseIdx = i;
      if (ts - hist[i].ts >= VMG_MIN_WIN_MS) break;
    }
    const oldest = hist[baseIdx];
    const dtWin = (ts - oldest.ts) / 1000;
    if (dtWin >= 2) {
      vmgMps = mode === 'route'
        ? (progressM - oldest.progressM) / dtWin
        : (oldest.distToTargetM - distToTargetM) / dtWin;
      hasVmgWindow = true;
    }
  }

  let shortSpeedMps = 0;
  let shortVmgMps = 0;
  let hasShortWin = false;
  if (hist.length >= 2) {
    let shortIdx = -1;
    for (let i = hist.length - 2; i >= 0; i--) {
      const age = ts - hist[i].ts;
      if (age >= SHORT_MIN_WIN_MS && age <= SHORT_MAX_WIN_MS) shortIdx = i;
      if (age > SHORT_MAX_WIN_MS) break;
    }
    if (shortIdx >= 0) {
      const sb = hist[shortIdx];
      const dtShort = (ts - sb.ts) / 1000;
      shortSpeedMps = navDistM(sb, p) / dtShort;
      shortVmgMps = mode === 'route'
        ? (progressM - sb.progressM) / dtShort
        : (sb.distToTargetM - distToTargetM) / dtShort;
      hasShortWin = true;
    }
  }

  let status = 'moving';
  let lastValidVmgMps = prev.lastValidVmgMps;
  let effectivePaceMps = basePaceMps;
  const isShortBack = hasShortWin && shortVmgMps < BACKWARD_VMG_MPS;
  const isLongBack = hasVmgWindow && vmgMps < BACKWARD_VMG_MPS;
  const isShortPaused = hasShortWin && instSpeedMps < PAUSE_SPEED_MPS && shortSpeedMps < PAUSE_SPEED_MPS;
  const isLongPaused = !hasShortWin && hasVmgWindow && instSpeedMps < PAUSE_SPEED_MPS && Math.abs(vmgMps) < PAUSE_SPEED_MPS;

  if (arrived) {
    status = 'arrived';
    vmgMps = 0;
  } else if (isLongBack || isShortBack) {
    status = 'backward';
    if (isShortBack) vmgMps = Math.min(vmgMps, shortVmgMps);
    effectivePaceMps = basePaceMps;
  } else if (isShortPaused || isLongPaused) {
    status = 'paused';
    vmgMps = 0;
    if (Number.isFinite(lastValidVmgMps) && lastValidVmgMps > 0.2) {
      effectivePaceMps = Math.max(basePaceMps * 0.45, Math.min(basePaceMps * 2.2, lastValidVmgMps * 0.5 + basePaceMps * 0.5));
    }
  } else if (hasVmgWindow && vmgMps >= PAUSE_SPEED_MPS) {
    const clampedVmg = Math.max(basePaceMps * 0.45, Math.min(basePaceMps * 2.2, vmgMps));
    lastValidVmgMps = clampedVmg;
    const spanSec = (ts - hist[0].ts) / 1000;
    const w = Math.max(0.25, Math.min(0.75, spanSec / 240));
    effectivePaceMps = clampedVmg * w + basePaceMps * (1 - w);
  }

  const etaSec = arrived ? 0 : Math.max(0, Math.round(estimateNavBaseSec(remainingM, remainingAscentM, profile, effectivePaceMps)));
  const etaMs = nowMs + etaSec * 1000;

  let sunsetStatus = 'ok';
  let afterDarkMin = 0;
  if (Number.isFinite(sunsetMs)) {
    const diffMin = (etaMs - sunsetMs) / 60000;
    if (diffMin > 0) {
      sunsetStatus = 'red';
      afterDarkMin = Math.ceil(diffMin);
    } else if (diffMin >= -30) {
      sunsetStatus = 'amber';
    }
  }

  return {
    mode, profile, ts, pos: p, accuracyM: acc, samples: hist,
    lastSample: { lat: p.lat, lng: p.lng, ts },
    snap, progressM, remainingM, remainingAscentM, remainingDescentM,
    distToTargetM, xteM, bearingToTargetDeg, offTrackState,
    vmgMps, vmgKmh: vmgMps * 3.6, lastValidVmgMps, effectivePaceMps, basePaceMps,
    etaSec, etaMs, sunsetMs: Number.isFinite(sunsetMs) ? sunsetMs : null,
    sunsetStatus, afterDarkMin, status, arrived, outlierRejected: false
  };
}
