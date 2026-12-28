// ViaPeak — Core TravelPlace: Car-only global Place-Entry engine with MVT+DEM hillside filter & Left/Right/Center banner (Level 1)
import { coreState, $, dist } from './state.js';
import { queryElevationOfflineFirst } from './dem-query.js';
import { t, getLang, getAppAcceptLanguage, onLangChange } from './i18n.js';

const TRAVEL_PLACE_KEY = 'hike_travel_place_v1';
const MVT_PLACE_LAYERS = [
  'at-place-village', 'at-place-hamlet', 'at-place-town-all', 'at-place-town-major', 'at-place-city'
];
const KIND_I18N_KEY = {
  drzava: 'nav.placeKind.country',
  regija: 'nav.placeKind.region',
  grad: 'nav.placeKind.city',
  selo: 'nav.placeKind.village',
  naselje: 'nav.placeKind.suburb'
};

let gTpLastPos = null;
let gTpLastPollMs = 0;
let gTpInFlight = false;
let gTpTimer = null;
let gTpReqSeq = 0;
let gTpAbortCtrl = null;
let gTpLastSuburbPos = null;
let gTpLastShown = null;
let gTpState = { initialized: false, levels: {}, pendingKey: '', recent: [], lastSuburbMs: 0 };

function isTravelPlaceEnabled() {
  try { return localStorage.getItem(TRAVEL_PLACE_KEY) !== '0'; } catch (e) { return true; }
}

function findMvtPlaceCoords(primaryName, carLL) {
  try {
    const ml = coreState.map && coreState.map._ml;
    if (!ml || typeof ml.queryRenderedFeatures !== 'function' || typeof ml.getLayer !== 'function') return null;
    const layers = MVT_PLACE_LAYERS.filter((id) => Boolean(ml.getLayer(id)));
    if (!layers.length) return null;
    const target = HikeMath.normTravelPlaceName(primaryName);
    if (!target) return null;
    const feats = ml.queryRenderedFeatures(undefined, { layers });
    if (!Array.isArray(feats) || !feats.length) return null;
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < feats.length; i++) {
      const f = feats[i];
      const geom = f && f.geometry;
      if (!geom || geom.type !== 'Point' || !Array.isArray(geom.coordinates)) continue;
      const p = f.properties || {};
      const cand = [p.name, p['name:latin'], p['name:bs'], p['name:hr'], p['name:en']];
      if (!cand.some((n) => n && HikeMath.normTravelPlaceName(n) === target)) continue;
      const pt = { lat: Number(geom.coordinates[1]), lng: Number(geom.coordinates[0]) };
      if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) continue;
      const d = dist(carLL, pt);
      if (d < bestD) { bestD = d; best = pt; }
    }
    return best;
  } catch (e) {
    return null;
  }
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

export function gHideTravelPlace() {
  if (gTpTimer) { clearTimeout(gTpTimer); gTpTimer = null; }
  gTpLastShown = null;
  const el = $('gPlaceSign');
  if (!el) return;
  el.classList.remove('on', 'run');
}

