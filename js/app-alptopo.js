// Hiking mapa — Alpska Topo Style Engine (Isolated Cartography Layer)
// Base tiles render alpine relief, 20m/100m contours, forests, water, cased asphalt roads,
// dashed makadam tracks & yellow+black-dotted hiking trails.
// Unified viewport label overlay renders ALL labels & symbols at native DPR with strictly monotonic
// zoom-adaptive typography (zero fractional-zoom jumps, zero tile-edge clipping, single centered lake labels).

const gAtDemElevCache = new Map();
const gAtDemPending = new Map();
const gAtDemInfoCache = new Map();
const gAtBaseTileCache = new Map();
const gAtMeasureCache = new Map();
let gAtDemCvs = null, gAtDemCtx = null;

const gAtIsMobile = (typeof gIsMobileSafariLike !== 'undefined')
  ? gIsMobileSafariLike
  : ((typeof navigator !== 'undefined') && (/iP(hone|ad|od)|Android/i.test(navigator.userAgent || '') || (navigator.maxTouchPoints > 1 && typeof window !== 'undefined' && window.innerWidth < 1024)));
const G_AT_MAX_BASE_TILES = gAtIsMobile ? 64 : 180;
const G_AT_MAX_DEM_ELEV = gAtIsMobile ? 64 : 160;
const G_AT_MAX_DEM_INFO = gAtIsMobile ? 96 : 220;
const G_AT_RENDERED_CACHE_NAME = 'hike-alptopo-rendered-v1';
const G_AT_MAX_RENDERED_CACHE = gAtIsMobile ? 550 : 1200;
const gAtDemFetchPool = (typeof gCreateFetchPool === 'function')
  ? gCreateFetchPool(gAtIsMobile ? 6 : 8)
  : (fn => fn());

// Explicit Terrarium DEM source definition (ensures smooth overzoom on Z13-Z19 with zero seams/dark patches)
const G_AT_DEM_SOURCE = (typeof HikeMath !== 'undefined' && HikeMath.ALPTOPO_DEM_SOURCE)
  ? HikeMath.ALPTOPO_DEM_SOURCE
  : Object.freeze({
      id: 'alptopo-dem',
      url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
      encoding: 'terrarium',
      tileSize: 256,
      minzoom: 7,
      maxzoom: 12
    });
// Explicit MVT vector source definition (native up to Z14, crisp overzoom Z15-Z19)
const G_AT_VEC_SOURCE = (typeof HikeMath !== 'undefined' && HikeMath.ALPTOPO_VEC_SOURCE)
  ? HikeMath.ALPTOPO_VEC_SOURCE
  : Object.freeze({
      id: 'alptopo-vec',
      minzoom: 6,
      maxzoom: 14,
      overzoomMax: 19
    });
const G_AT_FONT_CACHE_NAME = 'hike-fonts-v1';
const G_AT_FONT_CSS_URL = 'https://fonts.googleapis.com/css2?family=Noto+Sans:wght@500;600;700&family=Noto+Serif:ital,wght@1,500;1,600&display=swap';

// Live Alpska Topo tile source diagnostics (CACHE vs NETWORK vs ERROR)
const gAtDbgState = {
  lastSource: '—',
  lastKind: '',
  lastTile: '',
  lastMs: 0,
  cacheHits: 0,
  netHits: 0,
  errors: 0,
  aborted: 0,
  renderedCacheHits: 0
};
if (typeof window !== 'undefined') window.__alpTopoDebug = gAtDbgState;

function gAtReportDebug(source, kind, z, x, y, elapsedMs) {
  const src = (source === 'CACHE' || source === 'NETWORK' || source === 'ERROR') ? source : 'CACHE';
  const ms = Math.max(0, Math.round(Number(elapsedMs) || 0));
  const tileId = z + '/' + x + '/' + y;
  gAtDbgState.lastSource = src;
  gAtDbgState.lastKind = kind || '';
  gAtDbgState.lastTile = tileId;
  gAtDbgState.lastMs = ms;
  if (src === 'CACHE') {
    gAtDbgState.cacheHits++;
    if (kind === 'RENDERED' || kind === 'RAM') gAtDbgState.renderedCacheHits++;
  } else if (src === 'NETWORK') {
    gAtDbgState.netHits++;
  } else if (src === 'ERROR') {
    gAtDbgState.errors++;
  }
  try {
    console.info('[AlpskaTopo]', src, kind ? ('(' + kind + ')') : '', tileId, ms + 'ms');
  } catch (e) {}
  if (typeof document !== 'undefined') {
    const badge = document.getElementById('gAtDbgBadge');
    const txt = document.getElementById('gAtDbgTxt');
    if (badge && txt) {
      badge.classList.add('on');
      badge.classList.remove('src-cache', 'src-net', 'src-err');
      badge.classList.add(src === 'CACHE' ? 'src-cache' : (src === 'NETWORK' ? 'src-net' : 'src-err'));
      const kTag = kind ? (' ' + kind) : '';
      txt.textContent = 'AT: ' + src + kTag + ' · Z' + z + ' (' + ms + 'ms)';
    }
  }
}

let gAtRenderedCacheProm = null;
let gAtRenderedWrites = 0;
function gAtOpenRenderedCache() {
  if (typeof window === 'undefined' || !('caches' in window)) return Promise.resolve(null);
  if (!gAtRenderedCacheProm) {
    gAtRenderedCacheProm = caches.open(G_AT_RENDERED_CACHE_NAME).catch(() => {
      gAtRenderedCacheProm = null;
      return null;
    });
  }
  return gAtRenderedCacheProm;
}

function gAtMakeRenderedKey(z, tx, ty, contourSig) {
  if (typeof HikeMath !== 'undefined' && HikeMath.makeRenderedTileCacheKey) {
    return HikeMath.makeRenderedTileCacheKey(z, tx, ty, contourSig);
  }
  return '/__alptopo_cache__/alptopo-tile/' + z + '/' + tx + '/' + ty + '/' + (contourSig || '0');
}

function gAtDrawBlobToCanvas(blob, cvs) {
  if (!blob || !cvs) return Promise.resolve(false);
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob).then(bmp => {
      try {
        cvs.width = bmp.width || 256;
        cvs.height = bmp.height || 256;
        const ctx = cvs.getContext('2d');
        if (!ctx) return false;
        ctx.clearRect(0, 0, cvs.width, cvs.height);
        ctx.drawImage(bmp, 0, 0);
        return true;
      } finally {
        if (typeof bmp.close === 'function') try { bmp.close(); } catch (e) {}
      }
    }).catch(() => false);
  }
  return new Promise(resolve => {
    const u = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        cvs.width = img.naturalWidth || 256;
        cvs.height = img.naturalHeight || 256;
        const ctx = cvs.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, cvs.width, cvs.height);
          ctx.drawImage(img, 0, 0);
          resolve(true);
        } else resolve(false);
      } catch (e) { resolve(false); }
      finally { URL.revokeObjectURL(u); }
    };
    img.onerror = () => { URL.revokeObjectURL(u); resolve(false); };
    img.src = u;
  });
}

async function gAtLookupPersistentRenderedTile(z, tx, ty, contourSig, targetCvs) {
  try {
    const cache = await gAtOpenRenderedCache();
    if (!cache) return false;
    const key = gAtMakeRenderedKey(z, tx, ty, contourSig);
    if (!key) return false;
    const hit = await cache.match(key);
    if (!hit || hit.status !== 200) return false;
    const blob = await hit.blob();
    if (!blob || blob.size < 64) {
      cache.delete(key).catch(() => {});
      return false;
    }
    return await gAtDrawBlobToCanvas(blob, targetCvs);
  } catch (e) {
    return false;
  }
}

function gAtSavePersistentRenderedTile(z, tx, ty, contourSig, srcCvs) {
  if (!srcCvs || !srcCvs.width || !srcCvs.height || typeof srcCvs.toBlob !== 'function') return;
  const key = gAtMakeRenderedKey(z, tx, ty, contourSig);
  if (!key) return;
  try {
    srcCvs.toBlob(async (blob) => {
      if (!blob || blob.size < 64) return;
      try {
        const cache = await gAtOpenRenderedCache();
        if (!cache) return;
        await cache.put(key, new Response(blob, {
          status: 200,
          headers: { 'Content-Type': 'image/png' }
        }));
        gAtRenderedWrites++;
        if (gAtRenderedWrites % 64 === 0) {
          const keys = await cache.keys();
          if (keys.length > G_AT_MAX_RENDERED_CACHE) {
            const excess = keys.length - Math.floor(G_AT_MAX_RENDERED_CACHE * 0.85);
            for (let i = 0; i < excess; i++) cache.delete(keys[i]).catch(() => {});
          }
        }
      } catch (e) {}
    }, 'image/png');
  } catch (e) {}
}

async function gAtClearPersistentRenderedCache() {
  gAtRenderedCacheProm = null;
  if (typeof window !== 'undefined' && 'caches' in window) {
    try { await caches.delete(G_AT_RENDERED_CACHE_NAME); } catch (e) {}
  }
}

function gAtReleaseCanvas(cvs) {
  if (!cvs) return;
  try { cvs.width = 0; cvs.height = 0; } catch (e) {}
}

function gAtGetContourSig(z, latRad, optScaleMeters) {
  const latDegBand = Math.round((latRad * 180 / Math.PI) / 4) * 4;
  const tileScaleM = (Number.isFinite(optScaleMeters) && optScaleMeters > 0)
    ? optScaleMeters
    : HikeMath.calcScaleBar(latDegBand, z, 90).meters;
  const cs = HikeMath.getAlpTopoContourStyle(z, tileScaleM);
  return {
    contourStyle: cs,
    contourSig: cs.enabled ? (cs.intervalM + ':' + cs.minorAlpha.toFixed(2)) : '0'
  };
}

function gAtMakeBaseTileKey(z, tx, ty, dpr, contourSig) {
  const rd = Math.round(dpr * 4) / 4;
  return z + '/' + tx + '/' + ty + '/' + rd + '/' + contourSig;
}

function gAtLookupBaseTileCanvas(z, tx, ty, optDpr, optScaleMeters) {
  const dpr = (Number.isFinite(optDpr) && optDpr > 0) ? Math.min(2, optDpr) : gAtGetTileDpr();
  const latRad = gAtTileCenterLat(z, ty);
  const { contourSig } = gAtGetContourSig(z, latRad, optScaleMeters);
  const key = gAtMakeBaseTileKey(z, tx, ty, dpr, contourSig);
  const hit = gAtBaseTileCache.get(key);
  if (hit) {
    gAtBaseTileCache.delete(key);
    gAtBaseTileCache.set(key, hit);
    return hit;
  }
  return null;
}

// Instant 0ms scaled preview from already-rendered Alpska Topo child tiles (zoom-out!) or ancestor tiles (zoom-in!).
// Eliminates gray strips AND prevents plain-vector flash while native tiles finish computing.
function gAtBlitCachedPreview(cvs, z, tx, ty, dpr) {
  if (!gAtBaseTileCache.size) return false;
  const S = Math.round(256 * dpr);
  let ctx = null;
  let painted = false;

  // 1) Zoom-out preview: stitch any cached children at z + 1 into the 4 quadrants
  if (z < 18) {
    const cz = z + 1;
    const bx = tx << 1;
    const by = ty << 1;
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const child = gAtLookupBaseTileCanvas(cz, bx + dx, by + dy, dpr, null);
        if (child && child.width && child.height) {
          if (!ctx) {
            cvs.width = S;
            cvs.height = S;
            ctx = cvs.getContext('2d');
            if (!ctx) return false;
            ctx.fillStyle = '#f3efdc';
            ctx.fillRect(0, 0, S, S);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'medium';
          }
          ctx.drawImage(child, 0, 0, child.width, child.height, dx * (S / 2), dy * (S / 2), S / 2, S / 2);
          painted = true;
        }
      }
    }
    if (painted) return true;
  }

  // 2) Zoom-in preview: crop & scale from cached ancestor at z - 1 or z - 2
  for (let dz = 1; dz <= 2; dz++) {
    const az = z - dz;
    if (az < 6) break;
    const ax = tx >> dz;
    const ay = ty >> dz;
    const anc = gAtLookupBaseTileCanvas(az, ax, ay, dpr, null);
    if (anc && anc.width && anc.height) {
      const div = 1 << dz;
      const sx = (tx - (ax << dz)) * (anc.width / div);
      const sy = (ty - (ay << dz)) * (anc.height / div);
      const sw = anc.width / div;
      const sh = anc.height / div;
      cvs.width = S;
      cvs.height = S;
      ctx = cvs.getContext('2d');
      if (!ctx) return false;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'medium';
      ctx.drawImage(anc, sx, sy, sw, sh, 0, 0, S, S);
      return true;
    }
  }
  return false;
}

function gAtGetTileDpr() {
  const raw = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
  // On iOS Safari/mobile, cap tile canvas backing store to 1.5x (~44% less GPU IOSurface RAM than 2x)
  // while keeping crisp vector/relief detail (all typography renders at full native 2x on the overlay canvas).
  if (gAtIsMobile) return Math.min(1.5, raw);
  const wide = (typeof window !== 'undefined' && window.innerWidth >= 900);
  return Math.min(2, wide ? Math.max(1.5, raw) : raw);
}

const gAtTileWorkQueue = [];
let gAtTileWorkRunning = false;
function gAtPurgeDeadTileWork() {
  let dropped = 0;
  for (let i = gAtTileWorkQueue.length - 1; i >= 0; i--) {
    const job = gAtTileWorkQueue[i];
    if (job.isValid && !job.isValid()) {
      gAtTileWorkQueue.splice(i, 1);
      job.resolve(null);
      dropped++;
    }
  }
  return dropped;
}
function gAtEnqueueTileWork(fn, isValid, priority = 100) {
  if (isValid && !isValid()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const prio = Number.isFinite(priority) ? priority : 100;
    // Insert sorted by ascending priority (lowest = center of screen paints FIRST)
    let ins = gAtTileWorkQueue.length;
    while (ins > 0 && gAtTileWorkQueue[ins - 1].prio > prio) ins--;
    gAtTileWorkQueue.splice(ins, 0, { fn, isValid, resolve, prio });
    if (!gAtTileWorkRunning) {
      gAtTileWorkRunning = true;
      const pump = () => {
        const t0 = performance.now();
        while (gAtTileWorkQueue.length) {
          const job = gAtTileWorkQueue.shift();
          if (job.isValid && !job.isValid()) {
            job.resolve(null);
            continue;
          }
          try { job.resolve(job.fn()); } catch (e) { job.resolve(null); }
          if (performance.now() - t0 >= 12) break;
        }
        if (gAtTileWorkQueue.length) {
          setTimeout(pump, 4);
        } else {
          gAtTileWorkRunning = false;
        }
      };
      setTimeout(pump, 0);
    }
  });
}

function gAtStoreBaseTileCanvas(z, tx, ty, optDpr, optScaleMeters, cvs, persist = false) {
  if (!cvs || !cvs.width || !cvs.height) return;
  const dpr = (Number.isFinite(optDpr) && optDpr > 0) ? Math.min(2, optDpr) : gAtGetTileDpr();
  const latRad = gAtTileCenterLat(z, ty);
  const { contourSig } = gAtGetContourSig(z, latRad, optScaleMeters);
  const key = gAtMakeBaseTileKey(z, tx, ty, dpr, contourSig);
  if (gAtBaseTileCache.has(key)) {
    const prev = gAtBaseTileCache.get(key);
    gAtBaseTileCache.delete(key);
    if (prev && prev !== cvs) gAtReleaseCanvas(prev);
  } else if (gAtBaseTileCache.size >= G_AT_MAX_BASE_TILES) {
    const oldestKey = gAtBaseTileCache.keys().next().value;
    const oldestCvs = gAtBaseTileCache.get(oldestKey);
    gAtBaseTileCache.delete(oldestKey);
    if (oldestCvs && oldestCvs !== cvs) gAtReleaseCanvas(oldestCvs);
  }
  // Store an independent snapshot canvas so Leaflet unloading/zeroing live DOM tiles never corrupts cache
  const snap = document.createElement('canvas');
  snap.width = cvs.width;
  snap.height = cvs.height;
  const sCtx = snap.getContext('2d');
  if (sCtx) {
    sCtx.drawImage(cvs, 0, 0);
    gAtBaseTileCache.set(key, snap);
    if (persist) gAtSavePersistentRenderedTile(z, tx, ty, contourSig, snap);
  }
}

