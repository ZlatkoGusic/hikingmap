// ViaPeak — Alat #1: Info tačke (.vp-card Glance -> Deep Dive, 0 inline styles, Alpine Day/Night + Glove safe)
// Offline-first DEM elevation, Horn slope/aspect/zone, TPI, ISA pressure, compact 72-az solar SVG, 1-row DD/DMS/UTM coords.
import { uiState, gSheetItems, gSheetHighlight } from './state.js';

const COORD_MODES = ['dd', 'dms', 'utm'];
const COORD_LABELS = { dd: 'DD', dms: 'DMS', utm: 'UTM' };
const PIN_DAY = '#d96b1f', PIN_NIGHT = '#e0a458', PIN_SAT = '#f09b42';

let reqId = 0, activePt = null, activeNearNm = '', activeData = null;
let expanded = false, coordFmt = 'dd', copiedTimer = null, copiedOn = false, pinLayer = null;

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');
const getEls = () => ({
  ipEl: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  infoEl: typeof $ === 'function' ? $('info') : document.getElementById('info')
});

function removePin() {
  if (!pinLayer) return;
  try { if (typeof map !== 'undefined' && map) map.removeLayer(pinLayer); } catch (e) {}
  try { if (typeof tools !== 'undefined' && tools) tools.removeLayer(pinLayer); } catch (e) {}
  pinLayer = null;
}

function setPin(p) {
  removePin();
  if (!p || typeof L === 'undefined' || typeof tools === 'undefined' || !tools) return;
  const body = typeof document !== 'undefined' ? document.body : null;
  const isNight = Boolean(body && (body.getAttribute('data-theme') === 'night' || body.classList.contains('g-night')));
  const isSatDay = Boolean(!isNight && body && body.classList.contains('sat-on'));
  pinLayer = L.circleMarker([p.lat, p.lng], {
    radius: 7,
    color: (isNight || isSatDay) ? '#0f1419' : '#ffffff',
    weight: 2.5,
    fillColor: isNight ? PIN_NIGHT : (isSatDay ? PIN_SAT : PIN_DAY),
    fillOpacity: 1
  }).addTo(tools);
}

export const redrawPointInfoPin = () => { if (activePt) setPin(activePt); };

function formatCoords(p, fmt) {
  if (!p) return '—';
  if (fmt === 'dms' && typeof dms === 'function') return dms(p.lat, 'N', 'S') + ' ' + dms(p.lng, 'E', 'W');
  if (fmt === 'utm' && typeof utm === 'function') return utm(p.lat, p.lng);
  return p.lat.toFixed(5) + ', ' + p.lng.toFixed(5);
}

function resolveNearName(p) {
  if (typeof gLastPlace !== 'undefined' && gLastPlace && gLastPlace.ll && typeof dist === 'function') {
    try { if (dist(p, gLastPlace.ll) < 250 && gLastPlace.name) return String(gLastPlace.name); } catch (e) {}
  }
  return '';
}

function buildSourceBadge(data, loading) {
  if (loading) return { cls: 'vp-b-wait', text: 'Učitavam…' };
  if (!data) return { cls: 'vp-b-miss', text: 'Bez DEM' };
  if (data.source === 'dem') return { cls: 'vp-b-dem', text: 'DEM' };
  if (data.source === 'online') return { cls: 'vp-b-on', text: 'Online' };
  return { cls: 'vp-b-miss', text: 'Bez DEM' };
}

