// ViaPeak — GPS Track Recording, Pause/Resume, Color & Crash Recovery (Nivo 2)
import { REC_COLS, searchState } from './state.js';
import { showTrack } from './tracks.js';
import { syncWakeLock, gOledToggle } from './power.js';
import { t, getAppLocaleTag } from '../core/i18n.js';

let recordingRecoveryStarted = false;

export const recColor = () => {
  const idx = (searchState.recColIdx >= 0 && searchState.recColIdx < REC_COLS.length) ? searchState.recColIdx : 0;
  const base = REC_COLS[idx] || REC_COLS[0];
  return { ...base, name: t('rec.col' + idx) };
};

export const recElapsed = () => globalThis.HikeMath.calcRecElapsedMs(searchState.rec);

export function recClearLayers() {
  if (searchState.recCasing) { map.removeLayer(searchState.recCasing); searchState.recCasing = null; }
  if (searchState.recLine) { map.removeLayer(searchState.recLine); searchState.recLine = null; }
  if (searchState.recStartDot) { map.removeLayer(searchState.recStartDot); searchState.recStartDot = null; }
}

export function recUpdateStyle() {
  const c = recColor();
  if (searchState.recCasing) searchState.recCasing.setStyle({ color: c.edge });
  if (searchState.recLine) searchState.recLine.setStyle({ color: c.hex, dashArray: searchState.rec && searchState.rec.paused ? '8 8' : null });
}

export function recNextColor() {
  searchState.recColIdx = (searchState.recColIdx + 1) % REC_COLS.length;
  try { localStorage.setItem('hike_recCol', String(searchState.recColIdx)); } catch (e) {}
  recUpdateStyle();
}

