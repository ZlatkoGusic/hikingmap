// ViaPeak — Return Zone Worker Client (reuses shared relief-worker via dem-worker-host.js)
// Strictly cacheOnly DEM computation with 2D costGrid + dual horizon and conservative offline fallback.
import { allocWorkerReqId, sendWorkerReq, cancelWorkerReq } from './dem-worker-host.js';

const RETURN_ZONE_TIMEOUT_MS = 12000;
let activeReqId = null;

export function cancelReturnZoneCompute() {
  if (activeReqId !== null) {
    cancelWorkerReq(activeReqId);
    activeReqId = null;
  }
}

function hydrateHorizon(raw) {
  if (!raw || !raw.anglesDeg) return null;
  return {
    ...raw,
    anglesDeg: raw.anglesDeg instanceof Float32Array ? raw.anglesDeg : new Float32Array(raw.anglesDeg)
  };
}

function buildFallbackCostGrid(lat, lng, opts = {}) {
  const hm = globalThis.HikeMath;
  if (!hm || typeof hm.computeReturnCostGrid !== 'function') return null;
  const costGrid = hm.computeReturnCostGrid(lat, lng, () => NaN, {
    size: Number(opts.gridSize) || undefined,
    cellM: Number(opts.cellM) || undefined
  });
  return {
    costGrid,
    horizonBase: null,
    horizonUser: null,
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

  const uPt = opts.userPt && typeof opts.userPt === 'object' ? opts.userPt : null;
  const req = {
    type: 'computeReturnZone',
    id,
    lat: la,
    lng: lo,
    radiusM: Number(opts.radiusM) || 12000
  };
  if (Number(opts.cellM) >= 30) req.cellM = Number(opts.cellM);
  if (Number(opts.gridSize) >= 16) req.gridSize = Number(opts.gridSize);
  if (Number(opts.preferredZoom) === 11 || Number(opts.preferredZoom) === 12) req.preferredZoom = Number(opts.preferredZoom);
  if (opts.allowNetwork) req.allowNetwork = true;
  if (uPt && Number.isFinite(Number(uPt.lat)) && Number.isFinite(Number(uPt.lng))) {
    req.userLat = Number(uPt.lat);
    req.userLng = Number(uPt.lng);
  }

  const msg = await sendWorkerReq(req, Number(opts.timeoutMs) || RETURN_ZONE_TIMEOUT_MS);

  if (activeReqId !== id) return null;
  activeReqId = null;

  if (msg && !msg.error && msg.costGrid && msg.costGrid.costMin) {
    const cg = msg.costGrid;
    const costMin = cg.costMin instanceof Float32Array ? cg.costMin : new Float32Array(cg.costMin);
    const eleM = cg.eleM instanceof Float32Array ? cg.eleM : new Float32Array(cg.eleM || []);
    const ascentM = cg.ascentM instanceof Uint16Array ? cg.ascentM : new Uint16Array(cg.ascentM || []);
    const horizonBase = hydrateHorizon(msg.horizonBase || msg.horizon);
    const horizonUser = hydrateHorizon(msg.horizonUser);
    const loadedTiles = Number(msg.loadedTiles) || 0;
    const totalTiles = Number(msg.totalTiles) || 0;
    return {
      costGrid: { ...cg, costMin, eleM, ascentM },
      horizonBase,
      horizonUser,
      loadedTiles,
      totalTiles,
      partialDem: Boolean(msg.partialDem || cg.partialDem || loadedTiles === 0),
      fallback: false
    };
  }

  return buildFallbackCostGrid(la, lo, opts);
}
