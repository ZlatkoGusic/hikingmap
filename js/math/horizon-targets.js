// ViaPeak — 2.5D Terrain Horizon target projection & optical zoom math

import { HORIZON_ZOOM_STEPS } from './constants.js';
import { haversineApproxM } from './geo.js';
import { BALKAN_MOUNTAINS, BALKAN_PEAKS } from './horizon-catalog.js';
import {
  evaluateHorizonTargetLos,
  normHorizonKey,
  calcHorizonBearing,
  depthBandForDistM,
  scoreHorizonTarget,
  mergeHorizonDuplicate
} from './horizon-los.js';

/**
 * Computes optical zoom horizontal field-of-view for the 2.5D Panoramski Horizont.
 * Clamps optical zoom cleanly to [1.0x .. 4.0x] (default 56° -> 14°, natural 2.4x = 23.33°).
 */
export function calcHorizonZoomFov(baseFovDeg = 56, zoomFactor = 1) {
  const base = Number.isFinite(Number(baseFovDeg)) && Number(baseFovDeg) > 10 ? Number(baseFovDeg) : 56;
  const zRaw = Number.isFinite(Number(zoomFactor)) ? Number(zoomFactor) : 1;
  const zoom = Math.round(Math.max(1, Math.min(4, zRaw)) * 100) / 100;
  const fovDeg = Math.round((base / zoom) * 100) / 100;
  return { zoom, fovDeg };
}

export function stepHorizonZoom(currentZoom = 1, dir = 1) {
  if (dir === 0) return 1;
  const cur = Number.isFinite(Number(currentZoom)) ? Number(currentZoom) : 1;
  if (dir > 0) {
    for (let i = 0; i < HORIZON_ZOOM_STEPS.length; i++) {
      if (HORIZON_ZOOM_STEPS[i] > cur + 0.05) return HORIZON_ZOOM_STEPS[i];
    }
    return HORIZON_ZOOM_STEPS[HORIZON_ZOOM_STEPS.length - 1];
  }
  for (let i = HORIZON_ZOOM_STEPS.length - 1; i >= 0; i--) {
    if (HORIZON_ZOOM_STEPS[i] < cur - 0.05) return HORIZON_ZOOM_STEPS[i];
  }
  return HORIZON_ZOOM_STEPS[0];
}

/**
 * Projects and filters peaks (`mode: 'peaks'`) or mountain massifs (`mode: 'mountains'`)
 * around an observer into sorted horizon targets with exact azimuth, distance,
 * curvature-adjusted elevation angle, atmospheric depth band (0..4), and unified LoS visibility.
 */
