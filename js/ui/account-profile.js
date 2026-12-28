// ViaPeak — Local User Profile, SOS Contact, Walk Pace Sync & Safe Settings Reset (Level 1)
import { coreState } from '../core/state.js';
import { idb } from '../core/idb.js';
import { loadReturnZonePrefs } from '../core/return-zone-route-sync.js';
import { getEntitlementSnapshot } from '../core/entitlements.js';
import { t, setLangPref, getLangPref, getLang } from '../core/i18n.js';

export const PROFILE_STORAGE_KEY = 'hike_user_profile_v1';
export const TRAVEL_PLACE_KEY = 'hike_travel_place_v1';
const RZ_PREFS_KEY = 'hike_return_zone_prefs_v1';
const ALP_COUNTRIES_KEY = 'hike_off_alp_countries';
const TOPO_REGIONS_KEY = 'hike_off_topo_regions';
const VALID_PACE_MODES = ['auto', 'easy', 'std', 'fast'];

export function getTravelPlaceEnabled() {
  try { return localStorage.getItem(TRAVEL_PLACE_KEY) !== '0'; } catch (e) { return true; }
}

export function setTravelPlaceEnabled(on) {
  const next = Boolean(on);
  try { localStorage.setItem(TRAVEL_PLACE_KEY, next ? '1' : '0'); } catch (e) {}
  return next;
}

export function escHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizePhoneDisplay(raw) {
  const s = String(raw == null ? '' : raw).trim().replace(/[^\d+\s\-()]/g, '').replace(/\s+/g, ' ');
  return s.slice(0, 24).trim();
}

export function sanitizePhoneForUri(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  const hasPlus = s.startsWith('+');
  const digits = s.replace(/\D+/g, '');
  if (!digits) return '';
  return (hasPlus ? '+' : '') + digits;
}

export function sanitizeProfile(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    name: String(obj.name == null ? '' : obj.name).trim().slice(0, 32),
    sosName: String(obj.sosName == null ? '' : obj.sosName).trim().slice(0, 32),
    sosPhone: sanitizePhoneDisplay(obj.sosPhone)
  };
}

export function getUserProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return sanitizeProfile(null);
    return sanitizeProfile(JSON.parse(raw));
  } catch (e) {
    return sanitizeProfile(null);
  }
}

export function saveUserProfile(raw) {
  const clean = sanitizeProfile(raw);
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(clean));
  } catch (e) {}
  return clean;
}

export function getProfileInitials(name) {
  const clean = String(name == null ? '' : name).trim();
  if (!clean) return '';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return ([...parts[0]][0] + [...parts[1]][0]).toUpperCase();
  }
  const chars = [...parts[0]];
  return chars.slice(0, 2).join('').toUpperCase();
}

export function getWalkPaceMode() {
  const prefs = loadReturnZonePrefs();
  return VALID_PACE_MODES.includes(prefs.paceMode) ? prefs.paceMode : 'auto';
}

export function setWalkPaceMode(mode) {
  const valid = VALID_PACE_MODES.includes(mode) ? mode : 'auto';
  let prevRaw = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(RZ_PREFS_KEY) || '{}');
    if (parsed && typeof parsed === 'object') prevRaw = parsed;
  } catch (e) {}
  const base = loadReturnZonePrefs();
  const merged = { ...base, ...prevRaw, paceMode: valid };
  if (coreState.returnZoneApi && typeof coreState.returnZoneApi.setPace === 'function') {
    coreState.returnZoneApi.setPace(valid);
  }
  try {
    localStorage.setItem(RZ_PREFS_KEY, JSON.stringify(merged));
  } catch (e) {}
  return valid;
}

export function countOfflineMapsSync() {
  let count = 0;
  try {
    const alp = JSON.parse(localStorage.getItem(ALP_COUNTRIES_KEY) || '{}');
    if (alp && typeof alp === 'object') {
      count += Object.values(alp).filter(x => x && x.id).length;
    }
  } catch (e) {}
  try {
    const regs = JSON.parse(localStorage.getItem(TOPO_REGIONS_KEY) || '[]');
    if (Array.isArray(regs)) {
      count += regs.filter(r => r && r.id && Array.isArray(r.bounds) && r.bounds.length === 4).length;
    }
  } catch (e) {}
  return count;
}

export function getQuickStatsSync() {
  return {
    markers: typeof globalThis.MK !== 'undefined' && Array.isArray(globalThis.MK) ? globalThis.MK.length : 0,
    offline: countOfflineMapsSync()
  };
}

export async function countSavedTracks() {
  try {
    const keys = await idb('tracks', 'readonly', store => store.getAllKeys());
    if (!Array.isArray(keys)) return 0;
    return keys.filter(k => k !== 'cur').length;
  } catch (e) {
    return 0;
  }
}

