// ViaPeak — Offline Maps Hub UI, Navigation, Search & Pack Deletion (Nivo 3)
import {
  offState,
  offSyncBgPill,
  offClearAlpMemoryCaches
} from './state.js';
import {
  offLoadAlpCountriesMeta,
  offSaveAlpCountriesMeta,
  offLoadTopoRegions,
  offSaveTopoRegions,
  offExtractOfmVer,
  offFormatVerDate,
  offDetectCurrentCountry,
  offFormatMb,
  offPurgeAlpTilesForBbox
} from './storage.js';
import {
  offRenderTopoRegionCard,
  offRenderAlpItemCard
} from './hub-cards.js';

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

export function offEnsureAlpTopoLayer() {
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

export function offSwitchToAlpTopo(itemId) {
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

export function offShowTopoRegion(regId) {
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

export function offDeleteTopoRegionAsk(regId) {
  const reg = offLoadTopoRegions().find(r => r.id === regId);
  if (!reg) return;
  sheet('<b>Obrisati offline okvir: ' + esc(reg.name) + '?</b><div class="kv">Brišu se samo pločice ovog okvira (≈ ' + offFormatMb(reg.estMb) + ' MB) koje ne dijele druge preuzete države ili regije.</div>' +
    '<div class="row"><button class="red" onclick="offDeleteTopoRegionYes(\'' + regId + '\')">Da, obriši</button><button class="gray" onclick="sheet()">Odustani</button></div>');
}

export async function offDeleteTopoRegionYes(regId) {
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

export function offDeleteAlpCountryAsk(id) {
  const item = globalThis.HikeMath.findAlpTopoItem(id);
  if (!item) return;
  const label = item.parentId ? ('regiju: ' + item.name) : item.name;
  sheet('<b>Obrisati Alpska Topo ' + esc(label) + '?</b><div class="kv">Brišu se samo vektorske i DEM reljefne pločice ove mape koje ne dijele druge preuzete države, regije ili okviri. Markeri i rute ostaju sačuvani.</div>' +
    '<div class="row"><button class="red" onclick="offDeleteAlpCountryYes(\'' + id + '\')">Da, obriši</button><button class="gray" onclick="sheet()">Odustani</button></div>');
}

export async function offDeleteAlpCountryYes(id) {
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

export function offHubRender() {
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

export function offHubSearch(v) {
  offState.query = String(v || '');
  offHubRender();
}
