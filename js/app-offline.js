// ViaPeak — Alpska Topo Offline Maps Hub (Countries, Sub-Regions & Alpska Topo Frame)
/* ---------- Offline Mape (Isključivo Alpska Topo: Države, Regije i Topo okvir) ---------- */
import {
  G_OFF_ALP_COUNTRIES_KEY,
  G_OFF_TOPO_REGIONS_KEY,
  G_OFF_FRAME_MAX_TILES,
  G_OFF_VEC_CONC,
  G_OFF_VEC_MIN_CONC,
  G_OFF_DEM_CONC,
  G_OFF_DEM_MIN_CONC,
  G_OFF_REPAIR_ROUNDS,
  getOffFontCacheName,
  getOffFontCssUrl,
  getOffDemUrl,
  getOffMvtCacheName,
  getOffDemCacheName,
  offState,
  offMvtCanonKey,
  offDemCanonKey,
  offIsValidTileRes,
  offAbortCtrls,
  offIsDownloading,
  offCallWakeLock,
  offFormatProgStatsHtml,
  offSyncBgPill,
  offClearAlpMemoryCaches
} from './offline/state.js';

function offOpenActiveDownload() {
  if (offState.frameBusy) {
    offStartFrame();
    return;
  }
  if (offState.activeDl) {
    if (offState.activeDl.kind === 'alptopo') {
      const item = globalThis.HikeMath.findAlpTopoItem(offState.activeDl.id);
      if (item && item.parentId) {
        offState.country = item.parentId;
        offState.cont = null;
        offState.query = '';
      } else if (item) {
        const cur = offDetectCurrentCountry();
        const saved = offLoadAlpCountriesMeta();
        if ((!cur || cur.id !== item.id) && !saved[item.id]) {
          offState.cont = item.cont || null;
          offState.country = null;
          offState.query = '';
        } else {
          offState.cont = null;
          offState.country = null;
          offState.query = '';
        }
      }
    } else {
      offState.cont = null;
      offState.country = null;
      offState.query = '';
    }
    offOpen(true);
    return;
  }
  offOpen();
}

