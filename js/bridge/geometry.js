// ViaPeak — MapLibre Bridge geometry primitives, bounds & Web Mercator helpers

const global = globalThis;

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const EARTH_R = 6371008.8;
export const MAX_LAT = 85.05112877980659;

export class Point {
  constructor(x, y) {
    this.x = Number(x) || 0;
    this.y = Number(y) || 0;
  }
  add(o) { return new Point(this.x + o.x, this.y + o.y); }
  subtract(o) { return new Point(this.x - o.x, this.y - o.y); }
  distanceTo(o) { return Math.hypot(this.x - o.x, this.y - o.y); }
  floor() { return new Point(Math.floor(this.x), Math.floor(this.y)); }
  round() { return new Point(Math.round(this.x), Math.round(this.y)); }
  clone() { return new Point(this.x, this.y); }
}

export function toPoint(x, y) {
  if (x instanceof Point) return x;
  if (Array.isArray(x)) return new Point(x[0], x[1]);
  if (x && typeof x === 'object' && 'x' in x && 'y' in x) return new Point(x.x, x.y);
  return new Point(x, y);
}

export class Bounds {
  constructor(a, b) {
    this.min = toPoint(a);
    this.max = toPoint(b || a);
  }
  getSize() { return this.max.subtract(this.min); }
}

export class LatLng {
  constructor(lat, lng, alt) {
    this.lat = Number(lat);
    this.lng = Number(lng);
    if (alt !== undefined) this.alt = Number(alt);
  }
  equals(o, maxMargin = 1e-9) {
    if (!o) return false;
    const b = toLatLng(o);
    return Math.max(Math.abs(this.lat - b.lat), Math.abs(this.lng - b.lng)) <= maxMargin;
  }
  distanceTo(o) {
    const b = toLatLng(o);
    const dLat = (b.lat - this.lat) * DEG2RAD;
    const dLng = (b.lng - this.lng) * DEG2RAD;
    const s1 = Math.sin(dLat / 2), s2 = Math.sin(dLng / 2);
    const h = s1 * s1 + Math.cos(this.lat * DEG2RAD) * Math.cos(b.lat * DEG2RAD) * s2 * s2;
    return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  clone() { return new LatLng(this.lat, this.lng, this.alt); }
}

export function toLatLng(a, b) {
  if (a instanceof LatLng) return a;
  if (Array.isArray(a)) return new LatLng(a[0], a[1], a[2]);
  if (a && typeof a === 'object') {
    const lat = a.lat != null ? a.lat : a.latitude;
    const lng = a.lng != null ? a.lng : (a.lon != null ? a.lon : a.longitude);
    return new LatLng(lat, lng, a.alt);
  }
  return new LatLng(a, b);
}

export function parseSafeLatLng(ll) {
  if (global.HikeMath && typeof global.HikeMath.parseSafeSearchCoord === 'function') {
    const parsed = global.HikeMath.parseSafeSearchCoord(ll);
    return parsed ? new LatLng(parsed.lat, parsed.lng) : null;
  }
  if (ll == null) return null;
  const p = toLatLng(ll);
  const lat = typeof p.lat === 'number' ? p.lat : parseFloat(String(p.lat));
  const lng = typeof p.lng === 'number' ? p.lng : parseFloat(String(p.lng));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return new LatLng(lat, lng);
}

export function sanitizePadding(pad) {
  if (!pad || typeof pad !== 'object') return null;
  const clampSide = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  };
  return {
    top: clampSide(pad.top),
    bottom: clampSide(pad.bottom),
    left: clampSide(pad.left),
    right: clampSide(pad.right)
  };
}

