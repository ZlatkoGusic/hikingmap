// ViaPeak — Offline Maps Hub Card Renderers (Nivo 2)
import {
  offState,
  offFormatProgStatsHtml
} from './state.js';
import {
  offPresetShortLabel,
  offFormatMb,
  offFormatVerDate
} from './storage.js';
import { t, getLang } from '../core/i18n.js';

export function offRenderTopoRegionCard(reg) {
  const isAlp = reg.kind === 'alptopo';
  const isActive = offState.activeDl && offState.activeDl.kind === 'frame' && offState.activeDl.id === reg.id;
  const partialPct = (reg.partial && reg.total) ? Math.min(99, Math.round((reg.done / reg.total) * 100)) : 0;
  const dims = (reg.widthKm && reg.heightKm) ? (reg.widthKm.toFixed(1) + ' × ' + reg.heightKm.toFixed(1) + ' km · ') : '';
  const presetTag = isAlp ? (' · ' + offPresetShortLabel(reg.preset || 'full')) : '';
  const tilesTag = reg.tileCount ? (nf(reg.tileCount) + ' ' + esc(t('off.tiles')) + ' · ') : '';
  const sub = dims + tilesTag + '≈ ' + offFormatMb(reg.estMb) + ' MB' + presetTag;
  const missingCount = Math.max(0, Number(reg.missingCount) || 0);
  const badge = isActive
    ? '<span class="ohBadge upd">' + esc(t('off.badgeDl')) + '</span>'
    : (reg.partial
      ? '<span class="ohBadge upd">' + gIco('pause', 'xs') + ' ' + esc(t('off.badgePaused', { pct: partialPct })) + '</span>'
      : (missingCount > 0
        ? '<span class="ohBadge upd">' + esc(t('off.badgeMissing', { n: nf(missingCount) })) + '</span>'
        : '<span class="ohBadge ok">' + gIco('check', 'xs') + esc(isAlp ? t('off.badgeFrameAlp') : t('off.badgeFrame')) + '</span>'));

  let progHtml = '';
  if (isActive) {
    const pct = offState.activeDl.total ? Math.min(100, Math.round((offState.activeDl.done / offState.activeDl.total) * 100)) : 0;
    const statsHtml = offFormatProgStatsHtml(offState.activeDl);
    progHtml = '<div class="ohProg"><div class="ohMeta" id="ohDlMsg">' + esc(offState.activeDl.msg) + ' (' + pct + '%)</div>' +
      '<div class="ohProgStats" id="ohDlStats">' + statsHtml + '</div>' +
      '<div class="ohBar"><i id="ohDlFill" style="width:' + pct + '%"></i></div></div>';
  } else if (reg.partial && partialPct > 0) {
    progHtml = '<div class="ohProg"><div class="ohMeta">' + esc(t('off.savedPct', { pct: partialPct, done: nf(reg.done), total: nf(reg.total) })) + '</div>' +
      '<div class="ohBar"><i style="width:' + partialPct + '%;background:linear-gradient(90deg,#d97706,#fbbf24)"></i></div></div>';
  } else if (missingCount > 0 && isAlp) {
    progHtml = '<div class="ohProg"><div class="ohMeta" style="color:#f59e0b">' + esc(t('off.missingFrameNote', { n: nf(missingCount) })) + '</div></div>';
  }

  let actsHtml = '';
  if (isActive) {
    actsHtml = '<button class="ohBtn upd" onclick="offPauseCountryDl()">' + gIco('pause', 'xs') + ' ' + esc(t('off.btnPause')) + '</button>' +
      '<button class="ohBtn red" onclick="offCancelCountryDl()">' + gIco('x', 'xs') + ' ' + esc(t('off.btnCancel')) + '</button>';
  } else if (reg.partial && isAlp) {
    actsHtml = '<button class="ohBtn" onclick="offResumeAlpFrame(\'' + reg.id + '\')">' + gIco('play', 'xs') + ' ' + esc(t('off.btnResume')) + '</button>' +
      '<button class="ohBtn red" onclick="offDeleteTopoRegionAsk(\'' + reg.id + '\')">' + gIco('trash', 'xs') + ' ' + esc(t('off.btnDelete')) + '</button>';
  } else {
    actsHtml =
      (missingCount > 0 && isAlp ? '<button class="ohBtn upd" onclick="offResumeAlpFrame(\'' + reg.id + '\')">' + gIco('refresh', 'xs') + ' ' + esc(t('off.btnRepair', { n: nf(missingCount) })) + '</button>' : '') +
      '<button class="ohBtn" onclick="offShowTopoRegion(\'' + reg.id + '\')">' + gIco('mountain', 'xs') + ' ' + esc(t('off.btnOpen')) + '</button>' +
      '<button class="ohBtn red" onclick="offDeleteTopoRegionAsk(\'' + reg.id + '\')">' + gIco('trash', 'xs') + ' ' + esc(t('off.btnDelete')) + '</button>';
  }

  return '<div class="ohCard">' +
    '<div class="ohRowTop"><div class="ohName">' + esc(reg.name) + badge + '</div></div>' +
    '<div class="ohMeta">' + sub + '</div>' +
    progHtml +
    '<div class="ohActs">' + actsHtml + '</div>' +
  '</div>';
}

