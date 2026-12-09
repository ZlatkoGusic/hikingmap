// ViaPeak — Alpska Topo DEM contour extraction and scale-aware zoom/contour styling

import { calcScaleBar } from './geo.js';

/**
 * Fast Marching Squares contour extractor at global elevation multiples.
 * elevGrid has dimensions cols x rows covering [0..cols-1] x [0..rows-1].
 * Returns { minor: number[], major: number[], labels: Array<{x,y,angleRad,elev}> }
 * where minor/major are flat [x1, y1, x2, y2, ...] segment arrays in grid coords.
 */
export function extractDemContours(elevGrid, cols, rows, intervalM = 20, indexEveryM = 100) {
  const minor = [];
  const major = [];
  const labels = [];
  if (!elevGrid || cols < 2 || rows < 2 || intervalM <= 0) return { minor, major, labels };

  let minE = Infinity, maxE = -Infinity;
  const total = cols * rows;
  for (let i = 0; i < total; i++) {
    const v = elevGrid[i];
    if (v < minE) minE = v;
    if (v > maxE) maxE = v;
  }
  if (!Number.isFinite(minE) || !Number.isFinite(maxE) || maxE - minE < 0.5) {
    return { minor, major, labels };
  }

  const firstLvl = Math.ceil(minE / intervalM) * intervalM;
  const lastLvl = Math.floor(maxE / intervalM) * intervalM;
  if (firstLvl > lastLvl) return { minor, major, labels };

  // Edge lookup per 4-bit case (TL=8, TR=4, BR=2, BL=1), edges: 0=top, 1=right, 2=bottom, 3=left
  const CASES = [
    null,
    [3, 2], [2, 1], [3, 1],
    [0, 1], [0, 3, 2, 1], [0, 2], [0, 3],
    [0, 3], [0, 2], [0, 1, 3, 2], [0, 1],
    [3, 1], [2, 1], [3, 2], null
  ];

  const interp = (a, b, lvl) => {
    const d = b - a;
    if (Math.abs(d) < 1e-6) return 0.5;
    const t = (lvl - a) / d;
    return t < 0 ? 0 : (t > 1 ? 1 : t);
  };

  const marginX = Math.max(2, Math.floor(cols * 0.14));
  const marginY = Math.max(2, Math.floor(rows * 0.14));

  for (let lvl = firstLvl; lvl <= lastLvl; lvl += intervalM) {
    if (lvl <= 0) continue; // skip sea-level shoreline noise
    const isMajor = indexEveryM > 0 && Math.abs(lvl % indexEveryM) < 1e-6;
    const target = isMajor ? major : minor;
    let bestLbl = null;
    let bestLblDist2 = Infinity;
    const cxMid = (cols - 1) * 0.5;
    const cyMid = (rows - 1) * 0.5;

    for (let y = 0; y < rows - 1; y++) {
      const r0 = y * cols;
      const r1 = (y + 1) * cols;
      for (let x = 0; x < cols - 1; x++) {
        const tl = elevGrid[r0 + x];
        const tr = elevGrid[r0 + x + 1];
        const bl = elevGrid[r1 + x];
        const br = elevGrid[r1 + x + 1];
        const cMin = Math.min(tl, tr, bl, br);
        const cMax = Math.max(tl, tr, bl, br);
        if (lvl < cMin || lvl > cMax) continue;

        const code = (tl >= lvl ? 8 : 0) | (tr >= lvl ? 4 : 0) | (br >= lvl ? 2 : 0) | (bl >= lvl ? 1 : 0);
        const edges = CASES[code];
        if (!edges) continue;

        for (let ei = 0; ei < edges.length; ei += 2) {
          const e1 = edges[ei], e2 = edges[ei + 1];
          let x1, y1, x2, y2;
          if (e1 === 0) { x1 = x + interp(tl, tr, lvl); y1 = y; }
          else if (e1 === 1) { x1 = x + 1; y1 = y + interp(tr, br, lvl); }
          else if (e1 === 2) { x1 = x + interp(bl, br, lvl); y1 = y + 1; }
          else { x1 = x; y1 = y + interp(tl, bl, lvl); }

          if (e2 === 0) { x2 = x + interp(tl, tr, lvl); y2 = y; }
          else if (e2 === 1) { x2 = x + 1; y2 = y + interp(tr, br, lvl); }
          else if (e2 === 2) { x2 = x + interp(bl, br, lvl); y2 = y + 1; }
          else { x2 = x; y2 = y + interp(tl, bl, lvl); }

          target.push(x1, y1, x2, y2);

          if (isMajor && x >= marginX && x <= cols - 1 - marginX && y >= marginY && y <= rows - 1 - marginY) {
            const mx = 0.5 * (x1 + x2);
            const my = 0.5 * (y1 + y2);
            const dx = x2 - x1, dy = y2 - y1;
            if (dx * dx + dy * dy > 0.08) {
              const d2 = (mx - cxMid) * (mx - cxMid) + (my - cyMid) * (my - cyMid);
              if (d2 < bestLblDist2) {
                let ang = Math.atan2(dy, dx);
                if (ang > Math.PI / 2) ang -= Math.PI;
                else if (ang < -Math.PI / 2) ang += Math.PI;
                bestLblDist2 = d2;
                bestLbl = { x: mx, y: my, angleRad: ang, elev: Math.round(lvl) };
              }
            }
          }
        }
      }
    }
    if (bestLbl) labels.push(bestLbl);
  }

  return { minor, major, labels };
}

