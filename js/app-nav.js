// ViaPeak — Compass (WMM-2025), Route Planner, Scale, Markers, Turn-by-Turn Nav, Sunset & SOS
import {
  navState,
  CAL_HINT,
  norm180,
  fmtSign,
  catOf,
  mkIc,
  getArrowIcon,
  initNavPersistedState
} from './nav/state.js';
import {
  unlockTick,
  initNavAudio,
  calTick,
  syncNavMuteUi,
  toggleNavSound,
  playTurnBeep,
  turnSvg
} from './nav/audio.js';
import {
  updScale,
  initScaleBar,
  sunTimes,
  hm,
  sunOpen,
  sosTick,
  sosOpen,
  sosCopy,
  sosShare,
  sosSms
} from './nav/scale-sun-sos.js';
import { routeSegAlts } from './nav/route-api.js';
import {
  navRenderAhead,
  prepRouteNav,
  snapToRoute
} from './nav/nav-core.js';
import {
  bindCompassHandlers,
  setMapRot,
  gReleaseCompassBearingLock,
  gSyncSmartLocBtn,
  gAlignNorth,
  updRotLabel,
  updDecl,
  applyHdg,
  checkGpsDrift,
  setHdg,
  compassListen,
  initCompassHeading
} from './nav/compass-heading.js';
import {
  setHdgOff,
  toggleDecl,
  calAlignTo,
  calWalk,
  walkSample,
  initCalDialListeners
} from './nav/compass-dial.js';
import {
  gSkyOpts,
  calAlignSky,
  calSky,
  calReset,
  calToggle,
  gStartStandardCompassCal,
  gStartWalkCompassCal,
  gStartSkyCompassCal,
  gDismissCalPill,
  gToggleCalPillReminder,
  gOpenCompassAlignPrompt,
  initCompassSkyListeners
} from './nav/compass-sky.js';
import {
  initInfoObserver,
  routePickAlt,
  routeDraw,
  routePtDelAsk,
  routeInfo,
  routeSave,
  routeExportGpx
} from './nav/route-view.js';
import {
  rtProfNext,
  routeAdd,
  routeStartVia,
  routeInsertVia,
  routePtDelYes,
  routeToPoint
} from './nav/route-planner.js';
import {
  initMarkers,
  saveMarks,
  drawMarks,
  markHere,
  markPick,
  markForm,
  mkPick,
  markSave,
  markInfo,
  wxForMark,
  routeToMark,
  markEdit,
  markDel,
  markDelYes,
  markList,
  exportMarks
} from './nav/markers.js';
import {
  gSyncCarViewBtn,
  gCancelCarNavResume,
  gStopCarNavLoop,
  gGetCarNavPadding,
  gSyncCarNavArrowMode,
  gCarNavSyncArrowRotation,
  gGetCarNavState
} from './nav/car-nav-ui.js';
import {
  gStartCarNavLoop,
  gCarNavOnGps,
  gCarNavResumeCamera,
  gScheduleCarNavResume,
  gToggleCarNavViewMode
} from './nav/car-nav.js';
import {
  setNavSlopeUi,
  renderReturnPointerUi,
  renderTurnUi,
  renderTrailEtaHtml,
  renderRouteWaitingHud,
  renderDirectNavHud
} from './nav/nav-hud.js';

initNavPersistedState();

// Live window.* state contract (38 shared properties + lazy ARROW + CAL_HINT)
for (const key of [
  'pickCb', 'MK', 'mkDraft', 'navT', 'hdg', 'hdgAt', 'meAlt', 'meAcc',
  'rPts', 'rSegs', 'hdgOff', 'calOn', 'gotOri', 'declOn', 'declDeg',
  'lastBeta', 'gpsMode', 'walk', 'calTarget', 'calSunSt', 'calSkyAligned',
  'dragHoldUntil', 'lastCrDeg', 'hdgRaf', 'gCalPillHidePerm', 'tickCtx',
  'navSoundOn', 'gSkyList', 'gSkyIdx', 'oriOn', 'rtProfVal', 'routeDestName',
  'routeViaMode', 'gRouteTapBlockUntil', 'gRouteKeepFocus', 'gRetryRoutePt',
  'gCarNavViewMode', 'gCarNavResumeTimer'
]) {
  Object.defineProperty(window, key, {
    get: () => navState[key],
    set: v => { navState[key] = v; },
    configurable: true
  });
}
Object.defineProperty(window, 'ARROW', {
  get: () => getArrowIcon(),
  configurable: true
});
window.CAL_HINT = CAL_HINT;

