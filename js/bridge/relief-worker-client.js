// ViaPeak — Lazy Web Worker pool client for Alpska Topo relief tiles (Level 0, zero internal imports)
// Caps pool at <= 2 workers, drops aborted queued jobs in O(1), recycles cleanly on error with fallback signal.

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

export function canUseReliefWorker() {
  return (
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof createImageBitmap === 'function' &&
    typeof ImageData !== 'undefined' &&
    typeof document !== 'undefined'
  );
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
      const job = slot.job;
      slot.job = null;
      if (job) {
        if (job.cleanup) job.cleanup();
        if (!job.settled) {
          job.settled = true;
          job.reject(makeFallbackError(reason));
        }
      }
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

    const slot = { worker, job: null };

    worker.onmessage = (ev) => {
      const msg = ev && ev.data;
      const job = slot.job;
      if (!msg || !job || msg.id !== job.id) {
        if (msg && msg.bitmap) closeBitmapSafe(msg.bitmap);
        return;
      }
      slot.job = null;
      if (job.cleanup) job.cleanup();
      if (job.settled || (job.signal && job.signal.aborted)) {
        if (msg.bitmap) closeBitmapSafe(msg.bitmap);
        if (!job.settled) {
          job.settled = true;
          job.reject(makeAbortError());
        }
      } else if (msg.error) {
        job.settled = true;
        job.reject(new Error(msg.error));
      } else if (msg.bitmap) {
        job.settled = true;
        job.resolve(msg.bitmap);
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

  function pickIdleSlot() {
    for (let i = 0; i < slots.length; i++) {
      if (!slots[i].job) return slots[i];
    }
    if (slots.length < maxWorkers && !broken && !disposed) {
      return spawnSlot();
    }
    return null;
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
      const slot = pickIdleSlot();
      if (!slot) return;
      queue.shift();
      slot.job = next;
      try {
        slot.worker.postMessage({
          id: next.id,
          blob: next.blob,
          mpp: next.mpp,
          themeId: next.themeId
        });
      } catch (err) {
        slot.job = null;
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

  function render(blob, mpp, themeId, signal) {
    if (signal && signal.aborted) return Promise.reject(makeAbortError());
    if (broken || disposed) return Promise.reject(makeFallbackError('Relief worker pool unavailable'));

    return new Promise((resolve, reject) => {
      const item = {
        id: nextId++,
        blob,
        mpp,
        themeId,
        signal,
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
          if (item.cleanup) item.cleanup();
          reject(makeAbortError());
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

  function dispose() {
    disposed = true;
    failPool('Relief worker pool disposed');
  }

  return {
    render,
    dispose,
    isAvailable: () => !broken && !disposed,
    getStats: () => ({
      workers: slots.length,
      queued: queue.length,
      broken
    })
  };
}
