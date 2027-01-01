// ViaPeak — Measure Tool Map Overlay & Live Aligned Segment Pills (Level 1: state.js)
// Split out of js/core/measure-tool.js; rotates inner .vp-m-pill-rot only (never MapLibre marker root),
// caches pill widths once on creation (0 layout reads on move/zoom/rotate/pitch), and unbinds all hooks on clear.

import { coreState, esc } from './state.js';

const DEFAULT_SEG_PILL_W = 58;
const DEFAULT_AREA_PILL_W = 72;
const SEG_MARGIN_PX = 28;

let overlayLayers = [];
let segmentPills = [];
let areaPill = null;
let scrubMarker = null;
let hooksBound = false;
let boundMapRef = null;
let viewRaf = 0;

function getThemeMode() {
  const b = typeof document !== 'undefined' ? document.body : null;
  const isNight = Boolean(b && (b.getAttribute('data-theme') === 'night' || b.classList.contains('g-night')));
  return { isNight, isSatDay: Boolean(!isNight && b && b.classList.contains('sat-on')) };
}

function removeLayerSafe(lyr) {
  if (!lyr) return;
  try { if (coreState.tools && coreState.tools.hasLayer(lyr)) coreState.tools.removeLayer(lyr); } catch (e) {}
  try { if (coreState.map && typeof coreState.map.removeLayer === 'function') coreState.map.removeLayer(lyr); } catch (e) {}
}

function getMarkerEl(marker) {
  if (!marker) return null;
  return typeof marker.getElement === 'function' ? marker.getElement() : (marker._icon || null);
}

function fallbackSegLayout(pA, pB, pillW) {
  const dx = pB.x - pA.x;
  const dy = pB.y - pA.y;
  const lenPx = Math.hypot(dx, dy);
  if (lenPx < 1e-3) return { normDeg: 0, hidden: true, lenPx: 0 };
  let rawDeg = Math.atan2(dy, dx) * (180 / Math.PI);
  if (Math.abs(rawDeg) < 1e-9) rawDeg = 0;
  const pointsRight = rawDeg > -90 && rawDeg <= 90;
  let normDeg = pointsRight ? rawDeg : (rawDeg > 90 ? rawDeg - 180 : rawDeg + 180);
  if (Math.abs(normDeg) < 1e-9) normDeg = 0;
  return { normDeg, hidden: lenPx < (pillW + SEG_MARGIN_PX), lenPx };
}

function cachePillWidthOnce(entry, fallbackW) {
  if (entry.measured || !entry.pillEl) return;
  const w = Number(entry.pillEl.offsetWidth) || 0;
  if (w > 4) {
    entry.widthPx = w;
    entry.measured = true;
  } else if (!entry.widthPx) {
    entry.widthPx = fallbackW;
  }
}

export function syncMeasureOverlayGeometry() {
  const map = coreState.map;
  if (!map || typeof map.latLngToContainerPoint !== 'function') return;
  const hm = globalThis.HikeMath;
  const calc = hm && typeof hm.computeMeasureSegmentPillLayout === 'function'
    ? hm.computeMeasureSegmentPillLayout
    : null;

  for (let i = 0; i < segmentPills.length; i++) {
    const sp = segmentPills[i];
    if (!sp.rotEl) {
      const host = getMarkerEl(sp.marker);
      sp.rotEl = host ? host.querySelector('.vp-m-pill-rot') : null;
      sp.pillEl = host ? host.querySelector('.vp-m-pill') : null;
      cachePillWidthOnce(sp, DEFAULT_SEG_PILL_W);
    }
    if (!sp.rotEl) continue;
    const pA = map.latLngToContainerPoint(sp.llA);
    const pB = map.latLngToContainerPoint(sp.llB);
    if (!pA || !pB || !Number.isFinite(pA.x) || !Number.isFinite(pB.x)) continue;

    const layout = calc
      ? calc(pA, pB, sp.widthPx || DEFAULT_SEG_PILL_W, { marginPx: SEG_MARGIN_PX })
      : fallbackSegLayout(pA, pB, sp.widthPx || DEFAULT_SEG_PILL_W);

    const degStr = layout.normDeg.toFixed(1);
    if (sp.lastAngle !== degStr) {
      sp.lastAngle = degStr;
      sp.rotEl.style.transform = 'rotate(' + degStr + 'deg)';
      sp.rotEl.dataset.angle = degStr;
    }
    if (sp.lastHidden !== layout.hidden) {
      sp.lastHidden = layout.hidden;
      sp.rotEl.classList.toggle('is-compact-hidden', layout.hidden);
    }
  }

  if (areaPill && areaPill.ringLatLngs.length >= 3) {
    if (!areaPill.pillEl) {
      const host = getMarkerEl(areaPill.marker);
      areaPill.pillEl = host ? host.querySelector('.vp-m-area-pill') : null;
      cachePillWidthOnce(areaPill, DEFAULT_AREA_PILL_W);
    }
    if (areaPill.pillEl) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < areaPill.ringLatLngs.length; i++) {
        const pt = map.latLngToContainerPoint(areaPill.ringLatLngs[i]);
        if (!pt || !Number.isFinite(pt.x)) continue;
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      const spanPx = Number.isFinite(minX) ? Math.hypot(maxX - minX, maxY - minY) : 0;
      const hidden = spanPx < ((areaPill.widthPx || DEFAULT_AREA_PILL_W) + SEG_MARGIN_PX);
      if (areaPill.lastHidden !== hidden) {
        areaPill.lastHidden = hidden;
        areaPill.pillEl.classList.toggle('is-compact-hidden', hidden);
      }
    }
  }
}