/* --- Vrati me do… (strelica, udaljenost, bearing uživo) --- */
function navOpen() { const r = refPt(), a = navState.MK.map(m => ({ m, d: dist(r, m) })).sort((x, y) => x.d - y.d);
  sheet('<b>Vrati me do…</b>' + (navState.navT ? '<div class="row"><button class="red" onclick="navAskStop()">Prekini navigaciju prema „' + esc(navState.navT.name) + '“</button></div>' : '') +
    '<div class="item"><span>Tačka na mapi</span><button onclick="navPick()">Odaberi</button></div>' +
    (rec && rec.pts.length ? '<div class="item"><span>Početak snimane rute</span><button onclick="navTo(L.latLng(' + rec.pts[0].lat + ',' + rec.pts[0].lng + '),\'Početak rute\')">Idi</button></div>' : '') +
    a.map(({ m, d }) => '<div class="item"><span><b>' + mkIc(m.cat) + esc(m.name) + '</b><br><small>' + catOf(m.cat).n + ' · ' + fmtD(d) + '</small></span><button onclick="navMark(\'' + m.id + '\')">Idi</button></div>').join('') +
    (a.length ? '' : '<p><small>Tip: označi parking ili početak ture markerom, pa ga ovdje izaberi za povratak.</small></p>')); }
