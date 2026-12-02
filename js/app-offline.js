// Hiking mapa — Global Offline Maps Hub (Countries/Vector) & OpenTopoMap Region Frame
/* ---------- Globalne Offline Mape (Države / Vektor + OpenTopoMap Okvir) ---------- */
const OFF_LAYERS = [{ id: 'topo', lbl: 'Topo' }, { id: 'street', lbl: 'Street' }, { id: 'both', lbl: 'Oba (Topo + Street)' }];
const G_OFF_COUNTRIES_KEY = 'hike_off_countries_v1';
const G_OFF_TOPO_REGIONS_KEY = 'hike_off_topo_regions_v1';
const G_DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
let offB, offZ, cancel = false, offLayerIdx = 0, offMaxZ = 15, offSaveNames = true;
let gOffHubOn = false, gOffFrameOn = false, gOffCont = null, gOffQuery = '', gOffHubIdx = 0;
let gOffLatestVer = '', gOffLatestDateTxt = '', gOffActiveDl = null, gOffDlCancel = false;
let gOffFramePrevLayIdx = -1, gOffFrameBusy = false, gOffFrameDidDl = false;
let gOffFrameFocus = 'map', gOffFrameDockIdx = 3;
const gOffDlCtrls = new Set();
const gOffFrameCtrls = new Set();

function offAbortCtrls(set) {
  set.forEach(ctrl => { try { ctrl.abort(); } catch (e) {} });
  set.clear();
}
async function offFetchWithTimeout(url, mode = 'cors', asBlob = false, timeoutMs = 9000, ctrlSet = gOffDlCtrls) {
  const ctrl = new AbortController();
  ctrlSet.add(ctrl);
  let tid = null, hardTid = null;
  try {
    const work = (async () => {
      const r = await fetch(url, mode ? { mode, signal: ctrl.signal } : { signal: ctrl.signal });
      if (!r.ok) return { ok: false, status: r.status, body: null, contentType: '' };
      const ct = r.headers.get('content-type') || 'application/octet-stream';
      const body = asBlob ? await r.blob() : await r.arrayBuffer();
      return { ok: true, status: r.status, body, contentType: ct };
    })();
    const guard = new Promise((_, reject) => {
      tid = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, timeoutMs);
      hardTid = setTimeout(() => reject(new Error('timeout')), timeoutMs + 600);
    });
    return await Promise.race([work, guard]);
  } finally {
    if (tid) clearTimeout(tid);
    if (hardTid) clearTimeout(hardTid);
    ctrlSet.delete(ctrl);
  }
}

function t2x(lng, z) { return Math.floor((lng + 180) / 360 * 2 ** z); }
function t2y(lat, z) { const r = rad(lat); return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); }
function jobs(layers, z0, z1) { const J = []; for (const id of layers) for (let z = z0; z <= Math.min(z1, LAY[id].max); z++)
  for (let x = t2x(offB.getWest(), z); x <= t2x(offB.getEast(), z); x++) for (let y = t2y(offB.getNorth(), z); y <= t2y(offB.getSouth(), z); y++) J.push({ id, z, x, y }); return J; }
