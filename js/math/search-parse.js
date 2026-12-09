// ViaPeak — Search query parsing, coordinate validation, category plans & edit-distance helpers

/**
 * Toggle state transition for quick category buttons in "Traži mjesto".
 * Clicking the already active category turns it off and clears the input.
 */
export function resolveQuickCatToggle(activeCat, clickedTerm) {
  const cur = String(activeCat || '').trim();
  const term = String(clickedTerm || '').trim();
  if (!term || cur === term) {
    return { active: false, nextCat: '', clearInput: true };
  }
  return { active: true, nextCat: term, clearInput: term === '__marks__' };
}

/**
 * Adaptive local-first search plan for OSM category queries.
 * Dense urban POIs (parking, fuel, pharmacy, food, lodging, shops) search a tight local ring
 * first so low-ID distant results never crowd out nearby city POIs.
 */
export function getCategorySearchPlan(cats) {
  const list = Array.isArray(cats) ? cats : [];
  const first = list[0] || ['', ''];
  const k = String(first[0] || '');
  const v = String(first[1] || '');
  const firstVal = v.split('|')[0] || '';
  const isParking = k === 'amenity' && firstVal === 'parking';
  const isHospital = k === 'amenity' && /hospital|clinic/.test(v);
  const isLodging = k === 'tourism' && /hotel|guest_house|hostel|motel|chalet|apartment/.test(v);
  const isLake = k === 'natural' && firstVal === 'water';
  const isSpring = (k === 'natural' && firstVal === 'spring') || (k === 'amenity' && firstVal === 'drinking_water');
  const isPeak = k === 'natural' && firstVal === 'peak';
  const isHut = (k === 'tourism' && /alpine_hut|wilderness_hut/.test(v)) || (k === 'amenity' && firstVal === 'shelter');
  const isWaterfall = k === 'waterway' && firstVal === 'waterfall';
  const isViewpoint = k === 'tourism' && firstVal === 'viewpoint';
  const isCamp = k === 'tourism' && firstVal === 'camp_site';
  const isDense = isParking || (k === 'amenity' && /fuel|pharmacy|atm|restaurant|cafe|fast_food/.test(v)) || (k === 'shop');

  if (isParking) {
    return { ringsM: [4000, 15000], nomTag: '[amenity=parking]', nomBoxDeg: 0.06, expandBoxDeg: 0.18, limit: 150, isDense: true, isLake: false, isParking: true };
  }
  if (isHospital) {
    return { ringsM: [8000, 35000], nomTag: '[amenity=hospital]', nomBoxDeg: 0.12, expandBoxDeg: 0.35, limit: 120, isDense: true, isLake: false, isParking: false };
  }
  if (isLodging) {
    return { ringsM: [6000, 25000], nomTag: '[tourism=hotel]', nomBoxDeg: 0.09, expandBoxDeg: 0.25, limit: 120, isDense: true, isLake: false, isParking: false };
  }
  if (isDense) {
    return { ringsM: [5000, 20000], nomTag: firstVal ? '[' + k + '=' + firstVal + ']' : '', nomBoxDeg: 0.07, expandBoxDeg: 0.22, limit: 120, isDense: true, isLake: false, isParking: false };
  }
  if (isLake) {
    return { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, nomTag: '[water=lake]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 300, minCount: 18, sparseMin: 5, isDense: false, isLake: true, isParking: false };
  }
  if (isWaterfall) {
    return { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, nomTag: '[waterway=waterfall]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 300, minCount: 15, sparseMin: 5, isDense: false, isLake: false, isParking: false };
  }
  if (isViewpoint) {
    return { ringsM: [8000, 25000, 50000], targetRadiusM: 25000, nomTag: '[tourism=viewpoint]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 350, minCount: 20, sparseMin: 5, isDense: false, isLake: false, isParking: false };
  }
  if (isCamp) {
    return { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, nomTag: '[tourism=camp_site]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 300, minCount: 18, sparseMin: 5, isDense: false, isLake: false, isParking: false };
  }
  if (isSpring) {
    return { ringsM: [6000, 25000, 50000], targetRadiusM: 25000, nomTag: '[natural=spring]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 350, minCount: 20, sparseMin: 5, isDense: false, isLake: false, isParking: false };
  }
  if (isPeak) {
    return { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, nomTag: '[natural=peak]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 400, minCount: 25, sparseMin: 5, requireName: true, allowEleFallback: true, isDense: false, isLake: false, isParking: false };
  }
  if (isHut) {
    return { ringsM: [8000, 25000, 60000], targetRadiusM: 25000, nomTag: '[tourism=alpine_hut]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 300, minCount: 18, sparseMin: 5, isDense: false, isLake: false, isParking: false };
  }
  return {
    ringsM: [8000, 25000, 55000],
    targetRadiusM: 25000,
    nomTag: k && firstVal ? '[' + k + '=' + firstVal + ']' : '',
    nomBoxDeg: 0.12,
    expandBoxDeg: 0.25,
    limit: 250,
    minCount: 18,
    sparseMin: 5,
    isDense: false,
    isLake: false,
    isParking: false
  };
}

/**
 * Chooses whether proximity search centers on GPS (mePt) or the current map
 * center (mapCenterPt). If user panned more than 5 km away from GPS and
 * locLock is off, searches around where they are looking on the map.
 */
export function resolveSearchRefPoint(mePt, mapCenterPt, locLock) {
  const hasMe = !!(mePt && Number.isFinite(mePt.lat) && Number.isFinite(mePt.lng));
  const hasMap = !!(mapCenterPt && Number.isFinite(mapCenterPt.lat) && Number.isFinite(mapCenterPt.lng));
  if (!hasMe) return { pt: hasMap ? mapCenterPt : null, source: 'map' };
  if (!hasMap || locLock) return { pt: mePt, source: 'me' };
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(mapCenterPt.lat - mePt.lat);
  const dLng = toRad(mapCenterPt.lng - mePt.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(mePt.lat)) * Math.cos(toRad(mapCenterPt.lat)) * Math.sin(dLng / 2) ** 2;
  const distM = 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
  if (distM <= 5000) return { pt: mePt, source: 'me' };
  return { pt: mapCenterPt, source: 'map' };
}

/**
 * Builds a spatial deduplication key for search results.
 * Unnamed/generic POIs (e.g. "Parkiralište", "Izvor") use ~35 m precision so
 * distinct nearby parking lots in a town are never collapsed into one entry.
 */
export function buildSearchDedupKey(normName, lat, lng, isGeneric) {
  if (isGeneric) {
    return normName + '|' + Math.round(lat * 3000) + ':' + Math.round(lng * 3000);
  }
  return normName + '|' + Number(lat).toFixed(3) + ':' + Number(lng).toFixed(3);
}

/**
 * Parses offline coordinate queries in decimal, geo: URI, hemisphere decimal,
 * degrees + decimal minutes (DM), or degrees-minutes-seconds (DMS) formats.
 */
export function parseCoordinateQuery(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  if (/^geo:/i.test(s)) {
    s = s.replace(/^geo:/i, '').split(/[?;]/)[0].trim();
  }

  const build = (lat, lng) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng, formatted: lat.toFixed(5) + ', ' + lng.toFixed(5) };
  };

  // 1. Plain decimal: "44.2034, 17.9077" or "44.2034 17.9077"
  const dec = s.match(/^([+-]?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*([+-]?\d{1,3}(?:\.\d+)?)$/);
  if (dec) return build(parseFloat(dec[1]), parseFloat(dec[2]));

  // 2. Hemisphere decimal: "44.2034°N 17.9077°E" or "N44.2034 E17.9077"
  const hemiTail = s.match(/^(\d{1,2}(?:\.\d+)?)\s*°?\s*([NSns])\s*[,;\s]\s*(\d{1,3}(?:\.\d+)?)\s*°?\s*([EWew])$/);
  if (hemiTail) {
    const lat = parseFloat(hemiTail[1]) * (/s/i.test(hemiTail[2]) ? -1 : 1);
    const lng = parseFloat(hemiTail[3]) * (/w/i.test(hemiTail[4]) ? -1 : 1);
    return build(lat, lng);
  }
  const hemiLead = s.match(/^([NSns])\s*(\d{1,2}(?:\.\d+)?)\s*°?\s*[,;\s]\s*([EWew])\s*(\d{1,3}(?:\.\d+)?)\s*°?$/);
  if (hemiLead) {
    const lat = parseFloat(hemiLead[2]) * (/s/i.test(hemiLead[1]) ? -1 : 1);
    const lng = parseFloat(hemiLead[4]) * (/w/i.test(hemiLead[3]) ? -1 : 1);
    return build(lat, lng);
  }

  // 3. DMS / DM with optional seconds and N/S E/W (trailing or leading)
  const dmsPart = (str, isLat) => {
    const m = str.trim().match(
      /^(?:([NSEWnsew])\s*)?(\d{1,3})\s*[°d:\s]\s*(\d{1,2}(?:\.\d+)?)\s*(?:['′m:\s]\s*(?:(\d{1,2}(?:\.\d+)?)\s*(?:"|″|''|s)?)?)?\s*([NSEWnsew])?$/
    );
    if (!m) return null;
    const hemi = (m[1] || m[5] || '').toUpperCase();
    if (isLat && hemi && hemi !== 'N' && hemi !== 'S') return null;
    if (!isLat && hemi && hemi !== 'E' && hemi !== 'W') return null;
    const deg = parseFloat(m[2]);
    const min = parseFloat(m[3]);
    const sec = m[4] != null ? parseFloat(m[4]) : 0;
    if (!Number.isFinite(deg) || !Number.isFinite(min) || !Number.isFinite(sec)) return null;
    if (min >= 60 || sec >= 60) return null;
    let val = deg + min / 60 + sec / 3600;
    if (hemi === 'S' || hemi === 'W') val = -val;
    return val;
  };

  const splitPair = s.match(/^(.+?[NSns]|.+?["″'′])\s*[,;\s]+\s*(.+)$/);
  if (splitPair && /[°'′"″NSEWnsew]/.test(s)) {
    const lat = dmsPart(splitPair[1], true);
    const lng = dmsPart(splitPair[2], false);
    if (lat != null && lng != null) return build(lat, lng);
  }
  return null;
}

/**
 * Parses and strictly validates geographic coordinates into numeric MapLibre [lon, lat] order.
 * Accepts { lat, lng }, { lat, lon }, { latitude, longitude }, or [lat, lng] (numbers or numeric strings).
 * Rejects non-finite values or out-of-range coordinates (lat outside [-90, 90] or lon outside [-180, 180]).
 */
export function parseSafeSearchCoord(input) {
  if (input == null) return null;
  let rawLat, rawLon;
  if (Array.isArray(input)) {
    if (input.length < 2) return null;
    rawLat = input[0];
    rawLon = input[1];
  } else if (typeof input === 'object') {
    rawLat = input.lat !== undefined ? input.lat : input.latitude;
    rawLon = input.lng !== undefined ? input.lng : (input.lon !== undefined ? input.lon : input.longitude);
  } else {
    return null;
  }
  if (rawLat == null || rawLon == null || typeof rawLat === 'boolean' || typeof rawLon === 'boolean') {
    return null;
  }
  const lat = typeof rawLat === 'number' ? rawLat : parseFloat(String(rawLat).trim());
  const lon = typeof rawLon === 'number' ? rawLon : parseFloat(String(rawLon).trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lng: lon, lon, lngLat: [lon, lat] };
}

/**
 * Parses and strictly validates a GeoJSON [lon, lat] coordinate tuple (e.g. Photon API geometry.coordinates).
 */
export function parseGeoJsonLonLat(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  return parseSafeSearchCoord({ lat: coords[1], lon: coords[0] });
}

/**
 * Fast O(n) Damerau-Levenshtein <= 1 check for single-typo tolerance
 * (1 insertion, 1 deletion, 1 substitution, or 1 adjacent transposition).
 */
export function isEditDistanceOne(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (la === lb) {
    let diff = -1;
    for (let i = 0; i < la; i++) {
      if (a[i] !== b[i]) {
        if (diff === -1) {
          diff = i;
        } else {
          // Check single adjacent transposition
          if (i === diff + 1 && a[diff] === b[i] && a[i] === b[diff]) {
            for (let j = i + 1; j < la; j++) {
              if (a[j] !== b[j]) return false;
            }
            return true;
          }
          return false;
        }
      }
    }
    return diff !== -1;
  }
  // Insertion / deletion of 1 char
  const sh = la < lb ? a : b;
  const lg = la < lb ? b : a;
  let i = 0, j = 0, skipped = false;
  while (i < sh.length && j < lg.length) {
    if (sh[i] === lg[j]) {
      i++;
      j++;
    } else {
      if (skipped) return false;
      skipped = true;
      j++;
    }
  }
  return true;
}

/**
 * Returns true whenever a query combines a POI category (e.g. parking, dom, izvor)
 * with a place name (e.g. Zenica, Vlašić), regardless of initial Overpass status.
 */
export function shouldRunComboAnchorSearch(cats, toks) {
  return Array.isArray(cats) && cats.length > 0 && Array.isArray(toks) && toks.length > 0;
}
