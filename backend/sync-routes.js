// ViaPeak — Authenticated Cloud Sync Worker Endpoints (/api/sync/state, /blob/:type/:id, /push)
// Zero external dependencies; enforces vp_session auth, strict user_id isolation & no-store headers.

import {
  clearSessionCookie, hmacSha256Hex, isAllowedOrigin, jsonAuthResponse,
  parseCookies, SESSION_COOKIE
} from './auth-crypto.js';
import { getActiveSessionUser } from './auth-db.js';
import {
  buildSyncR2Key, clampClientTimestamp, isSafeSyncId, isValidBlobType,
  isValidSyncType, MAX_SYNC_BATCH, validateBlobUpsert, validateMarkerUpsert
} from './sync-validation.js';
import {
  applyBlobDelete, applyBlobUpsert, applyMarkerDelete, applyMarkerUpsert,
  getOwnedBlobMeta, listSyncDelta
} from './sync-db.js';

const BLOB_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
});

async function requireSyncUser(request, env, deps = {}) {
  const db = env?.DB;
  const secret = env?.SESSION_SECRET;
  if (!db || !secret) {
    return { error: jsonAuthResponse({ ok: false, error: 'sync_unavailable' }, 503) };
  }
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) {
    return { error: jsonAuthResponse({ ok: false, error: 'unauthorized' }, 401) };
  }
  const nowMs = typeof deps.nowMs === 'function' ? deps.nowMs() : Date.now();
  try {
    const tokenHash = await hmacSha256Hex(secret, `session:${rawToken}`);
    const { user, expired } = await getActiveSessionUser(db, tokenHash, nowMs);
    if (!user || !isSafeSyncId(user.id)) {
      return {
        error: jsonAuthResponse(
          { ok: false, error: 'unauthorized' },
          401,
          expired ? { cookie: clearSessionCookie() } : {}
        )
      };
    }
    return { user, nowMs };
  } catch {
    return { error: jsonAuthResponse({ ok: false, error: 'unauthorized' }, 401) };
  }
}

export async function handleSyncState(request, env, deps = {}) {
  const method = String(request?.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    return jsonAuthResponse({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'GET' });
  }
  const auth = await requireSyncUser(request, env, deps);
  if (auth.error) return auth.error;

  const url = new URL(request.url);
  const sinceRaw = url.searchParams.get('since');
  let sinceMs = 0;
  if (sinceRaw !== null && sinceRaw !== '') {
    const parsed = Number(sinceRaw);
    if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
      return jsonAuthResponse({ ok: false, error: 'invalid_since' }, 400);
    }
    sinceMs = parsed;
  }

  try {
    const items = await listSyncDelta(env.DB, auth.user.id, sinceMs);
    let serverTime = auth.nowMs;
    for (const list of [items.markers, items.routes, items.tracks]) {
      for (let i = 0; i < list.length; i++) {
        const ts = Number(list[i].server_updated_at || 0);
        if (ts > serverTime) serverTime = ts;
      }
    }
    return jsonAuthResponse({ ok: true, serverTime, items }, 200);
  } catch {
    return jsonAuthResponse({ ok: false, error: 'sync_read_failed' }, 500);
  }
}

export async function handleSyncBlob(request, env, type, id, deps = {}) {
  const method = String(request?.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    return jsonAuthResponse({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'GET' });
  }
  const auth = await requireSyncUser(request, env, deps);
  if (auth.error) return auth.error;

  if (!isValidBlobType(type) || !isSafeSyncId(id)) {
    return jsonAuthResponse({ ok: false, error: 'invalid_blob_ref' }, 400);
  }
  const r2 = env?.TRACKS_BUCKET;
  if (!r2 || typeof r2.get !== 'function') {
    return jsonAuthResponse({ ok: false, error: 'r2_unavailable' }, 503);
  }

  try {
    const meta = await getOwnedBlobMeta(env.DB, auth.user.id, type, id);
    const expectedKey = buildSyncR2Key(auth.user.id, type, id);
    if (!meta || meta.deleted_at !== null || meta.r2_key !== expectedKey) {
      return jsonAuthResponse({ ok: false, error: 'not_found' }, 404);
    }
    const obj = await r2.get(expectedKey);
    if (!obj) {
      return jsonAuthResponse({ ok: false, error: 'not_found' }, 404);
    }
    const text = typeof obj.text === 'function' ? await obj.text() : String(obj.body || '');
    return new Response(text, { status: 200, headers: BLOB_HEADERS });
  } catch {
    return jsonAuthResponse({ ok: false, error: 'blob_read_failed' }, 500);
  }
}

