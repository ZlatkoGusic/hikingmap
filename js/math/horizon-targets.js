// ViaPeak — 2.5D Terrain Horizon target projection & optical zoom math

import { HORIZON_ZOOM_STEPS } from './constants.js';
import { haversineApproxM, normAngle360 } from './geo.js';
import { BALKAN_MOUNTAINS, BALKAN_PEAKS } from './horizon-catalog.js';
import {
  calcHorizonElevationAngle,
  sampleHorizonRidgeAngle,
  checkHorizonVisibility
} from './horizon-profile.js';

/**
 * Computes optical zoom horizontal field-of-view for the 2.5D Panoramski Horizont.
 * Clamps optical zoom cleanly to [1.0x .. 4.0x] (84° down to 21°).
 */
export function calcHorizonZoomFov(baseFovDeg = 84, zoomFactor = 1) {
  const base = Number.isFinite(Number(baseFovDeg)) && Number(baseFovDeg) > 10 ? Number(baseFovDeg) : 84;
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
 * curvature-adjusted elevation angle, atmospheric depth band (0..3), and LoS visibility.
 */
export function projectHorizonTargets(obs, rawTargets, profile, opts = {}) {
  if (!obs || !Number.isFinite(Number(obs.lat)) || !Number.isFinite(Number(obs.lng))) return [];
  const mode = opts.mode === 'mountains' ? 'mountains' : 'peaks';
  const maxDistM = (Number(opts.maxDistKm) || 65) * 1000;
  const minDistM = Number(opts.minDistM) || 250;
  const sampleElevFn = typeof opts.sampleElevFn === 'function' ? opts.sampleElevFn : null;
  const obsElev = Number.isFinite(Number(obs.ele)) ? Number(obs.ele) : (profile ? profile.obsElevM : 0);
  const list = Array.isArray(rawTargets) ? rawTargets : [];

  const normKey = (s) => String(s || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

  const calcBearing = (lat1, lng1, lat2, lng2) => {
    const f1 = (lat1 * Math.PI) / 180, f2 = (lat2 * Math.PI) / 180;
    const dl = ((lng2 - lng1) * Math.PI) / 180;
    const y = Math.sin(dl) * Math.cos(f2);
    const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  };

  const depthBandFor = (d) => (d <= 3000 ? 0 : d <= 8000 ? 1 : d <= 16000 ? 2 : d <= 30000 ? 3 : 4);

  // Build mountain reference list for enriching peaks with parent mountain/massif name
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
    // Combine OSM mountain_range / ridge items + curated Balkan mountain massifs
    for (let i = 0; i < mountainRefs.length; i++) {
      const m = mountainRefs[i];
      candidates.push({
        name: m.name,
        peakName: m.peakName || '',
        lat: Number(m.lat),
        lng: Number(m.lng),
        ele: m.ele != null && Number.isFinite(Number(m.ele)) ? Number(m.ele) : null,
        kind: 'mountain',
        source: m.source || 'range'
      });
    }
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.name || t.kind !== 'ridge') continue;
      candidates.push({
        name: t.name,
        peakName: '',
        lat: Number(t.lat),
        lng: Number(t.lng),
        ele: t.ele != null && Number.isFinite(Number(t.ele)) ? Number(t.ele) : null,
        kind: 'mountain',
        source: 'ridge'
      });
    }
    // Worldwide fallback: if fewer than 6 mountain ranges in radius, group prominent peaks into ~10km massif sectors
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
        let el = p.ele != null && Number.isFinite(Number(p.ele)) ? Number(p.ele) : null;
        if (el == null && sampleElevFn) {
          const sEl = sampleElevFn(pLat, pLng);
          if (sEl != null && Number.isFinite(sEl)) el = Math.round(sEl);
        }
        if (el == null) continue;
        const eyeElev = profile && Number.isFinite(profile.obsElevM) ? profile.obsElevM : (obsElev + 2);
        const az = calcBearing(obs.lat, obs.lng, pLat, pLng);
        const demAt = sampleElevFn ? sampleElevFn(pLat, pLng) : null;
        const losEl = (demAt != null && Number.isFinite(demAt)) ? Math.min(el, demAt + 25) : el;
        const vis = checkHorizonVisibility(profile, az, d, calcHorizonElevationAngle(eyeElev, losEl, d));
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
    // Peaks mode ('Vrhovi'): global OSM peaks/volcanoes/hills/viewpoints/saddles + markers + offline regional supplement
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.name) continue;
      if (t.kind !== 'peak' && t.kind !== 'volcano' && t.kind !== 'hill' && t.kind !== 'viewpoint' && t.kind !== 'saddle' && t.kind !== 'marker') continue;
      candidates.push({
        name: t.name,
        mountain: t.mountain || '',
        lat: Number(t.lat),
        lng: Number(t.lng),
        ele: t.ele != null && Number.isFinite(Number(t.ele)) ? Number(t.ele) : null,
        kind: 'peak',
        subKind: t.subKind || (t.kind === 'marker' ? 'peak' : t.kind),
        source: t.source || 'osm',
        famous: !!t.famous,
        prominence: Number(t.prominence) || 0
      });
    }
    for (let i = 0; i < BALKAN_PEAKS.length; i++) {
      const p = BALKAN_PEAKS[i];
      candidates.push({
        name: p.name,
        mountain: p.mountain || '',
        lat: p.lat,
        lng: p.lng,
        ele: p.ele,
        kind: 'peak',
        subKind: p.subKind || 'peak',
        source: 'curated'
      });
    }
    for (let i = 0; i < BALKAN_MOUNTAINS.length; i++) {
      const m = BALKAN_MOUNTAINS[i];
      candidates.push({
        name: m.peakName || m.name,
        mountain: m.name !== m.peakName ? m.name : '',
        lat: m.lat,
        lng: m.lng,
        ele: m.ele,
        kind: 'peak',
        subKind: 'peak',
        source: 'curated'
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
    let eleM = c.ele;
    if (eleM == null || !Number.isFinite(eleM)) {
      const sampled = sampleElevFn ? sampleElevFn(c.lat, c.lng) : null;
      if (sampled != null && Number.isFinite(sampled)) eleM = Math.round(sampled);
    }
    if (eleM == null || !Number.isFinite(eleM)) continue;

    const key = normKey(c.name);
    let dup = false;
    for (let j = 0; j < out.length; j++) {
      const ex = out[j];
      const sameNm = ex._key === key;
      const nearM = haversineApproxM(c.lat, c.lng, ex.lat, ex.lng);
      if ((sameNm && nearM < dedupRadiusM * 3) || nearM < (mode === 'mountains' ? 3000 : 350)) {
        // Prefer higher elevation / curated metadata if duplicate
        if (eleM > ex.eleM || (!ex.mountain && c.mountain)) {
          ex.eleM = Math.max(ex.eleM, eleM);
          if (c.mountain && !ex.mountain) ex.mountain = c.mountain;
          if (c.peakName && !ex.peakName) ex.peakName = c.peakName;
        }
        dup = true;
        break;
      }
    }
    if (dup) continue;

    const azDeg = calcBearing(obs.lat, obs.lng, c.lat, c.lng);
    const eyeElev = profile && Number.isFinite(profile.obsElevM) ? profile.obsElevM : (obsElev + 2);
    const demAtTarget = sampleElevFn ? sampleElevFn(c.lat, c.lng) : null;
    // Compare LoS against consistent DEM elevation (allowing small +25m sharp-summit prominence)
    // so inflated OSM altitude tags cannot peek artificially over a solid blocking mountain ridge.
    const losElevM = (demAtTarget != null && Number.isFinite(demAtTarget))
      ? Math.min(eleM, demAtTarget + 25)
      : eleM;
    const elevAngleDeg = calcHorizonElevationAngle(eyeElev, eleM, distM);
    const losAngleDeg = calcHorizonElevationAngle(eyeElev, losElevM, distM);
    let visible = checkHorizonVisibility(profile, azDeg, distM, losAngleDeg);
    const depthBand = depthBandFor(distM);

    // Anchor visible summit diamond directly onto the continuous 2.5D terrain surface at its exact optical angle
    let anchorAngleDeg = losAngleDeg;
    if (profile && profile.skyline && profile.cumMax) {
      const skyAng = sampleHorizonRidgeAngle(profile, -1, azDeg);
      // Find foreground blocking angle strictly up to 0.96*distM
      const numRays = profile.numRays || 720;
      const normAz = normAngle360(azDeg);
      const rf = (normAz * numRays) / 360;
      const r0 = Math.floor(rf) % numRays;
      const r1 = (r0 + 1) % numRays;
      const frac = rf - Math.floor(rf);
      const dCheck = distM * 0.96;
      let sIdx = -1;
      for (let s = 0; s < profile.stepCount; s++) {
        if (profile.sampleDists[s] <= dCheck) sIdx = s;
        else break;
      }
      let frontBlocking = -30;
      if (sIdx >= 0) {
        const b0 = profile.cumMax[r0 * profile.stepCount + sIdx];
        const b1 = profile.cumMax[r1 * profile.stepCount + sIdx];
        frontBlocking = (b0 > -35 && b1 > -35) ? (b0 + (b1 - b0) * frac) : Math.max(b0, b1);
      }
      if (losAngleDeg < frontBlocking - 0.04) {
        visible = false;
      } else if (skyAng != null) {
        // Clamp cleanly onto rendered terrain surface (never floating into the sky above skyline, never buried under foreground)
        anchorAngleDeg = Math.min(skyAng, Math.max(losAngleDeg, frontBlocking));
      }
    }

    let mountain = c.mountain || '';
    if (mode === 'peaks' && !mountain && c.source !== 'curated') {
      let bestM = null, bestMD = Infinity;
      for (let k = 0; k < mountainRefs.length; k++) {
        const mr = mountainRefs[k];
        if (normKey(mr.name) === key) continue;
        const md = haversineApproxM(c.lat, c.lng, mr.lat, mr.lng);
        const isBigMassif = mr.kind === 'mountain_range' || (Number(mr.ele) || 0) >= 1450;
        const maxR = isBigMassif ? 6500 : 2500;
        if (md < maxR && md < bestMD) {
          bestMD = md;
          bestM = mr.name;
        }
      }
      if (bestM) mountain = bestM;
    }

    const distKm = distM / 1000;
    const subKind = mode === 'mountains'
      ? (c.source === 'ridge' ? 'ridge' : 'mountain')
      : (c.subKind || 'peak');
    const kindBonus = subKind === 'volcano' ? 180 : (subKind === 'peak' || subKind === 'mountain' ? 140 : (subKind === 'viewpoint' ? 90 : (subKind === 'hill' ? 40 : 0)));
    const globalBonus = (c.famous ? 240 : 0) + Math.min(350, (Number(c.prominence) || 0) * 0.35);
    const prominenceScore = (eleM * 0.72 + Math.max(0, eleM - obsElev) * 0.58) / (1 + distKm / 30) + kindBonus + globalBonus + (visible ? 1200 : 0);
    out.push({
      name: c.name,
      peakName: c.peakName || '',
      mountain,
      kind: mode === 'mountains' ? 'mountain' : 'peak',
      subKind,
      lat: c.lat,
      lng: c.lng,
      eleM: Math.round(eleM),
      relElevM: Math.round(eleM - obsElev),
      distM: Math.round(distM),
      azDeg: Math.round(azDeg * 10) / 10,
      elevAngleDeg: Math.round(elevAngleDeg * 100) / 100,
      anchorAngleDeg: Math.round(anchorAngleDeg * 100) / 100,
      depthBand,
      visible,
      score: Math.round(prominenceScore),
      _key: key
    });
  }

  out.sort((a, b) => (b.score - a.score) || (a.distM - b.distM));
  for (let i = 0; i < out.length; i++) delete out[i]._key;
  return out;
}
