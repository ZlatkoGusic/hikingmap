// ViaPeak — Search, Local Index, GPX Routes, Backup & Track Recording
/* ---------- Pretraga (najbolja relevantnost + najbliže) ---------- */
let sr = [];
const RECENT_PLACES_KEY = 'hike_recent_places';
function parseSearchCoord(input) {
  if (typeof HikeMath !== 'undefined' && typeof HikeMath.parseSafeSearchCoord === 'function') {
    return HikeMath.parseSafeSearchCoord(input);
  }
  if (input == null) return null;
  const rawLat = Array.isArray(input) ? input[0] : (input.lat !== undefined ? input.lat : input.latitude);
  const rawLon = Array.isArray(input) ? input[1] : (input.lng !== undefined ? input.lng : (input.lon !== undefined ? input.lon : input.longitude));
  if (rawLat == null || rawLon == null || typeof rawLat === 'boolean' || typeof rawLon === 'boolean') return null;
  const lat = parseFloat(rawLat), lon = parseFloat(rawLon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lng: lon, lon, lngLat: [lon, lat] };
}
function parseGeoJsonCoord(coords) {
  if (typeof HikeMath !== 'undefined' && typeof HikeMath.parseGeoJsonLonLat === 'function') {
    return HikeMath.parseGeoJsonLonLat(coords);
  }
  if (!Array.isArray(coords) || coords.length < 2) return null;
  return parseSearchCoord({ lat: coords[1], lon: coords[0] });
}
function loadRecentPlaces() {
  try {
    const arr = JSON.parse(localStorage.getItem(RECENT_PLACES_KEY) || '[]');
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const x = arr[i];
      if (!x || !x.name) continue;
      const c = parseSearchCoord(x);
      if (!c) continue;
      out.push({ ...x, lat: c.lat, lng: c.lng });
    }
    return out;
  } catch (e) { return []; }
}
function saveRecentPlace(ll, name, sub) {
  if (!ll || !name) return;
  const cleanName = String(name).trim();
  if (!cleanName || /^koordinate\b/i.test(cleanName)) return;
  const c = parseSearchCoord(ll);
  if (!c) return;
  const lat = c.lat, lng = c.lng;
  const nn = norm(cleanName);
  const cleanSub = String(sub || '').replace(/^↺\s*Nedavno\s*·\s*/i, '').trim();
  const list = loadRecentPlaces().filter(x => !(norm(x.name) === nn && Math.abs(x.lat - lat) < 0.002 && Math.abs(x.lng - lng) < 0.002));
  list.unshift({ name: cleanName, sub: cleanSub, lat, lng, t: Date.now() });
  try { localStorage.setItem(RECENT_PLACES_KEY, JSON.stringify(list.slice(0, 6))); } catch (e) {}
}
function syncSearchClearBtn() {
  const wrap = $('qWrap'), q = $('q');
  if (wrap && q) wrap.classList.toggle('has-val', q.value.length > 0);
}
function gClearSearchInput() {
  runId++; ctrls.forEach(c => c.abort()); ctrls = []; clearTimeout(tPh);
  gActiveQuickCat = '';
  $('q').value = '';
  syncSearchClearBtn();
  renderQuickSuggest();
  gSearchRenderFocus();
  if (gTouchMode) { try { $('q').focus(); } catch (e) {} }
}
function closeSearch() {
  runId++; ctrls.forEach(c => c.abort()); ctrls = []; clearTimeout(tPh); gActiveQuickCat = '';
  const sb = $('sb'), srEl = $('sr'), qEl = $('q');
  if (sb) { sb.style.display = 'none'; sb.classList.remove('g-open'); }
  if (srEl) srEl.innerHTML = '';
  if (qEl) { qEl.value = ''; try { qEl.blur(); } catch (e) {} }
  syncSearchClearBtn();
}
let gLastPlace = null;
let gSearchPulseLayer = null, gSearchPulseTimer = 0;
function clearSearchPulse() {
  if (gSearchPulseTimer) { clearTimeout(gSearchPulseTimer); gSearchPulseTimer = 0; }
  if (gSearchPulseLayer) {
    try { if (map && map.hasLayer && map.hasLayer(gSearchPulseLayer)) map.removeLayer(gSearchPulseLayer); } catch (e) {}
    gSearchPulseLayer = null;
  }
}
function gPickSearchRow(el, idx) {
  let c = null, name = '', sub = '';
  if (el && el.dataset && el.dataset.lat !== undefined && el.dataset.lng !== undefined) {
    c = parseSearchCoord({ lat: el.dataset.lat, lng: el.dataset.lng });
    name = el.dataset.name || '';
    sub = el.dataset.sub || '';
  }
  if (!c && typeof idx === 'number' && Array.isArray(sr) && sr[idx]) {
    const it = sr[idx];
    c = parseSearchCoord(it.ll || it);
    if (!name) name = it.name || '';
    if (!sub) sub = it.sub || '';
  }
  if (!c) return;
  goTo(L.latLng(c.lat, c.lng), name, sub);
}
function goTo(ll, name, sub) {
  const c = parseSearchCoord(ll);
  if (!c) return;
  const safeLL = L.latLng(c.lat, c.lng);
  if (name) saveRecentPlace(safeLL, name, sub);

  // Close search and any open menu/sheet so no invisible overlay blocks the map
  closeSearch();
  if ($('gMenu') && $('gMenu').classList.contains('on') && typeof gMenuClose === 'function') gMenuClose();
  if ($('sheet') && $('sheet').style.display === 'block' && typeof sheet === 'function') sheet();

  // Disengage GPS follow, Heading-Up, compass rAF, and car-nav camera auto-resume before moving camera
  locLock = false;
  if (typeof follow !== 'undefined') follow = false;
  if (typeof gReleaseCompassBearingLock === 'function') gReleaseCompassBearingLock();
  if (typeof hdgRaf !== 'undefined' && hdgRaf) { cancelAnimationFrame(hdgRaf); hdgRaf = 0; }
  if (typeof gCarNavResumeTimer !== 'undefined' && gCarNavResumeTimer) {
    clearTimeout(gCarNavResumeTimer);
    gCarNavResumeTimer = null;
  }

  gSnapMk = null;
  gLastPlace = name ? { ll: safeLL, name } : null;

  // Move camera cleanly with validated zoom, stopped prior transitions, and zeroed navigation padding
  const curZ = map && typeof map.getZoom === 'function' ? Number(map.getZoom()) : 14;
  const targetZ = Number.isFinite(curZ) ? Math.max(curZ, 14) : 14;
  gViewAtCross(safeLL, targetZ, false, {
    cancelPrev: true,
    padding: { top: 0, bottom: 0, left: 0, right: 0 }
  });

  // Ensure WebGL canvas resizes cleanly after closing search overlay & mobile virtual keyboard
  if (map && typeof map.invalidateSize === 'function') {
    map.invalidateSize();
    setTimeout(() => {
      try {
        map.invalidateSize();
        if (map._ml && typeof map._ml.triggerRepaint === 'function') map._ml.triggerRepaint();
      } catch (e) {}
    }, 180);
  }

  clearSearchPulse();
  try {
    const f = L.circleMarker(safeLL, { radius: 16, color: '#d9702a', weight: 3, fill: false }).addTo(map);
    gSearchPulseLayer = f;
    gSearchPulseTimer = setTimeout(() => {
      gSearchPulseTimer = 0;
      if (gSearchPulseLayer === f) gSearchPulseLayer = null;
      try { if (map && map.hasLayer && map.hasLayer(f)) map.removeLayer(f); } catch (e) {}
    }, 3000);
  } catch (e) {}

  if (typeof gSyncSmartLocBtn === 'function') gSyncSmartLocBtn();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
/* --- transliteracija, normalizacija, kategorije --- */
const CYR = {}; 'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'.split('').forEach((c, i) => { const l = ['A','B','V','G','D','Đ','E','Ž','Z','I','J','K','L','Lj','M','N','Nj','O','P','R','S','T','Ć','U','F','H','C','Č','Dž','Š'][i]; CYR[c] = l; CYR[c.toLowerCase()] = l.toLowerCase(); });
const tr = s => String(s || '').replace(/[\u0400-\u04FF]/g, c => CYR[c] || c);
const norm = s => tr(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/dj/g, 'd');
function cleanLbl(s) {
  const txt = tr(s).trim();
  if (!txt || txt.indexOf('/') < 0) return txt;
  const seen = new Set(), parts = [];
  for (const seg of txt.split(/\s*\/\s*/)) {
    const t = seg.trim();
    const k = norm(t);
    if (t && !seen.has(k)) { seen.add(k); parts.push(t); }
  }
  return parts.join(' / ');
}
const H = [['tourism', 'alpine_hut|wilderness_hut'], ['amenity', 'shelter']], SPR = [['natural', 'spring'], ['amenity', 'drinking_water']], WF = [['waterway', 'waterfall']], CV = [['natural', 'cave_entrance']],
  FOOD = [['amenity', 'restaurant|cafe|fast_food|bar|pub']], BED = [['tourism', 'hotel|guest_house|hostel|motel|chalet|apartment']],
  MED = [['amenity', 'hospital|clinic']], SHOP = [['shop', 'supermarket|convenience|general']];
const CAT = { dom: H, domovi: H, planinarski: H, koliba: H, skloniste: H, bivak: H, hut: H, vrh: [['natural', 'peak']], vrhovi: [['natural', 'peak']], jezero: [['natural', 'water']], jezera: [['natural', 'water']], izvor: SPR, izvori: SPR, vrelo: SPR, cesma: SPR, voda: SPR, vodopad: WF, vodopadi: WF, slap: WF, pecina: CV, pecine: CV, spilja: CV,
  vidikovac: [['tourism', 'viewpoint']], vidikovci: [['tourism', 'viewpoint']], kamp: [['tourism', 'camp_site']], kampovi: [['tourism', 'camp_site']], parking: [['amenity', 'parking']], parkiraliste: [['amenity', 'parking']], garaza: [['amenity', 'parking']], restoran: FOOD, restorani: FOOD, kafic: FOOD, kafana: FOOD, hrana: FOOD, kafa: FOOD, hotel: BED, apartman: BED, smjestaj: BED, prenociste: BED,
  benzinska: [['amenity', 'fuel']], benzinske: [['amenity', 'fuel']], pumpa: [['amenity', 'fuel']], gorivo: [['amenity', 'fuel']], apoteka: [['amenity', 'pharmacy']], apoteke: [['amenity', 'pharmacy']], bolnica: MED, bolnice: MED, ambulanta: MED, klinika: MED, hitna: MED, market: SHOP, marketi: SHOP, prodavnica: SHOP, trgovina: SHOP, bankomat: [['amenity', 'atm']] };
const FILL = new Set(['planina', 'planinski', 'masiv', 'mount', 'mt', 'na', 'u', 'i', 'kod', 'blizu', 'oko', 'grad', 'selo']);
const KIND = {
  peak: 'Vrh', alpine_hut: 'Planinarski dom', wilderness_hut: 'Koliba', shelter: 'Sklonište',
  spring: 'Izvor', drinking_water: 'Česma / pitka voda', water: 'Jezero', lake: 'Jezero',
  reservoir: 'Akumulacija', pond: 'Jezero', waterfall: 'Vodopad', cave_entrance: 'Pećina',
  viewpoint: 'Vidikovac', camp_site: 'Kamp', hotel: 'Hotel', guest_house: 'Smještaj',
  hostel: 'Hostel', motel: 'Motel', chalet: 'Brvnara', apartment: 'Apartman',
  restaurant: 'Restoran', cafe: 'Kafić', bar: 'Bar', pub: 'Pub', fast_food: 'Brza hrana',
  parking: 'Parkiralište', parking_space: 'Parking', fuel: 'Benzinska',
  saddle: 'Sedlo', ridge: 'Greben', mountain_range: 'Planina', massif: 'Masiv',
  valley: 'Dolina', city: 'Grad', town: 'Grad', village: 'Selo', hamlet: 'Zaselak',
  locality: 'Lokalitet', suburb: 'Naselje', neighbourhood: 'Kvart', quarter: 'Naselje',
  region: 'Regija', protected_area: 'Zaštićeno područje', nature_reserve: 'Rezervat',
  national_park: 'Nacionalni park', mountain_pass: 'Prijevoj', pharmacy: 'Apoteka',
  hospital: 'Bolnica', clinic: 'Ambulanta', atm: 'Bankomat', bank: 'Banka',
  supermarket: 'Market', convenience: 'Trgovina', general: 'Trgovina', bakery: 'Pekara',
  bus_stop: 'Autobuska stanica', bus_station: 'Autobuska stanica', train_station: 'Željeznička stanica',
  residential: 'Ulica', tertiary: 'Cesta', secondary: 'Cesta', primary: 'Magistrala',
  trunk: 'Magistrala', unclassified: 'Put', service: 'Prilaz', living_street: 'Ulica',
  pedestrian: 'Šetalište', road: 'Put', footway: 'Staza', path: 'Staza', track: 'Makadam',
  stream: 'Potok', river: 'Rijeka', forest: 'Šuma', wood: 'Šuma', meadow: 'Livada',
  building: 'Objekt', house: 'Kuća', place_of_worship: 'Bogomolja', school: 'Škola'
};
const RAW_KIND_SKIP = new Set(['yes', 'no', 'true', 'false', 'administrative', 'boundary', 'multipolygon']);
const kindLabel = v => {
  const k = String(v || '').toLowerCase();
  if (!k || RAW_KIND_SKIP.has(k)) return '';
  return KIND[k] || '';
};
function parseQ(q) { const cats = new Map(), toks = [];
  for (const w of norm(q).split(/[^a-z0-9]+/).filter(Boolean)) { if (CAT[w]) CAT[w].forEach(c => cats.set(c.join('='), c)); else if (!FILL.has(w)) toks.push(w); }
  return { toks, cats: [...cats.values()] }; }

/* ---------- Lokalni indeks imena (pretraga odmah i offline) ---------- */
const OPS = ['https://overpass-api.de/api/interpreter', 'https://lz4.overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'], CS = 0.5, sleep = ms => new Promise(r => setTimeout(r, ms));
const ckey = (a, o) => Math.floor(a / CS) + ':' + Math.floor(o / CS);
const PT = [['tourism', /^(alpine_hut|wilderness_hut|viewpoint|camp_site)$/], ['natural', /^(peak|saddle|spring|cave_entrance|volcano|mountain_range|massif|water)$/], ['amenity', /^shelter$/], ['place', /^(city|town|village|hamlet|locality)$/], ['waterway', /^waterfall$/]];
let PL = null, PSEEN = new Set(), CELLS = new Set(), idxBusy = false, idxCancel = false, idxErr = '', idxSt = { d: 0, t: 0, f: 0, run: false };
const refPt = () => {
  const c = map.getCenter();
  const res = typeof HikeMath !== 'undefined' && HikeMath.resolveSearchRefPoint
    ? HikeMath.resolveSearchRefPoint(me, c, locLock)
    : { pt: me && dist(me, c) < 5000 ? me : c };
  return res.pt || c;
};
async function loadPlaces() { if (PL) return PL; const arr = await idb('places', 'readonly', o => o.getAll()).catch(() => []);
  PL = (arr || []).map(p => (p.w = p.nn.split(' '), p)); PSEEN = new Set(PL.map(p => p.id)); CELLS = new Set((await dbGet('meta', 'cells3')) || []); return PL; }
const eq = (k, vs) => vs.map(v => 'nwr["' + k + '"="' + v + '"]["name"];').join('');
const Q_HIKE = eq('natural', ['peak', 'saddle', 'spring', 'cave_entrance', 'volcano', 'mountain_range', 'massif']) + eq('tourism', ['alpine_hut', 'wilderness_hut', 'viewpoint', 'camp_site']) + eq('amenity', ['shelter']) + eq('waterway', ['waterfall']) +
  ['lake', 'reservoir'].map(v => 'nwr["natural"="water"]["water"="' + v + '"]["name"];').join('');
const Q_PLACE = eq('place', ['city', 'town', 'village', 'hamlet', 'locality']);
async function opost(q) { let err = '', net = true;
  for (const u of OPS) { const c = new AbortController(), t = setTimeout(() => c.abort(), 45000);
    try { const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: c.signal });
      if (!r.ok) { err = 'HTTP ' + r.status; net = false; continue; } const j = await r.json();
      if (j.remark && /error|timed out|out of memory/i.test(j.remark)) { err = String(j.remark).slice(0, 70); net = false; continue; }
      if (Array.isArray(j.elements)) return j; err = 'neispravan odgovor'; net = false;
    } catch (e) { if (e.name === 'AbortError') { err = 'istekao limit'; net = false; } else err = err || 'mreža/CORS'; } finally { clearTimeout(t); } }
  idxErr = err; const e = new Error(err); e.net = net; throw e; }
