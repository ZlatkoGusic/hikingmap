// ViaPeak — Cloud Sync HTTP Transport, Initial Merge, Pull Delta & Batched Push Helpers
// Lazy-fetches R2 route/track geometries only when missing locally or content_hash changed.

import { idb, dbGet } from './idb.js';
import { getMarkers, applySyncedMarkerChanges } from './marker-store.js';
import {
  classifyTrackSyncType, clearQueuedOps, deleteItemSyncMeta, enqueueSyncOp,
  findTrackSyncMetaById, getItemSyncMeta, getQueuedSyncOps, isItemOwnedByOtherAccount,
  isValidClientSyncId, setItemSyncMeta
} from './sync-store.js';

const MAX_PUSH_BATCH = 50;

export async function readAllLocalTracks() {
  const all = await idb('tracks', 'readonly', (o) => o.getAll()).catch(() => []);
  return (Array.isArray(all) ? all : []).filter((tr) => tr && tr.id && tr.id !== 'cur' && isValidClientSyncId(tr.id));
}

async function putTrackSilently(tr) {
  await idb('tracks', 'readwrite', (o) => o.put(tr, tr.id)).catch(() => null);
  if (typeof globalThis.trackCache === 'object' && globalThis.trackCache) {
    globalThis.trackCache[tr.id] = tr;
  }
}

async function deleteTrackSilently(id) {
  await idb('tracks', 'readwrite', (o) => o.delete(id)).catch(() => null);
  if (typeof globalThis.trackCache === 'object' && globalThis.trackCache) {
    delete globalThis.trackCache[id];
  }
}

function buildMarkerPushData(m) {
  return {
    name: m.name,
    lat: m.lat,
    lon: m.lon !== undefined ? m.lon : m.lng,
    ele: m.ele != null ? m.ele : (m.alt != null ? m.alt : null),
    cat: m.cat || 'pin',
    icon: m.cat || 'pin',
    color: m.color || null,
    tags: Array.isArray(m.tags) ? m.tags : [],
    eleSource: m.eleSource || null,
    note: m.note || '',
    createdAt: m.createdAt || m.t || m.updatedAt || Date.now()
  };
}

function serverMarkerToLocal(srv, userId) {
  return {
    id: srv.id,
    name: srv.name,
    lat: srv.lat,
    lon: srv.lon,
    lng: srv.lon,
    ele: srv.ele != null ? srv.ele : null,
    alt: srv.ele != null ? srv.ele : null,
    eleSource: srv.eleSource || null,
    cat: srv.cat || srv.icon || 'pin',
    color: srv.color || null,
    tags: Array.isArray(srv.tags) ? srv.tags : [],
    note: srv.note || '',
    createdAt: srv.createdAt || srv.updated_at || Date.now(),
    t: srv.createdAt || srv.updated_at || Date.now(),
    updatedAt: srv.updated_at || Date.now(),
    ownerUserId: userId,
    syncOrigin: 'cloud'
  };
}

export async function fetchSyncState(cursor) {
  const res = await fetch(`/api/sync/state?since=${encodeURIComponent(cursor)}`, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' }
  });
  if (res.status === 401) return { unauthorized: true, data: null };
  if (!res.ok) throw new Error(`state_http_${res.status}`);
  return { unauthorized: false, data: await res.json() };
}

export async function queueInitialMergeItems(userId, serverItems) {
  const srvMarkers = new Map((serverItems.markers || []).map((x) => [x.id, x]));
  const srvRoutes = new Map((serverItems.routes || []).map((x) => [x.id, x]));
  const srvTracks = new Map((serverItems.tracks || []).map((x) => [x.id, x]));

  const localMarks = getMarkers();
  for (let i = 0; i < localMarks.length; i++) {
    const m = localMarks[i];
    if (!m || !isValidClientSyncId(m.id)) continue;
    const meta = getItemSyncMeta('marker', m.id);
    if (isItemOwnedByOtherAccount(m, meta, userId)) continue;
    const srv = srvMarkers.get(m.id);
    const locTs = Number(m.updatedAt || m.createdAt) || Date.now();
    if (!srv || locTs > Number(srv.updated_at || 0)) {
      enqueueSyncOp({ type: 'marker', id: m.id, op: 'upsert', updatedAt: locTs, ownerUserId: userId });
    }
  }

  const localTracks = await readAllLocalTracks();
  for (let i = 0; i < localTracks.length; i++) {
    const tr = localTracks[i];
    const meta = findTrackSyncMetaById(tr.id);
    if (isItemOwnedByOtherAccount(tr, meta, userId)) continue;
    const type = classifyTrackSyncType(tr, meta);
    const srv = (type === 'route' ? srvRoutes : srvTracks).get(tr.id);
    const locTs = Number(tr.updatedAt || tr.date) || Date.now();
    if (!srv || locTs > Number(srv.updated_at || 0)) {
      enqueueSyncOp({ type, id: tr.id, op: 'upsert', updatedAt: locTs, ownerUserId: userId });
    }
  }
}

