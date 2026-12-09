// ViaPeak — Alpska Topo scale-filtered peak/place labels, feature deduplication & lake anchors (Layer 0, zero imports)

/**
 * Computes a single centered label position for a lake from all visible sample points
 * collected across multiple tiles. Deduplicates tile-buffer overlap and snaps to the
 * sample closest to the centroid (medoid) so curved/elongated lakes always keep their
 * single label directly on the water.
 */
export function computeLakeCenterLabel(samples) {
  if (!samples || !samples.length) return null;
  // Spatial de-biasing (2px grid) so overlapping tile buffers don't pull the centroid
  const uniq = [];
  const seen = new Set();
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const gx = Math.round(p.x * 0.25), gy = Math.round(p.y * 0.25);
    const k = gx + ',' + gy;
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push(p);
  }
  if (!uniq.length) return null;
  if (uniq.length === 1) return { x: uniq[0].x, y: uniq[0].y };

  let sx = 0, sy = 0;
  for (let i = 0; i < uniq.length; i++) { sx += uniq[i].x; sy += uniq[i].y; }
  const cx = sx / uniq.length;
  const cy = sy / uniq.length;

  // Snap to closest actual lake sample (medoid) so curved reservoirs keep label on water
  let best = uniq[0];
  let bestD2 = Infinity;
  for (let i = 0; i < uniq.length; i++) {
    const dx = uniq[i].x - cx, dy = uniq[i].y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = uniq[i]; }
  }
  return { x: best.x, y: best.y };
}

/**
 * Deduplicates viewport-collected point features (peaks, places, POIs) across overlapping MVT tile buffers.
 * Assumes items are pre-sorted by descending priority; drops later duplicates with matching key within minDistPx.
 */
export function dedupeViewportFeatures(items, minDistPx = 18) {
  if (!items || !items.length) return [];
  const r2 = minDistPx * minDistPx;
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it || !Number.isFinite(it.x) || !Number.isFinite(it.y)) continue;
    const k = it.dedupeKey || '';
    let dup = false;
    for (let j = 0; j < out.length; j++) {
      const o = out[j];
      if (k && o.dedupeKey !== k) continue;
      const dx = it.x - o.x, dy = it.y - o.y;
      if (dx * dx + dy * dy <= r2) { dup = true; break; }
    }
    if (!dup) out.push(it);
  }
  return out;
}

/**
 * Filters & ranks mountain peaks strictly by scale:
 * - > 2 km scale (5 km, 10 km, 20 km+): ZERO peaks!
 * - 2 km scale: ONLY dominant high named summits (>= 1200m, spacious 100px separation).
 * - 1 km scale: prominent named peaks (>= 850m, 70px separation).
 * - <= 500 m scale: progressively reveals all named peaks and spot elevations.
 */
