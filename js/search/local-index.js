// ViaPeak — Offline Local Place Index & Overpass Cell Indexing (Nivo 1)
import {
  NAME_RADS,
  searchState,
  parseSearchCoord,
  refPt,
  nf
} from './state.js';
import {
  tr,
  norm,
  kindLabel
} from './text.js';
import { t } from '../core/i18n.js';

export const OPS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];
export const CS = 0.5;
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const ckey = (a, o) => Math.floor(a / CS) + ':' + Math.floor(o / CS);
export const PT = [
  ['tourism', /^(alpine_hut|wilderness_hut|viewpoint|camp_site)$/],
  ['natural', /^(peak|saddle|spring|cave_entrance|volcano|mountain_range|massif|water)$/],
  ['amenity', /^shelter$/],
  ['place', /^(city|town|village|hamlet|locality)$/],
  ['waterway', /^waterfall$/]
];

const eq = (k, vs) => vs.map(v => 'nwr["' + k + '"="' + v + '"]["name"];').join('');
export const Q_HIKE = eq('natural', ['peak', 'saddle', 'spring', 'cave_entrance', 'volcano', 'mountain_range', 'massif'])
  + eq('tourism', ['alpine_hut', 'wilderness_hut', 'viewpoint', 'camp_site'])
  + eq('amenity', ['shelter'])
  + eq('waterway', ['waterfall'])
  + ['lake', 'reservoir'].map(v => 'nwr["natural"="water"]["water"="' + v + '"]["name"];').join('');
export const Q_PLACE = eq('place', ['city', 'town', 'village', 'hamlet', 'locality']);

export async function loadPlaces() {
  if (searchState.PL) return searchState.PL;
  const arr = await idb('places', 'readonly', o => o.getAll()).catch(() => []);
  searchState.PL = (arr || []).map(p => (p.w = p.nn.split(' '), p));
  searchState.PSEEN = new Set(searchState.PL.map(p => p.id));
  searchState.CELLS = new Set((await dbGet('meta', 'cells3')) || []);
  return searchState.PL;
}

export async function opost(q) {
  let err = '', net = true;
  for (const u of OPS) {
    const c = new AbortController(), tmr = setTimeout(() => c.abort(), 45000);
    try {
      const r = await fetch(u, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(q),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: c.signal
      });
      if (!r.ok) { err = 'HTTP ' + r.status; net = false; continue; }
      const j = await r.json();
      if (j.remark && /error|timed out|out of memory/i.test(j.remark)) {
        err = String(j.remark).slice(0, 70);
        net = false;
        continue;
      }
      if (Array.isArray(j.elements)) return j;
      err = t('idx.errBadResp');
      net = false;
    } catch (e) {
      if (e.name === 'AbortError') { err = t('idx.errTimeout'); net = false; }
      else err = err || t('idx.errNet');
    } finally {
      clearTimeout(tmr);
    }
  }
  searchState.idxErr = err;
  const e = new Error(err);
  e.net = net;
  throw e;
}

export async function getBox(body, s, w, n, e, depth = 0) { // ako upit zakaže, polje se dijeli na 4 manja
  try {
    return (await opost('[out:json][timeout:40][bbox:' + [s, w, n, e].join(',') + '];(' + body + ');out center qt;')).elements;
  } catch (err) {
    if (err.net || depth >= 2) throw err;
    const m = (s + n) / 2, o = (w + e) / 2;
    let r = [];
    for (const [a, b, c, d] of [[s, w, m, o], [s, o, m, e], [m, w, n, o], [m, o, n, e]]) {
      await sleep(600);
      r = r.concat(await getBox(body, a, b, c, d, depth + 1));
    }
    return r;
  }
}

export async function indexCell(i, j) {
  const s = i * CS, w = j * CS;
  const els = (await getBox(Q_HIKE, s, w, s + CS, w + CS)).concat(await getBox(Q_PLACE, s, w, s + CS, w + CS));
  const add = [], loc = new Set();
  for (const el of els) {
    const t = el.tags || {}, id = el.type[0] + el.id;
    if (searchState.PSEEN.has(id) || loc.has(id) || !t.name) continue;
    const hit = PT.find(([k, re]) => t[k] && re.test(t[k])), p = el.center || el;
    if (!hit || p.lat == null) continue;
    loc.add(id);
    const ev = parseFloat(t.ele);
    add.push({
      id,
      n: tr(t.name),
      nn: norm(t.name + ' ' + (t.alt_name || '') + ' ' + (t['name:bs'] || '') + ' ' + (t.old_name || '')),
      t: hit[0],
      k: t[hit[0]],
      e: isNaN(ev) ? null : Math.round(ev),
      a: p.lat,
      o: p.lon
    });
  }
  if (add.length) await idb('places', 'readwrite', o => { add.forEach(p => o.put(p, p.id)); });
  add.forEach(p => { p.w = p.nn.split(' '); searchState.PSEEN.add(p.id); searchState.PL.push(p); });
  searchState.CELLS.add(i + ':' + j);
  await dbSet('meta', 'cells3', [...searchState.CELLS]);
  return add.length;
}