const navMark = id => { const m = navState.MK.find(x => x.id === id); if (m) navTo(L.latLng(m.lat, m.lng), m.name); };
function navPick() { sheet(); locLock = false; info.innerHTML = ''; prof.style.display = 'none'; navState.pickCb = p => navTo(p, 'Tačka na mapi'); gUpdateCross(); gTickHud(); }
function navFollow(t) {
  if (!t || !t.pts || t.pts.length < 2) return;
  navStop(); sheet(); closeSearch();
  if (typeof gMenuClose === 'function') gMenuClose();
  startWatch(); unlockTick();
  trk.clearLayers(); curTrack = null;
  info.innerHTML = ''; prof.style.display = 'none';
  $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  gSnapMk = null; gSnapTrk = null;
  const rt = prepRouteNav(t);
  const pf = t.prof || 'trail';
  navState.navT = { name: t.name || 'Ruta', rt, prof: pf, estMs: t.estMs || null, idx: null, startT: null, startDone: null, startRemUp: null, lastSnap: null, lastMeKey: '', lastTxtT: 0, lastOffAlert: 0, offSince: 0, wasOff: false, rerouting: false, lastRerouteT: 0, lastReroutePos: null, rerouteSeq: 0, beepPreIdx: -1, beepNowIdx: -1, wokeTurnIdx: -1, wokeOff: false, lastTurn: null, returnPtrOn: false, retRot: 0, done: false };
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
          prevSnapped: false,
          headingDeg: initHdg.headingDeg,
          speedMps: typeof lastGpsSpeedMps !== 'undefined' ? lastGpsSpeedMps : null,
          lastLockedBearingDeg: initHdg.headingDeg
        })
      : null;
    navState.gCarNavLastSnap = initSnap;
    if (initSnap) navState.navT.idx = initSnap.idx;
    const startPt = initSnap ? initSnap.displayPos : rt.pts[0];
    const startBearing = initSnap ? initSnap.displayBearing : initHdg.headingDeg;
    const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
      ? HikeMath.resolveCarNavViewModeConfig('3d')
      : { pitch: 62, terrainEnabled: true, startupZoom: 17.9 };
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
      : (cfg.startupZoom || 17.9);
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
      snapped: initSnap ? initSnap.snapped : true,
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
    if (typeof updScale === 'function') updScale();
  } else {
    if (me) { locLock = true; markAutoZoom(650); centerOnMe(Math.max(map.getZoom(), 15), true); } else map.fitBounds(L.latLngBounds(ll), { padding: [40, 40] });
  }
  if (typeof syncWakeLock === 'function') syncWakeLock();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
  if (pf !== 'car' && !rt.hasAlt && navigator.onLine) {
    const n = Math.min(100, rt.pts.length), S = [], idxs = [];
    for (let i = 0; i < n; i++) { const k = Math.round(i * (rt.pts.length - 1) / Math.max(1, n - 1)); idxs.push(k); S.push(rt.pts[k]); }
    safeElev(S).then(el => {
      if (!el || !navState.navT || navState.navT.rt !== rt) return;
      idxs.forEach((k, i) => { rt.pts[k].alt = el[i]; });
      for (let i = 0; i < idxs.length - 1; i++) {
        const a = idxs[i], b = idxs[i + 1];
        for (let k = a + 1; k < b; k++) rt.pts[k].alt = el[i] + ((k - a) / (b - a)) * (el[i + 1] - el[i]);
      }
      const up = prepRouteNav({ pts: rt.pts, turns: rt.turns });
      rt.remUp = up.remUp; rt.remDn = up.remDn; rt.hasAlt = true; navState.navT.lastSnap = null; navState.navT.lastTxtT = 0;
      navRenderAhead(rt, null, pf);
      navUpdate();
    });
  }
}
function navFollowRoute() {
  if (!navState.rSegs.length) return;
  const pts = navState.rSegs.flatMap(s => s.pts);
  const turns = HikeMath.mergeSegmentTurns(navState.rSegs);
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal;
  const estMs = navState.routeEstMs || null;
  const name = navState.routeDestName || 'Planirana ruta';
  resetTools();
  mode = null;
  info.innerHTML = ''; prof.style.display = 'none'; $('ip').classList.remove('route-dock');
  navFollow({ name, pts, turns, prof: pf, estMs });
  gUpdateCross(); gTickHud();
}
function navTo(ll, name) {
  navStop(); sheet(); closeSearch();
  if (typeof gMenuClose === 'function') gMenuClose();
  if (mode) { resetTools(); mode = null; }
  startWatch(); unlockTick();
  if (!mapRot) setMapRot(true);
  info.innerHTML = ''; prof.style.display = 'none';
  $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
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
  if (me) { locLock = true; centerOnMe(Math.max(map.getZoom(), 15), true); }
  else map.setView(ll, Math.max(map.getZoom(), 15));
  if (typeof syncWakeLock === 'function') syncWakeLock();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
async function navTryReroute(curNav, pos, snap) {
  if (!curNav || !curNav.rt || curNav.rerouting || !pos) return;
  const tgt = HikeMath.pickRerouteTarget(curNav.rt, snap, curNav.prof);
  if (!tgt || !tgt.target) return;
  curNav.rerouting = true;
  curNav.lastRerouteT = Date.now();
  curNav.lastReroutePos = { lat: pos.lat, lng: pos.lng };
  const seq = ++curNav.rerouteSeq;
  $('nav').classList.add('rerouting');
  $('navN').textContent = tgt.mode === 'rejoin' ? '↻ Preračunavam rutu nazad na stazu…' : '↻ Preračunavam novu rutu…';
  try {
    const freshCourse = meCourse != null && (Date.now() - meCourseAt < 15000) ? meCourse : null;
    const curHdg = curNav.prof === 'car' ? (freshCourse != null ? freshCourse : ((navState.gpsMode || navState.gotOri) && typeof navState.hdg === 'number' && isFinite(navState.hdg) ? navState.hdg : null)) : null;
    const alts = await routeSegAlts(pos, tgt.target, curNav.prof, false, curHdg);
    if (navState.navT !== curNav || curNav.rerouteSeq !== seq) return;
    const seg = alts && alts[0];
    if (!seg || seg.direct || !seg.pts || seg.pts.length < 2) return;
    const oldTotalD = curNav.rt.totalD || 0;
    const spliced = HikeMath.spliceRerouteTail(seg, curNav.rt, tgt.rejoinIdx, tgt.mode);
    if (!spliced.pts || spliced.pts.length < 2) return;
    const newRt = prepRouteNav({ pts: spliced.pts, turns: spliced.turns });
    curNav.rt = newRt;
    if (curNav.prof === 'car') {
      if (tgt.mode === 'to-dest') curNav.estMs = seg.ms || null;
      else if (curNav.estMs && oldTotalD > 0) {
        const tailFrac = Math.max(0, (oldTotalD - (snap ? snap.doneD : 0)) / oldTotalD);
        curNav.estMs = (seg.ms || 0) + curNav.estMs * tailFrac;
      }
    }
    curNav.idx = 0; curNav.lastSnap = null; curNav.lastMeKey = ''; curNav.lastTxtT = 0;
    if (curNav.prof === 'car') { navState.gCarNavLastSnap = null; if (navState.gCarNavEngine) navState.gCarNavEngine.snapped = false; }
    curNav.offSince = 0; curNav.wokeOff = false;
    curNav.beepPreIdx = -1; curNav.beepNowIdx = -1; curNav.wokeTurnIdx = -1;
    navRenderAhead(newRt, null, curNav.prof);
    if (curNav.prof !== 'car' && !newRt.hasAlt && navigator.onLine) {
      const n = Math.min(100, newRt.pts.length), S = [], idxs = [];
      for (let i = 0; i < n; i++) { const k = Math.round(i * (newRt.pts.length - 1) / Math.max(1, n - 1)); idxs.push(k); S.push(newRt.pts[k]); }
      safeElev(S).then(el => {
        if (!el || navState.navT !== curNav || curNav.rt !== newRt) return;
        idxs.forEach((k, i) => { newRt.pts[k].alt = el[i]; });
        for (let i = 0; i < idxs.length - 1; i++) {
          const a = idxs[i], b = idxs[i + 1];
          for (let k = a + 1; k < b; k++) newRt.pts[k].alt = el[i] + ((k - a) / (b - a)) * (el[i + 1] - el[i]);
        }
        const up = prepRouteNav({ pts: newRt.pts, turns: newRt.turns });
        newRt.remUp = up.remUp; newRt.remDn = up.remDn; newRt.hasAlt = true; curNav.lastSnap = null; curNav.lastTxtT = 0;
        navRenderAhead(newRt, null, curNav.prof);
        navUpdate();
      });
    }
    if (navState.navSoundOn) calTick(true);
  } catch (e) {} finally {
    if (navState.navT === curNav && curNav.rerouteSeq === seq) {
      curNav.rerouting = false;
      $('nav').classList.remove('rerouting');
      navUpdate();
      if (typeof gTickHud === 'function') gTickHud();
    }
  }
}
function navAskStop() {
  if (!navState.navT) return;
  const rem = navState.navT.rt
    ? (navState.navT.lastSnap ? fmtD(navState.navT.lastSnap.remD) : fmtD(navState.navT.rt.totalD))
    : (me && navState.navT.ll ? fmtD(dist(me, navState.navT.ll)) : '');
  const nm = navState.navT.name || 'Aktivna ruta';
  sheet('<b>Izaći iz navigacije?</b><div class="kv">Želite li prekinuti navigaciju do <b>' + esc(nm) + '</b>' + (rem ? ' (preostalo <b>' + rem + '</b>)' : '') + '?</div>' +
    '<div class="row actRow"><button class="red" onclick="navConfirmStop()">Da, izađi</button>' +
    '<button class="gray" onclick="navCancelStop()">Nastavi</button></div>');
}
function navConfirmStop() {
  gReturnMenu = null; gNavExitUntil = 0; sheet(); navStop();
  if (trk.getLayers().length) gTrkClearUntil = Date.now() + 3500;
  gUpdateCross(); gTickHud();
}
function navCancelStop() {
  gNavExitUntil = 0; sheet();
  if (gReturnMenu) {
    gStack = gReturnMenu.stack; gIdx = gReturnMenu.idx; gReturnMenu = null;
    $('gMenu').classList.add('on'); gMenuRender(); gUpdateCross();
  } else { gUpdateCross(); gTickHud(); }
}
function navStop() {
  const wasCar = document.body.classList.contains('nav-car');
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
    navState.gCarNavViewMode = '3d';
    gAutoZoomState = null;
    gAutoZoomPauseUntil = 0;
    mapRot = false; mapRotDeg = 0; mapAng = 0; navState.lastCrDeg = 0;
    setRotOrig(0.5);
    gSyncCarNavArrowMode(false);
    if (meMarker && me) meMarker.setLatLng(me);
    if (meCircle && me) meCircle.setLatLng(me).setRadius(navState.meAcc || 15);
    if (map && typeof map.invalidateSize === 'function') map.invalidateSize();
    if (map && typeof map.setCarNavCamera === 'function') {
      map.setCarNavCamera({
        pitch: 0,
        bearing: 0,
        terrainEnabled: false,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 350,
        animate: true
      });
    }
    applyHdg(true);
    updRotLabel();
    gSyncCarViewBtn();
  }
  gResetTravelPlace();
  if (typeof gOledOn !== 'undefined' && gOledOn && !rec) gOledToggle(false);
  if (!rec) gBgWarnPending = false;
  if (typeof syncWakeLock === 'function') syncWakeLock();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (wasCar && typeof updScale === 'function') updScale();
}
function navUpdate() { if (!navState.navT) return;
  if (navState.navT.rt) {
    const rt = navState.navT.rt, pf = navState.navT.prof || 'trail', pi = HikeMath.getRouteProfile(pf);
    const estTotalMs = pf === 'car' && navState.navT.estMs ? navState.navT.estMs : HikeMath.calcRouteEtaMs({ distanceM: rt.totalD, ascentM: rt.remUp[0] || 0, profile: pf });
    if (!me) {
      renderRouteWaitingHud(rt, pf, estTotalMs);
      return;
    }
    const meKey = me.lat.toFixed(6) + ',' + me.lng.toFixed(6) + '|' + (navState.meAlt != null ? Math.round(navState.meAlt) : '');
    const nowMs = Date.now(), meMoved = !navState.navT.lastSnap || meKey !== navState.navT.lastMeKey;
    let s = navState.navT.lastSnap;
    if (meMoved) {
      if (pf === 'car' && navState.gCarNavLastSnap) {
        const cs = navState.gCarNavLastSnap;
        const pts = rt.pts, n = pts.length;
        const aA = pts[cs.idx] ? pts[cs.idx].alt : null;
        const bA = cs.idx + 1 < n && pts[cs.idx + 1] ? pts[cs.idx + 1].alt : aA;
        const routeAlt = aA != null && bA != null ? aA + cs.t * (bA - aA) : (aA != null ? aA : bA);
        const rUp = cs.idx + 1 < n ? rt.remUp[cs.idx] + cs.t * (rt.remUp[cs.idx + 1] - rt.remUp[cs.idx]) : 0;
        const rDn = cs.idx + 1 < n ? rt.remDn[cs.idx] + cs.t * (rt.remDn[cs.idx + 1] - rt.remDn[cs.idx]) : 0;
        let aim = pts[n - 1], targetD = cs.doneD + 40;
        for (let i = cs.idx + 1; i < n; i++) { if (rt.cumD[i] >= targetD) { aim = pts[i]; break; } }
        s = { ...cs, routeAlt, rUp: Math.max(0, rUp), rDn: Math.max(0, rDn), aim };
      } else {
        s = snapToRoute(me, rt, navState.navT.idx);
      }
      navState.navT.idx = s.idx; navState.navT.lastSnap = s; navState.navT.lastMeKey = meKey;
      const showOffLine = pf === 'car' ? (s.offRoute || s.d > 40) : (s.d > 15);
      const offPts = showOffLine ? [me, s.pt] : [];
      if (navState.navLineCasing) navState.navLineCasing.setLatLngs(offPts);
      navState.navLine.setLatLngs(offPts);
      if (navState.navSnapDot) {
        if (offPts.length) {
          navState.navSnapDot.setLatLng(s.pt);
          if (!map.hasLayer(navState.navSnapDot)) navState.navSnapDot.addTo(map);
        } else if (map.hasLayer(navState.navSnapDot)) {
          map.removeLayer(navState.navSnapDot);
        }
      }
      navRenderAhead(rt, s, pf);
    }
    const pct = rt.totalD > 0 ? Math.min(100, Math.round(s.doneD / rt.totalD * 100)) : 0;
    if (!meMoved && nowMs - navState.navT.lastTxtT < 900 && navState.navT.startT != null) return;
    navState.navT.lastTxtT = nowMs;
    $('navProg').firstChild.style.width = pct + '%';
    const atEnd = s.remD < 30 && pct >= 85;
    const nt = HikeMath.getNextTurn(rt.turns, rt.cumD, s.doneD, rt.totalD, pf);
    navState.navT.lastTurn = nt;
    const retPtr = HikeMath.getTrailReturnPointer({
      navProfile: pf,
      atEnd,
      offDistM: s.d,
      redLineThresholdM: 15,
      bearingToTrailDeg: bearing(me, s.pt),
      headingDeg: navState.hdg,
      headingFresh: Date.now() - navState.hdgAt < 8000,
      prevRotDeg: navState.navT.retRot || 0
    });
    if (retPtr.active) {
      navState.navT.retRot = retPtr.rotDeg;
      renderReturnPointerUi(retPtr);
    } else {
      renderTurnUi(nt, atEnd, s.doneD);
    }
    const isFin = !nt || nt.type === 'finish';
    const destTxt = HikeMath.buildNavDestinationTexts({
      atEnd,
      isFinishTurn: isFin,
      hasFix: true,
      routeName: navState.navT.name,
      turnLabel: nt && nt.idx >= 0 ? nt.label : '',
      turnName: nt && nt.idx >= 0 ? nt.name : '',
      turnDistText: nt ? HikeMath.fmtTurnDist(nt.distM) : '',
      remDistText: fmtD(s.remD)
    });
    $('navD').textContent = destTxt.distMain;
    if ($('navDLbl')) $('navDLbl').textContent = destTxt.distLbl;
    if (navState.navT.startT == null) { navState.navT.startT = nowMs; navState.navT.startDone = s.doneD; navState.navT.startRemUp = s.rUp; }
    let ms = pf === 'car'
      ? (navState.navT.estMs && rt.totalD > 0 ? navState.navT.estMs * (s.remD / rt.totalD) : HikeMath.calcRouteEtaMs({ distanceM: s.remD, profile: 'car' }))
      : HikeMath.calcRouteEtaMs({ distanceM: s.remD, ascentM: s.rUp, profile: pf });
    if (pf !== 'car') {
      const elT = nowMs - navState.navT.startT, walked = s.doneD - navState.navT.startDone, walkedUp = Math.max(0, (navState.navT.startRemUp || 0) - s.rUp);
      if (elT > 180000 && walked > 200) {
        const exp = HikeMath.calcRouteEtaMs({ distanceM: walked, ascentM: walkedUp, profile: pf });
        const paceF = Math.max(0.65, Math.min(1.75, elT / Math.max(1, exp)));
        ms = ms * (0.5 + 0.5 * paceF);
      }
    }
    const now = new Date(), eta = new Date(now.getTime() + ms), sun = sunTimes(now, me.lat, me.lng);
    $('navB').textContent = atEnd ? '✓ Gotovo' : (pf === 'car' ? HikeMath.fmtDurationShort(ms) : '⏱ ' + HikeMath.fmtDurationShort(ms));
    if ($('navBLbl')) $('navBLbl').textContent = atEnd ? 'STATUS' : 'VOŽNJE';
    if ($('navEta')) $('navEta').innerHTML = atEnd ? '' : renderTrailEtaHtml(eta, sun, true);
    if (pf === 'car') {
      if ($('navCarLbl')) $('navCarLbl').textContent = 'DOLAZAK';
      if ($('navCarTime')) {
        $('navCarTime').textContent = atEnd ? hm(now) : hm(eta);
        $('navCarTime').classList.remove('is-wait');
      }
      if ($('navCarWarn')) {
        $('navCarWarn').textContent = !atEnd && sun.ss
          ? (eta > sun.dusk ? 'Mrak ' + hm(sun.dusk) : (eta > sun.ss ? 'Zal. ' + hm(sun.ss) : ''))
          : '';
      }
    }
    const slope = pf !== 'car' && rt.hasAlt && !atEnd ? HikeMath.calcRouteSlopePct(rt.pts, rt.cumD, s.doneD, 80) : null;
    setNavSlopeUi(slope);
    const curEl = navState.meAlt != null ? Math.round(navState.meAlt) : (s.routeAlt != null ? Math.round(s.routeAlt) : null);
    if (pf === 'car') {
      const elevParts = [];
      if (curEl != null) elevParts.push(curEl + ' m');
      elevParts.push('Auto');
      $('navE').textContent = elevParts.join(' · ');
    } else {
      const parts = [];
      if (curEl != null) parts.push('<b class="curAlt">' + curEl + 'm</b>');
      if (rt.hasAlt) {
        const upM = Math.round(s.rUp), dnM = Math.round(s.rDn);
        if (upM >= dnM && upM > 0) parts.push('▲+' + upM + 'm');
        else if (dnM > 0) parts.push('▼−' + dnM + 'm');
      }
      $('navE').innerHTML = parts.length ? parts.join(' · ') : 'Računam visine…';
    }
    if ($('navPct')) $('navPct').textContent = pct + '%';
    const offLim = 40;
    const isOff = s.d > offLim;
    if (!isOff) {
      if (navState.navT.wasOff) {
        navState.navT.wasOff = false;
        navState.navT.lastOffAlert = 0;
        playTurnBeep('back');
      }
      navState.navT.wokeOff = false;
      navState.navT.offSince = 0;
    } else {
      navState.navT.wasOff = true;
      if (!navState.navT.offSince) navState.navT.offSince = nowMs;
    }
    const wakeChk = HikeMath.shouldWakeOledForNav({
      oledOn: gOledOn,
      isOffTrail: isOff,
      turnUrgency: nt.urgency,
      turnIdx: nt.idx,
      lastWokeTurnIdx: navState.navT.wokeTurnIdx,
      lastWokeOffTrail: navState.navT.wokeOff
    });
    if (wakeChk.wake) {
      if (wakeChk.reason === 'off-trail') navState.navT.wokeOff = true;
      else if (wakeChk.reason === 'turn') navState.navT.wokeTurnIdx = nt.idx;
      gOledToggle(false);
    }
    if (isOff) {
      $('nav').classList.add('off-trail');
      const movedSinceRe = navState.navT.lastReroutePos ? dist(me, navState.navT.lastReroutePos) : Infinity;
      if (HikeMath.shouldTriggerReroute({
        isRouteNav: true,
        isOnline: typeof navigator === 'undefined' || navigator.onLine !== false,
        inFlight: navState.navT.rerouting,
        atEnd,
        offTrailDistM: s.d,
        offTrailSinceMs: navState.navT.offSince,
        nowMs,
        lastRerouteMs: navState.navT.lastRerouteT,
        lastRerouteDistFromPosM: movedSinceRe,
        accuracyM: navState.meAcc,
        inRoundabout: !!(nt && nt.type === 'roundabout' && nt.distM <= 35),
        profile: pf
      })) {
        navTryReroute(navState.navT, me, s);
      }
      if (navState.navT.rerouting) {
        $('nav').classList.add('rerouting');
        $('navN').textContent = '↻ Preračunavam novu rutu…';
      } else {
        $('nav').classList.remove('rerouting');
        $('navN').textContent = '⚠ VAN RUTE · ' + fmtD(s.d) + ' · Pravac ' + brg(bearing(me, s.pt));
      }
      if (nowMs - (navState.navT.lastOffAlert || 0) > 25000) {
        navState.navT.lastOffAlert = nowMs;
        playTurnBeep('off');
      }
    } else {
      $('nav').classList.remove('off-trail', 'rerouting');
      if (atEnd) {
        $('navN').textContent = destTxt.footText;
      } else if (retPtr.active) {
        $('navN').textContent = '↩ Vrati se na stazu · ' + fmtD(s.d) + ' · ' + brg(retPtr.bearingDeg);
      } else if (nt.idx >= 0 && !isFin) {
        $('navN').textContent = destTxt.footText;
        if (nt.urgency === 'imminent' && navState.navT.beepNowIdx < nt.idx) {
          navState.navT.beepNowIdx = nt.idx;
          navState.navT.beepPreIdx = Math.max(navState.navT.beepPreIdx, nt.idx);
          playTurnBeep('now');
        } else if (nt.urgency === 'approach' && navState.navT.beepPreIdx < nt.idx) {
          navState.navT.beepPreIdx = nt.idx;
          playTurnBeep('pre');
        }
      } else {
        $('navN').textContent = destTxt.footText;
      }
    }
    if (atEnd && !navState.navT.done) { navState.navT.done = true; playTurnBeep('done'); }
    return;
  }
  renderDirectNavHud();
}

