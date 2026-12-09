// ViaPeak — Search result scoring, spatial deduplication & travel place announcement logic
import { haversineApproxM } from './geo.js';
import { buildSearchDedupKey, isEditDistanceOne } from './search-parse.js';

const OUTDOOR_KINDS = new Set([
  'peak', 'alpine_hut', 'wilderness_hut', 'shelter', 'lake', 'water', 'reservoir',
  'waterfall', 'spring', 'drinking_water', 'cave_entrance', 'viewpoint', 'saddle',
  'ridge', 'mountain_range', 'massif', 'mountain_pass', 'camp_site', 'volcano'
]);
const MAJOR_PLACE_KINDS = new Set(['city', 'town']);
const MINOR_PLACE_KINDS = new Set(['village', 'hamlet', 'locality', 'suburb', 'neighbourhood']);
const STREET_KINDS = new Set([
  'residential', 'tertiary', 'secondary', 'primary', 'trunk', 'unclassified',
  'service', 'living_street', 'pedestrian', 'road', 'highway', 'footway', 'path', 'track', 'cycleway'
]);
const BROAD_DEDUP_KINDS = new Set([
  'mountain_range', 'massif', 'region', 'protected_area', 'administrative', 'county',
  'state', 'city', 'town', 'village', 'locality', 'peak', 'water', 'lake', 'reservoir'
]);

/**
 * Computes a deterministic relevance score for a single search candidate.
 * Balances lexical precision, 1-edit typo resilience, outdoor/settlement importance,
 * user saved markers, and smooth geographic proximity.
 */
export function scoreSearchResult(item, opts) {
  const o = opts || {};
  const toks = Array.isArray(o.toks) ? o.toks : [];
  const pureCat = !!o.pureCat;
  const hasAnchor = !!o.hasAnchor;
  const distM = Number.isFinite(item.distM) ? Math.max(0, item.distM) : 0;
  const anchorDistM = Number.isFinite(item.anchorDistM) ? Math.max(0, item.anchorDistM) : null;

  if (pureCat) {
    return { score: -distM, matchedCount: 1, nameMatchedCount: 1 };
  }
  if (hasAnchor && anchorDistM != null) {
    return {
      score: 260 - Math.log10(1 + anchorDistM / 400) * 28 + (item.isGeneric ? 0 : 4),
      matchedCount: toks.length || 1,
      nameMatchedCount: toks.length || 1
    };
  }

  const normName = String(item.normName || '');
  const normWords = Array.isArray(item.normWords)
    ? item.normWords
    : normName.split(/[^a-z0-9]+/).filter(Boolean);
  const normSub = String(item.normSub || '');
  const subWords = normSub.split(/[^a-z0-9]+/).filter(Boolean);
  const kind = String(item.kind || '').toLowerCase();

  let score = 0;
  let matchedCount = 0;
  let nameMatchedCount = 0;

  if (toks.length) {
    const qJoin = toks.join(' ');
    if (normName === qJoin) {
      score += 120;
    } else if (normName.startsWith(qJoin + ' ') || normName.startsWith(qJoin + '(')) {
      score += 70;
    } else if (normName.startsWith(qJoin) && qJoin.length >= 4) {
      score += 24;
    }

    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (!t) continue;
      let hitName = false;
      if (normWords.includes(t)) {
        score += 44;
        hitName = true;
      } else if (normWords.some(w => w.startsWith(t))) {
        score += 28;
        hitName = true;
      } else if (normName.includes(t)) {
        score += 15;
        hitName = true;
      } else if (t.length >= 5 && normWords.some(w => Math.abs(w.length - t.length) <= 1 && isEditDistanceOne(t, w))) {
        score += 20;
        hitName = true;
      }

      if (hitName) {
        matchedCount++;
        nameMatchedCount++;
      } else if (subWords.includes(t) || subWords.some(w => w.startsWith(t)) || normSub.includes(t)) {
        score += 7;
        matchedCount++;
      }
    }

    if (matchedCount === 0) {
      return { score: 0, matchedCount: 0, nameMatchedCount: 0 };
    }
    if (matchedCount === toks.length && toks.length > 1) score += 32;
    if (nameMatchedCount === toks.length) score += 20;
  }

  if (nameMatchedCount > 0 || !toks.length) {
    if (item.isMarker) score += 24;
    if (OUTDOOR_KINDS.has(kind)) score += 16;
    else if (MAJOR_PLACE_KINDS.has(kind)) score += 18;
    else if (MINOR_PLACE_KINDS.has(kind)) score += 6;
    else if (STREET_KINDS.has(kind)) score -= 14;
    if (item.isPopular) score += 10;
  }

  // Smooth proximity bonus (~+14 at 0 km, +8 at 15 km, +5 at 60 km, +2 at 250 km)
  score += Math.max(0, 14 - Math.log10(1 + distM / 1000) * 5.2);
  return { score, matchedCount, nameMatchedCount };
}