async function offFetchWithTimeout(url, mode = 'cors', asBlob = false, timeoutMs = 9000, ctrlSet = offState.dlCtrls) {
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

// Zero-delay healthy fetcher with adaptive exponential backoff (2s, 4s, 8s) ONLY on HTTP 429/503
async function offFetchWithRetry(url, opts = {}) {
  const mode = opts.mode !== undefined ? opts.mode : 'cors';
  const asBlob = !!opts.asBlob;
  const timeoutMs = opts.timeoutMs || 9000;
  const ctrlSet = opts.ctrlSet || offState.dlCtrls;
  const isCancelled = opts.isCancelled || (() => offState.dlCancel);
  const adaptive = opts.adaptive || null;
  const netRetryDelays = [0, 350, 900, 1800];
  let lastRes = null;

  for (let attempt = 0; attempt < 4; attempt++) {
    if (isCancelled()) return null;

    // Wait ONLY if an active 429/503 cooldown is running (zero pause while server is healthy)
    const waitThrottle = adaptive ? adaptive.getThrottleWaitMs() : Math.max(0, offState.throttleUntil - Date.now());
    if (waitThrottle > 0) {
      await offSleepCancellable(waitThrottle, isCancelled);
      if (isCancelled()) return null;
    }

    try {
      const res = await offFetchWithTimeout(url, mode, asBlob, timeoutMs, ctrlSet);
      lastRes = res;
      if (res.ok || res.status === 204 || res.status === 404) {
        if (adaptive) adaptive.onSuccess();
        return res;
      }
      if (res.status === 429 || res.status === 503) {
        let pauseMs;
        if (adaptive) {
          const th = adaptive.onThrottle(res.retryAfter);
          pauseMs = th.pauseMs;
          offState.throttleUntil = Math.max(offState.throttleUntil, Date.now() + pauseMs);
          if (typeof opts.onThrottle === 'function') opts.onThrottle(res.status, th);
        } else {
          const seq = [2000, 4000, 8000];
          const raMs = res.retryAfter > 0 ? Math.min(12000, res.retryAfter * 1000) : 0;
          pauseMs = Math.max(seq[Math.min(seq.length - 1, attempt)], raMs);
          offState.throttleUntil = Math.max(offState.throttleUntil, Date.now() + pauseMs);
          if (typeof opts.onThrottle === 'function') opts.onThrottle(res.status, { pauseMs });
        }
        await offSleepCancellable(pauseMs, isCancelled);
      } else if (attempt < 3) {
        await offSleepCancellable(netRetryDelays[attempt + 1], isCancelled);
      }
    } catch (e) {
      lastRes = null;
      if (attempt < 3 && !isCancelled()) {
        await offSleepCancellable(netRetryDelays[attempt + 1], isCancelled);
      }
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
  const hm = globalThis.HikeMath;
  if (!bestNm && hm && Array.isArray(hm.BALKAN_PEAKS)) {
    for (let i = 0; i < hm.BALKAN_PEAKS.length; i++) {
      const pk = hm.BALKAN_PEAKS[i];
      const d = dist({ lat, lng }, { lat: pk.lat, lng: pk.lng });
      if (d < bestD) { bestD = d; bestNm = pk.mtn || pk.name; }
    }
  }
  if (!bestNm && hm && hm.detectCountryAtPoint) {
    const ct = hm.detectCountryAtPoint(lat, lng);
    if (ct) bestNm = ct.name;
  }
  const base = bestNm || (lat.toFixed(2) + ', ' + lng.toFixed(2));
  const presetObj = hm.ALPTOPO_OFFLINE_PRESETS.find(p => p.id === presetId) || hm.ALPTOPO_OFFLINE_PRESETS[0];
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
  return globalThis.HikeMath.detectCountryAtPoint(p.lat, p.lng);
}
function offPresetShortLabel(presetId) {
  const hm = globalThis.HikeMath;
  const p = hm.ALPTOPO_OFFLINE_PRESETS.find(x => x.id === presetId) || hm.ALPTOPO_OFFLINE_PRESETS[0];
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
    const hasUpd = offState.latestVer && alpList.some(x => !x.partial && x.version && x.version !== offState.latestVer);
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
    const tpl = await globalThis.gGetOpenFreeMapTileTemplate();
    const ver = offExtractOfmVer(tpl);
    if (ver) {
      offState.latestVer = ver;
      offState.latestDateTxt = offFormatVerDate(ver);
      if (offState.hubOn) offHubRender();
    }
  } catch (e) {}
}

function offHubFocusItems() {
  const hub = $('gOffHub');
  if (!hub || !offState.hubOn) return [];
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
  if (!items.length) { offState.hubIdx = 0; return; }
  if (explicitIdx != null) offState.hubIdx = Math.max(0, Math.min(items.length - 1, explicitIdx));
  else offState.hubIdx = ((offState.hubIdx + delta) % items.length + items.length) % items.length;
  const target = items[offState.hubIdx];
  if (target) {
    target.classList.add('g-sel');
    try { target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
  }
}
function offHubActivate() {
  const items = offHubFocusItems();
  if (!items.length) return;
  const idx = Math.max(0, Math.min(items.length - 1, offState.hubIdx));
  items[idx].click();
}
function offSyncTabButtons() {
  if ($('ohTabAlp')) {
    $('ohTabAlp').classList.toggle('on', offState.hubTab === 'alptopo');
    $('ohTabAlp').setAttribute('aria-selected', offState.hubTab === 'alptopo' ? 'true' : 'false');
  }
  if ($('ohTabFrame')) {
    $('ohTabFrame').classList.remove('on');
    $('ohTabFrame').setAttribute('aria-selected', 'false');
  }
}

function offOpen(preserveNav = false) {
  offState.hubOn = true;
  offState.hubTab = 'alptopo';
  offState.hubIdx = 0;
  if (!preserveNav) {
    // Keep existing browsing state unless caller explicitly asks otherwise
  }
  if (offState.frameOn) offCloseFrame(false);
  document.body.classList.add('off-ui-on');
  $('gOffHub').classList.add('on');
  offSyncTabButtons();
  offSyncBgPill();
  offHubRender();
  offCheckWorldUpdates();
  gSyncTouchBar();
}
function offHubClose() {
  offState.hubOn = false;
  $('gOffHub').classList.remove('on');
  $('gOffHub').querySelectorAll('.g-sel').forEach(el => el.classList.remove('g-sel'));
  if (!offState.frameOn) document.body.classList.remove('off-ui-on');
  offSyncBgPill();
  gUpdateCross(); gTickHud();
}
function offHubSetTab(tab) {
  if (tab === 'frame') { offStartFrame(); return; }
  offState.hubTab = 'alptopo';
  offState.cont = null;
  offState.country = null;
  offState.hubIdx = 0;
  offSyncTabButtons();
  offHubRender();
}
function offOpenCountryRegions(countryId) {
  offState.country = countryId || null;
  offState.query = '';
  offState.hubIdx = 2;
  offHubRender();
}

function offEnsureAlpTopoLayer() {
  if (typeof gSelectLayerById === 'function') {
    gSelectLayerById('alptopo', true);
    return;
  }
  const aIdx = typeof alptopo !== 'undefined' ? gLayers.findIndex(x => x.layer === alptopo) : -1;
  if (aIdx >= 0 && aIdx !== gLayIdx) {
    map.removeLayer(gLayers[gLayIdx].layer);
    gLayIdx = aIdx;
    map.addLayer(gLayers[gLayIdx].layer);
    try { localStorage.setItem('hike_lay_id', 'alptopo'); } catch (e) {}
    if (trailsOn) trails.bringToFront();
  }
}

function offSwitchToAlpTopo(itemId) {
  const item = itemId ? globalThis.HikeMath.findAlpTopoItem(itemId) : null;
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
  if (reg.kind === 'alptopo' || !reg.layerId || reg.layerId === 'topo') {
    offEnsureAlpTopoLayer();
  } else if (typeof gSelectLayerById === 'function') {
    gSelectLayerById(reg.layerId === 'street' ? 'street' : 'alptopo', true);
  }
  offHubClose();
  locLock = false;
  map.fitBounds([[reg.bounds[0], reg.bounds[1]], [reg.bounds[2], reg.bounds[3]]], { padding: [18, 18], maxZoom: 13 });
  gUpdateCross(); gTickHud();
}

function offCollectKeepTileSets(skipAlpId, skipFrameId) {
  const hm = globalThis.HikeMath;
  const keepMvt = new Set();
  const keepDem = new Set();
  const savedAlp = offLoadAlpCountriesMeta();
  Object.keys(savedAlp).forEach(oid => {
    if (oid === skipAlpId) return;
    const item = hm.findAlpTopoItem(oid);
    if (!item) return;
    const om = savedAlp[oid] || {};
    const op = hm.planAlpTopoCountryDownload(item, { preset: om.preset || 'full' });
    hm.enumerateBboxTiles(item.bbox, op.vecMinZ, op.vecMaxZ).forEach(t => keepMvt.add(t.z + '/' + t.x + '/' + t.y));
    hm.enumerateBboxTilesWithHalo(item.bbox, op.demMinZ, op.demMaxZ, op.demHalo).forEach(t => keepDem.add(t.z + '/' + t.x + '/' + t.y));
  });
  const frames = offLoadTopoRegions();
  for (let i = 0; i < frames.length; i++) {
    const fr = frames[i];
    if (!fr || fr.id === skipFrameId || fr.kind !== 'alptopo' || !Array.isArray(fr.bounds)) continue;
    const fp = hm.planAlpTopoCountryDownload({ id: fr.id, name: fr.name, bbox: fr.bounds }, { preset: fr.preset || 'full' });
    if (!fp) continue;
    hm.enumerateBboxTiles(fr.bounds, fp.vecMinZ, fp.vecMaxZ).forEach(t => keepMvt.add(t.z + '/' + t.x + '/' + t.y));
    hm.enumerateBboxTilesWithHalo(fr.bounds, fp.demMinZ, fp.demMaxZ, fp.demHalo).forEach(t => keepDem.add(t.z + '/' + t.x + '/' + t.y));
  }
  return { keepMvt, keepDem };
}

async function offPurgeAlpTilesForBbox(bbox, presetId, skipAlpId, skipFrameId) {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !('caches' in window)) return;
  const hm = globalThis.HikeMath;
  const { keepMvt, keepDem } = offCollectKeepTileSets(skipAlpId, skipFrameId);
  try {
    const plan = hm.planAlpTopoCountryDownload({ id: 'del', name: 'del', bbox }, { preset: presetId || 'full' });
    if (!plan) return;
    const mvtCache = await caches.open(getOffMvtCacheName());
    const delMvt = new Set();
    hm.enumerateBboxTiles(bbox, plan.vecMinZ, plan.vecMaxZ).forEach(t => {
      const id = t.z + '/' + t.x + '/' + t.y;
      if (!keepMvt.has(id)) delMvt.add(id);
    });
    const mKeys = await mvtCache.keys();
    for (let i = 0; i < mKeys.length; i++) {
      const u = mKeys[i].url;
      const parsed = (hm && hm.parseCanonicalTileCacheKey)
        ? hm.parseCanonicalTileCacheKey(u)
        : null;
      if (parsed && parsed.sourceId === 'alptopo-vec') {
        const id = parsed.z + '/' + parsed.x + '/' + parsed.y;
        if (delMvt.has(id)) {
          await mvtCache.delete(mKeys[i]);
          if (typeof gMvtTrackDelete === 'function') gMvtTrackDelete(u);
        }
      }
    }
    const demCache = await caches.open(getOffDemCacheName());
    const demUrl = getOffDemUrl();
    const demTiles = hm.enumerateBboxTilesWithHalo(bbox, plan.demMinZ, plan.demMaxZ, plan.demHalo);
    for (let i = 0; i < demTiles.length; i++) {
      const t = demTiles[i];
      const id = t.z + '/' + t.x + '/' + t.y;
      if (!keepDem.has(id)) {
        const ck = offDemCanonKey(t.z, t.x, t.y);
        if (ck) await demCache.delete(ck);
        const du = demUrl.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y);
        await demCache.delete(du);
      }
    }
    if (typeof gAtClearPersistentRenderedCache === 'function') {
      await gAtClearPersistentRenderedCache();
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
  const hm = globalThis.HikeMath;
  const regs = offLoadTopoRegions();
  const target = regs.find(r => r.id === regId);
  const remaining = regs.filter(r => r.id !== regId);
  offSaveTopoRegions(remaining);
  if (target) {
    if (target.kind === 'alptopo') {
      await offPurgeAlpTilesForBbox(target.bounds, target.preset || 'full', null, regId);
    } else if (hm && hm.computeDeletableTopoTileKeys) {
      // Legacy cleanup if user had old raster Topo frames saved previously
      try {
        const legacyRem = remaining.filter(r => r.kind !== 'alptopo');
        const delKeys = hm.computeDeletableTopoTileKeys(target, legacyRem, { topo: LAY.topo.max, street: LAY.street.max });
        if (delKeys.length) {
          await idb('tiles', 'readwrite', o => {
            for (let i = 0; i < delKeys.length; i++) o.delete(delKeys[i]);
          });
        }
      } catch (e) {}
    }
  }
  offClearAlpMemoryCaches();
  if (offState.hubOn) offHubRender();
}

function offRenderTopoRegionCard(reg) {
  const isAlp = reg.kind === 'alptopo';
  const isActive = offState.activeDl && offState.activeDl.kind === 'frame' && offState.activeDl.id === reg.id;
  const partialPct = (reg.partial && reg.total) ? Math.min(99, Math.round((reg.done / reg.total) * 100)) : 0;
  const dims = (reg.widthKm && reg.heightKm) ? (reg.widthKm.toFixed(1) + ' × ' + reg.heightKm.toFixed(1) + ' km · ') : '';
  const presetTag = isAlp ? (' · ' + offPresetShortLabel(reg.preset || 'full')) : '';
  const tilesTag = reg.tileCount ? (nf(reg.tileCount) + ' pločica · ') : '';
  const sub = dims + tilesTag + '≈ ' + offFormatMb(reg.estMb) + ' MB' + presetTag;
  const missingCount = Math.max(0, Number(reg.missingCount) || 0);
  const badge = isActive
    ? '<span class="ohBadge upd">Preuzimanje…</span>'
    : (reg.partial
      ? '<span class="ohBadge upd">' + gIco('pause', 'xs') + ' Pauzirano (' + partialPct + '%)</span>'
      : (missingCount > 0
        ? '<span class="ohBadge upd">⚠ Fali ' + nf(missingCount) + '</span>'
        : '<span class="ohBadge ok">' + gIco('check', 'xs') + (isAlp ? ' Okvir · Alpska' : ' Okvir') + '</span>'));

  let progHtml = '';
  if (isActive) {
    const pct = offState.activeDl.total ? Math.min(100, Math.round((offState.activeDl.done / offState.activeDl.total) * 100)) : 0;
    const statsHtml = offFormatProgStatsHtml(offState.activeDl);
    progHtml = '<div class="ohProg"><div class="ohMeta" id="ohDlMsg">' + esc(offState.activeDl.msg) + ' (' + pct + '%)</div>' +
      '<div class="ohProgStats" id="ohDlStats">' + statsHtml + '</div>' +
      '<div class="ohBar"><i id="ohDlFill" style="width:' + pct + '%"></i></div></div>';
  } else if (reg.partial && partialPct > 0) {
    progHtml = '<div class="ohProg"><div class="ohMeta">Sačuvano ' + partialPct + '% (' + nf(reg.done) + '/' + nf(reg.total) + ' pločica)</div>' +
      '<div class="ohBar"><i style="width:' + partialPct + '%;background:linear-gradient(90deg,#d97706,#fbbf24)"></i></div></div>';
  } else if (missingCount > 0 && isAlp) {
    progHtml = '<div class="ohProg"><div class="ohMeta" style="color:#f59e0b">Nedostaje ' + nf(missingCount) + ' pločica nakon 3 pokušaja — dopuni kad imaš signal.</div></div>';
  }

  let actsHtml = '';
  if (isActive) {
    actsHtml = '<button class="ohBtn upd" onclick="offPauseCountryDl()">' + gIco('pause', 'xs') + ' Pauziraj</button>' +
      '<button class="ohBtn red" onclick="offCancelCountryDl()">' + gIco('x', 'xs') + ' Otkaži</button>';
  } else if (reg.partial && isAlp) {
    actsHtml = '<button class="ohBtn" onclick="offResumeAlpFrame(\'' + reg.id + '\')">' + gIco('play', 'xs') + ' Nastavi</button>' +
      '<button class="ohBtn red" onclick="offDeleteTopoRegionAsk(\'' + reg.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
  } else {
    actsHtml =
      (missingCount > 0 && isAlp ? '<button class="ohBtn upd" onclick="offResumeAlpFrame(\'' + reg.id + '\')">' + gIco('refresh', 'xs') + ' Dopuni nedostajuće (' + nf(missingCount) + ')</button>' : '') +
      '<button class="ohBtn" onclick="offShowTopoRegion(\'' + reg.id + '\')">' + gIco('mountain', 'xs') + ' Otvori</button>' +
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
  const hm = globalThis.HikeMath;
  const isRec = !!opts.isRec;
  const allowDrill = opts.allowDrill !== false;
  const regions = (!item.parentId && allowDrill && hm.getCountryRegions) ? hm.getCountryRegions(item.id) : [];
  const hasRegions = regions.length > 0;
  const meta = savedAlp[item.id];
  const preset = (meta && meta.preset) ? meta.preset : 'full';
  const plan = hm.planAlpTopoCountryDownload(item, { preset });
  const isActive = offState.activeDl && offState.activeDl.kind === 'alptopo' && offState.activeDl.id === item.id;
  const hasUpd = !!(meta && !meta.partial && offState.latestVer && meta.version && meta.version !== offState.latestVer);
  const partialPct = (meta && meta.partial && meta.total) ? Math.min(99, Math.round((meta.done / meta.total) * 100)) : 0;

  // Count how many sub-regions of this country are already downloaded
  let savedRegCnt = 0;
  let activeReg = null;
  if (hasRegions) {
    for (let i = 0; i < regions.length; i++) {
      const rm = savedAlp[regions[i].id];
      if (rm && !rm.partial) savedRegCnt++;
      if (offState.activeDl && offState.activeDl.kind === 'alptopo' && offState.activeDl.id === regions[i].id) activeReg = regions[i];
    }
  }

  const missingCount = Math.max(0, Number(meta && meta.missingCount) || 0);
  const badge = isActive
    ? '<span class="ohBadge upd">Preuzimanje…</span>'
    : (activeReg
      ? '<span class="ohBadge upd">Skida: ' + esc(activeReg.name) + '</span>'
      : (meta
        ? (meta.partial
            ? '<span class="ohBadge upd">' + gIco('pause', 'xs') + ' Pauzirano' + (partialPct ? ' (' + partialPct + '%)' : '') + '</span>'
            : (missingCount > 0
              ? '<span class="ohBadge upd">⚠ Fali ' + nf(missingCount) + '</span>'
              : (hasUpd ? '<span class="ohBadge upd">' + gIco('refresh', 'xs') + ' Novo</span>' : '<span class="ohBadge ok">' + gIco('check', 'xs') + ' Offline</span>')))
        : (savedRegCnt > 0 ? '<span class="ohBadge ok">' + gIco('check', 'xs') + ' ' + savedRegCnt + '/' + regions.length + ' reg.</span>' : '')));

  const parentCountry = (item.parentId && !opts.hideParent) ? hm.WORLD_OFFLINE_CATALOG.find(x => x.id === item.parentId) : null;
  const contObj = hm.WORLD_OFFLINE_CONTINENTS.find(x => x.id === item.cont);
  const prefix = parentCountry ? (parentCountry.name + ' · ') : (contObj && !opts.hideCont ? (contObj.name + ' · ') : '');
  const fastPlan = hm.planAlpTopoCountryDownload(item, { preset: 'balanced' });
  const detPlan = hm.planAlpTopoCountryDownload(item, { preset: 'full' });
  const zoomTag = 'Vektor Z6–' + (meta && meta.vecMaxZ ? meta.vecMaxZ : plan.vecMaxZ) + ' + DEM Z' + (meta && meta.demMaxZ ? meta.demMaxZ : plan.demMaxZ);
  const sub = meta
    ? (prefix + nf(meta.total || plan.totalTiles) + ' pločica · ≈ ' + offFormatMb(meta.estMb || plan.estMb) + ' MB · ' + zoomTag + ' · ' + offFormatVerDate(meta.version))
    : (prefix + 'Brzo Z13 ≈ ' + offFormatMb(fastPlan.estMb) + ' MB · Detaljno Z14 ≈ ' + offFormatMb(detPlan.estMb) + ' MB');
  const descHtml = item.desc ? '<div class="ohDesc">' + esc(item.desc) + '</div>' : '';

  let progHtml = '';
  if (isActive) {
    const pct = offState.activeDl.total ? Math.min(100, Math.round((offState.activeDl.done / offState.activeDl.total) * 100)) : 0;
    const statsHtml = offFormatProgStatsHtml(offState.activeDl);
    progHtml = '<div class="ohProg"><div class="ohMeta" id="ohDlMsg">' + esc(offState.activeDl.msg) + ' (' + pct + '%)</div>' +
      '<div class="ohProgStats" id="ohDlStats">' + statsHtml + '</div>' +
      '<div class="ohBar"><i id="ohDlFill" style="width:' + pct + '%"></i></div></div>';
  } else if (meta && meta.partial && partialPct > 0) {
    progHtml = '<div class="ohProg"><div class="ohMeta">Sačuvano ' + partialPct + '% (' + nf(meta.done) + '/' + nf(meta.total) + ' pločica)</div>' +
      '<div class="ohBar"><i style="width:' + partialPct + '%;background:linear-gradient(90deg,#d97706,#fbbf24)"></i></div></div>';
  } else if (meta && !meta.partial && missingCount > 0) {
    progHtml = '<div class="ohProg"><div class="ohMeta" style="color:#f59e0b">Nedostaje ' + nf(missingCount) + ' pločica nakon 3 pokušaja — dopuni nedostajuće.</div></div>';
  }

  let actsHtml = '';
  if (isActive) {
    actsHtml = '<button class="ohBtn upd" onclick="offPauseCountryDl()">' + gIco('pause', 'xs') + ' Pauziraj</button>' +
      '<button class="ohBtn red" onclick="offCancelCountryDl()">' + gIco('x', 'xs') + ' Otkaži</button>';
  } else if (hasRegions) {
    actsHtml = '<button class="ohBtn" onclick="offOpenCountryRegions(\'' + item.id + '\')">' + gIco('layers', 'xs') + ' Regije (' + regions.length + ') ›</button>';
    if (meta && !meta.partial) {
      if (missingCount > 0) {
        actsHtml += '<button class="ohBtn upd" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' Dopuni nedostajuće (' + nf(missingCount) + ')</button>';
      }
      actsHtml += '<button class="ohBtn sec" onclick="offSwitchToAlpTopo(\'' + item.id + '\')">' + gIco('mountain', 'xs') + ' Otvori</button>' +
        '<button class="ohBtn red" onclick="offDeleteAlpCountryAsk(\'' + item.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
    } else if (meta && meta.partial) {
      actsHtml += '<button class="ohBtn sec" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('play', 'xs') + ' Nastavi</button>';
    } else {
      actsHtml += '<button class="ohBtn sec" onclick="offAskAlpDownload(\'' + item.id + '\',false,\'balanced\')">' + gIco('download', 'xs') + ' Cijela (~' + offFormatMb(fastPlan.estMb) + ' MB)</button>';
    }
  } else if (meta && !meta.partial) {
    actsHtml =
      (missingCount > 0 ? '<button class="ohBtn upd" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' Dopuni nedostajuće (' + nf(missingCount) + ')</button>' : '') +
      (hasUpd ? '<button class="ohBtn upd" onclick="offAskAlpDownload(\'' + item.id + '\',true,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' Ažuriraj</button>' : '') +
      '<button class="ohBtn" onclick="offSwitchToAlpTopo(\'' + item.id + '\')">' + gIco('mountain', 'xs') + ' Otvori</button>' +
      '<button class="ohBtn sec" onclick="offAskAlpDownload(\'' + item.id + '\',true,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' Osvježi</button>' +
      '<button class="ohBtn red" onclick="offDeleteAlpCountryAsk(\'' + item.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
  } else if (meta && meta.partial) {
    actsHtml = '<button class="ohBtn" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('play', 'xs') + ' Nastavi</button>' +
      '<button class="ohBtn red" onclick="offDeleteAlpCountryAsk(\'' + item.id + '\')">' + gIco('trash', 'xs') + ' Obriši</button>';
  } else {
    actsHtml = '<button class="ohBtn" onclick="offAskAlpDownload(\'' + item.id + '\',false,\'balanced\')">' + gIco('download', 'xs') + ' Preuzmi (~' + offFormatMb(fastPlan.estMb) + ' MB)</button>';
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
  const hm = globalThis.HikeMath;
  const savedAlp = offLoadAlpCountriesMeta();
  const savedItems = Object.values(savedAlp)
    .filter(x => x && x.id)
    .map(m => hm.findAlpTopoItem(m.id))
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

  if (!offState.query.trim() && !offState.cont && !offState.country) {
    html += '<div class="ohNotice"><b>Alpska Topo Offline</b> · Vektor do <b>Z14</b> (oštar overzoom na Z15–Z18), DEM reljef do <b>Z12</b> (Terrarium 256px bez šavova), fontovi i simboli — učitavanje <b>Cache-First</b> bez interneta.</div>';
  }

  // Search box for countries & sub-regions
  html += '<input class="ohSearch" id="ohSearchIn" type="search" placeholder="Traži državu ili regiju…" value="' + esc(offState.query) + '" oninput="offHubSearch(this.value)">';

  const q = offState.query.trim().toLowerCase();
  if (q) {
    const matches = hm.searchAlpTopoCatalog ? hm.searchAlpTopoCatalog(q) : hm.WORLD_OFFLINE_CATALOG.filter(c =>
      c.name.toLowerCase().includes(q) || c.id.toLowerCase() === q
    );
    html += '<div class="ohSecTitle">Rezultati (' + matches.length + ')</div>';
    html += matches.length
      ? '<div class="ohList">' + matches.map(it => offRenderAlpItemCard(it, savedAlp, { allowDrill: !it.parentId })).join('') + '</div>'
      : '<div class="ohCard"><div class="ohMeta">Nema rezultata za "' + esc(offState.query) + '".</div></div>';
  } else if (offState.country) {
    const country = hm.WORLD_OFFLINE_CATALOG.find(x => x.id === offState.country);
    const regions = country && hm.getCountryRegions ? hm.getCountryRegions(country.id) : [];
    const backLbl = offState.cont ? '← ' + ((hm.WORLD_OFFLINE_CONTINENTS.find(x => x.id === offState.cont) || {}).name || 'Kontinent') : '← Sve mape';
    html += '<div class="ohBackRow"><button class="ohBtn sec" onclick="gOffCountry=null;gOffHubIdx=2;offHubRender()">' + esc(backLbl) + '</button>' +
      '<div class="ohSecTitle" style="margin:0">' + esc(country ? country.name : offState.country) + '</div></div>';
    if (country) {
      html += '<div class="ohHint">Preuzmi pojedinačnu regiju radi uštede memorije ili kompletnu državu.</div>';
      html += '<div class="ohSecTitle">Cijela država</div>';
      html += offRenderAlpItemCard(country, savedAlp, { allowDrill: false, hideCont: true, titlePrefix: 'Cijela država · ' });
      if (regions.length) {
        html += '<div class="ohSecTitle">Pojedinačne regije (' + regions.length + ')</div>';
        html += '<div class="ohList">' + regions.map(r => offRenderAlpItemCard(r, savedAlp, { allowDrill: false, hideCont: true, hideParent: true })).join('') + '</div>';
      }
    }
  } else if (offState.cont) {
    const contObj = hm.WORLD_OFFLINE_CONTINENTS.find(x => x.id === offState.cont);
    const list = hm.WORLD_OFFLINE_CATALOG.filter(c => c.cont === offState.cont);
    html += '<div class="ohBackRow"><button class="ohBtn sec" onclick="gOffCont=null;gOffHubIdx=2;offHubRender()">← Kontinenti</button>' +
      '<div class="ohSecTitle" style="margin:0">' + esc(contObj ? contObj.name : offState.cont) + ' (' + list.length + ')</div></div>';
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
    for (let i = 0; i < hm.WORLD_OFFLINE_CONTINENTS.length; i++) {
      const ct = hm.WORLD_OFFLINE_CONTINENTS[i];
      const cnt = hm.WORLD_OFFLINE_CATALOG.filter(c => c.cont === ct.id).length;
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
    offHubHighlight(0, Math.min(offState.hubIdx, Math.max(0, offHubFocusItems().length - 1)));
  }
}

function offHubSearch(v) {
  offState.query = String(v || '');
  offHubRender();
}

function offPauseCountryDl() {
  offState.dlMode = 'pause';
  offState.dlCancel = true;
  offAbortCtrls(offState.dlCtrls);
  if (offState.activeDl && $('ohDlMsg')) $('ohDlMsg').textContent = 'Pauziram preuzimanje…';
}
function offCancelCountryDl() {
  offState.dlMode = 'cancel';
  offState.dlCancel = true;
  offAbortCtrls(offState.dlCtrls);
  if (offState.activeDl && $('ohDlMsg')) $('ohDlMsg').textContent = 'Otkazujem preuzimanje…';
}

// Pre-cache all Alpska Topo non-tile assets (Google Fonts CSS + .woff2 glyphs + TileJSON), skipping cached items
async function offCacheAlpFontsAndStyle(ctrlSet, isCancelled, forceUpdate = false) {
  if (!('caches' in window)) return { fontsCached: 0 };
  const hm = globalThis.HikeMath;
  const fontCacheName = getOffFontCacheName();
  const fontCssUrl = getOffFontCssUrl();
  let fontsCached = 0;
  try {
    const fontCache = await caches.open(fontCacheName);
    let cssText = '';
    const cachedCss = !forceUpdate ? await fontCache.match(fontCssUrl) : null;
    if (cachedCss && cachedCss.ok) {
      cssText = await cachedCss.text();
    } else {
      const cssRes = await offFetchWithRetry(fontCssUrl, { mode: 'cors', asBlob: false, timeoutMs: 8000, ctrlSet, isCancelled });
      if (cssRes && cssRes.ok && cssRes.body && !isCancelled()) {
        cssText = new TextDecoder().decode(cssRes.body);
        await fontCache.put(fontCssUrl, new Response(cssRes.body, {
          status: 200,
          headers: { 'Content-Type': cssRes.contentType || 'text/css; charset=utf-8' }
        }));
      }
    }
    if (cssText && !isCancelled()) {
      const fontUrls = (hm && hm.extractFontAssetUrlsFromCss)
        ? hm.extractFontAssetUrlsFromCss(cssText)
        : [];
      let fi = 0;
      const fWorker = async () => {
        while (fi < fontUrls.length && !isCancelled()) {
          const fu = fontUrls[fi++];
          try {
            const hit = !forceUpdate ? await fontCache.match(fu) : null;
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
    const fontCache = await caches.open(fontCacheName);
    const sdfUrls = (hm && hm.enumerateAlpTopoGlyphUrls)
      ? hm.enumerateAlpTopoGlyphUrls()
      : [];
    let gi = 0;
    const gWorker = async () => {
      while (gi < sdfUrls.length && !isCancelled()) {
        const gu = sdfUrls[gi++];
        try {
          const m = gu.match(/\/fonts\/([^/]+)\/(\d+-\d+\.pbf)(?:$|[?#])/i);
          const canonKey = m ? ('/__alptopo_cache__/alptopo-glyph/' + encodeURIComponent(decodeURIComponent(m[1])) + '/' + m[2]) : gu;
          const hit = !forceUpdate ? (await fontCache.match(canonKey) || await fontCache.match(gu)) : null;
          if (!hit || hit.status !== 200) {
            const r = await offFetchWithRetry(gu, { mode: 'cors', asBlob: false, timeoutMs: 8000, ctrlSet, isCancelled });
            if (r && r.ok && r.body && r.body.byteLength > 0 && !isCancelled()) {
              await fontCache.put(canonKey, new Response(r.body, {
                status: 200,
                headers: { 'Content-Type': r.contentType || 'application/x-protobuf' }
              }));
            }
          }
          fontsCached++;
        } catch (e) {}
      }
    };
    if (sdfUrls.length) await Promise.all(Array.from({ length: 4 }, gWorker));
  } catch (e) {}
  try {
    const mvtCache = await caches.open(getOffMvtCacheName());
    const tjUrl = 'https://tiles.openfreemap.org/planet';
    const hitTj = !forceUpdate ? await mvtCache.match(tjUrl) : null;
    if (!hitTj) {
      const r = await offFetchWithRetry(tjUrl, { mode: 'cors', asBlob: false, timeoutMs: 6500, ctrlSet, isCancelled });
      if (r && r.ok && r.body && !isCancelled()) {
        await mvtCache.put(tjUrl, new Response(r.body, { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
    }
  } catch (e) {}
  return { fontsCached };
}

// High-speed adaptive Alpska Topo pipeline: 6 MVT / 8 DEM parallel workers, O(1) cache skip, 429/503 adaptive throttle, live speed & ETA
async function offRunAlpTopoPipeline(bbox, presetId, opts = {}) {
  const hm = globalThis.HikeMath;
  const forceUpdate = !!opts.forceUpdate;
  const ctrlSet = opts.ctrlSet || offState.dlCtrls;
  const isCancelled = opts.isCancelled || (() => offState.dlCancel);
  const onProgress = opts.onProgress || (() => {});

  const plan = hm.planAlpTopoCountryDownload({ id: opts.id || 'pack', name: opts.name || 'Alpska Topo', bbox }, { preset: presetId || 'full' });
  const vecJobs = hm.enumerateBboxTiles(bbox, plan.vecMinZ, plan.vecMaxZ);
  const demJobs = hm.enumerateBboxTilesWithHalo(bbox, plan.demMinZ, plan.demMaxZ, plan.demHalo);
  const total = vecJobs.length + demJobs.length;
  let done = 0, fail = 0, cachedSkipped = 0, netDone = 0, retries429 = 0;
  let ver = offState.latestVer || 'live';

  const tpl = await globalThis.gGetOpenFreeMapTileTemplate();
  ver = offExtractOfmVer(tpl) || offState.latestVer || 'live';
  if (ver && ver !== 'live') { offState.latestVer = ver; offState.latestDateTxt = offFormatVerDate(ver); }

  let mvtCache = null, demCache = null;
  try {
    if ('caches' in window) {
      mvtCache = await caches.open(getOffMvtCacheName());
      demCache = await caches.open(getOffDemCacheName());
    }
  } catch (e) {}

  const rateSamples = [{ t: Date.now(), n: 0 }];
  const recordNetTile = () => {
    netDone++;
    rateSamples.push({ t: Date.now(), n: netDone });
    if (rateSamples.length > 140) rateSamples.shift();
  };

  let lastPaint = 0;
  const emit = (phase, activeCtrl, force = false) => {
    const now = Date.now();
    if (force || now - lastPaint > 160 || done >= total) {
      lastPaint = now;
      const rem = Math.max(0, total - done);
      const rate = hm.calcDownloadRateAndEta(rateSamples, rem, 6000);
      onProgress({
        phase,
        done,
        total,
        fail,
        cachedSkipped,
        netDone,
        retries429,
        throttled: activeCtrl ? activeCtrl.isThrottled(now) : false,
        concurrency: activeCtrl ? activeCtrl.getConcurrency() : 0,
        tilesPerSec: rate.tilesPerSec,
        etaSec: rate.etaSec,
        etaText: rate.etaText
      });
    }
  };

  // Phase 0: Pre-cache fonts & TileJSON metadata (skips already cached files)
  if (!isCancelled()) {
    emit('Fontovi i stil', null, true);
    await offCacheAlpFontsAndStyle(ctrlSet, isCancelled, forceUpdate);
  }

  // Pre-index existing MVT cache keys in O(1) (both canonical sourceId/z/x/y and legacy raw URLs)
  let cachedMvtSet = null;
  if (!forceUpdate && mvtCache && !isCancelled()) {
    try {
      const mKeys = await mvtCache.keys();
      cachedMvtSet = new Set();
      for (let i = 0; i < mKeys.length; i++) {
        const parsed = (hm && hm.parseCanonicalTileCacheKey)
          ? hm.parseCanonicalTileCacheKey(mKeys[i].url)
          : null;
        if (parsed && parsed.sourceId === 'alptopo-vec') {
          cachedMvtSet.add(parsed.z + '/' + parsed.x + '/' + parsed.y);
        }
      }
    } catch (e) { cachedMvtSet = null; }
  }

  let failedVecJobs = [];
  let failedDemJobs = [];

  // Phase 1: OpenFreeMap MVT vector tiles (6 parallel workers, canonical sourceId/z/x/y cache keys, strict 200 & size>0)
  const vecCtrl = hm.createAdaptiveDownloadController({
    baseConcurrency: G_OFF_VEC_CONC,
    minConcurrency: G_OFF_VEC_MIN_CONC,
    backoffSeqMs: [2000, 4000, 8000],
    recoverThreshold: 14
  });
  const onVecThrottle = () => { retries429++; emit('Vektor Z6–' + plan.vecMaxZ, vecCtrl, true); };
  let vi = 0;
  const vecWorker = async (workerId) => {
    while (!isCancelled()) {
      const waitMs = vecCtrl.getThrottleWaitMs();
      if (waitMs > 0) {
        await offSleepCancellable(waitMs, isCancelled);
        continue;
      }
      if (workerId >= vecCtrl.getConcurrency()) {
        if (vi >= vecJobs.length) break;
        await offSleepCancellable(200, isCancelled);
        continue;
      }
      if (vi >= vecJobs.length) break;
      const j = vecJobs[vi++];
      const coordId = j.z + '/' + j.x + '/' + j.y;
      const canonKey = offMvtCanonKey(j.z, j.x, j.y);
      const u = tpl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
      try {
        let hit = false;
        if (!forceUpdate && mvtCache) {
          if (cachedMvtSet) {
            hit = cachedMvtSet.has(coordId);
          } else {
            const m = typeof gMvtMatchCached === 'function' ? await gMvtMatchCached(mvtCache, u, j.z, j.x, j.y) : await mvtCache.match(canonKey || u);
            hit = !!(m && m.status === 200);
          }
        }
        if (hit) {
          cachedSkipped++;
        } else if (!isCancelled()) {
          const res = await offFetchWithRetry(u, {
            mode: 'cors', asBlob: false, timeoutMs: 9000, ctrlSet, isCancelled,
            adaptive: vecCtrl, onThrottle: onVecThrottle
          });
          if (offIsValidTileRes('alptopo-vec', res) && mvtCache && !isCancelled()) {
            const storeKey = canonKey || u;
            await mvtCache.put(storeKey, new Response(res.body, { status: 200, headers: { 'Content-Type': res.contentType || 'application/x-protobuf' } }));
            if (typeof gMvtTrackPut === 'function') gMvtTrackPut(storeKey);
            if (cachedMvtSet) cachedMvtSet.add(coordId);
          } else if (!isCancelled() && (!res || (res.status !== 204 && res.status !== 404))) {
            failedVecJobs.push(j);
            fail++;
          }
          if (!isCancelled()) recordNetTile();
        }
      } catch (e) {
        if (!isCancelled()) {
          failedVecJobs.push(j);
          fail++;
        }
      }
      if (!isCancelled()) { done++; emit('Vektor Z6–' + plan.vecMaxZ, vecCtrl); }
    }
  };
  if (!isCancelled()) {
    await Promise.all(Array.from({ length: G_OFF_VEC_CONC }, (_, w) => vecWorker(w)));
  }

  // Pre-index existing DEM cache keys in O(1) (both canonical sourceId/z/x/y and legacy S3 URLs)
  let cachedDemSet = null;
  if (!forceUpdate && demCache && !isCancelled()) {
    try {
      const dKeys = await demCache.keys();
      cachedDemSet = new Set();
      for (let i = 0; i < dKeys.length; i++) {
        const parsed = (hm && hm.parseCanonicalTileCacheKey)
          ? hm.parseCanonicalTileCacheKey(dKeys[i].url)
          : null;
        if (parsed && parsed.sourceId === 'alptopo-dem') {
          cachedDemSet.add(parsed.z + '/' + parsed.x + '/' + parsed.y);
        }
      }
    } catch (e) { cachedDemSet = null; }
  }

  // Phase 2: AWS Terrarium DEM tiles (8 parallel workers, canonical sourceId/z/x/y cache keys, strict 200+PNG validation)
  const demUrl = getOffDemUrl();
  const demCtrl = hm.createAdaptiveDownloadController({
    baseConcurrency: G_OFF_DEM_CONC,
    minConcurrency: G_OFF_DEM_MIN_CONC,
    backoffSeqMs: [2000, 4000, 8000],
    recoverThreshold: 14
  });
  const onDemThrottle = () => { retries429++; emit('DEM reljef Z' + plan.demMinZ + '–' + plan.demMaxZ, demCtrl, true); };
  let di = 0;
  const demWorker = async (workerId) => {
    while (!isCancelled()) {
      const waitMs = demCtrl.getThrottleWaitMs();
      if (waitMs > 0) {
        await offSleepCancellable(waitMs, isCancelled);
        continue;
      }
      if (workerId >= demCtrl.getConcurrency()) {
        if (di >= demJobs.length) break;
        await offSleepCancellable(200, isCancelled);
        continue;
      }
      if (di >= demJobs.length) break;
      const j = demJobs[di++];
      const coordId = j.z + '/' + j.x + '/' + j.y;
      const canonKey = offDemCanonKey(j.z, j.x, j.y);
      const u = demUrl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
      try {
        let hit = false;
        if (!forceUpdate && demCache) {
          if (cachedDemSet) hit = cachedDemSet.has(coordId);
          else {
            const m = (canonKey && await demCache.match(canonKey)) || await demCache.match(u);
            hit = !!(m && m.status === 200);
          }
        }
        if (hit) {
          cachedSkipped++;
        } else if (!isCancelled()) {
          const res = await offFetchWithRetry(u, {
            mode: 'cors', asBlob: false, timeoutMs: 8500, ctrlSet, isCancelled,
            adaptive: demCtrl, onThrottle: onDemThrottle
          });
          if (offIsValidTileRes('alptopo-dem', res) && demCache && !isCancelled()) {
            const storeKey = canonKey || u;
            await demCache.put(storeKey, new Response(res.body, { status: 200, headers: { 'Content-Type': 'image/png' } }));
            if (cachedDemSet) cachedDemSet.add(coordId);
          } else if (!isCancelled() && (!res || res.status !== 404)) {
            failedDemJobs.push(j);
            fail++;
          }
          if (!isCancelled()) recordNetTile();
        }
      } catch (e) {
        if (!isCancelled()) {
          failedDemJobs.push(j);
          fail++;
        }
      }
      if (!isCancelled()) { done++; emit('DEM reljef Z' + plan.demMinZ + '–' + plan.demMaxZ, demCtrl); }
    }
  };
  if (!isCancelled()) {
    await Promise.all(Array.from({ length: G_OFF_DEM_CONC }, (_, w) => demWorker(w)));
  }

  // Phase 3: Automatic Verification & Missing-Tile Repair (up to 3 calm retry passes at low concurrency)
  for (let round = 1; round <= G_OFF_REPAIR_ROUNDS && !isCancelled() && (failedVecJobs.length > 0 || failedDemJobs.length > 0); round++) {
    emit('Provjera i dopuna (' + round + '/' + G_OFF_REPAIR_ROUNDS + ')', null, true);
    await offSleepCancellable(350 * round, isCancelled);
    if (isCancelled()) break;

    if (failedVecJobs.length > 0) {
      const nextVec = [];
      let rvi = 0;
      const rVecWorker = async () => {
        while (!isCancelled() && rvi < failedVecJobs.length) {
          const j = failedVecJobs[rvi++];
          const canonKey = offMvtCanonKey(j.z, j.x, j.y);
          const u = tpl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
          try {
            const res = await offFetchWithRetry(u, {
              mode: 'cors', asBlob: false, timeoutMs: 9500, ctrlSet, isCancelled,
              adaptive: vecCtrl, onThrottle: onVecThrottle
            });
            if (offIsValidTileRes('alptopo-vec', res) && mvtCache && !isCancelled()) {
              const storeKey = canonKey || u;
              await mvtCache.put(storeKey, new Response(res.body, { status: 200, headers: { 'Content-Type': res.contentType || 'application/x-protobuf' } }));
              if (typeof gMvtTrackPut === 'function') gMvtTrackPut(storeKey);
              if (cachedMvtSet) cachedMvtSet.add(j.z + '/' + j.x + '/' + j.y);
            } else if (!isCancelled() && (!res || (res.status !== 204 && res.status !== 404))) {
              nextVec.push(j);
            }
          } catch (e) {
            if (!isCancelled()) nextVec.push(j);
          }
        }
      };
      await Promise.all(Array.from({ length: G_OFF_VEC_MIN_CONC }, rVecWorker));
      failedVecJobs = nextVec;
    }

    if (failedDemJobs.length > 0 && !isCancelled()) {
      const nextDem = [];
      let rdi = 0;
      const rDemWorker = async () => {
        while (!isCancelled() && rdi < failedDemJobs.length) {
          const j = failedDemJobs[rdi++];
          const canonKey = offDemCanonKey(j.z, j.x, j.y);
          const u = demUrl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
          try {
            const res = await offFetchWithRetry(u, {
              mode: 'cors', asBlob: false, timeoutMs: 9500, ctrlSet, isCancelled,
              adaptive: demCtrl, onThrottle: onDemThrottle
            });
            if (offIsValidTileRes('alptopo-dem', res) && demCache && !isCancelled()) {
              const storeKey = canonKey || u;
              await demCache.put(storeKey, new Response(res.body, { status: 200, headers: { 'Content-Type': 'image/png' } }));
              if (cachedDemSet) cachedDemSet.add(j.z + '/' + j.x + '/' + j.y);
            } else if (!isCancelled() && (!res || res.status !== 404)) {
              nextDem.push(j);
            }
          } catch (e) {
            if (!isCancelled()) nextDem.push(j);
          }
        }
      };
      await Promise.all(Array.from({ length: G_OFF_DEM_MIN_CONC }, rDemWorker));
      failedDemJobs = nextDem;
    }
    fail = failedVecJobs.length + failedDemJobs.length;
  }

  const missingVec = failedVecJobs.length;
  const missingDem = failedDemJobs.length;
  const missingCount = missingVec + missingDem;
  fail = missingCount;

  emit(missingCount > 0 ? ('Završeno · fali ' + missingCount) : 'Gotovo', null, true);
  return { plan, ver, done, total, fail, missingVec, missingDem, missingCount, cachedSkipped, netDone, retries429 };
}

function offAskAlpDownload(id, forceUpdate = false, presetId = 'balanced') {
  if (offState.activeDl || offState.frameBusy) return;
  const hm = globalThis.HikeMath;
  const item = hm.findAlpTopoItem(id);
  if (!item) return;
  const activePreset = (presetId === 'full' || presetId === 'balanced') ? presetId : 'balanced';
  const fastPlan = hm.planAlpTopoCountryDownload(item, { preset: 'balanced' });
  const detPlan = hm.planAlpTopoCountryDownload(item, { preset: 'full' });
  const plan = activePreset === 'full' ? detPlan : fastPlan;
  if (!plan) return;

  const opts = [
    {
      id: 'balanced',
      title: 'Brzo: Vektor Z13 + DEM Z12',
      hint: '4× manje pločica, idealno za brzo skidanje na terenu',
      plan: fastPlan
    },
    {
      id: 'full',
      title: 'Detaljno: Vektor Z14 + DEM Z12',
      hint: 'Maksimalni detalji sa oštrim overzoomom do Z18',
      plan: detPlan
    }
  ];

  const presetCards = opts.map(o => {
    const isSel = o.id === activePreset;
    return '<button type="button" class="ohPresetOpt' + (isSel ? ' on' : '') + '" onclick="offAskAlpDownload(\'' + item.id + '\',' + (forceUpdate ? 'true' : 'false') + ',\'' + o.id + '\')">' +
      '<div class="ohPresetHead"><span class="ohPresetTitle">' + esc(o.title) + '</span><span class="ohPresetSize">≈ ' + offFormatMb(o.plan.estMb) + ' MB</span></div>' +
      '<div class="ohPresetHint">' + esc(o.hint) + ' · ' + nf(o.plan.totalTiles) + ' pločica</div>' +
    '</button>';
  }).join('');

  const parentCountry = item.parentId ? hm.WORLD_OFFLINE_CATALOG.find(x => x.id === item.parentId) : null;
  const heading = parentCountry ? (parentCountry.name + ' · ' + item.name) : item.name;
  const descLine = item.desc ? ('<div style="margin-bottom:5px;opacity:.85">' + esc(item.desc) + '</div>') : '';

  sheet(
    '<b>Alpska Topo · ' + esc(heading) + '</b>' +
    '<div class="kv">' + descLine +
      'Odaberi kvalitet (fontovi, simboli i reljef su uključeni):' +
    '</div>' +
    '<div class="ohPresetList">' + presetCards + '</div>' +
    '<div class="kv" style="margin-top:6px">' +
      '• Vektor: <b>Z' + plan.vecMinZ + '–Z' + plan.vecMaxZ + '</b> (' + nf(plan.vecTilesCount) + ' pločica, ≈ ' + offFormatMb(plan.vecMb) + ' MB)<br>' +
      '• DEM reljef: <b>Z' + plan.demMinZ + '–Z' + plan.demMaxZ + '</b> (' + nf(plan.demTilesCount) + ' pločica, ≈ ' + offFormatMb(plan.demMb) + ' MB, Terrarium ' + plan.demTileSize + 'px)<br>' +
      '• Nastavlja u pozadini ako zatvoriš meni · ekran ostaje budan tokom skidanja' +
    '</div>' +
    '<div class="row" style="margin-top:8px">' +
      '<button onclick="sheet();offDownloadAlpCountry(\'' + item.id + '\',' + (forceUpdate ? 'true' : 'false') + ',\'' + esc(plan.preset) + '\')">' + gIco('download', 'xs') + ' Preuzmi (~' + offFormatMb(plan.estMb) + ' MB)</button>' +
      '<button class="gray" onclick="sheet()">Odustani</button>' +
    '</div>'
  );
}

async function offDownloadAlpCountry(id, forceUpdate = false, presetId = 'balanced') {
  if (offState.activeDl || offState.frameBusy) return;
  const hm = globalThis.HikeMath;
  const item = hm.findAlpTopoItem(id);
  if (!item) return;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const plan0 = hm.planAlpTopoCountryDownload(item, { preset: presetId });
  offState.dlCancel = false;
  offState.dlMode = 'pause';
  offState.throttleUntil = 0;
  offAbortCtrls(offState.dlCtrls);
  offState.activeDl = {
    kind: 'alptopo',
    id: item.id,
    name: item.name,
    preset: plan0.preset,
    done: 0,
    fail: 0,
    cachedSkipped: 0,
    retries429: 0,
    throttled: false,
    concurrency: G_OFF_VEC_CONC,
    tilesPerSec: 0,
    etaText: '',
    total: plan0.totalTiles,
    msg: 'Fontovi i stil za ' + item.name + '…'
  };
  offCallWakeLock();
  offSyncBgPill();
  offHubRender();

  let res = { plan: plan0, ver: offState.latestVer || 'live', done: 0, total: plan0.totalTiles, fail: 0, retries429: 0 };
  let completed = false;
  try {
    res = await offRunAlpTopoPipeline(item.bbox, plan0.preset, {
      id: item.id,
      name: item.name,
      forceUpdate,
      ctrlSet: offState.dlCtrls,
      isCancelled: () => offState.dlCancel,
      onProgress: (st) => {
        if (!offState.activeDl) return;
        offState.activeDl.done = st.done;
        offState.activeDl.fail = st.fail;
        offState.activeDl.total = st.total;
        offState.activeDl.cachedSkipped = st.cachedSkipped;
        offState.activeDl.retries429 = st.retries429;
        offState.activeDl.throttled = st.throttled;
        offState.activeDl.concurrency = st.concurrency;
        offState.activeDl.tilesPerSec = st.tilesPerSec;
        offState.activeDl.etaText = st.etaText;
        offState.activeDl.msg = st.phase + ' · ' + nf(st.done) + '/' + nf(st.total);
        offSyncBgPill();
        if (offState.hubOn) {
          const pct = st.total ? Math.min(100, Math.round((st.done / st.total) * 100)) : 100;
          const msgEl = $('ohDlMsg'), fillEl = $('ohDlFill'), statsEl = $('ohDlStats');
          if (msgEl && fillEl) {
            msgEl.textContent = offState.activeDl.msg + ' (' + pct + '%)';
            fillEl.style.width = pct + '%';
            if (statsEl) statsEl.innerHTML = offFormatProgStatsHtml(offState.activeDl);
          } else {
            offHubRender();
          }
        }
      }
    });
  } finally {
    offAbortCtrls(offState.dlCtrls);
    const savedAlp = offLoadAlpCountriesMeta();
    const doneCount = res.done || (offState.activeDl ? offState.activeDl.done : 0);
    const missingCount = Math.max(0, Number(res.missingCount != null ? res.missingCount : (res.fail || 0)) || 0);
    const total = res.total || plan0.totalTiles;
    completed = !offState.dlCancel && doneCount >= total;
    if (offState.dlCancel && offState.dlMode === 'cancel') {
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
        missingCount,
        missingVec: Number(res.missingVec) || 0,
        missingDem: Number(res.missingDem) || 0,
        partial: !completed
      };
      offSaveAlpCountriesMeta(savedAlp);
    }
    offClearAlpMemoryCaches();
    offState.activeDl = null;
    offCallWakeLock();
    offSyncBgPill();
    if (offState.hubOn) offHubRender();
    if (typeof gBeep === 'function') gBeep(completed);
  }
}

async function offResumeAlpFrame(regId) {
  if (offState.activeDl || offState.frameBusy) return;
  const hm = globalThis.HikeMath;
  const regs = offLoadTopoRegions();
  const reg = regs.find(r => r.id === regId && r.kind === 'alptopo');
  if (!reg) return;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const presetId = reg.preset || 'full';
  const plan0 = hm.planAlpTopoCountryDownload({ id: reg.id, name: reg.name, bbox: reg.bounds }, { preset: presetId });
  offState.dlCancel = false;
  offState.dlMode = 'pause';
  offState.throttleUntil = 0;
  offAbortCtrls(offState.dlCtrls);
  offState.activeDl = {
    kind: 'frame',
    id: reg.id,
    name: reg.name,
    preset: plan0.preset,
    done: 0,
    fail: 0,
    cachedSkipped: 0,
    retries429: 0,
    throttled: false,
    concurrency: G_OFF_VEC_CONC,
    tilesPerSec: 0,
    etaText: '',
    total: plan0.totalTiles,
    msg: 'Nastavljam ' + reg.name + '…'
  };
  offCallWakeLock();
  offSyncBgPill();
  offHubRender();

  let res = { plan: plan0, ver: offState.latestVer || 'live', done: 0, total: plan0.totalTiles, fail: 0, retries429: 0 };
  let completed = false;
  try {
    res = await offRunAlpTopoPipeline(reg.bounds, plan0.preset, {
      id: reg.id,
      name: reg.name,
      forceUpdate: false,
      ctrlSet: offState.dlCtrls,
      isCancelled: () => offState.dlCancel,
      onProgress: (st) => {
        if (!offState.activeDl) return;
        offState.activeDl.done = st.done;
        offState.activeDl.fail = st.fail;
        offState.activeDl.total = st.total;
        offState.activeDl.cachedSkipped = st.cachedSkipped;
        offState.activeDl.retries429 = st.retries429;
        offState.activeDl.throttled = st.throttled;
        offState.activeDl.concurrency = st.concurrency;
        offState.activeDl.tilesPerSec = st.tilesPerSec;
        offState.activeDl.etaText = st.etaText;
        offState.activeDl.msg = st.phase + ' · ' + nf(st.done) + '/' + nf(st.total);
        offSyncBgPill();
        if (offState.hubOn) {
          const pct = st.total ? Math.min(100, Math.round((st.done / st.total) * 100)) : 100;
          const msgEl = $('ohDlMsg'), fillEl = $('ohDlFill'), statsEl = $('ohDlStats');
          if (msgEl && fillEl) {
            msgEl.textContent = offState.activeDl.msg + ' (' + pct + '%)';
            fillEl.style.width = pct + '%';
            if (statsEl) statsEl.innerHTML = offFormatProgStatsHtml(offState.activeDl);
          } else {
            offHubRender();
          }
        }
      }
    });
  } finally {
    offAbortCtrls(offState.dlCtrls);
    const curRegs = offLoadTopoRegions();
    const idx = curRegs.findIndex(r => r.id === reg.id);
    const doneCount = res.done || (offState.activeDl ? offState.activeDl.done : 0);
    const missingCount = Math.max(0, Number(res.missingCount != null ? res.missingCount : (res.fail || 0)) || 0);
    const total = res.total || plan0.totalTiles;
    completed = !offState.dlCancel && doneCount >= total;
    if (idx >= 0) {
      if (offState.dlCancel && offState.dlMode === 'cancel') {
        if (curRegs[idx].partial) curRegs.splice(idx, 1);
      } else {
        curRegs[idx] = {
          ...curRegs[idx],
          version: res.ver,
          tileCount: total,
          estMb: res.plan.estMb,
          done: doneCount,
          total,
          missingCount,
          missingVec: Number(res.missingVec) || 0,
          missingDem: Number(res.missingDem) || 0,
          partial: !completed
        };
      }
      offSaveTopoRegions(curRegs);
    }
    offClearAlpMemoryCaches();
    offState.activeDl = null;
    offCallWakeLock();
    offSyncBgPill();
    if (offState.hubOn) offHubRender();
    if (typeof gBeep === 'function') gBeep(completed);
  }
}

function offDeleteAlpCountryAsk(id) {
  const item = globalThis.HikeMath.findAlpTopoItem(id);
  if (!item) return;
  const label = item.parentId ? ('regiju: ' + item.name) : item.name;
  sheet('<b>Obrisati Alpska Topo ' + esc(label) + '?</b><div class="kv">Brišu se samo vektorske i DEM reljefne pločice ove mape koje ne dijele druge preuzete države, regije ili okviri. Markeri i rute ostaju sačuvani.</div>' +
    '<div class="row"><button class="red" onclick="offDeleteAlpCountryYes(\'' + id + '\')">Da, obriši</button><button class="gray" onclick="sheet()">Odustani</button></div>');
}

async function offDeleteAlpCountryYes(id) {
  sheet();
  const item = globalThis.HikeMath.findAlpTopoItem(id);
  const savedAlp = offLoadAlpCountriesMeta();
  const prevMeta = savedAlp[id] || {};
  delete savedAlp[id];
  offSaveAlpCountriesMeta(savedAlp);
  if (item) {
    await offPurgeAlpTilesForBbox(item.bbox, prevMeta.preset || 'full', id, null);
  }
  offClearAlpMemoryCaches();
  if (offState.hubOn) offHubRender();
}

/* ---------- Interactive On-Screen Framing Overlay for Alpska Topo ---------- */
function offGetFrameBounds() {
  const hm = globalThis.HikeMath;
  const LRef = globalThis.L;
  const box = $('gOffFrameBox');
  const mapEl = $('map');
  if (box && mapEl && offState.frameOn) {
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
        bounds: LRef.latLngBounds([south, west], [north, east]),
        south, west, north, east,
        widthKm: Math.round((dist({ lat: midLat, lng: west }, { lat: midLat, lng: east }) / 1000) * 10) / 10,
        heightKm: Math.round((dist({ lat: south, lng: (west + east) / 2 }, { lat: north, lng: (west + east) / 2 }) / 1000) * 10) / 10
      };
    }
  }
  const mb = map.getBounds();
  const fb = hm.computeFrameSelectionBounds({ south: mb.getSouth(), west: mb.getWest(), north: mb.getNorth(), east: mb.getEast() });
  return {
    bounds: LRef.latLngBounds([fb.south, fb.west], [fb.north, fb.east]),
    ...fb
  };
}

function offFrameSetPreset(presetId) {
  if (offState.frameBusy) return;
  const ok = globalThis.HikeMath.ALPTOPO_OFFLINE_PRESETS.some(p => p.id === presetId);
  offState.framePreset = ok ? presetId : 'full';
  const wrap = $('ofdPresets');
  if (wrap) {
    wrap.querySelectorAll('.ofdChip').forEach(btn => {
      const isOn = btn.getAttribute('data-preset') === offState.framePreset;
      btn.classList.toggle('on', isOn);
      btn.setAttribute('aria-checked', isOn ? 'true' : 'false');
    });
  }
  offFrameSync();
}

function offFrameRenderActRow() {
  const row = $('ofdActRow');
  if (!row) return;
  if (offState.frameBusy) {
    row.innerHTML =
      '<button class="ohBtn upd" style="flex:1" id="ofdPauseBtn" onclick="offFramePause()">' + gIco('pause', 'xs') + ' Pauziraj</button>' +
      '<button class="ohBtn red" style="flex:1" id="ofdCancelBtn" onclick="offFrameCancelDl()">' + gIco('x', 'xs') + ' Otkaži</button>';
  } else {
    const f = offState.offB ? { south: offState.offB.getSouth(), west: offState.offB.getWest(), north: offState.offB.getNorth(), east: offState.offB.getEast() } : null;
    const plan = f ? globalThis.HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Okvir', bbox: [f.south, f.west, f.north, f.east] }, { preset: offState.framePreset }) : null;
    const mbLbl = plan ? (' (~' + offFormatMb(plan.estMb) + ' MB)') : '';
    row.innerHTML =
      '<button class="ohBtn" style="flex:1" id="ofdGoBtn" onclick="offGo()">' + gIco('download', 'xs') + ' Preuzmi Alpsku' + mbLbl + '</button>' +
      '<button class="ohBtn sec" id="ofdBackBtn" onclick="offCloseFrame(true)">← Mape</button>';
  }
}

function offFrameSync() {
  if (!offState.frameOn) return;
  const f = offGetFrameBounds();
  offState.offB = f.bounds;
  offState.offZ = Math.round(map.getZoom());
  if ($('gOffFrameTag')) $('gOffFrameTag').textContent = 'ALPSKA TOPO · ' + f.widthKm.toFixed(1) + ' × ' + f.heightKm.toFixed(1) + ' km';
  if ($('ofdNameIn') && !$('ofdNameIn').value.trim()) {
    const autoNm = offAutoAlpFrameName([f.south, f.west, f.north, f.east], offState.framePreset);
    $('ofdNameIn').placeholder = 'Naziv (auto: ' + autoNm + ')';
  }
  offEst();
  if (!offState.frameBusy) offFrameRenderActRow();
  if (typeof gTouchMode !== 'undefined' && !gTouchMode && offState.frameOn && offState.frameFocus === 'dock') {
    offFrameHighlight(0, offState.frameDockIdx);
  }
}

function offFrameDockItems() {
  return [...document.querySelectorAll('#ofdPresets .ofdChip'), $('ofdGoBtn'), $('ofdPauseBtn'), $('ofdCancelBtn'), $('ofdBackBtn')]
    .filter(el => el && el.offsetParent !== null);
}
function offFrameHighlight(delta = 0, explicitIdx = null) {
  document.querySelectorAll('#gOffFrame .g-sel').forEach(el => el.classList.remove('g-sel'));
  if ((typeof gTouchMode !== 'undefined' && gTouchMode) || !offState.frameOn || offState.frameFocus !== 'dock') return;
  const items = offFrameDockItems();
  if (!items.length) { offState.frameDockIdx = 0; return; }
  if (explicitIdx != null) offState.frameDockIdx = ((explicitIdx % items.length) + items.length) % items.length;
  else offState.frameDockIdx = ((offState.frameDockIdx + delta) % items.length + items.length) % items.length;
  const el = items[offState.frameDockIdx];
  if (el) {
    el.classList.add('g-sel');
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
  }
}
function offFrameKey(k, fast = false) {
  if (!offState.frameOn) return;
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
  if (offState.frameFocus === 'dock') {
    if (k === 'back') {
      gBeep(false);
      offState.frameFocus = 'map';
      offFrameHighlight();
      return;
    }
    if (k === 'left' || k === 'up') { gBeep(false); offFrameHighlight(-1); return; }
    if (k === 'right' || k === 'down') { gBeep(false); offFrameHighlight(1); return; }
    if (k === 'ok') {
      const items = offFrameDockItems();
      const el = items[offState.frameDockIdx];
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
    offState.frameFocus = 'dock';
    const items = offFrameDockItems();
    const goIdx = items.indexOf($('ofdGoBtn'));
    offFrameHighlight(0, goIdx >= 0 ? goIdx : 0);
  }
}

function offStartFrame() {
  if (offState.hubOn) { offState.hubOn = false; $('gOffHub').classList.remove('on'); }
  if (typeof globalThis.gTerrain3dIsActive === 'function' && globalThis.gTerrain3dIsActive() && typeof globalThis.gTerrain3dExit === 'function') {
    globalThis.gTerrain3dExit(true, true);
  }
  const resumingActive = offState.frameBusy && offState.frameState;
  offState.frameOn = true;
  if (!resumingActive) offState.frameDidDl = false;
  offState.frameFocus = 'map';
  offState.frameDockIdx = 0;
  locLock = false;
  // Auto-show Alpska Topo while framing so user sees the exact cartography being saved
  if (offState.framePrevLayIdx < 0) offState.framePrevLayIdx = gLayIdx;
  const aIdx = typeof alptopo !== 'undefined' ? gLayers.findIndex(x => x.layer === alptopo) : -1;
  if (aIdx >= 0 && aIdx !== gLayIdx) {
    map.removeLayer(gLayers[gLayIdx].layer);
    gLayIdx = aIdx;
    map.addLayer(gLayers[gLayIdx].layer);
    if (trailsOn) trails.bringToFront();
  }
  document.body.classList.add('off-ui-on');
  $('gOffFrame').classList.add('on');
  offSyncBgPill();
  if (map.dragging && !map.dragging.enabled()) map.dragging.enable();
  if (map.touchZoom && !map.touchZoom.enabled()) map.touchZoom.enable();
  if ($('gOffFrameSub')) {
    $('gOffFrameSub').textContent = (typeof gTouchMode === 'undefined' || gTouchMode)
      ? 'Pomjeri i zumiraj kartu — preuzima Vektor + DEM + fontove'
      : '▲▼◄► pomjeri · +/− zum · OK preuzmi · NAZAD nazad';
  }
  map.on('move', offFrameSync);
  map.on('zoom', offFrameSync);
  if (resumingActive) {
    const st = offState.frameState;
    if ($('gOffFrameProg')) {
      $('gOffFrameProg').innerHTML =
        '<div id="ofdProgMsg">' + esc(st.msg || 'Preuzimanje…') + '</div>' +
        '<div class="ohProgStats" id="ofdProgStats">' + offFormatProgStatsHtml(st) + '</div>' +
        '<div class="ohBar"><i id="ofdProgFill" style="width:' + (st.pct || 0) + '%"></i></div>';
    }
    offFrameRenderActRow();
  } else {
    if ($('ofdNameIn')) $('ofdNameIn').value = '';
    if ($('gOffFrameProg')) $('gOffFrameProg').innerHTML = '';
    offFrameSetPreset(offState.framePreset);
  }
  offFrameHighlight();
  gUpdateCross(); gTickHud();
}

function offCloseFrame(reopenHub = false) {
  // Closing the frame overlay MUST NOT abort an active download — let it continue in background with floating pill
  offState.frameOn = false;
  offState.frameFocus = 'map';
  document.querySelectorAll('#gOffFrame .g-sel').forEach(el => el.classList.remove('g-sel'));
  $('gOffFrame').classList.remove('on');
  map.off('move', offFrameSync);
  map.off('zoom', offFrameSync);
  if (!offState.frameBusy) {
    if (!offState.frameDidDl && offState.framePrevLayIdx >= 0 && offState.framePrevLayIdx < gLayers.length && offState.framePrevLayIdx !== gLayIdx) {
      map.removeLayer(gLayers[gLayIdx].layer);
      gLayIdx = offState.framePrevLayIdx;
      map.addLayer(gLayers[gLayIdx].layer);
      if (trailsOn) trails.bringToFront();
    } else if (offState.frameDidDl) {
      try {
        const curLay = gLayers[gLayIdx];
        if (curLay && curLay.id) localStorage.setItem('hike_lay_id', curLay.id);
      } catch (e) {}
    }
    offState.framePrevLayIdx = -1;
  }
  if (reopenHub) {
    offState.country = null;
    offState.cont = null;
    offState.query = '';
    offOpen();
  } else {
    document.body.classList.remove('off-ui-on');
    offSyncBgPill();
    gUpdateCross(); gTickHud();
  }
}

function offEst() {
  if (!offState.offB) return;
  const bbox = [offState.offB.getSouth(), offState.offB.getWest(), offState.offB.getNorth(), offState.offB.getEast()];
  const plan = globalThis.HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Okvir', bbox }, { preset: offState.framePreset });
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
  if (!offState.frameBusy) return;
  offState.frameMode = 'pause';
  offState.frameCancel = true;
  offState.cancel = true;
  offAbortCtrls(offState.frameCtrls);
  const msgEl = $('ofdProgMsg');
  if (msgEl) msgEl.textContent = 'Pauziram preuzimanje…';
}

function offFrameCancelDl() {
  if (!offState.frameBusy) return;
  offState.frameMode = 'cancel';
  offState.frameCancel = true;
  offState.cancel = true;
  offAbortCtrls(offState.frameCtrls);
  const msgEl = $('ofdProgMsg');
  if (msgEl) msgEl.textContent = 'Otkazujem preuzimanje…';
}

async function offGo() {
  if (offState.frameBusy) {
    offFramePause();
    return;
  }
  if (offState.activeDl) {
    const prog = $('gOffFrameProg');
    if (prog) prog.innerHTML = '<span style="color:#fcd34d">Drugo preuzimanje je već aktivno.</span>';
    return;
  }
  offFrameSync();
  const snap = offGetFrameBounds();
  const bbox = [snap.south, snap.west, snap.north, snap.east];
  const plan0 = globalThis.HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Okvir', bbox }, { preset: offState.framePreset });
  const prog = $('gOffFrameProg');
  if (!plan0) return;
  if (plan0.totalTiles > G_OFF_FRAME_MAX_TILES) {
    if (prog) prog.innerHTML = '<span style="color:#fca5a5">Previše pločica (' + nf(plan0.totalTiles) + ' > ' + nf(G_OFF_FRAME_MAX_TILES) + '). Uvećaj kartu (+) ili odaberi Z13/Z12.</span>';
    if (typeof gBeep === 'function') gBeep(false);
    return;
  }

  offState.frameBusy = true;
  offState.frameCancel = false;
  offState.frameMode = 'pause';
  offState.cancel = false;
  offState.throttleUntil = 0;
  offAbortCtrls(offState.frameCtrls);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const typedName = ($('ofdNameIn') && $('ofdNameIn').value || '').trim();
  const regName = typedName || offAutoAlpFrameName(bbox, plan0.preset);
  offState.frameActiveRegId = 'alpframe_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  offState.frameState = {
    name: regName,
    done: 0,
    total: plan0.totalTiles,
    pct: 0,
    cachedSkipped: 0,
    throttled: false,
    concurrency: G_OFF_VEC_CONC,
    tilesPerSec: 0,
    etaText: '',
    msg: 'Pripremam Alpsku Topo (' + nf(plan0.totalTiles) + ' pločica)…'
  };
  offCallWakeLock();
  offSyncBgPill();

  offFrameRenderActRow();
  if (prog) {
    prog.innerHTML = '<div id="ofdProgMsg">' + esc(offState.frameState.msg) + '</div>' +
      '<div class="ohProgStats" id="ofdProgStats"></div>' +
      '<div class="ohBar"><i id="ofdProgFill" style="width:0%"></i></div>';
  }

  let res = { plan: plan0, ver: offState.latestVer || 'live', done: 0, total: plan0.totalTiles, fail: 0, retries429: 0 };
  let completed = false;
  try {
    res = await offRunAlpTopoPipeline(bbox, plan0.preset, {
      id: offState.frameActiveRegId,
      name: regName,
      forceUpdate: false,
      ctrlSet: offState.frameCtrls,
      isCancelled: () => offState.frameCancel,
      onProgress: (st) => {
        const pct = st.total ? Math.min(100, Math.round((st.done / st.total) * 100)) : 100;
        const msgTxt = st.phase + ' · ' + nf(st.done) + '/' + nf(st.total) + ' (' + pct + '%)';
        if (offState.frameState) {
          offState.frameState.done = st.done;
          offState.frameState.total = st.total;
          offState.frameState.pct = pct;
          offState.frameState.cachedSkipped = st.cachedSkipped;
          offState.frameState.throttled = st.throttled;
          offState.frameState.concurrency = st.concurrency;
          offState.frameState.tilesPerSec = st.tilesPerSec;
          offState.frameState.etaText = st.etaText;
          offState.frameState.msg = msgTxt;
        }
        offSyncBgPill();
        const msgEl = $('ofdProgMsg'), statsEl = $('ofdProgStats'), fillEl = $('ofdProgFill');
        if (msgEl) msgEl.textContent = msgTxt;
        if (statsEl && offState.frameState) statsEl.innerHTML = offFormatProgStatsHtml(offState.frameState);
        if (fillEl) fillEl.style.width = pct + '%';
      }
    });

    const total = res.total || plan0.totalTiles;
    const missingCount = Math.max(0, Number(res.missingCount != null ? res.missingCount : (res.fail || 0)) || 0);
    completed = !offState.frameCancel && res.done >= total;

    if (completed || (offState.frameCancel && offState.frameMode === 'pause' && res.done >= 1)) {
      offState.frameDidDl = true;
      const regs = offLoadTopoRegions();
      regs.unshift({
        id: offState.frameActiveRegId,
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
        missingCount,
        missingVec: Number(res.missingVec) || 0,
        missingDem: Number(res.missingDem) || 0,
        partial: !completed,
        estMb: res.plan.estMb,
        createdAt: Date.now()
      });
      offSaveTopoRegions(regs);
      if (completed && $('ofdNameIn')) $('ofdNameIn').value = '';
    }

    if (prog) {
      if (completed && missingCount === 0) {
        prog.innerHTML = '<b>✓ Gotovo</b> – ' + nf(total) + ' Alpska Topo pločica spremljeno (≈ ' + offFormatMb(res.plan.estMb) + ' MB).';
      } else if (completed && missingCount > 0) {
        prog.innerHTML = '<span style="color:#fcd34d">⚠ Sačuvano, ali fali ' + nf(missingCount) + ' pločica nakon 3 pokušaja — otvori "Mape" i klikni <b>Dopuni nedostajuće</b>.</span>';
      } else if (offState.frameCancel && offState.frameMode === 'pause' && res.done >= 1) {
        const pct = total ? Math.min(99, Math.round((res.done / total) * 100)) : 0;
        prog.innerHTML = '<span style="color:#fcd34d">⏸ Pauzirano (' + pct + '%) — možeš nastaviti iz liste mapa.</span>';
      } else {
        prog.innerHTML = '<span style="color:#fca5a5">Otkazano.</span>';
      }
    }
  } finally {
    offAbortCtrls(offState.frameCtrls);
    offClearAlpMemoryCaches();
    offState.frameBusy = false;
    offState.frameActiveRegId = null;
    offState.frameState = null;
    offCallWakeLock();
    offSyncBgPill();
    offFrameRenderActRow();
    if (offState.hubOn) offHubRender();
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
    try { await caches.delete(getOffMvtCacheName()); } catch (e) {}
    try { await caches.delete(getOffDemCacheName()); } catch (e) {}
  }
  if (typeof gAtClearPersistentRenderedCache === 'function') {
    try { await gAtClearPersistentRenderedCache(); } catch (e) {}
  }
  try { await idb('tiles', 'readwrite', o => o.clear()); } catch (e) {}
  offClearAlpMemoryCaches();
  sheet();
  if ($('gOffFrameProg')) $('gOffFrameProg').innerHTML = '<span style="color:#86efac">✓ Sve offline mape obrisane.</span>';
  if (offState.hubOn) offHubRender();
}

/* ---------- Public Window Contract (ESM Bridge) ---------- */
Object.defineProperty(window, 'gOffHubOn', {
  get: () => offState.hubOn,
  set: (v) => { offState.hubOn = v; },
  configurable: true
});
Object.defineProperty(window, 'gOffFrameOn', {
  get: () => offState.frameOn,
  set: (v) => { offState.frameOn = v; },
  configurable: true
});
Object.defineProperty(window, 'gOffQuery', {
  get: () => offState.query,
  set: (v) => { offState.query = v; },
  configurable: true
});
Object.defineProperty(window, 'gOffCountry', {
  get: () => offState.country,
  set: (v) => { offState.country = v; },
  configurable: true
});
Object.defineProperty(window, 'gOffCont', {
  get: () => offState.cont,
  set: (v) => { offState.cont = v; },
  configurable: true
});
Object.defineProperty(window, 'gOffHubIdx', {
  get: () => offState.hubIdx,
  set: (v) => { offState.hubIdx = v; },
  configurable: true
});

window.offIsDownloading = offIsDownloading;
window.offMenuSubtitle = offMenuSubtitle;
window.offOpen = offOpen;
window.offHubClose = offHubClose;
window.offHubRender = offHubRender;
window.offHubHighlight = offHubHighlight;
window.offHubActivate = offHubActivate;
window.offCloseFrame = offCloseFrame;
window.offFrameKey = offFrameKey;
window.offOpenActiveDownload = offOpenActiveDownload;
window.offHubSetTab = offHubSetTab;
window.offStartFrame = offStartFrame;
window.offFrameSetPreset = offFrameSetPreset;
window.offGo = offGo;
window.offHubSearch = offHubSearch;
window.offOpenCountryRegions = offOpenCountryRegions;
window.offSwitchToAlpTopo = offSwitchToAlpTopo;
window.offShowTopoRegion = offShowTopoRegion;
window.offAskAlpDownload = offAskAlpDownload;
window.offDownloadAlpCountry = offDownloadAlpCountry;
window.offResumeAlpFrame = offResumeAlpFrame;
window.offPauseCountryDl = offPauseCountryDl;
window.offCancelCountryDl = offCancelCountryDl;
window.offDeleteAlpCountryAsk = offDeleteAlpCountryAsk;
window.offDeleteAlpCountryYes = offDeleteAlpCountryYes;
window.offDeleteTopoRegionAsk = offDeleteTopoRegionAsk;
window.offDeleteTopoRegionYes = offDeleteTopoRegionYes;
window.offFramePause = offFramePause;
window.offFrameCancelDl = offFrameCancelDl;
window.offClearYes = offClearYes;
window.offClearAsk = offClearAsk;