function buildGpsLineHtml(p, data) {
  if (typeof me === 'undefined' || !me || !Number.isFinite(me.lat) || !Number.isFinite(me.lng)) return '';
  const dM = typeof dist === 'function' ? dist(me, p) : NaN;
  const az = typeof bearing === 'function' ? bearing(me, p) : NaN;
  const parts = [];
  if (Number.isFinite(dM)) parts.push(typeof fmtD === 'function' ? fmtD(dM) : Math.round(dM) + ' m');
  if (Number.isFinite(az)) parts.push(typeof brg === 'function' ? brg(az) : Math.round(az) + '°');
  if (data && Number.isFinite(data.elevM) && Number.isFinite(me.alt)) {
    const dh = Math.round(data.elevM - me.alt);
    parts.push((dh >= 0 ? '+' : '−') + Math.abs(dh) + ' m');
    if (Math.abs(dh) >= 150 && globalThis.HikeMath && typeof globalThis.HikeMath.tempDeltaC === 'function') {
      const dt = globalThis.HikeMath.tempDeltaC(dh);
      if (Number.isFinite(dt)) parts.push((dt > 0 ? '+' : '−') + Math.abs(dt).toFixed(1) + '°C');
    }
  }
  return parts.length ? '<div class="vp-sub vp-sub-gps">' + escHtml(parts.join(' · ')) + '</div>' : '';
}

function buildSolarSvg(solar) {
  if (!solar || !Array.isArray(solar.arcPoints) || solar.arcPoints.length < 2) return '';
  const padX = 8, baseY = 33, topY = 5, spanX = 244;
  const maxAlt = Math.max(30, Math.min(90, Math.ceil((solar.maxSunAltDeg || 45) / 10) * 10 + 10));
  const xOf = (f) => padX + f * spanX;
  const yOf = (alt) => baseY - (Math.max(0, Math.min(maxAlt, alt)) / maxAlt) * (baseY - topY);
  const pts = solar.arcPoints;
  const astroD = pts.map((pt, i) => (i ? 'L' : 'M') + xOf(pt.frac).toFixed(1) + ' ' + yOf(pt.sunAlt).toFixed(1)).join(' ');
  let litD = '', inSeg = false;
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i];
    if (pt.lit && pt.sunAlt >= 0) {
      litD += (inSeg ? 'L' : 'M') + xOf(pt.frac).toFixed(1) + ' ' + yOf(pt.sunAlt).toFixed(1) + ' ';
      inSeg = true;
    } else inSeg = false;
  }
  const ridgePoly = solar.hasTopo
    ? '<polygon class="vp-svg-ridge" points="' + xOf(0).toFixed(1) + ',' + baseY + ' ' +
      pts.map(pt => xOf(pt.frac).toFixed(1) + ',' + yOf(pt.horizonAlt).toFixed(1)).join(' ') + ' ' + xOf(1).toFixed(1) + ',' + baseY + '"/>'
    : '';
  const sunDot = (solar.isSunUpAstro && Number.isFinite(solar.nowFrac))
    ? '<circle class="vp-svg-sun ' + (solar.isSunUpTopo ? 'is-lit' : 'is-shade') + '" cx="' + xOf(solar.nowFrac).toFixed(1) + '" cy="' + yOf(Math.max(0, solar.nowSunAlt)).toFixed(1) + '" r="3.5"/>'
    : '';
  return '<svg class="vp-solar-svg" viewBox="0 0 260 38" aria-hidden="true"><line class="vp-svg-base" x1="8" y1="33" x2="252" y2="33"/>' +
    ridgePoly + '<path class="vp-svg-astro" d="' + astroD + '"/>' +
    (litD ? '<path class="vp-svg-lit" d="' + litD.trim() + '"/>' : '') + sunDot + '</svg>';
}

function buildSolarSectionHtml(solar) {
  const hm = globalThis.HikeMath;
  if (!solar || !hm) return '';
  const astroTxt = solar.astroStatus === 'polar-day'
    ? 'Polarni dan'
    : (solar.astroStatus === 'polar-night' ? 'Polarna noć' : hm.formatTimeHm(solar.astroSunriseMs) + ' – ' + hm.formatTimeHm(solar.astroSunsetMs));
  let headline, sub;
  if (solar.hasTopo) {
    const topoTxt = (Number.isFinite(solar.topoSunriseMs) && Number.isFinite(solar.topoSunsetMs))
      ? hm.formatTimeHm(solar.topoSunriseMs) + ' – ' + hm.formatTimeHm(solar.topoSunsetMs)
      : 'U sjeni';
    const loss = Math.round(solar.shadowLossMin || 0);
    headline = 'Sunce ' + topoTxt + ' · ' + hm.formatDurationHm(solar.directSunMin);
    sub = 'Astro ' + astroTxt + (loss > 0 ? ' · Sjena −' + hm.formatDurationHm(loss) : ' · Bez sjene');
  } else {
    headline = 'Astronomski ' + astroTxt + ' · ' + hm.formatDurationHm(solar.astroDaylightMin);
    sub = 'Bez offline DEM horizonta';
  }
  return '<div class="vp-sec vp-solar"><div class="vp-sec-hd"><span class="vp-sec-t">' + ic('sun') +
    ' Sunce na tački</span><span class="vp-sec-v">' + escHtml(headline) + '</span></div>' +
    buildSolarSvg(solar) + '<div class="vp-solar-meta">' + escHtml(sub) + '</div></div>';
}