async function getBox(body, s, w, n, e, depth = 0) {   // ako upit zakaže, polje se dijeli na 4 manja
  try { return (await opost('[out:json][timeout:40][bbox:' + [s, w, n, e].join(',') + '];(' + body + ');out center qt;')).elements; }
  catch (err) { if (err.net || depth >= 2) throw err; const m = (s + n) / 2, o = (w + e) / 2; let r = [];
    for (const [a, b, c, d] of [[s, w, m, o], [s, o, m, e], [m, w, n, o], [m, o, n, e]]) { await sleep(600); r = r.concat(await getBox(body, a, b, c, d, depth + 1)); } return r; } }
async function indexCell(i, j) {
  const s = i * CS, w = j * CS, els = (await getBox(Q_HIKE, s, w, s + CS, w + CS)).concat(await getBox(Q_PLACE, s, w, s + CS, w + CS)), add = [], loc = new Set();
  for (const el of els) { const t = el.tags || {}, id = el.type[0] + el.id; if (PSEEN.has(id) || loc.has(id) || !t.name) continue;
    const hit = PT.find(([k, re]) => t[k] && re.test(t[k])), p = el.center || el; if (!hit || p.lat == null) continue; loc.add(id); const ev = parseFloat(t.ele);
    add.push({ id, n: tr(t.name), nn: norm(t.name + ' ' + (t.alt_name || '') + ' ' + (t['name:bs'] || '') + ' ' + (t.old_name || '')), t: hit[0], k: t[hit[0]], e: isNaN(ev) ? null : Math.round(ev), a: p.lat, o: p.lon }); }
  if (add.length) await idb('places', 'readwrite', o => { add.forEach(p => o.put(p, p.id)); });
  add.forEach(p => { p.w = p.nn.split(' '); PSEEN.add(p.id); PL.push(p); });
  CELLS.add(i + ':' + j); await dbSet('meta', 'cells3', [...CELLS]); return add.length; }
