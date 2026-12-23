// ViaPeak — MapLibre Bridge Event Binding & Event Emitter (Level 1: depends on ./geometry.js, ./sprites.js, ../core/state.js)
import { coreState } from '../core/state.js';
import { Point, LatLng } from './geometry.js';
import { makeCanvasIcon, registerAlpTopoSprites } from './sprites.js';

export function bindMapEvents(adapter) {
  adapter._ml.on('styleimagemissing', (e) => {
    if (!e || !e.id) return;
    registerAlpTopoSprites(adapter._ml);
    if (!adapter._ml.hasImage(e.id)) {
      try {
        adapter._ml.addImage(e.id, makeCanvasIcon(12, 12, () => {}), { pixelRatio: 2 });
      } catch (err) {}
    }
  });

  adapter._ml.on('style.load', () => {
    adapter._styleReady = true;
    registerAlpTopoSprites(adapter._ml);
    adapter._applyLayerVisibilities();
    adapter._flushOverlays();
    adapter._flushRadius();
    try { if (coreState.returnZoneApi && typeof coreState.returnZoneApi.redraw === 'function') coreState.returnZoneApi.redraw(); } catch (err) {}
    adapter._scheduleDetailSync();
    adapter._scheduleSegDistSync();
    const wantTerrain = Boolean(adapter._restoreTerrainOnStyleLoad || adapter._terrain3dActive || adapter._ml.getPitch() > 10);
    adapter._restoreTerrainOnStyleLoad = false;
    if (wantTerrain && adapter._ml.getSource('terrain-dem')) {
      try {
        adapter._ml.setTerrain({ source: 'terrain-dem', exaggeration: 1.3 });
      } catch (err) {}
      if (typeof globalThis.gTerrain3dRedrawTheme === 'function') {
        try { globalThis.gTerrain3dRedrawTheme(); } catch (err) {}
      }
    }
    adapter._fire('load', {});
  });

  adapter._ml.on('load', () => {
    if (!adapter._styleReady) {
      adapter._styleReady = true;
      registerAlpTopoSprites(adapter._ml);
    }
    adapter._applyLayerVisibilities();
    adapter._flushOverlays();
    adapter._flushRadius();
  });

  adapter._ml.on('move', (e) => adapter._fire('move', e));
  adapter._ml.on('movestart', (e) => adapter._fire('movestart', e));
  adapter._ml.on('moveend', (e) => {
    if (!adapter.isTerrainTransitioning()) {
      adapter._scheduleDetailSync();
      adapter._scheduleSegDistSync();
    }
    adapter._checkVectorTileRecovery(false);
    adapter._fire('moveend', e);
  });
  adapter._ml.on('idle', () => {
    adapter._checkVectorTileRecovery(false);
    adapter._fire('idle', {});
  });
  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('online', () => adapter._checkVectorTileRecovery(true));
  }
  adapter._ml.on('pitchstart', (e) => {
    adapter._mlPitching = true;
    adapter._fire('pitchstart', e);
  });
  adapter._ml.on('pitch', (e) => adapter._fire('pitch', e));
  adapter._ml.on('pitchend', (e) => {
    adapter._mlPitching = false;
    if (adapter._pendingBearing != null && !adapter._pitchDragging && !adapter._mlRotating) {
      const pb = adapter._pendingBearing;
      adapter._pendingBearing = null;
      try { adapter._ml.setBearing(pb, { compassTick: true }); } catch (err) {}
    }
    if (!adapter._pitchDragging && !adapter._mlRotating) {
      adapter._scheduleDetailSync();
      adapter._scheduleSegDistSync();
    }
    adapter._fire('pitchend', e);
  });
  adapter._ml.on('rotatestart', (e) => {
    adapter._mlRotating = true;
    if (e && e.originalEvent) {
      adapter._pendingBearing = null;
      if (typeof globalThis.gReleaseCompassBearingLock === 'function') {
        try { globalThis.gReleaseCompassBearingLock(); } catch (err) {}
      }
    }
    adapter._fire('rotatestart', e);
  });
  adapter._ml.on('rotate', (e) => adapter._fire('rotate', e));
  adapter._ml.on('rotateend', (e) => {
    adapter._mlRotating = false;
    if (!adapter._pitchDragging && !adapter._mlPitching) {
      adapter._scheduleDetailSync();
      adapter._scheduleSegDistSync();
    }
    adapter._fire('rotateend', e);
  });
  adapter._ml.on('zoom', (e) => adapter._fire('zoom', e));
  adapter._ml.on('zoomstart', (e) => adapter._fire('zoomstart', e));
  adapter._ml.on('zoomend', (e) => {
    adapter._zoomAnimTarget = null;
    adapter._zoomAnimUntil = 0;
    if (adapter._pendingBearing != null) {
      const pb = adapter._pendingBearing;
      adapter._pendingBearing = null;
      try { adapter._ml.setBearing(pb, { compassTick: true }); } catch (err) {}
    }
    adapter._fire('zoomend', e);
  });
  adapter._ml.on('dragstart', (e) => adapter._fire('dragstart', e));
  adapter._ml.on('dragend', (e) => adapter._fire('dragend', e));
  adapter._ml.on('resize', (e) => adapter._fire('resize', e));

  adapter._ml.on('click', (e) => {
    const ll = new LatLng(e.lngLat.lat, e.lngLat.lng);
    const cp = new Point(e.point.x, e.point.y);
    const payload = { latlng: ll, containerPoint: cp, originalEvent: e.originalEvent };

    // Check if user clicked a clickable GeoJSON overlay (e.g. route alternative or track)
    try {
      if (adapter._styleReady && adapter._ml.getLayer('hike-ov-line-solid')) {
        const box = [[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]];
        const hits = adapter._ml.queryRenderedFeatures(box, {
          layers: ['hike-ov-circle', 'hike-ov-line-solid', 'hike-ov-line-dashed', 'hike-ov-fill']
        });
        if (hits && hits.length) {
          for (let i = 0; i < hits.length; i++) {
            const ovId = hits[i].properties && hits[i].properties.ovId;
            for (const ov of adapter._geoOverlays) {
              if (ov._ovId === ovId && ov._handlers.click && ov._handlers.click.length) {
                ov._fire('click', payload);
                return;
              }
            }
          }
        }
      }
    } catch (err) {}

    adapter._fire('click', payload);
  });
}

export function on(adapter, ev, fn) {
  for (const name of String(ev).split(/\s+/).filter(Boolean)) {
    if (!adapter._handlers[name]) adapter._handlers[name] = [];
    adapter._handlers[name].push(fn);
  }
  return adapter;
}

export function off(adapter, ev, fn) {
  for (const name of String(ev).split(/\s+/).filter(Boolean)) {
    if (!adapter._handlers[name]) continue;
    if (!fn) delete adapter._handlers[name];
    else adapter._handlers[name] = adapter._handlers[name].filter(f => f !== fn);
  }
  return adapter;
}

export function fire(adapter, ev, payload) {
  const list = adapter._handlers[ev];
  if (!list) return;
  for (let i = 0; i < list.length; i++) {
    try { list[i].call(adapter, payload); } catch (e) {}
  }
}
