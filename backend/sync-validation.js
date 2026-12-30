// ViaPeak — Pure Cloud Sync Validation, Key Confinement & Hashing Helpers (0 external deps)
// Runs identically on Cloudflare Workers and Node 20+.

export const SYNC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
export const SYNC_TYPES = Object.freeze(new Set(['marker', 'route', 'track']));
export const BLOB_TYPES = Object.freeze(new Set(['route', 'track']));
export const MAX_SYNC_BATCH = 50;
export const MAX_SYNC_BLOB_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_FUTURE_SKEW_MS = 60 * 1000; // 60s clock-skew clamp
const MAX_NAME_LEN = 120;
const MAX_NOTE_LEN = 2000;
const MAX_META_BYTES = 16 * 1024;
const enc = new TextEncoder();

export function syncErr(code, status = 400, message = code) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

export function isSafeSyncId(id) {
  return typeof id === 'string' && SYNC_ID_RE.test(id);
}

export function isValidSyncType(type) {
  return typeof type === 'string' && SYNC_TYPES.has(type);
}

export function isValidBlobType(type) {
  return typeof type === 'string' && BLOB_TYPES.has(type);
}

export function buildSyncR2Key(userId, type, id) {
  if (!isSafeSyncId(userId)) throw syncErr('invalid_user_id', 400);
  if (!isValidBlobType(type)) throw syncErr('invalid_type', 400);
  if (!isSafeSyncId(id)) throw syncErr('invalid_id', 400);
  const key = `users/${userId}/${type}/${id}.json`;
  if (key.includes('..') || key.includes('\\')) throw syncErr('invalid_key', 400);
  return key;
}

export function clampClientTimestamp(raw, serverNow) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return serverNow;
  const rounded = Math.round(num);
  return Math.min(rounded, serverNow + MAX_FUTURE_SKEW_MS);
}

export function utf8Bytes(str) {
  return enc.encode(String(str)).byteLength;
}

export async function sha256Hex(str) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(String(str)));
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function cleanText(raw, maxLen, required = false, fallback = null) {
  if (raw === null || raw === undefined) {
    if (required) throw syncErr('invalid_input', 400);
    return fallback;
  }
  if (typeof raw !== 'string') throw syncErr('invalid_input', 400);
  const clean = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (required && !clean) throw syncErr('invalid_input', 400);
  return clean.slice(0, maxLen);
}

function optFinite(val, min = -1e9, max = 1e9) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

export function validateMarkerUpsert(data, id, updatedAt) {
  if (!data || typeof data !== 'object') throw syncErr('invalid_marker', 400);
  const lat = Number(data.lat);
  const lon = Number(data.lon !== undefined ? data.lon : data.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    throw syncErr('invalid_coordinates', 400);
  }
  const name = cleanText(data.name, MAX_NAME_LEN, true);
  const ele = optFinite(data.ele !== undefined ? data.ele : data.alt, -500, 9000);
  const cat = cleanText(data.cat || data.icon || 'pin', 48, false, 'pin');
  const note = cleanText(data.note ?? '', MAX_NOTE_LEN, false, '');
  const color = cleanText(data.color ?? '', 32, false, '') || null;
  const eleSource = cleanText(data.eleSource ?? '', 24, false, '') || null;
  const tags = Array.isArray(data.tags)
    ? data.tags.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 32)).slice(0, 12)
    : [];
  const createdAt = optFinite(data.createdAt ?? data.t, 1, 9e15) ?? updatedAt;
  const metaObj = { cat, color, tags, eleSource, createdAt: Math.round(createdAt) };
  const metaJson = JSON.stringify(metaObj);
  if (utf8Bytes(metaJson) > MAX_META_BYTES) throw syncErr('payload_too_large', 413);

  return {
    id,
    name,
    lat: +lat.toFixed(6),
    lon: +lon.toFixed(6),
    ele: ele !== null ? Math.round(ele) : null,
    icon: cat,
    note,
    metaJson,
    updatedAt
  };
}

