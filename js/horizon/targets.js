// ViaPeak — 2.5D Horizon target cache, local markers/offline targets & OSM/Wikidata/Wiki fetchers (Nivo 1)
import { gFetchOpenFreeMapPeaks } from './mvt-peaks.js';

export const G_OSM_CACHE_KEY = 'hike_horiz_osm_v1';

function gHorizOsmCellKey(lat, lng) {
  return Math.round(lat / 0.12) + ',' + Math.round(lng / 0.12);
}

export function gLoadHorizOsmCache(lat, lng) {
  try {
    const raw = localStorage.getItem(G_OSM_CACHE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    const cell = obj && obj[gHorizOsmCellKey(lat, lng)];
    if (!cell || !Array.isArray(cell.items)) return null;
    if (Date.now() - (cell.ts || 0) > 30 * 86400 * 1000) return null;
    return cell.items;
  } catch (e) { return null; }
}

function gSaveHorizOsmCache(lat, lng, items) {
  if (!Array.isArray(items) || !items.length) return;
  try {
    let obj = {};
    try { obj = JSON.parse(localStorage.getItem(G_OSM_CACHE_KEY) || '{}') || {}; } catch (e) { obj = {}; }
    const k = gHorizOsmCellKey(lat, lng);
    obj[k] = { ts: Date.now(), items: items.slice(0, 900) };
    const keys = Object.keys(obj);
    if (keys.length > 8) {
      keys.sort((a, b) => (obj[a].ts || 0) - (obj[b].ts || 0));
      while (keys.length > 8) delete obj[keys.shift()];
    }
    localStorage.setItem(G_OSM_CACHE_KEY, JSON.stringify(obj));
  } catch (e) {}
}

export function gCollectLocalHorizonTargets() {
  const out = [];
  if (Array.isArray(MK)) {
    for (let i = 0; i < MK.length; i++) {
      const m = MK[i];
      if (!m || !m.name) continue;
      if (m.cat === 'vrh' || m.cat === 'vidikovac' || m.cat === 'planina') {
        out.push({ name: m.name, lat: m.lat, lng: m.lng, ele: m.ele || null, kind: m.cat === 'vidikovac' ? 'viewpoint' : 'peak', subKind: m.cat === 'vidikovac' ? 'viewpoint' : 'peak', source: 'marker' });
      }
    }
  }
  if (typeof OF !== 'undefined' && Array.isArray(OF)) {
    for (let i = 0; i < OF.length; i++) {
      const p = OF[i];
      if (!p || !p.n) continue;
      if (p.t === 'peak' || p.t === 'vrh') {
        out.push({ name: p.n, lat: p.la, lng: p.lo, ele: p.e || null, kind: 'peak', subKind: 'peak', source: 'offline' });
      }
    }
  }
  return out;
}

function gParseOverpassHorizElements(j) {
  const out = [];
  const els = (j && Array.isArray(j.elements)) ? j.elements : [];
  for (let i = 0; i < els.length; i++) {
    const e = els[i], t = e && e.tags ? e.tags : null;
    const pt = e && (e.center || (e.lat != null ? e : null));
    if (!t || !pt || pt.lat == null || pt.lon == null) continue;
    const rawNm = t.name || t['name:en'] || '';
    const isLatinish = rawNm && !/[^\u0000-\u024F\u0400-\u04FF\u1E00-\u1EFF\s\d\-.,'’"()\/]/.test(rawNm);
    const nm = tr(isLatinish ? rawNm : (t['name:en'] || t['name:bs'] || t['name:hr'] || t['int_name'] || rawNm));
    if (!nm) continue;
    const ele = t.ele != null && !isNaN(parseFloat(t.ele)) ? Math.round(parseFloat(t.ele)) : null;
    const famous = !!(t.wikipedia || t.wikidata);
    const prominence = t.prominence != null && !isNaN(parseFloat(t.prominence)) ? Math.round(parseFloat(t.prominence)) : 0;
    let kind = 'peak', subKind = 'peak';
    if (t.natural === 'mountain_range') { kind = 'mountain'; subKind = 'mountain'; }
    else if (t.natural === 'ridge') { kind = 'ridge'; subKind = 'ridge'; }
    else if (t.natural === 'volcano') { kind = 'volcano'; subKind = 'volcano'; }
    else if (t.natural === 'hill') { kind = 'hill'; subKind = 'hill'; }
    else if (t.natural === 'saddle') { kind = 'saddle'; subKind = 'saddle'; }
    else if (t.tourism === 'viewpoint') { kind = 'viewpoint'; subKind = 'viewpoint'; }
    out.push({ name: nm, lat: Number(pt.lat), lng: Number(pt.lon), ele, kind, subKind, famous, prominence, source: 'osm' });
  }
  return out;
}

async function gQueryOverpassHoriz(q, timeoutMs = 9500) {
  const one = u => fj(u, {
    method: 'POST',
    body: 'data=' + encodeURIComponent(q),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
  }, timeoutMs).then(r => { if (!r.ok) throw 0; return r.json(); });
  return Promise.any([
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ].map(one));
}

async function gFetchWikidataGlobalPeaks(obsLat, obsLng) {
  try {
    const sparql =
      'SELECT ?itemLabel ?coord ?elev WHERE {' +
      ' SERVICE wikibase:around { ?item wdt:P625 ?coord . bd:serviceParam wikibase:center "Point(' +
      obsLng.toFixed(4) + ' ' + obsLat.toFixed(4) + ')"^^geo:wktLiteral . bd:serviceParam wikibase:radius "45" . }' +
      ' ?item wdt:P31 wd:Q8502 .' +
      ' OPTIONAL { ?item wdt:P2044 ?elev . }' +
      ' SERVICE wikibase:label { bd:serviceParam wikibase:language "bs,hr,sr,en,fr,de,it,es,auto". }' +
      '} LIMIT 260';
    const u = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparql);
    const r = await fj(u, { headers: { 'Accept': 'application/sparql-results+json' } }, 10500);
    if (!r || !r.ok) return [];
    const j = await r.json();
    const rows = (j && j.results && Array.isArray(j.results.bindings)) ? j.results.bindings : [];
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const b = rows[i];
      const lbl = b && b.itemLabel && b.itemLabel.value ? String(b.itemLabel.value).trim() : '';
      const wkt = b && b.coord && b.coord.value ? String(b.coord.value) : '';
      if (!lbl || /^Q\d+$/.test(lbl)) continue;
      const m = wkt.match(/Point\(([-\d.]+)\s+([-\d.]+)\)/i);
      if (!m) continue;
      const lng = Number(m[1]), lat = Number(m[2]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const ele = b.elev && b.elev.value != null && !isNaN(parseFloat(b.elev.value)) ? Math.round(parseFloat(b.elev.value)) : null;
      out.push({
        name: tr(lbl), lat, lng, ele,
        kind: 'peak', subKind: 'peak', famous: true, prominence: 0, source: 'wikidata'
      });
    }
    return out;
  } catch (e) { return []; }
}

async function gFetchWikiGeoPeaksFallback(obsLat, obsLng) {
  try {
    const u = 'https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=' +
      obsLat.toFixed(4) + '|' + obsLng.toFixed(4) + '&gsradius=10000&gslimit=50&format=json&origin=*';
    const r = await fj(u, {}, 6000);
    if (!r || !r.ok) return [];
    const j = await r.json();
    const list = (j && j.query && Array.isArray(j.query.geosearch)) ? j.query.geosearch : [];
    const rx = /\b(mount|mt\.?|peak|summit|aiguille|mont|pic|piz|berg|spitze|horn|monte|cerro|volcan|volcano|massif|ridge|col|pass|vrh|planina|brdo|dôme|dent|pointe|tête|cima|kopf|joch|tind|fjell|brévent|flégère|glacier)\b/i;
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it || !it.title || !rx.test(it.title)) continue;
      const cleanName = String(it.title).replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (!cleanName) continue;
      out.push({
        name: tr(cleanName), lat: Number(it.lat), lng: Number(it.lon), ele: null,
        kind: 'peak', subKind: 'peak', famous: true, prominence: 0, source: 'wiki'
      });
    }
    return out;
  } catch (e) { return []; }
}

