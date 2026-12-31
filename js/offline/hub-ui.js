// ViaPeak — Offline Maps Hub UI, Navigation & Search (Nivo 3)
import {
  offState,
  offSyncBgPill
} from './state.js';
import {
  offLoadAlpCountriesMeta,
  offLoadTopoRegions,
  offExtractOfmVer,
  offFormatVerDate,
  offDetectCurrentCountry,
  offFormatMb
} from './storage.js';
import {
  offRenderTopoRegionCard,
  offRenderAlpItemCard
} from './hub-cards.js';
import { t, getLang } from '../core/i18n.js';

export async function offCheckWorldUpdates() {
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

export function offHubFocusItems() {
  const hub = $('gOffHub');
  if (!hub || !offState.hubOn) return [];
  return [...hub.querySelectorAll('.ohTabs button, #ohBody button')].filter(el => {
    if (el.disabled) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  });
}

export function offHubHighlight(delta = 0, explicitIdx = null) {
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

export function offHubActivate() {
  const items = offHubFocusItems();
  if (!items.length) return;
  const idx = Math.max(0, Math.min(items.length - 1, offState.hubIdx));
  items[idx].click();
}

export function offSyncTabButtons() {
  if ($('ohTabAlp')) {
    $('ohTabAlp').classList.toggle('on', offState.hubTab === 'alptopo');
    $('ohTabAlp').setAttribute('aria-selected', offState.hubTab === 'alptopo' ? 'true' : 'false');
  }
  if ($('ohTabFrame')) {
    $('ohTabFrame').classList.remove('on');
    $('ohTabFrame').setAttribute('aria-selected', 'false');
  }
}

export function offHubClose() {
  offState.hubOn = false;
  $('gOffHub').classList.remove('on');
  $('gOffHub').querySelectorAll('.g-sel').forEach(el => el.classList.remove('g-sel'));
  if (!offState.frameOn) document.body.classList.remove('off-ui-on');
  offSyncBgPill();
  gUpdateCross(); gTickHud();
}

export function offOpenCountryRegions(countryId) {
  offState.country = countryId || null;
  offState.query = '';
  offState.hubIdx = 2;
  offHubRender();
}

export function offHubRender() {
  const body = $('ohBody');
  if (!body) return;
  const hm = globalThis.HikeMath;
  const lang = getLang();
  const locReg = (it) => (it && hm.localizeOfflineRegion ? hm.localizeOfflineRegion(it, lang) : it);
  const locCont = (ct) => (ct && hm.localizeOfflineContinent ? hm.localizeOfflineContinent(ct, lang) : ct);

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
    if (savedItems.length) parts.push(t(savedItems.length === 1 ? 'off.headOneReg' : 'off.headManyRegs', { n: savedItems.length }));
    if (topoRegs.length) parts.push(t(topoRegs.length === 1 ? 'off.subOneFrame' : 'off.subManyFrames', { n: topoRegs.length }));
    $('ohHeadSub').textContent = parts.length
      ? t('off.headSubSaved', { parts: parts.join(' · '), mb: offFormatMb(totalMb) })
      : t('off.headSubEmpty');
  }

  let html = '';

  if (!offState.query.trim() && !offState.cont && !offState.country) {
    html += '<div class="ohNotice">' + t('off.notice') + '</div>';
  }

  html += '<input class="ohSearch" id="ohSearchIn" type="search" placeholder="' + esc(t('off.searchPh')) + '" value="' + esc(offState.query) + '" oninput="offHubSearch(this.value)">';

  const q = offState.query.trim().toLowerCase();
  if (q) {
    const matches = hm.searchAlpTopoCatalog ? hm.searchAlpTopoCatalog(q) : hm.WORLD_OFFLINE_CATALOG.filter(c =>
      c.name.toLowerCase().includes(q) || c.id.toLowerCase() === q
    );
    html += '<div class="ohSecTitle">' + esc(t('off.resultsTitle', { n: matches.length })) + '</div>';
    html += matches.length
      ? '<div class="ohList">' + matches.map(it => offRenderAlpItemCard(it, savedAlp, { allowDrill: !it.parentId })).join('') + '</div>'
      : '<div class="ohCard"><div class="ohMeta">' + esc(t('off.noResults', { q: offState.query })) + '</div></div>';
  } else if (offState.country) {
    const rawCountry = hm.WORLD_OFFLINE_CATALOG.find(x => x.id === offState.country);
    const country = locReg(rawCountry);
    const regions = rawCountry && hm.getCountryRegions ? hm.getCountryRegions(rawCountry.id) : [];
    const rawCont = offState.cont ? hm.WORLD_OFFLINE_CONTINENTS.find(x => x.id === offState.cont) : null;
    const contObj = locCont(rawCont);
    const backLbl = offState.cont
      ? t('off.backCont', { name: (contObj && contObj.name) || t('off.continentFallback') })
      : t('off.backAll');
    html += '<div class="ohBackRow"><button class="ohBtn sec" onclick="gOffCountry=null;gOffHubIdx=2;offHubRender()">' + esc(backLbl) + '</button>' +
      '<div class="ohSecTitle" style="margin:0">' + esc(country ? country.name : offState.country) + '</div></div>';
    if (rawCountry) {
      html += '<div class="ohHint">' + esc(t('off.countryHint')) + '</div>';
      html += '<div class="ohSecTitle">' + esc(t('off.wholeCountry')) + '</div>';
      html += offRenderAlpItemCard(rawCountry, savedAlp, { allowDrill: false, hideCont: true, titlePrefix: t('off.wholePrefix') });
      if (regions.length) {
        html += '<div class="ohSecTitle">' + esc(t('off.subRegionsTitle', { n: regions.length })) + '</div>';
        html += '<div class="ohList">' + regions.map(r => offRenderAlpItemCard(r, savedAlp, { allowDrill: false, hideCont: true, hideParent: true })).join('') + '</div>';
      }
    }
  } else if (offState.cont) {
    const contObj = locCont(hm.WORLD_OFFLINE_CONTINENTS.find(x => x.id === offState.cont));
    const list = hm.WORLD_OFFLINE_CATALOG.filter(c => c.cont === offState.cont);
    html += '<div class="ohBackRow"><button class="ohBtn sec" onclick="gOffCont=null;gOffHubIdx=2;offHubRender()">' + esc(t('off.backConts')) + '</button>' +
      '<div class="ohSecTitle" style="margin:0">' + esc(contObj ? contObj.name : offState.cont) + ' (' + list.length + ')</div></div>';
    html += '<div class="ohList">' + list.map(c => offRenderAlpItemCard(c, savedAlp, { allowDrill: true })).join('') + '</div>';
  } else {
    const cur = offDetectCurrentCountry();
    if (cur) {
      html += offRenderAlpItemCard(cur, savedAlp, { isRec: true, allowDrill: true });
    }

    const otherSavedItems = savedItems.filter(it => !cur || it.id !== cur.id);
    if (otherSavedItems.length || topoRegs.length) {
      const totalDl = otherSavedItems.length + topoRegs.length;
      html += '<div class="ohSecTitle ohSecIco">' + gIco('mountain', 'xs') + ' ' + esc(t('off.savedMapsTitle', { n: totalDl })) + '</div>';
      html += '<div class="ohList" id="ohSavedList">';
      for (let i = 0; i < topoRegs.length; i++) {
        html += offRenderTopoRegionCard(topoRegs[i]);
      }
      for (let i = 0; i < otherSavedItems.length; i++) {
        html += offRenderAlpItemCard(otherSavedItems[i], savedAlp, { allowDrill: false });
      }
      html += '</div>';
    }

    html += '<div class="ohSecTitle">' + esc(t('off.continentsTitle')) + '</div><div class="ohList">';
    for (let i = 0; i < hm.WORLD_OFFLINE_CONTINENTS.length; i++) {
      const ct = locCont(hm.WORLD_OFFLINE_CONTINENTS[i]);
      const cnt = hm.WORLD_OFFLINE_CATALOG.filter(c => c.cont === ct.id).length;
      const dlCnt = savedItems.filter(c => c.cont === ct.id).length;
      html += '<button class="ohContBtn" onclick="gOffCont=\'' + ct.id + '\';gOffCountry=null;gOffHubIdx=3;offHubRender()">' +
        '<span>' + esc(ct.name) + (dlCnt ? ' <span class="ohBadge ok">' + dlCnt + '</span>' : '') + '</span>' +
        '<small>' + esc(t('off.countryCount', { n: cnt })) + '</small></button>';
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
  if (typeof gUpdateCross === 'function') gUpdateCross();
}

export function offHubSearch(v) {
  offState.query = String(v || '');
  offHubRender();
}
