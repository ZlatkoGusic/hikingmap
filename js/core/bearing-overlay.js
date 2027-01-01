// ViaPeak — Swiss Instrument Grade Bearing Overlay (GPS/A -> B, unified arrow-pill at B, Level 1)
// Single marker at B with red triangular SVG tip pinned at (0,0) = B, aligned on A->B axis,
// cached pill width (0 layout reads on move/zoom/rotate/pitch), and full listener cleanup on close.
import { coreState, esc } from './state.js';

const COMPACT_MARGIN_PX = 44;
const DEFAULT_UNIT_W = 96;

let bearingLayers = [];
let bearingRoseMarker = null;
let bearingUnitMarker = null;
let unitRotEl = null;
let unitBodyEl = null;
let hasUnitLabel = false;
let cachedUnitWidth = DEFAULT_UNIT_W;
let cachedUnitMeasured = false;
let lastUnitAngle = null;
let lastUnitSide = null;
let lastUnitCompact = null;
let bearingEndPts = null;
let bearingHooksBound = false;
let bearingViewRaf = 0;
let lastBearingTransform = null;
let boundMapRef = null;

function fallbackArrowPillLayout(pA, pB, pillW) {
  const dx = pB.x - pA.x;
  const dy = pB.y - pA.y;
  const lenPx = Math.hypot(dx, dy);
  if (lenPx < 1e-3) {
    return { valid: false, lenPx: 0, rawDeg: 0, normDeg: 0, pointsRight: true, side: 'right', compact: true };
  }
  let rawDeg = Math.atan2(dy, dx) * (180 / Math.PI);
  if (Math.abs(rawDeg) < 1e-9) rawDeg = 0;
  const pointsRight = rawDeg > -90 && rawDeg <= 90;
  let normDeg = pointsRight ? rawDeg : (rawDeg > 90 ? rawDeg - 180 : rawDeg + 180);
  if (Math.abs(normDeg) < 1e-9) normDeg = 0;
  return {
    valid: true,
    lenPx,
    rawDeg,
    normDeg,
    pointsRight,
    side: pointsRight ? 'right' : 'left',
    compact: lenPx < (pillW + COMPACT_MARGIN_PX)
  };
}

function getMarkerEl(marker) {
  if (!marker) return null;
  return typeof marker.getElement === 'function' ? marker.getElement() : (marker._icon || null);
}

function measureUnitWidthOnce() {
  if (cachedUnitMeasured || !unitBodyEl) return;
  if (unitRotEl && unitRotEl.classList.contains('is-compact')) return;
  const w = Number(unitBodyEl.offsetWidth) || 0;
  if (w > 4) {
    cachedUnitWidth = w;
    cachedUnitMeasured = true;
  }
}

export function syncBearingRoseRotation(mapBearingDeg) {
  if (!bearingRoseMarker) return;
  const el = getMarkerEl(bearingRoseMarker);
  if (!el) return;
  const svg = el.querySelector('.vp-bearing-rose-svg');
  if (!svg) return;
  const b = Number.isFinite(mapBearingDeg) ? mapBearingDeg : 0;
  const tf = Math.abs(b) > 0.05 ? 'rotate(' + (-b).toFixed(1) + 'deg)' : '';
  if (tf !== lastBearingTransform || svg.style.transform !== tf) {
    lastBearingTransform = tf;
    svg.style.transform = tf;
  }
}

export function syncBearingOverlayGeometry() {
  if (!bearingEndPts || !coreState.map || typeof coreState.map.latLngToContainerPoint !== 'function') return;
  if (!unitRotEl && bearingUnitMarker) {
    const host = getMarkerEl(bearingUnitMarker);
    unitRotEl = host ? host.querySelector('.vp-brg-unit-rot') : null;
    unitBodyEl = host ? host.querySelector('.vp-brg-pill-body') : null;
    measureUnitWidthOnce();
  }
  if (!unitRotEl) return;

  const pA = coreState.map.latLngToContainerPoint(bearingEndPts[0]);
  const pB = coreState.map.latLngToContainerPoint(bearingEndPts[1]);
  if (!pA || !pB || !Number.isFinite(pA.x) || !Number.isFinite(pB.x)) return;

  const hm = globalThis.HikeMath;
  const layout = hm && typeof hm.computeBearingArrowPillLayout === 'function'
    ? hm.computeBearingArrowPillLayout(pA, pB, cachedUnitWidth, { marginPx: COMPACT_MARGIN_PX })
    : fallbackArrowPillLayout(pA, pB, cachedUnitWidth);

  const degStr = layout.normDeg.toFixed(1);
  if (lastUnitAngle !== degStr) {
    lastUnitAngle = degStr;
    unitRotEl.style.transform = 'rotate(' + degStr + 'deg)';
    unitRotEl.dataset.angle = degStr;
  }
  if (lastUnitSide !== layout.side) {
    lastUnitSide = layout.side;
    unitRotEl.dataset.side = layout.side;
    unitRotEl.classList.toggle('is-side-right', layout.side === 'right');
    unitRotEl.classList.toggle('is-side-left', layout.side === 'left');
  }
  const isCompact = !hasUnitLabel || layout.compact;
  if (lastUnitCompact !== isCompact) {
    lastUnitCompact = isCompact;
    unitRotEl.classList.toggle('is-compact', isCompact);
  }
}