export async function applyPulledDelta(userId, items) {
  const markerUpserts = [];
  const markerDeletes = [];
  const localMarksById = new Map(getMarkers().map((m) => [m.id, m]));

  for (const srv of items.markers || []) {
    const local = localMarksById.get(srv.id);
    const localMeta = getItemSyncMeta('marker', srv.id);
    if (isItemOwnedByOtherAccount(local, localMeta, userId)) continue;
    const localTs = Number(local && local.updatedAt) || 0;
    if (srv.deleted_at != null) {
      if (!local || Number(srv.updated_at) >= localTs) {
        markerDeletes.push(srv.id);
        deleteItemSyncMeta('marker', srv.id);
      }
    } else if (!local || Number(srv.updated_at) >= localTs) {
      markerUpserts.push(serverMarkerToLocal(srv, userId));
      setItemSyncMeta('marker', srv.id, { ownerUserId: userId, syncOrigin: 'cloud', updatedAt: srv.updated_at });
    }
  }
  if (markerUpserts.length || markerDeletes.length) {
    await applySyncedMarkerChanges(markerUpserts, markerDeletes);
  }

  for (const [type, list] of [['route', items.routes || []], ['track', items.tracks || []]]) {
    for (const srv of list) {
      const local = await dbGet('tracks', srv.id);
      const meta = getItemSyncMeta(type, srv.id);
      if (isItemOwnedByOtherAccount(local, meta, userId)) continue;
      const localTs = Number(local && (local.updatedAt || local.date)) || 0;

      if (srv.deleted_at != null) {
        if (!local || Number(srv.updated_at) >= localTs) {
          await deleteTrackSilently(srv.id);
          deleteItemSyncMeta(type, srv.id);
        }
        continue;
      }

      const sameHash = Boolean(local && meta && meta.contentHash && srv.content_hash && meta.contentHash === srv.content_hash);
      if (sameHash || (local && localTs > Number(srv.updated_at))) continue;

      const blobRes = await fetch(`/api/sync/blob/${encodeURIComponent(type)}/${encodeURIComponent(srv.id)}`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' }
      });
      if (!blobRes.ok) continue;
      const blob = await blobRes.json().catch(() => null);
      if (!blob || typeof blob !== 'object') continue;
      await putTrackSilently({
        ...blob,
        id: srv.id,
        name: srv.name || blob.name,
        syncType: type,
        updatedAt: srv.updated_at,
        ownerUserId: userId,
        syncOrigin: 'cloud'
      });
      setItemSyncMeta(type, srv.id, {
        ownerUserId: userId,
        syncOrigin: 'cloud',
        contentHash: srv.content_hash || '',
        updatedAt: srv.updated_at
      });
    }
  }
}

export async function pushQueuedChanges(userId) {
  const ops = getQueuedSyncOps(userId);
  if (!ops.length) return 0;

  let maxServerTime = 0;
  const localMarksById = new Map(getMarkers().map((m) => [m.id, m]));

  for (let i = 0; i < ops.length; i += MAX_PUSH_BATCH) {
    const slice = ops.slice(i, i + MAX_PUSH_BATCH);
    const changes = [];
    const sentOps = [];

    for (const op of slice) {
      if (op.op === 'delete') {
        changes.push({ type: op.type, id: op.id, op: 'delete', updated_at: op.updatedAt });
        sentOps.push(op);
      } else if (op.type === 'marker') {
        const m = localMarksById.get(op.id);
        if (!m) { clearQueuedOps([op]); continue; }
        changes.push({ type: 'marker', id: m.id, op: 'upsert', updated_at: op.updatedAt, data: buildMarkerPushData(m) });
        sentOps.push(op);
      } else {
        const tr = await dbGet('tracks', op.id);
        if (!tr || !Array.isArray(tr.pts) || !tr.pts.length) { clearQueuedOps([op]); continue; }
        changes.push({ type: op.type, id: tr.id, op: 'upsert', updated_at: op.updatedAt, data: { name: tr.name, date: tr.date, blob: tr } });
        sentOps.push(op);
      }
    }
    if (!changes.length) continue;

    const res = await fetch('/api/sync/push', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ changes })
    });
    if (!res.ok) throw new Error(`push_http_${res.status}`);
    const body = await res.json();
    if (body && Number(body.serverTime) > maxServerTime) maxServerTime = Number(body.serverTime);

    clearQueuedOps(sentOps);
    for (const ap of body.applied || []) {
      if (ap.op === 'delete') {
        deleteItemSyncMeta(ap.type, ap.id);
      } else {
        setItemSyncMeta(ap.type, ap.id, {
          ownerUserId: userId,
          syncOrigin: 'cloud',
          contentHash: ap.content_hash || '',
          updatedAt: ap.updated_at
        });
      }
    }
    if (Array.isArray(body.conflicts) && body.conflicts.length) {
      const conflictItems = { markers: [], routes: [], tracks: [] };
      for (const c of body.conflicts) {
        if (!c || !c.serverItem) continue;
        if (c.type === 'marker') conflictItems.markers.push(c.serverItem);
        else if (c.type === 'route') conflictItems.routes.push(c.serverItem);
        else if (c.type === 'track') conflictItems.tracks.push(c.serverItem);
      }
      await applyPulledDelta(userId, conflictItems);
    }
  }
  return maxServerTime;
}
