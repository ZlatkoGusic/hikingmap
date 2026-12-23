// ViaPeak — Return Zone MapLibre GL Overlay Layer (Exact 4 Layers: Bright Island + Dual Glowing Boundary)
import { coreState } from './state.js';

const SRC_SPOT = 'vp-rz-spot-src';
const SRC_SAFE = 'vp-rz-safe-src';

const LYR_SPOT = 'vp-rz-spot-fill';
const LYR_OUTER_GLOW = 'vp-rz-safe-outer-glow';
const LYR_AMBER_GLOW = 'vp-rz-safe-amber-glow';
const LYR_SAFE_LINE = 'vp-rz-safe-line';

const ALL_LAYERS = [LYR_SPOT, LYR_OUTER_GLOW, LYR_AMBER_GLOW, LYR_SAFE_LINE];
const LEGACY_LAYERS = ['vp-rz-safe-fill', 'vp-rz-twi-halo', 'vp-rz-twi-line', 'vp-rz-safe-halo'];
const ALL_SOURCES = [SRC_SPOT, SRC_SAFE];
const LEGACY_SOURCES = ['vp-rz-twi-src'];
const EMPTY_FC = { type: 'FeatureCollection', features: [] };

let baseMarker = null;
let turnMarker = null;
let lastSnap = null;
let retryBound = false;

function getMl() { return coreState.map && coreState.map._ml ? coreState.map._ml : null; }

function detectTheme() {
  if (typeof document === 'undefined' || !document.body) return 'day';
  const b = document.body;
  if (b.getAttribute('data-theme') === 'night' || b.classList.contains('g-night')) return 'night';
  if (b.classList.contains('sat-on')) return 'sat';
  return 'day';
}

function getAnchorBeforeId(ml) {
  const candidates = ['hike-ov-fill', 'vp-rp-casing', 'vp-msr-casing', 'vp-rad-fill', 'vp-brg-halo', 'vp-mk-halo'];
  for (let i = 0; i < candidates.length; i++) {
    if (ml.getLayer(candidates[i])) return candidates[i];
  }
  return undefined;
}

function removeLayerSafe(ml, id) {
  try { if (ml.getLayer(id)) ml.removeLayer(id); } catch (e) {}
}

function removeSourceSafe(ml, id) {
  try { if (ml.getSource(id)) ml.removeSource(id); } catch (e) {}
}

function removeRzLayersAndSources(ml) {
  if (!ml) return;
  for (let i = 0; i < ALL_LAYERS.length; i++) removeLayerSafe(ml, ALL_LAYERS[i]);
  for (let i = 0; i < LEGACY_LAYERS.length; i++) removeLayerSafe(ml, LEGACY_LAYERS[i]);
  for (let i = 0; i < ALL_SOURCES.length; i++) removeSourceSafe(ml, ALL_SOURCES[i]);
  for (let i = 0; i < LEGACY_SOURCES.length; i++) removeSourceSafe(ml, LEGACY_SOURCES[i]);
}

function scheduleStyleRetry(ml) {
  if (retryBound || !ml || typeof ml.once !== 'function') return;
  retryBound = true;
  let fired = false;
  const retry = () => {
    if (fired) return;
    fired = true;
    retryBound = false;
    redrawReturnZoneLayer();
  };
  try {
    ml.once('style.load', retry);
    ml.once('styledata', retry);
  } catch (e) { retryBound = false; }
}

function hasAllRzLayers(ml) {
  if (!ml || typeof ml.getLayer !== 'function') return false;
  for (let i = 0; i < ALL_LAYERS.length; i++) {
    if (!ml.getLayer(ALL_LAYERS[i])) return false;
  }
  return Boolean(ml.getSource(SRC_SPOT) && ml.getSource(SRC_SAFE));
}