export async function indexBounds(b, prog) {
  await loadPlaces();
  if (searchState.idxBusy) return null;
  searchState.idxBusy = true;
  searchState.idxCancel = false;
  searchState.idxErr = '';
  const c = b.getCenter();
  let cells = [];
  for (let i = Math.floor(b.getSouth() / CS); i <= Math.floor(b.getNorth() / CS); i++) {
    for (let j = Math.floor(b.getWest() / CS); j <= Math.floor(b.getEast() / CS); j++) {
      if (!searchState.CELLS.has(i + ':' + j)) cells.push([i, j]);
    }
  }
  const dd = x => Math.hypot(x[0] * CS + CS / 2 - c.lat, (x[1] * CS + CS / 2 - c.lng) * .72);
  cells = cells.sort((x, y) => dd(x) - dd(y)).slice(0, 130);
  searchState.idxSt = { d: 0, t: cells.length, f: 0, run: true };
  let consec = 0;
  for (const [i, j] of cells) {
    if (searchState.idxCancel) break;
    let bad = 0;
    try {
      await indexCell(i, j);
      consec = 0;
      searchState.idxErr = '';
    } catch (e) {
      searchState.idxSt.f++;
      bad = 1;
      consec++;
      searchState.idxErr = e.message || searchState.idxErr;
    }
    searchState.idxSt.d++;
    if (prog) prog(searchState.idxSt.d, searchState.idxSt.t, searchState.idxSt.f);
    if (consec >= 3) {
      searchState.idxErr = t('idx.errConsec', { err: searchState.idxErr });
      break;
    }
    await sleep(bad ? 4000 : 700);
  }
  searchState.idxSt.run = false;
  searchState.idxBusy = false;
  return { total: cells.length, fail: searchState.idxSt.f };
}

export const idxText = () => searchState.idxSt.run
  ? t('idx.runStatus', { d: searchState.idxSt.d, t: searchState.idxSt.t, fail: searchState.idxSt.f ? t('idx.failPart', { n: searchState.idxSt.f }) : '', err: searchState.idxErr ? t('idx.errPart', { err: searchState.idxErr }) : '' })
  : searchState.idxSt.t
    ? t('idx.lastStatus', { ok: searchState.idxSt.d - searchState.idxSt.f, t: searchState.idxSt.t, fail: searchState.idxSt.f ? t('idx.failPart', { n: searchState.idxSt.f }) : '', err: searchState.idxErr ? ' (' + searchState.idxErr + ')' : '' })
    : !me ? t('idx.waitGps') : !navigator.onLine ? t('idx.offline') : t('idx.notStarted');

export const boundsAround = (c, R) => globalThis.L.latLngBounds(
  [c.lat - R / 111320, c.lng - R / (111320 * Math.cos(rad(c.lat)))],
  [c.lat + R / 111320, c.lng + R / (111320 * Math.cos(rad(c.lat)))]
);

export function localSearch(toks, cats, ref) {
  if (!searchState.PL || !searchState.PL.length || (!toks.length && !cats.length)) return [];
  const cf = cats.map(([k, v]) => [k, new RegExp('^(' + v + ')$')]), out = [];
  for (const p of searchState.PL) {
    if (cf.length && !cf.some(([k, re]) => p.t === k && re.test(p.k))) continue;
    let sc = 0;
    for (const t of toks) {
      if (p.w.includes(t)) sc += 3;
      else if (p.w.some(w => w.startsWith(t))) sc += 2;
      else if (p.nn.includes(t)) sc += 1;
      else if (t.length >= 5 && p.w.some(w => Math.abs(w.length - t.length) <= 1 && globalThis.HikeMath.isEditDistanceOne(t, w))) sc += 1.5;
    }
    if (toks.length && !sc) continue;
    const pc = parseSearchCoord({ lat: p.a, lon: p.o });
    if (!pc) continue;
    out.push({
      name: p.n,
      sub: (kindLabel(p.k) || p.k) + (p.e ? ' · ' + p.e + ' m' : ''),
      kind: p.k,
      ll: globalThis.L.latLng(pc.lat, pc.lng),
      lsc: sc,
      d: dist(ref, { lat: pc.lat, lng: pc.lng })
    });
  }
  return out.sort((a, b) => b.lsc - a.lsc || a.d - b.d).slice(0, 60);
}

