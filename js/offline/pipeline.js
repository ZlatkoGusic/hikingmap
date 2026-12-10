// ViaPeak — Offline Maps 3-Phase Adaptive Alpska Topo Download Pipeline (Nivo 2)
import {
  G_OFF_VEC_CONC,
  G_OFF_VEC_MIN_CONC,
  G_OFF_DEM_CONC,
  G_OFF_DEM_MIN_CONC,
  G_OFF_REPAIR_ROUNDS,
  getOffDemUrl,
  getOffMvtCacheName,
  getOffDemCacheName,
  offState,
  offMvtCanonKey,
  offDemCanonKey,
  offIsValidTileRes
} from './state.js';
import {
  offExtractOfmVer,
  offFormatVerDate
} from './storage.js';
import {
  offSleepCancellable,
  offFetchWithRetry,
  offCacheAlpFontsAndStyle
} from './fetch.js';

// High-speed adaptive Alpska Topo pipeline: 6 MVT / 8 DEM parallel workers, O(1) cache skip, 429/503 adaptive throttle, live speed & ETA
export async function offRunAlpTopoPipeline(bbox, presetId, opts = {}) {
  const hm = globalThis.HikeMath;
  const forceUpdate = !!opts.forceUpdate;
  const ctrlSet = opts.ctrlSet || offState.dlCtrls;
  const isCancelled = opts.isCancelled || (() => offState.dlCancel);
  const onProgress = opts.onProgress || (() => {});

  const plan = hm.planAlpTopoCountryDownload({ id: opts.id || 'pack', name: opts.name || 'Alpska Topo', bbox }, { preset: presetId || 'full' });
  const vecJobs = hm.enumerateBboxTiles(bbox, plan.vecMinZ, plan.vecMaxZ);
  const demJobs = hm.enumerateBboxTilesWithHalo(bbox, plan.demMinZ, plan.demMaxZ, plan.demHalo);
  const total = vecJobs.length + demJobs.length;
  let done = 0, fail = 0, cachedSkipped = 0, netDone = 0, retries429 = 0;
  let ver = offState.latestVer || 'live';

  const tpl = await globalThis.gGetOpenFreeMapTileTemplate();
  ver = offExtractOfmVer(tpl) || offState.latestVer || 'live';
  if (ver && ver !== 'live') { offState.latestVer = ver; offState.latestDateTxt = offFormatVerDate(ver); }

  let mvtCache = null, demCache = null;
  try {
    if ('caches' in window) {
      mvtCache = await caches.open(getOffMvtCacheName());
      demCache = await caches.open(getOffDemCacheName());
    }
  } catch (e) {}

  const rateSamples = [{ t: Date.now(), n: 0 }];
  const recordNetTile = () => {
    netDone++;
    rateSamples.push({ t: Date.now(), n: netDone });
    if (rateSamples.length > 140) rateSamples.shift();
  };

  let lastPaint = 0;
  const emit = (phase, activeCtrl, force = false) => {
    const now = Date.now();
    if (force || now - lastPaint > 160 || done >= total) {
      lastPaint = now;
      const rem = Math.max(0, total - done);
      const rate = hm.calcDownloadRateAndEta(rateSamples, rem, 6000);
      onProgress({
        phase,
        done,
        total,
        fail,
        cachedSkipped,
        netDone,
        retries429,
        throttled: activeCtrl ? activeCtrl.isThrottled(now) : false,
        concurrency: activeCtrl ? activeCtrl.getConcurrency() : 0,
        tilesPerSec: rate.tilesPerSec,
        etaSec: rate.etaSec,
        etaText: rate.etaText
      });
    }
  };

  // Phase 0: Pre-cache fonts & TileJSON metadata (skips already cached files)
  if (!isCancelled()) {
    emit('Fontovi i stil', null, true);
    await offCacheAlpFontsAndStyle(ctrlSet, isCancelled, forceUpdate);
  }

  // Pre-index existing MVT cache keys in O(1) (both canonical sourceId/z/x/y and legacy raw URLs)
  let cachedMvtSet = null;
  if (!forceUpdate && mvtCache && !isCancelled()) {
    try {
      const mKeys = await mvtCache.keys();
      cachedMvtSet = new Set();
      for (let i = 0; i < mKeys.length; i++) {
        const parsed = (hm && hm.parseCanonicalTileCacheKey)
          ? hm.parseCanonicalTileCacheKey(mKeys[i].url)
          : null;
        if (parsed && parsed.sourceId === 'alptopo-vec') {
          cachedMvtSet.add(parsed.z + '/' + parsed.x + '/' + parsed.y);
        }
      }
    } catch (e) { cachedMvtSet = null; }
  }

  let failedVecJobs = [];
  let failedDemJobs = [];

  // Phase 1: OpenFreeMap MVT vector tiles (6 parallel workers, canonical sourceId/z/x/y cache keys, strict 200 & size>0)
  const vecCtrl = hm.createAdaptiveDownloadController({
    baseConcurrency: G_OFF_VEC_CONC,
    minConcurrency: G_OFF_VEC_MIN_CONC,
    backoffSeqMs: [2000, 4000, 8000],
    recoverThreshold: 14
  });
  const onVecThrottle = () => { retries429++; emit('Vektor Z6–' + plan.vecMaxZ, vecCtrl, true); };
  let vi = 0;
  const vecWorker = async (workerId) => {
    while (!isCancelled()) {
      const waitMs = vecCtrl.getThrottleWaitMs();
      if (waitMs > 0) {
        await offSleepCancellable(waitMs, isCancelled);
        continue;
      }
      if (workerId >= vecCtrl.getConcurrency()) {
        if (vi >= vecJobs.length) break;
        await offSleepCancellable(200, isCancelled);
        continue;
      }
      if (vi >= vecJobs.length) break;
      const j = vecJobs[vi++];
      const coordId = j.z + '/' + j.x + '/' + j.y;
      const canonKey = offMvtCanonKey(j.z, j.x, j.y);
      const u = tpl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
      try {
        let hit = false;
        if (!forceUpdate && mvtCache) {
          if (cachedMvtSet) {
            hit = cachedMvtSet.has(coordId);
          } else {
            const m = typeof gMvtMatchCached === 'function' ? await gMvtMatchCached(mvtCache, u, j.z, j.x, j.y) : await mvtCache.match(canonKey || u);
            hit = !!(m && m.status === 200);
          }
        }
        if (hit) {
          cachedSkipped++;
        } else if (!isCancelled()) {
          const res = await offFetchWithRetry(u, {
            mode: 'cors', asBlob: false, timeoutMs: 9000, ctrlSet, isCancelled,
            adaptive: vecCtrl, onThrottle: onVecThrottle
          });
          if (offIsValidTileRes('alptopo-vec', res) && mvtCache && !isCancelled()) {
            const storeKey = canonKey || u;
            await mvtCache.put(storeKey, new Response(res.body, { status: 200, headers: { 'Content-Type': res.contentType || 'application/x-protobuf' } }));
            if (typeof gMvtTrackPut === 'function') gMvtTrackPut(storeKey);
            if (cachedMvtSet) cachedMvtSet.add(coordId);
          } else if (!isCancelled() && (!res || (res.status !== 204 && res.status !== 404))) {
            failedVecJobs.push(j);
            fail++;
          }
          if (!isCancelled()) recordNetTile();
        }
      } catch (e) {
        if (!isCancelled()) {
          failedVecJobs.push(j);
          fail++;
        }
      }
      if (!isCancelled()) { done++; emit('Vektor Z6–' + plan.vecMaxZ, vecCtrl); }
    }
  };
  if (!isCancelled()) {
    await Promise.all(Array.from({ length: G_OFF_VEC_CONC }, (_, w) => vecWorker(w)));
  }

  // Pre-index existing DEM cache keys in O(1) (both canonical sourceId/z/x/y and legacy S3 URLs)
  let cachedDemSet = null;
  if (!forceUpdate && demCache && !isCancelled()) {
    try {
      const dKeys = await demCache.keys();
      cachedDemSet = new Set();
      for (let i = 0; i < dKeys.length; i++) {
        const parsed = (hm && hm.parseCanonicalTileCacheKey)
          ? hm.parseCanonicalTileCacheKey(dKeys[i].url)
          : null;
        if (parsed && parsed.sourceId === 'alptopo-dem') {
          cachedDemSet.add(parsed.z + '/' + parsed.x + '/' + parsed.y);
        }
      }
    } catch (e) { cachedDemSet = null; }
  }

  // Phase 2: AWS Terrarium DEM tiles (8 parallel workers, canonical sourceId/z/x/y cache keys, strict 200+PNG validation)
  const demUrl = getOffDemUrl();
  const demCtrl = hm.createAdaptiveDownloadController({
    baseConcurrency: G_OFF_DEM_CONC,
    minConcurrency: G_OFF_DEM_MIN_CONC,
    backoffSeqMs: [2000, 4000, 8000],
    recoverThreshold: 14
  });
  const onDemThrottle = () => { retries429++; emit('DEM reljef Z' + plan.demMinZ + '–' + plan.demMaxZ, demCtrl, true); };
  let di = 0;
  const demWorker = async (workerId) => {
    while (!isCancelled()) {
      const waitMs = demCtrl.getThrottleWaitMs();
      if (waitMs > 0) {
        await offSleepCancellable(waitMs, isCancelled);
        continue;
      }
      if (workerId >= demCtrl.getConcurrency()) {
        if (di >= demJobs.length) break;
        await offSleepCancellable(200, isCancelled);
        continue;
      }
      if (di >= demJobs.length) break;
      const j = demJobs[di++];
      const coordId = j.z + '/' + j.x + '/' + j.y;
      const canonKey = offDemCanonKey(j.z, j.x, j.y);
      const u = demUrl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
      try {
        let hit = false;
        if (!forceUpdate && demCache) {
          if (cachedDemSet) hit = cachedDemSet.has(coordId);
          else {
            const m = (canonKey && await demCache.match(canonKey)) || await demCache.match(u);
            hit = !!(m && m.status === 200);
          }
        }
        if (hit) {
          cachedSkipped++;
        } else if (!isCancelled()) {
          const res = await offFetchWithRetry(u, {
            mode: 'cors', asBlob: false, timeoutMs: 8500, ctrlSet, isCancelled,
            adaptive: demCtrl, onThrottle: onDemThrottle
          });
          if (offIsValidTileRes('alptopo-dem', res) && demCache && !isCancelled()) {
            const storeKey = canonKey || u;
            await demCache.put(storeKey, new Response(res.body, { status: 200, headers: { 'Content-Type': 'image/png' } }));
            if (cachedDemSet) cachedDemSet.add(coordId);
          } else if (!isCancelled() && (!res || res.status !== 404)) {
            failedDemJobs.push(j);
            fail++;
          }
          if (!isCancelled()) recordNetTile();
        }
      } catch (e) {
        if (!isCancelled()) {
          failedDemJobs.push(j);
          fail++;
        }
      }
      if (!isCancelled()) { done++; emit('DEM reljef Z' + plan.demMinZ + '–' + plan.demMaxZ, demCtrl); }
    }
  };
  if (!isCancelled()) {
    await Promise.all(Array.from({ length: G_OFF_DEM_CONC }, (_, w) => demWorker(w)));
  }

  // Phase 3: Automatic Verification & Missing-Tile Repair (up to 3 calm retry passes at low concurrency)
  for (let round = 1; round <= G_OFF_REPAIR_ROUNDS && !isCancelled() && (failedVecJobs.length > 0 || failedDemJobs.length > 0); round++) {
    emit('Provjera i dopuna (' + round + '/' + G_OFF_REPAIR_ROUNDS + ')', null, true);
    await offSleepCancellable(350 * round, isCancelled);
    if (isCancelled()) break;

    if (failedVecJobs.length > 0) {
      const nextVec = [];
      let rvi = 0;
      const rVecWorker = async () => {
        while (!isCancelled() && rvi < failedVecJobs.length) {
          const j = failedVecJobs[rvi++];
          const canonKey = offMvtCanonKey(j.z, j.x, j.y);
          const u = tpl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
          try {
            const res = await offFetchWithRetry(u, {
              mode: 'cors', asBlob: false, timeoutMs: 9500, ctrlSet, isCancelled,
              adaptive: vecCtrl, onThrottle: onVecThrottle
            });
            if (offIsValidTileRes('alptopo-vec', res) && mvtCache && !isCancelled()) {
              const storeKey = canonKey || u;
              await mvtCache.put(storeKey, new Response(res.body, { status: 200, headers: { 'Content-Type': res.contentType || 'application/x-protobuf' } }));
              if (typeof gMvtTrackPut === 'function') gMvtTrackPut(storeKey);
              if (cachedMvtSet) cachedMvtSet.add(j.z + '/' + j.x + '/' + j.y);
            } else if (!isCancelled() && (!res || (res.status !== 204 && res.status !== 404))) {
              nextVec.push(j);
            }
          } catch (e) {
            if (!isCancelled()) nextVec.push(j);
          }
        }
      };
      await Promise.all(Array.from({ length: G_OFF_VEC_MIN_CONC }, rVecWorker));
      failedVecJobs = nextVec;
    }

    if (failedDemJobs.length > 0 && !isCancelled()) {
      const nextDem = [];
      let rdi = 0;
      const rDemWorker = async () => {
        while (!isCancelled() && rdi < failedDemJobs.length) {
          const j = failedDemJobs[rdi++];
          const canonKey = offDemCanonKey(j.z, j.x, j.y);
          const u = demUrl.replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
          try {
            const res = await offFetchWithRetry(u, {
              mode: 'cors', asBlob: false, timeoutMs: 9500, ctrlSet, isCancelled,
              adaptive: demCtrl, onThrottle: onDemThrottle
            });
            if (offIsValidTileRes('alptopo-dem', res) && demCache && !isCancelled()) {
              const storeKey = canonKey || u;
              await demCache.put(storeKey, new Response(res.body, { status: 200, headers: { 'Content-Type': 'image/png' } }));
              if (cachedDemSet) cachedDemSet.add(j.z + '/' + j.x + '/' + j.y);
            } else if (!isCancelled() && (!res || res.status !== 404)) {
              nextDem.push(j);
            }
          } catch (e) {
            if (!isCancelled()) nextDem.push(j);
          }
        }
      };
      await Promise.all(Array.from({ length: G_OFF_DEM_MIN_CONC }, rDemWorker));
      failedDemJobs = nextDem;
    }
    fail = failedVecJobs.length + failedDemJobs.length;
  }

  const missingVec = failedVecJobs.length;
  const missingDem = failedDemJobs.length;
  const missingCount = missingVec + missingDem;
  fail = missingCount;

  emit(missingCount > 0 ? ('Završeno · fali ' + missingCount) : 'Gotovo', null, true);
  return { plan, ver, done, total, fail, missingVec, missingDem, missingCount, cachedSkipped, netDone, retries429 };
}
