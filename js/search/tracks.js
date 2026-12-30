// ViaPeak — Tracks, GPX Import/Export, Rename & JSON Backup/Restore (Nivo 1)
import { searchState } from './state.js';
import { t, getAppLocaleTag } from '../core/i18n.js';
import { notifyLocalMarkerChange } from '../core/sync.js';

let trackInputListenersBound = false;

export function showTrack(track, fit = true) {
  searchState.curTrack = track;
  if (!track.pts.length) return;
  const ll = track.pts.map(p => [p.lat, p.lng]);
  globalThis.L.polyline(ll, { color: '#141618', weight: 7, opacity: .75 }).addTo(trk);
  const l = globalThis.L.polyline(ll, { color: track.color || '#ff2e93', weight: 4.5, opacity: .98 }).addTo(trk);
  dot(ll[0], '#2e7d32', trk);
  dot(ll[ll.length - 1], '#d93025', trk);
  (track.wpts || []).forEach(w => dot([w.lat, w.lng], '#1a73e8', trk).bindTooltip('<span class="cr">' + esc(w.name) + '</span>', { direction: 'center', className: 'lbl' }));
  const s = stats(track.pts), a = track.pts[0], b = track.pts[track.pts.length - 1];
  info.innerHTML = '<b class="big">' + esc(track.name) + '</b><br>' + esc(t('trk.len')) + ' <b>' + fmtD(s.d) + '</b>' + (s.ms ? esc(t('trk.time', { t: fmtT(s.ms) })) : '') +
    (s.el.length ? '<br>' + esc(t('trk.climb', { up: Math.round(s.up), dn: Math.round(s.dn) })) + '<br>' + esc(t('trk.minMax', { min: Math.round(Math.min(...s.el)), max: Math.round(Math.max(...s.el)) })) : '') +
    '<br>' + esc(t('trk.startEnd', { brg: brg(bearing(a, b)), dist: fmtD(dist(a, b)) })) + (track.pts.length > 1 ? '<br><button onclick="navFollow(curTrack)">' + esc(t('trk.followBtn')) + '</button>' : '');
  if (s.el.length > 1) drawProfile(s.el, s.d); else prof.style.display = 'none';
  if (fit) map.fitBounds(l.getBounds(), { padding: [30, 30] });
}

export function parseGpx(txt, name) {
  const x = new DOMParser().parseFromString(txt, 'application/xml'), q = (n, s) => n.querySelector(s),
    pt = n => ({ lat: +n.getAttribute('lat'), lng: +n.getAttribute('lon'), alt: q(n, 'ele') ? +q(n, 'ele').textContent : null, t: q(n, 'time') ? Date.parse(q(n, 'time').textContent) : null });
  let pts = [...x.querySelectorAll('trkpt')].map(pt);
  if (!pts.length) pts = [...x.querySelectorAll('rtept')].map(pt);
  const wpts = [...x.querySelectorAll('wpt')].map(n => ({ ...pt(n), name: q(n, 'name') ? q(n, 'name').textContent : '' }));
  const nm = q(x, 'trk > name') || q(x, 'rte > name') || q(x, 'metadata > name');
  return { name: nm ? nm.textContent : name, pts, wpts, date: Date.now() };
}

export function exportGpx(id) {
  const t = searchState.trackCache[id];
  const x = '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>' + esc(t.name) + '</name><trkseg>' +
    t.pts.map(p => '<trkpt lat="' + p.lat + '" lon="' + p.lng + '">' + (p.alt != null ? '<ele>' + p.alt.toFixed(1) + '</ele>' : '') + (p.t ? '<time>' + new Date(p.t).toISOString() + '</time>' : '') + '</trkpt>').join('') + '</trkseg></trk></gpx>';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([x], { type: 'application/gpx+xml' }));
  a.download = t.name.replace(/[^\w\-]+/g, '_') + '.gpx';
  a.click();
}

export async function tracksOpen() {
  const all = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(tr => tr && tr.id);
  all.forEach(tr => searchState.trackCache[tr.id] = tr);
  const loc = getAppLocaleTag();
  sheet('<b>' + esc(t('trk.listTitle', { n: all.length })) + '</b>' + (all.length ? all.sort((a, b) => b.date - a.date).map(tr =>
    '<div class="trkRow"><div class="trkTop"><b>' + esc(tr.name) + '</b><small>' + fmtD(stats(tr.pts).d) + ' · ' + new Date(tr.date).toLocaleDateString(loc) + '</small></div>' +
    '<div class="trkAct"><button onclick="trkFollow(\'' + tr.id + '\')">' + esc(t('trk.btnFollow')) + '</button><button class="gray" onclick="trkShow(\'' + tr.id + '\')">' + esc(t('trk.btnMap')) + '</button><button class="gray" onclick="trkRenameOpen(\'' + tr.id + '\')">' + esc(t('trk.btnRename')) + '</button><button class="gray" onclick="exportGpx(\'' + tr.id + '\')">GPX</button><button class="red" onclick="trkDelAsk(\'' + tr.id + '\',true)" aria-label="' + esc(t('trk.delAria', { name: tr.name })) + '">' + esc(t('trk.btnDelete')) + '</button></div></div>'
  ).join('') : '<p class="sheetEmpty">' + esc(t('trk.empty')) + '</p>'));
}

export const trkShow = id => {
  if (typeof gReturnMenu !== 'undefined') gReturnMenu = null;
  sheet();
  showTrack(searchState.trackCache[id]);
};

export const trkFollow = id => {
  if (typeof gReturnMenu !== 'undefined') gReturnMenu = null;
  sheet();
  const t = searchState.trackCache[id];
  if (t) navFollow(t);
};

