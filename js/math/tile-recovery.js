// ViaPeak — Cache-First MVT/Glyph Fetch Orchestrators & Vector Tile Recovery Watchdog
// Strictly <= 350 lines. Imports core primitives from ./tile-fetch.js.

import {
  isAbortError,
  throwIfAborted,
  isValidVectorTilePayload,
  fetchWithRetryAndTimeout,
  createInFlightDeduper
} from './tile-fetch.js';

export function createMvtTileFetcher(deps = {}) {
  const openCache = deps.openCache || (() => Promise.resolve(null));
  const ensureSuffixIndex = deps.ensureSuffixIndex || (() => Promise.resolve());
  const suffixMap = deps.suffixMap || new Map();
  const templateResolver = deps.templateResolver;
  const deduper = deps.deduper || createInFlightDeduper();
  const isOnline = deps.isOnline || (() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const fetchOpts = {
    fetchImpl: deps.fetchImpl,
    isOnline,
    retries: deps.retries ?? 2,
    delaysMs: deps.delaysMs ?? [250, 700],
    timeoutMs: deps.timeoutMs ?? 8000,
    sleepImpl: deps.sleepImpl
  };

  async function readValidCached(cache, key, signal) {
    throwIfAborted(signal);
    if (!cache || !key) return null;
    try {
      const hit = await cache.match(key);
      throwIfAborted(signal);
      if (!hit || hit.status !== 200) return null;
      const ct = hit.headers && typeof hit.headers.get === 'function' ? hit.headers.get('content-type') : '';
      const ab = await hit.arrayBuffer();
      throwIfAborted(signal);
      return isValidVectorTilePayload(200, ct, ab) ? ab : null;
    } catch (e) {
      if (isAbortError(e)) throw e;
      return null;
    }
  }

  return async function fetchMvtTileBuffer(z, x, y, abortController) {
    const signal = abortController && abortController.signal ? abortController.signal : null;
    throwIfAborted(signal);
    const canonKey = '/__alptopo_cache__/alptopo-vec/' + z + '/' + x + '/' + y;
    const suffix = '/' + z + '/' + x + '/' + y + '.pbf';

    const cache = await openCache();
    throwIfAborted(signal);
    if (cache) {
      const direct = await readValidCached(cache, canonKey, signal);
      if (direct) return direct;
      await ensureSuffixIndex(cache);
      throwIfAborted(signal);
      const alt = suffixMap.get(suffix);
      if (alt && alt !== canonKey) {
        const legacy = await readValidCached(cache, alt, signal);
        if (legacy) return legacy;
      }
    }

    if (!isOnline()) throw new Error('Offline MVT cache miss');

    return deduper.run(z + '/' + x + '/' + y, signal, async (sharedSignal) => {
      const tpl = await templateResolver.getTemplate(sharedSignal);
      const netUrl = tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      if (cache) {
        const rawHit = await readValidCached(cache, netUrl, sharedSignal);
        if (rawHit) return rawHit;
      }

      let res = await fetchWithRetryAndTimeout(netUrl, { ...fetchOpts, signal: sharedSignal });
      if (res.status === 404) {
        const refreshedTpl = await templateResolver.forceRefreshTemplate(sharedSignal);
        const retryUrl = refreshedTpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
        if (retryUrl !== netUrl) {
          res = await fetchWithRetryAndTimeout(retryUrl, { ...fetchOpts, signal: sharedSignal });
        }
      }

      if (res.status === 204 || res.status === 404) return new ArrayBuffer(0);
      if (!isValidVectorTilePayload(res.status, res.contentType, res.arrayBuffer)) {
        throw new Error('MVT HTTP ' + res.status);
      }
      if (cache) {
        cache.put(canonKey, new Response(res.arrayBuffer.slice(0), {
          status: 200, headers: { 'Content-Type': 'application/vnd.mapbox-vector-tile' }
        })).catch(() => {});
        suffixMap.set(suffix, canonKey);
      }
      return res.arrayBuffer;
    });
  };
}

export function createGlyphFetcher(deps = {}) {
  const openCache = deps.openCache || (() => Promise.resolve(null));
  const deduper = deps.deduper || createInFlightDeduper();
  const isOnline = deps.isOnline || (() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const fetchOpts = {
    fetchImpl: deps.fetchImpl,
    isOnline,
    retries: deps.retries ?? 1,
    delaysMs: deps.delaysMs ?? [250],
    timeoutMs: deps.timeoutMs ?? 8000,
    sleepImpl: deps.sleepImpl
  };

  return async function fetchGlyphPbf(rawUrl, abortController) {
    const signal = abortController && abortController.signal ? abortController.signal : null;
    throwIfAborted(signal);
    const rawRest = String(rawUrl || '').replace(/^alptopo-glyph:\/\//, '');
    const slashIdx = rawRest.indexOf('/');
    let rest = rawRest;
    if (slashIdx > 0) {
      try { rest = encodeURIComponent(decodeURIComponent(rawRest.slice(0, slashIdx))) + rawRest.slice(slashIdx); } catch (e) {}
    }
    const remoteUrl = 'https://tiles.openfreemap.org/fonts/' + rest;
    const canonKey = '/__alptopo_cache__/alptopo-glyph/' + rest;

    const cache = await openCache();
    throwIfAborted(signal);
    if (cache) {
      try {
        let hit = await cache.match(canonKey);
        throwIfAborted(signal);
        if (!hit || hit.status !== 200) hit = await cache.match(remoteUrl);
        throwIfAborted(signal);
        if (hit && hit.status === 200) {
          const ct = hit.headers && typeof hit.headers.get === 'function' ? hit.headers.get('content-type') : '';
          const ab = await hit.arrayBuffer();
          throwIfAborted(signal);
          if (isValidVectorTilePayload(200, ct, ab)) return { data: ab };
        }
      } catch (e) { if (isAbortError(e)) throw e; }
    }

    if (!isOnline()) return { data: new ArrayBuffer(0) };

    const ab = await deduper.run('glyph:' + rest, signal, async (sharedSignal) => {
      const res = await fetchWithRetryAndTimeout(remoteUrl, { ...fetchOpts, signal: sharedSignal });
      if (!isValidVectorTilePayload(res.status, res.contentType, res.arrayBuffer)) {
        throw new Error('Glyph HTTP ' + res.status);
      }
      if (cache) {
        cache.put(canonKey, new Response(res.arrayBuffer.slice(0), {
          status: 200, headers: { 'Content-Type': 'application/x-protobuf' }
        })).catch(() => {});
      }
      return res.arrayBuffer;
    });
    return { data: ab };
  };
}

export function createVectorTileRecoveryWatchdog(opts = {}) {
  const cooldownMs = Number.isFinite(opts.cooldownMs) ? opts.cooldownMs : 2500;
  const maxAttemptsPerView = Number.isFinite(opts.maxAttemptsPerView) ? opts.maxAttemptsPerView : 2;
  const nowImpl = opts.nowImpl || (() => Date.now());
  let lastRunAt = 0;
  let lastViewKey = '';
  let attemptsForView = 0;

  return function recoverErroredVectorTiles(mlMap, cfg = {}) {
    if (!mlMap || cfg.isOnline === false || cfg.isZooming || cfg.isTransitioning) {
      return { recovered: 0, reason: 'skipped' };
    }
    const sourceId = cfg.sourceId || 'openmaptiles';
    const force = !!cfg.force;
    const now = nowImpl();
    if (force) attemptsForView = 0;
    else if (lastRunAt > 0 && now - lastRunAt < cooldownMs) return { recovered: 0, reason: 'cooldown' };

    const style = mlMap.style;
    const tm = style && ((style.tileManagers && style.tileManagers[sourceId]) || (style.sourceCaches && style.sourceCaches[sourceId]));
    const inView = tm && tm._inViewTiles;
    if (!inView || typeof inView.getAllIds !== 'function' || typeof inView.getTileById !== 'function') {
      return { recovered: 0, reason: 'unsupported' };
    }

    const erroredIds = [];
    const ids = inView.getAllIds();
    for (let i = 0; i < ids.length; i++) {
      const tile = inView.getTileById(ids[i]);
      if (tile && tile.state === 'errored') erroredIds.push(ids[i]);
    }
    if (erroredIds.length === 0) {
      attemptsForView = 0;
      return { recovered: 0, reason: 'healthy' };
    }

    const z = typeof mlMap.getZoom === 'function' ? Math.round(mlMap.getZoom() * 2) : 0;
    const c = typeof mlMap.getCenter === 'function' ? mlMap.getCenter() : null;
    const viewKey = z + ':' + (c && Number.isFinite(c.lat) ? c.lat.toFixed(2) : '0') + ',' + (c && Number.isFinite(c.lng) ? c.lng.toFixed(2) : '0');
    if (viewKey !== lastViewKey) {
      lastViewKey = viewKey;
      attemptsForView = 0;
    }
    if (attemptsForView >= maxAttemptsPerView) return { recovered: 0, reason: 'max-attempts' };

    lastRunAt = now;
    attemptsForView += 1;
    if (typeof tm._reloadTile === 'function') {
      for (let i = 0; i < erroredIds.length; i++) {
        try { Promise.resolve(tm._reloadTile(erroredIds[i], 'loading')).catch(() => {}); } catch (e) {}
      }
    } else if (typeof tm.reload === 'function') {
      try { tm.reload(true); } catch (e) {}
    }
    if (typeof mlMap.triggerRepaint === 'function') {
      try { mlMap.triggerRepaint(); } catch (e) {}
    }
    return { recovered: erroredIds.length, reason: 'reloaded' };
  };
}
