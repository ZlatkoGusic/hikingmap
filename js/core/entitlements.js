// ViaPeak — Offline-Safe Entitlements Runtime Layer (BILLING_ENABLED = false, 0 network calls)
import {
  ENTITLEMENT_LIMITS,
  ENTITLEMENT_FEATURES,
  normalizeEntitlementState,
  evaluateEntitlement,
  detectBillingChannel
} from '../math/entitlements-math.js';
import { t } from './i18n.js';

export const BILLING_ENABLED = false;
export const ENTITLEMENTS_STORAGE_KEY = 'hike_entitlements_v1';

function readStoredEntitlementRaw() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(ENTITLEMENTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    return null;
  }
}

export function getEntitlementSnapshot(nowMs = Date.now()) {
  const norm = normalizeEntitlementState(readStoredEntitlementRaw(), nowMs);
  const referrer = typeof document !== 'undefined' && typeof document.referrer === 'string' ? document.referrer : '';
  const detectedChannel = detectBillingChannel({ referrer });
  const billingChannel = detectedChannel !== 'web' ? detectedChannel : norm.billingChannel;
  return {
    billingEnabled: BILLING_ENABLED,
    earlyAccess: !BILLING_ENABLED,
    ...norm,
    billingChannel
  };
}

export function checkFeatureAccess(featureId, opts = {}) {
  const nowMs = opts && opts.nowMs !== undefined ? opts.nowMs : Date.now();
  const snap = getEntitlementSnapshot(nowMs);
  return evaluateEntitlement(featureId, snap, {
    billingEnabled: BILLING_ENABLED,
    ...opts,
    nowMs
  });
}

export function canUseFeature(featureId, opts = {}) {
  return checkFeatureAccess(featureId, opts).allowed;
}

export function guardFeatureAccess(featureId, onDenied, opts = {}) {
  const res = checkFeatureAccess(featureId, opts);
  if (res.allowed) return true;
  if (typeof onDenied === 'function') onDenied(res);
  return false;
}

export function getPlanCatalog() {
  return {
    freeForever: [
      t('plan.free1'),
      t('plan.free2'),
      t('plan.free3'),
      t('plan.free4'),
      t('plan.free5'),
      t('plan.free6')
    ],
    freeAccount: [
      t('plan.acc1'),
      t('plan.acc2', {
        markers: ENTITLEMENT_LIMITS.freeAccountMarkers,
        tracks: ENTITLEMENT_LIMITS.freeAccountTracks
      }),
      t('plan.acc3', { regions: ENTITLEMENT_LIMITS.freeAccountOfflineRegions })
    ],
    proFeatures: [
      t('plan.pro1'),
      t('plan.pro2'),
      t('plan.pro3'),
      t('plan.pro4'),
      t('plan.pro5'),
      t('plan.pro6')
    ],
    limits: { ...ENTITLEMENT_LIMITS },
    features: ENTITLEMENT_FEATURES
  };
}

// Intended exclusively for future account sign-out — NEVER call from resetProfileAndSettings().
export function resetEntitlementCache() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(ENTITLEMENTS_STORAGE_KEY);
    }
  } catch (e) {}
}