export function trkRenameOpen(id) {
  const tr = searchState.trackCache[id] || (searchState.curTrack && searchState.curTrack.id === id ? searchState.curTrack : null);
  if (!tr) return;
  searchState.renTrkId = id;
  searchState.renKbdOn = !gTouchMode;
  searchState.renKr = 0;
  searchState.renKc = 0;
  sheet('<b>' + esc(t('trk.renameTitle')) + '</b><div class="row"><input id="renN" ' + (gTouchMode ? '' : 'readonly inputmode="none"') + ' placeholder="' + esc(t('trk.renamePh')) + '" value="' + esc(tr.name) + '" style="flex:1;min-width:0;font:700 13.5px system-ui,sans-serif"></div>' +
    '<div id="gRenKbd" aria-label="' + esc(t('trk.renameKbdAria')) + '"></div>' +
    '<div class="row actRow"><button onclick="trkRenameSave()">' + esc(t('trk.btnSave')) + '</button><button class="gray" onclick="gRenKbdToggle(true)">' + esc(t('trk.btnKbd')) + '</button><button class="gray" onclick="tracksOpen()">' + esc(t('trk.btnCancel')) + '</button></div>' +
    '<div class="sheetHint">' + esc(t('trk.renameHint')) + '</div>');
  setTimeout(() => { if (typeof gRenKbdRender === 'function') gRenKbdRender(); }, 25);
}

export async function trkRenameSave() {
  const tr = searchState.trackCache[searchState.renTrkId] || (searchState.curTrack && searchState.curTrack.id === searchState.renTrkId ? searchState.curTrack : null);
  const v = ($('renN') && $('renN').value || '').trim();
  if (!tr || !v) return;
  tr.name = v;
  tr.updatedAt = Date.now();
  await dbSet('tracks', tr.id, tr);
  searchState.trackCache[tr.id] = tr;
  if (searchState.curTrack && searchState.curTrack.id === tr.id) searchState.curTrack.name = v;
  searchState.renKbdOn = false;
  searchState.renTrkId = null;
  tracksOpen();
}

export async function backupOpen() {
  const trks = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(tr => tr && tr.id);
  sheet('<b>' + esc(t('trk.backupTitle')) + '</b><div class="kv">' + t('trk.backupCounts', { mk: MK.length, trks: trks.length }) + '</div>' +
    '<div class="row actRow"><button onclick="backupExport()">' + esc(t('trk.btnExport')) + '</button><button class="gray" onclick="$(\'bkIn\').click()">' + esc(t('trk.btnImport')) + '</button></div><div id="bkMsg"></div>');
}

export async function backupExport() {
  const trks = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(tr => tr && tr.id);
  const payload = { app: 'ViaPeak', version: 1, exportedAt: new Date().toISOString(), marks: MK, tracks: trks };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  a.download = 'viapeak-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  if ($('bkMsg')) $('bkMsg').innerHTML = '<span class="okc">' + esc(t('trk.backupExported', { mk: MK.length, trks: trks.length })) + '</span>';
}

export function initTrackInputListeners() {
  if (trackInputListenersBound) return;
  trackInputListenersBound = true;
  const gpxIn = $('gpxIn');
  if (gpxIn) {
    gpxIn.onchange = async e => {
      for (const f of e.target.files) {
        try {
          const tr = parseGpx(await f.text(), f.name.replace(/\.\w+$/, ''));
          if (!tr.pts.length && !tr.wpts.length) { info.textContent = t('trk.gpxEmpty', { name: f.name }); continue; }
          const now = Date.now();
          tr.id = 'trk' + now + Math.random().toString(36).slice(2, 5);
          tr.syncType = 'track';
          tr.updatedAt = now;
          await dbSet('tracks', tr.id, tr);
          showTrack(tr);
        } catch (err) {
          info.textContent = t('trk.gpxErr');
        }
      }
      e.target.value = '';
    };
  }
  const bkIn = $('bkIn');
  if (bkIn) {
    bkIn.onchange = async e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        let addedMk = 0, addedTrk = 0;
        if (Array.isArray(data.marks)) {
          const seen = new Set(MK.map(m => m.id));
          for (const raw of data.marks) {
            const m = (typeof HikeMath !== 'undefined' && typeof HikeMath.normalizeMarker === 'function')
              ? HikeMath.normalizeMarker(raw, { nowMs: Date.now() })
              : raw;
            if (m && m.id && typeof m.lat === 'number' && typeof m.lng === 'number' && !seen.has(m.id)) {
              MK.push(m);
              seen.add(m.id);
              notifyLocalMarkerChange('upsert', m);
              addedMk++;
            }
          }
          if (addedMk) { await saveMarks(); drawMarks(); }
        }
        if (Array.isArray(data.tracks)) {
          for (const tr of data.tracks) {
            if (tr && tr.id && Array.isArray(tr.pts)) {
              await dbSet('tracks', tr.id, tr);
              searchState.trackCache[tr.id] = tr;
              addedTrk++;
            }
          }
        }
        if ($('bkMsg')) $('bkMsg').innerHTML = '<span class="okc">' + esc(t('trk.backupImported', { mk: addedMk, trks: addedTrk })) + '</span>';
        else info.textContent = t('trk.backupImportedInfo', { mk: addedMk, trks: addedTrk });
      } catch (err) {
        if ($('bkMsg')) $('bkMsg').innerHTML = '<span class="warn">' + esc(t('trk.backupInvalid')) + '</span>';
      }
    };
  }
}
