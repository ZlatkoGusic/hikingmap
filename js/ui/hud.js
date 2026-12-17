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
    gTickHud();
    return;
  }
  if (_hudRaf) return;
  _hudRaf = requestAnimationFrame(() => {
    _hudRaf = 0;
    if (!locLock || gAimActive()) gTickHud();
  });
}

function flushHudTick() {
  if (_hudRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(_hudRaf);
    _hudRaf = 0;
  }
  if (!locLock || gAimActive()) gTickHud();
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
  $('gMenu').classList.remove('on'); $('gMenu').classList.remove('cross-menu'); uiState.gStack = []; uiState.gLastMenuKey = ''; gClearMenuPin(); gUpdateCross(); gTickHud();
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

export function gTickHud() {
  const now = new Date();
  const clk = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  if ($('gClk')) $('gClk').textContent = clk;
  $('gAlt').textContent = '▲ ' + (meAlt != null ? Math.round(meAlt) + ' m' : '— m');
  $('gHdgTop').textContent = gotOri || gpsMode ? brg(hdg) : '—°';
  const bars = me ? (meAcc <= 8 ? 4 : meAcc <= 18 ? 3 : meAcc <= 40 ? 2 : 1) : 0;
  $('gSig').querySelectorAll('i').forEach((el, i) => el.classList.toggle('on', i < bars));
  $('gGpsTxt').textContent = me ? 'GPS ±' + Math.round(meAcc) + 'm' : 'GPS —';
  if (navT && navT.rt && navT.offSince && !navT.rerouting) navUpdate();
  const overlayOpen = $('gMenu').classList.contains('on') || $('sheet').style.display === 'block' || $('sb').classList.contains('g-open') || calOn;
  if (!gOledOn && HikeMath.shouldAutoOled({
    enabled: gAutoOled,
    isVisible: document.visibilityState === 'visible',
    oledOn: gOledOn,
    overlayOpen,
    isRecording: !!rec,
    isRecPaused: !!(rec && rec.paused),
    isRouteNav: !!(navT && navT.rt),
    profile: navT ? navT.prof : 'trail',
    isOffTrail: !!(navT && navT.lastSnap && navT.lastSnap.d > 45),
    turnUrgency: navT && navT.lastTurn ? navT.lastTurn.urgency : 'far',
    idleMs: Date.now() - gLastActAt,
    timeoutMs: 45000
  })) {
    gOledToggle(true, false);
  }
  if (gOledOn) {
    if ($('gOledClk')) $('gOledClk').textContent = clk;
    const oIco = $('gOledIco');
    if (navT && navT.rt) {
      const off = navT.lastSnap && navT.lastSnap.d > 45;
      const nt = navT.lastTurn;
      const remTxt = navT.lastSnap ? fmtD(navT.lastSnap.remD) : fmtD(navT.rt.totalD);
      if (oIco) {
        oIco.innerHTML = nt ? turnSvg(nt.type, nt.exitNo, nt.exitAngleDeg) : turnSvg('finish', 0);
        oIco.classList.add('show');
      }
      if ($('gOledTag')) $('gOledTag').textContent = off ? '⚠ VAN STAZE · ' + Math.round(navT.lastSnap.d) + ' m' : '🧭 NAVIGACIJA AKTIVNA';
      if ($('gOledStat')) $('gOledStat').textContent = nt && nt.idx >= 0
        ? nt.label + ' · ' + HikeMath.fmtTurnDist(nt.distM) + ' · Cilj ' + remTxt
        : 'Do cilja ' + remTxt;
    } else if (navT && navT.ll) {
      if (oIco) { oIco.innerHTML = turnSvg('finish', 0); oIco.classList.add('show'); }
      if ($('gOledTag')) $('gOledTag').textContent = '🎯 NAVIGACIJA DO TAČKE';
      if ($('gOledStat')) $('gOledStat').textContent = (me ? fmtD(dist(me, navT.ll)) + ' · ' : '') + (navT.name || 'Cilj');
    } else {
      if (oIco) { oIco.innerHTML = ''; oIco.classList.remove('show'); }
      if ($('gOledTag')) $('gOledTag').textContent = rec ? (rec.paused ? '⏸ SNIMANJE PAUZIRANO' : '● SNIMANJE AKTIVNO') : 'OLED ŠTEDNJA';
      if ($('gOledStat')) $('gOledStat').textContent = rec ? fmtD(stats(rec.pts).d) + ' · ' + fmtT(recElapsed()) : (meAlt != null ? 'Visina ' + Math.round(meAlt) + ' m' : '—');
    }
  }
  const st = $('gStatus'), tag = $('gStatTag'), txt = $('gStatTxt');
  if (st) st.classList.toggle('has-oled', !!(uiState.gTouchMode && rec && !navT));
  const transientToast = Date.now() < uiState.gSosHintUntil || Date.now() < uiState.gRotHintUntil;
  if (!transientToast && gOverlayBlocksStatus()) {
    st.style.display = 'none';
    gUpdateCross();
    return;
  }
  st.style.display = 'flex';
  if (Date.now() < uiState.gSosHintUntil) {
    st.classList.add('rec'); tag.textContent = 'SOS ZAŠTITA';
    txt.textContent = 'Drži SOS 1 sekundu za aktivaciju';
  } else if (Date.now() < uiState.gRotHintUntil) {
    st.classList.remove('rec'); tag.textContent = 'KOMPAS';
    txt.textContent = mapRot ? 'Po smjeru · karta se rotira' : 'Po sjeveru · sjever fiksno gore';
  } else if (Date.now() < uiState.gNavExitUntil && navT) {
    st.classList.add('rec'); tag.textContent = 'IZLAZ?';
    txt.textContent = 'Pritisni NAZAD opet za prekid';
  } else if (Date.now() < uiState.gTrkClearUntil && trk.getLayers().length) {
    st.classList.add('rec'); tag.textContent = 'UKLONI?';
    txt.textContent = 'Pritisni NAZAD opet za uklanjanje rute';
  } else if (uiState.gSnapRtIdx !== null && rPts[uiState.gSnapRtIdx]) {
    const lbl = String.fromCharCode(65 + (uiState.gSnapRtIdx % 26));
    st.classList.add('rec'); tag.textContent = 'TAČKA ' + lbl;
    txt.textContent = uiState.gTouchMode ? 'Dodirni ovdje · obriši tačku' : fmtLL(rPts[uiState.gSnapRtIdx]) + ' · OK obriši tačku';
  } else if (uiState.gSnapAltIdx !== null && rSegs.length === 1 && rSegs[0].alts && rSegs[0].alts[uiState.gSnapAltIdx]) {
    const al = rSegs[0].alts[uiState.gSnapAltIdx];
    const pf = rSegs[0].prof || rtProfVal;
    st.classList.remove('rec'); tag.textContent = (pf === 'car' ? 'PUT ' : 'STAZA ') + (uiState.gSnapAltIdx + 1);
    txt.textContent = fmtD(al.d) + (al.up ? ' · +' + Math.round(al.up) + 'm' : '') + ' · OK izaberi';
  } else if (uiState.gSnapRouteOpen && rSegs.length > 0) {
    const totD = rSegs.reduce((a, s) => a + s.d, 0);
    st.classList.remove('rec'); tag.textContent = 'RUTA';
    txt.textContent = fmtD(totD) + ' · OK opcije (Prati / GPX)';
  } else if (uiState.gNavRulerMode && !gAimActive()) {
    st.classList.remove('rec'); tag.textContent = 'LENIJAR';
    txt.textContent = 'Pomjeri krstić · Dodirni lenijar za alate';
  } else if (gAimActive()) {
    const c = gCrossLatLng();
    const nextLbl = String.fromCharCode(65 + (rPts.length % 26));
    const nextRt = routeViaMode ? 'MEĐUTAČKA' : 'RUTA → ' + nextLbl;
    const tName = uiState.gObjPick ? 'OBJEKAT' : pickCb ? (uiState.gMarkMode ? 'MARKER' : 'TAČKA') : ({ measure: 'MJERI', bearing: (bStart ? 'AZIMUT → B' : (me ? 'GPS → B' : 'AZIMUT → A')), elev: 'VISINA', radius: rCenter ? 'RADIUS → RUB' : 'RADIUS → CENTAR', route: nextRt, routeplan: 'PLAN RUTE' }[mode] || 'KRSTIĆ');
    st.classList.remove('rec'); tag.textContent = tName;
    if (mode === 'route' && routeViaMode) {
      txt.textContent = uiState.gTouchMode
        ? 'Dodirni kartu ili ＋ (prije cilja)'
        : 'Pomjeri krstić + OK (prije cilja) · NAZAD';
    } else if (mode === 'route' && rSegs.length > 0) {
      const hasAlts = rSegs.length === 1 && rSegs[0].alts && rSegs[0].alts.length > 1;
      txt.textContent = uiState.gTouchMode
        ? (hasAlts ? 'Dodirni kartu ili ＋ za ' + nextLbl + ' · staza Opcije' : 'Dodirni kartu ili ＋ za ' + nextLbl + ' · staza Opcije')
        : (hasAlts ? 'Krstić na stazu · OK tačka ' + nextLbl : 'OK tačka ' + nextLbl + ' · Krstić na rutu');
    } else if (mode === 'bearing' && bStart) {
      txt.textContent = uiState.gTouchMode ? 'Dodirni cilj B ili krstić + ✓' : 'Pomjeri krstić na cilj B + OK';
    } else {
      const addHint = (mode === 'measure' || mode === 'route' || mode === 'radius' || uiState.gMarkMode) ? ' · Dodirni kartu ili ＋' : ' · Dodirni kartu ili ✓';
      txt.textContent = (me ? fmtD(dist(me, c)) + ' · ' + brg(bearing(me, c)) : c.lat.toFixed(4) + ', ' + c.lng.toFixed(4)) + (uiState.gTouchMode ? addHint : ' · OK / NAZAD');
    }
  } else if (!locLock && !gAimActive() && uiState.gSnapMk) {
    st.classList.remove('rec'); tag.textContent = 'MARKER';
    txt.textContent = uiState.gSnapMk.name + (uiState.gTouchMode ? ' · Dodirni ovdje' : ' · OK otvori / obriši');
  } else if (!locLock && !gAimActive() && uiState.gSnapTrk) {
    st.classList.remove('rec'); tag.textContent = 'STAZA';
    txt.textContent = uiState.gSnapTrk.name + (uiState.gTouchMode ? ' · Dodirni ovdje' : ' · OK prati / obriši');
  } else if (!locLock && !uiState.gTouchMode) {
    if (rec) {
      st.classList.add('rec'); tag.textContent = rec.paused ? 'PAUZA' : 'SNIMA';
      txt.textContent = fmtD(stats(rec.pts).d) + ' · ' + fmtT(recElapsed()) + ' · MENU opcije';
    } else {
      const c = gCrossLatLng();
      st.classList.remove('rec'); tag.textContent = 'KRSTIĆ';
      txt.textContent = (me ? fmtD(dist(me, c)) + ' · ' + brg(bearing(me, c)) : c.lat.toFixed(4) + ', ' + c.lng.toFixed(4)) + ' · Drži OK lokacija';
    }
  } else if (rec) {
    st.classList.add('rec'); tag.textContent = rec.paused ? 'PAUZA' : 'SNIMA';
    txt.textContent = fmtD(stats(rec.pts).d) + ' · ' + fmtT(recElapsed()) + ' · MENU opcije';
  } else if (navT) {
    if (HikeMath.shouldHideCarNavStatusStrip({
      navActive: true,
      navProfile: navT.rt ? (navT.prof || 'trail') : 'marker',
      hasTransientToast: false,
      hasActiveTool: false,
      isRecording: false,
      hasSnap: false
    })) {
      st.style.display = 'none';
    } else {
      st.classList.remove('rec'); tag.textContent = navT.rt ? 'RUTA' : 'MARKER';
      const navMainTxt = $('navD').textContent || '—';
      const navSubNm = navT.name && navT.name.trim().toLowerCase() !== 'cilj' ? navT.name.trim() : '';
      txt.textContent = navMainTxt + (navSubNm ? ' · ' + navSubNm : '') + (uiState.gTouchMode ? '' : ' · NAZAD izlaz');
    }
  } else if (typeof gRadProt !== 'undefined' && gRadProt && !info.querySelector('.radPanel')) {
    st.style.display = 'flex'; st.classList.remove('rec'); tag.textContent = 'RADIJUS';
    txt.textContent = fmtD(gRadProt.radiusM) + ' · Dodirni za podešavanje';
  } else if (!oriOn && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) {
    st.style.display = 'flex'; st.classList.remove('rec'); tag.textContent = 'KOMPAS';
    txt.textContent = uiState.gTouchMode ? 'Dodirni ovdje za uključivanje kompasa' : 'Pritisni OK za uključivanje kompasa';
  } else {
    st.style.display = 'none';
  }
  gUpdateCross();
}