/**
 * Deduplicates (fine ~35 m for generic POIs, ~110 m for named POIs, ~3.5 km for
 * duplicate broad regions/settlements with identical names), scores, filters noise,
 * and returns the top ranked search results.
 */
export function rankAndDedupeSearchResults(items, opts) {
  const o = opts || {};
  const toks = Array.isArray(o.toks) ? o.toks : [];
  const pureCat = !!o.pureCat;
  const hasAnchor = !!o.hasAnchor;
  const limit = Number(o.limit) > 0 ? Number(o.limit) : 25;

  const scored = [];
  for (let i = 0; i < (items || []).length; i++) {
    const it = items[i];
    if (!it || !it.name || !Number.isFinite(it.lat) || !Number.isFinite(it.lng)) continue;
    const sc = scoreSearchResult(it, { toks, pureCat, hasAnchor });
    scored.push({
      item: it,
      score: sc.score,
      matchedCount: sc.matchedCount,
      distM: Number.isFinite(it.distM) ? it.distM : 0,
      anchorDistM: Number.isFinite(it.anchorDistM) ? it.anchorDistM : null
    });
  }

  // Fine spatial dedup first
  const byKey = new Map();
  for (let i = 0; i < scored.length; i++) {
    const cur = scored[i];
    const it = cur.item;
    const nn = String(it.normName || '');
    const k = buildSearchDedupKey(nn, it.lat, it.lng, !!it.isGeneric);
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, cur);
    } else {
      const curBetter =
        (cur.anchorDistM != null && prev.anchorDistM == null) ||
        (!!it.isMarker && !prev.item.isMarker) ||
        (!it.isGeneric && prev.item.isGeneric) ||
        (cur.score > prev.score + 0.5) ||
        (Math.abs(cur.score - prev.score) <= 0.5 && String(it.sub || '').length > String(prev.item.sub || '').length);
      if (curBetter) byKey.set(k, cur);
    }
  }

  let list = [...byKey.values()];

  // Sort preliminary order so best candidate survives broad same-name dedup
  const cmp = (a, b) => {
    if (pureCat) return a.distM - b.distM;
    if (hasAnchor) {
      const aHas = a.anchorDistM != null ? 1 : 0;
      const bHas = b.anchorDistM != null ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      if (aHas && bHas) return a.anchorDistM - b.anchorDistM;
    }
    if (Math.abs(b.score - a.score) > 0.01) return b.score - a.score;
    return a.distM - b.distM;
  };
  list.sort(cmp);

  // Broad same-name dedup (~15 km for mountain ranges/regions, ~3.5 km for peaks/settlements)
  const MASSIF_KINDS = new Set(['mountain_range', 'massif', 'region', 'protected_area', 'administrative', 'county', 'state']);
  const kept = [];
  for (let i = 0; i < list.length; i++) {
    const cur = list[i];
    const it = cur.item;
    const nn = String(it.normName || '');
    const kind = String(it.kind || '').toLowerCase();
    let dup = false;
    if (!it.isGeneric && !it.isMarker && nn) {
      for (let j = 0; j < kept.length; j++) {
        const prev = kept[j].item;
        if (prev.normName !== nn || prev.isGeneric) continue;
        const prevKind = String(prev.kind || '').toLowerCase();
        if (BROAD_DEDUP_KINDS.has(kind) || BROAD_DEDUP_KINDS.has(prevKind)) {
          const maxDupM = (MASSIF_KINDS.has(kind) || MASSIF_KINDS.has(prevKind)) ? 15000 : 3500;
          if (haversineApproxM(it.lat, it.lng, prev.lat, prev.lng) < maxDupM) {
            dup = true;
            break;
          }
        }
      }
    }
    if (!dup) kept.push(cur);
  }

  let out = toks.length && !pureCat ? kept.filter(r => r.matchedCount > 0 || r.anchorDistM != null) : kept;
  if (!out.length) out = kept;
  return out.slice(0, limit).map(r => r.item);
}

/**
 * Parses Nominatim `address` or Photon `properties` into a structured travel-entry
 * settlement/village/city/region announcement object:
 * { primary, kind, kindCode, secondary, key }
 */
