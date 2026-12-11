// ViaPeak — Shared Navigation State, Constants & Level 0 Pure Helpers (No internal imports)

export const CAL_HINT = 'Strelice ◄► poravnavaju kompas po 1°, OK sprema, NAZAD izlazi.';
export const DIAL_STEP = 8;
export const MPP0 = 156543.03392;
export const CSSPX = 0.0254 / 96;
export const gScalePresets = [10000, 25000, 50000, 100000];

/* --- magnetna deklinacija (WMM-2025), radi offline --- */
export const WMM = {
  e: 2025,
  g: [0,-29351.8,-1410.8,-2556.6,2951.1,1649.3,1361,-2404.1,1243.8,453.6,895,799.5,55.7,-281.1,12.1,-233.2,368.9,187.2,-138.7,-142,20.9,64.4,63.8,76.9,-115.7,-40.9,14.9,-60.7,79.5,-77,-8.8,59.3,15.8,2.5,-11.1,14.2,23.2,10.8,-17.5,2,-21.7,16.9,15,-16.8,0.9,4.6,7.8,3,-0.2,-2.5,-13.1,2.4,8.6,-8.7,-12.9,-1.3,-6.4,0.2,2,-1,-0.6,-0.9,1.5,0.9,-2.7,-3.9,2.9,-1.5,-2.5,2.4,-0.6,-0.1,-0.6,-0.1,1.1,-1,-0.2,2.6,-2,-0.2,0.3,1.2,-1.3,0.6,0.6,0.5,-0.1,-0.4,-0.2,-1.3,-0.7],
  h: [0,0,4545.4,0,-3133.6,-815.1,0,-56.6,237.5,-549.5,0,278.6,-133.9,212,-375.6,0,45.4,220.2,-122.9,43,106.1,0,-18.4,16.8,48.8,-59.8,10.9,72.7,0,-48.9,-14.4,-1,23.4,-7.4,-25.1,-2.3,0,7.1,-12.6,11.4,-9.7,12.7,0.7,-5.2,3.9,0,-24.8,12.2,8.3,-3.3,-5.2,7.2,-0.6,0.8,10,0,3.3,0,2.4,5.3,-9.1,0.4,-4.2,-3.8,0.9,-9.1,0,0,2.9,-0.6,0.2,0.5,-0.3,-1.2,-1.7,-2.9,-1.8,-2.3,0,-1.3,0.7,1,-1.4,0,0.6,-0.1,0.8,0.1,-1,0.1,0.2],
  sg: [0,12,9.7,-11.6,-5.2,-8,-1.3,-4.2,0.4,-15.6,-1.6,-2.4,-6,5.6,-7,0.6,1.4,0,0.6,2.2,0.9,-0.2,-0.4,0.9,1.2,-0.9,0.3,0.9,0,-0.1,-0.1,0.5,-0.1,-0.8,-0.8,0.8,-0.1,0.2,0,0.5,-0.1,0.3,0.2,0,0.2,0,-0.1,0.1,0.3,-0.3,0,0.3,-0.1,0.1,-0.1,0.1,0,0.1,0.1,0,-0.3,0,-0.1,-0.1,0,0,0,0,0,0,0,-0.1,0,0,-0.1,-0.1,-0.1,-0.1,0,0,0,0,0,0,0.1,0,0,0,-0.1,0,-0.1],
  sh: [0,0,-21.5,0,-27.7,-12.1,0,4,-0.3,-4.1,0,-1.1,4.1,1.6,-4.4,0,-0.5,2.2,0.4,1.7,1.9,0,0.3,-1.6,-0.4,0.9,0.7,0.9,0,0.6,0.5,-0.8,0,-1,0.6,-0.2,0,-0.2,0.5,-0.4,0.4,-0.5,-0.6,0.3,0.2,0,-0.3,0.3,-0.3,0.3,0.2,-0.1,-0.2,0.4,0.1,0,0,0,-0.2,0.1,-0.1,0.1,0,-0.1,0.2,0,0,0,0.1,0,0.1,0,0,0.1,0,0,0,0,0,0,0,-0.1,0.1,0,0,0,0,0,0,0,-0.1]
};

