// ViaPeak — Search, Local Index, GPX Routes, Backup & Track Recording
/* ---------- Pretraga (najbolja relevantnost + najbliže) ---------- */
import {
  REC_COLS,
  searchState,
  refPt,
  nf,
  fj
} from './search/state.js';
import {
  tr,
  KIND
} from './search/text.js';
import {
  syncSearchClearBtn,
  closeSearch,
  gPickSearchRow
} from './search/recent-nav.js';
import {
  namesCycleRad,
  namesOpen,
  opTest,
  namesGo,
  namesClearAsk,
  namesClearYes,
  initLocalIndexAuto
} from './search/local-index.js';
import {
  gClearSearchInput,
  renderQuickSuggest
} from './search/results-ui.js';
import {
  gQuickSearch,
  runSearch,
  initSearchInputListeners
} from './search/live.js';

initLocalIndexAuto();
initSearchInputListeners();

/* ---------- Rute: prikaz, GPX uvoz/izvoz ---------- */
function showTrack(t, fit = true) { searchState.curTrack = t;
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
function exportGpx(id) { const t = searchState.trackCache[id];
  const x = '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>' + esc(t.name) + '</name><trkseg>' +
    t.pts.map(p => '<trkpt lat="' + p.lat + '" lon="' + p.lng + '">' + (p.alt != null ? '<ele>' + p.alt.toFixed(1) + '</ele>' : '') + (p.t ? '<time>' + new Date(p.t).toISOString() + '</time>' : '') + '</trkpt>').join('') + '</trkseg></trk></gpx>';
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([x], { type: 'application/gpx+xml' })); a.download = t.name.replace(/[^\w\-]+/g, '_') + '.gpx'; a.click(); }
async function tracksOpen() {
  const all = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(t => t && t.id); all.forEach(t => searchState.trackCache[t.id] = t);
  sheet('<b>SPREMLJENE RUTE (' + all.length + ')</b>' + (all.length ? all.sort((a, b) => b.date - a.date).map(t =>
    '<div class="trkRow"><div class="trkTop"><b>' + esc(t.name) + '</b><small>' + fmtD(stats(t.pts).d) + ' · ' + new Date(t.date).toLocaleDateString() + '</small></div>' +
    '<div class="trkAct"><button onclick="trkFollow(\'' + t.id + '\')">▶ Prati</button><button class="gray" onclick="trkShow(\'' + t.id + '\')">Mapa</button><button class="gray" onclick="trkRenameOpen(\'' + t.id + '\')">Naziv</button><button class="gray" onclick="exportGpx(\'' + t.id + '\')">GPX</button><button class="red" onclick="trkDelAsk(\'' + t.id + '\',true)" aria-label="Obriši rutu ' + esc(t.name) + '">Obriši</button></div></div>'
  ).join('') : '<p class="sheetEmpty">Nema spremljenih ruta. Snimi rutu ili uvezi GPX.</p>')); }
