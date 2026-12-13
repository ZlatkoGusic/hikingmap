// ViaPeak — Local MapLibre raster protocol 'alptopo-relief://{z}/{x}/{y}'
// (Level 1: depends only on ./relief-worker-client.js and ./dem-dedup.js)
// When Web Workers are available, 100% of DEM Cache-First ('hike-dem-v1') + network fetch + decoding +
// relief computation runs inside relief-worker.js (0 main-thread DEM Cache/fetch/Blob IPC, 0 PNG round-trip).
import { createReliefWorkerPool } from './relief-worker-client.js';
import {
  extractAbortSignal,
  makeAbortError,
  createRefCountedAbortDeduper
} from './dem-dedup.js';

const DEFAULT_TERRARIUM_URL_TPL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const EARTH_CIRCUMFERENCE_M = 40075016.68557849;
const DEFAULT_LRU_MAX = 96;

const _registeredTargets = new WeakSet();

export function parseAlpTopoReliefUrl(url) {
  const m = String(url || '').match(/^alptopo-relief:\/\/(\d+)\/(\d+)\/(\d+)(?:\?([^#]*))?$/);
  if (!m) return null;
  let themeId = 'day';
  if (m[4]) {
    const tm = m[4].match(/(?:^|&)theme=(day|night)(?:&|$)/);
    if (tm) themeId = tm[1];
  }
  return {
    z: Number(m[1]),
    x: Number(m[2]),
    y: Number(m[3]),
    themeId
  };
}

export function calcReliefTileMetersPerPx(z, y, tileSize = 256) {
  const n = Math.pow(2, z);
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n)));
  return Math.max(0.5, (EARTH_CIRCUMFERENCE_M * Math.cos(latRad)) / (tileSize * n));
}

function closeIfBitmap(val) {
  if (val && typeof val.close === 'function') {
    try { val.close(); } catch (e) {}
  }
}

function createCanvas2d(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const oc = new OffscreenCanvas(width, height);
      const ctx = oc.getContext('2d', { willReadFrequently: true });
      if (ctx) return { canvas: oc, ctx, isOffscreen: true };
    } catch (e) {}
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx) return { canvas: c, ctx, isOffscreen: false };
  }
  throw new Error('2D canvas unavailable for relief rendering');
}

async function encodeCanvasPngFallback(canvasObj) {
  const { canvas, isOffscreen } = canvasObj;
  if (isOffscreen && typeof canvas.convertToBlob === 'function') {
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode relief PNG'));
        return;
      }
      blob.arrayBuffer().then(resolve, reject);
    }, 'image/png');
  });
}

async function decodePngBlobToRgba(blob) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    try {
      const w = bitmap.width || 256;
      const h = bitmap.height || 256;
      const cObj = createCanvas2d(w, h);
      cObj.ctx.drawImage(bitmap, 0, 0, w, h);
      const img = cObj.ctx.getImageData(0, 0, w, h);
      return { width: w, height: h, data: img.data };
    } finally {
      closeIfBitmap(bitmap);
    }
  }
  if (typeof Image !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objUrl = URL.createObjectURL(blob);
    try {
      const imgEl = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode DEM PNG image'));
        el.src = objUrl;
      });
      const w = imgEl.naturalWidth || imgEl.width || 256;
      const h = imgEl.naturalHeight || imgEl.height || 256;
      const cObj = createCanvas2d(w, h);
      cObj.ctx.drawImage(imgEl, 0, 0, w, h);
      const img = cObj.ctx.getImageData(0, 0, w, h);
      return { width: w, height: h, data: img.data };
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }
  throw new Error('Image decoding unavailable for DEM tile');
}

/**
 * Registers the local MapLibre 'alptopo-relief' raster protocol using dependency injection
 * so zero module imports from protocols.js are needed (strict acyclic DAG).
 */