function gAtMeasureCached(ctx, font, txt, maxChars) {
  const key = font + '|' + maxChars + '|' + txt;
  const hit = gAtMeasureCache.get(key);
  if (hit) return hit;
  const lines = maxChars > 0 ? gAtWrapLines(txt, maxChars) : [txt];
  ctx.font = font;
  let maxW = 0;
  for (let i = 0; i < lines.length; i++) {
    const w = ctx.measureText(lines[i]).width;
    if (w > maxW) maxW = w;
  }
  const res = { lines, maxW };
  if (gAtMeasureCache.size >= 1400) gAtMeasureCache.delete(gAtMeasureCache.keys().next().value);
  gAtMeasureCache.set(key, res);
  return res;
}

const G_AT_FONT = '"Noto Sans", "Segoe UI", "Roboto", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
const G_AT_WATER_FONT = '"Noto Serif", Georgia, "Times New Roman", serif';
const gAtFontReady = (typeof document !== 'undefined' && document.fonts && document.fonts.ready)
  ? Promise.race([
      document.fonts.ready.then(() => { gAtMeasureCache.clear(); }),
      new Promise(r => setTimeout(r, 700))
    ])
  : Promise.resolve();

function gAtDecodeTerrariumBlob(blob) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        if (!gAtDemCvs) {
          gAtDemCvs = document.createElement('canvas');
          gAtDemCvs.width = 256;
          gAtDemCvs.height = 256;
          // Force sRGB so Wide-Gamut Display-P3 iOS screens never shift raw Terrarium RGB elevation bytes
          gAtDemCtx = gAtDemCvs.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })
            || gAtDemCvs.getContext('2d', { willReadFrequently: true });
        }
        if (!gAtDemCtx) { resolve(null); return; }
        gAtDemCtx.clearRect(0, 0, 256, 256);
        gAtDemCtx.drawImage(img, 0, 0, 256, 256);
        const px = gAtDemCtx.getImageData(0, 0, 256, 256).data;
        const elev = new Float32Array(256 * 256);
        for (let i = 0, p = 0; i < elev.length; i++, p += 4) {
          elev[i] = (px[p] * 256 + px[p + 1] + px[p + 2] * 0.00390625) - 32768;
        }
        resolve(elev);
      } catch (e) { resolve(null); }
      finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

async function gAtFetchDemTile(z, tx, ty, cacheOnly = false, opts = null) {
  const o = opts || {};
  const isAlive = typeof o.isAlive === 'function' ? o.isAlive : null;
  const extSignal = o.signal || null;
  const onSource = typeof o.onSource === 'function' ? o.onSource : null;
  const priority = Number.isFinite(Number(o.priority)) ? Number(o.priority) : 100;
  const callerDead = () => (extSignal && extSignal.aborted) || (isAlive && !isAlive());

  const key = z + '/' + tx + '/' + ty;
  if (gAtDemElevCache.has(key)) {
    const hit = gAtDemElevCache.get(key);
    gAtDemElevCache.delete(key);
    gAtDemElevCache.set(key, hit);
    if (onSource) onSource('CACHE');
    return hit;
  }
  if (callerDead()) return null;

  if (!cacheOnly && gAtDemPending.has(key)) {
    const entry = gAtDemPending.get(key);
    entry.waiters++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      entry.waiters = Math.max(0, entry.waiters - 1);
      if (entry.waiters === 0 && entry.ctrl) {
        try { entry.ctrl.abort(); } catch (e) {}
      }
    };
    if (extSignal) {
      if (extSignal.aborted) { release(); return null; }
      extSignal.addEventListener('abort', release, { once: true });
    }
    try {
      const res = await entry.promise;
      if (onSource && !callerDead()) onSource(res ? (res.__src || 'NETWORK') : 'ERROR');
      return res;
    } finally {
      if (extSignal) extSignal.removeEventListener('abort', release);
      release();
    }
  }

  const sharedCtrl = (!cacheOnly && typeof AbortController !== 'undefined') ? new AbortController() : null;
  const entry = { waiters: 1, ctrl: sharedCtrl, promise: null };
  let released = false;
  const releaseOwn = () => {
    if (released) return;
    released = true;
    entry.waiters = Math.max(0, entry.waiters - 1);
    if (entry.waiters === 0 && sharedCtrl) {
      try { sharedCtrl.abort(); } catch (e) {}
    }
  };
  if (extSignal && sharedCtrl) {
    extSignal.addEventListener('abort', releaseOwn, { once: true });
  }
  const jobAlive = () => entry.waiters > 0 && !(sharedCtrl && sharedCtrl.signal.aborted);

  const task = (async () => {
    if (typeof gDemTileCache !== 'undefined' && gDemTileCache.has(key)) {
      const px = gDemTileCache.get(key);
      if (px && px.length >= 256 * 256 * 4) {
        const elev = new Float32Array(256 * 256);
        for (let i = 0, p = 0; i < elev.length; i++, p += 4) {
          elev[i] = (px[p] * 256 + px[p + 1] + px[p + 2] * 0.00390625) - 32768;
        }
        try { Object.defineProperty(elev, '__src', { value: 'CACHE', enumerable: false, configurable: true }); } catch (e) {}
        if (gAtDemElevCache.size >= G_AT_MAX_DEM_ELEV) gAtDemElevCache.delete(gAtDemElevCache.keys().next().value);
        gAtDemElevCache.set(key, elev);
        return elev;
      }
    }

    const demCacheName = typeof G_DEM_CACHE_NAME !== 'undefined' ? G_DEM_CACHE_NAME : 'hike-dem-v1';
    const url = G_AT_DEM_SOURCE.url.replace('{z}', z).replace('{x}', tx).replace('{y}', ty);
    const canonKey = (typeof HikeMath !== 'undefined' && HikeMath.makeCanonicalTileCacheKey)
      ? HikeMath.makeCanonicalTileCacheKey(G_AT_DEM_SOURCE.id || 'alptopo-dem', z, tx, ty)
      : ('/__alptopo_cache__/alptopo-dem/' + z + '/' + tx + '/' + ty);
    let blob = null, cache = null, matchedKey = '', loadedFrom = '';
    try {
      if ('caches' in window) {
        cache = await caches.open(demCacheName);
        let hit = canonKey ? await cache.match(canonKey) : null;
        if (hit && hit.status === 200) {
          matchedKey = canonKey;
        } else {
          hit = await cache.match(url);
          if (hit && hit.status === 200) matchedKey = url;
          else hit = null;
        }
        if (hit) {
          const ab = await hit.arrayBuffer();
          const validCached = (typeof HikeMath !== 'undefined' && HikeMath.isValidCachedTilePayload)
            ? HikeMath.isValidCachedTilePayload('alptopo-dem', hit.status, ab)
            : (ab && ab.byteLength >= 64);
          if (validCached) {
            blob = new Blob([ab], { type: 'image/png' });
            loadedFrom = 'CACHE';
          } else if (matchedKey) {
            cache.delete(matchedKey).catch(() => {});
            matchedKey = '';
          }
        }
      }
    } catch (e) {}

    let elev = null;
    if (blob) {
      elev = await gAtDecodeTerrariumBlob(blob);
      if (!elev && cache && matchedKey) {
        cache.delete(matchedKey).catch(() => {});
        blob = null;
        loadedFrom = '';
      }
    }

    if (!elev && !cacheOnly && navigator.onLine !== false && jobAlive()) {
      const delays = [0, 250, 750];
      for (let attempt = 0; attempt < delays.length && !blob && jobAlive(); attempt++) {
        if (attempt > 0) {
          await new Promise(r => setTimeout(r, delays[attempt]));
          if (!jobAlive()) break;
        }
        try {
          blob = await gAtDemFetchPool(async () => {
            if (!jobAlive()) return null;
            const ctrl = new AbortController();
            const onSharedAbort = () => { try { ctrl.abort(); } catch (e) {} };
            if (sharedCtrl) {
              if (sharedCtrl.signal.aborted) return null;
              sharedCtrl.signal.addEventListener('abort', onSharedAbort, { once: true });
            }
            const tid = setTimeout(() => ctrl.abort(), 6000);
            try {
              const res = await fetch(url, { mode: 'cors', cache: 'default', signal: ctrl.signal });
              if (res && res.ok && res.status === 200) {
                const ab = await res.arrayBuffer();
                const isValid = (typeof HikeMath !== 'undefined' && HikeMath.isValidCachedTilePayload)
                  ? HikeMath.isValidCachedTilePayload('alptopo-dem', res.status, ab)
                  : (ab && ab.byteLength >= 64);
                if (isValid) {
                  if (cache && canonKey) {
                    cache.put(canonKey, new Response(ab.slice(0), {
                      status: 200,
                      headers: { 'Content-Type': 'image/png' }
                    })).catch(() => {});
                  }
                  loadedFrom = 'NETWORK';
                  return new Blob([ab], { type: 'image/png' });
                }
                return null;
              }
              if (res && (res.status === 429 || res.status === 503) && jobAlive()) {
                const ra = parseInt(res.headers.get('Retry-After') || '0', 10);
                if (ra > 0 && ra <= 3) await new Promise(r => setTimeout(r, ra * 1000));
              }
              return null;
            } finally {
              clearTimeout(tid);
              if (sharedCtrl) sharedCtrl.signal.removeEventListener('abort', onSharedAbort);
            }
          }, { isAlive: jobAlive, priority });
        } catch (e) {}
      }
      if (blob && jobAlive()) elev = await gAtDecodeTerrariumBlob(blob);
    }
    if (!elev) return null;
    try { Object.defineProperty(elev, '__src', { value: loadedFrom || 'CACHE', enumerable: false, configurable: true }); } catch (e) {}
    if (gAtDemElevCache.size >= G_AT_MAX_DEM_ELEV) gAtDemElevCache.delete(gAtDemElevCache.keys().next().value);
    gAtDemElevCache.set(key, elev);
    return elev;
  })();

  entry.promise = task;
  if (!cacheOnly) gAtDemPending.set(key, entry);
  try {
    const res = await task;
    if (onSource && !callerDead()) onSource(res ? (res.__src || 'CACHE') : 'ERROR');
    return res;
  } finally {
    if (extSignal && sharedCtrl) extSignal.removeEventListener('abort', releaseOwn);
    releaseOwn();
    if (!cacheOnly && gAtDemPending.get(key) === entry) gAtDemPending.delete(key);
  }
}