async function indexBounds(b, prog) {
  await loadPlaces(); if (idxBusy) return null; idxBusy = true; idxCancel = false; idxErr = ''; const c = b.getCenter(); let cells = [];
  for (let i = Math.floor(b.getSouth() / CS); i <= Math.floor(b.getNorth() / CS); i++) for (let j = Math.floor(b.getWest() / CS); j <= Math.floor(b.getEast() / CS); j++) if (!CELLS.has(i + ':' + j)) cells.push([i, j]);
  const dd = x => Math.hypot(x[0] * CS + CS / 2 - c.lat, (x[1] * CS + CS / 2 - c.lng) * .72); cells = cells.sort((x, y) => dd(x) - dd(y)).slice(0, 130);
  idxSt = { d: 0, t: cells.length, f: 0, run: true }; let consec = 0;
  for (const [i, j] of cells) { if (idxCancel) break; let bad = 0;
    try { await indexCell(i, j); consec = 0; idxErr = ''; } catch (e) { idxSt.f++; bad = 1; consec++; idxErr = e.message || idxErr; }
    idxSt.d++; if (prog) prog(idxSt.d, idxSt.t, idxSt.f);
    if (consec >= 3) { idxErr = 'prekinuto nakon 3 uzastopne greške (' + idxErr + ')'; break; } await sleep(bad ? 4000 : 700); }
  idxSt.run = false; idxBusy = false; return { total: cells.length, fail: idxSt.f }; }
const idxText = () => idxSt.run ? 'Spremanje u toku: polje ' + idxSt.d + '/' + idxSt.t + (idxSt.f ? ' · neuspjelo ' + idxSt.f : '') + (idxErr ? ' · greška: ' + idxErr : '')
  : idxSt.t ? 'Zadnje spremanje: ' + (idxSt.d - idxSt.f) + '/' + idxSt.t + ' polja' + (idxSt.f ? ' · neuspjelo ' + idxSt.f : '') + (idxErr ? ' (' + idxErr + ')' : '') : !me ? 'Pozadinsko spremanje čeka GPS lokaciju.' : !navigator.onLine ? 'Nema interneta.' : 'Nije pokrenuto.';
const boundsAround = (c, R) => L.latLngBounds([c.lat - R / 111320, c.lng - R / (111320 * Math.cos(rad(c.lat)))], [c.lat + R / 111320, c.lng + R / (111320 * Math.cos(rad(c.lat)))]);
function localSearch(toks, cats, ref) {
  if (!PL || !PL.length || (!toks.length && !cats.length)) return [];
  const cf = cats.map(([k, v]) => [k, new RegExp('^(' + v + ')$')]), out = [];
  for (const p of PL) {
    if (cf.length && !cf.some(([k, re]) => p.t === k && re.test(p.k))) continue;
    let sc = 0;
    for (const t of toks) {
      if (p.w.includes(t)) sc += 3;
      else if (p.w.some(w => w.startsWith(t))) sc += 2;
      else if (p.nn.includes(t)) sc += 1;
      else if (t.length >= 5 && p.w.some(w => Math.abs(w.length - t.length) <= 1 && HikeMath.isEditDistanceOne(t, w))) sc += 1.5;
    }
    if (toks.length && !sc) continue;
    const pc = parseSearchCoord({ lat: p.a, lon: p.o });
    if (!pc) continue;
    out.push({ name: p.n, sub: (kindLabel(p.k) || p.k) + (p.e ? ' · ' + p.e + ' m' : ''), kind: p.k, ll: L.latLng(pc.lat, pc.lng), lsc: sc, d: dist(ref, { lat: pc.lat, lng: pc.lng }) });
  }
  return out.sort((a, b) => b.lsc - a.lsc || a.d - b.d).slice(0, 60);
}
const nf = n => n.toLocaleString('en').replace(/,/g, ' ');
const NAME_RADS = [50, 100, 150, 250];
let nameRadIdx = 1;
function namesCycleRad() {
  nameRadIdx = (nameRadIdx + 1) % NAME_RADS.length;
  const el = $('nRadVal'); if (el) el.textContent = NAME_RADS[nameRadIdx] + ' km ↻';
}
async function namesOpen() { await loadPlaces(); const ref = refPt();
  sheet('<b>Imena za pretragu (offline)</b><p style="margin:6px 0">Spremljeno: <b id="nC">' + nf(PL.length) + '</b> objekata (' + CELLS.size + ' polja). Vrhovi, domovi, izvori, vodopadi, jezera, sela… Pretraga i SOS rade bez interneta.</p><div id="nS"><small>' + idxText() + '</small></div>' +
    '<div class="optList"><button class="optBtn" onclick="namesCycleRad()"><span>Radijus (' + (ref === me ? 'tvoja lokacija' : 'centar mape') + ')</span><b id="nRadVal">' + NAME_RADS[nameRadIdx] + ' km ↻</b></button></div>' +
    '<div class="row"><button onclick="namesGo()">⬇ Spremi imena</button><button class="gray" onclick="idxCancel=true">Prekini</button><button class="red" onclick="namesClearAsk()">Obriši</button><button class="gray" onclick="opTest()">Provjeri servere</button></div><div id="nP"></div>');
  const iv = setInterval(() => { const e = $('nS'); if (!e) return clearInterval(iv); e.innerHTML = '<small>' + idxText() + '</small>'; $('nC').textContent = nf(PL.length); }, 1000); }
async function opTest() { const rows = [], q = '[out:json][timeout:10];node(43.85,18.35,43.86,18.37)["place"];out 1;'; if ($('nP')) $('nP').textContent = 'Provjeravam servere…';
  for (const u of OPS) { const c = new AbortController(), t = setTimeout(() => c.abort(), 12000), t0 = performance.now(), h = new URL(u).host;
    try { const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: c.signal }); rows.push(h + ': ' + (r.ok ? '✅ radi' : '⚠️ HTTP ' + r.status) + ' · ' + Math.round(performance.now() - t0) + ' ms'); }
    catch (err) { rows.push(h + ': ❌ ' + (err.name === 'AbortError' ? 'istek vremena' : 'blokirano / nema mreže')); } finally { clearTimeout(t); } }
  if ($('nP')) $('nP').innerHTML = rows.join('<br>'); }
async function namesGo() { const ref = refPt(), p = $('nP'); if (idxBusy) { p.textContent = 'Već traje (u pozadini)…'; return; }
  const r = await indexBounds(boundsAround(ref, NAME_RADS[nameRadIdx] * 1000), (d, t, f) => { const e = $('nP'); if (e) e.textContent = 'Polje ' + d + '/' + t + (f ? ' (neuspjelo: ' + f + ')' : '') + ' · objekata: ' + nf(PL.length); });
  const e = $('nP'); if (e && r) e.innerHTML = idxCancel ? 'Prekinuto.' : r.total ? '<b>Gotovo</b> – ' + nf(PL.length) + ' objekata' + (r.fail ? ', ' + r.fail + ' polja neuspjelo (pokušaj ponovo)' : '') + '.' : 'Ovo područje je već spremljeno.'; }
function namesClearAsk() {
  sheet('<b>Obrisati spremljena imena?</b><div class="kv">Svi lokalno spremljeni vrhovi, domovi i mjesta (' + nf(PL ? PL.length : 0) + ') bit će uklonjeni.</div>' +
    '<div class="row"><button class="red" onclick="namesClearYes()">Da, obriši</button><button class="gray" onclick="namesOpen()">Ne, nazad</button></div>');
}
async function namesClearYes() { await idb('places', 'readwrite', o => o.clear()); await dbSet('meta', 'cells3', []); PL = []; PSEEN = new Set(); CELLS = new Set(); await namesOpen(); const e = $('nP'); if (e) e.textContent = '✓ Sva imena obrisana.'; }
async function autoIndex(n = 0) { const r = await indexBounds(boundsAround(me, 60000)); if (r && r.fail && n < 3) setTimeout(() => autoIndex(n + 1), 60000); }
loadPlaces().then(() => { const iv = setInterval(() => { if (me && navigator.onLine) { clearInterval(iv); autoIndex(); } }, 4000); });

