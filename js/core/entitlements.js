// ViaPeak — Offline-Safe Entitlements Runtime Layer (BILLING_ENABLED = false, 0 network calls)
import {
  ENTITLEMENT_LIMITS,
  ENTITLEMENT_FEATURES,
  normalizeEntitlementState,
  evaluateEntitlement
} from '../math/entitlements-math.js';

export const BILLING_ENABLED = false;
export const ENTITLEMENTS_STORAGE_KEY = 'hike_entitlements_v1';

const PLAN_CATALOG = Object.freeze({
  freeForever: Object.freeze([
    'Alpska Topo 2D i Street karta',
    'GPS praćenje, kompas i kalibracija',
    'Hitno SOS (koordinate i SMS) i Zalazak sunca',
    'Lokalno snimanje traga i osnovna ruta A→B',
    'Info tačke, Mjeri, Azimut i Radius',
    'GPX uvoz i lokalni JSON backup'
  ]),
  freeAccount: Object.freeze([
    'Cloud Sync profila, SOS kontakta i postavki',
    `Do ${ENTITLEMENT_LIMITS.freeAccountMarkers} markera i ${ENTITLEMENT_LIMITS.freeAccountTracks} staze između PC-a i telefona`,
    `${ENTITLEMENT_LIMITS.freeAccountOfflineRegions} besplatna offline regija`
  ]),
  proFeatures: Object.freeze([
    'Neograničene offline mape i DEM paketi',
    '3D reljef terena i Satelitski sloj',
    'Panoramski horizont i vrhovi',
    'Zona povratka i 3-modelna prognoza (ICON · ECMWF · ALADIN)',
    'Auto 3D navigacija, trake i obavijesti o mjestima',
    'Neograničen Cloud Sync i kolekcije'
  ])
});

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
  return {
    billingEnabled: BILLING_ENABLED,
    earlyAccess: !BILLING_ENABLED,
    ...norm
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
    freeForever: [...PLAN_CATALOG.freeForever],
    freeAccount: [...PLAN_CATALOG.freeAccount],
    proFeatures: [...PLAN_CATALOG.proFeatures],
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
