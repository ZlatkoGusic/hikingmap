// ViaPeak — Weather place name formatting & geocoding search result normalization

/**
 * Formats a concise, human-readable Bosnian area/place name from Nominatim
 * `address` or BigDataCloud reverse-geocode payloads without duplicate parts.
 */
export function formatWeatherPlaceName(nomAddress, bdcData) {
  const clean = v => (typeof v === 'string' ? v.trim() : '');
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();

  if (nomAddress && typeof nomAddress === 'object') {
    const a = nomAddress;
    const specific =
      clean(a.peak) ||
      clean(a.mountain_pass) ||
      clean(a.natural) ||
      clean(a.neighbourhood) ||
      clean(a.suburb) ||
      clean(a.quarter) ||
      clean(a.city_district) ||
      clean(a.hamlet) ||
      clean(a.village) ||
      clean(a.town) ||
      clean(a.city) ||
      clean(a.locality);
    const area =
      clean(a.municipality) ||
      clean(a.city) ||
      clean(a.town) ||
      clean(a.county) ||
      clean(a.state);
    if (specific && area && !same(specific, area) && !area.toLowerCase().includes(specific.toLowerCase())) {
      return specific + ', ' + area;
    }
    if (specific || area) return specific || area;
  }

  if (bdcData && typeof bdcData === 'object') {
    const loc = clean(bdcData.locality);
    const city = clean(bdcData.city) || clean(bdcData.principalSubdivision);
    if (loc && city && !same(loc, city) && !city.toLowerCase().includes(loc.toLowerCase())) {
      return loc + ', ' + city;
    }
    if (loc || city) return loc || city;
  }

  return null;
}

/**
 * Normalizes and deduplicates weather location search results from saved markers,
 * Open-Meteo Geocoding API, and Nominatim fallback into clean UI items:
 * [{ name, sub, lat, lng, ele, badge }]
 */
