// ViaPeak — MapLibre Bridge DOM Marker & Tooltip Module (Level 1: depends only on ./geometry.js)
import { toLatLng, parseSafeLatLng } from './geometry.js';

export class DomMarker {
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
    const hm = globalThis.HikeMath;
    if (hm && typeof hm.calcBridgeMarkerZIndex === 'function') {
      return hm.calcBridgeMarkerZIndex({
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
    const ml = globalThis.maplibregl;
    if (!ml) return;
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
    const ml = globalThis.maplibregl;
    if (!ml) return;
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
