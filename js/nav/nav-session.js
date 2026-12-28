// ViaPeak — Navigation session lifecycle (menu, direct nav, route/trail follow, stop & cleanup)
import { coreState } from '../core/state.js';
import { t, getLang } from '../core/i18n.js';
import { navState, catOf, mkIc } from './state.js';
import { unlockTick, syncNavMuteUi } from './audio.js';
import { updScale, sunTimes } from './scale-sun-sos.js';
import { navRenderAhead, prepRouteNav } from './nav-core.js';
import { setMapRot, gSyncSmartLocBtn, updRotLabel, applyHdg } from './compass-heading.js';
import {
  gSyncCarViewBtn, gCancelCarNavResume, gStopCarNavLoop, gGetCarNavPadding,
  gSyncCarNavArrowMode, gCarNavSyncArrowRotation, gCarNavCapturePreTerrain, gCarNavRestorePostTerrain
} from './car-nav-ui.js';
import { gStartCarNavLoop, gResetCarNavFreeState } from './car-nav.js';
import { navUpdate, navAbortReroute } from './nav-update.js';
import { enrichRoutePtsOfflineDem } from './route-cache.js';
import { onNavFollowStart, onNavStopCleanup, syncNavHeightVar } from './nav-rz-camera.js';

/* --- Vrati me do… (strelica, udaljenost, bearing uživo) --- */
export function navOpen() { const r = refPt(), a = navState.MK.map(m => ({ m, d: dist(r, m) })).sort((x, y) => x.d - y.d);
  sheet('<div data-vp-sheet="nav-open"><b>' + esc(t('nav.returnToTitle')) + '</b>' + (navState.navT ? '<div class="row"><button class="red" onclick="navAskStop()">' + esc(t('nav.stopToName', { name: navState.navT.name })) + '</button></div>' : '') +
    '<div class="item"><span>' + esc(t('nav.mapPoint')) + '</span><button onclick="navPick()">' + esc(t('nav.pickBtn')) + '</button></div>' +
    (rec && rec.pts.length ? '<div class="item"><span>' + esc(t('nav.recStartItem')) + '</span><button onclick="navTo(L.latLng(' + rec.pts[0].lat + ',' + rec.pts[0].lng + '),\'' + esc(t('nav.routeStartBase')) + '\')">' + esc(t('nav.goBtn')) + '</button></div>' : '') +
    a.map(({ m, d }) => '<div class="item"><span><b>' + mkIc(m.cat) + esc(m.name) + '</b><br><small>' + esc(catOf(m.cat).n) + ' · ' + fmtD(d) + '</small></span><button onclick="navMark(\'' + m.id + '\')">' + esc(t('nav.goBtn')) + '</button></div>').join('') +
    (a.length ? '' : '<p><small>' + esc(t('nav.returnTip')) + '</small></p>') + '</div>'); }

export const navMark = id => { const m = navState.MK.find(x => x.id === id); if (m) navTo(L.latLng(m.lat, m.lng), m.name); };

export function navPick() { sheet(); locLock = false; info.innerHTML = ''; prof.style.display = 'none'; navState.pickCb = p => navTo(p, t('nav.mapPoint')); gUpdateCross(); gTickHud(); }

