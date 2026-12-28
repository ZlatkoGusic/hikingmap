// ViaPeak — Base Map Layer Catalog, Switching & Hiking Trail Highlight Toggle
import { coreState } from '../core/state.js';
import { t, onLangChange } from '../core/i18n.js';
import { uiState, gLayers } from './state.js';

const HIKING_TRAILS_HL_KEY = 'hike_hiking_trails_hl';
let _init = false;

export function gIsHikingTrailsHighlighted() {
  if (typeof map !== 'undefined' && map && typeof map.isHikingTrailsHighlighted === 'function') {
    return !!map.isHikingTrailsHighlighted();
  }
  try {
    return localStorage.getItem(HIKING_TRAILS_HL_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function gToggleHikingTrails(force) {
  const next = force == null ? !gIsHikingTrailsHighlighted() : !!force;
  try {
    localStorage.setItem(HIKING_TRAILS_HL_KEY, next ? '1' : '0');
  } catch (e) {}
  if (typeof map !== 'undefined' && map && typeof map.setHikingTrailsHighlight === 'function') {
    map.setHikingTrailsHighlight(next);
  }
  return next;
}

export function gSelectLayerById(id, save = true) {
  const idx = gLayers.findIndex(x => x.id === id);
  const targetIdx = idx >= 0 ? idx : 0;
  if (targetIdx !== uiState.gLayIdx) {
    if (gLayers[uiState.gLayIdx]) map.removeLayer(gLayers[uiState.gLayIdx].layer);
    uiState.gLayIdx = targetIdx;
    map.addLayer(gLayers[uiState.gLayIdx].layer);
    if (trailsOn) trails.bringToFront();
    if (typeof gRedrawBearingOverlay === 'function') gRedrawBearingOverlay();
    if (typeof gRedrawPointInfoPin === 'function') gRedrawPointInfoPin();
    if (typeof gRedrawMeasureOverlay === 'function') gRedrawMeasureOverlay();
    if (typeof gRedrawRadiusOverlay === 'function') gRedrawRadiusOverlay();
    if (typeof gRedrawMarkerLayer === 'function') gRedrawMarkerLayer();
    if (typeof gRedrawRoutePlanOverlay === 'function') gRedrawRoutePlanOverlay();
    if (coreState.returnZoneApi) coreState.returnZoneApi.redraw();
  }
  if (save) {
    try {
      localStorage.setItem('hike_lay_id', gLayers[uiState.gLayIdx].id);
      localStorage.removeItem('hike_lay_idx');
    } catch (e) {}
  }
  return gLayers[uiState.gLayIdx];
}

export function initUiLayers() {
  if (_init) return;
  _init = true;
  if (typeof globalThis !== 'undefined') {
    globalThis.gIsHikingTrailsHighlighted = gIsHikingTrailsHighlighted;
    globalThis.gToggleHikingTrails = gToggleHikingTrails;
  }
  gLayers.length = 0;
  gLayers.push(
    { id: 'alptopo', name: '', desc: '', layer: alptopo },
    { id: 'vec', name: '', desc: '', layer: vec },
    { id: 'street', name: '', desc: '', layer: street },
    { id: 'sat', name: '', desc: '', layer: sat }
  );
  const syncLayerLabels = () => {
    for (let i = 0; i < gLayers.length; i++) {
      const lay = gLayers[i];
      lay.name = t('layer.' + lay.id + '.name');
      lay.desc = t('layer.' + lay.id + '.desc');
    }
  };
  syncLayerLabels();
  onLangChange(syncLayerLabels);
  try {
    const savedLayId = localStorage.getItem('hike_lay_id');
    const savedLegacyIdx = localStorage.getItem('hike_lay_idx');
    const resolvedId = (typeof HikeMath !== 'undefined' && typeof HikeMath.resolveInitialBaseLayerId === 'function')
      ? HikeMath.resolveInitialBaseLayerId(savedLayId, savedLegacyIdx, gLayers.map(x => x.id))
      : 'alptopo';
    gSelectLayerById(resolvedId, true);
  } catch (e) {}
  try {
    const savedHt = localStorage.getItem(HIKING_TRAILS_HL_KEY) === '1';
    if (typeof map !== 'undefined' && map && typeof map.setHikingTrailsHighlight === 'function') {
      map.setHikingTrailsHighlight(savedHt);
    }
  } catch (e) {}
}
