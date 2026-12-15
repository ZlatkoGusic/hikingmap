// ViaPeak — Core Protractor: SVG uglomjer radijusa, smjer kompasa i GeoJSON krug (Nivo 1)
import { coreState, esc, bearing, brg, fmtD } from './state.js';

function buildProtractorSvgHtml(spec, radiusLabel, halfLabel) {
  const { cx, cy, size, pxRadius, showHalfRing, halfRadius, showAxes, northTri, ticks, labels, edgeSpoke } = spec;
  let s = '<svg class="radProtSvg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">';
  // Subtle dark outer halo + crisp orange rim
  s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + pxRadius.toFixed(2) + '" fill="none" stroke="rgba(12,16,14,.68)" stroke-width="4.2"/>';
  s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + pxRadius.toFixed(2) + '" fill="none" stroke="#f97316" stroke-width="2"/>';
  // Half-radius reference ring (50%)
  if (showHalfRing) {
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + halfRadius + '" fill="none" stroke="rgba(12,16,14,.55)" stroke-width="2.4" stroke-dasharray="4 5"/>';
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + halfRadius + '" fill="none" stroke="rgba(253,230,138,.78)" stroke-width="1.2" stroke-dasharray="4 5"/>';
  }
  // Subtle symmetric center crosshair (no fixed North axis line; live heading sightline sweeps 360°)
  if (showAxes) {
    const arm = Math.min(14, pxRadius * 0.18);
    s += '<line x1="' + (cx - arm).toFixed(1) + '" y1="' + cy + '" x2="' + (cx + arm).toFixed(1) + '" y2="' + cy + '" stroke="rgba(248,250,252,.65)" stroke-width="1.2"/>';
    s += '<line x1="' + cx + '" y1="' + (cy - arm).toFixed(1) + '" x2="' + cx + '" y2="' + (cy + arm).toFixed(1) + '" stroke="rgba(248,250,252,.65)" stroke-width="1.2"/>';
  }
  // Degree ticks (dark casing + bright foreground for topo & satellite readability)
  for (let i = 0; i < ticks.length; i++) {
    const t = ticks[i];
    const isN = t.deg === 0;
    const isCard = t.kind === 'cardinal';
    const isMaj = t.kind === 'major';
    const wBg = isCard ? 4 : isMaj ? 3.2 : 2.2;
    const wFg = isCard ? 2 : isMaj ? 1.5 : 1;
    const col = isN ? '#ff4d4f' : isCard ? '#ffffff' : isMaj ? '#fef3c7' : 'rgba(255,237,213,.85)';
    s += '<line x1="' + t.x1 + '" y1="' + t.y1 + '" x2="' + t.x2 + '" y2="' + t.y2 + '" stroke="rgba(12,16,14,.84)" stroke-width="' + wBg + '" stroke-linecap="round"/>';
    s += '<line x1="' + t.x1 + '" y1="' + t.y1 + '" x2="' + t.x2 + '" y2="' + t.y2 + '" stroke="' + col + '" stroke-width="' + wFg + '" stroke-linecap="round"/>';
  }
  // Crisp North pointer triangle at 0°
  s += '<polygon points="' + northTri + '" fill="#ff4d4f" stroke="rgba(12,16,14,.92)" stroke-width="1.4" stroke-linejoin="round"/>';
  // Live compass heading sightline (smjer u koji gledaš) — rotated in-place at 60 FPS inside renderHdg()
  const rayLen = Math.max(10, pxRadius - 7);
  const tipY = -(pxRadius - 2).toFixed(2);
  const headBaseY = -Math.max(6, pxRadius - 12).toFixed(2);
  s += '<g id="radHdgGrp" class="radHdgHidden">';
  s += '<g id="radHdgRay" transform="translate(' + cx + ',' + cy + ') rotate(0)">';
  s += '<line x1="0" y1="0" x2="0" y2="' + (-rayLen).toFixed(2) + '" stroke="rgba(12,16,14,.86)" stroke-width="4.4" stroke-linecap="round"/>';
  s += '<line x1="0" y1="0" x2="0" y2="' + (-rayLen).toFixed(2) + '" stroke="#00e5ff" stroke-width="2.2" stroke-linecap="round"/>';
  s += '<polygon points="0,' + tipY + ' -5,' + headBaseY + ' 5,' + headBaseY + '" fill="#00e5ff" stroke="rgba(12,16,14,.92)" stroke-width="1.4" stroke-linejoin="round"/>';
  s += '</g>';
  s += '<g id="radHdgLblG" transform="translate(' + cx + ',' + cy + ')"><text id="radHdgTxt" class="pLbl hdgLbl" x="0" y="0"></text></g>';
  s += '</g>';
  // Half-radius distance tag (placed at 225° or 315° away from edge spoke)
  if (showHalfRing && halfLabel) {
    const avoidDeg = edgeSpoke ? edgeSpoke.deg : -999;
    const tagDeg = Math.abs((((avoidDeg - 225) + 540) % 360) - 180) < 35 ? 315 : 225;
    const a = (tagDeg * Math.PI) / 180;
    const tx = +(cx + halfRadius * Math.sin(a)).toFixed(1);
    const ty = +(cy - halfRadius * Math.cos(a)).toFixed(1);
    s += '<g transform="translate(' + tx + ',' + ty + ')"><text class="pLbl ringLbl" x="0" y="0">' + esc(halfLabel) + '</text></g>';
  }
  // Outer radius distance tag (placed cleanly inside rim at 150° or 210° when room allows)
  if (radiusLabel && pxRadius >= 65) {
    const rDeg = (edgeSpoke && Math.abs((((edgeSpoke.deg - 150) + 540) % 360) - 180) < 30) ? 210 : 150;
    const a = (rDeg * Math.PI) / 180;
    const rx = +(cx + (pxRadius - 17) * Math.sin(a)).toFixed(1);
    const ry = +(cy - (pxRadius - 17) * Math.cos(a)).toFixed(1);
    s += '<g transform="translate(' + rx + ',' + ry + ')"><text class="pLbl ringLbl" x="0" y="0">R ' + esc(radiusLabel) + '</text></g>';
  }
  // Edge bearing callout right along the center->edge spoke
  if (edgeSpoke && pxRadius >= 55) {
    s += '<g transform="translate(' + edgeSpoke.labelX + ',' + edgeSpoke.labelY + ')"><text class="pLbl spokeLbl" x="0" y="0">' + esc(edgeSpoke.text) + '</text></g>';
  }
  // Counter-rotating cardinal, degree, and intercardinal labels
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    s += '<g transform="translate(' + l.x + ',' + l.y + ')"><text class="pLbl ' + l.kind + '" x="0" y="0">' + esc(l.text) + '</text></g>';
  }
  s += '</svg>';
  return s;
}

