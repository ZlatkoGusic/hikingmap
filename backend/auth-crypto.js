// ViaPeak — Web Crypto Auth Helpers (HMAC-SHA256, PKCE, Cookies, Response Headers)
// Zero external dependencies; runs identically on Cloudflare Workers and Node 20+.

export const SESSION_COOKIE = 'vp_session';
export const OAUTH_COOKIE = 'vp_oauth_state';
export const SESSION_TTL_SEC = 2592000; // 30 days
export const SESSION_TTL_MS = SESSION_TTL_SEC * 1000;
export const OAUTH_TTL_SEC = 600; // 10 minutes
export const OAUTH_TTL_MS = OAUTH_TTL_SEC * 1000;
export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const OTP_MAX_ATTEMPTS = 5;
export const PROD_ORIGIN = 'https://viapeak.app';
export const GOOGLE_REDIRECT_URI = `${PROD_ORIGIN}/api/auth/google/callback`;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str) {
  if (typeof str !== 'string' || !str) return null;
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function randomToken(byteLen = 32) {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return toBase64Url(buf);
}

export function randomId() {
  return crypto.randomUUID();
}

export function randomOtp6() {
  const arr = new Uint32Array(1);
  // Rejection sampling eliminates modulo bias over 2^32
  const limit = 4294000000;
  for (;;) {
    crypto.getRandomValues(arr);
    if (arr[0] < limit) return String(arr[0] % 1000000).padStart(6, '0');
  }
}

export async function sha256Base64Url(input) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(String(input)));
  return toBase64Url(new Uint8Array(digest));
}

export async function hmacSha256Hex(secret, message) {
  if (typeof secret !== 'string' || secret.length < 16) {
    throw new Error('SESSION_SECRET_MISSING');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(message)));
  return toHex(new Uint8Array(sig));
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ba[i] || 0) ^ (bb[i] || 0);
  }
  return diff === 0;
}

export async function signCookiePayload(secret, obj) {
  const payload = toBase64Url(enc.encode(JSON.stringify(obj)));
  const sig = await hmacSha256Hex(secret, `cookie:${payload}`);
  return `${payload}.${sig}`;
}

export async function verifyCookiePayload(secret, raw, nowMs = Date.now()) {
  if (typeof raw !== 'string') return null;
  const dot = raw.indexOf('.');
  if (dot <= 0 || dot !== raw.lastIndexOf('.')) return null;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!payload || !sig) return null;
  let expected;
  try {
    expected = await hmacSha256Hex(secret, `cookie:${payload}`);
  } catch {
    return null;
  }
  if (!timingSafeEqualStr(sig, expected)) return null;
  const bytes = fromBase64Url(payload);
  if (!bytes) return null;
  try {
    const parsed = JSON.parse(dec.decode(bytes));
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.exp !== 'number' || !Number.isFinite(parsed.exp) || parsed.exp <= nowMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const out = Object.create(null);
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (name && !(name in out)) out[name] = val;
  }
  return out;
}

export function buildSessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SEC}`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function buildOAuthCookie(value) {
  return `${OAUTH_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=${OAUTH_TTL_SEC}`;
}

export function clearOAuthCookie() {
  return `${OAUTH_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=0`;
}

export function jsonAuthResponse(body, status = 200, opts = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  if (opts.allow) headers.set('Allow', opts.allow);
  const cookies = Array.isArray(opts.cookies) ? opts.cookies : (opts.cookie ? [opts.cookie] : []);
  for (let i = 0; i < cookies.length; i++) headers.append('Set-Cookie', cookies[i]);
  return new Response(JSON.stringify(body), { status, headers });
}

export function redirectResponse(location, cookies = []) {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  for (let i = 0; i < cookies.length; i++) headers.append('Set-Cookie', cookies[i]);
  return new Response(null, { status: 302, headers });
}

export function isAllowedOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const reqOrigin = new URL(request.url).origin;
    return origin === reqOrigin || origin === PROD_ORIGIN;
  } catch {
    return false;
  }
}

export function sanitizeAvatarUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}
