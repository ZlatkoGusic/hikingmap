// ViaPeak — Offline Maps Metadata Storage, Formatting & Tile Purge (Nivo 1)
import {
  G_OFF_ALP_COUNTRIES_KEY,
  G_OFF_TOPO_REGIONS_KEY,
  getOffDemUrl,
  getOffMvtCacheName,
  getOffDemCacheName,
  offState,
  offDemCanonKey
} from './state.js';
import { t, getLang } from '../core/i18n.js';

export function offLoadAlpCountriesMeta() {
  try { return JSON.parse(localStorage.getItem(G_OFF_ALP_COUNTRIES_KEY) || '{}') || {}; } catch (e) { return {}; }
}

export function offSaveAlpCountriesMeta(obj) {
  try { localStorage.setItem(G_OFF_ALP_COUNTRIES_KEY, JSON.stringify(obj || {})); } catch (e) {}
}

export function offLoadTopoRegions() {
  try {
    const arr = JSON.parse(localStorage.getItem(G_OFF_TOPO_REGIONS_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter(r => r && r.id && Array.isArray(r.bounds) && r.bounds.length === 4) : [];
  } catch (e) { return []; }
}

export function offSaveTopoRegions(list) {
  try { localStorage.setItem(G_OFF_TOPO_REGIONS_KEY, JSON.stringify(Array.isArray(list) ? list : [])); } catch (e) {}
}

export function offAutoAlpFrameName(boundsArr, presetId) {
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
  const lang = getLang();
  if (!bestNm && hm && hm.detectCountryAtPoint) {
    const rawCt = hm.detectCountryAtPoint(lat, lng);
    const ct = rawCt && hm.localizeOfflineRegion ? hm.localizeOfflineRegion(rawCt, lang) : rawCt;
    if (ct) bestNm = ct.name;
  }
  const base = bestNm || (lat.toFixed(2) + ', ' + lng.toFixed(2));
  const rawPreset = hm.ALPTOPO_OFFLINE_PRESETS.find(p => p.id === presetId) || hm.ALPTOPO_OFFLINE_PRESETS[0];
  const presetObj = hm.localizeOfflinePreset ? hm.localizeOfflinePreset(rawPreset, lang) : rawPreset;
  return base + ' · ' + (presetObj.shortLabel || ('Z' + presetObj.vecMaxZ + ' + DEM Z' + presetObj.demMaxZ));
}

export function offExtractOfmVer(tpl) {
  const m = String(tpl || '').match(/\/(\d{8}_\d{6}[^/]*)\//);
  return m ? m[1] : '';
}

export function offFormatVerDate(ver) {
  const m = String(ver || '').match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? (m[3] + '.' + m[2] + '.' + m[1]) : (ver || '—');
}

export function offDetectCurrentCountry() {
  const p = me || map.getCenter();
  if (!p) return null;
  return globalThis.HikeMath.detectCountryAtPoint(p.lat, p.lng);
}

export function offPresetShortLabel(presetId) {
  const hm = globalThis.HikeMath;
  const raw = hm.ALPTOPO_OFFLINE_PRESETS.find(x => x.id === presetId) || hm.ALPTOPO_OFFLINE_PRESETS[0];
  const p = hm.localizeOfflinePreset ? hm.localizeOfflinePreset(raw, getLang()) : raw;
  return p.shortLabel || ('Z' + p.vecMaxZ + ' + DEM Z' + p.demMaxZ);
}

export function offFormatMb(val) {
  const n = Number(val) || 0;
  return n < 10 ? n.toFixed(1) : String(Math.round(n));
}

export function offMenuSubtitle() {
  const hm = globalThis.HikeMath;
  const lang = getLang();
  const savedAlp = offLoadAlpCountriesMeta();
  const alpList = Object.values(savedAlp).filter(x => x && x.id);
  const frames = offLoadTopoRegions();
  const rawCur = offDetectCurrentCountry();
  const cur = rawCur && hm.localizeOfflineRegion ? hm.localizeOfflineRegion(rawCur, lang) : rawCur;
  if (alpList.length || frames.length) {
    const hasUpd = offState.latestVer && alpList.some(x => !x.partial && x.version && x.version !== offState.latestVer);
    if (hasUpd) return t('off.subUpdate');
    const parts = [];
    if (alpList.length) parts.push(t(alpList.length === 1 ? 'off.subOneMap' : 'off.subManyMaps', { n: alpList.length }));
    if (frames.length) parts.push(t(frames.length === 1 ? 'off.subOneFrame' : 'off.subManyFrames', { n: frames.length }));
    if (cur && savedAlp[cur.id] && !savedAlp[cur.id].partial) {
      return t('off.subCurSaved', { name: cur.name });
    }
    return t('off.subSavedParts', { parts: parts.join(' · ') });
  }
  if (cur) return t('off.subCur', { name: cur.name });
  return t('off.subDefault');
}

export function offCollectKeepTileSets(skipAlpId, skipFrameId) {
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

export async function offPurgeAlpTilesForBbox(bbox, presetId, skipAlpId, skipFrameId) {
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
