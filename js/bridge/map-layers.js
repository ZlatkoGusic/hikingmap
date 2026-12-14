// ViaPeak — MapLibre Bridge Layer Visibility, Overlay/Radius Flush & Layer Mount/Unmount (Level 0: no internal imports)

export const LAYER_GROUPS = {
  topo: ['base-topo-layer'],
  street: ['base-street-layer'],
  sat: ['base-sat-layer'],
  vec: [
    'vec-bg', 'vec-landcover-wood', 'vec-landcover-grass', 'vec-landuse-res',
    'vec-water', 'vec-waterway', 'vec-roads-minor', 'vec-roads-major', 'vec-places'
  ],
  alptopo: [
    'at-bg', 'at-relief', 'at-landcover-grass', 'at-landcover-farmland', 'at-landcover-rock',
    'at-landcover-ice', 'at-forest', 'at-landcover-wetland', 'at-landuse-residential',
    'at-park-fill', 'at-park-outline', 'at-contour-minor', 'at-contour-index',
    'at-waterway-tunnel', 'at-waterway-stream-intermittent', 'at-waterway-stream',
    'at-waterway-river-intermittent', 'at-waterway-river', 'at-landuse-water-basin',
    'at-water-intermittent-fill', 'at-water-fill', 'at-waterway-bridge',
    'at-buildings', 'at-boundary-country',
    'at-track-detail-dots', 'at-track-dots',
    'at-trail-detail-casing', 'at-trail-casing', 'at-trail-detail-highlight', 'at-trail-highlight',
    'at-trail-detail-center-low', 'at-trail-detail-dash', 'at-trail-dash',
    'at-road-minor-detail-casing', 'at-road-minor-casing',
    'at-road-minor-detail-fill', 'at-road-minor-fill',
    'at-road-tertiary-detail-casing', 'at-road-tertiary-casing',
    'at-road-tertiary-detail-fill', 'at-road-tertiary-fill',
    'at-road-secondary-casing', 'at-road-secondary-fill',
    'at-road-primary-casing', 'at-road-primary-fill', 'at-rail-casing', 'at-rail-dash',
    'at-contour-labels', 'at-road-seg-dist', 'at-waterway-stream-label', 'at-waterway-river-label',
    'at-water-sea-label', 'at-water-label-point', 'at-water-label',
    'at-mountain-ranges-t1', 'at-mountain-ranges-t2', 'at-place-locality',
    'at-poi-detail-minor', 'at-poi-minor', 'at-poi-detail-major', 'at-poi-major',
    'at-place-hamlet', 'at-peak-tier3', 'at-peak-tier2', 'at-peak-tier1',
    'at-place-village', 'at-place-town-all', 'at-place-town-major', 'at-place-city',
    'at-place-country'
  ],
  trails: ['overlay-trails-layer']
};

export function syncBodyClass(adapter) {
  if (typeof document !== 'undefined' && document.body) {
    const base = adapter._activeBase;
    document.body.classList.toggle('alptopo-on', base === 'alptopo');
    document.body.classList.toggle('sat-on', base === 'sat');
    document.body.classList.toggle('night-invert-base', base !== 'alptopo' && base !== 'sat');
  }
}

export function applyHikingTrailsHighlight(adapter) {
  if (!adapter._styleReady || !adapter._ml) return;
  const hm = globalThis.HikeMath;
  if (!hm) return;
  const on = !!adapter._hikingTrailsHighlight;
  const themeId = adapter._themeId
    || ((typeof document !== 'undefined' && document.body && document.body.dataset && document.body.dataset.theme === 'night')
      ? 'night'
      : 'day');
  if (typeof hm.getAlpTopoHikingTrailPaints === 'function') {
    const paints = hm.getAlpTopoHikingTrailPaints(on, themeId);
    const ids = Object.keys(paints);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const spec = paints[id];
      try {
        if (adapter._ml.getLayer(id)) {
          adapter._ml.setPaintProperty(id, 'line-opacity', spec['line-opacity']);
          if (spec['line-width'] !== undefined) {
            adapter._ml.setPaintProperty(id, 'line-width', spec['line-width']);
          }
          if (spec['line-color'] !== undefined) {
            adapter._ml.setPaintProperty(id, 'line-color', spec['line-color']);
          }
        }
      } catch (err) {}
    }
  } else if (typeof hm.getAlpTopoHikingTrailOpacities === 'function') {
    const ops = hm.getAlpTopoHikingTrailOpacities(on);
    const ids = Object.keys(ops);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      try {
        if (adapter._ml.getLayer(id)) {
          adapter._ml.setPaintProperty(id, 'line-opacity', ops[id]);
        }
      } catch (err) {}
    }
  }
  try {
    if (typeof adapter._ml.triggerRepaint === 'function') adapter._ml.triggerRepaint();
  } catch (err) {}
}