function flushBearingViewSync() {
  bearingViewRaf = 0;
  if (!coreState.map) return;
  if (!cachedUnitMeasured) measureUnitWidthOnce();
  if (bearingRoseMarker) {
    const b = typeof coreState.map.getBearing === 'function' ? (Number(coreState.map.getBearing()) || 0) : 0;
    syncBearingRoseRotation(b);
  }
  syncBearingOverlayGeometry();
}

function onBearingViewMove() {
  if (!bearingRoseMarker && !bearingUnitMarker) return;
  if (typeof requestAnimationFrame !== 'function') {
    flushBearingViewSync();
    return;
  }
  if (!bearingViewRaf) bearingViewRaf = requestAnimationFrame(flushBearingViewSync);
}

function onBearingViewSettle() {
  if (bearingViewRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(bearingViewRaf);
    bearingViewRaf = 0;
  }
  flushBearingViewSync();
}

function unbindBearingMapHooks() {
  if (bearingViewRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(bearingViewRaf);
    bearingViewRaf = 0;
  }
  const m = boundMapRef || coreState.map;
  if (bearingHooksBound && m && typeof m.off === 'function') {
    m.off('move zoom rotate pitch', onBearingViewMove);
    m.off('rotateend zoomend moveend pitchend', onBearingViewSettle);
  }
  bearingHooksBound = false;
  boundMapRef = null;
}

function ensureBearingMapHooks() {
  if (!coreState.map || typeof coreState.map.on !== 'function') return;
  if (bearingHooksBound && boundMapRef === coreState.map) return;
  unbindBearingMapHooks();
  bearingHooksBound = true;
  boundMapRef = coreState.map;
  coreState.map.on('move zoom rotate pitch', onBearingViewMove);
  coreState.map.on('rotateend zoomend moveend pitchend', onBearingViewSettle);
}

function buildBearingRoseSvg(azDeg) {
  const az = Number.isFinite(azDeg) ? azDeg.toFixed(1) : '0';
  return '<svg class="vp-bearing-rose-svg" width="60" height="60" viewBox="0 0 60 60" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
    '<circle class="vp-brg-halo" cx="30" cy="30" r="24"/>' +
    '<circle class="vp-brg-ring" cx="30" cy="30" r="24"/>' +
    '<line class="vp-brg-tick" x1="30" y1="6" x2="30" y2="10.5"/>' +
    '<line class="vp-brg-tick" x1="54" y1="30" x2="49.5" y2="30"/>' +
    '<line class="vp-brg-tick" x1="30" y1="54" x2="30" y2="49.5"/>' +
    '<line class="vp-brg-tick" x1="6" y1="30" x2="10.5" y2="30"/>' +
    '<polygon class="vp-brg-north" points="30,2 27.2,7.5 32.8,7.5"/>' +
    '<g transform="rotate(' + az + ' 30 30)">' +
      '<line class="vp-brg-spoke-bg" x1="30" y1="30" x2="30" y2="9"/>' +
      '<line class="vp-brg-spoke" x1="30" y1="30" x2="30" y2="9"/>' +
      '<polygon class="vp-brg-spoke-tip" points="30,5.5 27.4,11.5 32.6,11.5"/>' +
    '</g></svg>';
}

function buildBearingUnitHtml(midLabel) {
  const body = midLabel ? '<span class="vp-brg-pill-body">' + esc(midLabel) + '</span>' : '';
  const compactCls = midLabel ? '' : ' is-compact';
  return '<span class="vp-brg-unit-rot is-side-right' + compactCls + '" data-side="right" aria-hidden="true">' +
    '<span class="vp-brg-unit-inner">' +
      body +
      '<svg class="vp-brg-tip-svg" width="12" height="22" viewBox="0 0 12 22" preserveAspectRatio="none" fill="none" aria-hidden="true">' +
        '<polygon class="vp-brg-tip-fill" points="0,0.5 11.75,11 0,21.5"/>' +
        '<polygon class="vp-brg-tip-stroke" points="0.75,1.25 11.25,11 0.75,20.75"/>' +
      '</svg>' +
    '</span>' +
  '</span>';
}

