// ViaPeak — Return Zone MapLibre GL Overlay Layer & Field Swiss Markers (Level 1)
// GPU-native GeoJSON spotlight + safe/twilight rings with indigo twilight halo, 3-theme WCAG palette, 0 inline styles.
import { coreState, esc } from './state.js';

const SPOT_SRC_ID = 'vp-rz-spot-src';
const ZONE_SRC_ID = 'vp-rz-zones-src';
const SPOT_LYR_ID = 'vp-rz-spot-fill';
const SAFE_FILL_ID = 'vp-rz-safe-fill';
const TWI_HALO_ID = 'vp-rz-twi-halo';
const TWI_LINE_ID = 'vp-rz-twi-line';
const SAFE_HALO_ID = 'vp-rz-safe-halo';
const SAFE_LINE_ID = 'vp-rz-safe-line';
const ALL_LYR_IDS = [SPOT_LYR_ID, SAFE_FILL_ID, TWI_HALO_ID, TWI_LINE_ID, SAFE_HALO_ID, SAFE_LINE_ID];
const EMPTY_FC = Object.freeze({ type: 'FeatureCollection', features: [] });

let mlHooksBound = false;
let lastSnap = null;
let spotFc = EMPTY_FC;
let zoneFc = EMPTY_FC;
let baseMarker = null;
let turnMarker = null;

const getMl = () => (coreState.map && coreState.map._ml ? coreState.map._ml : null);

function getThemeMode() {
  const b = typeof document !== 'undefined' ? document.body : null;
  if (b && (b.getAttribute('data-theme') === 'night' || b.classList.contains('g-night'))) return 'night';
  if (b && b.classList.contains('sat-on')) return 'sat';
  return 'day';
}

export function getReturnZonePalette(status = 'safe', theme = getThemeMode()) {
  const hm = globalThis.HikeMath;
  if (hm && typeof hm.getReturnZoneMapPalette === 'function') {
    return hm.getReturnZoneMapPalette(status, theme);
  }
  const isDark = theme === 'night' || theme === 'sat';
  return {
    core: isDark ? '#38BDF8' : '#2563EB',
    halo: isDark ? '#0F172A' : '#FFFFFF',
    spotOp: theme === 'night' ? 0.22 : (theme === 'sat' ? 0.19 : 0.15),
    fillOp: isDark ? 0.06 : 0.04,
    haloOp: isDark ? 0.78 : 0.90,
    twi: isDark ? '#A78BFA' : '#4338CA',
    twiOp: isDark ? 0.92 : 0.90,
    twiHalo: isDark ? '#0F172A' : '#FFFFFF',
    twiHaloOp: 0.72
  };
}

function removeMarkerSafe(mk) {
  if (!mk) return;
  try { if (coreState.tools && coreState.tools.hasLayer(mk)) coreState.tools.removeLayer(mk); } catch (e) {}
  try { if (coreState.map && typeof coreState.map.removeLayer === 'function') coreState.map.removeLayer(mk); } catch (e) {}
}

function buildFeatureCollections(snap) {
  const poly = snap && snap.polygon;
  if (!snap || !snap.overlayVisible || !poly) {
    return { spot: EMPTY_FC, zones: EMPTY_FC };
  }
  const spot = poly.spotlightFeature
    ? { type: 'FeatureCollection', features: [poly.spotlightFeature] }
    : EMPTY_FC;
  const features = [];
  if (Array.isArray(poly.safeRing) && poly.safeRing.length >= 4) {
    features.push({
      type: 'Feature',
      properties: { kind: 'safe' },
      geometry: { type: 'Polygon', coordinates: [poly.safeRing] }
    });
    features.push({
      type: 'Feature',
      properties: { kind: 'safe-line' },
      geometry: { type: 'LineString', coordinates: poly.safeRing }
    });
  }
  if (Array.isArray(poly.twilightRing) && poly.twilightRing.length >= 4) {
    features.push({
      type: 'Feature',
      properties: { kind: 'twilight' },
      geometry: { type: 'LineString', coordinates: poly.twilightRing }
    });
  }
  return { spot, zones: { type: 'FeatureCollection', features } };
}

function upsertLineLayer(ml, id, filter, paint, vis, beforeId) {
  if (!ml.getLayer(id)) {
    ml.addLayer({
      id, type: 'line', source: ZONE_SRC_ID, filter,
      layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
      paint
    }, beforeId);
  } else {
    for (const [k, v] of Object.entries(paint)) ml.setPaintProperty(id, k, v);
    ml.setLayoutProperty(id, 'visibility', vis);
  }
}