export function navFollow(tObj) {
  if (!tObj || !tObj.pts || tObj.pts.length < 2) return;
  navStop({ preserveRz: true }); sheet(); closeSearch();
  if (typeof gMenuClose === 'function') gMenuClose();
  startWatch(); unlockTick();
  trk.clearLayers(); curTrack = null;
  info.innerHTML = ''; prof.style.display = 'none';
  $('ip').style.display = 'none'; $('ip').classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel'); $('ip').removeAttribute('data-vp-tool');
  gSnapMk = null; gSnapTrk = null;
  const rt = prepRouteNav(tObj);
  const pf = tObj.prof || 'trail';
  navState.navT = { name: tObj.name || t('nav.routeTitle'), rt, prof: pf, estMs: tObj.estMs || null, noReroute: Boolean(tObj.noReroute), idx: null, startT: null, startDone: null, startRemUp: null, lastSnap: null, lastMeKey: '', lastTxtT: 0, lastOffAlert: 0, offSince: 0, wasOff: false, rerouting: false, lastRerouteT: 0, lastReroutePos: null, rerouteSeq: 0, beepPreIdx: -1, beepNowIdx: -1, wokeTurnIdx: -1, wokeOff: false, lastTurn: null, returnPtrOn: false, retRot: 0, done: false };
  const ll = rt.pts.map(p => [p.lat, p.lng]);
  navState.navTrkCasing = L.polyline(ll, { color: '#0b1116', weight: 7.8, opacity: .88, interactive: false });
  navState.navTrkSegs = L.layerGroup();
  navState.navTrk = L.layerGroup([navState.navTrkCasing, navState.navTrkSegs]).addTo(map);
  navRenderAhead(rt, null, pf);
  navState.navLineCasing = L.polyline([], { color: '#0f1316', weight: 6, opacity: .78, dashArray: '9 8', lineCap: 'round', interactive: false }).addTo(map);
  navState.navLine = L.polyline([], { color: '#ef4444', weight: 3.4, opacity: .98, dashArray: '9 8', lineCap: 'round', interactive: false }).addTo(map);
  navState.navSnapDot = L.circleMarker([0, 0], { radius: 5, color: '#fff', weight: 2, fillColor: '#ef4444', fillOpacity: 1, interactive: false });
  navState.navDot = L.circleMarker(rt.pts[rt.pts.length - 1], { radius: 8, color: '#fff', weight: 2.5, fillColor: '#d93025', fillOpacity: 1 }).addTo(map);
  $('nav').style.display = 'flex'; document.body.classList.add('nav-on'); document.body.classList.toggle('nav-car', pf === 'car'); gResetTravelPlace();
  if ($('navA')) $('navA').classList.add('hide');
  if ($('navTurn')) $('navTurn').classList.remove('hide');
  if ($('navMuteBtn')) $('navMuteBtn').classList.remove('hide');
  if ($('navOledBtn')) $('navOledBtn').classList.remove('hide');
  syncNavMuteUi();
  $('navN').textContent = '→ ' + navState.navT.name;
  navUpdate();
  if (pf === 'car') {
    gCancelCarNavResume();
    gStopCarNavLoop();
    gCarNavCapturePreTerrain(map);
    navState.gCarNavViewMode = '3d';
    gAutoZoomPauseUntil = 0;
    gAutoZoomState = null;
    const initHdg = (typeof HikeMath !== 'undefined' && HikeMath.computeInitialCarNavHeading)
      ? HikeMath.computeInitialCarNavHeading({
          gpsHeading: meCourse,
          gpsSpeedMs: typeof lastGpsSpeedMps !== 'undefined' ? lastGpsSpeedMps : null,
          headingFresh: meCourse != null && (Date.now() - meCourseAt < 10000),
          routePts: rt.pts,
          pos: me
        })
      : { headingDeg: 0, source: 'fallback' };
    const initSnap = me
      ? HikeMath.snapCarToRoute({
          pos: { lat: me.lat, lng: me.lng },
          routePts: rt.pts,
          cumD: rt.cumD,
          hintIdx: 0,
          wasSnapped: false,
          headingDeg: initHdg.source === 'gps' ? initHdg.headingDeg : null,
          speedMps: typeof lastGpsSpeedMps !== 'undefined' ? lastGpsSpeedMps : null,
          accuracyM: Number.isFinite(navState.meAcc) && navState.meAcc > 0 ? navState.meAcc : null,
          lastLockedBearingDeg: initHdg.headingDeg
        })
      : null;
    gResetCarNavFreeState(initSnap ? initSnap.snapped : false, me ? { lat: me.lat, lng: me.lng } : null);
    navState.gCarNavLastSnap = initSnap;
    if (initSnap) navState.navT.idx = initSnap.idx;
    const startPt = initSnap ? initSnap.displayPos : rt.pts[0];
    const startBearing = initSnap ? initSnap.displayBearing : initHdg.headingDeg;
    const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
      ? HikeMath.resolveCarNavViewModeConfig('3d', getLang()) : { pitch: 62, terrainEnabled: false, startupZoom: 18.6 };
    const initPad = gGetCarNavPadding('3d');
    if (navState.hdgRaf) { cancelAnimationFrame(navState.hdgRaf); navState.hdgRaf = 0; navState.hdgTs = 0; }
    navState.gpsMode = true;
    navState.rawHdg = startBearing;
    navState.hdg = startBearing;
    navState.hdgTgt = startBearing;
    navState.rot = startBearing;
    navState.hdgAt = Date.now();
    mapRot = true;
    mapRotDeg = -startBearing;
    mapAng = rad(mapRotDeg);
    setRotOrig(0.79);
    locLock = true;
    const hasMovingSpeed = typeof lastGpsSpeedMps !== 'undefined' && lastGpsSpeedMps != null && Number.isFinite(lastGpsSpeedMps) && lastGpsSpeedMps >= 0.8;
    const initZoom = hasMovingSpeed && typeof HikeMath !== 'undefined' && HikeMath.calcCarSpeedZoomTarget
      ? HikeMath.calcCarSpeedZoomTarget(lastGpsSpeedMps * 3.6, null, null, '3d')
      : (cfg.startupZoom || 18.6);
    if (map && typeof map.invalidateSize === 'function') map.invalidateSize();
    const curBearing = map && typeof map.getBearing === 'function' ? map.getBearing() : 0;
    const curZoom = map && typeof map.getZoom === 'function' ? map.getZoom() : initZoom;
    const curPitch = map && map._ml && typeof map._ml.getPitch === 'function' ? map._ml.getPitch() : 0;
    const curPadTop = map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : 0;
    const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
    navState.gCarNavEngine = HikeMath.createCarNavInterpolator({
      lat: startPt.lat,
      lng: startPt.lng,
      bearing: curBearing,
      zoom: curZoom,
      pitch: curPitch,
      paddingTop: curPadTop,
      targetLat: startPt.lat,
      targetLng: startPt.lng,
      targetBearing: startBearing,
      targetZoom: initZoom,
      targetPitch: cfg.pitch,
      targetPaddingTop: initPad.top,
      segDurationMs: 1,
      snapped: initSnap ? initSnap.snapped : false,
      nowMs: nowPerf
    });
    if (meMarker) {
      meMarker.setLatLng([startPt.lat, startPt.lng]);
      gSyncCarNavArrowMode(true);
      gCarNavSyncArrowRotation(startBearing);
    }
    gStartCarNavLoop();
    updRotLabel();
    gSyncCarViewBtn();
    gSyncSmartLocBtn();
    onNavFollowStart(rt, 'car');
    if (typeof updScale === 'function') updScale();
  } else {
    onNavFollowStart(rt, pf);
  }
  if (typeof syncWakeLock === 'function') syncWakeLock();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
  if (pf !== 'car' && !rt.hasAlt) {
    (async () => {
      const applyElev = () => {
        if (!navState.navT || navState.navT.rt !== rt) return;
        const up = prepRouteNav({ pts: rt.pts, turns: rt.turns });
        rt.remUp = up.remUp; rt.remDn = up.remDn; rt.hasAlt = true; navState.navT.lastSnap = null; navState.navT.lastTxtT = 0;
        navRenderAhead(rt, null, pf); navUpdate();
      };
      const dem = await enrichRoutePtsOfflineDem(rt.pts);
      if (dem && dem.hasAlt) { applyElev(); return; }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const n = Math.min(100, rt.pts.length), S = [], idxs = [];
      for (let i = 0; i < n; i++) { const k = Math.round(i * (rt.pts.length - 1) / Math.max(1, n - 1)); idxs.push(k); S.push(rt.pts[k]); }
      const el = await safeElev(S);
      if (!el || !navState.navT || navState.navT.rt !== rt) return;
      idxs.forEach((k, i) => { rt.pts[k].alt = el[i]; });
      for (let i = 0; i < idxs.length - 1; i++) {
        const a = idxs[i], b = idxs[i + 1];
        for (let k = a + 1; k < b; k++) rt.pts[k].alt = el[i] + ((k - a) / (b - a)) * (el[i + 1] - el[i]);
      }
      applyElev();
    })();
  }
}

