// ViaPeak — Bilingual Cloud Sync Field Block, Compact Bar Summary & Logout Warning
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

function resolveSyncMeta(auth) {
  const st = getSyncStatus();
  const offline = !(auth && auth.online) || st.state === 'offline';
  const busy = st.state === 'syncing';
  const isErr = !offline && !busy && st.state === 'error';
  let dotCls = 'is-ok';
  let label = t('sync.statusSynced');
  if (busy) { dotCls = 'is-busy'; label = t('sync.statusSyncing'); }
  else if (offline) { dotCls = 'is-off'; label = t('sync.statusWaiting'); }
  else if (isErr) { dotCls = 'is-err'; label = t('sync.statusError'); }
  return { st, offline, busy, isErr, dotCls, label, timeStr: formatSyncTime(st.lastSyncAt) };
}

export function getCompactSyncSummary(auth) {
  if (!auth || !auth.authenticated || !auth.user) return null;
  const { st, offline, busy, isErr, dotCls, timeStr } = resolveSyncMeta(auth);
  let text = t('sync.statusSynced');
  if (busy) text = t('sync.statusSyncing');
  else if (offline) text = t('sync.barWaiting');
  else if (isErr) text = t('sync.statusError');
  else if (st.pendingCount > 0) text = t('sync.statusPending', { n: st.pendingCount });
  else if (timeStr) text = t('sync.barSyncedTime', { time: timeStr });
  return { dotCls, text };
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

export function renderAccountSyncBlock(auth) {
  if (!auth || !auth.authenticated || !auth.user) return '';
  const { st, offline, busy, dotCls, label, timeStr } = resolveSyncMeta(auth);
  const subParts = [];
  if (st.pendingCount > 0) {
    subParts.push(t('sync.statusPending', { n: st.pendingCount }));
    if (timeStr) subParts.push(timeStr);
  } else if (timeStr) {
    subParts.push(t('sync.lastSync', { time: timeStr }));
  } else {
    subParts.push(t('sync.neverSynced'));
  }

  return '<div class="vp-f-pad" data-sync-state="' + escHtml(offline ? 'offline' : st.state) + '">' +
    '<div class="vp-f-sync-row">' +
      '<span class="vp-f-dot ' + dotCls + '" aria-hidden="true"></span>' +
      '<div><b>' + escHtml(label) + '</b><small>' + escHtml(subParts.join(' · ')) + '</small></div>' +
    '</div>' +
    '<button type="button" class="vp-f-full-btn is-surface" data-acc-act="sync-now"' + (busy || offline ? ' disabled' : '') + '>' +
      escHtml(busy ? t('sync.btnBusy') : t('sync.btnNow')) +
    '</button>' +
  '</div>';
}

export async function handleAccountSyncAction(act, rerender) {
  if (act !== 'sync-now') return false;
  await triggerCloudSync({ silent: false });
  if (typeof rerender === 'function') rerender(true);
  return true;
}
