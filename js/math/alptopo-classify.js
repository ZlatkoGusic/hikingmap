// ViaPeak — Alpska Topo POI & road classification, line-label anchors, and viewport vector slots (Layer 0, zero imports)

/**
 * Classifies OpenMapTiles POI properties into Alpska Topo hiking categories.
 */
export function classifyAlpTopoPoi(props) {
  if (!props) return null;
  const sub = String(props.subclass || '').toLowerCase();
  const cls = String(props.class || '').toLowerCase();
  if (sub === 'alpine_hut') return { key: 'planinarski_dom', rank: 6, minZ: 11, showWhenUnnamed: true };
  if (sub === 'wilderness_hut' || sub === 'shelter' || sub === 'lean_to' || sub === 'basic_hut') {
    return { key: 'planinarska_koliba', rank: 5, minZ: 12, showWhenUnnamed: true };
  }
  if (sub === 'spring' || sub === 'drinking_water' || sub === 'water_well' || sub === 'fountain' || sub === 'water_tap' || cls === 'drinking_water') {
    return { key: 'izvor', rank: 5, minZ: 12, showWhenUnnamed: true };
  }
  if (sub === 'guidepost' || sub === 'route_marker' || (sub === 'information' && cls === 'information')) {
    return { key: 'putokaz', rank: 4, minZ: 13, showWhenUnnamed: true };
  }
  if (sub === 'camp_site' || sub === 'caravan_site' || cls === 'campsite') {
    return { key: 'kamp', rank: 4, minZ: 12, showWhenUnnamed: true };
  }
  if (sub === 'waterfall') return { key: 'vodopad', rank: 4, minZ: 12, showWhenUnnamed: true };
  if (sub === 'viewpoint') return { key: 'vidikovac', rank: 4, minZ: 12, showWhenUnnamed: true };
  if (sub === 'cave_entrance' || cls === 'cave') return { key: 'znamenitost', rank: 4, minZ: 12, showWhenUnnamed: true };
  if (cls === 'aerialway' && (sub === 'station' || sub === 'gondola' || sub === 'cable_car' || sub === 'chair_lift' || sub === '')) {
    return { key: 'zicara', rank: 3, minZ: 13, showWhenUnnamed: true };
  }
  if (sub === 'hospital' || sub === 'clinic' || sub === 'pharmacy' || cls === 'hospital' || cls === 'pharmacy') {
    return { key: 'bolnica', rank: 2, minZ: 13, showWhenUnnamed: true };
  }
  if (sub === 'place_of_worship' || cls === 'place_of_worship' || sub === 'castle' || cls === 'castle' ||
      sub === 'monument' || sub === 'memorial' || sub === 'ruins' || sub === 'museum' || cls === 'museum' ||
      sub === 'attraction' || cls === 'attraction' || sub === 'archaeological_site' || sub === 'fort' || sub === 'tower') {
    return { key: 'znamenitost', rank: 2, minZ: 13, showWhenUnnamed: false };
  }
  if (sub === 'hotel' || sub === 'guest_house' || sub === 'chalet' || sub === 'hostel' || sub === 'motel' || sub === 'apartment' || cls === 'lodging') {
    return { key: 'smjestaj', rank: 2, minZ: 13, showWhenUnnamed: false };
  }
  if (sub === 'restaurant' || sub === 'cafe' || sub === 'fast_food' || sub === 'pub' || sub === 'bar' || sub === 'biergarten' || cls === 'restaurant' || cls === 'cafe') {
    return { key: 'restoran', rank: 1, minZ: 13.5, showWhenUnnamed: false };
  }
  if (sub === 'fuel' || cls === 'fuel') return { key: 'gorivo', rank: 1, minZ: 13.5, showWhenUnnamed: true };
  if (sub === 'parking' || cls === 'parking') return { key: 'parking', rank: 1, minZ: 13.5, showWhenUnnamed: true };
  if (sub === 'supermarket' || sub === 'convenience' || sub === 'bakery' || cls === 'grocery') {
    return { key: 'market', rank: 0, minZ: 13.5, showWhenUnnamed: false };
  }
  return null;
}

/**
 * Classifies OpenMapTiles transportation features accurately into alpine road/track/trail categories.
 * Respects both `class`, `subclass`, and `surface` so unpaved gravel roads render as makadam
 * and urban paved sidewalks/platforms don't render as yellow mountain hiking trails.
 */
export function classifyAlpTopoRoad(props) {
  if (!props) return null;
  const cls = String(props.class || '').toLowerCase();
  const sub = String(props.subclass || '').toLowerCase();
  const surf = String(props.surface || '').toLowerCase();
  const isUnpaved = surf === 'unpaved' || surf === 'gravel' || surf === 'dirt' || surf === 'ground' || surf === 'compacted' || surf === 'grass';

  if (cls === 'path') {
    if (sub === 'platform') return null;
    if (sub === 'path' || sub === 'bridleway' || sub === 'via_ferrata' || sub === '') return 'trail';
    if ((sub === 'footway' || sub === 'steps') && isUnpaved) return 'trail';
    if (sub === 'footway' || sub === 'pedestrian' || sub === 'steps' || sub === 'cycleway') return 'footway';
    return 'trail';
  }
  if (cls === 'bridleway') return 'trail';
  if (cls === 'footway' || cls === 'steps' || cls === 'cycleway' || cls === 'pedestrian') {
    return isUnpaved ? 'trail' : 'footway';
  }
  if (cls === 'track') return 'track';
  if (cls === 'rail' || cls === 'transit') return 'rail';
  if (cls === 'aerialway') return 'aerialway';
  if (cls === 'motorway' || cls === 'trunk') return 'motorway';
  if (cls === 'primary') return 'primary';
  if (cls === 'secondary' || cls === 'tertiary') return isUnpaved ? 'track' : 'secondary';
  if (cls === 'minor' || cls === 'service' || cls === 'unclassified' || cls === 'residential' || cls === 'living_street') {
    return isUnpaved ? 'track' : 'local';
  }
  return null;
}

