// ViaPeak — Radius Tool, Radius Numpad & Saved Track Sheet Actions (Level 3)
import {
  uiState,
  gRadRows,
  gBeep,
  gCrossLatLng
} from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gTickHud } from './hud.js';

export function gOpenRadius(centerPt = null) {
  if (calOn) calToggle(false);
  mode = null; pickCb = null; uiState.gObjPick = false;
  uiState.gRadOn = false; uiState.gRadCenter = null; uiState.gReturnMenu = null;
  sheet();
  const r = HikeMath.resolveInitialRadiusMeters(uiState.gRadStr, (typeof gRadProt !== 'undefined' && gRadProt) ? gRadProt.radiusM : null);
  uiState.gRadStr = String(r);
  const hadCustomCenter = !!centerPt;
  const c = hadCustomCenter
    ? L.latLng(centerPt.lat, centerPt.lng)
    : ((typeof gRadProt !== 'undefined' && gRadProt && !gRadProt.followMe) ? gRadProt.center : (me || gCrossLatLng()));
  const followMe = hadCustomCenter
    ? false
    : ((typeof gRadProt !== 'undefined' && gRadProt) ? !!gRadProt.followMe : !!me);
  drawRadius(c, r, null, { followMe });
  gUpdateCross(); gTickHud();
}

export function gRadTap(r, c) { uiState.gRadR = r; uiState.gRadC = c; gBeep(true); gRadPress(); }

export function gRadRender() {
  const v = $('gNumVal'), el = $('gNumKbd'); if (!v || !el) return;
  const num = parseInt(uiState.gRadStr, 10) || 0;
  v.textContent = (uiState.gRadStr || '0') + ' m' + (num >= 1000 ? ' (' + (num / 1000).toFixed(2) + ' km)' : '');
  let out = '';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      const ch = gRadRows[r][c], isAct = ch === 'CLR' || ch === '⌫';
      const sel = r === uiState.gRadR && c === uiState.gRadC;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gRadTap(' + r + ',' + c + ')">' + ch + '</i>';
    }
  }
  out += '<i class="go ' + (uiState.gRadR === 4 ? 'kSel' : '') + '" onclick="gRadTap(4,0)">NACRTAJ KRUG</i>';
  el.innerHTML = out;
}

export function gRadPress() {
  if (uiState.gRadR === 4) {
    const r = parseInt(uiState.gRadStr, 10);
    if (!r || r < 1) { gBeep(false); return; }
    const hadCustomCenter = !!uiState.gRadCenter;
    const c = uiState.gRadCenter || me || gCrossLatLng();
    uiState.gRadCenter = null; uiState.gRadOn = false; uiState.gReturnMenu = null; sheet();
    drawRadius(c, r, null, { followMe: !hadCustomCenter && !!me });
    gUpdateCross(); gTickHud();
    return;
  }
  const ch = gRadRows[uiState.gRadR][uiState.gRadC];
  if (ch === 'CLR') uiState.gRadStr = '';
  else if (ch === '⌫') uiState.gRadStr = uiState.gRadStr.slice(0, -1);
  else if (uiState.gRadStr.length < 6) uiState.gRadStr = (uiState.gRadStr === '0' ? '' : uiState.gRadStr) + ch;
  gRadRender();
}

export function trkCard(t) {
  if (!t) return;
  const s = stats(t.pts), pf = t.prof || 'trail';
  const h = pf === 'car' && t.estMs ? t.estMs : HikeMath.calcRouteEtaMs({ distanceM: s.d, ascentM: s.up, profile: pf });
  sheet('<b>' + esc(t.name) + '</b><div class="kv">Dužina: <b>' + fmtD(s.d) + '</b>' +
    (s.el.length ? '<br>Uspon <b>+' + Math.round(s.up) + ' m</b> · Spust <b>−' + Math.round(s.dn) + ' m</b>' : '') +
    '<br>Procjena (' + HikeMath.getRouteProfile(pf).short + '): ≈ <b>' + HikeMath.fmtDurationShort(h) + '</b></div>' +
    '<div class="row"><button onclick="gReturnMenu=null;sheet();navFollow(curTrack)">▶ Prati</button>' +
    (t.id ? '<button class="gray" onclick="trkRenameOpen(\'' + t.id + '\')">Naziv</button>' : '') +
    '<button class="gray" onclick="trkHideMap()">Sakrij</button>' +
    (t.id ? '<button class="red" onclick="trkDelAsk(\'' + t.id + '\',false)">Obriši</button>' : '') + '</div>');
}

export function trkHideMap() { trk.clearLayers(); curTrack = null; uiState.gSnapTrk = null; uiState.gTrkClearUntil = 0; sheet(); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); }

export function trkDelAsk(id, backToList = false) {
  const t = trackCache[id] || curTrack; if (!t) return;
  sheet('<b>Obrisati stazu?</b><div class="kv">Želite li trajno obrisati stazu <b>„' + esc(t.name) + '“</b>?</div>' +
    '<div class="row"><button class="red" onclick="trkDelYes(\'' + id + '\',' + (backToList ? 'true' : 'false') + ')">Da, obriši</button>' +
    '<button class="gray" onclick="' + (backToList ? 'tracksOpen()' : 'sheet()') + '">Ne, odustani</button></div>');
}

export async function trkDelYes(id, backToList = false) {
  await dbDel('tracks', id); delete trackCache[id];
  if (curTrack && curTrack.id === id) { trk.clearLayers(); curTrack = null; }
  uiState.gSnapTrk = null;
  if (backToList) { tracksOpen(); }
  else { sheet(); info.innerHTML = ''; prof.style.display = 'none'; }
  gUpdateCross(); gTickHud();
}
