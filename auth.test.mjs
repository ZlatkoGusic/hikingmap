import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import worker from './backend/worker.js';
import { handleGoogleCallback, handleGoogleStart } from './backend/auth-google.js';
import { handleAuthMe, handleLogout, handleOtpRequest, handleOtpVerify } from './backend/auth-otp.js';
import { sha256Base64Url, verifyCookiePayload } from './backend/auth-crypto.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SQL_0001 = fs.readFileSync(path.join(ROOT, 'migrations/0001_init.sql'), 'utf8');
const SQL_0002 = fs.readFileSync(path.join(ROOT, 'migrations/0002_auth_sessions.sql'), 'utf8');

const TEST_SECRET = 'viapeak-test-session-secret-0123456789abcdef';

function createAuthTestDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(SQL_0001);
  sqlite.exec(SQL_0002);
  const makeStmt = (sql, params = []) => ({
    bind(...next) { return makeStmt(sql, next); },
    async first() { return sqlite.prepare(sql).get(...params) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...params) }; },
    async run() {
      const r = sqlite.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(r.changes ?? 0) } };
    }
  });
  return {
    sqlite,
    db: { prepare(sql) { return makeStmt(sql); } }
  };
}

function makeEnv(db) {
  return {
    DB: db,
    TRACKS_BUCKET: { async get() { return null; }, async put() {} },
    GOOGLE_CLIENT_ID: 'test-google-client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret-xyz',
    RESEND_API_KEY: 're_test_secret_key_999',
    SESSION_SECRET: TEST_SECRET
  };
}

function getSetCookies(res) {
  return typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
}

function extractCookiePair(cookies, name) {
  const hit = cookies.find((c) => c.startsWith(`${name}=`));
  return hit ? hit.split(';')[0] : '';
}