export function applyLayerVisibilities(adapter) {
  if (!adapter._styleReady || !adapter._ml) return;
  const bases = ['topo', 'street', 'sat', 'vec', 'alptopo'];
  for (let i = 0; i < bases.length; i++) {
    const b = bases[i];
    const v = b === adapter._activeBase ? 'visible' : 'none';
    const ids = LAYER_GROUPS[b];
    for (let j = 0; j < ids.length; j++) {
      try {
        if (adapter._ml.getLayer(ids[j])) {
          adapter._ml.setLayoutProperty(ids[j], 'visibility', v);
        }
      } catch (err) {}
    }
  }
  applyHikingTrailsHighlight(adapter);
  try {
    if (adapter._ml.getLayer('overlay-trails-layer')) {
      adapter._ml.setLayoutProperty('overlay-trails-layer', 'visibility', adapter._trailsVisible ? 'visible' : 'none');
    }
  } catch (err) {}
  try {
    if (adapter._ml.getLayer('app-bg')) {
      const isNight = adapter._themeId === 'night';
      const bg = isNight
        ? (adapter._activeBase === 'alptopo' ? '#0f1419' : '#121820')
        : (adapter._activeBase === 'alptopo' ? '#f3efdc' : (adapter._activeBase === 'vec' ? '#eef1e9' : '#e2e6ea'));
      adapter._ml.setPaintProperty('app-bg', 'background-color', bg);
    }
  } catch (err) {}
  try {
    if (typeof adapter._ml.triggerRepaint === 'function') adapter._ml.triggerRepaint();
  } catch (err) {}
  adapter._scheduleDetailSync();
  adapter._scheduleSegDistSync();
}

export function scheduleOverlaySync(adapter) {
  if (adapter._ovRaf) return;
  adapter._ovRaf = requestAnimationFrame(() => {
    adapter._ovRaf = 0;
    adapter._flushOverlays();
  });
}

export function flushOverlays(adapter) {
  if (!adapter._styleReady || !adapter._ml) return;
  try {
    const src = adapter._ml.getSource('hike-overlays');
    if (!src || typeof src.setData !== 'function') return;
    const items = Array.from(adapter._geoOverlays).sort((a, b) => (a._zOrder || 0) - (b._zOrder || 0));
    const features = [];
    for (let i = 0; i < items.length; i++) {
      const f = items[i].toFeature();
      if (f) features.push(f);
    }
    src.setData({ type: 'FeatureCollection', features });
  } catch (err) {}
}

export function flushRadius(adapter) {
  if (!adapter._styleReady || !adapter._ml) return;
  try {
    const src = adapter._ml.getSource('hike-radius');
    if (!src) return;
    src.setData(adapter._radiusGeoJson || { type: 'FeatureCollection', features: [] });
  } catch (err) {}
}

export function setRadiusGeoJson(adapter, fc) {
  adapter._radiusGeoJson = (fc && fc.type === 'FeatureCollection' && Array.isArray(fc.features))
    ? fc
    : { type: 'FeatureCollection', features: [] };
  adapter._flushRadius();
  return adapter;
}

export function clearRadiusGeoJson(adapter) {
  adapter._radiusGeoJson = { type: 'FeatureCollection', features: [] };
  adapter._flushRadius();
  return adapter;
}

export function mountChildLayer(adapter, layer) {
  if (layer._isGeoOverlay) {
    layer._map = adapter;
    adapter._geoOverlays.add(layer);
    if (layer._attachTooltip) layer._attachTooltip(adapter);
    adapter._scheduleOverlaySync();
  } else if (layer._isDomMarker) {
    adapter._domMarkers.add(layer);
    layer._attachToMap(adapter);
  } else if (layer._isLayerGroup) {
    layer._map = adapter;
    for (const ch of layer._layers) adapter._mountChildLayer(ch);
  }
}

export function unmountChildLayer(adapter, layer) {
  if (layer._isGeoOverlay) {
    adapter._geoOverlays.delete(layer);
    if (layer._detachTooltip) layer._detachTooltip();
    layer._map = null;
    adapter._scheduleOverlaySync();
  } else if (layer._isDomMarker) {
    adapter._domMarkers.delete(layer);
    layer._detachFromMap();
  } else if (layer._isLayerGroup) {
    for (const ch of layer._layers) adapter._unmountChildLayer(ch);
    layer._map = null;
  }
}

export function addLayer(adapter, layer) {
  if (!layer) return adapter;
  adapter._layers.add(layer);
  if (layer._isBaseLayer) {
    layer._map = adapter;
    if (layer._baseId === 'trails') adapter._trailsVisible = true;
    else adapter._activeBase = layer._baseId;
    adapter._syncBodyClass();
    adapter._applyLayerVisibilities();
  } else {
    adapter._mountChildLayer(layer);
  }
  return adapter;
}

export function removeLayer(adapter, layer) {
  if (!layer) return adapter;
  adapter._layers.delete(layer);
  if (layer._isBaseLayer) {
    if (layer._baseId === 'trails') adapter._trailsVisible = false;
    layer._map = null;
    adapter._applyLayerVisibilities();
  } else {
    adapter._unmountChildLayer(layer);
  }
  return adapter;
}

export function hasLayer(adapter, layer) {
  return adapter._layers.has(layer);
}

export function eachLayer(adapter, fn, ctx) {
  for (const l of adapter._layers) fn.call(ctx || adapter, l);
  return adapter;
}