export const MI = {
  parking: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3"/>',
  water: '<path d="M12 3.5C9 8 6.5 10.8 6.5 14a5.5 5.5 0 0 0 11 0c0-3.2-2.5-6-5.5-10.5z"/>',
  shelter: '<path d="M3.5 11L12 4l8.5 7"/><path d="M6 10v9.5h12V10"/><path d="M10 19.5v-5h4v5"/>',
  view: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  peak: '<path d="M3 19.5l6-11 4 7 2.5-3.5 5.5 7.5z"/>',
  camp: '<path d="M3 19.5L12 5l9 14.5z"/><path d="M10 19.5l2-5 2 5"/>',
  food: '<path d="M6 3.5v6M8.5 3.5v6M11 3.5v6M6 9.5a2.5 2.5 0 0 0 5 0M8.5 12v8.5"/><path d="M17 20.5V3.5c-2 1.5-3 4-3 7h3"/>',
  bed: '<path d="M3.5 18.5v-10M3.5 15h17v3.5M20.5 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.8"/>',
  danger: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.4v.1"/>',
  aid: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
  wc: '<rect x="7" y="3.5" width="10" height="5" rx="1.5"/><path d="M5.5 10.5h13c0 4.5-2.5 7-6.5 7s-6.5-2.5-6.5-7zM9 20.5h6M12 17.5v3"/>',
  bridge: '<path d="M3 9.5h18M5.5 9.5v9M18.5 9.5v9M3 18.5h18"/><path d="M5.5 18.5C7 13 9.5 11 12 11s5 2 6.5 7.5"/>',
  fork: '<path d="M12 21v-9M12 12L6 5.5M12 12l6-6.5"/><path d="M6 9V5.5h3.5M18 9V5.5h-3.5"/>',
  photo: '<path d="M4 8h3.5l1.5-2.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  flag: '<path d="M6 21V4M6 4h11l-2.5 4 2.5 4H6"/>',
  star: '<path d="M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z"/>',
  bus: '<rect x="5" y="4" width="14" height="13" rx="2.5"/><path d="M5 11h14M8 20.5V17M16 20.5V17"/><circle cx="8.5" cy="14" r=".6"/><circle cx="15.5" cy="14" r=".6"/>',
  cave: '<path d="M3 19.5c0-8 3.5-14 9-14s9 6 9 14z"/><path d="M8.5 19.5c0-4 1.5-7 3.5-7s3.5 3 3.5 7"/>',
  other: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'
};

export const MCAT = [
  { k: 'parking', n: 'Parking', c: '#378ADD' }, { k: 'water', n: 'Voda / izvor', c: '#1D9E75' }, { k: 'shelter', n: 'Sklonište / dom', c: '#BA7517' }, { k: 'view', n: 'Vidikovac', c: '#7F77DD' }, { k: 'peak', n: 'Vrh', c: '#6D5E4B' },
  { k: 'camp', n: 'Kamp / šator', c: '#2F7D4F' }, { k: 'food', n: 'Hrana / piće', c: '#D9702A' }, { k: 'bed', n: 'Smještaj', c: '#5B6FB5' }, { k: 'danger', n: 'Opasnost', c: '#E24B4A' }, { k: 'aid', n: 'Prva pomoć', c: '#D4375B' },
  { k: 'wc', n: 'WC', c: '#4A8FA8' }, { k: 'bridge', n: 'Most / prijelaz', c: '#8A7A3B' }, { k: 'fork', n: 'Raskrsnica', c: '#A0522D' }, { k: 'photo', n: 'Fotografija', c: '#9E5BB5' }, { k: 'flag', n: 'Cilj / zastava', c: '#C2462B' },
  { k: 'star', n: 'Omiljeno', c: '#D9A21B' }, { k: 'bus', n: 'Prijevoz', c: '#3F6FD1' }, { k: 'cave', n: 'Pećina', c: '#7A6F66' }, { k: 'other', n: 'Ostalo', c: '#888780' }
];