export function registerAlpTopoReliefProtocol(maplibregl, deps = {}) {
  const getDemTile = deps.getDemTile;
  const computeReliefRgba = deps.computeReliefRgba;
  const decodePngBlob = typeof deps.decodePngBlob === 'function' ? deps.decodePngBlob : decodePngBlobToRgba;
  const createOutputBitmap = typeof deps.createOutputBitmap === 'function'
    ? deps.createOutputBitmap
    : (typeof createImageBitmap === 'function' && typeof ImageData !== 'undefined'
        ? (rgba, w, h) => createImageBitmap(new ImageData(rgba, w, h))
        : null);
  const terrariumUrlTpl = deps.terrariumUrlTpl || DEFAULT_TERRARIUM_URL_TPL;
  const maxEntries = Math.max(8, Number(deps.maxCacheEntries) || DEFAULT_LRU_MAX);

  const workerPool = createReliefWorkerPool({
    enabled: deps.useWorker,
    maxWorkers: deps.maxWorkers,
    maxInFlightPerWorker: deps.maxInFlightPerWorker,
    workerFactory: deps.workerFactory
  });

  const deduper = createRefCountedAbortDeduper();
  const lru = new Map();
  let hits = 0;
  let misses = 0;

  function lruGet(key) {
    const val = lru.get(key);
    if (!val) return null;
    lru.delete(key);
    lru.set(key, val);
    return val;
  }

  function lruSet(key, val) {
    if (lru.has(key)) {
      const prev = lru.get(key);
      if (prev !== val) closeIfBitmap(prev);
      lru.delete(key);
    } else if (lru.size >= maxEntries) {
      const oldestKey = lru.keys().next().value;
      if (oldestKey !== undefined) {
        const oldestVal = lru.get(oldestKey);
        lru.delete(oldestKey);
        closeIfBitmap(oldestVal);
      }
    }
    lru.set(key, val);
  }

  async function renderOnMainThread(netUrl, parsed, signal) {
    if (typeof getDemTile !== 'function' || typeof computeReliefRgba !== 'function') {
      throw new Error('Relief protocol dependencies unavailable');
    }
    const res = await getDemTile(netUrl, signal ? { signal } : undefined);
    if (signal && signal.aborted) throw makeAbortError('Relief tile request aborted');

    const raw = res && res.data;
    const blob = raw instanceof Blob
      ? raw
      : (raw ? new Blob([raw], { type: 'image/png' }) : null);
    if (!blob || blob.size < 64) {
      throw new Error('Invalid DEM tile payload');
    }

    const decoded = await decodePngBlob(blob);
    if (signal && signal.aborted) throw makeAbortError('Relief tile request aborted');

    const w = decoded.width;
    const h = decoded.height;
    const px = decoded.data;
    const count = w * h;
    const elevGrid = new Float32Array(count);
    for (let i = 0, p = 0; i < count; i++, p += 4) {
      elevGrid[i] = (px[p] * 256 + px[p + 1] + px[p + 2] * (1 / 256)) - 32768;
    }

    const mpp = calcReliefTileMetersPerPx(parsed.z, parsed.y, w);
    const outRgba = new Uint8ClampedArray(count * 4);
    computeReliefRgba(elevGrid, w, h, mpp, outRgba, { themeId: parsed.themeId });

    let output;
    if (createOutputBitmap) {
      output = await createOutputBitmap(outRgba, w, h);
      if (signal && signal.aborted) {
        closeIfBitmap(output);
        throw makeAbortError('Relief tile request aborted');
      }
    } else {
      const outCanvas = createCanvas2d(w, h);
      const imgData = typeof ImageData !== 'undefined'
        ? new ImageData(outRgba, w, h)
        : (() => {
            const id = outCanvas.ctx.createImageData(w, h);
            id.data.set(outRgba);
            return id;
          })();
      outCanvas.ctx.putImageData(imgData, 0, 0);
      output = await encodeCanvasPngFallback(outCanvas);
      if (signal && signal.aborted) throw makeAbortError('Relief tile request aborted');
    }

    return {
      data: output,
      cacheControl: res && res.cacheControl,
      expires: res && res.expires
    };
  }

  async function loadTile(url, abortController) {
    const parsed = parseAlpTopoReliefUrl(url);
    if (!parsed) throw new Error('Invalid alptopo-relief URL');
    const signal = extractAbortSignal(abortController);
    if (signal && signal.aborted) throw makeAbortError('Relief tile request aborted');

    const cacheKey = parsed.themeId + ':' + parsed.z + '/' + parsed.x + '/' + parsed.y;
    const cached = lruGet(cacheKey);
    if (cached) {
      hits++;
      // MapLibre RasterTileSource uploads ImageBitmap synchronously on main thread without closing it
      if (cached instanceof ArrayBuffer) return { data: cached.slice(0) };
      return { data: cached };
    }

    const result = await deduper.run(cacheKey, signal, async (sharedSignal) => {
      misses++;
      const netUrl = terrariumUrlTpl
        .replace('{z}', String(parsed.z))
        .replace('{x}', String(parsed.x))
        .replace('{y}', String(parsed.y));
      const mpp = calcReliefTileMetersPerPx(parsed.z, parsed.y, 256);

      let tileRes = null;
      if (workerPool.isAvailable()) {
        try {
          const wRes = await workerPool.render({ url: netUrl, mpp, themeId: parsed.themeId }, sharedSignal);
          tileRes = {
            data: wRes.bitmap,
            cacheControl: wRes.cacheControl,
            expires: wRes.expires
          };
        } catch (err) {
          if (err && err.name === 'AbortError') throw err;
          if (!err || !err.workerFallback) throw err;
          if (sharedSignal.aborted) throw makeAbortError('Relief tile request aborted');
          tileRes = await renderOnMainThread(netUrl, parsed, sharedSignal);
        }
      } else {
        tileRes = await renderOnMainThread(netUrl, parsed, sharedSignal);
      }

      if (sharedSignal.aborted) {
        closeIfBitmap(tileRes && tileRes.data);
        throw makeAbortError('Relief tile request aborted');
      }

      lruSet(cacheKey, tileRes.data);
      return tileRes;
    });

    if (result.data instanceof ArrayBuffer) {
      return {
        data: result.data.slice(0),
        cacheControl: result.cacheControl,
        expires: result.expires
      };
    }
    return result;
  }

  function clearCache() {
    for (const val of lru.values()) closeIfBitmap(val);
    lru.clear();
    hits = 0;
    misses = 0;
    workerPool.clearCache();
  }

  if (maplibregl && typeof maplibregl.addProtocol === 'function' && !_registeredTargets.has(maplibregl)) {
    _registeredTargets.add(maplibregl);
    maplibregl.addProtocol('alptopo-relief', (params, abortController) => loadTile(params && params.url, abortController));
  }

  return {
    loadTile,
    clearCache,
    dispose: () => { deduper.clear(); clearCache(); workerPool.dispose(); },
    getStats: () => ({ size: lru.size, maxEntries, hits, misses, worker: workerPool.getStats() })
  };
}
