// ViaPeak — Pure Cloud Storage Validation & Plan Limit Rules (0 external deps)
// Free cloud limits stay 1:1 with js/math/entitlements-math.js (ENTITLEMENT_LIMITS).

export const FREE_CLOUD_LIMITS = Object.freeze({
  markers: 15,
  tracks: 3
});

export const MAX_TRACK_BYTES = 10 * 1024 * 1024;
export const MAX_SETTINGS_BYTES = 32 * 1024;
export const MAX_NAME_LEN = 120;
export const MAX_NOTE_LEN = 2000;

export const VALID_PLANS = Object.freeze(new Set(['free', 'founding', 'pro']));
export const VALID_BILLING_PROVIDERS = Object.freeze(
  new Set(['polar', 'google_play', 'apple', 'manual'])
);
export const VALID_TRACK_FORMATS = Object.freeze(new Set(['geojson', 'gpx']));

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TRACK_KEY_RE = /^tracks\/([a-zA-Z0-9_-]{8,64})\/([a-zA-Z0-9_-]{8,64})\.(geojson|gpx)$/;
const TEXT_ENCODER = new TextEncoder();

export function makeStorageError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

export function isSafeId(id) {
  return typeof id === 'string' && SAFE_ID_RE.test(id);
}

export function normalizeEmail(email) {
  if (typeof email !== 'string') {
    throw makeStorageError('INVALID_INPUT', 'Email must be a string');
  }
  const clean = email.trim().toLowerCase();
  if (!clean || clean.length > 254 || !EMAIL_RE.test(clean)) {
    throw makeStorageError('INVALID_INPUT', 'Invalid email address');
  }
  return clean;
}

export function isValidSha256(hash) {
  return typeof hash === 'string' && SHA256_RE.test(hash);
}

export function validateCoordinates(lat, lon) {
  if (
    typeof lat !== 'number' ||
    typeof lon !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    throw makeStorageError('INVALID_INPUT', 'Invalid coordinates');
  }
  return { lat, lon };
}

export function buildTrackR2Key(userId, trackId, format) {
  if (!isSafeId(userId)) {
    throw makeStorageError('INVALID_INPUT', 'Invalid userId for R2 key');
  }
  if (!isSafeId(trackId)) {
    throw makeStorageError('INVALID_INPUT', 'Invalid trackId for R2 key');
  }
  if (typeof format !== 'string' || !VALID_TRACK_FORMATS.has(format)) {
    throw makeStorageError('INVALID_INPUT', 'Invalid track format');
  }
  return `tracks/${userId}/${trackId}.${format}`;
}

export function isValidTrackR2Key(key) {
  if (typeof key !== 'string' || key.includes('..') || key.includes('\\')) {
    return false;
  }
  return TRACK_KEY_RE.test(key);
}

export function resolveEffectivePlan(user, nowMs = Date.now()) {
  if (!user || typeof user !== 'object') return 'free';
  const plan = user.plan;
  if (typeof plan !== 'string' || !VALID_PLANS.has(plan) || plan === 'free') {
    return 'free';
  }
  const exp = user.plan_expires_at !== undefined ? user.plan_expires_at : user.planExpiresAt;
  if (exp === null || exp === undefined) return plan;
  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp <= 0) return 'free';
  const safeNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  return safeNow > exp ? 'free' : plan;
}

export function utf8ByteLength(value) {
  if (typeof value === 'string') return TEXT_ENCODER.encode(value).byteLength;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  throw makeStorageError('INVALID_INPUT', 'Unsupported binary/text payload');
}

export function assertPositiveInt(value, label) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw makeStorageError('INVALID_INPUT', `Invalid ${label}`);
  }
  return value;
}

export function assertOptionalFinite(value, label) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw makeStorageError('INVALID_INPUT', `Invalid ${label}`);
  }
  return value;
}

export function normalizeTextField(value, maxLen, { required = false, label = 'text' } = {}) {
  if (value === null || value === undefined) {
    if (required) throw makeStorageError('INVALID_INPUT', `Missing ${label}`);
    return null;
  }
  if (typeof value !== 'string') {
    throw makeStorageError('INVALID_INPUT', `Invalid ${label}`);
  }
  const clean = value.trim();
  if (required && !clean.length) {
    throw makeStorageError('INVALID_INPUT', `Empty ${label}`);
  }
  if (clean.length > maxLen) {
    throw makeStorageError('INVALID_INPUT', `${label} exceeds max length ${maxLen}`);
  }
  return clean;
}
