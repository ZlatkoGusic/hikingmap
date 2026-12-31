// ViaPeak — Account Auth Form Block, Avatar Renderer, OTP Timer & Redirect Toast
import {
  GOOGLE_START_URL, getAuthState, isSafeAvatarUrl,
  logoutAuth, requestOtpCode, verifyOtpCode
} from '../core/auth.js';
import { clearSyncSessionForLogout, hasUnsyncedChanges } from '../core/sync.js';
import { t } from '../core/i18n.js';
import { escHtml, getProfileInitials } from './account-profile.js';

const SVG_USER = '<svg class="uiIco" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.2" r="3.6"/><path d="M5 19.6a7 7 0 0 1 14 0"/></svg>';
const SVG_GOOGLE = '<svg class="vp-auth-g-ico" viewBox="0 0 24 24" aria-hidden="true">' +
  '<path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z"/>' +
  '<path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1A12 12 0 0 0 12 24Z"/>' +
  '<path fill="#FBBC05" d="M5.2 14.2a7.2 7.2 0 0 1 0-4.4V6.7H1.2a12 12 0 0 0 0 10.6l4-3.1Z"/>' +
  '<path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A11.9 11.9 0 0 0 12 0 12 12 0 0 0 1.2 6.7l4 3.1c1-2.9 3.6-5 6.8-5Z"/>' +
  '</svg>';

const _ui = { step: 'email', email: '', busy: false, note: '', noteKind: '', resendUntil: 0, timerId: 0, logoutConfirm: false };
let _toastTimer = 0;

function stopResendTimer() {
  if (_ui.timerId) { clearInterval(_ui.timerId); _ui.timerId = 0; }
}

function getResendSec() {
  return _ui.resendUntil ? Math.max(0, Math.ceil((_ui.resendUntil - Date.now()) / 1000)) : 0;
}

function startResendTimer(sec, onTick) {
  stopResendTimer();
  _ui.resendUntil = Date.now() + Math.max(1, Number(sec) || 60) * 1000;
  _ui.timerId = setInterval(() => {
    if (getResendSec() <= 0) { _ui.resendUntil = 0; stopResendTimer(); }
    if (typeof onTick === 'function') onTick();
  }, 1000);
}

export function resetAuthUiState() {
  stopResendTimer();
  Object.assign(_ui, { step: 'email', busy: false, note: '', noteKind: '', resendUntil: 0, logoutConfirm: false });
}

export function isLogoutConfirmOpen() {
  return Boolean(_ui.logoutConfirm);
}

export function isAuthBusy() {
  return Boolean(_ui.busy);
}

export function renderAccountHeaderAvatar(profile, auth) {
  const user = auth && auth.authenticated ? auth.user : null;
  if (user && isSafeAvatarUrl(user.avatar_url)) {
    return '<div class="vp-acc-avatar has-img" aria-hidden="true">' +
      '<img src="' + escHtml(user.avatar_url) + '" alt="" referrerpolicy="no-referrer" loading="lazy">' +
    '</div>';
  }
  const initials = getProfileInitials((profile && profile.name) || (user && (user.name || user.email)) || '');
  return '<div class="vp-acc-avatar' + (initials ? ' has-init' : '') + '" aria-hidden="true">' +
    (initials ? escHtml(initials) : SVG_USER) +
  '</div>';
}

function mapAuthError(res) {
  const code = res && res.error;
  if (code === 'offline') return t('auth.offlineNeedNet');
  if (code === 'invalid_email') return t('auth.errInvalidEmail');
  if (code === 'invalid_code') return t('auth.errInvalidCode');
  if (code === 'cooldown') return t('auth.errCooldown', { sec: res.retryAfter || 60 });
  if (code === 'otp_expired') return t('auth.errExpired');
  if (code === 'otp_locked') return t('auth.errLocked');
  if (code === 'otp_invalid') return t('auth.errWrongCode', { left: res.attemptsLeft ?? 1 });
  if (code === 'email_send_failed') return t('auth.errSendFailed');
  return t('auth.errGeneric');
}

export function renderAccountAuthFormBlock(auth) {
  const st = auth || getAuthState();
  const offline = !st.online;
  const resendSec = getResendSec();
  const noteCls = _ui.noteKind === 'err' ? ' is-err' : (_ui.noteKind === 'ok' ? ' is-ok' : '');
  const noteHtml = _ui.note ? '<div class="vp-auth-note' + noteCls + '" role="status">' + escHtml(_ui.note) + '</div>' : '';
  const offlineHtml = offline ? '<div class="vp-auth-note" role="status">' + escHtml(t('auth.offlineNeedNet')) + '</div>' : '';

  const formHtml = _ui.step === 'code'
    ? '<form class="vp-acc-form" data-acc-form="auth-otp-verify" novalidate>' +
        '<p class="vp-acc-hint">' + escHtml(t('auth.codeSentTo', { email: _ui.email })) + '</p>' +
        '<label class="vp-acc-field"><span>' + escHtml(t('auth.codeLabel')) + '</span>' +
          '<input class="vp-auth-otp-input" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="' + escHtml(t('auth.codePh')) + '" required>' +
        '</label>' +
        '<button type="submit" class="vp-acc-submit"' + (_ui.busy || offline ? ' disabled' : '') + '>' +
          escHtml(_ui.busy ? t('auth.verifying') : t('auth.verifyCode')) + '</button>' +
        '<div class="vp-auth-row-actions">' +
          '<button type="button" class="vp-auth-link-btn" data-acc-act="auth-change-email">' + escHtml(t('auth.changeEmail')) + '</button>' +
          '<button type="button" class="vp-auth-link-btn" data-acc-act="auth-otp-resend"' + (_ui.busy || offline || resendSec > 0 ? ' disabled' : '') + '>' +
            escHtml(resendSec > 0 ? t('auth.resendIn', { sec: resendSec }) : t('auth.resendCode')) + '</button>' +
        '</div></form>'
    : '<form class="vp-acc-form" data-acc-form="auth-otp-req" novalidate>' +
        '<label class="vp-acc-field"><span>' + escHtml(t('auth.emailLabel')) + '</span>' +
          '<input name="email" type="email" inputmode="email" autocomplete="email" maxlength="254" placeholder="' + escHtml(t('auth.emailPh')) + '" value="' + escHtml(_ui.email) + '" required>' +
        '</label>' +
        '<button type="submit" class="vp-acc-submit"' + (_ui.busy || offline ? ' disabled' : '') + '>' +
          escHtml(_ui.busy ? t('auth.sending') : t('auth.sendCode')) + '</button>' +
      '</form>';

  return '<div class="vp-f-pad">' +
    '<p class="vp-acc-hint">' + escHtml(t('auth.optionalLead')) + '</p>' + offlineHtml +
    '<a class="vp-auth-google' + (offline ? ' is-disabled' : '') + '" href="' + GOOGLE_START_URL + '"' + (offline ? ' aria-disabled="true" tabindex="-1"' : '') + '>' +
      SVG_GOOGLE + '<span>' + escHtml(t('auth.continueGoogle')) + '</span></a>' +
    '<div class="vp-auth-sep"><span>' + escHtml(t('auth.orEmail')) + '</span></div>' +
    formHtml + noteHtml +
  '</div>';
}