export async function gFetchHorizonOsmTargets(obsLat, obsLng, onPartial) {
  const acc = [];
  const seen = new Set();
  const emitBatch = (items) => {
    if (!Array.isArray(items) || !items.length) return;
    let added = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || !it.name || !Number.isFinite(it.lat) || !Number.isFinite(it.lng)) continue;
      const k = String(it.name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '') +
        '|' + Math.round(it.lat * 250) + '|' + Math.round(it.lng * 250);
      if (seen.has(k)) continue;
      seen.add(k);
      acc.push(it);
      added++;
    }
    if (added && typeof onPartial === 'function') onPartial(acc.slice());
  };

  // Primary global sources: OpenFreeMap global vector tiles (22-78ms, zero rate limits, full OSM peaks) + Wikidata SPARQL
  await Promise.allSettled([
    gFetchOpenFreeMapPeaks(obsLat, obsLng, emitBatch).catch(() => {}),
    gFetchWikidataGlobalPeaks(obsLat, obsLng).then(emitBatch).catch(() => {})
  ]);

  // Last-resort fallback ONLY if primary global sources yielded nothing
  if (!acc.length) {
    const cosL = Math.max(0.25, Math.cos((obsLat * Math.PI) / 180));
    const dLat1 = 0.22, dLng1 = 0.22 / cosL;
    const bb1 = (obsLat - dLat1).toFixed(4) + ',' + (obsLng - dLng1).toFixed(4) + ',' + (obsLat + dLat1).toFixed(4) + ',' + (obsLng + dLng1).toFixed(4);
    const q1 = '[out:json][timeout:9];(node["natural"~"^(peak|volcano|hill|saddle)$"]["name"](' + bb1 + ');node["tourism"="viewpoint"]["name"](' + bb1 + ');node["natural"="mountain_range"]["name"](' + bb1 + '););out tags 600;';
    await Promise.allSettled([
      gFetchWikiGeoPeaksFallback(obsLat, obsLng).then(emitBatch).catch(() => {}),
      gQueryOverpassHoriz(q1, 8500).then(j => emitBatch(gParseOverpassHorizElements(j))).catch(() => {})
    ]);
  }

  if (acc.length) gSaveHorizOsmCache(obsLat, obsLng, acc);
  return acc;
}