function ensureSourcesAndLayers(ml, style) {
  if (!ml || typeof ml.getStyle !== 'function' || !ml.getStyle()) return false;
  for (let i = 0; i < LEGACY_LAYERS.length; i++) removeLayerSafe(ml, LEGACY_LAYERS[i]);
  for (let i = 0; i < LEGACY_SOURCES.length; i++) removeSourceSafe(ml, LEGACY_SOURCES[i]);

  try {
    if (!ml.getSource(SRC_SPOT)) ml.addSource(SRC_SPOT, { type: 'geojson', data: EMPTY_FC });
    if (!ml.getSource(SRC_SAFE)) ml.addSource(SRC_SAFE, { type: 'geojson', data: EMPTY_FC });
  } catch (e) { return false; }

  const beforeId = getAnchorBeforeId(ml);
  const addLyr = (def) => {
    if (ml.getLayer(def.id)) return;
    try { ml.addLayer(def, beforeId); } catch (e) { try { ml.addLayer(def); } catch (e2) {} }
  };

  // 1. Bright island spotlight mask: clean transparent interior, dark risk exterior
  addLyr({
    id: LYR_SPOT,
    type: 'fill',
    source: SRC_SPOT,
    paint: { 'fill-color': style.spotColor, 'fill-opacity': style.spotOp }
  });

  // 2. Outer blue glow (CCW safeRing -> positive line-offset pushes outward into risk area)
  addLyr({
    id: LYR_OUTER_GLOW,
    type: 'line',
    source: SRC_SAFE,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': style.outerGlow,
      'line-width': style.outerGlowWidth,
      'line-blur': style.outerGlowBlur,
      'line-opacity': style.outerGlowOp,
      'line-offset': style.outerGlowOffset
    }
  });

  // 3. Inner amber glow (negative line-offset pushes inward so blue & amber never muddy)
  addLyr({
    id: LYR_AMBER_GLOW,
    type: 'line',
    source: SRC_SAFE,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': style.amberGlow,
      'line-width': style.amberGlowWidth,
      'line-blur': style.amberGlowBlur,
      'line-opacity': style.amberGlowOp,
      'line-offset': style.amberGlowOffset
    }
  });

  // 4. Crisp core boundary line (line-offset: 0)
  addLyr({
    id: LYR_SAFE_LINE,
    type: 'line',
    source: SRC_SAFE,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': style.core,
      'line-width': style.coreWidth,
      'line-opacity': style.coreOp,
      'line-offset': 0
    }
  });

  return hasAllRzLayers(ml);
}

function updatePaint(ml, style) {
  const sp = (id, prop, val) => {
    try { if (ml.getLayer(id)) ml.setPaintProperty(id, prop, val); } catch (e) {}
  };
  sp(LYR_SPOT, 'fill-color', style.spotColor);
  sp(LYR_SPOT, 'fill-opacity', style.spotOp);
  sp(LYR_OUTER_GLOW, 'line-color', style.outerGlow);
  sp(LYR_OUTER_GLOW, 'line-width', style.outerGlowWidth);
  sp(LYR_OUTER_GLOW, 'line-blur', style.outerGlowBlur);
  sp(LYR_OUTER_GLOW, 'line-opacity', style.outerGlowOp);
  sp(LYR_OUTER_GLOW, 'line-offset', style.outerGlowOffset);
  sp(LYR_AMBER_GLOW, 'line-color', style.amberGlow);
  sp(LYR_AMBER_GLOW, 'line-width', style.amberGlowWidth);
  sp(LYR_AMBER_GLOW, 'line-blur', style.amberGlowBlur);
  sp(LYR_AMBER_GLOW, 'line-opacity', style.amberGlowOp);
  sp(LYR_AMBER_GLOW, 'line-offset', style.amberGlowOffset);
  sp(LYR_SAFE_LINE, 'line-color', style.core);
  sp(LYR_SAFE_LINE, 'line-width', style.coreWidth);
  sp(LYR_SAFE_LINE, 'line-opacity', style.coreOp);
  sp(LYR_SAFE_LINE, 'line-offset', 0);
}

function clearMarkers() {
  if (baseMarker && coreState.map) { try { coreState.map.removeLayer(baseMarker); } catch (e) {} }
  if (turnMarker && coreState.map) { try { coreState.map.removeLayer(turnMarker); } catch (e) {} }
  baseMarker = null;
  turnMarker = null;
}

function buildBasePinIcon(status) {
  const cls = 'vp-rz-base-pin is-' + (status || 'safe');
  const html =
    '<div class="' + cls + '" aria-label="Baza povratka">' +
      '<svg class="vp-rz-pin-ico" viewBox="0 0 24 24" aria-hidden="true">' +
        '<path d="M12 3L3 10.5h2.5V20h5v-5.5h3V20h5v-9.5H21L12 3z"/>' +
      '</svg>' +
    '</div>';
  return L.divIcon({ className: 'vp-rz-pin-host', html, iconSize: [26, 26], iconAnchor: [13, 13] });
}

