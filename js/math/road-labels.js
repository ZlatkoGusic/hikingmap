// ViaPeak — Junction-to-junction road & trail segment distance labels
import {
  ALPTOPO_DETAIL_TRAIL_SUBS,
  ALPTOPO_DETAIL_ROAD_CLASSES
} from './constants.js';
import { haversineApproxM } from './geo.js';

/**
 * Formats a junction-to-junction road/trail segment distance into concise alpine topo text
 * (e.g. "450 m", "1.2 km").
 */
export function formatSegmentDistanceLabel(meters) {
  const m = Number(meters);
  if (!Number.isFinite(m) || m <= 0) return '';
  if (m < 1000) {
    const rounded = Math.max(10, Math.round(m / 10) * 10);
    if (rounded >= 1000) return '1.0 km';
    return rounded + ' m';
  }
  if (m < 10000) {
    return (m / 1000).toFixed(1) + ' km';
  }
  return Math.round(m / 1000) + ' km';
}

/**
 * Dynamically builds worldwide junction-to-junction road & trail segment distance labels
 * (red alpine topo text in m/km along paths, forest tracks, and rural roads) from GeoJSON
 * LineStrings extracted from visible MVT tiles.
 * - Splits polylines at true T-junctions / crossroads (degree >= 3)
 * - Stitches tile-boundary cuts cleanly across degree-2 pass-through nodes
 * - Filters out short stubs (< minDistM) and caps visible labels for 60 FPS mobile rendering.
 */
