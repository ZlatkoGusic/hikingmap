// ViaPeak — HUD Ticker, Keyboard Panning, Crosshair Pick & Menu Close (Level 2)
import { coreState } from '../core/state.js';
import {
  uiState,
  gAimActive,
  gCrossLatLng,
  gOverlayBlocksStatus,
  gClearMenuPin
} from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gCheckSnap } from './snap.js';
import {
  syncHudTopBar,
  syncOledOverlay,
  syncHudStatusStrip
} from './hud-dom.js';

let _init = false;
let _hudRaf = 0;
let _crossMotion = null;

function setCrossMovingClass(moving) {
  const cr = $('gCross');
  if (cr) cr.classList.toggle('is-moving', !!moving);
}

function getCrossMotion() {
  if (_crossMotion) return _crossMotion;
  if (typeof HikeMath !== 'undefined' && typeof HikeMath.createCrosshairMotionController === 'function') {
    _crossMotion = HikeMath.createCrosshairMotionController({
      onMovingChange: setCrossMovingClass
    });
  } else {
    let tid = 0, active = false;
    _crossMotion = {
      onMoveStart() {
        if (tid) { clearTimeout(tid); tid = 0; }
        if (!active) { active = true; setCrossMovingClass(true); }
      },
      onMoveEnd() {
        if (tid) { clearTimeout(tid); tid = 0; }
        if (!active) return;
        tid = setTimeout(() => { tid = 0; active = false; setCrossMovingClass(false); }, 500);
      }
    };
  }
  return _crossMotion;
}

function scheduleHudTick() {
  if (locLock && !gAimActive()) return;
  if (typeof requestAnimationFrame !== 'function') {
    gTickHud(true);
    return;
  }
  if (_hudRaf) return;
  _hudRaf = requestAnimationFrame(() => {
    _hudRaf = 0;
    if (!locLock || gAimActive()) gTickHud(true);
  });
}

function flushHudTick() {
  if (_hudRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(_hudRaf);
    _hudRaf = 0;
  }
  if (!locLock || gAimActive()) gTickHud(false);
}

export function initHudMapListeners() {
  if (_init) return;
  _init = true;
  const cm = getCrossMotion();
  map.on('movestart zoomstart', (e) => cm.onMoveStart(e));
  map.on('move zoom', scheduleHudTick);
  map.on('moveend zoomend', (e) => {
    cm.onMoveEnd(e);
    flushHudTick();
  });
  map.on('idle', () => {
    if (typeof cm.ensureIdleScheduled === 'function' && !(map._ml && typeof map._ml.isMoving === 'function' && map._ml.isMoving())) {
      cm.ensureIdleScheduled();
    }
  });
}

export function gMenuClose(keepReturn = false) {
  uiState.gReturnMenu = keepReturn && uiState.gStack.length ? { stack: uiState.gStack.map(x => ({ ...x })), idx: uiState.gIdx } : null;
  $('gMenu').classList.remove('on'); $('gMenu').classList.remove('cross-menu'); uiState.gStack = []; uiState.gLastMenuKey = ''; gClearMenuPin();
  const api = coreState.activeNavApi;
  const sheetOn = $('sheet') && $('sheet').style.display === 'block';
  const hasInfo = $('info') && $('info').textContent.trim().length > 0;
  if (!keepReturn && api && api.isActive() && api.isSuspended() && !sheetOn && !hasInfo && !coreState.mode) {
    api.restoreCard({ collapse: true });
  }
  gUpdateCross(); gTickHud();
}

export function gPanDir(sx, sy, fast = false) {
  locLock = false;
  const hadRouteSnap = uiState.gSnapRtIdx !== null || uiState.gSnapAltIdx !== null || uiState.gSnapRouteOpen;
  const hadMkSnap = !!uiState.gSnapMk;
  if (hadMkSnap || uiState.gSnapTrk || hadRouteSnap) {
    uiState.gSnapMk = null; uiState.gSnapTrk = null; uiState.gSnapRtIdx = null; uiState.gSnapAltIdx = null; uiState.gSnapRouteOpen = false;
    uiState.gSnapCool = Date.now() + 450;
    if (hadRouteSnap && rPts.length) routeDraw();
    if (hadMkSnap) drawMarks();
  }
  const z = map.getZoom();
  let step = gAimActive() ? (z >= 16 ? 14 : z >= 13 ? 22 : 32) : (z >= 16 ? 20 : z >= 13 ? 32 : 52);
  if (fast) step = Math.round(step * 2.6);
  map.panBy([sx * step, sy * step], { animate: !fast, duration: 0.12 });
  if (!fast) setTimeout(() => { gCheckSnap(); gUpdateCross(); gTickHud(); }, 150);
  else { gUpdateCross(); gTickHud(); }
}

