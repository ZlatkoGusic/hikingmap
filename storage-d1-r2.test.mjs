import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { ENTITLEMENT_LIMITS } from './js/math/entitlements-math.js';
import {
  FREE_CLOUD_LIMITS, MAX_SETTINGS_BYTES, MAX_TRACK_BYTES,
  buildTrackR2Key, isSafeId, isValidSha256, isValidTrackR2Key,
  normalizeEmail, resolveEffectivePlan, validateCoordinates
} from './backend/storage-rules.js';
import { deleteTrackFiles, getTrackFile, putTrackFile } from './backend/r2-tracks.js';
import {
  countActiveMarkers, countActiveTracks, createUser, deleteUserCascade,
  findUserByEmail, findUserById, getUserSettings, listMarkersSince,
  listTracksSince, listUserTrackKeys, softDeleteMarker, softDeleteTrack,
  updateUserPlan, upsertMarker, upsertTrackMeta, upsertUserSettings
} from './backend/d1-repo.js';
import { onRequestGet as healthGet } from './functions/api/health.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const INIT_SQL = fs.readFileSync(path.join(ROOT, 'migrations/0001_init.sql'), 'utf8');
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

function createMemoryD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(INIT_SQL);

  const makeStmt = (sql, params = []) => ({
    sql,
    params,
    bind(...next) { return makeStmt(sql, next); },
    async first() { return sqlite.prepare(sql).get(...params) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...params) }; },
    async run() {
      const info = sqlite.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(info.changes || 0) } };
    }
  });

  return {
    sqlite,
    prepare(sql) { return makeStmt(sql); },
    async batch(stmts) {
      sqlite.exec('BEGIN IMMEDIATE;');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        sqlite.exec('COMMIT;');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK;');
        throw err;
      }
    }
  };
}

function createMemoryR2() {
  const store = new Map();
  const deleteCalls = [];
  return {
    store,
    deleteCalls,
    async put(key, body, opts = {}) { store.set(key, { body, opts }); },
    async get(key) { return store.get(key) ?? null; },
    async delete(keys) {
      const arr = Array.isArray(keys) ? keys : [keys];
      deleteCalls.push(arr.length);
      for (const k of arr) store.delete(k);
    }
  };
}

test('migrations/0001_init.sql: idempotent schema, 6 tables, 5 indices, CHECK & ON DELETE CASCADE', () => {
  const db = createMemoryD1();
  db.sqlite.exec(INIT_SQL); // idempotent re-run
  const tables = db.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((r) => r.name);
  assert.deepEqual(tables, ['auth_otps', 'billing_events', 'markers', 'tracks', 'user_settings', 'users']);

  const indices = db.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%' ORDER BY name").all().map((r) => r.name);
  assert.deepEqual(indices, [
    'idx_auth_otps_email_exp', 'idx_markers_user_updated',
    'idx_tracks_user_updated', 'idx_users_billing_customer', 'idx_users_email'
  ]);

  assert.throws(() => db.sqlite.prepare(
    "INSERT INTO users (id,email,plan,created_at,updated_at) VALUES ('user_bad1','a@b.co','vip',1,1)"
  ).run());
  assert.throws(() => db.sqlite.prepare(
    "INSERT INTO billing_events (event_id,provider,event_type,received_at) VALUES ('ev1','stripe','paid',1)"
  ).run());

  db.sqlite.prepare("INSERT INTO users (id,email,created_at,updated_at) VALUES ('user_cas1','c@b.co',1,1)").run();
  db.sqlite.prepare("INSERT INTO user_settings (user_id,settings_json,updated_at) VALUES ('user_cas1','{}',1)").run();
  db.sqlite.prepare("INSERT INTO markers (id,user_id,name,lat,lon,updated_at) VALUES ('mark_cas1','user_cas1','Peak',43.8,18.4,1)").run();
  db.sqlite.prepare("DELETE FROM users WHERE id='user_cas1'").run();
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS c FROM user_settings WHERE user_id='user_cas1'").get().c, 0);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS c FROM markers WHERE user_id='user_cas1'").get().c, 0);
});

