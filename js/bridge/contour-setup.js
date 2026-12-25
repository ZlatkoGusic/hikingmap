// ViaPeak — Feature-detected maplibre-contour DemSource setup with same-origin worker & Safari < 16.4 fallback
// Keeps protocols.js lean and provides pure-JS PNG decoding + cache clearing + runtime worker error fallback.
import { decodePngRgba, decodeTerrariumPng } from '../math/png-decode.js';

let _cachedCanUseWorker = null;

export function canUseContourWorker(env) {
  if (!env && _cachedCanUseWorker !== null) return _cachedCanUseWorker;
  const g = env || globalThis;
  let ok = false;
  try {
    if (
      typeof g.Worker !== 'undefined' &&
      typeof g.OffscreenCanvas !== 'undefined' &&
      typeof g.createImageBitmap === 'function' &&
      typeof g.document !== 'undefined'
    ) {
      const testCanvas = new g.OffscreenCanvas(1, 1);
      ok = Boolean(testCanvas && typeof testCanvas.getContext === 'function' && testCanvas.getContext('2d') !== null);
    }
  } catch (e) {
    ok = false;
  }
  if (!env) _cachedCanUseWorker = ok;
  return ok;
}

export function resolveContourWorkerUrl(env) {
  const g = env || globalThis;
  if (g.document && g.document.baseURI) {
    return new URL('./js/bridge/contour-worker.js', g.document.baseURI).href;
  }
  if (g.location && g.location.href) {
    return new URL('./js/bridge/contour-worker.js', g.location.href).href;
  }
  return './js/bridge/contour-worker.js';
}

export function clearDemSourceMemoryCaches(demSource) {
  if (!demSource || !demSource.manager) return;
  const mgr = demSource.manager;
  // Main-thread LocalDemManager caches
  try { if (mgr.tileCache && typeof mgr.tileCache.clear === 'function') mgr.tileCache.clear(); } catch (e) {}
  try { if (mgr.parsedCache && typeof mgr.parsedCache.clear === 'function') mgr.parsedCache.clear(); } catch (e) {}
  try { if (mgr.contourCache && typeof mgr.contourCache.clear === 'function') mgr.contourCache.clear(); } catch (e) {}
  // RemoteDemManager worker caches
  const workerDest = mgr.actor && mgr.actor.dest;
  if (workerDest && typeof workerDest.postMessage === 'function') {
    try { workerDest.postMessage({ type: 'clearCache' }); } catch (e) {}
  }
}

export function setupContourDemSource({
  ml,
  mlc,
  terrariumUrlTpl,
  cachedDemGetTile,
  env
} = {}) {
  if (!mlc || typeof mlc.DemSource !== 'function') return null;

  const useWorker = canUseContourWorker(env);
  let workerUrl = '';
  if (useWorker) {
    workerUrl = resolveContourWorkerUrl(env);
    try { mlc.workerUrl = workerUrl; } catch (e) {}
  }

  const baseOpts = {
    url: terrariumUrlTpl,
    id: 'alptopo-dem-src',
    encoding: 'terrarium',
    minzoom: 7,
    maxzoom: 12,
    sparse: true,
    cacheSize: 220,
    worker: useWorker,
    timeoutMs: 12000
  };

  let demSource;
  let activeWorkerMode = useWorker;
  try {
    demSource = new mlc.DemSource(baseOpts);
  } catch (e) {
    activeWorkerMode = false;
    demSource = new mlc.DemSource(Object.assign({}, baseOpts, { worker: false }));
  }

  const abortErr = () => (typeof DOMException === 'function' ? new DOMException('DEM decode aborted', 'AbortError') : Object.assign(new Error('DEM decode aborted'), { name: 'AbortError' }));
  const pureDecodeImage = async (blob, encoding, abortController) => {
    const sig = abortController && abortController.signal;
    if (sig && sig.aborted) throw abortErr();
    if (!encoding || encoding === 'terrarium') {
      const dec = await decodeTerrariumPng(blob);
      if (sig && sig.aborted) throw abortErr();
      return { width: dec.width, height: dec.height, data: dec.grid };
    }
    const dec = await decodePngRgba(blob);
    if (sig && sig.aborted) throw abortErr();
    return typeof mlc.decodeParsedImage === 'function'
      ? mlc.decodeParsedImage(dec.width, dec.height, encoding, dec.data)
      : { width: dec.width, height: dec.height, data: new Float32Array(dec.width * dec.height) };
  };

  const fallbackToLocal = () => {
    if (!activeWorkerMode) return;
    activeWorkerMode = false;
    const prevWorker = demSource.manager && demSource.manager.actor && demSource.manager.actor.dest;
    try { if (prevWorker && typeof prevWorker.terminate === 'function') prevWorker.terminate(); } catch (e) {}
    if (typeof mlc.LocalDemManager === 'function') {
      demSource.manager = new mlc.LocalDemManager({
        demUrlPattern: terrariumUrlTpl,
        cacheSize: 220,
        encoding: 'terrarium',
        maxzoom: 12,
        minzoom: 7,
        sparse: true,
        timeoutMs: 12000,
        getTile: cachedDemGetTile,
        decodeImage: pureDecodeImage
      });
    }
  };

  if (activeWorkerMode) {
    const workerDest = demSource.manager && demSource.manager.actor && demSource.manager.actor.dest;
    if (workerDest && typeof workerDest.addEventListener === 'function') {
      workerDest.addEventListener('error', fallbackToLocal);
      workerDest.addEventListener('messageerror', fallbackToLocal);
    }
    if (demSource.manager && demSource.manager.loaded && typeof demSource.manager.loaded.catch === 'function') {
      demSource.manager.loaded.catch(fallbackToLocal);
    }
  } else if (demSource.manager) {
    if (typeof cachedDemGetTile === 'function') demSource.manager.getTile = cachedDemGetTile;
    demSource.manager.decodeImage = pureDecodeImage;
  }

  if (ml && typeof demSource.setupMaplibre === 'function') {
    demSource.setupMaplibre(ml);
  }

  demSource.__viaPeakWorkerMode = () => activeWorkerMode;
  demSource.__viaPeakWorkerUrl = workerUrl;
  return demSource;
}
