// ViaPeak — Return Zone Worker Client (reuses shared relief-worker via dem-worker-host.js)
// Strictly cacheOnly DEM computation with request cancellation and flat-terrain offline fallback.
import { allocWorkerReqId, sendWorkerReq, cancelWorkerReq } from './dem-worker-host.js';

const RETURN_ZONE_TIMEOUT_MS = 12000;
let activeReqId = null;

export function cancelReturnZoneCompute() {
  if (activeReqId !== null) {
    cancelWorkerReq(activeReqId);
    activeReqId = null;
  }
}

function buildFlatFallback(lat, lng) {
  const hm = globalThis.HikeMath;
  if (!hm || typeof hm.computeReturnPolarGrid !== 'function') return null;
  const polarGrid = hm.computeReturnPolarGrid(lat, lng, () => NaN);
  return {
    polarGrid,
    horizon: null,
    loadedTiles: 0,
    totalTiles: 0,
    partialDem: true,
    fallback: true
  };
}

export async function computeReturnZoneWorker(lat, lng, opts = {}) {
  const la = Number(lat);
  const lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;

  cancelReturnZoneCompute();
  const id = allocWorkerReqId();
  activeReqId = id;

  const msg = await sendWorkerReq({
    type: 'computeReturnZone',
    id,
    lat: la,
    lng: lo,
    radiusM: Number(opts.radiusM) || 14400,
    z: 12
  }, Number(opts.timeoutMs) || RETURN_ZONE_TIMEOUT_MS);

  if (activeReqId !== id) return null;
  activeReqId = null;

  if (msg && !msg.error && msg.polarGrid && msg.polarGrid.tRetMin) {
    const pg = msg.polarGrid;
    const tRetMin = pg.tRetMin instanceof Float32Array ? pg.tRetMin : new Float32Array(pg.tRetMin);
    const elevGrid = pg.elevGrid instanceof Float32Array ? pg.elevGrid : new Float32Array(pg.elevGrid || []);
    const horizon = msg.horizon && msg.horizon.anglesDeg
      ? {
          ...msg.horizon,
          anglesDeg: msg.horizon.anglesDeg instanceof Float32Array
            ? msg.horizon.anglesDeg
            : new Float32Array(msg.horizon.anglesDeg)
        }
      : null;
    const loadedTiles = Number(msg.loadedTiles) || 0;
    const totalTiles = Number(msg.totalTiles) || 0;
    return {
      polarGrid: { ...pg, tRetMin, elevGrid },
      horizon,
      loadedTiles,
      totalTiles,
      partialDem: Boolean(pg.partialDem || loadedTiles === 0 || (totalTiles > 0 && loadedTiles < totalTiles)),
      fallback: false
    };
  }

  return buildFlatFallback(la, lo);
}