export function recTogglePause() {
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

export async function recStart(cur) {
  startWatch();
  unlockTick();
  recClearLayers();
  searchState.rec = cur ? { pausedMs: 0, pauseAt: null, ...cur } : { pts: [], paused: false, t0: Date.now(), pausedMs: 0, pauseAt: null };
  searchState.recLastSaveT = Date.now();
  const ll = searchState.rec.pts.map(p => [p.lat, p.lng]), c = recColor();
  searchState.recCasing = globalThis.L.polyline(ll, { color: c.edge, weight: 8, opacity: .88 }).addTo(map);
  searchState.recLine = globalThis.L.polyline(ll, { color: c.hex, weight: 4.5, opacity: 1, dashArray: searchState.rec.paused ? '8 8' : null }).addTo(map);
  if (ll.length) searchState.recStartDot = globalThis.L.circleMarker(ll[0], { radius: 7, color: '#fff', weight: 2.5, fillColor: '#22c55e', fillOpacity: 1 }).addTo(map);
  await syncWakeLock();
  if (typeof gTickHud === 'function') gTickHud();
}

export function recPoint(pos) {
  if (!searchState.rec || searchState.rec.paused) return;
  const c = pos.coords;
  if (c.accuracy > 40) return;
  const p = { lat: c.latitude, lng: c.longitude, alt: c.altitude, t: pos.timestamp };
  const last = searchState.rec.pts[searchState.rec.pts.length - 1];
  if (last && dist(last, p) < 5) return;
  searchState.rec.pts.push(p);
  if (searchState.recCasing) searchState.recCasing.addLatLng(p);
  if (searchState.recLine) searchState.recLine.addLatLng(p);
  if (!searchState.recStartDot) searchState.recStartDot = globalThis.L.circleMarker([p.lat, p.lng], { radius: 7, color: '#fff', weight: 2.5, fillColor: '#22c55e', fillOpacity: 1 }).addTo(map);
  if (searchState.rec.pts.length % 3 === 0 || Date.now() - searchState.recLastSaveT > 15000) {
    searchState.recLastSaveT = Date.now();
    dbSet('tracks', 'cur', searchState.rec);
  }
  if (typeof gTickHud === 'function') gTickHud();
}

export async function recStop() {
  if (!searchState.rec) return;
  const r = searchState.rec;
  searchState.rec = null;
  recClearLayers();
  dbDel('tracks', 'cur');
  gOledToggle(false);
  syncWakeLock();
  if (typeof gReturnMenu !== 'undefined') gReturnMenu = null;
  sheet();
  if (r.pts.length < 2) {
    info.textContent = t('rec.tooFew');
    if (typeof gTickHud === 'function') gTickHud();
    return;
  }
  const now = new Date(), loc = getAppLocaleTag();
  const defNm = t('rec.defaultName', {
    date: now.toLocaleDateString(loc),
    time: now.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', hour12: false })
  });
  const tr = { id: 'trk' + Date.now(), name: defNm, pts: r.pts, date: Date.now(), color: recColor().hex, durMs: globalThis.HikeMath.calcRecElapsedMs(r) };
  await dbSet('tracks', tr.id, tr);
  searchState.trackCache[tr.id] = tr;
  showTrack(tr);
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function recDiscard() {
  if (!searchState.rec) return;
  searchState.rec = null;
  recClearLayers();
  dbDel('tracks', 'cur');
  if (typeof navT === 'undefined' || !navT) gOledToggle(false);
  syncWakeLock();
  if (typeof gReturnMenu !== 'undefined') gReturnMenu = null;
  sheet();
  info.textContent = t('rec.discarded');
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function recAskStop() {
  if (!searchState.rec) return;
  const s = stats(searchState.rec.pts), dur = fmtT(recElapsed());
  const few = searchState.rec.pts.length < 2;
  sheet('<b>' + esc(t('rec.askStopTitle')) + '</b><div class="kv">' +
    t('rec.askStopStats', { dist: fmtD(s.d), dur, pts: searchState.rec.pts.length, few: few ? esc(t('rec.fewNote')) : '' }) + '</div>' +
    '<div class="row">' +
    (few
      ? '<button class="red" onclick="recDiscard()">' + esc(t('rec.btnStopOnly')) + '</button>'
      : '<button onclick="recStop()">' + esc(t('rec.btnSaveStop')) + '</button><button class="red" onclick="recDiscard()">' + esc(t('rec.btnDiscard')) + '</button>') +
    '<button class="gray" onclick="recCancelAsk()">' + esc(t('rec.btnContinue')) + '</button></div>');
}

export function recAskDiscard() {
  if (!searchState.rec) return;
  sheet('<b>' + esc(t('rec.askDiscardTitle')) + '</b><div class="kv">' + esc(t('rec.askDiscardDesc')) + '</div>' +
    '<div class="row"><button class="red" onclick="recDiscard()">' + esc(t('rec.btnYesDiscard')) + '</button><button class="gray" onclick="recCancelAsk()">' + esc(t('rec.btnNoContinue')) + '</button></div>');
}

export function recAskStart() {
  sheet('<b>' + esc(t('rec.askStartTitle')) + '</b><div class="kv">' + t('rec.askStartDesc') + '</div>' +
    '<div class="row"><button onclick="recConfirmStart()">' + esc(t('rec.btnYesStart')) + '</button><button class="gray" onclick="recCancelAsk()">' + esc(t('rec.btnNoCancel')) + '</button></div>');
}

export function recConfirmStart() {
  gReturnMenu = null;
  sheet();
  recStart();
  gUpdateCross();
  gTickHud();
}

export function recCancelAsk() {
  sheet();
  if (gReturnMenu) {
    gStack = gReturnMenu.stack;
    gIdx = gReturnMenu.idx;
    gReturnMenu = null;
    $('gMenu').classList.add('on');
    gMenuRender();
    gUpdateCross();
  } else {
    gUpdateCross();
    gTickHud();
  }
}

export function recAskRecover(c) {
  searchState.recPendingRecover = c;
  const s = stats(c.pts);
  sheet('<b>' + esc(t('rec.recoverTitle')) + '</b><div class="kv">' + t('rec.recoverDesc', { dist: fmtD(s.d), pts: c.pts.length }) + '</div>' +
    '<div class="row"><button onclick="recDoRecover(true)">' + esc(t('rec.btnContinue')) + '</button><button class="red" onclick="recDoRecover(false)">' + esc(t('rec.btnDiscard')) + '</button></div>');
}

export function recDoRecover(yes) {
  const c = searchState.recPendingRecover;
  searchState.recPendingRecover = null;
  sheet();
  if (yes && c) recStart(c);
  else dbDel('tracks', 'cur');
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function initRecordingRecovery() {
  if (recordingRecoveryStarted) return;
  recordingRecoveryStarted = true;
  dbGet('tracks', 'cur').then(c => { if (c && c.pts && c.pts.length > 1) recAskRecover(c); });
}