export async function gPickCenter() {
  if (!routeViaMode) {
    if (uiState.gSnapRtIdx !== null && rPts[uiState.gSnapRtIdx]) {
      routePtDelAsk(uiState.gSnapRtIdx);
      return;
    }
    if (uiState.gSnapAltIdx !== null) {
      routePickAlt(uiState.gSnapAltIdx);
      return;
    }
    if (uiState.gSnapRouteOpen && rSegs.length > 0) {
      uiState.gSnapRouteOpen = false;
      routeDraw(); routeInfo();
      return;
    }
  }
  const p = gCrossLatLng();
  if (uiState.gObjPick) {
    uiState.gObjPick = false;
    calAlignTo(p);
    gUpdateCross(); gTickHud();
    return;
  }
  if (pickCb) { const f = pickCb; pickCb = null; info.innerHTML = ''; f(p); gUpdateCross(); gTickHud(); return; }
  if (mode === 'measure') { measureAdd(p); gUpdateCross(); gTickHud(); }
  else if (mode === 'bearing') { await bearingTo(p); gUpdateCross(); gTickHud(); }
  else if (mode === 'elev') { await elevAt(p); gUpdateCross(); gTickHud(); }
  else if (mode === 'radius') { radiusClick(p); gUpdateCross(); gTickHud(); }
  else if (mode === 'routeplan' && typeof gAddRoutePlanPoint === 'function') {
    const mk = map && typeof gQueryMarkerAtPoint === 'function' ? gQueryMarkerAtPoint(map.latLngToContainerPoint(p)) : null;
    gAddRoutePlanPoint(mk ? { lat: mk.lat, lng: mk.lng !== undefined ? mk.lng : mk.lon, eleM: mk.eleM, label: mk.name || '', markerId: mk.id } : { lat: p.lat, lng: p.lng });
  }
  else if (mode === 'route') {
    let targetPt = p;
    if (MK.length > 0) {
      const freeMks = MK.filter(m => !rPts.some(rp => dist(rp, m) < 15));
      if (freeMks.length > 0) {
        const cp = map.latLngToContainerPoint(p);
        const mkPts = freeMks.map(m => map.latLngToContainerPoint(L.latLng(m.lat, m.lng)));
        const hitMk = HikeMath.findNearestPointIdx(cp, mkPts, 24);
        if (hitMk >= 0) targetPt = L.latLng(freeMks[hitMk].lat, freeMks[hitMk].lng);
      }
    }
    if (routeViaMode) await routeInsertVia(targetPt);
    else await routeAdd(targetPt);
    gUpdateCross(); gTickHud();
  }
}

