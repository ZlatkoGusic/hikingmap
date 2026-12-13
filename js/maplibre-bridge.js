// ViaPeak — WebGL/GPU MapLibre GL JS Engine, Cache-First Protocols & App Map Bridge (ESM Barrel)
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
  clearDemSourceCaches,
  ensureMapLibreProtocols,
  getDemSource,
  getReliefProtocol
} from './bridge/protocols.js';
import {
  BaseLayerHandle,
  GeoOverlay,
  LayerGroup
} from './bridge/overlays.js';
import { DomMarker } from './bridge/marker.js';
import { MapLibreAdapter } from './bridge/map-adapter.js';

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
  clearDemSourceCaches,
  getReliefProtocol,
  cachedDemGetTile
};

function exposeGlobalBridge() {
  if (!globalThis.maplibregl) {
    console.error('[MapLibreBridge] window.maplibregl is not loaded');
    return;
  }
  globalThis.L = Bridge;
  globalThis.MapLibreBridge = Bridge;
}

exposeGlobalBridge();

export const MapLibreBridge = Bridge;
export default Bridge;