export async function handleSyncPush(request, env, deps = {}) {
  const method = String(request?.method || 'POST').toUpperCase();
  if (method !== 'POST') {
    return jsonAuthResponse({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'POST' });
  }
  if (!isAllowedOrigin(request)) {
    return jsonAuthResponse({ ok: false, error: 'forbidden_origin' }, 403);
  }
  const auth = await requireSyncUser(request, env, deps);
  if (auth.error) return auth.error;

  let body = null;
  try {
    body = await request.json();
  } catch {
    return jsonAuthResponse({ ok: false, error: 'invalid_json' }, 400);
  }
  if (!body || !Array.isArray(body.changes)) {
    return jsonAuthResponse({ ok: false, error: 'invalid_changes' }, 400);
  }
  if (body.changes.length > MAX_SYNC_BATCH) {
    return jsonAuthResponse({ ok: false, error: 'batch_too_large', max: MAX_SYNC_BATCH }, 400);
  }

  let serverTime = auth.nowMs;
  const applied = [];
  const conflicts = [];

  for (let i = 0; i < body.changes.length; i++) {
    const ch = body.changes[i];
    if (!ch || typeof ch !== 'object') {
      return jsonAuthResponse({ ok: false, error: 'invalid_change_entry', index: i }, 400);
    }
    const type = ch.type;
    const op = ch.op === 'delete' ? 'delete' : (ch.op === 'upsert' ? 'upsert' : '');
    const id = ch.id;
    if (!isValidSyncType(type) || !op || !isSafeSyncId(id)) {
      return jsonAuthResponse({ ok: false, error: 'invalid_change_fields', index: i }, 400);
    }

    const updatedAt = clampClientTimestamp(ch.updated_at ?? ch.updatedAt, auth.nowMs);
    const opServerNow = Math.max(serverTime, auth.nowMs);

    try {
      let res;
      if (type === 'marker') {
        if (op === 'delete') {
          res = await applyMarkerDelete(env.DB, auth.user.id, id, updatedAt, opServerNow);
        } else {
          const valid = validateMarkerUpsert(ch.data, id, updatedAt);
          res = await applyMarkerUpsert(env.DB, auth.user.id, valid, opServerNow);
        }
      } else if (op === 'delete') {
        res = await applyBlobDelete(env.DB, env.TRACKS_BUCKET, auth.user.id, type, id, updatedAt, opServerNow);
      } else {
        const valid = await validateBlobUpsert(type, ch.data, id, updatedAt);
        res = await applyBlobUpsert(env.DB, env.TRACKS_BUCKET, auth.user.id, type, valid, opServerNow);
      }

      if (res.serverUpdatedAt && res.serverUpdatedAt > serverTime) {
        serverTime = res.serverUpdatedAt;
      }
      if (res.conflict) {
        conflicts.push({ type, id, reason: 'stale_timestamp', serverItem: res.serverItem });
      } else {
        applied.push({
          type,
          id,
          op,
          updated_at: res.item?.updated_at ?? updatedAt,
          server_updated_at: res.serverUpdatedAt ?? serverTime,
          content_hash: res.item?.content_hash || undefined
        });
      }
    } catch (err) {
      const status = Number(err?.status) || 500;
      const code = typeof err?.code === 'string' ? err.code : 'sync_push_failed';
      return jsonAuthResponse({ ok: false, error: code, index: i }, status);
    }
  }

  return jsonAuthResponse({ ok: true, serverTime, applied, conflicts }, 200);
}