/* --- izvori: Photon (brz), Overpass (OSM objekti po imenu/kategoriji), Nominatim (rezerva) --- */
let runId = 0, ctrls = [], tPh = 0; const cache = new Map();
const fj = (url, opt, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); ctrls.push(c); return fetch(url, { ...opt, signal: c.signal }).finally(() => clearTimeout(t)); };
const cached = (k, fn) => cache.has(k) ? Promise.resolve(cache.get(k)) : fn().then(v => (cache.set(k, v), v));
async function photon(q, c) {
  const j = await (await fj('https://photon.komoot.io/api/?limit=15&lat=' + c.lat + '&lon=' + c.lng + '&q=' + encodeURIComponent(q), {}, 5000)).json();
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
      ll: L.latLng(coord.lat, coord.lng)
    };
  }).filter(r => r && r.name);
}
const OVERPASS_LIVE_MIRRORS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];
function buildOverpassBody(toks, cats, c, R, opts = {}) {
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
function mapOverpassElements(elements) {
  return (elements || []).filter(e => e && (e.lat != null || e.center)).map(e => {
    const t = e.tags || {}, p = e.center || e;
    const coord = parseSearchCoord({ lat: p.lat, lon: p.lon });
    if (!coord) return null;
    const rawKind = t.water || t.tourism || t.natural || t.amenity || t.place || t.waterway || t.shop || '';
    const ll = L.latLng(coord.lat, coord.lng);
    const kindLbl = kindLabel(rawKind) || kindLabel(t.amenity) || kindLabel(t.natural) || kindLabel(t.tourism) || kindLabel(t.shop) || kindLabel(t.waterway) || 'Objekt';
    const street = tr(t['addr:street'] || t.operator || t.brand || '');
    const hasOwnName = !!(t.name || t.brand);
    const eleNum = t.ele && !isNaN(parseFloat(t.ele)) ? Math.round(parseFloat(t.ele)) : null;
    let nm = tr(t.name || t.brand || '');
    if (!nm) nm = (rawKind === 'peak' && eleNum != null) ? ('Kota ' + eleNum + ' m') : (street ? kindLbl + ' · ' + street : kindLbl);
    const subParts = [kindLbl];
    if (eleNum != null) subParts.push(eleNum + ' m');
    if (t.amenity === 'parking') {
      if (t.parking === 'underground' || t.parking === 'multi-storey') subParts.push('Garaža');
      if (t.fee === 'no') subParts.push('Besplatno');
      else if (t.fee === 'yes') subParts.push('Naplata');
      if (t.capacity && /^\d+$/.test(t.capacity)) subParts.push(t.capacity + ' mjesta');
    } else if (t.opening_hours === '24/7' && /^(fuel|pharmacy|hospital|clinic)$/.test(t.amenity || '')) {
      subParts.push('24/7');
    }
    return { name: nm, sub: subParts.filter(Boolean).join(' · '), kind: rawKind, ll, generic: !hasOwnName && !street };
  }).filter(Boolean);
}
async function runOverpassQuery(data) {
  const one = u => fj(u, { method: 'POST', body: 'data=' + encodeURIComponent(data), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' } }, 9500).then(r => { if (!r.ok) throw 0; return r.json(); });
  const j = await Promise.any(OVERPASS_LIVE_MIRRORS.map(one));
  return mapOverpassElements(j.elements);
}
async function overpassRing(toks, cats, c, R, limit = 250, opts = {}) {
  const body = buildOverpassBody(toks, cats, c, R, opts);
  if (!body) return [];
  return runOverpassQuery('[out:json][timeout:9];(' + body + ');out center ' + limit + ';');
}
async function overpassDualRing(toks, cats, c, innerR, outerR, innerLim = 200, outerLim = 300, opts = {}) {
  const b1 = buildOverpassBody(toks, cats, c, innerR, opts);
  const b2 = buildOverpassBody(toks, cats, c, outerR, opts);
  if (!b1 || !b2) return [];
  const data = '[out:json][timeout:10];(' + b1 + ')->.near;(' + b2 + ')->.mid;.near out center ' + innerLim + ';(.mid; - .near;);out center ' + outerLim + ';';
  return runOverpassQuery(data);
}
async function overpass(toks, cats, c, R = null, onPartial = null) {
  if (R != null) return overpassRing(toks, cats, c, R, 300);
  const plan = cats.length && !toks.length ? HikeMath.getCategorySearchPlan(cats) : { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, limit: 250, minCount: 15, sparseMin: 5 };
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
      } catch (e2) {}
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
async function nominatim(q, c, opts = {}) {
  const d = opts.boxDeg || 1.5;
  const expandDeg = opts.expandBoxDeg || null;
  const base = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=20&accept-language=bs,hr,sr-Latn,en&q=' + encodeURIComponent(q);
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
    let nm = ownName || streetOrFirst || kindLbl || 'Bez naziva';
    if (opts.isParking && !ownName && streetOrFirst) nm = 'Parking · ' + streetOrFirst;
    const subBits = [];
    if (kindLbl && norm(nm).indexOf(norm(kindLbl)) < 0) subBits.push(kindLbl);
    const area = parts.slice(1, 3).join(', ');
    if (area) subBits.push(area);
    return { name: nm, sub: subBits.join(' · ') || parts.slice(1, 4).join(', '), kind: rawKind, ll: L.latLng(coord.lat, coord.lng), generic: !ownName };
  }).filter(Boolean);
}
function finalize(list, toks, ref, opts = {}) {
  const prepared = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!r || !r.name || !r.ll) continue;
    const coord = parseSearchCoord(r.ll);
    if (!coord) continue;
    const safeLL = L.latLng(coord.lat, coord.lng);
    const nn = norm(r.name);
    const isGeneric = !!r.generic || /^(parkiraliste|izvor|skloniste|jezero|cesma \/ pitka voda)$/.test(nn);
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
  return HikeMath.rankAndDedupeSearchResults(prepared, {
    toks,
    pureCat: !!opts.pureCat,
    hasAnchor: !!opts.hasAnchor,
    limit: opts.limit || 25
  });
}
const ok = p => p.then(v => ({ v }), () => ({ v: [], err: 1 }));

