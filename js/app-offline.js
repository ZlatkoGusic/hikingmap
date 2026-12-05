// Hiking mapa — Alpska Topo Offline Maps Hub (Countries, Sub-Regions & Alpska Topo Frame)
/* ---------- Offline Mape (Isključivo Alpska Topo: Države, Regije i Topo okvir) ---------- */
const G_OFF_ALP_COUNTRIES_KEY = 'hike_off_alptopo_v1';
const G_OFF_TOPO_REGIONS_KEY = 'hike_off_topo_regions_v1';
const G_OFF_FONT_CACHE_NAME = (typeof G_AT_FONT_CACHE_NAME !== 'undefined') ? G_AT_FONT_CACHE_NAME : 'hike-fonts-v1';
const G_OFF_FONT_CSS_URL = (typeof G_AT_FONT_CSS_URL !== 'undefined')
  ? G_AT_FONT_CSS_URL
  : 'https://fonts.googleapis.com/css2?family=Noto+Sans:wght@500;600;700&family=Noto+Serif:ital,wght@1,500;1,600&display=swap';
const G_DEM_URL = (typeof G_AT_DEM_SOURCE !== 'undefined' && G_AT_DEM_SOURCE.url)
  ? G_AT_DEM_SOURCE.url
  : 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const G_OFF_FRAME_MAX_TILES = 18000;

let offB, offZ, cancel = false;
let gOffHubOn = false, gOffFrameOn = false, gOffHubTab = 'alptopo';
let gOffCont = null, gOffCountry = null, gOffQuery = '', gOffHubIdx = 0;
let gOffLatestVer = '', gOffLatestDateTxt = '';
let gOffActiveDl = null, gOffDlCancel = false, gOffDlMode = 'pause';
let gOffThrottleUntil = 0;
let gOffFramePreset = 'full', gOffFramePrevLayIdx = -1, gOffFrameBusy = false, gOffFrameDidDl = false;
let gOffFrameCancel = false, gOffFrameMode = 'pause', gOffFrameActiveRegId = null;
let gOffFrameFocus = 'map', gOffFrameDockIdx = 0;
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
      const retryAfter = parseInt((r.headers && r.headers.get('retry-after')) || '0', 10) || 0;
      if (!r.ok) return { ok: false, status: r.status, retryAfter, body: null, contentType: '' };
      const ct = r.headers.get('content-type') || 'application/octet-stream';
      const body = asBlob ? await r.blob() : await r.arrayBuffer();
      return { ok: true, status: r.status, retryAfter: 0, body, contentType: ct };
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

async function offSleepCancellable(ms, isCancelled) {
  const step = 120;
  let rem = Math.max(0, ms);
  while (rem > 0) {
    if (isCancelled && isCancelled()) return;
    const chunk = Math.min(step, rem);
    await new Promise(r => setTimeout(r, chunk));
    rem -= chunk;
  }
}

// Resilient tile downloader with exponential backoff + shared HTTP 429/503 throttle gate
async function offFetchWithRetry(url, opts = {}) {
  const mode = opts.mode !== undefined ? opts.mode : 'cors';
  const asBlob = !!opts.asBlob;
  const timeoutMs = opts.timeoutMs || 9000;
  const ctrlSet = opts.ctrlSet || gOffDlCtrls;
  const isCancelled = opts.isCancelled || (() => gOffDlCancel);
  const delays = [0, 450, 1100, 2400];
  let lastRes = null;

  for (let attempt = 0; attempt < delays.length; attempt++) {
    if (isCancelled()) return null;
    if (attempt > 0) await offSleepCancellable(delays[attempt] + Math.floor(Math.random() * 180), isCancelled);
    if (isCancelled()) return null;

    // Honor shared cooldown if another worker just received HTTP 429 / 503
    const waitThrottle = gOffThrottleUntil - Date.now();
    if (waitThrottle > 0) {
      await offSleepCancellable(waitThrottle, isCancelled);
      if (isCancelled()) return null;
    }

    try {
      const res = await offFetchWithTimeout(url, mode, asBlob, timeoutMs, ctrlSet);
      lastRes = res;
      if (res.ok || res.status === 204 || res.status === 404) return res;
      if (res.status === 429 || res.status === 503) {
        const raMs = res.retryAfter > 0 ? Math.min(8000, res.retryAfter * 1000) : Math.min(5000, 900 * (attempt + 1));
        gOffThrottleUntil = Math.max(gOffThrottleUntil, Date.now() + raMs);
        if (typeof opts.onThrottle === 'function') opts.onThrottle(res.status);
        await offSleepCancellable(raMs, isCancelled);
      }
    } catch (e) {
      lastRes = null;
    }
  }
  return lastRes;
}

