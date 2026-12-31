// ViaPeak — Touch Account, Profile, Settings & Privacy Sheet Controller (Level 5)
import { coreState } from '../core/state.js';
import { uiState, gBeep } from './state.js';
import { gOpenInstallApp } from './platform.js';
import { gUpdateCross } from './hud-bar.js';
import { gMenuClose, gTickHud } from './hud.js';
import { gSetTouchMode } from './touch-mode.js';
import {
  saveUserProfile,
  setWalkPaceMode,
  countSavedTracks,
  resetProfileAndSettings,
  getTravelPlaceEnabled,
  setTravelPlaceEnabled,
  collectAccountMainState
} from './account-profile.js';
import { renderAccountMain, renderAccountPrivacyView } from './account-views.js';
import { renderAccountHubView } from './account-hub-view.js';
import { renderAccountPlanView } from './account-plan-view.js';
import { renderAccountLangView } from './account-lang-view.js';
import {
  resetAuthUiState,
  handleAccountAuthAction,
  handleAccountAuthSubmit
} from './account-auth-view.js';
import { handleAccountSyncAction } from './account-sync-view.js';
import { onAuthChange } from '../core/auth.js';
import { onSyncChange } from '../core/sync.js';
import { setLangPref, onLangChange } from '../core/i18n.js';

let _view = 'main';
let _prevView = 'main';
let _tracksCount = 0;
let _clearArmed = false;
let _clearTimer = 0;
let _resetArmed = false;
let _resetTimer = 0;
let _resetDone = false;
let _profileSaved = false;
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

export function renderAccountSheet(preserveScroll = true) {
  const el = getSheetEl();
  if (!el || !uiState.gAccountOpen) return;
  const oldBody = preserveScroll ? el.querySelector('.vp-acc-body') : null;
  const savedScroll = oldBody ? oldBody.scrollTop : 0;

  if (_view === 'account') el.innerHTML = renderAccountHubView(collectAccountMainState(_tracksCount, _clearArmed, uiState), _profileSaved);
  else if (_view === 'privacy') el.innerHTML = renderAccountPrivacyView(_resetArmed, _resetDone);
  else if (_view === 'plan') el.innerHTML = renderAccountPlanView();
  else if (_view === 'lang') el.innerHTML = renderAccountLangView();
  else el.innerHTML = renderAccountMain(collectAccountMainState(_tracksCount, _clearArmed, uiState));

  el.querySelectorAll('.vp-acc-sw-dot[data-rec-hex]').forEach(dot => {
    dot.style.backgroundColor = dot.dataset.recHex || '';
  });

  const newBody = el.querySelector('.vp-acc-body');
  if (newBody) newBody.scrollTop = preserveScroll && savedScroll > 0 ? savedScroll : 0;
}

export function isAccountSheetOpen() {
  return !!uiState.gAccountOpen;
}

export function getAccountSheetView() {
  return _view;
}

export function closeAccountSheet(syncHud = true) {
  if (!uiState.gAccountOpen) return false;
  uiState.gAccountOpen = false;
  _view = 'main';
  _prevView = 'main';
  _resetDone = false;
  _profileSaved = false;
  clearTimers();
  resetAuthUiState();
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
  uiState.gReturnAccount = false;
  _view = 'main';
  _prevView = 'main';
  _resetDone = false;
  _profileSaved = false;
  clearTimers();
  const el = getSheetEl();
  if (el) el.hidden = false;
  renderAccountSheet(false);
  gUpdateCross();
  gTickHud();
  countSavedTracks().then(cnt => {
    if (cnt !== _tracksCount) {
      _tracksCount = cnt;
      if (uiState.gAccountOpen && (_view === 'main' || _view === 'account')) renderAccountSheet(true);
    }
  });
}

export function toggleAccountSheet(force) {
  const want = force == null ? !uiState.gAccountOpen : !!force;
  if (want) { gBeep(true); openAccountSheet(); }
  else { gBeep(false); closeAccountSheet(true); }
}

function goBackView() {
  if (_view === 'plan' && _prevView === 'account') {
    _view = 'account';
    _prevView = 'main';
  } else {
    _view = 'main';
    _prevView = 'main';
    resetAuthUiState();
  }
  _resetDone = false;
  _profileSaved = false;
  clearTimers();
  renderAccountSheet(false);
  gUpdateCross();
}

