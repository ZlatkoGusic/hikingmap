// ViaPeak — Offline Maps Shared State, Constants & Level-0 Helpers (Nivo 0)
import { t } from '../core/i18n.js';

export const G_OFF_ALP_COUNTRIES_KEY = 'hike_off_alptopo_v1';
export const G_OFF_TOPO_REGIONS_KEY = 'hike_off_topo_regions_v1';
export const G_OFF_FRAME_MAX_TILES = 18000;
export const G_OFF_VEC_CONC = 6;
export const G_OFF_VEC_MIN_CONC = 2;
export const G_OFF_DEM_CONC = 8;
export const G_OFF_DEM_MIN_CONC = 3;
export const G_OFF_REPAIR_ROUNDS = 3;

export function getOffFontCacheName() {
  return (typeof G_AT_FONT_CACHE_NAME !== 'undefined') ? G_AT_FONT_CACHE_NAME : 'hike-fonts-v1';
}

export function getOffFontCssUrl() {
  return (typeof G_AT_FONT_CSS_URL !== 'undefined')
    ? G_AT_FONT_CSS_URL
    : 'https://fonts.googleapis.com/css2?family=Noto+Sans:wght@500;600;700&family=Noto+Serif:ital,wght@1,500;1,600&display=swap';
}

export function getOffDemUrl() {
  return (typeof G_AT_DEM_SOURCE !== 'undefined' && G_AT_DEM_SOURCE.url)
    ? G_AT_DEM_SOURCE.url
    : 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
}

export function getOffMvtCacheName() {
  return globalThis.G_MVT_CACHE_NAME || 'hike-mvt-v1';
}

export function getOffDemCacheName() {
  return globalThis.G_DEM_CACHE_NAME || 'hike-dem-v1';
}

export const offState = {
  offB: undefined,
  offZ: undefined,
  cancel: false,
  hubOn: false,
  frameOn: false,
  hubTab: 'alptopo',
  cont: null,
  country: null,
  query: '',
  hubIdx: 0,
  latestVer: '',
  latestDateTxt: '',
  activeDl: null,
  dlCancel: false,
  dlMode: 'pause',
  throttleUntil: 0,
  framePreset: 'full',
  framePrevLayIdx: -1,
  frameBusy: false,
  frameDidDl: false,
  frameCancel: false,
  frameMode: 'pause',
  frameActiveRegId: null,
  frameState: null,
  frameFocus: 'map',
  frameDockIdx: 0,
  dlCtrls: new Set(),
  frameCtrls: new Set()
};

export function offMvtCanonKey(z, x, y) {
  const hm = globalThis.HikeMath;
  return (hm && hm.makeCanonicalTileCacheKey)
    ? hm.makeCanonicalTileCacheKey('alptopo-vec', z, x, y)
    : ('/__alptopo_cache__/alptopo-vec/' + z + '/' + x + '/' + y);
}

export function offDemCanonKey(z, x, y) {
  const hm = globalThis.HikeMath;
  return (hm && hm.makeCanonicalTileCacheKey)
    ? hm.makeCanonicalTileCacheKey('alptopo-dem', z, x, y)
    : ('/__alptopo_cache__/alptopo-dem/' + z + '/' + x + '/' + y);
}

export function offIsValidTileRes(sourceId, res) {
  if (!res || !res.ok || res.status !== 200 || !res.body) return false;
  const hm = globalThis.HikeMath;
  if (hm && hm.isValidCachedTilePayload) {
    return hm.isValidCachedTilePayload(sourceId, res.status, res.body);
  }
  const len = res.body.byteLength != null ? res.body.byteLength : (res.body.size || 0);
  return len > 0;
}

export function offAbortCtrls(set) {
  set.forEach(ctrl => { try { ctrl.abort(); } catch (e) {} });
  set.clear();
}

export function offIsDownloading() {
  return Boolean(offState.activeDl || offState.frameBusy);
}

export function offCallWakeLock() {
  if (typeof syncWakeLock === 'function') {
    try { syncWakeLock(); } catch (e) {}
  }
}

