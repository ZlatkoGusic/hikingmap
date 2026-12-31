// ViaPeak — Shared UI State, Constants & Level 0 Helpers
import { coreState } from '../core/state.js';
import { t, onLangChange } from '../core/i18n.js';

export const gRadRows = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['CLR', '0', '⌫'],
  ['NACRTAJ', 'NACRTAJ', 'NACRTAJ']
];

export const WX_MODELS_UI = [
  { id: 'prosjek', label: '' },
  { id: 'icon_seamless', label: 'ICON' },
  { id: 'ecmwf_ifs025', label: 'ECMWF' },
  { id: 'chmi_aladin_seamless', label: 'ALADIN' }
];

export const WX_DAYS_FULL = [];
export const WX_DAYS_SHORT = [];

export const WX_TEMP_STOPS = [
  { t: -15, c: [30, 58, 138] },
  { t: 0, c: [59, 130, 246] },
  { t: 10, c: [34, 197, 94] },
  { t: 20, c: [234, 179, 8] },
  { t: 28, c: [249, 115, 22] },
  { t: 35, c: [239, 68, 68] },
  { t: 42, c: [127, 29, 29] }
];

export const gWxPlaceCache = {};

export const gKbdRows = [
  ['A', 'B', 'C', 'Č', 'Ć', 'D', 'Đ', 'E'],
  ['F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'],
  ['N', 'O', 'P', 'Q', 'R', 'S', 'Š', 'T'],
  ['U', 'V', 'W', 'X', 'Y', 'Z', 'Ž', '-'],
  ['0', '1', '2', '3', '4', '5', '6', '7'],
  ['8', '9', '.', ',', '␣', '⌫', 'CLR', 'GO']
];
export const gKbdCols = gKbdRows[0].length;

export const gDispNames = ['Standard', 'Sunlight (contrast)'];

export function syncWxDays() {
  const full = t('wx.daysFull').split(',');
  const short = t('wx.daysShort').split(',');
  if (full.length === 7) WX_DAYS_FULL.splice(0, WX_DAYS_FULL.length, ...full);
  if (short.length === 7) WX_DAYS_SHORT.splice(0, WX_DAYS_SHORT.length, ...short);
  gDispNames.splice(0, gDispNames.length, t('disp.standard'), t('disp.sun'));
  if (WX_MODELS_UI[0]) WX_MODELS_UI[0].label = t('wx.modelAvg');
}
syncWxDays();
onLangChange(syncWxDays);

// Populated in-place at runtime (no top-level references to defer layer globals)
export const gLayers = [];

// 62 mutable UI state properties (gRenKbdOn/gRenKr/gRenKc belong to app-search.js)
export const uiState = {
  gTouchMode: true,
  gStack: [],
  gIdx: 0,
  gLayIdx: 0,
  gSheetIdx: 0,
  gObjPick: false,
  gDispMode: 0,
  gSosHintUntil: 0,
  gNavExitUntil: 0,
  gTrkClearUntil: 0,
  gRotHintUntil: 0,
  gSnapMk: null,
  gSnapTrk: null,
  gSnapRtIdx: null,
  gSnapAltIdx: null,
  gSnapRouteOpen: false,
  gSnapCool: 0,
  gReturnMenu: null,
  gKbdOn: true,
  gSearchZone: 'kbd',
  gSearchPrevZone: 'kbd',
  gCatIdx: 0,
  gActiveQuickCat: '',
  gKr: 0,
  gKc: 0,
  gMkKbdOn: false,
  gMkKr: 0,
  gMkKc: 0,
  gRadOn: false,
  gRadStr: '500',
  gRadR: 4,
  gRadC: 0,
  gRadCenter: null,
  gWxOn: false,
  gWxModel: 'prosjek',
  gWxZone: 'chart',
  gWxModelFocus: 0,
  gWxUnbindWin: null,
  gWxRaw: null,
  gWxData: [],
  gWxSunMap: {},
  gWxIdx: 0,
  gWxNowIdx: 0,
  gWxReqId: 0,
  gWxPlaceReqId: 0,
  gWxActiveLine: false,
  gWxHideTimer: null,
  gWxIconUid: 0,
  gWxLastLL: null,
  gWxLastFetchMs: 0,
  gThemeId: 'day',
  gThemePref: 'day',
  gMarkMode: false,
  gMarkDraftPaused: false,
  gMenuSlideBlockUntil: 0,
  gOkSlideBlockUntil: 0,
  gNavRulerMode: false,
  gMenuCrossPt: null,
  gMenuPinMk: null,
  gLastOkDownPt: null,
  gLastMenuKey: '',
  gSlideHoverIdx: -1,
  gVpMovedSincePick: false,
  gAccountOpen: false,
  gReturnAccount: false
};