export function handleAccountSheetBack() {
  if (!uiState.gAccountOpen) return false;
  if (_view !== 'main') {
    goBackView();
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
  if (act === 'open-account' || act === 'open-profile' || act === 'open-auth') {
    _prevView = 'main'; _view = 'account'; _profileSaved = false; clearTimers(); renderAccountSheet(false); gUpdateCross(); return;
  }
  if (act === 'open-privacy') { _prevView = _view; _view = 'privacy'; _resetDone = false; clearTimers(); renderAccountSheet(false); gUpdateCross(); return; }
  if (act === 'open-plan') { _prevView = _view; _view = 'plan'; clearTimers(); renderAccountSheet(false); gUpdateCross(); return; }
  if (act === 'open-lang') { _prevView = _view; _view = 'lang'; clearTimers(); renderAccountSheet(false); gUpdateCross(); return; }
  if (act === 'back-main' || act === 'back-sub') { goBackView(); return; }
  if (act === 'auth-change-email' || act === 'auth-otp-resend' || act === 'auth-logout' || act === 'auth-logout-confirm' || act === 'auth-logout-cancel') {
    handleAccountAuthAction(act, (keep) => renderAccountSheet(keep));
    return;
  }
  if (act === 'sync-now') {
    handleAccountSyncAction(act, (keep) => renderAccountSheet(keep));
    return;
  }
  if (act === 'set-lang') { setLangPref(btn.dataset.lang || 'auto'); renderAccountSheet(true); return; }
  if (act === 'quick-sun') { closeAccountSheet(false); uiState.gReturnAccount = true; sunOpen(0); gUpdateCross(); return; }
  if (act === 'quick-sos') { closeAccountSheet(false); uiState.gReturnAccount = true; sosOpen(); gUpdateCross(); return; }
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
  if (act === 'open-layers') { closeAccountSheet(false); _onOpenLayersMenu(); uiState.gReturnAccount = true; gUpdateCross(); return; }
  if (act === 'open-offline') { closeAccountSheet(false); uiState.gReturnAccount = true; offOpen(); gUpdateCross(); return; }
  if (act === 'open-cal') { closeAccountSheet(false); _onOpenCalRoot(); uiState.gReturnAccount = true; gUpdateCross(); return; }
  if (act === 'open-backup') { closeAccountSheet(false); uiState.gReturnAccount = true; backupOpen(); gUpdateCross(); return; }
  if (act === 'install-app') { closeAccountSheet(false); uiState.gReturnAccount = true; gOpenInstallApp(); gUpdateCross(); return; }
  if (act === 'toggle-autozoom') { toggleAutoZoom(); renderAccountSheet(true); return; }
  if (act === 'toggle-navsound') { toggleNavSound(); renderAccountSheet(true); return; }
  if (act === 'toggle-travelplace') {
    const next = setTravelPlaceEnabled(!getTravelPlaceEnabled());
    if (!next && typeof globalThis.gHideTravelPlace === 'function') globalThis.gHideTravelPlace();
    renderAccountSheet(true);
    return;
  }
  if (act === 'toggle-awake') { toggleKeepAwake(); renderAccountSheet(true); return; }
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
    if (t.dataset.accTheme) { gBeep(true); _onApplyTheme(t.dataset.accTheme, true); renderAccountSheet(true); return; }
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
    if (t.dataset.accPace) { gBeep(true); setWalkPaceMode(t.dataset.accPace); renderAccountSheet(true); return; }
    if (t.dataset.accTouch != null) {
      const wantTouch = t.dataset.accTouch === '1';
      if (!wantTouch) { closeAccountSheet(false); gSetTouchMode(false); }
      else if (!uiState.gTouchMode) { gSetTouchMode(true); renderAccountSheet(true); }
      return;
    }
    handleAction(t);
  });
  el.addEventListener('submit', (e) => {
    const form = e.target && e.target.closest ? e.target.closest('form[data-acc-form]') : null;
    if (!form) return;
    e.preventDefault();
    gBeep(true);
    if (form.dataset.accForm === 'profile') {
      const fd = new FormData(form);
      saveUserProfile({ name: fd.get('name'), sosName: fd.get('sosName'), sosPhone: fd.get('sosPhone') });
      _profileSaved = true;
      renderAccountSheet(true);
      return;
    }
    handleAccountAuthSubmit(form, (keep) => renderAccountSheet(keep));
  });
}

onLangChange(() => { if (uiState.gAccountOpen) renderAccountSheet(true); });
onAuthChange(() => { if (uiState.gAccountOpen) renderAccountSheet(true); });
onSyncChange(() => { if (uiState.gAccountOpen) renderAccountSheet(true); });
