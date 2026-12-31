// ViaPeak — Alat #2: Azimut Controller (.vp-card Glance -> Deep Dive, 2D g-glove D-pad, cacheOnly DEM/LOS, <= 220 lines)
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from './glove-spatial-nav.js';
import { buildBearingCardHtml } from './bearing-card-view.js';
import { getLang } from '../core/i18n.js';

const LOS_SAMPLES = 24, LOS_MIN_DIST_M = 60, LOS_MAX_DIST_M = 30000;
const STAGE_KEY = 'bearing:deep';

let reqId = 0, ptA = null, ptB = null, originMode = 'auto'; // 'auto' | 'gps' | 'manual'
let elevA = null, elevB = null, srcA = null, srcB = null, demZoom = null;
let losRes = null, metrics = null, expanded = false, loading = false;
let copiedOn = false, copiedTimer = null;

const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});
const isGloveMode = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));

function getValidGps() {
  if (typeof me === 'undefined' || !me) return null;
  const hm = globalThis.HikeMath;
  if (hm && typeof hm.isValidGpsFix === 'function') {
    return hm.isValidGpsFix(me) ? { lat: Number(me.lat), lng: Number(me.lng !== undefined ? me.lng : me.lon) } : null;
  }
  const lat = Number(me.lat), lng = Number(me.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6)) return null;
  return { lat, lng };
}

const syncBStart = () => {
  if (typeof bStart !== 'undefined') bStart = ptA && typeof L !== 'undefined' ? L.latLng(ptA.lat, ptA.lng) : null;
};

function getSourceId() {
  if (loading) return 'loading';
  if (srcA === 'dem' && srcB === 'dem') return 'dem';
  return 'offline-missing';
}

function captureFocusedTarget(infoEl) {
  if (!expanded || !isGloveMode() || !infoEl) return null;
  const cur = infoEl.querySelector('.vp-card[data-vp-tool="bearing"] button.gFocus');
  if (!cur) return null;
  const act = cur.getAttribute('data-vp-brg');
  return act ? { attr: 'data-vp-brg', val: act } : null;
}

function applyGloveFocus(infoEl, focusTarget) {
  if (!expanded || !isGloveMode() || !infoEl) return;
  const card = infoEl.querySelector('.vp-card[data-vp-tool="bearing"]');
  if (!card) return;
  if (focusTarget && focusTarget.reset) {
    resetGloveSpatialAnchor();
    restoreGloveSpatialFocus(card, null, null, STAGE_KEY);
    return;
  }
  restoreGloveSpatialFocus(card, focusTarget ? focusTarget.attr : null, focusTarget ? focusTarget.val : null, STAGE_KEY);
}

function renderCard(focusTarget = null) {
  const { ip, info } = getEls();
  if (!ip || !info) return;
  const savedFocus = focusTarget || captureFocusedTarget(info);
  const gps = getValidGps();
  const hasDem = srcA === 'dem' && srcB === 'dem';

  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', Boolean(expanded && ptB));
  info.innerHTML = buildBearingCardHtml({
    ptA, ptB, metrics, los: losRes,
    originMode: originMode === 'gps' ? 'gps' : 'manual',
    hasGps: Boolean(gps), hasDem, loading, elevA,
    expanded: Boolean(expanded && ptB),
    copiedOn, sourceId: getSourceId(),
    lang: getLang()
  });
  info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-brg]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-brg'));
  };
  ip.style.display = 'block';
  applyGloveFocus(info, savedFocus);
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function redrawBearingOverlay() {
  if (typeof drawBearingMapOverlay !== 'function') return;
  if (!ptA) { if (typeof clearBearingMapOverlay === 'function') clearBearingMapOverlay(); return; }
  drawBearingMapOverlay(ptA, ptB, {
    trueAzDeg: metrics ? metrics.trueAzDeg : 0,
    midLabel: metrics ? metrics.trueAzText + ' · ' + metrics.distText : '',
    originMode: originMode === 'gps' ? 'gps' : 'manual'
  });
}

// Strictly cacheOnly offline DEM lookup (0 network elevation calls)
async function resolveEndpointElevs(pts) {
  const fallback = pts.map(() => ({ elevM: null, source: 'offline-missing', demZoom: null }));
  if (typeof globalThis.queryElevationsBatch !== 'function') return fallback;
  try {
    const q = await globalThis.queryElevationsBatch(pts);
    if (Array.isArray(q) && q.length === pts.length) {
      return q.map((item) => (item && item.source === 'dem' && Number.isFinite(item.elevM)
        ? { elevM: item.elevM, source: 'dem', demZoom: item.demZoom || null }
        : { elevM: null, source: 'offline-missing', demZoom: null }));
    }
  } catch (e) {}
  return fallback;
}

