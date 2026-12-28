// ViaPeak — HUD Ticker, Keyboard Panning, Crosshair Pick & Menu Close (Level 2)
import {
  uiState,
  gAimActive,
  gCrossLatLng,
  gOverlayBlocksStatus,
  gClearMenuPin
} from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gCheckSnap } from './snap.js';
import { t, onLangChange } from '../core/i18n.js';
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
  onLangChange(() => { gTickHud(false); });
}

export function gMenuClose(keepReturn = false) {
  uiState.gReturnMenu = keepReturn && uiState.gStack.length ? { stack: uiState.gStack.map(x => ({ ...x })), idx: uiState.gIdx } : null;
  $('gMenu').classList.remove('on'); $('gMenu').classList.remove('cross-menu'); uiState.gStack = []; uiState.gLastMenuKey = ''; gClearMenuPin();
  if (uiState.gAccountOpen) { uiState.gAccountOpen = false; const as = $('vpAccountSheet'); if (as) as.hidden = true; }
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
  if (nowMs < uiState.gSosHintUntil) return { visible: true, recClass: true, tagText: t('hud.sosTag'), bodyText: t('hud.sosBody') };
  if (nowMs < uiState.gRotHintUntil) return { visible: true, recClass: false, tagKey: 'compass', tagText: t('hud.compassTag'), bodyText: mapRot ? t('hud.rotHeading') : t('hud.rotNorth') };
  if (nowMs < uiState.gNavExitUntil && navT) return { visible: true, recClass: true, tagText: t('hud.exitTag'), bodyText: t('hud.exitBody') };
  if (nowMs < uiState.gTrkClearUntil && trk.getLayers().length) return { visible: true, recClass: true, tagText: t('hud.clearTag'), bodyText: t('hud.clearBody') };
  if (uiState.gSnapRtIdx !== null && rPts[uiState.gSnapRtIdx]) {
    const lbl = String.fromCharCode(65 + (uiState.gSnapRtIdx % 26));
    return { visible: true, recClass: true, tagText: t('hud.pointTag', { lbl }), bodyText: uiState.gTouchMode ? t('hud.pointTouchDel') : t('hud.pointGloveDel', { ll: fmtLL(rPts[uiState.gSnapRtIdx]) }) };
  }
  if (uiState.gSnapAltIdx !== null && rSegs.length === 1 && rSegs[0].alts && rSegs[0].alts[uiState.gSnapAltIdx]) {
    const al = rSegs[0].alts[uiState.gSnapAltIdx];
    const pf = rSegs[0].prof || rtProfVal;
    const altTag = pf === 'car' ? t('hud.roadAlt', { n: uiState.gSnapAltIdx + 1 }) : t('hud.trailAlt', { n: uiState.gSnapAltIdx + 1 });
    return { visible: true, recClass: false, tagText: altTag, bodyText: fmtD(al.d) + (al.up ? ' · +' + Math.round(al.up) + 'm' : '') + ' · ' + t('hud.altPick') };
  }
  if (uiState.gSnapRouteOpen && rSegs.length > 0) {
    const totD = rSegs.reduce((a, s) => a + s.d, 0);
    return { visible: true, recClass: false, tagText: t('hud.routeTag'), bodyText: t('hud.routeOpts', { dist: fmtD(totD) }) };
  }
  if (uiState.gNavRulerMode && !gAimActive()) return { visible: true, recClass: false, tagText: t('hud.rulerTag'), bodyText: t('hud.rulerBody') };
  if (gAimActive()) {
    const c = gCrossLatLng();
    const nextLbl = String.fromCharCode(65 + (rPts.length % 26));
    const nextRt = routeViaMode ? t('hud.viaTag') : t('hud.routeToLbl', { lbl: nextLbl });
    const tagText = uiState.gObjPick ? t('hud.aimObject') : pickCb ? (uiState.gMarkMode ? t('hud.aimMarker') : t('hud.aimPoint')) : ({
      measure: t('hud.aimMeasure'), bearing: bStart ? t('hud.aimAzB') : (me ? t('hud.aimGpsB') : t('hud.aimAzA')),
      elev: t('hud.aimElev'), radius: rCenter ? t('hud.aimRadEdge') : t('hud.aimRadCenter'), route: nextRt, routeplan: t('hud.aimRoutePlan')
    }[mode] || t('hud.aimCross'));
    let bodyText;
    if (mode === 'route' && routeViaMode) {
      bodyText = uiState.gTouchMode ? t('hud.viaTouch') : t('hud.viaGlove');
    } else if (mode === 'route' && rSegs.length > 0) {
      const hasAlts = rSegs.length === 1 && rSegs[0].alts && rSegs[0].alts.length > 1;
      bodyText = uiState.gTouchMode ? t('hud.rtTouchNext', { lbl: nextLbl }) : (hasAlts ? t('hud.rtGloveAlts', { lbl: nextLbl }) : t('hud.rtGloveNext', { lbl: nextLbl }));
    } else if (mode === 'bearing' && bStart) {
      bodyText = uiState.gTouchMode ? t('hud.azTouchB') : t('hud.azGloveB');
    } else {
      const addHint = (mode === 'measure' || mode === 'route' || mode === 'radius' || uiState.gMarkMode) ? t('hud.aimTouchAdd') : t('hud.aimTouchOk');
      bodyText = (me ? fmtD(dist(me, c)) + ' · ' + brg(bearing(me, c)) : c.lat.toFixed(4) + ', ' + c.lng.toFixed(4)) + (uiState.gTouchMode ? addHint : t('hud.aimGloveAct'));
    }
    return { visible: true, recClass: false, tagText, bodyText };
  }
  if (!locLock && !gAimActive() && uiState.gSnapMk) return { visible: true, recClass: false, tagText: t('hud.aimMarker'), bodyText: uiState.gSnapMk.name + (uiState.gTouchMode ? t('hud.snapTouch') : t('hud.snapMkGlove')) };
  if (!locLock && !gAimActive() && uiState.gSnapTrk) return { visible: true, recClass: false, tagText: t('hud.snapTrkTag'), bodyText: uiState.gSnapTrk.name + (uiState.gTouchMode ? t('hud.snapTouch') : t('hud.snapTrkGlove')) };
  if (!locLock && !uiState.gTouchMode) {
    if (rec) return { visible: true, recClass: true, tagText: rec.paused ? t('hud.recPauseTag') : t('hud.recActiveTag'), bodyText: fmtD(stats(rec.pts).d) + ' · ' + fmtT(recElapsed()) + t('hud.recMenuHint') };
    const c = gCrossLatLng();
    return { visible: true, recClass: false, tagText: t('hud.aimCross'), bodyText: (me ? fmtD(dist(me, c)) + ' · ' + brg(bearing(me, c)) : c.lat.toFixed(4) + ', ' + c.lng.toFixed(4)) + t('hud.crossHoldLoc') };
  }
  if (rec) return { visible: true, recClass: true, tagText: rec.paused ? t('hud.recPauseTag') : t('hud.recActiveTag'), bodyText: fmtD(stats(rec.pts).d) + ' · ' + fmtT(recElapsed()) + t('hud.recMenuHint') };
  if (navT) {
    if (HikeMath.shouldHideCarNavStatusStrip({ navActive: true, navProfile: navT.rt ? (navT.prof || 'trail') : 'marker', hasTransientToast: false, hasActiveTool: false, isRecording: false, hasSnap: false })) {
      return { visible: false };
    }
    const navMainTxt = $('navD').textContent || '—';
    const navSubNm = navT.name && navT.name.trim().toLowerCase() !== 'cilj' ? navT.name.trim() : '';
    return { visible: true, recClass: false, tagText: navT.rt ? t('hud.routeTag') : t('hud.aimMarker'), bodyText: navMainTxt + (navSubNm ? ' · ' + navSubNm : '') + (uiState.gTouchMode ? '' : t('hud.navBackExit')) };
  }
  if (typeof gRadProt !== 'undefined' && gRadProt && !info.querySelector('.radPanel')) {
    return { visible: true, recClass: false, tagKey: 'radius', tagText: t('hud.radTag'), bodyText: t('hud.radTapEdit', { dist: fmtD(gRadProt.radiusM) }) };
  }
  if (!oriOn && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) {
    return { visible: true, recClass: false, tagKey: 'compass', tagText: t('hud.compassTag'), bodyText: uiState.gTouchMode ? t('hud.compassTouchOn') : t('hud.compassGloveOn') };
  }
  return { visible: false };
}

export function gTickHud(moveOnly = false) {
  const now = new Date();
  const nowMs = now.getTime();
  const clk = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const accOk = typeof meAcc === 'number' && Number.isFinite(meAcc) && meAcc > 0;
  const altOk = typeof meAlt === 'number' && Number.isFinite(meAlt);
  const bars = me && accOk ? (meAcc <= 8 ? 4 : meAcc <= 18 ? 3 : meAcc <= 40 ? 2 : 1) : 0;
  syncHudTopBar(
    clk,
    '▲ ' + (altOk ? Math.round(meAlt) + ' m' : '— m'),
    gotOri || gpsMode ? brg(hdg) : '—°',
    bars,
    me ? (accOk ? 'GPS ±' + Math.round(meAcc) + 'm' : 'GPS —') : 'GPS —'
  );
  if (!moveOnly) {
    if (navT && navT.rt && navT.offSince && !navT.rerouting) navUpdate();
    const overlayOpen = $('gMenu').classList.contains('on') || uiState.gAccountOpen || $('sheet').style.display === 'block' || $('sb').classList.contains('g-open') || calOn;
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
