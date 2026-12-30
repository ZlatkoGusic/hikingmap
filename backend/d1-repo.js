// ViaPeak — Parameterized Cloudflare D1 Repository Layer (0 external deps)
import {
  FREE_CLOUD_LIMITS, MAX_NAME_LEN, MAX_NOTE_LEN, MAX_SETTINGS_BYTES, MAX_TRACK_BYTES,
  VALID_BILLING_PROVIDERS, VALID_PLANS, assertOptionalFinite, assertPositiveInt,
  buildTrackR2Key, isSafeId, isValidSha256, makeStorageError, normalizeEmail,
  normalizeTextField, resolveEffectivePlan, utf8ByteLength, validateCoordinates
} from './storage-rules.js';
import { deleteTrackFiles } from './r2-tracks.js';

const assertId = (id, label = 'id') => { if (!isSafeId(id)) throw makeStorageError('INVALID_INPUT', `Invalid ${label}`); return id; };
const assertPlan = (p) => { if (typeof p !== 'string' || !VALID_PLANS.has(p)) throw makeStorageError('INVALID_INPUT', 'Invalid plan'); return p; };
const assertProvider = (p) => {
  if (p === null || p === undefined) return null;
  if (typeof p !== 'string' || !VALID_BILLING_PROVIDERS.has(p)) throw makeStorageError('INVALID_INPUT', 'Invalid billing provider');
  return p;
};
const assertSinceMs = (v) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw makeStorageError('INVALID_INPUT', 'Invalid sinceMs'); return v; };

async function checkCloudQuota(db, userId, kind, id, updatedAt, nowMs) {
  const user = await findUserById(db, userId);
  if (!user) throw makeStorageError('USER_NOT_FOUND', 'User not found');
  const plan = resolveEffectivePlan(user, nowMs);
  const existingSql = kind === 'markers'
    ? 'SELECT deleted_at, updated_at FROM markers WHERE user_id = ? AND id = ?'
    : 'SELECT deleted_at, updated_at FROM tracks WHERE user_id = ? AND id = ?';
  const existing = await db.prepare(existingSql).bind(userId, id).first();
  if (existing && existing.deleted_at === null) return { stale: false, plan };
  if (existing && updatedAt < existing.updated_at) return { stale: true, plan };
  if (plan === 'free') {
    const active = kind === 'markers' ? await countActiveMarkers(db, userId) : await countActiveTracks(db, userId);
    const limit = kind === 'markers' ? FREE_CLOUD_LIMITS.markers : FREE_CLOUD_LIMITS.tracks;
    if (active >= limit) {
      throw makeStorageError('CLOUD_LIMIT_EXCEEDED', `Free cloud ${kind} limit reached`);
    }
  }
  return { stale: false, plan };
}

export async function findUserByEmail(db, email) {
  return (await db.prepare('SELECT * FROM users WHERE email = ?').bind(normalizeEmail(email)).first()) || null;
}
export async function findUserById(db, userId) {
  return (await db.prepare('SELECT * FROM users WHERE id = ?').bind(assertId(userId, 'userId')).first()) || null;
}

function parseBillingFields(src, defaultPlan) {
  const plan = assertPlan(src.plan ?? defaultPlan);
  const expRaw = src.planExpiresAt ?? src.plan_expires_at ?? null;
  return {
    plan,
    planExpiresAt: expRaw === null ? null : assertPositiveInt(expRaw, 'planExpiresAt'),
    provider: assertProvider(src.billingProvider ?? src.billing_provider ?? null),
    custId: normalizeTextField(src.billingCustomerId ?? src.billing_customer_id, 128, { label: 'billingCustomerId' }),
    subId: normalizeTextField(src.billingSubscriptionId ?? src.billing_subscription_id, 128, { label: 'billingSubscriptionId' })
  };
}

