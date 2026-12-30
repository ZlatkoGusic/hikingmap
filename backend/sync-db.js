// ViaPeak — Parameterized Cloudflare D1 + R2 Cloud Sync Repository (0 external deps)
// Enforces strict user_id ownership on every query & R2-first write / D1-first soft-delete ordering.

import { buildSyncR2Key, syncErr } from './sync-validation.js';

function safeParseMeta(raw) {
  if (typeof raw !== 'string' || !raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function formatMarkerRow(row) {
  if (!row) return null;
  const meta = safeParseMeta(row.meta_json);
  return {
    id: row.id,
    name: row.name,
    lat: Number(row.lat),
    lon: Number(row.lon),
    ele: row.ele != null ? Number(row.ele) : null,
    icon: row.icon || meta.cat || 'pin',
    cat: meta.cat || row.icon || 'pin',
    color: meta.color || null,
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    eleSource: meta.eleSource || null,
    note: row.note || '',
    createdAt: Number(meta.createdAt || row.updated_at || 0),
    updated_at: Number(row.updated_at),
    server_updated_at: Number(row.server_updated_at || 0),
    deleted_at: row.deleted_at != null ? Number(row.deleted_at) : null
  };
}

export function formatRouteRow(row) {
  if (!row) return null;
  const meta = safeParseMeta(row.meta_json);
  return {
    id: row.id,
    name: row.name,
    r2_key: row.r2_key,
    size_bytes: Number(row.size_bytes || 0),
    content_hash: row.content_hash || '',
    distance_m: row.distance_m != null ? Number(row.distance_m) : null,
    ascent_m: row.ascent_m != null ? Number(row.ascent_m) : null,
    est_ms: row.est_ms != null ? Number(row.est_ms) : null,
    profile: row.profile || null,
    date: Number(meta.date || row.updated_at || 0),
    pointCount: Number(meta.pointCount || 0),
    updated_at: Number(row.updated_at),
    server_updated_at: Number(row.server_updated_at || 0),
    deleted_at: row.deleted_at != null ? Number(row.deleted_at) : null
  };
}

export function formatTrackRow(row) {
  if (!row) return null;
  const meta = safeParseMeta(row.meta_json);
  return {
    id: row.id,
    name: row.name,
    r2_key: row.r2_key,
    size_bytes: Number(row.size_bytes || 0),
    content_hash: row.content_hash || row.sha256 || '',
    distance_m: row.distance_m != null ? Number(row.distance_m) : null,
    ascent_m: row.ascent_m != null ? Number(row.ascent_m) : null,
    duration_s: row.duration_s != null ? Number(row.duration_s) : null,
    started_at: row.started_at != null ? Number(row.started_at) : null,
    date: Number(meta.date || row.started_at || row.updated_at || 0),
    color: meta.color || null,
    pointCount: Number(meta.pointCount || 0),
    updated_at: Number(row.updated_at),
    server_updated_at: Number(row.server_updated_at || 0),
    deleted_at: row.deleted_at != null ? Number(row.deleted_at) : null
  };
}

export async function listSyncDelta(db, userId, sinceMs = 0) {
  const cmp = sinceMs > 0 ? '>' : '>=';
  const [mRes, rRes, tRes] = await Promise.all([
    db.prepare(
      `SELECT id, user_id, name, lat, lon, ele, icon, note, meta_json, updated_at, server_updated_at, deleted_at
       FROM markers WHERE user_id = ? AND server_updated_at ${cmp} ? ORDER BY server_updated_at ASC, id ASC`
    ).bind(userId, sinceMs).all(),
    db.prepare(
      `SELECT id, user_id, name, r2_key, size_bytes, content_hash, distance_m, ascent_m, est_ms, profile, meta_json, updated_at, server_updated_at, deleted_at
       FROM routes WHERE user_id = ? AND server_updated_at ${cmp} ? ORDER BY server_updated_at ASC, id ASC`
    ).bind(userId, sinceMs).all(),
    db.prepare(
      `SELECT id, user_id, name, r2_key, size_bytes, sha256, content_hash, distance_m, ascent_m, duration_s, started_at, meta_json, updated_at, server_updated_at, deleted_at
       FROM tracks WHERE user_id = ? AND server_updated_at ${cmp} ? ORDER BY server_updated_at ASC, id ASC`
    ).bind(userId, sinceMs).all()
  ]);

  return {
    markers: (mRes?.results || []).map(formatMarkerRow),
    routes: (rRes?.results || []).map(formatRouteRow),
    tracks: (tRes?.results || []).map(formatTrackRow)
  };
}

export async function getOwnedBlobMeta(db, userId, type, id) {
  const sql = type === 'route'
    ? 'SELECT id, user_id, r2_key, content_hash, updated_at, server_updated_at, deleted_at FROM routes WHERE user_id = ? AND id = ?'
    : 'SELECT id, user_id, r2_key, sha256, content_hash, updated_at, server_updated_at, deleted_at FROM tracks WHERE user_id = ? AND id = ?';
  return (await db.prepare(sql).bind(userId, id).first()) || null;
}

export async function applyMarkerUpsert(db, userId, m, serverNow) {
  const existing = await db.prepare(
    'SELECT id, user_id, name, lat, lon, ele, icon, note, meta_json, updated_at, server_updated_at, deleted_at FROM markers WHERE user_id = ? AND id = ?'
  ).bind(userId, m.id).first();

  if (existing && m.updatedAt < Number(existing.updated_at)) {
    return { applied: false, conflict: true, serverItem: formatMarkerRow(existing) };
  }

  const srvTs = Math.max(serverNow, Number(existing?.server_updated_at || 0) + 1);
  await db.prepare(
    `INSERT INTO markers (id, user_id, name, lat, lon, ele, icon, note, meta_json, updated_at, server_updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(user_id, id) DO UPDATE SET
       name = excluded.name, lat = excluded.lat, lon = excluded.lon, ele = excluded.ele,
       icon = excluded.icon, note = excluded.note, meta_json = excluded.meta_json,
       updated_at = excluded.updated_at, server_updated_at = excluded.server_updated_at, deleted_at = NULL`
  ).bind(m.id, userId, m.name, m.lat, m.lon, m.ele, m.icon, m.note, m.metaJson, m.updatedAt, srvTs).run();

  return {
    applied: true,
    serverUpdatedAt: srvTs,
    item: formatMarkerRow({
      id: m.id, name: m.name, lat: m.lat, lon: m.lon, ele: m.ele, icon: m.icon,
      note: m.note, meta_json: m.metaJson, updated_at: m.updatedAt, server_updated_at: srvTs, deleted_at: null
    })
  };
}

export async function applyMarkerDelete(db, userId, id, deletedAt, serverNow) {
  const existing = await db.prepare(
    'SELECT id, user_id, name, lat, lon, ele, icon, note, meta_json, updated_at, server_updated_at, deleted_at FROM markers WHERE user_id = ? AND id = ?'
  ).bind(userId, id).first();

  if (!existing) {
    return { applied: true, serverUpdatedAt: serverNow, item: { id, deleted_at: deletedAt, updated_at: deletedAt, server_updated_at: serverNow } };
  }
  if (deletedAt < Number(existing.updated_at)) {
    return { applied: false, conflict: true, serverItem: formatMarkerRow(existing) };
  }

  const srvTs = Math.max(serverNow, Number(existing.server_updated_at || 0) + 1);
  await db.prepare(
    'UPDATE markers SET deleted_at = ?, updated_at = ?, server_updated_at = ? WHERE user_id = ? AND id = ?'
  ).bind(deletedAt, deletedAt, srvTs, userId, id).run();

  return {
    applied: true,
    serverUpdatedAt: srvTs,
    item: formatMarkerRow({ ...existing, deleted_at: deletedAt, updated_at: deletedAt, server_updated_at: srvTs })
  };
}

export async function applyBlobUpsert(db, r2, userId, type, b, serverNow) {
  if (!r2 || typeof r2.put !== 'function') throw syncErr('r2_unavailable', 503);
  const r2Key = buildSyncR2Key(userId, type, b.id);
  const table = type === 'route' ? 'routes' : 'tracks';
  const selectSql = type === 'route'
    ? 'SELECT id, user_id, name, r2_key, size_bytes, content_hash, distance_m, ascent_m, est_ms, profile, meta_json, updated_at, server_updated_at, deleted_at FROM routes WHERE user_id = ? AND id = ?'
    : 'SELECT id, user_id, name, r2_key, size_bytes, sha256, content_hash, distance_m, ascent_m, duration_s, started_at, meta_json, updated_at, server_updated_at, deleted_at FROM tracks WHERE user_id = ? AND id = ?';
  const existing = await db.prepare(selectSql).bind(userId, b.id).first();

  if (existing && b.updatedAt < Number(existing.updated_at)) {
    return {
      applied: false,
      conflict: true,
      serverItem: type === 'route' ? formatRouteRow(existing) : formatTrackRow(existing)
    };
  }

  // Consistency rule: ALWAYS write R2 BEFORE upserting D1 metadata
  const existingHash = existing ? (existing.content_hash || existing.sha256 || '') : '';
  const needR2Put = !(existing && existing.deleted_at === null && existing.r2_key === r2Key && existingHash === b.contentHash);
  if (needR2Put) {
    await r2.put(r2Key, b.blobJson, {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
      customMetadata: { userId, type, id: b.id, contentHash: b.contentHash }
    });
  }

  const srvTs = Math.max(serverNow, Number(existing?.server_updated_at || 0) + 1);
  try {
    if (table === 'routes') {
      await db.prepare(
        `INSERT INTO routes (id, user_id, name, r2_key, size_bytes, content_hash, distance_m, ascent_m, est_ms, profile, meta_json, updated_at, server_updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(user_id, id) DO UPDATE SET
           name = excluded.name, r2_key = excluded.r2_key, size_bytes = excluded.size_bytes,
           content_hash = excluded.content_hash, distance_m = excluded.distance_m, ascent_m = excluded.ascent_m,
           est_ms = excluded.est_ms, profile = excluded.profile, meta_json = excluded.meta_json,
           updated_at = excluded.updated_at, server_updated_at = excluded.server_updated_at, deleted_at = NULL`
      ).bind(b.id, userId, b.name, r2Key, b.sizeBytes, b.contentHash, b.distanceM, b.ascentM, b.estMs, b.profile, b.metaJson, b.updatedAt, srvTs).run();
    } else {
      await db.prepare(
        `INSERT INTO tracks (id, user_id, name, r2_key, format, size_bytes, sha256, content_hash, distance_m, ascent_m, duration_s, started_at, meta_json, updated_at, server_updated_at, deleted_at)
         VALUES (?, ?, ?, ?, 'geojson', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(user_id, id) DO UPDATE SET
           name = excluded.name, r2_key = excluded.r2_key, format = 'geojson', size_bytes = excluded.size_bytes,
           sha256 = excluded.sha256, content_hash = excluded.content_hash, distance_m = excluded.distance_m,
           ascent_m = excluded.ascent_m, duration_s = excluded.duration_s, started_at = excluded.started_at,
           meta_json = excluded.meta_json, updated_at = excluded.updated_at,
           server_updated_at = excluded.server_updated_at, deleted_at = NULL`
      ).bind(b.id, userId, b.name, r2Key, b.sizeBytes, b.contentHash, b.contentHash, b.distanceM, b.ascentM, b.durationS, b.startedAt, b.metaJson, b.updatedAt, srvTs).run();
    }
  } catch (err) {
    if (needR2Put && !existing && typeof r2.delete === 'function') {
      try { await r2.delete(r2Key); } catch {}
    }
    throw err;
  }

  const saved = await db.prepare(selectSql).bind(userId, b.id).first();
  return {
    applied: true,
    serverUpdatedAt: srvTs,
    item: type === 'route' ? formatRouteRow(saved) : formatTrackRow(saved)
  };
}

export async function applyBlobDelete(db, r2, userId, type, id, deletedAt, serverNow) {
  const selectSql = type === 'route'
    ? 'SELECT id, user_id, name, r2_key, size_bytes, content_hash, distance_m, ascent_m, est_ms, profile, meta_json, updated_at, server_updated_at, deleted_at FROM routes WHERE user_id = ? AND id = ?'
    : 'SELECT id, user_id, name, r2_key, size_bytes, sha256, content_hash, distance_m, ascent_m, duration_s, started_at, meta_json, updated_at, server_updated_at, deleted_at FROM tracks WHERE user_id = ? AND id = ?';
  const existing = await db.prepare(selectSql).bind(userId, id).first();

  if (!existing) {
    return { applied: true, serverUpdatedAt: serverNow, item: { id, deleted_at: deletedAt, updated_at: deletedAt, server_updated_at: serverNow } };
  }
  if (deletedAt < Number(existing.updated_at)) {
    return {
      applied: false,
      conflict: true,
      serverItem: type === 'route' ? formatRouteRow(existing) : formatTrackRow(existing)
    };
  }

  // Consistency rule: FIRST mark deleted_at in D1, THEN best-effort delete R2 object
  const srvTs = Math.max(serverNow, Number(existing.server_updated_at || 0) + 1);
  const updSql = type === 'route'
    ? 'UPDATE routes SET deleted_at = ?, updated_at = ?, server_updated_at = ? WHERE user_id = ? AND id = ?'
    : 'UPDATE tracks SET deleted_at = ?, updated_at = ?, server_updated_at = ? WHERE user_id = ? AND id = ?';
  await db.prepare(updSql).bind(deletedAt, deletedAt, srvTs, userId, id).run();

  if (existing.r2_key && r2 && typeof r2.delete === 'function') {
    const expectedKey = buildSyncR2Key(userId, type, id);
    if (existing.r2_key === expectedKey) {
      try { await r2.delete(expectedKey); } catch {}
    }
  }

  const nextRow = { ...existing, deleted_at: deletedAt, updated_at: deletedAt, server_updated_at: srvTs };
  return {
    applied: true,
    serverUpdatedAt: srvTs,
    item: type === 'route' ? formatRouteRow(nextRow) : formatTrackRow(nextRow)
  };
}
