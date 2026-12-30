// ViaPeak — Persistent Local Sync Queue, Cursor & Ownership Metadata Store (0 imports)
// Protects multi-account isolation & keeps unsynced changes intact across reloads and offline sessions.

const STORE_KEY = 'vp_cloud_sync_v1';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function defaultData() {
  return {
    activeUserId: null,
    cursor: 0,
    lastSyncAt: 0,
    mergedUsers: {},
    queue: {},
    meta: {}
  };
}

let _cache = null;

function loadStore() {
  if (_cache) return _cache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        _cache = {
          activeUserId: typeof parsed.activeUserId === 'string' ? parsed.activeUserId : null,
          cursor: Number.isFinite(Number(parsed.cursor)) && Number(parsed.cursor) >= 0 ? Number(parsed.cursor) : 0,
          lastSyncAt: Number.isFinite(Number(parsed.lastSyncAt)) && Number(parsed.lastSyncAt) > 0 ? Number(parsed.lastSyncAt) : 0,
          mergedUsers: parsed.mergedUsers && typeof parsed.mergedUsers === 'object' ? parsed.mergedUsers : {},
          queue: parsed.queue && typeof parsed.queue === 'object' ? parsed.queue : {},
          meta: parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {}
        };
        return _cache;
      }
    }
  } catch {}
  _cache = defaultData();
  return _cache;
}

function saveStore() {
  if (!_cache) return;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORE_KEY, JSON.stringify(_cache));
    }
  } catch {}
}

export function syncItemKey(type, id) {
  return `${type}:${id}`;
}

export function isValidClientSyncId(id) {
  return typeof id === 'string' && SAFE_ID_RE.test(id);
}

export function classifyTrackSyncType(tr, existingMeta = null) {
  if (tr && (tr.syncType === 'route' || tr.syncType === 'track')) return tr.syncType;
  if (existingMeta && (existingMeta.type === 'route' || existingMeta.type === 'track')) return existingMeta.type;
  if (tr && (Array.isArray(tr.waypoints) || (typeof tr.prof === 'string' && tr.durMs == null))) return 'route';
  return 'track';
}

export function getSyncSessionInfo() {
  const s = loadStore();
  return {
    activeUserId: s.activeUserId,
    cursor: s.cursor,
    lastSyncAt: s.lastSyncAt
  };
}

export function setActiveSyncUser(userId) {
  const s = loadStore();
  if (s.activeUserId !== userId) {
    s.activeUserId = userId || null;
    s.cursor = 0;
    saveStore();
  }
}

export function hasMergedForUser(userId) {
  const s = loadStore();
  return Boolean(userId && s.mergedUsers[userId]);
}

export function markMergedForUser(userId) {
  if (!userId) return;
  const s = loadStore();
  s.mergedUsers[userId] = Date.now();
  saveStore();
}

export function setSyncCursorAndTime(cursor, lastSyncAt) {
  const s = loadStore();
  if (Number.isFinite(cursor) && cursor >= 0) s.cursor = Math.max(s.cursor, Math.round(cursor));
  if (Number.isFinite(lastSyncAt) && lastSyncAt > 0) s.lastSyncAt = Math.round(lastSyncAt);
  saveStore();
}

export function resetSyncSessionOnLogout() {
  const s = loadStore();
  if (s.activeUserId && s.mergedUsers[s.activeUserId]) {
    delete s.mergedUsers[s.activeUserId];
  }
  s.activeUserId = null;
  s.cursor = 0;
  s.queue = {};
  saveStore();
}

export function getItemSyncMeta(type, id) {
  const s = loadStore();
  return s.meta[syncItemKey(type, id)] || null;
}

export function findTrackSyncMetaById(id) {
  const s = loadStore();
  return s.meta[syncItemKey('route', id)] || s.meta[syncItemKey('track', id)] || null;
}

export function setItemSyncMeta(type, id, patch) {
  if (!type || !id) return;
  const s = loadStore();
  const k = syncItemKey(type, id);
  s.meta[k] = { ...(s.meta[k] || {}), type, id, ...patch };
  saveStore();
}

export function deleteItemSyncMeta(type, id) {
  const s = loadStore();
  const k = syncItemKey(type, id);
  if (k in s.meta) {
    delete s.meta[k];
    saveStore();
  }
}

export function enqueueSyncOp({ type, id, op, updatedAt, ownerUserId }) {
  if (!type || !isValidClientSyncId(id)) return;
  const s = loadStore();
  const k = syncItemKey(type, id);
  s.queue[k] = {
    type,
    id,
    op: op === 'delete' ? 'delete' : 'upsert',
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? Math.round(updatedAt) : Date.now(),
    ownerUserId: ownerUserId || null
  };
  saveStore();
}

export function getQueuedSyncOps(userId) {
  const s = loadStore();
  const out = [];
  for (const k of Object.keys(s.queue)) {
    const entry = s.queue[k];
    if (!entry || !isValidClientSyncId(entry.id)) continue;
    // Strict account isolation: never send changes owned by another account
    if (entry.ownerUserId && userId && entry.ownerUserId !== userId) continue;
    out.push(entry);
  }
  out.sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
  return out;
}

export function getPendingCountForUser(userId) {
  return getQueuedSyncOps(userId).length;
}

export function clearQueuedOps(items) {
  if (!Array.isArray(items) || !items.length) return;
  const s = loadStore();
  let changed = false;
  for (let i = 0; i < items.length; i++) {
    const k = syncItemKey(items[i].type, items[i].id);
    if (k in s.queue) {
      delete s.queue[k];
      changed = true;
    }
  }
  if (changed) saveStore();
}

export function isItemOwnedByOtherAccount(item, meta, currentUserId) {
  const owner = (item && item.ownerUserId) || (meta && meta.ownerUserId) || null;
  return Boolean(owner && currentUserId && owner !== currentUserId);
}