function ensureGlLayers(pal, visible) {
  const ml = getMl();
  if (!ml || !coreState.map || !coreState.map._styleReady) return;
  try {
    if (!ml.getSource(SPOT_SRC_ID)) ml.addSource(SPOT_SRC_ID, { type: 'geojson', data: spotFc });
    else {
      const s = ml.getSource(SPOT_SRC_ID);
      if (s && typeof s.setData === 'function') s.setData(spotFc);
    }
    if (!ml.getSource(ZONE_SRC_ID)) ml.addSource(ZONE_SRC_ID, { type: 'geojson', data: zoneFc });
    else {
      const z = ml.getSource(ZONE_SRC_ID);
      if (z && typeof z.setData === 'function') z.setData(zoneFc);
    }

    const beforeId = ['hike-ov-fill', 'vp-mk-circle', 'vp-rp-case'].find((id) => ml.getLayer && ml.getLayer(id));
    const spotVis = visible && spotFc.features.length > 0 ? 'visible' : 'none';
    const zoneVis = visible && zoneFc.features.length > 0 ? 'visible' : 'none';

    if (!ml.getLayer(SPOT_LYR_ID)) {
      ml.addLayer({
        id: SPOT_LYR_ID, type: 'fill', source: SPOT_SRC_ID,
        layout: { visibility: spotVis },
        paint: { 'fill-color': '#0B1220', 'fill-opacity': pal.spotOp }
      }, beforeId);
    } else {
      ml.setPaintProperty(SPOT_LYR_ID, 'fill-opacity', pal.spotOp);
      ml.setLayoutProperty(SPOT_LYR_ID, 'visibility', spotVis);
    }

    if (!ml.getLayer(SAFE_FILL_ID)) {
      ml.addLayer({
        id: SAFE_FILL_ID, type: 'fill', source: ZONE_SRC_ID,
        filter: ['==', ['get', 'kind'], 'safe'],
        layout: { visibility: zoneVis },
        paint: { 'fill-color': pal.core, 'fill-opacity': pal.fillOp }
      }, beforeId);
    } else {
      ml.setPaintProperty(SAFE_FILL_ID, 'fill-color', pal.core);
      ml.setPaintProperty(SAFE_FILL_ID, 'fill-opacity', pal.fillOp);
      ml.setLayoutProperty(SAFE_FILL_ID, 'visibility', zoneVis);
    }

    upsertLineLayer(ml, TWI_HALO_ID, ['==', ['get', 'kind'], 'twilight'], {
      'line-color': pal.twiHalo, 'line-width': 3.4, 'line-dasharray': [3, 3], 'line-opacity': pal.twiHaloOp
    }, zoneVis, beforeId);

    upsertLineLayer(ml, TWI_LINE_ID, ['==', ['get', 'kind'], 'twilight'], {
      'line-color': pal.twi, 'line-width': 1.8, 'line-dasharray': [3, 3], 'line-opacity': pal.twiOp
    }, zoneVis, beforeId);

    upsertLineLayer(ml, SAFE_HALO_ID, ['==', ['get', 'kind'], 'safe-line'], {
      'line-color': pal.halo, 'line-width': 5.4, 'line-blur': 1.4, 'line-opacity': pal.haloOp
    }, zoneVis, beforeId);

    upsertLineLayer(ml, SAFE_LINE_ID, ['==', ['get', 'kind'], 'safe-line'], {
      'line-color': pal.core, 'line-width': 2.5, 'line-opacity': 0.96
    }, zoneVis, beforeId);
  } catch (e) {}
}

function bindMlHooks() {
  const ml = getMl();
  if (mlHooksBound || !ml || typeof ml.on !== 'function') return;
  mlHooksBound = true;
  const reensure = () => {
    if (!lastSnap || !lastSnap.overlayVisible) return;
    const status = (lastSnap.decision && lastSnap.decision.status) || 'safe';
    ensureGlLayers(getReturnZonePalette(status), true);
  };
  ml.on('style.load', reensure);
  ml.on('styledata', () => {
    if (lastSnap && lastSnap.overlayVisible && (!ml.getLayer(SAFE_LINE_ID) || !ml.getLayer(SPOT_LYR_ID))) reensure();
  });
  ml.on('idle', () => {
    if (lastSnap && lastSnap.overlayVisible && !ml.getLayer(SAFE_LINE_ID)) reensure();
  });
}

