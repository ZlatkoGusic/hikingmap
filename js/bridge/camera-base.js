// ViaPeak — MapLibre Bridge Base Camera, Terrain/Pitch State & Projection Methods (Level 1: depends only on ./geometry.js)
import {
  Point,
  toPoint,
  LatLng,
  LatLngBounds,
  parseSafeLatLng,
  sanitizePadding,
  mercatorProject256,
  mercatorUnproject256
} from './geometry.js';

// Zoom convention: App uses 256px Web Mercator zoom Z_L = Z_ML + 1
export function getZoom(adapter) { return adapter._ml.getZoom() + 1; }
export function getMaxZoom(adapter) { return adapter._ml.getMaxZoom() + 1; }
export function getMinZoom(adapter) { return adapter._ml.getMinZoom() + 1; }

export function getCenter(adapter) {
  const c = adapter._ml.getCenter();
  return new LatLng(c.lat, c.lng);
}

export function getBounds(adapter) {
  const b = adapter._ml.getBounds();
  return new LatLngBounds(new LatLng(b.getSouth(), b.getWest()), new LatLng(b.getNorth(), b.getEast()));
}

export function getSize(adapter) {
  const el = adapter._container;
  return new Point(el ? el.clientWidth : window.innerWidth, el ? el.clientHeight : window.innerHeight);
}

export function isZoomAnimating(adapter) {
  return Date.now() < adapter._zoomAnimUntil;
}

export function setTerrain3dState(adapter, on) {
  adapter._terrain3dActive = !!on;
  return adapter;
}

export function setTerrainTransitionLock(adapter, ms = 0) {
  adapter._terrainTransitionUntil = ms > 0 ? (Date.now() + Number(ms)) : 0;
  return adapter;
}

export function clearPendingBearing(adapter) {
  adapter._pendingBearing = null;
  return adapter;
}

export function setPitchDragging(adapter, on) {
  adapter._pitchDragging = !!on;
  if (!adapter._pitchDragging && adapter._pendingBearing != null && !adapter._mlPitching && !adapter._mlRotating) {
    const pb = adapter._pendingBearing;
    adapter._pendingBearing = null;
    try { adapter._ml.setBearing(pb, { compassTick: true }); } catch (err) {}
  }
  return adapter;
}

export function isPitchDragging(adapter) {
  return !!(adapter._pitchDragging || adapter._mlPitching);
}

export function isManualRotating(adapter) {
  return !!(adapter._mlRotating || adapter._pitchDragging);
}

export function isTerrainTransitioning(adapter) {
  return !!(adapter._pitchDragging || adapter._mlPitching || adapter._mlRotating || Date.now() < adapter._terrainTransitionUntil);
}

export function clearFollowPadding(adapter) {
  const curPad = adapter._ml && typeof adapter._ml.getPadding === 'function' ? adapter._ml.getPadding() : null;
  if ((curPad && (curPad.top > 0 || curPad.bottom > 0 || curPad.left > 0 || curPad.right > 0)) || adapter._followPaddingTop > 0) {
    const sz = adapter.getSize();
    const visCenter = adapter._ml.unproject([sz.x / 2, sz.y / 2]);
    adapter._followPaddingTop = 0;
    adapter._ml.jumpTo({
      center: [visCenter.lng, visCenter.lat],
      padding: { top: 0, bottom: 0, left: 0, right: 0 }
    });
  }
  return adapter;
}

export function setView(adapter, ll, zoom, opts = {}) {
  if (!adapter._ml) return adapter;
  const p = parseSafeLatLng(ll);
  if (!p) return adapter;
  const curZ = adapter._ml.getZoom();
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
    adapter._followPaddingTop = cleanPad.top;
  } else if (opts && opts.offset) {
    camOpts.offset = opts.offset;
  } else if (!opts || !opts.keepPadding) {
    const curPad = typeof adapter._ml.getPadding === 'function' ? adapter._ml.getPadding() : null;
    if ((curPad && (curPad.top > 0 || curPad.bottom > 0 || curPad.left > 0 || curPad.right > 0)) || adapter._followPaddingTop > 0) {
      camOpts.padding = { top: 0, bottom: 0, left: 0, right: 0 };
      adapter._followPaddingTop = 0;
    }
  }
  if (opts && opts.cancelPrev) {
    adapter._pendingBearing = null;
    adapter._followEaseUntil = 0;
    adapter._zoomAnimTarget = null;
    adapter._zoomAnimUntil = 0;
    if (typeof adapter._ml.stop === 'function') {
      try { adapter._ml.stop(); } catch (err) {}
    }
  }
  if (anim) {
    const dRaw = opts && opts.duration != null ? Number(opts.duration) : 240;
    camOpts.duration = Number.isFinite(dRaw) && dRaw >= 0 ? (dRaw < 20 && dRaw > 0 ? dRaw * 1000 : dRaw) : 240;
    if (cleanPad && cleanPad.top > 0) {
      adapter._followEaseUntil = Date.now() + camOpts.duration + 40;
    }
    adapter._ml.easeTo(camOpts);
  } else {
    adapter._followEaseUntil = 0;
    adapter._ml.jumpTo(camOpts);
  }
  return adapter;
}

export function zoomTo(adapter, zoom, opts = {}) {
  if (adapter.isTerrainTransitioning()) return adapter;
  const rawZ = Number(zoom) - 1;
  if (!Number.isFinite(rawZ)) return adapter;
  const zMl = Math.max(1, Math.min(18, rawZ));
  if (opts && opts.animate === false) {
    adapter._zoomAnimTarget = null;
    adapter._zoomAnimUntil = 0;
    adapter._ml.jumpTo({ zoom: zMl });
  } else {
    const dur = opts && opts.duration != null && Number.isFinite(Number(opts.duration)) ? Number(opts.duration) : 250;
    adapter._zoomAnimTarget = zMl;
    adapter._zoomAnimUntil = Date.now() + dur + 80;
    adapter._ml.zoomTo(zMl, { duration: dur });
  }
  return adapter;
}