async function gAtBuildTileDemInfo(z, tx, ty, optScaleMeters, isAlive, priority, signal, onSource) {
  if (z < G_AT_DEM_SOURCE.minzoom) return null;
  const latRad = gAtTileCenterLat(z, ty);
  const { contourStyle, contourSig } = gAtGetContourSig(z, latRad, optScaleMeters);
  const cacheKey = z + '/' + tx + '/' + ty + '/' + contourSig;
  if (gAtDemInfoCache.has(cacheKey)) {
    const hit = gAtDemInfoCache.get(cacheKey);
    gAtDemInfoCache.delete(cacheKey);
    gAtDemInfoCache.set(cacheKey, hit);
    if (onSource) onSource('CACHE');
    return hit;
  }

  const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
  const targetDZ = Math.min(z, G_AT_DEM_SOURCE.maxzoom);
  let dZ = targetDZ;
  let dX = tx >> (z - dZ);
  let dY = ty >> (z - dZ);
  let elev256 = await gAtFetchDemTile(dZ, dX, dY, isOffline, { isAlive, signal, priority, onSource });
  if (isAlive && !isAlive()) return null;
  if (!elev256 && dZ > G_AT_DEM_SOURCE.minzoom) {
    // Only use already-cached offline ancestor tiles as fallback (never mix random online zoom levels!)
    for (let az = dZ - 1; az >= G_AT_DEM_SOURCE.minzoom && !elev256; az--) {
      const ax = tx >> (z - az);
      const ay = ty >> (z - az);
      const hit = await gAtFetchDemTile(az, ax, ay, true, { isAlive, signal, priority, onSource });
      if (isAlive && !isAlive()) return null;
      if (hit) { elev256 = hit; dZ = az; dX = ax; dY = ay; }
    }
  }
  if (!elev256 || (isAlive && !isAlive())) return null;
  const isNativeDemZ = (dZ === targetDZ);
  const nbCacheOnly = isOffline || !isNativeDemZ;

  const dz = z - dZ;
  const demScale = Math.pow(2, dz);
  const subX = tx - (dX << dz);
  const subY = ty - (dY << dz);
  const tileSpanInDemPx = 256 / demScale;
  const baseDemX = subX * tileSpanInDemPx;
  const baseDemY = subY * tileSpanInDemPx;

  // Fast, sharp relief grid: 80x80 for deep zoom (dz >= 3) and 96x96 for z <= 14 (drawn with high-quality smoothing)
  const R = dz >= 3 ? 80 : 96;
  const step = tileSpanInDemPx / R;
  const isDownsample = (dz === 0);
  // Downsampling (z <= 12) uses 4-tap bilinear (needs only 1.5*step + 1 border), upsampling uses C2 B-spline
  const padDem = isDownsample
    ? Math.max(2, Math.ceil(1.5 * step) + 1)
    : Math.max(3, Math.ceil(2.5 * step) + 2);
  const iMinX = Math.floor(baseDemX) - padDem;
  const iMinY = Math.floor(baseDemY) - padDem;
  const iMaxX = Math.ceil(baseDemX + tileSpanInDemPx) + padDem;
  const iMaxY = Math.ceil(baseDemY + tileSpanInDemPx) + padDem;

  const needW = iMinX < 0;
  const needE = iMaxX > 255;
  const needN = iMinY < 0;
  const needS = iMaxY > 255;
  const nMax = 1 << dZ;
  const wrapX = (x) => ((x % nMax) + nMax) % nMax;
  const clampY = (y) => y < 0 ? 0 : (y >= nMax ? nMax - 1 : y);

  const nbGrid = [null, null, null, null, elev256, null, null, null, null];
  const nbCoords = [];
  const addNb = (ox, oy) => {
    const idx = (oy + 1) * 3 + (ox + 1);
    const nx = wrapX(dX + ox);
    const ny = clampY(dY + oy);
    if (ny === dY && nx === dX) { nbGrid[idx] = elev256; return; }
    nbCoords.push({ idx, nx, ny });
  };
  if (needW) addNb(-1, 0);
  if (needE) addNb(1, 0);
  if (needN) addNb(0, -1);
  if (needS) addNb(0, 1);
  if (needW && needN) addNb(-1, -1);
  if (needE && needN) addNb(1, -1);
  if (needW && needS) addNb(-1, 1);
  if (needE && needS) addNb(1, 1);

  // Step 1: Instant 0ms cache-only pass for all needed neighbor DEM tiles!
  if (nbCoords.length) {
    await Promise.all(nbCoords.map(nb =>
      gAtFetchDemTile(dZ, nb.nx, nb.ny, true, { isAlive, signal }).then(arr => { nbGrid[nb.idx] = arr; })
    ));
    if (isAlive && !isAlive()) return null;
  }

  // Step 2: NEVER block 3.5 seconds waiting on missing network neighbors!
  // On zoom-out (isDownsample, z <= 12) wait at most 140ms; on close-up (z >= 13) wait at most 280ms.
  // Linear edge extrapolation keeps seams invisible immediately while eliminating the 5-second delay!
  let nbComplete = isNativeDemZ;
  const missingNbs = nbCoords.filter(nb => !nbGrid[nb.idx]);
  if (missingNbs.length) {
    if (!nbCacheOnly) {
      let timedOut = false;
      const nbWaitMs = isDownsample ? 140 : 280;
      const netNbTasks = missingNbs.map(nb =>
        gAtFetchDemTile(dZ, nb.nx, nb.ny, false, { isAlive, signal, priority: (priority || 100) + 12 })
          .then(arr => { if (arr) nbGrid[nb.idx] = arr; })
      );
      await Promise.race([
        Promise.all(netNbTasks),
        new Promise(r => setTimeout(() => { timedOut = true; r(); }, nbWaitMs))
      ]);
      if (isAlive && !isAlive()) return null;
      if (timedOut || nbCoords.some(nb => !nbGrid[nb.idx])) nbComplete = false;
    } else {
      nbComplete = false;
    }
  }

  const computeInfo = () => {
    if (gAtDemInfoCache.has(cacheKey)) return gAtDemInfoCache.get(cacheKey);
    const pw = iMaxX - iMinX + 1;
    const ph = iMaxY - iMinY + 1;
    const patch = new Float32Array(pw * ph);

    for (let py = 0; py < ph; py++) {
      const gy = iMinY + py;
      const oy = gy < 0 ? -1 : (gy > 255 ? 1 : 0);
      const ly = gy - oy * 256;
      const dstRow = py * pw;
      for (let px = 0; px < pw; px++) {
        const gx = iMinX + px;
        const ox = gx < 0 ? -1 : (gx > 255 ? 1 : 0);
        const lx = gx - ox * 256;
        const src = nbGrid[(oy + 1) * 3 + (ox + 1)];
        if (src) {
          patch[dstRow + px] = src[ly * 256 + lx];
        } else {
          // Graceful linear extrapolation fallback ONLY if an offline/timed-out neighbor is missing
          const cx = gx < 0 ? 0 : (gx > 255 ? 255 : gx);
          const cy = gy < 0 ? 0 : (gy > 255 ? 255 : gy);
          const base = elev256[cy * 256 + cx];
          let dEx = 0, dEy = 0;
          if (gx < 0) dEx = (elev256[cy * 256] - elev256[cy * 256 + 1]) * (-gx);
          else if (gx > 255) dEx = (elev256[cy * 256 + 255] - elev256[cy * 256 + 254]) * (gx - 255);
          if (gy < 0) dEy = (elev256[cx] - elev256[256 + cx]) * (-gy);
          else if (gy > 255) dEy = (elev256[255 * 256 + cx] - elev256[254 * 256 + cx]) * (gy - 255);
          patch[dstRow + px] = base + dEx + dEy;
        }
      }
    }

    // Fast 4-tap bilinear when downsampling (dz === 0, z <= 12 -> ~6x faster, 100% seamless);
    // C2-continuous Uniform Cubic B-Spline when upsampling (dz >= 1, z >= 13 -> zero pixel blocks!)
    const maxPx = pw - 1, maxPy = ph - 1;
    const sampleBilinearPatch = (fx, fy) => {
      const rx = fx - iMinX, ry = fy - iMinY;
      const cx = rx < 0 ? 0 : (rx > maxPx ? maxPx : rx);
      const cy = ry < 0 ? 0 : (ry > maxPy ? maxPy : ry);
      const x0 = cx | 0, y0 = cy | 0;
      const x1 = x0 < maxPx ? x0 + 1 : maxPx;
      const y1 = y0 < maxPy ? y0 + 1 : maxPy;
      const tx = cx - x0, ty = cy - y0;
      const r0 = y0 * pw, r1 = y1 * pw;
      const top = patch[r0 + x0] + (patch[r0 + x1] - patch[r0 + x0]) * tx;
      const bot = patch[r1 + x0] + (patch[r1 + x1] - patch[r1 + x0]) * tx;
      return top + (bot - top) * ty;
    };
    const useBSpline = !isDownsample && typeof HikeMath !== 'undefined' && typeof HikeMath.sampleDemBSpline === 'function';
    const sampleFn = isDownsample
      ? sampleBilinearPatch
      : ((fx, fy) => useBSpline
          ? HikeMath.sampleDemBSpline(patch, pw, ph, fx - iMinX, fy - iMinY)
          : gAtSamplePatchBicubic(patch, pw, ph, fx - iMinX, fy - iMinY));

    // Compute (R + 2) x (R + 2) RGBA relief with a true 1-pixel neighbor bleed on all 4 sides
    // (sampled from an (R + 4) x (R + 4) elevation grid so Horn 3x3 gradients never clamp at edges!)
    const rbW = R + 2;
    const eW = R + 4;
    const elevGrid = new Float32Array(eW * eW);
    for (let gy = 0; gy < eW; gy++) {
      const fy = baseDemY + (gy - 1.5) * step;
      const row = gy * eW;
      for (let gx = 0; gx < eW; gx++) {
        const fx = baseDemX + (gx - 1.5) * step;
        elevGrid[row + gx] = sampleFn(fx, fy);
      }
    }

    const metersPerTile = (156543.03392 * Math.cos(latRad) / Math.pow(2, z)) * 256;
    const metersPerPx = metersPerTile / R;
    const rgba = HikeMath.computeAlpTopoReliefRgba(elevGrid, rbW, rbW, metersPerPx);

    let contours = null;
    const C = dz >= 4 ? 33 : (dz >= 3 ? 41 : 57);
    if (contourStyle.enabled) {
      const cGrid = new Float32Array(C * C);
      const cStep = tileSpanInDemPx / (C - 1);
      for (let cy = 0; cy < C; cy++) {
        const fy = baseDemY + cy * cStep;
        const row = cy * C;
        for (let cx = 0; cx < C; cx++) {
          const fx = baseDemX + cx * cStep;
          cGrid[row + cx] = sampleFn(fx, fy);
        }
      }
      contours = HikeMath.extractDemContours(cGrid, C, C, contourStyle.intervalM, contourStyle.majorIntervalM);
    }

    const info = { rgba, res: R, bleed: 1, contours, contourStyle, contourSig, cCols: C, complete: nbComplete };
    if (nbComplete) {
      if (gAtDemInfoCache.size >= G_AT_MAX_DEM_INFO) gAtDemInfoCache.delete(gAtDemInfoCache.keys().next().value);
      gAtDemInfoCache.set(cacheKey, info);
    }
    return info;
  };

  // Cooperative center-prioritized frame-sliced execution when called from 2D tile loader
  if (isAlive) return gAtEnqueueTileWork(computeInfo, isAlive, priority);
  return computeInfo();
}

function gAtSamplePatchBicubic(patch, w, h, fx, fy) {
  const maxX = w - 1, maxY = h - 1;
  const cx = fx < 0 ? 0 : (fx > maxX ? maxX : fx);
  const cy = fy < 0 ? 0 : (fy > maxY ? maxY : fy);
  const ix = cx >= maxX ? Math.max(0, maxX - 1) : (cx | 0);
  const iy = cy >= maxY ? Math.max(0, maxY - 1) : (cy | 0);
  const tx = cx - ix;
  const ty = cy - iy;

  const xm1 = ix > 0 ? ix - 1 : 0;
  const x0 = ix;
  const x1 = ix + 1 <= maxX ? ix + 1 : maxX;
  const x2 = ix + 2 <= maxX ? ix + 2 : maxX;

  const ym1 = (iy > 0 ? iy - 1 : 0) * w;
  const y0 = iy * w;
  const y1 = (iy + 1 <= maxY ? iy + 1 : maxY) * w;
  const y2 = (iy + 2 <= maxY ? iy + 2 : maxY) * w;

  const tx2 = tx * tx, tx3 = tx2 * tx;
  const w0x = -0.5 * tx + tx2 - 0.5 * tx3;
  const w1x = 1.0 - 2.5 * tx2 + 1.5 * tx3;
  const w2x = 0.5 * tx + 2.0 * tx2 - 1.5 * tx3;
  const w3x = -0.5 * tx2 + 0.5 * tx3;

  const c0 = w0x * patch[ym1 + xm1] + w1x * patch[ym1 + x0] + w2x * patch[ym1 + x1] + w3x * patch[ym1 + x2];
  const c1 = w0x * patch[y0  + xm1] + w1x * patch[y0  + x0] + w2x * patch[y0  + x1] + w3x * patch[y0  + x2];
  const c2 = w0x * patch[y1  + xm1] + w1x * patch[y1  + x0] + w2x * patch[y1  + x1] + w3x * patch[y1  + x2];
  const c3 = w0x * patch[y2  + xm1] + w1x * patch[y2  + x0] + w2x * patch[y2  + x1] + w3x * patch[y2  + x2];

  const ty2 = ty * ty, ty3 = ty2 * ty;
  return (-0.5 * ty + ty2 - 0.5 * ty3) * c0 +
         (1.0 - 2.5 * ty2 + 1.5 * ty3) * c1 +
         (0.5 * ty + 2.0 * ty2 - 1.5 * ty3) * c2 +
         (-0.5 * ty2 + 0.5 * ty3) * c3;
}

function gAtSampleBilinear(elev256, fx, fy) {
  if (fx < 0 || fx > 255 || fy < 0 || fy > 255) {
    const cx = fx < 0 ? 0 : (fx > 255 ? 255 : fx);
    const cy = fy < 0 ? 0 : (fy > 255 ? 255 : fy);
    const e0 = gAtSampleBilinear(elev256, cx, cy);
    let dx = 0, dy = 0;
    if (fx < 0) dx = (e0 - gAtSampleBilinear(elev256, 1, cy)) * (-fx);
    else if (fx > 255) dx = (e0 - gAtSampleBilinear(elev256, 254, cy)) * (fx - 255);
    if (fy < 0) dy = (e0 - gAtSampleBilinear(elev256, cx, 1)) * (-fy);
    else if (fy > 255) dy = (e0 - gAtSampleBilinear(elev256, cx, 254)) * (fy - 255);
    return e0 + dx + dy;
  }
  const x0 = fx | 0, y0 = fy | 0;
  const x1 = x0 < 255 ? x0 + 1 : 255;
  const y1 = y0 < 255 ? y0 + 1 : 255;
  const tx = fx - x0, ty = fy - y0;
  const r0 = y0 * 256, r1 = y1 * 256;
  const top = elev256[r0 + x0] + (elev256[r0 + x1] - elev256[r0 + x0]) * tx;
  const bot = elev256[r1 + x0] + (elev256[r1 + x1] - elev256[r1 + x0]) * tx;
  return top + (bot - top) * ty;
}

function gAtSmoothGrid(src, w, h, weight) {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const k = Math.max(0, Math.min(1, weight));
  const inv = 1 - k;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      const avg = 0.25 * src[row + xm] + 0.5 * src[row + x] + 0.25 * src[row + xp];
      tmp[row + x] = src[row + x] * inv + avg * k;
    }
  }
  for (let y = 0; y < h; y++) {
    const rm = (y > 0 ? y - 1 : 0) * w;
    const rc = y * w;
    const rp = (y < h - 1 ? y + 1 : h - 1) * w;
    for (let x = 0; x < w; x++) {
      const avg = 0.25 * tmp[rm + x] + 0.5 * tmp[rc + x] + 0.25 * tmp[rp + x];
      dst[rc + x] = tmp[rc + x] * inv + avg * k;
    }
  }
  return dst;
}

function gAtTileCenterLat(z, y) {
  const n = Math.PI - (2 * Math.PI * (y + 0.5)) / Math.pow(2, z);
  return Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

// Convert tile-local normalized coordinate (tx + u, ty + v) at zoom tz to WGS84 [lat, lon]
function gAtTileFracToLatLng(tz, fx, fy) {
  const n = Math.pow(2, tz);
  const lon = (fx / n) * 360 - 180;
  const merc = Math.PI * (1 - (2 * fy) / n);
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(merc) - Math.exp(-merc)));
  return [lat, lon];
}