export async function handleAccountAuthAction(act, rerender) {
  if (act === 'auth-change-email') {
    resetAuthUiState();
    rerender(false);
    return true;
  }
  if (act === 'auth-otp-resend') {
    if (_ui.busy || getResendSec() > 0 || !_ui.email) return true;
    _ui.busy = true;
    _ui.note = '';
    rerender(true);
    const res = await requestOtpCode(_ui.email);
    _ui.busy = false;
    if (res.ok) {
      _ui.note = t('auth.codeSentTo', { email: _ui.email });
      _ui.noteKind = 'ok';
      startResendTimer(res.cooldown || 60, () => rerender(true));
    } else {
      _ui.note = mapAuthError(res);
      _ui.noteKind = 'err';
      if (res.error === 'cooldown' && res.retryAfter) startResendTimer(res.retryAfter, () => rerender(true));
    }
    rerender(true);
    return true;
  }
  if (act === 'auth-logout-cancel') {
    _ui.logoutConfirm = false;
    rerender(true);
    return true;
  }
  if (act === 'auth-logout' || act === 'auth-logout-confirm') {
    if (_ui.busy) return true;
    if (act === 'auth-logout' && !_ui.logoutConfirm && hasUnsyncedChanges()) {
      _ui.logoutConfirm = true;
      rerender(true);
      return true;
    }
    _ui.busy = true;
    _ui.logoutConfirm = false;
    rerender(true);
    await logoutAuth();
    clearSyncSessionForLogout();
    resetAuthUiState();
    rerender(false);
    return true;
  }
  return false;
}

export async function handleAccountAuthSubmit(form, rerender) {
  const kind = form && form.dataset ? form.dataset.accForm : '';
  if (kind !== 'auth-otp-req' && kind !== 'auth-otp-verify') return false;
  if (_ui.busy) return true;
  const fd = new FormData(form);

  if (kind === 'auth-otp-req') {
    const email = String(fd.get('email') || '').trim().toLowerCase();
    _ui.email = email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      Object.assign(_ui, { note: t('auth.errInvalidEmail'), noteKind: 'err' });
      rerender(true);
      return true;
    }
    _ui.busy = true;
    _ui.note = '';
    rerender(true);
    const res = await requestOtpCode(email);
    _ui.busy = false;
    if (res.ok) {
      Object.assign(_ui, { step: 'code', note: '', noteKind: '' });
      startResendTimer(res.cooldown || 60, () => rerender(true));
    } else {
      Object.assign(_ui, { note: mapAuthError(res), noteKind: 'err' });
      if (res.error === 'cooldown' && res.retryAfter) {
        _ui.step = 'code';
        startResendTimer(res.retryAfter, () => rerender(true));
      }
    }
    rerender(false);
    return true;
  }

  const code = String(fd.get('code') || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    Object.assign(_ui, { note: t('auth.errInvalidCode'), noteKind: 'err' });
    rerender(true);
    return true;
  }
  _ui.busy = true;
  _ui.note = '';
  rerender(true);
  const res = await verifyOtpCode(_ui.email, code);
  _ui.busy = false;
  if (res.ok) { resetAuthUiState(); rerender(false); return true; }
  Object.assign(_ui, { note: mapAuthError(res), noteKind: 'err' });
  if (res.error === 'otp_locked' || res.error === 'otp_expired') {
    _ui.step = 'email';
    stopResendTimer();
    _ui.resendUntil = 0;
  }
  rerender(true);
  return true;
}

export function showAuthRedirectToast(kind) {
  if (typeof document === 'undefined' || !document.body) return;
  if (_toastTimer) { clearTimeout(_toastTimer); _toastTimer = 0; }
  const old = document.getElementById('vpAuthToast');
  if (old) old.remove();
  const el = document.createElement('div');
  el.id = 'vpAuthToast';
  el.className = 'vp-auth-toast' + (kind === 'cancelled' ? ' is-cancelled' : '');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.textContent = kind === 'ok' ? t('auth.toastOk') : t('auth.toastCancelled');
  document.body.appendChild(el);
  _toastTimer = setTimeout(() => { _toastTimer = 0; if (el.parentNode) el.remove(); }, 4200);
}
