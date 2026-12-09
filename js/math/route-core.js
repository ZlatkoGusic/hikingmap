// ViaPeak — Route profiles, ETA, recording timer, direct segments, GPX export, Valhalla & alternatives
import { ROUTE_PROFILES } from './constants.js';
import { haversineApproxM } from './geo.js';

export function getRouteProfile(id) {
  return ROUTE_PROFILES.find(p => p.id === id) || ROUTE_PROFILES[0];
}

/**
 * Computes realistic travel duration in ms based on routing profile.
 * - car: uses router duration (seconds) if provided, otherwise 55 km/h fallback.
 * - foot: 4.8 km/h + Naismith climb (600 m/h).
 * - trail: 5.0 km/h + Naismith climb (600 m/h).
 */
export function calcRouteEtaMs(opts) {
  const distanceM = Math.max(0, Number(opts && opts.distanceM) || 0);
  const ascentM = Math.max(0, Number(opts && opts.ascentM) || 0);
  const profile = (opts && opts.profile) || 'trail';
  const routerDurationSec = opts && opts.routerDurationSec != null ? Number(opts.routerDurationSec) : null;

  if (profile === 'car') {
    if (routerDurationSec != null && isFinite(routerDurationSec) && routerDurationSec > 0) {
      return Math.round(routerDurationSec * 1000);
    }
    // Realistic mountain/regional road speed ~55 km/h
    return Math.round((distanceM / 55000) * 3600000);
  }
  if (profile === 'foot') {
    return Math.round((distanceM / 4800 + ascentM / 600) * 3600000);
  }
  // Hiking trail (Naismith)
  return Math.round((distanceM / 5000 + ascentM / 600) * 3600000);
}

export function fmtDurationShort(ms) {
  const mins = Math.max(1, Math.round(Math.max(0, Number(ms) || 0) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return m + ' min';
  if (m === 0) return h + ' h';
  return h + ' h ' + String(m).padStart(2, '0') + ' min';
}

/**
 * Returns active recording elapsed time in ms, excluding paused periods.
 */
export function calcRecElapsedMs(rec, nowMs) {
  if (!rec || !rec.t0) return 0;
  const now = nowMs != null ? nowMs : Date.now();
  const pausedMs = Number(rec.pausedMs) || 0;
  const end = rec.paused && rec.pauseAt ? rec.pauseAt : now;
  return Math.max(0, end - rec.t0 - pausedMs);
}

/**
 * Builds a direct straight-line offline fallback segment between two coordinates
 * with accurate Haversine distance and profile-appropriate ETA.
 */
export function buildDirectSegment(a, b, profile) {
  const d = haversineApproxM(a.lat, a.lng, b.lat, b.lng);
  const pf = profile || 'trail';
  const ms = calcRouteEtaMs({ distanceM: d, ascentM: 0, profile: pf });
  return {
    pts: [
      { lat: a.lat, lng: a.lng, alt: a.alt != null ? a.alt : null },
      { lat: b.lat, lng: b.lng, alt: b.alt != null ? b.alt : null }
    ],
    d,
    up: 0,
    dn: 0,
    durSec: pf === 'car' ? Math.round(ms / 1000) : null,
    ms,
    prof: pf,
    direct: true
  };
}

/**
 * Resolves the starting point when building a route to a target marker.
 * Prefers live GPS fix; falls back to map center only if >= minDistM away from target.
 */
export function resolveRouteOrigin(me, mapCenter, target, minDistM) {
  const threshold = minDistM != null ? Number(minDistM) : 30;
  const valid = p =>
    p && typeof p.lat === 'number' && typeof p.lng === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lng);
  if (!valid(target)) return { origin: null, source: 'none' };
  if (valid(me)) return { origin: { lat: me.lat, lng: me.lng }, source: 'gps' };
  if (valid(mapCenter)) {
    const d = buildDirectSegment(mapCenter, target, 'trail').d;
    if (d >= threshold) return { origin: { lat: mapCenter.lat, lng: mapCenter.lng }, source: 'map' };
  }
  return { origin: null, source: 'none' };
}

/**
 * Returns true only when planning a 2-point leg (A -> B) where comparing
 * up to 3 alternative trails is helpful; 3+ waypoints switch to clean custom planning.
 */
export function shouldOfferRouteAlternatives(pointCount) {
  return Number(pointCount) === 2;
}

/**
 * Generates a valid GPX 1.1 XML string for a planned route track.
 */
export function buildRouteGpxXml(name, pts, desc) {
  const escXml = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
  const safePts = Array.isArray(pts) ? pts.filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) : [];
  const trkpts = safePts.map(p =>
    '      <trkpt lat="' + p.lat.toFixed(6) + '" lon="' + p.lng.toFixed(6) + '">' +
    (p.alt != null && Number.isFinite(Number(p.alt)) ? '<ele>' + Math.round(Number(p.alt)) + '</ele>' : '') +
    '</trkpt>'
  ).join('\n');
  const descTag = desc ? '    <desc>' + escXml(desc) + '</desc>\n' : '';
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1">\n' +
    '  <trk>\n' +
    '    <name>' + escXml(name || 'Planirana ruta') + '</name>\n' +
    descTag +
    '    <trkseg>\n' +
    trkpts + (trkpts ? '\n' : '') +
    '    </trkseg>\n' +
    '  </trk>\n' +
    '</gpx>';
}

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
      orig.heading_tolerance = 60;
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
      use_highways: 0.92,
      use_tolls: 0.85,
      use_tracks: 0.0,
      use_living_streets: 0.05,
      use_ferry: 0.1,
      maneuver_penalty: 18,
      alley_factor: 10.0,
      service_penalty: 120,
      service_factor: 6.0,
      destination_only_penalty: 150,
      gate_penalty: 300,
      private_access_penalty: 450,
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
    if (/^A[\s-]?\d+[a-z]?$/i.test(s)) return 1;      // Autocesta (A1, A2, A3...)
    if (/^M[\s-]?\d+(?:\.\d+)?$/i.test(s)) return 2; // Magistralni put (M-17, M-5, M-18...)
    if (/^E[\s-]?\d+$/i.test(s)) return 3;           // Evropski koridor (E 73, E 661...)
    if (/^R[\s-]?\d+[a-z]?$/i.test(s)) return 4;     // Regionalni put (R-413a, R-441...)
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