export const navState = {
  pickCb: null,
  routeEstMs: 0,
  MK: [],
  mkDraft: null,
  navT: null,
  navLine: null,
  navLineCasing: null,
  navSnapDot: null,
  navDot: null,
  navRot: 0,
  sunOff: 0,
  sosOn: false,
  lastFix: null,
  lastSave: 0,
  hdg: 0,
  hdgAt: 0,
  lastOri: 0,
  meAlt: null,
  meAcc: null,
  rPts: [],
  rSegs: [],
  busy: false,
  rot: 0,
  rawHdg: 0,
  rawRot: 0,
  hdgOff: 0,
  calOn: false,
  gotOri: false,
  hasAbs: false,
  declOn: true,
  declDeg: 0,
  rawBuf: [],
  lastBeta: 0,
  gpsMode: false,
  walk: null,
  aimSd: null,
  calDone: false,
  calSavedOff: null,
  calTarget: null,
  calLine: null,
  calPin: null,
  calSunSt: null,
  calSkyAligned: false,
  calInitOff: 0,
  driftDeg: null,
  sensAcc: null,
  gpsDiff: 0,
  gpsBadN: 0,
  dragHoldUntil: 0,
  lastCrDeg: 0,
  lastTileRotDeg: 0,
  hdgTgt: 0,
  hdgRaf: 0,
  hdgTs: 0,
  lastHdgTxt: -1,
  mapRotAnimUntil: 0,
  gCalPillHidePerm: false,
  gCalPillHideSess: false,
  lastNavHdg: 0,
  dialSync: false,
  lastDialDeg: 0,
  tickCtx: null,
  navSoundOn: true,
  gSkyList: [],
  gSkyIdx: 0,
  oriOn: false,
  oriListenAt: 0,
  hasWebkitOri: false,
  usingRelOri: false,
  rtProfVal: 'trail',
  routeDestName: '',
  routeViaMode: false,
  gRouteTapBlockUntil: 0,
  gRouteKeepFocus: null,
  gScalePreIdx: 1,
  gRetryRoutePt: null,
  navTrk: null,
  navTrkCasing: null,
  navTrkSegs: null,
  gCarNavViewMode: '3d',
  gCarNavResumeTimer: null,
  gCarNavEngine: null,
  gCarNavRafId: 0,
  gCarNavLastSnap: null,
  gCarNavFrameCount: 0,
  arrowIcon: null,
  mkLayer: null
};

let persistedInitDone = false;

export function wmmDecl(lat, lng, date) {   // magnetna deklinacija (stepeni, istok +) po WMM-2025, radi offline
  const dt = date || new Date(), y = dt.getUTCFullYear(), dy = y + (dt - Date.UTC(y, 0, 1)) / (365 * 864e5) - WMM.e, N = 12, a = 6378.137, es = 0.00669437999014, re = 6371.2, R = Math.PI / 180;
  const sl = Math.sin(lat * R), cl = Math.cos(lat * R), rc = a / Math.sqrt(1 - es * sl * sl), xp = rc * cl, zp = rc * (1 - es) * sl, r = Math.hypot(xp, zp), pg = Math.asin(zp / r), x = Math.sin(pg), z = Math.sqrt((1 - x) * (1 + x));
  const P = [1], dP = [0], q = [1];
  for (let n = 1; n <= N; n++) for (let m = 0; m <= n; m++) { const i = n * (n + 1) / 2 + m;
    if (n === m) { const i1 = (n - 1) * n / 2 + m - 1; P[i] = z * P[i1]; dP[i] = z * dP[i1] + x * P[i1]; }
    else if (n === 1 && m === 0) { P[i] = x * P[0]; dP[i] = x * dP[0] - z * P[0]; }
    else { const i1 = (n - 2) * (n - 1) / 2 + m, i2 = (n - 1) * n / 2 + m; if (m > n - 2) { P[i] = x * P[i2]; dP[i] = x * dP[i2] - z * P[i2]; } else { const k = ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3)); P[i] = x * P[i2] - k * P[i1]; dP[i] = x * dP[i2] - z * P[i2] - k * dP[i1]; } } }
  for (let n = 1; n <= N; n++) { let i = n * (n + 1) / 2; q[i] = q[(n - 1) * n / 2] * (2 * n - 1) / n; for (let m = 1; m <= n; m++) { i = n * (n + 1) / 2 + m; q[i] = q[i - 1] * Math.sqrt((n - m + 1) * (m === 1 ? 2 : 1) / (n + m)); } }
  let bx = 0, by = 0, bz = 0; const lam = lng * R;
  for (let n = 1; n <= N; n++) { const rp = Math.pow(re / r, n + 2); for (let m = 0; m <= n; m++) { const i = n * (n + 1) / 2 + m, g = WMM.g[i] + dy * WMM.sg[i], h = WMM.h[i] + dy * WMM.sh[i], c = Math.cos(m * lam), s = Math.sin(m * lam), p = P[i] * q[i], d = -dP[i] * q[i];
    bz -= rp * (g * c + h * s) * (n + 1) * p; by += rp * (g * s - h * c) * m * p; bx -= rp * (g * c + h * s) * d; } }
  by /= Math.cos(pg); const psi = pg - lat * R, X = bx * Math.cos(psi) - bz * Math.sin(psi); return Math.atan2(by, X) / R;
}