export function navFollowRoute() {
  if (!navState.rSegs.length) return;
  const pts = navState.rSegs.flatMap(s => s.pts);
  const turns = HikeMath.mergeSegmentTurns(navState.rSegs);
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal;
  const estMs = navState.routeEstMs || null;
  const name = navState.routeDestName || t('nav.plannedRoutePlain');
  const ref = pts[0], sun = ref ? sunTimes(new Date(), ref.lat, ref.lng) : null;
  const isDarkNow = Boolean(sun && HikeMath.isSolarDarkNow && HikeMath.isSolarDarkNow(Date.now(), sun.dawn ? sun.dawn.getTime() : NaN, sun.dusk ? sun.dusk.getTime() : NaN));
  const keepNavRz = pf !== 'car' && !isDarkNow;
  const rzApi = coreState.returnZoneApi;
  if (keepNavRz && rzApi && rzApi.isOverlayActive && rzApi.isOverlayActive() && (!rzApi.isNavOverlay || !rzApi.isNavOverlay()) && rzApi.transferOverlaySource) {
    rzApi.transferOverlaySource('route', 'nav', { kind: 'nav', pts, prof: pf });
  }
  resetTools({ keepNavReturnZone: keepNavRz });
  mode = null;
  info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel'); $('ip').removeAttribute('data-vp-tool');
  navFollow({ name, pts, turns, prof: pf, estMs });
  gUpdateCross(); gTickHud();
}