export function parseTravelPlace(nomAddress, photonProps) {
  const clean = (v) => {
    if (typeof v !== 'string') return '';
    let s = v.trim();
    if (!s) return '';
    // Keep first side of bilingual slash names like "Srednjobosanski kanton / Županija..."
    if (s.includes(' / ')) s = s.split(' / ')[0].trim();
    // Remove administrative entity suffixes like "(FBiH)" or "(RS)" for clean road-sign display
    s = s.replace(/\s*\((?:FBiH|RS|BD)\)\s*$/i, '').trim();
    return s;
  };
  const stripPref = (s) => s.toLowerCase().replace(/^(grad|općina|opština|opstina|opcina)\s+/i, '').trim();
  const samePlace = (a, b) => {
    if (!a || !b) return false;
    return stripPref(a) === stripPref(b);
  };

  const buildResult = (primary, kind, kindCode, parentCity, region) => {
    if (!primary) return null;
    const subParts = [];
    if (parentCity && !samePlace(primary, parentCity)) subParts.push(parentCity);
    if (region && !samePlace(primary, region) && !subParts.some(p => samePlace(p, region))) {
      subParts.push(region);
    }
    const secondary = subParts.join(' · ');
    const key = stripPref(primary) + '|' + stripPref(parentCity || region || '');
    return { primary, kind, kindCode, secondary, key };
  };

  if (nomAddress && typeof nomAddress === 'object') {
    const a = nomAddress;
    const naselje = clean(a.suburb) || clean(a.neighbourhood) || clean(a.quarter) || clean(a.city_district);
    const selo = clean(a.village) || clean(a.hamlet) || clean(a.isolated_dwelling);
    const grad = clean(a.city) || clean(a.town);
    const opcina = clean(a.municipality) || clean(a.county);
    const regija = clean(a.state_district) || clean(a.region) || clean(a.state);

    if (naselje) return buildResult(naselje, 'NASELJE', 'naselje', grad || opcina, regija);
    if (selo) return buildResult(selo, 'SELO', 'selo', grad || opcina, regija);
    if (grad) return buildResult(grad, 'GRAD', 'grad', opcina && !samePlace(grad, opcina) ? opcina : '', regija);
    if (opcina) return buildResult(opcina, 'MJESTO', 'mjesto', '', regija);
    if (regija) return buildResult(regija, 'REGIJA', 'regija', '', '');
  }

  if (photonProps && typeof photonProps === 'object') {
    const p = photonProps;
    const district = clean(p.district) || clean(p.locality);
    const city = clean(p.city);
    const region = clean(p.county) || clean(p.state);
    if (district) return buildResult(district, 'NASELJE', 'naselje', city, region);
    if (city) return buildResult(city, 'MJESTO', 'mjesto', '', region);
    if (region) return buildResult(region, 'REGIJA', 'regija', '', '');
  }

  return null;
}

/**
 * Decides whether the app should poll reverse-geocoding for a travel settlement sign.
 * Respects online status, active travel (nav / recording / driving speed >= 3.5 m/s),
 * 12s minimum cooldown, and adaptive distance thresholds (400m fast/car, 160m walk/hike).
 */
export function shouldPollTravelPlace(state) {
  if (!state || !state.online || state.inFlight) return false;
  const speedMps = Number(state.speedMps) || 0;
  const isTraveling = !!(state.navActive || state.recActive || speedMps >= 3.5);
  if (!isTraveling) return false;
  const nowMs = Number(state.nowMs) || 0;
  const lastPollMs = Number(state.lastPollMs) || 0;
  if (lastPollMs > 0 && (nowMs - lastPollMs) < 12000) return false;
  if (!state.lastPollPos) return true;
  const movedM = Number(state.movedM) || 0;
  const fast = state.profile === 'car' || speedMps >= 5;
  const minDistM = fast ? 400 : 160;
  return movedM >= minDistM;
}

/**
 * Evaluates whether a newly resolved travel place should trigger the side road sign,
 * suppressing identical places and boundary-wobble re-announcements within 3 minutes.
 */
export function evaluateTravelPlaceChange(prevKey, recentMap, nextPlace, nowMs) {
  if (!nextPlace || !nextPlace.key || !nextPlace.primary) {
    return { announce: false, nextKey: prevKey || '' };
  }
  const key = nextPlace.key;
  if (key === prevKey) {
    return { announce: false, nextKey: prevKey };
  }
  const now = Number(nowMs) || Date.now();
  const lastSeen = recentMap && typeof recentMap[key] === 'number' ? recentMap[key] : 0;
  if (lastSeen > 0 && (now - lastSeen) < 180000) {
    return { announce: false, nextKey: key };
  }
  return { announce: true, nextKey: key };
}