export function clearBearingMapOverlay() {
  unbindBearingMapHooks();
  for (let i = 0; i < bearingLayers.length; i++) {
    const lyr = bearingLayers[i];
    try { if (coreState.tools && coreState.tools.hasLayer(lyr)) coreState.tools.removeLayer(lyr); } catch (e) {}
    try { if (coreState.map && typeof coreState.map.removeLayer === 'function') coreState.map.removeLayer(lyr); } catch (e) {}
  }
  bearingLayers = [];
  bearingRoseMarker = null;
  bearingUnitMarker = null;
  unitRotEl = null;
  unitBodyEl = null;
  hasUnitLabel = false;
  cachedUnitWidth = DEFAULT_UNIT_W;
  cachedUnitMeasured = false;
  lastUnitAngle = null;
  lastUnitSide = null;
  lastUnitCompact = null;
  bearingEndPts = null;
  lastBearingTransform = null;
}

export function drawBearingMapOverlay(a, b, opts = {}) {
  clearBearingMapOverlay();
  if (!a || !coreState.tools || typeof L === 'undefined') return;
  const llA = L.latLng(a.lat, a.lng);
  const body = typeof document !== 'undefined' ? document.body : null;
  const isNight = Boolean(body && (body.getAttribute('data-theme') === 'night' || body.classList.contains('g-night')));
  const isSatDay = Boolean(!isNight && body && body.classList.contains('sat-on'));
  const isGps = opts.originMode === 'gps';

  if (b && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng))) {
    const llB = L.latLng(b.lat, b.lng);
    bearingEndPts = [llA, llB];
    const haloColor = (isNight || isSatDay) ? '#0f1419' : '#ffffff';
    const haloOpacity = isSatDay ? 0.85 : 0.88;
    const coreColor = isNight ? '#e0a458' : (isSatDay ? '#f09b42' : '#d96b1f');
    const halo = L.polyline([llA, llB], { color: haloColor, weight: 3.8, opacity: haloOpacity }).addTo(coreState.tools);
    const core = L.polyline([llA, llB], { color: coreColor, weight: 1.9, opacity: 0.99 }).addTo(coreState.tools);
    bearingLayers.push(halo, core);

    const roseIcon = L.divIcon({
      className: 'vp-bearing-rose-host',
      html: buildBearingRoseSvg(opts.trueAzDeg),
      iconSize: [60, 60],
      iconAnchor: [30, 30]
    });
    bearingRoseMarker = L.marker(llA, { icon: roseIcon, interactive: false, keyboard: false, zIndexOffset: 210 }).addTo(coreState.tools);
    bearingLayers.push(bearingRoseMarker);

    const labelStr = opts.midLabel ? String(opts.midLabel).trim() : '';
    hasUnitLabel = Boolean(labelStr);
    cachedUnitWidth = labelStr ? Math.max(76, Math.round(labelStr.length * 6.8 + 18)) : DEFAULT_UNIT_W;
    cachedUnitMeasured = false;

    bearingUnitMarker = L.marker(llB, {
      icon: L.divIcon({
        className: 'vp-brg-unit-host',
        html: buildBearingUnitHtml(labelStr),
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 230
    }).addTo(coreState.tools);
    bearingLayers.push(bearingUnitMarker);

    const host = getMarkerEl(bearingUnitMarker);
    unitRotEl = host ? host.querySelector('.vp-brg-unit-rot') : null;
    unitBodyEl = host ? host.querySelector('.vp-brg-pill-body') : null;
    measureUnitWidthOnce();

    ensureBearingMapHooks();
    const mapB = (coreState.map && typeof coreState.map.getBearing === 'function') ? (Number(coreState.map.getBearing()) || 0) : 0;
    syncBearingRoseRotation(mapB);
    syncBearingOverlayGeometry();
    if (typeof requestAnimationFrame === 'function') {
      bearingViewRaf = requestAnimationFrame(flushBearingViewSync);
    }
  }

  if (!isGps) {
    const pinA = L.marker(llA, {
      icon: L.divIcon({
        className: 'vp-pin-host',
        html: '<span class="vp-pin vp-pin-a">A</span>',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 230
    }).addTo(coreState.tools);
    bearingLayers.push(pinA);
  }
}