export function offTranslatePipelinePhase(phase) {
  const s = String(phase || '');
  if (s === 'Fontovi i stil') return t('off.phaseFonts');
  if (s === 'Gotovo') return t('off.phaseDone');
  if (s.startsWith('Vektor ')) return t('off.phaseVector', { range: s.slice(7) });
  if (s.startsWith('DEM reljef ')) return t('off.phaseDem', { range: s.slice(11) });
  let m = s.match(/^Provjera i dopuna \(([^)]+)\)$/);
  if (m) return t('off.phaseRepair', { pair: m[1] });
  m = s.match(/^Završeno · fali (\d+)$/);
  if (m) return t('off.phaseDoneMissing', { n: m[1] });
  return s;
}

export function offFormatProgStatsHtml(st) {
  if (!st) return '';
  const parts = [];
  if (st.tilesPerSec > 0) parts.push('<span>' + esc(t('off.tilesPerSec', { n: st.tilesPerSec })) + '</span>');
  if (st.etaText) parts.push('<span>' + esc(st.etaText) + '</span>');
  if (st.cachedSkipped > 0 && st.done < st.total) {
    parts.push('<span>' + esc(t('off.cacheSkipped', { n: nf(st.cachedSkipped) })) + '</span>');
  }
  if (st.throttled) {
    const cTxt = st.concurrency ? (' ×' + st.concurrency) : '';
    parts.push('<span class="thr">' + esc(t('off.throttle429', { c: cTxt })) + '</span>');
  }
  if (!parts.length && st.cachedSkipped > 0) {
    parts.push('<span>' + esc(t('off.fromCache', { n: nf(st.cachedSkipped) })) + '</span>');
  }
  return parts.join('');
}

export function offGetActiveDownloadSummary() {
  if (offState.activeDl) {
    const pct = offState.activeDl.total ? Math.min(100, Math.round((offState.activeDl.done / offState.activeDl.total) * 100)) : 0;
    return {
      source: 'hub',
      name: offState.activeDl.name || t('off.brand'),
      pct,
      etaText: offState.activeDl.etaText || '',
      tilesPerSec: offState.activeDl.tilesPerSec || 0,
      throttled: !!offState.activeDl.throttled
    };
  }
  if (offState.frameBusy && offState.frameState) {
    return {
      source: 'frame',
      name: offState.frameState.name || t('off.brand'),
      pct: offState.frameState.pct || 0,
      etaText: offState.frameState.etaText || '',
      tilesPerSec: offState.frameState.tilesPerSec || 0,
      throttled: !!offState.frameState.throttled
    };
  }
  return null;
}

export function offSyncBgPill() {
  const pill = $('gOffBgPill');
  if (!pill) return;
  const st = offGetActiveDownloadSummary();
  const show = Boolean(st && !offState.hubOn && !offState.frameOn);
  pill.classList.toggle('on', show);
  pill.classList.toggle('throttled', Boolean(st && st.throttled));
  if (st) {
    const txtEl = $('gOffBgTxt');
    const fillEl = $('gOffBgFill');
    if (txtEl) {
      const etaSuffix = st.etaText ? (' · ' + st.etaText) : '';
      txtEl.textContent = t('off.brand') + ' · ' + st.pct + '%' + etaSuffix;
    }
    if (fillEl) fillEl.style.width = st.pct + '%';
  }
}

export function offClearAlpMemoryCaches() {
  if (typeof gVecDecodedCache !== 'undefined') gVecDecodedCache.clear();
  if (typeof gAtDemElevCache !== 'undefined') gAtDemElevCache.clear();
  if (typeof gAtDemInfoCache !== 'undefined') gAtDemInfoCache.clear();
  if (typeof gAtBaseTileCache !== 'undefined') {
    if (typeof gAtReleaseCanvas === 'function') {
      for (const cv of gAtBaseTileCache.values()) gAtReleaseCanvas(cv);
    }
    gAtBaseTileCache.clear();
  }
  const bridge = globalThis.MapLibreBridge;
  const rp = (bridge && typeof bridge.getReliefProtocol === 'function' ? bridge.getReliefProtocol() : null) ||
    (globalThis.map && globalThis.map._reliefProtocol) || null;
  if (rp && typeof rp.clearCache === 'function') {
    try { rp.clearCache(); } catch (e) {}
  }
  if (bridge && typeof bridge.clearDemSourceCaches === 'function') {
    try { bridge.clearDemSourceCaches(); } catch (e) {}
  }
  if (typeof globalThis.clearDemQueryCache === 'function') {
    try { globalThis.clearDemQueryCache(); } catch (e) {}
  }
}
