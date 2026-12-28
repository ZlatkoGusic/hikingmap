// ViaPeak — Offline Maps Layer Switching & Pack Deletion Actions (Nivo 2, split from hub-ui.js)
import {
  offState,
  offClearAlpMemoryCaches
} from './state.js';
import {
  offLoadAlpCountriesMeta,
  offSaveAlpCountriesMeta,
  offLoadTopoRegions,
  offSaveTopoRegions,
  offFormatMb,
  offPurgeAlpTilesForBbox
} from './storage.js';
import { t, getLang } from '../core/i18n.js';

let _onHubRender = null;
let _onHubClose = null;

export function offBindHubActionHandlers(handlers = {}) {
  if (typeof handlers.onHubRender === 'function') _onHubRender = handlers.onHubRender;
  if (typeof handlers.onHubClose === 'function') _onHubClose = handlers.onHubClose;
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
  if (_onHubClose) _onHubClose();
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
  if (_onHubClose) _onHubClose();
  locLock = false;
  map.fitBounds([[reg.bounds[0], reg.bounds[1]], [reg.bounds[2], reg.bounds[3]]], { padding: [18, 18], maxZoom: 13 });
  gUpdateCross(); gTickHud();
}

export function offDeleteTopoRegionAsk(regId) {
  const reg = offLoadTopoRegions().find(r => r.id === regId);
  if (!reg) return;
  sheet('<b>' + esc(t('off.delFrameTitle', { name: reg.name })) + '</b>' +
    '<div class="kv">' + esc(t('off.delFrameDesc', { mb: offFormatMb(reg.estMb) })) + '</div>' +
    '<div class="row"><button class="red" onclick="offDeleteTopoRegionYes(\'' + regId + '\')">' + esc(t('off.delYes')) + '</button>' +
    '<button class="gray" onclick="sheet()">' + esc(t('off.delCancel')) + '</button></div>');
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
  if (offState.hubOn && _onHubRender) _onHubRender();
}

export function offDeleteAlpCountryAsk(id) {
  const hm = globalThis.HikeMath;
  const raw = hm.findAlpTopoItem(id);
  if (!raw) return;
  const item = hm.localizeOfflineRegion ? hm.localizeOfflineRegion(raw, getLang()) : raw;
  const label = item.parentId ? t('off.delRegionLabel', { name: item.name }) : item.name;
  sheet('<b>' + esc(t('off.delCountryTitle', { label })) + '</b>' +
    '<div class="kv">' + esc(t('off.delCountryDesc')) + '</div>' +
    '<div class="row"><button class="red" onclick="offDeleteAlpCountryYes(\'' + id + '\')">' + esc(t('off.delYes')) + '</button>' +
    '<button class="gray" onclick="sheet()">' + esc(t('off.delCancel')) + '</button></div>');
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
  if (offState.hubOn && _onHubRender) _onHubRender();
}