/**
 * Deduplicates near-identical route candidates and ranks them by real-world travel quality:
 * - car: fastest travel time primary, with road-hierarchy (Autocesta/Magistrala) and
 *   low-turn-count smoothness bonus so highway/magistrala corridors win close ties
 *   over congested/twisty local shortcuts.
 * - foot / trail: fastest Naismith/walking ETA primary.
 */
export function rankRouteAlternatives(routes, profile) {
  if (!Array.isArray(routes) || !routes.length) return [];
  const pf = profile || 'car';
  const midDist = (p1, p2) => (p1 && p2 ? haversineApproxM(p1.lat, p1.lng, p2.lat, p2.lng) : 0);
  const uniq = [];
  for (let i = 0; i < routes.length; i++) {
    const r = routes[i];
    if (!r || !Array.isArray(r.pts) || r.pts.length < 2) continue;
    const mid = r.pts[r.pts.length >> 1];
    const dup = uniq.some(u =>
      Math.abs((u.d || 0) - (r.d || 0)) < (pf === 'car' ? 120 : 40) &&
      midDist(u.pts[u.pts.length >> 1], mid) < (pf === 'car' ? 140 : 45)
    );
    if (!dup) uniq.push(r);
  }

  const scoreCar = (r) => {
    const baseSec = (Number(r.ms) || 0) / 1000;
    const via = String(r.via || '');
    const hasMajor = !!(r.hasHighway || /\b(A\d|M-\d|E\s?\d)/i.test(via));
    const turnsArr = Array.isArray(r.turns) ? r.turns : [];
    const turnCount = turnsArr.length;
    const uturnCount = turnsArr.filter(t => t && t.type === 'uturn').length;
    const unnamedTurns = Math.max(0, Number(r.unnamedTurns) || 0);
    // Proportional smoothness tie-breaker: up to ~90s bonus for staying on Autocesta/Magistrala
    // on longer corridors (scaled down on short urban hops), +4s per turn, +10s per awkward
    // U-turn, and +14s per unnamed alley/service turn so calm main boulevards always win.
    const majorBonus = hasMajor ? Math.min(90, Math.max(20, Math.round(baseSec * 0.12))) : 0;
    return baseSec - majorBonus + turnCount * 4 + uturnCount * 10 + unnamedTurns * 14;
  };

  uniq.sort((x, y) => {
    if (pf === 'car') return scoreCar(x) - scoreCar(y);
    return (Number(x.ms) || 0) - (Number(y.ms) || 0);
  });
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
