// ViaPeak — Terrain markers CRUD, layer rendering, list UI and GPX export (Level 4)
import { navState, MCAT, catOf, mkSvg, mkIc } from './state.js';
import { routeToPoint } from './route-planner.js';

let markersBound = false;

export const saveMarks = () => dbSet('meta', 'marks', navState.MK);

export function drawMarks() {
  navState.mkLayer.clearLayers();
  const perm = map.getZoom() >= 13;
  navState.MK.forEach(m => {
    const c = catOf(m.cat), isSnap = typeof gSnapMk !== 'undefined' && gSnapMk && gSnapMk.id === m.id;
    const mk = L.marker([m.lat, m.lng], { zIndexOffset: isSnap ? 520 : 0, icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: '<div class="mkp' + (isSnap ? ' mk-snap' : '') + '" style="background:' + c.c + '">' + mkSvg(m.cat, 17) + '</div>' }) }).addTo(navState.mkLayer);
    mk.bindTooltip('<span class="cr">' + esc(m.name) + '</span>', { permanent: perm, direction: 'top', className: 'lbl', offset: [0, -16] });
    mk.on('click', e => {
      if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
      if (typeof gAimActive === 'function' && gAimActive()) return;
      L.DomEvent.stopPropagation(e);
      navState.gRouteTapBlockUntil = Date.now() + 350;
      if (typeof gBeep === 'function') gBeep(true);
      markInfo(m.id);
    });
  });
}

export function markHere() {
  const p = me || map.getCenter();
  markForm({ lat: p.lat, lng: p.lng, alt: me ? navState.meAlt : null });
}

export function markPick() {
  gMarkMode = true; gMarkDraftPaused = false; sheet(); mode = null; gObjPick = false; gSnapMk = null;
  info.innerHTML = ''; prof.style.display = 'none';
  navState.pickCb = p => {
    const nm = gLastPlace && dist(p, gLastPlace.ll) < 250 ? gLastPlace.name : '';
    markForm({ lat: p.lat, lng: p.lng, name: nm });
  };
  gUpdateCross(); gTickHud();
}

export function markForm(d) {
  gMarkMode = true; gMarkDraftPaused = false; navState.mkDraft = d; gMkKbdOn = false; gMkKr = 0; gMkKc = 0;
  sheet('<b>' + (d.id ? 'Uredi marker' : 'Novi marker') + '</b><div class="kv" style="margin:2px 0 4px"><small>' + fmtLL(d) + (d.alt != null ? ' · ' + Math.round(d.alt) + ' m' : '') + '</small></div>' +
    '<div class="row" style="margin:4px 0"><input id="mkN" ' + (gTouchMode ? '' : 'readonly inputmode="none"') + ' placeholder="Naziv (prazno = ime simbola)" value="' + esc(d.name || '') + '" style="flex:1;min-width:0;padding:6px 8px;font:700 12.5px ui-monospace,Menlo,monospace"></div>' +
    '<div id="gMkKbd" aria-label="Tastatura za naziv"></div>' +
    '<input type="hidden" id="mkC" value="' + (d.cat || 'parking') + '"><div class="icg">' + MCAT.map(c => '<button class="icb' + (c.k === (d.cat || 'parking') ? ' sel' : '') + '" data-k="' + c.k + '" onclick="mkPick(\'' + c.k + '\')"><span class="mki" style="background:' + c.c + '">' + mkSvg(c.k, 13) + '</span>' + c.n + '</button>').join('') + '</div>' +
    '<input type="hidden" id="mkT" value="' + esc(d.note || '') + '">' +
    '<div style="font:500 9.5px ui-monospace,Menlo,monospace;color:#87918b;margin:3px 0 2px">' + (gTouchMode ? 'Dodirni polje za tastaturu · MENU opcije markera' : '◄► Simbol · ▲▼ Dugme · OK Potvrdi') + '</div>' +
    '<div class="row mkFormAct"><button class="gray" id="bMkName" onclick="gMkKbdToggle(true)">' + (gTouchMode ? '⌨ Tastatura' : 'Upiši naziv') + '</button><button id="bMkSave" onclick="markSave()">Spremi</button></div>');
}

export const mkPick = k => {
  $('mkC').value = k;
  document.querySelectorAll('.icb').forEach(b => b.classList.toggle('sel', b.dataset.k === k));
};

export async function markSave() {
  const d = navState.mkDraft, c = $('mkC').value, m = { id: d.id || 'mk' + Date.now(), name: $('mkN').value.trim() || catOf(c).n, cat: c, note: $('mkT').value.trim(), lat: d.lat, lng: d.lng, alt: d.alt != null ? d.alt : null, t: d.t || Date.now() };
  gMarkMode = false; gMarkDraftPaused = false; navState.mkDraft = null;
  const i = navState.MK.findIndex(x => x.id === m.id);
  if (i >= 0) navState.MK[i] = m; else navState.MK.push(m);
  drawMarks(); sheet(); gUpdateCross(); gTickHud(); info.innerHTML = '✓ Marker „' + esc(m.name) + '“ spremljen.'; saveMarks();
  if (m.alt == null) safeElev([m]).then(el => { if (el) { m.alt = Math.round(el[0]); saveMarks(); } });
}

