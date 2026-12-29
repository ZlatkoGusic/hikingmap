// ViaPeak — Core TravelPlace: Car-only global Place-Entry engine with 3D MVT+DEM guard & Left/Right/Center banner (Level 1)
import { coreState, $, dist } from './state.js';
import { queryElevationOfflineFirst } from './dem-query.js';
import { t, getLang, getAppAcceptLanguage, onLangChange } from './i18n.js';
import { findMvtPlaceCoords, detectLocalUrbanContext } from './travel-place-mvt.js';

const TRAVEL_PLACE_KEY = 'hike_travel_place_v1';
const KIND_I18N_KEY = {
  drzava: 'nav.placeKind.country', regija: 'nav.placeKind.region',
  grad: 'nav.placeKind.city', selo: 'nav.placeKind.village', naselje: 'nav.placeKind.suburb'
};

let gTpLastPos = null, gTpLastPollMs = 0, gTpLastRoadTier = 'local';
let gTpInFlight = false, gTpTimer = null, gTpReqSeq = 0, gTpAbortCtrl = null;
let gTpLastSuburbPos = null, gTpLastShown = null;
let gTpState = { initialized: false, levels: {}, pendingKey: '', recent: [], lastSuburbMs: 0 };

function isTravelPlaceEnabled() {
  try { return localStorage.getItem(TRAVEL_PLACE_KEY) !== '0'; } catch (e) { return true; }
}

function fetchWithSignal(url, ms, parentSignal) {
  const ctrl = new AbortController();
  const onParentAbort = () => ctrl.abort();
  if (parentSignal) {
    if (parentSignal.aborted) ctrl.abort();
    else parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(), ms || 5000);
  return fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } }).finally(() => {
    clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
  });
}

async function queryDemPair(lat1, lng1, lat2, lng2) {
  const [a, b] = await Promise.all([
    queryElevationOfflineFirst(lat1, lng1, { allowOnline: false }).catch(() => null),
    queryElevationOfflineFirst(lat2, lng2, { allowOnline: false }).catch(() => null)
  ]);
  return [a && Number.isFinite(a.elevM) ? a.elevM : null, b && Number.isFinite(b.elevM) ? b.elevM : null];
}

export function gHideTravelPlace() {
  if (gTpTimer) { clearTimeout(gTpTimer); gTpTimer = null; }
  gTpLastShown = null;
  const el = $('gPlaceSign');
  if (el) el.classList.remove('on', 'run');
}

export function gResetTravelPlace() {
  if (gTpAbortCtrl) { try { gTpAbortCtrl.abort(); } catch (e) {} gTpAbortCtrl = null; }
  gTpReqSeq++;
  gTpLastPos = null; gTpLastPollMs = 0; gTpLastRoadTier = 'local'; gTpLastSuburbPos = null;
  gTpState = { initialized: false, levels: {}, pendingKey: '', recent: [], lastSuburbMs: 0 };
  gHideTravelPlace();
}
export { gResetTravelPlace as resetTravelPlace };

export function gPositionPlaceSign() {
  const el = $('gPlaceSign');
  if (!el) return;
  const scr = $('gScreen');
  const scrTop = scr ? scr.getBoundingClientRect().top : 0;
  const nav = $('nav');
  let topPx = null;
  if (nav && nav.style.display !== 'none') {
    const nr = nav.getBoundingClientRect();
    if (nr.height > 0) {
      const navBot = Math.ceil(nr.bottom - scrTop);
      topPx = navBot + 10;
      document.documentElement.style.setProperty('--vp-nav-h', navBot + 'px');
    }
  }
  const sc = $('gScaleBar');
  if (sc) {
    const sr = sc.getBoundingClientRect();
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(sc) : null;
    if (sr.height > 0 && sr.width > 0 && (!cs || cs.display !== 'none')) {
      const scBot = Math.round(sr.bottom - scrTop + 8);
      if (topPx != null && sr.top - scrTop < topPx + 92 && sr.bottom - scrTop > topPx - 6) topPx = Math.max(topPx, scBot);
    }
  }
  el.style.top = topPx != null ? (topPx + 'px') : '';
}

export function gShowTravelPlace(place, side = 'center') {
  const el = $('gPlaceSign');
  if (!el || !place || !place.primary) return;
  if (gTpTimer) { clearTimeout(gTpTimer); gTpTimer = null; }
  const safeSide = (side === 'left' || side === 'right') ? side : 'center';
  const kindKey = KIND_I18N_KEY[place.kindCode];
  const kindTxt = kindKey ? t(kindKey) : (place.kind || t('nav.placeKind.suburb'));
  const prefix = t('nav.enteringPrefix');
  const hdrTxt = safeSide === 'left'
    ? ('↖ ' + prefix + ' · ' + kindTxt)
    : (safeSide === 'right' ? (prefix + ' · ' + kindTxt + ' ↗') : (prefix + ' · ' + kindTxt));
  $('gPlaceKind').textContent = hdrTxt;
  $('gPlaceMain').textContent = place.primary;
  const subEl = $('gPlaceSub');
  subEl.textContent = place.secondary || '';
  subEl.style.display = place.secondary ? '' : 'none';
  el.className = 'k-' + (place.kindCode || 'naselje') + ' ps-' + safeSide;
  gTpLastShown = { place, side: safeSide };
  gPositionPlaceSign();
  void el.offsetWidth;
  el.classList.add('on', 'run');
  gTpTimer = setTimeout(() => { gHideTravelPlace(); }, 10000);
}

onLangChange(() => {
  if (gTpLastShown && $('gPlaceSign') && $('gPlaceSign').classList.contains('on')) {
    gShowTravelPlace(gTpLastShown.place, gTpLastShown.side);
  }
});

