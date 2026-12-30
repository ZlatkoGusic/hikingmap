// ViaPeak — Core Map Initialization & Overlay/Sheet Helpers (Level 1: 0 top-level side effects)
import { coreState, LAY, $ } from './state.js';
import { getLang, onLangChange } from './i18n.js';
import { bindMapLanguage } from '../map/map-lang.js';

export function initCoreMap() {
  coreState.topo = L.baseLayer('topo', { id: 'topo', maxZoom: 19, maxNativeZoom: 17, attribution: LAY.topo.att });
  coreState.street = L.baseLayer('street', { id: 'street', maxZoom: 19, attribution: LAY.street.att });
  coreState.sat = L.baseLayer('sat', { id: 'sat', maxZoom: 19, attribution: 'Tiles © Esri' });
  coreState.alptopo = L.baseLayer('alptopo', {
    id: 'alptopo',
    maxZoom: 19,
    attribution: '© OpenFreeMap · © OpenStreetMap · © Mapzen Terrain'
  });
  coreState.vec = L.baseLayer('vec', { id: 'vec', maxZoom: 19, attribution: '© OpenFreeMap · © OpenStreetMap' });
  coreState.trails = L.baseLayer('trails', { id: 'trails', maxZoom: 19, maxNativeZoom: 18, opacity: 0.85, attribution: '© Waymarked Trails' });
  coreState.map = L.map('map', {
    layers: [coreState.alptopo],
    hikingTrailsHighlight: !!coreState.hikingTrailsHl
  }).setView([44.2, 17.9], 8);
  bindMapLanguage(coreState.map, getLang, onLangChange);
  coreState.map.on('dragstart', () => { coreState.locLock = false; });
  coreState.map.on('dragend', () => { if (!coreState.locLock && coreState.map.clearFollowPadding) coreState.map.clearFollowPadding(); });
  coreState.tools = L.layerGroup().addTo(coreState.map);
  coreState.trk = L.layerGroup().addTo(coreState.map);
  coreState.info = $('info');
  coreState.prof = $('prof');
}

export const dot = (ll, col, g) => L.circleMarker(ll, { radius: 6, color: '#fff', weight: 2, fillColor: col || '#e8710a', fillOpacity: 1 }).addTo(g || coreState.tools);

export const label = (ll, html) => L.tooltip({ permanent: true, direction: 'center', className: 'lbl', opacity: 1 }).setLatLng(ll).setContent('<span class="cr">' + html + '</span>').addTo(coreState.tools);

export const sheet = h => {
  if (typeof gWxOn !== 'undefined') gWxOn = false;
  if (typeof gWxUnbindWin === 'function') { gWxUnbindWin(); gWxUnbindWin = null; }
  $('sheet').classList.remove('wx-sheet');
  $('sheet').innerHTML = (h ? '<div class="row sheetTopBar"><span class="sheetGrip" aria-hidden="true"></span></div>' + h : '');
  $('sheet').style.display = h ? 'block' : 'none';
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
};
