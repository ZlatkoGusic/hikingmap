// ViaPeak — Email OTP (Resend) + Session Inspection (/api/auth/me) + Logout
// Zero external dependencies; clean bilingual BS/EN OTP email via Resend.

import {
  buildSessionCookie, clearSessionCookie, hmacSha256Hex, isAllowedOrigin,
  jsonAuthResponse, OTP_COOLDOWN_MS, OTP_MAX_ATTEMPTS, OTP_TTL_MS,
  parseCookies, randomId, randomOtp6, randomToken, SESSION_COOKIE,
  timingSafeEqualStr
} from './auth-crypto.js';
import {
  createSession, deleteOtpById, deleteOtpsForEmail, deleteSessionByTokenHash,
  getActiveSessionUser, getLatestOtpForEmail, incrementOtpAttempts,
  insertOtp, normalizeAuthEmail, upsertEmailUser
} from './auth-db.js';

const RESEND_API_URL = 'https://api.resend.com/emails';
const RESEND_FROM = 'ViaPeak <noreply@viapeak.app>';
const OTP_CODE_RE = /^\d{6}$/;

async function readJsonBody(request) {
  try {
    const data = await request.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function buildOtpEmailPayload(email, code) {
  const text = [
    `Vaš ViaPeak kod za prijavu: ${code}`,
    'Kod vrijedi 10 minuta. Ako niste zatražili prijavu, slobodno ignorišite ovu poruku.',
    '',
    `Your ViaPeak sign-in code: ${code}`,
    'This code expires in 10 minutes. If you did not request this, you can safely ignore this email.'
  ].join('\n');

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:460px;margin:0 auto;padding:24px;color:#1b2420;background:#ffffff">',
    '<p style="margin:0 0 12px;font-size:15px;font-weight:700;letter-spacing:0.04em;color:#1b4332">VIAPEAK</p>',
    '<p style="margin:0 0 8px;font-size:15px">Vaš kod za prijavu / Your sign-in code:</p>',
    `<p style="margin:12px 0 16px;font-size:32px;font-weight:800;letter-spacing:0.22em;color:#111916">${code}</p>`,
    '<p style="margin:0 0 8px;font-size:13px;color:#4a5a52">Kod vrijedi 10 minuta. Ako niste zatražili prijavu, ignorišite ovu poruku.</p>',
    '<p style="margin:0;font-size:13px;color:#4a5a52">This code expires in 10 minutes. If you did not request this, you can safely ignore this email.</p>',
    '</div>'
  ].join('');

  return {
    from: RESEND_FROM,
    to: [email],
    subject: 'ViaPeak — Kod za prijavu / Sign-in code',
    text,
    html
  };
}

export async function handleAuthMe(request, env, deps = {}) {
  const method = String(request?.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    return jsonAuthResponse({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'GET' });
  }

  const db = env?.DB;
  const secret = env?.SESSION_SECRET;
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken || !db || !secret) {
    return jsonAuthResponse({ authenticated: false, user: null }, 200);
  }

  const nowMs = typeof deps.nowMs === 'function' ? deps.nowMs() : Date.now();
  try {
    const tokenHash = await hmacSha256Hex(secret, `session:${rawToken}`);
    const { user, expired } = await getActiveSessionUser(db, tokenHash, nowMs);
    if (!user) {
      return jsonAuthResponse(
        { authenticated: false, user: null },
        200,
        expired ? { cookie: clearSessionCookie() } : {}
      );
    }
    return jsonAuthResponse({ authenticated: true, user }, 200);
  } catch {
    return jsonAuthResponse({ authenticated: false, user: null }, 200);
  }
}

