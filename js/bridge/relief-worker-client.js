// ViaPeak — Lazy Web Worker pool client for Alpska Topo relief tiles (Level 0, zero internal imports)
// Caps pool at <= 2 workers with bounded per-worker async I/O concurrency (default 4/worker = 8 total),
// cancels in-flight worker fetches on abort, resets worker cache handles on clearCache, and falls back cleanly on error.

const DEFAULT_MAX_IN_FLIGHT_PER_WORKER = 4;

function makeAbortError() {
  const err = new Error('Relief tile request aborted');
  err.name = 'AbortError';
  return err;
}

function makeFallbackError(reason) {
  const err = new Error(reason || 'Relief worker unavailable');
  err.workerFallback = true;
  return err;
}

function closeBitmapSafe(bmp) {
  if (bmp && typeof bmp.close === 'function') {
    try { bmp.close(); } catch (e) {}
  }
}

export function canUseReliefWorker(env = globalThis) {
  if (
    !env ||
    typeof env.Worker !== 'function' ||
    typeof env.OffscreenCanvas === 'undefined' ||
    typeof env.createImageBitmap !== 'function' ||
    typeof env.ImageData === 'undefined' ||
    typeof env.document === 'undefined'
  ) {
    return false;
  }
  // Safari < 16.4 exposes OffscreenCanvas for WebGL but returns null for '2d' context
  try {
    const probe = new env.OffscreenCanvas(1, 1);
    if (!probe || typeof probe.getContext !== 'function' || !probe.getContext('2d')) {
      return false;
    }
  } catch (e) {
    return false;
  }
  return true;
}

export function resolveReliefWorkerUrl() {
  if (typeof document !== 'undefined' && document.baseURI) {
    return new URL('./js/bridge/relief-worker.js', document.baseURI).href;
  }
  if (typeof location !== 'undefined' && location.href) {
    return new URL('./js/bridge/relief-worker.js', location.href).href;
  }
  return './js/bridge/relief-worker.js';
}