test('backend/storage-rules.js: validators, path traversal guard, effective plan & 1:1 entitlements parity', () => {
  assert.equal(FREE_CLOUD_LIMITS.markers, ENTITLEMENT_LIMITS.freeAccountMarkers);
  assert.equal(FREE_CLOUD_LIMITS.tracks, ENTITLEMENT_LIMITS.freeAccountTracks);

  assert.equal(isSafeId('user_1234-ABCD'), true);
  for (const bad of ['', 'short', '../etc/passwd', 'user/12345', 'user\\12345', 'user 12345', 'a'.repeat(65)]) {
    assert.equal(isSafeId(bad), false, `Expected invalid ID: ${bad}`);
  }
  assert.equal(normalizeEmail('  Hiker@ViaPeak.APP '), 'hiker@viapeak.app');
  assert.throws(() => normalizeEmail('not-an-email'), { code: 'INVALID_INPUT' });
  assert.equal(isValidSha256(SHA_A.toUpperCase()), true);
  assert.equal(isValidSha256('xyz'), false);

  assert.deepEqual(validateCoordinates(43.8563, 18.4131), { lat: 43.8563, lon: 18.4131 });
  for (const [la, lo] of [[91, 0], [-91, 0], [0, 181], [NaN, 10], ['43', 18]]) {
    assert.throws(() => validateCoordinates(la, lo), { code: 'INVALID_INPUT' });
  }

  const key = buildTrackR2Key('user_12345678', 'track_12345678', 'gpx');
  assert.equal(key, 'tracks/user_12345678/track_12345678.gpx');
  assert.equal(isValidTrackR2Key(key), true);
  assert.equal(isValidTrackR2Key('tracks/../secret/track_12345678.gpx'), false);
  assert.equal(isValidTrackR2Key('tracks/user_12345678/track_12345678.kml'), false);
  assert.throws(() => buildTrackR2Key('../badid01', 'track_12345678', 'gpx'), { code: 'INVALID_INPUT' });
  assert.throws(() => buildTrackR2Key('user_12345678', 'track_12345678', 'kml'), { code: 'INVALID_INPUT' });

  const now = 1_700_000_000_000;
  assert.equal(resolveEffectivePlan({ plan: 'free' }, now), 'free');
  assert.equal(resolveEffectivePlan({ plan: 'pro', plan_expires_at: now + 5000 }, now), 'pro');
  assert.equal(resolveEffectivePlan({ plan: 'pro', plan_expires_at: now - 1 }, now), 'free');
  assert.equal(resolveEffectivePlan({ plan: 'founding', plan_expires_at: null }, now), 'founding');
});

test('backend/d1-repo.js: users, settings LWW & free/pro/founding marker limits', async () => {
  const db = createMemoryD1();
  const uid = 'user_free_0001';
  const now = 1_700_000_000_000;
  const created = await createUser(db, { id: uid, email: '  Test@ViaPeak.app ', displayName: 'Amir', createdAt: now });
  assert.equal(created.email, 'test@viapeak.app');
  assert.equal((await findUserByEmail(db, 'TEST@viapeak.app')).id, uid);
  assert.equal((await findUserById(db, uid)).plan, 'free');

  assert.equal((await upsertUserSettings(db, uid, { theme: 'night' }, 2000)).applied, true);
  assert.equal((await upsertUserSettings(db, uid, { theme: 'day' }, 1500)).applied, false);
  assert.equal(JSON.parse((await getUserSettings(db, uid)).settings_json).theme, 'night');
  await assert.rejects(
    () => upsertUserSettings(db, uid, JSON.stringify({ pad: 'x'.repeat(MAX_SETTINGS_BYTES) }), 3000),
    { code: 'PAYLOAD_TOO_LARGE' }
  );

  for (let i = 1; i <= 15; i++) {
    const id = `marker_${String(i).padStart(4, '0')}`;
    await upsertMarker(db, uid, { id, name: `Peak ${i}`, lat: 43.7 + i * 0.01, lon: 18.2, updatedAt: 1000 + i }, now);
  }
  assert.equal(await countActiveMarkers(db, uid), 15);

  // Updating existing 15th active marker MUST succeed even at 15/15
  const upd15 = await upsertMarker(db, uid, { id: 'marker_0015', name: 'Peak 15 Updated', lat: 43.85, lon: 18.2, updatedAt: 2000 }, now);
  assert.equal(upd15.applied, true);
  // Stale update must not overwrite newer marker
  const stale = await upsertMarker(db, uid, { id: 'marker_0015', name: 'Old Name', lat: 43.85, lon: 18.2, updatedAt: 1500 }, now);
  assert.equal(stale.applied, false);

  // 16th new marker on free plan MUST fail with CLOUD_LIMIT_EXCEEDED
  await assert.rejects(
    () => upsertMarker(db, uid, { id: 'marker_0016', name: 'Peak 16', lat: 43.9, lon: 18.3, updatedAt: 2100 }, now),
    { code: 'CLOUD_LIMIT_EXCEEDED' }
  );

  // Soft delete frees a slot; listMarkersSince includes tombstone
  assert.equal((await softDeleteMarker(db, uid, 'marker_0001', 2200)).applied, true);
  assert.equal(await countActiveMarkers(db, uid), 14);
  const since = await listMarkersSince(db, uid, 2000);
  assert.equal(since.some((m) => m.id === 'marker_0015' && m.name === 'Peak 15 Updated'), true);
  assert.equal(since.some((m) => m.id === 'marker_0001' && m.deleted_at === 2200), true);

  // Upgrade to pro -> 16+ markers succeed; founding also unlimited; expired pro reverts to free
  const proUser = await updateUserPlan(db, uid, { plan: 'pro', planExpiresAt: now + 60_000, billingProvider: 'polar', updatedAt: now });
  assert.equal(proUser.entitlement_version, 2);
  await upsertMarker(db, uid, { id: 'marker_0016', name: 'Peak 16', lat: 43.9, lon: 18.3, updatedAt: 2300 }, now);
  await upsertMarker(db, uid, { id: 'marker_0017', name: 'Peak 17', lat: 43.91, lon: 18.31, updatedAt: 2400 }, now);
  assert.equal(await countActiveMarkers(db, uid), 16);

  await assert.rejects(
    () => upsertMarker(db, uid, { id: 'marker_0018', name: 'Expired Pro', lat: 43.92, lon: 18.32, updatedAt: 2500 }, now + 120_000),
    { code: 'CLOUD_LIMIT_EXCEEDED' }
  );
  await updateUserPlan(db, uid, { plan: 'founding', planExpiresAt: null, billingProvider: 'manual', updatedAt: now + 1 });
  await upsertMarker(db, uid, { id: 'marker_0018', name: 'Founding Peak', lat: 43.92, lon: 18.32, updatedAt: 2600 }, now + 120_000);
  assert.equal(await countActiveMarkers(db, uid), 17);
});

