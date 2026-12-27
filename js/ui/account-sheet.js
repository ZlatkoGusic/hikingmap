// ViaPeak — Touch Account, Profile, Settings & Privacy Sheet Controller (Level 5)
import { coreState } from '../core/state.js';
import { uiState, gBeep } from './state.js';
import { gOpenInstallApp } from './platform.js';
import { gUpdateCross } from './hud-bar.js';
import { gMenuClose, gTickHud } from './hud.js';
import { gSetTouchMode } from './touch-mode.js';
import {
  getUserProfile,
  saveUserProfile,
  getWalkPaceMode,
  setWalkPaceMode,
  getQuickStatsSync,
  countSavedTracks,
  resetProfileAndSettings
} from './account-profile.js';
import {
  renderAccountMain,
  renderAccountProfileView,
  renderAccountPrivacyView
} from './account-views.js';

let _view = 'main';
let _tracksCount = 0;
let _clearArmed = false;
let _clearTimer = 0;
let _resetArmed = false;
let _resetTimer = 0;
let _resetDone = false;
let _bound = false;
let _onApplyTheme = () => {};
let _onOpenLayersMenu = () => {};
let _onOpenCalRoot = () => {};

export function bindAccountSheetHandlers(handlers = {}) {
  if (typeof handlers.onApplyTheme === 'function') _onApplyTheme = handlers.onApplyTheme;
  if (typeof handlers.onOpenLayersMenu === 'function') _onOpenLayersMenu = handlers.onOpenLayersMenu;
  if (typeof handlers.onOpenCalRoot === 'function') _onOpenCalRoot = handlers.onOpenCalRoot;
}

function getSheetEl() {
  return typeof $ === 'function' ? $('vpAccountSheet') : document.getElementById('vpAccountSheet');
}

function clearTimers() {
  if (_clearTimer) { clearTimeout(_clearTimer); _clearTimer = 0; }
  if (_resetTimer) { clearTimeout(_resetTimer); _resetTimer = 0; }
  _clearArmed = false;
  _resetArmed = false;
}

