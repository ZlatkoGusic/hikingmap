// ViaPeak — WebGL/GPU MapLibre GL JS Engine, Cache-First Protocols & App Map Bridge
import {
  Point,
  toPoint,
  Bounds,
  LatLng,
  toLatLng,
  LatLngBounds
} from './bridge/geometry.js';
import {
  cachedDemGetTile,
  ensureMapLibreProtocols,
  getDemSource
} from './bridge/protocols.js';
import {
  makeCanvasIcon,
  registerAlpTopoSprites
} from './bridge/sprites.js';
import {
  BaseLayerHandle,
  GeoOverlay,
  LayerGroup
} from './bridge/overlays.js';
import { DomMarker } from './bridge/marker.js';
import {
  scheduleDetailSync,
  syncAlpTopoDetail,
  scheduleSegDistSync,
  syncSegDistances
} from './bridge/detail-sync.js';
import {
  syncBodyClass,
  applyLayerVisibilities,
  scheduleOverlaySync,
  flushOverlays,
  flushRadius,
  setRadiusGeoJson,
  clearRadiusGeoJson,
  mountChildLayer,
  unmountChildLayer,
  addLayer,
  removeLayer,
  hasLayer,
  eachLayer
} from './bridge/map-layers.js';
import {
  getZoom,
  getMaxZoom,
  getMinZoom,
  getCenter,
  getBounds,
  getSize,
  getBearing,
  isZoomAnimating,
  setTerrain3dState,
  setTerrainTransitionLock,
  clearPendingBearing,
  setPitchDragging,
  isPitchDragging,
  isManualRotating,
  isTerrainTransitioning,
  clearFollowPadding,
  setView,
  zoomTo,
  setZoom,
  zoomIn,
  zoomOut,
  panTo,
  panBy,
  fitBounds,
  setBearing,
  alignNorth,
  project,
  unproject,
  latLngToContainerPoint,
  containerPointToLatLng,
  latLngToLayerPoint,
  layerPointToLatLng,
  invalidateSize
} from './bridge/camera-base.js';
import {
  setCarNavCamera,
  jumpCarNavFrame
} from './bridge/camera-carnav.js';