export function gResetTravelPlace() {
  if (gTpAbortCtrl) {
    try { gTpAbortCtrl.abort(); } catch (e) {}
    gTpAbortCtrl = null;
  }
  gTpReqSeq++;
  gTpLastPos = null;
  gTpLastPollMs = 0;
  gTpLastSuburbPos = null;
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
    if (nr.height > 0) topPx = Math.round(nr.bottom - scrTop + 10);
  }
  const sc = $('gScaleBar');
  if (sc) {
    const sr = sc.getBoundingClientRect();
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(sc) : null;
    if (sr.height > 0 && sr.width > 0 && (!cs || cs.display !== 'none')) {
      const scBot = Math.round(sr.bottom - scrTop + 8);
      if (topPx != null && sr.top - scrTop < topPx + 92 && sr.bottom - scrTop > topPx - 6) {
        topPx = Math.max(topPx, scBot);
      }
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

export async function travelPlaceTick(pos) {
  if (!pos || !pos.coords) return;
  const c = pos.coords;
  const lat = Number(c.latitude);
  const lng = Number(c.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  const navObj = typeof navT !== 'undefined' ? navT : null;
  const isCarNav = Boolean(navObj && navObj.rt && navObj.prof === 'car');
  const snap = isCarNav ? navObj.lastSnap : null;
  const onRoute = Boolean(
    snap && snap.offRoute !== true && navObj.wasOff !== true &&
    (snap.snapped === true || (Number.isFinite(snap.d) && snap.d <= 45))
  );
  const now = Date.now();
  const curLL = { lat, lng };
  const movedM = gTpLastPos ? dist(gTpLastPos, curLL) : Infinity;
  const accM = Number(c.accuracy);
  const spdMps = Number(c.speed);

  const ok = HikeMath.shouldPollTravelPlace({
    enabled: isTravelPlaceEnabled(),
    online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
    inFlight: gTpInFlight,
    navActive: isCarNav,
    navProfile: isCarNav ? 'car' : '',
    onRoute,
    accuracyM: accM,
    speedMps: spdMps,
    initialized: gTpState.initialized,
    lastPollMs: gTpLastPollMs,
    nowMs: now,
    movedM
  });
  if (!ok) return;

  gTpInFlight = true;
  gTpLastPos = curLL;
  gTpLastPollMs = now;
  const seq = ++gTpReqSeq;
  if (gTpAbortCtrl) { try { gTpAbortCtrl.abort(); } catch (e) {} }
  const ctrl = new AbortController();
  gTpAbortCtrl = ctrl;

  try {
    let parsed = null;
    let nominatimOk = false;
    const curLang = getLang();
    try {
      const accLang = encodeURIComponent(getAppAcceptLanguage());
      const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&zoom=17&addressdetails=1&accept-language=${accLang}`;
      const r = await fetchWithSignal(nomUrl, 5500, ctrl.signal);
      if (r && r.ok) {
        nominatimOk = true;
        const j = await r.json();
        parsed = HikeMath.parseTravelPlace(j, { source: 'nominatim', speedMps: spdMps, lang: curLang });
      }
    } catch (e) {}

    if (!nominatimOk && !parsed && !ctrl.signal.aborted && seq === gTpReqSeq) {
      try {
        const phUrl = `https://photon.komoot.io/reverse?lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&lang=default`;
        const r2 = await fetchWithSignal(phUrl, 4500, ctrl.signal);
        if (r2 && r2.ok) {
          const j2 = await r2.json();
          const feat = j2 && Array.isArray(j2.features) ? j2.features[0] : null;
          if (feat) parsed = HikeMath.parseTravelPlace(feat, { source: 'photon', speedMps: spdMps, lang: curLang });
        }
      } catch (e) {}
    }

    const navNow = typeof navT !== 'undefined' ? navT : null;
    if (seq !== gTpReqSeq || ctrl.signal.aborted || !parsed || !isTravelPlaceEnabled() || !navNow || !navNow.rt || navNow.prof !== 'car') return;

    const distSubM = gTpLastSuburbPos ? dist(gTpLastSuburbPos, curLL) : Infinity;
    const ev = HikeMath.evaluateTravelPlaceChange(gTpState, parsed, Date.now(), distSubM);
    if (!ev.show) {
      gTpState = ev.state;
      return;
    }

    let side = 'center';
    if (ev.place.rank <= 2) {
      const placePos = findMvtPlaceCoords(ev.place.primary, curLL);
      if (placePos) {
        const [carDem, placeDem] = await Promise.all([
          queryElevationOfflineFirst(lat, lng, { allowOnline: false }).catch(() => null),
          queryElevationOfflineFirst(placePos.lat, placePos.lng, { allowOnline: false }).catch(() => null)
        ]);
        if (seq !== gTpReqSeq || ctrl.signal.aborted || !isTravelPlaceEnabled()) return;
        const carElevM = carDem && Number.isFinite(carDem.elevM) ? carDem.elevM : null;
        const placeElevM = placeDem && Number.isFinite(placeDem.elevM) ? placeDem.elevM : null;
        const rawCrs = Number.isFinite(c.heading) && c.heading >= 0
          ? c.heading
          : (Number.isFinite(snap && snap.bearing) ? snap.bearing : null);
        const res = HikeMath.computePlaceSideAndFilter({
          carPos: curLL, courseDeg: rawCrs, placePos, carElevM, placeElevM, rank: ev.place.rank
        });
        if (res.reject) {
          gTpState = {
            ...gTpState,
            levels: { ...gTpState.levels, [ev.place.rank]: ev.place },
            pendingKey: ''
          };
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