/* --- pretraga uživo: rezultati se ispisuju čim stigne prvi izvor (globalno, bez regionalnog ograničenja) --- */
function instantOfflineMatches(toks, cats, ref) {
  const out = localSearch(toks, cats, ref);
  const pureCat = cats.length > 0 && toks.length === 0;
  const catVals = cats.map(([, v]) => new RegExp('^(' + v + ')$'));
  const matchesToks = (textNorm) => {
    if (!toks.length) return true;
    const words = textNorm.split(/[^a-z0-9]+/).filter(Boolean);
    return toks.some(t => textNorm.includes(t) || (t.length >= 5 && words.some(w => Math.abs(w.length - t.length) <= 1 && HikeMath.isEditDistanceOne(t, w))));
  };
  const MK_CAT_OSM = {
    peak: 'peak', shelter: 'alpine_hut', water: 'spring', view: 'viewpoint',
    camp: 'camp_site', parking: 'parking', food: 'restaurant', bed: 'hotel', cave: 'cave_entrance', aid: 'hospital'
  };
  // 1) User saved markers (MK) — instant offline & boosted (including matching pure category!)
  for (const m of MK) {
    const mc = parseSearchCoord(m);
    if (!mc) continue;
    const cat = catOf(m.cat);
    if (pureCat) {
      const mapped = MK_CAT_OSM[m.cat] || '';
      if (!mapped || !catVals.some(re => re.test(mapped))) continue;
    } else {
      const hay = norm(m.name + ' ' + (m.note || '') + ' ' + (cat ? cat.n : ''));
      if (!matchesToks(hay)) continue;
    }
    out.push({
      name: m.name,
      sub: '📍 Marker · ' + (cat ? cat.n : 'Tačka') + (m.alt != null ? ' · ' + Math.round(m.alt) + ' m' : '') + (m.note ? ' · ' + m.note : ''),
      kind: MK_CAT_OSM[m.cat] || 'marker',
      isMarker: true,
      ll: L.latLng(mc.lat, mc.lng)
    });
  }
  // 2) Recent places history
  if (!pureCat && toks.length) {
    for (const rp of loadRecentPlaces()) {
      const rc = parseSearchCoord(rp);
      if (!rc) continue;
      if (matchesToks(norm(rp.name + ' ' + (rp.sub || '')))) {
        out.push({ name: rp.name, sub: '↺ Nedavno' + (rp.sub ? ' · ' + rp.sub : ''), kind: 'locality', ll: L.latLng(rc.lat, rc.lng) });
      }
    }
  }
  return out;
}
function renderSearchRow(r, i, ref, anchorInfo) {
  const c = parseSearchCoord(r && (r.ll || r));
  if (!c) return '';
  const showAnchorDist = anchorInfo && r.anchorDistM != null && anchorInfo.farFromUser;
  const distTxt = fmtD(showAnchorDist ? r.anchorDistM : (r.dist != null ? r.dist : r.d));
  const brgTxt = showAnchorDist ? ('od ' + anchorInfo.shortName) : brg(bearing(ref, { lat: c.lat, lng: c.lng }));
  return '<div class="item" data-lat="' + c.lat + '" data-lng="' + c.lng + '" data-name="' + esc(r.name || '') + '" data-sub="' + esc(r.sub || '') + '" onclick="gPickSearchRow(this,' + i + ')"><span><b>' + esc(r.name) + '</b><br><small>' + esc(r.sub || '') + '</small></span><span class="srMeta"><b>' + distTxt + '</b><small class="srBrg">' + esc(brgTxt) + '</small></span></div>';
}
function renderQuickSuggest() {
  const out = $('sr'); if (!out) return;
  const ref = refPt();
  const recents = loadRecentPlaces().slice(0, 3).map(rp => ({
    name: rp.name, sub: '↺ Nedavno' + (rp.sub ? ' · ' + rp.sub : ''), ll: L.latLng(rp.lat, rp.lng), d: dist(ref, rp)
  }));
  const seenKey = new Set(recents.map(r => norm(r.name)));
  const nearMk = MK.map(m => {
    const mc = parseSearchCoord(m);
    if (!mc) return null;
    return { name: m.name, sub: '📍 Marker · ' + catOf(m.cat).n, ll: L.latLng(mc.lat, mc.lng), d: dist(ref, mc) };
  }).filter(r => r && !seenKey.has(norm(r.name))).sort((a, b) => a.d - b.d).slice(0, 4);
  nearMk.forEach(r => seenKey.add(norm(r.name)));
  const nearPl = (PL || []).map(p => {
    const pc = parseSearchCoord({ lat: p.a, lon: p.o });
    if (!pc) return null;
    return { name: p.n, sub: (kindLabel(p.k) || p.k) + (p.e ? ' · ' + p.e + ' m' : ''), ll: L.latLng(pc.lat, pc.lng), d: dist(ref, pc) };
  }).filter(r => r && !seenKey.has(norm(r.name))).sort((a, b) => a.d - b.d).slice(0, 6);
  const combined = recents.concat(nearMk, nearPl);
  sr = combined;
  if (!combined.length) {
    out.innerHTML = '<small>Upiši naziv mjesta, koordinate ili izaberi kategoriju iznad (npr. Vrhovi, Pl. dom, Izvori).</small>';
    return;
  }
  const hdr = recents.length ? 'Nedavno i prijedlozi u blizini' : 'Prijedlozi u blizini';
  out.innerHTML = '<small>' + hdr + '</small>' + combined.map((r, i) => renderSearchRow(r, i, ref, null)).join('');
}
function gQuickSearch(term) {
  const tog = HikeMath.resolveQuickCatToggle(gActiveQuickCat, term);
  gActiveQuickCat = tog.nextCat;
  if (!tog.active) {
    runId++; ctrls.forEach(c => c.abort()); ctrls = []; clearTimeout(tPh);
    $('q').value = '';
    syncSearchClearBtn();
    renderQuickSuggest();
    if (!gTouchMode) {
      gSearchZone = 'cats';
      gSheetIdx = 0;
    }
    gSearchRenderFocus();
    return;
  }
  if (term === '__marks__') {
    runId++; ctrls.forEach(c => c.abort()); ctrls = []; clearTimeout(tPh);
    const ref = refPt();
    const nearMk = MK.map(m => {
      const mc = parseSearchCoord(m);
      if (!mc) return null;
      return { name: m.name, sub: '📍 Marker · ' + catOf(m.cat).n, ll: L.latLng(mc.lat, mc.lng), d: dist(ref, mc) };
    }).filter(Boolean).sort((a, b) => a.d - b.d);
    sr = nearMk;
    $('q').value = '';
    syncSearchClearBtn();
    $('sr').innerHTML = nearMk.length
      ? '<small>Spremljeni markeri (' + nearMk.length + ')</small>' + nearMk.map((r, i) => renderSearchRow(r, i, ref, null)).join('')
      : '<small>Nema spremljenih markera.</small>';
    if (!gTouchMode) {
      gSearchPrevZone = 'cats';
      gSearchZone = nearMk.length ? 'sr' : 'cats';
      gSheetIdx = 0;
      gSearchRenderFocus();
    } else {
      try { $('q').blur(); } catch (e) {}
      gSearchRenderFocus();
    }
    return;
  }
  $('q').value = term;
  syncSearchClearBtn();
  runSearch(term, true);
  if (gTouchMode) {
    try { $('q').blur(); } catch (e) {}
    gSearchRenderFocus();
  } else {
    gSearchPrevZone = 'cats';
    gSearchZone = 'sr';
    gSheetIdx = 0;
    gSearchRenderFocus();
  }
}
function runSearch(q, enter) {
  const id = ++runId, out = $('sr'); ctrls.forEach(c => c.abort()); ctrls = []; q = q.trim();
  syncSearchClearBtn();
  if (q.length < 2) { renderQuickSuggest(); return; }
  const ref = refPt();
  const parsedCoord = HikeMath.parseCoordinateQuery(q);
  if (parsedCoord) {
    const pc = parseSearchCoord(parsedCoord);
    if (pc) {
      const ll = L.latLng(pc.lat, pc.lng);
      const dM = dist(ref, ll);
      sr = [{ ll, name: 'Koordinate ' + parsedCoord.formatted, sub: fmtD(dM) + ' · ' + brg(bearing(ref, ll)), dist: dM }];
      out.innerHTML = '<small>Koordinate (radi i offline)</small>' +
        '<div class="item" data-lat="' + pc.lat + '" data-lng="' + pc.lng + '" data-name="" data-sub="" onclick="gPickSearchRow(this,0)"><span><b>Idi na ' + esc(parsedCoord.formatted) + '</b><br><small>Direktan skok na tačku</small></span><span class="srMeta"><b>' + fmtD(dM) + '</b><small class="srBrg">' + brg(bearing(ref, ll)) + '</small></span></div>';
      if (enter) goTo(ll);
      return;
    }
  }
  const { toks, cats } = parseQ(q), rk = ref.lat.toFixed(2) + ',' + ref.lng.toFixed(2);
  const local = instantOfflineMatches(toks, cats, ref), covered = CELLS.has(ckey(ref.lat, ref.lng));
  const pureCat = cats.length > 0 && toks.length === 0;
  const isCombo = HikeMath.shouldRunComboAnchorSearch(cats, toks);
  const plan = cats.length ? HikeMath.getCategorySearchPlan(cats) : null;
  let all = local.slice(), pend = 1, total = 0, errs = 0, nomDone = false, anchorInfo = null;
  const show = () => {
    if (id !== runId) return;
    const res = finalize(all, toks, ref, { pureCat, hasAnchor: !!anchorInfo, limit: pureCat ? 30 : 25 });
    sr = res;
    if (!pend && enter && !nomDone && !pureCat && !isCombo && res.length < 4 && (total === 0 || errs < total)) {
      nomDone = true;
      run(cached('n|' + norm(q) + rk, () => nominatim(q, ref)));
    }
    const hdrTxt = anchorInfo
      ? 'Najbliže kod „' + esc(anchorInfo.name) + '“'
      : (pureCat
        ? 'Najbliže od ' + (ref === me ? 'tvoje lokacije' : 'centra mape') + (plan && plan.targetRadiusM ? ' (do ' + Math.round(plan.targetRadiusM / 1000) + ' km)' : '')
        : 'Najbolji rezultati (' + (ref === me ? 'blizu tebe' : 'centar mape') + ')');
    out.innerHTML =
      (res.length ? '<small>' + hdrTxt + '</small>' : pend ? '<small>⏳ tražim…</small>' : '') +
      (res.length ? res.map((r, i) => renderSearchRow(r, i, ref, anchorInfo)).join('')
        : pend ? '' : (total > 0 && errs >= total)
          ? 'Pretraga imena traži internet. Koordinate (lat,lng ili DMS) i spremljeni markeri rade i offline.'
          : 'Nema rezultata. Probaj kraće ime ili drugu kategoriju.') +
      (pend && res.length ? '<small>⏳ još tražim dodatne rezultate…</small>' : '');
    if (!gTouchMode) {
      gKbdRender();
      if (gSearchZone === 'sr' && res.length) {
        if (gSheetIdx >= res.length) gSheetIdx = Math.max(0, res.length - 1);
        gSheetHighlight(0);
      }
    }
  };
  const run = p => { pend++; total++; ok(p).then(r => { pend--; if (id !== runId) return; errs += r.err || 0; all = all.concat(r.v); show(); }); };
  if (!pureCat && !isCombo) {
    run(cached('p|' + norm(q) + rk, () => photon(q, ref)));
  } else if (pureCat && enter && navigator.onLine && plan && plan.nomTag) {
    nomDone = true;
    run(cached('nc|' + plan.nomTag + rk, () => nominatim(plan.nomTag, ref, { boxDeg: plan.nomBoxDeg, expandBoxDeg: plan.expandBoxDeg, boundedOnly: true, isParking: plan.isParking })));
  }
  const startOp = async () => {
    if (id !== runId) return;
    if (!navigator.onLine) { pend--; show(); return; }

    // 1) Combo query: e.g. "parking Zenica", "planinarski dom Vlašić", "jezero Konjic"
    if (isCombo) {
      const placeQ = toks.join(' ');
      total++;
      // Find best anchor place from offline + Photon (and Nominatim fallback)
      let anchorPool = instantOfflineMatches(toks, [], ref);
      const phAnc = await ok(cached('pa|' + norm(placeQ) + rk, () => photon(placeQ, ref)));
      if (id !== runId) return;
      errs += phAnc.err || 0;
      anchorPool = anchorPool.concat(phAnc.v);
      let g = finalize(anchorPool, toks, ref, { pureCat: false, limit: 5 })[0];
      if (!g) {
        total++;
        const nomAnc = await ok(cached('na|' + norm(placeQ) + rk, () => nominatim(placeQ, ref)));
        if (id !== runId) return;
        errs += nomAnc.err || 0;
        g = finalize(nomAnc.v, toks, ref, { pureCat: false, limit: 5 })[0];
      }
      if (g) {
        const shortName = g.name.split('(')[0].trim().slice(0, 14);
        anchorInfo = { name: g.name, shortName, ll: g.ll, farFromUser: dist(ref, g.ll) > 8000 };
        const ark = g.ll.lat.toFixed(2) + ',' + g.ll.lng.toFixed(2);
        const tagResult = x => {
          const copy = { ...x, anchorDistM: dist(g.ll, x.ll) };
          if (!/kod /i.test(copy.sub || '')) copy.sub = (copy.sub ? copy.sub + ' · ' : '') + 'kod ' + g.name;
          return copy;
        };
        const jobs = [];
        jobs.push(ok(cached('oc|' + cats.join() + ark, () => overpass([], cats, g.ll))).then(res => {
          if (id !== runId) return;
          errs += res.err || 0;
          all = all.concat(res.v.map(tagResult));
          show();
        }));
        if (plan && plan.nomTag) {
          jobs.push(ok(cached('nca|' + plan.nomTag + ark, () => nominatim(plan.nomTag, g.ll, { boxDeg: plan.nomBoxDeg, expandBoxDeg: plan.expandBoxDeg, boundedOnly: true, isParking: plan.isParking }))).then(res => {
            if (id !== runId) return;
            errs += res.err || 0;
            all = all.concat(res.v.map(tagResult));
            show();
          }));
        }
        total += jobs.length;
        await Promise.all(jobs);
      } else {
        // Fallback: direct text search if anchor place could not be geocoded
        const ph = await ok(cached('p|' + norm(q) + rk, () => photon(q, ref)));
        if (id !== runId) return;
        errs += ph.err || 0;
        all = all.concat(ph.v);
      }
      pend--; show(); return;
    }

    // 2) Pure category OR regular text query
    if (!(cats.length || toks.join('').length >= 3) || (covered && local.length >= 12 && !pureCat)) { pend--; show(); return; }
    total++;
    const r = await ok(cached('o|' + toks + cats.join() + rk, () => overpass(toks, cats, ref, null, part => {
      if (id !== runId) return;
      all = all.concat(part);
      show();
    })));
    if (id !== runId) return;
    errs += r.err || 0;
    all = all.concat(r.v);
    show();
    if (pureCat && !nomDone && plan && plan.nomTag && all.length < 6) {
      nomDone = true;
      total++;
      const nom = await ok(cached('nc|' + plan.nomTag + rk, () => nominatim(plan.nomTag, ref, { boxDeg: plan.nomBoxDeg, expandBoxDeg: plan.expandBoxDeg, boundedOnly: true, isParking: plan.isParking })));
      if (id !== runId) return;
      errs += nom.err || 0;
      all = all.concat(nom.v);
      show();
    }
    if (pureCat && !all.length) {
      total++;
      const ph = await ok(cached('p|' + norm(q) + rk, () => photon(q, ref)));
      if (id !== runId) return;
      errs += ph.err || 0;
      all = all.concat(ph.v);
    }
    pend--; show();
  };
  if (enter) startOp(); else setTimeout(startOp, isCombo ? 450 : 600);
  show();
}
$('q').addEventListener('input', () => {
  syncSearchClearBtn();
  const val = $('q').value.trim();
  if (gActiveQuickCat && norm(val) !== norm(gActiveQuickCat)) {
    gActiveQuickCat = '';
    gSearchRenderFocus();
  }
  clearTimeout(tPh);
  tPh = setTimeout(() => runSearch($('q').value, false), 250);
});
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(tPh); runSearch($('q').value, true); $('q').blur(); } });

