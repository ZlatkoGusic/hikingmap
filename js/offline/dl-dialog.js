// ViaPeak — Offline Maps Download Quality Dialog & Progress UI Sync (Nivo 2, split from downloads.js)
import {
  offState,
  offFormatProgStatsHtml,
  offSyncBgPill,
  offTranslatePipelinePhase
} from './state.js';
import { offFormatMb } from './storage.js';
import { t, getLang } from '../core/i18n.js';

export function offAskAlpDownload(id, forceUpdate = false, presetId = 'balanced') {
  if (offState.activeDl || offState.frameBusy) return;
  const hm = globalThis.HikeMath;
  const raw = hm.findAlpTopoItem(id);
  if (!raw) return;
  const lang = getLang();
  const item = hm.localizeOfflineRegion ? hm.localizeOfflineRegion(raw, lang) : raw;
  const activePreset = (presetId === 'full' || presetId === 'balanced') ? presetId : 'balanced';
  const fastPlan = hm.planAlpTopoCountryDownload(item, { preset: 'balanced' });
  const detPlan = hm.planAlpTopoCountryDownload(item, { preset: 'full' });
  const plan = activePreset === 'full' ? detPlan : fastPlan;
  if (!plan) return;

  const pBal = hm.localizeOfflinePreset
    ? hm.localizeOfflinePreset(hm.ALPTOPO_OFFLINE_PRESETS.find(p => p.id === 'balanced'), lang)
    : hm.ALPTOPO_OFFLINE_PRESETS[0];
  const pFull = hm.localizeOfflinePreset
    ? hm.localizeOfflinePreset(hm.ALPTOPO_OFFLINE_PRESETS.find(p => p.id === 'full'), lang)
    : hm.ALPTOPO_OFFLINE_PRESETS[1];

  const opts = [
    { id: 'balanced', title: pBal.label, hint: pBal.hint, plan: fastPlan },
    { id: 'full', title: pFull.label, hint: pFull.hint, plan: detPlan }
  ];

  const presetCards = opts.map(o => {
    const isSel = o.id === activePreset;
    return '<button type="button" class="ohPresetOpt' + (isSel ? ' on' : '') + '" onclick="offAskAlpDownload(\'' + item.id + '\',' + (forceUpdate ? 'true' : 'false') + ',\'' + o.id + '\')">' +
      '<div class="ohPresetHead"><span class="ohPresetTitle">' + esc(o.title) + '</span><span class="ohPresetSize">≈ ' + offFormatMb(o.plan.estMb) + ' MB</span></div>' +
      '<div class="ohPresetHint">' + esc(o.hint) + ' · ' + nf(o.plan.totalTiles) + ' ' + esc(t('off.tiles')) + '</div>' +
    '</button>';
  }).join('');

  const rawParent = item.parentId ? hm.WORLD_OFFLINE_CATALOG.find(x => x.id === item.parentId) : null;
  const parentCountry = rawParent && hm.localizeOfflineRegion ? hm.localizeOfflineRegion(rawParent, lang) : rawParent;
  const heading = parentCountry ? (parentCountry.name + ' · ' + item.name) : item.name;
  const descLine = item.desc ? ('<div style="margin-bottom:5px;opacity:.85">' + esc(item.desc) + '</div>') : '';

  sheet(
    '<b>' + esc(t('off.brand')) + ' · ' + esc(heading) + '</b>' +
    '<div class="kv">' + descLine + esc(t('off.askQuality')) + '</div>' +
    '<div class="ohPresetList">' + presetCards + '</div>' +
    '<div class="kv" style="margin-top:6px">' +
      t('off.askVecLine', { min: plan.vecMinZ, max: plan.vecMaxZ, tiles: nf(plan.vecTilesCount), mb: offFormatMb(plan.vecMb) }) + '<br>' +
      t('off.askDemLine', { min: plan.demMinZ, max: plan.demMaxZ, tiles: nf(plan.demTilesCount), mb: offFormatMb(plan.demMb), px: plan.demTileSize }) + '<br>' +
      esc(t('off.askBgLine')) +
    '</div>' +
    '<div class="row" style="margin-top:8px">' +
      '<button onclick="sheet();offDownloadAlpCountry(\'' + item.id + '\',' + (forceUpdate ? 'true' : 'false') + ',\'' + esc(plan.preset) + '\')">' +
        gIco('download', 'xs') + ' ' + esc(t('off.btnDownload', { mb: offFormatMb(plan.estMb) })) +
      '</button>' +
      '<button class="gray" onclick="sheet()">' + esc(t('off.delCancel')) + '</button>' +
    '</div>'
  );
}

export function offApplyHubDlProgress(st, onHubRender) {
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
  offState.activeDl.msg = offTranslatePipelinePhase(st.phase) + ' · ' + nf(st.done) + '/' + nf(st.total);
  offSyncBgPill();
  if (offState.hubOn) {
    const pct = st.total ? Math.min(100, Math.round((st.done / st.total) * 100)) : 100;
    const msgEl = $('ohDlMsg'), fillEl = $('ohDlFill'), statsEl = $('ohDlStats');
    if (msgEl && fillEl) {
      msgEl.textContent = offState.activeDl.msg + ' (' + pct + '%)';
      fillEl.style.width = pct + '%';
      if (statsEl) statsEl.innerHTML = offFormatProgStatsHtml(offState.activeDl);
    } else if (typeof onHubRender === 'function') {
      onHubRender();
    }
  }
}
