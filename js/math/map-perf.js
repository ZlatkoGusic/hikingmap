// ViaPeak — Pure adaptive WebGL & tile-cache performance profile (Level 0, zero imports)
// Tunes pixelRatio, MSAA antialiasing, tile cache size, fade duration, and relief worker pacing
// per device class (low/mid-end Android Mali/Adreno GPUs, flagship Android, iOS, Desktop).

export function computeMapPerfProfile(env = {}) {
  const ua = String(env.userAgent || '');
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && Number(env.maxTouchPoints) > 1);

  const rawDpr = Number(env.devicePixelRatio);
  const dpr = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;

  const rawMem = Number(env.deviceMemory);
  const memGb = Number.isFinite(rawMem) && rawMem > 0 ? rawMem : null;

  const rawCores = Number(env.hardwareConcurrency);
  const cores = Number.isFinite(rawCores) && rawCores > 0 ? rawCores : null;

  const reducedMotion = Boolean(env.prefersReducedMotion);

  // Android low/mid-tier GPUs (e.g. Mali-G57 MC2 on Galaxy A17 4–6 GB, or unknown Android memory)
  const isMidAndroid = isAndroid && (memGb === null || memGb <= 6 || (cores !== null && cores <= 6));

  let tier = 'desktop';
  let maxDpr = 2;
  let antialias = true;
  let maxTileCacheSize = 56;
  let fadeDuration = reducedMotion ? 0 : 140;
  let maxReliefInFlightPerWorker = 3;

  if (isMidAndroid) {
    tier = 'android-mid';
    maxDpr = 1.75;
    antialias = false;
    maxTileCacheSize = 28;
    fadeDuration = reducedMotion ? 0 : 90;
    maxReliefInFlightPerWorker = 2;
  } else if (isAndroid) {
    tier = 'android-high';
    maxDpr = 1.85;
    antialias = true;
    maxTileCacheSize = 44;
    fadeDuration = reducedMotion ? 0 : 110;
    maxReliefInFlightPerWorker = 3;
  } else if (isIOS) {
    tier = 'ios';
    maxDpr = 2;
    antialias = true;
    maxTileCacheSize = 48;
    fadeDuration = reducedMotion ? 0 : 120;
    maxReliefInFlightPerWorker = 3;
  }

  return {
    tier,
    isAndroid,
    isIOS,
    pixelRatio: Math.round(Math.min(dpr, maxDpr) * 100) / 100,
    antialias,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
    maxTileCacheSize,
    fadeDuration,
    cancelPendingTileRequestsWhileZooming: true,
    refreshExpiredTiles: false,
    maxReliefInFlightPerWorker
  };
}