export async function createUser(db, user) {
  if (!user || typeof user !== 'object') throw makeStorageError('INVALID_INPUT', 'Missing user');
  const id = assertId(user.id, 'userId');
  const email = normalizeEmail(user.email);
  const googleSub = normalizeTextField(user.googleSub ?? user.google_sub, 128, { label: 'googleSub' });
  const displayName = normalizeTextField(user.displayName ?? user.display_name, MAX_NAME_LEN, { label: 'displayName' });
  const { plan, planExpiresAt, provider, custId, subId } = parseBillingFields(user, 'free');
  const now = assertPositiveInt(user.createdAt ?? user.created_at ?? Date.now(), 'createdAt');
  const updatedAt = assertPositiveInt(user.updatedAt ?? user.updated_at ?? now, 'updatedAt');

  await db.prepare(
    `INSERT INTO users (id, email, google_sub, display_name, plan, plan_expires_at,
      billing_provider, billing_customer_id, billing_subscription_id, entitlement_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).bind(id, email, googleSub, displayName, plan, planExpiresAt, provider, custId, subId, now, updatedAt).run();
  return findUserById(db, id);
}

export async function updateUserPlan(db, userId, patch) {
  assertId(userId, 'userId');
  if (!patch || typeof patch !== 'object') throw makeStorageError('INVALID_INPUT', 'Missing plan patch');
  const { plan, planExpiresAt, provider, custId, subId } = parseBillingFields(patch);
  const updatedAt = assertPositiveInt(patch.updatedAt ?? patch.updated_at ?? Date.now(), 'updatedAt');

  await db.prepare(
    `UPDATE users SET plan = ?, plan_expires_at = ?, billing_provider = ?,
      billing_customer_id = ?, billing_subscription_id = ?,
      entitlement_version = entitlement_version + 1, updated_at = ?
     WHERE id = ?`
  ).bind(plan, planExpiresAt, provider, custId, subId, updatedAt, userId).run();
  return findUserById(db, userId);
}

export async function getUserSettings(db, userId) {
  assertId(userId, 'userId');
  return (await db.prepare('SELECT user_id, settings_json, updated_at FROM user_settings WHERE user_id = ?').bind(userId).first()) || null;
}

export async function upsertUserSettings(db, userId, settingsInput, updatedAt) {
  assertId(userId, 'userId');
  const ts = assertPositiveInt(updatedAt, 'updatedAt');
  const jsonStr = typeof settingsInput === 'string'
    ? settingsInput
    : (settingsInput && typeof settingsInput === 'object' ? JSON.stringify(settingsInput) : null);
  if (typeof jsonStr !== 'string') throw makeStorageError('INVALID_INPUT', 'Invalid settings JSON');
  try { JSON.parse(jsonStr); } catch { throw makeStorageError('INVALID_INPUT', 'Malformed settings JSON'); }
  if (utf8ByteLength(jsonStr) > MAX_SETTINGS_BYTES) {
    throw makeStorageError('PAYLOAD_TOO_LARGE', `Settings exceed ${MAX_SETTINGS_BYTES} bytes`);
  }
  const res = await db.prepare(
    `INSERT INTO user_settings (user_id, settings_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = excluded.updated_at
     WHERE excluded.updated_at >= user_settings.updated_at`
  ).bind(userId, jsonStr, ts).run();
  return { applied: Number(res?.meta?.changes ?? 0) > 0 };
}

export async function countActiveMarkers(db, userId) {
  assertId(userId, 'userId');
  const row = await db.prepare('SELECT COUNT(*) AS cnt FROM markers WHERE user_id = ? AND deleted_at IS NULL').bind(userId).first();
  return Number(row?.cnt || 0);
}

export async function listMarkersSince(db, userId, sinceMs = 0) {
  assertId(userId, 'userId');
  const res = await db.prepare(
    `SELECT id, user_id, name, lat, lon, ele, icon, note, updated_at, deleted_at
     FROM markers WHERE user_id = ? AND updated_at >= ? ORDER BY updated_at ASC, id ASC`
  ).bind(userId, assertSinceMs(sinceMs)).all();
  return res?.results || [];
}

export async function upsertMarker(db, userId, marker, nowMs = Date.now()) {
  assertId(userId, 'userId');
  if (!marker || typeof marker !== 'object') throw makeStorageError('INVALID_INPUT', 'Missing marker');
  const id = assertId(marker.id, 'markerId');
  const name = normalizeTextField(marker.name, MAX_NAME_LEN, { required: true, label: 'marker.name' });
  const { lat, lon } = validateCoordinates(marker.lat, marker.lon);
  const ele = assertOptionalFinite(marker.ele, 'marker.ele');
  const icon = normalizeTextField(marker.icon, 48, { label: 'marker.icon' });
  const note = normalizeTextField(marker.note, MAX_NOTE_LEN, { label: 'marker.note' });
  const updatedAt = assertPositiveInt(marker.updatedAt ?? marker.updated_at, 'marker.updatedAt');

  const { stale, plan } = await checkCloudQuota(db, userId, 'markers', id, updatedAt, nowMs);
  if (stale) return { applied: false, reason: 'stale', plan };
  const res = await db.prepare(
    `INSERT INTO markers (id, user_id, name, lat, lon, ele, icon, note, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(user_id, id) DO UPDATE SET
       name = excluded.name, lat = excluded.lat, lon = excluded.lon, ele = excluded.ele,
       icon = excluded.icon, note = excluded.note, updated_at = excluded.updated_at, deleted_at = NULL
     WHERE excluded.updated_at >= markers.updated_at`
  ).bind(id, userId, name, lat, lon, ele, icon, note, updatedAt).run();
  return { applied: Number(res?.meta?.changes ?? 0) > 0, plan };
}

export async function softDeleteMarker(db, userId, markerId, deletedAt) {
  const ts = assertPositiveInt(deletedAt, 'deletedAt');
  const res = await db.prepare('UPDATE markers SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ? AND updated_at <= ?')
    .bind(ts, ts, assertId(userId, 'userId'), assertId(markerId, 'markerId'), ts).run();
  return { applied: Number(res?.meta?.changes ?? 0) > 0 };
}

export async function countActiveTracks(db, userId) {
  const row = await db.prepare('SELECT COUNT(*) AS cnt FROM tracks WHERE user_id = ? AND deleted_at IS NULL').bind(assertId(userId, 'userId')).first();
  return Number(row?.cnt || 0);
}

export async function listTracksSince(db, userId, sinceMs = 0) {
  const res = await db.prepare(
    `SELECT id, user_id, name, r2_key, format, size_bytes, sha256, distance_m, ascent_m, duration_s, started_at, updated_at, deleted_at
     FROM tracks WHERE user_id = ? AND updated_at >= ? ORDER BY updated_at ASC, id ASC`
  ).bind(assertId(userId, 'userId'), assertSinceMs(sinceMs)).all();
  return res?.results || [];
}

export async function upsertTrackMeta(db, userId, track, nowMs = Date.now()) {
  assertId(userId, 'userId');
  if (!track || typeof track !== 'object') throw makeStorageError('INVALID_INPUT', 'Missing track');
  const id = assertId(track.id, 'trackId');
  const name = normalizeTextField(track.name, MAX_NAME_LEN, { required: true, label: 'track.name' });
  const format = track.format || 'geojson';
  const expectedKey = buildTrackR2Key(userId, id, format);
  const suppliedKey = track.r2Key ?? track.r2_key;
  if (suppliedKey !== undefined && suppliedKey !== null && suppliedKey !== expectedKey) {
    throw makeStorageError('INVALID_INPUT', 'Track r2_key mismatch');
  }
  const sizeBytes = assertPositiveInt(track.sizeBytes ?? track.size_bytes, 'track.sizeBytes');
  if (sizeBytes > MAX_TRACK_BYTES) throw makeStorageError('PAYLOAD_TOO_LARGE', `Track exceeds ${MAX_TRACK_BYTES} bytes`);
  if (!isValidSha256(track.sha256)) throw makeStorageError('INVALID_INPUT', 'Invalid track sha256');
  const sha256 = track.sha256.toLowerCase();
  const distanceM = assertOptionalFinite(track.distanceM ?? track.distance_m, 'track.distanceM');
  const ascentM = assertOptionalFinite(track.ascentM ?? track.ascent_m, 'track.ascentM');
  const durRaw = track.durationS ?? track.duration_s ?? null;
  if (durRaw !== null && (!Number.isInteger(durRaw) || durRaw < 0)) throw makeStorageError('INVALID_INPUT', 'Invalid track.durationS');
  const startRaw = track.startedAt ?? track.started_at ?? null;
  const startedAt = startRaw === null ? null : assertPositiveInt(startRaw, 'track.startedAt');
  const updatedAt = assertPositiveInt(track.updatedAt ?? track.updated_at, 'track.updatedAt');

  const { stale, plan } = await checkCloudQuota(db, userId, 'tracks', id, updatedAt, nowMs);
  if (stale) return { applied: false, reason: 'stale', r2Key: expectedKey, plan };
  const res = await db.prepare(
    `INSERT INTO tracks (id, user_id, name, r2_key, format, size_bytes, sha256, distance_m, ascent_m, duration_s, started_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(user_id, id) DO UPDATE SET
       name = excluded.name, r2_key = excluded.r2_key, format = excluded.format, size_bytes = excluded.size_bytes,
       sha256 = excluded.sha256, distance_m = excluded.distance_m, ascent_m = excluded.ascent_m,
       duration_s = excluded.duration_s, started_at = excluded.started_at, updated_at = excluded.updated_at, deleted_at = NULL
     WHERE excluded.updated_at >= tracks.updated_at`
  ).bind(id, userId, name, expectedKey, format, sizeBytes, sha256, distanceM, ascentM, durRaw, startedAt, updatedAt).run();
  return { applied: Number(res?.meta?.changes ?? 0) > 0, r2Key: expectedKey, plan };
}

export async function softDeleteTrack(db, userId, trackId, deletedAt) {
  const ts = assertPositiveInt(deletedAt, 'deletedAt');
  const res = await db.prepare('UPDATE tracks SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ? AND updated_at <= ?')
    .bind(ts, ts, assertId(userId, 'userId'), assertId(trackId, 'trackId'), ts).run();
  return { applied: Number(res?.meta?.changes ?? 0) > 0 };
}

export async function listUserTrackKeys(db, userId) {
  const res = await db.prepare('SELECT r2_key FROM tracks WHERE user_id = ? ORDER BY r2_key ASC').bind(assertId(userId, 'userId')).all();
  return (res?.results || []).map((r) => r.r2_key).filter(Boolean);
}

export async function deleteUserCascade(db, r2, userId) {
  assertId(userId, 'userId');
  const user = await db.prepare('SELECT id, email FROM users WHERE id = ?').bind(userId).first();
  const keys = await listUserTrackKeys(db, userId);
  if (keys.length > 0) await deleteTrackFiles(r2, keys);
  const stmts = [
    db.prepare('DELETE FROM tracks WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM markers WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM user_settings WHERE user_id = ?').bind(userId)
  ];
  if (user && user.email) stmts.push(db.prepare('DELETE FROM auth_otps WHERE email = ?').bind(user.email));
  stmts.push(
    db.prepare('UPDATE billing_events SET user_id = NULL WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM users WHERE id = ?').bind(userId)
  );
  await db.batch(stmts);
  return { deleted: Boolean(user), r2Deleted: keys.length };
}