// Public window.* function contract (84 functions, registered after all declarations — zero TDZ)
Object.assign(window, {
  // Compass, rotation & calibration (28)
  setMapRot,
  gReleaseCompassBearingLock,
  gSyncSmartLocBtn,
  gAlignNorth,
  gOpenCompassAlignPrompt,
  gStartStandardCompassCal,
  gStartWalkCompassCal,
  gStartSkyCompassCal,
  gDismissCalPill,
  gToggleCalPillReminder,
  updRotLabel,
  applyHdg,
  checkGpsDrift,
  setHdg,
  norm180,
  fmtSign,
  setHdgOff,
  calReset,
  updDecl,
  toggleDecl,
  calAlignTo,
  calWalk,
  walkSample,
  calAlignSky,
  gSkyOpts,
  calSky,
  calToggle,
  compassListen,
  // Audio & turn icons (4)
  unlockTick,
  calTick,
  toggleNavSound,
  turnSvg,
  // Route planner (11)
  rtProfNext,
  routePickAlt,
  routeDraw,
  routeAdd,
  routeStartVia,
  routeInsertVia,
  routePtDelAsk,
  routePtDelYes,
  routeInfo,
  routeSave,
  routeExportGpx,
  // Markers & route-to-point (17)
  catOf,
  saveMarks,
  drawMarks,
  markHere,
  markPick,
  markForm,
  mkPick,
  markSave,
  markInfo,
  wxForMark,
  routeToPoint,
  routeToMark,
  markEdit,
  markDel,
  markDelYes,
  markList,
  exportMarks,
  // Car navigation camera (7)
  gSyncCarViewBtn,
  gCancelCarNavResume,
  gCarNavOnGps,
  gCarNavResumeCamera,
  gScheduleCarNavResume,
  gToggleCarNavViewMode,
  gGetCarNavState,
  // Turn-by-turn & direct navigation (10)
  navOpen,
  navMark,
  navPick,
  navFollow,
  navFollowRoute,
  navTo,
  navAskStop,
  navConfirmStop,
  navCancelStop,
  navUpdate,
  // Scale, sun & SOS (7)
  updScale,
  sunOpen,
  sosTick,
  sosOpen,
  sosCopy,
  sosShare,
  sosSms
});

// Synchronous handler binding & module initialization (after all declarations & window.* exports — zero TDZ)
bindCompassHandlers({ onNavUpdate: navUpdate });
initNavAudio();
initCalDialListeners();
initCompassHeading();
initCompassSkyListeners();
initInfoObserver();
initMarkers();
initScaleBar();
