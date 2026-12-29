// ViaPeak — Valhalla request builder, corridor labels, alternative ranking & waypoint insertion
import { haversineApproxM } from './geo.js';

/**
 * Builds an optimal Valhalla /route JSON request payload:
 * - car: strong priority for highways (Autocesta A1/E*) & magistralne ceste (M-*),
 *   fastest travel time (shortest: false), avoids alleys/service roads/unpaved tracks,
 *   penalizes zig-zag local turns, and supports heading continuity during live rerouting.
 * - foot: pedestrian costing preferring sidewalks, walkways, and safe crossings.
 * - trail: mountain pedestrian fallback allowing trails/tracks up to T5 difficulty.
 */
export function buildValhallaRequest(a, b, profile, opts) {
  const pf = profile || 'car';
  const wantAlts = !!(opts && opts.wantAlts);
  const headingDeg = opts && opts.headingDeg != null && Number.isFinite(Number(opts.headingDeg))
    ? ((Math.round(Number(opts.headingDeg)) % 360) + 360) % 360
    : null;

  const relaxedFilter = !!(opts && opts.relaxedFilter);

  const orig = { lat: Number(a.lat), lon: Number(a.lng) };
  if (pf === 'car') {
    orig.radius = 15;
    if (headingDeg != null) {
      orig.heading = headingDeg;
      orig.heading_tolerance = 45;
    }
  }
  const dest = { lat: Number(b.lat), lon: Number(b.lng) };
  if (pf === 'car') {
    // Evaluate all road edges within 45m of the destination pin by actual driving cost
    // (prevents a pin on a building from locking onto a narrow backyard service alley
    // when a main boulevard/street reaches the building smoothly).
    dest.radius = 45;
    dest.rank_candidates = false;
    if (!relaxedFilter) {
      dest.search_filter = { max_road_class: 'trunk', exclude_tunnel: true };
    }
  }

  if (pf === 'car') {
    const autoOpts = {
      use_roads: 0.75,
      use_highways: 0.95,
      use_tolls: 0.85,
      use_tracks: 0.0,
      use_living_streets: 0.01,
      use_ferry: 0.1,
      use_distance: 0.01,
      maneuver_penalty: 25,
      alley_penalty: 200,
      alley_factor: 10.0,
      service_penalty: 180,
      service_factor: 6.0,
      destination_only_penalty: 200,
      gate_penalty: 350,
      private_access_penalty: 500,
      country_crossing_cost: 900,
      country_crossing_penalty: 2400,
      shortest: false
    };
    if (!relaxedFilter) {
      autoOpts.exclude_unpaved = true;
    }
    return {
      locations: [orig, dest],
      costing: 'auto',
      costing_options: {
        auto: autoOpts
      },
      alternates: wantAlts ? 2 : 0,
      units: 'kilometers',
      format: 'osrm',
      shape_format: 'polyline6'
    };
  }

  if (pf === 'trail') {
    const rawSnap = opts && Number(opts.maxSnapRadiusM);
    if (Number.isFinite(rawSnap) && rawSnap > 0) {
      const snapM = Math.min(1000, Math.max(50, Math.round(rawSnap)));
      orig.search_cutoff = snapM;
      dest.search_cutoff = snapM;
    }
    return {
      locations: [orig, dest],
      costing: 'pedestrian',
      costing_options: {
        pedestrian: {
          walking_speed: 4.8,
          walkway_factor: 0.8,
          use_hills: 0.7,
          max_hiking_difficulty: 5
        }
      },
      alternates: wantAlts ? 2 : 0,
      units: 'kilometers',
      directions_type: 'maneuvers'
    };
  }

  // foot (urban / road walking)
  return {
    locations: [orig, dest],
    costing: 'pedestrian',
    costing_options: {
      pedestrian: {
        walking_speed: 4.8,
        walkway_factor: 0.85,
        sidewalk_factor: 0.9,
        alley_factor: 1.5,
        driveway_factor: 3.0,
        use_hills: 0.45,
        step_penalty: 8,
        max_hiking_difficulty: 2
      }
    },
    alternates: wantAlts ? 2 : 0,
    units: 'kilometers',
    directions_type: 'maneuvers'
  };
}

