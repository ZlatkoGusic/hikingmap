// ViaPeak — MapLibre GL JS Map Adapter Wrapper (Level 2: orchestrates Level 0/1 bridge modules)
import {
  ensureMapLibreProtocols,
  getDemSource,
  getReliefProtocol
} from './protocols.js';
import {
  scheduleDetailSync,
  syncAlpTopoDetail,
  scheduleSegDistSync,
  syncSegDistances
} from './detail-sync.js';
import {
  syncBodyClass,
  applyHikingTrailsHighlight,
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
} from './map-layers.js';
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
} from './camera-base.js';
import {
  setCarNavCamera,
  jumpCarNavFrame
} from './camera-carnav.js';
import {
  bindMapEvents,
  on as onEvent,
  off as offEvent,
  fire as fireEvent
} from './map-events.js';

export class MapLibreAdapter {
  constructor(containerId, opts = {}) {
    const ml = globalThis.maplibregl;
    const hm = globalThis.HikeMath;
    ensureMapLibreProtocols();
    this._reliefProtocol = getReliefProtocol();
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
    this._hikingTrailsHighlight = !!opts.hikingTrailsHighlight;
    this._themeId = (opts.themeId === 'night' || (!opts.themeId && typeof document !== 'undefined' && document.body && document.body.dataset && document.body.dataset.theme === 'night'))
      ? 'night'
      : 'day';
    this._restoreTerrainOnStyleLoad = false;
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
    this._vecWatchdog = hm.createVectorTileRecoveryWatchdog({ cooldownMs: 2500, maxAttemptsPerView: 2 });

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
            10: [200, 200],
            11: [100, 100],
            12: [20, 100],
            13: [20, 100],
            14: [10, 50]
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

    this._contourUrl = contourUrl;
    this._demUrl = demUrl;
    const styleSpec = this._buildStyleSpec(this._themeId);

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
    bindMapEvents(this);
  }

  _buildStyleSpec(themeId) {
    const hm = globalThis.HikeMath;
    const th = themeId === 'night' ? 'night' : 'day';
    return hm.buildAlpTopoMapLibreStyle({
      themeId: th,
      vecTilesUrl: 'alptopo-vec://{z}/{x}/{y}',
      demTilesUrl: this._demUrl,
      terrainDemTilesUrl: this._demUrl,
      contourTilesUrl: this._contourUrl,
      glyphsUrl: 'alptopo-glyph://{fontstack}/{range}.pbf',
      activeBase: this._activeBase,
      trailsOn: this._trailsVisible,
      hikingTrailsHighlight: this._hikingTrailsHighlight
    });
  }

  getTheme() { return this._themeId || 'day'; }

  setTheme(themeId) {
    const nextTheme = themeId === 'night' ? 'night' : 'day';
    if (this._themeId === nextTheme) return this;
    this._themeId = nextTheme;
    if (!this._ml) return this;
    let curTerrain = null;
    try { curTerrain = (this._ml.getTerrain && this._ml.getTerrain()) || null; } catch (err) {}
    const wantTerrain = Boolean(curTerrain || this._terrain3dActive);
    this._restoreTerrainOnStyleLoad = wantTerrain;
    try {
      const nextStyle = this._buildStyleSpec(nextTheme);
      if (wantTerrain) {
        nextStyle.terrain = curTerrain || { source: 'terrain-dem', exaggeration: 1.3 };
      }
      this._ml.setStyle(nextStyle, { diff: true });
      if (this._styleReady) {
        this._applyLayerVisibilities();
        if (wantTerrain && !this._ml.getTerrain() && this._ml.getSource('terrain-dem')) {
          this._ml.setTerrain(curTerrain || { source: 'terrain-dem', exaggeration: 1.3 });
        }
        if (typeof globalThis.gTerrain3dRedrawTheme === 'function') {
          try { globalThis.gTerrain3dRedrawTheme(); } catch (err) {}
        }
        if (typeof this._ml.triggerRepaint === 'function') this._ml.triggerRepaint();
      }
    } catch (err) {}
    return this;
  }

  _syncBodyClass() { return syncBodyClass(this); }
  _applyLayerVisibilities() { return applyLayerVisibilities(this); }
  isHikingTrailsHighlighted() { return !!this._hikingTrailsHighlight; }
  setHikingTrailsHighlight(on) {
    this._hikingTrailsHighlight = !!on;
    applyHikingTrailsHighlight(this);
    return this._hikingTrailsHighlight;
  }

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

  on(ev, fn) { return onEvent(this, ev, fn); }
  off(ev, fn) { return offEvent(this, ev, fn); }
  _fire(ev, payload) { return fireEvent(this, ev, payload); }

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
