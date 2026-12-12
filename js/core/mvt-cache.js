// ViaPeak — Core Offline Vector MVT Cache Index & Fetch Pool (Level 0: 0 imports, 0 top-level side effects)

export const gVecDecodedCache = new Map();
const gMvtSuffixUrlMap = new Map();
let gMvtIdxReady = false;
let gMvtIdxPromise = null;

function gMvtCanonicalKey(z, x, y) {
  return (typeof HikeMath !== 'undefined' && HikeMath.makeCanonicalTileCacheKey)
    ? HikeMath.makeCanonicalTileCacheKey('alptopo-vec', z, x, y)
    : ('/__alptopo_cache__/alptopo-vec/' + z + '/' + x + '/' + y);
}

function gMvtUrlSuffix(u) {
  if (typeof HikeMath !== 'undefined' && HikeMath.parseCanonicalTileCacheKey) {
    const p = HikeMath.parseCanonicalTileCacheKey(u);
    if (p && p.sourceId === 'alptopo-vec') return '/' + p.z + '/' + p.x + '/' + p.y + '.pbf';
  }
  const m = String(u || '').match(/\/(\d+\/\d+\/\d+\.pbf)(?:\?|$)/);
  return m ? ('/' + m[1]) : '';
}

async function gMvtEnsureIndex(cache) {
  if (gMvtIdxReady || !cache) return;
  if (!gMvtIdxPromise) {
    gMvtIdxPromise = cache.keys().then(keys => {
      for (let i = 0; i < keys.length; i++) {
        const u = keys[i].url;
        const sfx = gMvtUrlSuffix(u);
        if (sfx) {
          // Prefer canonical key over legacy raw URL if both exist
          if (!gMvtSuffixUrlMap.has(sfx) || u.indexOf('/__alptopo_cache__/') >= 0) {
            gMvtSuffixUrlMap.set(sfx, u);
          }
        }
      }
      gMvtIdxReady = true;
    }).catch(() => { gMvtIdxReady = true; }).finally(() => { gMvtIdxPromise = null; });
  }
  await gMvtIdxPromise;
}

export function gMvtTrackPut(url) {
  const sfx = gMvtUrlSuffix(url);
  if (sfx) gMvtSuffixUrlMap.set(sfx, url);
}

export function gMvtTrackDelete(url) {
  const sfx = gMvtUrlSuffix(url);
  if (sfx && (!url || gMvtSuffixUrlMap.get(sfx) === url)) gMvtSuffixUrlMap.delete(sfx);
}

export async function gMvtMatchCached(cache, url, z, x, y) {
  if (!cache) return null;
  const canonKey = gMvtCanonicalKey(z, x, y);
  if (canonKey) {
    const canonHit = await cache.match(canonKey);
    if (canonHit && canonHit.status === 200) return canonHit;
  }
  if (url) {
    const hit = await cache.match(url);
    if (hit && hit.status === 200) return hit;
  }
  await gMvtEnsureIndex(cache);
  const altUrl = gMvtSuffixUrlMap.get('/' + z + '/' + x + '/' + y + '.pbf');
  if (altUrl && altUrl !== url && altUrl !== canonKey) {
    const altHit = await cache.match(altUrl);
    if (altHit && altHit.status === 200) return altHit;
  }
  return null;
}

// Bounded, priority-ordered, cancellation-aware fetch pool prevents iOS Safari / Android socket saturation
// AND immediately skips stale off-screen tiles during rapid zoom-out.
function gCreateFetchPool(maxConcurrent) {
  if (typeof HikeMath !== 'undefined' && typeof HikeMath.createCancellableFetchPool === 'function') {
    return HikeMath.createCancellableFetchPool(maxConcurrent);
  }
  let active = 0;
  const q = [];
  const next = () => {
    while (active < maxConcurrent && q.length) {
      const item = q.shift();
      if (item.isAlive && !item.isAlive()) { item.resolve(null); continue; }
      active++;
      Promise.resolve().then(item.fn).then(
        v => { active--; next(); item.resolve(v); },
        e => { active--; next(); item.reject(e); }
      );
    }
  };
  const pool = (fn, opts) => new Promise((resolve, reject) => {
    const isAlive = opts && typeof opts.isAlive === 'function' ? opts.isAlive : null;
    if (isAlive && !isAlive()) { resolve(null); return; }
    q.push({ fn, isAlive, resolve, reject });
    next();
  });
  pool.purgeDead = () => 0;
  pool.stats = () => ({ active, queued: q.length, skippedDead: 0 });
  return pool;
}