export function getProtractorEl() {
  if (!coreState.gRadProt || !coreState.gRadProt.marker) return null;
  return typeof coreState.gRadProt.marker.getElement === 'function' ? coreState.gRadProt.marker.getElement() : coreState.gRadProt.marker._icon;
}

export function syncProtractorBearing() {
  const b = (coreState.map && typeof coreState.map.getBearing === 'function') ? (Number(coreState.map.getBearing()) || 0) : 0;
  const iconEl = getProtractorEl();
  if (iconEl) {
    const svg = iconEl.querySelector('.radProtSvg');
    if (svg) {
      svg.style.transformOrigin = '50% 50%';
      svg.style.transform = Math.abs(b) > 0.05 ? 'rotate(' + (-b).toFixed(2) + 'deg)' : '';
      svg.style.setProperty('--cr', b.toFixed(2) + 'deg');
      svg.style.setProperty('--crt', '0s');
    }
  }
  syncBearingRoseRotation(b);
}

export function updateProtractorHeading() {
  if (!coreState.gRadProt || !coreState.gRadProt.spec || !coreState.gRadProt.marker || !coreState.tools.hasLayer(coreState.gRadProt.marker)) return;
  const iconEl = getProtractorEl();
  if (!iconEl) return;
  const grp = iconEl.querySelector('#radHdgGrp');
  if (!grp) return;
  const hasHdg = Boolean(gotOri || gpsMode || hdgAt > 0);
  if (!hasHdg) {
    grp.classList.add('radHdgHidden');
    return;
  }
  const { cx, cy, pxRadius } = coreState.gRadProt.spec;
  const geom = HikeMath.calcHeadingRayGeometry(cx, cy, pxRadius, hdg);
  if (!geom) return;
  grp.classList.remove('radHdgHidden');
  const ray = iconEl.querySelector('#radHdgRay');
  if (ray) ray.setAttribute('transform', 'translate(' + cx + ',' + cy + ') rotate(' + geom.deg + ')');
  const lblG = iconEl.querySelector('#radHdgLblG');
  const txt = iconEl.querySelector('#radHdgTxt');
  if (lblG && txt) {
    lblG.setAttribute('transform', 'translate(' + geom.labelX + ',' + geom.labelY + ')');
    txt.textContent = pxRadius >= 55 ? brg(geom.angleNorm) : '';
  }
}

