// ViaPeak — Core IndexedDB Storage (Level 0: 0 imports, 0 top-level side effects)

let dbp = null;

export function initCoreDb() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('hike', 2);
      r.onupgradeneeded = () => {
        for (const n of ['tiles', 'tracks', 'places', 'meta']) {
          if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n);
        }
      };
      r.onsuccess = () => {
        r.result.onversionchange = () => r.result.close();
        res(r.result);
      };
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}

export const idb = (s, m, fn) => (dbp || initCoreDb()).then(d => new Promise((res, rej) => {
  const t = d.transaction(s, m);
  const q = fn(t.objectStore(s));
  t.oncomplete = () => res(q && q.result);
  t.onerror = () => rej(t.error);
}));

let _tracksMutationHook = null;

export function setTracksMutationHook(fn) {
  _tracksMutationHook = typeof fn === 'function' ? fn : null;
}

export const dbGet = (s, k) => idb(s, 'readonly', o => o.get(k)).catch(() => null);
export const dbSet = (s, k, v) => idb(s, 'readwrite', o => o.put(v, k)).then((res) => {
  if (s === 'tracks' && k && k !== 'cur' && _tracksMutationHook) {
    try { _tracksMutationHook('upsert', k, v); } catch {}
  }
  return res;
}).catch(() => null);
export const dbDel = (s, k) => idb(s, 'readwrite', o => o.delete(k)).catch(() => null);