function sanitizePoints(rawPts) {
  if (!Array.isArray(rawPts)) return [];
  const out = [];
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    if (!p || typeof p !== 'object') continue;
    const lat = Number(p.lat);
    const lng = Number(p.lng !== undefined ? p.lng : p.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      continue;
    }
    const item = { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
    const alt = optFinite(p.alt !== undefined ? p.alt : p.ele, -500, 9000);
    if (alt !== null) item.alt = Math.round(alt * 10) / 10;
    const t = optFinite(p.t, 0, 9e15);
    if (t !== null) item.t = Math.round(t);
    out.push(item);
  }
  return out;
}

export async function validateBlobUpsert(type, data, id, updatedAt) {
  if (!isValidBlobType(type)) throw syncErr('invalid_type', 400);
  if (!data || typeof data !== 'object') throw syncErr('invalid_payload', 400);
  const name = cleanText(data.name, MAX_NAME_LEN, true);
  const blobSrc = (data.blob && typeof data.blob === 'object') ? data.blob : data;
  if (utf8Bytes(JSON.stringify(blobSrc)) > MAX_SYNC_BLOB_BYTES) throw syncErr('payload_too_large', 413);
  const pts = sanitizePoints(blobSrc.pts);
  const wpts = Array.isArray(blobSrc.wpts) ? blobSrc.wpts.slice(0, 500) : undefined;
  if (!pts.length && !(wpts && wpts.length)) throw syncErr('empty_geometry', 400);

  const date = Math.round(optFinite(blobSrc.date ?? data.date, 1, 9e15) ?? updatedAt);
  const canonical = {
    id,
    syncType: type,
    name,
    date,
    updatedAt,
    pts
  };
  if (wpts) canonical.wpts = wpts;
  if (typeof blobSrc.color === 'string' && blobSrc.color.length <= 24) canonical.color = blobSrc.color;
  if (typeof blobSrc.prof === 'string' && blobSrc.prof.length <= 24) canonical.prof = blobSrc.prof;
  if (optFinite(blobSrc.durMs, 0, 9e12) !== null) canonical.durMs = Math.round(Number(blobSrc.durMs));
  if (optFinite(blobSrc.estMs, 0, 9e12) !== null) canonical.estMs = Math.round(Number(blobSrc.estMs));
  if (typeof blobSrc.hybrid === 'boolean') canonical.hybrid = blobSrc.hybrid;
  if (typeof blobSrc.noReroute === 'boolean') canonical.noReroute = blobSrc.noReroute;
  if (Array.isArray(blobSrc.waypoints)) canonical.waypoints = blobSrc.waypoints.slice(0, 500);
  if (Array.isArray(blobSrc.segments)) canonical.segments = blobSrc.segments.slice(0, 500);
  if (Array.isArray(blobSrc.turns)) canonical.turns = blobSrc.turns.slice(0, 2000);
  if (blobSrc.difficulty && typeof blobSrc.difficulty === 'object') canonical.difficulty = blobSrc.difficulty;

  const blobJson = JSON.stringify(canonical);
  const sizeBytes = utf8Bytes(blobJson);
  if (sizeBytes > MAX_SYNC_BLOB_BYTES) throw syncErr('payload_too_large', 413);
  const contentHash = await sha256Hex(blobJson);

  const distanceM = optFinite(data.distance_m ?? data.distanceM, 0, 1e9);
  const ascentM = optFinite(data.ascent_m ?? data.ascentM, 0, 1e7);
  const durRaw = optFinite(data.duration_s ?? (canonical.durMs != null ? Math.round(canonical.durMs / 1000) : null), 0, 1e9);
  const estMs = canonical.estMs != null ? canonical.estMs : optFinite(data.est_ms ?? data.estMs, 0, 9e12);
  const profile = canonical.prof || cleanText(data.profile ?? '', 24, false, '') || null;
  const metaJson = JSON.stringify({
    date,
    color: canonical.color || null,
    hybrid: Boolean(canonical.hybrid),
    pointCount: pts.length
  });

  return {
    id,
    name,
    blobJson,
    sizeBytes,
    contentHash,
    distanceM,
    ascentM,
    durationS: durRaw !== null ? Math.round(durRaw) : null,
    startedAt: date,
    estMs: estMs !== null ? Math.round(estMs) : null,
    profile,
    metaJson,
    updatedAt
  };
}
