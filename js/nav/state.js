// ViaPeak — Shared Navigation State, Constants & Level 0 Pure Helpers
import { t } from '../core/i18n.js';

export const CAL_HINT = 'Strelice ◄► poravnavaju kompas po 1°, OK sprema, NAZAD izlazi.';
export const DIAL_STEP = 8;
export const MPP0 = 156543.03392;
export const CSSPX = 0.0254 / 96;
export const gScalePresets = [10000, 25000, 50000, 100000];

/* --- magnetna deklinacija (WMM-2025), zajednički izvor u js/math/bearing-calc.js --- */
export const WMM = globalThis.HikeMath ? globalThis.HikeMath.WMM : null;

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
  routeDeepOpen: false,
  routeStatusMsg: '',
  routeStatusOk: false,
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

export function wmmDecl(lat, lng, date) {
  return globalThis.HikeMath && typeof globalThis.HikeMath.wmmDecl === 'function'
    ? globalThis.HikeMath.wmmDecl(lat, lng, date)
    : 0;
}

export const norm180 = a => ((((a + 180) % 360) + 360) % 360) - 180;
export const fmtSign = n => (n > 0 ? '+' : '') + Math.round(n) + '°';
export const declTerm = () => (navState.declOn ? navState.declDeg : 0);
export const aimNote = () => (navState.aimSd == null ? '' : t('comp.aimStability', { sd: navState.aimSd.toFixed(1) }) + (navState.aimSd > 4 ? t('comp.aimSteady') : ''));

export function calErr() {
  if (navState.calTarget != null) return ((navState.hdg - navState.calTarget + 540) % 360) - 180;
  if (navState.calSavedOff != null) return ((navState.hdgOff - navState.calSavedOff + 540) % 360) - 180;
  return null;
}

export const fmtS = S => Number(S).toLocaleString('en').replace(/,/g, ' ');
export const nfd = (x, n) => x.toFixed(n).replace('.', ',');
export const catOf = k => {
  const hm = globalThis.HikeMath;
  if (hm && typeof hm.getMarkerCategory === 'function' && typeof hm.getMarkerColor === 'function') {
    const c = hm.getMarkerCategory(k);
    const col = hm.getMarkerColor(c.defaultColor, c.id);
    return { k: c.id, n: c.label, c: col.day, colorId: c.defaultColor };
  }
  return MCAT.find(c => c.k === k) || MCAT[MCAT.length - 1];
};
export const mkSvg = (k, sz) => {
  const key = k === 'hazard' ? 'danger' : (k === 'junction' ? 'fork' : (k === 'pin' ? 'other' : k));
  return '<svg viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (MI[key] || MI.other) + '</svg>';
};
export const mkIc = k => {
  const c = catOf(k);
  return '<span class="mki" data-mcolor="' + (c.colorId || 'amber') + '">' + mkSvg(c.k, 13) + '</span>';
};

export function gIsCarNavActive() {
  return !!(navState.navT && navState.navT.rt && navState.navT.prof === 'car');
}

export function getArrowIcon() {
  if (!navState.arrowIcon && globalThis.L && typeof globalThis.L.divIcon === 'function') {
    navState.arrowIcon = globalThis.L.divIcon({
      className: '',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      html: '<svg class="arrow" viewBox="0 0 36 36" width="36" height="36"><path d="M18 3 L29 31 L18 24 L7 31 Z" fill="none" stroke="rgba(15,23,42,.48)" stroke-width="5" stroke-linejoin="round"/><path d="M18 3 L29 31 L18 24 L7 31 Z" fill="#d93025" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>'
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
