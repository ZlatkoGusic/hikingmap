import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import worker from './backend/worker.js';
import { hmacSha256Hex, randomToken } from './backend/auth-crypto.js';
import { createSession, upsertEmailUser } from './backend/auth-db.js';
import { handleSyncBlob, handleSyncPush, handleSyncState } from './backend/sync-routes.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SQL_0001 = fs.readFileSync(path.join(ROOT, 'migrations/0001_init.sql'), 'utf8');
const SQL_0002 = fs.readFileSync(path.join(ROOT, 'migrations/0002_auth_sessions.sql'), 'utf8');
const SQL_0003 = fs.readFileSync(path.join(ROOT, 'migrations/0003_cloud_sync.sql'), 'utf8');
const TEST_SECRET = 'viapeak-sync-test-secret-abcdef0123456789';

function createSyncTestEnv() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(SQL_0001);
  sqlite.exec(SQL_0002);
  sqlite.exec(SQL_0003);

  const opLog = [];
  const r2Store = new Map();
  let failNextD1Write = false;

  const makeStmt = (sql, params = []) => ({
    bind(...next) { return makeStmt(sql, next); },
    async first() { return sqlite.prepare(sql).get(...params) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...params) }; },
    async run() {
      const trimmed = sql.trim();
      if (/^(INSERT|UPDATE|DELETE)/i.test(trimmed)) {
        opLog.push(`d1:${trimmed.split(/\s+/)[0].toLowerCase()}`);
        if (failNextD1Write) {
          failNextD1Write = false;
          throw new Error('simulated_d1_write_error');
        }
      }
      const r = sqlite.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(r.changes ?? 0) } };
    }
  });

  const bucket = {
    async put(key, val, opts) {
      opLog.push(`r2:put:${key}`);
      const body = typeof val === 'string' ? val : Buffer.from(val).toString('utf8');
      r2Store.set(key, { body, httpMetadata: opts?.httpMetadata || {} });
    },
    async get(key) {
      const item = r2Store.get(key);
      if (!item) return null;
      return {
        body: item.body,
        async text() { return item.body; },
        httpMetadata: item.httpMetadata
      };
    },
    async delete(key) {
      opLog.push(`r2:delete:${key}`);
      r2Store.delete(key);
    }
  };

  return {
    sqlite,
    r2Store,
    opLog,
    setFailNextD1Write(v) { failNextD1Write = Boolean(v); },
    env: {
      DB: { prepare(sql) { return makeStmt(sql); } },
      TRACKS_BUCKET: bucket,
      SESSION_SECRET: TEST_SECRET
    }
  };
}

async function createAuthedUser(env, email, nowMs) {
  const user = await upsertEmailUser(env.DB, { email, nowMs });
  const rawToken = randomToken(32);
  const tokenHash = await hmacSha256Hex(env.SESSION_SECRET, `session:${rawToken}`);
  await createSession(env.DB, { userId: user.id, tokenHash, nowMs });
  return { user, cookie: `vp_session=${rawToken}` };
}

