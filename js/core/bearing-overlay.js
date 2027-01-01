// ViaPeak — Swiss Instrument Grade Bearing Overlay (GPS/A -> B, red SVG arrowhead + top-aligned label, Level 1)
// Split out of js/core/protractor.js; live move/zoom/rotate/pitch updates with full listener cleanup on close.
import { coreState, esc } from './state.js';

let bearingLayers = [];
let bearingRoseMarker = null;
let bearingMidMarker = null;
let bearingArrowMarker = null;
let bearingEndPts = null;
let bearingHooksBound = false;
let bearingViewRaf = 0;
let lastBearingTransform = null;
let boundMapRef = null;

function fallbackPlacement(pA, pB, halfW) {
  const dx = pB.x - pA.x;
  const dy = pB.y - pA.y;
  const lenPx = Math.hypot(dx, dy);
  if (lenPx < 1e-3) {
    return { visible: false, arrowAngleDeg: -90, labelAngleDeg: 0, offsetFromBPx: { x: 0, y: 0 } };
  }
  const arrowAngleDeg = Math.atan2(dy, dx) * (180 / Math.PI);
  let labelAngleDeg = arrowAngleDeg;
  while (labelAngleDeg <= -90) labelAngleDeg += 180;
  while (labelAngleDeg > 90) labelAngleDeg -= 180;
  const ux = dx / lenPx;
  const uy = dy / lenPx;
  const idealBack = halfW + 18;
  const tight = lenPx < idealBack + 36;
  const back = tight ? Math.min(idealBack, lenPx * 0.44) : idealBack;
  const perp = tight ? 20 : 16;
  const rad = labelAngleDeg * (Math.PI / 180);
  const rx = Math.cos(rad);
  const ry = Math.sin(rad);
  return {
    visible: lenPx >= 44,
    arrowAngleDeg,
    labelAngleDeg: Math.abs(labelAngleDeg) < 1e-9 ? 0 : labelAngleDeg,
    offsetFromBPx: { x: -ux * back + ry * perp, y: -uy * back - rx * perp }
  };
}

export function syncBearingRoseRotation(mapBearingDeg) {
  if (!bearingRoseMarker) return;
  const el = typeof bearingRoseMarker.getElement === 'function' ? bearingRoseMarker.getElement() : bearingRoseMarker._icon;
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
  const pA = coreState.map.latLngToContainerPoint(bearingEndPts[0]);
  const pB = coreState.map.latLngToContainerPoint(bearingEndPts[1]);
  if (!pA || !pB || !Number.isFinite(pA.x) || !Number.isFinite(pB.x)) return;

  const midHost = bearingMidMarker
    ? (typeof bearingMidMarker.getElement === 'function' ? bearingMidMarker.getElement() : bearingMidMarker._icon)
    : null;
  const midLabelEl = midHost ? midHost.querySelector('.vp-brg-mid') : null;
  const measuredW = midLabelEl ? midLabelEl.offsetWidth : 0;
  const halfW = measuredW > 10 ? measuredW / 2 : 44;

  const hm = globalThis.HikeMath;
  const placement = hm && typeof hm.computeBearingArrowAndLabelPlacement === 'function'
    ? hm.computeBearingArrowAndLabelPlacement(pA, pB, { labelHalfWidthPx: halfW })
    : fallbackPlacement(pA, pB, halfW);

  if (bearingArrowMarker) {
    const arrHost = typeof bearingArrowMarker.getElement === 'function' ? bearingArrowMarker.getElement() : bearingArrowMarker._icon;
    const arrRot = arrHost ? arrHost.querySelector('.vp-brg-arrow-rot') : null;
    if (arrRot) {
      const aDeg = placement.arrowAngleDeg.toFixed(1);
      arrRot.style.transform = 'rotate(' + aDeg + 'deg)';
      arrRot.dataset.angle = aDeg;
    }
  }

  if (midHost) {
    midHost.classList.toggle('vp-brg-mid-hidden', !placement.visible);
    const posEl = midHost.querySelector('.vp-brg-mid-pos');
    if (posEl) {
      const ox = placement.offsetFromBPx.x.toFixed(1);
      const oy = placement.offsetFromBPx.y.toFixed(1);
      const lDeg = placement.labelAngleDeg.toFixed(1);
      posEl.style.transform = 'translate(' + ox + 'px, ' + oy + 'px) rotate(' + lDeg + 'deg)';
      posEl.dataset.angle = lDeg;
    }
  }
}

function flushBearingViewSync() {
  bearingViewRaf = 0;
  if (!coreState.map) return;
  if (bearingRoseMarker) {
    const b = typeof coreState.map.getBearing === 'function' ? (Number(coreState.map.getBearing()) || 0) : 0;
    syncBearingRoseRotation(b);
  }
  syncBearingOverlayGeometry();
}

function onBearingViewMove() {
  if (!bearingRoseMarker && !bearingArrowMarker && !bearingMidMarker) return;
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

function buildBearingArrowHtml() {
  return '<span class="vp-brg-arrow-rot" aria-hidden="true">' +
    '<svg class="vp-brg-arrow-svg" width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">' +
      '<path class="vp-brg-arrow-halo" d="M5.5 6.25L13.5 11L5.5 15.75"/>' +
      '<path class="vp-brg-arrow-stroke" d="M5.5 6.25L13.5 11L5.5 15.75"/>' +
    '</svg>' +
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
  bearingMidMarker = null;
  bearingArrowMarker = null;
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

    bearingArrowMarker = L.marker(llB, {
      icon: L.divIcon({
        className: 'vp-brg-arrow-host',
        html: buildBearingArrowHtml(),
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 230
    }).addTo(coreState.tools);
    bearingLayers.push(bearingArrowMarker);

    if (opts.midLabel) {
      const midIcon = L.divIcon({
        className: 'vp-brg-mid-host',
        html: '<span class="vp-brg-mid-pos"><span class="vp-brg-mid">' + esc(opts.midLabel) + '</span></span>',
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });
      bearingMidMarker = L.marker(llB, { icon: midIcon, interactive: false, keyboard: false, zIndexOffset: 225 }).addTo(coreState.tools);
      bearingLayers.push(bearingMidMarker);
    }

    ensureBearingMapHooks();
    const mapB = (coreState.map && typeof coreState.map.getBearing === 'function') ? (Number(coreState.map.getBearing()) || 0) : 0;
    syncBearingRoseRotation(mapB);
    syncBearingOverlayGeometry();
    if (typeof requestAnimationFrame === 'function') {
      bearingViewRaf = requestAnimationFrame(flushBearingViewSync);
    }
  }

  // Render circular A pin ONLY in manual A -> B mode; in GPS mode live red GPS arrow + compass rose mark origin cleanly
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