let gMobileSafariLike = null;
function isMobileSafariLike() {
  if (gMobileSafariLike === null) {
    gMobileSafariLike = (typeof navigator !== 'undefined') && (
      /iP(hone|ad|od)|Android/i.test(navigator.userAgent || '') ||
      (navigator.maxTouchPoints > 1 && typeof innerWidth !== 'undefined' && innerWidth < 1024)
    );
  }
  return gMobileSafariLike;
}

let gVecFetchPool = null;
function getVecFetchPool() {
  if (!gVecFetchPool) {
    gVecFetchPool = gCreateFetchPool(isMobileSafariLike() ? 6 : 8);
  }
  return gVecFetchPool;
}

const gVecPending = new Map();

export async function gVecFetchDecodedTile(z, x, y, cacheOnly = false, timeoutMs = 5500, opts = null) {
  const o = opts || {};
  const onSource = typeof o.onSource === 'function' ? o.onSource : null;
  const isAlive = typeof o.isAlive === 'function' ? o.isAlive : null;
  const extSignal = o.signal || null;
  const priority = Number.isFinite(Number(o.priority)) ? Number(o.priority) : 100;
  const callerDead = () => (extSignal && extSignal.aborted) || (isAlive && !isAlive());

  const key = z + '/' + x + '/' + y;
  if (gVecDecodedCache.has(key)) {
    const hit = gVecDecodedCache.get(key);
    gVecDecodedCache.delete(key);
    gVecDecodedCache.set(key, hit);
    if (onSource) onSource('CACHE');
    return hit;
  }
  if (callerDead()) return null;

  // Fast shared in-flight deduplication with ref-counted abort (only aborts network if ALL waiters unload!)
  if (!cacheOnly && gVecPending.has(key)) {
    const entry = gVecPending.get(key);
    entry.waiters++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      entry.waiters = Math.max(0, entry.waiters - 1);
      if (entry.waiters === 0 && entry.ctrl) {
        try { entry.ctrl.abort(); } catch (e) {}
      }
    };
    if (extSignal) {
      if (extSignal.aborted) { release(); return null; }
      extSignal.addEventListener('abort', release, { once: true });
    }
    try {
      const res = await entry.promise;
      if (onSource && !callerDead()) onSource(res ? (res.__src || 'NETWORK') : 'ERROR');
      return res;
    } finally {
      if (extSignal) extSignal.removeEventListener('abort', release);
      release();
    }
  }

  const sharedCtrl = (!cacheOnly && typeof AbortController !== 'undefined') ? new AbortController() : null;
  const entry = { waiters: 1, ctrl: sharedCtrl, promise: null };
  let released = false;
  const releaseOwn = () => {
    if (released) return;
    released = true;
    entry.waiters = Math.max(0, entry.waiters - 1);
    if (entry.waiters === 0 && sharedCtrl) {
      try { sharedCtrl.abort(); } catch (e) {}
    }
  };
  if (extSignal && sharedCtrl) {
    extSignal.addEventListener('abort', releaseOwn, { once: true });
  }
  const jobAlive = () => entry.waiters > 0 && !(sharedCtrl && sharedCtrl.signal.aborted);

  const task = (async () => {
    const canonKey = gMvtCanonicalKey(z, x, y);
    let url = '';
    let buf = null, cache = null, loadedFrom = '';
    try {
      if (typeof caches !== 'undefined' && typeof G_MVT_CACHE_NAME !== 'undefined') {
        cache = await caches.open(G_MVT_CACHE_NAME);
        // 1) Fast O(1) canonical key check — zero network needed
        const canonHit = canonKey ? await cache.match(canonKey) : null;
        if (canonHit && canonHit.status === 200) {
          const ab = await canonHit.arrayBuffer();
          if (ab && ab.byteLength > 0) {
            buf = ab;
            loadedFrom = 'CACHE';
          } else {
            cache.delete(canonKey).catch(() => {});
          }
        }
        // 2) Suffix index check BEFORE touching gGetOpenFreeMapTileTemplate() (0ms offline/legacy hit!)
        if (!buf) {
          await gMvtEnsureIndex(cache);
          const altUrl = gMvtSuffixUrlMap.get('/' + z + '/' + x + '/' + y + '.pbf');
          if (altUrl && altUrl !== canonKey) {
            const altHit = await cache.match(altUrl);
            if (altHit && altHit.status === 200) {
              const ab = await altHit.arrayBuffer();
              if (ab && ab.byteLength > 0) {
                buf = ab;
                loadedFrom = 'CACHE';
              } else {
                cache.delete(altUrl).catch(() => {});
              }
            }
          }
        }
      }
    } catch (e) {}

    if (!buf && !cacheOnly && (typeof navigator === 'undefined' || navigator.onLine !== false) && jobAlive()) {
      if (!url && typeof gGetOpenFreeMapTileTemplate === 'function') {
        const tpl = await gGetOpenFreeMapTileTemplate();
        url = tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      }
      const delays = [0, 250, 700];
      for (let attempt = 0; url && attempt < delays.length && !buf && jobAlive(); attempt++) {
        if (attempt > 0) {
          await new Promise(r => setTimeout(r, delays[attempt]));
          if (!jobAlive()) break;
        }
        try {
          buf = await getVecFetchPool()(async () => {
            if (!jobAlive()) return null;
            const ctrl = new AbortController();
            const onSharedAbort = () => { try { ctrl.abort(); } catch (e) {} };
            if (sharedCtrl) {
              if (sharedCtrl.signal.aborted) return null;
              sharedCtrl.signal.addEventListener('abort', onSharedAbort, { once: true });
            }
            const tid = setTimeout(() => ctrl.abort(), timeoutMs);
            try {
              const r = await fetch(url, { mode: 'cors', cache: 'default', signal: ctrl.signal });
              if (r && r.ok && r.status === 200) {
                const ab = await r.arrayBuffer();
                const isValid = (typeof HikeMath !== 'undefined' && HikeMath.isValidCachedTilePayload)
                  ? HikeMath.isValidCachedTilePayload('alptopo-vec', r.status, ab)
                  : (ab && ab.byteLength > 0);
                if (isValid) {
                  if (cache && canonKey) {
                    const ct = r.headers.get('content-type') || 'application/x-protobuf';
                    cache.put(canonKey, new Response(ab.slice(0), {
                      status: 200,
                      headers: { 'Content-Type': ct }
                    })).then(() => gMvtTrackPut(canonKey)).catch(() => {});
                  }
                  loadedFrom = 'NETWORK';
                  return ab;
                }
                return null;
              }
              if (r && (r.status === 429 || r.status === 503) && jobAlive()) {
                const ra = parseInt(r.headers.get('Retry-After') || '0', 10);
                if (ra > 0 && ra <= 3) await new Promise(res => setTimeout(res, ra * 1000));
              }
              return null;
            } finally {
              clearTimeout(tid);
              if (sharedCtrl) sharedCtrl.signal.removeEventListener('abort', onSharedAbort);
            }
          }, { isAlive: jobAlive, priority });
        } catch (e) {}
      }
    }
    if (!buf || !buf.byteLength) return null;
    const decoded = HikeMath.decodeMvtVectorTile(new Uint8Array(buf));
    if (decoded && typeof decoded === 'object') {
      try { Object.defineProperty(decoded, '__src', { value: loadedFrom || 'CACHE', enumerable: false, configurable: true }); } catch (e) {}
    }
    const maxVecCache = isMobileSafariLike() ? 96 : 160;
    if (gVecDecodedCache.size >= maxVecCache) {
      gVecDecodedCache.delete(gVecDecodedCache.keys().next().value);
    }
    gVecDecodedCache.set(key, decoded);
    return decoded;
  })();

  entry.promise = task;
  if (!cacheOnly) gVecPending.set(key, entry);
  try {
    const res = await task;
    if (onSource && !callerDead()) onSource(res ? (res.__src || 'CACHE') : 'ERROR');
    return res;
  } finally {
    if (extSignal && sharedCtrl) extSignal.removeEventListener('abort', releaseOwn);
    releaseOwn();
    if (!cacheOnly && gVecPending.get(key) === entry) gVecPending.delete(key);
  }
}