export function filterAlpTopoPeaksByScale(peaks, scaleMeters) {
  if (!peaks || !peaks.length) return [];
  const scM = Number.isFinite(scaleMeters) && scaleMeters > 0 ? scaleMeters : 1000;
  if (scM > 2000) return [];

  let minEle = 0;
  let requireNamed = true;
  let minSpacingPx = 30;
  if (scM > 1000) {
    // 2 km scale: iconic high summits only
    minEle = 1200;
    requireNamed = true;
    minSpacingPx = 100;
  } else if (scM > 500) {
    // 1 km scale: prominent named peaks
    minEle = 850;
    requireNamed = true;
    minSpacingPx = 70;
  } else if (scM > 200) {
    // 500 m scale
    minEle = 0;
    requireNamed = false;
    minSpacingPx = 44;
  } else {
    // <= 200 m scale
    minEle = 0;
    requireNamed = false;
    minSpacingPx = 30;
  }

  const eligible = [];
  for (let i = 0; i < peaks.length; i++) {
    const pk = peaks[i];
    if (!pk || !Number.isFinite(pk.x) || !Number.isFinite(pk.y)) continue;
    const hasNm = !!(pk.nm && String(pk.nm).trim());
    const ele = Number.isFinite(pk.eleNum) ? pk.eleNum : null;
    if (requireNamed && !hasNm) continue;
    if (minEle > 0 && (ele == null || ele < minEle)) continue;
    if (!hasNm && scM >= 500 && (ele == null || ele < 1400)) continue;
    eligible.push(pk);
  }

  // Highest elevation ALWAYS wins first, then named before unnamed, then lower MVT rank
  eligible.sort((a, b) => {
    const ea = Number.isFinite(a.eleNum) ? a.eleNum : -1;
    const eb = Number.isFinite(b.eleNum) ? b.eleNum : -1;
    if (eb !== ea) return eb - ea;
    const na = a.nm ? 1 : 0, nb = b.nm ? 1 : 0;
    if (nb !== na) return nb - na;
    return (a.rank || 99) - (b.rank || 99) || String(a.nm || '').localeCompare(String(b.nm || ''));
  });

  // Spatial dominance suppression: keep ONLY the highest peak within minSpacingPx radius
  const r2 = minSpacingPx * minSpacingPx;
  const out = [];
  for (let i = 0; i < eligible.length; i++) {
    const pk = eligible[i];
    let suppressed = false;
    for (let j = 0; j < out.length; j++) {
      const o = out[j];
      const dx = pk.x - o.x, dy = pk.y - o.y;
      if (dx * dx + dy * dy < r2) { suppressed = true; break; }
    }
    if (!suppressed) out.push(pk);
  }
  return out;
}

/**
 * Filters & spatially thins settlement labels strictly by map scale so the map stays
 * calm and uncluttered like leading outdoor topo apps:
 * - > 5 km (10 km+): Cities only (+ major Towns at 10 km), generous breathing room.
 * - 5 km (2 km < scM <= 5 km): Cities, Towns & well-spaced Villages (no hamlets/suburbs).
 * - 2 km (1 km < scM <= 2 km): Cities, Towns & airy Villages (no hamlets/suburbs).
 * - 1 km (500 m < scM <= 1 km): Adds well-spaced Hamlets/Suburbs.
 * - <= 500 m: Full detail (Localities at <= 200 m).
 */
export function filterAlpTopoPlacesByScale(places, scaleMeters) {
  if (!places || !places.length) return [];
  const scM = Number.isFinite(scaleMeters) && scaleMeters > 0 ? scaleMeters : 1000;
  const prioOf = { country: 1, city: 2, town: 3, village: 4, suburb: 5, hamlet: 6, isolated_dwelling: 7, locality: 8 };

  const eligible = [];
  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const cls = p.cls || '';
    const rank = Number.isFinite(p.rank) ? p.rank : 50;
    if (cls === 'state') continue;
    if (cls === 'country' && scM < 20000) continue;
    if (cls === 'town') {
      if (scM > 10000) continue;
      if (scM > 5000 && rank > 8) continue;
    }
    if (cls === 'village' && scM > 5000) continue;
    if ((cls === 'hamlet' || cls === 'suburb') && scM > 1000) continue;
    if ((cls === 'locality' || cls === 'isolated_dwelling' || !prioOf[cls]) && scM > 200) continue;
    eligible.push(p);
  }

  eligible.sort((a, b) =>
    ((prioOf[a.cls] || 9) - (prioOf[b.cls] || 9)) ||
    ((a.rank || 50) - (b.rank || 50)) ||
    String(a.dedupeKey || a.lbl || '').localeCompare(String(b.dedupeKey || b.lbl || ''))
  );

  // Per-class minimum screen-px spacing by scale so settlements never crowd together
  const minSpaceFor = (cls) => {
    if (cls === 'country') return 120;
    if (cls === 'city') return scM > 5000 ? 64 : 44;
    if (cls === 'town') return scM > 5000 ? 96 : (scM > 2000 ? 74 : (scM > 1000 ? 60 : 48));
    if (cls === 'village') return scM > 2000 ? 112 : (scM > 1000 ? 94 : (scM > 500 ? 68 : 48));
    if (cls === 'suburb' || cls === 'hamlet') return scM > 500 ? 86 : 60;
    return 70;
  };

  const out = [];
  const sameNameR2 = 150 * 150;
  for (let i = 0; i < eligible.length; i++) {
    const p = eligible[i];
    const sp = minSpaceFor(p.cls);
    const r2 = sp * sp;
    const pKey = String(p.dedupeKey || p.lbl || '').toLowerCase();
    let suppressed = false;
    for (let j = 0; j < out.length; j++) {
      const o = out[j];
      const dx = p.x - o.x, dy = p.y - o.y;
      const d2 = dx * dx + dy * dy;
      // Deduplicate identical settlement names within 150px (e.g., village + hamlet twin nodes)
      if (pKey && pKey === String(o.dedupeKey || o.lbl || '').toLowerCase() && d2 < sameNameR2) {
        suppressed = true;
        break;
      }
      // Higher-tier places (cities/towns) also keep lower-tier villages/hamlets comfortably clear
      const effR2 = (prioOf[p.cls] || 9) >= (prioOf[o.cls] || 9) ? r2 : Math.min(r2, 48 * 48);
      if (d2 < effR2) {
        suppressed = true;
        break;
      }
    }
    if (!suppressed) out.push(p);
  }
  return out;
}

