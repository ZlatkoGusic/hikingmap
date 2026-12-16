// ViaPeak — Tracks, GPX Import/Export, Rename & JSON Backup/Restore (Nivo 1)
import { searchState } from './state.js';

let trackInputListenersBound = false;

export function showTrack(t, fit = true) {
  searchState.curTrack = t;
  if (!t.pts.length) return;
  const ll = t.pts.map(p => [p.lat, p.lng]);
  globalThis.L.polyline(ll, { color: '#141618', weight: 7, opacity: .75 }).addTo(trk);
  const l = globalThis.L.polyline(ll, { color: t.color || '#ff2e93', weight: 4.5, opacity: .98 }).addTo(trk);
  dot(ll[0], '#2e7d32', trk);
  dot(ll[ll.length - 1], '#d93025', trk);
  (t.wpts || []).forEach(w => dot([w.lat, w.lng], '#1a73e8', trk).bindTooltip('<span class="cr">' + esc(w.name) + '</span>', { direction: 'center', className: 'lbl' }));
  const s = stats(t.pts), a = t.pts[0], b = t.pts[t.pts.length - 1];
  info.innerHTML = '<b class="big">' + esc(t.name) + '</b><br>Dužina: <b>' + fmtD(s.d) + '</b>' + (s.ms ? ' · Vrijeme: ' + fmtT(s.ms) : '') +
    (s.el.length ? '<br>Uspon +' + Math.round(s.up) + ' m · Spust −' + Math.round(s.dn) + ' m<br>Min/Max: ' + Math.round(Math.min(...s.el)) + ' / ' + Math.round(Math.max(...s.el)) + ' m' : '') +
    '<br>Start→kraj: ' + brg(bearing(a, b)) + ' · ' + fmtD(dist(a, b)) + (t.pts.length > 1 ? '<br><button onclick="navFollow(curTrack)">▶ Prati rutu</button>' : '');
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
  const all = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(t => t && t.id);
  all.forEach(t => searchState.trackCache[t.id] = t);
  sheet('<b>SPREMLJENE RUTE (' + all.length + ')</b>' + (all.length ? all.sort((a, b) => b.date - a.date).map(t =>
    '<div class="trkRow"><div class="trkTop"><b>' + esc(t.name) + '</b><small>' + fmtD(stats(t.pts).d) + ' · ' + new Date(t.date).toLocaleDateString() + '</small></div>' +
    '<div class="trkAct"><button onclick="trkFollow(\'' + t.id + '\')">▶ Prati</button><button class="gray" onclick="trkShow(\'' + t.id + '\')">Mapa</button><button class="gray" onclick="trkRenameOpen(\'' + t.id + '\')">Naziv</button><button class="gray" onclick="exportGpx(\'' + t.id + '\')">GPX</button><button class="red" onclick="trkDelAsk(\'' + t.id + '\',true)" aria-label="Obriši rutu ' + esc(t.name) + '">Obriši</button></div></div>'
  ).join('') : '<p class="sheetEmpty">Nema spremljenih ruta. Snimi rutu ili uvezi GPX.</p>'));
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
  const t = searchState.trackCache[id] || (searchState.curTrack && searchState.curTrack.id === id ? searchState.curTrack : null);
  if (!t) return;
  searchState.renTrkId = id;
  searchState.renKbdOn = !gTouchMode;
  searchState.renKr = 0;
  searchState.renKc = 0;
  sheet('<b>Preimenuj rutu</b><div class="row"><input id="renN" ' + (gTouchMode ? '' : 'readonly inputmode="none"') + ' placeholder="Novi naziv rute" value="' + esc(t.name) + '" style="flex:1;min-width:0;font:700 13.5px system-ui,sans-serif"></div>' +
    '<div id="gRenKbd" aria-label="Tastatura za naziv rute"></div>' +
    '<div class="row actRow"><button onclick="trkRenameSave()">Spremi</button><button class="gray" onclick="gRenKbdToggle(true)">Tastatura</button><button class="gray" onclick="tracksOpen()">Odustani</button></div>' +
    '<div class="sheetHint">▲▼◄► Slovo · OK Unesi · NAZAD Dugmad</div>');
  setTimeout(() => { if (typeof gRenKbdRender === 'function') gRenKbdRender(); }, 25);
}

export async function trkRenameSave() {
  const t = searchState.trackCache[searchState.renTrkId] || (searchState.curTrack && searchState.curTrack.id === searchState.renTrkId ? searchState.curTrack : null);
  const v = ($('renN') && $('renN').value || '').trim();
  if (!t || !v) return;
  t.name = v;
  await dbSet('tracks', t.id, t);
  searchState.trackCache[t.id] = t;
  if (searchState.curTrack && searchState.curTrack.id === t.id) searchState.curTrack.name = v;
  searchState.renKbdOn = false;
  searchState.renTrkId = null;
  tracksOpen();
}

export async function backupOpen() {
  const trks = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(t => t && t.id);
  sheet('<b>Backup i vraćanje podataka</b><div class="kv">Markeri: <b>' + MK.length + '</b> · Rute: <b>' + trks.length + '</b><small>Izvezi sve u jedan .json fajl kako nikad ne bi izgubio ture ako promijeniš telefon ili obrišeš cache.</small></div>' +
    '<div class="row actRow"><button onclick="backupExport()">Izvezi (.json)</button><button class="gray" onclick="$(\'bkIn\').click()">Uvezi backup</button></div><div id="bkMsg"></div>');
}

export async function backupExport() {
  const trks = (await idb('tracks', 'readonly', o => o.getAll()).catch(() => [])).filter(t => t && t.id);
  const payload = { app: 'ViaPeak', version: 1, exportedAt: new Date().toISOString(), marks: MK, tracks: trks };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  a.download = 'viapeak-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  if ($('bkMsg')) $('bkMsg').innerHTML = '<span class="okc">✓ Backup preuzet (' + MK.length + ' markera, ' + trks.length + ' ruta).</span>';
}

export function initTrackInputListeners() {
  if (trackInputListenersBound) return;
  trackInputListenersBound = true;
  const gpxIn = $('gpxIn');
  if (gpxIn) {
    gpxIn.onchange = async e => {
      for (const f of e.target.files) {
        try {
          const t = parseGpx(await f.text(), f.name.replace(/\.\w+$/, ''));
          if (!t.pts.length && !t.wpts.length) { info.textContent = 'GPX „' + f.name + '“ nema tačaka.'; continue; }
          t.id = 'trk' + Date.now() + Math.random().toString(36).slice(2, 5);
          await dbSet('tracks', t.id, t);
          showTrack(t);
        } catch (err) {
          info.textContent = 'Greška pri čitanju GPX-a.';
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
              addedMk++;
            }
          }
          if (addedMk) { await saveMarks(); drawMarks(); }
        }
        if (Array.isArray(data.tracks)) {
          for (const t of data.tracks) {
            if (t && t.id && Array.isArray(t.pts)) {
              await dbSet('tracks', t.id, t);
              searchState.trackCache[t.id] = t;
              addedTrk++;
            }
          }
        }
        if ($('bkMsg')) $('bkMsg').innerHTML = '<span class="okc">✓ Uvezeno: ' + addedMk + ' novih markera i ' + addedTrk + ' ruta.</span>';
        else info.textContent = '✓ Backup uvezen (' + addedMk + ' markera, ' + addedTrk + ' ruta).';
      } catch (err) {
        if ($('bkMsg')) $('bkMsg').innerHTML = '<span class="warn">Neispravan backup fajl.</span>';
      }
    };
  }
}
