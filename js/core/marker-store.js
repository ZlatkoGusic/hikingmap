// ViaPeak — Tactical Field Marker Dual Store (IDB + localStorage) & Offline DEM Query (<= 350 lines)
import { dbGet, dbSet } from './idb.js';
import { queryElevationsBatch } from './dem-query.js';

const LS_KEY = 'hike_marks_v1';
const LS_REV_KEY = 'hike_marks_rev_v1';

let markers = [];
let storeRev = 0;
let initialized = false;
let mutatedBeforeInit = false;
let onStoreSync = null;

const hm = () => globalThis.HikeMath || null;

export function setMarkerStoreSync(fn) {
  onStoreSync = typeof fn === 'function' ? fn : null;
}

export function syncExternalMK() {
  if (typeof globalThis !== 'undefined') {
    try { globalThis.MK = markers; } catch (e) {}
  }
}

function readLocalStorageMarks() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch (e) {
    return null;
  }
}

function readLocalStorageRev() {
  try {
    const n = Number(localStorage.getItem(LS_REV_KEY));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) {
    return 0;
  }
}

function writeLocalStorageMarks(list, rev) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(list));
    if (Number.isFinite(rev) && rev > 0) {
      localStorage.setItem(LS_REV_KEY, String(rev));
    }
  } catch (e) {}
}

function migrateList(rawList) {
  const m = hm();
  if (m && typeof m.migrateMarkersList === 'function') {
    return m.migrateMarkersList(rawList, { nowMs: Date.now() });
  }
  return Array.isArray(rawList) ? rawList.filter(Boolean) : [];
}

export async function persistMarkers() {
  storeRev = Math.max(Date.now(), storeRev + 1);
  syncExternalMK();
  writeLocalStorageMarks(markers, storeRev);
  try {
    await Promise.all([
      dbSet('meta', 'marks', markers),
      dbSet('meta', 'marks_rev', storeRev)
    ]);
  } catch (e) {}
}

export function initMarkerStore() {
  if (initialized) return;
  initialized = true;
  const lsRaw = readLocalStorageMarks();
  const lsRev = readLocalStorageRev();
  if (lsRaw) {
    markers = migrateList(lsRaw);
    storeRev = lsRev;
    syncExternalMK();
    if (onStoreSync) onStoreSync();
  }
  Promise.all([dbGet('meta', 'marks'), dbGet('meta', 'marks_rev')]).then(([idbRaw, idbRevRaw]) => {
    if (mutatedBeforeInit) {
      if (onStoreSync) onStoreSync();
      return;
    }
    const idbList = Array.isArray(idbRaw) ? migrateList(idbRaw) : null;
    const idbRev = Number.isFinite(Number(idbRevRaw)) && Number(idbRevRaw) > 0 ? Number(idbRevRaw) : 0;

    if (lsRev > 0 && lsRev >= idbRev) {
      // Authoritative localStorage snapshot (including deletions) wins over stale IDB
      storeRev = lsRev;
      if (idbRev < lsRev) {
        Promise.all([dbSet('meta', 'marks', markers), dbSet('meta', 'marks_rev', lsRev)]).catch(() => {});
      }
    } else if (idbRev > lsRev && idbList) {
      markers = idbList;
      storeRev = idbRev;
      syncExternalMK();
      writeLocalStorageMarks(markers, storeRev);
    } else if (idbList || lsRaw) {
      // Legacy one-time migration when neither store had a revision stamp yet
      const byId = new Map();
      const lsList = markers.slice();
      for (let i = 0; i < lsList.length; i++) byId.set(lsList[i].id, lsList[i]);
      if (idbList) {
        for (let i = 0; i < idbList.length; i++) {
          const prev = byId.get(idbList[i].id);
          if (!prev || (idbList[i].updatedAt || 0) >= (prev.updatedAt || 0)) {
            byId.set(idbList[i].id, idbList[i]);
          }
        }
      }
      markers = Array.from(byId.values());
      storeRev = Math.max(Date.now(), storeRev + 1);
      syncExternalMK();
      writeLocalStorageMarks(markers, storeRev);
      Promise.all([dbSet('meta', 'marks', markers), dbSet('meta', 'marks_rev', storeRev)]).catch(() => {});
    }
    if (onStoreSync) onStoreSync();
    if (typeof globalThis.markListRefresh === 'function') globalThis.markListRefresh();
  }).catch(() => {
    if (onStoreSync) onStoreSync();
  });
}

export function getMarkers() {
  return markers;
}

export function getMarkerById(id) {
  return markers.find(m => m.id === id) || null;
}

let onMarkerMutate = null;

export function setMarkerMutationHook(fn) {
  onMarkerMutate = typeof fn === 'function' ? fn : null;
}

export function setMarkersList(rawList) {
  mutatedBeforeInit = true;
  markers = migrateList(rawList);
  syncExternalMK();
  if (onStoreSync) onStoreSync();
  return persistMarkers();
}

export function upsertMarkerRecord(norm) {
  mutatedBeforeInit = true;
  const idx = markers.findIndex(x => x.id === norm.id);
  if (idx >= 0) markers[idx] = norm;
  else markers.push(norm);
  if (onMarkerMutate) {
    try { onMarkerMutate('upsert', norm); } catch {}
  }
  return norm;
}

export function removeMarkerRecord(id) {
  mutatedBeforeInit = true;
  const before = markers.length;
  markers = markers.filter(x => x.id !== id);
  const removed = markers.length !== before;
  if (removed && onMarkerMutate) {
    try { onMarkerMutate('delete', id); } catch {}
  }
  return removed;
}

export async function applySyncedMarkerChanges(upserts = [], deleteIds = []) {
  mutatedBeforeInit = true;
  let changed = false;
  if (Array.isArray(deleteIds) && deleteIds.length) {
    const delSet = new Set(deleteIds);
    const before = markers.length;
    markers = markers.filter(x => !delSet.has(x.id));
    if (markers.length !== before) changed = true;
  }
  if (Array.isArray(upserts) && upserts.length) {
    const m = hm();
    for (let i = 0; i < upserts.length; i++) {
      const norm = m && typeof m.normalizeMarker === 'function'
        ? m.normalizeMarker(upserts[i], { nowMs: upserts[i].updatedAt || Date.now() })
        : upserts[i];
      if (!norm || !norm.id) continue;
      const idx = markers.findIndex(x => x.id === norm.id);
      if (idx >= 0) markers[idx] = norm;
      else markers.push(norm);
      changed = true;
    }
  }
  if (!changed) return false;
  await persistMarkers();
  if (onStoreSync) onStoreSync();
  if (typeof globalThis.markListRefresh === 'function') globalThis.markListRefresh();
  return true;
}

export async function queryOfflineDemEle(lat, lon) {
  try {
    const res = await queryElevationsBatch([{ lat, lng: lon }]);
    const first = Array.isArray(res) ? res[0] : null;
    if (first && Number.isFinite(first.elevM) && first.source === 'dem') {
      return { ele: Math.round(first.elevM), eleSource: 'dem' };
    }
  } catch (e) {}
  return { ele: null, eleSource: null };
}
