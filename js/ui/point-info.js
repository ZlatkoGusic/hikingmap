// ViaPeak — Alat #1: Info tacke Controller (.vp-card Glance -> Deep Dive, 2D g-glove D-pad, 0 inline styles, <= 260 lines)
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from './glove-spatial-nav.js';
import { POINT_INFO_COORD_MODES, formatPointInfoCoords, buildPointInfoCardHtml } from './point-info-view.js';

const PIN_DAY = '#d96b1f', PIN_NIGHT = '#e0a458', PIN_SAT = '#f09b42';
const STAGE_KEY = 'point-info:deep';
const DEFAULT_LOC_NAME = 'Tačka na karti';

let reqId = 0, activePt = null, activeOriginPt = null, activeNearNm = '', activeLocationName = DEFAULT_LOC_NAME, activeData = null, activeUserDemElevM = null;
let expanded = false, coordFmt = 'dd', copiedTimer = null, copiedOn = false, pinLayer = null;

const getEls = () => ({
  ipEl: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  infoEl: typeof $ === 'function' ? $('info') : document.getElementById('info')
});
const isGloveMode = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));
const getUserFix = () => ((typeof me !== 'undefined' && me) ? me : null);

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

function resolveNearName(p) {
  if (typeof gLastPlace !== 'undefined' && gLastPlace && gLastPlace.ll && typeof dist === 'function') {
    try { if (dist(p, gLastPlace.ll) < 250 && gLastPlace.name) return String(gLastPlace.name); } catch (e) {}
  }
  return '';
}

function resolveOfflineLocationName(p, nearNm) {
  const hm = globalThis.HikeMath;
  const fallback = (hm && hm.OFFLINE_LOCATION_FALLBACK) || DEFAULT_LOC_NAME;
  if (typeof map !== 'undefined' && map && typeof map.queryOfflineLocationName === 'function') {
    try {
      const markers = Array.isArray(globalThis.MK) ? globalThis.MK : [];
      const picked = map.queryOfflineLocationName(p, { markers });
      if (picked && picked !== fallback) return String(picked).trim();
    } catch (e) {}
  }
  if (nearNm && (!hm || typeof hm.isJunkLocationName !== 'function' || !hm.isJunkLocationName(nearNm))) {
    return String(nearNm).trim();
  }
  return fallback;
}

function readLiveUserElevM() {
  const hm = globalThis.HikeMath;
  const parse = hm && typeof hm.parseValidElevM === 'function'
    ? hm.parseValidElevM
    : (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  const rawAlt = (typeof globalThis.meAlt !== 'undefined' && globalThis.meAlt !== null)
    ? globalThis.meAlt
    : (typeof me !== 'undefined' && me && me.alt !== undefined ? me.alt : null);
  return parse(rawAlt);
}

function captureFocusedTarget(infoEl) {
  if (!expanded || !isGloveMode() || !infoEl) return null;
  const cur = infoEl.querySelector('.vp-card[data-vp-tool="point-info"] button.gFocus');
  if (!cur) return null;
  const fmt = cur.getAttribute('data-vp-fmt');
  if (fmt) return { attr: 'data-vp-fmt', val: fmt };
  const act = cur.getAttribute('data-vp-act');
  return act ? { attr: 'data-vp-act', val: act } : null;
}

function applyGloveFocus(infoEl, focusTarget) {
  if (!expanded || !isGloveMode() || !infoEl) return;
  const card = infoEl.querySelector('.vp-card[data-vp-tool="point-info"]');
  if (!card) return;
  if (focusTarget && focusTarget.reset) {
    resetGloveSpatialAnchor();
    restoreGloveSpatialFocus(card, null, null, STAGE_KEY);
    return;
  }
  restoreGloveSpatialFocus(card, focusTarget ? focusTarget.attr : null, focusTarget ? focusTarget.val : null, STAGE_KEY);
}

function fallbackCopyText(txt) {
  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(ta);
    return Boolean(ok);
  } catch (e) {
    return false;
  }
}

function copyActiveCoords() {
  if (!activePt) return;
  const txt = formatPointInfoCoords(activePt, coordFmt);
  const done = () => {
    copiedOn = true;
    clearTimeout(copiedTimer);
    renderCard(false, { attr: 'data-vp-act', val: 'copy' });
    copiedTimer = setTimeout(() => { copiedOn = false; if (activePt) renderCard(false); }, 1200);
  };
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(txt).then(done).catch(() => { fallbackCopyText(txt); done(); });
  } else {
    fallbackCopyText(txt);
    done();
  }
}

