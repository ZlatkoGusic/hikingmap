// ViaPeak — Shared Singleton DEM Worker Host (Level 0, zero internal imports)
// Hosts one lazy js/bridge/relief-worker.js instance shared by dem-query.js and return-zone-worker.js.

const DEFAULT_TIMEOUT_MS = 8000;
const pendingReqs = new Map();
let demWorker = null;
let demWorkerBroken = false;
let nextReqId = 1;

export function canUseDemWorker(env = globalThis) {
  if (!env || typeof env.Worker !== 'function' || typeof env.OffscreenCanvas === 'undefined' ||
      typeof env.createImageBitmap !== 'function' || typeof env.document === 'undefined') return false;
  try {
    const probe = new env.OffscreenCanvas(1, 1);
    return Boolean(probe && typeof probe.getContext === 'function' && probe.getContext('2d'));
  } catch (e) {
    return false;
  }
}

export function resolveDemWorkerUrl() {
  if (typeof document !== 'undefined' && document.baseURI) return new URL('./js/bridge/relief-worker.js', document.baseURI).href;
  if (typeof location !== 'undefined' && location.href) return new URL('./js/bridge/relief-worker.js', location.href).href;
  return './js/bridge/relief-worker.js';
}

function failAllPending(markBroken) {
  for (const [, entry] of pendingReqs) {
    clearTimeout(entry.timer);
    entry.resolve(null);
  }
  pendingReqs.clear();
  if (markBroken) demWorkerBroken = true;
}

export function getDemWorker() {
  if (demWorkerBroken || !canUseDemWorker()) return null;
  if (demWorker) return demWorker;
  try {
    const w = new Worker(resolveDemWorkerUrl(), { type: 'module' });
    w.onmessage = (ev) => {
      const msg = ev && ev.data;
      if (!msg || msg.id == null) return;
      const entry = pendingReqs.get(msg.id);
      if (!entry) return;
      pendingReqs.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.workerFallback) demWorkerBroken = true;
      entry.resolve(msg);
    };
    w.onerror = () => {
      try { w.terminate(); } catch (e) {}
      if (demWorker === w) demWorker = null;
      failAllPending(true);
    };
    demWorker = w;
    return demWorker;
  } catch (e) {
    demWorkerBroken = true;
    return null;
  }
}

export function allocWorkerReqId() {
  return nextReqId++;
}

export function cancelWorkerReq(id) {
  if (id == null) return;
  const entry = pendingReqs.get(id);
  if (entry) {
    pendingReqs.delete(id);
    clearTimeout(entry.timer);
    entry.resolve(null);
  }
  if (demWorker) {
    try { demWorker.postMessage({ type: 'cancel', id }); } catch (e) {}
  }
}

export function sendWorkerReq(payload, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const worker = getDemWorker();
  if (!worker || !payload || typeof payload !== 'object') return Promise.resolve(null);
  const id = payload.id != null ? payload.id : allocWorkerReqId();
  const ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : DEFAULT_TIMEOUT_MS;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingReqs.delete(id);
      try { worker.postMessage({ type: 'cancel', id }); } catch (e) {}
      resolve(null);
    }, ms);
    pendingReqs.set(id, { resolve, timer });
    try {
      worker.postMessage({ ...payload, id });
    } catch (e) {
      clearTimeout(timer);
      pendingReqs.delete(id);
      resolve(null);
    }
  });
}

export function clearWorkerCache() {
  if (demWorker) {
    try { demWorker.postMessage({ type: 'clearCache' }); } catch (e) {}
  }
}
