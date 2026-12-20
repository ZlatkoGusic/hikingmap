// ViaPeak — MapLibre Bridge layer & GeoJSON overlay classes (BaseLayerHandle, GeoOverlay, LayerGroup)
import {
  LatLng,
  toLatLng,
  parseSafeLatLng,
  LatLngBounds,
  circleToPolygonRing
} from './geometry.js';

let _nextOvId = 1;

export class BaseLayerHandle {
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

export class GeoOverlay {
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
    const ml = globalThis.maplibregl;
    if (!ml) return;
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
    const noStroke = o.stroke === false || (o.weight != null && Number(o.weight) === 0);
    const props = {
      ovId: this._ovId,
      color: noStroke ? 'transparent' : (o.color || '#3388ff'),
      fillColor: o.fillColor || o.color || '#3388ff',
      weight: noStroke ? 0 : (o.weight != null ? Number(o.weight) : 3),
      opacity: noStroke ? 0 : (o.opacity != null ? Number(o.opacity) : 0.95),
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

export class LayerGroup {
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