function flushMeasureViewSync() {
  viewRaf = 0;
  for (let i = 0; i < segmentPills.length; i++) cachePillWidthOnce(segmentPills[i], DEFAULT_SEG_PILL_W);
  if (areaPill) cachePillWidthOnce(areaPill, DEFAULT_AREA_PILL_W);
  syncMeasureOverlayGeometry();
}

function onMeasureViewMove() {
  if (!segmentPills.length && !areaPill) return;
  if (typeof requestAnimationFrame !== 'function') {
    syncMeasureOverlayGeometry();
    return;
  }
  if (!viewRaf) viewRaf = requestAnimationFrame(flushMeasureViewSync);
}

function onMeasureViewSettle() {
  if (viewRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(viewRaf);
    viewRaf = 0;
  }
  flushMeasureViewSync();
}

function unbindMeasureMapHooks() {
  if (viewRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(viewRaf);
    viewRaf = 0;
  }
  const m = boundMapRef || coreState.map;
  if (hooksBound && m && typeof m.off === 'function') {
    m.off('move zoom rotate pitch', onMeasureViewMove);
    m.off('rotateend zoomend moveend pitchend', onMeasureViewSettle);
  }
  hooksBound = false;
  boundMapRef = null;
}

function ensureMeasureMapHooks() {
  if (!coreState.map || typeof coreState.map.on !== 'function') return;
  if (hooksBound && boundMapRef === coreState.map) return;
  unbindMeasureMapHooks();
  hooksBound = true;
  boundMapRef = coreState.map;
  coreState.map.on('move zoom rotate pitch', onMeasureViewMove);
  coreState.map.on('rotateend zoomend moveend pitchend', onMeasureViewSettle);
}

export function clearMeasureScrubMarker() {
  if (!scrubMarker) return;
  removeLayerSafe(scrubMarker);
  scrubMarker = null;
}

