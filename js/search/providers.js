// ViaPeak — Live Search Providers (Photon, Overpass, Nominatim) & Result Ranking (Nivo 1)
import {
  parseSearchCoord,
  parseGeoJsonCoord,
  fj
} from './state.js';
import {
  tr,
  norm,
  cleanLbl,
  kindLabel
} from './text.js';
import { t, getLang, getAppAcceptLanguage } from '../core/i18n.js';

export const OVERPASS_LIVE_MIRRORS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];

export async function photon(q, c) {
  const phLang = getLang() === 'en' ? 'en' : 'default';
  const j = await (await fj('https://photon.komoot.io/api/?limit=15&lang=' + phLang + '&lat=' + c.lat + '&lon=' + c.lng + '&q=' + encodeURIComponent(q), {}, 5000)).json();
  return (j.features || []).map(f => {
    const p = f.properties || {}, g = f.geometry && f.geometry.coordinates;
    const coord = parseGeoJsonCoord(g);
    if (!coord) return null;
    const rawKind = String(p.osm_value || p.type || '').toLowerCase();
    const kLbl = kindLabel(rawKind);
    const area = [p.city || p.county, p.state, p.country].filter(Boolean).map(cleanLbl);
    const areaUnique = [];
    for (const a of area) if (!areaUnique.some(u => norm(u) === norm(a))) areaUnique.push(a);
    const subBits = (kLbl ? [kLbl] : []).concat(areaUnique);
    return {
      name: cleanLbl(p.name || p.street),
      sub: subBits.join(', '),
      kind: rawKind,
      ll: globalThis.L.latLng(coord.lat, coord.lng)
    };
  }).filter(r => r && r.name);
}

export function buildOverpassBody(toks, cats, c, R, opts = {}) {
  const rx = toks.map(t => t.replace(/[^a-z0-9]/g, '').replace(/[cszd]/g, ch => ({ c: '[cčć]', s: '[sš]', z: '[zž]', d: '[dđ]' })[ch])).filter(Boolean).join('|');
  const ar = '(around:' + R + ',' + c.lat + ',' + c.lng + ')';
  if (cats.length) {
    return cats.map(([k, v]) => {
      let extra = rx ? '["name"~"' + rx + '",i]' : '';
      if (k === 'amenity' && v === 'parking') extra += '["access"!="private"]';
      else if (k === 'natural' && v === 'water') extra += (rx ? '' : '["name"]') + '["water"!~"^(river|stream|canal|wastewater|drain|ditch)$"]';
      else if (k === 'natural' && v === 'peak' && !rx) extra += opts.eleOnly ? '["ele"]' : '["name"]';
      return 'nwr' + ar + '["' + k + '"~"^(' + v + ')$"]' + extra + ';';
    }).join('');
  }
  if (rx) {
    return ['natural', 'tourism', 'place', 'amenity', 'waterway'].map(k => 'nwr' + ar + '["' + k + '"]["name"~"' + rx + '",i];').join('');
  }
  return '';
}

