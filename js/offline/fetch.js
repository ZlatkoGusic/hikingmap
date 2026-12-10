// ViaPeak — Offline Maps Adaptive Fetch, Retry & Font/Style Pre-Caching (Nivo 1)
import {
  getOffFontCacheName,
  getOffFontCssUrl,
  getOffMvtCacheName,
  offState
} from './state.js';

export async function offFetchWithTimeout(url, mode = 'cors', asBlob = false, timeoutMs = 9000, ctrlSet = offState.dlCtrls) {
  const ctrl = new AbortController();
  ctrlSet.add(ctrl);
  let tid = null, hardTid = null;
  try {
    const work = (async () => {
      const r = await fetch(url, mode ? { mode, signal: ctrl.signal } : { signal: ctrl.signal });
      const retryAfter = parseInt((r.headers && r.headers.get('retry-after')) || '0', 10) || 0;
      if (!r.ok) return { ok: false, status: r.status, retryAfter, body: null, contentType: '' };
      const ct = r.headers.get('content-type') || 'application/octet-stream';
      const body = asBlob ? await r.blob() : await r.arrayBuffer();
      return { ok: true, status: r.status, retryAfter: 0, body, contentType: ct };
    })();
    const guard = new Promise((_, reject) => {
      tid = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, timeoutMs);
      hardTid = setTimeout(() => reject(new Error('timeout')), timeoutMs + 600);
    });
    return await Promise.race([work, guard]);
  } finally {
    if (tid) clearTimeout(tid);
    if (hardTid) clearTimeout(hardTid);
    ctrlSet.delete(ctrl);
  }
}

export async function offSleepCancellable(ms, isCancelled) {
  const step = 120;
  let rem = Math.max(0, ms);
  while (rem > 0) {
    if (isCancelled && isCancelled()) return;
    const chunk = Math.min(step, rem);
    await new Promise(r => setTimeout(r, chunk));
    rem -= chunk;
  }
}

// Zero-delay healthy fetcher with adaptive exponential backoff (2s, 4s, 8s) ONLY on HTTP 429/503
export async function offFetchWithRetry(url, opts = {}) {
  const mode = opts.mode !== undefined ? opts.mode : 'cors';
  const asBlob = !!opts.asBlob;
  const timeoutMs = opts.timeoutMs || 9000;
  const ctrlSet = opts.ctrlSet || offState.dlCtrls;
  const isCancelled = opts.isCancelled || (() => offState.dlCancel);
  const adaptive = opts.adaptive || null;
  const netRetryDelays = [0, 350, 900, 1800];
  let lastRes = null;

  for (let attempt = 0; attempt < 4; attempt++) {
    if (isCancelled()) return null;

    // Wait ONLY if an active 429/503 cooldown is running (zero pause while server is healthy)
    const waitThrottle = adaptive ? adaptive.getThrottleWaitMs() : Math.max(0, offState.throttleUntil - Date.now());
    if (waitThrottle > 0) {
      await offSleepCancellable(waitThrottle, isCancelled);
      if (isCancelled()) return null;
    }

    try {
      const res = await offFetchWithTimeout(url, mode, asBlob, timeoutMs, ctrlSet);
      lastRes = res;
      if (res.ok || res.status === 204 || res.status === 404) {
        if (adaptive) adaptive.onSuccess();
        return res;
      }
      if (res.status === 429 || res.status === 503) {
        let pauseMs;
        if (adaptive) {
          const th = adaptive.onThrottle(res.retryAfter);
          pauseMs = th.pauseMs;
          offState.throttleUntil = Math.max(offState.throttleUntil, Date.now() + pauseMs);
          if (typeof opts.onThrottle === 'function') opts.onThrottle(res.status, th);
        } else {
          const seq = [2000, 4000, 8000];
          const raMs = res.retryAfter > 0 ? Math.min(12000, res.retryAfter * 1000) : 0;
          pauseMs = Math.max(seq[Math.min(seq.length - 1, attempt)], raMs);
          offState.throttleUntil = Math.max(offState.throttleUntil, Date.now() + pauseMs);
          if (typeof opts.onThrottle === 'function') opts.onThrottle(res.status, { pauseMs });
        }
        await offSleepCancellable(pauseMs, isCancelled);
      } else if (attempt < 3) {
        await offSleepCancellable(netRetryDelays[attempt + 1], isCancelled);
      }
    } catch (e) {
      lastRes = null;
      if (attempt < 3 && !isCancelled()) {
        await offSleepCancellable(netRetryDelays[attempt + 1], isCancelled);
      }
    }
  }
  return lastRes;
}