test('backend/d1-repo.js + backend/r2-tracks.js: track limits, R2 put/get/delete chunking & cascade deletion', async () => {
  const db = createMemoryD1();
  const r2 = createMemoryR2();
  const uid = 'user_trk_00001';
  const otherUid = 'user_keep_0001';
  const now = 1_700_000_000_000;
  await createUser(db, { id: uid, email: 'trk@viapeak.app', createdAt: now });
  await createUser(db, { id: otherUid, email: 'keep@viapeak.app', createdAt: now });

  // R2 put/get/size/empty-delete validation
  const putRes = await putTrackFile(r2, uid, 'track_000001', 'geojson', '{"type":"FeatureCollection","features":[]}', { sha256: SHA_A });
  assert.equal(putRes.contentType, 'application/geo+json; charset=utf-8');
  assert.ok(await getTrackFile(r2, putRes.key));
  await assert.rejects(() => getTrackFile(r2, 'tracks/../bad/track_000001.geojson'), { code: 'INVALID_INPUT' });
  await assert.rejects(() => putTrackFile(r2, uid, 'track_000009', 'gpx', new Uint8Array(MAX_TRACK_BYTES + 1)), { code: 'PAYLOAD_TOO_LARGE' });
  assert.deepEqual(await deleteTrackFiles(r2, []), { deleted: 0 });
  assert.equal(r2.deleteCalls.length, 0);

  // Free limit: 3 tracks pass, updating 3rd active track passes, 4th new track throws CLOUD_LIMIT_EXCEEDED
  for (let i = 1; i <= 3; i++) {
    const tid = `track_00000${i}`;
    const fmt = i === 2 ? 'gpx' : 'geojson';
    await putTrackFile(r2, uid, tid, fmt, fmt === 'gpx' ? '<gpx/>' : '{}', { sha256: SHA_A });
    await upsertTrackMeta(db, uid, { id: tid, name: `Ridge ${i}`, format: fmt, sizeBytes: 128, sha256: SHA_A, updatedAt: 1000 + i }, now);
  }
  assert.equal(await countActiveTracks(db, uid), 3);
  assert.equal((await upsertTrackMeta(db, uid, { id: 'track_000003', name: 'Ridge 3 Renamed', format: 'geojson', sizeBytes: 256, sha256: SHA_B, updatedAt: 2000 }, now)).applied, true);
  await assert.rejects(
    () => upsertTrackMeta(db, uid, { id: 'track_000004', name: 'Ridge 4', format: 'geojson', sizeBytes: 128, sha256: SHA_A, updatedAt: 2100 }, now),
    { code: 'CLOUD_LIMIT_EXCEEDED' }
  );

  // Soft-delete track 2, seed settings + marker + OTP + billing_event + untouched user track
  await softDeleteTrack(db, uid, 'track_000002', 2200);
  assert.equal((await listTracksSince(db, uid, 2000)).length, 2);
  assert.equal((await listUserTrackKeys(db, uid)).length, 3); // includes soft-deleted!
  await upsertUserSettings(db, uid, { units: 'metric' }, 2200);
  await upsertMarker(db, uid, { id: 'marker_del_001', name: 'Camp', lat: 43.7, lon: 18.2, updatedAt: 2200 }, now);
  db.sqlite.prepare("INSERT INTO auth_otps (id,email,code_hash,expires_at,created_at) VALUES ('otp_1','trk@viapeak.app','hash',9999999999,1000)").run();
  db.sqlite.prepare("INSERT INTO billing_events (event_id,provider,event_type,user_id,received_at) VALUES ('ev_del_1','polar','subscription.active',?,1000)").run(uid);
  const keepPut = await putTrackFile(r2, otherUid, 'track_keep01', 'gpx', '<gpx/>', { sha256: SHA_B });
  await upsertTrackMeta(db, otherUid, { id: 'track_keep01', name: 'Keep', format: 'gpx', sizeBytes: 64, sha256: SHA_B, updatedAt: 1000 }, now);

  // Full account deletion cascade (/privacy#deletion)
  const delRes = await deleteUserCascade(db, r2, uid);
  assert.deepEqual(delRes, { deleted: true, r2Deleted: 3 });
  assert.equal(await findUserById(db, uid), null);
  assert.equal(await getUserSettings(db, uid), null);
  assert.equal(await countActiveMarkers(db, uid), 0);
  assert.equal((await listUserTrackKeys(db, uid)).length, 0);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS c FROM auth_otps WHERE email='trk@viapeak.app'").get().c, 0);
  assert.equal(db.sqlite.prepare("SELECT user_id FROM billing_events WHERE event_id='ev_del_1'").get().user_id, null);
  assert.equal(r2.store.has('tracks/user_trk_00001/track_000002.gpx'), false); // soft-deleted file also purged
  assert.equal(r2.store.has(keepPut.key), true); // other user untouched

  // Verify >500 keys delete chunking
  const bulkKeys = Array.from({ length: 505 }, (_, i) => `tracks/${otherUid}/bulk_${String(i).padStart(5, '0')}.gpx`);
  const beforeCalls = r2.deleteCalls.length;
  const bulkRes = await deleteTrackFiles(r2, bulkKeys);
  assert.deepEqual(bulkRes, { deleted: 505 });
  assert.deepEqual(r2.deleteCalls.slice(beforeCalls), [500, 5]);
});