/**
 * Computes a geographically fixed lake label anchor { lat, lon, spanDeg, isPoint }
 * from unclipped geographic lake samples so the lake name NEVER drifts or follows
 * viewport panning. Merges with any existing anchor and preserves the widest observed
 * lake geometry (or authoritative Point center).
 */
export function computeFixedLakeAnchor(geoSamples, prevAnchor) {
  if (!geoSamples || !geoSamples.length) return prevAnchor || null;

  // 1) Point features (OpenMapTiles water_name type=1) are already placed at the exact
  // geographic center (pole of inaccessibility) of the lake polygon.
  const pts = [];
  const seenPt = new Set();
  for (let i = 0; i < geoSamples.length; i++) {
    const s = geoSamples[i];
    if (!s || !s.isPoint || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
    const k = Math.round(s.lat * 2000) + ',' + Math.round(s.lon * 2000);
    if (seenPt.has(k)) continue;
    seenPt.add(k);
    pts.push(s);
  }
  if (pts.length) {
    let sLat = 0, sLon = 0;
    for (let i = 0; i < pts.length; i++) { sLat += pts[i].lat; sLon += pts[i].lon; }
    return {
      lat: sLat / pts.length,
      lon: sLon / pts.length,
      spanDeg: Infinity,
      isPoint: true
    };
  }

  if (prevAnchor && prevAnchor.isPoint) return prevAnchor;

  // 2) LineString lake spine: deduplicate on ~55m geographic grid (0.0005 deg)
  const uniq = [];
  const seen = new Set();
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (let i = 0; i < geoSamples.length; i++) {
    const s = geoSamples[i];
    if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
    const k = Math.round(s.lat * 2000) + ',' + Math.round(s.lon * 2000);
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push(s);
    if (s.lat < minLat) minLat = s.lat;
    if (s.lat > maxLat) maxLat = s.lat;
    if (s.lon < minLon) minLon = s.lon;
    if (s.lon > maxLon) maxLon = s.lon;
  }
  if (!uniq.length) return prevAnchor || null;

  const spanDeg = Math.max(maxLat - minLat, maxLon - minLon);
  // If previous anchor covered a strictly wider span of the lake (e.g. an edge tile
  // unloaded during pan), keep the previously locked true center so it never slides!
  if (prevAnchor && Number.isFinite(prevAnchor.spanDeg) && prevAnchor.spanDeg > spanDeg + 1e-4) {
    return prevAnchor;
  }

  const mid = computeLakeCenterLabel(uniq.map(u => ({ x: u.lon * 10000, y: u.lat * 10000 })));
  if (!mid) return prevAnchor || null;
  return {
    lat: mid.y / 10000,
    lon: mid.x / 10000,
    spanDeg,
    isPoint: false
  };
}
