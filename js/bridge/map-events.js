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
    try { if (coreState.activeNavApi && typeof coreState.activeNavApi.redrawLayers === 'function') coreState.activeNavApi.redrawLayers(); } catch (err) {}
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

function projectDistPx(ml, coord, pt) {
  if (!Array.isArray(coord) || coord.length < 2) return Infinity;
  const lng = Number(coord[0]);
  const lat = Number(coord[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return Infinity;
  const p = ml.project([lng, lat]);
  return Math.hypot(p.x - pt.x, p.y - pt.y);
}

function geomDistPx(ml, geom, pt) {
  if (!geom || !geom.coordinates) return Infinity;
  const t = geom.type;
  const c = geom.coordinates;
  if (t === 'Point') return projectDistPx(ml, c, pt);
  let best = Infinity;
  const scan = (arr) => {
    if (!Array.isArray(arr) || !arr.length) return;
    const step = Math.max(1, Math.floor(arr.length / 20));
    for (let i = 0; i < arr.length; i += step) {
      const d = projectDistPx(ml, arr[i], pt);
      if (d < best) best = d;
    }
  };
  if (t === 'MultiPoint' || t === 'LineString') scan(c);
  else if (t === 'MultiLineString' || t === 'Polygon') {
    for (let i = 0; i < Math.min(c.length, 4); i++) scan(c[i]);
  } else if (t === 'MultiPolygon') {
    for (let i = 0; i < Math.min(c.length, 3); i++) {
      if (Array.isArray(c[i]) && c[i][0]) scan(c[i][0]);
    }
  }
  return best;
}

function hasAnyNameProp(props) {
  return Boolean(props && (props['name:bs'] || props['name:hr'] || props['name:sr-Latn'] || props['name:latin'] || props.name));
}

export function queryOfflineLocationName(adapter, ll, opts = {}) {
  const hm = globalThis.HikeMath;
  const fallback = (hm && hm.OFFLINE_LOCATION_FALLBACK) || 'Tačka na karti';
  if (!adapter || !adapter._ml || !ll || !hm || typeof hm.pickOfflineLocationName !== 'function') return fallback;
  const lat = Number(Array.isArray(ll) ? ll[0] : ll.lat);
  const lng = Number(Array.isArray(ll) ? ll[1] : ll.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return fallback;

  const ml = adapter._ml;
  const candidates = [];
  const canvas = typeof ml.getCanvas === 'function' ? ml.getCanvas() : null;
  const w = (canvas && (canvas.clientWidth || canvas.width)) || 390;
  const h = (canvas && (canvas.clientHeight || canvas.height)) || 664;
  let pt = null;
  try { pt = ml.project([lng, lat]); } catch (err) { return fallback; }
  if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return fallback;

  const markers = opts && Array.isArray(opts.markers) ? opts.markers : [];
  for (let i = 0; i < markers.length; i++) {
    const m = markers[i];
    if (!m || !m.name) continue;
    const mLat = Number(m.lat);
    const mLng = Number(m.lng);
    if (!Number.isFinite(mLat) || !Number.isFinite(mLng)) continue;
    const distM = typeof hm.haversineApproxM === 'function' ? hm.haversineApproxM(lat, lng, mLat, mLng) : Infinity;
    if (distM <= 80) {
      candidates.push({ source: 'marker', kind: 'marker', name: m.name, distM, distPx: projectDistPx(ml, [mLng, mLat], pt) });
    }
  }

  const zoom = typeof ml.getZoom === 'function' ? Number(ml.getZoom()) : NaN;
  const pad = Number.isFinite(zoom) && zoom < 10 ? 28 : 110;
  const ptCoords = (g) => (g && g.type === 'Point' ? g.coordinates : (g && g.type === 'MultiPoint' && Array.isArray(g.coordinates) ? g.coordinates[0] : null));
  const x0 = Math.max(0, Math.min(w, pt.x - pad));
  const y0 = Math.max(0, Math.min(h, pt.y - pad));
  const x1 = Math.max(0, Math.min(w, pt.x + pad));
  const y1 = Math.max(0, Math.min(h, pt.y + pad));
  let vecAdded = 0;
  try {
    if (adapter._styleReady && typeof ml.queryRenderedFeatures === 'function' && x1 > x0 && y1 > y0) {
      const feats = ml.queryRenderedFeatures([[x0, y0], [x1, y1]]) || [];
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (!f || !hasAnyNameProp(f.properties)) continue;
        const dPx = geomDistPx(ml, f.geometry, pt);
        if (!Number.isFinite(dPx) || dPx > pad) continue;
        candidates.push({
          props: f.properties,
          layerId: f.layer ? f.layer.id : '',
          layerType: f.layer ? f.layer.type : '',
          sourceLayer: f.sourceLayer || (f.layer ? f.layer['source-layer'] : ''),
          geomType: f.geometry ? f.geometry.type : '',
          coords: ptCoords(f.geometry),
          distPx: dPx
        });
        vecAdded++;
      }
    }
  } catch (err) {}

  if (vecAdded === 0 && adapter._styleReady && typeof ml.querySourceFeatures === 'function') {
    try {
      if (ml.getSource && ml.getSource('openmaptiles')) {
        for (const sl of ['mountain_peak', 'poi', 'place', 'water_name']) {
          const maxD = sl === 'mountain_peak' || sl === 'poi' ? Math.min(36, pad) : pad;
          const sFeats = ml.querySourceFeatures('openmaptiles', { sourceLayer: sl }) || [];
          for (let i = 0; i < sFeats.length; i++) {
            const f = sFeats[i];
            if (!f || !hasAnyNameProp(f.properties)) continue;
            const dPx = geomDistPx(ml, f.geometry, pt);
            if (!Number.isFinite(dPx) || dPx > maxD) continue;
            candidates.push({
              props: f.properties,
              sourceLayer: sl,
              layerType: 'symbol',
              geomType: f.geometry ? f.geometry.type : '',
              coords: ptCoords(f.geometry),
              distPx: dPx
            });
          }
        }
      }
    } catch (err) {}
  }

  return hm.pickOfflineLocationName(candidates, { tapLat: lat, tapLng: lng, zoom });
}

