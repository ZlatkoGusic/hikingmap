// ViaPeak — Swiss Instrument Grade Bearing Overlay (GPS/A -> B, 0 inline styles, Level 1)
// Split out of js/core/protractor.js to maintain <= 305 line ceiling and rAF-coalesced rotation updates.
import { coreState, esc } from './state.js';

let bearingLayers = [];
let bearingRoseMarker = null;
let bearingMidMarker = null;
let bearingEndPts = null;
let bearingHooksBound = false;
let bearingRotRaf = 0;
let lastBearingTransform = null;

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

function syncBearingMidVisibility() {
  if (!bearingMidMarker || !bearingEndPts || !coreState.map || typeof coreState.map.latLngToContainerPoint !== 'function') return;
  const el = typeof bearingMidMarker.getElement === 'function' ? bearingMidMarker.getElement() : bearingMidMarker._icon;
  if (!el) return;
  const pA = coreState.map.latLngToContainerPoint(bearingEndPts[0]);
  const pB = coreState.map.latLngToContainerPoint(bearingEndPts[1]);
  const pxLen = Math.hypot(pB.x - pA.x, pB.y - pA.y);
  el.classList.toggle('vp-brg-mid-hidden', pxLen < 75);
}

function ensureBearingMapHooks() {
  if (bearingHooksBound || !coreState.map || typeof coreState.map.on !== 'function') return;
  bearingHooksBound = true;
  const flushBearingRot = () => {
    bearingRotRaf = 0;
    if (!bearingRoseMarker) return;
    const b = typeof coreState.map.getBearing === 'function' ? (Number(coreState.map.getBearing()) || 0) : 0;
    syncBearingRoseRotation(b);
  };
  coreState.map.on('rotate', () => {
    if (!bearingRoseMarker) return;
    if (typeof requestAnimationFrame !== 'function') { flushBearingRot(); return; }
    if (!bearingRotRaf) bearingRotRaf = requestAnimationFrame(flushBearingRot);
  });
  coreState.map.on('rotateend', () => {
    if (bearingRotRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(bearingRotRaf); bearingRotRaf = 0; }
    flushBearingRot();
  });
  coreState.map.on('zoomend', () => {
    syncBearingMidVisibility();
  });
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

export function clearBearingMapOverlay() {
  for (let i = 0; i < bearingLayers.length; i++) {
    const lyr = bearingLayers[i];
    try { if (coreState.tools && coreState.tools.hasLayer(lyr)) coreState.tools.removeLayer(lyr); } catch (e) {}
    try { if (coreState.map && typeof coreState.map.removeLayer === 'function') coreState.map.removeLayer(lyr); } catch (e) {}
  }
  bearingLayers = [];
  bearingRoseMarker = null;
  bearingMidMarker = null;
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
    ensureBearingMapHooks();
    const mapB = (coreState.map && typeof coreState.map.getBearing === 'function') ? (Number(coreState.map.getBearing()) || 0) : 0;
    syncBearingRoseRotation(mapB);

    if (opts.midLabel) {
      const mid = L.latLng((a.lat + b.lat) / 2, (a.lng + b.lng) / 2);
      const midIcon = L.divIcon({
        className: 'vp-brg-mid-host',
        html: '<span class="vp-brg-mid">' + esc(opts.midLabel) + '</span>',
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });
      bearingMidMarker = L.marker(mid, { icon: midIcon, interactive: false, keyboard: false, zIndexOffset: 220 }).addTo(coreState.tools);
      bearingLayers.push(bearingMidMarker);
      syncBearingMidVisibility();
    }

    const pinB = L.marker(llB, {
      icon: L.divIcon({
        className: 'vp-pin-host',
        html: '<span class="vp-pin vp-pin-b">B</span>',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 230
    }).addTo(coreState.tools);
    bearingLayers.push(pinB);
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
