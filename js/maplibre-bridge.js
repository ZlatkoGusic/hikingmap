// ViaPeak — WebGL/GPU MapLibre GL JS Engine, Cache-First Protocols & App Map Bridge
import {
  Point,
  toPoint,
  Bounds,
  LatLng,
  toLatLng,
  parseSafeLatLng,
  sanitizePadding,
  LatLngBounds,
  mercatorProject256,
  mercatorUnproject256,
  circleToPolygonRing
} from './bridge/geometry.js';
import {
  cachedDemGetTile,
  loadDetailTileFeatures,
  ensureMapLibreProtocols,
  getDemSource
} from './bridge/protocols.js';
import {
  makeCanvasIcon,
  registerAlpTopoSprites
} from './bridge/sprites.js';

const global = globalThis;
const ml = global.maplibregl;
if (!ml) {
  console.error('[MapLibreBridge] window.maplibregl is not loaded');
}

  // ==================== LAYER & OVERLAY CLASSES ====================
  let _nextOvId = 1;

  class BaseLayerHandle {
    constructor(baseId, opts = {}) {
      this._isBaseLayer = true;
      this._baseId = baseId;
      this.options = Object.assign({}, opts);
      this._map = null;
    }
    addTo(map) { map.addLayer(this); return this; }
    remove() { if (this._map) this._map.removeLayer(this); return this; }
    bringToFront() { return this; }
    redraw() {
      if (this._map && this._map._ml && this._baseId === 'alptopo') {
        try { this._map._ml.triggerRepaint(); } catch (e) {}
      }
      return this;
    }
  }

  class GeoOverlay {
    constructor(kind, geom, opts = {}) {
      this._isGeoOverlay = true;
      this._ovId = _nextOvId++;
      this._kind = kind; // 'polyline' | 'polygon' | 'circle' | 'circleMarker'
      this._geom = geom;
      this.options = Object.assign({}, opts);
      this._handlers = {};
      this._map = null;
      this._group = null;
    }
    on(ev, fn) {
      if (!this._handlers[ev]) this._handlers[ev] = [];
      this._handlers[ev].push(fn);
      return this;
    }
    off(ev, fn) {
      if (!this._handlers[ev]) return this;
      if (!fn) delete this._handlers[ev];
      else this._handlers[ev] = this._handlers[ev].filter(f => f !== fn);
      return this;
    }
    _fire(ev, payload) {
      const list = this._handlers[ev];
      if (!list) return;
      for (let i = 0; i < list.length; i++) list[i].call(this, payload);
    }
    bindPopup(html) {
      this._popupHtml = html;
      return this;
    }
    bindTooltip(html, opts = {}) {
      this._tooltipHtml = html;
      this._tooltipOpts = opts || {};
      if (this._tooltipMarker) { this._tooltipMarker.remove(); this._tooltipMarker = null; }
      if (opts && opts.permanent && this._map && this._geom && !Array.isArray(this._geom)) {
        this._attachTooltip(this._map);
      }
      return this;
    }
    _attachTooltip(map) {
      if (!this._tooltipHtml || !this._tooltipOpts || !this._tooltipOpts.permanent) return;
      if (this._tooltipMarker) this._tooltipMarker.remove();
      const rawLl = Array.isArray(this._geom) ? this._geom[0] : this._geom;
      const ll = parseSafeLatLng(rawLl);
      if (!ll) return;
      const el = document.createElement('div');
      el.className = 'ml-bridge-tooltip ' + (this._tooltipOpts.className || '');
      el.style.pointerEvents = 'none';
      el.innerHTML = this._tooltipHtml;
      const off = Array.isArray(this._tooltipOpts.offset) ? this._tooltipOpts.offset : [0, -12];
      this._tooltipMarker = new ml.Marker({ element: el, anchor: 'center', offset: off })
        .setLngLat([ll.lng, ll.lat]).addTo(map._ml);
    }
    _detachTooltip() {
      if (this._tooltipMarker) { this._tooltipMarker.remove(); this._tooltipMarker = null; }
    }
    addTo(target) {
      if (target && typeof target.addLayer === 'function') target.addLayer(this);
      return this;
    }
    remove() {
      if (this._group) this._group.removeLayer(this);
      else if (this._map) this._map.removeLayer(this);
      return this;
    }
    setStyle(st) {
      Object.assign(this.options, st || {});
      this._dirty();
      return this;
    }
    bringToFront() {
      this._zOrder = Date.now();
      this._dirty();
      return this;
    }
    bringToBack() {
      this._zOrder = -1;
      this._dirty();
      return this;
    }
    setLatLng(ll) {
      this._geom = toLatLng(ll);
      this._dirty();
      return this;
    }
    getLatLng() {
      return this._geom instanceof LatLng ? this._geom.clone() : toLatLng(this._geom);
    }
    setRadius(r) {
      this.options.radius = Number(r) || 0;
      this._dirty();
      return this;
    }
    setLatLngs(pts) {
      this._geom = (pts || []).map(p => toLatLng(p));
      this._dirty();
      return this;
    }
    addLatLng(ll) {
      if (!Array.isArray(this._geom)) this._geom = [];
      this._geom.push(toLatLng(ll));
      this._dirty();
      return this;
    }
    getLatLngs() {
      return Array.isArray(this._geom) ? this._geom.slice() : [];
    }
    getBounds() {
      const b = new LatLngBounds();
      if (Array.isArray(this._geom)) {
        for (let i = 0; i < this._geom.length; i++) b.extend(this._geom[i]);
      } else if (this._geom && this._kind === 'circle' && this.options.radius > 0) {
        const dLat = this.options.radius / 111320;
        const cosL = Math.max(0.01, Math.cos(this._geom.lat * Math.PI / 180));
        const dLng = this.options.radius / (111320 * cosL);
        b.extend(new LatLng(this._geom.lat - dLat, this._geom.lng - dLng));
        b.extend(new LatLng(this._geom.lat + dLat, this._geom.lng + dLng));
      } else if (this._geom) {
        b.extend(this._geom);
      }
      return b;
    }
    _dirty() {
      const m = this._map || (this._group && this._group._map);
      if (m) m._scheduleOverlaySync();
    }
    toFeature() {
      const o = this.options;
      const fillOp = o.fill === false
        ? 0
        : (o.fillOpacity != null ? Number(o.fillOpacity) : (this._kind === 'circleMarker' ? 1 : 0.2));
      const props = {
        ovId: this._ovId,
        color: o.color || '#3388ff',
        fillColor: o.fillColor || o.color || '#3388ff',
        weight: o.weight != null ? Number(o.weight) : 3,
        opacity: o.opacity != null ? Number(o.opacity) : 0.95,
        fillOpacity: Number.isFinite(fillOp) ? fillOp : 0,
        radius: o.radius != null ? Number(o.radius) : 6,
        dashed: !!(o.dashArray && String(o.dashArray).trim())
      };
      const isValidPt = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
      if (this._kind === 'polyline') {
        const coords = (this._geom || []).filter(isValidPt).map(p => [p.lng, p.lat]);
        if (coords.length < 2) return null;
        return { type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: coords } };
      }
      if (this._kind === 'polygon') {
        const coords = (this._geom || []).filter(isValidPt).map(p => [p.lng, p.lat]);
        if (coords.length < 3) return null;
        const ring = coords.slice();
        if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push(ring[0]);
        return { type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [ring] } };
      }
      if (this._kind === 'circle') {
        if (!isValidPt(this._geom)) return null;
        const ring = circleToPolygonRing(this._geom, o.radius || 0);
        return { type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [ring] } };
      }
      if (this._kind === 'circleMarker') {
        if (!isValidPt(this._geom)) return null;
        return { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [this._geom.lng, this._geom.lat] } };
      }
      return null;
    }
  }

  class DomMarker {
    constructor(latlng, opts = {}) {
      this._isDomMarker = true;
      this._latlng = toLatLng(latlng);
      this.options = Object.assign({}, opts);
      this._handlers = {};
      this._map = null;
      this._group = null;
      this._mlMarker = null;
      this._pitchAlignment = opts.pitchAlignment || 'viewport';
      this._rotationAlignment = opts.rotationAlignment || 'viewport';
      this._rotation = Number.isFinite(Number(opts.rotation)) ? Number(opts.rotation) : 0;
      this._el = this._buildElement();
    }
    _isUserLocationMarker() {
      return !!(this.options && (this.options.isUserLocation || Number(this.options.zIndexOffset) >= 900));
    }
    _resolveZIndex() {
      if (global.HikeMath && typeof global.HikeMath.calcBridgeMarkerZIndex === 'function') {
        return global.HikeMath.calcBridgeMarkerZIndex({
          zIndexOffset: this.options.zIndexOffset,
          isUserLocation: !!this.options.isUserLocation,
          isTooltip: !!this.options._isTooltip
        });
      }
      if (this.options._isTooltip) return 30;
      if (this._isUserLocationMarker()) return 10;
      return Number(this.options.zIndexOffset) > 0 ? 8 : 5;
    }
    _buildElement() {
      const wrap = document.createElement('div');
      wrap.className = this._isUserLocationMarker() ? 'ml-bridge-marker user-loc-marker' : 'ml-bridge-marker';
      wrap.style.pointerEvents = this.options.interactive === false ? 'none' : 'auto';
      wrap.style.zIndex = String(this._resolveZIndex());
      this._applyIconToEl(wrap, this.options.icon);
      wrap.addEventListener('click', (e) => {
        if (this._handlers.click && this._handlers.click.length) {
          e.stopPropagation();
          const payload = { latlng: this._latlng.clone(), originalEvent: e, target: this };
          for (let i = 0; i < this._handlers.click.length; i++) {
            this._handlers.click[i].call(this, payload);
          }
        }
      });
      return wrap;
    }
    _applyIconToEl(wrap, icon) {
      wrap.innerHTML = '';
      if (icon && icon._isDivIcon) {
        const o = icon.options || {};
        if (o.className) {
          for (const cls of String(o.className).split(/\s+/).filter(Boolean)) wrap.classList.add(cls);
        }
        if (Array.isArray(o.iconSize)) {
          const w = Number(o.iconSize[0]) || 0;
          const h = Number(o.iconSize[1]) || 0;
          wrap.style.width = w + 'px';
          wrap.style.height = h + 'px';
          if (w > 0 && h > 0) {
            wrap.style.minWidth = w + 'px';
            wrap.style.minHeight = h + 'px';
            wrap.style.flexShrink = '0';
            if (w === h) wrap.style.aspectRatio = '1 / 1';
          }
        }
        wrap.innerHTML = o.html || '';
      } else if (this.options._isTooltip) {
        wrap.className = 'ml-bridge-tooltip ' + (this.options.className || '');
        wrap.style.pointerEvents = 'none';
        wrap.style.zIndex = '30';
        wrap.innerHTML = this._content || '';
      } else {
        wrap.style.width = '18px';
        wrap.style.height = '18px';
        wrap.style.minWidth = '18px';
        wrap.style.minHeight = '18px';
        wrap.style.aspectRatio = '1 / 1';
        wrap.innerHTML = '<div style="width:14px;height:14px;border-radius:50%;background:#ea580c;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);box-sizing:border-box;aspect-ratio:1/1"></div>';
      }
    }
    _computeOffset() {
      const icon = this.options.icon;
      if (icon && icon._isDivIcon && icon.options && Array.isArray(icon.options.iconSize) && Array.isArray(icon.options.iconAnchor)) {
        const w = icon.options.iconSize[0], h = icon.options.iconSize[1];
        const ax = icon.options.iconAnchor[0], ay = icon.options.iconAnchor[1];
        return [w / 2 - ax, h / 2 - ay];
      }
      return [0, 0];
    }
    _attachToMap(map) {
      this._map = map;
      if (this._mlMarker) this._mlMarker.remove();
      const safeLl = parseSafeLatLng(this._latlng);
      if (!safeLl) return;
      this._latlng = safeLl;
      this._mlMarker = new ml.Marker({
        element: this._el,
        anchor: 'center',
        offset: this._computeOffset(),
        pitchAlignment: this._pitchAlignment || 'viewport',
        rotationAlignment: this._rotationAlignment || 'viewport',
        rotation: Number.isFinite(this._rotation) ? this._rotation : 0,
        opacity: '1',
        opacityWhenCovered: '1'
      }).setLngLat([safeLl.lng, safeLl.lat]).addTo(map._ml);
      this._syncTooltip();
    }
    _detachFromMap() {
      if (this._mlMarker) { this._mlMarker.remove(); this._mlMarker = null; }
      if (this._tooltipMarker) { this._tooltipMarker.remove(); this._tooltipMarker = null; }
      this._map = null;
    }
    _syncTooltip() {
      if (this._tooltipMarker) { this._tooltipMarker.remove(); this._tooltipMarker = null; }
      if (!this._map || !this._tooltipHtml || !this._tooltipOpts || !this._tooltipOpts.permanent) return;
      const safeLl = parseSafeLatLng(this._latlng);
      if (!safeLl) return;
      const el = document.createElement('div');
      el.className = 'ml-bridge-tooltip ' + (this._tooltipOpts.className || '');
      el.style.pointerEvents = 'none';
      el.style.zIndex = '30';
      el.innerHTML = this._tooltipHtml;
      const off = Array.isArray(this._tooltipOpts.offset) ? this._tooltipOpts.offset : [0, -16];
      this._tooltipMarker = new ml.Marker({
        element: el,
        anchor: 'center',
        offset: off,
        pitchAlignment: 'viewport',
        rotationAlignment: 'viewport',
        opacity: '1',
        opacityWhenCovered: '1'
      }).setLngLat([safeLl.lng, safeLl.lat]).addTo(this._map._ml);
    }
    addTo(target) {
      if (target && typeof target.addLayer === 'function') target.addLayer(this);
      return this;
    }
    remove() {
      if (this._group) this._group.removeLayer(this);
      else if (this._map) this._map.removeLayer(this);
      return this;
    }
    setLatLng(ll) {
      const safeLl = parseSafeLatLng(ll);
      if (!safeLl) return this;
      this._latlng = safeLl;
      if (this._mlMarker) {
        this._mlMarker.setLngLat([safeLl.lng, safeLl.lat]);
        if (this._tooltipMarker) this._tooltipMarker.setLngLat([safeLl.lng, safeLl.lat]);
      } else if (this._map && !this._mlMarker) {
        this._attachToMap(this._map);
      }
      return this;
    }
    getLatLng() { return this._latlng.clone(); }
    setAlignment(opts = {}) {
      const o = opts || {};
      if (o.pitchAlignment === 'map' || o.pitchAlignment === 'viewport' || o.pitchAlignment === 'auto') {
        this._pitchAlignment = o.pitchAlignment;
        if (this._mlMarker && typeof this._mlMarker.setPitchAlignment === 'function') {
          this._mlMarker.setPitchAlignment(this._pitchAlignment);
        }
      }
      if (o.rotationAlignment === 'map' || o.rotationAlignment === 'viewport' || o.rotationAlignment === 'auto') {
        this._rotationAlignment = o.rotationAlignment;
        if (this._mlMarker && typeof this._mlMarker.setRotationAlignment === 'function') {
          this._mlMarker.setRotationAlignment(this._rotationAlignment);
        }
      }
      if (o.rotation != null && Number.isFinite(Number(o.rotation))) {
        this.setRotation(Number(o.rotation));
      }
      return this;
    }
    setRotation(deg) {
      const n = Number.isFinite(Number(deg)) ? (((Number(deg) % 360) + 360) % 360) : 0;
      this._rotation = n;
      if (this._mlMarker && typeof this._mlMarker.setRotation === 'function') {
        this._mlMarker.setRotation(n);
      }
      return this;
    }
    getAlignment() {
      return {
        pitchAlignment: this._mlMarker && typeof this._mlMarker.getPitchAlignment === 'function'
          ? this._mlMarker.getPitchAlignment()
          : this._pitchAlignment,
        rotationAlignment: this._mlMarker && typeof this._mlMarker.getRotationAlignment === 'function'
          ? this._mlMarker.getRotationAlignment()
          : this._rotationAlignment,
        rotation: this._mlMarker && typeof this._mlMarker.getRotation === 'function'
          ? this._mlMarker.getRotation()
          : this._rotation
      };
    }
    setIcon(icon) {
      this.options.icon = icon;
      this._el.className = this._isUserLocationMarker() ? 'ml-bridge-marker user-loc-marker' : 'ml-bridge-marker';
      this._el.style.zIndex = String(this._resolveZIndex());
      this._applyIconToEl(this._el, icon);
      if (this._mlMarker) this._mlMarker.setOffset(this._computeOffset());
      return this;
    }
    setContent(html) {
      this._content = html;
      this._el.innerHTML = html || '';
      return this;
    }
    setZIndexOffset(z) {
      this.options.zIndexOffset = z;
      this._el.style.zIndex = String(100 + Number(z || 0));
      return this;
    }
    getElement() { return this._el; }
    get _icon() { return this._el; }
    on(ev, fn) {
      if (!this._handlers[ev]) this._handlers[ev] = [];
      this._handlers[ev].push(fn);
      return this;
    }
    off(ev, fn) {
      if (!this._handlers[ev]) return this;
      if (!fn) delete this._handlers[ev];
      else this._handlers[ev] = this._handlers[ev].filter(f => f !== fn);
      return this;
    }
    bindPopup(html) {
      this._popupHtml = html;
      return this;
    }
    bindTooltip(html, opts = {}) {
      this._tooltipHtml = html;
      this._tooltipOpts = opts || {};
      this._syncTooltip();
      return this;
    }
  }

  class LayerGroup {
    constructor(layers) {
      this._isLayerGroup = true;
      this._layers = new Set();
      this._map = null;
      if (Array.isArray(layers)) {
        for (let i = 0; i < layers.length; i++) this.addLayer(layers[i]);
      }
    }
    addLayer(layer) {
      if (!layer || this._layers.has(layer)) return this;
      this._layers.add(layer);
      layer._group = this;
      if (this._map) this._map._mountChildLayer(layer);
      return this;
    }
    removeLayer(layer) {
      if (!layer || !this._layers.has(layer)) return this;
      this._layers.delete(layer);
      layer._group = null;
      if (this._map) this._map._unmountChildLayer(layer);
      return this;
    }
    clearLayers() {
      const items = Array.from(this._layers);
      for (let i = 0; i < items.length; i++) this.removeLayer(items[i]);
      return this;
    }
    getLayers() { return Array.from(this._layers); }
    hasLayer(l) { return this._layers.has(l); }
    eachLayer(fn, ctx) {
      for (const l of this._layers) fn.call(ctx || this, l);
      return this;
    }
    addTo(map) { map.addLayer(this); return this; }
    remove() { if (this._map) this._map.removeLayer(this); return this; }
  }

  // ==================== MAPLIBRE MAP WRAPPER ====================
  const LAYER_GROUPS = {
    topo: ['base-topo-layer'],
    street: ['base-street-layer'],
    sat: ['base-sat-layer'],
    vec: [
      'vec-bg', 'vec-landcover-wood', 'vec-landcover-grass', 'vec-landuse-res',
      'vec-water', 'vec-waterway', 'vec-roads-minor', 'vec-roads-major', 'vec-places'
    ],
    alptopo: [
      'at-bg', 'at-landcover-grass', 'at-landcover-farmland', 'at-landcover-rock',
      'at-landcover-ice', 'at-forest', 'at-landcover-wetland', 'at-landuse-residential',
      'at-park-fill', 'at-park-outline', 'at-hillshade', 'at-contour-minor',
      'at-contour-index', 'at-landuse-water-basin',
      'at-water-intermittent-fill', 'at-water-intermittent-outline',
      'at-water-fill', 'at-water-outline', 'at-waterway-stream',
      'at-waterway-river', 'at-buildings', 'at-boundary-country',
      'at-trail-detail-casing', 'at-trail-casing', 'at-trail-detail-highlight', 'at-trail-highlight',
      'at-trail-detail-center-low', 'at-trail-detail-dash', 'at-trail-dash',
      'at-track-detail-casing', 'at-track-casing', 'at-track-detail-fill', 'at-track-fill',
      'at-road-minor-detail-casing', 'at-road-minor-casing',
      'at-road-minor-detail-fill', 'at-road-minor-fill',
      'at-road-tertiary-detail-casing', 'at-road-tertiary-casing',
      'at-road-tertiary-detail-fill', 'at-road-tertiary-fill',
      'at-road-secondary-casing', 'at-road-secondary-fill',
      'at-road-primary-casing', 'at-road-primary-fill', 'at-rail-casing', 'at-rail-dash',
      'at-contour-labels', 'at-road-seg-dist', 'at-waterway-river-label', 'at-waterway-stream-label',
      'at-water-label', 'at-place-locality',
      'at-poi-detail-minor', 'at-poi-minor', 'at-poi-detail-major', 'at-poi-major',
      'at-place-hamlet', 'at-peak-tier3', 'at-peak-tier2', 'at-peak-tier1',
      'at-place-village', 'at-place-town-all', 'at-place-town-major', 'at-place-city',
      'at-place-country'
    ],
    trails: ['overlay-trails-layer']
  };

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

    _syncBodyClass() {
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('alptopo-on', this._activeBase === 'alptopo');
      }
    }

    _applyLayerVisibilities() {
      if (!this._styleReady || !this._ml) return;
      const bases = ['topo', 'street', 'sat', 'vec', 'alptopo'];
      for (let i = 0; i < bases.length; i++) {
        const b = bases[i];
        const v = b === this._activeBase ? 'visible' : 'none';
        const ids = LAYER_GROUPS[b];
        for (let j = 0; j < ids.length; j++) {
          try {
            if (this._ml.getLayer(ids[j])) {
              this._ml.setLayoutProperty(ids[j], 'visibility', v);
            }
          } catch (err) {}
        }
      }
      try {
        if (this._ml.getLayer('overlay-trails-layer')) {
          this._ml.setLayoutProperty('overlay-trails-layer', 'visibility', this._trailsVisible ? 'visible' : 'none');
        }
      } catch (err) {}
      try {
        if (this._ml.getLayer('app-bg')) {
          const bg = this._activeBase === 'alptopo' ? '#f3efdc' : (this._activeBase === 'vec' ? '#eef1e9' : '#e2e6ea');
          this._ml.setPaintProperty('app-bg', 'background-color', bg);
        }
      } catch (err) {}
      try {
        if (typeof this._ml.triggerRepaint === 'function') this._ml.triggerRepaint();
      } catch (err) {}
      this._scheduleDetailSync();
      this._scheduleSegDistSync();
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

    _scheduleDetailSync() {
      if (!this._styleReady || !this._ml) return;
      if (this._detailTimer) clearTimeout(this._detailTimer);
      this._detailTimer = setTimeout(() => {
        this._detailTimer = 0;
        if (this.isTerrainTransitioning() || (this._ml.isZooming && this._ml.isZooming())) return;
        this._syncAlpTopoDetail();
      }, 180);
    }

    async _syncAlpTopoDetail() {
      if (!this._styleReady || !this._ml || (this._ml.isZooming && this._ml.isZooming())) return;
      const trailSrc = this._ml.getSource('alptopo-detail-trails');
      const roadSrc = this._ml.getSource('alptopo-detail-roads');
      const poiSrc = this._ml.getSource('alptopo-detail-pois');
      if (!trailSrc || !poiSrc) return;

      const zMl = this._ml.getZoom();
      if (!Number.isFinite(zMl) || this._activeBase !== 'alptopo' || zMl < 10 || zMl >= 14) {
        if (this._detailAbort) { try { this._detailAbort.abort(); } catch (e) {} this._detailAbort = null; }
        if (this._detailActiveKey) {
          this._detailActiveKey = '';
          const emptyFc = { type: 'FeatureCollection', features: [] };
          try {
            trailSrc.setData(emptyFc);
            if (roadSrc) roadSrc.setData(emptyFc);
            poiSrc.setData(emptyFc);
          } catch (err) {}
        }
        return;
      }

      const b = this._ml.getBounds();
      const center = this._ml.getCenter();
      if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) return;
      const pitch = typeof this._ml.getPitch === 'function' ? this._ml.getPitch() : 0;
      const sLat = Math.max(-85, Math.min(85, b.getSouth()));
      const nLat = Math.max(-85, Math.min(85, b.getNorth()));
      const wLng = Math.max(-180, Math.min(180, b.getWest()));
      const eLng = Math.max(-180, Math.min(180, b.getEast()));
      if (!Number.isFinite(sLat) || !Number.isFinite(nLat) || !Number.isFinite(wLng) || !Number.isFinite(eLng)) return;

      const rangeForZ = (tz) => {
        const n = Math.pow(2, tz);
        const lngToX = (lg) => Math.max(0, Math.min(n - 1, Math.floor(((lg + 180) / 360) * n)));
        const latToY = (lt) => {
          const r = lt * Math.PI / 180;
          return Math.max(0, Math.min(n - 1, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)));
        };
        const cx = lngToX(center.lng);
        const cy = latToY(center.lat);
        // In 3D (pitch > 10°), getBounds() stretches far toward the horizon and shifts on every bearing change.
        // Anchor the tile window strictly around camera center (cx, cy) so 3D rotation never rebuilds or drops foreground trails!
        if (pitch > 10) {
          const half = tz === 14 ? 3 : 3;
          const x0 = Math.max(0, cx - half), x1 = Math.min(n - 1, cx + half);
          const y0 = Math.max(0, cy - half), y1 = Math.min(n - 1, cy + half);
          return { z: tz, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1), cx, cy };
        }
        const x0 = lngToX(wLng), x1 = lngToX(eLng);
        const y0 = latToY(nLat), y1 = latToY(sLat);
        return { z: tz, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1), cx, cy };
      };

      // Use full Z14 tiles whenever zoom >= 11.75 (1 km / 500 m scales) or viewport <= 36 Z14 tiles;
      // use lightweight Z13 tiles at Z10..11.75 so wide views and 3D horizons stay instantaneous on mobile.
      let rng = rangeForZ(14);
      if (zMl < 11.75 && (rng.count > 36 || pitch > 10)) {
        rng = rangeForZ(13);
      }
      if (rng.count > 64) {
        const n = Math.pow(2, rng.z);
        const x0 = Math.max(0, rng.cx - 3), x1 = Math.min(n - 1, rng.cx + 3);
        const y0 = Math.max(0, rng.cy - 3), y1 = Math.min(n - 1, rng.cy + 3);
        rng = { z: rng.z, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1), cx: rng.cx, cy: rng.cy };
      }

      const wantRoads = zMl >= 10;
      const wantPois = zMl >= 11.75 && rng.z === 14;
      const viewKey = rng.z + ':' + rng.x0 + ',' + rng.y0 + ',' + rng.x1 + ',' + rng.y1 + ':' + (wantPois ? 'p' : '') + (wantRoads ? 'r' : 't');
      if (viewKey === this._detailActiveKey) return;

      if (this._detailAbort) { try { this._detailAbort.abort(); } catch (e) {} }
      const ac = new AbortController();
      this._detailAbort = ac;
      const seq = ++this._detailSeq;

      const coords = [];
      for (let x = rng.x0; x <= rng.x1; x++) {
        for (let y = rng.y0; y <= rng.y1; y++) {
          coords.push([x, y]);
        }
      }

      const trails = [];
      const roads = [];
      const pois = [];
      let cursor = 0;
      const workers = [];
      const concurrency = Math.min(3, coords.length);
      for (let w = 0; w < concurrency; w++) {
        workers.push((async () => {
          while (cursor < coords.length) {
            if (seq !== this._detailSeq) return;
            const [tx, ty] = coords[cursor++];
            const res = await loadDetailTileFeatures(rng.z, tx, ty, ac);
            if (seq !== this._detailSeq) return;
            for (let i = 0; i < res.trails.length; i++) trails.push(res.trails[i]);
            if (wantRoads && res.roads) {
              for (let i = 0; i < res.roads.length; i++) roads.push(res.roads[i]);
            }
            if (wantPois) {
              for (let i = 0; i < res.pois.length; i++) pois.push(res.pois[i]);
            }
          }
        })());
      }
      await Promise.all(workers);
      if (seq !== this._detailSeq || this.isTerrainTransitioning()) return;
      this._detailActiveKey = viewKey;
      trailSrc.setData({ type: 'FeatureCollection', features: trails });
      if (roadSrc) roadSrc.setData({ type: 'FeatureCollection', features: roads });
      poiSrc.setData({ type: 'FeatureCollection', features: pois });
    }

    _scheduleSegDistSync() {
      if (!this._styleReady || !this._ml) return;
      if (this._distTimer) clearTimeout(this._distTimer);
      this._distTimer = setTimeout(() => {
        this._distTimer = 0;
        if (this.isTerrainTransitioning() || (this._ml.isZooming && this._ml.isZooming())) return;
        this._syncSegDistances();
      }, 280);
    }

    async _syncSegDistances() {
      if (!this._styleReady || !this._ml || (this._ml.isZooming && this._ml.isZooming())) return;
      const distSrc = this._ml.getSource('alptopo-seg-distances');
      if (!distSrc) return;

      const zMl = this._ml.getZoom();
      if (
        !Number.isFinite(zMl) ||
        this._activeBase !== 'alptopo' ||
        zMl < 13 ||
        !global.HikeMath ||
        typeof global.HikeMath.buildRoadSegmentDistanceLabels !== 'function'
      ) {
        if (this._distAbort) { try { this._distAbort.abort(); } catch (e) {} this._distAbort = null; }
        if (this._distActiveKey) {
          this._distActiveKey = '';
          try { distSrc.setData({ type: 'FeatureCollection', features: [] }); } catch (err) {}
        }
        return;
      }

      const center = this._ml.getCenter();
      if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) return;
      const b = this._ml.getBounds();
      const pitch = typeof this._ml.getPitch === 'function' ? this._ml.getPitch() : 0;
      const tz = 14;
      const n = Math.pow(2, tz);
      const lngToX = (lg) => Math.max(0, Math.min(n - 1, Math.floor(((lg + 180) / 360) * n)));
      const latToY = (lt) => {
        const r = Math.max(-85, Math.min(85, lt)) * Math.PI / 180;
        return Math.max(0, Math.min(n - 1, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)));
      };

      const cx = lngToX(center.lng);
      const cy = latToY(center.lat);
      let x0, x1, y0, y1;
      if (pitch > 10) {
        // Stable 5x5 Z14 tile window around camera center in 3D so rotating never recomputes
        x0 = Math.max(0, cx - 2); x1 = Math.min(n - 1, cx + 2);
        y0 = Math.max(0, cy - 2); y1 = Math.min(n - 1, cy + 2);
      } else {
        x0 = lngToX(Math.max(-180, Math.min(180, b.getWest())));
        x1 = lngToX(Math.max(-180, Math.min(180, b.getEast())));
        y0 = latToY(Math.max(-85, Math.min(85, b.getNorth())));
        y1 = latToY(Math.max(-85, Math.min(85, b.getSouth())));
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 25) {
          x0 = Math.max(0, cx - 2); x1 = Math.min(n - 1, cx + 2);
          y0 = Math.max(0, cy - 2); y1 = Math.min(n - 1, cy + 2);
        }
      }

      const zBucket = zMl < 13.75 ? '13' : '14';
      const distKey = zBucket + ':' + x0 + ',' + y0 + ',' + x1 + ',' + y1;
      if (distKey === this._distActiveKey) return;

      if (this._distAbort) { try { this._distAbort.abort(); } catch (e) {} }
      const ac = new AbortController();
      this._distAbort = ac;
      const seq = ++this._distSeq;

      const coords = [];
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          coords.push([x, y]);
        }
      }

      const allLines = [];
      let cursor = 0;
      const workers = [];
      const concurrency = Math.min(3, coords.length);
      for (let w = 0; w < concurrency; w++) {
        workers.push((async () => {
          while (cursor < coords.length) {
            if (seq !== this._distSeq) return;
            const [tx, ty] = coords[cursor++];
            const res = await loadDetailTileFeatures(tz, tx, ty, ac);
            if (seq !== this._distSeq) return;
            if (res.trails) {
              for (let i = 0; i < res.trails.length; i++) allLines.push(res.trails[i]);
            }
            if (res.roads) {
              for (let i = 0; i < res.roads.length; i++) allLines.push(res.roads[i]);
            }
          }
        })());
      }
      await Promise.all(workers);
      if (seq !== this._distSeq || this.isTerrainTransitioning()) return;

      // Tile bounds matching the loaded tile window so labels stay valid across 3D rotations
      const tileToLng = (tx) => (tx / n) * 360 - 180;
      const tileToLat = (ty) => Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * (180 / Math.PI);
      const tileBounds = {
        west: tileToLng(x0),
        east: tileToLng(x1 + 1),
        north: tileToLat(y0),
        south: tileToLat(y1 + 1)
      };

      const fc = global.HikeMath.buildRoadSegmentDistanceLabels(allLines, {
        bounds: tileBounds,
        minDistM: zMl < 13.75 ? 220 : 150,
        maxLabels: 55,
        minLabelSpacingM: zMl < 14 ? 220 : 150
      });
      this._distActiveKey = distKey;
      distSrc.setData(fc);
    }

    _scheduleOverlaySync() {
      if (this._ovRaf) return;
      this._ovRaf = requestAnimationFrame(() => {
        this._ovRaf = 0;
        this._flushOverlays();
      });
    }

    _flushOverlays() {
      if (!this._styleReady || !this._ml) return;
      try {
        const src = this._ml.getSource('hike-overlays');
        if (!src || typeof src.setData !== 'function') return;
        const items = Array.from(this._geoOverlays).sort((a, b) => (a._zOrder || 0) - (b._zOrder || 0));
        const features = [];
        for (let i = 0; i < items.length; i++) {
          const f = items[i].toFeature();
          if (f) features.push(f);
        }
        src.setData({ type: 'FeatureCollection', features });
      } catch (err) {}
    }

    _flushRadius() {
      if (!this._styleReady || !this._ml) return;
      try {
        const src = this._ml.getSource('hike-radius');
        if (!src) return;
        src.setData(this._radiusGeoJson || { type: 'FeatureCollection', features: [] });
      } catch (err) {}
    }

    setRadiusGeoJson(fc) {
      this._radiusGeoJson = (fc && fc.type === 'FeatureCollection' && Array.isArray(fc.features))
        ? fc
        : { type: 'FeatureCollection', features: [] };
      this._flushRadius();
      return this;
    }

    clearRadiusGeoJson() {
      this._radiusGeoJson = { type: 'FeatureCollection', features: [] };
      this._flushRadius();
      return this;
    }

    _mountChildLayer(layer) {
      if (layer._isGeoOverlay) {
        layer._map = this;
        this._geoOverlays.add(layer);
        if (layer._attachTooltip) layer._attachTooltip(this);
        this._scheduleOverlaySync();
      } else if (layer._isDomMarker) {
        this._domMarkers.add(layer);
        layer._attachToMap(this);
      } else if (layer._isLayerGroup) {
        layer._map = this;
        for (const ch of layer._layers) this._mountChildLayer(ch);
      }
    }

    _unmountChildLayer(layer) {
      if (layer._isGeoOverlay) {
        this._geoOverlays.delete(layer);
        if (layer._detachTooltip) layer._detachTooltip();
        layer._map = null;
        this._scheduleOverlaySync();
      } else if (layer._isDomMarker) {
        this._domMarkers.delete(layer);
        layer._detachFromMap();
      } else if (layer._isLayerGroup) {
        for (const ch of layer._layers) this._unmountChildLayer(ch);
        layer._map = null;
      }
    }

    addLayer(layer) {
      if (!layer) return this;
      this._layers.add(layer);
      if (layer._isBaseLayer) {
        layer._map = this;
        if (layer._baseId === 'trails') this._trailsVisible = true;
        else this._activeBase = layer._baseId;
        this._syncBodyClass();
        this._applyLayerVisibilities();
      } else {
        this._mountChildLayer(layer);
      }
      return this;
    }

    removeLayer(layer) {
      if (!layer) return this;
      this._layers.delete(layer);
      if (layer._isBaseLayer) {
        if (layer._baseId === 'trails') this._trailsVisible = false;
        layer._map = null;
        this._applyLayerVisibilities();
      } else {
        this._unmountChildLayer(layer);
      }
      return this;
    }

    hasLayer(layer) { return this._layers.has(layer); }

    eachLayer(fn, ctx) {
      for (const l of this._layers) fn.call(ctx || this, l);
      return this;
    }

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
    getZoom() { return this._ml.getZoom() + 1; }
    getMaxZoom() { return this._ml.getMaxZoom() + 1; }
    getMinZoom() { return this._ml.getMinZoom() + 1; }

    getCenter() {
      const c = this._ml.getCenter();
      return new LatLng(c.lat, c.lng);
    }

    getBounds() {
      const b = this._ml.getBounds();
      return new LatLngBounds(new LatLng(b.getSouth(), b.getWest()), new LatLng(b.getNorth(), b.getEast()));
    }

    getSize() {
      const el = this._container;
      return new Point(el ? el.clientWidth : window.innerWidth, el ? el.clientHeight : window.innerHeight);
    }

    isZoomAnimating() {
      return Date.now() < this._zoomAnimUntil;
    }

    setTerrain3dState(on) {
      this._terrain3dActive = !!on;
      return this;
    }

    setTerrainTransitionLock(ms = 0) {
      this._terrainTransitionUntil = ms > 0 ? (Date.now() + Number(ms)) : 0;
      return this;
    }

    clearPendingBearing() {
      this._pendingBearing = null;
      return this;
    }

    setPitchDragging(on) {
      this._pitchDragging = !!on;
      if (!this._pitchDragging && this._pendingBearing != null && !this._mlPitching && !this._mlRotating) {
        const pb = this._pendingBearing;
        this._pendingBearing = null;
        try { this._ml.setBearing(pb); } catch (err) {}
      }
      return this;
    }

    isPitchDragging() {
      return !!(this._pitchDragging || this._mlPitching);
    }

    isManualRotating() {
      return !!(this._mlRotating || this._pitchDragging);
    }

    isTerrainTransitioning() {
      return !!(this._pitchDragging || this._mlPitching || this._mlRotating || Date.now() < this._terrainTransitionUntil);
    }

    clearFollowPadding() {
      const curPad = this._ml && typeof this._ml.getPadding === 'function' ? this._ml.getPadding() : null;
      if ((curPad && (curPad.top > 0 || curPad.bottom > 0 || curPad.left > 0 || curPad.right > 0)) || this._followPaddingTop > 0) {
        const sz = this.getSize();
        const visCenter = this._ml.unproject([sz.x / 2, sz.y / 2]);
        this._followPaddingTop = 0;
        this._ml.jumpTo({
          center: [visCenter.lng, visCenter.lat],
          padding: { top: 0, bottom: 0, left: 0, right: 0 }
        });
      }
      return this;
    }

    setView(ll, zoom, opts = {}) {
      if (!this._ml) return this;
      const p = parseSafeLatLng(ll);
      if (!p) return this;
      const curZ = this._ml.getZoom();
      const rawZ = zoom != null ? Number(zoom) - 1 : curZ;
      const zMl = Number.isFinite(rawZ) ? Math.max(1, Math.min(18, rawZ)) : (Number.isFinite(curZ) ? curZ : 13);
      const anim = opts && opts.animate === true;
      const camOpts = { center: [p.lng, p.lat], zoom: zMl };
      if (opts && Number.isFinite(Number(opts.bearing))) {
        camOpts.bearing = ((Number(opts.bearing) % 360) + 360) % 360;
      }
      if (opts && Number.isFinite(Number(opts.pitch))) {
        camOpts.pitch = Math.max(0, Math.min(70, Number(opts.pitch)));
      }
      const cleanPad = opts && opts.padding ? sanitizePadding(opts.padding) : null;
      if (cleanPad) {
        camOpts.padding = cleanPad;
        this._followPaddingTop = cleanPad.top;
      } else if (opts && opts.offset) {
        camOpts.offset = opts.offset;
      } else if (!opts || !opts.keepPadding) {
        const curPad = typeof this._ml.getPadding === 'function' ? this._ml.getPadding() : null;
        if ((curPad && (curPad.top > 0 || curPad.bottom > 0 || curPad.left > 0 || curPad.right > 0)) || this._followPaddingTop > 0) {
          camOpts.padding = { top: 0, bottom: 0, left: 0, right: 0 };
          this._followPaddingTop = 0;
        }
      }
      if (opts && opts.cancelPrev) {
        this._pendingBearing = null;
        this._followEaseUntil = 0;
        this._zoomAnimTarget = null;
        this._zoomAnimUntil = 0;
        if (typeof this._ml.stop === 'function') {
          try { this._ml.stop(); } catch (err) {}
        }
      }
      if (anim) {
        const dRaw = opts && opts.duration != null ? Number(opts.duration) : 240;
        camOpts.duration = Number.isFinite(dRaw) && dRaw >= 0 ? (dRaw < 20 && dRaw > 0 ? dRaw * 1000 : dRaw) : 240;
        if (cleanPad && cleanPad.top > 0) {
          this._followEaseUntil = Date.now() + camOpts.duration + 40;
        }
        this._ml.easeTo(camOpts);
      } else {
        this._followEaseUntil = 0;
        this._ml.jumpTo(camOpts);
      }
      return this;
    }

    setCarNavCamera(opts = {}) {
      if (!this._ml) return this;
      const o = opts || {};
      const camOpts = {};
      if (o.center) {
        const p = parseSafeLatLng(o.center);
        if (!p) return this;
        camOpts.center = [p.lng, p.lat];
      }
      if (o.zoom != null && Number.isFinite(Number(o.zoom))) {
        camOpts.zoom = Math.max(1, Math.min(18, Number(o.zoom) - 1));
      }
      if (o.bearing != null && Number.isFinite(Number(o.bearing))) {
        camOpts.bearing = ((Number(o.bearing) % 360) + 360) % 360;
      }
      if (o.pitch != null && Number.isFinite(Number(o.pitch))) {
        camOpts.pitch = Math.max(0, Math.min(70, Number(o.pitch)));
      }
      if (o.padding) {
        const cleanPad = sanitizePadding(o.padding);
        if (cleanPad) {
          camOpts.padding = cleanPad;
          this._followPaddingTop = cleanPad.top;
        }
      }
      const dur = o.animate === false ? 0 : (Number.isFinite(o.duration) ? Number(o.duration) : 420);
      this._pendingBearing = null;

      // Handle 3D terrain toggle cleanly for Car Navigation (3D = ON, 2D = OFF for performance)
      if (o.terrainEnabled === true) {
        this._terrain3dActive = true;
        try {
          if (typeof global.gTerrain3dRedrawTheme === 'function') global.gTerrain3dRedrawTheme();
          if (this._ml.getSource && this._ml.getSource('terrain-dem')) {
            const curTer = typeof this._ml.getTerrain === 'function' ? this._ml.getTerrain() : null;
            if (!curTer || curTer.source !== 'terrain-dem') {
              this._ml.setTerrain({ source: 'terrain-dem', exaggeration: 1.3 });
            }
          }
        } catch (err) {}
      } else if (o.terrainEnabled === false) {
        this._terrain3dActive = false;
        if (dur === 0 || (this._ml.getPitch && this._ml.getPitch() < 3)) {
          try {
            if (typeof this._ml.getTerrain === 'function' && this._ml.getTerrain()) {
              this._ml.setTerrain(null);
            }
          } catch (err) {}
        }
      }

      if (typeof this._ml.stop === 'function') {
        try { this._ml.stop(); } catch (err) {}
      }

      if (dur > 0) {
        camOpts.duration = dur;
        camOpts.essential = true;
        this._followEaseUntil = Date.now() + dur + 60;
        this._carNavCameraLockUntil = Date.now() + dur + 160;
        if (o.pitch != null) {
          this.setTerrainTransitionLock(dur + 80);
        }
        let settled = false;
        const finishCarCam = () => {
          if (settled) return;
          settled = true;
          this._carNavCameraLockUntil = 0;
          this._mlPitching = false;
          this.setTerrainTransitionLock(0);
          if (o.terrainEnabled === false && this._ml && typeof this._ml.getPitch === 'function' && this._ml.getPitch() < 3) {
            try {
              if (typeof this._ml.getTerrain === 'function' && this._ml.getTerrain()) {
                this._ml.setTerrain(null);
              }
            } catch (err) {}
          }
          if (o.terrainEnabled !== undefined && typeof global.gTerrain3dSyncState === 'function') {
            global.gTerrain3dSyncState(!!o.terrainEnabled);
          }
        };
        this._ml.once('moveend', finishCarCam);
        setTimeout(finishCarCam, dur + 220);
        this._ml.easeTo(camOpts);
      } else {
        this._followEaseUntil = 0;
        this._carNavCameraLockUntil = 0;
        this._mlPitching = false;
        this.setTerrainTransitionLock(0);
        this._ml.jumpTo(camOpts);
        if (o.terrainEnabled !== undefined && typeof global.gTerrain3dSyncState === 'function') {
          global.gTerrain3dSyncState(!!o.terrainEnabled);
        }
      }
      return this;
    }

    jumpCarNavFrame(opts = {}) {
      if (!this._ml) return this;
      const o = opts || {};
      const camOpts = {};
      if (o.center) {
        const p = parseSafeLatLng(o.center);
        if (!p) return this;
        camOpts.center = [p.lng, p.lat];
      }
      if (o.zoom != null && Number.isFinite(Number(o.zoom))) {
        camOpts.zoom = Math.max(1, Math.min(18, Number(o.zoom) - 1));
      }
      if (o.bearing != null && Number.isFinite(Number(o.bearing))) {
        camOpts.bearing = ((Number(o.bearing) % 360) + 360) % 360;
      }
      if (o.pitch != null && Number.isFinite(Number(o.pitch))) {
        camOpts.pitch = Math.max(0, Math.min(70, Number(o.pitch)));
      }
      if (o.padding) {
        const cleanPad = sanitizePadding(o.padding);
        if (cleanPad) {
          camOpts.padding = cleanPad;
          this._followPaddingTop = cleanPad.top;
        }
      }

      const targetPitch = camOpts.pitch != null ? camOpts.pitch : this._ml.getPitch();
      this._carNavCameraLockUntil = Date.now() + 250;

      if (o.terrainWanted === true && targetPitch > 3) {
        if (!this._terrain3dActive) {
          this._terrain3dActive = true;
          try {
            if (typeof global.gTerrain3dRedrawTheme === 'function') global.gTerrain3dRedrawTheme();
            if (this._ml.getSource && this._ml.getSource('terrain-dem')) {
              const curTer = typeof this._ml.getTerrain === 'function' ? this._ml.getTerrain() : null;
              if (!curTer || curTer.source !== 'terrain-dem') {
                this._ml.setTerrain({ source: 'terrain-dem', exaggeration: 1.3 });
              }
            }
            if (typeof global.gTerrain3dSyncState === 'function') global.gTerrain3dSyncState(true);
          } catch (err) {}
        }
      } else if (o.terrainWanted === false && targetPitch <= 1.5) {
        if (this._terrain3dActive || (typeof this._ml.getTerrain === 'function' && this._ml.getTerrain())) {
          this._terrain3dActive = false;
          try {
            if (typeof this._ml.getTerrain === 'function' && this._ml.getTerrain()) {
              this._ml.setTerrain(null);
            }
            if (typeof global.gTerrain3dSyncState === 'function') global.gTerrain3dSyncState(false);
          } catch (err) {}
        }
      }

      this._inCarNavJump = true;
      try {
        this._ml.jumpTo(camOpts);
      } finally {
        this._inCarNavJump = false;
      }
      return this;
    }

    zoomTo(zoom, opts = {}) {
      if (this.isTerrainTransitioning()) return this;
      const rawZ = Number(zoom) - 1;
      if (!Number.isFinite(rawZ)) return this;
      const zMl = Math.max(1, Math.min(18, rawZ));
      if (opts && opts.animate === false) {
        this._zoomAnimTarget = null;
        this._zoomAnimUntil = 0;
        this._ml.jumpTo({ zoom: zMl });
      } else {
        const dur = opts && opts.duration != null && Number.isFinite(Number(opts.duration)) ? Number(opts.duration) : 250;
        this._zoomAnimTarget = zMl;
        this._zoomAnimUntil = Date.now() + dur + 80;
        this._ml.zoomTo(zMl, { duration: dur });
      }
      return this;
    }

    setZoom(zoom, opts = {}) {
      return this.zoomTo(zoom, opts);
    }

    zoomIn(delta = 1, opts = {}) {
      if (this.isTerrainTransitioning()) return this;
      const locked = (typeof locLock !== 'undefined' && !!locLock) || !!global.locLock;
      if (!locked && this._followPaddingTop > 0) {
        this.clearFollowPadding();
      }
      const baseMl = (this._zoomAnimTarget != null && Date.now() < this._zoomAnimUntil)
        ? this._zoomAnimTarget
        : this._ml.getZoom();
      const targetMl = Math.max(1, Math.min(18, baseMl + Number(delta || 1)));
      return this.zoomTo(targetMl + 1, opts);
    }

    zoomOut(delta = 1, opts = {}) {
      if (this.isTerrainTransitioning()) return this;
      const locked = (typeof locLock !== 'undefined' && !!locLock) || !!global.locLock;
      if (!locked && this._followPaddingTop > 0) {
        this.clearFollowPadding();
      }
      const baseMl = (this._zoomAnimTarget != null && Date.now() < this._zoomAnimUntil)
        ? this._zoomAnimTarget
        : this._ml.getZoom();
      const targetMl = Math.max(1, Math.min(18, baseMl - Number(delta || 1)));
      return this.zoomTo(targetMl + 1, opts);
    }

    panTo(ll, opts = {}) {
      const p = parseSafeLatLng(ll);
      if (!p) return this;
      const camOpts = { center: [p.lng, p.lat] };
      if (opts && opts.padding) {
        const cleanPad = sanitizePadding(opts.padding);
        if (cleanPad) {
          camOpts.padding = cleanPad;
          this._followPaddingTop = cleanPad.top;
        }
      }
      if (opts && opts.animate === false) this._ml.jumpTo(camOpts);
      else this._ml.easeTo(Object.assign(camOpts, { duration: 220 }));
      return this;
    }

    panBy(offset, opts = {}) {
      const pt = toPoint(offset);
      const dur = (opts && opts.animate === false) ? 0 : (opts && opts.duration ? opts.duration * 1000 : 120);
      this._ml.panBy([pt.x, pt.y], { duration: dur });
      return this;
    }

    fitBounds(bounds, opts = {}) {
      const b = bounds instanceof LatLngBounds ? bounds : new LatLngBounds(bounds);
      if (!b.isValid()) return this;
      this._followPaddingTop = 0;
      let pad = 28;
      if (Array.isArray(opts.paddingTopLeft) || Array.isArray(opts.paddingBottomRight)) {
        const tl = opts.paddingTopLeft || [24, 24];
        const br = opts.paddingBottomRight || [24, 24];
        pad = { left: tl[0] || 0, top: tl[1] || 0, right: br[0] || 0, bottom: br[1] || 0 };
      } else if (Array.isArray(opts.padding)) {
        pad = { left: opts.padding[0] || 24, right: opts.padding[0] || 24, top: opts.padding[1] || opts.padding[0] || 24, bottom: opts.padding[1] || opts.padding[0] || 24 };
      } else if (typeof opts.padding === 'number') {
        pad = opts.padding;
      }
      const maxZ = opts.maxZoom != null ? Math.min(18, Number(opts.maxZoom) - 1) : 16;
      const dur = opts.animate === false ? 0 : 280;
      this._ml.fitBounds(
        [[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]],
        { padding: pad, maxZoom: maxZ, duration: dur }
      );
      return this;
    }

    setBearing(deg, smooth = false) {
      const b = ((Number(deg) || 0) % 360 + 360) % 360;
      if (this._mlRotating) {
        this._pendingBearing = null;
        return this;
      }
      // Never abort an active zoomTo(), follow easeTo(), or 2D<->3D pitch animation from 60 FPS compass ticks!
      if (
        this.isTerrainTransitioning() ||
        Date.now() < this._zoomAnimUntil ||
        Date.now() < this._followEaseUntil ||
        (typeof this._ml.isZooming === 'function' && this._ml.isZooming())
      ) {
        this._pendingBearing = b;
        return this;
      }
      this._pendingBearing = null;
      if (smooth) {
        this._ml.easeTo({ bearing: b, duration: 300 });
      } else {
        const cur = ((this._ml.getBearing() % 360) + 360) % 360;
        const diff = Math.abs((((b - cur + 540) % 360) - 180));
        if (diff >= 0.05) this._ml.setBearing(b);
      }
      return this;
    }

    alignNorth(duration = 300) {
      this._pendingBearing = null;
      this._ml.easeTo({ bearing: 0, duration: Number(duration) || 300 });
      return this;
    }

    getBearing() { return this._ml.getBearing(); }

    project(ll, z) {
      return mercatorProject256(ll, z != null ? z : this.getZoom());
    }

    unproject(pt, z) {
      return mercatorUnproject256(pt, z != null ? z : this.getZoom());
    }

    latLngToContainerPoint(ll) {
      const p = parseSafeLatLng(ll);
      if (!p) return new Point(0, 0);
      const pt = this._ml.project([p.lng, p.lat]);
      return new Point(pt.x, pt.y);
    }

    containerPointToLatLng(pt) {
      const p = toPoint(pt);
      const ll = this._ml.unproject([p.x, p.y]);
      return new LatLng(ll.lat, ll.lng);
    }

    latLngToLayerPoint(ll) {
      return this.latLngToContainerPoint(ll);
    }

    layerPointToLatLng(pt) {
      return this.containerPointToLatLng(pt);
    }

    invalidateSize() {
      try { this._ml.resize(); } catch (e) {}
      return this;
    }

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
