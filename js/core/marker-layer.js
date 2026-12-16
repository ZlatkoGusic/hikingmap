// ViaPeak — MapLibre GL GPU Layer for Tactical Field Markers (0 DOM markers, 0 move-frame DOM writes)
import { coreState } from './state.js';
import { MARKER_ICON_IDS, markerSpriteName, renderMarkerSpriteImageData } from '../ui/marker-icons.js';

const SRC_ID = 'vp-markers-src';
const LAYER_SEL_RING = 'vp-markers-sel-ring';
const LAYER_BASE = 'vp-markers-base';
const LAYER_ICON = 'vp-markers-icon';
const LAYER_LBL = 'vp-markers-lbl';
const EMPTY_FC = { type: 'FeatureCollection', features: [] };

let mlHooksBound = false;
let lastMarkers = [];
let lastOpts = {};
const pendingMissing = new Set();

function getMl() {
  return coreState.map && coreState.map._ml ? coreState.map._ml : null;
}

export function getMarkerLayerThemeMode() {
  const body = typeof document !== 'undefined' ? document.body : null;
  const isNight = Boolean(body && (body.getAttribute('data-theme') === 'night' || body.classList.contains('g-night')));
  if (isNight) return 'night';
  const isSat = Boolean(body && body.classList.contains('sat-on'));
  return isSat ? 'sat' : 'day';
}

function getThemePaint(theme) {
  if (theme === 'night') {
    return {
      stroke: '#0f1419',
      ringStroke: '#e0a458',
      ringFill: 'rgba(224, 164, 88, 0.24)',
      lblColor: '#f2ece2',
      lblHalo: 'rgba(15, 20, 25, 0.92)'
    };
  }
  if (theme === 'sat') {
    return {
      stroke: '#0f1419',
      ringStroke: '#f09b42',
      ringFill: 'rgba(240, 155, 66, 0.26)',
      lblColor: '#ffffff',
      lblHalo: 'rgba(10, 14, 18, 0.90)'
    };
  }
  return {
    stroke: '#ffffff',
    ringStroke: '#d96b1f',
    ringFill: 'rgba(217, 107, 31, 0.22)',
    lblColor: '#1e242b',
    lblHalo: 'rgba(255, 255, 255, 0.94)'
  };
}

function registerSpriteById(ml, catId) {
  if (!ml || typeof ml.hasImage !== 'function' || typeof ml.addImage !== 'function') return false;
  const key = markerSpriteName(catId);
  if (ml.hasImage(key) || pendingMissing.has(key)) return false;
  pendingMissing.add(key);
  try {
    const img = renderMarkerSpriteImageData(catId, { pxSize: 40 });
    if (!img) return false;
    ml.addImage(key, img, { pixelRatio: 2 });
    return true;
  } catch (e) {
    return false;
  } finally {
    pendingMissing.delete(key);
  }
}

function ensureSprites(ml) {
  if (!ml || typeof ml.hasImage !== 'function' || typeof ml.addImage !== 'function') return;
  for (let i = 0; i < MARKER_ICON_IDS.length; i++) {
    registerSpriteById(ml, MARKER_ICON_IDS[i]);
  }
}

function handleStyleImageMissing(ml, e) {
  const id = e && typeof e.id === 'string' ? e.id : '';
  if (!id || id.indexOf('vp-mk-') !== 0) return;
  const catId = id.slice(6);
  if (MARKER_ICON_IDS.indexOf(catId) === -1) return;
  registerSpriteById(ml, catId);
}

function buildFeatureCollection(markers, opts, theme) {
  const hm = globalThis.HikeMath;
  if (hm && typeof hm.markersToGeoJson === 'function') {
    return hm.markersToGeoJson(markers, {
      selectedId: opts.selectedId || null,
      relocatingId: opts.relocatingId || null,
      snapId: opts.snapId || null,
      theme
    });
  }
  return EMPTY_FC;
}

