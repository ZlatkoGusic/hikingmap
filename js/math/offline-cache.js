// ViaPeak — Canonical tile cache keys, payload validation, fetch pool & download rate/ETA
import { ALPTOPO_DEM_SOURCE, ALPTOPO_VEC_SOURCE } from './constants.js';

/**
 * Builds a deterministic, same-origin canonical Cache API key (`/__alptopo_cache__/{sourceId}/{z}/{x}/{y}`)
 * independent of upstream subdomains, planet version timestamps, CDN hosts, or query strings.
 */
export function makeCanonicalTileCacheKey(sourceId, z, x, y) {
  const sid = String(sourceId || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const zi = Number(z), xi = Number(x), yi = Number(y);
  if (!sid || !Number.isInteger(zi) || !Number.isInteger(xi) || !Number.isInteger(yi) || zi < 0 || xi < 0 || yi < 0) {
    return '';
  }
  return '/__alptopo_cache__/' + sid + '/' + zi + '/' + xi + '/' + yi;
}

/**
 * Parses either a canonical tile cache key or a raw upstream MVT/Terrarium URL into `{ sourceId, z, x, y }`.
 */
export function parseCanonicalTileCacheKey(urlOrPath) {
  const s = String(urlOrPath || '');
  const mCanon = s.match(/\/__alptopo_cache__\/([a-z0-9_-]+)\/(\d+)\/(\d+)\/(\d+)(?:$|[?#])/i);
  if (mCanon) {
    return {
      sourceId: mCanon[1].toLowerCase(),
      z: parseInt(mCanon[2], 10),
      x: parseInt(mCanon[3], 10),
      y: parseInt(mCanon[4], 10)
    };
  }
  const mMvt = s.match(/\/(\d+)\/(\d+)\/(\d+)\.pbf(?:$|[?#])/i);
  if (mMvt) {
    return {
      sourceId: ALPTOPO_VEC_SOURCE.id,
      z: parseInt(mMvt[1], 10),
      x: parseInt(mMvt[2], 10),
      y: parseInt(mMvt[3], 10)
    };
  }
  const mDem = s.match(/\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png(?:$|[?#])/i);
  if (mDem) {
    return {
      sourceId: ALPTOPO_DEM_SOURCE.id,
      z: parseInt(mDem[1], 10),
      x: parseInt(mDem[2], 10),
      y: parseInt(mDem[3], 10)
    };
  }
  return null;
}

/**
 * Strictly validates a tile HTTP response before storing or reading from offline cache:
 * - Requires HTTP status === 200 and non-empty payload (byteLength > 0).
 * - For Terrarium DEM PNG tiles (`alptopo-dem`), also verifies PNG magic signature (89 50 4E 47) and >= 64 bytes
 *   so truncated bodies, 204 responses, or HTML error pages can NEVER poison the cache.
 */
export function isValidCachedTilePayload(sourceId, status, payload) {
  if (Number(status) !== 200 || !payload) return false;
  let bytes = null;
  if (payload instanceof Uint8Array) {
    bytes = payload;
  } else if (payload instanceof ArrayBuffer) {
    bytes = new Uint8Array(payload);
  } else if (ArrayBuffer.isView(payload)) {
    bytes = new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength);
  } else if (typeof payload.size === 'number') {
    // Blob-like object where only size is known synchronously
    return payload.size > 0 && (sourceId !== ALPTOPO_DEM_SOURCE.id || payload.size >= 64);
  } else {
    return false;
  }
  if (!bytes || bytes.byteLength <= 0) return false;
  if (String(sourceId || '').toLowerCase() === ALPTOPO_DEM_SOURCE.id) {
    if (bytes.byteLength < 64) return false;
    if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return false;
  }
  return true;
}

/**
 * Builds a normalized Cache API key for a pre-rendered Alpska Topo composite PNG tile
 * (relief + contours + forest + water + roads) so zoom-outs and reloads paint in <10ms
 * with zero CPU hillshade/contour recomputation.
 */
export function makeRenderedTileCacheKey(z, x, y, contourSig) {
  const zi = Number(z), xi = Number(x), yi = Number(y);
  if (!Number.isInteger(zi) || !Number.isInteger(xi) || !Number.isInteger(yi) || zi < 0 || xi < 0 || yi < 0) {
    return '';
  }
  const sig = String(contourSig || '0').trim().replace(/[^a-zA-Z0-9_.:-]/g, '') || '0';
  return '/__alptopo_cache__/alptopo-tile/' + zi + '/' + xi + '/' + yi + '/' + sig;
}

/**
 * Determines how Alpska Topo should load a vector tile without blocking the UI or
 * causing gray voids on flaky LTE or when zooming deeper than a downloaded preset (e.g. Z13 -> Z14).
 */
export function resolveTileLoadStrategy(opts) {
  const o = opts || {};
  const isOffline = Boolean(o.isOffline);
  const hasExactCache = Boolean(o.hasExactCache);
  const hasAncestorCache = Boolean(o.hasAncestorCache);

  if (hasExactCache) {
    return { mode: 'exact-cache', paintAncestorFirst: false, allowNetwork: false, networkTimeoutMs: 0 };
  }
  if (isOffline) {
    return {
      mode: hasAncestorCache ? 'ancestor-cache' : 'offline-miss',
      paintAncestorFirst: hasAncestorCache,
      allowNetwork: false,
      networkTimeoutMs: 0
    };
  }
  if (hasAncestorCache) {
    // Immediately render from cached ancestor (0ms wait, zero gray), then quietly try a crisp network upgrade.
    return {
      mode: 'ancestor-then-upgrade',
      paintAncestorFirst: true,
      allowNetwork: true,
      networkTimeoutMs: 2200
    };
  }
  return {
    mode: 'network',
    paintAncestorFirst: false,
    allowNetwork: true,
    networkTimeoutMs: 5500
  };
}

/**
 * Priority-ordered, cancellation-aware async fetch pool.
 * Skips queued tasks whose `isAlive()` has already become false (e.g. during rapid zoom-out)
 * so stale off-screen tiles NEVER clog the 6-slot connection pool or starve visible tiles.
 */
export function createCancellableFetchPool(maxConcurrent) {
  const limit = Math.max(1, Number(maxConcurrent) || 6);
  let active = 0;
  let skippedDead = 0;
  const q = [];

  const purgeDead = () => {
    let removed = 0;
    for (let i = q.length - 1; i >= 0; i--) {
      const it = q[i];
      if (it.isAlive && !it.isAlive()) {
        q.splice(i, 1);
        skippedDead++;
        removed++;
        it.resolve(null);
      }
    }
    return removed;
  };

  const next = () => {
    while (active < limit && q.length) {
      const item = q.shift();
      if (item.isAlive && !item.isAlive()) {
        skippedDead++;
        item.resolve(null);
        continue;
      }
      active++;
      Promise.resolve().then(item.fn).then(
        v => { active--; next(); item.resolve(v); },
        e => { active--; next(); item.reject(e); }
      );
    }
  };

  const pool = (fn, opts) => {
    const o = opts || {};
    const isAlive = typeof o.isAlive === 'function' ? o.isAlive : null;
    if (isAlive && !isAlive()) {
      skippedDead++;
      return Promise.resolve(null);
    }
    const prio = Number.isFinite(Number(o.priority)) ? Number(o.priority) : 100;
    return new Promise((resolve, reject) => {
      let ins = q.length;
      while (ins > 0 && q[ins - 1].prio > prio) ins--;
      q.splice(ins, 0, { fn, isAlive, prio, resolve, reject });
      next();
    });
  };

  pool.purgeDead = purgeDead;
  pool.stats = () => ({ active, queued: q.length, skippedDead });
  return pool;
}

/**
 * Extracts unique HTTPS font asset URLs (.woff2/.woff/.ttf) from a Google Fonts CSS stylesheet
 * so Alpska Topo glyphs (Noto Sans / Noto Serif) can be pre-cached for 100% offline rendering.
 */
export function extractFontAssetUrlsFromCss(cssText) {
  const out = [];
  const seen = new Set();
  const re = /url\(\s*['"]?(https:\/\/[^'")\s]+)['"]?\s*\)/gi;
  let m;
  while ((m = re.exec(String(cssText || ''))) !== null) {
    const u = m[1];
    if (!seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}

/**
 * Adaptive concurrency & exponential backoff controller for tile downloads.
 * Runs at full baseConcurrency (e.g. 6 for MVT, 8 for DEM) with zero pauses while healthy,
 * and ONLY drops to minConcurrency (2–3) with 2s/4s/8s backoff when HTTP 429 or 503 occurs.
 */
export function createAdaptiveDownloadController(opts = {}) {
  const baseConcurrency = Math.max(1, Math.floor(Number(opts.baseConcurrency) || 6));
  const minConcurrency = Math.max(1, Math.min(baseConcurrency, Math.floor(Number(opts.minConcurrency) || 2)));
  const backoffSeqMs = Array.isArray(opts.backoffSeqMs) && opts.backoffSeqMs.length
    ? opts.backoffSeqMs.map(v => Math.max(500, Number(v) || 2000))
    : [2000, 4000, 8000];
  const recoverThreshold = Math.max(4, Math.floor(Number(opts.recoverThreshold) || 14));

  let concurrency = baseConcurrency;
  let throttleStreak = 0;
  let okSinceThrottle = 0;
  let throttleUntilMs = 0;
  let totalThrottles = 0;

  return {
    getConcurrency: () => concurrency,
    isThrottled: (nowMs = Date.now()) => concurrency < baseConcurrency || nowMs < throttleUntilMs,
    getThrottleWaitMs: (nowMs = Date.now()) => Math.max(0, throttleUntilMs - nowMs),
    getTotalThrottles: () => totalThrottles,
    onThrottle: (retryAfterSec = 0, nowMs = Date.now()) => {
      totalThrottles++;
      const idx = Math.min(backoffSeqMs.length - 1, throttleStreak);
      throttleStreak++;
      okSinceThrottle = 0;
      concurrency = minConcurrency;
      const seqMs = backoffSeqMs[idx];
      const raMs = (Number(retryAfterSec) > 0) ? Math.min(12000, Math.round(Number(retryAfterSec) * 1000)) : 0;
      const pauseMs = Math.max(seqMs, raMs);
      throttleUntilMs = Math.max(throttleUntilMs, nowMs + pauseMs);
      return { pauseMs, concurrency, streak: throttleStreak };
    },
    onSuccess: () => {
      if (concurrency < baseConcurrency) {
        okSinceThrottle++;
        if (okSinceThrottle >= recoverThreshold) {
          concurrency = Math.min(baseConcurrency, concurrency + 1);
          okSinceThrottle = 0;
          if (concurrency >= baseConcurrency) throttleStreak = 0;
        }
      } else if (throttleStreak > 0) {
        okSinceThrottle++;
        if (okSinceThrottle >= recoverThreshold) {
          throttleStreak = 0;
          okSinceThrottle = 0;
        }
      }
      return concurrency;
    }
  };
}

/**
 * Formats remaining download duration in compact Bosnian human-readable form (e.g. "~3 min", "~45 s").
 */
export function formatEtaShort(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return '';
  if (s < 10) return '~<10 s';
  if (s < 60) return '~' + Math.round(s) + ' s';
  const mins = Math.round(s / 60);
  if (mins < 60) return '~' + mins + ' min';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? ('~' + h + ' h ' + m + ' min') : ('~' + h + ' h');
}

/**
 * Computes rolling tile throughput (tiles/sec) and estimated remaining seconds
 * from recent completion samples `{ t, n }` over a sliding window (default 6s).
 */
export function calcDownloadRateAndEta(samples, remainingTiles, windowMs = 6000) {
  const rem = Math.max(0, Number(remainingTiles) || 0);
  if (!Array.isArray(samples) || samples.length < 2) {
    return { tilesPerSec: 0, etaSec: null, etaText: '' };
  }
  const last = samples[samples.length - 1];
  const cutoff = last.t - Math.max(1000, Number(windowMs) || 6000);
  let firstIdx = 0;
  while (firstIdx < samples.length - 2 && samples[firstIdx].t < cutoff) firstIdx++;
  const first = samples[firstIdx];
  const dtSec = (last.t - first.t) / 1000;
  const dn = last.n - first.n;
  if (dtSec < 0.25 || dn <= 0) {
    return { tilesPerSec: 0, etaSec: null, etaText: '' };
  }
  const rawRate = dn / dtSec;
  const tilesPerSec = rawRate >= 10 ? Math.round(rawRate) : Math.round(rawRate * 10) / 10;
  const etaSec = rem > 0 ? Math.max(1, Math.round(rem / rawRate)) : 0;
  return {
    tilesPerSec,
    etaSec,
    etaText: rem > 0 ? formatEtaShort(etaSec) : ''
  };
}
