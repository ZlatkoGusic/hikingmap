// ViaPeak — Alat #2: Azimut (.vp-card Glance -> Deep Dive, 0 inline styles, Alpine Day/Night + Glove safe)
// Default field flow: GPS -> Target (1-tap when GPS fix exists) + optional manual A -> B, WMM-2025 & cacheOnly LOS.

const LOS_SAMPLES = 24, LOS_MIN_DIST_M = 60, LOS_MAX_DIST_M = 30000;

let reqId = 0, ptA = null, ptB = null, originMode = 'auto'; // 'auto' | 'gps' | 'manual'
let elevA = null, elevB = null, srcA = null, srcB = null, demZoom = null;
let losRes = null, metrics = null, expanded = false, loading = false;
let copiedOn = false, copiedTimer = null;

const escHtml = (s) => typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');
const fmtSigned = (n, u) => (Number.isFinite(n) ? ((Math.round(n) >= 0 ? '+' : '−') + Math.abs(Math.round(n)) + u) : '—');
const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});

function getValidGps() {
  if (typeof me === 'undefined' || !me) return null;
  const lat = Number(me.lat), lng = Number(me.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

const syncBStart = () => {
  if (typeof bStart !== 'undefined') bStart = ptA && typeof L !== 'undefined' ? L.latLng(ptA.lat, ptA.lng) : null;
};

function getSourceSummary() {
  if (loading) return { id: 'loading', cls: 'vp-b-wait', text: 'Učitavam…' };
  if (srcA === 'dem' && srcB === 'dem') return { id: 'dem', cls: 'vp-b-dem', text: 'DEM' };
  if (srcA === 'online' || srcB === 'online') return { id: 'online', cls: 'vp-b-on', text: 'Online' };
  return { id: 'offline-missing', cls: 'vp-b-miss', text: 'Bez DEM' };
}

function buildSubGlanceHtml() {
  if (!metrics) return '';
  const parts = [originMode === 'gps' ? 'GPS → Tačka' : 'A → B', 'Mag ' + metrics.magAzText];
  if (metrics.deltaElevM !== null) {
    parts.push(fmtSigned(metrics.deltaElevM, ' m') + (metrics.gradePct !== null ? ' (' + fmtSigned(metrics.gradePct, '%') + ')' : ''));
  }
  if (losRes) {
    const hm = globalThis.HikeMath;
    parts.push(losRes.visible ? 'Vidljivo' : 'Zaklonjeno ' + (hm ? hm.formatBearingDist(losRes.obstructionDistM) : ''));
  } else if (!loading && metrics.deltaElevM === null) {
    parts.push('Bez DEM');
  }
  return '<div class="vp-sub vp-sub-brg">' + escHtml(parts.join(' · ')) + '</div>';
}

function buildDeepHtml() {
  if (!expanded || !metrics) return '';
  const hm = globalThis.HikeMath;
  const hasEl = metrics.elevA !== null && metrics.elevB !== null && metrics.deltaElevM !== null;
  const elSub = hasEl ? Math.round(metrics.elevA) + ' → ' + Math.round(metrics.elevB) + ' m' : 'Bez DEM';
  const slopeLeft = hasEl && metrics.gradeDeg !== null
    ? 'Nagib ' + (metrics.gradeDeg >= 0 ? '+' : '−') + Math.abs(metrics.gradeDeg).toFixed(1) + '° (' + fmtSigned(metrics.gradePct, '%') + ') · 3D ' + metrics.slopeDistText
    : '2D ' + metrics.distText + (hasEl ? '' : ' · Bez visina');
  const demTag = demZoom ? 'DEM Z' + demZoom : 'DEM';
  let losHtml = '<span class="vp-los-tag vp-los-none">LOS bez DEM-a</span>';
  if (losRes) {
    losHtml = losRes.visible
      ? '<span class="vp-los-tag vp-los-ok">Vidljivo (' + escHtml(demTag) + ')</span>'
      : '<span class="vp-los-tag vp-los-block">Zaklonjeno na ' + escHtml(hm ? hm.formatBearingDist(losRes.obstructionDistM) : '') + ' (' + escHtml(demTag) + ')</span>';
  } else if (srcA === 'dem' && srcB === 'dem' && (metrics.distM < LOS_MIN_DIST_M || metrics.distM > LOS_MAX_DIST_M)) {
    losHtml = '<span class="vp-los-tag vp-los-none">LOS 60 m – 30 km</span>';
  }
  const modeAct = originMode === 'gps'
    ? '<button type="button" class="vp-btn vp-act" data-vp-brg="manualA">' + ic('target') + '<span>Ručna A</span></button>'
    : (getValidGps()
      ? '<button type="button" class="vp-btn vp-act" data-vp-brg="fromGps">' + ic('locate') + '<span>Od GPS-a</span></button>'
      : '<button type="button" class="vp-btn vp-act" data-vp-brg="manualA">' + ic('target') + '<span>Nova A</span></button>');
  return '<div class="vp-body"><div class="vp-grid">' +
      '<div class="vp-cell"><span class="vp-k">Pravi</span><strong class="vp-v">' + escHtml(metrics.trueAzText + ' ' + metrics.cardinal) + '</strong><span class="vp-m">↔ ' + escHtml(metrics.backAzText + ' ' + metrics.backCardinal) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">Magnetni</span><strong class="vp-v">' + escHtml(metrics.magAzText) + '</strong><span class="vp-m">↔ ' + escHtml(metrics.magBackAzText + ' · ' + metrics.declText) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">Visina</span><strong class="vp-v">' + escHtml(hasEl ? fmtSigned(metrics.deltaElevM, ' m') : '—') + '</strong><span class="vp-m">' + escHtml(elSub) + '</span></div>' +
    '</div><div class="vp-brg-strip"><span class="vp-brg-slope">' + escHtml(slopeLeft) + '</span>' + losHtml + '</div>' +
    '<div class="vp-acts vp-acts-4">' +
      '<button type="button" class="vp-btn vp-act" data-vp-brg="swap">' + ic('swap') + '<span>Zamijeni</span></button>' +
      modeAct +
      '<button type="button" class="vp-btn vp-act" data-vp-brg="route">' + ic('routePlan') + '<span>Ruta</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (copiedOn ? ' is-ok' : '') + '" data-vp-brg="copy">' + ic(copiedOn ? 'check' : 'copy') + '<span>' + (copiedOn ? 'Kopirano ✓' : 'Kopiraj') + '</span></button>' +
    '</div></div>';
}

function buildCardHtml() {
  if (!ptA) {
    const gpsBtn = getValidGps() ? '<button type="button" class="vp-btn vp-mini" data-vp-brg="fromGps">Od GPS-a</button>' : '';
    return '<div class="vp-card" data-vp-tool="bearing" data-vp-stage="pick-a" data-vp-origin="manual"><div class="vp-head-row">' +
      '<div class="vp-head-static"><strong class="vp-hero vp-hero-sm">Azimut</strong><span class="vp-badge vp-b-wait">Tačka A</span></div>' +
      '</div><div class="vp-sub"><span>Označi tačku A (dodir ili nišan + OK)</span>' + gpsBtn + '</div></div>';
  }
  if (!ptB || !metrics) {
    const isGps = originMode === 'gps';
    const badgeTxt = isGps
      ? (Number.isFinite(elevA) ? 'GPS · ' + Math.round(elevA) + ' m' : 'Moja lokacija')
      : (Number.isFinite(elevA) ? 'A · ' + Math.round(elevA) + ' m' : ptA.lat.toFixed(4) + ', ' + ptA.lng.toFixed(4));
    const swBtn = isGps
      ? '<button type="button" class="vp-btn vp-mini" data-vp-brg="manualA">Ručna A</button>'
      : (getValidGps() ? '<button type="button" class="vp-btn vp-mini" data-vp-brg="fromGps">Od GPS-a</button>' : '');
    return '<div class="vp-card" data-vp-tool="bearing" data-vp-stage="pick-b" data-vp-origin="' + (isGps ? 'gps' : 'manual') + '"><div class="vp-head-row">' +
      '<div class="vp-head-static"><strong class="vp-hero vp-hero-sm">' + (isGps ? 'GPS → Tačka' : 'Tačka A postavljena') + '</strong>' +
      '<span class="vp-badge ' + (isGps ? 'vp-b-dem' : 'vp-b-on') + '">' + escHtml(badgeTxt) + '</span></div>' +
      '</div><div class="vp-sub"><span>Označi cilj B (dodir ili nišan + OK)</span>' + swBtn + '</div></div>';
  }
  const hero = globalThis.HikeMath ? globalThis.HikeMath.formatBearingGlance(metrics) : metrics.trueAzText;
  const badge = getSourceSummary();
  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="bearing" data-vp-stage="ready" data-vp-origin="' + (originMode === 'gps' ? 'gps' : 'manual') + '" data-vp-source="' + escHtml(badge.id) + '">' +
    '<div class="vp-head-row"><button type="button" class="vp-btn vp-head" data-vp-brg="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
      '<span class="vp-hero-row"><strong class="vp-hero vp-hero-brg">' + escHtml(hero) + '</strong>' +
      '<span class="vp-badge ' + badge.cls + '">' + escHtml(badge.text) + '</span></span>' +
      '<span class="vp-chev" aria-hidden="true">' + ic('chevDown') + '</span></button>' +
    '</div>' + buildSubGlanceHtml() + buildDeepHtml() + '</div>';
}

function renderCard() {
  const { ip, info } = getEls();
  if (!ip || !info) return;
  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', Boolean(expanded && ptB));
  info.innerHTML = buildCardHtml();
  info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-brg]') : null;
    if (!btn) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-brg'));
  };
  ip.style.display = 'block';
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

async function resolveEndpointElevs(pts) {
  let res = pts.map(() => ({ elevM: null, source: 'offline-missing', demZoom: null }));
  if (typeof globalThis.queryElevationsBatch === 'function') {
    try { const q = await globalThis.queryElevationsBatch(pts); if (Array.isArray(q) && q.length === pts.length) res = q; } catch (e) {}
  }
  const missIdx = [], missPts = [];
  for (let i = 0; i < res.length; i++) {
    if (!res[i] || res[i].source !== 'dem' || !Number.isFinite(res[i].elevM)) { missIdx.push(i); missPts.push(pts[i]); }
  }
  if (missPts.length > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false) && typeof globalThis.safeElev === 'function') {
    try {
      const els = await globalThis.safeElev(missPts);
      if (Array.isArray(els) && els.length === missPts.length) {
        for (let j = 0; j < missIdx.length; j++) {
          const v = Number(els[j]);
          if (Number.isFinite(v)) res[missIdx[j]] = { elevM: v, source: 'online', demZoom: null };
        }
      }
    } catch (e) {}
  }
  return res;
}