function ensureGlLayers(ml, fc, theme) {
  if (!ml || !coreState.map || !coreState.map._styleReady) return false;
  const pal = getThemePaint(theme);
  try {
    ensureSprites(ml);
    if (!ml.getSource(SRC_ID)) {
      ml.addSource(SRC_ID, { type: 'geojson', data: fc });
    } else {
      const src = ml.getSource(SRC_ID);
      if (src && typeof src.setData === 'function') src.setData(fc);
    }

    if (!ml.getLayer(LAYER_SEL_RING)) {
      ml.addLayer({
        id: LAYER_SEL_RING,
        type: 'circle',
        source: SRC_ID,
        filter: ['==', ['get', 'selected'], 1],
        paint: {
          'circle-radius': 20,
          'circle-color': pal.ringFill,
          'circle-stroke-color': pal.ringStroke,
          'circle-stroke-width': 2
        }
      });
    } else {
      ml.setPaintProperty(LAYER_SEL_RING, 'circle-color', pal.ringFill);
      ml.setPaintProperty(LAYER_SEL_RING, 'circle-stroke-color', pal.ringStroke);
    }

    if (!ml.getLayer(LAYER_BASE)) {
      ml.addLayer({
        id: LAYER_BASE,
        type: 'circle',
        source: SRC_ID,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'selected'], 1], 14.5, 12.5],
          'circle-color': ['get', 'fill'],
          'circle-stroke-color': pal.stroke,
          'circle-stroke-width': ['case', ['==', ['get', 'selected'], 1], 2.8, 2.2]
        }
      });
    } else {
      ml.setPaintProperty(LAYER_BASE, 'circle-stroke-color', pal.stroke);
    }

    if (!ml.getLayer(LAYER_ICON)) {
      ml.addLayer({
        id: LAYER_ICON,
        type: 'symbol',
        source: SRC_ID,
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['case', ['==', ['get', 'selected'], 1], 0.88, 0.78],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true
        }
      });
    }

    if (!ml.getLayer(LAYER_LBL)) {
      ml.addLayer({
        id: LAYER_LBL,
        type: 'symbol',
        source: SRC_ID,
        minzoom: 12.5,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11.5,
          'text-offset': [0, 1.45],
          'text-anchor': 'top',
          'text-max-width': 11,
          'text-optional': true
        },
        paint: {
          'text-color': pal.lblColor,
          'text-halo-color': pal.lblHalo,
          'text-halo-width': 1.8,
          'text-halo-blur': 0.35
        }
      });
    } else {
      ml.setPaintProperty(LAYER_LBL, 'text-color', pal.lblColor);
      ml.setPaintProperty(LAYER_LBL, 'text-halo-color', pal.lblHalo);
    }
    return true;
  } catch (e) {
    return false;
  }
}

export function ensureMarkerLayerHooks() {
  const ml = getMl();
  if (mlHooksBound || !ml || typeof ml.on !== 'function') return;
  mlHooksBound = true;
  ml.on('styleimagemissing', (e) => handleStyleImageMissing(ml, e));
  ml.on('style.load', () => {
    pendingMissing.clear();
    redrawMarkerLayer();
  });
  ml.on('styledata', () => {
    if (!coreState.map || !coreState.map._styleReady) return;
    if (!ml.getLayer(LAYER_LBL) || !ml.hasImage(markerSpriteName('peak'))) {
      redrawMarkerLayer();
    }
  });
}

export function syncMarkerLayer(markers, opts = {}) {
  lastMarkers = Array.isArray(markers) ? markers : [];
  lastOpts = opts && typeof opts === 'object' ? opts : {};
  ensureMarkerLayerHooks();
  const ml = getMl();
  if (!ml || !coreState.map || !coreState.map._styleReady) return false;
  const theme = getMarkerLayerThemeMode();
  const fc = buildFeatureCollection(lastMarkers, lastOpts, theme);
  return ensureGlLayers(ml, fc, theme);
}

export function redrawMarkerLayer() {
  return syncMarkerLayer(lastMarkers, lastOpts);
}

export function queryMarkerAtPoint(containerPoint, markers = lastMarkers, opts = {}) {
  if (!containerPoint || !Number.isFinite(containerPoint.x) || !Number.isFinite(containerPoint.y)) return null;
  const list = Array.isArray(markers) ? markers : [];
  if (!list.length) return null;
  const ml = getMl();
  const pad = Number.isFinite(opts.padPx) ? opts.padPx : 18;
  if (ml && typeof ml.queryRenderedFeatures === 'function' && ml.getLayer && ml.getLayer(LAYER_BASE)) {
    try {
      const box = [
        [containerPoint.x - pad, containerPoint.y - pad],
        [containerPoint.x + pad, containerPoint.y + pad]
      ];
      const feats = ml.queryRenderedFeatures(box, { layers: [LAYER_BASE, LAYER_ICON] });
      if (feats && feats.length) {
        const hitId = feats[0].properties && feats[0].properties.id;
        if (hitId) {
          const found = list.find(m => m && m.id === hitId);
          if (found) return found;
        }
      }
    } catch (e) {}
  }
  const hm = globalThis.HikeMath;
  if (coreState.map && typeof coreState.map.latLngToContainerPoint === 'function' && typeof L !== 'undefined' && hm && typeof hm.findNearestPointIdx === 'function') {
    const screenPts = list.map(m => coreState.map.latLngToContainerPoint(L.latLng(m.lat, m.lng !== undefined ? m.lng : m.lon)));
    const idx = hm.findNearestPointIdx(containerPoint, screenPts, Number.isFinite(opts.fallbackPx) ? opts.fallbackPx : 26);
    if (idx >= 0) return list[idx];
  }
  return null;
}

export function getMarkerGlLayerIds() {
  return { src: SRC_ID, ring: LAYER_SEL_RING, base: LAYER_BASE, icon: LAYER_ICON, label: LAYER_LBL };
}