export function markInfo(id) {
  const m = navState.MK.find(x => x.id === id);
  if (!m) return;
  const r = me || map.getCenter();
  info.innerHTML = '<b class="big">' + mkIc(m.cat) + esc(m.name) + '</b><br>' + catOf(m.cat).n + (m.alt != null ? ' · ' + Math.round(m.alt) + ' m' : '') + '<br>' + fmtLL(m) + (m.note ? '<br>' + esc(m.note) : '') +
    '<br>' + (me ? 'Od tebe' : 'Od centra mape') + ': ' + fmtD(dist(r, m)) + ' · ' + brg(bearing(r, m)) +
    '<div class="mkCardAct">' +
      '<button class="mkRoute" onclick="routeToMark(\'' + id + '\')">🥾 Ruta do ovdje</button>' +
      '<button class="mkDir" onclick="navMark(\'' + id + '\')">🧭 Pravac</button>' +
      '<button class="mkDir" style="grid-column:1/-1" onclick="wxForMark(\'' + id + '\')">🌤 Vrijeme za ovu lokaciju</button>' +
      '<button class="gray" onclick="markEdit(\'' + id + '\')">Uredi</button>' +
      '<button class="red" onclick="markDel(\'' + id + '\')">Obriši</button>' +
    '</div>';
}

export function wxForMark(id) {
  const m = navState.MK.find(x => x.id === id);
  if (!m) return;
  gReturnMenu = null;
  gOpenWeather(L.latLng(m.lat, m.lng), m.name || '');
}

export async function routeToMark(id) {
  const m = navState.MK.find(x => x.id === id);
  if (!m || navState.busy) return;
  return routeToPoint(m, m.name, id);
}

export const markEdit = id => markForm({ ...navState.MK.find(x => x.id === id) });

export function markDel(id, fromList = false) {
  const m = navState.MK.find(x => x.id === id);
  if (!m) return;
  sheet('<b>Obrisati marker?</b><div class="kv">Želite li obrisati marker <b>„' + esc(m.name) + '“</b>?</div>' +
    '<div class="row actRow"><button class="red" onclick="markDelYes(\'' + id + '\',' + (fromList ? 'true' : 'false') + ')">Da, obriši</button><button class="gray" onclick="' + (fromList ? 'markList()' : 'sheet()') + '">Odustani</button></div>');
}

export async function markDelYes(id, fromList = false) {
  navState.MK = navState.MK.filter(x => x.id !== id);
  await saveMarks();
  drawMarks();
  gSnapMk = null;
  info.innerHTML = '';
  gUpdateCross();
  gTickHud();
  if (fromList) markList();
  else sheet();
}

export function markList() {
  const r = refPt(), a = navState.MK.map(m => ({ m, d: dist(r, m) })).sort((x, y) => x.d - y.d);
  sheet('<b>MARKERI (' + navState.MK.length + ')</b>' + (a.length ? a.map(({ m, d }) =>
    '<div class="mkRow"><div class="mkTop"><span class="mkName">' + mkIc(m.cat) + esc(m.name) + '</span><span class="mkMeta">' + fmtD(d) + '</span></div>' +
    '<div class="mkMeta">' + catOf(m.cat).n + (m.alt != null ? ' · ' + Math.round(m.alt) + ' m' : '') + ' · ' + brg(bearing(r, m)) + '</div>' +
    '<div class="mkAct"><button onclick="gReturnMenu=null;sheet();locLock=false;gViewAtCross(L.latLng(' + m.lat + ',' + m.lng + '),Math.max(map.getZoom(),15));markInfo(\'' + m.id + '\')">Idi</button>' +
    '<button onclick="gReturnMenu=null;routeToMark(\'' + m.id + '\')">Ruta</button>' +
    '<button class="gray" onclick="gReturnMenu=null;navMark(\'' + m.id + '\')">Pravac</button>' +
    '<button class="red" onclick="markDel(\'' + m.id + '\',true)">Obriši</button></div></div>').join('') +
    '<div class="row actRow" style="margin-top:10px"><button class="gray" onclick="exportMarks()">Izvezi GPX</button></div>' : '<p class="sheetEmpty">Nema spremljenih markera.</p>'));
}

export const markListRefresh = () => {
  if ($('sheet').style.display === 'block' && $('sheet').textContent.includes('MARKERI (')) markList();
};

export function exportMarks() {
  const x = '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1">' +
    navState.MK.map(m => '<wpt lat="' + m.lat + '" lon="' + m.lng + '">' + (m.alt != null ? '<ele>' + m.alt + '</ele>' : '') + '<time>' + new Date(m.t).toISOString() + '</time><name>' + esc(m.name) + '</name><desc>' + esc(m.note || catOf(m.cat).n) + '</desc></wpt>').join('') + '</gpx>';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([x], { type: 'application/gpx+xml' }));
  a.download = 'markeri.gpx';
  a.click();
}

export function initMarkers() {
  if (markersBound) return;
  markersBound = true;
  navState.mkLayer = globalThis.L.layerGroup().addTo(map);
  map.on('zoomend', () => { drawMarks(); });
  dbGet('meta', 'marks').then(v => { navState.MK = v || []; drawMarks(); });
}