const trkShow = id => { if (typeof gReturnMenu !== 'undefined') gReturnMenu = null; sheet(); showTrack(searchState.trackCache[id]); };
const trkFollow = id => { if (typeof gReturnMenu !== 'undefined') gReturnMenu = null; sheet(); const t = searchState.trackCache[id]; if (t) navFollow(t); };
function trkRenameOpen(id) {
  const t = searchState.trackCache[id] || (searchState.curTrack && searchState.curTrack.id === id ? searchState.curTrack : null); if (!t) return;
  searchState.renTrkId = id; searchState.renKbdOn = !gTouchMode; searchState.renKr = 0; searchState.renKc = 0;
  sheet('<b>Preimenuj rutu</b><div class="row"><input id="renN" ' + (gTouchMode ? '' : 'readonly inputmode="none"') + ' placeholder="Novi naziv rute" value="' + esc(t.name) + '" style="flex:1;min-width:0;font:700 13.5px system-ui,sans-serif"></div>' +
    '<div id="gRenKbd" aria-label="Tastatura za naziv rute"></div>' +
    '<div class="row actRow"><button onclick="trkRenameSave()">Spremi</button><button class="gray" onclick="gRenKbdToggle(true)">Tastatura</button><button class="gray" onclick="tracksOpen()">Odustani</button></div>' +
    '<div class="sheetHint">▲▼◄► Slovo · OK Unesi · NAZAD Dugmad</div>');
  setTimeout(() => { if (typeof gRenKbdRender === 'function') gRenKbdRender(); }, 25);
}
async function trkRenameSave() {
  const t = searchState.trackCache[searchState.renTrkId] || (searchState.curTrack && searchState.curTrack.id === searchState.renTrkId ? searchState.curTrack : null);
  const v = ($('renN') && $('renN').value || '').trim();
  if (!t || !v) return;
  t.name = v; await dbSet('tracks', t.id, t); searchState.trackCache[t.id] = t;
  if (searchState.curTrack && searchState.curTrack.id === t.id) searchState.curTrack.name = v;
  searchState.renKbdOn = false; searchState.renTrkId = null;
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
          await dbSet('tracks', t.id, t); searchState.trackCache[t.id] = t; addedTrk++;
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
const recColor = () => REC_COLS[searchState.recColIdx] || REC_COLS[0];
const recElapsed = () => HikeMath.calcRecElapsedMs(searchState.rec);
function recClearLayers() {
  if (searchState.recCasing) { map.removeLayer(searchState.recCasing); searchState.recCasing = null; }
  if (searchState.recLine) { map.removeLayer(searchState.recLine); searchState.recLine = null; }
  if (searchState.recStartDot) { map.removeLayer(searchState.recStartDot); searchState.recStartDot = null; }
}
function recUpdateStyle() {
  const c = recColor();
  if (searchState.recCasing) searchState.recCasing.setStyle({ color: c.edge });
  if (searchState.recLine) searchState.recLine.setStyle({ color: c.hex, dashArray: searchState.rec && searchState.rec.paused ? '8 8' : null });
}
function recNextColor() {
  searchState.recColIdx = (searchState.recColIdx + 1) % REC_COLS.length;
  try { localStorage.setItem('hike_recCol', String(searchState.recColIdx)); } catch (e) {}
  recUpdateStyle();
}
async function syncWakeLock() {
  const want = HikeMath.shouldHoldWakeLock({
    keepAwake: searchState.keepAwake,
    isVisible: document.visibilityState === 'visible',
    isRecording: !!searchState.rec,
    isNavigating: typeof navT !== 'undefined' && !!navT,
    isRouting: mode === 'route' || (typeof rPts !== 'undefined' && rPts.length > 0),
    isDownloading: typeof globalThis.offIsDownloading === 'function' && globalThis.offIsDownloading()
  });
  if (!navigator.wakeLock) return;
  if (want) {
    if (searchState.wake) return;
    try {
      const s = await navigator.wakeLock.request('screen');
      searchState.wake = s;
      s.addEventListener('release', () => {
        if (searchState.wake === s) searchState.wake = null;
        if (document.visibilityState === 'visible') setTimeout(syncWakeLock, 300);
      });
    } catch (e) {}
  } else if (searchState.wake) {
    try { await searchState.wake.release(); } catch (e) {}
    searchState.wake = null;
  }
}
function toggleKeepAwake() {
  searchState.keepAwake = !searchState.keepAwake;
  try { localStorage.setItem('hike_awake', searchState.keepAwake ? '1' : '0'); } catch (e) {}
  syncWakeLock();
}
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
  const isRec = !!(searchState.rec && !searchState.rec.paused);
  const isNav = typeof navT !== 'undefined' && !!navT;
  if (!isRec && !isNav) return;
  if (searchState.oledOn) gOledToggle(false);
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
  if (searchState.rec && searchState.rec.pts && searchState.rec.pts.length) {
    searchState.recLastSaveT = Date.now();
    try { dbSet('tracks', 'cur', searchState.rec); } catch (e) {}
  }
  const shouldWarn = HikeMath.shouldWarnOnBackground({
    isHidden: document.visibilityState === 'hidden',
    isRecording: !!searchState.rec,
    isRecPaused: !!(searchState.rec && searchState.rec.paused),
    isNavigating: typeof navT !== 'undefined' && !!navT
  });
  if (!shouldWarn) return;
  searchState.bgWarnPending = true;
  searchState.bgWarnAt = Date.now();
  playPowerWarn();
  showPowerLockWarning();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (typeof gpsWasHidden !== 'undefined') gpsWasHidden = true;
    handleAppHiddenWarn();
  } else if (document.visibilityState === 'visible') {
    searchState.lastActAt = Date.now();
    syncWakeLock();
    if (typeof maybeRestartWatch === 'function') maybeRestartWatch('resume');
    if (searchState.bgWarnPending) {
      searchState.bgWarnPending = false;
      showPowerLockWarning();
      if (Date.now() - searchState.bgWarnAt > 2500) playPowerWarn();
    }
  }
});
window.addEventListener('pageshow', () => {
  if (typeof maybeRestartWatch === 'function') maybeRestartWatch('resume');
});
['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, () => {
  searchState.lastActAt = Date.now();
  if (typeof tickCtx !== 'undefined' && !tickCtx && typeof unlockTick === 'function') unlockTick();
  if (!searchState.wake) syncWakeLock();
}, { passive: true }));
setTimeout(syncWakeLock, 0);
function recTogglePause() {
  if (!searchState.rec) return;
  if (!searchState.rec.paused) {
    searchState.rec.paused = true;
    searchState.rec.pauseAt = Date.now();
  } else {
    if (searchState.rec.pauseAt) searchState.rec.pausedMs = (searchState.rec.pausedMs || 0) + (Date.now() - searchState.rec.pauseAt);
    searchState.rec.pauseAt = null;
    searchState.rec.paused = false;
  }
  dbSet('tracks', 'cur', searchState.rec);
  recUpdateStyle();
  if (typeof gTickHud === 'function') gTickHud();
}
async function recStart(cur) {
  startWatch(); unlockTick(); recClearLayers();
  searchState.rec = cur ? { pausedMs: 0, pauseAt: null, ...cur } : { pts: [], paused: false, t0: Date.now(), pausedMs: 0, pauseAt: null };
  searchState.recLastSaveT = Date.now();
  const ll = searchState.rec.pts.map(p => [p.lat, p.lng]), c = recColor();
  searchState.recCasing = L.polyline(ll, { color: c.edge, weight: 8, opacity: .88 }).addTo(map);
  searchState.recLine = L.polyline(ll, { color: c.hex, weight: 4.5, opacity: 1, dashArray: searchState.rec.paused ? '8 8' : null }).addTo(map);
  if (ll.length) searchState.recStartDot = L.circleMarker(ll[0], { radius: 7, color: '#fff', weight: 2.5, fillColor: '#22c55e', fillOpacity: 1 }).addTo(map);
  await syncWakeLock();
  if (typeof gTickHud === 'function') gTickHud();
}
function recPoint(pos) { if (!searchState.rec || searchState.rec.paused) return; const c = pos.coords; if (c.accuracy > 40) return;
  const p = { lat: c.latitude, lng: c.longitude, alt: c.altitude, t: pos.timestamp }, last = searchState.rec.pts[searchState.rec.pts.length - 1]; if (last && dist(last, p) < 5) return;
  searchState.rec.pts.push(p);
  if (searchState.recCasing) searchState.recCasing.addLatLng(p);
  if (searchState.recLine) searchState.recLine.addLatLng(p);
  if (!searchState.recStartDot) searchState.recStartDot = L.circleMarker([p.lat, p.lng], { radius: 7, color: '#fff', weight: 2.5, fillColor: '#22c55e', fillOpacity: 1 }).addTo(map);
  if (searchState.rec.pts.length % 3 === 0 || Date.now() - searchState.recLastSaveT > 15000) { searchState.recLastSaveT = Date.now(); dbSet('tracks', 'cur', searchState.rec); }
  if (typeof gTickHud === 'function') gTickHud(); }