export function namesCycleRad() {
  searchState.nameRadIdx = (searchState.nameRadIdx + 1) % NAME_RADS.length;
  const el = $('nRadVal');
  if (el) el.textContent = NAME_RADS[searchState.nameRadIdx] + ' km ↻';
}

export async function namesOpen() {
  await loadPlaces();
  const ref = refPt();
  const refLbl = ref === me ? t('srch.refMyLoc') : t('srch.refMapCenter');
  sheet('<b>' + esc(t('idx.title')) + '</b><p style="margin:6px 0">' + t('idx.summary', { n: nf(searchState.PL.length), cells: searchState.CELLS.size }) + '</p><div id="nS"><small>' + esc(idxText()) + '</small></div>' +
    '<div class="optList"><button class="optBtn" onclick="namesCycleRad()"><span>' + esc(t('idx.radiusLbl', { ref: refLbl })) + '</span><b id="nRadVal">' + NAME_RADS[searchState.nameRadIdx] + ' km ↻</b></button></div>' +
    '<div class="row"><button onclick="namesGo()">' + esc(t('idx.btnSave')) + '</button><button class="gray" onclick="idxCancel=true">' + esc(t('idx.btnStop')) + '</button><button class="red" onclick="namesClearAsk()">' + esc(t('idx.btnClear')) + '</button><button class="gray" onclick="opTest()">' + esc(t('idx.btnTest')) + '</button></div><div id="nP"></div>');
  const iv = setInterval(() => {
    const e = $('nS');
    if (!e) return clearInterval(iv);
    e.innerHTML = '<small>' + esc(idxText()) + '</small>';
    $('nC').textContent = nf(searchState.PL.length);
  }, 1000);
}

export async function opTest() {
  const rows = [], q = '[out:json][timeout:10];node(43.85,18.35,43.86,18.37)["place"];out 1;';
  if ($('nP')) $('nP').textContent = t('idx.testing');
  for (const u of OPS) {
    const c = new AbortController(), tmr = setTimeout(() => c.abort(), 12000), t0 = performance.now(), h = new URL(u).host;
    try {
      const r = await fetch(u, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(q),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: c.signal
      });
      rows.push(h + ': ' + (r.ok ? t('idx.srvOk') : '⚠️ HTTP ' + r.status) + ' · ' + Math.round(performance.now() - t0) + ' ms');
    } catch (err) {
      rows.push(h + ': ❌ ' + (err.name === 'AbortError' ? t('idx.srvTimeout') : t('idx.srvBlocked')));
    } finally {
      clearTimeout(tmr);
    }
  }
  if ($('nP')) $('nP').innerHTML = rows.join('<br>');
}

export async function namesGo() {
  const ref = refPt(), p = $('nP');
  if (searchState.idxBusy) { p.textContent = t('idx.busyBg'); return; }
  const r = await indexBounds(boundsAround(ref, NAME_RADS[searchState.nameRadIdx] * 1000), (d, tot, f) => {
    const e = $('nP');
    if (e) e.textContent = t('idx.progCell', { d, t: tot, fail: f ? t('idx.progFail', { n: f }) : '', n: nf(searchState.PL.length) });
  });
  const e = $('nP');
  if (e && r) e.innerHTML = searchState.idxCancel ? esc(t('idx.stopped')) : r.total ? t('idx.done', { n: nf(searchState.PL.length), fail: r.fail ? t('idx.doneFail', { n: r.fail }) : '' }) : esc(t('idx.alreadySaved'));
}

export function namesClearAsk() {
  sheet('<b>' + esc(t('idx.clearTitle')) + '</b><div class="kv">' + esc(t('idx.clearDesc', { n: nf(searchState.PL ? searchState.PL.length : 0) })) + '</div>' +
    '<div class="row"><button class="red" onclick="namesClearYes()">' + esc(t('idx.clearYes')) + '</button><button class="gray" onclick="namesOpen()">' + esc(t('idx.clearNo')) + '</button></div>');
}

export async function namesClearYes() {
  await idb('places', 'readwrite', o => o.clear());
  await dbSet('meta', 'cells3', []);
  searchState.PL = [];
  searchState.PSEEN = new Set();
  searchState.CELLS = new Set();
  await namesOpen();
  const e = $('nP');
  if (e) e.textContent = t('idx.clearDone');
}

export async function autoIndex(n = 0) {
  const r = await indexBounds(boundsAround(me, 60000));
  if (r && r.fail && n < 3) setTimeout(() => autoIndex(n + 1), 60000);
}

let localIndexAutoStarted = false;
export function initLocalIndexAuto() {
  if (localIndexAutoStarted) return;
  localIndexAutoStarted = true;
  loadPlaces().then(() => {
    const iv = setInterval(() => {
      if (me && navigator.onLine) {
        clearInterval(iv);
        autoIndex();
      }
    }, 4000);
  });
}