export function buildRoadSegmentDistanceLabels(features, opts = {}) {
  const empty = { type: 'FeatureCollection', features: [] };
  if (!Array.isArray(features) || !features.length) return empty;

  const minDistM = opts.minDistM != null ? Math.max(50, Number(opts.minDistM)) : 150;
  const maxLabels = opts.maxLabels != null ? Math.max(1, Math.min(120, Number(opts.maxLabels))) : 60;
  const minLabelSpacingM = opts.minLabelSpacingM != null ? Math.max(40, Number(opts.minLabelSpacingM)) : 160;
  const bounds = opts.bounds || null; // { south, north, west, east }

  const nodeKey = (pt) => Math.round(pt[0] * 10000) + ',' + Math.round(pt[1] * 10000);
  const kindOf = (props) => {
    const cls = (props && props.class) || '';
    const sub = (props && props.subclass) || '';
    if (cls === 'path' || ALPTOPO_DETAIL_TRAIL_SUBS[sub]) return 'trail';
    if (cls === 'track') return 'track';
    if (ALPTOPO_DETAIL_ROAD_CLASSES[cls]) return 'road';
    return '';
  };
  const kindPriority = { trail: 0, track: 1, road: 2 };

  // 1) Collect eligible polylines & deduplicate exact tile-buffer copies
  const seenSig = new Set();
  const ways = [];
  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    if (!f || !f.geometry || f.geometry.type !== 'LineString') continue;
    const coords = f.geometry.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const kind = kindOf(f.properties);
    if (!kind) continue;

    const k0 = nodeKey(coords[0]);
    const k1 = nodeKey(coords[coords.length - 1]);
    const km = nodeKey(coords[coords.length >> 1]);
    const sig = (k0 < k1 ? (k0 + '|' + k1) : (k1 + '|' + k0)) + '|' + km + '|' + kind;
    if (seenSig.has(sig)) continue;
    seenSig.add(sig);
    ways.push({ kind, coords });
  }
  if (!ways.length) return empty;

  // 2) Count how many distinct ways touch each quantized coordinate so interior T-junctions are split
  const wayTouchCount = new Map();
  for (let w = 0; w < ways.length; w++) {
    const coords = ways[w].coords;
    const localKeys = new Set();
    for (let i = 0; i < coords.length; i++) {
      localKeys.add(nodeKey(coords[i]));
    }
    for (const k of localKeys) {
      wayTouchCount.set(k, (wayTouchCount.get(k) || 0) + 1);
    }
  }

  // 3) Split ways at interior shared junction nodes into atomic undirected graph edges
  const edges = [];
  const adj = new Map();
  const addAdj = (k, edgeIdx) => {
    let list = adj.get(k);
    if (!list) { list = []; adj.set(k, list); }
    list.push(edgeIdx);
  };

  for (let w = 0; w < ways.length; w++) {
    const { kind, coords } = ways[w];
    let segStart = 0;
    for (let i = 1; i < coords.length; i++) {
      const isLast = i === coords.length - 1;
      const k = nodeKey(coords[i]);
      const isInteriorJunction = !isLast && (wayTouchCount.get(k) || 0) >= 2;
      if (isLast || isInteriorJunction) {
        const slice = coords.slice(segStart, i + 1);
        if (slice.length >= 2) {
          const a = nodeKey(slice[0]);
          const b = nodeKey(slice[slice.length - 1]);
          const idx = edges.length;
          edges.push({ kind, coords: slice, a, b, used: false });
          addAdj(a, idx);
          if (b !== a) addAdj(b, idx);
        }
        segStart = i;
      }
    }
  }

  // Helper: determines if a node is a simple degree-2 pass-through of the same way kind (e.g. tile cut)
  const isPassThrough = (k, expectedKind) => {
    const list = adj.get(k);
    if (!list || list.length !== 2) return false;
    return edges[list[0]].kind === expectedKind && edges[list[1]].kind === expectedKind;
  };

  // 4) Trace maximal non-branching chains between true junctions / endpoints
  const chains = [];
  const traceFrom = (startNode, startEdgeIdx) => {
    const e0 = edges[startEdgeIdx];
    e0.used = true;
    const kind = e0.kind;
    let pts = e0.a === startNode ? e0.coords.slice() : e0.coords.slice().reverse();
    let curNode = e0.a === startNode ? e0.b : e0.a;

    let guard = 0;
    while (curNode !== startNode && isPassThrough(curNode, kind) && guard++ < 64) {
      const list = adj.get(curNode);
      const nextIdx = !edges[list[0]].used ? list[0] : (!edges[list[1]].used ? list[1] : -1);
      if (nextIdx < 0) break;
      const ne = edges[nextIdx];
      ne.used = true;
      const segPts = ne.a === curNode ? ne.coords : ne.coords.slice().reverse();
      for (let j = 1; j < segPts.length; j++) pts.push(segPts[j]);
      curNode = ne.a === curNode ? ne.b : ne.a;
    }
    chains.push({ kind, coords: pts });
  };

  // Start from every junction or terminal node (non pass-through)
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].used) continue;
    const e = edges[i];
    if (!isPassThrough(e.a, e.kind)) {
      traceFrom(e.a, i);
    } else if (!isPassThrough(e.b, e.kind)) {
      traceFrom(e.b, i);
    }
  }
  // Handle any remaining pure closed loops
  for (let i = 0; i < edges.length; i++) {
    if (!edges[i].used) traceFrom(edges[i].a, i);
  }

  // 5) Measure exact Haversine length & midpoint for each chain, filter by minDistM & viewport
  const candidates = [];
  for (let c = 0; c < chains.length; c++) {
    const { kind, coords } = chains[c];
    if (coords.length < 2) continue;
    let totalM = 0;
    const cumM = [0];
    for (let i = 1; i < coords.length; i++) {
      const d = haversineApproxM(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
      totalM += d;
      cumM.push(totalM);
    }
    if (totalM < minDistM) continue;

    // Interpolate a point at distance `targetM` along the chain
    const pointAtDist = (targetM) => {
      const clamped = Math.max(0, Math.min(totalM, targetM));
      for (let i = 1; i < cumM.length; i++) {
        if (cumM[i] >= clamped) {
          const segLen = cumM[i] - cumM[i - 1];
          const t = segLen > 0 ? (clamped - cumM[i - 1]) / segLen : 0;
          return [
            coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t,
            coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t
          ];
        }
      }
      return coords[coords.length - 1];
    };

    // Find the straightest interior spot near the middle [35%..65%] of the chain so labels align cleanly
    // along winding mountain trails without kinking glyphs or getting dropped on sharp switchbacks
    const halfSpan = Math.min(75, Math.max(25, totalM * 0.16));
    let bestDist = totalM * 0.5;
    let bestStraight = -1;
    const probes = [0.5, 0.42, 0.58, 0.35, 0.65];
    for (let p = 0; p < probes.length; p++) {
      const dMid = totalM * probes[p];
      const dA = Math.max(0, dMid - halfSpan);
      const dB = Math.min(totalM, dMid + halfSpan);
      const pA = pointAtDist(dA);
      const pB = pointAtDist(dB);
      const arc = dB - dA;
      if (arc < 20) continue;
      const chord = haversineApproxM(pA[1], pA[0], pB[1], pB[0]);
      const ratio = chord / arc;
      if (ratio > bestStraight) {
        bestStraight = ratio;
        bestDist = dMid;
      }
    }

    const midPt = pointAtDist(bestDist);
    const chordA = pointAtDist(Math.max(0, bestDist - halfSpan));
    const chordB = pointAtDist(Math.min(totalM, bestDist + halfSpan));
    const labelCoords = (haversineApproxM(chordA[1], chordA[0], chordB[1], chordB[0]) >= 15)
      ? [chordA, chordB]
      : coords;

    if (bounds) {
      if (midPt[1] < bounds.south || midPt[1] > bounds.north || midPt[0] < bounds.west || midPt[0] > bounds.east) {
        continue;
      }
    }

    const label = formatSegmentDistanceLabel(totalM);
    if (!label) continue;

    candidates.push({
      kind,
      priority: kindPriority[kind] != null ? kindPriority[kind] : 3,
      distM: totalM,
      label,
      midPt,
      coords: labelCoords
    });
  }

  // 6) Prioritize trails > tracks > rural roads, then longer segments; enforce spacing & mobile cap
  candidates.sort((a, b) => (a.priority - b.priority) || (b.distM - a.distM));

  const acceptedMidPts = [];
  const outFeatures = [];
  for (let i = 0; i < candidates.length && outFeatures.length < maxLabels; i++) {
    const cand = candidates[i];
    let tooClose = false;
    for (let j = 0; j < acceptedMidPts.length; j++) {
      const p = acceptedMidPts[j];
      if (haversineApproxM(cand.midPt[1], cand.midPt[0], p[1], p[0]) < minLabelSpacingM) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    acceptedMidPts.push(cand.midPt);
    outFeatures.push({
      type: 'Feature',
      properties: {
        label: cand.label,
        distM: Math.round(cand.distM),
        kind: cand.kind,
        sortKey: cand.priority * 100 + Math.max(0, 99 - Math.min(99, Math.floor(cand.distM / 50)))
      },
      geometry: {
        type: 'LineString',
        coordinates: cand.coords
      }
    });
  }

  return { type: 'FeatureCollection', features: outFeatures };
}