export function projectHorizonTargets(obs, rawTargets, profile, opts = {}) {
  if (!obs || !Number.isFinite(Number(obs.lat)) || !Number.isFinite(Number(obs.lng))) return [];
  const mode = opts.mode === 'mountains' ? 'mountains' : 'peaks';
  const maxDistM = (Number(opts.maxDistKm) || 65) * 1000;
  const minDistM = Number(opts.minDistM) || 250;
  const sampleElevFn = typeof opts.sampleElevFn === 'function' ? opts.sampleElevFn : null;
  const obsElev = Number.isFinite(Number(obs.ele)) ? Number(obs.ele) : (profile ? profile.obsElevM : 0);
  const eyeElev = profile && Number.isFinite(profile.obsElevM) ? profile.obsElevM : (obsElev + 2);
  const list = Array.isArray(rawTargets) ? rawTargets : [];

  const mountainRefs = [];
  for (let i = 0; i < BALKAN_MOUNTAINS.length; i++) {
    const m = BALKAN_MOUNTAINS[i];
    if (haversineApproxM(obs.lat, obs.lng, m.lat, m.lng) <= maxDistM + 15000) {
      mountainRefs.push(m);
    }
  }
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (t && (t.kind === 'mountain' || t.kind === 'mountain_range') && t.name) {
      mountainRefs.push(t);
    }
  }

  const candidates = [];
  if (mode === 'mountains') {
    for (let i = 0; i < mountainRefs.length; i++) {
      const m = mountainRefs[i];
      candidates.push({
        name: m.name, peakName: m.peakName || '',
        lat: Number(m.lat), lng: Number(m.lng),
        ele: m.ele != null && Number.isFinite(Number(m.ele)) ? Number(m.ele) : null,
        kind: 'mountain', source: m.source || 'range'
      });
    }
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.name || t.kind !== 'ridge') continue;
      candidates.push({
        name: t.name, peakName: '', lat: Number(t.lat), lng: Number(t.lng),
        ele: t.ele != null && Number.isFinite(Number(t.ele)) ? Number(t.ele) : null,
        kind: 'mountain', source: 'ridge'
      });
    }
    const inRange = candidates.filter(c => {
      const d = haversineApproxM(obs.lat, obs.lng, c.lat, c.lng);
      return d >= minDistM && d <= maxDistM;
    });
    if (inRange.length < 6) {
      const sectorMap = new Map();
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!p || !p.name || (p.kind !== 'peak' && p.kind !== 'volcano')) continue;
        const pLat = Number(p.lat), pLng = Number(p.lng);
        if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;
        const d = haversineApproxM(obs.lat, obs.lng, pLat, pLng);
        if (d < minDistM || d > maxDistM) continue;
        const demAt = sampleElevFn ? sampleElevFn(pLat, pLng) : null;
        let el = p.ele != null && Number.isFinite(Number(p.ele)) ? Number(p.ele) : null;
        if (el == null && demAt != null && Number.isFinite(demAt)) el = Math.round(demAt);
        if (el == null) continue;
        const az = calcHorizonBearing(obs.lat, obs.lng, pLat, pLng);
        const vis = evaluateHorizonTargetLos(profile, az, d, eyeElev, el, demAt).visible;
        const cellKey = Math.round(pLat * 14) + ',' + Math.round(pLng * 14);
        const prev = sectorMap.get(cellKey);
        const better = !prev || (vis && !prev._vis) || (vis === prev._vis && el > prev.ele);
        if (better) {
          sectorMap.set(cellKey, {
            name: p.name, peakName: p.name, lat: pLat, lng: pLng,
            ele: el, kind: 'mountain', source: 'cluster',
            famous: !!p.famous, prominence: Number(p.prominence) || 0, _vis: vis
          });
        }
      }
      sectorMap.forEach(v => { delete v._vis; candidates.push(v); });
    }
  } else {
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.name) continue;
      if (t.kind !== 'peak' && t.kind !== 'volcano' && t.kind !== 'hill' && t.kind !== 'viewpoint' && t.kind !== 'saddle' && t.kind !== 'marker') continue;
      candidates.push({
        name: t.name, mountain: t.mountain || '',
        lat: Number(t.lat), lng: Number(t.lng),
        ele: t.ele != null && Number.isFinite(Number(t.ele)) ? Number(t.ele) : null,
        kind: 'peak', subKind: t.subKind || (t.kind === 'marker' ? 'peak' : t.kind),
        source: t.source || 'osm', famous: !!t.famous, prominence: Number(t.prominence) || 0
      });
    }
    for (let i = 0; i < BALKAN_PEAKS.length; i++) {
      const p = BALKAN_PEAKS[i];
      candidates.push({
        name: p.name, mountain: p.mountain || '', lat: p.lat, lng: p.lng,
        ele: p.ele, kind: 'peak', subKind: p.subKind || 'peak', source: 'curated'
      });
    }
    for (let i = 0; i < BALKAN_MOUNTAINS.length; i++) {
      const m = BALKAN_MOUNTAINS[i];
      candidates.push({
        name: m.peakName || m.name, mountain: m.name !== m.peakName ? m.name : '',
        lat: m.lat, lng: m.lng, ele: m.ele, kind: 'peak', subKind: 'peak', source: 'curated'
      });
    }
  }

  const dedupRadiusM = mode === 'mountains' ? 4500 : 1100;
  const out = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng) || !c.name) continue;
    const distM = haversineApproxM(obs.lat, obs.lng, c.lat, c.lng);
    if (distM < minDistM || distM > maxDistM) continue;
    const demAtTarget = sampleElevFn ? sampleElevFn(c.lat, c.lng) : null;
    let eleM = c.ele;
    if ((eleM == null || !Number.isFinite(eleM)) && demAtTarget != null && Number.isFinite(demAtTarget)) {
      eleM = Math.round(demAtTarget);
    }
    if (eleM == null || !Number.isFinite(eleM)) continue;

    const key = normHorizonKey(c.name);
    const azDeg = calcHorizonBearing(obs.lat, obs.lng, c.lat, c.lng);
    if (mergeHorizonDuplicate(out, c, eleM, key, mode, dedupRadiusM, { azDeg, distM })) continue;
    const los = evaluateHorizonTargetLos(profile, azDeg, distM, eyeElev, eleM, demAtTarget);
    const depthBand = depthBandForDistM(distM);

    let mountain = c.mountain || '';
    if (mode === 'peaks' && !mountain && c.source !== 'curated') {
      let bestM = null, bestMD = Infinity;
      for (let k = 0; k < mountainRefs.length; k++) {
        const mr = mountainRefs[k];
        if (normHorizonKey(mr.name) === key) continue;
        const md = haversineApproxM(c.lat, c.lng, mr.lat, mr.lng);
        const isBigMassif = mr.kind === 'mountain_range' || (Number(mr.ele) || 0) >= 1450;
        const maxR = isBigMassif ? 6500 : 2500;
        if (md < maxR && md < bestMD) { bestMD = md; bestM = mr.name; }
      }
      if (bestM) mountain = bestM;
    }

    const subKind = mode === 'mountains'
      ? (c.source === 'ridge' ? 'ridge' : 'mountain')
      : (c.subKind || 'peak');
    const score = scoreHorizonTarget(eleM, obsElev, distM, subKind, los.visible, c.famous, c.prominence);

    out.push({
      name: c.name, peakName: c.peakName || '', mountain,
      kind: mode === 'mountains' ? 'mountain' : 'peak', subKind,
      lat: c.lat, lng: c.lng, eleM: Math.round(eleM), relElevM: Math.round(eleM - obsElev),
      distM: Math.round(distM), azDeg: Math.round(azDeg * 10) / 10,
      elevAngleDeg: Math.round(los.elevAngleDeg * 100) / 100,
      anchorAngleDeg: Math.round(los.anchorAngleDeg * 100) / 100,
      depthBand, visible: los.visible, score: Math.round(score), _key: key
    });
  }

  out.sort((a, b) => (b.score - a.score) || (a.distM - b.distM));
  for (let i = 0; i < out.length; i++) delete out[i]._key;
  return out;
}