/**
 * Extracts a concise corridor label (1-2 highest-priority road refs) from route road names,
 * prioritizing Autocesta (A1/A2) > Magistrala (M-17/M-5) > Euro (E 73) > Regionalni (R-413a).
 */
export function extractRouteCorridorLabel(roadNames) {
  if (!Array.isArray(roadNames) || !roadNames.length) return '';
  const tierOf = (ref) => {
    const s = ref.trim();
    if (/^(?:A|I)[\s-]?\d+[a-z]?$/i.test(s)) return 1;              // Autocesta / Autobahn / Interstate (A1, A13, I-70)
    if (/^(?:M|US|SH)[\s-]?\d+(?:\.\d+)?[a-z]?$/i.test(s)) return 2; // Magistrala / Motorway / US / SH (M-17, M4, US-40, SH1)
    if (/^(?:E[\s-]?\d+|(?:B|D|N|S)-?\d+[a-z]?|SR[\s-]?\d+[a-z]?)$/i.test(s)) return 3; // Euro / Bundesstraße / National (E 73, B182, S16)
    if (/^R[\s-]?\d+[a-z]?$/i.test(s)) return 4;                    // Regionalni put (R-413a, R-441...)
    return 99;
  };
  const bestByKey = new Map();
  for (let i = 0; i < roadNames.length; i++) {
    const raw = String(roadNames[i] || '').trim();
    if (!raw) continue;
    // Split combined strings like "Trg rudara/R-441" or "M-17; E 73"
    const parts = raw.split(/[\/;,]+/);
    for (let j = 0; j < parts.length; j++) {
      const tok = parts[j].trim();
      const tier = tierOf(tok);
      if (tier >= 99) continue;
      const norm = tok.toUpperCase().replace(/\s+/g, ' ');
      const prev = bestByKey.get(norm);
      if (!prev) {
        bestByKey.set(norm, { ref: norm, tier, count: 1, firstIdx: i });
      } else {
        prev.count++;
      }
    }
  }
  if (!bestByKey.size) return '';
  const ranked = Array.from(bestByKey.values()).sort((x, y) => {
    if (x.tier !== y.tier) return x.tier - y.tier;
    if (x.count !== y.count) return y.count - x.count;
    return x.firstIdx - y.firstIdx;
  });
  // Prefer up to 2 distinct road tiers/numbers (avoid listing E-road if we already have A + M)
  const picked = [];
  for (let i = 0; i < ranked.length && picked.length < 2; i++) {
    const r = ranked[i];
    if (r.tier === 3 && picked.some(p => p.tier <= 2)) continue;
    picked.push(r);
  }
  if (!picked.length) picked.push(ranked[0]);
  return picked.map(p => p.ref).join(' · ');
}

function sampleRouteRefs3(pts) {
  const n = pts.length, cum = new Array(n);
  cum[0] = 0;
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1], b = pts[i];
    cum[i] = cum[i - 1] + haversineApproxM(a.lat, a.lng !== undefined ? a.lng : a.lon, b.lat, b.lng !== undefined ? b.lng : b.lon);
  }
  const total = cum[n - 1];
  const atFrac = (f) => {
    if (total <= 0) return { lat: pts[0].lat, lng: pts[0].lng !== undefined ? pts[0].lng : pts[0].lon };
    const target = total * f;
    let j = 0;
    while (j < n - 2 && cum[j + 1] < target) j++;
    const segLen = cum[j + 1] - cum[j];
    const t = segLen > 1e-9 ? Math.max(0, Math.min(1, (target - cum[j]) / segLen)) : 0;
    const p0 = pts[j], p1 = pts[j + 1];
    const p0Lng = p0.lng !== undefined ? p0.lng : p0.lon, p1Lng = p1.lng !== undefined ? p1.lng : p1.lon;
    return { lat: p0.lat + (p1.lat - p0.lat) * t, lng: p0Lng + (p1Lng - p0Lng) * t };
  };
  return { total, refs: [atFrac(0.25), atFrac(0.5), atFrac(0.75)] };
}

