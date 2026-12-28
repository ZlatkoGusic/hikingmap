// ViaPeak — Offline Maps Country, Region & Frame-Resume Download Flows (Nivo 4)
import {
  G_OFF_VEC_CONC,
  offState,
  offAbortCtrls,
  offCallWakeLock,
  offSyncBgPill,
  offClearAlpMemoryCaches
} from './state.js';
import {
  offLoadAlpCountriesMeta,
  offSaveAlpCountriesMeta,
  offLoadTopoRegions,
  offSaveTopoRegions
} from './storage.js';
import { offRunAlpTopoPipeline } from './pipeline.js';
import { offHubRender } from './hub-ui.js';
import { offApplyHubDlProgress } from './dl-dialog.js';
import { t, getLang } from '../core/i18n.js';

export function offPauseCountryDl() {
  offState.dlMode = 'pause';
  offState.dlCancel = true;
  offAbortCtrls(offState.dlCtrls);
  if (offState.activeDl && $('ohDlMsg')) $('ohDlMsg').textContent = t('off.pausing');
}

export function offCancelCountryDl() {
  offState.dlMode = 'cancel';
  offState.dlCancel = true;
  offAbortCtrls(offState.dlCtrls);
  if (offState.activeDl && $('ohDlMsg')) $('ohDlMsg').textContent = t('off.cancelling');
}

export async function offDownloadAlpCountry(id, forceUpdate = false, presetId = 'balanced') {
  if (offState.activeDl || offState.frameBusy) return;
  const hm = globalThis.HikeMath;
  const item = hm.findAlpTopoItem(id);
  if (!item) return;
  const locItem = hm.localizeOfflineRegion ? hm.localizeOfflineRegion(item, getLang()) : item;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const plan0 = hm.planAlpTopoCountryDownload(item, { preset: presetId });
  offState.dlCancel = false;
  offState.dlMode = 'pause';
  offState.throttleUntil = 0;
  offAbortCtrls(offState.dlCtrls);
  offState.activeDl = {
    kind: 'alptopo',
    id: item.id,
    name: locItem.name,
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
    msg: t('off.fontsFor', { name: locItem.name })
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
      onProgress: (st) => offApplyHubDlProgress(st, offHubRender)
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
    msg: t('off.resumingName', { name: reg.name })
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
      onProgress: (st) => offApplyHubDlProgress(st, offHubRender)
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
