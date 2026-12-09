// ViaPeak — Core Resilient Tile Fetch Primitives (Abort, HTML Validation, Retry/Timeout, Deduper, OFM Refresh)
// Zero external imports. Strictly <= 350 lines.

const HTML_CT_RE = /text\/html|application\/xhtml/i;
const HTML_BODY_RE = /^\s*<(?:!doctype|!--|\?xml|html|head|body|title|h[1-6]|div|p|pre|center|script|meta|error)\b/i;

export function createAbortError(message = 'Aborted') {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function isAbortError(err) {
  return !!(err && (err.name === 'AbortError' || err.code === 20));
}

export function throwIfAborted(signal) {
  if (signal && signal.aborted) throw createAbortError();
}

export function isHtmlPayload(contentType, buf) {
  if (contentType && HTML_CT_RE.test(String(contentType))) return true;
  if (!buf || buf.byteLength === 0) return false;
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const len = Math.min(u8.length, 64);
  let i = 0;
  while (i < len && (u8[i] === 0x20 || u8[i] === 0x09 || u8[i] === 0x0a || u8[i] === 0x0d)) i++;
  if (i >= len || u8[i] !== 0x3c) return false;
  let head = '';
  for (let j = i; j < len; j++) head += String.fromCharCode(u8[j]);
  return HTML_BODY_RE.test(head);
}

export function isValidVectorTilePayload(status, contentType, buf) {
  return status === 200 && !!buf && buf.byteLength > 0 && !isHtmlPayload(contentType, buf);
}

export function isRetryableTileStatus(status) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function abortableSleep(ms, signal, sleepImpl) {
  if (ms <= 0) {
    throwIfAborted(signal);
    return Promise.resolve();
  }
  if (sleepImpl) return Promise.resolve(sleepImpl(ms, signal)).then(() => throwIfAborted(signal));
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(createAbortError()); return; }
    const onAbort = () => { clearTimeout(tid); reject(createAbortError()); };
    const tid = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchWithRetryAndTimeout(url, opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const signal = opts.signal || null;
  const isOnline = opts.isOnline || (() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const retries = Number.isFinite(opts.retries) ? Math.max(0, opts.retries) : 2;
  const delaysMs = Array.isArray(opts.delaysMs) ? opts.delaysMs : [250, 700];
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : 8000;
  const mode = opts.mode || 'cors';

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    throwIfAborted(signal);
    const attemptAc = new AbortController();
    let timedOut = false;
    const onCallerAbort = () => attemptAc.abort();
    if (signal) signal.addEventListener('abort', onCallerAbort, { once: true });
    const tid = timeoutMs > 0 ? setTimeout(() => { timedOut = true; attemptAc.abort(); }, timeoutMs) : 0;

    try {
      const resp = await fetchImpl(url, { mode, signal: attemptAc.signal });
      throwIfAborted(signal);
      const status = resp ? resp.status : 0;
      const ct = resp && resp.headers && typeof resp.headers.get === 'function' ? (resp.headers.get('content-type') || '') : '';

      if (status === 200) {
        const ab = await resp.arrayBuffer();
        throwIfAborted(signal);
        if (isHtmlPayload(ct, ab)) {
          lastErr = new Error('Invalid HTML tile response');
          if (attempt < retries && isOnline()) {
            clearTimeout(tid);
            if (signal) signal.removeEventListener('abort', onCallerAbort);
            await abortableSleep(delaysMs[Math.min(attempt, delaysMs.length - 1)] || 250, signal, opts.sleepImpl);
            continue;
          }
          throw lastErr;
        }
        return { status, ok: true, contentType: ct, arrayBuffer: ab, headers: resp.headers };
      }

      if (isRetryableTileStatus(status) && attempt < retries && isOnline()) {
        clearTimeout(tid);
        if (signal) signal.removeEventListener('abort', onCallerAbort);
        await abortableSleep(delaysMs[Math.min(attempt, delaysMs.length - 1)] || 250, signal, opts.sleepImpl);
        continue;
      }
      return { status, ok: !!(resp && resp.ok), contentType: ct, arrayBuffer: null, headers: resp && resp.headers };
    } catch (err) {
      if (signal && signal.aborted) throw createAbortError();
      if (isAbortError(err) && !timedOut) throw createAbortError();
      lastErr = timedOut ? new Error('Tile fetch timeout') : err;
      if (attempt < retries && isOnline()) {
        clearTimeout(tid);
        if (signal) signal.removeEventListener('abort', onCallerAbort);
        await abortableSleep(delaysMs[Math.min(attempt, delaysMs.length - 1)] || 250, signal, opts.sleepImpl);
        continue;
      }
      throw lastErr;
    } finally {
      clearTimeout(tid);
      if (signal) signal.removeEventListener('abort', onCallerAbort);
    }
  }
  throw lastErr || new Error('Tile fetch failed');
}

export function createInFlightDeduper() {
  const inflight = new Map();

  function run(key, signal, taskFn) {
    if (signal && signal.aborted) return Promise.reject(createAbortError());

    let entry = inflight.get(key);
    if (!entry) {
      const controller = new AbortController();
      entry = { controller, waiters: new Set(), settled: false };
      inflight.set(key, entry);

      Promise.resolve()
        .then(() => {
          if (controller.signal.aborted) throw createAbortError();
          return taskFn(controller.signal);
        })
        .then((val) => {
          entry.settled = true;
          if (inflight.get(key) === entry) inflight.delete(key);
          const list = Array.from(entry.waiters);
          entry.waiters.clear();
          const needClone = val instanceof ArrayBuffer && list.length > 1;
          for (let i = 0; i < list.length; i++) {
            list[i].cleanup();
            list[i].resolve(needClone ? val.slice(0) : val);
          }
        }, (err) => {
          entry.settled = true;
          if (inflight.get(key) === entry) inflight.delete(key);
          const list = Array.from(entry.waiters);
          entry.waiters.clear();
          for (let i = 0; i < list.length; i++) {
            list[i].cleanup();
            list[i].reject(err);
          }
        });
    }

    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, cleanup: () => {} };
      if (signal) {
        const onAbort = () => {
          if (!entry.waiters.delete(waiter)) return;
          waiter.cleanup();
          reject(createAbortError());
          if (!entry.settled && entry.waiters.size === 0) {
            if (inflight.get(key) === entry) inflight.delete(key);
            entry.controller.abort();
          }
        };
        signal.addEventListener('abort', onAbort, { once: true });
        waiter.cleanup = () => signal.removeEventListener('abort', onAbort);
      }
      entry.waiters.add(waiter);
    });
  }

  return { run, size: () => inflight.size };
}

