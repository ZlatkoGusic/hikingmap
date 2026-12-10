// ViaPeak — Offline Maps Country, Region & Frame-Resume Download Flows (Nivo 4)
import {
  G_OFF_VEC_CONC,
  offState,
  offAbortCtrls,
  offCallWakeLock,
  offFormatProgStatsHtml,
  offSyncBgPill,
  offClearAlpMemoryCaches
} from './state.js';
import {
  offLoadAlpCountriesMeta,
  offSaveAlpCountriesMeta,
  offLoadTopoRegions,
  offSaveTopoRegions,
  offFormatMb
} from './storage.js';
import {
  offRunAlpTopoPipeline
} from './pipeline.js';
import {
  offHubRender
} from './hub-ui.js';

export function offPauseCountryDl() {
  offState.dlMode = 'pause';
  offState.dlCancel = true;
  offAbortCtrls(offState.dlCtrls);
  if (offState.activeDl && $('ohDlMsg')) $('ohDlMsg').textContent = 'Pauziram preuzimanje…';
}

export function offCancelCountryDl() {
  offState.dlMode = 'cancel';
  offState.dlCancel = true;
  offAbortCtrls(offState.dlCtrls);
  if (offState.activeDl && $('ohDlMsg')) $('ohDlMsg').textContent = 'Otkazujem preuzimanje…';
}

export function offAskAlpDownload(id, forceUpdate = false, presetId = 'balanced') {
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

export async function offDownloadAlpCountry(id, forceUpdate = false, presetId = 'balanced') {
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

export async function offResumeAlpFrame(regId) {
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