async function computePairAsync(myReq) {
  const hm = globalThis.HikeMath;
  if (!hm || !ptA || !ptB) return null;
  const endRes = await resolveEndpointElevs([ptA, ptB]);
  if (myReq !== reqId) return null;
  elevA = Number.isFinite(endRes[0].elevM) ? endRes[0].elevM : null; srcA = endRes[0].source || 'offline-missing';
  elevB = Number.isFinite(endRes[1].elevM) ? endRes[1].elevM : null; srcB = endRes[1].source || 'offline-missing';
  demZoom = (endRes[0].demZoom && endRes[1].demZoom) ? Math.min(endRes[0].demZoom, endRes[1].demZoom) : (endRes[0].demZoom || endRes[1].demZoom || null);
  metrics = hm.computeBearingMetrics(ptA, ptB, { elevA, elevB, date: new Date() });
  losRes = null;
  // Strictly cacheOnly DEM LOS — 0 network / 0 Open-Meteo calls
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
  loading = false; redrawBearingOverlay(); renderCard();
  return getLastBearingResult();
}

async function resolveOriginOnlyAsync(myReq) {
  const resA = await resolveEndpointElevs([ptA]);
  if (myReq !== reqId || ptB) return null;
  elevA = Number.isFinite(resA[0].elevM) ? resA[0].elevM : null;
  srcA = resA[0].source || 'offline-missing'; demZoom = resA[0].demZoom || null;
  renderCard(); return getLastBearingResult();
}