export function formatWeatherSearchResults(opts) {
  const query = String((opts && opts.query) || '').trim().toLowerCase();
  const markers = Array.isArray(opts && opts.markers) ? opts.markers : [];
  const omResults = Array.isArray(opts && opts.openMeteo) ? opts.openMeteo : [];
  const nomResults = Array.isArray(opts && opts.nominatim) ? opts.nominatim : [];
  const out = [];

  const norm = (s) => String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();

  const qNorm = norm(query);
  const isNearDup = (lat, lng, name) => out.some(it =>
    Math.abs(it.lat - lat) < 0.015 &&
    Math.abs(it.lng - lng) < 0.015 &&
    norm(it.name) === norm(name)
  );

  // 1. Matching saved user markers first
  if (qNorm.length >= 2) {
    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      if (!m || !m.name || !Number.isFinite(Number(m.lat)) || !Number.isFinite(Number(m.lng))) continue;
      if (!norm(m.name).includes(qNorm)) continue;
      const lat = Number(m.lat), lng = Number(m.lng);
      const ele = m.alt != null && Number.isFinite(Number(m.alt)) ? Math.round(Number(m.alt)) : null;
      out.push({
        name: String(m.name).trim(),
        sub: 'Marker' + (ele != null ? ' · ' + ele + ' m' : ''),
        lat,
        lng,
        ele,
        badge: '📍'
      });
      if (out.length >= 2) break;
    }
  }

  // 2. Open-Meteo geocoding results (with BA/Balkans tie-break priority and full Region, Country)
  const lang = (opts && opts.lang) === 'en' ? 'en' : 'bs';
  const countryNamesBs = {
    BA: 'Bosna i Hercegovina', HR: 'Hrvatska', RS: 'Srbija', ME: 'Crna Gora',
    SI: 'Slovenija', MK: 'Sjeverna Makedonija', AL: 'Albanija', XK: 'Kosovo',
    AT: 'Austrija', DE: 'Njemačka', CH: 'Švicarska', IT: 'Italija',
    FR: 'Francuska', HU: 'Mađarska', RO: 'Rumunija', BG: 'Bugarska',
    GR: 'Grčka', TR: 'Turska', CZ: 'Češka', SK: 'Slovačka',
    PL: 'Poljska', ES: 'Španija', GB: 'Ujedinjeno Kraljevstvo', US: 'SAD'
  };
  const countryNamesEn = {
    BA: 'Bosnia and Herzegovina', HR: 'Croatia', RS: 'Serbia', ME: 'Montenegro',
    SI: 'Slovenia', MK: 'North Macedonia', AL: 'Albania', XK: 'Kosovo',
    AT: 'Austria', DE: 'Germany', CH: 'Switzerland', IT: 'Italy',
    FR: 'France', HU: 'Hungary', RO: 'Romania', BG: 'Bulgaria',
    GR: 'Greece', TR: 'Turkey', CZ: 'Czechia', SK: 'Slovakia',
    PL: 'Poland', ES: 'Spain', GB: 'United Kingdom', US: 'USA'
  };
  const countryNamesByCode = lang === 'en' ? countryNamesEn : countryNamesBs;
  const cleanAdmin = (s) => {
    if (typeof s !== 'string') return '';
    let t = s.trim();
    if (!t) return '';
    if (t.includes(' / ')) t = t.split(' / ')[0].trim();
    t = t.replace(/\s*\((?:FBiH|RS|BD)\)\s*$/i, '').trim();
    if (t === 'Federacija Bosne i Hercegovine') return 'FBiH';
    t = t.replace(/\s+(?:County|Province|Prefecture)$/i, '').trim();
    return t;
  };
  const resolveCountry = (country, code) => {
    const cStr = typeof country === 'string' ? country.trim() : '';
    if (cStr) return cStr;
    const cc = String(code || '').toUpperCase().trim();
    return countryNamesByCode[cc] || cc;
  };
  const regionalCodes = new Set(['BA', 'HR', 'RS', 'ME', 'SI', 'MK']);
  const sortedOm = omResults.slice().sort((a, b) => {
    const aReg = regionalCodes.has(String((a && a.country_code) || '').toUpperCase()) ? 0 : 1;
    const bReg = regionalCodes.has(String((b && b.country_code) || '').toUpperCase()) ? 0 : 1;
    const aExact = norm(a && a.name) === qNorm ? 0 : 1;
    const bExact = norm(b && b.name) === qNorm ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    if (aReg !== bReg) return aReg - bReg;
    return (Number(b && b.population) || 0) - (Number(a && a.population) || 0);
  });

  for (let i = 0; i < sortedOm.length && out.length < 6; i++) {
    const r = sortedOm[i];
    if (!r || !r.name || !Number.isFinite(Number(r.latitude)) || !Number.isFinite(Number(r.longitude))) continue;
    const lat = Number(r.latitude), lng = Number(r.longitude);
    const name = String(r.name).trim();
    if (isNearDup(lat, lng, name)) continue;
    const ele = r.elevation != null && Number.isFinite(Number(r.elevation)) && Number(r.elevation) > -500
      ? Math.round(Number(r.elevation))
      : null;
    const adm1 = cleanAdmin(r.admin1);
    const adm2 = cleanAdmin(r.admin2);
    const region = (adm1 && norm(adm1) !== norm(name))
      ? adm1
      : (adm2 && norm(adm2) !== norm(name) ? adm2 : '');
    const country = resolveCountry(r.country, r.country_code);
    const locParts = [];
    if (region) locParts.push(region);
    if (country && norm(country) !== norm(region) && norm(country) !== norm(name)) {
      locParts.push(country);
    }
    out.push({
      name,
      region,
      country,
      sub: locParts.join(', '),
      lat,
      lng,
      ele,
      badge: ele != null && ele >= 1100 ? '⛰' : '🌤'
    });
  }

  // 3. Nominatim fallback results (prefer structured addressdetails: region + full country)
  for (let i = 0; i < nomResults.length && out.length < 6; i++) {
    const n = nomResults[i];
    if (!n || !Number.isFinite(Number(n.lat)) || !Number.isFinite(Number(n.lon))) continue;
    const lat = Number(n.lat), lng = Number(n.lon);
    const rawName = (n.name && String(n.name).trim()) || String(n.display_name || '').split(',')[0].trim();
    if (!rawName || isNearDup(lat, lng, rawName)) continue;
    let region = '';
    let country = '';
    if (n.address && typeof n.address === 'object') {
      const a = n.address;
      const candRegion = cleanAdmin(a.state_district || a.county || a.state || a.region || '');
      if (candRegion && norm(candRegion) !== norm(rawName)) region = candRegion;
      country = resolveCountry(a.country, a.country_code);
    } else {
      const segs = String(n.display_name || '').split(',').map(s => s.trim()).filter(Boolean);
      if (segs.length >= 2) country = segs[segs.length - 1];
      if (segs.length >= 3) {
        const mid = segs.slice(1, segs.length - 1).find(s => !/^\d[\d\s-]*$/.test(s) && norm(s) !== norm(rawName));
        if (mid) region = cleanAdmin(mid);
      }
    }
    const locParts = [];
    if (region) locParts.push(region);
    if (country && norm(country) !== norm(region) && norm(country) !== norm(rawName)) {
      locParts.push(country);
    }
    out.push({
      name: rawName,
      region,
      country,
      sub: locParts.join(', '),
      lat,
      lng,
      ele: null,
      badge: '🌤'
    });
  }

  return out;
}
