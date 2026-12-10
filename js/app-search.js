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
import {
  showTrack,
  exportGpx,
  tracksOpen,
  trkShow,
  trkFollow,
  trkRenameOpen,
  trkRenameSave,
  backupOpen,
  backupExport,
  initTrackInputListeners
} from './search/tracks.js';
import {
  syncWakeLock,
  toggleKeepAwake,
  toggleAutoOled,
  gOledToggle,
  initPowerLifecycle
} from './search/power.js';

initLocalIndexAuto();
initSearchInputListeners();
initTrackInputListeners();
initPowerLifecycle();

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


