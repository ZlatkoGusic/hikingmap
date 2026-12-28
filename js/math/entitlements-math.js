// ViaPeak — Pure Entitlements, Tier Limits & Offline JWT Payload Math (0 DOM, 0 imports)

export const ENTITLEMENT_LIMITS = Object.freeze({
  freeAccountMarkers: 15,
  freeAccountTracks: 3,
  freeAccountOfflineRegions: 1,
  offlineTokenGraceMs: 3 * 86400000
});

const featDef = (tier, freeLimit, label) => Object.freeze({ tier, freeLimit, label });

export const ENTITLEMENT_FEATURES = Object.freeze({
  cloud_sync_profile: featDef('account', null, 'Cloud Sync profila, SOS kontakta i postavki'),
  cloud_sync_markers: featDef('account', 15, 'Cloud Sync markera (do 15 besplatno)'),
  cloud_sync_tracks: featDef('account', 3, 'Cloud Sync staza (do 3 besplatno)'),
  offline_region_1: featDef('account', 1, '1 besplatna offline regija'),
  offline_unlimited: featDef('pro', null, 'Neograničene offline mape i DEM paketi'),
  terrain_3d: featDef('pro', null, '3D reljef terena'),
  satellite_layer: featDef('pro', null, 'Satelitski sloj'),
  horizon_peaks: featDef('pro', null, 'Panoramski horizont i vrhovi'),
  return_zone: featDef('pro', null, 'Zona povratka'),
  weather_3model: featDef('pro', null, '3-modelna prognoza (ICON · ECMWF · ALADIN)'),
  auto_nav_3d: featDef('pro', null, 'Auto 3D navigacija, trake i obavijesti'),
  cloud_sync_unlimited: featDef('pro', null, 'Neograničen Cloud Sync i kolekcije')
});

const VALID_PLANS = new Set(['free', 'pro', 'founding']);
const VALID_SOURCES = new Set(['none', 'polar', 'google_play', 'apple', 'manual']);
const VALID_CHANNELS = new Set(['web', 'play', 'appstore']);
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_LUT = (() => {
  const lut = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_CHARS.length; i++) lut[B64_CHARS.charCodeAt(i)] = i;
  return lut;
})();

function decodeBase64UrlToBytes(segment) {
  if (typeof segment !== 'string' || !segment.length) return null;
  let clean = segment;
  while (clean.endsWith('=')) clean = clean.slice(0, -1);
  if (!clean.length || clean.length % 4 === 1) return null;
  const out = new Uint8Array((clean.length * 3) >> 2);
  let pos = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charCodeAt(i), c1 = clean.charCodeAt(i + 1);
    const v0 = c0 < 128 ? B64_LUT[c0] : -1, v1 = c1 < 128 ? B64_LUT[c1] : -1;
    if (v0 < 0 || v1 < 0) return null;
    const has2 = i + 2 < clean.length, has3 = i + 3 < clean.length;
    const c2 = has2 ? clean.charCodeAt(i + 2) : 0, c3 = has3 ? clean.charCodeAt(i + 3) : 0;
    const v2 = has2 ? (c2 < 128 ? B64_LUT[c2] : -1) : 0;
    const v3 = has3 ? (c3 < 128 ? B64_LUT[c3] : -1) : 0;
    if (v2 < 0 || v3 < 0) return null;
    const trip = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[pos++] = (trip >>> 16) & 0xff;
    if (has2) out[pos++] = (trip >>> 8) & 0xff;
    if (has3) out[pos++] = trip & 0xff;
  }
  return out;
}

function decodeUtf8Bytes(bytes) {
  if (!bytes) return null;
  let out = '', i = 0;
  const n = bytes.length;
  while (i < n) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      if (i >= n) return null;
      const b1 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80) return null;
      const cp = ((b0 & 0x1f) << 6) | (b1 & 0x3f);
      if (cp < 0x80) return null;
      out += String.fromCharCode(cp);
    } else if ((b0 & 0xf0) === 0xe0) {
      if (i + 1 >= n) return null;
      const b1 = bytes[i++], b2 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) return null;
      const cp = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
      if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) return null;
      out += String.fromCharCode(cp);
    } else if ((b0 & 0xf8) === 0xf0) {
      if (i + 2 >= n) return null;
      const b1 = bytes[i++], b2 = bytes[i++], b3 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) return null;
      const cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      if (cp < 0x10000 || cp > 0x10ffff) return null;
      const u = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (u >> 10), 0xdc00 + (u & 0x3ff));
    } else {
      return null;
    }
  }
  return out;
}

export function normalizeEntitlementState(raw, nowMs = Date.now()) {
  const safeNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const obj = raw && typeof raw === 'object' ? raw : {};
  const rawPlan = typeof obj.plan === 'string' && VALID_PLANS.has(obj.plan) ? obj.plan : 'free';
  const source = typeof obj.source === 'string' && VALID_SOURCES.has(obj.source) ? obj.source : 'none';
  const billingChannel = typeof obj.billingChannel === 'string' && VALID_CHANNELS.has(obj.billingChannel) ? obj.billingChannel : 'web';
  const signedIn = Boolean(obj.signedIn);
  const updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
    ? obj.updatedAt : null;

  let expiresAt = null;
  let malformedExpiry = false;
  if (obj.expiresAt !== null && obj.expiresAt !== undefined) {
    if (typeof obj.expiresAt === 'number' && Number.isFinite(obj.expiresAt) && obj.expiresAt > 0) {
      expiresAt = obj.expiresAt;
    } else {
      malformedExpiry = true;
    }
  }

  let plan = rawPlan;
  let tokenValid = !malformedExpiry;
  let expired = malformedExpiry;

  if (rawPlan === 'pro' || rawPlan === 'founding') {
    const ok = !malformedExpiry &&
      (expiresAt === null || safeNow <= expiresAt + ENTITLEMENT_LIMITS.offlineTokenGraceMs);
    plan = ok ? rawPlan : 'free';
    tokenValid = ok;
    expired = !ok;
  }

  return { plan, rawPlan, source, billingChannel, signedIn, expiresAt, updatedAt, tokenValid, expired };
}