export function setZoom(adapter, zoom, opts = {}) {
  return adapter.zoomTo(zoom, opts);
}

export function zoomIn(adapter, delta = 1, opts = {}) {
  if (adapter.isTerrainTransitioning()) return adapter;
  const locked = (typeof locLock !== 'undefined' && !!locLock) || !!globalThis.locLock;
  if (!locked && adapter._followPaddingTop > 0) {
    adapter.clearFollowPadding();
  }
  const baseMl = (adapter._zoomAnimTarget != null && Date.now() < adapter._zoomAnimUntil)
    ? adapter._zoomAnimTarget
    : adapter._ml.getZoom();
  const targetMl = Math.max(1, Math.min(18, baseMl + Number(delta || 1)));
  return adapter.zoomTo(targetMl + 1, opts);
}

export function zoomOut(adapter, delta = 1, opts = {}) {
  if (adapter.isTerrainTransitioning()) return adapter;
  const locked = (typeof locLock !== 'undefined' && !!locLock) || !!globalThis.locLock;
  if (!locked && adapter._followPaddingTop > 0) {
    adapter.clearFollowPadding();
  }
  const baseMl = (adapter._zoomAnimTarget != null && Date.now() < adapter._zoomAnimUntil)
    ? adapter._zoomAnimTarget
    : adapter._ml.getZoom();
  const targetMl = Math.max(1, Math.min(18, baseMl - Number(delta || 1)));
  return adapter.zoomTo(targetMl + 1, opts);
}

export function panTo(adapter, ll, opts = {}) {
  const p = parseSafeLatLng(ll);
  if (!p) return adapter;
  const camOpts = { center: [p.lng, p.lat] };
  if (opts && opts.padding) {
    const cleanPad = sanitizePadding(opts.padding);
    if (cleanPad) {
      camOpts.padding = cleanPad;
      adapter._followPaddingTop = cleanPad.top;
    }
  }
  if (opts && opts.animate === false) adapter._ml.jumpTo(camOpts);
  else adapter._ml.easeTo(Object.assign(camOpts, { duration: 220 }));
  return adapter;
}

export function panBy(adapter, offset, opts = {}) {
  const pt = toPoint(offset);
  const dur = (opts && opts.animate === false) ? 0 : (opts && opts.duration ? opts.duration * 1000 : 120);
  adapter._ml.panBy([pt.x, pt.y], { duration: dur });
  return adapter;
}

export function fitBounds(adapter, bounds, opts = {}) {
  const b = bounds instanceof LatLngBounds ? bounds : new LatLngBounds(bounds);
  if (!b.isValid()) return adapter;
  adapter._followPaddingTop = 0;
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
  adapter._ml.fitBounds(
    [[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]],
    { padding: pad, maxZoom: maxZ, duration: dur }
  );
  return adapter;
}

export function setBearing(adapter, deg, smooth = false) {
  const b = ((Number(deg) || 0) % 360 + 360) % 360;
  if (adapter._mlRotating) {
    adapter._pendingBearing = null;
    return adapter;
  }
  // Never abort an active zoomTo(), follow easeTo(), or 2D<->3D pitch animation from 60 FPS compass ticks!
  if (
    adapter.isTerrainTransitioning() ||
    Date.now() < adapter._zoomAnimUntil ||
    Date.now() < adapter._followEaseUntil ||
    (typeof adapter._ml.isZooming === 'function' && adapter._ml.isZooming())
  ) {
    adapter._pendingBearing = b;
    return adapter;
  }
  adapter._pendingBearing = null;
  if (smooth) {
    adapter._ml.easeTo({ bearing: b, duration: 300 });
  } else {
    const cur = ((adapter._ml.getBearing() % 360) + 360) % 360;
    const diff = Math.abs((((b - cur + 540) % 360) - 180));
    if (diff >= 0.05) adapter._ml.setBearing(b, { compassTick: true });
  }
  return adapter;
}

export function alignNorth(adapter, duration = 300) {
  adapter._pendingBearing = null;
  adapter._ml.easeTo({ bearing: 0, duration: Number(duration) || 300 });
  return adapter;
}

export function getBearing(adapter) { return adapter._ml.getBearing(); }

export function project(adapter, ll, z) {
  return mercatorProject256(ll, z != null ? z : adapter.getZoom());
}

export function unproject(adapter, pt, z) {
  return mercatorUnproject256(pt, z != null ? z : adapter.getZoom());
}

export function latLngToContainerPoint(adapter, ll) {
  const p = parseSafeLatLng(ll);
  if (!p) return new Point(0, 0);
  const pt = adapter._ml.project([p.lng, p.lat]);
  return new Point(pt.x, pt.y);
}

export function containerPointToLatLng(adapter, pt) {
  const p = toPoint(pt);
  const ll = adapter._ml.unproject([p.x, p.y]);
  return new LatLng(ll.lat, ll.lng);
}

export function latLngToLayerPoint(adapter, ll) {
  return adapter.latLngToContainerPoint(ll);
}

export function layerPointToLatLng(adapter, pt) {
  return adapter.containerPointToLatLng(pt);
}

export function invalidateSize(adapter) {
  try { adapter._ml.resize(); } catch (e) {}
  return adapter;
}