export function createOfmTemplateResolver(opts = {}) {
  const planetUrl = opts.planetUrl || 'https://tiles.openfreemap.org/planet';
  const fallbackTemplate = opts.fallbackTemplate || 'https://tiles.openfreemap.org/planet/20250409_001001_pt/{z}/{x}/{y}.pbf';
  const cooldownMs = Number.isFinite(opts.cooldownMs) ? opts.cooldownMs : 30000;
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : 6000;
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const openCache = opts.openCache || (() => Promise.resolve(null));
  const getGlobalTemplate = opts.getGlobalTemplate || null;
  const saveLocalTemplate = opts.saveLocalTemplate || null;
  const isOnline = opts.isOnline || (() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const nowImpl = opts.nowImpl || (() => Date.now());

  let tplCache = '';
  let initPromise = null;
  let refreshPromise = null;
  let lastRefreshAt = 0;

  async function fetchFreshTemplate() {
    if (!isOnline()) return tplCache || fallbackTemplate;
    const ac = new AbortController();
    const tid = timeoutMs > 0 ? setTimeout(() => ac.abort(), timeoutMs) : 0;
    try {
      const r = await fetchImpl(planetUrl, { mode: 'cors', cache: 'no-store', signal: ac.signal });
      if (r && r.ok) {
        const txt = await r.text();
        const j = JSON.parse(txt);
        const tpl = j && Array.isArray(j.tiles) && typeof j.tiles[0] === 'string' ? j.tiles[0] : '';
        if (tpl && tpl.indexOf('{z}') >= 0) {
          tplCache = tpl;
          const cache = await openCache().catch(() => null);
          if (cache) {
            cache.put(planetUrl, new Response(txt, {
              status: 200, headers: { 'Content-Type': 'application/json' }
            })).catch(() => {});
          }
          if (saveLocalTemplate) { try { saveLocalTemplate(tpl); } catch (e) {} }
          return tpl;
        }
      }
    } catch (e) {} finally {
      clearTimeout(tid);
    }
    return tplCache || fallbackTemplate;
  }

  async function getTemplate(signal) {
    throwIfAborted(signal);
    if (tplCache) return tplCache;
    if (getGlobalTemplate) {
      try {
        const t = await getGlobalTemplate();
        throwIfAborted(signal);
        if (t && t.indexOf('{z}') >= 0) { tplCache = t; return t; }
      } catch (e) { if (isAbortError(e)) throw e; }
    }
    if (!initPromise) {
      initPromise = (async () => {
        try {
          const cache = await openCache();
          if (cache) {
            const hit = await cache.match(planetUrl);
            if (hit && hit.ok) {
              const j = await hit.json();
              if (j && Array.isArray(j.tiles) && j.tiles[0]) {
                tplCache = j.tiles[0];
                return tplCache;
              }
            }
          }
        } catch (e) {}
        return fetchFreshTemplate();
      })().finally(() => { initPromise = null; });
    }
    const res = await initPromise;
    throwIfAborted(signal);
    return res;
  }

  async function forceRefreshTemplate(signal) {
    throwIfAborted(signal);
    if (!isOnline()) return tplCache || fallbackTemplate;
    if (refreshPromise) {
      const res = await refreshPromise;
      throwIfAborted(signal);
      return res;
    }
    const now = nowImpl();
    if (lastRefreshAt > 0 && now - lastRefreshAt < cooldownMs) return tplCache || fallbackTemplate;
    lastRefreshAt = now;
    refreshPromise = fetchFreshTemplate().finally(() => { refreshPromise = null; });
    const res = await refreshPromise;
    throwIfAborted(signal);
    return res;
  }

  return { getTemplate, forceRefreshTemplate, getCached: () => tplCache };
}