export const norm180 = a => ((((a + 180) % 360) + 360) % 360) - 180;
export const fmtSign = n => (n > 0 ? '+' : '') + Math.round(n) + '°';
export const declTerm = () => (navState.declOn ? navState.declDeg : 0);
export const aimNote = () => (navState.aimSd == null ? '' : ' · stabilnost ±' + navState.aimSd.toFixed(1) + '°' + (navState.aimSd > 4 ? ' (drži telefon mirnije)' : ''));

export function calErr() {
  if (navState.calTarget != null) return ((navState.hdg - navState.calTarget + 540) % 360) - 180;
  if (navState.calSavedOff != null) return ((navState.hdgOff - navState.calSavedOff + 540) % 360) - 180;
  return null;
}

export const fmtS = S => Number(S).toLocaleString('en').replace(/,/g, ' ');
export const nfd = (x, n) => x.toFixed(n).replace('.', ',');
export const catOf = k => MCAT.find(c => c.k === k) || MCAT[MCAT.length - 1];
export const mkSvg = (k, sz) => '<svg viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (MI[k] || MI.other) + '</svg>';
export const mkIc = k => '<span class="mki" style="background:' + catOf(k).c + '">' + mkSvg(k, 13) + '</span>';

export function gIsCarNavActive() {
  return !!(navState.navT && navState.navT.rt && navState.navT.prof === 'car');
}

export function getArrowIcon() {
  if (!navState.arrowIcon && globalThis.L && typeof globalThis.L.divIcon === 'function') {
    navState.arrowIcon = globalThis.L.divIcon({
      className: '',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      html: '<svg class="arrow" viewBox="0 0 36 36" width="36" height="36"><path d="M18 3 L29 31 L18 24 L7 31 Z" fill="#d93025" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>'
    });
  }
  return navState.arrowIcon;
}

export function initNavPersistedState() {
  if (persistedInitDone) return;
  persistedInitDone = true;
  navState.declDeg = wmmDecl(44.2, 17.9);
  try {
    navState.hdgOff = parseFloat(localStorage.getItem('hike_hdgOff')) || 0;
    navState.declOn = localStorage.getItem('hike_decl') !== '0';
    if (navState.hdgOff && navState.declOn && localStorage.getItem('hike_declv') !== '1') {
      navState.hdgOff = Math.round((((navState.hdgOff - navState.declDeg + 540) % 360) - 180) * 10) / 10;
      localStorage.setItem('hike_hdgOff', String(navState.hdgOff));
    }   // stara korekcija je već sadržavala deklinaciju
    localStorage.setItem('hike_declv', '1');
    if (navState.hdgOff) {
      navState.calDone = true;
      navState.calSavedOff = navState.hdgOff;
    }
  } catch (e) {}
  try {
    navState.gCalPillHidePerm = localStorage.getItem('hike_cal_pill_hide') === '1';
  } catch (e) {}
  navState.lastDialDeg = navState.hdgOff;
  try {
    navState.navSoundOn = localStorage.getItem('hike_navSound') !== '0';
  } catch (e) {}
  try {
    const sp = localStorage.getItem('hike_rtProf');
    if (['trail', 'foot', 'car'].includes(sp)) navState.rtProfVal = sp;
  } catch (e) {}
}