/* ---------- Rute: prikaz, GPX uvoz/izvoz ---------- */
const trackCache = {}; let curTrack = null;
function showTrack(t, fit = true) { curTrack = t;
  if (!t.pts.length) return; const ll = t.pts.map(p => [p.lat, p.lng]);
  L.polyline(ll, { color: '#141618', weight: 7, opacity: .75 }).addTo(trk);
  const l = L.polyline(ll, { color: t.color || '#ff2e93', weight: 4.5, opacity: .98 }).addTo(trk);
  dot(ll[0], '#2e7d32', trk); dot(ll[ll.length - 1], '#d93025', trk);
  (t.wpts || []).forEach(w => dot([w.lat, w.lng], '#1a73e8', trk).bindTooltip('<span class="cr">' + esc(w.name) + '</span>', { direction: 'center', className: 'lbl' }));
  const s = stats(t.pts), a = t.pts[0], b = t.pts[t.pts.length - 1];
  info.innerHTML = '<b class="big">' + esc(t.name) + '</b><br>Dužina: <b>' + fmtD(s.d) + '</b>' + (s.ms ? ' · Vrijeme: ' + fmtT(s.ms) : '') +
    (s.el.length ? '<br>Uspon +' + Math.round(s.up) + ' m · Spust −' + Math.round(s.dn) + ' m<br>Min/Max: ' + Math.round(Math.min(...s.el)) + ' / ' + Math.round(Math.max(...s.el)) + ' m' : '') +
    '<br>Start→kraj: ' + brg(bearing(a, b)) + ' · ' + fmtD(dist(a, b)) + (t.pts.length > 1 ? '<br><button onclick="navFollow(curTrack)">▶ Prati rutu</button>' : '');
  if (s.el.length > 1) drawProfile(s.el, s.d); else prof.style.display = 'none';
  if (fit) map.fitBounds(l.getBounds(), { padding: [30, 30] }); }
function parseGpx(txt, name) {
  const x = new DOMParser().parseFromString(txt, 'application/xml'), q = (n, s) => n.querySelector(s),
    pt = n => ({ lat: +n.getAttribute('lat'), lng: +n.getAttribute('lon'), alt: q(n, 'ele') ? +q(n, 'ele').textContent : null, t: q(n, 'time') ? Date.parse(q(n, 'time').textContent) : null });
  let pts = [...x.querySelectorAll('trkpt')].map(pt); if (!pts.length) pts = [...x.querySelectorAll('rtept')].map(pt);
  const wpts = [...x.querySelectorAll('wpt')].map(n => ({ ...pt(n), name: q(n, 'name') ? q(n, 'name').textContent : '' }));
  const nm = q(x, 'trk > name') || q(x, 'rte > name') || q(x, 'metadata > name'); return { name: nm ? nm.textContent : name, pts, wpts, date: Date.now() }; }
$('gpxIn').onchange = async e => { for (const f of e.target.files) { try { const t = parseGpx(await f.text(), f.name.replace(/\.\w+$/, ''));
    if (!t.pts.length && !t.wpts.length) { info.textContent = 'GPX „' + f.name + '“ nema tačaka.'; continue; }
    t.id = 'trk' + Date.now() + Math.random().toString(36).slice(2, 5); await dbSet('tracks', t.id, t); showTrack(t); } catch (err) { info.textContent = 'Greška pri čitanju GPX-a.'; } } e.target.value = ''; };
function exportGpx(id) { const t = trackCache[id];
  const x = '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>' + esc(t.name) + '</name><trkseg>' +
    t.pts.map(p => '<trkpt lat="' + p.lat + '" lon="' + p.lng + '">' + (p.alt != null ? '<ele>' + p.alt.toFixed(1) + '</ele>' : '') + (p.t ? '<time>' + new Date(p.t).toISOString() + '</time>' : '') + '</trkpt>').join('') + '</trkseg></trk></gpx>';
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([x], { type: 'application/gpx+xml' })); a.download = t.name.replace(/[^\w\-]+/g, '_') + '.gpx'; a.click(); }
async function tracksOpen() {
  const all = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(t => t && t.id); all.forEach(t => trackCache[t.id] = t);
  sheet('<b>SPREMLJENE RUTE (' + all.length + ')</b>' + (all.length ? all.sort((a, b) => b.date - a.date).map(t =>
    '<div class="trkRow"><div class="trkTop"><b>' + esc(t.name) + '</b><small>' + fmtD(stats(t.pts).d) + ' · ' + new Date(t.date).toLocaleDateString() + '</small></div>' +
    '<div class="trkAct"><button onclick="trkFollow(\'' + t.id + '\')">▶ Prati</button><button class="gray" onclick="trkShow(\'' + t.id + '\')">Mapa</button><button class="gray" onclick="trkRenameOpen(\'' + t.id + '\')">Naziv</button><button class="gray" onclick="exportGpx(\'' + t.id + '\')">GPX</button><button class="red" onclick="trkDelAsk(\'' + t.id + '\',true)" aria-label="Obriši rutu ' + esc(t.name) + '">Obriši</button></div></div>'
  ).join('') : '<p class="sheetEmpty">Nema spremljenih ruta. Snimi rutu ili uvezi GPX.</p>')); }
