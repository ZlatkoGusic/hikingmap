// ViaPeak — Pure 2.5D Horizon Line-of-Sight, DEM Cap Allowance, Deduplication & Scoring (0 window, 0 DOM)

import { haversineApproxM } from './geo.js';
import {
  calcHorizonElevationAngle,
  sampleHorizonRidgeAngle,
  sampleHorizonBlockingAngle
} from './horizon-profile.js';

export const HORIZON_LOS_CHECK_RATIO = 0.96;
export const HORIZON_LOS_TOL_DEG = 0.04;

/**
 * Distance-aware sharp-summit DEM cap allowance (meters):
 *  - Near Z12 DEM (<= 10.5 km, ~27 m/px): +35 m
 *  - Far  Z10 DEM (>= 13.5 km, ~110 m/px): +90 m
 *  - Smooth linear transition across 10.5..13.5 km (centered on the 12 km Z12->Z10 switch).
 */
export function calcHorizonDemCapAllowanceM(distM) {
  const d = Math.max(0, Number(distM) || 0);
  if (d <= 10500) return 35;
  if (d >= 13500) return 90;
  const t = (d - 10500) / 3000;
  return Math.round((35 + t * 55) * 10) / 10;
}

/**
 * Unified physical Line-of-Sight and 2.5D skyline anchor evaluator.
 * Uses the same 0.96 ray check ratio and 0.04 deg tolerance as `checkHorizonVisibility`.
 */
export function evaluateHorizonTargetLos(profile, azDeg, distM, eyeElevM, eleM, demAtTarget) {
  const capAllowM = calcHorizonDemCapAllowanceM(distM);
  const losElevM = (demAtTarget != null && Number.isFinite(demAtTarget))
    ? Math.min(eleM, demAtTarget + capAllowM)
    : eleM;
  const elevAngleDeg = calcHorizonElevationAngle(eyeElevM, eleM, distM);
  const losAngleDeg = calcHorizonElevationAngle(eyeElevM, losElevM, distM);
  const frontBlocking = sampleHorizonBlockingAngle(profile, azDeg, distM, HORIZON_LOS_CHECK_RATIO);
  const visible = (frontBlocking == null || frontBlocking <= -30)
    ? true
    : (losAngleDeg >= frontBlocking - HORIZON_LOS_TOL_DEG);

  let anchorAngleDeg = losAngleDeg;
  if (visible && profile && profile.skyline) {
    const skyAng = sampleHorizonRidgeAngle(profile, -1, azDeg);
    if (skyAng != null) {
      const floorAng = frontBlocking != null ? Math.max(losAngleDeg, frontBlocking) : losAngleDeg;
      anchorAngleDeg = Math.min(skyAng, floorAng);
    }
  }
  return { elevAngleDeg, losAngleDeg, anchorAngleDeg, visible, frontBlocking, capAllowM };
}

export function normHorizonKey(s) {
  return String(s || '')
    .replace(/\([^)]*\)/g, ' ')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function calcHorizonBearing(lat1, lng1, lat2, lng2) {
  const f1 = (lat1 * Math.PI) / 180;
  const f2 = (lat2 * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function depthBandForDistM(distM) {
  const d = Number(distM) || 0;
  return d <= 3000 ? 0 : d <= 8000 ? 1 : d <= 16000 ? 2 : d <= 30000 ? 3 : 4;
}

export function scoreHorizonTarget(eleM, obsElev, distM, subKind, visible, famous, prominence) {
  const distKm = Math.max(0, Number(distM) || 0) / 1000;
  const kindBonus = subKind === 'volcano'
    ? 180
    : (subKind === 'peak' || subKind === 'mountain'
      ? 140
      : (subKind === 'viewpoint' ? 90 : (subKind === 'hill' ? 40 : 0)));
  const globalBonus = (famous ? 240 : 0) + Math.min(350, (Number(prominence) || 0) * 0.35);
  return (eleM * 0.72 + Math.max(0, eleM - obsElev) * 0.58) / (1 + distKm / 30)
    + kindBonus + globalBonus + (visible ? 1200 : 0);
}

/**
 * Merges a candidate into an existing output entry if it matches by normalized base name,
 * angular/distance proximity, or tight spatial+elevation proximity.
 * Returns true if the candidate was merged as a duplicate, false otherwise.
 */
export function mergeHorizonDuplicate(out, c, eleM, key, mode, dedupRadiusM, ctx = null) {
  const candEle = Math.round(Number(eleM) || 0);
  const candAz = ctx && Number.isFinite(ctx.azDeg) ? ctx.azDeg : null;
  const candDist = ctx && Number.isFinite(ctx.distM) ? ctx.distM : null;
  const sameNmDistM = mode === 'mountains' ? Math.max(4500, dedupRadiusM * 3) : Math.max(1500, Number(dedupRadiusM) || 1500);
  const stripParens = (nm) => String(nm || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();

  for (let j = 0; j < out.length; j++) {
    const ex = out[j];
    const exKey = ex._key != null ? ex._key : normHorizonKey(ex.name);
    const sameNm = Boolean(key && exKey === key);
    const nearM = haversineApproxM(c.lat, c.lng, ex.lat, ex.lng);
    const eleDiff = Math.abs(candEle - ex.eleM);
    let azDistMatch = false;
    if (sameNm && candAz != null && candDist != null && Number.isFinite(ex.azDeg) && Number.isFinite(ex.distM)) {
      const dAz = Math.abs(((candAz - ex.azDeg + 540) % 360) - 180);
      azDistMatch = dAz < 1.2 && Math.abs(candDist - ex.distM) < 1500;
    }
    const sameEleOffsetMatch = sameNm && eleDiff <= 10 && nearM <= 6500;
    const spatialMatch = mode === 'mountains' ? (nearM < 3000) : (nearM <= 250 && eleDiff <= 35);

    if ((sameNm && nearM <= sameNmDistM) || azDistMatch || sameEleOffsetMatch || spatialMatch) {
      if (candEle > ex.eleM) ex.eleM = candEle;
      if (c.mountain && !ex.mountain) ex.mountain = c.mountain;
      if (c.peakName && !ex.peakName) ex.peakName = c.peakName;
      const exClean = stripParens(ex.name);
      const cClean = stripParens(c.name);
      if (exClean && ex.name !== exClean && !ex.mountain) {
        const mParen = String(ex.name || '').match(/\(([^)]+)\)/);
        if (mParen && mParen[1]) ex.mountain = mParen[1].trim();
        ex.name = exClean;
      }
      if (cClean && (!ex.name || (cClean.length > ex.name.length && !/\(/.test(c.name)))) {
        ex.name = cClean;
      }
      if (!ex.mountain && /\(([^)]+)\)/.test(String(c.name || ''))) {
        const mParen = String(c.name).match(/\(([^)]+)\)/);
        if (mParen && mParen[1]) ex.mountain = mParen[1].trim();
      }
      return true;
    }
  }
  return false;
}