function resolveHudStatus(nowMs) {
  const transientToast = nowMs < uiState.gSosHintUntil || nowMs < uiState.gRotHintUntil;
  if (!transientToast && gOverlayBlocksStatus()) return { visible: false };
  if (nowMs < uiState.gSosHintUntil) return { visible: true, recClass: true, tagText: 'SOS ZAŠTITA', bodyText: 'Drži SOS 1 sekundu za aktivaciju' };
  if (nowMs < uiState.gRotHintUntil) return { visible: true, recClass: false, tagText: 'KOMPAS', bodyText: mapRot ? 'Po smjeru · karta se rotira' : 'Po sjeveru · sjever fiksno gore' };
  if (nowMs < uiState.gNavExitUntil && navT) return { visible: true, recClass: true, tagText: 'IZLAZ?', bodyText: 'Pritisni NAZAD opet za prekid' };
  if (nowMs < uiState.gTrkClearUntil && trk.getLayers().length) return { visible: true, recClass: true, tagText: 'UKLONI?', bodyText: 'Pritisni NAZAD opet za uklanjanje rute' };
  if (uiState.gSnapRtIdx !== null && rPts[uiState.gSnapRtIdx]) {
    const lbl = String.fromCharCode(65 + (uiState.gSnapRtIdx % 26));
    return { visible: true, recClass: true, tagText: 'TAČKA ' + lbl, bodyText: uiState.gTouchMode ? 'Dodirni ovdje · obriši tačku' : fmtLL(rPts[uiState.gSnapRtIdx]) + ' · OK obriši tačku' };
  }
  if (uiState.gSnapAltIdx !== null && rSegs.length === 1 && rSegs[0].alts && rSegs[0].alts[uiState.gSnapAltIdx]) {
    const al = rSegs[0].alts[uiState.gSnapAltIdx];
    const pf = rSegs[0].prof || rtProfVal;
    return { visible: true, recClass: false, tagText: (pf === 'car' ? 'PUT ' : 'STAZA ') + (uiState.gSnapAltIdx + 1), bodyText: fmtD(al.d) + (al.up ? ' · +' + Math.round(al.up) + 'm' : '') + ' · OK izaberi' };
  }
  if (uiState.gSnapRouteOpen && rSegs.length > 0) {
    const totD = rSegs.reduce((a, s) => a + s.d, 0);
    return { visible: true, recClass: false, tagText: 'RUTA', bodyText: fmtD(totD) + ' · OK opcije (Prati / GPX)' };
  }
  if (uiState.gNavRulerMode && !gAimActive()) return { visible: true, recClass: false, tagText: 'LENIJAR', bodyText: 'Pomjeri krstić · Dodirni lenijar za alate' };
  if (gAimActive()) {
    const c = gCrossLatLng();
    const nextLbl = String.fromCharCode(65 + (rPts.length % 26));
    const nextRt = routeViaMode ? 'MEĐUTAČKA' : 'RUTA → ' + nextLbl;
    const tagText = uiState.gObjPick ? 'OBJEKAT' : pickCb ? (uiState.gMarkMode ? 'MARKER' : 'TAČKA') : ({ measure: 'MJERI', bearing: (bStart ? 'AZIMUT → B' : (me ? 'GPS → B' : 'AZIMUT → A')), elev: 'VISINA', radius: rCenter ? 'RADIUS → RUB' : 'RADIUS → CENTAR', route: nextRt, routeplan: 'PLAN RUTE' }[mode] || 'KRSTIĆ');
    let bodyText;
    if (mode === 'route' && routeViaMode) {
      bodyText = uiState.gTouchMode ? 'Dodirni kartu ili ＋ (prije cilja)' : 'Pomjeri krstić + OK (prije cilja) · NAZAD';
    } else if (mode === 'route' && rSegs.length > 0) {
      const hasAlts = rSegs.length === 1 && rSegs[0].alts && rSegs[0].alts.length > 1;
      bodyText = uiState.gTouchMode ? 'Dodirni kartu ili ＋ za ' + nextLbl + ' · staza Opcije' : (hasAlts ? 'Krstić na stazu · OK tačka ' + nextLbl : 'OK tačka ' + nextLbl + ' · Krstić na rutu');
    } else if (mode === 'bearing' && bStart) {
      bodyText = uiState.gTouchMode ? 'Dodirni cilj B ili krstić + ✓' : 'Pomjeri krstić na cilj B + OK';
    } else {
      const addHint = (mode === 'measure' || mode === 'route' || mode === 'radius' || uiState.gMarkMode) ? ' · Dodirni kartu ili ＋' : ' · Dodirni kartu ili ✓';
      bodyText = (me ? fmtD(dist(me, c)) + ' · ' + brg(bearing(me, c)) : c.lat.toFixed(4) + ', ' + c.lng.toFixed(4)) + (uiState.gTouchMode ? addHint : ' · OK / NAZAD');
    }
    return { visible: true, recClass: false, tagText, bodyText };
  }
  if (!locLock && !gAimActive() && uiState.gSnapMk) return { visible: true, recClass: false, tagText: 'MARKER', bodyText: uiState.gSnapMk.name + (uiState.gTouchMode ? ' · Dodirni ovdje' : ' · OK otvori / obriši') };
  if (!locLock && !gAimActive() && uiState.gSnapTrk) return { visible: true, recClass: false, tagText: 'STAZA', bodyText: uiState.gSnapTrk.name + (uiState.gTouchMode ? ' · Dodirni ovdje' : ' · OK prati / obriši') };
  if (!locLock && !uiState.gTouchMode) {
    if (rec) return { visible: true, recClass: true, tagText: rec.paused ? 'PAUZA' : 'SNIMA', bodyText: fmtD(stats(rec.pts).d) + ' · ' + fmtT(recElapsed()) + ' · MENU opcije' };
    const c = gCrossLatLng();
    return { visible: true, recClass: false, tagText: 'KRSTIĆ', bodyText: (me ? fmtD(dist(me, c)) + ' · ' + brg(bearing(me, c)) : c.lat.toFixed(4) + ', ' + c.lng.toFixed(4)) + ' · Drži OK lokacija' };
  }
  if (rec) return { visible: true, recClass: true, tagText: rec.paused ? 'PAUZA' : 'SNIMA', bodyText: fmtD(stats(rec.pts).d) + ' · ' + fmtT(recElapsed()) + ' · MENU opcije' };
  if (navT) {
    if (HikeMath.shouldHideCarNavStatusStrip({ navActive: true, navProfile: navT.rt ? (navT.prof || 'trail') : 'marker', hasTransientToast: false, hasActiveTool: false, isRecording: false, hasSnap: false })) {
      return { visible: false };
    }
    const navMainTxt = $('navD').textContent || '—';
    const navSubNm = navT.name && navT.name.trim().toLowerCase() !== 'cilj' ? navT.name.trim() : '';
    return { visible: true, recClass: false, tagText: navT.rt ? 'RUTA' : 'MARKER', bodyText: navMainTxt + (navSubNm ? ' · ' + navSubNm : '') + (uiState.gTouchMode ? '' : ' · NAZAD izlaz') };
  }
  if (typeof gRadProt !== 'undefined' && gRadProt && !info.querySelector('.radPanel')) {
    return { visible: true, recClass: false, tagText: 'RADIJUS', bodyText: fmtD(gRadProt.radiusM) + ' · Dodirni za podešavanje' };
  }
  if (!oriOn && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) {
    return { visible: true, recClass: false, tagText: 'KOMPAS', bodyText: uiState.gTouchMode ? 'Dodirni ovdje za uključivanje kompasa' : 'Pritisni OK za uključivanje kompasa' };
  }
  return { visible: false };
}