function resolveBearingOrigin(pt, savedOrigin) {
  const hm = globalThis.HikeMath;
  const isValid = (p) => Boolean(p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)) && (Math.abs(Number(p.lat)) >= 1e-6 || Math.abs(Number(p.lng)) >= 1e-6));
  const gps = getUserFix();
  const hasGps = Boolean(gps && (hm && typeof hm.isValidGpsFix === 'function' ? hm.isValidGpsFix(gps) : isValid(gps)));
  if (hasGps) return { useGps: true, origin: null };
  const farEnough = (cand) => {
    if (!isValid(cand)) return false;
    if (typeof dist === 'function') {
      try { return dist({ lat: Number(cand.lat), lng: Number(cand.lng) }, pt) >= 30; } catch (e) {}
    }
    return Math.abs(Number(cand.lat) - pt.lat) > 0.0003 || Math.abs(Number(cand.lng) - pt.lng) > 0.0003;
  };
  const mc = typeof map !== 'undefined' && map && typeof map.getCenter === 'function' ? map.getCenter() : null;
  if (farEnough(mc)) return { useGps: false, origin: { lat: Number(mc.lat), lng: Number(mc.lng) } };
  if (farEnough(savedOrigin)) return { useGps: false, origin: { lat: Number(savedOrigin.lat), lng: Number(savedOrigin.lng) } };
  return { useGps: false, origin: null };
}

function runQuickAction(act) {
  if (!activePt) return;
  const hm = globalThis.HikeMath;
  const fallback = (hm && hm.OFFLINE_LOCATION_FALLBACK) || DEFAULT_LOC_NAME;
  const pt = { lat: activePt.lat, lng: activePt.lng };
  const savedOrigin = activeOriginPt ? { lat: activeOriginPt.lat, lng: activeOriginPt.lng } : null;
  const nm = activeNearNm || (activeLocationName && activeLocationName !== fallback ? activeLocationName : '');
  const ll = typeof L !== 'undefined' && typeof L.latLng === 'function' ? L.latLng(pt.lat, pt.lng) : pt;

  closePointInfo();
  if (typeof resetTools === 'function') resetTools();
  if (typeof mode !== 'undefined') mode = null;

  if (act === 'marker' && typeof markForm === 'function') markForm({ lat: pt.lat, lng: pt.lng, name: nm });
  else if (act === 'route' && typeof routeToPoint === 'function') routeToPoint(ll, nm);
  else if (act === 'bearing' && typeof setMode === 'function' && typeof bearingTo === 'function') {
    if (typeof locLock !== 'undefined') locLock = false;
    const brgOrig = resolveBearingOrigin(pt, savedOrigin);
    setMode('bearing', true);
    if (!brgOrig.useGps && brgOrig.origin) {
      const origLl = typeof L !== 'undefined' && typeof L.latLng === 'function' ? L.latLng(brgOrig.origin.lat, brgOrig.origin.lng) : brgOrig.origin;
      bearingTo(origLl);
    }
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
    if (btn.getAttribute('data-vp-fmt') === 'cycle') {
      coordFmt = POINT_INFO_COORD_MODES[(POINT_INFO_COORD_MODES.indexOf(coordFmt) + 1) % POINT_INFO_COORD_MODES.length];
      copiedOn = false;
      renderCard(false, { attr: 'data-vp-fmt', val: 'cycle' });
      return;
    }
    const act = btn.getAttribute('data-vp-act');
    if (act === 'toggle') {
      expanded = !expanded;
      if (!expanded) resetGloveSpatialAnchor();
      renderCard(false, expanded ? { reset: true } : null);
    } else if (act === 'copy') copyActiveCoords();
    else if (act) runQuickAction(act);
  };
}