// Pre-cache all Alpska Topo non-tile assets (Google Fonts CSS + .woff2 glyphs + TileJSON), skipping cached items
export async function offCacheAlpFontsAndStyle(ctrlSet, isCancelled, forceUpdate = false) {
  if (!('caches' in window)) return { fontsCached: 0 };
  const hm = globalThis.HikeMath;
  const fontCacheName = getOffFontCacheName();
  const fontCssUrl = getOffFontCssUrl();
  let fontsCached = 0;
  try {
    const fontCache = await caches.open(fontCacheName);
    let cssText = '';
    const cachedCss = !forceUpdate ? await fontCache.match(fontCssUrl) : null;
    if (cachedCss && cachedCss.ok) {
      cssText = await cachedCss.text();
    } else {
      const cssRes = await offFetchWithRetry(fontCssUrl, { mode: 'cors', asBlob: false, timeoutMs: 8000, ctrlSet, isCancelled });
      if (cssRes && cssRes.ok && cssRes.body && !isCancelled()) {
        cssText = new TextDecoder().decode(cssRes.body);
        await fontCache.put(fontCssUrl, new Response(cssRes.body, {
          status: 200,
          headers: { 'Content-Type': cssRes.contentType || 'text/css; charset=utf-8' }
        }));
      }
    }
    if (cssText && !isCancelled()) {
      const fontUrls = (hm && hm.extractFontAssetUrlsFromCss)
        ? hm.extractFontAssetUrlsFromCss(cssText)
        : [];
      let fi = 0;
      const fWorker = async () => {
        while (fi < fontUrls.length && !isCancelled()) {
          const fu = fontUrls[fi++];
          try {
            const hit = !forceUpdate ? await fontCache.match(fu) : null;
            if (!hit) {
              const r = await offFetchWithRetry(fu, { mode: 'cors', asBlob: false, timeoutMs: 8000, ctrlSet, isCancelled });
              if (r && r.ok && r.body && !isCancelled()) {
                await fontCache.put(fu, new Response(r.body, {
                  status: 200,
                  headers: { 'Content-Type': r.contentType || 'font/woff2' }
                }));
              }
            }
            fontsCached++;
          } catch (e) {}
        }
      };
      await Promise.all(Array.from({ length: 4 }, fWorker));
    }
  } catch (e) {}
  try {
    const fontCache = await caches.open(fontCacheName);
    const sdfUrls = (hm && hm.enumerateAlpTopoGlyphUrls)
      ? hm.enumerateAlpTopoGlyphUrls()
      : [];
    let gi = 0;
    const gWorker = async () => {
      while (gi < sdfUrls.length && !isCancelled()) {
        const gu = sdfUrls[gi++];
        try {
          const m = gu.match(/\/fonts\/([^/]+)\/(\d+-\d+\.pbf)(?:$|[?#])/i);
          const canonKey = m ? ('/__alptopo_cache__/alptopo-glyph/' + encodeURIComponent(decodeURIComponent(m[1])) + '/' + m[2]) : gu;
          const hit = !forceUpdate ? (await fontCache.match(canonKey) || await fontCache.match(gu)) : null;
          if (!hit || hit.status !== 200) {
            const r = await offFetchWithRetry(gu, { mode: 'cors', asBlob: false, timeoutMs: 8000, ctrlSet, isCancelled });
            if (r && r.ok && r.body && r.body.byteLength > 0 && !isCancelled()) {
              await fontCache.put(canonKey, new Response(r.body, {
                status: 200,
                headers: { 'Content-Type': r.contentType || 'application/x-protobuf' }
              }));
            }
          }
          fontsCached++;
        } catch (e) {}
      }
    };
    if (sdfUrls.length) await Promise.all(Array.from({ length: 4 }, gWorker));
  } catch (e) {}
  try {
    const mvtCache = await caches.open(getOffMvtCacheName());
    const tjUrl = 'https://tiles.openfreemap.org/planet';
    const hitTj = !forceUpdate ? await mvtCache.match(tjUrl) : null;
    if (!hitTj) {
      const r = await offFetchWithRetry(tjUrl, { mode: 'cors', asBlob: false, timeoutMs: 6500, ctrlSet, isCancelled });
      if (r && r.ok && r.body && !isCancelled()) {
        await mvtCache.put(tjUrl, new Response(r.body, { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
    }
  } catch (e) {}
  return { fontsCached };
}