function resetState(nextMode = 'auto') {
  ptA = ptB = elevA = elevB = srcA = srcB = demZoom = losRes = metrics = null;
  originMode = nextMode; expanded = loading = copiedOn = false; syncBStart();
}

function startPairCalc(myReq) {
  losRes = null; loading = true;
  metrics = globalThis.HikeMath ? globalThis.HikeMath.computeBearingMetrics(ptA, ptB, { elevA, elevB, date: new Date() }) : null;
  redrawBearingOverlay(); renderCard();
  return computePairAsync(myReq);
}

async function handleAction(act) {
  if (act === 'toggle') {
    expanded = !expanded; renderCard();
    if (typeof gSheetHighlight === 'function') gSheetHighlight(0);
  } else if (act === 'swap' && ptA && ptB) {
    [ptA, ptB] = [ptB, ptA]; [elevA, elevB] = [elevB, elevA]; [srcA, srcB] = [srcB, srcA];
    originMode = 'manual'; copiedOn = false; syncBStart();
    await startPairCalc(++reqId);
  } else if (act === 'manualA') {
    reqId++; resetState('manual'); redrawBearingOverlay(); renderCard();
    if (typeof gUpdateCross === 'function') gUpdateCross();
  } else if (act === 'fromGps') {
    const gps = getValidGps();
    if (!gps) return;
    const prevB = ptB ? { lat: ptB.lat, lng: ptB.lng } : null;
    const myReq = ++reqId;
    originMode = 'gps'; ptA = gps; elevA = srcA = null; copiedOn = false; syncBStart();
    if (prevB) { ptB = prevB; await startPairCalc(myReq); }
    else { ptB = null; metrics = null; expanded = false; loading = false; redrawBearingOverlay(); renderCard(); await resolveOriginOnlyAsync(myReq); }
    if (typeof gUpdateCross === 'function') gUpdateCross();
  } else if (act === 'route' && ptA && ptB) {
    const a = { lat: ptA.lat, lng: ptA.lng }, b = { lat: ptB.lat, lng: ptB.lng };
    closeBearingCard();
    if (typeof setMode === 'function' && typeof routeAdd === 'function' && typeof L !== 'undefined') {
      if (typeof locLock !== 'undefined') locLock = false;
      setMode('route', true);
      await routeAdd(L.latLng(a.lat, a.lng));
      await routeAdd(L.latLng(b.lat, b.lng));
    }
    if (typeof gUpdateCross === 'function') gUpdateCross();
    if (typeof gTickHud === 'function') gTickHud();
  } else if (act === 'copy' && globalThis.HikeMath && metrics) {
    const txt = globalThis.HikeMath.formatBearingCopyText(metrics, ptA, ptB, losRes);
    const done = () => {
      copiedOn = true; clearTimeout(copiedTimer); renderCard();
      copiedTimer = setTimeout(() => { copiedOn = false; if (ptB) renderCard(); }, 1600);
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(txt).then(done).catch(done);
    } else done();
  }
}

export async function openBearingStandby() {
  const myReq = ++reqId, gps = getValidGps();
  if (gps) {
    resetState('gps'); ptA = gps; syncBStart(); redrawBearingOverlay(); renderCard();
    return resolveOriginOnlyAsync(myReq);
  }
  resetState('manual'); redrawBearingOverlay(); renderCard();
  return null;
}

export async function pickBearingPoint(p) {
  if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) return null;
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
  reqId++; clearTimeout(copiedTimer); resetState('auto');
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
  if (expanded && ptB) { expanded = false; renderCard(); return true; }
  closeBearingCard();
  if (typeof mode !== 'undefined' && mode === 'bearing') { mode = null; if (typeof resetTools === 'function') resetTools(); }
  return true;
}

export const hasBearingStart = () => Boolean(ptA);
export const getLastBearingResult = () => (ptA ? {
  a: ptA, b: ptB, originMode: originMode === 'gps' ? 'gps' : 'manual',
  elevA, elevB, srcA, srcB, demZoom,
  source: getSourceSummary().id, metrics, los: losRes, expanded
} : null);
