// ViaPeak — Unified "Account & Profile" Sub-Screen Renderer (ViaPeak Field, Level 3)
import { escHtml } from './account-profile.js';
import {
  isAuthBusy,
  isLogoutConfirmOpen,
  renderAccountAuthFormBlock,
  renderAccountHeaderAvatar
} from './account-auth-view.js';
import { renderAccountSyncBlock, renderLogoutUnsyncedWarning } from './account-sync-view.js';
import { getSyncStatus } from '../core/sync.js';
import { t } from '../core/i18n.js';

const SVG_BACK = '<svg class="uiIco sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';
const SVG_CHEV = '<svg class="uiIco sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

function renderLegalLink(href, label) {
  return '<a class="vp-acc-row vp-acc-nav-row" href="' + escHtml(href) + '" target="_blank" rel="noopener">' +
    '<span class="vp-acc-row-txt"><b>' + escHtml(label) + '</b></span>' +
    '<span class="vp-acc-chev" aria-hidden="true">' + SVG_CHEV + '</span>' +
  '</a>';
}

export function renderAccountHubView(st, savedNote = false) {
  const p = st.profile;
  const auth = st.auth;
  const user = auth && auth.authenticated && auth.user ? auth.user : null;
  const back = escHtml(t('acc.back'));
  const displayName = p.name || (user && (user.name || user.email)) || t('acc.guestName');
  const emailLine = user && user.email && user.email !== displayName
    ? user.email
    : (user ? t('auth.cardSignedIn') : t('acc.guestSub'));
  const planTitle = st.entitlement && !st.entitlement.earlyAccess
    ? t('acc.planPillPaid')
    : t('acc.planPillEarly');

  const cloudSec = user
    ? '<div class="vp-acc-sec">' + escHtml(t('acc.hubSecCloud')) + '</div>' +
      renderAccountSyncBlock(auth)
    : '<div class="vp-acc-sec">' + escHtml(t('acc.hubSecSignIn')) + '</div>' +
      renderAccountAuthFormBlock(auth);

  let signOutHtml = '';
  if (user) {
    const pending = getSyncStatus().pendingCount;
    const warnHtml = isLogoutConfirmOpen() && pending > 0 ? renderLogoutUnsyncedWarning(pending) : '';
    const busy = isAuthBusy();
    signOutHtml = '<div class="vp-f-signout-wrap">' +
      (warnHtml || ('<button type="button" class="vp-f-signout-row" data-acc-act="auth-logout"' + (busy ? ' disabled' : '') + '>' +
        escHtml(busy ? t('auth.signingOut') : t('auth.signOut')) + '</button>')) +
    '</div>';
  }

  return (
    '<div class="vp-f-grip-wrap" aria-hidden="true"><span class="vp-f-grip"></span></div>' +
    '<div class="vp-acc-subhd">' +
      '<button type="button" class="vp-acc-back" data-acc-act="back-main" aria-label="' + back + '">' + SVG_BACK + '<span>' + back + '</span></button>' +
      '<b>' + escHtml(t('acc.hubTitle')) + '</b>' +
    '</div>' +
    '<div class="vp-acc-body">' +
      '<div class="vp-acc-sec">' + escHtml(t('acc.hubSecProfile')) + '</div>' +
      '<div class="vp-f-id-head">' +
        renderAccountHeaderAvatar(p, auth) +
        '<div class="vp-f-prof-txt">' +
          '<span class="vp-f-prof-name">' + escHtml(displayName) + '</span>' +
          '<div class="vp-f-prof-meta"><span>' + escHtml(emailLine) + '</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="vp-f-stats-bar" aria-label="' + escHtml(t('acc.hubSecProfile')) + '">' +
        '<div class="vp-f-stat-cell"><b>' + escHtml(st.tracksCount) + '</b><span>' + escHtml(t('acc.statRoutes')) + '</span></div>' +
        '<div class="vp-f-stat-cell"><b>' + escHtml(st.markersCount) + '</b><span>' + escHtml(t('acc.statPins')) + '</span></div>' +
        '<div class="vp-f-stat-cell"><b>' + escHtml(st.offlineCount) + '</b><span>' + escHtml(t('acc.statOffline')) + '</span></div>' +
      '</div>' +
      '<div class="vp-f-pad is-flush-top">' +
        '<form class="vp-acc-form" data-acc-form="profile" novalidate>' +
          '<label class="vp-acc-field"><span>' + escHtml(t('acc.profName')) + '</span>' +
            '<input id="vpAccName" name="name" type="text" maxlength="32" autocomplete="nickname" placeholder="' + escHtml(t('acc.profNamePh')) + '" value="' + escHtml(p.name) + '"></label>' +
          '<label class="vp-acc-field"><span>' + escHtml(t('acc.profSosName')) + '</span>' +
            '<input id="vpAccSosName" name="sosName" type="text" maxlength="32" autocomplete="off" placeholder="' + escHtml(t('acc.profSosNamePh')) + '" value="' + escHtml(p.sosName) + '"></label>' +
          '<label class="vp-acc-field"><span>' + escHtml(t('acc.profSosPhone')) + '</span>' +
            '<input id="vpAccSosPhone" name="sosPhone" type="tel" inputmode="tel" maxlength="24" autocomplete="tel" placeholder="' + escHtml(t('acc.profSosPhonePh')) + '" value="' + escHtml(p.sosPhone) + '"></label>' +
          '<p class="vp-acc-hint">' + escHtml(t('acc.profHint')) + '</p>' +
          (savedNote ? '<div class="vp-acc-ok-note" role="status">' + escHtml(t('acc.profSaved')) + '</div>' : '') +
          '<button type="submit" class="vp-acc-submit">' + escHtml(t('acc.saveShort')) + '</button>' +
        '</form>' +
      '</div>' +
      cloudSec +
      '<div class="vp-acc-sec">' + escHtml(t('acc.hubSecAccess')) + '</div>' +
      '<div class="vp-acc-group">' +
        '<button type="button" class="vp-acc-row vp-acc-nav-row" data-acc-act="open-plan">' +
          '<span class="vp-acc-row-txt"><b>' + escHtml(planTitle) + '</b></span>' +
          '<span class="vp-acc-chev" aria-hidden="true">' + SVG_CHEV + '</span>' +
        '</button>' +
      '</div>' +
      '<div class="vp-acc-sec">' + escHtml(t('acc.hubSecLegal')) + '</div>' +
      '<div class="vp-acc-group">' +
        renderLegalLink('/privacy', t('acc.privPolicyLink')) +
        renderLegalLink('/terms', t('acc.privTermsLink')) +
      '</div>' +
      signOutHtml +
    '</div>'
  );
}
