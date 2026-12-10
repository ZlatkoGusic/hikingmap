// ViaPeak — Search, Tracks & Recording Shared State, Constants & Level-0 Helpers (Nivo 0)

export const RECENT_PLACES_KEY = 'hike_recent_places';
export const NAME_RADS = [50, 100, 150, 250];
export const REC_COLS = [
  { name: 'Magenta', hex: '#ff2e93', edge: '#1a0610' },
  { name: 'Tirkizna', hex: '#00e5ff', edge: '#031b22' },
  { name: 'Žuta (Hi-Vis)', hex: '#ffd60a', edge: '#1c1600' },
  { name: 'Zelena (Neon)', hex: '#39ff14', edge: '#061c04' }
];

let initRecColIdx = 0;
try {
  const sc = parseInt(localStorage.getItem('hike_recCol'), 10);
  if (sc >= 0 && sc < REC_COLS.length) initRecColIdx = sc;
} catch (e) {}

let initKeepAwake = true;
try {
  initKeepAwake = localStorage.getItem('hike_awake') !== '0';
} catch (e) {}

let initAutoOled = true;
try {
  initAutoOled = localStorage.getItem('hike_autoOled') !== '0';
} catch (e) {}

export const searchState = {
  // Search results, recent place & pulse indicator
  sr: [],
  lastPlace: null,
  pulseLayer: null,
  pulseTimer: 0,

  // Local offline place index
  PL: null,
  PSEEN: new Set(),
  CELLS: new Set(),
  idxBusy: false,
  idxCancel: false,
  idxErr: '',
  idxSt: { d: 0, t: 0, f: 0, run: false },
  nameRadIdx: 1,

  // Live search request tracking & cache
  runId: 0,
  ctrls: [],
  tPh: 0,
  cache: new Map(),

  // Tracks & rename keyboard state
  trackCache: {},
  curTrack: null,
  renTrkId: null,
  renKbdOn: false,
  renKr: 0,
  renKc: 0,

  // Track recording, wake lock, power warning & OLED state
  recColIdx: initRecColIdx,
  rec: null,
  recLine: null,
  recCasing: null,
  recStartDot: null,
  wake: null,
  recLastSaveT: 0,
  keepAwake: initKeepAwake,
  bgWarnPending: false,
  bgWarnAt: 0,
  lastActAt: Date.now(),
  recPendingRecover: null,
  oledOn: false,
  oledTapT: 0,
  oledOpenAt: 0,
  autoOled: initAutoOled
};

export function parseSearchCoord(input) {
  const hm = globalThis.HikeMath;
  if (hm && typeof hm.parseSafeSearchCoord === 'function') {
    return hm.parseSafeSearchCoord(input);
  }
  if (input == null) return null;
  const rawLat = Array.isArray(input) ? input[0] : (input.lat !== undefined ? input.lat : input.latitude);
  const rawLon = Array.isArray(input) ? input[1] : (input.lng !== undefined ? input.lng : (input.lon !== undefined ? input.lon : input.longitude));
  if (rawLat == null || rawLon == null || typeof rawLat === 'boolean' || typeof rawLon === 'boolean') return null;
  const lat = parseFloat(rawLat), lon = parseFloat(rawLon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lng: lon, lon, lngLat: [lon, lat] };
}

export function parseGeoJsonCoord(coords) {
  const hm = globalThis.HikeMath;
  if (hm && typeof hm.parseGeoJsonLonLat === 'function') {
    return hm.parseGeoJsonLonLat(coords);
  }
  if (!Array.isArray(coords) || coords.length < 2) return null;
  return parseSearchCoord({ lat: coords[1], lon: coords[0] });
}

export function refPt() {
  const c = map.getCenter();
  const hm = globalThis.HikeMath;
  const res = hm && hm.resolveSearchRefPoint
    ? hm.resolveSearchRefPoint(me, c, locLock)
    : { pt: me && dist(me, c) < 5000 ? me : c };
  return res.pt || c;
}

export function nf(n) {
  return n.toLocaleString('en').replace(/,/g, ' ');
}

export function fj(url, opt, ms) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  searchState.ctrls.push(c);
  return fetch(url, { ...opt, signal: c.signal }).finally(() => clearTimeout(t));
}

export function cached(k, fn) {
  return searchState.cache.has(k)
    ? Promise.resolve(searchState.cache.get(k))
    : fn().then(v => (searchState.cache.set(k, v), v));
}

export function ok(p) {
  return p.then(v => ({ v }), () => ({ v: [], err: 1 }));
}

export function abortSearchRequests(clearTimer = true) {
  searchState.runId++;
  searchState.ctrls.forEach(c => c.abort());
  searchState.ctrls = [];
  if (clearTimer) clearTimeout(searchState.tPh);
  return searchState.runId;
}