export class LatLngBounds {
  constructor(sw, ne) {
    this._sw = null;
    this._ne = null;
    if (Array.isArray(sw) && ne === undefined && Array.isArray(sw[0])) {
      for (let i = 0; i < sw.length; i++) this.extend(sw[i]);
    } else if (sw instanceof LatLngBounds) {
      this._sw = sw._sw ? sw._sw.clone() : null;
      this._ne = sw._ne ? sw._ne.clone() : null;
    } else {
      if (sw != null) this.extend(sw);
      if (ne != null) this.extend(ne);
    }
  }
  extend(obj) {
    if (!obj) return this;
    if (obj instanceof LatLngBounds) {
      if (obj._sw) this.extend(obj._sw);
      if (obj._ne) this.extend(obj._ne);
      return this;
    }
    if (Array.isArray(obj) && obj.length > 0 && (Array.isArray(obj[0]) || (typeof obj[0] === 'object' && obj[0] !== null))) {
      for (let i = 0; i < obj.length; i++) this.extend(obj[i]);
      return this;
    }
    const p = toLatLng(obj);
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return this;
    if (!this._sw) {
      this._sw = new LatLng(p.lat, p.lng);
      this._ne = new LatLng(p.lat, p.lng);
    } else {
      this._sw.lat = Math.min(this._sw.lat, p.lat);
      this._sw.lng = Math.min(this._sw.lng, p.lng);
      this._ne.lat = Math.max(this._ne.lat, p.lat);
      this._ne.lng = Math.max(this._ne.lng, p.lng);
    }
    return this;
  }
  isValid() { return !!(this._sw && this._ne); }
  getSouthWest() { return this._sw ? this._sw.clone() : new LatLng(0, 0); }
  getNorthEast() { return this._ne ? this._ne.clone() : new LatLng(0, 0); }
  getSouth() { return this._sw ? this._sw.lat : 0; }
  getWest() { return this._sw ? this._sw.lng : 0; }
  getNorth() { return this._ne ? this._ne.lat : 0; }
  getEast() { return this._ne ? this._ne.lng : 0; }
  getCenter() {
    if (!this._sw || !this._ne) return new LatLng(0, 0);
    return new LatLng((this._sw.lat + this._ne.lat) / 2, (this._sw.lng + this._ne.lng) / 2);
  }
  contains(obj) {
    if (!this.isValid()) return false;
    const p = toLatLng(obj);
    return p.lat >= this._sw.lat && p.lat <= this._ne.lat && p.lng >= this._sw.lng && p.lng <= this._ne.lng;
  }
  pad(ratio) {
    if (!this.isValid()) return new LatLngBounds();
    const dLat = (this._ne.lat - this._sw.lat) * ratio;
    const dLng = (this._ne.lng - this._sw.lng) * ratio;
    return new LatLngBounds(
      new LatLng(this._sw.lat - dLat, this._sw.lng - dLng),
      new LatLng(this._ne.lat + dLat, this._ne.lng + dLng)
    );
  }
}

export function mercatorProject256(ll, z) {
  const p = toLatLng(ll);
  const scale = 256 * Math.pow(2, z);
  const x = ((p.lng + 180) / 360) * scale;
  const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, p.lat));
  const s = Math.sin(lat * DEG2RAD);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
  return new Point(x, y);
}

export function mercatorUnproject256(pt, z) {
  const p = toPoint(pt);
  const scale = 256 * Math.pow(2, z);
  const lng = (p.x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * p.y) / scale;
  const lat = RAD2DEG * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return new LatLng(lat, lng);
}

export function circleToPolygonRing(center, radiusM, steps = 64) {
  const c = toLatLng(center);
  const r = Math.max(0, Number(radiusM) || 0);
  if (global.HikeMath && typeof global.HikeMath.buildGeodeticCircleRing === 'function') {
    const ring = global.HikeMath.buildGeodeticCircleRing(c, r, steps);
    if (ring && ring.length >= 4) return ring;
  }
  const latRad = c.lat * DEG2RAD;
  const dLat = (r / EARTH_R) * RAD2DEG;
  const dLng = (r / (EARTH_R * Math.max(0.05, Math.cos(latRad)))) * RAD2DEG;
  const ring = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ring.push([c.lng + dLng * Math.cos(a), c.lat + dLat * Math.sin(a)]);
  }
  return ring;
}