function buildTerrainGridHtml(data) {
  const hm = globalThis.HikeMath;
  const hasSlope = Boolean(data && data.slope);
  const slopeMain = hasSlope && hm ? hm.formatSlopeDegPct(data.slope.slopeDeg, data.slope.slopePct) : '—';
  const slopeSub = hasSlope
    ? (data.slope.zone.short + (data.slope.aspectCompass && data.slope.aspectCompass !== '—' ? ' · ' + data.slope.aspectCompass : ''))
    : 'Bez DEM';
  const hasTpi = Boolean(data && data.tpi);
  const tpiSub = hasTpi
    ? ('TPI ' + (data.tpi.tpiM >= 0 ? '+' : '−') + Math.round(Math.abs(data.tpi.tpiM)) + ' m')
    : (data && data.source === 'online' ? 'Open-Meteo' : 'Bez DEM');
  const hasPres = Boolean(data && Number.isFinite(data.pressureHpa));
  return '<div class="vp-grid">' +
    '<div class="vp-cell' + (hasSlope ? ' vp-z-' + data.slope.zone.id : '') + '"><span class="vp-k">Nagib</span><strong class="vp-v">' + escHtml(slopeMain) + '</strong><span class="vp-m">' + escHtml(slopeSub) + '</span></div>' +
    '<div class="vp-cell"><span class="vp-k">Reljef (TPI)</span><strong class="vp-v">' + escHtml(hasTpi ? data.tpi.label : '—') + '</strong><span class="vp-m">' + escHtml(tpiSub) + '</span></div>' +
    '<div class="vp-cell"><span class="vp-k">Pritisak</span><strong class="vp-v">' + escHtml(hasPres ? Math.round(data.pressureHpa) + ' hPa' : '—') + '</strong><span class="vp-m">' + (hasPres ? 'ISA pritisak' : 'Bez visine') + '</span></div>' +
    '</div>';
}