async function computePairAsync(myReq, focusTarget = null) {
  const hm = globalThis.HikeMath;
  if (!hm || !ptA || !ptB) return null;
  const endRes = await resolveEndpointElevs([ptA, ptB]);
  if (myReq !== reqId) return null;
  elevA = Number.isFinite(endRes[0].elevM) ? endRes[0].elevM : null; srcA = endRes[0].source;
  elevB = Number.isFinite(endRes[1].elevM) ? endRes[1].elevM : null; srcB = endRes[1].source;
  demZoom = (endRes[0].demZoom && endRes[1].demZoom) ? Math.min(endRes[0].demZoom, endRes[1].demZoom) : (endRes[0].demZoom || endRes[1].demZoom || null);
  metrics = hm.computeBearingMetrics(ptA, ptB, { elevA, elevB, date: new Date() });
  losRes = null;
  if (srcA === 'dem' && srcB === 'dem' && metrics && metrics.distM >= LOS_MIN_DIST_M && metrics.distM <= LOS_MAX_DIST_M && typeof globalThis.queryElevationsBatch === 'function') {
    const samplePts = hm.buildLosSamplePoints(ptA, ptB, LOS_SAMPLES);
    if (samplePts.length > 0) {
      try {
        const batch = await globalThis.queryElevationsBatch(samplePts);
        if (myReq !== reqId) return null;
        if (Array.isArray(batch) && batch.length === samplePts.length) {
          const samples = [];
          let allDem = true;
          for (let i = 0; i < batch.length; i++) {
            const b = batch[i];
            if (!b || b.source !== 'dem' || !Number.isFinite(b.elevM)) { allDem = false; break; }
            samples.push({ distM: samplePts[i].distM, frac: samplePts[i].frac, elevM: b.elevM });
          }
          if (allDem) losRes = hm.analyzeLineOfSight(samples, elevA, elevB, { totalDistM: metrics.distM, eyeHeightM: 1.7, targetHeightM: 0 });
        }
      } catch (e) {}
    }
  }
  if (myReq !== reqId) return null;
  loading = false; redrawBearingOverlay(); renderCard(focusTarget);
  return getLastBearingResult();
}

async function resolveOriginOnlyAsync(myReq) {
  const resA = await resolveEndpointElevs([ptA]);
  if (myReq !== reqId || ptB) return null;
  elevA = Number.isFinite(resA[0].elevM) ? resA[0].elevM : null;
  srcA = resA[0].source; demZoom = resA[0].demZoom || null;
  renderCard(); return getLastBearingResult();
}

function resetState(nextMode = 'auto') {
  ptA = ptB = elevA = elevB = srcA = srcB = demZoom = losRes = metrics = null;
  originMode = nextMode; expanded = loading = copiedOn = false; syncBStart();
}

function startPairCalc(myReq, focusTarget = null) {
  losRes = null; loading = true;
  metrics = globalThis.HikeMath ? globalThis.HikeMath.computeBearingMetrics(ptA, ptB, { elevA, elevB, date: new Date() }) : null;
  redrawBearingOverlay(); renderCard(focusTarget);
  return computePairAsync(myReq, focusTarget);
}

async function handleAction(act) {
  if (act === 'toggle') {
    expanded = !expanded;
    if (!expanded) resetGloveSpatialAnchor();
    renderCard(expanded ? { reset: true } : null);
  } else if (act === 'swap' && ptA && ptB) {
    [ptA, ptB] = [ptB, ptA]; [elevA, elevB] = [elevB, elevA]; [srcA, srcB] = [srcB, srcA];
    originMode = 'manual'; copiedOn = false; syncBStart();
    await startPairCalc(++reqId, { attr: 'data-vp-brg', val: 'swap' });
  } else if (act === 'manualA') {
    reqId++; resetState('manual'); resetGloveSpatialAnchor(); redrawBearingOverlay(); renderCard();
    if (typeof gUpdateCross === 'function') gUpdateCross();
  } else if (act === 'fromGps') {
    const gps = getValidGps();
    if (!gps) return;
    const prevB = ptB ? { lat: ptB.lat, lng: ptB.lng } : null;
    const myReq = ++reqId;
    originMode = 'gps'; ptA = gps; elevA = srcA = null; copiedOn = false; syncBStart();
    if (prevB) { ptB = prevB; await startPairCalc(myReq, { attr: 'data-vp-brg', val: 'manualA' }); }
    else { ptB = null; metrics = null; expanded = false; loading = false; resetGloveSpatialAnchor(); redrawBearingOverlay(); renderCard(); await resolveOriginOnlyAsync(myReq); }
    if (typeof gUpdateCross === 'function') gUpdateCross();
  } else if (act === 'route' && ptA && ptB) {
    const a = { lat: ptA.lat, lng: ptA.lng }, b = { lat: ptB.lat, lng: ptB.lng };
    closeBearingCard();
    if (typeof startTrailRouteAB === 'function') await startTrailRouteAB(a, b);
  } else if (act === 'copy' && globalThis.HikeMath && metrics) {
    const hm = globalThis.HikeMath;
    const txt = typeof hm.formatBearingSummaryCopyText === 'function'
      ? hm.formatBearingSummaryCopyText(metrics, ptA, ptB, losRes, getLang())
      : hm.formatBearingCopyText(metrics, ptA, ptB, losRes);
    const done = () => {
      copiedOn = true; clearTimeout(copiedTimer);
      renderCard({ attr: 'data-vp-brg', val: 'copy' });
      copiedTimer = setTimeout(() => { copiedOn = false; if (ptB) renderCard(); }, 1600);
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(txt).then(done).catch(done);
    } else done();
  }
}

