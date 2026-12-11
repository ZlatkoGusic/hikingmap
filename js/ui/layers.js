// ViaPeak — Base Map Layer Catalog & Switching (Level 1, uses only ./state.js)
import { uiState, gLayers } from './state.js';

let _init = false;

export function gSelectLayerById(id, save = true) {
  const idx = gLayers.findIndex(x => x.id === id);
  const targetIdx = idx >= 0 ? idx : 0;
  if (targetIdx !== uiState.gLayIdx) {
    if (gLayers[uiState.gLayIdx]) map.removeLayer(gLayers[uiState.gLayIdx].layer);
    uiState.gLayIdx = targetIdx;
    map.addLayer(gLayers[uiState.gLayIdx].layer);
    if (trailsOn) trails.bringToFront();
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
  gLayers.length = 0;
  gLayers.push(
    { id: 'alptopo', name: 'Alpska Topo', desc: 'Reljef, izohipse, planinarske staze i vrhovi', layer: alptopo },
    { id: 'vec', name: 'Vektor (Offline)', desc: 'Lagana vektorska karta za offline rad', layer: vec },
    { id: 'street', name: 'Street', desc: 'OpenStreetMap putevi i naselja', layer: street },
    { id: 'sat', name: 'Satelit', desc: 'Esri satelitski snimak terena', layer: sat }
  );
  try {
    const savedLayId = localStorage.getItem('hike_lay_id');
    const savedLegacyIdx = localStorage.getItem('hike_lay_idx');
    const resolvedId = (typeof HikeMath !== 'undefined' && typeof HikeMath.resolveInitialBaseLayerId === 'function')
      ? HikeMath.resolveInitialBaseLayerId(savedLayId, savedLegacyIdx, gLayers.map(x => x.id))
      : 'alptopo';
    gSelectLayerById(resolvedId, true);
  } catch (e) {}
}
