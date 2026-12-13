// ViaPeak — Dedicated Module Web Worker for Alpska Topo hypsometric + cliff relief rendering
// Runs 100% of 2D DEM Cache-First ('hike-dem-v1') + network fetch + decoding + relief shading
// off the main thread, returning a transferred ImageBitmap with zero PNG re-encoding.
import { computeAlpTopoReliefRgba } from '../math/alptopo-relief.js';
import { DEM_CACHE_NAME, createCachedDemFetcher } from './dem-cache-core.js';
import { makeAbortError } from './dem-dedup.js';

function closeBitmapSafe(bmp) {
  if (bmp && typeof bmp.close === 'function') {
    try { bmp.close(); } catch (e) {}
  }
}

export function createReliefWorkerHandler(deps = {}) {
  const post = typeof deps.postMessage === 'function'
    ? deps.postMessage
    : (msg, transfer) => self.postMessage(msg, transfer);
  const createBitmap = typeof deps.createImageBitmap === 'function'
    ? deps.createImageBitmap
    : (src) => createImageBitmap(src);
  const createOffscreen = typeof deps.createOffscreenCanvas === 'function'
    ? deps.createOffscreenCanvas
    : (w, h) => new OffscreenCanvas(w, h);
  const createImageDataObj = typeof deps.createImageData === 'function'
    ? deps.createImageData
    : (rgba, w, h) => new ImageData(rgba, w, h);
  const computeRelief = typeof deps.computeReliefRgba === 'function'
    ? deps.computeReliefRgba
    : computeAlpTopoReliefRgba;

  let demCachePromise = null;
  let canvas = null;
  let ctx = null;
  let elevGrid = null;
  const activeJobs = new Map();

  function openDemCache() {
    if (typeof deps.openCache === 'function') return deps.openCache();
    const cacheStorage = deps.caches || (typeof caches !== 'undefined' ? caches : null);
    if (!cacheStorage || typeof cacheStorage.open !== 'function') {
      return Promise.resolve(null);
    }
    if (!demCachePromise) {
      demCachePromise = Promise.resolve(cacheStorage.open(DEM_CACHE_NAME)).catch(() => {
        demCachePromise = null;
        return null;
      });
    }
    return demCachePromise;
  }

  function resetDemCacheHandle() {
    demCachePromise = null;
    if (typeof deps.onClearCache === 'function') {
      try { deps.onClearCache(); } catch (e) {}
    }
  }

  const getDemTile = typeof deps.getDemTile === 'function'
    ? deps.getDemTile
    : createCachedDemFetcher({
        openCache: openDemCache,
        fetchImpl: deps.fetchImpl,
        isOnline: deps.isOnline
      });

  function ensureScratch(w, h) {
    if (!canvas || !ctx) {
      canvas = createOffscreen(w, h);
      ctx = canvas && typeof canvas.getContext === 'function'
        ? canvas.getContext('2d', { willReadFrequently: true })
        : null;
      if (!ctx) {
        const err = new Error('OffscreenCanvas 2D context unavailable in relief worker');
        err.workerFallback = true;
        throw err;
      }
    } else if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const count = w * h;
    if (!elevGrid || elevGrid.length !== count) {
      elevGrid = new Float32Array(count);
    }
    return { ctx, elevGrid };
  }

  async function renderReliefFromBlob(blob, mpp, themeId, signal) {
    if (signal && signal.aborted) throw makeAbortError('Relief tile request aborted');
    const srcBmp = await createBitmap(blob);
    let w = 256;
    let h = 256;
    let outRgba;
    // Strictly synchronous critical section over shared OffscreenCanvas & elevGrid (zero awaits -> race-free)
    try {
      if (signal && signal.aborted) throw makeAbortError('Relief tile request aborted');
      w = srcBmp.width || 256;
      h = srcBmp.height || 256;
      const scratch = ensureScratch(w, h);
      scratch.ctx.drawImage(srcBmp, 0, 0, w, h);
      const px = scratch.ctx.getImageData(0, 0, w, h).data;
      const grid = scratch.elevGrid;
      const count = w * h;
      for (let i = 0, p = 0; i < count; i++, p += 4) {
        grid[i] = (px[p] * 256 + px[p + 1] + px[p + 2] * (1 / 256)) - 32768;
      }
      outRgba = new Uint8ClampedArray(count * 4);
      computeRelief(grid, w, h, mpp, outRgba, { themeId });
    } finally {
      closeBitmapSafe(srcBmp);
    }

    if (signal && signal.aborted) throw makeAbortError('Relief tile request aborted');
    const outBmp = await createBitmap(createImageDataObj(outRgba, w, h));
    if (signal && signal.aborted) {
      closeBitmapSafe(outBmp);
      throw makeAbortError('Relief tile request aborted');
    }
    return outBmp;
  }

  async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'clearCache') {
      resetDemCacheHandle();
      return;
    }

    if (msg.type === 'cancel') {
      const ac = activeJobs.get(msg.id);
      if (ac) {
        activeJobs.delete(msg.id);
        try { ac.abort(); } catch (e) {}
      }
      return;
    }

    if (msg.id == null) return;
    const { id, url, blob, mpp, themeId } = msg;
    const ac = new AbortController();
    activeJobs.set(id, ac);

    try {
      let srcBlob = blob || null;
      let cacheControl;
      let expires;

      if (!srcBlob) {
        if (!url) throw new Error('Missing DEM url in relief worker');
        const res = await getDemTile(url, ac);
        if (ac.signal.aborted) throw makeAbortError('Relief tile request aborted');
        const raw = res && res.data;
        srcBlob = raw instanceof Blob
          ? raw
          : (raw ? new Blob([raw], { type: 'image/png' }) : null);
        if (!srcBlob || srcBlob.size < 64) {
          throw new Error('Invalid DEM tile payload');
        }
        cacheControl = res && res.cacheControl;
        expires = res && res.expires;
      }

      const outBitmap = await renderReliefFromBlob(srcBlob, mpp, themeId || 'day', ac.signal);
      if (ac.signal.aborted) {
        closeBitmapSafe(outBitmap);
        return;
      }
      post({ id, bitmap: outBitmap, cacheControl, expires }, [outBitmap]);
    } catch (err) {
      if (ac.signal.aborted || (err && err.name === 'AbortError')) {
        return;
      }
      post({
        id,
        error: (err && err.message) ? err.message : 'Relief worker render failed',
        status: (err && typeof err.status === 'number') ? err.status : undefined,
        workerFallback: Boolean(err && err.workerFallback)
      });
    } finally {
      if (activeJobs.get(id) === ac) activeJobs.delete(id);
    }
  }

  return {
    handleMessage,
    resetDemCacheHandle,
    getActiveCount: () => activeJobs.size
  };
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  const handler = createReliefWorkerHandler();
  self.onmessage = (ev) => {
    handler.handleMessage(ev && ev.data);
  };
}