function offZoomChoices() {
  const minZ = Math.max(offZ || 10, 11), arr = [];
  for (let z = minZ; z <= 16; z++) arr.push(z);
  return arr.length ? arr : [15];
}
function offLoadCountriesMeta() {
  try { return JSON.parse(localStorage.getItem(G_OFF_COUNTRIES_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function offSaveCountriesMeta(obj) {
  try { localStorage.setItem(G_OFF_COUNTRIES_KEY, JSON.stringify(obj || {})); } catch (e) {}
}
function offLoadTopoRegions() {
  try {
    const arr = JSON.parse(localStorage.getItem(G_OFF_TOPO_REGIONS_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter(r => r && r.id && Array.isArray(r.bounds) && r.bounds.length === 4) : [];
  } catch (e) { return []; }
}
function offSaveTopoRegions(list) {
  try { localStorage.setItem(G_OFF_TOPO_REGIONS_KEY, JSON.stringify(Array.isArray(list) ? list : [])); } catch (e) {}
}
function offFormatTs(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
}
function offAutoTopoRegionName(boundsArr, layerLbl, minZ, maxZ) {
  const lat = (boundsArr[0] + boundsArr[2]) / 2;
  const lng = (boundsArr[1] + boundsArr[3]) / 2;
  let bestNm = '', bestD = 35000;
  if (Array.isArray(MK)) {
    for (let i = 0; i < MK.length; i++) {
      const m = MK[i];
      if (!m || !m.name) continue;
      const d = dist({ lat, lng }, { lat: m.lat, lng: m.lng });
      if (d < bestD) { bestD = d; bestNm = m.name; }
    }
  }
  if (!bestNm && typeof HikeMath !== 'undefined' && Array.isArray(HikeMath.BALKAN_PEAKS)) {
    for (let i = 0; i < HikeMath.BALKAN_PEAKS.length; i++) {
      const pk = HikeMath.BALKAN_PEAKS[i];
      const d = dist({ lat, lng }, { lat: pk.lat, lng: pk.lng });
      if (d < bestD) { bestD = d; bestNm = pk.mtn || pk.name; }
    }
  }
  if (!bestNm && typeof HikeMath !== 'undefined' && HikeMath.detectCountryAtPoint) {
    const ct = HikeMath.detectCountryAtPoint(lat, lng);
    if (ct) bestNm = ct.name;
  }
  const base = bestNm || (lat.toFixed(2) + ', ' + lng.toFixed(2));
  return base + ' · ' + (layerLbl || 'Topo') + ' z' + minZ + '–' + maxZ;
}
function offExtractOfmVer(tpl) {
  const m = String(tpl || '').match(/\/(\d{8}_\d{6}[^/]*)\//);
  return m ? m[1] : '';
}
function offFormatVerDate(ver) {
  const m = String(ver || '').match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? (m[3] + '.' + m[2] + '.' + m[1]) : (ver || '—');
}
function offDetectCurrentCountry() {
  const p = me || map.getCenter();
  if (!p) return null;
  return HikeMath.detectCountryAtPoint(p.lat, p.lng);
}
function offMenuSubtitle() {
  const saved = offLoadCountriesMeta();
  const list = Object.values(saved).filter(x => x && x.id);
  const topoRegs = offLoadTopoRegions();
  const cur = offDetectCurrentCountry();
  if (list.length) {
    const hasUpd = gOffLatestVer && list.some(x => !x.partial && x.version && x.version !== gOffLatestVer);
    if (hasUpd) return '✓ ' + list.length + ' drž. · 🔄 Ažuriranje';
    const topoTxt = topoRegs.length ? (' · ' + topoRegs.length + ' Topo') : '';
    if (cur && saved[cur.id] && !saved[cur.id].partial) return '✓ ' + cur.name + topoTxt;
    return '✓ ' + list.length + ' drž.' + topoTxt;
  }
  if (topoRegs.length) return '✓ ' + topoRegs.length + (topoRegs.length === 1 ? ' Topo regija' : ' Topo regije');
  if (cur) return 'Preporuka: ' + cur.name;
  return 'Cijeli svijet + Topo okvir';
}

async function offCheckWorldUpdates() {
  try {
    const tpl = await gGetOpenFreeMapTileTemplate();
    const ver = offExtractOfmVer(tpl);
    if (ver) {
      gOffLatestVer = ver;
      gOffLatestDateTxt = offFormatVerDate(ver);
      if (gOffHubOn) offHubRender();
    }
  } catch (e) {}
}

function offHubFocusItems() {
  const hub = $('gOffHub');
  if (!hub || !gOffHubOn) return [];
  return [...hub.querySelectorAll('.ohTabs button, #ohBody button')].filter(el => {
    if (el.disabled) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  });
}
function offHubHighlight(delta = 0, explicitIdx = null) {
  const hub = $('gOffHub');
  if (!hub) return;
  hub.querySelectorAll('.g-sel').forEach(el => el.classList.remove('g-sel'));
  if (typeof gTouchMode !== 'undefined' && gTouchMode) return;
  const items = offHubFocusItems();
  if (!items.length) { gOffHubIdx = 0; return; }
  if (explicitIdx != null) gOffHubIdx = Math.max(0, Math.min(items.length - 1, explicitIdx));
  else gOffHubIdx = ((gOffHubIdx + delta) % items.length + items.length) % items.length;
  const target = items[gOffHubIdx];
  if (target) {
    target.classList.add('g-sel');
    try { target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
  }
}
function offHubActivate() {
  const items = offHubFocusItems();
  if (!items.length) return;
  const idx = Math.max(0, Math.min(items.length - 1, gOffHubIdx));
  items[idx].click();
}
function offOpen() {
  gOffHubOn = true;
  gOffHubIdx = 0;
  if (gOffFrameOn) offCloseFrame(false);
  document.body.classList.add('off-ui-on');
  $('gOffHub').classList.add('on');
  offHubRender();
  offCheckWorldUpdates();
  gSyncTouchBar();
}
function offHubClose() {
  gOffHubOn = false;
  $('gOffHub').classList.remove('on');
  $('gOffHub').querySelectorAll('.g-sel').forEach(el => el.classList.remove('g-sel'));
  if (!gOffFrameOn) document.body.classList.remove('off-ui-on');
  gUpdateCross(); gTickHud();
}
function offHubSetTab(tab) {
  if (tab === 'frame') { offStartFrame(); return; }
  $('ohTabWorld').classList.add('on');
  $('ohTabFrame').classList.remove('on');
  offHubRender();
}

function offSwitchToVector(countryId) {
  const c = countryId ? HikeMath.WORLD_OFFLINE_CATALOG.find(x => x.id === countryId) : null;
  const vIdx = gLayers.findIndex(x => x.layer === vec);
  if (vIdx >= 0 && vIdx !== gLayIdx) {
    map.removeLayer(gLayers[gLayIdx].layer);
    gLayIdx = vIdx;
    map.addLayer(gLayers[gLayIdx].layer);
    try { localStorage.setItem('hike_lay_idx', String(gLayIdx)); } catch (e) {}
    if (trailsOn) trails.bringToFront();
  }
  offHubClose();
  if (c && Array.isArray(c.bbox)) {
    locLock = false;
    map.fitBounds([[c.bbox[0], c.bbox[1]], [c.bbox[2], c.bbox[3]]], { padding: [16, 16], maxZoom: 9 });
  }
  gUpdateCross(); gTickHud();
}

function offShowTopoRegion(regId) {
  const reg = offLoadTopoRegions().find(r => r.id === regId);
  if (!reg) return;
  const targetLayer = reg.layerId === 'street' ? street : topo;
  const idx = gLayers.findIndex(x => x.layer === targetLayer);
  if (idx >= 0 && idx !== gLayIdx) {
    map.removeLayer(gLayers[gLayIdx].layer);
    gLayIdx = idx;
    map.addLayer(gLayers[gLayIdx].layer);
    try { localStorage.setItem('hike_lay_idx', String(gLayIdx)); } catch (e) {}
    if (trailsOn) trails.bringToFront();
  }
  offHubClose();
  locLock = false;
  map.fitBounds([[reg.bounds[0], reg.bounds[1]], [reg.bounds[2], reg.bounds[3]]], { padding: [18, 18], maxZoom: reg.maxZ || 15 });
  gUpdateCross(); gTickHud();
}

function offDeleteTopoRegionAsk(regId) {
  const reg = offLoadTopoRegions().find(r => r.id === regId);
  if (!reg) return;
  sheet('<b>Obrisati Topo regiju: ' + esc(reg.name) + '?</b><div class="kv">Brišu se samo pločice ove regije (≈ ' + reg.estMb + ' MB). Ostale preuzete Topo regije i države ostaju netaknute.</div>' +
    '<div class="row"><button class="red" onclick="offDeleteTopoRegionYes(\'' + regId + '\')">Da, obriši</button><button class="gray" onclick="sheet()">Odustani</button></div>');
}

async function offDeleteTopoRegionYes(regId) {
  sheet();
  const regs = offLoadTopoRegions();
  const target = regs.find(r => r.id === regId);
  const remaining = regs.filter(r => r.id !== regId);
  offSaveTopoRegions(remaining);
  if (target && typeof HikeMath !== 'undefined' && HikeMath.computeDeletableTopoTileKeys) {
    try {
      const delKeys = HikeMath.computeDeletableTopoTileKeys(target, remaining, { topo: LAY.topo.max, street: LAY.street.max });
      if (delKeys.length) {
        await idb('tiles', 'readwrite', o => {
          for (let i = 0; i < delKeys.length; i++) o.delete(delKeys[i]);
        });
      }
    } catch (e) {}
  }
  if (gOffHubOn) offHubRender();
}

function offRenderTopoRegionCard(reg) {
  const lbl = reg.layerId === 'both' ? 'Topo + Street' : (reg.layerId === 'street' ? 'Street' : 'OpenTopoMap');
  const dims = (reg.widthKm && reg.heightKm) ? (reg.widthKm.toFixed(1) + ' × ' + reg.heightKm.toFixed(1) + ' km · ') : '';
  const dt = offFormatTs(reg.createdAt);
  const sub = dims + 'Zoom ' + reg.minZ + '–' + reg.maxZ + ' · ' + nf(reg.tileCount || 0) + ' pločica · ≈ ' + reg.estMb + ' MB' + (dt ? ' · ' + dt : '');
  return '<div class="ohCard">' +
    '<div class="ohRowTop"><div class="ohName">' + esc(reg.name) + '<span class="ohBadge ok">' + gIco('check', 'xs') + ' ' + esc(lbl) + '</span></div></div>' +
    '<div class="ohMeta">' + sub + '</div>' +
    '<div class="ohActs">' +
      '<button class="ohBtn" onclick="offShowTopoRegion(\'' + reg.id + '\')">' + gIco('map', 'xs') + ' Prikaži</button>' +
      '<button class="ohBtn red" onclick="offDeleteTopoRegionAsk(\'' + reg.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>' +
    '</div>' +
  '</div>';
}

function offRenderCountryCard(c, saved, isRec) {
  const plan = HikeMath.planCountryOfflineDownload(c);
  const meta = saved[c.id];
  const isActive = gOffActiveDl && gOffActiveDl.id === c.id;
  const hasUpd = !!(meta && !meta.partial && gOffLatestVer && meta.version && meta.version !== gOffLatestVer);
  const partialPct = (meta && meta.partial && meta.total) ? Math.min(99, Math.round((meta.done / meta.total) * 100)) : 0;
  const badge = isActive
    ? '<span class="ohBadge upd">Preuzimanje…</span>'
    : (meta
      ? (meta.partial
          ? '<span class="ohBadge upd">' + gIco('pause', 'xs') + ' Pauzirano' + (partialPct ? ' (' + partialPct + '%)' : '') + '</span>'
          : (hasUpd ? '<span class="ohBadge upd">' + gIco('refresh', 'xs') + ' Novo ' + gOffLatestDateTxt + '</span>' : '<span class="ohBadge ok">' + gIco('check', 'xs') + ' Offline</span>'))
      : '');
  const contObj = HikeMath.WORLD_OFFLINE_CONTINENTS.find(x => x.id === c.cont);
  const sub = meta
    ? ((contObj ? contObj.name + ' · ' : '') + '≈ ' + (meta.estMb || plan.estMb) + ' MB · Verzija ' + offFormatVerDate(meta.version) + ' · Vektor + 2.5D reljef')
    : ((contObj ? contObj.name + ' · ' : '') + '≈ ' + plan.estMb + ' MB · Vektor z6–' + plan.vecMaxZ + ' + 2.5D Horizont');

  let progHtml = '';
  if (isActive) {
    const pct = gOffActiveDl.total ? Math.min(100, Math.round((gOffActiveDl.done / gOffActiveDl.total) * 100)) : 0;
    progHtml = '<div class="ohProg"><div class="ohMeta" id="ohDlMsg">' + esc(gOffActiveDl.msg) + ' (' + pct + '%)</div>' +
      '<div class="ohBar"><i id="ohDlFill" style="width:' + pct + '%"></i></div></div>';
  } else if (meta && meta.partial && partialPct > 0) {
    progHtml = '<div class="ohProg"><div class="ohMeta">Sačuvano ' + nf(meta.done || 0) + '/' + nf(meta.total || plan.totalTiles) + ' pločica (' + partialPct + '%) — nastavlja odakle je stalo</div>' +
      '<div class="ohBar"><i style="width:' + partialPct + '%;background:linear-gradient(90deg,#d97706,#fbbf24)"></i></div></div>';
  }

  let actsHtml = '';
  if (isActive) {
    actsHtml = '<button class="ohBtn upd" onclick="offPauseCountryDl()">' + gIco('pause', 'xs') + ' Pauziraj</button>';
  } else if (meta && !meta.partial) {
    actsHtml =
      (hasUpd ? '<button class="ohBtn upd" onclick="offDownloadCountry(\'' + c.id + '\',true)">' + gIco('refresh', 'xs') + ' Ažuriraj (' + gOffLatestDateTxt + ')</button>' : '') +
      '<button class="ohBtn" onclick="offSwitchToVector(\'' + c.id + '\')">' + gIco('map', 'xs') + ' Otvori Vektor</button>' +
      '<button class="ohBtn sec" onclick="offDownloadCountry(\'' + c.id + '\',true)">' + gIco('refresh', 'xs') + ' Osvježi</button>' +
      '<button class="ohBtn red" onclick="offDeleteCountryAsk(\'' + c.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
  } else if (meta && meta.partial) {
    actsHtml = '<button class="ohBtn" onclick="offDownloadCountry(\'' + c.id + '\',false)">' + gIco('play', 'xs') + ' Nastavi preuzimanje</button>' +
      '<button class="ohBtn red" onclick="offDeleteCountryAsk(\'' + c.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
  } else {
    actsHtml = '<button class="ohBtn" onclick="offDownloadCountry(\'' + c.id + '\',false)">' + gIco('download', 'xs') + ' Preuzmi državu (~' + plan.estMb + ' MB)</button>';
  }

  return '<div class="ohCard' + (isRec ? ' rec' : '') + '">' +
    (isRec ? '<div class="ohSecTitle ohSecIco" style="color:#86efac;margin-bottom:4px">' + gIco('pin', 'xs') + ' Preporučeno za tvoju lokaciju</div>' : '') +
    '<div class="ohRowTop"><div class="ohName">' + esc(c.name) + badge + '</div></div>' +
    '<div class="ohMeta">' + sub + '</div>' +
    progHtml +
    '<div class="ohActs">' + actsHtml + '</div>' +
  '</div>';
}

function offHubRender() {
  const body = $('ohBody');
  if (!body) return;
  const saved = offLoadCountriesMeta();
  const savedList = Object.values(saved).filter(x => x && x.id).map(m => HikeMath.WORLD_OFFLINE_CATALOG.find(c => c.id === m.id)).filter(Boolean);
  const topoRegs = offLoadTopoRegions();
  const totalMb = Object.values(saved).reduce((a, x) => a + (Number(x.estMb) || 0), 0) +
    Math.round(topoRegs.reduce((a, r) => a + (Number(r.estMb) || 0), 0) * 10) / 10;
  if ($('ohHeadSub')) {
    const parts = [];
    if (savedList.length) parts.push(savedList.length + ' drž.');
    if (topoRegs.length) parts.push(topoRegs.length + ' Topo');
    $('ohHeadSub').textContent = parts.length
      ? (parts.join(' · ') + ' (≈ ' + totalMb + ' MB)' + (gOffLatestDateTxt ? ' · Izvor ' + gOffLatestDateTxt : ''))
      : ('Cijeli svijet (Vektor) + Topo okvir' + (gOffLatestDateTxt ? ' · ' + gOffLatestDateTxt : ''));
  }

  let html = '';
  // Prominent hiker notice about OpenTopoMap contour lines + interactive screen frame
  html += '<div class="ohNotice">' +
    '<b class="ohSecIco">' + gIco('mountain', 'xs') + ' Važno za planinare (izohipse):</b> Vektorska karta pokriva <b>cijelu državu offline</b> (putevi, sela, šumski putevi, staze, vrhovi i 2.5D horizont), ali <b>nema izohipse</b>. ' +
    'Prije polaska u planinu dodatno preuzmi <b>OpenTopoMap regiju</b> tako što je označiš okvirom na ekranu.' +
    '<button class="ohNoticeBtn" onclick="offStartFrame()">' + gIco('frame', 'xs') + ' Uokviri OpenTopoMap regiju</button>' +
  '</div>';

  // Downloaded OpenTopoMap / Street regions list with individual Show & Delete
  if (!gOffQuery && !gOffCont) {
    html += '<div class="ohSecTitle ohSecIco">' + gIco('mountain', 'xs') + ' Preuzete Topo regije (sa izohipsama) (' + topoRegs.length + ')</div>';
    if (topoRegs.length) {
      html += '<div class="ohList" id="ohTopoList">' + topoRegs.map(offRenderTopoRegionCard).join('') + '</div>';
    } else {
      html += '<div class="ohCard"><div class="ohMeta">Još nemaš preuzetih OpenTopoMap regija. Klikni <b>Uokviri OpenTopoMap regiju</b> iznad da preuzmeš željenu planinu sa izohipsama.</div></div>';
    }
  }

  // GPS auto-recommended country card
  const cur = offDetectCurrentCountry();
  if (cur && !gOffQuery && !gOffCont) {
    html += offRenderCountryCard(cur, saved, true);
  }

  // Downloaded countries list
  if (savedList.length && !gOffQuery && !gOffCont) {
    const others = savedList.filter(c => !cur || c.id !== cur.id);
    if (others.length) {
      html += '<div class="ohSecTitle">Preuzete države na uređaju (' + savedList.length + ')</div>';
      for (let i = 0; i < others.length; i++) {
        html += offRenderCountryCard(others[i], saved, false);
      }
    }
  }

  // Search box for all countries worldwide
  html += '<input class="ohSearch" id="ohSearchIn" type="search" placeholder="Traži državu u svijetu (npr. Bosna, Austrija, Estonija…)" value="' + esc(gOffQuery) + '" oninput="offHubSearch(this.value)">';

  const q = gOffQuery.trim().toLowerCase();
  if (q) {
    const matches = HikeMath.WORLD_OFFLINE_CATALOG.filter(c =>
      c.name.toLowerCase().includes(q) || c.id.toLowerCase() === q
    );
    html += '<div class="ohSecTitle">Rezultati (' + matches.length + ')</div>';
    html += matches.length
      ? matches.map(c => offRenderCountryCard(c, saved, false)).join('')
      : '<div class="ohCard"><div class="ohMeta">Nema rezultata za "' + esc(gOffQuery) + '".</div></div>';
  } else if (gOffCont) {
    const contObj = HikeMath.WORLD_OFFLINE_CONTINENTS.find(x => x.id === gOffCont);
    const list = HikeMath.WORLD_OFFLINE_CATALOG.filter(c => c.cont === gOffCont);
    html += '<div class="ohBackRow"><button class="ohBtn sec" onclick="gOffCont=null;gOffHubIdx=2;offHubRender()">← Kontinenti</button>' +
      '<div class="ohSecTitle" style="margin:0">' + esc(contObj ? contObj.name : gOffCont) + ' (' + list.length + ')</div></div>';
    html += '<div class="ohList">' + list.map(c => offRenderCountryCard(c, saved, false)).join('') + '</div>';
  } else {
    html += '<div class="ohSecTitle">Cijeli svijet · Kontinenti</div><div class="ohList">';
    for (let i = 0; i < HikeMath.WORLD_OFFLINE_CONTINENTS.length; i++) {
      const ct = HikeMath.WORLD_OFFLINE_CONTINENTS[i];
      const cnt = HikeMath.WORLD_OFFLINE_CATALOG.filter(c => c.cont === ct.id).length;
      const dlCnt = savedList.filter(c => c.cont === ct.id).length;
      html += '<button class="ohContBtn" onclick="gOffCont=\'' + ct.id + '\';gOffHubIdx=3;offHubRender()">' +
        '<span>' + esc(ct.name) + (dlCnt ? ' <span class="ohBadge ok">' + dlCnt + '</span>' : '') + '</span>' +
        '<small>' + cnt + ' država/regija ›</small></button>';
    }
    html += '</div>';
  }

  body.innerHTML = html;
  if (q && $('ohSearchIn')) {
    const el = $('ohSearchIn');
    el.focus();
    try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {}
  }
  if (typeof gTouchMode !== 'undefined' && !gTouchMode) {
    offHubHighlight(0, Math.min(gOffHubIdx, Math.max(0, offHubFocusItems().length - 1)));
  }
}

function offHubSearch(v) {
  gOffQuery = String(v || '');
  offHubRender();
}

function offPauseCountryDl() {
  gOffDlCancel = true;
  offAbortCtrls(gOffDlCtrls);
  if (gOffActiveDl && $('ohDlMsg')) $('ohDlMsg').textContent = 'Pauziram preuzimanje…';
}
function offCancelCountryDl() {
  offPauseCountryDl();
}

async function offDownloadCountry(id, forceUpdate = false) {
  if (gOffActiveDl) return;
  const c = HikeMath.WORLD_OFFLINE_CATALOG.find(x => x.id === id);
  if (!c) return;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const plan = HikeMath.planCountryOfflineDownload(c);
  const vecJobs = HikeMath.enumerateBboxTiles(c.bbox, plan.vecMinZ, plan.vecMaxZ);
  const demJobs = HikeMath.enumerateBboxTiles(c.bbox, plan.demZ, plan.demZ);
  const total = vecJobs.length + demJobs.length;
  gOffDlCancel = false;
  offAbortCtrls(gOffDlCtrls);
  gOffActiveDl = { id: c.id, done: 0, fail: 0, total, msg: 'Pripremam ' + c.name + '…' };
  offHubRender();

  let ver = gOffLatestVer || 'live';
  let completed = false;
  try {
    const tpl = await gGetOpenFreeMapTileTemplate();
    ver = offExtractOfmVer(tpl) || gOffLatestVer || 'live';
    if (ver && ver !== 'live') { gOffLatestVer = ver; gOffLatestDateTxt = offFormatVerDate(ver); }

  let mvtCache = null, demCache = null;
  try {
    if ('caches' in window) {
      mvtCache = await caches.open(G_MVT_CACHE_NAME);
      demCache = await caches.open(G_DEM_CACHE_NAME);
    }
  } catch (e) {}

  let lastPaint = 0;
  const bump = (msg) => {
    if (!gOffActiveDl) return;
    gOffActiveDl.done++;
    const now = Date.now();
    if (now - lastPaint > 160 || gOffActiveDl.done >= total) {
      lastPaint = now;
      gOffActiveDl.msg = msg + ' ' + gOffActiveDl.done + '/' + total;
      if (gOffHubOn) {
        const pct = total ? Math.min(100, Math.round((gOffActiveDl.done / total) * 100)) : 100;
        const msgEl = $('ohDlMsg'), fillEl = $('ohDlFill');
        if (msgEl && fillEl) {
          msgEl.textContent = gOffActiveDl.msg + ' (' + pct + '%)';
          fillEl.style.width = pct + '%';
        } else {
          offHubRender();
        }
      }
    }
  };

  // Phase 1: OpenFreeMap vector tiles (z=6..vecMaxZ) into Cache API 'hike-mvt-v1'
  let vi = 0;
  const vecWorker = async () => {
    while (vi < vecJobs.length && !gOffDlCancel) {
      const j = vecJobs[vi++];
      const u = tpl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
      try {
        const hit = (!forceUpdate && mvtCache)
          ? (typeof gMvtMatchCached === 'function' ? await gMvtMatchCached(mvtCache, u, j.z, j.x, j.y) : await mvtCache.match(u))
          : null;
        if (!hit && !gOffDlCancel) {
          let res = null;
          for (let attempt = 0; attempt < 2 && !gOffDlCancel; attempt++) {
            try {
              res = await offFetchWithTimeout(u, 'cors', false, 9000, gOffDlCtrls);
              if (res.ok || res.status === 204 || res.status === 404) break;
            } catch (err) {
              res = null;
            }
            if (attempt === 0 && !gOffDlCancel) await new Promise(r => setTimeout(r, 180));
          }
          if (res && res.ok && res.body && mvtCache && !gOffDlCancel) {
            await mvtCache.put(u, new Response(res.body, { status: 200, headers: { 'Content-Type': res.contentType || 'application/x-protobuf' } }));
            if (typeof gMvtTrackPut === 'function') gMvtTrackPut(u);
          } else if (!gOffDlCancel && (!res || (res.status !== 204 && res.status !== 404))) {
            gOffActiveDl.fail++;
          }
        }
      } catch (e) { if (!gOffDlCancel) gOffActiveDl.fail++; }
      if (!gOffDlCancel) bump('Vektor karta');
    }
  };
  await Promise.all(Array.from({ length: 6 }, vecWorker));

  // Phase 2: AWS Terrarium DEM z=10 tiles into Cache API 'hike-dem-v1' (offline 2.5D Horizont!)
  let di = 0;
  const demWorker = async () => {
    while (di < demJobs.length && !gOffDlCancel) {
      const j = demJobs[di++];
      const u = G_DEM_URL.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
      try {
        const hit = (!forceUpdate && demCache) ? await demCache.match(u) : null;
        if (!hit && !gOffDlCancel) {
          let res = null;
          for (let attempt = 0; attempt < 2 && !gOffDlCancel; attempt++) {
            try {
              res = await offFetchWithTimeout(u, 'cors', false, 8000, gOffDlCtrls);
              if (res.ok || res.status === 404) break;
            } catch (err) {
              res = null;
            }
            if (attempt === 0 && !gOffDlCancel) await new Promise(r => setTimeout(r, 180));
          }
          if (res && res.ok && res.body && demCache && !gOffDlCancel) {
            await demCache.put(u, new Response(res.body, { status: 200, headers: { 'Content-Type': res.contentType || 'image/png' } }));
          }
        }
      } catch (e) {}
      if (!gOffDlCancel) bump('2.5D reljef');
    }
  };
  if (!gOffDlCancel) await Promise.all(Array.from({ length: 4 }, demWorker));
  } finally {
    offAbortCtrls(gOffDlCtrls);
    const saved = offLoadCountriesMeta();
    const doneCount = gOffActiveDl ? gOffActiveDl.done : 0;
    const failCount = gOffActiveDl ? gOffActiveDl.fail : 0;
    completed = !gOffDlCancel && doneCount >= total && failCount < Math.max(20, Math.floor(total * 0.4));
    if (doneCount >= 1) {
      saved[c.id] = {
        id: c.id,
        name: c.name,
        version: ver,
        downloadedAt: Date.now(),
        vecMaxZ: plan.vecMaxZ,
        demZ: plan.demZ,
        estMb: plan.estMb,
        done: doneCount,
        total,
        partial: !completed
      };
      offSaveCountriesMeta(saved);
    }
    gVecDecodedCache.clear();
    gOffActiveDl = null;
    if (gOffHubOn) offHubRender();
    if (typeof gBeep === 'function') gBeep(completed);
  }
}

function offDeleteCountryAsk(id) {
  const c = HikeMath.WORLD_OFFLINE_CATALOG.find(x => x.id === id);
  if (!c) return;
  sheet('<b>Obrisati offline mapu: ' + esc(c.name) + '?</b><div class="kv">Obrisat će se preuzete vektorske pločice za ovu državu (tvoji markeri, rute, Topo regije i ostale države ostaju sačuvani).</div>' +
    '<div class="row"><button class="red" onclick="offDeleteCountryYes(\'' + id + '\')">Da, obriši</button><button class="gray" onclick="sheet()">Odustani</button></div>');
}

async function offDeleteCountryYes(id) {
  sheet();
  const c = HikeMath.WORLD_OFFLINE_CATALOG.find(x => x.id === id);
  const saved = offLoadCountriesMeta();
  delete saved[id];
  offSaveCountriesMeta(saved);
  // Protect tiles still needed by any other downloaded country
  const keepSuffix = new Set();
  Object.keys(saved).forEach(oid => {
    const oc = HikeMath.WORLD_OFFLINE_CATALOG.find(x => x.id === oid);
    if (!oc) return;
    const op = HikeMath.planCountryOfflineDownload(oc);
    HikeMath.enumerateBboxTiles(oc.bbox, op.vecMinZ, op.vecMaxZ).forEach(t => keepSuffix.add('/' + t.z + '/' + t.x + '/' + t.y + '.pbf'));
  });
  if (c && 'caches' in window) {
    try {
      const mvtCache = await caches.open(G_MVT_CACHE_NAME);
      const plan = HikeMath.planCountryOfflineDownload(c);
      const delSet = new Set();
      HikeMath.enumerateBboxTiles(c.bbox, plan.vecMinZ, plan.vecMaxZ).forEach(t => {
        const sfx = '/' + t.z + '/' + t.x + '/' + t.y + '.pbf';
        if (!keepSuffix.has(sfx)) delSet.add(sfx);
      });
      const keys = await mvtCache.keys();
      for (let i = 0; i < keys.length; i++) {
        const u = keys[i].url;
        const idx = u.indexOf('/planet/');
        if (idx >= 0) {
          const rest = u.slice(idx + 8);
          const slash = rest.indexOf('/');
          const sfx = slash >= 0 ? rest.slice(slash) : '';
          if (delSet.has(sfx)) { await mvtCache.delete(keys[i]); gMvtTrackDelete(u); }
        }
      }
    } catch (e) {}
  }
  gVecDecodedCache.clear();
  if (gOffHubOn) offHubRender();
}

/* ---------- Interactive On-Screen Framing Overlay for OpenTopoMap (Izohipse) ---------- */
function offGetFrameBounds() {
  const box = $('gOffFrameBox');
  const mapEl = $('map');
  if (box && mapEl && gOffFrameOn) {
    const br = box.getBoundingClientRect();
    const mr = mapEl.getBoundingClientRect();
    if (br.width > 20 && br.height > 20 && mr.width > 20) {
      const nw = map.containerPointToLatLng([br.left - mr.left, br.top - mr.top]);
      const se = map.containerPointToLatLng([br.right - mr.left, br.bottom - mr.top]);
      const sw = map.containerPointToLatLng([br.left - mr.left, br.bottom - mr.top]);
      const ne = map.containerPointToLatLng([br.right - mr.left, br.top - mr.top]);
      const south = Math.min(nw.lat, se.lat, sw.lat, ne.lat);
      const north = Math.max(nw.lat, se.lat, sw.lat, ne.lat);
      const west = Math.min(nw.lng, se.lng, sw.lng, ne.lng);
      const east = Math.max(nw.lng, se.lng, sw.lng, ne.lng);
      const midLat = (south + north) / 2;
      return {
        bounds: L.latLngBounds([south, west], [north, east]),
        south, west, north, east,
        widthKm: Math.round((dist({ lat: midLat, lng: west }, { lat: midLat, lng: east }) / 1000) * 10) / 10,
        heightKm: Math.round((dist({ lat: south, lng: (west + east) / 2 }, { lat: north, lng: (west + east) / 2 }) / 1000) * 10) / 10
      };
    }
  }
  const mb = map.getBounds();
  const fb = HikeMath.computeFrameSelectionBounds({ south: mb.getSouth(), west: mb.getWest(), north: mb.getNorth(), east: mb.getEast() });
  return {
    bounds: L.latLngBounds([fb.south, fb.west], [fb.north, fb.east]),
    ...fb
  };
}

function offFrameSync() {
  if (!gOffFrameOn) return;
  const f = offGetFrameBounds();
  offB = f.bounds;
  offZ = Math.round(map.getZoom());
  const choices = offZoomChoices();
  if (!choices.includes(offMaxZ)) offMaxZ = Math.min(16, Math.max(choices[0], offZ < 12 ? 15 : offZ + 2));
  if ($('gOffFrameTag')) $('gOffFrameTag').textContent = 'OKVIR · ' + f.widthKm.toFixed(1) + ' × ' + f.heightKm.toFixed(1) + ' km';
  if ($('ofdNameIn') && !$('ofdNameIn').value.trim()) {
    const autoNm = offAutoTopoRegionName([f.south, f.west, f.north, f.east], OFF_LAYERS[offLayerIdx].lbl, Math.max(8, offZ - 1), offMaxZ);
    $('ofdNameIn').placeholder = 'Naziv (auto: ' + autoNm + ')';
  }
  offRefreshUi();
}

function offFrameDockItems() {
  return [$('ofdLayBtn'), $('ofdZoomBtn'), $('ofdNameBtn'), $('ofdGoBtn'), $('ofdBackBtn')]
    .filter(el => el && el.offsetParent !== null);
}
function offFrameHighlight(delta = 0, explicitIdx = null) {
  document.querySelectorAll('#gOffFrame .g-sel').forEach(el => el.classList.remove('g-sel'));
  if ((typeof gTouchMode !== 'undefined' && gTouchMode) || !gOffFrameOn || gOffFrameFocus !== 'dock') return;
  const items = offFrameDockItems();
  if (!items.length) { gOffFrameDockIdx = 0; return; }
  if (explicitIdx != null) gOffFrameDockIdx = ((explicitIdx % items.length) + items.length) % items.length;
  else gOffFrameDockIdx = ((gOffFrameDockIdx + delta) % items.length + items.length) % items.length;
  const el = items[gOffFrameDockIdx];
  if (el) {
    el.classList.add('g-sel');
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
  }
}
function offFrameKey(k, fast = false) {
  if (!gOffFrameOn) return;
  if (k === 'zin') {
    gBeep(false);
    map.zoomIn(1);
    setTimeout(() => { if (typeof offFrameSync === 'function') offFrameSync(); }, 180);
    return;
  }
  if (k === 'zout') {
    gBeep(false);
    map.zoomOut(1);
    setTimeout(() => { if (typeof offFrameSync === 'function') offFrameSync(); }, 180);
    return;
  }
  if (gOffFrameFocus === 'dock') {
    if (k === 'back') {
      gBeep(false);
      gOffFrameFocus = 'map';
      offFrameHighlight();
      return;
    }
    if (k === 'left' || k === 'up') { gBeep(false); offFrameHighlight(-1); return; }
    if (k === 'right' || k === 'down') { gBeep(false); offFrameHighlight(1); return; }
    if (k === 'ok') {
      const items = offFrameDockItems();
      const el = items[gOffFrameDockIdx];
      gBeep(true);
      if (el) el.click();
      return;
    }
    return;
  }
  if (k === 'back') { gBeep(false); offCloseFrame(true); return; }
  if (k === 'up' || k === 'down' || k === 'left' || k === 'right') {
    gBeep(false);
    gPanDir(k === 'left' ? -1 : k === 'right' ? 1 : 0, k === 'up' ? -1 : k === 'down' ? 1 : 0, fast);
    setTimeout(() => { if (typeof offFrameSync === 'function') offFrameSync(); }, 160);
    return;
  }
  if (k === 'ok') {
    gBeep(true);
    gOffFrameFocus = 'dock';
    const items = offFrameDockItems();
    const goIdx = items.indexOf($('ofdGoBtn'));
    offFrameHighlight(0, goIdx >= 0 ? goIdx : 0);
  }
}

function offStartFrame() {
  if (gOffHubOn) { gOffHubOn = false; $('gOffHub').classList.remove('on'); }
  gOffFrameOn = true;
  gOffFrameDidDl = false;
  gOffFrameFocus = 'map';
  gOffFrameDockIdx = 3;
  locLock = false;
  // Auto-show OpenTopoMap while framing if currently on Vector or Satellite so contours are clearly visible
  gOffFramePrevLayIdx = gLayIdx;
  if (gLayers[gLayIdx] && gLayers[gLayIdx].layer !== topo && gLayers[gLayIdx].layer !== street) {
    const tIdx = gLayers.findIndex(x => x.layer === topo);
    if (tIdx >= 0 && tIdx !== gLayIdx) {
      map.removeLayer(gLayers[gLayIdx].layer);
      gLayIdx = tIdx;
      map.addLayer(gLayers[gLayIdx].layer);
      if (trailsOn) trails.bringToFront();
    }
  }
  document.body.classList.add('off-ui-on');
  $('gOffFrame').classList.add('on');
  if ($('gOffFrameSub')) {
    $('gOffFrameSub').textContent = (typeof gTouchMode === 'undefined' || gTouchMode)
      ? 'Pomjeri i zumiraj kartu da planina stane u okvir · sa izohipsama'
      : '▲▼◄► pomjeri · +/− zum · OK opcije/preuzmi · NAZAD nazad';
  }
  if ($('ofdNameIn')) $('ofdNameIn').value = '';
  map.on('move', offFrameSync);
  map.on('zoom', offFrameSync);
  if ($('gOffFrameProg')) $('gOffFrameProg').textContent = '';
  offFrameSync();
  offFrameHighlight();
  gUpdateCross(); gTickHud();
}

function offCloseFrame(reopenHub = false) {
  if (gOffFrameBusy) { cancel = true; idxCancel = true; offAbortCtrls(gOffFrameCtrls); }
  gOffFrameOn = false;
  gOffFrameFocus = 'map';
  document.querySelectorAll('#gOffFrame .g-sel').forEach(el => el.classList.remove('g-sel'));
  $('gOffFrame').classList.remove('on');
  map.off('move', offFrameSync);
  map.off('zoom', offFrameSync);
  if (!gOffFrameDidDl && gOffFramePrevLayIdx >= 0 && gOffFramePrevLayIdx < gLayers.length && gOffFramePrevLayIdx !== gLayIdx) {
    map.removeLayer(gLayers[gLayIdx].layer);
    gLayIdx = gOffFramePrevLayIdx;
    map.addLayer(gLayers[gLayIdx].layer);
    if (trailsOn) trails.bringToFront();
  } else if (gOffFrameDidDl) {
    try { localStorage.setItem('hike_lay_idx', String(gLayIdx)); } catch (e) {}
  }
  gOffFramePrevLayIdx = -1;
  if (reopenHub) offOpen();
  else { document.body.classList.remove('off-ui-on'); gUpdateCross(); gTickHud(); }
}

function offCycleLayer() { offLayerIdx = (offLayerIdx + 1) % OFF_LAYERS.length; offRefreshUi(); }
function offCycleZoom() {
  const arr = offZoomChoices(), i = arr.indexOf(offMaxZ);
  offMaxZ = arr[(i + 1) % arr.length];
  offRefreshUi();
}
function offToggleNames() { offSaveNames = !offSaveNames; offRefreshUi(); }
function offRefreshUi() {
  if ($('ofdLayBtn')) $('ofdLayBtn').textContent = 'Sloj: ' + OFF_LAYERS[offLayerIdx].lbl + ' ↻';
  if ($('ofdZoomBtn')) $('ofdZoomBtn').textContent = 'Zoom ' + offMaxZ + ' ↻';
  if ($('ofdNameBtn')) $('ofdNameBtn').textContent = 'Imena: ' + (offSaveNames ? 'DA ✓' : 'NE ✗');
  offEst();
  if (typeof gTouchMode !== 'undefined' && !gTouchMode && gOffFrameOn && gOffFrameFocus === 'dock') {
    offFrameHighlight(0, gOffFrameDockIdx);
  }
}
const offJobs = () => { const l = OFF_LAYERS[offLayerIdx].id; return jobs(l === 'both' ? ['topo', 'street'] : [l], Math.max(8, offZ - 1), offMaxZ); };
function offEst() {
  if (!offB) return;
  const l = OFF_LAYERS[offLayerIdx].id;
  const maxList = l === 'both' ? [LAY.topo.max, LAY.street.max] : [LAY[l].max];
  const n = HikeMath.estimateTileCount({ south: offB.getSouth(), west: offB.getWest(), north: offB.getNorth(), east: offB.getEast() }, Math.max(8, offZ - 1), offMaxZ, maxList);
  const el = $('gOffFrameEst');
  if (el) {
    el.innerHTML = 'Pločica u okviru: <b>' + nf(n) + '</b> · ≈ <b>' + (n * 0.022).toFixed(1) + ' MB</b>' +
      (n > 3000 ? ' <span class="warn">– previše (max 3000), zumiraj kartu (+) ili smanji Zoom</span>' : '');
  }
}
async function offGo() {
  if (gOffFrameBusy) {
    cancel = true;
    idxCancel = true;
    offAbortCtrls(gOffFrameCtrls);
    return;
  }
  offFrameSync();
  const snap = offGetFrameBounds();
  const minZ = Math.max(8, offZ - 1);
  const maxZ = offMaxZ;
  const layerObj = OFF_LAYERS[offLayerIdx];
  const J = offJobs();
  const prog = $('gOffFrameProg');
  if (J.length > 3000) {
    if (prog) prog.innerHTML = '<span style="color:#fca5a5">Previše pločica (' + nf(J.length) + ' > 3000). Uvećaj kartu (+) ili smanji Zoom.</span>';
    if (typeof gBeep === 'function') gBeep(false);
    return;
  }
  gOffFrameBusy = true;
  const goBtn = $('ofdGoBtn');
  if (goBtn) goBtn.innerHTML = gIco('stop', 'xs') + ' Prekini';
  cancel = false; let done = 0, fail = 0; if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if (prog) prog.textContent = 'Pokrećem preuzimanje (' + J.length + ' pločica)…';
  const total = J.length;
  try {
    const worker = async () => {
      while (J.length && !cancel) {
        const j = J.pop(), key = j.id + '/' + j.z + '/' + j.x + '/' + j.y;
        if (!(await dbGet('tiles', key))) {
          try {
            const res = await offFetchWithTimeout(L.Util.template(LAY[j.id].url, j), '', true, 9000, gOffFrameCtrls);
            if (!res.ok || !res.body) throw 0;
            await dbSet('tiles', key, res.body);
            if (!cancel) await new Promise(r => setTimeout(r, 45));
          } catch (e) { if (!cancel) fail++; }
        }
        if (!cancel) {
          done++;
          if ((done % 6 === 0 || done >= total) && prog) {
            prog.textContent = 'Preuzeto ' + done + '/' + total + ' (' + Math.min(100, Math.round((done / total) * 100)) + '%)' + (fail ? ' · greške: ' + fail : '');
          }
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (offSaveNames && !cancel) {
      const ri = await indexBounds(offB, (d, t) => { if (prog) prog.textContent = 'Spremam imena: polje ' + d + '/' + t; });
      if (ri === null && prog) prog.textContent = 'Imena se već spremaju u pozadini.';
    }
    const savedCount = Math.max(0, total - fail);
    if (!cancel && savedCount > 0) {
      gOffFrameDidDl = true;
      const boundsArr = [snap.south, snap.west, snap.north, snap.east];
      const typedName = ($('ofdNameIn') && $('ofdNameIn').value || '').trim();
      const regName = typedName || offAutoTopoRegionName(boundsArr, layerObj.lbl, minZ, maxZ);
      const regs = offLoadTopoRegions();
      regs.unshift({
        id: 'topo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: regName,
        layerId: layerObj.id,
        layerLbl: layerObj.lbl,
        minZ,
        maxZ,
        bounds: boundsArr,
        widthKm: snap.widthKm,
        heightKm: snap.heightKm,
        tileCount: savedCount,
        estMb: Math.max(0.1, Math.round(savedCount * 0.022 * 10) / 10),
        createdAt: Date.now()
      });
      offSaveTopoRegions(regs);
      if ($('ofdNameIn')) $('ofdNameIn').value = '';
    }
    if (prog) prog.innerHTML = cancel ? 'Prekinuto.' : '<b>✓ Gotovo</b> – ' + savedCount + ' Topo pločica spremljeno u listu' + (fail ? ', ' + fail + ' neuspjelo' : '') + '.';
  } finally {
    offAbortCtrls(gOffFrameCtrls);
    gOffFrameBusy = false;
    if (goBtn) goBtn.innerHTML = gIco('download', 'xs') + ' Preuzmi uokvireno';
  }
}
function offClearAsk() {
  sheet('<b>Obrisati sve Topo/Street offline regije?</b><div class="kv">Obrisat će se sve preuzete OpenTopoMap/Street pločice (vektorske države ostaju sačuvane).</div>' +
    '<div class="row"><button class="red" onclick="offClearYes()">Da, obriši sve</button><button class="gray" onclick="sheet()">Ne, nazad</button></div>');
}
async function offClearYes() { await idb('tiles', 'readwrite', o => o.clear()); offSaveTopoRegions([]); sheet(); if ($('gOffFrameProg')) $('gOffFrameProg').innerHTML = '<span style="color:#86efac">✓ Sve Topo/Street offline regije obrisane.</span>'; if (gOffHubOn) offHubRender(); }