const trkShow = id => { if (typeof gReturnMenu !== 'undefined') gReturnMenu = null; sheet(); showTrack(trackCache[id]); };
const trkFollow = id => { if (typeof gReturnMenu !== 'undefined') gReturnMenu = null; sheet(); const t = trackCache[id]; if (t) navFollow(t); };
let renTrkId = null, gRenKbdOn = false, gRenKr = 0, gRenKc = 0;
function trkRenameOpen(id) {
  const t = trackCache[id] || (curTrack && curTrack.id === id ? curTrack : null); if (!t) return;
  renTrkId = id; gRenKbdOn = !gTouchMode; gRenKr = 0; gRenKc = 0;
  sheet('<b>Preimenuj rutu</b><div class="row"><input id="renN" ' + (gTouchMode ? '' : 'readonly inputmode="none"') + ' placeholder="Novi naziv rute" value="' + esc(t.name) + '" style="flex:1;min-width:0;font:700 13.5px system-ui,sans-serif"></div>' +
    '<div id="gRenKbd" aria-label="Tastatura za naziv rute"></div>' +
    '<div class="row actRow"><button onclick="trkRenameSave()">Spremi</button><button class="gray" onclick="gRenKbdToggle(true)">Tastatura</button><button class="gray" onclick="tracksOpen()">Odustani</button></div>' +
    '<div class="sheetHint">▲▼◄► Slovo · OK Unesi · NAZAD Dugmad</div>');
  setTimeout(() => { if (typeof gRenKbdRender === 'function') gRenKbdRender(); }, 25);
}
async function trkRenameSave() {
  const t = trackCache[renTrkId] || (curTrack && curTrack.id === renTrkId ? curTrack : null);
  const v = ($('renN') && $('renN').value || '').trim();
  if (!t || !v) return;
  t.name = v; await dbSet('tracks', t.id, t); trackCache[t.id] = t;
  if (curTrack && curTrack.id === t.id) curTrack.name = v;
  gRenKbdOn = false; renTrkId = null;
  tracksOpen();
}

/* ---------- Backup / Restore (svi markeri + sve rute) ---------- */
async function backupOpen() {
  const trks = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(t => t && t.id);
  sheet('<b>Backup i vraćanje podataka</b><div class="kv">Markeri: <b>' + MK.length + '</b> · Rute: <b>' + trks.length + '</b><small>Izvezi sve u jedan .json fajl kako nikad ne bi izgubio ture ako promijeniš telefon ili obrišeš cache.</small></div>' +
    '<div class="row actRow"><button onclick="backupExport()">Izvezi (.json)</button><button class="gray" onclick="$(\'bkIn\').click()">Uvezi backup</button></div><div id="bkMsg"></div>');
}
async function backupExport() {
  const trks = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(t => t && t.id);
  const payload = { app: 'ViaPeak', version: 1, exportedAt: new Date().toISOString(), marks: MK, tracks: trks };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  a.download = 'viapeak-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  if ($('bkMsg')) $('bkMsg').innerHTML = '<span class="okc">✓ Backup preuzet (' + MK.length + ' markera, ' + trks.length + ' ruta).</span>';
}
$('bkIn').onchange = async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    let addedMk = 0, addedTrk = 0;
    if (Array.isArray(data.marks)) {
      const seen = new Set(MK.map(m => m.id));
      for (const m of data.marks) {
        if (m && m.id && typeof m.lat === 'number' && typeof m.lng === 'number' && !seen.has(m.id)) {
          MK.push(m); seen.add(m.id); addedMk++;
        }
      }
      if (addedMk) { await saveMarks(); drawMarks(); }
    }
    if (Array.isArray(data.tracks)) {
      for (const t of data.tracks) {
        if (t && t.id && Array.isArray(t.pts)) {
          await dbSet('tracks', t.id, t); trackCache[t.id] = t; addedTrk++;
        }
      }
    }
    if ($('bkMsg')) $('bkMsg').innerHTML = '<span class="okc">✓ Uvezeno: ' + addedMk + ' novih markera i ' + addedTrk + ' ruta.</span>';
    else info.textContent = '✓ Backup uvezen (' + addedMk + ' markera, ' + addedTrk + ' ruta).';
  } catch (err) {
    if ($('bkMsg')) $('bkMsg').innerHTML = '<span class="warn">Neispravan backup fajl.</span>';
  }
};

/* ---------- Snimanje rute ---------- */
const REC_COLS = [
  { name: 'Magenta', hex: '#ff2e93', edge: '#1a0610' },
  { name: 'Tirkizna', hex: '#00e5ff', edge: '#031b22' },
  { name: 'Žuta (Hi-Vis)', hex: '#ffd60a', edge: '#1c1600' },
  { name: 'Zelena (Neon)', hex: '#39ff14', edge: '#061c04' }
];
let recColIdx = 0;
try { const sc = parseInt(localStorage.getItem('hike_recCol'), 10); if (sc >= 0 && sc < REC_COLS.length) recColIdx = sc; } catch (e) {}
const recColor = () => REC_COLS[recColIdx] || REC_COLS[0];
let rec = null, recLine = null, recCasing = null, recStartDot = null, wake = null, recLastSaveT = 0;
const recElapsed = () => HikeMath.calcRecElapsedMs(rec);
function recClearLayers() {
  if (recCasing) { map.removeLayer(recCasing); recCasing = null; }
  if (recLine) { map.removeLayer(recLine); recLine = null; }
  if (recStartDot) { map.removeLayer(recStartDot); recStartDot = null; }
}
function recUpdateStyle() {
  const c = recColor();
  if (recCasing) recCasing.setStyle({ color: c.edge });
  if (recLine) recLine.setStyle({ color: c.hex, dashArray: rec && rec.paused ? '8 8' : null });
}
function recNextColor() {
  recColIdx = (recColIdx + 1) % REC_COLS.length;
  try { localStorage.setItem('hike_recCol', String(recColIdx)); } catch (e) {}
  recUpdateStyle();
}
let gKeepAwake = true;
try { gKeepAwake = localStorage.getItem('hike_awake') !== '0'; } catch (e) {}
async function syncWakeLock() {
  const want = HikeMath.shouldHoldWakeLock({
    keepAwake: gKeepAwake,
    isVisible: document.visibilityState === 'visible',
    isRecording: !!rec,
    isNavigating: typeof navT !== 'undefined' && !!navT,
    isRouting: mode === 'route' || (typeof rPts !== 'undefined' && rPts.length > 0),
    isDownloading: typeof offIsDownloading === 'function' && offIsDownloading()
  });
  if (!navigator.wakeLock) return;
  if (want) {
    if (wake) return;
    try {
      const s = await navigator.wakeLock.request('screen');
      wake = s;
      s.addEventListener('release', () => {
        if (wake === s) wake = null;
        if (document.visibilityState === 'visible') setTimeout(syncWakeLock, 300);
      });
    } catch (e) {}
  } else if (wake) {
    try { await wake.release(); } catch (e) {}
    wake = null;
  }
}
function toggleKeepAwake() {
  gKeepAwake = !gKeepAwake;
  try { localStorage.setItem('hike_awake', gKeepAwake ? '1' : '0'); } catch (e) {}
  syncWakeLock();
}
let gBgWarnPending = false, gBgWarnAt = 0;
function playPowerWarn() {
  try {
    if (navigator.vibrate) navigator.vibrate([240, 90, 240, 90, 320]);
    unlockTick(); if (!tickCtx) return;
    const t0 = tickCtx.currentTime;
    const tone = (freq, off, dur) => {
      const o = tickCtx.createOscillator(), g = tickCtx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, t0 + off);
      g.gain.setValueAtTime(0.0001, t0 + off);
      g.gain.linearRampToValueAtTime(0.20, t0 + off + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + off + dur);
      o.connect(g); g.connect(tickCtx.destination);
      o.start(t0 + off); o.stop(t0 + off + dur + 0.015);
    };
    tone(980, 0, 0.14);
    tone(700, 0.16, 0.14);
    tone(460, 0.32, 0.22);
  } catch (e) {}
}
function showPowerLockWarning() {
  const isRec = !!(rec && !rec.paused);
  const isNav = typeof navT !== 'undefined' && !!navT;
  if (!isRec && !isNav) return;
  if (typeof gOledOn !== 'undefined' && gOledOn) gOledToggle(false);
  if (typeof gMenuClose === 'function') gMenuClose();
  const what = isRec && isNav
    ? 'snimanje rute i zvučno navođenje'
    : isRec ? 'GPS snimanje rute (dosadašnji dio je sačuvan)' : 'GPS praćenje rute i zvuk skretanja';
  const tip = (typeof gTouchMode !== 'undefined' && gTouchMode)
    ? 'Za nošenje u džepu bez prekida koristi <b>🌙 OLED</b> dugme umjesto power tipke.'
    : 'Za nošenje u džepu bez prekida <b>drži NAZAD (OLED)</b> umjesto power tipke.';
  sheet(
    '<b>⚠ Upozorenje: ekran je ugašen</b>' +
    '<div class="pwWarnBox">Gašenjem ekrana na power tipku sistem pauzira ' + what + '.<small>' + tip + '</small></div>' +
    '<div class="row">' +
    '<button onclick="sheet();gOledToggle(true,true)">🌙 Uključi OLED</button>' +
    '<button class="gray" onclick="sheet();if(typeof gUpdateCross===\'function\')gUpdateCross();if(typeof gTickHud===\'function\')gTickHud()">U redu, nastavi</button>' +
    '</div>'
  );
}
function handleAppHiddenWarn() {
  if (rec && rec.pts && rec.pts.length) {
    recLastSaveT = Date.now();
    try { dbSet('tracks', 'cur', rec); } catch (e) {}
  }
  const shouldWarn = HikeMath.shouldWarnOnBackground({
    isHidden: document.visibilityState === 'hidden',
    isRecording: !!rec,
    isRecPaused: !!(rec && rec.paused),
    isNavigating: typeof navT !== 'undefined' && !!navT
  });
  if (!shouldWarn) return;
  gBgWarnPending = true;
  gBgWarnAt = Date.now();
  playPowerWarn();
  showPowerLockWarning();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (typeof gpsWasHidden !== 'undefined') gpsWasHidden = true;
    handleAppHiddenWarn();
  } else if (document.visibilityState === 'visible') {
    gLastActAt = Date.now();
    syncWakeLock();
    if (typeof maybeRestartWatch === 'function') maybeRestartWatch('resume');
    if (gBgWarnPending) {
      gBgWarnPending = false;
      showPowerLockWarning();
      if (Date.now() - gBgWarnAt > 2500) playPowerWarn();
    }
  }
});
window.addEventListener('pageshow', () => {
  if (typeof maybeRestartWatch === 'function') maybeRestartWatch('resume');
});
let gLastActAt = Date.now();
['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, () => {
  gLastActAt = Date.now();
  if (typeof tickCtx !== 'undefined' && !tickCtx && typeof unlockTick === 'function') unlockTick();
  if (!wake) syncWakeLock();
}, { passive: true }));
setTimeout(syncWakeLock, 0);
function recTogglePause() {
  if (!rec) return;
  if (!rec.paused) {
    rec.paused = true;
    rec.pauseAt = Date.now();
  } else {
    if (rec.pauseAt) rec.pausedMs = (rec.pausedMs || 0) + (Date.now() - rec.pauseAt);
    rec.pauseAt = null;
    rec.paused = false;
  }
  dbSet('tracks', 'cur', rec);
  recUpdateStyle();
  if (typeof gTickHud === 'function') gTickHud();
}
async function recStart(cur) {
  startWatch(); unlockTick(); recClearLayers();
  rec = cur ? { pausedMs: 0, pauseAt: null, ...cur } : { pts: [], paused: false, t0: Date.now(), pausedMs: 0, pauseAt: null };
  recLastSaveT = Date.now();
  const ll = rec.pts.map(p => [p.lat, p.lng]), c = recColor();
  recCasing = L.polyline(ll, { color: c.edge, weight: 8, opacity: .88 }).addTo(map);
  recLine = L.polyline(ll, { color: c.hex, weight: 4.5, opacity: 1, dashArray: rec.paused ? '8 8' : null }).addTo(map);
  if (ll.length) recStartDot = L.circleMarker(ll[0], { radius: 7, color: '#fff', weight: 2.5, fillColor: '#22c55e', fillOpacity: 1 }).addTo(map);
  await syncWakeLock();
  if (typeof gTickHud === 'function') gTickHud();
}
function recPoint(pos) { if (!rec || rec.paused) return; const c = pos.coords; if (c.accuracy > 40) return;
  const p = { lat: c.latitude, lng: c.longitude, alt: c.altitude, t: pos.timestamp }, last = rec.pts[rec.pts.length - 1]; if (last && dist(last, p) < 5) return;
  rec.pts.push(p);
  if (recCasing) recCasing.addLatLng(p);
  if (recLine) recLine.addLatLng(p);
  if (!recStartDot) recStartDot = L.circleMarker([p.lat, p.lng], { radius: 7, color: '#fff', weight: 2.5, fillColor: '#22c55e', fillOpacity: 1 }).addTo(map);
  if (rec.pts.length % 3 === 0 || Date.now() - recLastSaveT > 15000) { recLastSaveT = Date.now(); dbSet('tracks', 'cur', rec); }
  if (typeof gTickHud === 'function') gTickHud(); }
