// ViaPeak — Return Zone Derived Evaluation Helper (2D Grid, Route-Aware Return, Dual Horizon, Auto Pace)
import { coreState } from './state.js';
import { getRecentGpsTrack } from './gps.js';
import { isValidRzPt, normRzPt, detectLiveRoutePoints, hasBaseMovedBeyond } from './return-zone-route-sync.js';
import { getLang } from './i18n.js';

export function shouldRefreshUserHorizon(lastUserPt, curUserPt, basePt) {
  if (!isValidRzPt(curUserPt) || !isValidRzPt(basePt)) return false;
  if (!hasBaseMovedBeyond(basePt, curUserPt, 300)) return false;
  if (!isValidRzPt(lastUserPt)) return true;
  return hasBaseMovedBeyond(lastUserPt, curUserPt, 500);
}

export function resolveReturnZoneGridRequest(ctx) {
  const hm = globalThis.HikeMath;
  const fallback = { radiusM: 12000, cellM: 150, gridSize: 160, preferredZoom: 12, allowNetwork: false };
  if (!ctx || !ctx.basePt || !hm || typeof hm.computeReturnZoneGridSpec !== 'function') return fallback;
  const realNowMs = Date.now();
  const nowMs = ctx.simMode === 'tomorrow' && typeof hm.computeTomorrowStartMs === 'function'
    ? hm.computeTomorrowStartMs(realNowMs)
    : realNowMs;
  const weatherSnapshot = typeof ctx.weatherGetter === 'function' ? ctx.weatherGetter() : null;
  const cutoff = typeof hm.resolveReturnCutoff === 'function'
    ? hm.resolveReturnCutoff({
        lat: ctx.basePt.lat, lng: ctx.basePt.lng, nowMs,
        marginMin: ctx.marginMin, useStormCutoff: ctx.useStormCutoff, weatherSnapshot
      })
    : null;
  const pace = typeof hm.resolveReturnPace === 'function'
    ? hm.resolveReturnPace(ctx.paceMode, getRecentGpsTrack(realNowMs), { nowMs: realNowMs })
    : { factor: 1.0 };
  const spec = hm.computeReturnZoneGridSpec(cutoff ? cutoff.budgetMin : 0, {
    twilightBudgetMin: cutoff ? cutoff.twilightBudgetMin : 0,
    paceFactor: pace ? pace.factor : 1.0
  });
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  return {
    radiusM: spec.radiusM,
    cellM: spec.cellM,
    gridSize: spec.size,
    preferredZoom: spec.preferredDemZoom,
    allowNetwork: Boolean(spec.preferredDemZoom === 11 && isOnline)
  };
}

export function needsWiderReturnGrid(costGrid, req) {
  if (!costGrid || !req) return false;
  const curMax = Number(costGrid.maxRadiusM) || 0;
  return Number(req.radiusM) > curMax + 500;
}