export function detectBillingChannel({ isAndroidTwa = false, isIosNative = false, referrer = '' } = {}) {
  if (isAndroidTwa === true) return 'play';
  if (typeof referrer === 'string' && referrer.trim().toLowerCase().startsWith('android-app://')) return 'play';
  if (isIosNative === true) return 'appstore';
  return 'web';
}

export function evaluateEntitlement(featureId, state, opts = {}) {
  const billingEnabled = Boolean(opts && opts.billingEnabled === true);
  const nowMs = opts && opts.nowMs !== undefined ? opts.nowMs : Date.now();
  const currentCount = opts && opts.currentCount !== undefined ? opts.currentCount : null;
  const mode = opts && (opts.mode === 'create' || opts.mode === 'read') ? opts.mode : 'use';
  const feat = typeof featureId === 'string' && Object.prototype.hasOwnProperty.call(ENTITLEMENT_FEATURES, featureId)
    ? ENTITLEMENT_FEATURES[featureId] : null;
  const norm = normalizeEntitlementState(state, nowMs);

  // Rule 1: Free forever & reading/exporting existing user data are always allowed
  if (!feat || mode === 'read') {
    return {
      allowed: true, reason: mode === 'read' ? 'read_always_free' : 'free',
      tier: feat ? feat.tier : 'free', earlyAccess: false,
      requiresAuth: false, requiresPro: false, limit: feat ? feat.freeLimit : null
    };
  }
  // Rule 2: Early access mode unlocks all Account and PRO features
  if (!billingEnabled) {
    return {
      allowed: true, reason: 'early_access', tier: feat.tier, earlyAccess: true,
      requiresAuth: false, requiresPro: false, limit: feat.freeLimit
    };
  }
  // Rule 3: Billing active
  if (norm.plan === 'pro' || norm.plan === 'founding') {
    return {
      allowed: true, reason: norm.plan, tier: feat.tier, earlyAccess: false,
      requiresAuth: false, requiresPro: false, limit: null
    };
  }
  if (feat.tier === 'account') {
    if (!norm.signedIn) {
      return {
        allowed: false, reason: 'auth_required', tier: 'account', earlyAccess: false,
        requiresAuth: true, requiresPro: false, limit: feat.freeLimit
      };
    }
    if (mode === 'create' && feat.freeLimit !== null &&
        typeof currentCount === 'number' && Number.isFinite(currentCount) && currentCount >= feat.freeLimit) {
      return {
        allowed: false, reason: 'limit_reached', tier: 'account', earlyAccess: false,
        requiresAuth: false, requiresPro: true, limit: feat.freeLimit
      };
    }
    return {
      allowed: true, reason: 'account_free', tier: 'account', earlyAccess: false,
      requiresAuth: false, requiresPro: false, limit: feat.freeLimit
    };
  }
  return {
    allowed: false, reason: 'pro_required', tier: 'pro', earlyAccess: false,
    requiresAuth: !norm.signedIn, requiresPro: true, limit: null
  };
}

// Client-side payload reader for offline UX/expiry checks only;
// cryptographic signature verification is added on Worker and client in Phase 2.
export function parseOfflineTokenPayload(rawToken, nowMs = Date.now()) {
  if (typeof rawToken !== 'string' || !rawToken.length || rawToken.length > 4096) return null;
  const parts = rawToken.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const jsonStr = decodeUtf8Bytes(decodeBase64UrlToBytes(parts[1]));
  if (!jsonStr) return null;
  let obj;
  try { obj = JSON.parse(jsonStr); } catch (e) { return null; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  if (typeof obj.plan !== 'string' || !VALID_PLANS.has(obj.plan)) return null;

  let expMs = null;
  if (obj.exp !== undefined && obj.exp !== null) {
    if (typeof obj.exp !== 'number' || !Number.isFinite(obj.exp) || obj.exp <= 0) return null;
    expMs = obj.exp < 1e12 ? Math.round(obj.exp * 1000) : Math.round(obj.exp);
  }
  let iatMs = null;
  if (typeof obj.iat === 'number' && Number.isFinite(obj.iat) && obj.iat > 0) {
    iatMs = obj.iat < 1e12 ? Math.round(obj.iat * 1000) : Math.round(obj.iat);
  }
  const sub = typeof obj.sub === 'string' && obj.sub.trim() ? obj.sub.trim().slice(0, 128) : null;
  const safeNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  return {
    plan: obj.plan,
    sub,
    expMs,
    iatMs,
    expired: expMs !== null && safeNow > expMs,
    withinGrace: expMs === null || safeNow <= expMs + ENTITLEMENT_LIMITS.offlineTokenGraceMs
  };
}
