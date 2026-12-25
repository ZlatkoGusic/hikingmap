// ViaPeak — Same-origin classic Web Worker for maplibre-contour with 100% offline hike-dem-v1 cache
// Loads READ-ONLY vendor ../maplibre-contour.min.js via importScripts, injects Cache-First hike-dem-v1
// getTile + pure-JS PNG Terrarium decodeImage (0 canvas / 0 getImageData), LIFO decode pacing & safe buffer copies.
(() => {
  'use strict';

  const DEM_CACHE_NAME = 'hike-dem-v1';
  const MAX_ACTIVE_DECODE = 3;
  const managers = Object.create(null);
  const cancels = Object.create(null);
  const inFlight = new Map();
  const decodeWaiters = [];
  let activeDecodes = 0;
  let demCachePromise = null;
  let pngDecoderPromise = null;

  function makeAbortError(message) {
    const msg = message || 'DEM tile request aborted';
    if (typeof DOMException === 'function') return new DOMException(msg, 'AbortError');
    const err = new Error(msg);
    err.name = 'AbortError';
    return err;
  }

  function isValidPng(ab) {
    if (!ab || ab.byteLength < 64) return false;
    const b = new Uint8Array(ab);
    return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  }

  function toCanonKey(url) {
    const s = String(url || '');
    const m = s.match(/\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/i) || s.match(/\/(\d+)\/(\d+)\/(\d+)(?:\.png)?(?:\?|$)/);
    return m ? ('/__alptopo_cache__/alptopo-dem/' + Number(m[1]) + '/' + Number(m[2]) + '/' + Number(m[3])) : '';
  }

  function openDemCache() {
    if (typeof caches === 'undefined') return Promise.resolve(null);
    if (!demCachePromise) demCachePromise = caches.open(DEM_CACHE_NAME).catch(() => null);
    return demCachePromise;
  }

  function acquireDecodeSlot(sig) {
    if (sig && sig.aborted) return Promise.reject(makeAbortError('DEM decode aborted'));
    if (activeDecodes < MAX_ACTIVE_DECODE) { activeDecodes++; return Promise.resolve(); }
    return new Promise((resolve, reject) => {
      const w = { resolve, reject, sig, onAbort: null, settled: false };
      if (sig && typeof sig.addEventListener === 'function') {
        w.onAbort = () => {
          if (w.settled) return;
          w.settled = true;
          const idx = decodeWaiters.indexOf(w);
          if (idx >= 0) decodeWaiters.splice(idx, 1);
          reject(makeAbortError('DEM decode aborted'));
        };
        sig.addEventListener('abort', w.onAbort, { once: true });
      }
      decodeWaiters.push(w);
    });
  }

  function releaseDecodeSlot() {
    activeDecodes = Math.max(0, activeDecodes - 1);
    while (activeDecodes < MAX_ACTIVE_DECODE && decodeWaiters.length > 0) {
      const w = decodeWaiters.pop();
      if (w.settled) continue;
      w.settled = true;
      if (w.sig && w.onAbort && typeof w.sig.removeEventListener === 'function') {
        try { w.sig.removeEventListener('abort', w.onAbort); } catch (e) {}
      }
      if (w.sig && w.sig.aborted) { w.reject(makeAbortError('DEM decode aborted')); continue; }
      activeDecodes++;
      w.resolve();
    }
  }

  // Reference-counted abort-safe dedup inside worker
  function runDedup(key, sig, fn) {
    if (sig && sig.aborted) return Promise.reject(makeAbortError());
    let entry = inFlight.get(key);
    if (!entry) {
      const ctrl = new AbortController();
      const created = { ctrl, refs: 0, settled: false, promise: null };
      inFlight.set(key, created);
      let base;
      try { base = Promise.resolve(fn(ctrl.signal)); } catch (err) { base = Promise.reject(err); }
      created.promise = base.finally(() => { created.settled = true; if (inFlight.get(key) === created) inFlight.delete(key); });
      created.promise.catch(() => {});
      entry = created;
    }
    entry.refs++;
    return new Promise((resolve, reject) => {
      let done = false;
      const release = (abortIfZero) => {
        if (done) return false;
        done = true;
        if (sig && onAbort && typeof sig.removeEventListener === 'function') { try { sig.removeEventListener('abort', onAbort); } catch (e) {} }
        entry.refs = Math.max(0, entry.refs - 1);
        if (abortIfZero && entry.refs === 0 && !entry.settled) {
          if (inFlight.get(key) === entry) inFlight.delete(key);
          try { entry.ctrl.abort(); } catch (e) {}
        }
        return true;
      };
      const onAbort = () => { if (release(true)) reject(makeAbortError()); };
      if (sig && typeof sig.addEventListener === 'function') sig.addEventListener('abort', onAbort, { once: true });
      entry.promise.then((val) => { if (release(false)) resolve(val); }, (err) => { if (release(false)) reject(err); });
    });
  }

  function workerCachedDemGetTile(url, abortController) {
    const sig = abortController && (abortController.signal || abortController);
    if (sig && sig.aborted) return Promise.reject(makeAbortError());
    const canonKey = toCanonKey(url);
    return runDedup(canonKey || String(url), sig, async (sharedSignal) => {
      const cache = await openDemCache();
      if (sharedSignal.aborted) throw makeAbortError();
      if (cache) {
        try {
          let hit = canonKey ? await cache.match(canonKey) : null;
          if (!hit || hit.status !== 200) hit = await cache.match(url);
          if (sharedSignal.aborted) throw makeAbortError();
          if (hit && hit.status === 200) {
            const blob = await hit.blob();
            if (sharedSignal.aborted) throw makeAbortError();
            if (blob && blob.size >= 64) return { data: blob };
          }
        } catch (e) { if (e && e.name === 'AbortError') throw e; }
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const err = new Error('Offline DEM cache miss'); err.status = 404; throw err;
      }
      const resp = await fetch(url, { mode: 'cors', signal: sharedSignal });
      if (sharedSignal.aborted) throw makeAbortError();
      if (!resp || !resp.ok || resp.status !== 200) {
        const err = new Error('Bad response: ' + (resp ? resp.status : 0) + ' for ' + url);
        if (resp && resp.status) err.status = resp.status;
        throw err;
      }
      const ab = await resp.arrayBuffer();
      if (sharedSignal.aborted) throw makeAbortError();
      if (!isValidPng(ab)) throw new Error('Invalid DEM PNG payload');
      if (cache && canonKey) {
        try { await Promise.resolve(cache.put(canonKey, new Response(ab.slice(0), { status: 200, headers: { 'Content-Type': 'image/png' } }))).catch(() => {}); } catch (e) {}
      }
      return {
        data: new Blob([ab], { type: 'image/png' }),
        expires: (resp.headers && resp.headers.get('expires')) || undefined,
        cacheControl: (resp.headers && resp.headers.get('cache-control')) || undefined
      };
    });
  }

  function loadPngDecoder() {
    if (!pngDecoderPromise) {
      pngDecoderPromise = (typeof self !== 'undefined' && self.vpPngDecoder)
        ? Promise.resolve(self.vpPngDecoder)
        : import('../math/png-decode.js');
    }
    return pngDecoderPromise;
  }

  // Pure-JS PNG decoder (0 OffscreenCanvas, 0 createImageBitmap, 0 getImageData — Safari Private Mode safe)
  async function workerDecodeImage(blob, encoding, abortController) {
    const sig = abortController && abortController.signal;
    await acquireDecodeSlot(sig);
    try {
      if (sig && sig.aborted) throw makeAbortError('DEM decode aborted');
      const mod = await loadPngDecoder();
      if (sig && sig.aborted) throw makeAbortError('DEM decode aborted');
      if (!encoding || encoding === 'terrarium') {
        const dec = await mod.decodeTerrariumPng(blob);
        if (sig && sig.aborted) throw makeAbortError('DEM decode aborted');
        return { width: dec.width, height: dec.height, data: dec.grid };
      }
      const dec = await mod.decodePngRgba(blob);
      if (sig && sig.aborted) throw makeAbortError('DEM decode aborted');
      return self.mlcontour.decodeParsedImage(dec.width, dec.height, encoding, dec.data);
    } finally {
      releaseDecodeSlot();
    }
  }

  function clearAllManagerCaches() {
    demCachePromise = null;
    for (const id in managers) {
      const m = managers[id];
      if (!m) continue;
      try { if (m.tileCache && typeof m.tileCache.clear === 'function') m.tileCache.clear(); } catch (e) {}
      try { if (m.parsedCache && typeof m.parsedCache.clear === 'function') m.parsedCache.clear(); } catch (e) {}
      try { if (m.contourCache && typeof m.contourCache.clear === 'function') m.contourCache.clear(); } catch (e) {}
    }
  }

  const vendorUrl = (typeof self !== 'undefined' && self.location && self.location.href)
    ? new URL('../maplibre-contour.min.js', self.location.href).href
    : '../maplibre-contour.min.js';

  if (typeof importScripts === 'function') importScripts(vendorUrl);

  const handlers = {
    init(cfg) {
      const Ldm = self.mlcontour && self.mlcontour.LocalDemManager;
      if (!Ldm) return Promise.reject(new Error('mlcontour.LocalDemManager unavailable in worker'));
      managers[cfg.managerId] = new Ldm(Object.assign({}, cfg, { getTile: workerCachedDemGetTile, decodeImage: workerDecodeImage }));
      return Promise.resolve();
    },
    fetchTile(managerId, z, x, y, ac) {
      const m = managers[managerId];
      if (!m) return Promise.reject(new Error('No manager registered for ' + managerId));
      return m.fetchTile(z, x, y, ac);
    },
    async fetchAndParseTile(managerId, z, x, y, ac) {
      const m = managers[managerId];
      if (!m) throw new Error('No manager registered for ' + managerId);
      const parsed = await m.fetchAndParseTile(z, x, y, ac);
      if (!parsed || !parsed.data) return parsed;
      const copy = new Float32Array(parsed.data.length);
      copy.set(parsed.data);
      return { response: Object.assign({}, parsed, { data: copy }), transferables: [copy.buffer] };
    },
    async fetchContourTile(managerId, z, x, y, opts, ac) {
      const m = managers[managerId];
      if (!m) throw new Error('No manager registered for ' + managerId);
      const res = await m.fetchContourTile(z, x, y, opts, ac);
      const ab = res && res.arrayBuffer;
      if (ab instanceof ArrayBuffer) {
        // Clone before Transferable postMessage so LocalDemManager.contourCache never holds a detached 0-byte ArrayBuffer
        const copy = ab.slice(0);
        return { response: Object.assign({}, res, { arrayBuffer: copy }), transferables: [copy] };
      }
      return { response: res, transferables: [] };
    }
  };

  function makeTimings(name, id) {
    return {
      url: String(name || 'req') + '_' + String(id || 0),
      tilesUsed: 0,
      origin: (typeof performance !== 'undefined' && typeof performance.timeOrigin === 'number') ? performance.timeOrigin : 0,
      marks: {}, resources: [], duration: 0
    };
  }

  if (typeof self !== 'undefined') {
    self.onmessage = async (ev) => {
      const msg = ev && ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'clearCache') { clearAllManagerCaches(); return; }
      if (msg.type === 'cancel') {
        const ac = cancels[msg.id];
        delete cancels[msg.id];
        if (ac) try { ac.abort(); } catch (e) {}
        return;
      }
      if (msg.type !== 'request') return;

      const fn = handlers[msg.name];
      if (!fn) {
        self.postMessage({ id: msg.id, type: 'response', error: 'Unknown worker method: ' + msg.name, timings: makeTimings(msg.name, msg.id) });
        return;
      }
      const ac = new AbortController();
      if (msg.id) cancels[msg.id] = ac;
      try {
        const args = Array.isArray(msg.args) ? msg.args.slice() : [];
        args.push(ac);
        const out = await fn.apply(null, args);
        if (msg.id && !ac.signal.aborted) {
          const timings = makeTimings(msg.name, msg.id);
          if (out && out.transferables) self.postMessage({ id: msg.id, type: 'response', response: out.response, timings }, out.transferables);
          else self.postMessage({ id: msg.id, type: 'response', response: out, timings });
        }
      } catch (err) {
        if (msg.id && !ac.signal.aborted) {
          self.postMessage({
            id: msg.id, type: 'response',
            error: (err && err.toString) ? err.toString() : String(err || 'worker error'),
            timings: makeTimings(msg.name, msg.id)
          });
        }
      } finally {
        if (msg.id) delete cancels[msg.id];
      }
    };
  }
})();