export function evaluateReturnZoneSnapshot(ctx) {
  const hm = globalThis.HikeMath;
  if (!ctx || !ctx.active || !ctx.basePt || !hm) return null;

  const realNowMs = Date.now();
  const nowMs = ctx.simMode === 'tomorrow' && typeof hm.computeTomorrowStartMs === 'function'
    ? hm.computeTomorrowStartMs(realNowMs)
    : realNowMs;

  const hasGps = isValidRzPt(coreState.me);
  const liveUserPt = (ctx.simMode === 'live' && hasGps) ? normRzPt(coreState.me) : null;
  const evalPt = liveUserPt || ctx.basePt;
  const weatherSnapshot = typeof ctx.weatherGetter === 'function' ? ctx.weatherGetter() : null;

  const cutoff = hm.resolveReturnCutoff({
    lat: ctx.basePt.lat,
    lng: ctx.basePt.lng,
    nowMs,
    horizonBase: ctx.horizonBase,
    horizonUser: liveUserPt ? ctx.horizonUser : null,
    userLat: liveUserPt ? liveUserPt.lat : null,
    userLng: liveUserPt ? liveUserPt.lng : null,
    marginMin: ctx.marginMin,
    useStormCutoff: ctx.useStormCutoff,
    weatherSnapshot
  });

  const costGrid = ctx.costGrid || null;
  const eleLookup = costGrid && typeof hm.sampleCostGridElev === 'function'
    ? (la, lo) => hm.sampleCostGridElev(costGrid, la, lo)
    : null;
  const pace = hm.resolveReturnPace(ctx.paceMode, getRecentGpsTrack(realNowMs), {
    nowMs: realNowMs,
    eleLookup
  });

  const budgetMin = cutoff ? cutoff.budgetMin : 0;
  const activeRoute = ctx.overlayRoute || detectLiveRoutePoints(ctx.sessionRoute);
  const turnaround = activeRoute && cutoff
    ? hm.computeRouteTurnaround(activeRoute.pts, costGrid, {
        nowMs,
        cutoffMs: cutoff.cutoffMs,
        marginMin: ctx.marginMin,
        budgetMin,
        paceFactor: pace.factor,
        userPt: liveUserPt
      })
    : null;

  let pointEval;
  if (turnaround && turnaround.snappedToRoute && turnaround.routeReturn) {
    const rr = turnaround.routeReturn;
    const inside = budgetMin > 0 && rr.returnMin <= budgetMin + 1e-6;
    const distToEdgeM = budgetMin > 0 ? ((budgetMin - rr.returnMin) * pace.factor / 60) * 4000 : -rr.distToBaseM;
    pointEval = {
      returnMin: rr.returnMin,
      returnGradePct: null,
      ascentM: rr.ascentM,
      descentM: rr.descentM,
      distToBaseM: rr.distToBaseM,
      distToEdgeM,
      inside,
      extrapolated: false,
      source: 'route'
    };
  } else if (costGrid && typeof hm.evaluateGridReturn === 'function') {
    pointEval = hm.evaluateGridReturn(costGrid, evalPt.lat, evalPt.lng, pace.factor, budgetMin);
  } else {
    pointEval = {
      returnMin: 0, returnGradePct: null, ascentM: 0, descentM: 0,
      distToBaseM: 0, distToEdgeM: 0, inside: true, extrapolated: false, source: 'grid'
    };
  }

  const decision = hm.computeDecisionMetrics({
    cutoffMs: cutoff ? cutoff.cutoffMs : null,
    nowMs,
    marginMin: ctx.marginMin,
    budgetMin,
    returnMinFromUser: pointEval.returnMin,
    isAfterSunset: Boolean(cutoff && cutoff.isAfterSunset)
  });

  const polygon = costGrid && cutoff && typeof hm.extractIsochronePolygon === 'function'
    ? hm.extractIsochronePolygon(costGrid, cutoff.budgetMin, pace.factor, cutoff.twilightBudgetMin)
    : null;

  if (pointEval && pointEval.inside && polygon && polygon.safeRing && typeof hm.computeDistanceToRingM === 'function') {
    const ringDistM = hm.computeDistanceToRingM(evalPt, polygon.safeRing);
    if (Number.isFinite(ringDistM) && ringDistM >= 0) pointEval.distToEdgeM = ringDistM;
  }

  const snap = {
    active: ctx.active,
    cardOpen: ctx.cardOpen,
    overlayVisible: ctx.overlayVisible,
    pickingBase: ctx.pickingBase,
    loading: ctx.loading,
    partialDem: ctx.partialDem,
    hasGps,
    hideBasePin: Boolean(ctx.overlayVisible && !ctx.cardOpen && ctx.overlaySource),
    overlaySource: ctx.overlaySource,
    basePt: { ...ctx.basePt },
    baseName: ctx.baseName,
    paceMode: ctx.paceMode,
    marginMin: ctx.marginMin,
    useStormCutoff: ctx.useStormCutoff,
    simMode: ctx.simMode,
    cutoff,
    pace,
    pointEval,
    decision,
    polygon,
    turnaround
  };
  snap.presentation = hm.buildReturnZonePresentation(snap, getLang());
  return snap;
}