async function fetchReverseParsed(lat, lng, spdMps, curLang, ctrl, seq) {
  try {
    const accLang = encodeURIComponent(getAppAcceptLanguage());
    const r = await fetchWithSignal(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&zoom=17&addressdetails=1&accept-language=${accLang}`, 5500, ctrl.signal);
    if (r && r.ok) return HikeMath.parseTravelPlace(await r.json(), { source: 'nominatim', speedMps: spdMps, lang: curLang });
  } catch (e) {}
  if (!ctrl.signal.aborted && seq === gTpReqSeq) {
    try {
      const phLang = curLang === 'en' ? 'en' : 'default';
      const r2 = await fetchWithSignal(`https://photon.komoot.io/reverse?lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&lang=${phLang}`, 4500, ctrl.signal);
      if (r2 && r2.ok) {
        const j2 = await r2.json();
        const feat = j2 && Array.isArray(j2.features) ? j2.features[0] : null;
        if (feat) return HikeMath.parseTravelPlace(feat, { source: 'photon', speedMps: spdMps, lang: curLang });
      }
    } catch (e) {}
  }
  return null;
}

export async function travelPlaceTick(pos) {
  if (!pos || !pos.coords) return;
  const c = pos.coords, lat = Number(c.latitude), lng = Number(c.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  const navObj = typeof navT !== 'undefined' ? navT : null;
  const isCarNav = Boolean(navObj && navObj.rt && navObj.prof === 'car');
  const snap = isCarNav ? navObj.lastSnap : null;
  const onRoute = Boolean(snap && snap.offRoute !== true && navObj.wasOff !== true && (snap.snapped === true || (Number.isFinite(snap.d) && snap.d <= 45)));
  const now = Date.now(), curLL = { lat, lng };
  const movedM = gTpLastPos ? dist(gTpLastPos, curLL) : Infinity;
  const accM = Number(c.accuracy), spdMps = Number(c.speed);

  if (!HikeMath.shouldPollTravelPlace({
    enabled: isTravelPlaceEnabled(), online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
    inFlight: gTpInFlight, navActive: isCarNav, navProfile: isCarNav ? 'car' : '', onRoute,
    accuracyM: accM, speedMps: spdMps, roadTier: gTpLastRoadTier,
    initialized: gTpState.initialized, lastPollMs: gTpLastPollMs, nowMs: now, movedM
  })) return;

  gTpInFlight = true; gTpLastPos = curLL; gTpLastPollMs = now;
  const seq = ++gTpReqSeq;
  if (gTpAbortCtrl) { try { gTpAbortCtrl.abort(); } catch (e) {} }
  const ctrl = new AbortController();
  gTpAbortCtrl = ctrl;

  try {
    const parsed = await fetchReverseParsed(lat, lng, spdMps, getLang(), ctrl, seq);
    const navNow = typeof navT !== 'undefined' ? navT : null;
    if (seq !== gTpReqSeq || ctrl.signal.aborted || !parsed || !isTravelPlaceEnabled() || !navNow || !navNow.rt || navNow.prof !== 'car') return;

    gTpLastRoadTier = parsed.roadTier || 'local';
    const ml = coreState.map && coreState.map._ml;
    let hasUrbanContext = null, mvtCityDistM = null, mvtCityDeltaHM = null;
    if (parsed.levels && parsed.levels[3] && !parsed.hasUrbanSuburb) {
      hasUrbanContext = detectLocalUrbanContext(ml, lat, lng);
      const cityPos = findMvtPlaceCoords(ml, parsed.levels[3].primary, 3, lat, lng);
      if (cityPos) {
        mvtCityDistM = dist(curLL, cityPos);
        const [carEl, cityEl] = await queryDemPair(lat, lng, cityPos.lat, cityPos.lng);
        if (seq !== gTpReqSeq || ctrl.signal.aborted || !isTravelPlaceEnabled()) return;
        if (carEl != null && cityEl != null) mvtCityDeltaHM = cityEl - carEl;
      }
    }

    const distSubM = gTpLastSuburbPos ? dist(gTpLastSuburbPos, curLL) : Infinity;
    const ev = HikeMath.evaluateTravelPlaceChange(gTpState, parsed, Date.now(), distSubM, {
      accM, hasUrbanContext, mvtCityDistM, mvtCityDeltaHM, curPos: curLL
    });
    if (!ev.show) { gTpState = ev.state; return; }

    let side = 'center';
    if (ev.place.rank <= 2) {
      const placePos = findMvtPlaceCoords(ml, ev.place.primary, ev.place.rank, lat, lng);
      if (placePos) {
        const [carElevM, placeElevM] = await queryDemPair(lat, lng, placePos.lat, placePos.lng);
        if (seq !== gTpReqSeq || ctrl.signal.aborted || !isTravelPlaceEnabled()) return;
        const rawCrs = Number.isFinite(c.heading) && c.heading >= 0 ? c.heading : (Number.isFinite(snap && snap.bearing) ? snap.bearing : null);
        const res = HikeMath.computePlaceSideAndFilter({
          carPos: curLL, courseDeg: rawCrs, placePos, carElevM, placeElevM, rank: ev.place.rank, roadTier: parsed.roadTier
        });
        if (res.reject) {
          gTpState = { ...gTpState, levels: { ...gTpState.levels, [ev.place.rank]: ev.place }, pendingKey: '' };
          return;
        }
        side = res.side || 'center';
      }
    }

    gTpState = ev.state;
    if (ev.place.rank === 1) gTpLastSuburbPos = curLL;
    gShowTravelPlace(ev.place, side);
  } finally {
    if (gTpAbortCtrl === ctrl) gTpAbortCtrl = null;
    gTpInFlight = false;
  }
}
