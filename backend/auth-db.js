// ViaPeak — Parameterized Cloudflare D1 Auth Repository (users, sessions, email_otps)
// Uses existing users.display_name (from 0001_init.sql) + users.avatar_url (from 0002_auth_sessions.sql).

import { randomId, sanitizeAvatarUrl, SESSION_TTL_MS } from './auth-crypto.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CTRL_RE = /[\u0000-\u001f\u007f]/g;

export function normalizeAuthEmail(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 254 || CTRL_RE.test(cleaned)) return null;
  return EMAIL_RE.test(cleaned) ? cleaned : null;
}

export function cleanDisplayName(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(CTRL_RE, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 80);
}

export function formatPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.display_name ?? null,
    avatar_url: sanitizeAvatarUrl(row.avatar_url)
  };
}

export async function findUserByGoogleSub(db, googleSub) {
  if (typeof googleSub !== 'string' || !googleSub) return null;
  return (await db.prepare(
    'SELECT id, email, display_name, avatar_url, google_sub, created_at, updated_at FROM users WHERE google_sub = ?'
  ).bind(googleSub).first()) || null;
}

export async function findUserByEmail(db, email) {
  const norm = normalizeAuthEmail(email);
  if (!norm) return null;
  return (await db.prepare(
    'SELECT id, email, display_name, avatar_url, google_sub, created_at, updated_at FROM users WHERE email = ?'
  ).bind(norm).first()) || null;
}

export async function upsertGoogleUser(db, { googleSub, email, name, avatarUrl, nowMs = Date.now() }) {
  const sub = typeof googleSub === 'string' ? googleSub.trim() : '';
  const normEmail = normalizeAuthEmail(email);
  if (!sub || !normEmail) throw new Error('INVALID_GOOGLE_PROFILE');
  const nextName = cleanDisplayName(name);
  const nextAvatar = sanitizeAvatarUrl(avatarUrl);

  const bySub = await findUserByGoogleSub(db, sub);
  if (bySub) {
    const finalName = nextName ?? bySub.display_name ?? null;
    const finalAvatar = nextAvatar ?? bySub.avatar_url ?? null;
    await db.prepare(
      'UPDATE users SET display_name = ?, avatar_url = ?, updated_at = ? WHERE id = ?'
    ).bind(finalName, finalAvatar, nowMs, bySub.id).run();
    return formatPublicUser({ ...bySub, display_name: finalName, avatar_url: finalAvatar });
  }

  const byEmail = await findUserByEmail(db, normEmail);
  if (byEmail) {
    const finalName = byEmail.display_name || nextName || null;
    const finalAvatar = nextAvatar ?? byEmail.avatar_url ?? null;
    await db.prepare(
      'UPDATE users SET google_sub = ?, display_name = ?, avatar_url = ?, updated_at = ? WHERE id = ?'
    ).bind(sub, finalName, finalAvatar, nowMs, byEmail.id).run();
    return formatPublicUser({ ...byEmail, google_sub: sub, display_name: finalName, avatar_url: finalAvatar });
  }

  const id = randomId();
  await db.prepare(
    `INSERT INTO users (id, email, google_sub, display_name, avatar_url, plan, entitlement_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'free', 1, ?, ?)`
  ).bind(id, normEmail, sub, nextName, nextAvatar, nowMs, nowMs).run();
  return formatPublicUser({ id, email: normEmail, display_name: nextName, avatar_url: nextAvatar });
}

export async function upsertEmailUser(db, { email, nowMs = Date.now() }) {
  const normEmail = normalizeAuthEmail(email);
  if (!normEmail) throw new Error('INVALID_EMAIL');
  const existing = await findUserByEmail(db, normEmail);
  if (existing) return formatPublicUser(existing);

  const id = randomId();
  await db.prepare(
    `INSERT INTO users (id, email, google_sub, display_name, avatar_url, plan, entitlement_version, created_at, updated_at)
     VALUES (?, ?, NULL, NULL, NULL, 'free', 1, ?, ?)`
  ).bind(id, normEmail, nowMs, nowMs).run();
  return formatPublicUser({ id, email: normEmail, display_name: null, avatar_url: null });
}

export async function createSession(db, { userId, tokenHash, nowMs = Date.now(), ttlMs = SESSION_TTL_MS }) {
  const id = randomId();
  const expiresAt = nowMs + ttlMs;
  await db.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, userId, tokenHash, expiresAt, nowMs).run();
  return { id, expires_at: expiresAt };
}

export async function getActiveSessionUser(db, tokenHash, nowMs = Date.now()) {
  if (!tokenHash) return { user: null, expired: false };
  const row = await db.prepare(
    `SELECT s.id AS session_id, s.expires_at, u.id, u.email, u.display_name, u.avatar_url
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`
  ).bind(tokenHash).first();
  if (!row) return { user: null, expired: false };
  if (Number(row.expires_at) <= nowMs) {
    await db.prepare('DELETE FROM sessions WHERE id = ?').bind(row.session_id).run();
    return { user: null, expired: true };
  }
  return { user: formatPublicUser(row), expired: false };
}

export async function deleteSessionByTokenHash(db, tokenHash) {
  if (!tokenHash) return;
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export async function getLatestOtpForEmail(db, email) {
  return (await db.prepare(
    'SELECT id, email, code_hash, expires_at, attempts, created_at FROM email_otps WHERE email = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(email).first()) || null;
}

export async function deleteOtpsForEmail(db, email) {
  await db.prepare('DELETE FROM email_otps WHERE email = ?').bind(email).run();
}

export async function deleteOtpById(db, id) {
  await db.prepare('DELETE FROM email_otps WHERE id = ?').bind(id).run();
}

export async function insertOtp(db, { id, email, codeHash, expiresAt, nowMs = Date.now() }) {
  await db.prepare(
    'INSERT INTO email_otps (id, email, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, ?, 0, ?)'
  ).bind(id, email, codeHash, expiresAt, nowMs).run();
}

export async function incrementOtpAttempts(db, id) {
  await db.prepare('UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?').bind(id).run();
}