export function mapOverpassElements(elements) {
  return (elements || []).filter(e => e && (e.lat != null || e.center)).map(e => {
    const tg = e.tags || {}, p = e.center || e;
    const coord = parseSearchCoord({ lat: p.lat, lon: p.lon });
    if (!coord) return null;
    const rawKind = tg.water || tg.tourism || tg.natural || tg.amenity || tg.place || tg.waterway || tg.shop || '';
    const ll = globalThis.L.latLng(coord.lat, coord.lng);
    const kindLbl = kindLabel(rawKind) || kindLabel(tg.amenity) || kindLabel(tg.natural) || kindLabel(tg.tourism) || kindLabel(tg.shop) || kindLabel(tg.waterway) || t('srch.objFallback');
    const street = tr(tg['addr:street'] || tg.operator || tg.brand || '');
    const hasOwnName = !!(tg.name || tg.brand);
    const eleNum = tg.ele && !isNaN(parseFloat(tg.ele)) ? Math.round(parseFloat(tg.ele)) : null;
    let nm = tr(tg.name || tg.brand || '');
    if (!nm) nm = (rawKind === 'peak' && eleNum != null) ? t('srch.spotElev', { ele: eleNum }) : (street ? kindLbl + ' · ' + street : kindLbl);
    const subParts = [kindLbl];
    if (eleNum != null) subParts.push(eleNum + ' m');
    if (tg.amenity === 'parking') {
      if (tg.parking === 'underground' || tg.parking === 'multi-storey') subParts.push(t('srch.garage'));
      if (tg.fee === 'no') subParts.push(t('srch.free'));
      else if (tg.fee === 'yes') subParts.push(t('srch.paid'));
      if (tg.capacity && /^\d+$/.test(tg.capacity)) subParts.push(t('srch.spots', { n: tg.capacity }));
    } else if (tg.opening_hours === '24/7' && /^(fuel|pharmacy|hospital|clinic)$/.test(tg.amenity || '')) {
      subParts.push('24/7');
    }
    return { name: nm, sub: subParts.filter(Boolean).join(' · '), kind: rawKind, ll, generic: !hasOwnName && !street };
  }).filter(Boolean);
}

export async function runOverpassQuery(data) {
  const one = u => fj(u, { method: 'POST', body: 'data=' + encodeURIComponent(data), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' } }, 9500).then(r => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const ct = (r.headers && r.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('json')) throw new Error('Non-JSON response');
    return r.json();
  });
  const j = await Promise.any(OVERPASS_LIVE_MIRRORS.map(one));
  return mapOverpassElements(j.elements);
}

export async function overpassRing(toks, cats, c, R, limit = 250, opts = {}) {
  const body = buildOverpassBody(toks, cats, c, R, opts);
  if (!body) return [];
  return runOverpassQuery('[out:json][timeout:9];(' + body + ');out center ' + limit + ';');
}

export async function overpassDualRing(toks, cats, c, innerR, outerR, innerLim = 200, outerLim = 300, opts = {}) {
  const b1 = buildOverpassBody(toks, cats, c, innerR, opts);
  const b2 = buildOverpassBody(toks, cats, c, outerR, opts);
  if (!b1 || !b2) return [];
  const data = '[out:json][timeout:10];(' + b1 + ')->.near;(' + b2 + ')->.mid;.near out center ' + innerLim + ';(.mid; - .near;);out center ' + outerLim + ';';
  return runOverpassQuery(data);
}

export async function overpass(toks, cats, c, R = null, onPartial = null) {
  if (R != null) return overpassRing(toks, cats, c, R, 300);
  const plan = cats.length && !toks.length
    ? globalThis.HikeMath.getCategorySearchPlan(cats)
    : { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, limit: 250, minCount: 15, sparseMin: 5 };
  const sparseMin = plan.sparseMin || 5;
  const targetR = plan.targetRadiusM || 25000;
  let combined = [];
  let hadSuccess = false;
  if (plan.ringsM.length >= 2 && plan.ringsM[1] <= targetR) {
    // Single-request dual ring: guarantees ALL nearby objects in inner ring (e.g. 8 km) PLUS outer ring up to 25 km without rate-limit doubling
    try {
      const dual = await overpassDualRing(toks, cats, c, plan.ringsM[0], plan.ringsM[1], 200, Math.min(350, plan.limit || 300));
      hadSuccess = true;
      combined = combined.concat(dual);
      if (onPartial && dual.length) onPartial(dual);
    } catch (e) {
      // Fallback to inner ring only if dual query timed out
      try {
        const inner = await overpassRing(toks, cats, c, plan.ringsM[0], 200);
        hadSuccess = true;
        combined = combined.concat(inner);
        if (onPartial && inner.length) onPartial(inner);
      } catch (e2) {
        throw e2;
      }
    }
    // Sparse-area expansion beyond 25 km (only if < sparseMin found inside 25 km)
    if (combined.length < sparseMin && plan.ringsM.length >= 3) {
      try {
        const wide = await overpassRing(toks, cats, c, plan.ringsM[2], Math.min(250, plan.limit || 250));
        hadSuccess = true;
        combined = combined.concat(wide);
      } catch (e) {
        if (!hadSuccess) throw e;
      }
    }
  } else {
    for (let i = 0; i < plan.ringsM.length; i++) {
      try {
        const part = await overpassRing(toks, cats, c, plan.ringsM[i], plan.limit || 200);
        hadSuccess = true;
        combined = combined.concat(part);
        if (onPartial && part.length) onPartial(part);
        if (combined.length >= sparseMin) break;
      } catch (e) {
        if (i === plan.ringsM.length - 1 && !hadSuccess) throw e;
      }
    }
  }
  // Worldwide sparse-area fallback for peaks: if named peaks within 25 km are very scarce (< 5), include elevation-tagged peaks ("Kota 1450 m")
  if (plan.allowEleFallback && combined.length < sparseMin) {
    try {
      const elePart = await overpassRing(toks, cats, c, targetR, 120, { eleOnly: true });
      combined = combined.concat(elePart);
    } catch (e) {}
  }
  return combined;
}