function buildTurnPinIcon(turnAtMs) {
  const d = new Date(turnAtMs);
  const hmStr = Number.isFinite(d.getTime())
    ? String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
    : 'Okret';
  const html =
    '<div class="vp-rz-turn-badge" aria-label="Tačka okreta">' +
      '<svg class="vp-rz-turn-ico" viewBox="0 0 24 24" aria-hidden="true">' +
        '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>' +
      '</svg>' +
      '<span>Okret ' + hmStr + '</span>' +
    '</div>';
  return L.divIcon({ className: 'vp-rz-turn-host', html, iconSize: [1, 1], iconAnchor: [0, 0] });
}

export function clearReturnZoneLayer() {
  lastSnap = null;
  clearMarkers();
  removeRzLayersAndSources(getMl());
}

export function drawReturnZoneLayer(snap) {
  lastSnap = snap || null;
  const ml = getMl();
  const hm = globalThis.HikeMath;
  if (!snap || !snap.active || !snap.overlayVisible) {
    clearReturnZoneLayer();
    return;
  }

  const status = (snap.decision && snap.decision.status) || 'safe';
  const poly = snap.polygon;
  const hasValidZone = status !== 'after_sunset' && Boolean(poly && Array.isArray(poly.safeRing) && poly.safeRing.length >= 4 && poly.spotlightFeature);
  if (!hasValidZone) {
    removeRzLayersAndSources(ml);
    clearMarkers();
    if (status !== 'after_sunset' && !snap.hideBasePin && coreState.map && typeof L !== 'undefined' && snap.basePt) {
      baseMarker = L.marker([snap.basePt.lat, snap.basePt.lng], {
        icon: buildBasePinIcon(status),
        zIndexOffset: 300,
        interactive: false
      }).addTo(coreState.map);
    }
    return;
  }

  const pal = hm && typeof hm.getReturnZoneMapPalette === 'function'
    ? hm.getReturnZoneMapPalette(status, detectTheme())
    : {
        spotColor: '#0F172A', spotOp: 0.34,
        outerGlow: '#38BDF8', outerGlowWidth: 11, outerGlowBlur: 6, outerGlowOp: 0.46, outerGlowOffset: 2,
        amberGlow: '#F59E0B', amberGlowWidth: 6, amberGlowBlur: 3, amberGlowOp: 0.62, amberGlowOffset: -2.5,
        core: '#2563EB', coreWidth: 2.2, coreOp: 0.96
      };

  if (ml) {
    const ready = hasAllRzLayers(ml) || ensureSourcesAndLayers(ml, pal);
    if (ready) {
      updatePaint(ml, pal);
      const spotData = { type: 'FeatureCollection', features: [poly.spotlightFeature] };
      const safeData = {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: { kind: 'safe' }, geometry: { type: 'LineString', coordinates: poly.safeRing } }]
      };
      try { ml.getSource(SRC_SPOT).setData(spotData); } catch (e) {}
      try { ml.getSource(SRC_SAFE).setData(safeData); } catch (e) {}
      try { if (typeof ml.triggerRepaint === 'function') ml.triggerRepaint(); } catch (e) {}
    } else {
      scheduleStyleRetry(ml);
    }
  }

  clearMarkers();
  if (coreState.map && typeof L !== 'undefined' && snap.basePt) {
    if (!snap.hideBasePin) {
      baseMarker = L.marker([snap.basePt.lat, snap.basePt.lng], {
        icon: buildBasePinIcon(status),
        zIndexOffset: 300,
        interactive: false
      }).addTo(coreState.map);
    }

    const ta = snap.turnaround;
    if (ta && !ta.allSafe && ta.turnPt && Number.isFinite(ta.turnPt.lat) && Number.isFinite(ta.turnPt.lng)) {
      turnMarker = L.marker([ta.turnPt.lat, ta.turnPt.lng], {
        icon: buildTurnPinIcon(ta.turnAtMs),
        zIndexOffset: 350,
        interactive: false
      }).addTo(coreState.map);
    }
  }
}

export function redrawReturnZoneLayer() {
  if (lastSnap && lastSnap.active && lastSnap.overlayVisible) {
    drawReturnZoneLayer(lastSnap);
  }
}

export function fitReturnZoneBounds(bbox) {
  if (!coreState.map || !Array.isArray(bbox) || bbox.length !== 4) return;
  const [minLng, minLat, maxLng, maxLat] = bbox;
  if (![minLng, minLat, maxLng, maxLat].every(Number.isFinite)) return;
  try {
    coreState.map.fitBounds([[minLat, minLng], [maxLat, maxLng]], {
      paddingTopLeft: [36, 70],
      paddingBottomRight: [36, 200],
      maxZoom: 14,
      animate: true
    });
  } catch (e) {}
}