export async function openBearingStandby() {
  const myReq = ++reqId, gps = getValidGps();
  resetGloveSpatialAnchor();
  if (gps) {
    resetState('gps'); ptA = gps; syncBStart(); redrawBearingOverlay(); renderCard();
    return resolveOriginOnlyAsync(myReq);
  }
  resetState('manual'); redrawBearingOverlay(); renderCard();
  return null;
}

export async function pickBearingPoint(p) {
  const hm = globalThis.HikeMath;
  const validPt = hm && typeof hm.isValidPointCoords === 'function'
    ? hm.isValidPointCoords(p)
    : Boolean(p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)));
  if (!validPt) return null;
  const pt = { lat: Number(p.lat), lng: Number(p.lng) }, myReq = ++reqId;
  copiedOn = false;
  if (!ptA) {
    const gps = originMode !== 'manual' ? getValidGps() : null;
    if (gps) { resetState('gps'); ptA = gps; ptB = pt; syncBStart(); return startPairCalc(myReq); }
    resetState('manual'); ptA = pt; syncBStart(); redrawBearingOverlay(); renderCard();
    return resolveOriginOnlyAsync(myReq);
  }
  if (originMode === 'gps') { const gps = getValidGps(); if (gps) { ptA = gps; syncBStart(); } }
  ptB = pt;
  return startPairCalc(myReq);
}

export function closeBearingCard() {
  reqId++; clearTimeout(copiedTimer); resetState('auto'); resetGloveSpatialAnchor();
  if (typeof clearBearingMapOverlay === 'function') clearBearingMapOverlay();
  const { ip, info } = getEls();
  if (info && info.querySelector('[data-vp-tool="bearing"]')) {
    info.onclick = null; info.innerHTML = '';
    if (ip) { ip.classList.remove('vp-host', 'vp-expanded'); ip.style.display = 'none'; }
    if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
    if (typeof gTickHud === 'function') gTickHud();
  }
}

export function handleBearingBack() {
  const { ip, info } = getEls();
  if (!ip || !ip.classList.contains('vp-host') || !info || !info.querySelector('[data-vp-tool="bearing"]')) return false;
  if (expanded && ptB) { expanded = false; resetGloveSpatialAnchor(); renderCard(); return true; }
  closeBearingCard();
  if (typeof mode !== 'undefined' && mode === 'bearing') { mode = null; if (typeof resetTools === 'function') resetTools(); }
  return true;
}

export function undoBearingPoint() {
  if (ptB) {
    const myReq = ++reqId;
    ptB = null; elevB = srcB = losRes = metrics = null; expanded = false; loading = false; copiedOn = false;
    resetGloveSpatialAnchor(); redrawBearingOverlay(); renderCard();
    if (ptA) resolveOriginOnlyAsync(myReq);
    if (typeof gUpdateCross === 'function') gUpdateCross();
    return true;
  }
  if (ptA) {
    reqId++; resetState('manual'); resetGloveSpatialAnchor(); redrawBearingOverlay(); renderCard();
    if (typeof gUpdateCross === 'function') gUpdateCross();
    return true;
  }
  return false;
}

export const hasBearingStart = () => Boolean(ptA);
export function refreshBearingCardLang() {
  const { info } = getEls();
  if (info && info.querySelector('[data-vp-tool="bearing"]')) renderCard();
}
export const getLastBearingResult = () => (ptA ? {
  a: ptA, b: ptB, originMode: originMode === 'gps' ? 'gps' : 'manual',
  elevA, elevB, srcA, srcB, demZoom,
  source: getSourceId(), metrics, los: losRes, expanded
} : null);
