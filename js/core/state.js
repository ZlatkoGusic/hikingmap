// ViaPeak — Core Shared State, Constants & Pure Geo/DOM Helpers (Level 0, zero internal imports)

export const LAY = {
  topo: { url: 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png', max: 17, att: '© OpenStreetMap, SRTM | © OpenTopoMap' },
  street: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, att: '© OpenStreetMap' }
};

export const R = 6371008.8;

export const CARD = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

// 36 shared core keys: 24 externally mutable + 12 shared internal/map references
export const coreState = {
  // 24 externally mutable properties (exposed via live window.* getters/setters)
  trailsOn: false,
  mapRot: false,
  mapAng: 0,
  mapRotDeg: 0,
  rotSnapT: 0,
  locLock: false,
  lastProfData: null,
  me: null,
  meMarker: null,
  meCircle: null,
  follow: false,
  mode: null,
  meCourse: null,
  meCourseAt: 0,
  lastGpsSpeedMps: null,
  gpsWasHidden: false,
  gAutoZoom: true,
  gAutoZoomState: null,
  gAutoZoomUntil: 0,
  gAutoZoomPauseUntil: 0,
  rCenter: null,
  bStart: null,
  token: 0,
  gRadProt: null,
  // 13 shared internal/map references
  hikingTrailsHl: false,
  rotOrigY: 0.5,
  topo: null,
  street: null,
  sat: null,
  alptopo: null,
  vec: null,
  trails: null,
  map: null,
  tools: null,
  trk: null,
  info: null,
  prof: null
};

export function initCorePersistedState() {
  try {
    localStorage.removeItem('hike_trails');
  } catch (e) {}
  try {
    coreState.gAutoZoom = localStorage.getItem('hike_autoZoom') !== '0';
  } catch (e) {}
  try {
    coreState.hikingTrailsHl = localStorage.getItem('hike_hiking_trails_hl') === '1';
  } catch (e) {}
}

export const $ = id => document.getElementById(id);

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const rad = d => d * Math.PI / 180;

export const deg = r => r * 180 / Math.PI;

export function dist(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export const brg = b => {
  if (!Number.isFinite(b)) return '—';
  const n = ((Math.round(b) % 360) + 360) % 360;
  return n + '° ' + CARD[Math.round(n / 22.5) % 16];
};

export const fmtD = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2) + ' km';

export const fmtLL = p => p.lat.toFixed(5) + ', ' + p.lng.toFixed(5);

export const fmtT = ms => {
  const s = Math.max(0, Math.round(ms / 1000));
  return Math.floor(s / 3600) + ':' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};

export function asc(el) {
  let up = 0, dn = 0, ref = null;
  for (const e of el) {
    if (e == null) continue;
    if (ref == null) ref = e;
    if (Math.abs(e - ref) >= 3) {
      e > ref ? up += e - ref : dn += ref - e;
      ref = e;
    }
  }
  return [up, dn];
}

export function stats(pts) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += dist(pts[i - 1], pts[i]);
  const el = pts.map(p => p.alt).filter(v => v != null), [up, dn] = asc(el), a = pts[0], b = pts[pts.length - 1];
  return { d, up, dn, el, ms: a && b && a.t && b.t ? b.t - a.t : null };
}

export function setRotOrig(y) {
  coreState.rotOrigY = y;
}

export function markAutoZoom(ms = 650) {
  coreState.gAutoZoomUntil = Math.max(coreState.gAutoZoomUntil, Date.now() + ms);
}

export function toggleAutoZoom() {
  coreState.gAutoZoom = !coreState.gAutoZoom;
  try {
    localStorage.setItem('hike_autoZoom', coreState.gAutoZoom ? '1' : '0');
  } catch (e) {}
  coreState.gAutoZoomPauseUntil = 0;
}