/**
 * Deduplicates near-identical candidates via 3 distance-interpolated points (25%/50%/75%)
 * and ranks by real-world travel quality (car: fastest ETA + highway/smoothness; foot/trail: fastest ETA).
 */
export function rankRouteAlternatives(routes, profile) {
  if (!Array.isArray(routes) || !routes.length) return [];
  const pf = profile || 'car';
  const uniq = [], uniqMeta = [];
  for (let i = 0; i < routes.length; i++) {
    const r = routes[i];
    if (!r || !Array.isArray(r.pts) || r.pts.length < 2) continue;
    const meta = sampleRouteRefs3(r.pts);
    const lenR = Number(r.d) > 0 ? Number(r.d) : meta.total;
    const dup = uniqMeta.some((um) => {
      const refD = Math.max(um.len, lenR, 1);
      const lenTol = pf === 'car' ? Math.max(140, refD * 0.05) : Math.max(45, refD * 0.04);
      if (Math.abs(um.len - lenR) > lenTol) return false;
      const ptTol = pf === 'car' ? Math.max(140, refD * 0.025) : Math.max(45, refD * 0.015);
      return um.refs.every((p, k) => haversineApproxM(p.lat, p.lng, meta.refs[k].lat, meta.refs[k].lng) <= ptTol);
    });
    if (!dup) { uniq.push(r); uniqMeta.push({ len: lenR, refs: meta.refs }); }
  }

  const scoreCar = (r) => {
    const baseSec = (Number(r.ms) || 0) / 1000, via = String(r.via || '');
    const hasMajor = !!(r.hasHighway || /\b(?:(?:I|US|SR|SH|HWY|TC)[\s-]?\d+[a-z]?|(?:A|M|E)[\s-]?\d+(?:\.\d+)?[a-z]?|(?:B|D|N|S)-?\d+[a-z]?)\b/i.test(via));
    const turnsArr = Array.isArray(r.turns) ? r.turns : [];
    const uturnCount = turnsArr.filter(t => t && t.type === 'uturn').length;
    const unnamedTurns = Math.max(0, Number(r.unnamedTurns) || 0);
    const majorBonus = hasMajor ? Math.min(90, Math.max(20, Math.round(baseSec * 0.12))) : 0;
    return baseSec - majorBonus + Math.max(0, turnsArr.length - 2) * 8 + uturnCount * 45 + unnamedTurns * 22;
  };

  uniq.sort((x, y) => (pf === 'car' ? scoreCar(x) - scoreCar(y) : (Number(x.ms) || 0) - (Number(y.ms) || 0)));
  return uniq.slice(0, 3);
}

/**
 * Computes updated waypoint array and segment replacement index when adding a route waypoint.
 * When `insertBeforeLast` is true and there are at least 2 existing waypoints, inserts the new
 * point immediately before the destination (e.g. [A, B] -> [A, via, B], [A, B, C] -> [A, B, via, C]).
 * Otherwise appends the new point at the end ([A, B] -> [A, B, C]).
 */
export function insertRouteWaypoint(pts, newPt, insertBeforeLast) {
  const list = Array.isArray(pts) ? pts.slice() : [];
  if (insertBeforeLast && list.length >= 2) {
    const insertedIdx = list.length - 1;
    list.splice(insertedIdx, 0, newPt);
    return {
      pts: list,
      insertedIdx,
      replaceSegIdx: insertedIdx - 1,
      mode: 'via'
    };
  }
  list.push(newPt);
  return {
    pts: list,
    insertedIdx: list.length - 1,
    replaceSegIdx: -1,
    mode: 'append'
  };
}