async function recStop() {
  if (!rec) return;
  const r = rec; rec = null; recClearLayers(); dbDel('tracks', 'cur'); gOledToggle(false);
  syncWakeLock();
  if (typeof gReturnMenu !== 'undefined') gReturnMenu = null;
  sheet();
  if (r.pts.length < 2) { info.textContent = 'Premalo tačaka – ruta nije spremljena.'; if (typeof gTickHud === 'function') gTickHud(); return; }
  const defNm = 'Tura ' + new Date().toLocaleDateString() + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const t = { id: 'trk' + Date.now(), name: defNm, pts: r.pts, date: Date.now(), color: recColor().hex, durMs: HikeMath.calcRecElapsedMs(r) };
  await dbSet('tracks', t.id, t); trackCache[t.id] = t; showTrack(t);
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud(); }
function recDiscard() {
  if (!rec) return;
  rec = null; recClearLayers(); dbDel('tracks', 'cur');
  if (typeof navT === 'undefined' || !navT) gOledToggle(false);
  syncWakeLock();
  if (typeof gReturnMenu !== 'undefined') gReturnMenu = null;
  sheet(); info.textContent = 'Snimanje odbačeno.';
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
function recAskStop() {
  if (!rec) return;
  const s = stats(rec.pts), dur = fmtT(recElapsed());
  const few = rec.pts.length < 2;
  sheet('<b>Zaustaviti snimanje rute?</b><div class="kv">Dužina: <b>' + fmtD(s.d) + '</b> · Aktivno vrijeme: <b>' + dur + '</b><br><small>Tačaka: ' + rec.pts.length + (few ? ' (premalo za spremanje)' : '') + '</small></div>' +
    '<div class="row">' +
    (few ? '<button class="red" onclick="recDiscard()">Zaustavi snimanje</button>' : '<button onclick="recStop()">■ Spremi i zaustavi</button><button class="red" onclick="recDiscard()">Odbaci</button>') +
    '<button class="gray" onclick="recCancelAsk()">Nastavi snimanje</button></div>');
}
function recAskDiscard() {
  if (!rec) return;
  sheet('<b>Odbaciti snimanje?</b><div class="kv">Snimljena ruta neće biti spremljena.</div>' +
    '<div class="row"><button class="red" onclick="recDiscard()">Da, odbaci</button><button class="gray" onclick="recCancelAsk()">Ne, nastavi</button></div>');
}
function recAskStart() {
  sheet('<b>Započeti snimanje rute?</b><div class="kv">Želite li započeti snimanje nove GPS rute?<small>Savjet: ne gasi ekran na power tipku — ekran se sam zatamni (Auto-OLED 45 s) ili drži NAZAD / klikni 🌙.</small></div>' +
    '<div class="row"><button onclick="recConfirmStart()">Da, započni</button><button class="gray" onclick="recCancelAsk()">Ne, odustani</button></div>');
}
function recConfirmStart() {
  gReturnMenu = null; sheet(); recStart(); gUpdateCross(); gTickHud();
}
function recCancelAsk() {
  sheet();
  if (gReturnMenu) {
    gStack = gReturnMenu.stack; gIdx = gReturnMenu.idx; gReturnMenu = null;
    $('gMenu').classList.add('on'); gMenuRender(); gUpdateCross();
  } else { gUpdateCross(); gTickHud(); }
}
let recPendingRecover = null;
function recAskRecover(c) {
  recPendingRecover = c;
  const s = stats(c.pts);
  sheet('<b>Nađeno prekinuto snimanje</b><div class="kv">Sačuvano: <b>' + fmtD(s.d) + '</b> (' + c.pts.length + ' tačaka). Želite li nastaviti snimanje?</div>' +
    '<div class="row"><button onclick="recDoRecover(true)">Nastavi snimanje</button><button class="red" onclick="recDoRecover(false)">Odbaci</button></div>');
}
function recDoRecover(yes) {
  const c = recPendingRecover; recPendingRecover = null; sheet();
  if (yes && c) recStart(c); else dbDel('tracks', 'cur');
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
dbGet('tracks', 'cur').then(c => { if (c && c.pts && c.pts.length > 1) recAskRecover(c); });

let gOledOn = false, gOledTapT = 0, gOledOpenAt = 0, gAutoOled = true;
try { gAutoOled = localStorage.getItem('hike_autoOled') !== '0'; } catch (e) {}
function toggleAutoOled() {
  gAutoOled = !gAutoOled;
  try { localStorage.setItem('hike_autoOled', gAutoOled ? '1' : '0'); } catch (e) {}
  gLastActAt = Date.now();
}
function gOledToggle(on, manual = false) {
  const wasOn = gOledOn;
  gOledOn = on == null ? !gOledOn : !!on;
  gOledTapT = 0;
  if (gOledOn && !wasOn) gOledOpenAt = Date.now();
  const el = $('gOled'); if (el) el.classList.toggle('on', gOledOn);
  if (!gOledOn && wasOn) gLastActAt = Date.now();
  if (gOledOn && manual && typeof gBeep === 'function') gBeep(true);
  if (gOledOn && typeof gTickHud === 'function') gTickHud();
}
if ($('gOled')) {
  $('gOled').addEventListener('click', () => {
    const now = Date.now();
    if (now - gOledOpenAt < 350) return;
    if (gOledTapT && now - gOledTapT < 450) { gOledToggle(false); gBeep(true); return; }
    gOledTapT = now;
  });
}