test('functions/api/health.js & Cloudflare layout invariants', async () => {
  const r0 = await healthGet({ env: {} });
  assert.equal(r0.status, 200);
  assert.equal(r0.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await r0.json(), { ok: true, service: 'viapeak-api', bindings: { db: false, r2: false }, dbReady: false });

  const db = createMemoryD1();
  const r1 = await healthGet({ env: { DB: db, TRACKS_BUCKET: createMemoryR2() } });
  assert.deepEqual(await r1.json(), { ok: true, service: 'viapeak-api', bindings: { db: true, r2: true }, dbReady: true });

  const brokenDb = { prepare() { return { async first() { throw new Error('SECRET_INTERNAL_UUID_999'); } }; } };
  const r2 = await healthGet({ env: { DB: brokenDb, TRACKS_BUCKET: {} } });
  const text2 = await r2.text();
  assert.equal(r2.status, 200);
  assert.equal(text2.includes('SECRET_INTERNAL_UUID_999'), false);
  assert.deepEqual(JSON.parse(text2), { ok: true, service: 'viapeak-api', bindings: { db: true, r2: true }, dbReady: false });

  // Layout safety: wrangler.example.toml present, no placeholder wrangler.toml, functions/ contains only api/health.js
  assert.equal(fs.existsSync(path.join(ROOT, 'wrangler.example.toml')), true);
  if (fs.existsSync(path.join(ROOT, 'wrangler.toml'))) {
    assert.equal(fs.readFileSync(path.join(ROOT, 'wrangler.toml'), 'utf8').includes('REPLACE_WITH_CLOUDFLARE_D1_ID'), false);
  }
  const fnFiles = [];
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full);
      else fnFiles.push(path.relative(ROOT, full).split(path.sep).join('/'));
    }
  };
  walk(path.join(ROOT, 'functions'));
  assert.deepEqual(fnFiles, ['functions/api/health.js']);
});
