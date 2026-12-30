// ViaPeak — Bilingual Cloud Sync Status Card & Unsynced Logout Warning (Account Sheet)
import { getSyncStatus, triggerCloudSync } from '../core/sync.js';
import { getAppLocaleTag, t } from '../core/i18n.js';
import { escHtml } from './account-profile.js';

function formatSyncTime(ts) {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return '';
  try {
    return new Date(ts).toLocaleTimeString(getAppLocaleTag(), {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  } catch {
    return '';
  }
}

export function renderLogoutUnsyncedWarning(pendingCount) {
  return '<div class="vp-sync-warn" role="alert">' +
    '<b>' + escHtml(t('sync.logoutWarnTitle', { n: pendingCount })) + '</b>' +
    '<p>' + escHtml(t('sync.logoutWarnBody')) + '</p>' +
    '<div class="vp-sync-warn-btns">' +
      '<button type="button" class="vp-auth-cta" data-acc-act="auth-logout-cancel">' + escHtml(t('sync.logoutCancel')) + '</button>' +
      '<button type="button" class="vp-auth-cta is-danger" data-acc-act="auth-logout-confirm">' + escHtml(t('sync.logoutConfirm')) + '</button>' +
    '</div>' +
  '</div>';
}

export function renderAccountSyncStrip(auth, showLogoutWarn = false) {
  if (!auth || !auth.authenticated || !auth.user) return '';
  const st = getSyncStatus();
  const offline = !auth.online || st.state === 'offline';
  const busy = st.state === 'syncing';
  const isErr = !offline && !busy && st.state === 'error';

  let dotCls = 'is-ok';
  let label = t('sync.statusSynced');
  if (busy) {
    dotCls = 'is-busy';
    label = t('sync.statusSyncing');
  } else if (offline) {
    dotCls = 'is-off';
    label = t('sync.statusWaiting');
  } else if (isErr) {
    dotCls = 'is-err';
    label = t('sync.statusError');
  }

  const timeStr = formatSyncTime(st.lastSyncAt);
  const subParts = [];
  if (st.pendingCount > 0) {
    subParts.push(t('sync.statusPending', { n: st.pendingCount }));
    if (timeStr) subParts.push(timeStr);
  } else if (timeStr) {
    subParts.push(t('sync.lastSync', { time: timeStr }));
  } else {
    subParts.push(t('sync.neverSynced'));
  }

  const warnHtml = showLogoutWarn && st.pendingCount > 0
    ? renderLogoutUnsyncedWarning(st.pendingCount)
    : '';

  return '<div class="vp-sync-strip" data-sync-state="' + escHtml(offline ? 'offline' : st.state) + '">' +
    '<div class="vp-sync-main">' +
      '<span class="vp-sync-dot ' + dotCls + '" aria-hidden="true"></span>' +
      '<div class="vp-auth-card-txt">' +
        '<b>' + escHtml(label) + '</b>' +
        '<small>' + escHtml(subParts.join(' · ')) + '</small>' +
      '</div>' +
      '<button type="button" class="vp-auth-cta" data-acc-act="sync-now"' + (busy || offline ? ' disabled' : '') + '>' +
        escHtml(busy ? t('sync.btnBusy') : t('sync.btnNow')) +
      '</button>' +
    '</div>' +
    warnHtml +
  '</div>';
}

export async function handleAccountSyncAction(act, rerender) {
  if (act !== 'sync-now') return false;
  await triggerCloudSync({ silent: false });
  if (typeof rerender === 'function') rerender(true);
  return true;
}