function buildCardHtml(p, data, loading) {
  const hm = globalThis.HikeMath;
  const elevTxt = loading ? '…' : (data && Number.isFinite(data.elevM) && hm ? hm.formatElevationMeters(data.elevM) : '— m');
  const badge = buildSourceBadge(data, loading);
  const slopePill = (!loading && data && data.slope)
    ? '<span class="vp-pill vp-z-' + data.slope.zone.id + '">' + Math.round(data.slope.slopeDeg) + '°' +
      (data.slope.aspectCompass && data.slope.aspectCompass !== '—' ? ' · ' + escHtml(data.slope.aspectCompass) : '') + '</span>'
    : '';
  const gpsLine = buildGpsLineHtml(p, data);
  const coordTxt = formatCoords(p, coordFmt);
  const copyTxt = copiedOn ? 'Kopirano ✓' : 'Kopiraj';
  const glanceCoords = !gpsLine && !expanded
    ? '<div class="vp-sub vp-sub-coords" data-vp-coords-row="glance"><span class="vp-coord-txt">' + escHtml(coordTxt) + '</span>' +
      '<button type="button" class="vp-btn vp-mini" data-vp-act="copy">' + escHtml(copyTxt) + '</button></div>'
    : '';
  const nameHint = activeNearNm && !gpsLine && expanded ? '<div class="vp-sub vp-sub-name">' + escHtml(activeNearNm) + '</div>' : '';
  const deepHtml = expanded
    ? '<div class="vp-body">' + buildSolarSectionHtml(data && data.solar) + buildTerrainGridHtml(data) +
        '<div class="vp-coords" data-vp-coords-row="deep">' +
          '<span class="vp-coord-txt vp-coord-val' + (copiedOn ? ' is-copied' : '') + '" data-vp-act="copy" role="button" tabindex="0">' + escHtml(copiedOn ? 'Kopirano ✓' : coordTxt) + '</span>' +
          '<div class="vp-coords-ctls">' +
            '<button type="button" class="vp-btn vp-fmt-btn" data-vp-fmt="cycle" aria-label="Format koordinata">' + COORD_LABELS[coordFmt] + '</button>' +
            '<button type="button" class="vp-btn vp-copy-ico' + (copiedOn ? ' is-ok' : '') + '" data-vp-act="copy" aria-label="Kopiraj koordinate">' + ic(copiedOn ? 'check' : 'copy') + '</button>' +
          '</div></div>' +
        '<div class="vp-acts">' +
          '<button type="button" class="vp-btn vp-act" data-vp-act="marker">' + ic('pin') + '<span>Marker</span></button>' +
          '<button type="button" class="vp-btn vp-act" data-vp-act="route">' + ic('routeTo') + '<span>Ruta</span></button>' +
          '<button type="button" class="vp-btn vp-act" data-vp-act="bearing">' + ic('compass') + '<span>Azimut</span></button>' +
          '<button type="button" class="vp-btn vp-act" data-vp-act="horizon">' + ic('horizon') + '<span>Horizont</span></button>' +
          '<button type="button" class="vp-btn vp-act" data-vp-act="weather">' + ic('cloudSun') + '<span>Vrijeme</span></button>' +
        '</div></div>'
    : '';

  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-source="' + escHtml(data ? data.source : 'loading') + '">' +
    '<div class="vp-grab" data-vp-act="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head" data-vp-act="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
        '<span class="vp-hero-row"><strong class="vp-hero">' + escHtml(elevTxt) + '</strong>' +
        '<span class="vp-badge ' + badge.cls + '">' + escHtml(badge.text) + '</span>' + slopePill + '</span></button>' +
    '</div>' + (gpsLine || glanceCoords || nameHint) + deepHtml + '</div>';
}

function restoreGloveFocus(attr, val) {
  if (!expanded || typeof document === 'undefined' || !document.body || !document.body.classList.contains('g-glove')) return;
  const items = gSheetItems();
  const idx = items.findIndex((el) => el.getAttribute(attr) === val);
  if (idx < 0) return;
  uiState.gSheetIdx = idx;
  if (typeof gRouteKeepFocus !== 'undefined') gRouteKeepFocus = idx;
  gSheetHighlight(0);
}

function copyActiveCoords() {
  if (!activePt) return;
  const txt = formatCoords(activePt, coordFmt);
  const done = () => {
    copiedOn = true;
    clearTimeout(copiedTimer);
    renderCard(false);
    restoreGloveFocus('data-vp-act', 'copy');
    copiedTimer = setTimeout(() => { copiedOn = false; if (activePt) renderCard(false); }, 1200);
  };
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(txt).then(done).catch(done);
  } else done();
}

