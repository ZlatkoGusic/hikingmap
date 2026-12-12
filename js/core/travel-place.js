// ViaPeak — Core TravelPlace: obavijest o ulasku u mjesto / naselje / selo / regiju (Nivo 1)
import { $, dist } from './state.js';

let gTpLastPos = null, gTpLastPollMs = 0, gTpInFlight = false, gTpPrevKey = '', gTpRecent = {}, gTpTimer = null, gTpReqSeq = 0;

export function gHideTravelPlace() {
  if (gTpTimer) { clearTimeout(gTpTimer); gTpTimer = null; }
  const el = $('gPlaceSign');
  if (!el) return;
  el.classList.remove('on', 'run');
}

export function gResetTravelPlace() {
  gTpLastPos = null; gTpLastPollMs = 0; gTpPrevKey = ''; gTpRecent = {}; gTpReqSeq++;
  gHideTravelPlace();
}

export function gPositionPlaceSign() {
  const el = $('gPlaceSign');
  if (!el) return;
  const nav = $('nav');
  if (nav && nav.style.display !== 'none' && nav.offsetHeight > 0) {
    el.style.top = Math.round(nav.offsetTop + nav.offsetHeight + 10) + 'px';
  } else {
    el.style.top = '';
  }
}

export function gShowTravelPlace(place) {
  const el = $('gPlaceSign');
  if (!el || !place || !place.primary) return;
  if (gTpTimer) { clearTimeout(gTpTimer); gTpTimer = null; }
  $('gPlaceKind').textContent = 'ULAZITE U · ' + (place.kind || 'MJESTO');
  $('gPlaceMain').textContent = place.primary;
  const subEl = $('gPlaceSub');
  subEl.textContent = place.secondary || '';
  subEl.style.display = place.secondary ? '' : 'none';
  el.className = 'k-' + (place.kindCode || 'naselje');
  gPositionPlaceSign();
  // Restart 10s countdown bar animation cleanly
  void el.offsetWidth;
  el.classList.add('on', 'run');
  gTpTimer = setTimeout(() => { gHideTravelPlace(); }, 10000);
}

export async function travelPlaceTick(pos) {
  if (!pos || !pos.coords) return;
  const c = pos.coords;
  const now = Date.now();
  const curLL = { lat: c.latitude, lng: c.longitude };
  const movedM = gTpLastPos ? dist(gTpLastPos, curLL) : 99999;
  const pf = (navT && navT.prof) || (rec ? 'trail' : '');
  const ok = HikeMath.shouldPollTravelPlace({
    online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
    inFlight: gTpInFlight,
    navActive: !!navT,
    recActive: !!rec,
    speedMps: c.speed || 0,
    profile: pf,
    lastPollPos: gTpLastPos,
    lastPollMs: gTpLastPollMs,
    nowMs: now,
    movedM
  });
  if (!ok) return;
  gTpInFlight = true;
  gTpLastPos = curLL;
  gTpLastPollMs = now;
  const seq = ++gTpReqSeq;
  const fetchT = (url, ms) => {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms || 5000);
    return fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } }).finally(() => clearTimeout(t));
  };
  try {
    let place = null;
    try {
      const r = await fetchT(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${curLL.lat.toFixed(5)}&lon=${curLL.lng.toFixed(5)}&zoom=16&addressdetails=1&accept-language=bs,hr,sr-Latn,en`, 5000);
      if (r && r.ok) {
        const j = await r.json();
        place = HikeMath.parseTravelPlace(j && j.address, null);
      }
    } catch (e) {}
    if (!place) {
      try {
        const r2 = await fetchT(`https://photon.komoot.io/reverse?lat=${curLL.lat.toFixed(5)}&lon=${curLL.lng.toFixed(5)}&lang=default`, 4000);
        if (r2 && r2.ok) {
          const j2 = await r2.json();
          const props = j2 && j2.features && j2.features[0] && j2.features[0].properties;
          place = HikeMath.parseTravelPlace(null, props);
        }
      } catch (e) {}
    }
    if (seq !== gTpReqSeq || !place) return;
    const ev = HikeMath.evaluateTravelPlaceChange(gTpPrevKey, gTpRecent, place, Date.now());
    gTpPrevKey = ev.nextKey;
    if (ev.announce) {
      gTpRecent[place.key] = Date.now();
      gShowTravelPlace(place);
    }
  } finally {
    gTpInFlight = false;
  }
}