export function gTickHud(moveOnly = false) {
  const now = new Date();
  const nowMs = now.getTime();
  const clk = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const bars = me ? (meAcc <= 8 ? 4 : meAcc <= 18 ? 3 : meAcc <= 40 ? 2 : 1) : 0;
  syncHudTopBar(
    clk,
    '▲ ' + (meAlt != null ? Math.round(meAlt) + ' m' : '— m'),
    gotOri || gpsMode ? brg(hdg) : '—°',
    bars,
    me ? 'GPS ±' + Math.round(meAcc) + 'm' : 'GPS —'
  );
  if (!moveOnly) {
    if (navT && navT.rt && navT.offSince && !navT.rerouting) navUpdate();
    const overlayOpen = $('gMenu').classList.contains('on') || $('sheet').style.display === 'block' || $('sb').classList.contains('g-open') || calOn;
    if (!gOledOn && HikeMath.shouldAutoOled({
      enabled: gAutoOled, isVisible: document.visibilityState === 'visible', oledOn: gOledOn, overlayOpen,
      isRecording: !!rec, isRecPaused: !!(rec && rec.paused), isRouteNav: !!(navT && navT.rt),
      profile: navT ? navT.prof : 'trail', isOffTrail: !!(navT && navT.lastSnap && navT.lastSnap.d > 45),
      turnUrgency: navT && navT.lastTurn ? navT.lastTurn.urgency : 'far', idleMs: nowMs - gLastActAt, timeoutMs: 45000
    })) {
      gOledToggle(true, false);
    }
    if (gOledOn) syncOledOverlay(clk);
  }
  const st = $('gStatus'), tag = $('gStatTag'), txt = $('gStatTxt');
  const spec = resolveHudStatus(nowMs);
  syncHudStatusStrip(st, tag, txt, {
    ...spec,
    hasOled: !!(uiState.gTouchMode && rec && !navT)
  });
  if (!moveOnly) gUpdateCross();
}