export function navTo(ll, name) {
  navStop(); sheet(); closeSearch();
  if (typeof gMenuClose === 'function') gMenuClose();
  if (mode) { resetTools(); mode = null; }
  startWatch(); unlockTick();
  if (!mapRot) setMapRot(true);
  info.innerHTML = ''; prof.style.display = 'none';
  $('ip').style.display = 'none'; $('ip').classList.remove('open', 'vp-host', 'vp-expanded', 'route-dock', 'rad-panel'); $('ip').removeAttribute('data-vp-tool');
  gSnapMk = null; gSnapTrk = null;
  navState.navT = { ll, name, done: false };
  navState.navLine = L.polyline([], { color: '#E24B4A', weight: 3, dashArray: '6 7' }).addTo(map);
  navState.navDot = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 2.5, fillColor: '#E24B4A', fillOpacity: 1 }).addTo(map);
  $('nav').style.display = 'flex'; document.body.classList.add('nav-on'); document.body.classList.remove('nav-car'); gResetTravelPlace();
  if ($('navA')) $('navA').classList.remove('hide');
  if ($('navTurn')) $('navTurn').classList.add('hide');
  if ($('navMuteBtn')) $('navMuteBtn').classList.add('hide');
  if ($('navOledBtn')) $('navOledBtn').classList.remove('hide');
  $('navN').textContent = '→ ' + name; $('navProg').firstChild.style.width = '0%';
  navUpdate();
  requestAnimationFrame(() => syncNavHeightVar());
  if (me) { locLock = true; centerOnMe(Math.max(map.getZoom(), 15), true); }
  else map.setView(ll, Math.max(map.getZoom(), 15));
  if (typeof syncWakeLock === 'function') syncWakeLock();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

export function navAskStop() {
  if (!navState.navT) return;
  const rem = navState.navT.rt
    ? (navState.navT.lastSnap ? fmtD(navState.navT.lastSnap.remD) : fmtD(navState.navT.rt.totalD))
    : (me && navState.navT.ll ? fmtD(dist(me, navState.navT.ll)) : '');
  const nm = navState.navT.name || t('nav.activeRouteFallback');
  const msg = rem ? t('nav.exitNavMsgRem', { name: nm, rem }) : t('nav.exitNavMsg', { name: nm });
  sheet('<div data-vp-sheet="nav-stop"><b>' + esc(t('nav.exitNavTitle')) + '</b><div class="kv">' + esc(msg) + '</div>' +
    '<div class="row actRow"><button class="red" onclick="navConfirmStop()">' + esc(t('nav.exitNavYes')) + '</button>' +
    '<button class="gray" onclick="navCancelStop()">' + esc(t('nav.hudStopKeep')) + '</button></div></div>');
}

