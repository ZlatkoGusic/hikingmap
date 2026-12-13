// ViaPeak — Shared Cache-First Terrarium DEM fetcher & canonical key helpers (Level 1, imports only ./dem-dedup.js)
// Used by main-thread protocols (alptopo-relief, 3D terrain-dem fallback, maplibre-contour fallback) and unit tests.
import {
  extractAbortSignal,
  makeAbortError,
  createRefCountedAbortDeduper
} from './dem-dedup.js';

export const DEM_CACHE_NAME = 'hike-dem-v1';

export function isValidPngBuffer(ab) {
  if (!ab || ab.byteLength < 64) return false;
  const b = new Uint8Array(ab);
  return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
}

export function toDemCanonicalKey(url) {
  const s = String(url || '');
  const m = s.match(/\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/i) ||
            s.match(/\/(\d+)\/(\d+)\/(\d+)(?:\.png)?(?:\?|$)/);
  if (!m) return '';
  return '/__alptopo_cache__/alptopo-dem/' + Number(m[1]) + '/' + Number(m[2]) + '/' + Number(m[3]);
}

function makeOfflineMissError() {
  const err = new Error('Offline DEM cache miss');
  err.status = 404;
  return err;
}

export function createCachedDemFetcher(opts = {}) {
  const openCache = typeof opts.openCache === 'function' ? opts.openCache : () => Promise.resolve(null);
  const fetchImpl = typeof opts.fetchImpl === 'function'
    ? opts.fetchImpl
    : (...args) => globalThis.fetch(...args);
  const isOnline = typeof opts.isOnline === 'function'
    ? opts.isOnline
    : () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  const deduper = opts.deduper || createRefCountedAbortDeduper();

  return function cachedDemGetTile(url, abortController) {
    const sig = extractAbortSignal(abortController);
    if (sig && sig.aborted) {
      return Promise.reject(makeAbortError('DEM tile request aborted'));
    }

    const canonKey = toDemCanonicalKey(url);
    const dedupKey = canonKey || String(url);

    return deduper.run(dedupKey, sig, async (sharedSignal) => {
      // 1) Cache-First (O(1) canonical key lookup, zero network when cached)
      const cache = await openCache();
      if (sharedSignal.aborted) throw makeAbortError('DEM tile request aborted');
      if (cache) {
        try {
          let hit = canonKey ? await cache.match(canonKey) : null;
          if (!hit || hit.status !== 200) hit = await cache.match(url);
          if (sharedSignal.aborted) throw makeAbortError('DEM tile request aborted');
          if (hit && hit.status === 200) {
            const blob = await hit.blob();
            if (sharedSignal.aborted) throw makeAbortError('DEM tile request aborted');
            if (blob && blob.size >= 64) return { data: blob };
          }
        } catch (e) {
          if (e && e.name === 'AbortError') throw e;
        }
      }

      // 2) Offline miss -> 404 so sparse:true falls back to cached lower-zoom DEM
      if (!isOnline()) {
        throw makeOfflineMissError();
      }

      // 3) Network fetch + strict PNG validation + canonical cache write (QuotaExceeded-safe)
      const resp = await fetchImpl(url, { mode: 'cors', signal: sharedSignal });
      if (sharedSignal.aborted) throw makeAbortError('DEM tile request aborted');
      if (!resp || !resp.ok || resp.status !== 200) {
        const err = new Error('DEM HTTP ' + (resp ? resp.status : 0));
        if (resp && resp.status) err.status = resp.status;
        throw err;
      }
      const ab = await resp.arrayBuffer();
      if (sharedSignal.aborted) throw makeAbortError('DEM tile request aborted');
      if (!isValidPngBuffer(ab)) {
        throw new Error('Invalid DEM PNG payload');
      }
      if (cache && canonKey) {
        try {
          await Promise.resolve(cache.put(canonKey, new Response(ab.slice(0), {
            status: 200,
            headers: { 'Content-Type': 'image/png' }
          }))).catch(() => {});
        } catch (e) {}
      }
      return {
        data: new Blob([ab], { type: 'image/png' }),
        cacheControl: (resp.headers && resp.headers.get('cache-control')) || undefined,
        expires: (resp.headers && resp.headers.get('expires')) || undefined
      };
    });
  };
}