/**
 * Smoothly interpolates piecewise-linear stops [[z0, v0], [z1, v1], ...] for continuous zoom scaling.
 */
function _lerpStops(z, stops) {
  if (z <= stops[0][0]) return stops[0][1];
  const last = stops[stops.length - 1];
  if (z >= last[0]) return last[1];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    if (z <= b[0]) {
      const f = b[0] > a[0] ? (z - a[0]) / (b[0] - a[0]) : 0;
      return a[1] + (b[1] - a[1]) * f;
    }
  }
  return last[1];
}

/**
 * Computes strictly monotonic, refined light screen-pixel typography, symbol sizes,
 * and strict scale-tiered visibility rules for any continuous fractional zoom (zoomSnap: 0).
 * Guarantees:
 * - Fonts NEVER shrink when zooming in (monotonic in zoom)
 * - Cities > Towns > Villages > Hamlets > Peaks > POIs at every zoom level
 * - > 5 km scale (10 km+): ONLY Cities (and major Towns at 10 km); NO villages, hamlets, peaks, or POIs
 * - <= 5 km scale: Villages appear; NO peaks, hamlets, or POIs yet
 * - <= 2 km scale: Prominent Mountain Peaks appear; NO hamlets/suburbs or POIs yet
 * - <= 1 km scale: Hamlets/suburbs + Major Hiking POIs appear
 * - <= 500 m scale: Full hiking detail + larger POI symbols + contour numbers
 */
export function getAlpTopoZoomStyle(zoom, scaleMeters) {
  const z = Number.isFinite(zoom) ? Math.max(0, Math.min(20, zoom)) : 12;
  const scM = Number.isFinite(scaleMeters) && scaleMeters > 0
    ? scaleMeters
    : (156543.03392 * 0.72 / Math.pow(2, z)) * 70;

  const r1 = v => Math.round(v * 10) / 10;

  // Monotonic, crisp Swiss/Alpine cartographic font scale (Noto Sans / Noto Serif, no stroke):
  // Strictly preserves City > Town > Village > Hamlet > Peak1 > Peak2 at every zoom.
  const countryPx = r1(_lerpStops(z, [[5, 13.5], [7, 14.8], [9, 16.0]]));
  const cityPx = r1(_lerpStops(z, [[6, 14.8], [8, 16.2], [10, 17.4], [12, 18.6], [14, 19.8], [16, 20.8], [18, 21.8]]));
  const townPx = r1(_lerpStops(z, [[6, 13.0], [8, 14.2], [10, 15.2], [12, 16.2], [14, 17.2], [16, 18.2], [18, 19.0]]));
  const villagePx = r1(_lerpStops(z, [[9, 11.8], [11, 12.6], [13, 13.6], [14, 14.4], [16, 15.2], [18, 16.0]]));
  const hamletPx = r1(_lerpStops(z, [[10, 11.0], [12, 11.6], [13, 12.2], [14, 12.8], [16, 13.4], [18, 14.0]]));
  const lakePx = r1(_lerpStops(z, [[8, 11.2], [10, 12.0], [12, 12.8], [14, 13.6], [16, 14.4], [18, 15.2]]));
  const peakTier1Px = r1(_lerpStops(z, [[10, 10.8], [12, 11.4], [14, 12.2], [16, 12.8], [18, 13.4]]));
  const peakTier2Px = r1(_lerpStops(z, [[11, 10.0], [13, 10.6], [14, 11.2], [16, 11.8], [18, 12.4]]));
  const poiMajorPx = r1(_lerpStops(z, [[11, 10.0], [13, 10.6], [14, 11.2], [16, 11.8], [18, 12.2]]));
  const poiMinorPx = r1(_lerpStops(z, [[13, 9.4], [14, 10.0], [16, 10.6], [18, 11.0]]));
  const localityPx = r1(_lerpStops(z, [[12, 9.8], [14, 10.4], [16, 11.0], [18, 11.6]]));
  const riverPx = r1(_lerpStops(z, [[11, 10.2], [13, 10.8], [14, 11.4], [16, 12.2], [18, 12.8]]));
  const streamPx = r1(_lerpStops(z, [[13, 9.4], [14, 10.0], [16, 10.6], [18, 11.2]]));
  const contourPx = r1(_lerpStops(z, [[13, 8.8], [15, 9.4], [17, 10.0]]));

  // Refined proportional dots & peak marks; hiking POI icons remain large at <= 500 m
  const cityDotR = r1(_lerpStops(z, [[6, 3.4], [9, 4.0], [12, 4.6], [15, 5.2], [18, 5.6]]));
  const townDotR = r1(_lerpStops(z, [[7, 2.8], [10, 3.4], [13, 4.0], [16, 4.5], [18, 4.8]]));
  const villageDotR = r1(_lerpStops(z, [[9, 2.2], [12, 2.8], [14, 3.2], [16, 3.6], [18, 4.0]]));
  const hamletDotR = r1(_lerpStops(z, [[11, 1.8], [13, 2.2], [15, 2.6], [18, 3.0]]));
  const peakArm1 = r1(_lerpStops(z, [[10, 3.2], [13, 3.8], [15, 4.4], [18, 4.8]]));
  const peakArm2 = r1(_lerpStops(z, [[11, 2.6], [13, 3.2], [15, 3.6], [18, 4.0]]));
  const poiMajorIcon = r1(_lerpStops(z, [[11, 15.0], [12.5, 18.5], [13.5, 24.5], [14.5, 27.0], [16, 29.5], [18, 32.0]]));
  const poiMedIcon = r1(_lerpStops(z, [[12, 13.5], [13.0, 16.5], [13.5, 20.5], [14.5, 22.5], [16, 24.5], [18, 26.5]]));
  const poiMinorIcon = r1(_lerpStops(z, [[13, 12.5], [13.5, 16.8], [14.5, 18.5], [16, 20.5], [18, 22.5]]));

  // Strict scale-based peak tiers: visible ONLY up to 2 km scale (scM <= 2000)!
  let peakTier = 0;
  if (scM <= 2000) {
    if (scM > 1000) peakTier = 1;       // 2 km scale: dominant named summits only
    else if (scM > 500) peakTier = 2;   // 1 km scale: prominent named peaks
    else peakTier = 3;                  // <= 500 m scale: all named peaks + spot elevations
  }

  // Airy collision padding & POI rank threshold by scale for clean topo legibility
  const labelPad = scM > 5000 ? 18 : (scM > 2000 ? 14 : (scM > 1000 ? 12 : (scM > 500 ? 9 : 6)));
  const poiMinRank = scM > 500 ? 4 : (scM > 200 ? 2 : 0);

  return {
    countryPx, cityPx, townPx, villagePx, hamletPx, lakePx,
    peakTier1Px, peakTier2Px, poiMajorPx, poiMinorPx, localityPx,
    riverPx, streamPx, contourPx,
    cityDotR, townDotR, villageDotR, hamletDotR, peakArm1, peakArm2,
    poiMajorIcon, poiMedIcon, poiMinorIcon,
    labelPad,
    poiMinRank,
    showCountries: scM >= 20000,
    showTowns: scM <= 10000,
    showVillages: scM <= 5000,
    showHamlets: scM <= 1000,
    showLocalities: scM <= 200,
    showLakes: scM <= 5000,
    showPeaks: peakTier > 0,
    peakTier,
    showPois: scM <= 1000,
    showRivers: scM <= 2000,
    showStreams: scM <= 500,
    showContourLabels: scM <= 500 && z >= 13.5
  };
}