function collectMainState() {
  const statsSync = getQuickStatsSync();
  const hasRec = typeof rec !== 'undefined' && !!rec;
  let recInfo = null;
  if (hasRec) {
    const dTxt = typeof fmtD === 'function' && typeof stats === 'function' ? fmtD(stats(rec.pts).d) : '0 m';
    const tTxt = typeof fmtT === 'function' && typeof recElapsed === 'function' ? fmtT(recElapsed()) : '00:00';
    const col = typeof recColor === 'function' ? recColor() : { hex: '#e11d48', name: 'Crvena' };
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
  const offSub = typeof offMenuSubtitle === 'function' ? offMenuSubtitle() : 'Alpska Topo';
  const compassSub = (typeof mapRot !== 'undefined' && mapRot ? 'Po smjeru' : 'Po sjeveru') +
    (typeof hdgOff !== 'undefined' && hdgOff && typeof fmtSign === 'function' ? ' · ' + fmtSign(hdgOff) : '');

  return {
    profile: getUserProfile(),
    tracksCount: _tracksCount,
    markersCount: statsSync.markers,
    offlineCount: statsSync.offline,
    recInfo,
    navTitle: hasNav ? (navT.name || 'Aktivna ruta') : '',
    toolLabel: uiState.gMarkMode ? 'Dodavanje markera' : (actTool || ''),
    offSub,
    compassSub,
    rtProf: typeof rtProfVal !== 'undefined' ? rtProfVal : 'trail',
    paceMode: getWalkPaceMode(),
    autoZoom: typeof gAutoZoom !== 'undefined' ? !!gAutoZoom : true,
    navSound: typeof navSoundOn !== 'undefined' ? !!navSoundOn : true,
    keepAwake: typeof gKeepAwake !== 'undefined' ? !!gKeepAwake : true,
    autoOled: typeof gAutoOled !== 'undefined' ? !!gAutoOled : true,
    clearArmed: _clearArmed
  };
}

export function renderAccountSheet(preserveScroll = true) {
  const el = getSheetEl();
  if (!el || !uiState.gAccountOpen) return;
  const oldBody = preserveScroll ? el.querySelector('.vp-acc-body') : null;
  const savedScroll = oldBody ? oldBody.scrollTop : 0;

  if (_view === 'profile') el.innerHTML = renderAccountProfileView(getUserProfile(), false);
  else if (_view === 'privacy') el.innerHTML = renderAccountPrivacyView(_resetArmed, _resetDone);
  else el.innerHTML = renderAccountMain(collectMainState());

  el.querySelectorAll('.vp-acc-sw-dot[data-rec-hex]').forEach(dot => {
    dot.style.backgroundColor = dot.dataset.recHex || '';
  });

  if (preserveScroll && savedScroll > 0) {
    const newBody = el.querySelector('.vp-acc-body');
    if (newBody) newBody.scrollTop = savedScroll;
  }
}

export function isAccountSheetOpen() {
  return !!uiState.gAccountOpen;
}

export function closeAccountSheet(syncHud = true) {
  if (!uiState.gAccountOpen) return false;
  uiState.gAccountOpen = false;
  _view = 'main';
  _resetDone = false;
  clearTimers();
  const el = getSheetEl();
  if (el) {
    if (document.activeElement && el.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    el.hidden = true;
  }
  if (syncHud) { gUpdateCross(); gTickHud(); }
  return true;
}

export function openAccountSheet() {
  bindEventsOnce();
  if ($('gMenu') && $('gMenu').classList.contains('on')) gMenuClose();
  if (typeof sheet === 'function') sheet();
  if (typeof closeSearch === 'function') closeSearch();
  if (typeof gCloseMarkerTool === 'function') gCloseMarkerTool();
  if (typeof gCloseRoutePlanTool === 'function') gCloseRoutePlanTool();
  if (coreState.returnZoneApi && coreState.returnZoneApi.isCardOpen()) coreState.returnZoneApi.close();
  if (typeof info !== 'undefined' && info) info.innerHTML = '';
  if (typeof prof !== 'undefined' && prof) prof.style.display = 'none';
  const ip = $('ip');
  if (ip) { ip.style.display = 'none'; ip.classList.remove('open', 'route-dock'); }
  if (typeof calOn !== 'undefined' && calOn && typeof calToggle === 'function') calToggle(false);

  uiState.gAccountOpen = true;
  _view = 'main';
  _resetDone = false;
  clearTimers();
  const el = getSheetEl();
  if (el) el.hidden = false;
  renderAccountSheet(false);
  gUpdateCross();
  gTickHud();
  countSavedTracks().then(cnt => {
    if (cnt !== _tracksCount) {
      _tracksCount = cnt;
      if (uiState.gAccountOpen && _view === 'main') renderAccountSheet(true);
    }
  });
}

export function toggleAccountSheet(force) {
  const want = force == null ? !uiState.gAccountOpen : !!force;
  if (want) { gBeep(true); openAccountSheet(); }
  else { gBeep(false); closeAccountSheet(true); }
}

export function handleAccountSheetBack() {
  if (!uiState.gAccountOpen) return false;
  if (_view !== 'main') {
    _view = 'main';
    _resetDone = false;
    clearTimers();
    renderAccountSheet(false);
    gUpdateCross();
    return true;
  }
  closeAccountSheet(true);
  return true;
}

function handleAction(btn) {
  const act = btn.dataset.accAct;
  if (!act) return;
  gBeep(true);
  if (act === 'open-profile') { _view = 'profile'; clearTimers(); renderAccountSheet(false); return; }
  if (act === 'open-privacy') { _view = 'privacy'; _resetDone = false; clearTimers(); renderAccountSheet(false); return; }
  if (act === 'back-main') { _view = 'main'; _resetDone = false; clearTimers(); renderAccountSheet(false); return; }
  if (act === 'quick-rec') { closeAccountSheet(true); if (typeof rec !== 'undefined' && rec) recAskStop(); else recAskStart(); return; }
  if (act === 'quick-sun') { closeAccountSheet(true); sunOpen(0); return; }
  if (act === 'quick-sos') { closeAccountSheet(true); sosOpen(); return; }
  if (act === 'rec-stop') { closeAccountSheet(true); recAskStop(); return; }
  if (act === 'rec-pause') { recTogglePause(); renderAccountSheet(true); return; }
  if (act === 'rec-color') { recNextColor(); renderAccountSheet(true); return; }
  if (act === 'rec-discard') { closeAccountSheet(true); recAskDiscard(); return; }
  if (act === 'nav-stop') { closeAccountSheet(true); navAskStop(); return; }
  if (act === 'tool-exit') {
    if (uiState.gMarkMode) { uiState.gMarkMode = false; uiState.gMarkDraftPaused = false; if (typeof mkDraft !== 'undefined') mkDraft = null; }
    if (typeof mode !== 'undefined') mode = null;
    if (typeof pickCb !== 'undefined') pickCb = null;
    uiState.gObjPick = false;
    if (typeof calOn !== 'undefined' && calOn) calToggle(false);
    if (typeof resetTools === 'function') resetTools();
    closeAccountSheet(true);
    return;
  }
  if (act === 'open-layers') { closeAccountSheet(false); _onOpenLayersMenu(); return; }
  if (act === 'open-offline') { closeAccountSheet(true); offOpen(); return; }
  if (act === 'open-cal') { closeAccountSheet(false); _onOpenCalRoot(); return; }
  if (act === 'open-backup') { closeAccountSheet(true); backupOpen(); return; }
  if (act === 'install-app') { closeAccountSheet(true); gOpenInstallApp(); return; }
  if (act === 'toggle-autozoom') { toggleAutoZoom(); renderAccountSheet(true); return; }
  if (act === 'toggle-navsound') { toggleNavSound(); renderAccountSheet(true); return; }
  if (act === 'toggle-awake') { toggleKeepAwake(); renderAccountSheet(true); return; }
  if (act === 'toggle-oled') { toggleAutoOled(); renderAccountSheet(true); return; }
  if (act === 'toggle-fs') { if (typeof gToggleFs === 'function') gToggleFs(); setTimeout(() => renderAccountSheet(true), 80); return; }
  if (act === 'clear-drawings') {
    if (!_clearArmed) {
      _clearArmed = true;
      if (_clearTimer) clearTimeout(_clearTimer);
      _clearTimer = setTimeout(() => { _clearArmed = false; _clearTimer = 0; renderAccountSheet(true); }, 4000);
      renderAccountSheet(true);
      return;
    }
    clearTimers();
    if (typeof clearDrawings === 'function') clearDrawings();
    closeAccountSheet(true);
    return;
  }
  if (act === 'reset-settings') {
    if (!_resetArmed) {
      _resetArmed = true;
      _resetDone = false;
      if (_resetTimer) clearTimeout(_resetTimer);
      _resetTimer = setTimeout(() => { _resetArmed = false; _resetTimer = 0; renderAccountSheet(true); }, 4500);
      renderAccountSheet(true);
      return;
    }
    clearTimers();
    resetProfileAndSettings({ onApplyTheme: _onApplyTheme, uiState });
    _resetDone = true;
    renderAccountSheet(true);
  }
}

function bindEventsOnce() {
  if (_bound) return;
  const el = getSheetEl();
  if (!el) return;
  _bound = true;
  el.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!t || !el.contains(t)) return;
    if (t.dataset.accTheme) {
      gBeep(true);
      _onApplyTheme(t.dataset.accTheme, true);
      renderAccountSheet(true);
      return;
    }
    if (t.dataset.accDisp != null) {
      gBeep(true);
      uiState.gDispMode = Number(t.dataset.accDisp) === 1 ? 1 : 0;
      document.body.classList.toggle('g-sun', uiState.gDispMode === 1);
      renderAccountSheet(true);
      return;
    }
    if (t.dataset.accRtprof) {
      gBeep(true);
      if (typeof setRouteProfile === 'function') setRouteProfile(t.dataset.accRtprof, false);
      renderAccountSheet(true);
      return;
    }
    if (t.dataset.accPace) {
      gBeep(true);
      setWalkPaceMode(t.dataset.accPace);
      renderAccountSheet(true);
      return;
    }
    if (t.dataset.accTouch != null) {
      const wantTouch = t.dataset.accTouch === '1';
      if (!wantTouch) { closeAccountSheet(false); gSetTouchMode(false); }
      else if (!uiState.gTouchMode) { gSetTouchMode(true); renderAccountSheet(true); }
      return;
    }
    handleAction(t);
  });
  el.addEventListener('submit', (e) => {
    const form = e.target && e.target.closest ? e.target.closest('[data-acc-form="profile"]') : null;
    if (!form) return;
    e.preventDefault();
    gBeep(true);
    const fd = new FormData(form);
    saveUserProfile({ name: fd.get('name'), sosName: fd.get('sosName'), sosPhone: fd.get('sosPhone') });
    _view = 'main';
    renderAccountSheet(false);
  });
}