export async function handleOtpRequest(request, env, deps = {}) {
  const method = String(request?.method || 'POST').toUpperCase();
  if (method !== 'POST') {
    return jsonAuthResponse({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'POST' });
  }
  if (!isAllowedOrigin(request)) {
    return jsonAuthResponse({ ok: false, error: 'forbidden_origin' }, 403);
  }

  const db = env?.DB;
  const secret = env?.SESSION_SECRET;
  const resendKey = env?.RESEND_API_KEY;
  if (!db || !secret || !resendKey) {
    return jsonAuthResponse({ ok: false, error: 'auth_unavailable' }, 503);
  }

  const body = await readJsonBody(request);
  const email = normalizeAuthEmail(body?.email);
  if (!email) {
    return jsonAuthResponse({ ok: false, error: 'invalid_email' }, 400);
  }

  const nowMs = typeof deps.nowMs === 'function' ? deps.nowMs() : Date.now();
  const latest = await getLatestOtpForEmail(db, email);
  if (latest && nowMs - Number(latest.created_at) < OTP_COOLDOWN_MS) {
    const retryAfter = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - (nowMs - Number(latest.created_at))) / 1000));
    return jsonAuthResponse({ ok: false, error: 'cooldown', retryAfter }, 429);
  }

  await deleteOtpsForEmail(db, email);
  const otpId = randomId();
  const code = randomOtp6();
  const codeHash = await hmacSha256Hex(secret, `otp:${email}:${code}`);
  await insertOtp(db, {
    id: otpId,
    email,
    codeHash,
    expiresAt: nowMs + OTP_TTL_MS,
    nowMs
  });

  const fetchFn = deps.fetchImpl || fetch;
  try {
    const res = await fetchFn(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(buildOtpEmailPayload(email, code))
    });
    if (!res.ok) {
      await deleteOtpById(db, otpId);
      return jsonAuthResponse({ ok: false, error: 'email_send_failed' }, 502);
    }
  } catch {
    await deleteOtpById(db, otpId);
    return jsonAuthResponse({ ok: false, error: 'email_send_failed' }, 502);
  }

  return jsonAuthResponse({ ok: true, cooldown: Math.round(OTP_COOLDOWN_MS / 1000) }, 200);
}

export async function handleOtpVerify(request, env, deps = {}) {
  const method = String(request?.method || 'POST').toUpperCase();
  if (method !== 'POST') {
    return jsonAuthResponse({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'POST' });
  }
  if (!isAllowedOrigin(request)) {
    return jsonAuthResponse({ ok: false, error: 'forbidden_origin' }, 403);
  }

  const db = env?.DB;
  const secret = env?.SESSION_SECRET;
  if (!db || !secret) {
    return jsonAuthResponse({ ok: false, error: 'auth_unavailable' }, 503);
  }

  const body = await readJsonBody(request);
  const email = normalizeAuthEmail(body?.email);
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!email || !OTP_CODE_RE.test(code)) {
    return jsonAuthResponse({ ok: false, error: 'invalid_code' }, 400);
  }

  const nowMs = typeof deps.nowMs === 'function' ? deps.nowMs() : Date.now();
  const otp = await getLatestOtpForEmail(db, email);
  if (!otp || Number(otp.expires_at) <= nowMs) {
    if (otp) await deleteOtpById(db, otp.id);
    return jsonAuthResponse({ ok: false, error: 'otp_expired' }, 400);
  }
  if (Number(otp.attempts) >= OTP_MAX_ATTEMPTS) {
    await deleteOtpById(db, otp.id);
    return jsonAuthResponse({ ok: false, error: 'otp_locked' }, 429);
  }

  const expectedHash = await hmacSha256Hex(secret, `otp:${email}:${code}`);
  if (!timingSafeEqualStr(expectedHash, String(otp.code_hash || ''))) {
    await incrementOtpAttempts(db, otp.id);
    const nextAttempts = Number(otp.attempts) + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await deleteOtpById(db, otp.id);
      return jsonAuthResponse({ ok: false, error: 'otp_locked' }, 429);
    }
    return jsonAuthResponse({
      ok: false,
      error: 'otp_invalid',
      attemptsLeft: OTP_MAX_ATTEMPTS - nextAttempts
    }, 400);
  }

  await deleteOtpsForEmail(db, email);
  const user = await upsertEmailUser(db, { email, nowMs });
  const rawSession = randomToken(32);
  const tokenHash = await hmacSha256Hex(secret, `session:${rawSession}`);
  await createSession(db, { userId: user.id, tokenHash, nowMs });

  return jsonAuthResponse({ ok: true, user }, 200, { cookie: buildSessionCookie(rawSession) });
}

export async function handleLogout(request, env) {
  const method = String(request?.method || 'POST').toUpperCase();
  if (method !== 'POST') {
    return jsonAuthResponse({ ok: false, error: 'method_not_allowed' }, 405, { allow: 'POST' });
  }
  if (!isAllowedOrigin(request)) {
    return jsonAuthResponse({ ok: false, error: 'forbidden_origin' }, 403);
  }

  const db = env?.DB;
  const secret = env?.SESSION_SECRET;
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const rawToken = cookies[SESSION_COOKIE];
  if (rawToken && db && secret) {
    try {
      const tokenHash = await hmacSha256Hex(secret, `session:${rawToken}`);
      await deleteSessionByTokenHash(db, tokenHash);
    } catch {
      // Clear cookie even if session cleanup fails
    }
  }

  return jsonAuthResponse({ ok: true }, 200, { cookie: clearSessionCookie() });
}