export function navConfirmStop() {
  gReturnMenu = null; gNavExitUntil = 0; sheet(); navStop();
  if (trk.getLayers().length) gTrkClearUntil = Date.now() + 3500;
  gUpdateCross(); gTickHud();
}

export function navCancelStop() {
  gNavExitUntil = 0; sheet();
  if (gReturnMenu) {
    gStack = gReturnMenu.stack; gIdx = gReturnMenu.idx; gReturnMenu = null;
    $('gMenu').classList.add('on'); gMenuRender(); gUpdateCross();
  } else { gUpdateCross(); gTickHud(); }
}

export function navStop(opts = null) {
  navAbortReroute();
  const wasCar = document.body.classList.contains('nav-car');
  const wasPedNav = Boolean(navState.navT && navState.navT.rt && navState.navT.prof !== 'car');
  const preserveRz = Boolean(opts && opts.preserveRz);
  if (navState.navLineCasing) map.removeLayer(navState.navLineCasing);
  if (navState.navLine) map.removeLayer(navState.navLine);
  if (navState.navSnapDot && map.hasLayer(navState.navSnapDot)) map.removeLayer(navState.navSnapDot);
  if (navState.navDot) map.removeLayer(navState.navDot);
  if (navState.navTrk) map.removeLayer(navState.navTrk);
  navState.navT = navState.navLine = navState.navLineCasing = navState.navSnapDot = navState.navDot = navState.navTrk = navState.navTrkCasing = navState.navTrkSegs = null;
  if (typeof gNavRulerMode !== 'undefined') gNavRulerMode = false;
  $('nav').style.display = 'none';
  $('nav').classList.remove('off-trail', 'rerouting', 'nav-approach', 'nav-imminent');
  if ($('navA')) $('navA').classList.remove('hide');
  if ($('navTurn')) { $('navTurn').className = 'navTurn hide'; }
  if ($('navLanes')) { $('navLanes').classList.add('hide'); $('navLanes').innerHTML = ''; }
  if ($('navMuteBtn')) $('navMuteBtn').classList.add('hide');
  if ($('navOledBtn')) $('navOledBtn').classList.add('hide');
  if ($('navCarTime')) { $('navCarTime').textContent = '–'; $('navCarTime').classList.remove('is-wait'); }
  if ($('navCarWarn')) $('navCarWarn').textContent = '';
  document.body.classList.remove('nav-on', 'nav-car', 'nav-ruler-aim');
  if (wasCar) {
    gCancelCarNavResume();
    gStopCarNavLoop();
    gResetCarNavFreeState(false, null);
    navState.gCarNavViewMode = '3d';
    gAutoZoomState = null;
    gAutoZoomPauseUntil = 0;
    mapRot = false; mapRotDeg = 0; mapAng = 0; navState.lastCrDeg = 0;
    setRotOrig(0.5);
    gSyncCarNavArrowMode(false);
    if (meMarker && me) meMarker.setLatLng(me);
    if (meCircle && me) meCircle.setLatLng(me).setRadius(Number.isFinite(navState.meAcc) && navState.meAcc > 0 ? navState.meAcc : 15);
    gCarNavRestorePostTerrain(map);
    applyHdg(true);
    updRotLabel();
    gSyncCarViewBtn();
  }
  onNavStopCleanup(wasPedNav, preserveRz);
  gResetTravelPlace();
  if (typeof gOledOn !== 'undefined' && gOledOn && !rec) gOledToggle(false);
  if (!rec) gBgWarnPending = false;
  if (typeof syncWakeLock === 'function') syncWakeLock();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (wasCar && typeof updScale === 'function') updScale();
}