function offLoadAlpCountriesMeta() {
  try { return JSON.parse(localStorage.getItem(G_OFF_ALP_COUNTRIES_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function offSaveAlpCountriesMeta(obj) {
  try { localStorage.setItem(G_OFF_ALP_COUNTRIES_KEY, JSON.stringify(obj || {})); } catch (e) {}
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

function offAutoAlpFrameName(boundsArr, presetId) {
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
  const presetObj = HikeMath.ALPTOPO_OFFLINE_PRESETS.find(p => p.id === presetId) || HikeMath.ALPTOPO_OFFLINE_PRESETS[0];
  return base + ' · ' + (presetObj.shortLabel || ('Z' + presetObj.vecMaxZ + ' + DEM Z' + presetObj.demMaxZ));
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
function offPresetShortLabel(presetId) {
  const p = HikeMath.ALPTOPO_OFFLINE_PRESETS.find(x => x.id === presetId) || HikeMath.ALPTOPO_OFFLINE_PRESETS[0];
  return p.shortLabel || ('Z' + p.vecMaxZ + ' + DEM Z' + p.demMaxZ);
}
function offFormatMb(val) {
  const n = Number(val) || 0;
  return n < 10 ? n.toFixed(1) : String(Math.round(n));
}

function offMenuSubtitle() {
  const savedAlp = offLoadAlpCountriesMeta();
  const alpList = Object.values(savedAlp).filter(x => x && x.id);
  const frames = offLoadTopoRegions();
  const cur = offDetectCurrentCountry();
  if (alpList.length || frames.length) {
    const hasUpd = gOffLatestVer && alpList.some(x => !x.partial && x.version && x.version !== gOffLatestVer);
    if (hasUpd) return '✓ Alpska Topo · 🔄 Ažuriranje';
    const parts = [];
    if (alpList.length) parts.push(alpList.length + (alpList.length === 1 ? ' mapa' : ' mape'));
    if (frames.length) parts.push(frames.length + (frames.length === 1 ? ' okvir' : ' okvira'));
    if (cur && savedAlp[cur.id] && !savedAlp[cur.id].partial) {
      return '✓ ' + cur.name + ' · Alpska Topo';
    }
    return '✓ ' + parts.join(' · ') + ' · Alpska';
  }
  if (cur) return 'Alpska Topo · ' + cur.name;
  return 'Alpska Topo · Države, regije i okvir';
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

function offClearAlpMemoryCaches() {
  if (typeof gVecDecodedCache !== 'undefined') gVecDecodedCache.clear();
  if (typeof gAtDemElevCache !== 'undefined') gAtDemElevCache.clear();
  if (typeof gAtDemInfoCache !== 'undefined') gAtDemInfoCache.clear();
  if (typeof gAtBaseTileCache !== 'undefined') {
    if (typeof gAtReleaseCanvas === 'function') {
      for (const cv of gAtBaseTileCache.values()) gAtReleaseCanvas(cv);
    }
    gAtBaseTileCache.clear();
  }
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
function offSyncTabButtons() {
  if ($('ohTabAlp')) {
    $('ohTabAlp').classList.toggle('on', gOffHubTab === 'alptopo');
    $('ohTabAlp').setAttribute('aria-selected', gOffHubTab === 'alptopo' ? 'true' : 'false');
  }
  if ($('ohTabFrame')) {
    $('ohTabFrame').classList.remove('on');
    $('ohTabFrame').setAttribute('aria-selected', 'false');
  }
}

function offOpen() {
  gOffHubOn = true;
  gOffHubTab = 'alptopo';
  gOffHubIdx = 0;
  if (gOffFrameOn) offCloseFrame(false);
  document.body.classList.add('off-ui-on');
  $('gOffHub').classList.add('on');
  offSyncTabButtons();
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
  gOffHubTab = 'alptopo';
  gOffCont = null;
  gOffCountry = null;
  gOffHubIdx = 0;
  offSyncTabButtons();
  offHubRender();
}
function offOpenCountryRegions(countryId) {
  gOffCountry = countryId || null;
  gOffQuery = '';
  gOffHubIdx = 2;
  offHubRender();
}

function offEnsureAlpTopoLayer() {
  const aIdx = typeof alptopo !== 'undefined' ? gLayers.findIndex(x => x.layer === alptopo) : -1;
  if (aIdx >= 0 && aIdx !== gLayIdx) {
    map.removeLayer(gLayers[gLayIdx].layer);
    gLayIdx = aIdx;
    map.addLayer(gLayers[gLayIdx].layer);
    try { localStorage.setItem('hike_lay_idx', String(gLayIdx)); } catch (e) {}
    if (trailsOn) trails.bringToFront();
  }
}

function offSwitchToAlpTopo(itemId) {
  const item = itemId ? HikeMath.findAlpTopoItem(itemId) : null;
  offEnsureAlpTopoLayer();
  offHubClose();
  if (item && Array.isArray(item.bbox)) {
    locLock = false;
    const maxZ = item.parentId ? 12 : 11;
    map.fitBounds([[item.bbox[0], item.bbox[1]], [item.bbox[2], item.bbox[3]]], { padding: [16, 16], maxZoom: maxZ });
  }
  gUpdateCross(); gTickHud();
}

function offShowTopoRegion(regId) {
  const reg = offLoadTopoRegions().find(r => r.id === regId);
  if (!reg) return;
  if (reg.kind === 'alptopo' || !reg.layerId) {
    offEnsureAlpTopoLayer();
  } else {
    const targetLayer = reg.layerId === 'street' ? street : topo;
    const idx = gLayers.findIndex(x => x.layer === targetLayer);
    if (idx >= 0 && idx !== gLayIdx) {
      map.removeLayer(gLayers[gLayIdx].layer);
      gLayIdx = idx;
      map.addLayer(gLayers[gLayIdx].layer);
      try { localStorage.setItem('hike_lay_idx', String(gLayIdx)); } catch (e) {}
      if (trailsOn) trails.bringToFront();
    }
  }
  offHubClose();
  locLock = false;
  map.fitBounds([[reg.bounds[0], reg.bounds[1]], [reg.bounds[2], reg.bounds[3]]], { padding: [18, 18], maxZoom: 13 });
  gUpdateCross(); gTickHud();
}

function offCollectKeepTileSets(skipAlpId, skipFrameId) {
  const keepMvt = new Set();
  const keepDem = new Set();
  const savedAlp = offLoadAlpCountriesMeta();
  Object.keys(savedAlp).forEach(oid => {
    if (oid === skipAlpId) return;
    const item = HikeMath.findAlpTopoItem(oid);
    if (!item) return;
    const om = savedAlp[oid] || {};
    const op = HikeMath.planAlpTopoCountryDownload(item, { preset: om.preset || 'full' });
    HikeMath.enumerateBboxTiles(item.bbox, op.vecMinZ, op.vecMaxZ).forEach(t => keepMvt.add('/' + t.z + '/' + t.x + '/' + t.y + '.pbf'));
    HikeMath.enumerateBboxTilesWithHalo(item.bbox, op.demMinZ, op.demMaxZ, op.demHalo).forEach(t => keepDem.add(G_DEM_URL.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y)));
  });
  const frames = offLoadTopoRegions();
  for (let i = 0; i < frames.length; i++) {
    const fr = frames[i];
    if (!fr || fr.id === skipFrameId || fr.kind !== 'alptopo' || !Array.isArray(fr.bounds)) continue;
    const fp = HikeMath.planAlpTopoCountryDownload({ id: fr.id, name: fr.name, bbox: fr.bounds }, { preset: fr.preset || 'full' });
    if (!fp) continue;
    HikeMath.enumerateBboxTiles(fr.bounds, fp.vecMinZ, fp.vecMaxZ).forEach(t => keepMvt.add('/' + t.z + '/' + t.x + '/' + t.y + '.pbf'));
    HikeMath.enumerateBboxTilesWithHalo(fr.bounds, fp.demMinZ, fp.demMaxZ, fp.demHalo).forEach(t => keepDem.add(G_DEM_URL.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y)));
  }
  return { keepMvt, keepDem };
}

async function offPurgeAlpTilesForBbox(bbox, presetId, skipAlpId, skipFrameId) {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !('caches' in window)) return;
  const { keepMvt, keepDem } = offCollectKeepTileSets(skipAlpId, skipFrameId);
  try {
    const plan = HikeMath.planAlpTopoCountryDownload({ id: 'del', name: 'del', bbox }, { preset: presetId || 'full' });
    if (!plan) return;
    const mvtCache = await caches.open(G_MVT_CACHE_NAME);
    const delMvt = new Set();
    HikeMath.enumerateBboxTiles(bbox, plan.vecMinZ, plan.vecMaxZ).forEach(t => {
      const sfx = '/' + t.z + '/' + t.x + '/' + t.y + '.pbf';
      if (!keepMvt.has(sfx)) delMvt.add(sfx);
    });
    const mKeys = await mvtCache.keys();
    for (let i = 0; i < mKeys.length; i++) {
      const u = mKeys[i].url;
      const idx = u.indexOf('/planet/');
      if (idx >= 0) {
        const rest = u.slice(idx + 8);
        const slash = rest.indexOf('/');
        const sfx = slash >= 0 ? rest.slice(slash) : '';
        if (delMvt.has(sfx)) {
          await mvtCache.delete(mKeys[i]);
          if (typeof gMvtTrackDelete === 'function') gMvtTrackDelete(u);
        }
      }
    }
    const demCache = await caches.open(G_DEM_CACHE_NAME);
    const demTiles = HikeMath.enumerateBboxTilesWithHalo(bbox, plan.demMinZ, plan.demMaxZ, plan.demHalo);
    for (let i = 0; i < demTiles.length; i++) {
      const t = demTiles[i];
      const du = G_DEM_URL.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y);
      if (!keepDem.has(du)) await demCache.delete(du);
    }
  } catch (e) {}
}

function offDeleteTopoRegionAsk(regId) {
  const reg = offLoadTopoRegions().find(r => r.id === regId);
  if (!reg) return;
  sheet('<b>Obrisati offline okvir: ' + esc(reg.name) + '?</b><div class="kv">Brišu se samo pločice ovog okvira (≈ ' + offFormatMb(reg.estMb) + ' MB) koje ne dijele druge preuzete države ili regije.</div>' +
    '<div class="row"><button class="red" onclick="offDeleteTopoRegionYes(\'' + regId + '\')">Da, obriši</button><button class="gray" onclick="sheet()">Odustani</button></div>');
}

async function offDeleteTopoRegionYes(regId) {
  sheet();
  const regs = offLoadTopoRegions();
  const target = regs.find(r => r.id === regId);
  const remaining = regs.filter(r => r.id !== regId);
  offSaveTopoRegions(remaining);
  if (target) {
    if (target.kind === 'alptopo') {
      await offPurgeAlpTilesForBbox(target.bounds, target.preset || 'full', null, regId);
    } else if (typeof HikeMath !== 'undefined' && HikeMath.computeDeletableTopoTileKeys) {
      // Legacy cleanup if user had old raster Topo frames saved previously
      try {
        const legacyRem = remaining.filter(r => r.kind !== 'alptopo');
        const delKeys = HikeMath.computeDeletableTopoTileKeys(target, legacyRem, { topo: LAY.topo.max, street: LAY.street.max });
        if (delKeys.length) {
          await idb('tiles', 'readwrite', o => {
            for (let i = 0; i < delKeys.length; i++) o.delete(delKeys[i]);
          });
        }
      } catch (e) {}
    }
  }
  offClearAlpMemoryCaches();
  if (gOffHubOn) offHubRender();
}

function offRenderTopoRegionCard(reg) {
  const isAlp = reg.kind === 'alptopo';
  const isActive = gOffActiveDl && gOffActiveDl.kind === 'frame' && gOffActiveDl.id === reg.id;
  const partialPct = (reg.partial && reg.total) ? Math.min(99, Math.round((reg.done / reg.total) * 100)) : 0;
  const dims = (reg.widthKm && reg.heightKm) ? (reg.widthKm.toFixed(1) + ' × ' + reg.heightKm.toFixed(1) + ' km · ') : '';
  const presetTag = isAlp ? (' · ' + offPresetShortLabel(reg.preset || 'full')) : '';
  const tilesTag = reg.tileCount ? (nf(reg.tileCount) + ' pločica · ') : '';
  const sub = dims + tilesTag + '≈ ' + offFormatMb(reg.estMb) + ' MB' + presetTag;
  const badge = isActive
    ? '<span class="ohBadge upd">Preuzimanje…</span>'
    : (reg.partial
      ? '<span class="ohBadge upd">' + gIco('pause', 'xs') + ' Pauzirano (' + partialPct + '%)</span>'
      : '<span class="ohBadge ok">' + gIco('check', 'xs') + (isAlp ? ' Okvir · Alpska' : ' Okvir') + '</span>');

  let progHtml = '';
  if (isActive) {
    const pct = gOffActiveDl.total ? Math.min(100, Math.round((gOffActiveDl.done / gOffActiveDl.total) * 100)) : 0;
    progHtml = '<div class="ohProg"><div class="ohMeta" id="ohDlMsg">' + esc(gOffActiveDl.msg) + ' (' + pct + '%)</div>' +
      '<div class="ohBar"><i id="ohDlFill" style="width:' + pct + '%"></i></div></div>';
  } else if (reg.partial && partialPct > 0) {
    progHtml = '<div class="ohProg"><div class="ohMeta">Sačuvano ' + partialPct + '% (' + nf(reg.done) + '/' + nf(reg.total) + ' pločica)</div>' +
      '<div class="ohBar"><i style="width:' + partialPct + '%;background:linear-gradient(90deg,#d97706,#fbbf24)"></i></div></div>';
  }

  let actsHtml = '';
  if (isActive) {
    actsHtml = '<button class="ohBtn upd" onclick="offPauseCountryDl()">' + gIco('pause', 'xs') + ' Pauziraj</button>' +
      '<button class="ohBtn red" onclick="offCancelCountryDl()">' + gIco('x', 'xs') + ' Otkaži</button>';
  } else if (reg.partial && isAlp) {
    actsHtml = '<button class="ohBtn" onclick="offResumeAlpFrame(\'' + reg.id + '\')">' + gIco('play', 'xs') + ' Nastavi</button>' +
      '<button class="ohBtn red" onclick="offDeleteTopoRegionAsk(\'' + reg.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
  } else {
    actsHtml = '<button class="ohBtn" onclick="offShowTopoRegion(\'' + reg.id + '\')">' + gIco('mountain', 'xs') + ' Otvori</button>' +
      '<button class="ohBtn red" onclick="offDeleteTopoRegionAsk(\'' + reg.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
  }

  return '<div class="ohCard">' +
    '<div class="ohRowTop"><div class="ohName">' + esc(reg.name) + badge + '</div></div>' +
    '<div class="ohMeta">' + sub + '</div>' +
    progHtml +
    '<div class="ohActs">' + actsHtml + '</div>' +
  '</div>';
}

function offRenderAlpItemCard(item, savedAlp, opts = {}) {
  const isRec = !!opts.isRec;
  const allowDrill = opts.allowDrill !== false;
  const regions = (!item.parentId && allowDrill && HikeMath.getCountryRegions) ? HikeMath.getCountryRegions(item.id) : [];
  const hasRegions = regions.length > 0;
  const meta = savedAlp[item.id];
  const preset = (meta && meta.preset) ? meta.preset : 'full';
  const plan = HikeMath.planAlpTopoCountryDownload(item, { preset });
  const isActive = gOffActiveDl && gOffActiveDl.kind === 'alptopo' && gOffActiveDl.id === item.id;
  const hasUpd = !!(meta && !meta.partial && gOffLatestVer && meta.version && meta.version !== gOffLatestVer);
  const partialPct = (meta && meta.partial && meta.total) ? Math.min(99, Math.round((meta.done / meta.total) * 100)) : 0;

  // Count how many sub-regions of this country are already downloaded
  let savedRegCnt = 0;
  let activeReg = null;
  if (hasRegions) {
    for (let i = 0; i < regions.length; i++) {
      const rm = savedAlp[regions[i].id];
      if (rm && !rm.partial) savedRegCnt++;
      if (gOffActiveDl && gOffActiveDl.kind === 'alptopo' && gOffActiveDl.id === regions[i].id) activeReg = regions[i];
    }
  }

  const badge = isActive
    ? '<span class="ohBadge upd">Preuzimanje…</span>'
    : (activeReg
      ? '<span class="ohBadge upd">Skida: ' + esc(activeReg.name) + '</span>'
      : (meta
        ? (meta.partial
            ? '<span class="ohBadge upd">' + gIco('pause', 'xs') + ' Pauzirano' + (partialPct ? ' (' + partialPct + '%)' : '') + '</span>'
            : (hasUpd ? '<span class="ohBadge upd">' + gIco('refresh', 'xs') + ' Novo</span>' : '<span class="ohBadge ok">' + gIco('check', 'xs') + ' Offline</span>'))
        : (savedRegCnt > 0 ? '<span class="ohBadge ok">' + gIco('check', 'xs') + ' ' + savedRegCnt + '/' + regions.length + ' reg.</span>' : '')));

  const parentCountry = (item.parentId && !opts.hideParent) ? HikeMath.WORLD_OFFLINE_CATALOG.find(x => x.id === item.parentId) : null;
  const contObj = HikeMath.WORLD_OFFLINE_CONTINENTS.find(x => x.id === item.cont);
  const prefix = parentCountry ? (parentCountry.name + ' · ') : (contObj && !opts.hideCont ? (contObj.name + ' · ') : '');
  const zoomTag = 'Vektor Z6–' + (meta && meta.vecMaxZ ? meta.vecMaxZ : plan.vecMaxZ) + ' + DEM Z' + (meta && meta.demMaxZ ? meta.demMaxZ : plan.demMaxZ);
  const sub = meta
    ? (prefix + nf(meta.total || plan.totalTiles) + ' pločica · ≈ ' + offFormatMb(meta.estMb || plan.estMb) + ' MB · ' + zoomTag + ' · ' + offFormatVerDate(meta.version))
    : (prefix + nf(plan.totalTiles) + ' pločica · ≈ ' + offFormatMb(plan.estMb) + ' MB · ' + zoomTag);
  const descHtml = item.desc ? '<div class="ohDesc">' + esc(item.desc) + '</div>' : '';

  let progHtml = '';
  if (isActive) {
    const pct = gOffActiveDl.total ? Math.min(100, Math.round((gOffActiveDl.done / gOffActiveDl.total) * 100)) : 0;
    progHtml = '<div class="ohProg"><div class="ohMeta" id="ohDlMsg">' + esc(gOffActiveDl.msg) + ' (' + pct + '%)</div>' +
      '<div class="ohBar"><i id="ohDlFill" style="width:' + pct + '%"></i></div></div>';
  } else if (meta && meta.partial && partialPct > 0) {
    progHtml = '<div class="ohProg"><div class="ohMeta">Sačuvano ' + partialPct + '% (' + nf(meta.done) + '/' + nf(meta.total) + ' pločica)</div>' +
      '<div class="ohBar"><i style="width:' + partialPct + '%;background:linear-gradient(90deg,#d97706,#fbbf24)"></i></div></div>';
  }

  let actsHtml = '';
  if (isActive) {
    actsHtml = '<button class="ohBtn upd" onclick="offPauseCountryDl()">' + gIco('pause', 'xs') + ' Pauziraj</button>' +
      '<button class="ohBtn red" onclick="offCancelCountryDl()">' + gIco('x', 'xs') + ' Otkaži</button>';
  } else if (hasRegions) {
    actsHtml = '<button class="ohBtn" onclick="offOpenCountryRegions(\'' + item.id + '\')">' + gIco('layers', 'xs') + ' Regije (' + regions.length + ') ›</button>';
    if (meta && !meta.partial) {
      actsHtml += '<button class="ohBtn sec" onclick="offSwitchToAlpTopo(\'' + item.id + '\')">' + gIco('mountain', 'xs') + ' Otvori</button>' +
        '<button class="ohBtn red" onclick="offDeleteAlpCountryAsk(\'' + item.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
    } else if (meta && meta.partial) {
      actsHtml += '<button class="ohBtn sec" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('play', 'xs') + ' Nastavi</button>';
    } else {
      actsHtml += '<button class="ohBtn sec" onclick="offAskAlpDownload(\'' + item.id + '\',false,\'full\')">' + gIco('download', 'xs') + ' Cijela (~' + offFormatMb(plan.estMb) + ' MB)</button>';
    }
  } else if (meta && !meta.partial) {
    actsHtml =
      (hasUpd ? '<button class="ohBtn upd" onclick="offAskAlpDownload(\'' + item.id + '\',true,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' Ažuriraj</button>' : '') +
      '<button class="ohBtn" onclick="offSwitchToAlpTopo(\'' + item.id + '\')">' + gIco('mountain', 'xs') + ' Otvori</button>' +
      '<button class="ohBtn sec" onclick="offAskAlpDownload(\'' + item.id + '\',true,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' Osvježi</button>' +
      '<button class="ohBtn red" onclick="offDeleteAlpCountryAsk(\'' + item.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
  } else if (meta && meta.partial) {
    actsHtml = '<button class="ohBtn" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('play', 'xs') + ' Nastavi</button>' +
      '<button class="ohBtn red" onclick="offDeleteAlpCountryAsk(\'' + item.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
  } else {
    actsHtml = '<button class="ohBtn" onclick="offAskAlpDownload(\'' + item.id + '\',false,\'full\')">' + gIco('download', 'xs') + ' Preuzmi (~' + offFormatMb(plan.estMb) + ' MB)</button>';
  }

  const displayName = opts.titlePrefix ? (opts.titlePrefix + item.name) : item.name;
  return '<div class="ohCard' + (isRec ? ' rec' : '') + '">' +
    (isRec ? '<div class="ohSecTitle ohSecIco ohRecLbl">' + gIco('pin', 'xs') + ' Preporučeno · Alpska Topo</div>' : '') +
    '<div class="ohRowTop"><div class="ohName">' + esc(displayName) + badge + '</div></div>' +
    descHtml +
    '<div class="ohMeta">' + sub + '</div>' +
    progHtml +
    '<div class="ohActs">' + actsHtml + '</div>' +
  '</div>';
}

function offHubRender() {
  const body = $('ohBody');
  if (!body) return;
  const savedAlp = offLoadAlpCountriesMeta();
  const savedItems = Object.values(savedAlp)
    .filter(x => x && x.id)
    .map(m => HikeMath.findAlpTopoItem(m.id))
    .filter(Boolean);
  const topoRegs = offLoadTopoRegions();
  const alpMb = Object.values(savedAlp).reduce((a, x) => a + (Number(x.estMb) || 0), 0);
  const frameMb = topoRegs.reduce((a, r) => a + (Number(r.estMb) || 0), 0);
  const totalMb = Math.round((alpMb + frameMb) * 10) / 10;

  if ($('ohHeadSub')) {
    const parts = [];
    if (savedItems.length) parts.push(savedItems.length + (savedItems.length === 1 ? ' regija/država' : ' regije/države'));
    if (topoRegs.length) parts.push(topoRegs.length + (topoRegs.length === 1 ? ' okvir' : ' okvira'));
    $('ohHeadSub').textContent = parts.length
      ? ('Alpska Topo · ' + parts.join(' · ') + ' · ≈ ' + offFormatMb(totalMb) + ' MB')
      : 'Alpska Topo · Vektor Z14 + DEM Z12 + Fontovi';
  }

  let html = '';

  if (!gOffQuery.trim() && !gOffCont && !gOffCountry) {
    html += '<div class="ohNotice"><b>Alpska Topo Offline</b> · Vektor do <b>Z14</b> (oštar overzoom na Z15–Z18), DEM reljef do <b>Z12</b> (Terrarium 256px bez šavova), fontovi i simboli — učitavanje <b>Cache-First</b> bez interneta.</div>';
  }

  // Search box for countries & sub-regions
  html += '<input class="ohSearch" id="ohSearchIn" type="search" placeholder="Traži državu ili regiju…" value="' + esc(gOffQuery) + '" oninput="offHubSearch(this.value)">';

  const q = gOffQuery.trim().toLowerCase();
  if (q) {
    const matches = HikeMath.searchAlpTopoCatalog ? HikeMath.searchAlpTopoCatalog(q) : HikeMath.WORLD_OFFLINE_CATALOG.filter(c =>
      c.name.toLowerCase().includes(q) || c.id.toLowerCase() === q
    );
    html += '<div class="ohSecTitle">Rezultati (' + matches.length + ')</div>';
    html += matches.length
      ? '<div class="ohList">' + matches.map(it => offRenderAlpItemCard(it, savedAlp, { allowDrill: !it.parentId })).join('') + '</div>'
      : '<div class="ohCard"><div class="ohMeta">Nema rezultata za "' + esc(gOffQuery) + '".</div></div>';
  } else if (gOffCountry) {
    const country = HikeMath.WORLD_OFFLINE_CATALOG.find(x => x.id === gOffCountry);
    const regions = country && HikeMath.getCountryRegions ? HikeMath.getCountryRegions(country.id) : [];
    const backLbl = gOffCont ? '← ' + ((HikeMath.WORLD_OFFLINE_CONTINENTS.find(x => x.id === gOffCont) || {}).name || 'Kontinent') : '← Sve mape';
    html += '<div class="ohBackRow"><button class="ohBtn sec" onclick="gOffCountry=null;gOffHubIdx=2;offHubRender()">' + esc(backLbl) + '</button>' +
      '<div class="ohSecTitle" style="margin:0">' + esc(country ? country.name : gOffCountry) + '</div></div>';
    if (country) {
      html += '<div class="ohHint">Preuzmi pojedinačnu regiju radi uštede memorije ili kompletnu državu.</div>';
      html += '<div class="ohSecTitle">Cijela država</div>';
      html += offRenderAlpItemCard(country, savedAlp, { allowDrill: false, hideCont: true, titlePrefix: 'Cijela država · ' });
      if (regions.length) {
        html += '<div class="ohSecTitle">Pojedinačne regije (' + regions.length + ')</div>';
        html += '<div class="ohList">' + regions.map(r => offRenderAlpItemCard(r, savedAlp, { allowDrill: false, hideCont: true, hideParent: true })).join('') + '</div>';
      }
    }
  } else if (gOffCont) {
    const contObj = HikeMath.WORLD_OFFLINE_CONTINENTS.find(x => x.id === gOffCont);
    const list = HikeMath.WORLD_OFFLINE_CATALOG.filter(c => c.cont === gOffCont);
    html += '<div class="ohBackRow"><button class="ohBtn sec" onclick="gOffCont=null;gOffHubIdx=2;offHubRender()">← Kontinenti</button>' +
      '<div class="ohSecTitle" style="margin:0">' + esc(contObj ? contObj.name : gOffCont) + ' (' + list.length + ')</div></div>';
    html += '<div class="ohList">' + list.map(c => offRenderAlpItemCard(c, savedAlp, { allowDrill: true })).join('') + '</div>';
  } else {
    // GPS auto-recommended country card
    const cur = offDetectCurrentCountry();
    if (cur) {
      html += offRenderAlpItemCard(cur, savedAlp, { isRec: true, allowDrill: true });
    }

    // Downloaded maps (saved sub-regions, full countries, and custom Topo okvir downloads)
    const otherSavedItems = savedItems.filter(it => !cur || it.id !== cur.id);
    if (otherSavedItems.length || topoRegs.length) {
      const totalDl = otherSavedItems.length + topoRegs.length;
      html += '<div class="ohSecTitle ohSecIco">' + gIco('mountain', 'xs') + ' Preuzete Alpska Topo mape (' + totalDl + ')</div>';
      html += '<div class="ohList" id="ohSavedList">';
      for (let i = 0; i < topoRegs.length; i++) {
        html += offRenderTopoRegionCard(topoRegs[i]);
      }
      for (let i = 0; i < otherSavedItems.length; i++) {
        html += offRenderAlpItemCard(otherSavedItems[i], savedAlp, { allowDrill: false });
      }
      html += '</div>';
    }

    // Continents list
    html += '<div class="ohSecTitle">Kontinenti</div><div class="ohList">';
    for (let i = 0; i < HikeMath.WORLD_OFFLINE_CONTINENTS.length; i++) {
      const ct = HikeMath.WORLD_OFFLINE_CONTINENTS[i];
      const cnt = HikeMath.WORLD_OFFLINE_CATALOG.filter(c => c.cont === ct.id).length;
      const dlCnt = savedItems.filter(c => c.cont === ct.id).length;
      html += '<button class="ohContBtn" onclick="gOffCont=\'' + ct.id + '\';gOffCountry=null;gOffHubIdx=3;offHubRender()">' +
        '<span>' + esc(ct.name) + (dlCnt ? ' <span class="ohBadge ok">' + dlCnt + '</span>' : '') + '</span>' +
        '<small>' + cnt + ' država ›</small></button>';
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
  gOffDlMode = 'pause';
  gOffDlCancel = true;
  offAbortCtrls(gOffDlCtrls);
  if (gOffActiveDl && $('ohDlMsg')) $('ohDlMsg').textContent = 'Pauziram preuzimanje…';
}
function offCancelCountryDl() {
  gOffDlMode = 'cancel';
  gOffDlCancel = true;
  offAbortCtrls(gOffDlCtrls);
  if (gOffActiveDl && $('ohDlMsg')) $('ohDlMsg').textContent = 'Otkazujem preuzimanje…';
}

// Pre-cache all Alpska Topo non-tile assets: Google Fonts CSS + .woff2 glyphs (Noto Sans / Noto Serif) + TileJSON
async function offCacheAlpFontsAndStyle(ctrlSet, isCancelled) {
  if (!('caches' in window)) return { fontsCached: 0 };
  let fontsCached = 0;
  try {
    const fontCache = await caches.open(G_OFF_FONT_CACHE_NAME);
    const cssRes = await offFetchWithRetry(G_OFF_FONT_CSS_URL, { mode: 'cors', asBlob: false, timeoutMs: 8000, ctrlSet, isCancelled });
    if (cssRes && cssRes.ok && cssRes.body && !isCancelled()) {
      const cssText = new TextDecoder().decode(cssRes.body);
      await fontCache.put(G_OFF_FONT_CSS_URL, new Response(cssRes.body, {
        status: 200,
        headers: { 'Content-Type': cssRes.contentType || 'text/css; charset=utf-8' }
      }));
      const fontUrls = (typeof HikeMath !== 'undefined' && HikeMath.extractFontAssetUrlsFromCss)
        ? HikeMath.extractFontAssetUrlsFromCss(cssText)
        : [];
      let fi = 0;
      const fWorker = async () => {
        while (fi < fontUrls.length && !isCancelled()) {
          const fu = fontUrls[fi++];
          try {
            const hit = await fontCache.match(fu);
            if (!hit) {
              const r = await offFetchWithRetry(fu, { mode: 'cors', asBlob: false, timeoutMs: 8000, ctrlSet, isCancelled });
              if (r && r.ok && r.body && !isCancelled()) {
                await fontCache.put(fu, new Response(r.body, {
                  status: 200,
                  headers: { 'Content-Type': r.contentType || 'font/woff2' }
                }));
              }
            }
            fontsCached++;
          } catch (e) {}
        }
      };
      await Promise.all(Array.from({ length: 4 }, fWorker));
    }
  } catch (e) {}
  try {
    const mvtCache = await caches.open(G_MVT_CACHE_NAME);
    const tjUrl = 'https://tiles.openfreemap.org/planet';
    const r = await offFetchWithRetry(tjUrl, { mode: 'cors', asBlob: false, timeoutMs: 6500, ctrlSet, isCancelled });
    if (r && r.ok && r.body && !isCancelled()) {
      await mvtCache.put(tjUrl, new Response(r.body, { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
  } catch (e) {}
  return { fontsCached };
}

// Core Alpska Topo tile + font + DEM downloader shared by Countries, Sub-Regions, and Topo okvir
async function offRunAlpTopoPipeline(bbox, presetId, opts = {}) {
  const forceUpdate = !!opts.forceUpdate;
  const ctrlSet = opts.ctrlSet || gOffDlCtrls;
  const isCancelled = opts.isCancelled || (() => gOffDlCancel);
  const onProgress = opts.onProgress || (() => {});

  const plan = HikeMath.planAlpTopoCountryDownload({ id: opts.id || 'pack', name: opts.name || 'Alpska Topo', bbox }, { preset: presetId || 'full' });
  const vecJobs = HikeMath.enumerateBboxTiles(bbox, plan.vecMinZ, plan.vecMaxZ);
  const demJobs = HikeMath.enumerateBboxTilesWithHalo(bbox, plan.demMinZ, plan.demMaxZ, plan.demHalo);
  const total = vecJobs.length + demJobs.length;
  let done = 0, fail = 0, retries429 = 0;
  let ver = gOffLatestVer || 'live';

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
  const emit = (phase, force = false) => {
    const now = Date.now();
    if (force || now - lastPaint > 150 || done >= total) {
      lastPaint = now;
      onProgress({ phase, done, total, fail, retries429 });
    }
  };
  const onThrottle = () => { retries429++; };

  // Phase 0: Cache Google Fonts (Noto Sans / Noto Serif glyphs) + TileJSON metadata
  if (!isCancelled()) {
    emit('Fontovi i stil', true);
    await offCacheAlpFontsAndStyle(ctrlSet, isCancelled);
  }

  // Phase 1: OpenFreeMap MVT vector tiles (Z6..vecMaxZ) — 5 concurrent workers + 429 retry
  let vi = 0;
  const vecWorker = async () => {
    while (vi < vecJobs.length && !isCancelled()) {
      const j = vecJobs[vi++];
      const u = tpl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
      try {
        const hit = (!forceUpdate && mvtCache)
          ? (typeof gMvtMatchCached === 'function' ? await gMvtMatchCached(mvtCache, u, j.z, j.x, j.y) : await mvtCache.match(u))
          : null;
        if (!hit && !isCancelled()) {
          const res = await offFetchWithRetry(u, { mode: 'cors', asBlob: false, timeoutMs: 9000, ctrlSet, isCancelled, onThrottle });
          if (res && res.ok && res.body && mvtCache && !isCancelled()) {
            await mvtCache.put(u, new Response(res.body, { status: 200, headers: { 'Content-Type': res.contentType || 'application/x-protobuf' } }));
            if (typeof gMvtTrackPut === 'function') gMvtTrackPut(u);
          } else if (!isCancelled() && (!res || (res.status !== 204 && res.status !== 404))) {
            fail++;
          }
        }
      } catch (e) { if (!isCancelled()) fail++; }
      if (!isCancelled()) { done++; emit('Vektor Z6–' + plan.vecMaxZ); }
    }
  };
  if (!isCancelled()) await Promise.all(Array.from({ length: 5 }, vecWorker));

  // Phase 2: AWS Terrarium DEM tiles (Z7..demMaxZ + 1-tile halo, 256px) — 4 concurrent workers + 429 retry
  let di = 0;
  const demWorker = async () => {
    while (di < demJobs.length && !isCancelled()) {
      const j = demJobs[di++];
      const u = G_DEM_URL.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
      try {
        const hit = (!forceUpdate && demCache) ? await demCache.match(u) : null;
        if (!hit && !isCancelled()) {
          const res = await offFetchWithRetry(u, { mode: 'cors', asBlob: false, timeoutMs: 8500, ctrlSet, isCancelled, onThrottle });
          if (res && res.ok && res.body && demCache && !isCancelled()) {
            await demCache.put(u, new Response(res.body, { status: 200, headers: { 'Content-Type': res.contentType || 'image/png' } }));
          } else if (!isCancelled() && (!res || res.status !== 404)) {
            fail++;
          }
        }
      } catch (e) { if (!isCancelled()) fail++; }
      if (!isCancelled()) { done++; emit('DEM reljef Z' + plan.demMinZ + '–' + plan.demMaxZ); }
    }
  };
  if (!isCancelled()) await Promise.all(Array.from({ length: 4 }, demWorker));

  emit('Gotovo', true);
  return { plan, ver, done, total, fail, retries429 };
}

function offAskAlpDownload(id, forceUpdate = false, presetId = 'full') {
  if (gOffActiveDl) return;
  const item = HikeMath.findAlpTopoItem(id);
  if (!item) return;
  const plan = HikeMath.planAlpTopoCountryDownload(item, { preset: presetId });
  if (!plan) return;

  const presetBtns = HikeMath.ALPTOPO_OFFLINE_PRESETS.map(p => {
    const isSel = p.id === plan.preset;
    return '<button type="button" class="' + (isSel ? '' : 'gray') + '" style="flex:1;padding:7px 6px;font-size:11px" onclick="offAskAlpDownload(\'' + item.id + '\',' + (forceUpdate ? 'true' : 'false') + ',\'' + p.id + '\')">' +
      esc(p.shortLabel || p.label) + '</button>';
  }).join('');

  const parentCountry = item.parentId ? HikeMath.WORLD_OFFLINE_CATALOG.find(x => x.id === item.parentId) : null;
  const heading = parentCountry ? (parentCountry.name + ' · ' + item.name) : item.name;
  const descLine = item.desc ? ('<div style="margin-bottom:5px;opacity:.85">' + esc(item.desc) + '</div>') : '';

  sheet(
    '<b>Alpska Topo · ' + esc(heading) + '</b>' +
    '<div class="kv">' +
      descLine +
      '<b>Ukupno: ' + nf(plan.totalTiles) + ' pločica · ≈ ' + offFormatMb(plan.estMb) + ' MB</b><br>' +
      '• Vektor (staze, putevi, vrhovi, mjesta): <b>Z' + plan.vecMinZ + '–Z' + plan.vecMaxZ + '</b> (' + nf(plan.vecTilesCount) + ' pločica, ≈ ' + offFormatMb(plan.vecMb) + ' MB, overzoom do Z18)<br>' +
      '• DEM reljef &amp; izohipse: <b>Z' + plan.demMinZ + '–Z' + plan.demMaxZ + '</b> (' + nf(plan.demTilesCount) + ' pločica, ≈ ' + offFormatMb(plan.demMb) + ' MB, Terrarium ' + plan.demTileSize + 'px + rubni pojas)<br>' +
      '• Fontovi (Noto Sans / Noto Serif) i vektorski simboli uključeni (Cache-First)' +
    '</div>' +
    '<div class="row" style="gap:5px;margin-top:6px">' + presetBtns + '</div>' +
    '<div class="row" style="margin-top:8px">' +
      '<button onclick="sheet();offDownloadAlpCountry(\'' + item.id + '\',' + (forceUpdate ? 'true' : 'false') + ',\'' + esc(plan.preset) + '\')">' + gIco('download', 'xs') + ' Preuzmi (~' + offFormatMb(plan.estMb) + ' MB)</button>' +
      '<button class="gray" onclick="sheet()">Odustani</button>' +
    '</div>'
  );
}

async function offDownloadAlpCountry(id, forceUpdate = false, presetId = 'full') {
  if (gOffActiveDl) return;
  const item = HikeMath.findAlpTopoItem(id);
  if (!item) return;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const plan0 = HikeMath.planAlpTopoCountryDownload(item, { preset: presetId });
  gOffDlCancel = false;
  gOffDlMode = 'pause';
  gOffThrottleUntil = 0;
  offAbortCtrls(gOffDlCtrls);
  gOffActiveDl = {
    kind: 'alptopo',
    id: item.id,
    preset: plan0.preset,
    done: 0,
    fail: 0,
    retries429: 0,
    total: plan0.totalTiles,
    msg: 'Fontovi i stil za ' + item.name + '…'
  };
  offHubRender();

  let res = { plan: plan0, ver: gOffLatestVer || 'live', done: 0, total: plan0.totalTiles, fail: 0, retries429: 0 };
  let completed = false;
  try {
    res = await offRunAlpTopoPipeline(item.bbox, plan0.preset, {
      id: item.id,
      name: item.name,
      forceUpdate,
      ctrlSet: gOffDlCtrls,
      isCancelled: () => gOffDlCancel,
      onProgress: (st) => {
        if (!gOffActiveDl) return;
        gOffActiveDl.done = st.done;
        gOffActiveDl.fail = st.fail;
        gOffActiveDl.total = st.total;
        gOffActiveDl.retries429 = st.retries429;
        const retryTxt = st.retries429 ? (' · retry: ' + st.retries429) : '';
        gOffActiveDl.msg = st.phase + ' ' + nf(st.done) + '/' + nf(st.total) + retryTxt;
        if (gOffHubOn) {
          const pct = st.total ? Math.min(100, Math.round((st.done / st.total) * 100)) : 100;
          const msgEl = $('ohDlMsg'), fillEl = $('ohDlFill');
          if (msgEl && fillEl) {
            msgEl.textContent = gOffActiveDl.msg + ' (' + pct + '%)';
            fillEl.style.width = pct + '%';
          } else {
            offHubRender();
          }
        }
      }
    });
  } finally {
    offAbortCtrls(gOffDlCtrls);
    const savedAlp = offLoadAlpCountriesMeta();
    const doneCount = res.done || (gOffActiveDl ? gOffActiveDl.done : 0);
    const failCount = res.fail || (gOffActiveDl ? gOffActiveDl.fail : 0);
    const total = res.total || plan0.totalTiles;
    completed = !gOffDlCancel && doneCount >= total && failCount < Math.max(15, Math.floor(total * 0.25));
    if (gOffDlCancel && gOffDlMode === 'cancel') {
      if (savedAlp[item.id] && savedAlp[item.id].partial) {
        delete savedAlp[item.id];
        offSaveAlpCountriesMeta(savedAlp);
      }
    } else if (doneCount >= 1) {
      savedAlp[item.id] = {
        id: item.id,
        parentId: item.parentId || null,
        name: item.name,
        version: res.ver,
        preset: res.plan.preset,
        downloadedAt: Date.now(),
        vecMinZ: res.plan.vecMinZ,
        vecMaxZ: res.plan.vecMaxZ,
        demMinZ: res.plan.demMinZ,
        demMaxZ: res.plan.demMaxZ,
        demHalo: res.plan.demHalo,
        estMb: res.plan.estMb,
        done: doneCount,
        total,
        partial: !completed
      };
      offSaveAlpCountriesMeta(savedAlp);
    }
    offClearAlpMemoryCaches();
    gOffActiveDl = null;
    if (gOffHubOn) offHubRender();
    if (typeof gBeep === 'function') gBeep(completed);
  }
}

async function offResumeAlpFrame(regId) {
  if (gOffActiveDl) return;
  const regs = offLoadTopoRegions();
  const reg = regs.find(r => r.id === regId && r.kind === 'alptopo');
  if (!reg) return;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const presetId = reg.preset || 'full';
  const plan0 = HikeMath.planAlpTopoCountryDownload({ id: reg.id, name: reg.name, bbox: reg.bounds }, { preset: presetId });
  gOffDlCancel = false;
  gOffDlMode = 'pause';
  gOffThrottleUntil = 0;
  offAbortCtrls(gOffDlCtrls);
  gOffActiveDl = {
    kind: 'frame',
    id: reg.id,
    preset: plan0.preset,
    done: 0,
    fail: 0,
    retries429: 0,
    total: plan0.totalTiles,
    msg: 'Nastavljam ' + reg.name + '…'
  };
  offHubRender();

  let res = { plan: plan0, ver: gOffLatestVer || 'live', done: 0, total: plan0.totalTiles, fail: 0, retries429: 0 };
  let completed = false;
  try {
    res = await offRunAlpTopoPipeline(reg.bounds, plan0.preset, {
      id: reg.id,
      name: reg.name,
      forceUpdate: false,
      ctrlSet: gOffDlCtrls,
      isCancelled: () => gOffDlCancel,
      onProgress: (st) => {
        if (!gOffActiveDl) return;
        gOffActiveDl.done = st.done;
        gOffActiveDl.fail = st.fail;
        gOffActiveDl.total = st.total;
        gOffActiveDl.retries429 = st.retries429;
        const retryTxt = st.retries429 ? (' · retry: ' + st.retries429) : '';
        gOffActiveDl.msg = st.phase + ' ' + nf(st.done) + '/' + nf(st.total) + retryTxt;
        if (gOffHubOn) {
          const pct = st.total ? Math.min(100, Math.round((st.done / st.total) * 100)) : 100;
          const msgEl = $('ohDlMsg'), fillEl = $('ohDlFill');
          if (msgEl && fillEl) {
            msgEl.textContent = gOffActiveDl.msg + ' (' + pct + '%)';
            fillEl.style.width = pct + '%';
          } else {
            offHubRender();
          }
        }
      }
    });
  } finally {
    offAbortCtrls(gOffDlCtrls);
    const curRegs = offLoadTopoRegions();
    const idx = curRegs.findIndex(r => r.id === reg.id);
    const doneCount = res.done || (gOffActiveDl ? gOffActiveDl.done : 0);
    const failCount = res.fail || (gOffActiveDl ? gOffActiveDl.fail : 0);
    const total = res.total || plan0.totalTiles;
    completed = !gOffDlCancel && doneCount >= total && failCount < Math.max(15, Math.floor(total * 0.25));
    if (idx >= 0) {
      if (gOffDlCancel && gOffDlMode === 'cancel') {
        if (curRegs[idx].partial) curRegs.splice(idx, 1);
      } else {
        curRegs[idx] = {
          ...curRegs[idx],
          version: res.ver,
          tileCount: total,
          estMb: res.plan.estMb,
          done: doneCount,
          total,
          partial: !completed
        };
      }
      offSaveTopoRegions(curRegs);
    }
    offClearAlpMemoryCaches();
    gOffActiveDl = null;
    if (gOffHubOn) offHubRender();
    if (typeof gBeep === 'function') gBeep(completed);
  }
}

function offDeleteAlpCountryAsk(id) {
  const item = HikeMath.findAlpTopoItem(id);
  if (!item) return;
  const label = item.parentId ? ('regiju: ' + item.name) : item.name;
  sheet('<b>Obrisati Alpska Topo ' + esc(label) + '?</b><div class="kv">Brišu se samo vektorske i DEM reljefne pločice ove mape koje ne dijele druge preuzete države, regije ili okviri. Markeri i rute ostaju sačuvani.</div>' +
    '<div class="row"><button class="red" onclick="offDeleteAlpCountryYes(\'' + id + '\')">Da, obriši</button><button class="gray" onclick="sheet()">Odustani</button></div>');
}

async function offDeleteAlpCountryYes(id) {
  sheet();
  const item = HikeMath.findAlpTopoItem(id);
  const savedAlp = offLoadAlpCountriesMeta();
  const prevMeta = savedAlp[id] || {};
  delete savedAlp[id];
  offSaveAlpCountriesMeta(savedAlp);
  if (item) {
    await offPurgeAlpTilesForBbox(item.bbox, prevMeta.preset || 'full', id, null);
  }
  offClearAlpMemoryCaches();
  if (gOffHubOn) offHubRender();
}

/* ---------- Interactive On-Screen Framing Overlay for Alpska Topo ---------- */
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

function offFrameSetPreset(presetId) {
  if (gOffFrameBusy) return;
  const ok = HikeMath.ALPTOPO_OFFLINE_PRESETS.some(p => p.id === presetId);
  gOffFramePreset = ok ? presetId : 'full';
  const wrap = $('ofdPresets');
  if (wrap) {
    wrap.querySelectorAll('.ofdChip').forEach(btn => {
      const isOn = btn.getAttribute('data-preset') === gOffFramePreset;
      btn.classList.toggle('on', isOn);
      btn.setAttribute('aria-checked', isOn ? 'true' : 'false');
    });
  }
  offFrameSync();
}

function offFrameRenderActRow() {
  const row = $('ofdActRow');
  if (!row) return;
  if (gOffFrameBusy) {
    row.innerHTML =
      '<button class="ohBtn upd" style="flex:1" id="ofdPauseBtn" onclick="offFramePause()">' + gIco('pause', 'xs') + ' Pauziraj</button>' +
      '<button class="ohBtn red" style="flex:1" id="ofdCancelBtn" onclick="offFrameCancelDl()">' + gIco('x', 'xs') + ' Otkaži</button>';
  } else {
    const f = offB ? { south: offB.getSouth(), west: offB.getWest(), north: offB.getNorth(), east: offB.getEast() } : null;
    const plan = f ? HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Okvir', bbox: [f.south, f.west, f.north, f.east] }, { preset: gOffFramePreset }) : null;
    const mbLbl = plan ? (' (~' + offFormatMb(plan.estMb) + ' MB)') : '';
    row.innerHTML =
      '<button class="ohBtn" style="flex:1" id="ofdGoBtn" onclick="offGo()">' + gIco('download', 'xs') + ' Preuzmi Alpsku' + mbLbl + '</button>' +
      '<button class="ohBtn sec" id="ofdBackBtn" onclick="offCloseFrame(true)">← Mape</button>';
  }
}

function offFrameSync() {
  if (!gOffFrameOn) return;
  const f = offGetFrameBounds();
  offB = f.bounds;
  offZ = Math.round(map.getZoom());
  if ($('gOffFrameTag')) $('gOffFrameTag').textContent = 'ALPSKA TOPO · ' + f.widthKm.toFixed(1) + ' × ' + f.heightKm.toFixed(1) + ' km';
  if ($('ofdNameIn') && !$('ofdNameIn').value.trim()) {
    const autoNm = offAutoAlpFrameName([f.south, f.west, f.north, f.east], gOffFramePreset);
    $('ofdNameIn').placeholder = 'Naziv (auto: ' + autoNm + ')';
  }
  offEst();
  if (!gOffFrameBusy) offFrameRenderActRow();
  if (typeof gTouchMode !== 'undefined' && !gTouchMode && gOffFrameOn && gOffFrameFocus === 'dock') {
    offFrameHighlight(0, gOffFrameDockIdx);
  }
}

function offFrameDockItems() {
  return [...document.querySelectorAll('#ofdPresets .ofdChip'), $('ofdGoBtn'), $('ofdPauseBtn'), $('ofdCancelBtn'), $('ofdBackBtn')]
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
  gOffFrameDockIdx = 0;
  locLock = false;
  // Auto-show Alpska Topo while framing so user sees the exact cartography being saved
  gOffFramePrevLayIdx = gLayIdx;
  const aIdx = typeof alptopo !== 'undefined' ? gLayers.findIndex(x => x.layer === alptopo) : -1;
  if (aIdx >= 0 && aIdx !== gLayIdx) {
    map.removeLayer(gLayers[gLayIdx].layer);
    gLayIdx = aIdx;
    map.addLayer(gLayers[gLayIdx].layer);
    if (trailsOn) trails.bringToFront();
  }
  document.body.classList.add('off-ui-on');
  $('gOffFrame').classList.add('on');
  if (map.dragging && !map.dragging.enabled()) map.dragging.enable();
  if (map.touchZoom && !map.touchZoom.enabled()) map.touchZoom.enable();
  if ($('gOffFrameSub')) {
    $('gOffFrameSub').textContent = (typeof gTouchMode === 'undefined' || gTouchMode)
      ? 'Pomjeri i zumiraj kartu — preuzima Vektor + DEM + fontove'
      : '▲▼◄► pomjeri · +/− zum · OK preuzmi · NAZAD nazad';
  }
  if ($('ofdNameIn')) $('ofdNameIn').value = '';
  map.on('move', offFrameSync);
  map.on('zoom', offFrameSync);
  if ($('gOffFrameProg')) $('gOffFrameProg').innerHTML = '';
  offFrameSetPreset(gOffFramePreset);
  offFrameHighlight();
  gUpdateCross(); gTickHud();
}

function offCloseFrame(reopenHub = false) {
  if (gOffFrameBusy) {
    gOffFrameMode = 'pause';
    gOffFrameCancel = true;
    cancel = true;
    offAbortCtrls(gOffFrameCtrls);
  }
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
  if (reopenHub) {
    gOffCountry = null;
    gOffCont = null;
    gOffQuery = '';
    offOpen();
  } else { document.body.classList.remove('off-ui-on'); gUpdateCross(); gTickHud(); }
}

function offEst() {
  if (!offB) return;
  const bbox = [offB.getSouth(), offB.getWest(), offB.getNorth(), offB.getEast()];
  const plan = HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Okvir', bbox }, { preset: gOffFramePreset });
  if (!plan) return;
  const el = $('gOffFrameEst');
  if (el) {
    const warn = plan.totalTiles > G_OFF_FRAME_MAX_TILES
      ? (' <span class="warn">– previše (max ' + nf(G_OFF_FRAME_MAX_TILES) + '), zumiraj (+) ili smanji kvalitet</span>')
      : '';
    el.innerHTML = 'Pločica: <b>' + nf(plan.totalTiles) + '</b> · ≈ <b>' + offFormatMb(plan.estMb) + ' MB</b> ' +
      '<span style="opacity:.78">(Vektor Z' + plan.vecMaxZ + ' + DEM Z' + plan.demMaxZ + ')</span>' + warn;
  }
}

function offFramePause() {
  if (!gOffFrameBusy) return;
  gOffFrameMode = 'pause';
  gOffFrameCancel = true;
  cancel = true;
  offAbortCtrls(gOffFrameCtrls);
  const msgEl = $('ofdProgMsg');
  if (msgEl) msgEl.textContent = 'Pauziram preuzimanje…';
}

function offFrameCancelDl() {
  if (!gOffFrameBusy) return;
  gOffFrameMode = 'cancel';
  gOffFrameCancel = true;
  cancel = true;
  offAbortCtrls(gOffFrameCtrls);
  const msgEl = $('ofdProgMsg');
  if (msgEl) msgEl.textContent = 'Otkazujem preuzimanje…';
}

async function offGo() {
  if (gOffFrameBusy) {
    offFramePause();
    return;
  }
  if (gOffActiveDl) {
    const prog = $('gOffFrameProg');
    if (prog) prog.innerHTML = '<span style="color:#fcd34d">Drugo preuzimanje je već aktivno.</span>';
    return;
  }
  offFrameSync();
  const snap = offGetFrameBounds();
  const bbox = [snap.south, snap.west, snap.north, snap.east];
  const plan0 = HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Okvir', bbox }, { preset: gOffFramePreset });
  const prog = $('gOffFrameProg');
  if (!plan0) return;
  if (plan0.totalTiles > G_OFF_FRAME_MAX_TILES) {
    if (prog) prog.innerHTML = '<span style="color:#fca5a5">Previše pločica (' + nf(plan0.totalTiles) + ' > ' + nf(G_OFF_FRAME_MAX_TILES) + '). Uvećaj kartu (+) ili odaberi Z13/Z12.</span>';
    if (typeof gBeep === 'function') gBeep(false);
    return;
  }

  gOffFrameBusy = true;
  gOffFrameCancel = false;
  gOffFrameMode = 'pause';
  cancel = false;
  gOffThrottleUntil = 0;
  offAbortCtrls(gOffFrameCtrls);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const typedName = ($('ofdNameIn') && $('ofdNameIn').value || '').trim();
  const regName = typedName || offAutoAlpFrameName(bbox, plan0.preset);
  gOffFrameActiveRegId = 'alpframe_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);

  offFrameRenderActRow();
  if (prog) {
    prog.innerHTML = '<div id="ofdProgMsg">Pripremam Alpsku Topo (' + nf(plan0.totalTiles) + ' pločica)…</div>' +
      '<div class="ohBar"><i id="ofdProgFill" style="width:0%"></i></div>';
  }

  let res = { plan: plan0, ver: gOffLatestVer || 'live', done: 0, total: plan0.totalTiles, fail: 0, retries429: 0 };
  let completed = false;
  try {
    res = await offRunAlpTopoPipeline(bbox, plan0.preset, {
      id: gOffFrameActiveRegId,
      name: regName,
      forceUpdate: false,
      ctrlSet: gOffFrameCtrls,
      isCancelled: () => gOffFrameCancel,
      onProgress: (st) => {
        const pct = st.total ? Math.min(100, Math.round((st.done / st.total) * 100)) : 100;
        const retryTxt = st.retries429 ? (' · retry: ' + st.retries429) : '';
        const msgEl = $('ofdProgMsg'), fillEl = $('ofdProgFill');
        if (msgEl) msgEl.textContent = st.phase + ' ' + nf(st.done) + '/' + nf(st.total) + ' (' + pct + '%)' + retryTxt;
        if (fillEl) fillEl.style.width = pct + '%';
      }
    });

    const total = res.total || plan0.totalTiles;
    completed = !gOffFrameCancel && res.done >= total && res.fail < Math.max(15, Math.floor(total * 0.25));

    if (completed || (gOffFrameCancel && gOffFrameMode === 'pause' && res.done >= 1)) {
      gOffFrameDidDl = true;
      const regs = offLoadTopoRegions();
      regs.unshift({
        id: gOffFrameActiveRegId,
        kind: 'alptopo',
        name: regName,
        preset: res.plan.preset,
        vecMinZ: res.plan.vecMinZ,
        vecMaxZ: res.plan.vecMaxZ,
        demMinZ: res.plan.demMinZ,
        demMaxZ: res.plan.demMaxZ,
        demHalo: res.plan.demHalo,
        version: res.ver,
        bounds: bbox,
        widthKm: snap.widthKm,
        heightKm: snap.heightKm,
        tileCount: total,
        done: res.done,
        total,
        partial: !completed,
        estMb: res.plan.estMb,
        createdAt: Date.now()
      });
      offSaveTopoRegions(regs);
      if (completed && $('ofdNameIn')) $('ofdNameIn').value = '';
    }

    if (prog) {
      if (completed) {
        prog.innerHTML = '<b>✓ Gotovo</b> – ' + nf(total) + ' Alpska Topo pločica spremljeno (≈ ' + offFormatMb(res.plan.estMb) + ' MB).' + (res.fail ? ' (' + res.fail + ' preskočeno)' : '');
      } else if (gOffFrameCancel && gOffFrameMode === 'pause' && res.done >= 1) {
        const pct = total ? Math.min(99, Math.round((res.done / total) * 100)) : 0;
        prog.innerHTML = '<span style="color:#fcd34d">⏸ Pauzirano (' + pct + '%) — možeš nastaviti iz liste mapa.</span>';
      } else {
        prog.innerHTML = '<span style="color:#fca5a5">Otkazano.</span>';
      }
    }
  } finally {
    offAbortCtrls(gOffFrameCtrls);
    offClearAlpMemoryCaches();
    gOffFrameBusy = false;
    gOffFrameActiveRegId = null;
    offFrameRenderActRow();
    if (typeof gBeep === 'function') gBeep(completed);
  }
}

function offClearAsk() {
  sheet('<b>Obrisati sve offline Alpska Topo mape?</b><div class="kv">Obrisat će se sve preuzete države, regije i okviri (markeri i rute ostaju sačuvani).</div>' +
    '<div class="row"><button class="red" onclick="offClearYes()">Da, obriši sve</button><button class="gray" onclick="sheet()">Ne, nazad</button></div>');
}
async function offClearYes() {
  offSaveAlpCountriesMeta({});
  offSaveTopoRegions([]);
  if ('caches' in window) {
    try { await caches.delete(G_MVT_CACHE_NAME); } catch (e) {}
    try { await caches.delete(G_DEM_CACHE_NAME); } catch (e) {}
  }
  try { await idb('tiles', 'readwrite', o => o.clear()); } catch (e) {}
  offClearAlpMemoryCaches();
  sheet();
  if ($('gOffFrameProg')) $('gOffFrameProg').innerHTML = '<span style="color:#86efac">✓ Sve offline mape obrisane.</span>';
  if (gOffHubOn) offHubRender();
}
