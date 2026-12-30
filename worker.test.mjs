import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import worker from './backend/worker.js';
import { handleHealth } from './backend/health.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const INIT_SQL = fs.readFileSync(path.join(ROOT, 'migrations/0001_init.sql'), 'utf8');

function createTestD1(withSchema = true) {
  const sqlite = new DatabaseSync(':memory:');
  if (withSchema) sqlite.exec(INIT_SQL);
  const makeStmt = (sql, params = []) => ({
    bind(...next) { return makeStmt(sql, next); },
    async first() { return sqlite.prepare(sql).get(...params) ?? null; }
  });
  return { prepare(sql) { return makeStmt(sql); } };
}

function createTestR2() {
  return { async get() { return null; }, async put() {} };
}

test('backend/health.js: GET/HEAD 200 & 503, users table check, 405 methods & no error leakage', async () => {
  const okEnv = { DB: createTestD1(true), TRACKS_BUCKET: createTestR2() };

  const resGet = await handleHealth(new Request('https://viapeak.app/api/health', { method: 'GET' }), okEnv);
  assert.equal(resGet.status, 200);
  assert.equal(resGet.headers.get('cache-control'), 'no-store');
  assert.equal(resGet.headers.get('x-content-type-options'), 'nosniff');
  assert.match(resGet.headers.get('content-type') || '', /application\/json/);
  assert.deepEqual(await resGet.json(), {
    ok: true,
    service: 'viapeak-api',
    bindings: { db: true, r2: true },
    dbReady: true
  });

  const resHead = await handleHealth(new Request('https://viapeak.app/api/health', { method: 'HEAD' }), okEnv);
  assert.equal(resHead.status, 200);
  assert.equal(resHead.headers.get('cache-control'), 'no-store');
  assert.equal(resHead.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await resHead.text(), '');

  // Missing users table (schema not applied) -> 503 dbReady: false
  const emptyDbRes = await handleHealth(
    new Request('https://viapeak.app/api/health'),
    { DB: createTestD1(false), TRACKS_BUCKET: createTestR2() }
  );
  assert.equal(emptyDbRes.status, 503);
  assert.deepEqual(await emptyDbRes.json(), {
    ok: false,
    service: 'viapeak-api',
    bindings: { db: true, r2: true },
    dbReady: false
  });

  // Missing bindings -> 503
  const noBindRes = await handleHealth(new Request('https://viapeak.app/api/health'), {});
  assert.equal(noBindRes.status, 503);
  assert.deepEqual(await noBindRes.json(), {
    ok: false,
    service: 'viapeak-api',
    bindings: { db: false, r2: false },
    dbReady: false
  });

  // Broken DB throwing internal secret/UUID -> 503 without leaking error text
  const brokenDb = { prepare() { return { async first() { throw new Error('INTERNAL_SQL_SECRET_999'); } }; } };
  const errRes = await handleHealth(
    new Request('https://viapeak.app/api/health'),
    { DB: brokenDb, TRACKS_BUCKET: createTestR2() }
  );
  const errTxt = await errRes.text();
  assert.equal(errRes.status, 503);
  assert.equal(errTxt.includes('INTERNAL_SQL_SECRET_999'), false);
  assert.equal(JSON.parse(errTxt).ok, false);

  // Disallowed methods -> 405 with Allow: GET, HEAD
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const r = await handleHealth(new Request('https://viapeak.app/api/health', { method }), okEnv);
    assert.equal(r.status, 405);
    assert.equal(r.headers.get('allow'), 'GET, HEAD');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(await r.json(), { ok: false, error: 'method_not_allowed' });
  }
});

test('backend/worker.js: /api/health, /api 404 JSON (never HTML) & ASSETS delegation', async () => {
  const assetCalls = [];
  const env = {
    DB: createTestD1(true),
    TRACKS_BUCKET: createTestR2(),
    ASSETS: {
      async fetch(req) {
        assetCalls.push(new URL(req.url).pathname);
        return new Response('ASSET_OK', { status: 200, headers: { 'Content-Type': 'text/html' } });
      }
    }
  };

  const hRes = await worker.fetch(new Request('https://viapeak.app/api/health'), env, {});
  assert.equal(hRes.status, 200);
  assert.equal((await hRes.json()).ok, true);

  for (const p of ['/api', '/api/', '/api/unknown', '/api/v1/sync']) {
    const r = await worker.fetch(new Request(`https://viapeak.app${p}`), env, {});
    assert.equal(r.status, 404, `Expected 404 JSON for ${p}`);
    assert.match(r.headers.get('content-type') || '', /application\/json/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(await r.json(), { ok: false, error: 'not_found' });
  }
  assert.equal(assetCalls.length, 0);

  const head404 = await worker.fetch(new Request('https://viapeak.app/api/missing', { method: 'HEAD' }), env, {});
  assert.equal(head404.status, 404);
  assert.equal(await head404.text(), '');

  // Static routes delegate to env.ASSETS.fetch
  const home = await worker.fetch(new Request('https://viapeak.app/'), env, {});
  assert.equal(home.status, 200);
  assert.equal(await home.text(), 'ASSET_OK');
  const priv = await worker.fetch(new Request('https://viapeak.app/privacy'), env, {});
  assert.equal(priv.status, 200);
  assert.deepEqual(assetCalls, ['/', '/privacy']);

  // Fallback when ASSETS binding absent
  const noAssets = await worker.fetch(new Request('https://viapeak.app/'), {}, {});
  assert.equal(noAssets.status, 404);
  assert.equal(noAssets.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await noAssets.json(), { ok: false, error: 'not_found' });
});

test('wrangler.jsonc & Cloudflare Workers layout invariants (zero Pages leftovers, zero dist leaks)', () => {
  const raw = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
  const cfg = JSON.parse(raw);

  assert.equal(cfg.name, 'hikingmap');
  assert.equal(cfg.main, 'backend/worker.js');
  assert.equal(cfg.compatibility_date, '2026-01-01');
  assert.equal(cfg.keep_vars, true);
  assert.deepEqual(cfg.assets, {
    directory: './dist',
    binding: 'ASSETS',
    run_worker_first: ['/api', '/api/*']
  });
  assert.deepEqual(cfg.d1_databases, [
    {
      binding: 'DB',
      database_name: 'viapeak-db',
      database_id: 'b6523491-e9a9-44f3-9314-b629c96e9007'
    }
  ]);
  assert.deepEqual(cfg.r2_buckets, [
    {
      binding: 'TRACKS_BUCKET',
      bucket_name: 'viapeak-tracks',
      jurisdiction: 'eu'
    }
  ]);

  // No secrets or legacy Pages files
  assert.doesNotMatch(raw, /SECRET|TOKEN|PASSWORD|API_KEY|RESEND|GOOGLE_CLIENT_SECRET/i);
  assert.equal(fs.existsSync(path.join(ROOT, 'functions')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'wrangler.example.toml')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'wrangler.toml')), false);
});