// Preserves saved tracks, markers, offline maps, compass calibration, and hike_entitlements_v1.
export function resetProfileAndSettings({ onApplyTheme, uiState } = {}) {
  try { localStorage.removeItem(PROFILE_STORAGE_KEY); } catch (e) {}
  try {
    localStorage.setItem('hike_theme', 'day');
    localStorage.setItem('hike_awake', '1');
    localStorage.setItem('hike_autoOled', '1');
    localStorage.setItem('hike_autoZoom', '1');
    localStorage.setItem('hike_navSound', '1');
    localStorage.setItem('hike_rtProf', 'trail');
    localStorage.setItem(TRAVEL_PLACE_KEY, '1');
  } catch (e) {}
  setLangPref('auto');
  if (typeof onApplyTheme === 'function') onApplyTheme('day', true);
  if (uiState) uiState.gDispMode = 0;
  if (typeof document !== 'undefined' && document.body) document.body.classList.remove('g-sun');
  if (typeof globalThis.gKeepAwake !== 'undefined' && !globalThis.gKeepAwake && typeof globalThis.toggleKeepAwake === 'function') {
    globalThis.toggleKeepAwake();
  }
  if (typeof globalThis.gAutoOled !== 'undefined' && !globalThis.gAutoOled && typeof globalThis.toggleAutoOled === 'function') {
    globalThis.toggleAutoOled();
  }
  if (typeof globalThis.gAutoZoom !== 'undefined' && !globalThis.gAutoZoom && typeof globalThis.toggleAutoZoom === 'function') {
    globalThis.toggleAutoZoom();
  }
  if (typeof globalThis.navSoundOn !== 'undefined' && !globalThis.navSoundOn) {
    globalThis.navSoundOn = true;
    const muteBtn = typeof document !== 'undefined' ? document.getElementById('navMuteBtn') : null;
    if (muteBtn) { muteBtn.classList.remove('muted'); muteBtn.dataset.sound = 'on'; }
  }
  if (typeof globalThis.setRouteProfile === 'function') {
    globalThis.setRouteProfile('trail', false);
  } else if (typeof globalThis.rtProfVal !== 'undefined') {
    globalThis.rtProfVal = 'trail';
  }
  setWalkPaceMode('auto');
}

export function collectAccountMainState(tracksCount, clearArmed, uiState) {
  const statsSync = getQuickStatsSync();
  const hasRec = typeof rec !== 'undefined' && !!rec;
  let recInfo = null;
  if (hasRec) {
    const dTxt = typeof fmtD === 'function' && typeof stats === 'function' ? fmtD(stats(rec.pts).d) : '0 m';
    const tTxt = typeof fmtT === 'function' && typeof recElapsed === 'function' ? fmtT(recElapsed()) : '00:00';
    const col = typeof recColor === 'function' ? recColor() : { hex: '#e11d48', name: 'Red' };
    recInfo = { paused: !!rec.paused, meta: dTxt + ' · ' + tTxt, hex: col.hex, colName: col.name };
  }
  const actTool = typeof HikeMath !== 'undefined' && typeof HikeMath.getActiveToolLabel === 'function'
    ? HikeMath.getActiveToolLabel({
        mode: typeof mode !== 'undefined' ? mode : null,
        pickCb: !uiState.gMarkMode && typeof pickCb !== 'undefined' && !!pickCb,
        markMode: false,
        objPick: uiState.gObjPick,
        calOn: typeof calOn !== 'undefined' && !!calOn
      })
    : '';
  const hasNav = typeof navT !== 'undefined' && !!navT;
  const offSub = typeof offMenuSubtitle === 'function' ? offMenuSubtitle() : t('layer.alptopo.name');
  const compassSub = (typeof mapRot !== 'undefined' && mapRot ? t('acc.compassHeading') : t('acc.compassNorth')) +
    (typeof hdgOff !== 'undefined' && hdgOff && typeof fmtSign === 'function' ? ' · ' + fmtSign(hdgOff) : '');
  return {
    profile: getUserProfile(),
    tracksCount,
    markersCount: statsSync.markers,
    offlineCount: statsSync.offline,
    recInfo,
    navTitle: hasNav ? (navT.name || t('acc.navActiveFallback')) : '',
    toolLabel: uiState.gMarkMode ? t('acc.toolAddingPin') : (actTool || ''),
    offSub,
    compassSub,
    langPref: getLangPref(),
    lang: getLang(),
    rtProf: typeof rtProfVal !== 'undefined' ? rtProfVal : 'trail',
    paceMode: getWalkPaceMode(),
    autoZoom: typeof gAutoZoom !== 'undefined' ? !!gAutoZoom : true,
    navSound: typeof navSoundOn !== 'undefined' ? !!navSoundOn : true,
    travelPlace: getTravelPlaceEnabled(),
    keepAwake: typeof gKeepAwake !== 'undefined' ? !!gKeepAwake : true,
    autoOled: typeof gAutoOled !== 'undefined' ? !!gAutoOled : true,
    entitlement: getEntitlementSnapshot(),
    clearArmed
  };
}