export function removeProtractorMarker() {
  if (coreState.gRadProt && coreState.gRadProt.marker) {
    if (coreState.tools.hasLayer(coreState.gRadProt.marker)) coreState.tools.removeLayer(coreState.gRadProt.marker);
    coreState.gRadProt.marker = null;
    coreState.gRadProt.spec = null;
  }
}

export function redrawRadiusProtractor() {
  if (!coreState.gRadProt) return;
  removeProtractorMarker();
  const pitch = (coreState.map && coreState.map._ml && typeof coreState.map._ml.getPitch === 'function') ? (Number(coreState.map._ml.getPitch()) || 0) : 0;
  // In 3D tilted view, hide flat screen-space SVG protractor so native 3D-draped GeoJSON circle stays accurate
  if (pitch > 5) return;
  const c = coreState.gRadProt.center;
  const r = coreState.gRadProt.radiusM;
  const east = HikeMath.destinationPoint(c.lat, c.lng, r, 90);
  const pC = coreState.map.latLngToLayerPoint(c);
  const pE = coreState.map.latLngToLayerPoint(L.latLng(east.lat, east.lng));
  const pxR = Math.hypot(pE.x - pC.x, pE.y - pC.y);
  const edgeBrg = coreState.gRadProt.edge ? bearing(c, coreState.gRadProt.edge) : null;
  const spec = HikeMath.buildProtractorSpec(pxR, { edgeBearingDeg: edgeBrg });
  if (!spec) return;
  coreState.gRadProt.spec = spec;
  const html = buildProtractorSvgHtml(spec, fmtD(r), fmtD(r / 2));
  const icon = L.divIcon({
    className: 'radProtIcon',
    html,
    iconSize: [spec.size, spec.size],
    iconAnchor: [spec.cx, spec.cy]
  });
  coreState.gRadProt.marker = L.marker(c, { icon, interactive: false, keyboard: false, zIndexOffset: 200 }).addTo(coreState.tools);
  syncProtractorBearing();
  updateProtractorHeading();
}

export function syncRadiusGeoJson() {
  if (!coreState.gRadProt) {
    if (coreState.map && typeof coreState.map.clearRadiusGeoJson === 'function') coreState.map.clearRadiusGeoJson();
    return;
  }
  const fc = HikeMath.buildRadiusGeoJson(coreState.gRadProt.center, coreState.gRadProt.radiusM, {
    edge: coreState.gRadProt.edge,
    steps: 64
  });
  if (coreState.map && typeof coreState.map.setRadiusGeoJson === 'function') coreState.map.setRadiusGeoJson(fc);
}

/* --- Swiss Instrument Grade Bearing Overlay (GPS/A -> B, 0 inline styles) --- */
let bearingLayers = [];
let bearingRoseMarker = null;
let bearingMidMarker = null;
let bearingEndPts = null;
let bearingHooksBound = false;

function syncBearingRoseRotation(mapBearingDeg) {
  if (!bearingRoseMarker) return;
  const el = typeof bearingRoseMarker.getElement === 'function' ? bearingRoseMarker.getElement() : bearingRoseMarker._icon;
  if (!el) return;
  const svg = el.querySelector('.vp-bearing-rose-svg');
  if (!svg) return;
  const b = Number.isFinite(mapBearingDeg) ? mapBearingDeg : 0;
  svg.style.transform = Math.abs(b) > 0.05 ? 'rotate(' + (-b).toFixed(2) + 'deg)' : '';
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
  coreState.map.on('rotate', () => {
    if (!bearingRoseMarker) return;
    const b = typeof coreState.map.getBearing === 'function' ? (Number(coreState.map.getBearing()) || 0) : 0;
    syncBearingRoseRotation(b);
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