function renderCard(loading, focusTarget = null) {
  const { ipEl, infoEl } = getEls();
  if (!ipEl || !infoEl || !activePt) return;
  const savedFocus = focusTarget || captureFocusedTarget(infoEl);
  const liveElev = readLiveUserElevM();
  const userElevM = liveElev !== null ? liveElev : activeUserDemElevM;

  ipEl.classList.remove('route-dock', 'rad-panel');
  ipEl.classList.add('vp-host');
  ipEl.classList.toggle('vp-expanded', expanded);
  infoEl.innerHTML = buildPointInfoCardHtml({
    pt: activePt, data: activeData, loading, expanded, coordFmt, copiedOn, userFix: getUserFix(), userElevM, locationName: activeLocationName
  });
  bindCardEvents(infoEl);
  ipEl.style.display = 'block';
  applyGloveFocus(infoEl, savedFocus);
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function closePointInfo() {
  reqId++;
  clearTimeout(copiedTimer);
  copiedOn = false; expanded = false; activePt = null; activeOriginPt = null; activeData = null; activeNearNm = ''; activeLocationName = DEFAULT_LOC_NAME; activeUserDemElevM = null;
  resetGloveSpatialAnchor();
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
  if (expanded) {
    expanded = false;
    resetGloveSpatialAnchor();
    renderCard(false);
    return true;
  }
  closePointInfo();
  if (typeof mode !== 'undefined' && mode === 'elev') {
    mode = null;
    if (typeof resetTools === 'function') resetTools();
  }
  return true;
}

export async function openPointInfo(p) {
  const hm = globalThis.HikeMath;
  const validPt = hm && typeof hm.isValidPointCoords === 'function'
    ? hm.isValidPointCoords(p)
    : Boolean(p && p.lat !== null && p.lat !== '' && p.lng !== null && p.lng !== '' && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)));
  if (!validPt) return null;
  if (typeof globalThis.gCloseRoutePlanTool === 'function') globalThis.gCloseRoutePlanTool();
  const myReq = ++reqId;
  activePt = { lat: Number(p.lat), lng: Number(p.lng) };
  const passedOrig = p && p.originPt && Number.isFinite(Number(p.originPt.lat)) && Number.isFinite(Number(p.originPt.lng))
    ? { lat: Number(p.originPt.lat), lng: Number(p.originPt.lng) } : null;
  const mc = !passedOrig && typeof map !== 'undefined' && map && typeof map.getCenter === 'function' ? map.getCenter() : null;
  activeOriginPt = passedOrig || (mc && Number.isFinite(Number(mc.lat)) && Number.isFinite(Number(mc.lng)) ? { lat: Number(mc.lat), lng: Number(mc.lng) } : null);
  const peakHint = p && typeof p.peakName === 'string' && p.peakName.trim() ? p.peakName.trim() : '';
  activeNearNm = peakHint || resolveNearName(activePt);
  activeLocationName = resolveOfflineLocationName(activePt, activeNearNm);
  activeData = null; activeUserDemElevM = null; copiedOn = false;
  setPin(activePt);
  renderCard(true);

  const userFix = getUserFix();
  const needUserDem = readLiveUserElevM() === null && hm && typeof hm.isValidGpsFix === 'function' && hm.isValidGpsFix(userFix);
  const terrainPromise = typeof globalThis.queryPointTerrain === 'function'
    ? globalThis.queryPointTerrain(activePt.lat, activePt.lng).catch(() => null)
    : Promise.resolve(null);
  const userDemPromise = (needUserDem && typeof globalThis.queryElevationsBatch === 'function')
    ? globalThis.queryElevationsBatch([{ lat: Number(userFix.lat), lng: Number(userFix.lng) }]).catch(() => null)
    : Promise.resolve(null);

  const [result, userDemRes] = await Promise.all([terrainPromise, userDemPromise]);
  if (myReq !== reqId) return null;

  if (Array.isArray(userDemRes) && userDemRes[0] && userDemRes[0].source === 'dem' && Number.isFinite(userDemRes[0].elevM)) {
    activeUserDemElevM = userDemRes[0].elevM;
  }
  activeData = result || {
    lat: activePt.lat, lng: activePt.lng, elevM: null, source: 'offline-missing',
    demZoom: null, mpp: null, pressureHpa: null, slope: null, tpi: null, horizon: null,
    solar: hm && typeof hm.computeSolarHorizon === 'function'
      ? hm.computeSolarHorizon(activePt.lat, activePt.lng, new Date(), null) : null
  };
  renderCard(false);
  if (typeof gTickHud === 'function') gTickHud();
  return activeData;
}

export function refreshPointInfoLang() {
  if (activePt) renderCard(false);
}
export const getLastPointInfoResult = () => activeData;