export async function nominatim(q, c, opts = {}) {
  const d = opts.boxDeg || 1.5;
  const expandDeg = opts.expandBoxDeg || null;
  const base = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=20&accept-language=' + encodeURIComponent(getAppAcceptLanguage()) + '&q=' + encodeURIComponent(q);
  const fetchBox = box => fj(base + '&viewbox=' + [c.lng - box, c.lat + box, c.lng + box, c.lat - box].join(',') + '&bounded=1', {}, 6500).then(r => { if (!r.ok) throw 0; return r.json(); });
  let a = await fetchBox(d);
  if (a.length < 8) {
    await new Promise(r => setTimeout(r, 1100));
    if (expandDeg) a = a.concat(await fetchBox(expandDeg));
    else if (!opts.boundedOnly) a = a.concat(await fj(base, {}, 6500).then(r => { if (!r.ok) throw 0; return r.json(); }));
  }
  return (a || []).map(r => {
    const coord = r ? parseSearchCoord({ lat: r.lat, lon: r.lon }) : null;
    if (!coord) return null;
    const parts = tr(r.display_name).split(', ').filter(Boolean);
    const rawKind = String(r.type || r.addresstype || '').toLowerCase();
    const kindLbl = kindLabel(rawKind);
    const ownName = tr(r.name || '');
    const streetOrFirst = parts[0] || '';
    let nm = ownName || streetOrFirst || kindLbl || t('srch.unnamed');
    if (opts.isParking && !ownName && streetOrFirst) nm = 'Parking · ' + streetOrFirst;
    const subBits = [];
    if (kindLbl && norm(nm).indexOf(norm(kindLbl)) < 0) subBits.push(kindLbl);
    const area = parts.slice(1, 3).join(', ');
    if (area) subBits.push(area);
    return { name: nm, sub: subBits.join(' · ') || parts.slice(1, 4).join(', '), kind: rawKind, ll: globalThis.L.latLng(coord.lat, coord.lng), generic: !ownName };
  }).filter(Boolean);
}

export function finalize(list, toks, ref, opts = {}) {
  const prepared = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!r || !r.name || !r.ll) continue;
    const coord = parseSearchCoord(r.ll);
    if (!coord) continue;
    const safeLL = globalThis.L.latLng(coord.lat, coord.lng);
    const nn = norm(r.name);
    const isGeneric = !!r.generic || /^(parkiraliste|parking|izvor|spring|skloniste|shelter|jezero|lake|cesma \/ pitka voda|drinking water)$/.test(nn);
    const distM = dist(ref, safeLL);
    prepared.push({
      ...r,
      ll: safeLL,
      lat: coord.lat,
      lng: coord.lng,
      dist: distM,
      distM,
      normName: nn,
      normSub: norm(r.sub || ''),
      isGeneric
    });
  }
  return globalThis.HikeMath.rankAndDedupeSearchResults(prepared, {
    toks,
    pureCat: !!opts.pureCat,
    hasAnchor: !!opts.hasAnchor,
    limit: opts.limit || 25
  });
}
