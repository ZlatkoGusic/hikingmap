// ViaPeak — Offline-First Cloud Sync Orchestrator (Markers, Planned Routes & Recorded Tracks)
// Never blocks guest/offline usage; coordinates auth lifecycle, local hooks and background sync.

import { setTracksMutationHook } from './idb.js';
import { getAuthState, onAuthChange } from './auth.js';
import { setMarkerMutationHook } from './marker-store.js';
import {
  classifyTrackSyncType, enqueueSyncOp, findTrackSyncMetaById, getItemSyncMeta,
  getPendingCountForUser, getSyncSessionInfo, hasMergedForUser, isItemOwnedByOtherAccount,
  isValidClientSyncId, markMergedForUser, resetSyncSessionOnLogout, setActiveSyncUser,
  setItemSyncMeta, setSyncCursorAndTime
} from './sync-store.js';
import {
  applyPulledDelta, fetchSyncState, pushQueuedChanges, queueInitialMergeItems
} from './sync-transfer.js';

const FOCUS_THROTTLE_MS = 15000;

const _listeners = new Set();
let _initialized = false;
let _syncing = false;
let _rerunRequested = false;
let _lastTriggerMs = 0;
let _pushTimer = 0;

let _status = {
  state: 'idle', // 'idle' | 'syncing' | 'synced' | 'offline' | 'error'
  lastSyncAt: 0,
  pendingCount: 0,
  error: null
};

function emitStatus() {
  const snap = getSyncStatus();
  for (const fn of _listeners) {
    try { fn(snap); } catch {}
  }
}

function setStatus(patch) {
  const auth = getAuthState();
  const uid = auth.authenticated && auth.user ? auth.user.id : null;
  _status = {
    ..._status,
    ...patch,
    lastSyncAt: patch.lastSyncAt !== undefined ? patch.lastSyncAt : getSyncSessionInfo().lastSyncAt,
    pendingCount: uid ? getPendingCountForUser(uid) : 0
  };
  emitStatus();
}

export function getSyncStatus() {
  const auth = getAuthState();
  const uid = auth.authenticated && auth.user ? auth.user.id : null;
  return {
    ..._status,
    lastSyncAt: getSyncSessionInfo().lastSyncAt,
    pendingCount: uid ? getPendingCountForUser(uid) : 0
  };
}

export function onSyncChange(cb) {
  if (typeof cb !== 'function') return () => {};
  _listeners.add(cb);
  return () => { _listeners.delete(cb); };
}

export function hasUnsyncedChanges() {
  const auth = getAuthState();
  if (!auth.authenticated || !auth.user) return false;
  return getPendingCountForUser(auth.user.id) > 0;
}