function syncMarkers(snap) {
  removeMarkerSafe(baseMarker); baseMarker = null;
  removeMarkerSafe(turnMarker); turnMarker = null;
  if (!snap || !snap.overlayVisible || !coreState.map || typeof L === 'undefined') return;
  const target = coreState.map;
  const status = (snap.decision && snap.decision.status) || 'safe';

  if (!snap.hideBasePin && snap.basePt && Number.isFinite(snap.basePt.lat) && Number.isFinite(snap.basePt.lng)) {
    const baseSvg = '<svg class="vp-rz-pin-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17 12 6l8 11H4Z"/></svg>';
    baseMarker = L.marker(L.latLng(snap.basePt.lat, snap.basePt.lng), {
      icon: L.divIcon({
        className: 'vp-rz-pin-host',
        html: '<span class="vp-rz-base-pin is-' + esc(status) + '" title="' + esc(snap.baseName || 'Baza') + '">' + baseSvg + '</span>',
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 100
    }).addTo(target);
  }

  const tr = snap.turnaround;
  if (tr && Number.isFinite(tr.lat) && Number.isFinite(tr.lng) && !tr.reachableEnd) {
    const hm = globalThis.HikeMath;
    const tStr = hm && typeof hm.formatTimeHm === 'function' ? hm.formatTimeHm(tr.turnaroundMs) : '';
    const uSvg = '<svg class="vp-rz-turn-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a4.5 4.5 0 0 1 0 9h-4"/></svg>';
    turnMarker = L.marker(L.latLng(tr.lat, tr.lng), {
      icon: L.divIcon({
        className: 'vp-rz-turn-host',
        html: '<span class="vp-rz-turn-badge">' + uSvg + (tStr ? '<span class="vp-rz-turn-lbl">' + esc(tStr) + '</span>' : '') + '</span>',
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 100
    }).addTo(target);
  }
}

export function clearReturnZoneLayer() {
  lastSnap = null;
  spotFc = EMPTY_FC;
  zoneFc = EMPTY_FC;
  removeMarkerSafe(baseMarker); baseMarker = null;
  removeMarkerSafe(turnMarker); turnMarker = null;
  const ml = getMl();
  if (!ml) return;
  try {
    const s = ml.getSource && ml.getSource(SPOT_SRC_ID);
    if (s && typeof s.setData === 'function') s.setData(EMPTY_FC);
    const z = ml.getSource && ml.getSource(ZONE_SRC_ID);
    if (z && typeof z.setData === 'function') z.setData(EMPTY_FC);
    for (const id of ALL_LYR_IDS) {
      if (ml.getLayer && ml.getLayer(id)) ml.setLayoutProperty(id, 'visibility', 'none');
    }
  } catch (e) {}
}

export function drawReturnZoneLayer(snap) {
  if (!snap || !snap.overlayVisible) {
    clearReturnZoneLayer();
    return;
  }
  lastSnap = snap;
  const built = buildFeatureCollections(snap);
  spotFc = built.spot;
  zoneFc = built.zones;
  const status = (snap.decision && snap.decision.status) || 'safe';
  bindMlHooks();
  ensureGlLayers(getReturnZonePalette(status), true);
  syncMarkers(snap);
}

export function redrawReturnZoneLayer() {
  if (!lastSnap || !lastSnap.overlayVisible) return;
  const status = (lastSnap.decision && lastSnap.decision.status) || 'safe';
  ensureGlLayers(getReturnZonePalette(status), true);
  syncMarkers(lastSnap);
}

export function fitReturnZoneBounds(bbox) {
  if (!coreState.map || !Array.isArray(bbox) || bbox.length < 4) return false;
  const [minLng, minLat, maxLng, maxLat] = bbox;
  if (!Number.isFinite(minLng) || !Number.isFinite(minLat) || !Number.isFinite(maxLng) || !Number.isFinite(maxLat)) return false;
  if (Math.abs(maxLng - minLng) < 1e-5 && Math.abs(maxLat - minLat) < 1e-5) {
    coreState.map.setView(L.latLng(minLat, minLng), Math.min(14, coreState.map.getZoom() || 13), { animate: true });
    return true;
  }
  const isGlove = typeof document !== 'undefined' && document.body && document.body.classList.contains('g-glove');
  coreState.map.fitBounds(
    [[minLat, minLng], [maxLat, maxLng]],
    {
      paddingTopLeft: [44, isGlove ? 48 : 96],
      paddingBottomRight: [44, isGlove ? 184 : 248],
      maxZoom: 15
    }
  );
  return true;
}