function makeReq(urlPath, { method = 'GET', cookie = '', body = null, origin = 'https://viapeak.app' } = {}) {
  const headers = { Accept: 'application/json' };
  if (cookie) headers.Cookie = cookie;
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    if (origin) headers.Origin = origin;
  }
  return new Request(`https://viapeak.app${urlPath}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
}

test('Cloud Sync auth guard: 401 without or with expired session + no-store/nosniff headers', async () => {
  const { env } = createSyncTestEnv();
  const now = 1761000000000;

  for (const [reqPath, opts] of [
    ['/api/sync/state', { method: 'GET' }],
    ['/api/sync/push', { method: 'POST', body: { changes: [] } }],
    ['/api/sync/blob/route/rt_1', { method: 'GET' }]
  ]) {
    const res = await worker.fetch(makeReq(reqPath, opts), env);
    assert.equal(res.status, 401, `Expected 401 for ${reqPath}`);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  }

  // Expired session cookie must return 401
  const { cookie } = await createAuthedUser(env, 'expired@viapeak.app', now);
  const farFuture = now + 45 * 24 * 60 * 60 * 1000;
  const expRes = await handleSyncState(makeReq('/api/sync/state', { cookie }), env, { nowMs: () => farFuture });
  assert.equal(expRes.status, 401);

  // Cross-origin POST must be rejected with 403
  const csrfRes = await handleSyncPush(
    makeReq('/api/sync/push', { method: 'POST', cookie, body: { changes: [] }, origin: 'https://evil.example' }),
    env,
    { nowMs: () => now + 1000 }
  );
  assert.equal(csrfRes.status, 403);
});

test('Cloud Sync strict 2-user isolation on D1 state, push and R2 blob downloads', async () => {
  const { env, r2Store } = createSyncTestEnv();
  let now = 1761000000000;
  const nowMs = () => now;

  const userA = await createAuthedUser(env, 'alice@viapeak.app', now);
  const userB = await createAuthedUser(env, 'bob@viapeak.app', now);

  // User A pushes a marker, a planned route, and a recorded track
  const pushA = await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userA.cookie,
    body: {
      changes: [
        {
          type: 'marker',
          id: 'mk_alpha_1',
          op: 'upsert',
          updated_at: now,
          data: { name: 'Maglic Summit', lat: 43.281, lon: 18.733, ele: 2386, cat: 'peak', note: 'Clear view' }
        },
        {
          type: 'route',
          id: 'rt_alpha_1',
          op: 'upsert',
          updated_at: now,
          data: {
            name: 'Prijevor -> Maglic',
            blob: {
              id: 'rt_alpha_1',
              name: 'Prijevor -> Maglic',
              syncType: 'route',
              distM: 4200,
              ascM: 710,
              estMs: 7200000,
              prof: 'hike',
              pts: [{ lat: 43.27, lng: 18.72, alt: 1660 }, { lat: 43.281, lng: 18.733, alt: 2386 }],
              waypoints: [{ lat: 43.27, lon: 18.72 }, { lat: 43.281, lon: 18.733 }]
            }
          }
        },
        {
          type: 'track',
          id: 'tr_alpha_1',
          op: 'upsert',
          updated_at: now,
          data: {
            name: 'Morning Hike',
            blob: {
              id: 'tr_alpha_1',
              name: 'Morning Hike',
              syncType: 'track',
              distM: 3100,
              ascM: 320,
              durMs: 3600000,
              pts: [{ lat: 43.85, lng: 18.38, alt: 600, t: 1761000000000 }, { lat: 43.86, lng: 18.39, alt: 920, t: 1761003600000 }]
            }
          }
        }
      ]
    }
  }), env, { nowMs });

  assert.equal(pushA.status, 200);
  const pushABody = await pushA.json();
  assert.equal(pushABody.ok, true);
  assert.equal(pushABody.applied.length, 3);
  assert.equal(pushABody.conflicts.length, 0);

  // Verify R2 keys strictly follow users/<userId>/<type>/<id>.json
  assert.ok(r2Store.has(`users/${userA.user.id}/route/rt_alpha_1.json`));
  assert.ok(r2Store.has(`users/${userA.user.id}/track/tr_alpha_1.json`));

  // User A state contains metadata ONLY (no raw pts array leaked in /api/sync/state)
  const stateARes = await handleSyncState(makeReq('/api/sync/state?since=0', { cookie: userA.cookie }), env, { nowMs });
  assert.equal(stateARes.status, 200);
  const stateA = await stateARes.json();
  assert.equal(stateA.items.markers.length, 1);
  assert.equal(stateA.items.routes.length, 1);
  assert.equal(stateA.items.tracks.length, 1);
  assert.equal(stateA.items.routes[0].pts, undefined);
  assert.equal(stateA.items.tracks[0].pts, undefined);
  assert.ok(stateA.items.routes[0].content_hash.length === 64);

  // User A can download their own route blob
  const blobARes = await handleSyncBlob(makeReq('/api/sync/blob/route/rt_alpha_1', { cookie: userA.cookie }), env, 'route', 'rt_alpha_1', { nowMs });
  assert.equal(blobARes.status, 200);
  const blobA = await blobARes.json();
  assert.equal(blobA.id, 'rt_alpha_1');
  assert.equal(blobA.pts.length, 2);

  // User B sees ZERO items from User A
  const stateBRes = await handleSyncState(makeReq('/api/sync/state?since=0', { cookie: userB.cookie }), env, { nowMs });
  const stateB = await stateBRes.json();
  assert.deepEqual(stateB.items, { markers: [], routes: [], tracks: [] });

  // User B receives 404 when requesting User A's blobs
  const blobBRoute = await handleSyncBlob(makeReq('/api/sync/blob/route/rt_alpha_1', { cookie: userB.cookie }), env, 'route', 'rt_alpha_1', { nowMs });
  assert.equal(blobBRoute.status, 404);
  const blobBTrack = await handleSyncBlob(makeReq('/api/sync/blob/track/tr_alpha_1', { cookie: userB.cookie }), env, 'track', 'tr_alpha_1', { nowMs });
  assert.equal(blobBTrack.status, 404);

  // Path traversal id rejected with 400
  const badIdRes = await handleSyncBlob(makeReq('/api/sync/blob/route/..%2Fother', { cookie: userB.cookie }), env, 'route', '../other', { nowMs });
  assert.equal(badIdRes.status, 400);

  // User B deleting same ID does NOT affect User A's marker
  now += 5000;
  await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userB.cookie,
    body: { changes: [{ type: 'marker', id: 'mk_alpha_1', op: 'delete', updated_at: now }] }
  }), env, { nowMs });

  const stateAAfter = await (await handleSyncState(makeReq('/api/sync/state?since=0', { cookie: userA.cookie }), env, { nowMs })).json();
  assert.equal(stateAAfter.items.markers[0].deleted_at, null);
  assert.equal(stateAAfter.items.markers[0].name, 'Maglic Summit');
});

test('Cloud Sync delta cursor, LWW conflict resolution, future timestamp clamping & soft-delete R2 cleanup', async () => {
  const { env, r2Store, opLog } = createSyncTestEnv();
  let now = 1762000000000;
  const nowMs = () => now;
  const userA = await createAuthedUser(env, 'hiker@viapeak.app', now);

  // Push item with malicious far-future timestamp (+30 days) -> must be clamped to now + 60s
  const farFutureTs = now + 30 * 24 * 60 * 60 * 1000;
  const p1 = await (await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userA.cookie,
    body: {
      changes: [{
        type: 'marker',
        id: 'mk_lww_1',
        op: 'upsert',
        updated_at: farFutureTs,
        data: { name: 'Initial', lat: 43.8, lon: 18.4, cat: 'camp' }
      }]
    }
  }), env, { nowMs })).json();
  assert.equal(p1.applied[0].updated_at, now + 60_000);
  const cursorAfterP1 = p1.serverTime;

  // Delta query with since=cursorAfterP1 returns empty
  const deltaEmpty = await (await handleSyncState(makeReq(`/api/sync/state?since=${cursorAfterP1}`, { cookie: userA.cookie }), env, { nowMs })).json();
  assert.deepEqual(deltaEmpty.items, { markers: [], routes: [], tracks: [] });

  // Stale update (older than clamped updated_at) returns conflict with authoritative serverItem
  const staleRes = await (await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userA.cookie,
    body: {
      changes: [{
        type: 'marker',
        id: 'mk_lww_1',
        op: 'upsert',
        updated_at: now + 1000,
        data: { name: 'Stale Overwrite', lat: 43.8, lon: 18.4, cat: 'camp' }
      }]
    }
  }), env, { nowMs })).json();
  assert.equal(staleRes.applied.length, 0);
  assert.equal(staleRes.conflicts.length, 1);
  assert.equal(staleRes.conflicts[0].reason, 'stale_timestamp');
  assert.equal(staleRes.conflicts[0].serverItem.name, 'Initial');

  // After 2 minutes, a newer legitimate update succeeds (future timestamp did NOT lock record!)
  now += 120_000;
  const newerRes = await (await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userA.cookie,
    body: {
      changes: [
        {
          type: 'marker',
          id: 'mk_lww_1',
          op: 'upsert',
          updated_at: now,
          data: { name: 'Updated Peak', lat: 43.8, lon: 18.4, cat: 'peak' }
        },
        {
          type: 'route',
          id: 'rt_del_1',
          op: 'upsert',
          updated_at: now,
          data: { name: 'Temp Route', blob: { id: 'rt_del_1', pts: [{ lat: 43.8, lng: 18.4 }, { lat: 43.81, lng: 18.41 }] } }
        }
      ]
    }
  }), env, { nowMs })).json();
  assert.equal(newerRes.applied.length, 2);

  // Delta query with since=cursorAfterP1 returns both updated items
  const deltaNew = await (await handleSyncState(makeReq(`/api/sync/state?since=${cursorAfterP1}`, { cookie: userA.cookie }), env, { nowMs })).json();
  assert.equal(deltaNew.items.markers.length, 1);
  assert.equal(deltaNew.items.markers[0].name, 'Updated Peak');
  assert.equal(deltaNew.items.routes.length, 1);

  // Soft-delete route: D1 deleted_at update runs BEFORE R2 delete, and blob endpoint returns 404
  now += 5000;
  opLog.length = 0;
  const delRes = await (await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userA.cookie,
    body: { changes: [{ type: 'route', id: 'rt_del_1', op: 'delete', updated_at: now }] }
  }), env, { nowMs })).json();
  assert.equal(delRes.applied.length, 1);
  const d1Idx = opLog.findIndex((x) => x.startsWith('d1:update'));
  const r2DelIdx = opLog.findIndex((x) => x.startsWith('r2:delete:'));
  assert.ok(d1Idx >= 0 && r2DelIdx > d1Idx, `Expected D1 update before R2 delete, got ${opLog.join(', ')}`);
  assert.equal(r2Store.has(`users/${userA.user.id}/route/rt_del_1.json`), false);

  const blobGone = await handleSyncBlob(makeReq('/api/sync/blob/route/rt_del_1', { cookie: userA.cookie }), env, 'route', 'rt_del_1', { nowMs });
  assert.equal(blobGone.status, 404);
});

test('Cloud Sync consistency: R2-first write + D1 failure rollback, 5 MB payload cap & max 50 batch limit', async () => {
  const { env, r2Store, opLog, setFailNextD1Write } = createSyncTestEnv();
  const now = 1763000000000;
  const nowMs = () => now;
  const userA = await createAuthedUser(env, 'consistency@viapeak.app', now);

  // 1) Normal route write: R2 put MUST happen before D1 INSERT
  opLog.length = 0;
  const okPush = await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userA.cookie,
    body: {
      changes: [{
        type: 'route',
        id: 'rt_order_1',
        op: 'upsert',
        updated_at: now,
        data: { name: 'Ordered Route', blob: { id: 'rt_order_1', pts: [{ lat: 43.1, lng: 18.1 }, { lat: 43.2, lng: 18.2 }] } }
      }]
    }
  }), env, { nowMs });
  assert.equal(okPush.status, 200);
  const r2PutIdx = opLog.findIndex((x) => x.startsWith('r2:put:'));
  const d1InsIdx = opLog.findIndex((x) => x.startsWith('d1:insert'));
  assert.ok(r2PutIdx >= 0 && d1InsIdx > r2PutIdx, `Expected R2 put before D1 insert, got ${opLog.join(', ')}`);

  // 2) Simulated D1 failure on brand-new route triggers best-effort R2 rollback
  setFailNextD1Write(true);
  const failPush = await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userA.cookie,
    body: {
      changes: [{
        type: 'route',
        id: 'rt_rollback_1',
        op: 'upsert',
        updated_at: now,
        data: { name: 'Rollback Route', blob: { id: 'rt_rollback_1', pts: [{ lat: 43.1, lng: 18.1 }, { lat: 43.2, lng: 18.2 }] } }
      }]
    }
  }), env, { nowMs });
  assert.equal(failPush.status, 500);
  assert.equal(r2Store.has(`users/${userA.user.id}/route/rt_rollback_1.json`), false);

  // 3) Batch > 50 changes returns 400
  const tooMany = Array.from({ length: 51 }, (_, i) => ({
    type: 'marker',
    id: `mk_b_${i}`,
    op: 'upsert',
    updated_at: now,
    data: { name: `M${i}`, lat: 43.8, lon: 18.4 }
  }));
  const batchRes = await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userA.cookie,
    body: { changes: tooMany }
  }), env, { nowMs });
  assert.equal(batchRes.status, 400);

  // 4) Blob > 5 MB returns 413
  const bigBlob = { id: 'tr_huge', pts: [{ lat: 43.8, lng: 18.4 }], pad: 'x'.repeat(5 * 1024 * 1024 + 128) };
  const hugeRes = await handleSyncPush(makeReq('/api/sync/push', {
    method: 'POST',
    cookie: userA.cookie,
    body: {
      changes: [{
        type: 'track',
        id: 'tr_huge',
        op: 'upsert',
        updated_at: now,
        data: { name: 'Too Huge', blob: bigBlob }
      }]
    }
  }), env, { nowMs });
  assert.equal(hugeRes.status, 413);
});

test('Worker legal pages (/privacy & /terms) return 200 HTML directly and /api/health remains intact', async () => {
  const { env } = createSyncTestEnv();

  const privEn = await worker.fetch(new Request('https://viapeak.app/privacy'), env);
  assert.equal(privEn.status, 200);
  assert.match(privEn.headers.get('content-type') || '', /text\/html/);
  const privHtml = await privEn.text();
  assert.match(privHtml, /Privacy Policy/);
  assert.match(privHtml, /support@viapeak\.app/);

  const termsBs = await worker.fetch(new Request('https://viapeak.app/terms?lang=bs'), env);
  assert.equal(termsBs.status, 200);
  assert.match(termsBs.headers.get('content-type') || '', /text\/html/);
  const termsHtml = await termsBs.text();
  assert.match(termsHtml, /Uslovi kori/);

  const healthRes = await worker.fetch(new Request('https://viapeak.app/api/health'), env);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
});
