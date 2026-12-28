// ViaPeak — Alpska Topo Offline Maps Hub (Countries, Sub-Regions & Alpska Topo Frame)
/* ---------- Offline Mape (Isključivo Alpska Topo: Države, Regije i Topo okvir) ---------- */
import {
  getOffMvtCacheName,
  getOffDemCacheName,
  offState,
  offIsDownloading,
  offSyncBgPill,
  offClearAlpMemoryCaches
} from './offline/state.js';
import {
  offLoadAlpCountriesMeta,
  offSaveAlpCountriesMeta,
  offSaveTopoRegions,
  offDetectCurrentCountry,
  offMenuSubtitle
} from './offline/storage.js';
import {
  offBindHubActionHandlers,
  offSwitchToAlpTopo,
  offShowTopoRegion,
  offDeleteTopoRegionAsk,
  offDeleteTopoRegionYes,
  offDeleteAlpCountryAsk,
  offDeleteAlpCountryYes
} from './offline/hub-actions.js';
import {
  offCheckWorldUpdates,
  offHubHighlight,
  offHubActivate,
  offSyncTabButtons,
  offHubClose,
  offOpenCountryRegions,
  offHubRender,
  offHubSearch
} from './offline/hub-ui.js';
import { offAskAlpDownload } from './offline/dl-dialog.js';
import {
  offPauseCountryDl,
  offCancelCountryDl,
  offDownloadAlpCountry,
  offResumeAlpFrame
} from './offline/downloads.js';
import {
  offBindFrameHandlers,
  offFrameSetPreset,
  offFrameKey,
  offStartFrame,
  offCloseFrame,
  offFrameSync,
  offFrameRenderActRow
} from './offline/frame-ui.js';
import {
  offFramePause,
  offFrameCancelDl,
  offGo
} from './offline/frame-dl.js';
import { t, onLangChange } from './core/i18n.js';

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

offBindHubActionHandlers({
  onHubRender: offHubRender,
  onHubClose: offHubClose
});
offBindFrameHandlers({
  onReopenHub: () => offOpen()
});

onLangChange(() => {
  offSyncBgPill();
  if (offState.hubOn) offHubRender();
  if (offState.frameOn) {
    if ($('gOffFrameSub')) {
      $('gOffFrameSub').textContent = (typeof gTouchMode === 'undefined' || gTouchMode)
        ? t('off.frameSubTouch')
        : t('off.frameSubGlove');
    }
    offFrameSync();
    offFrameRenderActRow();
  }
});

function offClearAsk() {
  sheet('<b>' + esc(t('off.clearAllTitle')) + '</b><div class="kv">' + esc(t('off.clearAllDesc')) + '</div>' +
    '<div class="row"><button class="red" onclick="offClearYes()">' + esc(t('off.clearAllYes')) + '</button>' +
    '<button class="gray" onclick="sheet()">' + esc(t('off.clearAllNo')) + '</button></div>');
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
  if ($('gOffFrameProg')) $('gOffFrameProg').innerHTML = '<span style="color:#86efac">' + esc(t('off.clearAllDone')) + '</span>';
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