/**
 * Computes scale-aware contour extraction & stroke styling for Alpska Topo tiles.
 * - >= 2 km scale (tileZ <= 12): barely noticeable ("jedva primjetne") 100m whisper lines.
 * - 1 km scale (tileZ === 13): gently visible softer 20m minor & 100m index contours.
 * - <= 500 m scale (tileZ >= 14): full crisp 20m minor & 100m index hiking contours.
 */
export function getAlpTopoContourStyle(tileZ, scaleMeters) {
  const z = Number.isFinite(tileZ) ? tileZ : 12;
  const scM = Number.isFinite(scaleMeters) && scaleMeters > 0
    ? scaleMeters
    : calcScaleBar(44, z, 90).meters;

  if (z < 11 || scM >= 5000) {
    return {
      enabled: false, intervalM: 100, majorIntervalM: 100,
      minorAlpha: 0, minorWidth: 0, majorAlpha: 0, majorWidth: 0
    };
  }
  if (scM >= 2000 || z <= 12) {
    // Barely noticeable ("od 2km jedva primjetne") 100m-only contours
    if (z <= 11) {
      return {
        enabled: true, intervalM: 100, majorIntervalM: 100,
        minorAlpha: 0, minorWidth: 0, majorAlpha: 0.10, majorWidth: 0.42
      };
    }
    return {
      enabled: true, intervalM: 100, majorIntervalM: 100,
      minorAlpha: 0, minorWidth: 0, majorAlpha: 0.14, majorWidth: 0.48
    };
  }
  if (scM >= 1000 || z <= 13) {
    // Gently visible 20m + 100m contours at 1 km scale
    return {
      enabled: true, intervalM: 20, majorIntervalM: 100,
      minorAlpha: 0.34, minorWidth: 0.44, majorAlpha: 0.56, majorWidth: 0.92
    };
  }
  if (z <= 14) {
    return {
      enabled: true, intervalM: 20, majorIntervalM: 100,
      minorAlpha: 0.72, minorWidth: 0.65, majorAlpha: 0.86, majorWidth: 1.28
    };
  }
  return {
    enabled: true, intervalM: 20, majorIntervalM: 100,
    minorAlpha: 0.78, minorWidth: 0.72, majorAlpha: 0.90, majorWidth: 1.35
  };
}