async function recStop() {
  if (!searchState.rec) return;
  const r = searchState.rec; searchState.rec = null; recClearLayers(); dbDel('tracks', 'cur'); gOledToggle(false);
  syncWakeLock();
  if (typeof gReturnMenu !== 'undefined') gReturnMenu = null;
  sheet();
  if (r.pts.length < 2) { info.textContent = 'Premalo tačaka – ruta nije spremljena.'; if (typeof gTickHud === 'function') gTickHud(); return; }
  const defNm = 'Tura ' + new Date().toLocaleDateString() + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const t = { id: 'trk' + Date.now(), name: defNm, pts: r.pts, date: Date.now(), color: recColor().hex, durMs: HikeMath.calcRecElapsedMs(r) };
  await dbSet('tracks', t.id, t); searchState.trackCache[t.id] = t; showTrack(t);
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud(); }
function recDiscard() {
  if (!searchState.rec) return;
  searchState.rec = null; recClearLayers(); dbDel('tracks', 'cur');
  if (typeof navT === 'undefined' || !navT) gOledToggle(false);
  syncWakeLock();
  if (typeof gReturnMenu !== 'undefined') gReturnMenu = null;
  sheet(); info.textContent = 'Snimanje odbačeno.';
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
function recAskStop() {
  if (!searchState.rec) return;
  const s = stats(searchState.rec.pts), dur = fmtT(recElapsed());
  const few = searchState.rec.pts.length < 2;
  sheet('<b>Zaustaviti snimanje rute?</b><div class="kv">Dužina: <b>' + fmtD(s.d) + '</b> · Aktivno vrijeme: <b>' + dur + '</b><br><small>Tačaka: ' + searchState.rec.pts.length + (few ? ' (premalo za spremanje)' : '') + '</small></div>' +
    '<div class="row">' +
    (few ? '<button class="red" onclick="recDiscard()">Zaustavi snimanje</button>' : '<button onclick="recStop()">■ Spremi i zaustavi</button><button class="red" onclick="recDiscard()">Odbaci</button>') +
    '<button class="gray" onclick="recCancelAsk()">Nastavi snimanje</button></div>');
}
function recAskDiscard() {
  if (!searchState.rec) return;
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
function recAskRecover(c) {
  searchState.recPendingRecover = c;
  const s = stats(c.pts);
  sheet('<b>Nađeno prekinuto snimanje</b><div class="kv">Sačuvano: <b>' + fmtD(s.d) + '</b> (' + c.pts.length + ' tačaka). Želite li nastaviti snimanje?</div>' +
    '<div class="row"><button onclick="recDoRecover(true)">Nastavi snimanje</button><button class="red" onclick="recDoRecover(false)">Odbaci</button></div>');
}
function recDoRecover(yes) {
  const c = searchState.recPendingRecover; searchState.recPendingRecover = null; sheet();
  if (yes && c) recStart(c); else dbDel('tracks', 'cur');
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
dbGet('tracks', 'cur').then(c => { if (c && c.pts && c.pts.length > 1) recAskRecover(c); });

function toggleAutoOled() {
  searchState.autoOled = !searchState.autoOled;
  try { localStorage.setItem('hike_autoOled', searchState.autoOled ? '1' : '0'); } catch (e) {}
  searchState.lastActAt = Date.now();
}
function gOledToggle(on, manual = false) {
  const wasOn = searchState.oledOn;
  searchState.oledOn = on == null ? !searchState.oledOn : !!on;
  searchState.oledTapT = 0;
  if (searchState.oledOn && !wasOn) searchState.oledOpenAt = Date.now();
  const el = $('gOled'); if (el) el.classList.toggle('on', searchState.oledOn);
  if (!searchState.oledOn && wasOn) searchState.lastActAt = Date.now();
  if (searchState.oledOn && manual && typeof gBeep === 'function') gBeep(true);
  if (searchState.oledOn && typeof gTickHud === 'function') gTickHud();
}
if ($('gOled')) {
  $('gOled').addEventListener('click', () => {
    const now = Date.now();
    if (now - searchState.oledOpenAt < 350) return;
    if (searchState.oledTapT && now - searchState.oledTapT < 450) { gOledToggle(false); gBeep(true); return; }
    searchState.oledTapT = now;
  });
}

/* ---------- Public Window Contract (ESM Bridge) ---------- */
Object.defineProperty(window, 'curTrack', {
  get: () => searchState.curTrack,
  set: (v) => { searchState.curTrack = v; },
  configurable: true
});
Object.defineProperty(window, 'idxCancel', {
  get: () => searchState.idxCancel,
  set: (v) => { searchState.idxCancel = v; },
  configurable: true
});
Object.defineProperty(window, 'tPh', {
  get: () => searchState.tPh,
  set: (v) => { searchState.tPh = v; },
  configurable: true
});
Object.defineProperty(window, 'gRenKbdOn', {
  get: () => searchState.renKbdOn,
  set: (v) => { searchState.renKbdOn = v; },
  configurable: true
});
Object.defineProperty(window, 'gRenKr', {
  get: () => searchState.renKr,
  set: (v) => { searchState.renKr = v; },
  configurable: true
});
Object.defineProperty(window, 'gRenKc', {
  get: () => searchState.renKc,
  set: (v) => { searchState.renKc = v; },
  configurable: true
});
Object.defineProperty(window, 'gBgWarnPending', {
  get: () => searchState.bgWarnPending,
  set: (v) => { searchState.bgWarnPending = v; },
  configurable: true
});
Object.defineProperty(window, 'gLastPlace', {
  get: () => searchState.lastPlace,
  set: (v) => { searchState.lastPlace = v; },
  configurable: true
});
Object.defineProperty(window, 'PL', {
  get: () => searchState.PL,
  set: (v) => { searchState.PL = v; },
  configurable: true
});
Object.defineProperty(window, 'rec', {
  get: () => searchState.rec,
  set: (v) => { searchState.rec = v; },
  configurable: true
});
Object.defineProperty(window, 'gKeepAwake', {
  get: () => searchState.keepAwake,
  set: (v) => { searchState.keepAwake = v; },
  configurable: true
});
Object.defineProperty(window, 'gLastActAt', {
  get: () => searchState.lastActAt,
  set: (v) => { searchState.lastActAt = v; },
  configurable: true
});
Object.defineProperty(window, 'gOledOn', {
  get: () => searchState.oledOn,
  set: (v) => { searchState.oledOn = v; },
  configurable: true
});
Object.defineProperty(window, 'gAutoOled', {
  get: () => searchState.autoOled,
  set: (v) => { searchState.autoOled = v; },
  configurable: true
});

window.trackCache = searchState.trackCache;
window.KIND = KIND;

window.tr = tr;
window.fj = fj;
window.nf = nf;
window.refPt = refPt;
window.syncSearchClearBtn = syncSearchClearBtn;
window.gClearSearchInput = gClearSearchInput;
window.closeSearch = closeSearch;
window.gPickSearchRow = gPickSearchRow;
window.renderQuickSuggest = renderQuickSuggest;
window.gQuickSearch = gQuickSearch;
window.runSearch = runSearch;
window.namesCycleRad = namesCycleRad;
window.namesOpen = namesOpen;
window.opTest = opTest;
window.namesGo = namesGo;
window.namesClearAsk = namesClearAsk;
window.namesClearYes = namesClearYes;
window.tracksOpen = tracksOpen;
window.trkShow = trkShow;
window.trkFollow = trkFollow;
window.trkRenameOpen = trkRenameOpen;
window.trkRenameSave = trkRenameSave;
window.exportGpx = exportGpx;
window.backupOpen = backupOpen;
window.backupExport = backupExport;
window.recColor = recColor;
window.recElapsed = recElapsed;
window.recNextColor = recNextColor;
window.recTogglePause = recTogglePause;
window.recPoint = recPoint;
window.recStop = recStop;
window.recDiscard = recDiscard;
window.recAskStop = recAskStop;
window.recAskDiscard = recAskDiscard;
window.recAskStart = recAskStart;
window.recConfirmStart = recConfirmStart;
window.recCancelAsk = recCancelAsk;
window.recDoRecover = recDoRecover;
window.syncWakeLock = syncWakeLock;
window.toggleKeepAwake = toggleKeepAwake;
window.toggleAutoOled = toggleAutoOled;
window.gOledToggle = gOledToggle;


