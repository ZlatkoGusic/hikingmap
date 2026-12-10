// ViaPeak — Alpska Topo Offline Maps Hub (Countries, Sub-Regions & Alpska Topo Frame)
/* ---------- Offline Mape (Isključivo Alpska Topo: Države, Regije i Topo okvir) ---------- */
import {
  G_OFF_FRAME_MAX_TILES,
  G_OFF_VEC_CONC,
  getOffMvtCacheName,
  getOffDemCacheName,
  offState,
  offAbortCtrls,
  offIsDownloading,
  offCallWakeLock,
  offFormatProgStatsHtml,
  offSyncBgPill,
  offClearAlpMemoryCaches
} from './offline/state.js';
import {
  offLoadAlpCountriesMeta,
  offSaveAlpCountriesMeta,
  offLoadTopoRegions,
  offSaveTopoRegions,
  offAutoAlpFrameName,
  offDetectCurrentCountry,
  offFormatMb,
  offMenuSubtitle
} from './offline/storage.js';
import {
  offRunAlpTopoPipeline
} from './offline/pipeline.js';
import {
  offCheckWorldUpdates,
  offHubHighlight,
  offHubActivate,
  offSyncTabButtons,
  offHubClose,
  offOpenCountryRegions,
  offSwitchToAlpTopo,
  offShowTopoRegion,
  offDeleteTopoRegionAsk,
  offDeleteTopoRegionYes,
  offDeleteAlpCountryAsk,
  offDeleteAlpCountryYes,
  offHubRender,
  offHubSearch
} from './offline/hub-ui.js';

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
function offHubSetTab(tab) {
  if (tab === 'frame') { offStartFrame(); return; }
  offState.hubTab = 'alptopo';
  offState.cont = null;
  offState.country = null;
  offState.hubIdx = 0;
  offSyncTabButtons();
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