function gAtDrawPoiIcon(ctx, kind, x, y, sz) {
  ctx.save();
  ctx.translate(x, y);
  const s = sz / 64;
  ctx.scale(s, s);
  ctx.translate(-32, -32);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (kind === 'planinarski_dom') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(6, 32); ctx.lineTo(32, 8); ctx.lineTo(58, 32);
    ctx.lineTo(51, 32); ctx.lineTo(51, 56); ctx.lineTo(13, 56); ctx.lineTo(13, 32);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(26, 39, 12, 17);
  } else if (kind === 'planinarska_koliba') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(7, 56); ctx.lineTo(32, 10); ctx.lineTo(57, 56); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(26, 40, 12, 16);
  } else if (kind === 'kamp') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(4, 56); ctx.lineTo(32, 10); ctx.lineTo(60, 56); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.moveTo(32, 30); ctx.lineTo(22, 56); ctx.lineTo(42, 56); ctx.closePath();
    ctx.fill();
  } else if (kind === 'vidikovac') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(3, 32);
    ctx.quadraticCurveTo(32, 6, 61, 32);
    ctx.quadraticCurveTo(32, 58, 3, 32);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(32, 32, 9.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'izvor') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(32, 5);
    ctx.bezierCurveTo(32, 5, 13, 28, 13, 41);
    ctx.arc(32, 41, 19, Math.PI, 0, true);
    ctx.bezierCurveTo(51, 28, 32, 5, 32, 5);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#8ad2ff';
    ctx.strokeStyle = '#08416b';
    ctx.lineWidth = 4.6;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(25, 39, 4.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'putokaz') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10.5;
    ctx.strokeRect(28, 5, 8, 55);
    ctx.beginPath();
    ctx.moveTo(36, 11); ctx.lineTo(54, 11); ctx.lineTo(62, 19.5); ctx.lineTo(54, 28); ctx.lineTo(36, 28); ctx.closePath();
    ctx.moveTo(28, 32); ctx.lineTo(10, 32); ctx.lineTo(2, 40.5); ctx.lineTo(10, 49); ctx.lineTo(28, 49); ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#6d4c41';
    ctx.strokeStyle = '#221510';
    ctx.lineWidth = 3.4;
    ctx.fillRect(28, 5, 8, 55);
    ctx.strokeRect(28, 5, 8, 55);

    ctx.fillStyle = '#ffd400';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(36, 11); ctx.lineTo(54, 11); ctx.lineTo(62, 19.5); ctx.lineTo(54, 28); ctx.lineTo(36, 28); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(28, 32); ctx.lineTo(10, 32); ctx.lineTo(2, 40.5); ctx.lineTo(10, 49); ctx.lineTo(28, 49); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (kind === 'vodopad') {
    ctx.fillStyle = '#2b84cc';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 === 0) ? 26 : 11;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const px = 32 + Math.cos(a) * r;
      const py = 32 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke(); ctx.fill();
  } else if (kind === 'parking') {
    ctx.fillStyle = '#1e5aa8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.roundRect(8, 8, 48, 48, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 36px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('P', 32, 34);
  } else if (kind === 'bolnica') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#c4161c';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(32, 32, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c4161c';
    ctx.fillRect(26, 15, 12, 34);
    ctx.fillRect(15, 26, 34, 12);
  } else if (kind === 'zicara') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(6, 16); ctx.lineTo(58, 10); ctx.stroke();
    ctx.strokeRect(16, 26, 32, 26);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(6, 16); ctx.lineTo(58, 10); ctx.moveTo(32, 13); ctx.lineTo(32, 26); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(16, 26, 32, 26);
    ctx.strokeRect(16, 26, 32, 26);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(21, 31, 9, 10);
    ctx.fillRect(34, 31, 9, 10);
  } else {
    const col = kind === 'znamenitost' ? '#6b4423'
      : (kind === 'smjestaj' ? '#1e5aa8'
      : (kind === 'restoran' ? '#b45309'
      : (kind === 'market' ? '#0f766e' : '#3a3228')));
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = col;
    ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.arc(32, 32, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(32, 32, 7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function gAtWrapLines(txt, maxChars) {
  const words = String(txt || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    if ((cur + ' ' + words[i]).length <= maxChars) cur += ' ' + words[i];
    else { lines.push(cur); cur = words[i]; }
  }
  lines.push(cur);
  return lines.slice(0, 3);
}

// Draws ONLY base cartographic geometry onto the 256x256 tile canvas (all text & point symbols
// render in the unified viewport label overlay for zero rubber-banding and zero tile-edge clipping).
function gAtDrawBaseTileCanvas(cvs, layers, demInfo, scale, offX, offY, dispZ, optDpr) {
  const dpr = (Number.isFinite(optDpr) && optDpr > 0) ? Math.min(2, optDpr) : Math.min(2, window.devicePixelRatio || 1);
  const S = 256;
  cvs.width = Math.round(S * dpr);
  cvs.height = Math.round(S * dpr);
  const ctx = cvs.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1) Base warm alpine parchment or shaded DEM relief.
  // Use a dedicated immutable offscreen canvas per draw (never reuse a shared mutable canvas!):
  // on iOS Safari Metal GPU, mutating a shared canvas via putImageData while earlier drawImage
  // commands are still queued causes torn/dark rectangular hillshade blocks & cross-tile corruption.
  if (demInfo && demInfo.rgba && demInfo.res) {
    const R = demInfo.res;
    const bleed = demInfo.bleed || 0;
    const srcW = R + bleed * 2;
    const hsCvs = document.createElement('canvas');
    hsCvs.width = srcW;
    hsCvs.height = srcW;
    const hsCtx = hsCvs.getContext('2d');
    if (hsCtx) {
      const imgData = hsCtx.createImageData(srcW, srcW);
      imgData.data.set(demInfo.rgba);
      hsCtx.putImageData(imgData, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(hsCvs, bleed, bleed, R, R, 0, 0, S, S);
    } else {
      ctx.fillStyle = '#f3efdc';
      ctx.fillRect(0, 0, S, S);
    }
  } else {
    ctx.fillStyle = '#f3efdc';
    ctx.fillRect(0, 0, S, S);
  }

  const hasVec = layers && Object.keys(layers).length > 0;
  const toPx = (extent, v, off) => (v / extent) * S * scale - off;
  const traceRings = (rings, extent, close) => {
    ctx.beginPath();
    for (let r = 0; r < rings.length; r++) {
      const pts = rings[r];
      if (!pts || pts.length < 4) continue;
      ctx.moveTo(toPx(extent, pts[0], offX), toPx(extent, pts[1], offY));
      for (let i = 2; i < pts.length; i += 2) {
        ctx.lineTo(toPx(extent, pts[i], offX), toPx(extent, pts[i + 1], offY));
      }
      if (close) ctx.closePath();
    }
  };

  // 2) Soft Forest (#b8cf94, opacity 0.38) & Landcover over relief
  if (hasVec && layers.landcover) {
    const lc = layers.landcover;
    const ext = lc.extent;
    ctx.save();
    for (let i = 0; i < lc.features.length; i++) {
      const f = lc.features[i];
      if (f.type !== 3) continue;
      const cls = f.props.class;
      if (cls === 'wood' || cls === 'forest') {
        ctx.globalAlpha = 0.38;
        ctx.fillStyle = '#b8cf94';
        traceRings(f.rings, ext, true);
        ctx.fill();
      } else if (cls === 'ice' || cls === 'glacier') {
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = '#edf6fb';
        traceRings(f.rings, ext, true);
        ctx.fill();
      } else if (cls === 'wetland') {
        ctx.globalAlpha = 0.30;
        ctx.fillStyle = '#9ec7b2';
        traceRings(f.rings, ext, true);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  if (hasVec && layers.landuse && dispZ >= 10) {
    const lu = layers.landuse;
    const ext = lu.extent;
    ctx.save();
    for (let i = 0; i < lu.features.length; i++) {
      const f = lu.features[i];
      if (f.type !== 3) continue;
      const cls = f.props.class;
      if (cls === 'residential' || cls === 'suburb' || cls === 'neighbourhood' || cls === 'commercial' || cls === 'industrial') {
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = '#dfd3be';
        traceRings(f.rings, ext, true);
        ctx.fill();
      } else if (cls === 'cemetery' || cls === 'park') {
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#b8cf94';
        traceRings(f.rings, ext, true);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 3) Scale-aware DEM Contours (barely noticeable from 1km+, crisp 20m/100m at <=500m)
  if (demInfo && demInfo.contours) {
    const cnt = demInfo.contours;
    const cSt = demInfo.contourStyle || HikeMath.getAlpTopoContourStyle(dispZ);
    const cScale = S / (demInfo.cCols - 1);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (cnt.minor.length && cSt.minorAlpha > 0 && cSt.minorWidth > 0) {
      ctx.globalAlpha = cSt.minorAlpha;
      ctx.strokeStyle = '#b59b63';
      ctx.lineWidth = cSt.minorWidth;
      ctx.beginPath();
      for (let i = 0; i < cnt.minor.length; i += 4) {
        ctx.moveTo(cnt.minor[i] * cScale, cnt.minor[i + 1] * cScale);
        ctx.lineTo(cnt.minor[i + 2] * cScale, cnt.minor[i + 3] * cScale);
      }
      ctx.stroke();
    }

    if (cnt.major.length && cSt.majorAlpha > 0 && cSt.majorWidth > 0) {
      ctx.globalAlpha = cSt.majorAlpha;
      ctx.strokeStyle = '#876d38';
      ctx.lineWidth = cSt.majorWidth;
      ctx.beginPath();
      for (let i = 0; i < cnt.major.length; i += 4) {
        ctx.moveTo(cnt.major[i] * cScale, cnt.major[i + 1] * cScale);
        ctx.lineTo(cnt.major[i + 2] * cScale, cnt.major[i + 3] * cScale);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  if (!hasVec) return;

  // 4) Protected parks / national park border outline
  if (layers.park && dispZ >= 9) {
    const pk = layers.park;
    const ext = pk.extent;
    ctx.save();
    ctx.strokeStyle = 'rgba(84,122,56,0.55)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 3]);
    for (let i = 0; i < pk.features.length; i++) {
      const f = pk.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5) Water bodies (#a9d3ee fill, #4a8fc2 outline) & Waterways (#2e82c4 / #3a8fd0)
  if (layers.water) {
    const wt = layers.water;
    const ext = wt.extent;
    ctx.fillStyle = '#a9d3ee';
    ctx.strokeStyle = '#4a8fc2';
    ctx.lineWidth = 0.85;
    for (let i = 0; i < wt.features.length; i++) {
      const f = wt.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fill();
      ctx.stroke();
    }
  }
  if (layers.waterway) {
    const ww = layers.waterway;
    const ext = ww.extent;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < ww.features.length; i++) {
      const f = ww.features[i];
      if (f.type !== 2) continue;
      const cls = f.props.class;
      const isRiver = cls === 'river' || cls === 'canal';
      if (!isRiver && dispZ < 11) continue;
      ctx.strokeStyle = isRiver ? '#2e82c4' : '#3a8fd0';
      ctx.lineWidth = isRiver ? (dispZ >= 13 ? 2.3 : 1.55) : (dispZ >= 13 ? 1.15 : 0.8);
      traceRings(f.rings, ext, false);
      ctx.stroke();
    }
  }

  // 6) Buildings (#d6c7b4 fill, #b8a58f edge)
  if (layers.building && dispZ >= 13) {
    const bld = layers.building;
    const ext = bld.extent;
    ctx.fillStyle = '#d6c7b4';
    ctx.strokeStyle = '#b8a58f';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < bld.features.length; i++) {
      const f = bld.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 7) Boundaries
  if (layers.boundary) {
    const bd = layers.boundary;
    const ext = bd.extent;
    ctx.save();
    for (let i = 0; i < bd.features.length; i++) {
      const f = bd.features[i];
      if (f.type !== 2 || f.props.maritime === 1) continue;
      const lvl = Number(f.props.admin_level) || 4;
      if (lvl > 4 && dispZ < 11) continue;
      ctx.strokeStyle = lvl <= 2 ? 'rgba(92,66,52,0.72)' : 'rgba(116,96,80,0.42)';
      ctx.lineWidth = lvl <= 2 ? 1.5 : 0.85;
      ctx.setLineDash(lvl <= 2 ? [6, 3] : [3, 3]);
      traceRings(f.rings, ext, false);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 8) Roads (Asphalt), Makadam Tracks, Urban Footways & Yellow+Black-Dotted Hiking Trails
  if (layers.transportation) {
    const trp = layers.transportation;
    const ext = trp.extent;
    const tracks = [], locals = [], secs = [], primaries = [], motorways = [];
    const trails = [], footways = [], rails = [], aerials = [];

    for (let i = 0; i < trp.features.length; i++) {
      const f = trp.features[i];
      if (f.type !== 2) continue;
      const kind = HikeMath.classifyAlpTopoRoad(f.props);
      if (!kind) continue;
      if (kind === 'trail') { if (dispZ >= 11) trails.push(f); }
      else if (kind === 'footway') { if (dispZ >= 13) footways.push(f); }
      else if (kind === 'track') { if (dispZ >= 10) tracks.push(f); }
      else if (kind === 'rail') { if (dispZ >= 10) rails.push(f); }
      else if (kind === 'aerialway') { if (dispZ >= 12) aerials.push(f); }
      else if (kind === 'motorway') motorways.push(f);
      else if (kind === 'primary') primaries.push(f);
      else if (kind === 'secondary') { if (dispZ >= 8) secs.push(f); }
      else if (kind === 'local') { if (dispZ >= 11) locals.push(f); }
    }

    const zBoost = dispZ >= 15 ? 1.32 : (dispZ >= 13 ? 1.12 : (dispZ <= 9 ? 0.78 : 1.0));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (tracks.length) {
      ctx.save();
      ctx.strokeStyle = '#4a3c2c';
      ctx.lineWidth = 2.55 * zBoost;
      ctx.lineCap = 'butt';
      ctx.setLineDash([5.5, 2.5]);
      for (let i = 0; i < tracks.length; i++) { traceRings(tracks[i].rings, ext, false); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.strokeStyle = '#f4efe1';
      ctx.lineWidth = 1.25 * zBoost;
      for (let i = 0; i < tracks.length; i++) { traceRings(tracks[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }

    if (footways.length) {
      ctx.save();
      ctx.strokeStyle = '#5a544d';
      ctx.lineWidth = 1.1 * zBoost;
      ctx.lineCap = 'butt';
      ctx.setLineDash([2.8, 2.4]);
      for (let i = 0; i < footways.length; i++) { traceRings(footways[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }

    if (rails.length) {
      ctx.save();
      ctx.strokeStyle = '#2f2a26';
      ctx.lineWidth = 1.55 * zBoost;
      for (let i = 0; i < rails.length; i++) { traceRings(rails[i].rings, ext, false); ctx.stroke(); }
      ctx.strokeStyle = '#faf8f2';
      ctx.lineWidth = 0.95 * zBoost;
      ctx.setLineDash([4.5, 4.5]);
      for (let i = 0; i < rails.length; i++) { traceRings(rails[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }
    if (aerials.length) {
      ctx.save();
      ctx.strokeStyle = '#222222';
      ctx.lineWidth = 1.15 * zBoost;
      ctx.setLineDash([7, 3]);
      for (let i = 0; i < aerials.length; i++) { traceRings(aerials[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }

    if (locals.length) {
      ctx.strokeStyle = '#4a4a4a';
      ctx.lineWidth = 2.4 * zBoost;
      for (let i = 0; i < locals.length; i++) { traceRings(locals[i].rings, ext, false); ctx.stroke(); }
    }
    if (secs.length) {
      ctx.strokeStyle = '#2e2e2e';
      ctx.lineWidth = 3.5 * zBoost;
      for (let i = 0; i < secs.length; i++) { traceRings(secs[i].rings, ext, false); ctx.stroke(); }
    }
    if (primaries.length) {
      ctx.strokeStyle = '#242424';
      ctx.lineWidth = 4.5 * zBoost;
      for (let i = 0; i < primaries.length; i++) { traceRings(primaries[i].rings, ext, false); ctx.stroke(); }
    }
    if (motorways.length) {
      ctx.strokeStyle = '#1d1d1d';
      ctx.lineWidth = 5.2 * zBoost;
      for (let i = 0; i < motorways.length; i++) { traceRings(motorways[i].rings, ext, false); ctx.stroke(); }
    }

    if (locals.length) {
      ctx.strokeStyle = '#faf8f2';
      ctx.lineWidth = 1.4 * zBoost;
      for (let i = 0; i < locals.length; i++) { traceRings(locals[i].rings, ext, false); ctx.stroke(); }
    }
    if (secs.length) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2 * zBoost;
      for (let i = 0; i < secs.length; i++) { traceRings(secs[i].rings, ext, false); ctx.stroke(); }
    }
    if (primaries.length) {
      ctx.strokeStyle = '#e6ad3a';
      ctx.lineWidth = 2.9 * zBoost;
      for (let i = 0; i < primaries.length; i++) { traceRings(primaries[i].rings, ext, false); ctx.stroke(); }
    }
    if (motorways.length) {
      ctx.strokeStyle = '#e08c28';
      ctx.lineWidth = 3.4 * zBoost;
      for (let i = 0; i < motorways.length; i++) { traceRings(motorways[i].rings, ext, false); ctx.stroke(); }
    }

    if (trails.length) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.90;
      ctx.strokeStyle = '#ffe531';
      ctx.lineWidth = 4.0 * zBoost;
      for (let i = 0; i < trails.length; i++) { traceRings(trails[i].rings, ext, false); ctx.stroke(); }

      ctx.globalAlpha = 1.0;
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.85 * zBoost;
      ctx.lineCap = 'round';
      ctx.setLineDash([0.5, 4.5 * zBoost]);
      for (let i = 0; i < trails.length; i++) { traceRings(trails[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }
  }
}

// Unified Map-Locked Label & Symbol Renderer (padded overlayPane canvas with exact Leaflet zoomanim GPU transform,
// native DPR light typography, strict scale tiers, and zero zoom/pan detachment)
const G_AT_LABEL_PAD = 0.25;

function gAtRenderViewportLabels(layer) {
  const m = layer._map;
  const cvs = layer._labelCvs;
  if (!m || !cvs || layer._zoomAnimating) return;

  const size = m.getSize();
  const vW = Math.max(1, size.x | 0);
  const vH = Math.max(1, size.y | 0);
  const isRotated = (typeof mapRot !== 'undefined' && mapRot && typeof mapAng === 'number' && Math.abs(mapAng) > 0.01);
  let minCX, minCY, W, H, padX, padY;
  if (isRotated && typeof HikeMath !== 'undefined' && HikeMath.computeRotatedViewportPixelBounds) {
    const padM = Math.round(Math.min(vW, vH) * 0.14);
    const rb = HikeMath.computeRotatedViewportPixelBounds(vW, vH, typeof rotOrigY === 'number' ? rotOrigY : 0.5, mapAng, padM);
    minCX = rb.minX;
    minCY = rb.minY;
    W = rb.width;
    H = rb.height;
    padX = Math.max(48, Math.round(-minCX));
    padY = Math.max(48, Math.round(-minCY));
  } else {
    padX = Math.round(vW * G_AT_LABEL_PAD);
    padY = Math.round(vH * G_AT_LABEL_PAD);
    minCX = -padX;
    minCY = -padY;
    W = vW + 2 * padX;
    H = vH + 2 * padY;
  }
  const rawDpr = Math.min(2, window.devicePixelRatio || 1);
  // Keep label overlay canvas well inside iOS Safari's GPU backing-store limits even during 45°/123° rotation
  const maxDim = Math.max(W, H);
  const dpr = (gAtIsMobile && maxDim * rawDpr > 2600)
    ? Math.max(1, Math.floor((2600 / maxDim) * 4) / 4)
    : rawDpr;

  const minLayerPt = m.containerPointToLayerPoint([minCX, minCY]).round();
  const maxLayerPt = minLayerPt.add([W, H]);

  // Anchor canvas to its exact geographic top-left so zoomanim/zoom CSS transforms stay 0.00px locked to the map!
  layer._lblZoom = m.getZoom();
  layer._lblOrigin = minLayerPt;
  layer._lblMinCX = minCX;
  layer._lblMinCY = minCY;
  layer._lblPadX = padX;
  layer._lblPadY = padY;
  layer._lblTopLeftLL = m.layerPointToLatLng(minLayerPt);

  L.DomUtil.setTransform(cvs, minLayerPt, 1);

  if (cvs.width !== Math.round(W * dpr) || cvs.height !== Math.round(H * dpr)) {
    cvs.width = Math.round(W * dpr);
    cvs.height = Math.round(H * dpr);
    cvs.style.width = W + 'px';
    cvs.style.height = H + 'px';
  }
  const ctx = cvs.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const curZ = m.getZoom();
  const centerLat = m.getCenter().lat;
  const sc = HikeMath.calcScaleBar(centerLat, curZ, 90);
  const st = HikeMath.getAlpTopoZoomStyle(curZ, sc.meters);

  // Compute visible MVT source tile bounds across the FULL padded/rotated canvas so labels are ready everywhere!
  const wantSrcZ = Math.max(0, Math.min(G_AT_VEC_SOURCE.maxzoom, Math.round(curZ)));
  const nwLL = m.layerPointToLatLng(minLayerPt);
  const seLL = m.layerPointToLatLng(maxLayerPt);
  const latN = Math.max(nwLL.lat, seLL.lat);
  const latS = Math.min(nwLL.lat, seLL.lat);
  const lonW = Math.min(nwLL.lng, seLL.lng);
  const lonE = Math.max(nwLL.lng, seLL.lng);
  const llToTile = (lat, lon, z) => {
    const n = Math.pow(2, z);
    const tx = Math.floor(((lon + 180) / 360) * n);
    const latClamped = Math.max(-85.0511, Math.min(85.0511, lat));
    const lr = latClamped * Math.PI / 180;
    const ty = Math.floor((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n);
    return { x: tx, y: ty };
  };
  const nwTile = llToTile(latN, lonW, wantSrcZ);
  const seTile = llToTile(latS, lonE, wantSrcZ);
  const minTX = Math.min(nwTile.x, seTile.x);
  const maxTX = Math.max(nwTile.x, seTile.x);
  const minTY = Math.min(nwTile.y, seTile.y);
  const maxTY = Math.max(nwTile.y, seTile.y);

  const hasVecKey = (k) => (typeof gVecDecodedCache !== 'undefined' && gVecDecodedCache.has(k));
  const resolved = HikeMath.resolveViewportVectorSlots(minTX, maxTX, minTY, maxTY, wantSrcZ, hasVecKey);

  // Fetch missing MVT tiles within the visible (possibly rotated) viewport first; defer off-screen prefetch until idle
  const visMinCX = isRotated ? minCX : 0;
  const visMinCY = isRotated ? minCY : 0;
  const visMaxCX = isRotated ? (minCX + W) : vW;
  const visMaxCY = isRotated ? (minCY + H) : vH;
  const visNwLL = m.containerPointToLatLng([visMinCX, visMinCY]);
  const visSeLL = m.containerPointToLatLng([visMaxCX, visMaxCY]);
  const visNwT = llToTile(Math.max(visNwLL.lat, visSeLL.lat), Math.min(visNwLL.lng, visSeLL.lng), wantSrcZ);
  const visSeT = llToTile(Math.min(visNwLL.lat, visSeLL.lat), Math.max(visNwLL.lng, visSeLL.lng), wantSrcZ);
  const vMinTX = Math.min(visNwT.x, visSeT.x), vMaxTX = Math.max(visNwT.x, visSeT.x);
  const vMinTY = Math.min(visNwT.y, visSeT.y), vMaxTY = Math.max(visNwT.y, visSeT.y);
  const isOffNow = (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (resolved.missing.length && typeof gVecFetchDecodedTile === 'function') {
    for (let i = 0; i < resolved.missing.length; i++) {
      const mt = resolved.missing[i];
      const inVis = mt.x >= vMinTX && mt.x <= vMaxTX && mt.y >= vMinTY && mt.y <= vMaxTY;
      if (!inVis && (gAtTileWorkQueue.length > 0 || layer._fetchingVec.size >= 10)) continue;
      if (!layer._fetchingVec.has(mt.key)) {
        layer._fetchingVec.add(mt.key);
        (async () => {
          let dec = await gVecFetchDecodedTile(mt.z, mt.x, mt.y, isOffNow, 6000);
          if (!dec && mt.z > 6) {
            for (let az = mt.z - 1; az >= Math.max(6, mt.z - 3); az--) {
              const ax = mt.x >> (mt.z - az), ay = mt.y >> (mt.z - az);
              const hit = await gVecFetchDecodedTile(az, ax, ay, true);
              if (hit) { dec = hit; break; }
            }
          }
          if (dec && layer._map && !layer._zoomAnimating) layer._scheduleLabelDraw();
        })().catch(() => {}).finally(() => layer._fetchingVec.delete(mt.key));
      }
    }
  }
  if (!isOffNow && !layer._dragging && gAtTileWorkQueue.length === 0 && resolved.prefetch.length && typeof gVecFetchDecodedTile === 'function' && layer._fetchingVec.size < 8) {
    const budget = Math.min(resolved.prefetch.length, 6);
    for (let i = 0; i < budget; i++) {
      const pt = resolved.prefetch[i];
      if (!layer._fetchingVec.has(pt.key)) {
        layer._fetchingVec.add(pt.key);
        gVecFetchDecodedTile(pt.z, pt.x, pt.y, false, 6000)
          .catch(() => {})
          .finally(() => layer._fetchingVec.delete(pt.key));
      }
    }
  }

  const srcTiles = new Map();
  for (let i = 0; i < resolved.tiles.length; i++) {
    const t = resolved.tiles[i];
    const dec = gVecDecodedCache.get(t.key);
    if (dec) srcTiles.set(t.key, { srcZ: t.z, srcX: t.x, srcY: t.y, decoded: dec });
  }
  const contourEntries = [];
  let bestZDiff = Infinity;
  for (const entry of layer._tileData.values()) {
    const d = Math.abs(entry.tileZ - curZ);
    if (d < bestZDiff) bestZDiff = d;
  }
  for (const entry of layer._tileData.values()) {
    if (Math.abs(entry.tileZ - curZ) > bestZDiff + 0.65) continue;
    if (entry.decoded && srcTiles.size === 0) {
      const sk = entry.srcZ + '/' + entry.srcX + '/' + entry.srcY;
      if (!srcTiles.has(sk)) srcTiles.set(sk, entry);
    }
    if (st.showContourLabels && entry.contourLabels && entry.contourLabels.length) {
      contourEntries.push(entry);
    }
  }
  if (!srcTiles.size && !contourEntries.length) return;

  const cleanLbl = raw => (typeof tr === 'function' ? tr(raw) : String(raw || '')).trim();
  const projectLL = (lat, lon) => {
    const lp = m.latLngToLayerPoint([lat, lon]);
    return { x: lp.x - minLayerPt.x, y: lp.y - minLayerPt.y };
  };
  const projectTilePt = (tz, fx, fy) => {
    const ll = gAtTileFracToLatLng(tz, fx, fy);
    return projectLL(ll[0], ll[1]);
  };
  const inVisibleViewport = (x, y) => (x >= padX && x <= padX + vW && y >= padY && y <= padY + vH);
  const rotRad = (typeof mapRotDeg === 'number' && Math.abs(mapRotDeg) > 0.5)
    ? (-mapRotDeg * Math.PI / 180)
    : 0;

  // Sticky slot hysteresis prevents any label from flipping sides across pans
  if (!layer._slotMemory) layer._slotMemory = new Map();
  if (layer._lastSlotZ != null && Math.abs(curZ - layer._lastSlotZ) >= 1.25) {
    layer._slotMemory.clear();
  }
  layer._lastSlotZ = curZ;
  if (layer._slotMemory.size > 600) {
    const dropN = layer._slotMemory.size - 450;
    let k = 0;
    for (const oldKey of layer._slotMemory.keys()) {
      layer._slotMemory.delete(oldKey);
      if (++k >= dropN) break;
    }
  }
  const slotMem = layer._slotMemory;
  const drawnSlots = {};
  const visCounts = { cities: 0, towns: 0, villages: 0, hamlets: 0, peaks: 0, lakes: 0, pois: 0, rivers: 0, total: 0 };
  const snapPx = (v) => Math.round(v * dpr) / dpr;

  const basePad = Number.isFinite(st.labelPad) ? st.labelPad : 10;
  const boxes = [];
  const canPlace = (x, y, w, h, pad = basePad, ignoreIdx = -1, allowEdge = true) => {
    if (!allowEdge && (x < 4 || y < 4 || x + w > W - 4 || y + h > H - 4)) return false;
    if (allowEdge && (x + w < -80 || x > W + 80 || y + h < -60 || y > H + 60)) return false;
    for (let i = 0; i < boxes.length; i++) {
      if (i === ignoreIdx) continue;
      const b = boxes[i];
      if (x < b[2] + pad && x + w + pad > b[0] && y < b[3] + pad && y + h + pad > b[1]) return false;
    }
    return true;
  };
  const reserveBox = (x, y, w, h) => {
    boxes.push([x, y, x + w, y + h]);
    return boxes.length - 1;
  };
  const placeAroundPoint = (px, py, radius, w, h, symIdx, pad = basePad, stickyKey = null) => {
    const gap = radius + 3.0;
    const dGap = radius * 0.72 + 2.5;
    const cands = [
      { cx: px, ty: py + gap },                             // 0: Below
      { cx: px, ty: py - gap - h },                         // 1: Above
      { cx: px + gap + w / 2, ty: py - h / 2 },             // 2: Right
      { cx: px - gap - w / 2, ty: py - h / 2 },             // 3: Left
      { cx: px + dGap + w / 2, ty: py + dGap },             // 4: Bottom-Right
      { cx: px + dGap + w / 2, ty: py - dGap - h },         // 5: Top-Right
      { cx: px - dGap - w / 2, ty: py + dGap },             // 6: Bottom-Left
      { cx: px - dGap - w / 2, ty: py - dGap - h }          // 7: Top-Left
    ];
    const trySlot = (idx) => {
      const c = cands[idx];
      const lx = c.cx - w / 2;
      if (canPlace(lx, c.ty, w, h, pad, symIdx, true)) {
        reserveBox(lx, c.ty, w, h);
        if (stickyKey) {
          slotMem.delete(stickyKey);
          slotMem.set(stickyKey, idx);
        }
        return { cx: snapPx(c.cx), ty: snapPx(c.ty), slot: idx };
      }
      return null;
    };
    const prevSlot = stickyKey != null ? slotMem.get(stickyKey) : undefined;
    if (prevSlot !== undefined && prevSlot >= 0 && prevSlot < cands.length) {
      const hit = trySlot(prevSlot);
      if (hit) return hit;
    }
    for (let i = 0; i < cands.length; i++) {
      if (i === prevSlot) continue;
      const hit = trySlot(i);
      if (hit) return hit;
    }
    return null;
  };

  // Crisp, stroke-free alpine cartographic text (zero outline halo for clean outdoor readability)
  const drawStackedText = (lines, cx, yStart, lineH, font, fillCol, lineFonts) => {
    const sx = snapPx(cx);
    const sy = snapPx(yStart);
    if (sx < -140 || sx > W + 140 || sy + lines.length * lineH < -40 || sy > H + 40) return;
    ctx.save();
    if (rotRad) {
      const midY = sy + (lines.length * lineH) * 0.5;
      ctx.translate(sx, midY);
      ctx.rotate(rotRad);
      ctx.translate(-sx, -midY);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i < lines.length; i++) {
      ctx.font = (lineFonts && lineFonts[i]) ? lineFonts[i] : font;
      ctx.fillStyle = (Array.isArray(fillCol) && fillCol[i]) ? fillCol[i] : (Array.isArray(fillCol) ? fillCol[0] : fillCol);
      ctx.fillText(lines[i], sx, sy + i * lineH);
    }
    ctx.restore();
  };

  // Collect candidate features across padded canvas tiles
  const rawPlaces = [];
  const lakeSamplesMap = new Map();
  const rawPeaks = [];
  const rawPois = [];
  const rawRivers = [];

  const placePrio = { country: 1, state: 2, city: 3, town: 4, village: 5, suburb: 6, hamlet: 7, isolated_dwelling: 8, locality: 9 };

  for (const entry of srcTiles.values()) {
    const layers = entry.decoded;
    const tz = entry.srcZ, tx = entry.srcX, ty = entry.srcY;

    // A) Places (Countries, Cities, Towns, Villages, Hamlets, Localities — strictly tiered by scale!)
    if (layers.place) {
      const ext = layers.place.extent || 4096;
      const feats = layers.place.features;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (f.type !== 1 || !f.props._label) continue;
        const cls = f.props.class;
        if (cls === 'country' && !st.showCountries) continue;
        if (cls === 'state') continue;
        if (cls === 'town' && !st.showTowns) continue;
        if (cls === 'village' && !st.showVillages) continue;
        if ((cls === 'hamlet' || cls === 'suburb') && !st.showHamlets) continue;
        if ((cls === 'locality' || cls === 'isolated_dwelling' || !placePrio[cls]) && !st.showLocalities) continue;
        const pt = f.rings[0];
        if (!pt) continue;
        if (pt[0] < -64 || pt[0] > ext + 64 || pt[1] < -64 || pt[1] > ext + 64) continue;
        const sp = projectTilePt(tz, tx + pt[0] / ext, ty + pt[1] / ext);
        if (sp.x < -80 || sp.x > W + 80 || sp.y < -60 || sp.y > H + 60) continue;
        const lbl = cleanLbl(f.props._label);
        if (!lbl) continue;
        rawPlaces.push({
          cls, lbl, x: sp.x, y: sp.y,
          prio: placePrio[cls] || 10,
          rank: Number(f.props.rank) || 50,
          dedupeKey: 'pl:' + lbl.toLowerCase()
        });
      }
    }

    // B) Lakes (single fixed geographic center per lake — never drifts on pan!)
    if (st.showLakes && layers.water_name) {
      const ext = layers.water_name.extent || 4096;
      const feats = layers.water_name.features;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (!f.props._label) continue;
        const nm = cleanLbl(f.props._label).replace(/\s+Lake$/i, ' jezero');
        if (!nm) continue;
        const norm = nm.toLowerCase();
        let rec = lakeSamplesMap.get(norm);
        if (!rec) { rec = { displayName: nm, samples: [] }; lakeSamplesMap.set(norm, rec); }

        if (f.type === 1) {
          const pt = f.rings[0];
          if (!pt) continue;
          const ll = gAtTileFracToLatLng(tz, tx + pt[0] / ext, ty + pt[1] / ext);
          rec.samples.push({ lat: ll[0], lon: ll[1], isPoint: true });
        } else if (f.type === 2) {
          for (let r = 0; r < f.rings.length; r++) {
            const pts = f.rings[r];
            if (!pts || pts.length < 2) continue;
            for (let pi = 0; pi < pts.length; pi += 2) {
              if (pts[pi] < 0 || pts[pi] > ext || pts[pi + 1] < 0 || pts[pi + 1] > ext) continue;
              const ll = gAtTileFracToLatLng(tz, tx + pts[pi] / ext, ty + pts[pi + 1] / ext);
              rec.samples.push({ lat: ll[0], lon: ll[1], isPoint: false });
            }
            for (let pi = 0; pi + 2 < pts.length; pi += 2) {
              const mx = 0.5 * (pts[pi] + pts[pi + 2]);
              const my = 0.5 * (pts[pi + 1] + pts[pi + 3]);
              if (mx < 0 || mx > ext || my < 0 || my > ext) continue;
              const ll = gAtTileFracToLatLng(tz, tx + mx / ext, ty + my / ext);
              rec.samples.push({ lat: ll[0], lon: ll[1], isPoint: false });
            }
          }
        }
      }
    }

    // C) Mountain Peaks (strictly <= 2 km scale via filterAlpTopoPeaksByScale!)
    if (st.showPeaks && layers.mountain_peak) {
      const ext = layers.mountain_peak.extent || 4096;
      const feats = layers.mountain_peak.features;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (f.type !== 1) continue;
        const pt = f.rings[0];
        if (!pt || pt[0] < -32 || pt[0] > ext + 32 || pt[1] < -32 || pt[1] > ext + 32) continue;
        const nm = cleanLbl(f.props._label);
        const eleNum = f.props.ele != null && Number.isFinite(Number(f.props.ele)) ? Math.round(Number(f.props.ele)) : null;
        if (!nm && eleNum == null) continue;
        const rank = Number(f.props.rank) || 99;
        const sp = projectTilePt(tz, tx + pt[0] / ext, ty + pt[1] / ext);
        if (sp.x < -80 || sp.x > W + 80 || sp.y < -60 || sp.y > H + 60) continue;
        const isTier1 = (eleNum != null && eleNum >= 1800) || (eleNum != null && eleNum >= 1550 && rank <= 2);
        rawPeaks.push({
          nm, eleNum, rank, isTier1, x: sp.x, y: sp.y,
          dedupeKey: 'pk:' + (nm ? nm.toLowerCase() : ('e' + eleNum))
        });
      }
    }

    // D) Hiking & General POIs (strictly <= 1 km scale; major hiking POIs only at 1 km!)
    if (st.showPois && layers.poi) {
      const ext = layers.poi.extent || 4096;
      const feats = layers.poi.features;
      const minPoiRank = Number.isFinite(st.poiMinRank) ? st.poiMinRank : 0;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (f.type !== 1) continue;
        const cat = HikeMath.classifyAlpTopoPoi(f.props);
        if (!cat || cat.rank < minPoiRank || curZ < cat.minZ - 0.35) continue;
        const nm = cleanLbl(f.props._label).replace(/\s+Lake$/i, ' jezero');
        if (!nm && !cat.showWhenUnnamed) continue;
        const pt = f.rings[0];
        if (!pt || pt[0] < -32 || pt[0] > ext + 32 || pt[1] < -32 || pt[1] > ext + 32) continue;
        const sp = projectTilePt(tz, tx + pt[0] / ext, ty + pt[1] / ext);
        if (sp.x < -80 || sp.x > W + 80 || sp.y < -60 || sp.y > H + 60) continue;
        rawPois.push({
          cat, nm, x: sp.x, y: sp.y,
          dedupeKey: 'poi:' + cat.key + ':' + nm.toLowerCase()
        });
      }
    }

    // E) Waterways (River / Stream names — fixed tile-local anchor so names stay locked!)
    if (st.showRivers && layers.waterway) {
      const ext = layers.waterway.extent || 4096;
      const feats = layers.waterway.features;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (f.type !== 2 || !f.props._label) continue;
        const isRiver = f.props.class === 'river' || f.props.class === 'canal';
        if (!isRiver && !st.showStreams) continue;
        const nm = cleanLbl(f.props._label);
        if (!nm) continue;
        const pts = f.rings[0];
        if (!pts || pts.length < 4) continue;
        let bestLen = 0, bestMx = 0, bestMy = 0, bestDx = 1, bestDy = 0;
        for (let pi = 0; pi + 2 < pts.length; pi += 2) {
          const x1 = pts[pi], y1 = pts[pi + 1], x2 = pts[pi + 2], y2 = pts[pi + 3];
          const mx = 0.5 * (x1 + x2), my = 0.5 * (y1 + y2);
          if (mx < 0 || mx > ext || my < 0 || my > ext) continue;
          const dx = x2 - x1, dy = y2 - y1;
          const segLen = Math.hypot(dx, dy);
          if (segLen > bestLen) {
            bestLen = segLen;
            bestMx = mx; bestMy = my; bestDx = dx; bestDy = dy;
          }
        }
        if (bestLen < ext * 0.015) continue;
        const sp = projectTilePt(tz, tx + bestMx / ext, ty + bestMy / ext);
        if (sp.x < -80 || sp.x > W + 80 || sp.y < -60 || sp.y > H + 60) continue;
        let ang = Math.atan2(bestDy, bestDx);
        if (ang > Math.PI / 2) ang -= Math.PI;
        else if (ang < -Math.PI / 2) ang += Math.PI;
        rawRivers.push({ x: sp.x, y: sp.y, angleRad: ang, tileLen: bestLen, isRiver, nm });
      }
    }
  }

  // ==================== PRIORITY RENDERING PASSES ====================
  const filteredPlaces = HikeMath.filterAlpTopoPlacesByScale(rawPlaces, sc.meters);

  const drawPlaceGroup = (list) => {
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const isCountry = p.cls === 'country';
      const isCity = p.cls === 'city';
      const isTown = p.cls === 'town';
      const isVillage = p.cls === 'village';

      const pxSz = isCountry ? st.countryPx
        : (isCity ? st.cityPx : (isTown ? st.townPx : (isVillage ? st.villagePx : st.hamletPx)));
      const weight = isCity ? '700 ' : ((isTown || isCountry) ? '600 ' : '500 ');
      const font = weight + pxSz + 'px ' + G_AT_FONT;
      const lblH = Math.ceil(pxSz * 1.18);
      const dotR = isCountry ? 0
        : (isCity ? st.cityDotR : (isTown ? st.townDotR : (isVillage ? st.villageDotR : st.hamletDotR)));

      const dispLbl = isCountry ? p.lbl.toUpperCase() : p.lbl;
      const { lines, maxW } = gAtMeasureCached(ctx, font, dispLbl, 16);
      const totH = lines.length * lblH;

      let symIdx = -1;
      if (dotR > 0) {
        if (!canPlace(p.x - dotR, p.y - dotR, dotR * 2, dotR * 2, 4)) continue;
        symIdx = reserveBox(p.x - dotR, p.y - dotR, dotR * 2, dotR * 2);
      }
      const pos = dotR > 0
        ? placeAroundPoint(p.x, p.y, dotR, maxW, totH, symIdx, basePad, p.dedupeKey)
        : (canPlace(p.x - maxW / 2, p.y - totH / 2, maxW, totH, basePad + 4)
          ? { cx: snapPx(p.x), ty: snapPx(p.y - totH / 2), slot: -1 }
          : null);
      if (!pos) {
        if (dotR > 0) boxes.pop();
        continue;
      }
      if (dotR === 0) reserveBox(pos.cx - maxW / 2, pos.ty, maxW, totH);
      if (inVisibleViewport(p.x, p.y)) {
        drawnSlots[p.dedupeKey] = { slot: pos.slot, pxSz, cls: p.cls };
        visCounts.total++;
        if (isCity) visCounts.cities++;
        else if (isTown) visCounts.towns++;
        else if (isVillage) visCounts.villages++;
        else if (p.cls === 'hamlet' || p.cls === 'suburb') visCounts.hamlets++;
      }

      if (dotR > 0 && p.x >= -16 && p.x <= W + 16 && p.y >= -16 && p.y <= H + 16) {
        const dx = snapPx(p.x), dy = snapPx(p.y);
        ctx.beginPath();
        ctx.arc(dx, dy, dotR, 0, Math.PI * 2);
        ctx.fillStyle = (isCity || isTown) ? '#fffef0' : '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#1f262e';
        ctx.lineWidth = (isCity || isTown) ? 1.45 : 1.1;
        ctx.stroke();
        if (isCity) {
          ctx.beginPath();
          ctx.arc(dx, dy, Math.max(1.4, dotR * 0.34), 0, Math.PI * 2);
          ctx.fillStyle = '#14181e';
          ctx.fill();
        }
      }
      const col = isCountry ? '#5a4a38' : (isCity ? '#14181e' : (isTown ? '#1e252d' : (isVillage ? '#263038' : '#3c464f')));
      drawStackedText(lines, pos.cx, pos.ty, lblH, font, col);
    }
  };

  // 1) GRADOVI & SELA (Countries, Cities, Towns, Villages — strictly tiered & spatially thinned!)
  const primaryPlaces = filteredPlaces.filter(p => p.prio <= 5);
  drawPlaceGroup(primaryPlaces);

  // 2) JEZERA — FIXED GEOGRAPHIC LAKE CENTER
  const drawnLakeLabels = [];
  if (lakeSamplesMap.size) {
    if (!layer._lakeGeoClusters) layer._lakeGeoClusters = new Map();
    const lakeEntries = [];

    for (const [norm, rec] of lakeSamplesMap.entries()) {
      const localClusters = [];
      for (let si = 0; si < rec.samples.length; si++) {
        const s = rec.samples[si];
        let matched = null;
        for (let ci = 0; ci < localClusters.length; ci++) {
          const c = localClusters[ci];
          if (Math.abs(s.lat - c.refLat) < 0.22 && Math.abs(s.lon - c.refLon) < 0.22) { matched = c; break; }
        }
        if (!matched) {
          matched = { refLat: s.lat, refLon: s.lon, samples: [] };
          localClusters.push(matched);
        }
        matched.samples.push(s);
      }

      let storedList = layer._lakeGeoClusters.get(norm);
      if (!storedList) {
        if (layer._lakeGeoClusters.size > 250) {
          layer._lakeGeoClusters.delete(layer._lakeGeoClusters.keys().next().value);
        }
        storedList = [];
        layer._lakeGeoClusters.set(norm, storedList);
      }

      for (let ci = 0; ci < localClusters.length; ci++) {
        const lc = localClusters[ci];
        let entry = null;
        for (let ei = 0; ei < storedList.length; ei++) {
          const cand = storedList[ei];
          if (Math.abs(lc.refLat - cand.anchor.lat) < 0.22 && Math.abs(lc.refLon - cand.anchor.lon) < 0.22) {
            entry = cand; break;
          }
        }
        if (!entry) {
          const anc = HikeMath.computeFixedLakeAnchor(lc.samples, null);
          if (!anc) continue;
          entry = { anchor: anc, sampleMap: new Map(), displayName: rec.displayName };
          for (let k = 0; k < lc.samples.length; k++) {
            const s = lc.samples[k];
            const sk = (s.isPoint ? 'p:' : 'l:') + Math.round(s.lat * 2000) + ',' + Math.round(s.lon * 2000);
            if (entry.sampleMap.size < 160) entry.sampleMap.set(sk, s);
          }
          storedList.push(entry);
        } else {
          let added = false;
          for (let k = 0; k < lc.samples.length; k++) {
            const s = lc.samples[k];
            const sk = (s.isPoint ? 'p:' : 'l:') + Math.round(s.lat * 2000) + ',' + Math.round(s.lon * 2000);
            if (!entry.sampleMap.has(sk) && entry.sampleMap.size < 160) {
              entry.sampleMap.set(sk, s);
              added = true;
            }
          }
          if (added) {
            const updated = HikeMath.computeFixedLakeAnchor(Array.from(entry.sampleMap.values()), entry.anchor);
            if (updated) entry.anchor = updated;
          }
        }
        lakeEntries.push({ norm, displayName: entry.displayName, anchor: entry.anchor, count: entry.sampleMap.size });
      }
    }

    lakeEntries.sort((a, b) => (b.count - a.count) || a.norm.localeCompare(b.norm));
    const font = 'italic 600 ' + st.lakePx + 'px ' + G_AT_WATER_FONT;
    const lineH = Math.ceil(st.lakePx * 1.15);

    for (let i = 0; i < lakeEntries.length; i++) {
      const lk = lakeEntries[i];
      const sp = projectLL(lk.anchor.lat, lk.anchor.lon);
      const { lines, maxW } = gAtMeasureCached(ctx, font, lk.displayName, 14);
      const totH = lines.length * lineH;
      const cx = sp.x;
      const ty = sp.y - totH / 2;
      if (!canPlace(cx - maxW / 2, ty, maxW, totH, Math.max(6, basePad * 0.7), -1, true)) continue;
      reserveBox(cx - maxW / 2, ty, maxW, totH);
      drawnLakeLabels.push({ norm: lk.norm, x: cx, y: sp.y });
      if (inVisibleViewport(cx, sp.y)) { visCounts.lakes++; visCounts.total++; }
      drawStackedText(lines, cx, ty, lineH, font, '#0b4f8c');
    }
  }

  // 3) PLANINSKI VRHOVI (Strictly visible ONLY up to 2 km scale! Classic alpine umber ink, zero stroke)
  if (st.showPeaks && rawPeaks.length) {
    rawPeaks.sort((a, b) =>
      ((b.eleNum ?? -1) - (a.eleNum ?? -1)) ||
      (a.rank - b.rank) ||
      a.dedupeKey.localeCompare(b.dedupeKey)
    );
    const dedupedPeaks = HikeMath.dedupeViewportFeatures(rawPeaks, 20);
    const peaks = HikeMath.filterAlpTopoPeaksByScale(dedupedPeaks, sc.meters);

    for (let i = 0; i < peaks.length; i++) {
      const pk = peaks[i];
      const arm = pk.isTier1 ? st.peakArm1 : st.peakArm2;
      if (!canPlace(pk.x - arm, pk.y - arm, arm * 2, arm * 2, 4)) continue;
      const symIdx = reserveBox(pk.x - arm, pk.y - arm, arm * 2, arm * 2);

      const pxSz = pk.isTier1 ? st.peakTier1Px : st.peakTier2Px;
      const nameFont = '600 ' + pxSz + 'px ' + G_AT_FONT;
      const eleFont = '500 ' + (Math.round((pxSz - 0.6) * 10) / 10) + 'px ' + G_AT_FONT;
      const lineH = Math.ceil(pxSz * 1.15);
      let lines, maxW;
      const lineFonts = [];
      const lineCols = [];
      if (pk.nm) {
        const mName = gAtMeasureCached(ctx, nameFont, pk.nm, 14);
        lines = mName.lines.slice();
        maxW = mName.maxW;
        for (let li = 0; li < lines.length; li++) {
          lineFonts.push(nameFont);
          lineCols.push('#3b1d0c');
        }
      } else {
        lines = [];
        maxW = 0;
      }
      if (pk.eleNum != null) {
        const eleTxt = pk.eleNum + ' m';
        const mEle = gAtMeasureCached(ctx, eleFont, eleTxt, 0);
        lines.push(eleTxt);
        lineFonts.push(eleFont);
        lineCols.push('#542d16');
        if (mEle.maxW > maxW) maxW = mEle.maxW;
      }

      const pos = lines.length ? placeAroundPoint(pk.x, pk.y, arm, maxW, lines.length * lineH, symIdx, Math.max(6, basePad - 2), pk.dedupeKey) : null;
      if (!pos) {
        boxes.pop();
        continue;
      }
      if (inVisibleViewport(pk.x, pk.y)) {
        drawnSlots[pk.dedupeKey] = { slot: pos.slot, pxSz, cls: 'peak' };
        visCounts.peaks++;
        visCounts.total++;
      }

      if (pk.x >= -16 && pk.x <= W + 16 && pk.y >= -16 && pk.y <= H + 16) {
        const px = snapPx(pk.x), py = snapPx(pk.y);
        ctx.save();
        ctx.strokeStyle = '#3b1d0c';
        ctx.lineWidth = pk.isTier1 ? 1.65 : 1.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px - arm, py - arm); ctx.lineTo(px + arm, py + arm);
        ctx.moveTo(px + arm, py - arm); ctx.lineTo(px - arm, py + arm);
        ctx.stroke();
        ctx.restore();
      }

      drawStackedText(lines, pos.cx, pos.ty, lineH, nameFont, lineCols, lineFonts);
    }
  }

  // 3b) ZASEOCI & NASELJA (Hamlets & Suburbs — strictly <= 1 km scale, placed after peaks!)
  const secondaryPlaces = filteredPlaces.filter(p => p.prio >= 6 && p.prio <= 7);
  drawPlaceGroup(secondaryPlaces);

  // 4) PLANINARSKI & OPĆI POI (<= 1 km major hiking POIs; <= 500 m larger symbols!)
  if (st.showPois && rawPois.length) {
    const poiGroup = (it) => {
      if (it.nm && it.cat.rank >= 4) return 4;
      if (it.nm) return 3;
      if (it.cat.rank >= 4) return 2;
      return 1;
    };
    rawPois.sort((a, b) => (poiGroup(b) - poiGroup(a)) || (b.cat.rank - a.cat.rank) || a.dedupeKey.localeCompare(b.dedupeKey));
    const pois = HikeMath.dedupeViewportFeatures(rawPois, 18);

    for (let i = 0; i < pois.length; i++) {
      const it = pois[i];
      const isMajorHike = it.cat.rank >= 4;
      const iconSz = isMajorHike ? st.poiMajorIcon : (it.cat.rank >= 2 ? st.poiMedIcon : st.poiMinorIcon);
      const half = iconSz * 0.5;
      if (!canPlace(it.x - half, it.y - half, iconSz, iconSz, 4)) continue;
      const symIdx = reserveBox(it.x - half, it.y - half, iconSz, iconSz);
      if (it.x >= -24 && it.x <= W + 24 && it.y >= -24 && it.y <= H + 24) {
        gAtDrawPoiIcon(ctx, it.cat.key, snapPx(it.x), snapPx(it.y), iconSz);
      }
      if (inVisibleViewport(it.x, it.y)) { visCounts.pois++; visCounts.total++; }

      const skipDupLakeNm = it.nm && drawnLakeLabels.some(l =>
        l.norm === it.nm.toLowerCase() && Math.hypot(l.x - it.x, l.y - it.y) < 110
      );
      if (it.nm && !skipDupLakeNm) {
        const pxSz = isMajorHike ? st.poiMajorPx : st.poiMinorPx;
        const font = '500 ' + pxSz + 'px ' + G_AT_FONT;
        const lineH = Math.ceil(pxSz * 1.15);
        const { lines, maxW } = gAtMeasureCached(ctx, font, it.nm, 16);
        const col = (it.cat.key === 'izvor' || it.cat.key === 'vodopad')
          ? '#0b4f8c'
          : ((it.cat.key === 'planinarski_dom' || it.cat.key === 'planinarska_koliba') ? '#5c260e' : '#222b33');
        const pos = placeAroundPoint(it.x, it.y, half, maxW, lines.length * lineH, symIdx, 5, it.dedupeKey);
        if (pos) drawStackedText(lines, pos.cx, pos.ty, lineH, font, col);
      }
    }
  }

  // 5) LOKALITETI (<= 200 m only, subtle italic warm umber, zero stroke)
  const locPlaces = filteredPlaces.filter(p => p.prio > 7);
  if (locPlaces.length) {
    const font = 'italic 500 ' + st.localityPx + 'px ' + G_AT_WATER_FONT;
    const lineH = Math.ceil(st.localityPx * 1.15);
    for (let i = 0; i < locPlaces.length; i++) {
      const p = locPlaces[i];
      const { lines, maxW } = gAtMeasureCached(ctx, font, p.lbl, 15);
      const totH = lines.length * lineH;
      if (!canPlace(p.x - maxW / 2, p.y - totH / 2, maxW, totH, 6)) continue;
      reserveBox(p.x - maxW / 2, p.y - totH / 2, maxW, totH);
      drawStackedText(lines, p.x, p.y - totH / 2, lineH, font, '#59462d');
    }
  }

  // 6) RIJEKE & POTOCI (<= 2 km rivers, <= 500 m streams; Noto Serif italic cobalt, zero stroke)
  if (rawRivers.length) {
    rawRivers.sort((a, b) =>
      ((b.isRiver ? 1 : 0) - (a.isRiver ? 1 : 0)) ||
      (b.tileLen - a.tileLen) ||
      a.nm.localeCompare(b.nm)
    );
    const placedByName = new Map();
    for (let i = 0; i < rawRivers.length; i++) {
      const rv = rawRivers[i];
      const key = rv.nm.toLowerCase();
      const prevs = placedByName.get(key) || [];
      if (prevs.some(p => Math.hypot(p.x - rv.x, p.y - rv.y) < 190)) continue;
      const pxSz = rv.isRiver ? st.riverPx : st.streamPx;
      const font = (rv.isRiver ? 'italic 600 ' : 'italic 500 ') + pxSz + 'px ' + G_AT_WATER_FONT;
      const { maxW: tw } = gAtMeasureCached(ctx, font, rv.nm, 0);
      const th = Math.ceil(pxSz * 1.15);
      if (!canPlace(rv.x - tw / 2, rv.y - th / 2, tw, th, Math.max(6, basePad * 0.7))) continue;
      reserveBox(rv.x - tw / 2, rv.y - th / 2, tw, th);
      prevs.push({ x: rv.x, y: rv.y });
      placedByName.set(key, prevs);
      if (inVisibleViewport(rv.x, rv.y)) { visCounts.rivers++; visCounts.total++; }

      if (rv.x >= -100 && rv.x <= W + 100 && rv.y >= -40 && rv.y <= H + 40) {
        ctx.save();
        ctx.translate(snapPx(rv.x), snapPx(rv.y));
        ctx.rotate(rv.angleRad);
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = rv.isRiver ? '#0d5696' : '#1565a8';
        ctx.fillText(rv.nm, 0, 0);
        ctx.restore();
      }
    }
  }

  // 7) 100m IZOHIPSE BROJEVI (<= 500 m only, warm alpine umber, zero stroke)
  if (st.showContourLabels && contourEntries.length) {
    const font = '600 ' + st.contourPx + 'px ' + G_AT_FONT;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const th = Math.ceil(st.contourPx * 1.1);
    for (let ei = 0; ei < contourEntries.length; ei++) {
      const lbs = contourEntries[ei].contourLabels;
      for (let i = 0; i < lbs.length; i++) {
        const lb = lbs[i];
        const sp = projectLL(lb.lat, lb.lon);
        if (sp.x < 14 || sp.x > W - 14 || sp.y < 14 || sp.y > H - 14) continue;
        const txt = String(lb.elev);
        const { maxW: tw } = gAtMeasureCached(ctx, font, txt, 0);
        if (!canPlace(sp.x - tw / 2, sp.y - th / 2, tw, th, 8)) continue;
        reserveBox(sp.x - tw / 2, sp.y - th / 2, tw, th);
        ctx.save();
        ctx.translate(snapPx(sp.x), snapPx(sp.y));
        ctx.rotate(lb.angleRad);
        ctx.fillStyle = '#6e4e1f';
        ctx.fillText(txt, 0, 0);
        ctx.restore();
      }
    }
  }

  window.__alpTopoLabelStats = {
    z: +curZ.toFixed(2),
    scaleM: sc.meters,
    cityPx: st.cityPx,
    townPx: st.townPx,
    villagePx: st.villagePx,
    hamletPx: st.hamletPx,
    peakTier1Px: st.peakTier1Px,
    peakTier2Px: st.peakTier2Px,
    counts: visCounts,
    slots: drawnSlots
  };
}

const AlpTopoLayer = L.GridLayer.extend({
  initialize(options) {
    L.GridLayer.prototype.initialize.call(this, options);
    this._tileData = new Map();
    this._contourLabelCache = new Map();
    this._activeTokens = new Map();
    this._lakeGeoClusters = new Map();
    this._slotMemory = new Map();
    this._lastSlotZ = null;
    this._dragging = false;
    this._zoomAnimating = false;
    this._lblZoom = null;
    this._lblOrigin = null;
    this._lblPadX = 0;
    this._lblPadY = 0;
    this._lblTopLeftLL = null;
    this._fetchingVec = new Set();
    this._labelCvs = null;
    this._labelRaf = 0;
  },

  _updateLabelTransform(center, zoom) {
    const m = this._map;
    const cvs = this._labelCvs;
    if (!m || !cvs || !this._lblTopLeftLL || this._lblZoom == null) return;
    const scale = m.getZoomScale(zoom, this._lblZoom);
    const newTopLeft = m.project(this._lblTopLeftLL, zoom).subtract(m._getNewPixelOrigin(center, zoom));
    L.DomUtil.setTransform(cvs, newTopLeft, scale);
  },

  _renderLabelsNow() {
    if (this._labelRaf) { cancelAnimationFrame(this._labelRaf); this._labelRaf = 0; }
    if (!this._map || !this._labelCvs || this._zoomAnimating) return;
    gAtRenderViewportLabels(this);
  },

  _scheduleLabelDraw() {
    if (!this._map || !this._labelCvs || this._zoomAnimating || this._dragging) return;
    if (this._labelRaf) return;
    this._labelRaf = requestAnimationFrame(() => {
      this._labelRaf = 0;
      if (!this._zoomAnimating && !this._dragging) gAtRenderViewportLabels(this);
    });
  },

  onAdd(map) {
    L.GridLayer.prototype.onAdd.call(this, map);
    if (typeof document !== 'undefined' && document.body) document.body.classList.add('alptopo-on');
    const pane = map.getPanes().overlayPane;
    const cvs = document.createElement('canvas');
    cvs.className = 'alptopo-labels leaflet-zoom-animated';
    cvs.style.position = 'absolute';
    cvs.style.top = '0';
    cvs.style.left = '0';
    cvs.style.transformOrigin = '0 0';
    cvs.style.pointerEvents = 'none';
    cvs.style.zIndex = '350';
    pane.appendChild(cvs);
    this._labelCvs = cvs;

    this._abortStaleZoomTokens = (targetZoom) => {
      const tz = Math.round(Number(targetZoom));
      let killed = 0;
      for (const [tk, tok] of this._activeTokens.entries()) {
        if (tok && tok.alive && Number.isFinite(tz) && tok.z !== tz) {
          tok.alive = false;
          if (tok.ctrl) { try { tok.ctrl.abort(); } catch (e) {} }
          this._activeTokens.delete(tk);
          killed++;
        }
      }
      if (killed > 0) {
        gAtDbgState.aborted += killed;
        gAtPurgeDeadTileWork();
        if (typeof gVecFetchPool !== 'undefined' && gVecFetchPool.purgeDead) gVecFetchPool.purgeDead();
        if (gAtDemFetchPool && gAtDemFetchPool.purgeDead) gAtDemFetchPool.purgeDead();
      }
    };

    this._onMapMoveStart = () => { this._dragging = true; };
    this._onMapMove = () => {
      // Labels live inside overlayPane with a 25% pre-rendered margin around all 4 sides, so they
      // ride on mapPane's GPU translate3d with 0.0px lag. Only re-render mid-drag if panning past 72% of buffer.
      if (this._zoomAnimating || !this._lblOrigin) return;
      const curTL = map.containerPointToLayerPoint([0, 0]);
      const origOffsetX = (this._lblMinCX != null) ? -this._lblMinCX : this._lblPadX;
      const origOffsetY = (this._lblMinCY != null) ? -this._lblMinCY : this._lblPadY;
      const dx = Math.abs(curTL.x - (this._lblOrigin.x + origOffsetX));
      const dy = Math.abs(curTL.y - (this._lblOrigin.y + origOffsetY));
      if (dx > Math.max(48, this._lblPadX * 0.72) || dy > Math.max(48, this._lblPadY * 0.72)) {
        this._renderLabelsNow();
      }
    };
    this._onMapMoveEnd = () => {
      this._dragging = false;
      if (!this._zoomAnimating) this._renderLabelsNow();
    };
    this._onMapZoomAnim = (e) => {
      this._zoomAnimating = true;
      if (this._labelRaf) { cancelAnimationFrame(this._labelRaf); this._labelRaf = 0; }
      this._abortStaleZoomTokens(e.zoom);
      this._updateLabelTransform(e.center, e.zoom);
    };
    this._onMapZoom = () => {
      // Live continuous pinch-zoom (touchZoom): keep labels 100% locked to map geometry
      if (!this._zoomAnimating) {
        this._updateLabelTransform(map.getCenter(), map.getZoom());
      }
    };
    this._onMapZoomEnd = () => {
      this._zoomAnimating = false;
      this._dragging = false;
      this._abortStaleZoomTokens(map.getZoom());
      // Synchronous snap back to scale 1.0 in the exact same frame Leaflet removes .leaflet-zoom-anim
      this._renderLabelsNow();
    };
    this._onMapViewReset = () => {
      this._zoomAnimating = false;
      this._renderLabelsNow();
    };
    this._onTileUnload = (ev) => {
      if (ev && ev.coords) {
        const tk = this._tileCoordsToKey(ev.coords);
        this._tileData.delete(tk);
        const tok = this._activeTokens.get(tk);
        if (tok) {
          tok.alive = false;
          if (tok.ctrl) { try { tok.ctrl.abort(); } catch (e) {} }
          gAtDbgState.aborted++;
          this._activeTokens.delete(tk);
        }
        gAtPurgeDeadTileWork();
        if (typeof gVecFetchPool !== 'undefined' && gVecFetchPool.purgeDead) gVecFetchPool.purgeDead();
        if (gAtDemFetchPool && gAtDemFetchPool.purgeDead) gAtDemFetchPool.purgeDead();
      }
      // Explicitly release GPU IOSurface backing store on iOS Safari to stay well below WebKit's canvas cap
      if (ev && ev.tile && ev.tile.tagName === 'CANVAS') {
        gAtReleaseCanvas(ev.tile);
      }
    };
    map.on('movestart', this._onMapMoveStart);
    map.on('move', this._onMapMove);
    map.on('moveend', this._onMapMoveEnd);
    map.on('zoomanim', this._onMapZoomAnim);
    map.on('zoom', this._onMapZoom);
    map.on('zoomend', this._onMapZoomEnd);
    map.on('viewreset resize', this._onMapViewReset);
    this.on('tileunload', this._onTileUnload);
    // Eagerly index offline MVT cache keys on layer mount for instant offline ancestor overzoom
    if ('caches' in window && typeof gMvtEnsureIndex === 'function' && typeof G_MVT_CACHE_NAME !== 'undefined') {
      caches.open(G_MVT_CACHE_NAME).then(c => gMvtEnsureIndex(c)).catch(() => {});
    }
    gAtFontReady.then(() => this._scheduleLabelDraw());
    this._renderLabelsNow();
  },

  onRemove(map) {
    if (typeof document !== 'undefined' && document.body) document.body.classList.remove('alptopo-on');
    if (this._labelRaf) { cancelAnimationFrame(this._labelRaf); this._labelRaf = 0; }
    if (this._onMapMoveStart) map.off('movestart', this._onMapMoveStart);
    if (this._onMapMove) map.off('move', this._onMapMove);
    if (this._onMapMoveEnd) map.off('moveend', this._onMapMoveEnd);
    if (this._onMapZoomAnim) map.off('zoomanim', this._onMapZoomAnim);
    if (this._onMapZoom) map.off('zoom', this._onMapZoom);
    if (this._onMapZoomEnd) map.off('zoomend', this._onMapZoomEnd);
    if (this._onMapViewReset) map.off('viewreset resize', this._onMapViewReset);
    if (this._onTileUnload) this.off('tileunload', this._onTileUnload);
    if (this._labelCvs) {
      gAtReleaseCanvas(this._labelCvs);
      if (this._labelCvs.parentNode) this._labelCvs.parentNode.removeChild(this._labelCvs);
    }
    this._labelCvs = null;
    this._zoomAnimating = false;
    this._lblTopLeftLL = null;
    this._lblOrigin = null;
    this._lblZoom = null;
    this._tileData.clear();
    for (const tok of this._activeTokens.values()) {
      tok.alive = false;
      if (tok.ctrl) { try { tok.ctrl.abort(); } catch (e) {} }
    }
    this._activeTokens.clear();
    gAtPurgeDeadTileWork();
    if (typeof gVecFetchPool !== 'undefined' && gVecFetchPool.purgeDead) gVecFetchPool.purgeDead();
    if (gAtDemFetchPool && gAtDemFetchPool.purgeDead) gAtDemFetchPool.purgeDead();
    if (this._lakeGeoClusters) this._lakeGeoClusters.clear();
    if (this._slotMemory) this._slotMemory.clear();
    if (this._fetchingVec) this._fetchingVec.clear();
    L.GridLayer.prototype.onRemove.call(this, map);
  },

  createTile(coords, done) {
    const tStart = performance.now();
    const cvs = document.createElement('canvas');
    cvs.width = 256;
    cvs.height = 256;
    cvs.style.width = '256px';
    cvs.style.height = '256px';
    const tileKey = this._tileCoordsToKey(coords);
    const prevTok = this._activeTokens.get(tileKey);
    if (prevTok) {
      prevTok.alive = false;
      if (prevTok.ctrl) { try { prevTok.ctrl.abort(); } catch (e) {} }
    }
    const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const tileTok = { alive: true, z: coords.z, ctrl };
    this._activeTokens.set(tileKey, tileTok);
    const isAlive = () => !!(this._map && tileTok.alive && !(ctrl && ctrl.signal.aborted));
    const signal = ctrl ? ctrl.signal : null;
    let doneCalled = false;
    const finishDone = () => {
      if (!doneCalled) {
        doneCalled = true;
        done(null, cvs);
      }
    };

    // Priority = squared tile distance from current viewport center (center tiles paint FIRST!)
    let tilePrio = 50;
    if (this._map) {
      const c = this._map.getCenter();
      const n = Math.pow(2, coords.z);
      const cx = ((c.lng + 180) / 360) * n;
      const lr = Math.max(-85.0511, Math.min(85.0511, c.lat)) * Math.PI / 180;
      const cy = (1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n;
      const dx = (coords.x + 0.5) - cx;
      const dy = (coords.y + 0.5) - cy;
      tilePrio = dx * dx + dy * dy;
    }

    const z = coords.z;
    const dpr = gAtGetTileDpr();
    const latRad = gAtTileCenterLat(z, coords.y);
    const { contourSig } = gAtGetContourSig(z, latRad, null);

    // 0) Fast-path RAM LRU cache: instant 0ms Alpska Topo paint!
    const cachedBase = gAtLookupBaseTileCanvas(z, coords.x, coords.y, dpr, null);
    if (cachedBase) {
      cvs.width = cachedBase.width;
      cvs.height = cachedBase.height;
      const c2 = cvs.getContext('2d');
      if (c2) c2.drawImage(cachedBase, 0, 0);
      cvs.dataset.atStage = 'full';
      const cachedCL = this._contourLabelCache ? this._contourLabelCache.get(tileKey) : null;
      if (cachedCL && !this._tileData.has(tileKey)) {
        this._tileData.set(tileKey, { tileZ: z, srcZ: Math.min(z, 14), srcX: coords.x >> Math.max(0, z - 14), srcY: coords.y >> Math.max(0, z - 14), decoded: null, contourLabels: cachedCL });
        if (!this._zoomAnimating && !this._dragging) this._scheduleLabelDraw();
      }
      gAtReportDebug('CACHE', 'RAM', z, coords.x, coords.y, performance.now() - tStart);
      finishDone();
      return cvs;
    }

    // 0.5) Instant 0ms scaled preview from already-rendered child (zoom-out!) or ancestor (zoom-in!) Alpska Topo tiles.
    // Guarantees ZERO gray strips AND ZERO plain-vector flash while native tile decodes!
    const hasPreview = gAtBlitCachedPreview(cvs, z, coords.x, coords.y, dpr);
    if (hasPreview) {
      cvs.dataset.atStage = 'preview';
      finishDone();
    }

    (async () => {
      try {
        // 1) Persistent Rendered Tile Cache (hike-alptopo-rendered-v1): ~5ms paint with 0ms CPU hillshade/contours!
        const persistedHit = await gAtLookupPersistentRenderedTile(z, coords.x, coords.y, contourSig, cvs);
        if (!isAlive()) { finishDone(); return; }
        if (persistedHit) {
          cvs.dataset.atStage = 'full';
          gAtStoreBaseTileCanvas(z, coords.x, coords.y, dpr, null, cvs, false);
          gAtReportDebug('CACHE', 'RENDERED', z, coords.x, coords.y, performance.now() - tStart);
          finishDone();
          // Quietly hydrate vector data from cache for crisp viewport labels (never blocks tile visibility!)
          const lblTryZ = Math.min(z, G_AT_VEC_SOURCE.maxzoom);
          const lblX = coords.x >> (z - lblTryZ);
          const lblY = coords.y >> (z - lblTryZ);
          const cachedCL = this._contourLabelCache ? this._contourLabelCache.get(tileKey) : null;
          gVecFetchDecodedTile(lblTryZ, lblX, lblY, true, 0, { isAlive, signal }).then(dec => {
            if (!dec || !isAlive()) return;
            this._tileData.set(tileKey, { tileZ: z, srcZ: lblTryZ, srcX: lblX, srcY: lblY, decoded: dec, contourLabels: cachedCL || null });
            if (!this._zoomAnimating && !this._dragging) this._scheduleLabelDraw();
          }).catch(() => {});
          return;
        }

        // 2) Cache-First Vector MVT + Terrarium DEM strategy (never blocks 5s on flaky LTE when cached ancestor exists!)
        const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
        const tryZ = Math.min(z, G_AT_VEC_SOURCE.maxzoom);
        let srcZ = tryZ, srcX = coords.x >> (z - tryZ), srcY = coords.y >> (z - tryZ);

        let vecSrc = '';
        let demSrc = '';
        const onVecSrc = (s) => { if (s === 'NETWORK' || !vecSrc) vecSrc = s; };
        const onDemSrc = (s) => { if (s === 'NETWORK' || !demSrc) demSrc = s; };

        if ('caches' in window && typeof gMvtEnsureIndex === 'function' && !gMvtIdxReady && typeof G_MVT_CACHE_NAME !== 'undefined') {
          try { await gMvtEnsureIndex(await caches.open(G_MVT_CACHE_NAME)); } catch (e) {}
          if (!isAlive()) { finishDone(); return; }
        }

        const exactSfx = '/' + tryZ + '/' + srcX + '/' + srcY + '.pbf';
        const hasExactCache = (typeof gVecDecodedCache !== 'undefined' && gVecDecodedCache.has(tryZ + '/' + srcX + '/' + srcY))
          || (typeof gMvtSuffixUrlMap !== 'undefined' && gMvtSuffixUrlMap.has(exactSfx));
        let cachedAnc = null;
        if (!hasExactCache && tryZ > G_AT_VEC_SOURCE.minzoom && typeof gMvtSuffixUrlMap !== 'undefined') {
          for (let az = tryZ - 1; az >= G_AT_VEC_SOURCE.minzoom; az--) {
            const ax = coords.x >> (z - az);
            const ay = coords.y >> (z - az);
            if (gVecDecodedCache.has(az + '/' + ax + '/' + ay) || gMvtSuffixUrlMap.has('/' + az + '/' + ax + '/' + ay + '.pbf')) {
              cachedAnc = { z: az, x: ax, y: ay };
              break;
            }
          }
        }

        const strategy = (typeof HikeMath !== 'undefined' && HikeMath.resolveTileLoadStrategy)
          ? HikeMath.resolveTileLoadStrategy({ zoom: z, vecMaxZ: G_AT_VEC_SOURCE.maxzoom, isOffline, hasExactCache, hasAncestorCache: !!cachedAnc })
          : { mode: hasExactCache ? 'exact-cache' : (isOffline ? 'ancestor-cache' : 'network'), paintAncestorFirst: !hasExactCache && !!cachedAnc, allowNetwork: !isOffline, networkTimeoutMs: cachedAnc ? 2200 : 5500 };

        // Start DEM relief + contours in parallel with vector fetch (Cache-First + fast neighbor cap!)
        let demDone = false;
        let demResult = null;
        const demPromise = gAtBuildTileDemInfo(z, coords.x, coords.y, null, isAlive, tilePrio + 0.5, signal, onDemSrc)
          .then(res => { demDone = true; demResult = res; return res; });

        const vecPromise = (async () => {
          let dec = null;
          if (strategy.paintAncestorFirst && cachedAnc) {
            // Instant cache-first overzoom from downloaded ancestor (e.g. Brzo Z13 viewed at Z14 -> 0ms wait!)
            dec = await gVecFetchDecodedTile(cachedAnc.z, cachedAnc.x, cachedAnc.y, true, 0, { isAlive, signal, priority: tilePrio, onSource: onVecSrc });
            if (dec) { srcZ = cachedAnc.z; srcX = cachedAnc.x; srcY = cachedAnc.y; }
          }
          if (!dec) {
            dec = await gVecFetchDecodedTile(srcZ, srcX, srcY, !strategy.allowNetwork, strategy.networkTimeoutMs || 5500, { isAlive, signal, priority: tilePrio, onSource: onVecSrc });
          }
          if (!dec && tryZ > G_AT_VEC_SOURCE.minzoom) {
            for (let az = tryZ - 1; az >= G_AT_VEC_SOURCE.minzoom; az--) {
              const ax = coords.x >> (z - az);
              const ay = coords.y >> (z - az);
              const hit = await gVecFetchDecodedTile(az, ax, ay, true, 0, { isAlive, signal, priority: tilePrio, onSource: onVecSrc });
              if (hit) { dec = hit; srcZ = az; srcX = ax; srcY = ay; break; }
            }
          }
          if (dec && isAlive()) {
            this._tileData.set(tileKey, { tileZ: z, srcZ, srcX, srcY, decoded: dec, contourLabels: null });
            if (!this._zoomAnimating) this._scheduleLabelDraw();
          }
          return dec;
        })();

        const decoded = await vecPromise;
        if (!isAlive()) { finishDone(); return; }

        const dz = z - srcZ;
        const scale = Math.pow(2, dz);
        const subX = coords.x - (srcX << dz);
        const subY = coords.y - (srcY << dz);

        // Progressive Phase 1: ONLY paint vector-only fallback if we have NO Alpska Topo preview yet
        // AND DEM still isn't ready after 320ms (prevents flashing flat "plain vector" during zoom-out!)
        if (z >= 7 && !demDone && decoded && !hasPreview) {
          await Promise.race([demPromise, new Promise(r => setTimeout(r, 320))]);
          if (!isAlive()) { finishDone(); return; }
          if (!demDone) {
            await gAtEnqueueTileWork(() => {
              if (!demDone) {
                gAtDrawBaseTileCanvas(cvs, decoded, null, scale, subX * 256, subY * 256, z, dpr);
                cvs.dataset.atStage = 'vec';
                finishDone();
              }
            }, isAlive, tilePrio);
            if (!isAlive()) { finishDone(); return; }
          }
        }

        // Phase 2: Composite full alpine DEM relief + contours cleanly in-place
        const demInfo = demDone ? demResult : await demPromise;
        if (!isAlive()) { finishDone(); return; }

        // Never destroy a crisp Alpska Topo parent/child preview if BOTH vector and DEM failed!
        if (!decoded && !demInfo) {
          gAtReportDebug('ERROR', hasPreview ? 'PREVIEW' : 'MISS', z, coords.x, coords.y, performance.now() - tStart);
          finishDone();
          return;
        }

        const isFullTile = Boolean(decoded && (z < 7 || demInfo));
        const isNativeExactVec = (srcZ === tryZ);
        const canPersist = Boolean(decoded && isNativeExactVec && (z < 7 || (demInfo && demInfo.complete !== false)));

        await gAtEnqueueTileWork(() => {
          gAtDrawBaseTileCanvas(cvs, decoded, demInfo, scale, subX * 256, subY * 256, z, dpr);
          cvs.dataset.atStage = isFullTile ? 'full' : (demInfo ? 'dem' : 'vec');
          if (isFullTile) {
            gAtStoreBaseTileCanvas(z, coords.x, coords.y, dpr, null, cvs, canPersist);
          }
        }, isAlive, tilePrio + 0.25);
        if (!isAlive()) { finishDone(); return; }

        const combinedSrc = (vecSrc === 'NETWORK' || demSrc === 'NETWORK')
          ? 'NETWORK'
          : ((decoded || demInfo) ? 'CACHE' : 'ERROR');
        const kindTag = isFullTile ? (isNativeExactVec ? 'FULL' : 'ANC') : (demInfo ? 'DEM' : 'VEC');
        gAtReportDebug(combinedSrc, kindTag, z, coords.x, coords.y, performance.now() - tStart);
        finishDone();

        // Quiet background upgrade when we painted fast from a cached ancestor (e.g. Z13 -> Z14) while online
        if (strategy.mode === 'ancestor-then-upgrade' && srcZ < tryZ && navigator.onLine !== false) {
          const exX = coords.x >> (z - tryZ);
          const exY = coords.y >> (z - tryZ);
          gVecFetchDecodedTile(tryZ, exX, exY, false, strategy.networkTimeoutMs || 2200, { isAlive, signal, priority: tilePrio + 25 }).then(async (upDec) => {
            if (!upDec || !isAlive()) return;
            const uDz = z - tryZ;
            const uScale = Math.pow(2, uDz);
            const uSubX = coords.x - (exX << uDz);
            const uSubY = coords.y - (exY << uDz);
            await gAtEnqueueTileWork(() => {
              gAtDrawBaseTileCanvas(cvs, upDec, demInfo, uScale, uSubX * 256, uSubY * 256, z, dpr);
              cvs.dataset.atStage = (demInfo || z < 7) ? 'full' : 'vec';
              gAtStoreBaseTileCanvas(z, coords.x, coords.y, dpr, null, cvs, Boolean(z < 7 || (demInfo && demInfo.complete !== false)));
            }, isAlive, tilePrio + 25);
            if (isAlive()) {
              const cur = this._tileData.get(tileKey);
              this._tileData.set(tileKey, { tileZ: z, srcZ: tryZ, srcX: exX, srcY: exY, decoded: upDec, contourLabels: cur ? cur.contourLabels : null });
              if (!this._zoomAnimating && !this._dragging) this._scheduleLabelDraw();
            }
          }).catch(() => {});
        }

        // If LTE/429 caused a missing vector or incomplete DEM on a still-visible tile, schedule one calm recovery retry
        const needsRecovery = (!decoded || (z >= 7 && (!demInfo || demInfo.complete === false))) && navigator.onLine !== false;
        if (needsRecovery) {
          setTimeout(async () => {
            if (!isAlive() || navigator.onLine === false) return;
            try {
              const rDec = decoded || await gVecFetchDecodedTile(srcZ, srcX, srcY, false, 5500, { isAlive, signal, priority: tilePrio + 15 });
              if (!isAlive()) return;
              const rDem = (demInfo && demInfo.complete !== false)
                ? demInfo
                : await gAtBuildTileDemInfo(z, coords.x, coords.y, null, isAlive, tilePrio + 15, signal);
              if (!isAlive()) return;
              if (rDec || rDem) {
                await gAtEnqueueTileWork(() => {
                  gAtDrawBaseTileCanvas(cvs, rDec || decoded, rDem || demInfo, scale, subX * 256, subY * 256, z, dpr);
                  cvs.dataset.atStage = ((rDem || demInfo) || z < 7) ? 'full' : 'vec';
                  if ((rDec || decoded) && (z < 7 || (rDem && rDem.complete !== false))) {
                    gAtStoreBaseTileCanvas(z, coords.x, coords.y, dpr, null, cvs, isNativeExactVec);
                  }
                }, isAlive, tilePrio + 15);
              }
            } catch (e) {}
          }, 1600);
        }

        // Convert contour labels to geographic coords for crisp overlay rendering
        let contourLabels = null;
        if (demInfo && demInfo.contours && demInfo.contours.labels && demInfo.contours.labels.length) {
          const denom = demInfo.cCols - 1;
          contourLabels = demInfo.contours.labels.map(lb => {
            const ll = gAtTileFracToLatLng(z, coords.x + lb.x / denom, coords.y + lb.y / denom);
            return { lat: ll[0], lon: ll[1], angleRad: lb.angleRad, elev: lb.elev };
          });
        }

        if (contourLabels && this._contourLabelCache) {
          if (this._contourLabelCache.size > 400) {
            const firstK = this._contourLabelCache.keys().next().value;
            if (firstK !== undefined) this._contourLabelCache.delete(firstK);
          }
          this._contourLabelCache.set(tileKey, contourLabels);
        }

        if (this._map) {
          this._tileData.set(tileKey, {
            tileZ: z, srcZ, srcX, srcY, decoded, contourLabels
          });
          if (!this._zoomAnimating && !this._dragging) this._scheduleLabelDraw();
        }
      } catch (e) {
        if (isAlive()) gAtReportDebug('ERROR', 'EXC', z, coords.x, coords.y, performance.now() - tStart);
      }
      finishDone();
    })();
    return cvs;
  }
});

const alptopo = new AlpTopoLayer({
  maxZoom: 19,
  maxNativeZoom: 18,
  updateWhenIdle: false,
  updateWhenZooming: false,
  keepBuffer: 2,
  className: 'alptopo-grid',
  attribution: 'Alpska Topo · © OpenFreeMap · © OSM · AWS Terrarium DEM'
});