export function updateMeasureScrubMarker(lat, lng) {
  if (!coreState.tools || typeof L === 'undefined' || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
  const ll = L.latLng(lat, lng);
  if (scrubMarker) { scrubMarker.setLatLng(ll); return; }
  scrubMarker = L.marker(ll, {
    icon: L.divIcon({
      className: 'vp-m-node-host vp-m-host-16',
      html: '<span class="vp-m-node vp-m-scrub"></span>',
      iconSize: [16, 16], iconAnchor: [8, 8]
    }),
    interactive: false, keyboard: false, zIndexOffset: 250
  }).addTo(coreState.tools);
}

export function clearMeasureOverlay() {
  unbindMeasureMapHooks();
  for (let i = 0; i < overlayLayers.length; i++) removeLayerSafe(overlayLayers[i]);
  overlayLayers = [];
  segmentPills = [];
  areaPill = null;
  clearMeasureScrubMarker();
}

export function drawMeasureOverlay(opts = {}) {
  clearMeasureOverlay();
  const points = Array.isArray(opts.points) ? opts.points : [];
  if (!opts.active || !points.length || !coreState.tools || typeof L === 'undefined') return;

  const areaMode = Boolean(opts.areaMode && points.length >= 3);
  const { isNight, isSatDay } = getThemeMode();
  const coreColor = isNight ? '#e0a458' : (isSatDay ? '#f09b42' : '#d96b1f');
  const haloColor = (isNight || isSatDay) ? '#0f1419' : '#ffffff';
  const llPts = points.map((p) => L.latLng(p.lat, p.lng));
  const hm = globalThis.HikeMath;

  if (areaMode) {
    overlayLayers.push(L.polygon(llPts, {
      fillColor: coreColor, fillOpacity: isNight ? 0.16 : (isSatDay ? 0.18 : 0.14),
      color: coreColor, weight: 0, opacity: 0
    }).addTo(coreState.tools));
  }
  if (llPts.length >= 2) {
    const linePts = areaMode ? llPts.concat([llPts[0]]) : llPts;
    overlayLayers.push(
      L.polyline(linePts, { color: haloColor, weight: 4, opacity: isSatDay ? 0.85 : 0.88 }).addTo(coreState.tools),
      L.polyline(linePts, { color: coreColor, weight: 2, opacity: 0.98 }).addTo(coreState.tools)
    );
  }
  for (let i = 0; i < llPts.length; i++) {
    const isStart = i === 0, isLast = i === llPts.length - 1 && llPts.length > 1;
    const size = isLast ? 16 : (isStart ? 14 : 10);
    const cls = isLast ? 'vp-m-node vp-m-last' : (isStart ? 'vp-m-node vp-m-start' : 'vp-m-node vp-m-mid');
    const hostCls = isLast ? 'vp-m-node-host vp-m-host-16' : (isStart ? 'vp-m-node-host vp-m-host-14' : 'vp-m-node-host vp-m-host-10');
    overlayLayers.push(L.marker(llPts[i], {
      icon: L.divIcon({ className: hostCls, html: '<span class="' + cls + '"></span>', iconSize: [size, size], iconAnchor: [size / 2, size / 2] }),
      interactive: false, keyboard: false, zIndexOffset: isLast ? 235 : (isStart ? 232 : 228)
    }).addTo(coreState.tools));
  }

  if (llPts.length >= 2 && hm) {
    const segDists = opts.polyline && Array.isArray(opts.polyline.segDistsM) ? opts.polyline.segDistsM : [];
    const edgeCount = areaMode ? llPts.length : (llPts.length - 1);
    for (let i = 0; i < edgeCount; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const distM = i < segDists.length
        ? segDists[i]
        : (typeof hm.haversineApproxM === 'function' ? hm.haversineApproxM(a.lat, a.lng, b.lat, b.lng) : 0);
      const label = typeof hm.formatMeasureDist === 'function' ? hm.formatMeasureDist(distM) : '';
      if (!label) continue;
      const midLl = L.latLng((a.lat + b.lat) / 2, (a.lng + b.lng) / 2);
      const marker = L.marker(midLl, {
        icon: L.divIcon({
          className: 'vp-m-pill-host',
          html: '<span class="vp-m-pill-rot" data-vp-seg-idx="' + i + '"><span class="vp-m-pill">' + esc(label) + '</span></span>',
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        }),
        interactive: false, keyboard: false, zIndexOffset: 240
      }).addTo(coreState.tools);
      overlayLayers.push(marker);
      const host = getMarkerEl(marker);
      const entry = {
        marker,
        llA: llPts[i],
        llB: llPts[(i + 1) % llPts.length],
        rotEl: host ? host.querySelector('.vp-m-pill-rot') : null,
        pillEl: host ? host.querySelector('.vp-m-pill') : null,
        widthPx: DEFAULT_SEG_PILL_W,
        measured: false,
        lastAngle: null,
        lastHidden: null
      };
      cachePillWidthOnce(entry, DEFAULT_SEG_PILL_W);
      segmentPills.push(entry);
    }

    if (areaMode && opts.polygon && opts.polygon.areaText) {
      let sumLat = 0, sumLng = 0;
      for (let i = 0; i < points.length; i++) { sumLat += points[i].lat; sumLng += points[i].lng; }
      const cLl = L.latLng(sumLat / points.length, sumLng / points.length);
      const marker = L.marker(cLl, {
        icon: L.divIcon({
          className: 'vp-m-pill-host vp-m-area-host',
          html: '<span class="vp-m-pill vp-m-area-pill">' + esc(opts.polygon.areaText) + '</span>',
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        }),
        interactive: false, keyboard: false, zIndexOffset: 242
      }).addTo(coreState.tools);
      overlayLayers.push(marker);
      const host = getMarkerEl(marker);
      areaPill = {
        marker,
        ringLatLngs: llPts,
        pillEl: host ? host.querySelector('.vp-m-area-pill') : null,
        widthPx: DEFAULT_AREA_PILL_W,
        measured: false,
        lastHidden: null
      };
      cachePillWidthOnce(areaPill, DEFAULT_AREA_PILL_W);
    }

    if (segmentPills.length || areaPill) {
      ensureMeasureMapHooks();
      syncMeasureOverlayGeometry();
      if (typeof requestAnimationFrame === 'function') {
        viewRaf = requestAnimationFrame(flushMeasureViewSync);
      }
    }
  }

  if (opts.scrubState) updateMeasureScrubMarker(opts.scrubState.lat, opts.scrubState.lng);
}