function runQuickAction(act) {
  if (!activePt) return;
  const pt = { lat: activePt.lat, lng: activePt.lng };
  const nm = activeNearNm;
  const ll = typeof L !== 'undefined' && typeof L.latLng === 'function' ? L.latLng(pt.lat, pt.lng) : pt;

  closePointInfo();
  if (typeof resetTools === 'function') resetTools();
  if (typeof mode !== 'undefined') mode = null;

  if (act === 'marker' && typeof markForm === 'function') markForm({ lat: pt.lat, lng: pt.lng, name: nm });
  else if (act === 'route' && typeof routeToPoint === 'function') routeToPoint(ll, nm);
  else if (act === 'bearing' && typeof setMode === 'function' && typeof bearingTo === 'function') {
    if (typeof locLock !== 'undefined') locLock = false;
    setMode('bearing', true);
    bearingTo(ll);
  } else if (act === 'horizon' && typeof gOpenHorizon === 'function') gOpenHorizon(ll, nm);
  else if (act === 'weather' && typeof gOpenWeather === 'function') gOpenWeather(ll, nm);

  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

function bindCardEvents(root) {
  if (!root) return;
  root.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-act], [data-vp-fmt]') : null;
    if (!btn) return;
    ev.stopPropagation();
    const fmt = btn.getAttribute('data-vp-fmt');
    if (fmt === 'cycle') {
      coordFmt = COORD_MODES[(COORD_MODES.indexOf(coordFmt) + 1) % COORD_MODES.length];
      copiedOn = false;
      renderCard(false);
      restoreGloveFocus('data-vp-fmt', 'cycle');
      return;
    }
    const act = btn.getAttribute('data-vp-act');
    if (act === 'toggle') {
      expanded = !expanded;
      renderCard(false);
      if (typeof gSheetHighlight === 'function') gSheetHighlight(0);
    } else if (act === 'copy') copyActiveCoords();
    else if (act) runQuickAction(act);
  };
}

function renderCard(loading) {
  const { ipEl, infoEl } = getEls();
  if (!ipEl || !infoEl || !activePt) return;
  ipEl.classList.remove('route-dock', 'rad-panel');
  ipEl.classList.add('vp-host');
  ipEl.classList.toggle('vp-expanded', expanded);
  infoEl.innerHTML = buildCardHtml(activePt, activeData, loading);
  bindCardEvents(infoEl);
  ipEl.style.display = 'block';
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function closePointInfo() {
  reqId++; clearTimeout(copiedTimer);
  copiedOn = false; expanded = false; activePt = null; activeData = null; activeNearNm = '';
  removePin();
  const { ipEl, infoEl } = getEls();
  if (infoEl) {
    infoEl.onclick = null;
    if (ipEl && ipEl.classList.contains('vp-host')) infoEl.innerHTML = '';
  }
  if (ipEl) {
    const wasVp = ipEl.classList.contains('vp-host');
    ipEl.classList.remove('vp-host', 'vp-expanded');
    if (wasVp) ipEl.style.display = 'none';
  }
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function handlePointInfoBack() {
  const { ipEl } = getEls();
  if (!ipEl || !ipEl.classList.contains('vp-host') || !activePt) return false;
  if (expanded) { expanded = false; renderCard(false); return true; }
  closePointInfo();
  if (typeof mode !== 'undefined' && mode === 'elev') { mode = null; if (typeof resetTools === 'function') resetTools(); }
  return true;
}

export async function openPointInfo(p) {
  if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) return null;
  if (typeof globalThis.gCloseRoutePlanTool === 'function') globalThis.gCloseRoutePlanTool();
  const myReq = ++reqId;
  activePt = { lat: Number(p.lat), lng: Number(p.lng) };
  activeNearNm = resolveNearName(activePt);
  activeData = null; copiedOn = false;
  setPin(activePt);
  renderCard(true);

  let result = null;
  if (typeof globalThis.queryPointTerrain === 'function') {
    try { result = await globalThis.queryPointTerrain(activePt.lat, activePt.lng); } catch (e) { result = null; }
  }
  if (myReq !== reqId) return null;
  activeData = result || {
    lat: activePt.lat, lng: activePt.lng, elevM: null, source: 'offline-missing',
    demZoom: null, mpp: null, pressureHpa: null, slope: null, tpi: null, horizon: null,
    solar: globalThis.HikeMath && typeof globalThis.HikeMath.computeSolarHorizon === 'function'
      ? globalThis.HikeMath.computeSolarHorizon(activePt.lat, activePt.lng, new Date(), null) : null
  };
  renderCard(false);
  if (typeof gTickHud === 'function') gTickHud();
  return activeData;
}

export const getLastPointInfoResult = () => activeData;