test('Google OAuth: PKCE S256 start, callback validation, cancel, email_verified, account linking & /api/auth/me', async () => {
  const { sqlite, db } = createAuthTestDb();
  const env = makeEnv(db);
  let now = 1760000000000;
  const nowMs = () => now;

  // 1. Start redirects to Google with exact redirect_uri, PKCE S256 & signed cookie
  const startRes = await handleGoogleStart(
    new Request('https://viapeak.app/api/auth/google/start', { method: 'GET' }),
    env,
    { nowMs }
  );
  assert.equal(startRes.status, 302);
  assert.equal(startRes.headers.get('cache-control'), 'no-store');
  const loc = new URL(startRes.headers.get('location'));
  assert.equal(loc.origin + loc.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(loc.searchParams.get('redirect_uri'), 'https://viapeak.app/api/auth/google/callback');
  assert.equal(loc.searchParams.get('scope'), 'openid email profile');
  assert.equal(loc.searchParams.get('prompt'), 'select_account');
  assert.equal(loc.searchParams.get('code_challenge_method'), 'S256');

  const oauthCookies = getSetCookies(startRes);
  const rawOauthCookie = oauthCookies.find((c) => c.startsWith('vp_oauth_state='));
  assert.ok(rawOauthCookie);
  assert.match(rawOauthCookie, /HttpOnly/);
  assert.match(rawOauthCookie, /Secure/);
  assert.match(rawOauthCookie, /SameSite=Lax/);
  assert.match(rawOauthCookie, /Path=\/api\/auth\/google/);
  const cookiePair = extractCookiePair(oauthCookies, 'vp_oauth_state');
  const cookieVal = cookiePair.slice('vp_oauth_state='.length);
  const verifiedPayload = await verifyCookiePayload(TEST_SECRET, cookieVal, now);
  assert.equal(verifiedPayload.state, loc.searchParams.get('state'));
  assert.equal(await sha256Base64Url(verifiedPayload.verifier), loc.searchParams.get('code_challenge'));

  // 2. access_denied redirects to /?auth=cancelled and clears temp cookie
  const cancelRes = await handleGoogleCallback(
    new Request('https://viapeak.app/api/auth/google/callback?error=access_denied', {
      headers: { Cookie: cookiePair }
    }),
    env,
    { nowMs }
  );
  assert.equal(cancelRes.status, 302);
  assert.equal(cancelRes.headers.get('location'), '/?auth=cancelled');
  assert.match(getSetCookies(cancelRes).join(';'), /vp_oauth_state=;.*Max-Age=0/);

  // 3. Unverified email is strictly rejected
  const unverifiedFetch = async (url) => {
    if (String(url).includes('/token')) {
      return new Response(JSON.stringify({ access_token: 'tok-unv' }), { status: 200 });
    }
    return new Response(JSON.stringify({
      sub: 'g-unv-1', email: 'unv@example.com', email_verified: false, name: 'No'
    }), { status: 200 });
  };
  const unvRes = await handleGoogleCallback(
    new Request(`https://viapeak.app/api/auth/google/callback?code=abc&state=${encodeURIComponent(verifiedPayload.state)}`, {
      headers: { Cookie: cookiePair }
    }),
    env,
    { nowMs, fetchImpl: unverifiedFetch }
  );
  assert.equal(unvRes.status, 302);
  assert.equal(unvRes.headers.get('location'), '/?auth=cancelled');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS c FROM users').get().c, 0);

  // 4. Valid callback creates user + hashed session (never raw token), sets vp_session cookie & redirects /?auth=ok
  const capturedTokenParams = [];
  const okFetch = async (url, init) => {
    if (String(url).includes('/token')) {
      capturedTokenParams.push(new URLSearchParams(init.body));
      return new Response(JSON.stringify({ access_token: 'tok-ok' }), { status: 200 });
    }
    return new Response(JSON.stringify({
      sub: 'g-sub-42',
      email: 'Hiker@Example.COM',
      email_verified: true,
      name: 'Alma Planinar',
      picture: 'https://lh3.googleusercontent.com/a/avatar42'
    }), { status: 200 });
  };
  const cbRes = await handleGoogleCallback(
    new Request(`https://viapeak.app/api/auth/google/callback?code=goodcode&state=${encodeURIComponent(verifiedPayload.state)}`, {
      headers: { Cookie: cookiePair }
    }),
    env,
    { nowMs, fetchImpl: okFetch }
  );
  assert.equal(cbRes.status, 302);
  assert.equal(cbRes.headers.get('location'), '/?auth=ok');
  assert.equal(capturedTokenParams[0].get('code_verifier'), verifiedPayload.verifier);
  assert.equal(capturedTokenParams[0].get('redirect_uri'), 'https://viapeak.app/api/auth/google/callback');

  const cbCookies = getSetCookies(cbRes);
  const sessCookieLine = cbCookies.find((c) => c.startsWith('vp_session='));
  assert.ok(sessCookieLine);
  assert.match(sessCookieLine, /HttpOnly/);
  assert.match(sessCookieLine, /Secure/);
  assert.match(sessCookieLine, /SameSite=Lax/);
  assert.match(sessCookieLine, /Path=\//);
  assert.match(sessCookieLine, /Max-Age=2592000/);

  const sessPair = extractCookiePair(cbCookies, 'vp_session');
  const rawSessToken = sessPair.slice('vp_session='.length);
  const storedSession = sqlite.prepare('SELECT token_hash FROM sessions').get();
  assert.notEqual(storedSession.token_hash, rawSessToken);

  // 5. GET /api/auth/me validates session & returns public user object
  const meRes = await handleAuthMe(
    new Request('https://viapeak.app/api/auth/me', { headers: { Cookie: sessPair } }),
    env,
    { nowMs }
  );
  assert.equal(meRes.status, 200);
  assert.equal(meRes.headers.get('cache-control'), 'no-store');
  assert.equal(meRes.headers.get('x-content-type-options'), 'nosniff');
  const meBody = await meRes.json();
  assert.equal(meBody.authenticated, true);
  assert.equal(meBody.user.email, 'hiker@example.com');
  assert.equal(meBody.user.name, 'Alma Planinar');
  assert.equal(meBody.user.avatar_url, 'https://lh3.googleusercontent.com/a/avatar42');

  // 6. Expired session is auto-deleted and cleared
  now += 31 * 24 * 60 * 60 * 1000;
  const expiredRes = await handleAuthMe(
    new Request('https://viapeak.app/api/auth/me', { headers: { Cookie: sessPair } }),
    env,
    { nowMs }
  );
  assert.deepEqual(await expiredRes.json(), { authenticated: false, user: null });
  assert.match(getSetCookies(expiredRes).join(';'), /vp_session=;.*Max-Age=0/);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS c FROM sessions').get().c, 0);
});

test('Email OTP: Resend bilingual send, 60s cooldown, rollback on failure, max 5 attempts, account linking & logout', async () => {
  const { sqlite, db } = createAuthTestDb();
  const env = makeEnv(db);
  let now = 1761000000000;
  const nowMs = () => now;

  // 1. Resend failure rolls back OTP row & leaks zero secrets
  const failRes = await handleOtpRequest(
    new Request('https://viapeak.app/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://viapeak.app' },
      body: JSON.stringify({ email: 'planinar@example.com' })
    }),
    env,
    {
      nowMs,
      fetchImpl: async () => new Response('INTERNAL_RESEND_ERR re_test_secret_key_999', { status: 500 })
    }
  );
  assert.equal(failRes.status, 502);
  const failTxt = await failRes.text();
  assert.equal(failTxt.includes('re_test_secret_key_999'), false);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS c FROM email_otps').get().c, 0);

  // 2. Valid OTP request sends via Resend from ViaPeak <noreply@viapeak.app>
  let sentPayload = null;
  let sentAuthHeader = '';
  const sendFetch = async (_url, init) => {
    sentAuthHeader = init.headers.Authorization;
    sentPayload = JSON.parse(init.body);
    return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
  };
  const reqRes = await handleOtpRequest(
    new Request('https://viapeak.app/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://viapeak.app' },
      body: JSON.stringify({ email: '  Planinar@Example.com ' })
    }),
    env,
    { nowMs, fetchImpl: sendFetch }
  );
  assert.equal(reqRes.status, 200);
  assert.equal(sentAuthHeader, 'Bearer re_test_secret_key_999');
  assert.equal(sentPayload.from, 'ViaPeak <noreply@viapeak.app>');
  assert.deepEqual(sentPayload.to, ['planinar@example.com']);
  const codeMatch = sentPayload.text.match(/\b(\d{6})\b/);
  assert.ok(codeMatch, 'Expected 6-digit OTP code in email body');
  const realCode = codeMatch[1];
  const storedOtp = sqlite.prepare('SELECT code_hash FROM email_otps WHERE email = ?').get('planinar@example.com');
  assert.notEqual(storedOtp.code_hash, realCode);

  // 3. 60s cooldown returns 429 with retryAfter
  now += 15000;
  const coolRes = await handleOtpRequest(
    new Request('https://viapeak.app/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://viapeak.app' },
      body: JSON.stringify({ email: 'planinar@example.com' })
    }),
    env,
    { nowMs, fetchImpl: sendFetch }
  );
  assert.equal(coolRes.status, 429);
  const coolJson = await coolRes.json();
  assert.equal(coolJson.error, 'cooldown');
  assert.equal(coolJson.retryAfter, 45);

  // 4. Wrong codes increment attempts until 5th attempt locks & deletes OTP
  const wrongCode = realCode === '000000' ? '111111' : '000000';
  for (let i = 1; i <= 4; i++) {
    const bad = await handleOtpVerify(
      new Request('https://viapeak.app/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://viapeak.app' },
        body: JSON.stringify({ email: 'planinar@example.com', code: wrongCode })
      }),
      env,
      { nowMs }
    );
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).attemptsLeft, 5 - i);
  }
  const locked = await handleOtpVerify(
    new Request('https://viapeak.app/api/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://viapeak.app' },
      body: JSON.stringify({ email: 'planinar@example.com', code: wrongCode })
    }),
    env,
    { nowMs }
  );
  assert.equal(locked.status, 429);
  assert.equal((await locked.json()).error, 'otp_locked');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS c FROM email_otps').get().c, 0);

  // 5. After cooldown, new OTP verifies cleanly, creates user + session, and links with later Google login (no duplicate!)
  now += 61000;
  await handleOtpRequest(
    new Request('https://viapeak.app/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://viapeak.app' },
      body: JSON.stringify({ email: 'planinar@example.com' })
    }),
    env,
    { nowMs, fetchImpl: sendFetch }
  );
  const code2 = sentPayload.text.match(/\b(\d{6})\b/)[1];
  const okVerify = await handleOtpVerify(
    new Request('https://viapeak.app/api/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://viapeak.app' },
      body: JSON.stringify({ email: 'planinar@example.com', code: code2 })
    }),
    env,
    { nowMs }
  );
  assert.equal(okVerify.status, 200);
  const okJson = await okVerify.json();
  assert.equal(okJson.ok, true);
  assert.equal(okJson.user.email, 'planinar@example.com');
  const sessPair = extractCookiePair(getSetCookies(okVerify), 'vp_session');
  assert.ok(sessPair.startsWith('vp_session='));

  // Link same email with Google OAuth -> MUST NOT duplicate user row
  const gStart = await handleGoogleStart(new Request('https://viapeak.app/api/auth/google/start'), env, { nowMs });
  const gCookie = extractCookiePair(getSetCookies(gStart), 'vp_oauth_state');
  const gState = new URL(gStart.headers.get('location')).searchParams.get('state');
  const gCb = await handleGoogleCallback(
    new Request(`https://viapeak.app/api/auth/google/callback?code=c2&state=${encodeURIComponent(gState)}`, {
      headers: { Cookie: gCookie }
    }),
    env,
    {
      nowMs,
      fetchImpl: async (url) => String(url).includes('/token')
        ? new Response(JSON.stringify({ access_token: 'at2' }), { status: 200 })
        : new Response(JSON.stringify({ sub: 'g-link-99', email: 'planinar@example.com', email_verified: true, name: 'Planinar Linked' }), { status: 200 })
    }
  );
  assert.equal(gCb.headers.get('location'), '/?auth=ok');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS c FROM users').get().c, 1);
  assert.equal(sqlite.prepare('SELECT id FROM users').get().id, okJson.user.id);

  // 6. Logout deletes D1 session & clears cookie; Worker keeps /api/health untouched
  const outRes = await handleLogout(
    new Request('https://viapeak.app/api/auth/logout', {
      method: 'POST',
      headers: { Origin: 'https://viapeak.app', Cookie: sessPair }
    }),
    env
  );
  assert.equal(outRes.status, 200);
  assert.match(getSetCookies(outRes).join(';'), /vp_session=;.*Max-Age=0/);
  const meAfter = await worker.fetch(
    new Request('https://viapeak.app/api/auth/me', { headers: { Cookie: sessPair } }),
    env,
    {}
  );
  assert.deepEqual(await meAfter.json(), { authenticated: false, user: null });

  const healthRes = await worker.fetch(new Request('https://viapeak.app/api/health'), env, {});
  assert.equal(healthRes.status, 200);
  assert.equal((await healthRes.json()).ok, true);
});
