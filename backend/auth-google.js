// ViaPeak — Google OAuth 2.0 (PKCE S256 + Signed CSRF State Cookie)
// Redirect URI is pinned to https://viapeak.app/api/auth/google/callback.

import {
  buildOAuthCookie, buildSessionCookie, clearOAuthCookie, GOOGLE_REDIRECT_URI,
  hmacSha256Hex, jsonAuthResponse, OAUTH_COOKIE, OAUTH_TTL_MS, parseCookies,
  randomToken, redirectResponse, sha256Base64Url, signCookiePayload,
  timingSafeEqualStr, verifyCookiePayload
} from './auth-crypto.js';
import { createSession, normalizeAuthEmail, upsertGoogleUser } from './auth-db.js';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

function cancelRedirect() {
  return redirectResponse('/?auth=cancelled', [clearOAuthCookie()]);
}

export async function handleGoogleStart(request, env, deps = {}) {
  const method = String(request?.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    return jsonAuthResponse({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'GET' });
  }
  const clientId = env?.GOOGLE_CLIENT_ID;
  const secret = env?.SESSION_SECRET;
  if (!clientId || !secret) {
    return jsonAuthResponse({ ok: false, error: 'auth_unavailable' }, 503);
  }

  const nowMs = typeof deps.nowMs === 'function' ? deps.nowMs() : Date.now();
  const state = randomToken(24);
  const verifier = randomToken(32);
  const challenge = await sha256Base64Url(verifier);
  const signedCookie = await signCookiePayload(secret, {
    state,
    verifier,
    exp: nowMs + OAUTH_TTL_MS
  });

  const authUrl = new URL(GOOGLE_AUTH_URL);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', GOOGLE_REDIRECT_URI);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  return redirectResponse(authUrl.toString(), [buildOAuthCookie(signedCookie)]);
}

export async function handleGoogleCallback(request, env, deps = {}) {
  const method = String(request?.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    return jsonAuthResponse({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'GET' });
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return cancelRedirect();
  }

  if (url.searchParams.get('error')) {
    return cancelRedirect();
  }

  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const db = env?.DB;
  const clientId = env?.GOOGLE_CLIENT_ID;
  const clientSecret = env?.GOOGLE_CLIENT_SECRET;
  const secret = env?.SESSION_SECRET;
  if (!code || !state || !db || !clientId || !clientSecret || !secret) {
    return cancelRedirect();
  }

  const nowMs = typeof deps.nowMs === 'function' ? deps.nowMs() : Date.now();
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const oauthPayload = await verifyCookiePayload(secret, cookies[OAUTH_COOKIE], nowMs);
  if (!oauthPayload || typeof oauthPayload.state !== 'string' || typeof oauthPayload.verifier !== 'string') {
    return cancelRedirect();
  }
  if (!timingSafeEqualStr(oauthPayload.state, state)) {
    return cancelRedirect();
  }

  const fetchFn = deps.fetchImpl || fetch;
  try {
    const tokenBody = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code',
      code_verifier: oauthPayload.verifier
    });

    const tokenRes = await fetchFn(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString()
    });
    if (!tokenRes.ok) return cancelRedirect();
    const tokenJson = await tokenRes.json();
    const accessToken = typeof tokenJson?.access_token === 'string' ? tokenJson.access_token : '';
    if (!accessToken) return cancelRedirect();

    const userRes = await fetchFn(GOOGLE_USERINFO_URL, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!userRes.ok) return cancelRedirect();
    const profile = await userRes.json();

    if (profile?.email_verified !== true) return cancelRedirect();
    const email = normalizeAuthEmail(profile.email);
    const sub = typeof profile.sub === 'string' ? profile.sub.trim() : '';
    if (!email || !sub) return cancelRedirect();

    const user = await upsertGoogleUser(db, {
      googleSub: sub,
      email,
      name: profile.name,
      avatarUrl: profile.picture,
      nowMs
    });

    const rawSession = randomToken(32);
    const tokenHash = await hmacSha256Hex(secret, `session:${rawSession}`);
    await createSession(db, { userId: user.id, tokenHash, nowMs });

    return redirectResponse('/?auth=ok', [
      buildSessionCookie(rawSession),
      clearOAuthCookie()
    ]);
  } catch {
    return cancelRedirect();
  }
}