function isOnlineNow() {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function scheduleBackgroundSync(delayMs = 450) {
  if (_pushTimer) clearTimeout(_pushTimer);
  _pushTimer = setTimeout(() => {
    _pushTimer = 0;
    triggerCloudSync({ silent: true });
  }, delayMs);
}

export function notifyLocalMarkerChange(op, markerOrId) {
  const auth = getAuthState();
  if (!auth.authenticated || !auth.user) return;
  const uid = auth.user.id;
  if (op === 'delete') {
    const id = typeof markerOrId === 'string' ? markerOrId : (markerOrId && markerOrId.id);
    if (!isValidClientSyncId(id)) return;
    const meta = getItemSyncMeta('marker', id);
    if (isItemOwnedByOtherAccount(null, meta, uid)) return;
    enqueueSyncOp({ type: 'marker', id, op: 'delete', updatedAt: Date.now(), ownerUserId: uid });
  } else if (markerOrId && isValidClientSyncId(markerOrId.id)) {
    const meta = getItemSyncMeta('marker', markerOrId.id);
    if (isItemOwnedByOtherAccount(markerOrId, meta, uid)) return;
    const ts = Number(markerOrId.updatedAt) || Date.now();
    setItemSyncMeta('marker', markerOrId.id, { ownerUserId: uid, syncOrigin: meta?.syncOrigin || 'local', updatedAt: ts });
    enqueueSyncOp({ type: 'marker', id: markerOrId.id, op: 'upsert', updatedAt: ts, ownerUserId: uid });
  }
  setStatus({ state: isOnlineNow() ? _status.state : 'offline' });
  if (isOnlineNow()) scheduleBackgroundSync();
}

export function notifyLocalTrackChange(op, id, trackObj = null) {
  if (!id || id === 'cur' || !isValidClientSyncId(id)) return;
  const auth = getAuthState();
  if (!auth.authenticated || !auth.user) return;
  const uid = auth.user.id;
  const existingMeta = findTrackSyncMetaById(id);
  if (isItemOwnedByOtherAccount(trackObj, existingMeta, uid)) return;
  const type = classifyTrackSyncType(trackObj, existingMeta);
  const ts = Number(trackObj && (trackObj.updatedAt || trackObj.date)) || Date.now();
  if (op !== 'delete') {
    setItemSyncMeta(type, id, { ownerUserId: uid, syncOrigin: existingMeta?.syncOrigin || 'local', updatedAt: ts });
  }
  enqueueSyncOp({ type, id, op: op === 'delete' ? 'delete' : 'upsert', updatedAt: ts, ownerUserId: uid });
  setStatus({ state: isOnlineNow() ? _status.state : 'offline' });
  if (isOnlineNow()) scheduleBackgroundSync();
}

export async function triggerCloudSync(opts = {}) {
  const auth = getAuthState();
  if (!auth.authenticated || !auth.user) {
    setStatus({ state: 'idle', error: null });
    return { ok: false, reason: 'guest' };
  }
  if (!isOnlineNow()) {
    setStatus({ state: 'offline', error: null });
    return { ok: false, reason: 'offline' };
  }
  if (_syncing) {
    _rerunRequested = true;
    return { ok: true, reason: 'queued' };
  }

  const userId = auth.user.id;
  setActiveSyncUser(userId);
  _syncing = true;
  _lastTriggerMs = Date.now();
  setStatus({ state: 'syncing', error: null });

  try {
    const needMerge = !hasMergedForUser(userId);
    const cursor = needMerge ? 0 : getSyncSessionInfo().cursor;
    const { unauthorized, data: stateData } = await fetchSyncState(cursor);
    if (unauthorized) {
      setStatus({ state: 'idle', error: null });
      return { ok: false, reason: 'unauthorized' };
    }
    const items = (stateData && stateData.items) || { markers: [], routes: [], tracks: [] };

    if (needMerge) {
      await queueInitialMergeItems(userId, items);
      markMergedForUser(userId);
    }
    await applyPulledDelta(userId, items);
    const pushSrvTime = await pushQueuedChanges(userId);

    const finalCursor = Math.max(Number(stateData.serverTime || 0), pushSrvTime);
    const now = Date.now();
    setSyncCursorAndTime(finalCursor, now);
    setStatus({ state: 'synced', lastSyncAt: now, error: null });
    return { ok: true };
  } catch (err) {
    setStatus({ state: isOnlineNow() ? 'error' : 'offline', error: opts.silent ? null : (err && err.message) || 'sync_failed' });
    return { ok: false, reason: 'error' };
  } finally {
    _syncing = false;
    if (_rerunRequested) {
      _rerunRequested = false;
      scheduleBackgroundSync(300);
    }
  }
}

export function clearSyncSessionForLogout() {
  if (_pushTimer) { clearTimeout(_pushTimer); _pushTimer = 0; }
  resetSyncSessionOnLogout();
  setStatus({ state: 'idle', error: null });
}

export function initCloudSync() {
  if (_initialized) return;
  _initialized = true;

  setMarkerMutationHook((op, payload) => notifyLocalMarkerChange(op, payload));
  setTracksMutationHook((op, id, val) => notifyLocalTrackChange(op, id, val));

  onAuthChange((auth) => {
    if (auth.authenticated && auth.user) {
      setActiveSyncUser(auth.user.id);
      if (isOnlineNow()) triggerCloudSync({ silent: true });
      else setStatus({ state: 'offline', error: null });
    } else if (auth.status === 'guest') {
      clearSyncSessionForLogout();
    }
  });

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => { triggerCloudSync({ silent: true }); });
    window.addEventListener('offline', () => {
      if (getAuthState().authenticated) setStatus({ state: 'offline', error: null });
    });
    window.addEventListener('focus', () => {
      if (Date.now() - _lastTriggerMs >= FOCUS_THROTTLE_MS) triggerCloudSync({ silent: true });
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - _lastTriggerMs >= FOCUS_THROTTLE_MS) {
          triggerCloudSync({ silent: true });
        }
      });
    }
  }

  const initAuthState = getAuthState();
  if (initAuthState.authenticated && initAuthState.user) {
    if (isOnlineNow()) triggerCloudSync({ silent: true });
    else setStatus({ state: 'offline', error: null });
  }
}