/**
 * Finds a visible interior midpoint and readable angle along an MVT LineString
 * (used for elongated lake `water_name` centerlines and river/stream labels).
 */
export function pickVisibleLineLabelAnchor(rings, extent, scale, offX, offY, tileSize = 256, pad = 16) {
  if (!rings || !rings.length || !extent) return null;
  const toPx = (v, off) => (v / extent) * tileSize * scale - off;
  const midTile = tileSize * 0.5;
  let best = null;
  let bestScore = -Infinity;

  for (let r = 0; r < rings.length; r++) {
    const pts = rings[r];
    if (!pts || pts.length < 4) continue;
    for (let i = 0; i + 2 < pts.length; i += 2) {
      const x1 = toPx(pts[i], offX), y1 = toPx(pts[i + 1], offY);
      const x2 = toPx(pts[i + 2], offX), y2 = toPx(pts[i + 3], offY);
      const mx = 0.5 * (x1 + x2), my = 0.5 * (y1 + y2);
      if (mx < pad || mx > tileSize - pad || my < pad || my > tileSize - pad) continue;
      const dx = x2 - x1, dy = y2 - y1;
      const segLen = Math.hypot(dx, dy);
      if (segLen < 1.5) continue;
      // Prefer segments closer to tile center with meaningful length
      const distCenter = Math.hypot(mx - midTile, my - midTile);
      const score = Math.min(segLen, 45) - distCenter * 0.35;
      if (score > bestScore) {
        let ang = Math.atan2(dy, dx);
        if (ang > Math.PI / 2) ang -= Math.PI;
        else if (ang < -Math.PI / 2) ang += Math.PI;
        bestScore = score;
        best = { x: mx, y: my, angleRad: ang };
      }
    }
  }
  return best;
}

/**
 * Resolves which decoded MVT source tiles should render labels for the current viewport
 * so the entire screen ALWAYS has labels immediately (zero blank regions during zoom/pan).
 * - Uses exact cached tiles at `wantSrcZ` where available
 * - Falls back per-slot to cached ancestor (zoom-in) or child (zoom-out) tiles for missing slots
 * - Returns `missing` visible tiles to fetch immediately + a 1-tile `prefetch` ring around the viewport
 */
export function resolveViewportVectorSlots(minX, maxX, minY, maxY, wantSrcZ, hasKey) {
  const z = Math.max(0, Math.min(14, Math.round(wantSrcZ || 0)));
  const maxCoord = Math.pow(2, z) - 1;
  const x0 = Math.max(0, Math.min(maxCoord, minX | 0));
  const x1 = Math.max(x0, Math.min(maxCoord, maxX | 0));
  const y0 = Math.max(0, Math.min(maxCoord, minY | 0));
  const y1 = Math.max(y0, Math.min(maxCoord, maxY | 0));

  const tiles = [];
  const seenTile = new Set();
  const missing = [];
  const prefetch = [];
  const pushTile = (tz, tx, ty, isFallback) => {
    const k = tz + '/' + tx + '/' + ty;
    if (seenTile.has(k)) return;
    seenTile.add(k);
    tiles.push({ z: tz, x: tx, y: ty, key: k, isFallback });
  };

  for (let tx = x0; tx <= x1; tx++) {
    for (let ty = y0; ty <= y1; ty++) {
      const k = z + '/' + tx + '/' + ty;
      if (hasKey(k)) {
        pushTile(z, tx, ty, false);
      } else {
        missing.push({ z, x: tx, y: ty, key: k });
        // Per-slot ancestor fallback (e.g. zooming in from z-1 -> z)
        let found = false;
        for (let dz = 1; dz <= 3 && z - dz >= 0; dz++) {
          const az = z - dz;
          const ax = tx >> dz, ay = ty >> dz;
          if (hasKey(az + '/' + ax + '/' + ay)) {
            pushTile(az, ax, ay, true);
            found = true;
            break;
          }
        }
        // Per-slot child fallback (e.g. zooming out from z+1 -> z)
        if (!found && z < 14) {
          const cz = z + 1;
          const bx = tx * 2, by = ty * 2;
          for (let dx = 0; dx <= 1; dx++) {
            for (let dy = 0; dy <= 1; dy++) {
              if (hasKey(cz + '/' + (bx + dx) + '/' + (by + dy))) {
                pushTile(cz, bx + dx, by + dy, true);
              }
            }
          }
        }
      }
    }
  }

  // 1-tile prefetch border ring so panning glides smoothly with zero pop-in
  const px0 = Math.max(0, x0 - 1), px1 = Math.min(maxCoord, x1 + 1);
  const py0 = Math.max(0, y0 - 1), py1 = Math.min(maxCoord, y1 + 1);
  for (let tx = px0; tx <= px1; tx++) {
    for (let ty = py0; ty <= py1; ty++) {
      if (tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1) continue;
      const k = z + '/' + tx + '/' + ty;
      if (!hasKey(k)) prefetch.push({ z, x: tx, y: ty, key: k });
    }
  }

  return { tiles, missing, prefetch };
}