export function offRenderAlpItemCard(rawItem, savedAlp, opts = {}) {
  const hm = globalThis.HikeMath;
  const lang = getLang();
  const item = hm.localizeOfflineRegion ? hm.localizeOfflineRegion(rawItem, lang) : rawItem;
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

  let savedRegCnt = 0;
  let activeReg = null;
  if (hasRegions) {
    for (let i = 0; i < regions.length; i++) {
      const rm = savedAlp[regions[i].id];
      if (rm && !rm.partial) savedRegCnt++;
      if (offState.activeDl && offState.activeDl.kind === 'alptopo' && offState.activeDl.id === regions[i].id) {
        activeReg = hm.localizeOfflineRegion ? hm.localizeOfflineRegion(regions[i], lang) : regions[i];
      }
    }
  }

  const missingCount = Math.max(0, Number(meta && meta.missingCount) || 0);
  const badge = isActive
    ? '<span class="ohBadge upd">' + esc(t('off.badgeDl')) + '</span>'
    : (activeReg
      ? '<span class="ohBadge upd">' + esc(t('off.badgeDlReg', { name: activeReg.name })) + '</span>'
      : (meta
        ? (meta.partial
          ? '<span class="ohBadge upd">' + gIco('pause', 'xs') + ' ' + esc(partialPct ? t('off.badgePaused', { pct: partialPct }) : t('off.badgePausedPlain')) + '</span>'
          : (missingCount > 0
            ? '<span class="ohBadge upd">' + esc(t('off.badgeMissing', { n: nf(missingCount) })) + '</span>'
            : (hasUpd ? '<span class="ohBadge upd">' + gIco('refresh', 'xs') + esc(t('off.badgeNew')) + '</span>' : '<span class="ohBadge ok">' + gIco('check', 'xs') + esc(t('off.badgeOffline')) + '</span>')))
        : (savedRegCnt > 0 ? '<span class="ohBadge ok">' + gIco('check', 'xs') + esc(t('off.badgeRegCnt', { done: savedRegCnt, total: regions.length })) + '</span>' : '')));

  const rawParent = (item.parentId && !opts.hideParent) ? hm.WORLD_OFFLINE_CATALOG.find(x => x.id === item.parentId) : null;
  const parentCountry = rawParent && hm.localizeOfflineRegion ? hm.localizeOfflineRegion(rawParent, lang) : rawParent;
  const rawCont = hm.WORLD_OFFLINE_CONTINENTS.find(x => x.id === item.cont);
  const contObj = rawCont && hm.localizeOfflineContinent ? hm.localizeOfflineContinent(rawCont, lang) : rawCont;
  const prefix = parentCountry ? (parentCountry.name + ' · ') : (contObj && !opts.hideCont ? (contObj.name + ' · ') : '');
  const fastPlan = hm.planAlpTopoCountryDownload(item, { preset: 'balanced' });
  const detPlan = hm.planAlpTopoCountryDownload(item, { preset: 'full' });
  const zoomTag = t('off.zoomTag', { vec: (meta && meta.vecMaxZ ? meta.vecMaxZ : plan.vecMaxZ), dem: (meta && meta.demMaxZ ? meta.demMaxZ : plan.demMaxZ) });
  const sub = meta
    ? esc(t('off.subMeta', { prefix, tiles: nf(meta.total || plan.totalTiles), mb: offFormatMb(meta.estMb || plan.estMb), zoom: zoomTag, date: offFormatVerDate(meta.version) }))
    : esc(t('off.subUnavail', { prefix, fastMb: offFormatMb(fastPlan.estMb), detMb: offFormatMb(detPlan.estMb) }));
  const descHtml = item.desc ? '<div class="ohDesc">' + esc(item.desc) + '</div>' : '';

  let progHtml = '';
  if (isActive) {
    const pct = offState.activeDl.total ? Math.min(100, Math.round((offState.activeDl.done / offState.activeDl.total) * 100)) : 0;
    const statsHtml = offFormatProgStatsHtml(offState.activeDl);
    progHtml = '<div class="ohProg"><div class="ohMeta" id="ohDlMsg">' + esc(offState.activeDl.msg) + ' (' + pct + '%)</div>' +
      '<div class="ohProgStats" id="ohDlStats">' + statsHtml + '</div>' +
      '<div class="ohBar"><i id="ohDlFill" style="width:' + pct + '%"></i></div></div>';
  } else if (meta && meta.partial && partialPct > 0) {
    progHtml = '<div class="ohProg"><div class="ohMeta">' + esc(t('off.savedPct', { pct: partialPct, done: nf(meta.done), total: nf(meta.total) })) + '</div>' +
      '<div class="ohBar"><i style="width:' + partialPct + '%;background:linear-gradient(90deg,#d97706,#fbbf24)"></i></div></div>';
  } else if (meta && !meta.partial && missingCount > 0) {
    progHtml = '<div class="ohProg"><div class="ohMeta" style="color:#f59e0b">' + esc(t('off.missingCountryNote', { n: nf(missingCount) })) + '</div></div>';
  }

  let actsHtml = '';
  if (isActive) {
    actsHtml = '<button class="ohBtn upd" onclick="offPauseCountryDl()">' + gIco('pause', 'xs') + ' ' + esc(t('off.btnPause')) + '</button>' +
      '<button class="ohBtn red" onclick="offCancelCountryDl()">' + gIco('x', 'xs') + ' ' + esc(t('off.btnCancel')) + '</button>';
  } else if (hasRegions) {
    actsHtml = '<button class="ohBtn" onclick="offOpenCountryRegions(\'' + item.id + '\')">' + gIco('layers', 'xs') + ' ' + esc(t('off.btnRegions', { n: regions.length })) + '</button>';
    if (meta && !meta.partial) {
      if (missingCount > 0) {
        actsHtml += '<button class="ohBtn upd" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' ' + esc(t('off.btnRepair', { n: nf(missingCount) })) + '</button>';
      }
      actsHtml += '<button class="ohBtn sec" onclick="offSwitchToAlpTopo(\'' + item.id + '\')">' + gIco('mountain', 'xs') + ' ' + esc(t('off.btnOpen')) + '</button>' +
        '<button class="ohBtn red" onclick="offDeleteAlpCountryAsk(\'' + item.id + '\')">' + gIco('trash', 'xs') + ' ' + esc(t('off.btnDelete')) + '</button>';
    } else if (meta && meta.partial) {
      actsHtml += '<button class="ohBtn sec" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('play', 'xs') + ' ' + esc(t('off.btnResume')) + '</button>';
    } else {
      actsHtml += '<button class="ohBtn sec" onclick="offAskAlpDownload(\'' + item.id + '\',false,\'balanced\')">' + gIco('download', 'xs') + ' ' + esc(t('off.btnFullCountry', { mb: offFormatMb(fastPlan.estMb) })) + '</button>';
    }
  } else if (meta && !meta.partial) {
    actsHtml =
      (missingCount > 0 ? '<button class="ohBtn upd" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' ' + esc(t('off.btnRepair', { n: nf(missingCount) })) + '</button>' : '') +
      (hasUpd ? '<button class="ohBtn upd" onclick="offAskAlpDownload(\'' + item.id + '\',true,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' ' + esc(t('off.btnUpdate')) + '</button>' : '') +
      '<button class="ohBtn" onclick="offSwitchToAlpTopo(\'' + item.id + '\')">' + gIco('mountain', 'xs') + ' ' + esc(t('off.btnOpen')) + '</button>' +
      '<button class="ohBtn sec" onclick="offAskAlpDownload(\'' + item.id + '\',true,\'' + esc(preset) + '\')">' + gIco('refresh', 'xs') + ' ' + esc(t('off.btnRefresh')) + '</button>' +
      '<button class="ohBtn red" onclick="offDeleteAlpCountryAsk(\'' + item.id + '\')">' + gIco('trash', 'xs') + ' ' + esc(t('off.btnDelete')) + '</button>';
  } else if (meta && meta.partial) {
    actsHtml = '<button class="ohBtn" onclick="offDownloadAlpCountry(\'' + item.id + '\',false,\'' + esc(preset) + '\')">' + gIco('play', 'xs') + ' ' + esc(t('off.btnResume')) + '</button>' +
      '<button class="ohBtn red" onclick="offDeleteAlpCountryAsk(\'' + item.id + '\')">' + gIco('trash', 'xs') + ' ' + esc(t('off.btnDelete')) + '</button>';
  } else {
    actsHtml = '<button class="ohBtn" onclick="offAskAlpDownload(\'' + item.id + '\',false,\'balanced\')">' + gIco('download', 'xs') + ' ' + esc(t('off.btnDownload', { mb: offFormatMb(fastPlan.estMb) })) + '</button>';
  }

  const displayName = opts.titlePrefix ? (opts.titlePrefix + item.name) : item.name;
  return '<div class="ohCard' + (isRec ? ' rec' : '') + '">' +
    (isRec ? '<div class="ohSecTitle ohSecIco ohRecLbl">' + gIco('pin', 'xs') + ' ' + esc(t('off.recLabel')) + '</div>' : '') +
    '<div class="ohRowTop"><div class="ohName">' + esc(displayName) + badge + '</div></div>' +
    descHtml +
    '<div class="ohMeta">' + sub + '</div>' +
    progHtml +
    '<div class="ohActs">' + actsHtml + '</div>' +
  '</div>';
}