const global = globalThis;
const ml = global.maplibregl;
if (!ml) {
  console.error('[MapLibreBridge] window.maplibregl is not loaded');
}

  // ==================== MAPLIBRE MAP WRAPPER ====================
  class MapLibreAdapter {
    constructor(containerId, opts = {}) {
      ensureMapLibreProtocols();
      this._container = typeof containerId === 'string' ? document.getElementById(containerId) : containerId;
      this._handlers = {};
      this._layers = new Set();
      this._geoOverlays = new Set();
      this._domMarkers = new Set();
      this._radiusGeoJson = { type: 'FeatureCollection', features: [] };
      this._styleReady = false;
      this._ovRaf = 0;
      this._activeBase = 'alptopo';
      this._trailsVisible = false;
      this._zoomAnimTarget = null;
      this._zoomAnimUntil = 0;
      this._followEaseUntil = 0;
      this._pendingBearing = null;
      this._followPaddingTop = 0;
      this._terrain3dActive = false;
      this._terrainTransitionUntil = 0;
      this._pitchDragging = false;
      this._mlPitching = false;
      this._mlRotating = false;
      this._detailTimer = 0;
      this._detailSeq = 0;
      this._detailAbort = null;
      this._detailActiveKey = '';
      this._distTimer = 0;
      this._distSeq = 0;
      this._distAbort = null;
      this._distActiveKey = '';
      this._vecWatchdog = global.HikeMath.createVectorTileRecoveryWatchdog({ cooldownMs: 2500, maxAttemptsPerView: 2 });

      if (Array.isArray(opts.layers)) {
        for (let i = 0; i < opts.layers.length; i++) {
          const l = opts.layers[i];
          if (l && l._isBaseLayer) {
            if (l._baseId === 'trails') this._trailsVisible = true;
            else this._activeBase = l._baseId;
            this._layers.add(l);
            l._map = this;
          }
        }
      }

      const demSource = getDemSource();
      const contourUrl = (demSource && typeof demSource.contourProtocolUrl === 'function')
        ? demSource.contourProtocolUrl({
            thresholds: {
              10: [100, 100],
              11: [100, 100],
              12: [20, 100],
              13: [20, 100]
            },
            contourLayer: 'contours',
            elevationKey: 'ele',
            levelKey: 'level',
            buffer: 1,
            overzoom: 1,
            subsampleBelow: 100
          })
        : 'alptopo-contour://{z}/{x}/{y}';

      const demUrl = (demSource && demSource.sharedDemProtocolUrl)
        ? demSource.sharedDemProtocolUrl
        : 'alptopo-terrain-dem://{z}/{x}/{y}';

      const styleSpec = global.HikeMath.buildAlpTopoMapLibreStyle({
        vecTilesUrl: 'alptopo-vec://{z}/{x}/{y}',
        demTilesUrl: demUrl,
        terrainDemTilesUrl: demUrl,
        contourTilesUrl: contourUrl,
        glyphsUrl: 'alptopo-glyph://{fontstack}/{range}.pbf',
        activeBase: this._activeBase,
        trailsOn: this._trailsVisible
      });

      this._ml = new ml.Map({
        container: this._container,
        style: styleSpec,
        center: [17.9, 44.2],
        zoom: 7,
        minZoom: 1,
        maxZoom: 18,
        maxPitch: 70,
        antialias: true,
        fadeDuration: 0,
        attributionControl: false,
        dragRotate: true,
        pitchWithRotate: true,
        touchPitch: true,
        cancelPendingTileRequestsWhileZooming: false,
        canvasContextAttributes: { preserveDrawingBuffer: true }
      });

      const wrapHandler = (h) => ({
        enable: () => { try { if (h && h.enable) h.enable(); } catch (e) {} },
        disable: () => { try { if (h && h.disable) h.disable(); } catch (e) {} },
        enabled: () => { try { return !!(h && h.isEnabled && h.isEnabled()); } catch (e) { return false; } }
      });
      this.dragging = wrapHandler(this._ml.dragPan);
      this.dragRotate = wrapHandler(this._ml.dragRotate);
      this.touchZoom = wrapHandler(this._ml.touchZoomRotate);
      this.doubleClickZoom = wrapHandler(this._ml.doubleClickZoom);
      this.scrollWheelZoom = wrapHandler(this._ml.scrollZoom);
      this.boxZoom = wrapHandler(this._ml.boxZoom);

      this._syncBodyClass();

      this._ml.on('styleimagemissing', (e) => {
        if (!e || !e.id) return;
        registerAlpTopoSprites(this._ml);
        if (!this._ml.hasImage(e.id)) {
          try {
            this._ml.addImage(e.id, makeCanvasIcon(12, 12, () => {}), { pixelRatio: 2 });
          } catch (err) {}
        }
      });

      this._ml.on('style.load', () => {
        this._styleReady = true;
        registerAlpTopoSprites(this._ml);
        this._applyLayerVisibilities();
        this._flushOverlays();
        this._flushRadius();
        this._scheduleDetailSync();
        if ((this._terrain3dActive || this._ml.getPitch() > 10) && this._ml.getSource('terrain-dem')) {
          try {
            this._ml.setTerrain({ source: 'terrain-dem', exaggeration: 1.3 });
          } catch (err) {}
          if (typeof global.gTerrain3dRedrawTheme === 'function') {
            try { global.gTerrain3dRedrawTheme(); } catch (err) {}
          }
        }
        this._fire('load', {});
      });

      this._ml.on('load', () => {
        if (!this._styleReady) {
          this._styleReady = true;
          registerAlpTopoSprites(this._ml);
        }
        this._applyLayerVisibilities();
        this._flushOverlays();
        this._flushRadius();
      });

      this._ml.on('move', (e) => this._fire('move', e));
      this._ml.on('movestart', (e) => this._fire('movestart', e));
      this._ml.on('moveend', (e) => {
        if (!this.isTerrainTransitioning()) {
          this._scheduleDetailSync();
          this._scheduleSegDistSync();
        }
        this._checkVectorTileRecovery(false);
        this._fire('moveend', e);
      });
      this._ml.on('idle', () => this._checkVectorTileRecovery(false));
      if (typeof global.addEventListener === 'function') {
        global.addEventListener('online', () => this._checkVectorTileRecovery(true));
      }
      this._ml.on('pitchstart', (e) => {
        this._mlPitching = true;
        this._fire('pitchstart', e);
      });
      this._ml.on('pitch', (e) => this._fire('pitch', e));
      this._ml.on('pitchend', (e) => {
        this._mlPitching = false;
        if (this._pendingBearing != null && !this._pitchDragging && !this._mlRotating) {
          const pb = this._pendingBearing;
          this._pendingBearing = null;
          try { this._ml.setBearing(pb); } catch (err) {}
        }
        if (!this._pitchDragging && !this._mlRotating) {
          this._scheduleDetailSync();
          this._scheduleSegDistSync();
        }
        this._fire('pitchend', e);
      });
      this._ml.on('rotatestart', (e) => {
        this._mlRotating = true;
        if (e && e.originalEvent) {
          this._pendingBearing = null;
          if (typeof global.gReleaseCompassBearingLock === 'function') {
            try { global.gReleaseCompassBearingLock(); } catch (err) {}
          }
        }
        this._fire('rotatestart', e);
      });
      this._ml.on('rotate', (e) => this._fire('rotate', e));
      this._ml.on('rotateend', (e) => {
        this._mlRotating = false;
        if (!this._pitchDragging && !this._mlPitching) {
          this._scheduleDetailSync();
          this._scheduleSegDistSync();
        }
        this._fire('rotateend', e);
      });
      this._ml.on('zoom', (e) => this._fire('zoom', e));
      this._ml.on('zoomstart', (e) => this._fire('zoomstart', e));
      this._ml.on('zoomend', (e) => {
        this._zoomAnimTarget = null;
        this._zoomAnimUntil = 0;
        if (this._pendingBearing != null) {
          const pb = this._pendingBearing;
          this._pendingBearing = null;
          try { this._ml.setBearing(pb); } catch (err) {}
        }
        this._fire('zoomend', e);
      });
      this._ml.on('dragstart', (e) => this._fire('dragstart', e));
      this._ml.on('dragend', (e) => this._fire('dragend', e));
      this._ml.on('resize', (e) => this._fire('resize', e));

      this._ml.on('click', (e) => {
        const ll = new LatLng(e.lngLat.lat, e.lngLat.lng);
        const cp = new Point(e.point.x, e.point.y);
        const payload = { latlng: ll, containerPoint: cp, originalEvent: e.originalEvent };

        // Check if user clicked a clickable GeoJSON overlay (e.g. route alternative or track)
        try {
          if (this._styleReady && this._ml.getLayer('hike-ov-line-solid')) {
            const box = [[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]];
            const hits = this._ml.queryRenderedFeatures(box, {
              layers: ['hike-ov-circle', 'hike-ov-line-solid', 'hike-ov-line-dashed', 'hike-ov-fill']
            });
            if (hits && hits.length) {
              for (let i = 0; i < hits.length; i++) {
                const ovId = hits[i].properties && hits[i].properties.ovId;
                for (const ov of this._geoOverlays) {
                  if (ov._ovId === ovId && ov._handlers.click && ov._handlers.click.length) {
                    ov._fire('click', payload);
                    return;
                  }
                }
              }
            }
          }
        } catch (err) {}

        this._fire('click', payload);
      });
    }

    _syncBodyClass() { return syncBodyClass(this); }
    _applyLayerVisibilities() { return applyLayerVisibilities(this); }

    _checkVectorTileRecovery(force) {
      if (!this._styleReady || !this._ml || !this._vecWatchdog) return;
      if (this._activeBase !== 'alptopo' && this._activeBase !== 'vec') return;
      this._vecWatchdog(this._ml, {
        sourceId: 'openmaptiles',
        isOnline: typeof navigator === 'undefined' || navigator.onLine !== false,
        isZooming: !!(this._ml.isZooming && this._ml.isZooming()),
        isTransitioning: this.isTerrainTransitioning(),
        force: !!force
      });
    }

    _scheduleDetailSync() { return scheduleDetailSync(this); }
    _syncAlpTopoDetail() { return syncAlpTopoDetail(this); }
    _scheduleSegDistSync() { return scheduleSegDistSync(this); }
    _syncSegDistances() { return syncSegDistances(this); }

    _scheduleOverlaySync() { return scheduleOverlaySync(this); }
    _flushOverlays() { return flushOverlays(this); }
    _flushRadius() { return flushRadius(this); }
    setRadiusGeoJson(fc) { return setRadiusGeoJson(this, fc); }
    clearRadiusGeoJson() { return clearRadiusGeoJson(this); }
    _mountChildLayer(layer) { return mountChildLayer(this, layer); }
    _unmountChildLayer(layer) { return unmountChildLayer(this, layer); }
    addLayer(layer) { return addLayer(this, layer); }
    removeLayer(layer) { return removeLayer(this, layer); }
    hasLayer(layer) { return hasLayer(this, layer); }
    eachLayer(fn, ctx) { return eachLayer(this, fn, ctx); }

    on(ev, fn) {
      for (const name of String(ev).split(/\s+/).filter(Boolean)) {
        if (!this._handlers[name]) this._handlers[name] = [];
        this._handlers[name].push(fn);
      }
      return this;
    }

    off(ev, fn) {
      for (const name of String(ev).split(/\s+/).filter(Boolean)) {
        if (!this._handlers[name]) continue;
        if (!fn) delete this._handlers[name];
        else this._handlers[name] = this._handlers[name].filter(f => f !== fn);
      }
      return this;
    }

    _fire(ev, payload) {
      const list = this._handlers[ev];
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        try { list[i].call(this, payload); } catch (e) {}
      }
    }

    // Zoom convention: App uses 256px Web Mercator zoom Z_L = Z_ML + 1
    getZoom() { return getZoom(this); }
    getMaxZoom() { return getMaxZoom(this); }
    getMinZoom() { return getMinZoom(this); }
    getCenter() { return getCenter(this); }
    getBounds() { return getBounds(this); }
    getSize() { return getSize(this); }
    isZoomAnimating() { return isZoomAnimating(this); }
    setTerrain3dState(on) { return setTerrain3dState(this, on); }
    setTerrainTransitionLock(ms = 0) { return setTerrainTransitionLock(this, ms); }
    clearPendingBearing() { return clearPendingBearing(this); }
    setPitchDragging(on) { return setPitchDragging(this, on); }
    isPitchDragging() { return isPitchDragging(this); }
    isManualRotating() { return isManualRotating(this); }
    isTerrainTransitioning() { return isTerrainTransitioning(this); }
    clearFollowPadding() { return clearFollowPadding(this); }
    setView(ll, zoom, opts = {}) { return setView(this, ll, zoom, opts); }
    setCarNavCamera(opts = {}) { return setCarNavCamera(this, opts); }
    jumpCarNavFrame(opts = {}) { return jumpCarNavFrame(this, opts); }
    zoomTo(zoom, opts = {}) { return zoomTo(this, zoom, opts); }
    setZoom(zoom, opts = {}) { return setZoom(this, zoom, opts); }
    zoomIn(delta = 1, opts = {}) { return zoomIn(this, delta, opts); }
    zoomOut(delta = 1, opts = {}) { return zoomOut(this, delta, opts); }
    panTo(ll, opts = {}) { return panTo(this, ll, opts); }
    panBy(offset, opts = {}) { return panBy(this, offset, opts); }
    fitBounds(bounds, opts = {}) { return fitBounds(this, bounds, opts); }
    setBearing(deg, smooth = false) { return setBearing(this, deg, smooth); }
    alignNorth(duration = 300) { return alignNorth(this, duration); }
    getBearing() { return getBearing(this); }
    project(ll, z) { return project(this, ll, z); }
    unproject(pt, z) { return unproject(this, pt, z); }
    latLngToContainerPoint(ll) { return latLngToContainerPoint(this, ll); }
    containerPointToLatLng(pt) { return containerPointToLatLng(this, pt); }
    latLngToLayerPoint(ll) { return latLngToLayerPoint(this, ll); }
    layerPointToLatLng(pt) { return layerPointToLatLng(this, pt); }
    invalidateSize() { return invalidateSize(this); }

    getContainer() { return this._container; }
  }

  // ==================== EXPORT UNIFIED BRIDGE AS window.L & window.MapLibreBridge ====================
  const Bridge = {
    Point,
    Bounds,
    LatLng,
    LatLngBounds,
    point: toPoint,
    latLng: toLatLng,
    latLngBounds: (a, b) => new LatLngBounds(a, b),
    divIcon: (opts) => ({ _isDivIcon: true, options: Object.assign({}, opts) }),
    map: (id, opts) => new MapLibreAdapter(id, opts),
    baseLayer: (baseId, opts) => new BaseLayerHandle(baseId, opts),
    tileLayer: (url, opts) => {
      const u = String(url || '');
      let id = (opts && opts.id) || '';
      if (!id) {
        if (u.includes('waymarkedtrails')) id = 'trails';
        else if (u.includes('arcgisonline') || u.includes('World_Imagery')) id = 'sat';
        else if (u.includes('opentopomap')) id = 'topo';
        else id = 'street';
      }
      return new BaseLayerHandle(id, opts);
    },
    polyline: (pts, opts) => new GeoOverlay('polyline', (pts || []).map(p => toLatLng(p)), opts),
    polygon: (pts, opts) => new GeoOverlay('polygon', (pts || []).map(p => toLatLng(p)), opts),
    circle: (ll, opts) => new GeoOverlay('circle', toLatLng(ll), opts),
    circleMarker: (ll, opts) => new GeoOverlay('circleMarker', toLatLng(ll), opts),
    marker: (ll, opts) => new DomMarker(ll, opts),
    tooltip: (opts) => new DomMarker([0, 0], Object.assign({ _isTooltip: true, interactive: false }, opts)),
    layerGroup: (layers) => new LayerGroup(layers),
    DomUtil: {
      create(tag, cls, parent) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (parent) parent.appendChild(el);
        return el;
      }
    },
    DomEvent: {
      stopPropagation(e) { if (e && e.stopPropagation) e.stopPropagation(); },
      preventDefault(e) { if (e && e.preventDefault) e.preventDefault(); },
      disableClickPropagation() {}
    },
    SVG: { prototype: { options: { padding: 0.1 } } },
    TileLayer: {
      extend() {
        return function (url, opts) { return Bridge.tileLayer(url, opts); };
      }
    },
    GridLayer: {
      extend() {
        return function (opts) { return new BaseLayerHandle((opts && opts.id) || 'vec', opts); };
      }
    },
    ensureProtocols: ensureMapLibreProtocols,
    getDemSource,
    cachedDemGetTile
  };

  if (ml) {
    global.L = Bridge;
    global.MapLibreBridge = Bridge;
  }

  export const MapLibreBridge = Bridge;
  export default Bridge;