let persistedInitDone = false;

export function initUiPersistedState() {
  if (persistedInitDone) return;
  persistedInitDone = true;
  try {
    const hm = globalThis.HikeMath;
    const savedTheme = localStorage.getItem('hike_theme');
    const prefersDark = Boolean(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    uiState.gThemePref = (hm && typeof hm.resolveThemePref === 'function')
      ? hm.resolveThemePref(savedTheme)
      : (savedTheme === 'auto' || savedTheme === 'night' ? savedTheme : 'day');
    uiState.gThemeId = (hm && typeof hm.resolveInitialThemeId === 'function')
      ? hm.resolveInitialThemeId(savedTheme, prefersDark)
      : (uiState.gThemePref === 'auto' ? (prefersDark ? 'night' : 'day') : uiState.gThemePref);
    const savedTouch = localStorage.getItem('hike_touch');
    uiState.gTouchMode = (hm && typeof hm.resolveInitialGloveMode === 'function')
      ? !hm.resolveInitialGloveMode(savedTouch)
      : savedTouch !== '0';
  } catch (e) {
    uiState.gThemePref = 'day';
    uiState.gThemeId = 'day';
  }
}

export function gHaptic(mode = 'tap') {
  try {
    if (navigator.vibrate) {
      navigator.vibrate(mode === 'sos' ? [30, 35, 30] : mode === 'ok' ? 18 : 12);
    } else if ($('gHapL')) {
      $('gHapL').click();
    }
  } catch (e) {}
}

export function gBeep(strong = false) {
  gHaptic(strong ? 'ok' : 'tap');
  calTick(strong);
}

export function gAimActive() {
  return !!(pickCb || mode || uiState.gObjPick ||
    (typeof gIsMarkerRelocating === 'function' && gIsMarkerRelocating()) ||
    (coreState.returnZoneApi && coreState.returnZoneApi.isPickingBase()));
}

export function gCrossLatLng() {
  const sz = map.getSize();
  return map.containerPointToLatLng(L.point(sz.x / 2, sz.y / 2));
}

export function gViewAtCross(ll, z, anim = false, extraOpts = null) {
  const curZ = map && typeof map.getZoom === 'function' ? Number(map.getZoom()) : 14;
  const rawZ = z != null ? Number(z) : curZ;
  const tz = Number.isFinite(rawZ) ? rawZ : (Number.isFinite(curZ) ? curZ : 14);
  const opts = extraOpts ? Object.assign({ animate: anim }, extraOpts) : { animate: anim };
  map.setView(ll, tz, opts);
}

export function isIpOpen(ipEl = null) {
  const el = ipEl || (typeof $ === 'function' ? $('ip') : (typeof document !== 'undefined' ? document.getElementById('ip') : null));
  if (!el || el.style.display === 'none') return false;
  return el.classList.contains('open') || el.style.display === 'block';
}

export function gOverlayBlocksStatus() {
  const ip = $('ip');
  return $('gMenu').classList.contains('on')
    || uiState.gAccountOpen
    || (typeof gHorizOn !== 'undefined' && gHorizOn)
    || $('sheet').style.display === 'block'
    || $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block'
    || calOn
    || (isIpOpen(ip) && (ip.classList.contains('route-dock') || ip.classList.contains('vp-host')));
}

export function gClearMenuPin() {
  uiState.gMenuCrossPt = null;
  if (uiState.gMenuPinMk) {
    try { map.removeLayer(uiState.gMenuPinMk); } catch (e) {}
    uiState.gMenuPinMk = null;
  }
}

export function gSrItems() {
  return [...$('sr').querySelectorAll('.item')].filter(el => el.offsetParent !== null);
}

export function gQuickCatBtns() {
  return [...$('gQuickCats').querySelectorAll('button')];
}

function isVisibleFocusable(el) {
  if (!el || el.disabled) return false;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return false;
  if (el.offsetParent === null) return false;
  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
  return !cs || (cs.display !== 'none' && cs.visibility !== 'hidden');
}

export function gSheetItems() {
  if ($('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block') return gSrItems();
  if ($('sheet').style.display === 'block') return [...$('sheet').querySelectorAll($('mkC') ? 'button:not(.icb)' : 'button')].filter(isVisibleFocusable);
  const ipEl = $('ip');
  if (isIpOpen(ipEl)) {
    if (ipEl.classList.contains('vp-host')) {
      const isRouteTo = Boolean($('info').querySelector('[data-vp-tool="route-to"]'));
      const isMarkerSheet = Boolean($('info').querySelector('.vp-card[data-vp-tool="marker"]:not([data-vp-stage="relocate"])'));
      if (!isRouteTo && !isMarkerSheet && !ipEl.classList.contains('vp-expanded')) return [];
      const sel = isRouteTo
        ? 'button:not(.vp-head), button.vp-rt-head'
        : (isMarkerSheet ? 'button:not(.vp-head), button.vp-mk-head' : 'button:not(.vp-head)');
      const btns = [...$('info').querySelectorAll(sel)].filter(isVisibleFocusable);
      if (isRouteTo || isMarkerSheet || $('info').querySelector('[data-vp-tool="radius"], [data-vp-tool="marker"], [data-vp-tool="route-plan"], [data-vp-tool="point-info"], [data-vp-tool="bearing"], [data-vp-tool="measure"], [data-vp-tool="return-zone"]')) return btns;
      return [...btns.filter(b => b.classList.contains('vp-act')), ...btns.filter(b => !b.classList.contains('vp-act'))];
    }
    const btns = [...$('info').querySelectorAll('button')].filter(isVisibleFocusable);
    return [...btns.filter(b => !b.classList.contains('rtUndo')), ...btns.filter(b => b.classList.contains('rtUndo'))];
  }
  return [];
}

export function gSheetHighlight(delta = 0) {
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const navRz = $('navRzBtn');
  const keepNavRz = Boolean(!uiState.gTouchMode && document.body.classList.contains('nav-on') && navRz && navRz.classList.contains('gFocus') && !navRz.classList.contains('hide') && !navRz.classList.contains('is-blocked'));
  document.querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus'));
  if (uiState.gTouchMode) return;
  if (sbOpen && uiState.gSearchZone !== 'sr') return;
  const items = gSheetItems();
  if (!items.length) { uiState.gSheetIdx = 0; if (keepNavRz) navRz.classList.add('gFocus'); return; }
  uiState.gSheetIdx = (uiState.gSheetIdx + delta + items.length) % items.length;
  const el = items[uiState.gSheetIdx];
  el.classList.add('gFocus');
  const vpBody = el.closest ? el.closest('.vp-body') : null;
  if (vpBody) {
    const vr = vpBody.getBoundingClientRect(), er = el.getBoundingClientRect();
    if (er.top < vr.top) vpBody.scrollTop -= (vr.top - er.top) + 6;
    else if (er.bottom > vr.bottom) vpBody.scrollTop += (er.bottom - vr.bottom) + 6;
  }
  const box = el.closest('#sheet, #sr, #ip');
  if (box) {
    if (box.id === 'ip' && box.classList.contains('vp-host') && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const br = box.getBoundingClientRect(), er = el.getBoundingClientRect();
    if (er.top < br.top) box.scrollTop -= (br.top - er.top) + 6;
    else if (er.bottom > br.bottom) box.scrollTop += (er.bottom - br.bottom) + 6;
  }
}

export function gVpMarkGloveMoved() {
  const ipEl = $('ip');
  if (!uiState.gTouchMode && isIpOpen(ipEl) && ipEl.classList.contains('vp-host') && !ipEl.classList.contains('vp-expanded')) {
    uiState.gVpMovedSincePick = true;
  }
}

export function gVpTryGloveExpand() {
  if (uiState.gTouchMode) return false;
  if (typeof gIsMarkerRelocating === 'function' && gIsMarkerRelocating()) {
    if (typeof gConfirmMarkerRelocate === 'function') gConfirmMarkerRelocate();
    return true;
  }
  if (uiState.gVpMovedSincePick) return false;
  const ipEl = $('ip');
  if (!isIpOpen(ipEl) || !ipEl.classList.contains('vp-host') || ipEl.classList.contains('vp-expanded')) return false;
  const headBtn = $('info') ? $('info').querySelector('button.vp-head') : null;
  if (!headBtn) return false;
  uiState.gSheetIdx = 0;
  headBtn.click();
  gSheetHighlight(0);
  return true;
}