export function createReliefWorkerPool(opts = {}) {
  const hw = (typeof navigator !== 'undefined' && Number(navigator.hardwareConcurrency)) || 2;
  const maxWorkers = Math.max(1, Math.min(2, Number(opts.maxWorkers) || hw));
  const rawPerWorker = Number(opts.maxInFlightPerWorker);
  const maxInFlightPerWorker = Number.isFinite(rawPerWorker) && rawPerWorker >= 1
    ? Math.min(8, Math.floor(rawPerWorker))
    : DEFAULT_MAX_IN_FLIGHT_PER_WORKER;
  const workerFactory = typeof opts.workerFactory === 'function' ? opts.workerFactory : null;
  const enabled = opts.enabled !== undefined ? !!opts.enabled : (workerFactory !== null || canUseReliefWorker());

  const slots = [];
  const queue = [];
  let nextId = 1;
  let broken = !enabled;
  let disposed = false;

  function failPool(reason) {
    broken = true;
    while (slots.length > 0) {
      const slot = slots.pop();
      for (const job of slot.jobs.values()) {
        if (job.cleanup) job.cleanup();
        if (!job.settled) {
          job.settled = true;
          job.reject(job.signal && job.signal.aborted ? makeAbortError() : makeFallbackError(reason));
        }
      }
      slot.jobs.clear();
      try { if (slot.worker && typeof slot.worker.terminate === 'function') slot.worker.terminate(); } catch (e) {}
    }
    while (queue.length > 0) {
      const item = queue.shift();
      if (item.cleanup) item.cleanup();
      if (!item.settled) {
        item.settled = true;
        item.reject(item.signal && item.signal.aborted ? makeAbortError() : makeFallbackError(reason));
      }
    }
  }

  function spawnSlot() {
    let worker;
    try {
      if (workerFactory) {
        worker = workerFactory();
      } else {
        const url = resolveReliefWorkerUrl();
        worker = new Worker(url, { type: 'module' });
      }
    } catch (err) {
      failPool(err && err.message ? err.message : 'Failed to initialize relief worker');
      return null;
    }

    const slot = { worker, jobs: new Map() };

    worker.onmessage = (ev) => {
      const msg = ev && ev.data;
      if (!msg || msg.id == null) {
        if (msg && msg.bitmap) closeBitmapSafe(msg.bitmap);
        return;
      }
      const job = slot.jobs.get(msg.id);
      if (!job) {
        if (msg.bitmap) closeBitmapSafe(msg.bitmap);
        return;
      }
      slot.jobs.delete(msg.id);
      job.slot = null;
      if (job.cleanup) job.cleanup();

      if (job.settled || (job.signal && job.signal.aborted)) {
        if (msg.bitmap) closeBitmapSafe(msg.bitmap);
        if (!job.settled) {
          job.settled = true;
          job.reject(makeAbortError());
        }
      } else if (msg.error) {
        job.settled = true;
        if (msg.workerFallback) {
          failPool(msg.error);
          job.reject(makeFallbackError(msg.error));
          return;
        }
        const err = new Error(msg.error);
        if (typeof msg.status === 'number') err.status = msg.status;
        job.reject(err);
      } else if (msg.bitmap) {
        job.settled = true;
        job.resolve({
          bitmap: msg.bitmap,
          cacheControl: msg.cacheControl,
          expires: msg.expires
        });
      } else {
        job.settled = true;
        job.reject(makeFallbackError('Relief worker returned empty payload'));
      }
      pump();
    };

    const onWorkerFailure = (ev) => {
      const msg = (ev && ev.message) || 'Relief worker error';
      failPool(msg);
    };
    worker.onerror = onWorkerFailure;
    worker.onmessageerror = onWorkerFailure;

    slots.push(slot);
    return slot;
  }

  function pickSlot() {
    // Spread across up to maxWorkers CPU cores before stacking multiple concurrent jobs on one worker
    if (slots.length === 0) {
      return (!broken && !disposed) ? spawnSlot() : null;
    }
    let best = null;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (s.jobs.size < maxInFlightPerWorker) {
        if (!best || s.jobs.size < best.jobs.size) best = s;
      }
    }
    if (best && best.jobs.size === 0) return best;
    if (slots.length < maxWorkers && !broken && !disposed) {
      const spawned = spawnSlot();
      if (spawned) return spawned;
    }
    return best;
  }

  function pump() {
    if (broken || disposed) return;
    while (queue.length > 0) {
      const next = queue[0];
      if (next.settled || (next.signal && next.signal.aborted)) {
        queue.shift();
        if (next.cleanup) next.cleanup();
        if (!next.settled) {
          next.settled = true;
          next.reject(makeAbortError());
        }
        continue;
      }
      const slot = pickSlot();
      if (!slot) return;
      queue.shift();
      next.slot = slot;
      slot.jobs.set(next.id, next);
      try {
        slot.worker.postMessage({
          id: next.id,
          url: next.url,
          mpp: next.mpp,
          themeId: next.themeId
        });
      } catch (err) {
        slot.jobs.delete(next.id);
        next.slot = null;
        failPool(err && err.message ? err.message : 'Relief worker postMessage failed');
        if (!next.settled) {
          if (next.cleanup) next.cleanup();
          next.settled = true;
          next.reject(makeFallbackError(err && err.message));
        }
        return;
      }
    }
  }

  function render(req, signal) {
    if (signal && signal.aborted) return Promise.reject(makeAbortError());
    if (broken || disposed) return Promise.reject(makeFallbackError('Relief worker pool unavailable'));

    return new Promise((resolve, reject) => {
      const item = {
        id: nextId++,
        url: req && req.url,
        mpp: req && req.mpp,
        themeId: (req && req.themeId) || 'day',
        signal,
        slot: null,
        resolve,
        reject,
        settled: false,
        cleanup: null
      };

      if (signal && typeof signal.addEventListener === 'function') {
        const onAbort = () => {
          if (item.settled) return;
          item.settled = true;
          const qIdx = queue.indexOf(item);
          if (qIdx >= 0) queue.splice(qIdx, 1);
          const activeSlot = item.slot;
          if (activeSlot) {
            item.slot = null;
            activeSlot.jobs.delete(item.id);
            try {
              if (activeSlot.worker && typeof activeSlot.worker.postMessage === 'function') {
                activeSlot.worker.postMessage({ type: 'cancel', id: item.id });
              }
            } catch (e) {}
          }
          if (item.cleanup) item.cleanup();
          reject(makeAbortError());
          if (activeSlot) pump();
        };
        signal.addEventListener('abort', onAbort, { once: true });
        item.cleanup = () => {
          try { signal.removeEventListener('abort', onAbort); } catch (e) {}
          item.cleanup = null;
        };
      }

      queue.push(item);
      pump();
    });
  }

  function clearCache() {
    for (let i = 0; i < slots.length; i++) {
      try {
        if (slots[i].worker && typeof slots[i].worker.postMessage === 'function') {
          slots[i].worker.postMessage({ type: 'clearCache' });
        }
      } catch (e) {}
    }
  }

  function dispose() {
    disposed = true;
    failPool('Relief worker pool disposed');
  }

  return {
    render,
    clearCache,
    dispose,
    isAvailable: () => !broken && !disposed,
    getStats: () => {
      let active = 0;
      for (let i = 0; i < slots.length; i++) active += slots[i].jobs.size;
      return {
        workers: slots.length,
        active,
        queued: queue.length,
        maxInFlightPerWorker,
        broken
      };
    }
  };
}
