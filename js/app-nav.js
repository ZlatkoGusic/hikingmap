// ViaPeak — Compass (WMM-2025), Route Planner, Scale, Markers, Turn-by-Turn Nav, Sunset & SOS
import {
  navState,
  CAL_HINT,
  DIAL_STEP,
  MCAT,
  wmmDecl,
  norm180,
  fmtSign,
  aimNote,
  calErr,
  catOf,
  mkSvg,
  mkIc,
  gIsCarNavActive,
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
  turnSvg,
  laneSvg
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
  snapToRoute,
  updateTrailReturnArrow
} from './nav/nav-core.js';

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

/* ---------- Kompas, strelica, ladica ---------- */
function applyMapRot(smooth = false) {
  clearTimeout(rotSnapT);
  if (map && typeof map.isManualRotating === 'function' && map.isManualRotating()) return;
  if (mapRot) {
    const d = (((-navState.hdg - mapRotDeg) % 360) + 540) % 360 - 180;
    mapRotDeg += d; mapAng = rad(mapRotDeg);
    map.setBearing(navState.hdg, smooth);
  } else {
    mapRotDeg = 0; mapAng = 0; navState.lastCrDeg = 0;
    map.setBearing(0, smooth);
    if (!locLock || navState.calOn) setRotOrig(0.5);
  }
}
function setMapRot(on) {
  mapRot = !!on; if (mapRot) compassListen();
  updRotLabel();
  if (mapRot && !navState.calOn) { setRotOrig(0.68); if (me) { locLock = true; centerOnMe(map.getZoom(), false); } }
  else if (navState.calOn) setRotOrig(0.5);
  applyMapRot(true);
}
function gReleaseCompassBearingLock() {
  clearTimeout(rotSnapT);
  if (map && typeof map.clearPendingBearing === 'function') map.clearPendingBearing();
  if (!mapRot) return;
  mapRot = false;
  mapRotDeg = 0; mapAng = 0; navState.lastCrDeg = 0;
  updRotLabel();
}
function gSyncSmartLocBtn() {
  const lb = $('tLocBtn');
  const b = (map && typeof map.getBearing === 'function') ? Number(map.getBearing()) || 0 : 0;
  const st = (typeof HikeMath !== 'undefined' && typeof HikeMath.resolveSmartNavButtonState === 'function')
    ? HikeMath.resolveSmartNavButtonState({
        locLock: !!locLock,
        follow: !!(typeof follow !== 'undefined' && follow),
        mapRot: !!mapRot,
        bearing: b
      })
    : {
        state: !locLock ? (Math.abs(b) > 2 ? 'free-rot' : 'free-north') : (mapRot ? 'follow-heading' : 'follow-north'),
        needleDeg: (((( -b + 180) % 360) + 360) % 360) - 180,
        isRotated: Math.abs(b) > 2,
        label: 'Moja lokacija'
      };
  const rotTransform = 'rotate(' + st.needleDeg.toFixed(1) + ' 12 12)';
  const needleFree = $('tLocNeedleFree');
  if (needleFree) needleFree.setAttribute('transform', rotTransform);
  const needleFollow = $('tLocNeedleFollow');
  if (needleFollow) needleFollow.setAttribute('transform', rotTransform);
  if (lb) {
    if (lb.dataset.state !== st.state) lb.dataset.state = st.state;
    lb.dataset.bearing = String(Math.round(b));
    lb.classList.toggle('rot', st.state === 'follow-heading');
    lb.classList.toggle('loc-on', st.state === 'follow-north');
    lb.classList.toggle('rotated', !!st.isRotated);
    if (lb.getAttribute('aria-label') !== st.label) {
      lb.setAttribute('aria-label', st.label);
      lb.setAttribute('title', st.label);
    }
  }
}
const gSyncNorthBtn = gSyncSmartLocBtn;
function gAlignNorth() {
  clearTimeout(rotSnapT);
  if (typeof gBeep === 'function') gBeep(true);
  const plan = (typeof HikeMath !== 'undefined' && typeof HikeMath.computeNorthAlignState === 'function')
    ? HikeMath.computeNorthAlignState({ locLock: !!locLock, follow: !!(typeof follow !== 'undefined' && follow), mapRot: !!mapRot }, { duration: 300 })
    : { easeToOpts: { bearing: 0, duration: 300 }, nextMapRot: false };
  if (map && typeof map.clearPendingBearing === 'function') map.clearPendingBearing();
  if (mapRot) {
    mapRot = plan.nextMapRot;
    mapRotDeg = 0; mapAng = 0; navState.lastCrDeg = 0;
    updRotLabel();
  }
  if (map && typeof map.alignNorth === 'function') {
    map.alignNorth(plan.easeToOpts.duration);
  } else if (map && map._ml && typeof map._ml.easeTo === 'function') {
    map._ml.easeTo(plan.easeToOpts);
  }
  gSyncNorthBtn();
  if (typeof gTickHud === 'function') gTickHud();
}

function updCalPill() {
  const pill = $('calPill'), txt = $('calPillT'); if (!pill) return;
  const st = (typeof HikeMath !== 'undefined' && HikeMath.computeCompassPillState)
    ? HikeMath.computeCompassPillState({
        mapRot,
        calOn: navState.calOn,
        calDone: navState.calDone,
        driftDeg: navState.driftDeg,
        sensAcc: navState.sensAcc,
        dismissedPermanently: navState.gCalPillHidePerm,
        dismissedSession: navState.gCalPillHideSess
      })
    : { visible: false, warn: false, text: '' };
  if (!st.visible) {
    pill.style.display = 'none';
    return;
  }
  pill.style.display = 'flex';
  pill.classList.toggle('warn', !!st.warn);
  if (txt) txt.textContent = st.text;
}

function gStartStandardCompassCal() {
  sheet();
  if (typeof gObjPick !== 'undefined') gObjPick = false;
  calToggle(true);
  const hint = $('calHint');
  if (hint) {
    hint.textContent = (typeof gTouchMode !== 'undefined' && gTouchMode)
      ? 'Napravi osmicu telefonom za senzor ili ručno poravnaj skalu (−1° / +1°) / dodirni objekat.'
      : 'Napravi osmicu telefonom ili pomjeri strelicama ◄► po 1°, OK sprema.';
  }
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

function gStartWalkCompassCal() {
  sheet();
  if (typeof gObjPick !== 'undefined') gObjPick = false;
  calToggle(true);
  setTimeout(() => calWalk(), 80);
}

function gStartSkyCompassCal() {
  sheet();
  if (typeof gObjPick !== 'undefined') gObjPick = false;
  calToggle(true);
  setTimeout(() => calSky(0), 80);
}

function gDismissCalPill(permanent = false) {
  if (permanent) {
    navState.gCalPillHidePerm = true;
    try { localStorage.setItem('hike_cal_pill_hide', '1'); } catch (e) {}
  } else {
    navState.gCalPillHideSess = true;
  }
  sheet();
  updCalPill();
  if (typeof gTickHud === 'function') gTickHud();
}

function gToggleCalPillReminder() {
  navState.gCalPillHidePerm = !navState.gCalPillHidePerm;
  if (!navState.gCalPillHidePerm) navState.gCalPillHideSess = false;
  try { localStorage.setItem('hike_cal_pill_hide', navState.gCalPillHidePerm ? '1' : '0'); } catch (e) {}
  updCalPill();
}

function gOpenCompassAlignPrompt() {
  const sky = typeof gSkyOpts === 'function' ? gSkyOpts() : { opts: [], isDay: true };
  const skySub = sky.opts && sky.opts.length
    ? (sky.isDay ? 'Dan · ' : 'Noć · ') + sky.opts.map(o => o.lbl).join(' / ')
    : 'Dostupno kada je vedro nebo';
  const intro = navState.driftDeg != null
    ? 'Senzor kompasa odstupa ' + fmtSign(navState.driftDeg) + '. Izaberi način poravnanja:'
    : 'Izaberi način poravnanja kompasa (radi i po oblačnom ili u gustoj šumi):';
  sheet(
    '<b>Poravnaj kompas</b>' +
    '<div class="kv"><small>' + esc(intro) + '</small></div>' +
    '<div class="calOptList">' +
      '<button type="button" class="calOptBtn" onclick="gStartStandardCompassCal()">' +
        '<strong>1. Standardna kalibracija / ručno poravnanje</strong>' +
        '<small>Kalibracija senzora (osmica), objekat na karti ili fino podešavanje ±1°</small>' +
      '</button>' +
      '<button type="button" class="calOptBtn gray" onclick="gStartWalkCompassCal()">' +
        '<strong>Poravnaj po hodanju (šuma / oblačno)</strong>' +
        '<small>Hodaj ravno 30–50 m uz GPS — ne treba vidljivo nebo</small>' +
      '</button>' +
      '<button type="button" class="calOptBtn gray" onclick="gStartSkyCompassCal()">' +
        '<strong>2. Po Suncu, Mjesecu ili Sjevernjači</strong>' +
        '<small>' + esc(skySub) + ' (dostupno i u Podešavanjima)</small>' +
      '</button>' +
    '</div>' +
    '<div class="calOptFoot">' +
      '<button type="button" class="gray" onclick="gDismissCalPill(true)">Ne prikazuj ponovo</button>' +
      '<button type="button" class="gray" onclick="gDismissCalPill(false)">Zatvori</button>' +
    '</div>'
  );
}

function updCalMeta() {
  const b = $('calBadge'), v = $('calVal'), sg = $('sight');
  const err = calErr();
  if (b && v) {
    let ok = false, txt = '';
    if (navState.calTarget != null && navState.calSunSt) {
      const nm = { sun: 'Sunce', shadow: 'Sjena', moon: 'Mjesec', polaris: 'Sjevernjača' }[navState.calSunSt.shadow] || 'Cilj';
      const e = Math.round(err);
      ok = !!navState.calSkyAligned;
      if (ok) {
        txt = '✓ Karta je poravnata (' + nm + ' ' + Math.round(navState.calTarget) + '° · korekcija ' + fmtSign(navState.hdgOff) + ')';
      } else if (navState.gotOri && !navState.gpsMode) {
        txt = nm + ' ' + Math.round(navState.calTarget) + '° · kompas ' + Math.round(navState.hdg) + '° (odstupanje ' + fmtSign(e) + ')';
      } else {
        txt = nm + ' ' + Math.round(navState.calTarget) + '° · usmjeri vrh telefona i klikni Poravnaj';
      }
    } else if (navState.calTarget != null) {
      const e = Math.round(err);
      ok = Math.abs(e) <= 2;
      txt = ok ? 'Karta je poravnata' : 'Cilj je ' + Math.abs(e) + '° ' + (e > 0 ? 'ulijevo' : 'udesno');
    } else if (navState.calSavedOff != null && navState.calDone) {
      const e = Math.round(err);
      ok = Math.abs(e) <= 2;
      txt = ok ? 'Karta je poravnata' : 'Pomjereno ' + Math.abs(e) + '° ' + (e > 0 ? 'udesno' : 'ulijevo');
    } else {
      ok = false;
      txt = navState.hdgOff ? 'Zakrenuto ' + Math.abs(navState.hdgOff) + '° ' + (navState.hdgOff > 0 ? 'udesno' : 'ulijevo') : 'Okreni kartu da se poklopi';
    }
    b.classList.toggle('ok', ok);
    v.textContent = txt;
    if (sg) sg.classList.toggle('ok', ok);
    const dw = $('calDialWrap'); if (dw) dw.classList.toggle('ok', ok);
  }
}
function updRotLabel() {
  const mb = $('gMenuBtn'), mt = $('gMenuRotT');
  if (mb && mt) {
    mb.classList.toggle('rot', mapRot);
    mt.textContent = mapRot ? 'SMJER' : 'SJEVER';
    mb.setAttribute('aria-label', 'MENU · ' + (mapRot ? 'Po smjeru' : 'Po sjeveru') + ' (drži za promjenu)');
  }
  gSyncSmartLocBtn();
  updCalPill(); updCalMeta();
}
function renderHdg() {
  const rDeg = Math.round(navState.hdg) % 360;
  if (rDeg !== navState.lastHdgTxt) {
    navState.lastHdgTxt = rDeg;
    const ht = $('gHdgTop');
    if (ht && (navState.gotOri || navState.gpsMode)) ht.textContent = brg(navState.hdg);
  }
  if (mapRot) applyMapRot(false);
  const el = meMarker && meMarker.getElement();
  if (el && el.firstChild && !(typeof gIsCarNavActive === 'function' && gIsCarNavActive())) {
    const b = map && typeof map.getBearing === 'function' ? map.getBearing() : 0;
    const arrowDeg = mapRot ? (navState.hdg - b) : (navState.rot - b);
    el.firstChild.style.transform = 'rotate(' + arrowDeg.toFixed(2) + 'deg)';
  }
  if (gRadProt) updateProtractorHeading();
  if (navState.navT) {
    if (navState.navT.returnPtrOn && typeof updateTrailReturnArrow === 'function') updateTrailReturnArrow();
    const now = Date.now();
    if (now - navState.lastNavHdg > 140) { navState.lastNavHdg = now; navUpdate(); }
  }
  if (navState.calOn) updCalMeta();
}
map.on('rotate', () => {
  gSyncSmartLocBtn();
  const el = meMarker && meMarker.getElement();
  if (el && el.firstChild && !(typeof gIsCarNavActive === 'function' && gIsCarNavActive())) {
    const b = map && typeof map.getBearing === 'function' ? map.getBearing() : 0;
    const arrowDeg = mapRot ? (navState.hdg - b) : (navState.rot - b);
    el.firstChild.style.transform = 'rotate(' + arrowDeg.toFixed(2) + 'deg)';
  }
});
map.on('rotateend', () => {
  gSyncSmartLocBtn();
});
map.on('moveend', () => {
  gSyncSmartLocBtn();
});
function hdgStep(ts) {
  const dt = navState.hdgTs ? Math.min(50, Math.max(4, ts - navState.hdgTs)) : 16;
  navState.hdgTs = ts;
  const err = norm180(navState.hdgTgt - navState.hdg), aErr = Math.abs(err);
  if (aErr < 0.06) {
    navState.rot += err; navState.hdg = ((navState.rot % 360) + 360) % 360;
    renderHdg(); navState.hdgRaf = 0; navState.hdgTs = 0; return;
  }
  const tau = aErr < 3 ? 260 : Math.max(70, 260 - (aErr - 3) * 10.5);
  const k = 1 - Math.exp(-dt / tau);
  navState.rot += err * k; navState.hdg = ((navState.rot % 360) + 360) % 360;
  renderHdg();
  navState.hdgRaf = requestAnimationFrame(hdgStep);
}
function applyHdg(snap = false) {
  navState.hdgAt = Date.now();
  navState.hdgTgt = HikeMath.applyCompassHeading({ rawHeadingDeg: navState.rawHdg, hdgOff: navState.hdgOff, declDeg: navState.declDeg, declOn: navState.declOn, gpsMode: navState.gpsMode });
  if (snap) {
    if (navState.hdgRaf) { cancelAnimationFrame(navState.hdgRaf); navState.hdgRaf = 0; navState.hdgTs = 0; }
    const d = norm180(navState.hdgTgt - navState.hdg);
    navState.rot += d; navState.hdg = ((navState.rot % 360) + 360) % 360;
    renderHdg(); return;
  }
  if (!navState.hdgRaf) { navState.hdgTs = 0; navState.hdgRaf = requestAnimationFrame(hdgStep); }
}
function checkGpsDrift(gpsH) {
  const diff = norm180(gpsH - navState.hdg);
  navState.gpsDiff = navState.gpsBadN || navState.driftDeg != null ? norm180(navState.gpsDiff + norm180(diff - navState.gpsDiff) * 0.35) : diff;
  if (Math.abs(navState.gpsDiff) >= 18) {
    if (++navState.gpsBadN >= 4) { navState.driftDeg = Math.round(navState.gpsDiff); updCalPill(); updCalMeta(); }
  } else {
    navState.gpsBadN = 0;
    if (navState.driftDeg != null && Math.abs(navState.gpsDiff) < 10) { navState.driftDeg = null; updCalPill(); updCalMeta(); }
  }
}
function setHdg(h, snap = false) {
  if (Date.now() < navState.dragHoldUntil) return;
  navState.rawHdg = ((h % 360) + 360) % 360;
  applyHdg(snap);
  if (typeof gHorizOnHeading === 'function') gHorizOnHeading(navState.hdg);
}
initNavAudio();
function initCalDial() {
  const trkEl = $('calInner'); if (!trkEl || trkEl.childElementCount) return;
  trkEl.style.width = (360 * DIAL_STEP) + 'px';
  const frag = document.createDocumentFragment();
  for (let d = -180; d <= 180; d++) {
    const x = (d + 180) * DIAL_STEP, tick = document.createElement('i');
    tick.style.left = x + 'px';
    if (d % 15 === 0) {
      tick.className = 'm15';
      const lb = document.createElement('b'); lb.style.left = x + 'px';
      lb.textContent = (d > 0 ? '+' : '') + d + '°'; frag.appendChild(lb);
    } else if (d % 5 === 0) tick.className = 'm5';
    frag.appendChild(tick);
  }
  trkEl.appendChild(frag);
}
function syncCalDial() {
  const w = $('calWheel'); if (!w) return;
  navState.dialSync = true; navState.lastDialDeg = Math.round(navState.hdgOff);
  w.scrollLeft = (navState.hdgOff + 180) * DIAL_STEP;
  requestAnimationFrame(() => { navState.dialSync = false; });
}
function setHdgOff(v, fromRef = false, fromDial = false, snapHdg = false) {
  navState.hdgOff = norm180(fromDial ? Math.round(v) : Math.round(v * 10) / 10);
  if (fromRef) { navState.calDone = true; navState.calSavedOff = navState.hdgOff; navState.driftDeg = null; navState.gpsDiff = 0; navState.gpsBadN = 0; }
  try { localStorage.setItem('hike_hdgOff', String(navState.hdgOff)); } catch (e) {}
  if (!fromDial) syncCalDial();
  updRotLabel(); applyHdg(fromDial || snapHdg);
}
function calReset() {
  navState.calDone = false; navState.calSavedOff = null; navState.calTarget = null; navState.calSkyAligned = false; navState.driftDeg = null; navState.gpsDiff = 0; navState.gpsBadN = 0; navState.walk = null;
  if (navState.calLine) { map.removeLayer(navState.calLine); navState.calLine = null; } if (navState.calPin) { map.removeLayer(navState.calPin); navState.calPin = null; } navState.calSunSt = null;
  syncCalSkyUi();
  setHdgOff(0, false, false, true);
  $('calHint').textContent = 'Vraćeno na početni kompas telefona.';
}
function cmean(a) { let sn = 0, cs = 0; a.forEach(x => { sn += Math.sin(rad(x)); cs += Math.cos(rad(x)); }); const n = a.length || 1; return { m: (deg(Math.atan2(sn, cs)) + 360) % 360, sd: deg(Math.sqrt(-2 * Math.log(Math.max(Math.hypot(sn, cs) / n, 1e-6)))) }; }
function rawAim() {   // sirovi smjer telefona = prosjek posljednje ~1 s (ili zadnje očitanje ako je telefon miran)
  const t = Date.now(), b = navState.rawBuf.filter(x => t - x[0] < 1000); if (b.length < 3) { navState.aimSd = null; return navState.rawHdg; } const r = cmean(b.map(x => x[1])); navState.aimSd = r.sd; return r.m; }
function updDecl() { const p = me || map.getCenter(), d = wmmDecl(p.lat, p.lng); if (Math.abs(d - navState.declDeg) > 0.02) { navState.declDeg = d; applyHdg(); } updDeclBtn(); }
function updDeclBtn() { const b = $('bDecl'); if (b) b.textContent = 'Dekl. ' + (navState.declDeg >= 0 ? '+' : '−') + Math.abs(navState.declDeg).toFixed(1).replace('.', ',') + '° ' + (navState.declOn ? '✓' : '✗'); }
function toggleDecl() { navState.declOn = !navState.declOn; try { localStorage.setItem('hike_decl', navState.declOn ? '1' : '0'); } catch (e) {}
  if (navState.calDone) { navState.hdgOff = norm180(Math.round((navState.hdgOff + (navState.declOn ? -navState.declDeg : navState.declDeg)) * 10) / 10); navState.calSavedOff = navState.hdgOff; try { localStorage.setItem('hike_hdgOff', String(navState.hdgOff)); } catch (e) {} syncCalDial(); updRotLabel(); }
  updDeclBtn(); applyHdg();
  $('calHint').textContent = (navState.declOn ? 'Deklinacija uključena (' + fmtSign(navState.declDeg) + ' ovdje).' : 'Deklinacija isključena (sirov smjer telefona).') + (navState.calDone ? ' Postojeće poravnanje je sačuvano.' : ''); }
map.on('moveend', () => { if (!me) updDecl(); }); updDeclBtn();
function calAlignTo(p) {
  if (!me) { $('calHint').textContent = 'Za poravnanje po objektu treba GPS pozicija – izađi na otvoreno.'; return; }
  if (!navState.gotOri || navState.gpsMode || Date.now() - navState.lastOri > 10000) { $('calHint').textContent = 'Kompas telefona još ne šalje podatke – uključi kompas ili pomjeri telefon u osmicu (∞).'; return; }
  const d = dist(me, p), tb = bearing(me, p), exp = deg(Math.atan((navState.meAcc || 10) / d));
  if (d < 150) { $('calHint').textContent = 'Objekat je preblizu (' + fmtD(d) + '). Izaberi nešto dalje od 500 m.'; return; }
  map.panTo(me, { animate: false }); navState.calTarget = tb;
  if (navState.calLine) map.removeLayer(navState.calLine);
  navState.calLine = L.polyline([me, p], { color: '#6b8f4e', weight: 2.5, dashArray: '5 5', opacity: .9 }).addTo(map);
  const aim = rawAim(); if (navState.aimSd != null && navState.aimSd > 12) { $('calHint').textContent = 'Telefon se pomjera (±' + Math.round(navState.aimSd) + '°) – umiri ruku na 1 sekundu pa dodirni ponovo.'; return; }
  const off = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: tb, rawHeadingDeg: aim, declDeg: navState.declDeg, declOn: navState.declOn });
  setHdgOff(off, true, false, true);
  $('calHint').textContent = '✓ Poravnano prema mjestu (' + fmtD(d) + ', ' + brg(tb) + '). Očekivana greška ≈ ±' + exp.toFixed(1) + '°' + aimNote() + '. Pritisni „Gotovo“.';
  const f = L.circleMarker(p, { radius: 13, color: '#6b8f4e', weight: 2.5, fill: false }).addTo(map);
  setTimeout(() => map.removeLayer(f), 1400);
}
function calWalk() {
  if (!me) { $('calHint').textContent = 'Za poravnanje po hodanju treba GPS pozicija – izađi na otvoreno.'; return; }
  navState.walk = { g: [], r: [], t0: Date.now() }; $('calHint').textContent = 'Hodaj ravno naprijed (brže od ~5 km/h), telefon vodoravno s vrhom prema naprijed… (0/8)'; }
function walkSample(c) {
  if (Date.now() - navState.walk.t0 > 60000) { navState.walk = null; $('calHint').textContent = 'Poravnanje po hodanju je isteklo. Pokušaj na ravnom dijelu puta.'; return; }
  if (c.heading == null || isNaN(c.heading) || c.speed == null || c.speed < 1.2 || (c.accuracy != null && c.accuracy > 25) || Date.now() - navState.lastOri > 5000) return;
  navState.walk.g.push(c.heading); navState.walk.r.push(rawAim()); if (navState.walk.g.length > 8) { navState.walk.g.shift(); navState.walk.r.shift(); }
  if (navState.walk.g.length < 8) { $('calHint').textContent = 'Hodaj ravno naprijed… (' + navState.walk.g.length + '/8)'; return; }
  const G = cmean(navState.walk.g), Rw = cmean(navState.walk.r);
  if (G.sd > 8 || Rw.sd > 8) { $('calHint').textContent = 'Hodaj ravnije i drži telefon mirno… (rasipanje ±' + Math.round(Math.max(G.sd, Rw.sd)) + '°)'; return; }
  navState.calTarget = null;
  const off = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: G.m, rawHeadingDeg: Rw.m, declDeg: navState.declDeg, declOn: navState.declOn });
  setHdgOff(off, true, false, true); navState.walk = null;
  $('calHint').textContent = '✓ Poravnano po hodanju (smjer ' + brg(G.m) + ', ±' + G.sd.toFixed(1) + '°). Pritisni „Gotovo“.'; }
const sunAzPos = (lat, lng, dt) => HikeMath.calcSunPosition(lat, lng, dt);
const moonAzPos = (lat, lng, dt) => HikeMath.calcMoonPosition(lat, lng, dt);
const polarisAzPos = (lat, lng, dt) => HikeMath.calcPolarisPosition(lat, lng, dt);
function drawSunRay(ref, az, kind) {
  if (navState.calLine) { map.removeLayer(navState.calLine); navState.calLine = null; }
  if (navState.calPin) { map.removeLayer(navState.calPin); navState.calPin = null; }
  const modeK = kind === true ? 'shadow' : kind === false ? 'sun' : kind;
  navState.calSunSt = { ref, az, shadow: modeK };
  const z = map.getZoom(), p0 = map.project(ref, z), ar = rad(az), dx = Math.sin(ar), dy = -Math.cos(ar);
  const pFar = map.unproject(p0.add([dx * 900, dy * 900]), z);
  const pBadge = map.unproject(p0.add([dx * 130, dy * 130]), z);
  const cfg = {
    sun: { col: '#ff9f1c', dash: null, cls: '', lbl: '☀ SUNCE ' + Math.round(az) + '°' },
    shadow: { col: '#cbd5e1', dash: '8 6', cls: ' sh', lbl: '◐ SJENA ' + Math.round(az) + '°' },
    moon: { col: '#00d4ff', dash: null, cls: ' mn', lbl: '☾ MJESEC ' + Math.round(az) + '°' },
    polaris: { col: '#4ade80', dash: null, cls: ' pl', lbl: '★ SJEVERNJAČA 0°' }
  }[modeK] || { col: '#ff9f1c', dash: null, cls: '', lbl: Math.round(az) + '°' };
  navState.calLine = L.layerGroup([
    L.polyline([ref, pFar], { color: '#101214', weight: 8.5, dashArray: cfg.dash, opacity: .9 }),
    L.polyline([ref, pFar], { color: cfg.col, weight: 4.5, dashArray: cfg.dash, opacity: 1 })
  ]).addTo(map);
  navState.calPin = L.marker(pBadge, { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: '<div class="sunPin' + cfg.cls + '">' + cfg.lbl + '</div>' }) }).addTo(map);
}
function syncCalSkyUi() {
  const act = $('calSkyAct'), btn = $('calAlignSkyBtn'), optsEl = $('calSkyOpts');
  if (act && btn) {
    if (navState.calOn && navState.calSunSt) {
      const labels = {
        sun: '☀ Poravnaj prema Suncu',
        shadow: '◐ Poravnaj po sjeni',
        moon: '☾ Poravnaj prema Mjesecu',
        polaris: '★ Poravnaj prema Sjevernjači'
      };
      btn.textContent = navState.calSkyAligned ? '✓ Poravnano — klikni opet za novo' : (labels[navState.calSunSt.shadow] || 'Poravnaj prema cilju');
      btn.classList.toggle('done', !!navState.calSkyAligned);
      act.style.display = 'flex';
    } else {
      act.style.display = 'none';
    }
  }
  if (optsEl) {
    if (navState.calOn && navState.calSunSt && navState.gSkyList.length > 1) {
      optsEl.style.display = 'flex';
      optsEl.innerHTML = navState.gSkyList.map((o, i) =>
        '<button type="button" class="' + (i === navState.gSkyIdx ? 'on' : '') + '" onclick="calSky(' + i + ')">' + esc(o.lbl) + '</button>'
      ).join('');
    } else {
      optsEl.style.display = 'none';
      optsEl.innerHTML = '';
    }
  }
}
async function calAlignSky() {
  if (!navState.calSunSt || navState.calTarget == null) return;
  if (!navState.oriOn) await compassListen();
  if (!navState.calOn || !navState.calSunSt || navState.calTarget == null) return;
  if (!navState.gotOri || navState.gpsMode || Date.now() - navState.lastOri > 10000) {
    $('calHint').textContent = 'Kompas telefona još ne šalje podatke — pomjeri telefon u osmicu (∞) ili uključi dozvolu senzora pa pokušaj opet.';
    return;
  }
  const ref = me || navState.calSunSt.ref || map.getCenter();
  const now = new Date();
  let az = navState.calTarget;
  if (navState.calSunSt.shadow === 'sun') az = sunAzPos(ref.lat, ref.lng, now).az;
  else if (navState.calSunSt.shadow === 'shadow') az = HikeMath.normAngle360(sunAzPos(ref.lat, ref.lng, now).az + 180);
  else if (navState.calSunSt.shadow === 'moon') az = moonAzPos(ref.lat, ref.lng, now).az;
  else if (navState.calSunSt.shadow === 'polaris') az = polarisAzPos(ref.lat, ref.lng, now).az;
  navState.calTarget = az;
  const aim = rawAim();
  if (navState.aimSd != null && navState.aimSd > 22) {
    $('calHint').textContent = 'Telefon se pomjera (±' + Math.round(navState.aimSd) + '°) — umiri vrh telefona prema cilju na 1 sekundu pa klikni Poravnaj opet.';
    return;
  }
  const off = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: az, rawHeadingDeg: aim, declDeg: navState.declDeg, declOn: navState.declOn });
  navState.calSkyAligned = true;
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, navState.calSunSt.shadow);
  setHdgOff(off, true, false, true);
  if (typeof calTick === 'function') calTick(true);
  const nm = { sun: 'Suncu', shadow: 'sjeni', moon: 'Mjesecu', polaris: 'Sjevernjači' }[navState.calSunSt.shadow] || 'cilju';
  $('calHint').textContent = '✓ Karta je poravnata prema ' + nm + ' (' + Math.round(az) + '°, korekcija ' + fmtSign(off) + ')' + aimNote() + '. Klikni „Gotovo“.';
  syncCalSkyUi();
  updCalMeta();
}
function syncSkyListFor(kind) {
  const { opts } = gSkyOpts();
  navState.gSkyList = opts;
  const idx = opts.findIndex(o => o.k === kind);
  if (idx >= 0) navState.gSkyIdx = idx;
}
function calMoon() {
  const ref = me || map.getCenter(), m = moonAzPos(ref.lat, ref.lng, new Date());
  if (m.alt < -1) { $('calHint').textContent = 'Mjesec je trenutno ispod horizonta (' + Math.round(m.alt) + '°) — koristi Sjevernjaču ili objekat na mapi.'; return; }
  if (m.alt > 68) { $('calHint').textContent = 'Mjesec je previsoko (' + Math.round(m.alt) + '°) za tačno nišanjenje — koristi Sjevernjaču.'; return; }
  const az = m.az; navState.calTarget = az; navState.calSkyAligned = false;
  syncSkyListFor('moon');
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, 'moon');
  syncCalSkyUi();
  updCalMeta();
  $('calHint').textContent = '1. Usmjeri vrh telefona pravo prema Mjesecu (' + Math.round(az) + '°, visina ' + Math.round(m.alt) + '°). 2. Klikni „Poravnaj prema Mjesecu“ — karta će se sama okrenuti.';
}
function calPolaris() {
  const ref = me || map.getCenter();
  if (ref.lat < 5) { $('calHint').textContent = 'Sjevernjača nije vidljiva južno od ekvatora.'; return; }
  const p = polarisAzPos(ref.lat, ref.lng, new Date()), az = p.az; navState.calTarget = az; navState.calSkyAligned = false;
  syncSkyListFor('polaris');
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, 'polaris');
  syncCalSkyUi();
  updCalMeta();
  $('calHint').textContent = '1. Usmjeri vrh telefona pravo prema Sjevernjači (0°, visina ' + Math.round(p.alt) + '°). 2. Klikni „Poravnaj prema Sjevernjači“ — karta će se sama okrenuti.';
}
function gSkyOpts() {
  const ref = me || map.getCenter();
  return HikeMath.getSkyCalibrationOptions(ref.lat, ref.lng, new Date());
}
function calSky(idx = 0) {
  const { opts } = gSkyOpts();
  navState.gSkyList = opts;
  if (!opts.length) { $('calHint').textContent = 'Trenutno nijedno nebesko tijelo nije pogodno – koristi objekat na mapi ili ◄►.'; syncCalSkyUi(); return; }
  navState.gSkyIdx = ((idx % opts.length) + opts.length) % opts.length;
  const cur = opts[navState.gSkyIdx];
  if (cur.k === 'sun') calSun(false);
  else if (cur.k === 'shadow') calSun(true);
  else if (cur.k === 'moon') calMoon();
  else calPolaris();
}
function calSun(shadow) {
  const ref = me || map.getCenter(), s = sunAzPos(ref.lat, ref.lng, new Date());
  if (shadow ? s.alt < 2 : s.alt < -1) { $('calHint').textContent = (shadow ? 'Sunce je prenisko (' + Math.round(s.alt) + '°) da baci jasnu sjenu' : 'Sunce je trenutno ispod horizonta') + ' — poravnaj po objektu na mapi ili strelicama ◄►.'; return; }
  if (shadow && s.alt > 78) { $('calHint').textContent = 'Sunce je skoro u zenitu (' + Math.round(s.alt) + '°) pa je sjena prekratka – poravnaj po objektu.'; return; }
  if (!shadow && s.alt > 68) { $('calHint').textContent = 'Sunce je previsoko (' + Math.round(s.alt) + '°) za direktno nišanjenje – izaberi „Sjena“.'; return; }
  const az = HikeMath.normAngle360(s.az + (shadow ? 180 : 0)); navState.calTarget = az; navState.calSkyAligned = false;
  syncSkyListFor(shadow ? 'shadow' : 'sun');
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, shadow);
  syncCalSkyUi();
  updCalMeta();
  $('calHint').textContent = shadow
    ? '1. Položi telefon ravno i usmjeri vrh duž sjene štapa (' + Math.round(az) + '°). 2. Klikni „Poravnaj po sjeni“ — karta će se sama okrenuti.'
    : '1. Usmjeri vrh telefona pravo prema Suncu (' + Math.round(az) + '°, visina ' + Math.round(s.alt) + '°). 2. Klikni „Poravnaj prema Suncu“ — karta će se sama okrenuti.';
}
function calToggle(on) {
  navState.calOn = on == null ? !navState.calOn : !!on;
  if (navState.calOn) {
    if (typeof gTerrain3dIsActive === 'function' && gTerrain3dIsActive() && typeof gTerrain3dExit === 'function') {
      gTerrain3dExit(true, true);
    }
    navState.calInitOff = navState.hdgOff;
    navState.calSkyAligned = false;
    sheet(); closeSearch(); $('ip').style.display = 'none'; $('nav').style.display = 'none';
    setRotOrig(0.5); compassListen(); if (!mapRot) setMapRot(true);
    if (me) map.setView(me, map.getZoom(), { animate: false, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    else if (map.clearFollowPadding) map.clearFollowPadding();
    $('calHint').textContent = (typeof gTouchMode !== 'undefined' && gTouchMode) ? 'Povuci skalu, dodirni objekat na karti ili koristi −1° / +1°.' : CAL_HINT;
  } else {
    if (me && locLock) { setRotOrig(0.68); centerOnMe(map.getZoom(), false); }
    else if (mapRot) { setRotOrig(0.68); }
    if (info.textContent.trim()) $('ip').style.display = 'block';
    if (navState.navT) $('nav').style.display = 'flex';
    const wasAligned = navState.calSkyAligned || Math.abs(navState.hdgOff - navState.calInitOff) >= 0.5 || (navState.calTarget != null && !navState.calSunSt && Math.abs(calErr()) <= 4);
    if (navState.calLine) { map.removeLayer(navState.calLine); navState.calLine = null; } if (navState.calPin) { map.removeLayer(navState.calPin); navState.calPin = null; } navState.calSunSt = null;
    navState.walk = null;
    navState.calTarget = null;
    navState.calSkyAligned = false;
    if (wasAligned) { navState.calDone = true; navState.calSavedOff = navState.hdgOff; navState.driftDeg = null; }
  }
  $('sight').style.display = navState.calOn ? 'block' : 'none';
  $('calBar').style.display = navState.calOn ? 'block' : 'none';
  syncCalSkyUi();
  if (navState.calOn) { initCalDial(); requestAnimationFrame(() => syncCalDial()); }
  updRotLabel();
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
}
(() => {
  const w = $('calWheel');
  w.addEventListener('scroll', () => {
    if (navState.dialSync || !navState.calOn) return;
    const v = Math.max(-180, Math.min(180, Math.round(w.scrollLeft / DIAL_STEP) - 180));
    if (v !== navState.lastDialDeg) {
      navState.lastDialDeg = v; navState.dragHoldUntil = Date.now() + 1200;
      if (!navState.calSunSt) navState.calTarget = null;
      calTick(v % 5 === 0);
      setHdgOff(v, false, true);
    }
  }, { passive: true });
  w.addEventListener('wheel', e => { e.preventDefault(); w.scrollLeft += (e.deltaX || e.deltaY) * 0.4; }, { passive: false });
  let md = false, sx = 0, sl = 0;
  w.addEventListener('pointerdown', e => { unlockTick(); if (e.pointerType !== 'mouse') return; md = true; sx = e.clientX; sl = w.scrollLeft; w.setPointerCapture(e.pointerId); });
  w.addEventListener('touchstart', unlockTick, { passive: true });
  w.addEventListener('pointermove', e => { if (!md) return; w.scrollLeft = sl - (e.clientX - sx); });
  w.addEventListener('pointerup', () => { md = false; }); w.addEventListener('pointercancel', () => { md = false; });
})();
updRotLabel(); if (navState.hdgOff) applyHdg(true);
function oriEvt(e) { let h = null;
  if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) navState.hasWebkitOri = true;
  if (e.type === 'deviceorientationabsolute' && e.alpha != null) {
    if (!navState.hasAbs && navState.usingRelOri) { navState.rawBuf = []; navState.usingRelOri = false; }
    navState.hasAbs = true;
  } else if (navState.hasAbs && e.webkitCompassHeading == null) return;
  if (e.webkitCompassAccuracy != null) { navState.sensAcc = e.webkitCompassAccuracy; updCalPill(); if (e.webkitCompassAccuracy < 0) return; }
  const scrAng = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) {
    h = HikeMath.normAngle360(e.webkitCompassHeading + scrAng);
  } else if ((e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null) {
    if (navState.usingRelOri) { navState.rawBuf = []; navState.usingRelOri = false; }
    h = HikeMath.calcDeviceOrientationHeading({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, screenAngle: scrAng });
  } else if (!navState.hasAbs && !navState.hasWebkitOri && e.alpha != null && navState.oriListenAt > 0 && (Date.now() - navState.oriListenAt) > 900) {
    navState.usingRelOri = true;
    h = HikeMath.calcDeviceOrientationHeading({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, screenAngle: scrAng });
  }
  if (h == null) return;
  navState.rawBuf.push([Date.now(), h]); if (navState.rawBuf.length > 60) navState.rawBuf.shift(); if (e.beta != null) navState.lastBeta = e.beta;
  if (navState.navT && navState.navT.rt && navState.navT.prof === 'car') return;
  navState.gpsMode = false; const first = !navState.gotOri; navState.gotOri = true; navState.lastOri = Date.now(); setHdg(h, first); }
async function compassListen() {
  if (navState.oriOn) return;
  try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return; } catch (e) { return; }
  navState.oriOn = true; navState.oriListenAt = Date.now(); addEventListener('deviceorientationabsolute', oriEvt, true); addEventListener('deviceorientation', oriEvt, true); }
if (!(window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission)) compassListen();
const dr = () => {};
new MutationObserver(() => {
  const has = !!info.textContent.trim();
  $('ip').style.display = has ? 'block' : 'none';
  $('ip').classList.toggle('route-dock', has && !!info.querySelector('.rtDock'));
  $('ip').classList.toggle('rad-panel', has && !!info.querySelector('.radPanel'));
  if (!has) { lastProfData = null; prof.style.display = 'none'; }
  else if (lastProfData && prof.style.display !== 'none') {
    const r = prof.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (r.width > 0 && (Math.abs(prof.width - Math.round(r.width * dpr)) > 2 || Math.abs(prof.height - Math.round(r.height * dpr)) > 2)) {
      drawProfile(lastProfData.el, lastProfData.totalDistM);
    }
  }
  if (typeof gUpdateCross === 'function') gUpdateCross();
}).observe(info, { childList: true, subtree: true, characterData: true });

/* ---------- Planiraj rutu (2 tačke = do 3 opcije staza; 3+ tačaka = vlastita ruta + GPX) ---------- */
function rtProfNext(recalc = false) {
  const list = HikeMath.ROUTE_PROFILES;
  const idx = list.findIndex(p => p.id === navState.rtProfVal);
  navState.rtProfVal = list[(idx + 1) % list.length].id;
  try { localStorage.setItem('hike_rtProf', navState.rtProfVal); } catch (e) {}
  if (recalc && navState.rPts.length >= 2) routeRecalcAll();
}
async function routeRecalcAll() {
  if (navState.busy || navState.rPts.length < 2) return;
  navState.busy = true; navState.rSegs = [];
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(navState.rPts.length);
  info.innerHTML = '<i>Preračunavam rutu (' + pi.icon + ' ' + pi.short + ')…</i>';
  for (let i = 1; i < navState.rPts.length; i++) {
    const alts = await routeSegAlts(navState.rPts[i - 1], navState.rPts[i], pf, wantAlts);
    if (!alts || !alts.length) { navState.busy = false; info.textContent = 'Ruta za profil „' + pi.short + '“ nije nađena.'; return; }
    navState.rSegs.push({ pts: alts[0].pts, d: alts[0].d, durSec: alts[0].durSec, ms: alts[0].ms, prof: pf, direct: !!alts[0].direct, turns: alts[0].turns || [], via: alts[0].via || '', alts: wantAlts && alts.length > 1 ? alts : null, altIdx: 0 });
  }
  navState.busy = false; routeDraw(); routeInfo(); setTimeout(routeFitMap, 60);
}
function routeFitMap() {
  const ll = [];
  navState.rPts.forEach(p => ll.push([p.lat, p.lng]));
  navState.rSegs.forEach(s => {
    (s.alts && s.alts.length ? s.alts : [s]).forEach(al => {
      const step = Math.max(1, Math.floor(al.pts.length / 40));
      for (let i = 0; i < al.pts.length; i += step) ll.push([al.pts[i].lat, al.pts[i].lng]);
      if (al.pts.length) { const last = al.pts[al.pts.length - 1]; ll.push([last.lat, last.lng]); }
    });
  });
  if (ll.length < 2) return;
  const ipRect = $('ip') ? $('ip').getBoundingClientRect().height : 0;
  const dockH = Math.min(Math.round(map.getSize().y * 0.52), ipRect > 40 ? Math.round(ipRect) : 210);
  map.fitBounds(L.latLngBounds(ll), { paddingTopLeft: [24, 24], paddingBottomRight: [24, dockH + (gTouchMode ? 62 : 14)], animate: true });
}
function routePickAlt(idx, fromMap = false) {
  const seg = navState.rSegs[navState.rSegs.length - 1];
  if (!seg || !seg.alts || !seg.alts[idx]) return;
  const al = seg.alts[idx];
  seg.altIdx = idx; seg.pts = al.pts; seg.d = al.d; seg.durSec = al.durSec; seg.ms = al.ms; seg.direct = !!al.direct; seg.turns = al.turns || []; seg.via = al.via || '';
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 550;
  if (fromMap) { navState.gRouteTapBlockUntil = Date.now() + 350; if (typeof gBeep === 'function') gBeep(true); }
  navState.gRouteKeepFocus = idx;
  routeDraw(); routeInfo();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
function routeDraw() { tools.clearLayers();
  const multiSeg = navState.rSegs.length > 1;
  navState.rSegs.forEach((s, segI) => {
    const showAlts = !multiSeg && s.alts && s.alts.length > 1;
    if (showAlts) {
      s.alts.forEach((al, idx) => {
        if (idx === (s.altIdx || 0)) return;
        const pts = al.pts.map(p => [p.lat, p.lng]);
        const isSnap = typeof gSnapAltIdx !== 'undefined' && gSnapAltIdx === idx;
        L.polyline(pts, { color: isSnap ? '#0369a1' : '#101214', weight: isSnap ? 7.5 : 5.5, opacity: isSnap ? .85 : .55, interactive: false }).addTo(tools);
        L.polyline(pts, { color: isSnap ? '#38bdf8' : '#cbd5e1', weight: isSnap ? 4.2 : 3, dashArray: isSnap ? null : '6 6', opacity: .96, interactive: false }).addTo(tools);
        L.polyline(pts, { color: '#000', weight: 26, opacity: 0.001, interactive: true }).addTo(tools)
          .on('click', e => {
            if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
            L.DomEvent.stopPropagation(e);
            routePickAlt(idx, true);
          });
        const am = al.pts[al.pts.length >> 1];
        if (am) {
          L.marker([am.lat, am.lng], {
            interactive: true,
            zIndexOffset: isSnap ? 500 : 250,
            icon: L.divIcon({ className: 'lbl', iconSize: [0, 0], html: '<span class="cr alt-badge' + (isSnap ? ' alt-snap' : '') + '">' + (idx + 1) + '</span>' })
          }).addTo(tools).on('click', e => {
            if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
            L.DomEvent.stopPropagation(e);
            routePickAlt(idx, true);
          });
        }
      });
    }
    const selPts = s.pts.map(p => [p.lat, p.lng]);
    const isSelSnap = typeof gSnapRouteOpen !== 'undefined' && gSnapRouteOpen;
    if (isSelSnap) L.polyline(selPts, { color: '#38bdf8', weight: 10.5, opacity: .55, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: '#141618', weight: 7.5, opacity: .78, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: s.direct ? '#f59e0b' : '#f0622b', weight: 4.5, dashArray: s.direct ? '8 7' : null, opacity: .98, interactive: false }).addTo(tools);
    L.polyline(selPts, { color: '#000', weight: 22, opacity: 0.001, interactive: true }).addTo(tools)
      .on('click', e => {
        if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
        if (navState.routeViaMode) return;
        L.DomEvent.stopPropagation(e);
        navState.gRouteTapBlockUntil = Date.now() + 350;
        const dockOpen = $('ip').style.display === 'block' && $('ip').classList.contains('route-dock');
        if (!dockOpen) { if (typeof gBeep === 'function') gBeep(true); routeInfo(); }
      });
    const m = s.direct ? L.latLng((s.pts[0].lat + s.pts[s.pts.length - 1].lat) / 2, (s.pts[0].lng + s.pts[s.pts.length - 1].lng) / 2) : s.pts[s.pts.length >> 1];
    if (m) label([m.lat, m.lng], (s.direct ? 'Zračno · ' : showAlts ? '#' + ((s.altIdx || 0) + 1) + ' · ' : '') + fmtD(s.d));
  });
  navState.rPts.forEach((p, i) => {
    const isPtSnap = typeof gSnapRtIdx !== 'undefined' && gSnapRtIdx === i;
    const lbl = String.fromCharCode(65 + (i % 26));
    const onPtTap = e => {
      if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
      L.DomEvent.stopPropagation(e);
      navState.gRouteTapBlockUntil = Date.now() + 350;
      if (typeof gBeep === 'function') gBeep(true);
      routePtDelAsk(i);
    };
    if (isPtSnap) {
      L.circleMarker(p, { radius: 16, color: '#ff6b57', weight: 3, fillColor: '#ef4444', fillOpacity: .26, interactive: false }).addTo(tools);
    }
    L.circleMarker(p, { radius: 9, color: '#fff', weight: 2.5, fillColor: i === 0 ? '#2e7d32' : '#d93025', fillOpacity: 1, interactive: false }).addTo(tools);
    L.circleMarker(p, { radius: 24, color: '#000', weight: 0, opacity: 0, fillOpacity: 0.001, interactive: true }).addTo(tools).on('click', onPtTap);
    L.marker(p, {
      interactive: true,
      zIndexOffset: isPtSnap ? 720 : 650,
      icon: L.divIcon({ className: 'lbl', iconSize: [0, 0], html: '<span class="cr pt-badge' + (isPtSnap ? ' pt-snap' : '') + '">' + lbl + '</span>' })
    }).addTo(tools).on('click', onPtTap);
  });
}
async function routeAdd(p) {
  if (navState.busy) return;
  navState.routeViaMode = false;
  navState.rPts.push(p);
  if (navState.rPts.length > 2) navState.routeDestName = '';
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 650;
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(navState.rPts.length);
  if (!wantAlts && navState.rSegs.length > 0) navState.rSegs.forEach(s => { s.alts = null; s.altIdx = 0; });
  routeDraw();
  if (navState.rPts.length < 2) { info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); syncWakeLock(); return; }
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const liveDriveHdg = pf === 'car' && navState.rPts.length === 2 && me && dist(me, navState.rPts[0]) < 35 && meCourse != null && (Date.now() - meCourseAt < 15000) ? meCourse : null;
  navState.busy = true; const myTok = ++token; info.innerHTML = '<i>Tražim rute (' + pi.icon + ' ' + pi.short + ')…</i>';
  const alts = await routeSegAlts(navState.rPts[navState.rPts.length - 2], p, pf, wantAlts, liveDriveHdg); navState.busy = false;
  if (myTok !== token || mode !== 'route' || navState.rPts.length < 2) return;
  if (!alts || !alts.length) { navState.rPts.pop(); routeDraw(); info.textContent = 'Ruta nije nađena.'; return; }
  navState.rSegs.push({ pts: alts[0].pts, d: alts[0].d, durSec: alts[0].durSec, ms: alts[0].ms, prof: pf, direct: !!alts[0].direct, turns: alts[0].turns || [], via: alts[0].via || '', alts: wantAlts && alts.length > 1 ? alts : null, altIdx: 0 });
  routeDraw(); routeInfo(); syncWakeLock();
  setTimeout(routeFitMap, 60);
}
function routeStartVia() {
  if (navState.busy || navState.rPts.length < 2) return;
  token++;
  mode = 'route';
  locLock = false;
  navState.routeViaMode = true;
  const hadSnap = gSnapRtIdx !== null || gSnapAltIdx !== null || gSnapRouteOpen;
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapMk !== 'undefined') gSnapMk = null;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 350;
  info.innerHTML = ''; prof.style.display = 'none';
  $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  if (hadSnap) routeDraw();
  gUpdateCross(); gTickHud();
}
async function routeInsertVia(p) {
  if (navState.busy) return;
  if (navState.rPts.length < 2) { navState.routeViaMode = false; return routeAdd(p); }
  const insRes = HikeMath.insertRouteWaypoint(navState.rPts, p, true);
  const prevPts = navState.rPts.slice(), prevSegs = navState.rSegs.slice();
  const ins = insRes.insertedIdx, segIdx = insRes.replaceSegIdx;
  navState.routeViaMode = false;
  navState.rPts = insRes.pts;
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 650;
  navState.rSegs.forEach(s => { s.alts = null; s.altIdx = 0; });
  routeDraw();
  const pf = navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  navState.busy = true; const myTok = ++token; info.innerHTML = '<i>Ubacujem međutačku (' + pi.icon + ' ' + pi.short + ')…</i>';
  const [alts1, alts2] = await Promise.all([
    routeSegAlts(navState.rPts[ins - 1], p, pf, false),
    routeSegAlts(p, navState.rPts[ins + 1], pf, false)
  ]);
  navState.busy = false;
  if (myTok !== token || mode !== 'route' || navState.rPts.length < 2) return;
  if (!alts1 || !alts1.length || !alts2 || !alts2.length) {
    navState.rPts = prevPts; navState.rSegs = prevSegs; routeDraw(); routeInfo();
    const fm = $('rtFootMsg'); if (fm) fm.textContent = 'Međutačka nije mogla biti povezana';
    return;
  }
  const mkSeg = al => ({ pts: al.pts, d: al.d, durSec: al.durSec, ms: al.ms, prof: pf, direct: !!al.direct, turns: al.turns || [], via: al.via || '', alts: null, altIdx: 0 });
  navState.rSegs.splice(segIdx, 1, mkSeg(alts1[0]), mkSeg(alts2[0]));
  routeDraw(); routeInfo(); syncWakeLock();
  setTimeout(routeFitMap, 60);
}
function routePtDelAsk(idx) {
  if (!navState.rPts[idx]) return;
  const lbl = String.fromCharCode(65 + (idx % 26));
  sheet('<b>Obrisati tačku ' + lbl + '?</b><div class="kv">Želite li obrisati tačku <b>' + lbl + '</b> (' + fmtLL(navState.rPts[idx]) + ') iz planirane rute?</div>' +
    '<div class="row"><button class="red" onclick="routePtDelYes(' + idx + ')">Da, obriši</button>' +
    '<button class="gray" onclick="sheet();gUpdateCross();gTickHud()">Ne, odustani</button></div>');
}
async function routePtDelYes(idx) {
  sheet();
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 550;
  if (idx < 0 || idx >= navState.rPts.length) { gUpdateCross(); gTickHud(); return; }
  if (navState.rPts.length === 1) {
    navState.rPts = []; navState.rSegs = []; routeDraw(); info.innerHTML = ''; prof.style.display = 'none';
    $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
    gUpdateCross(); gTickHud(); return;
  }
  if (idx === navState.rPts.length - 1) {
    navState.rPts.pop(); navState.rSegs.pop(); routeDraw();
    if (navState.rSegs.length) routeInfo(); else { info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock'); }
    gUpdateCross(); gTickHud(); return;
  }
  if (idx === 0) {
    navState.rPts.shift(); navState.rSegs.shift(); routeDraw();
    if (navState.rSegs.length) routeInfo(); else { info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock'); }
    gUpdateCross(); gTickHud(); return;
  }
  navState.rPts.splice(idx, 1); navState.rSegs.splice(idx - 1, 2);
  routeDraw();
  const pf = navState.rtProfVal;
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(navState.rPts.length);
  navState.busy = true; const myTok = ++token; info.innerHTML = '<i>Preračunavam dionicu…</i>';
  const alts = await routeSegAlts(navState.rPts[idx - 1], navState.rPts[idx], pf, wantAlts); navState.busy = false;
  if (myTok !== token || mode !== 'route' || navState.rPts.length < 2) return;
  if (alts && alts.length) {
    navState.rSegs.splice(idx - 1, 0, { pts: alts[0].pts, d: alts[0].d, durSec: alts[0].durSec, ms: alts[0].ms, prof: pf, direct: !!alts[0].direct, turns: alts[0].turns || [], via: alts[0].via || '', alts: wantAlts && alts.length > 1 ? alts : null, altIdx: 0 });
    routeDraw(); routeInfo(); setTimeout(routeFitMap, 60);
  } else {
    navState.rPts = navState.rPts.slice(0, idx); navState.rSegs = navState.rSegs.slice(0, Math.max(0, idx - 1));
    routeDraw();
    if (navState.rSegs.length) routeInfo(); else { info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock'); }
  }
  gUpdateCross(); gTickHud();
}
async function routeInfo() {
  if (navState.rPts.length < 2 || !navState.rSegs.length) return;
  navState.routeViaMode = false;
  if (typeof gSnapRtIdx !== 'undefined' && gSnapRtIdx !== null) { gSnapRtIdx = null; routeDraw(); }
  if (typeof gSnapAltIdx !== 'undefined' && gSnapAltIdx !== null) { gSnapAltIdx = null; routeDraw(); }
  if (typeof gSnapRouteOpen !== 'undefined' && gSnapRouteOpen) { gSnapRouteOpen = false; routeDraw(); }
  const all = navState.rSegs.flatMap(s => s.pts), d = navState.rSegs.reduce((a, s) => a + s.d, 0), a = navState.rPts[0], b = navState.rPts[navState.rPts.length - 1];
  const lastSeg = navState.rSegs[navState.rSegs.length - 1], selIdx = lastSeg ? (lastSeg.altIdx || 0) : 0;
  const pf = (lastSeg && lastSeg.prof) || navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const alts = navState.rSegs.length === 1 && lastSeg && lastSeg.alts && lastSeg.alts.length > 1 ? lastSeg.alts : null;
  const totalDurSec = navState.rSegs.every(s => s.durSec != null) ? navState.rSegs.reduce((acc, s) => acc + s.durSec, 0) : null;
  const altBtns = alts
    ? '<div class="rtAlts' + (alts.length === 2 ? ' c2' : '') + '">' + alts.map((al, i) => {
        const lbl = pf === 'car' ? (al.via ? esc(al.via) : 'Put ' + (i + 1)) : 'Staza ' + (i + 1);
        return '<button class="rtAlt' + (i === selIdx ? ' rtSel' : '') + '" onclick="routePickAlt(' + i + ')"><span>' + (i === 0 ? '★ ' : '') + lbl + '</span><small>' + fmtD(al.d) + (pf === 'car' ? ' · ' + HikeMath.fmtDurationShort(al.ms) : al.up ? ' · +' + Math.round(al.up) + 'm' : '') + '</small></button>';
      }).join('') + '</div>' : '';
  const actBtns = '<div class="rtActPrimary"><button class="rtGo" onclick="navFollowRoute()">▶ Prati</button><button class="rtVia" onclick="routeStartVia()">＋ Međutačka</button></div>' +
    '<div class="rtAct"><button class="gray" id="bRtSave" onclick="routeSave()">Spremi</button><button class="gray" onclick="routeExportGpx()">GPX</button><button class="gray" onclick="rtProfNext(true)">' + pi.icon + ' ' + pi.short + ' ↻</button></div>';
  const hasDirect = navState.rSegs.some(s => s.direct);
  const nextPtLbl = String.fromCharCode(65 + (navState.rPts.length % 26));
  const foot = '<div class="rtFoot"><span>' + (gTouchMode ? (alts ? 'Dodirni stazu · ili NAZAD → ' + nextPtLbl : 'NAZAD mapa → dodaj ' + nextPtLbl + ', ' + String.fromCharCode(65 + ((navState.rPts.length + 1) % 26)) + '…') : '◀▶ Izbor · OK Potvrdi') + '</span><span id="rtFootMsg">' + (navState.rPts.length > 2 ? navState.rPts.length + ' tačaka · NAZAD → ' + nextPtLbl : 'NAZAD → ' + nextPtLbl) + '</span></div>';
  const lastPtLbl = String.fromCharCode(65 + ((navState.rPts.length - 1) % 26));
  const destTag = navState.routeDestName ? (navState.rPts.length > 2 ? 'A→' + lastPtLbl + ' · ' : '') + '→ ' + esc(navState.routeDestName) + ' · ' : (navState.rPts.length > 2 ? 'A→' + lastPtLbl + ' · ' : '');
  const renderDock = (statsHtml) => '<div class="rtDock">' +
    '<div class="rtHd"><span class="rtDist">' + pi.icon + ' ' + fmtD(d) + '</span><span class="rtMeta">' + destTag + (hasDirect ? 'OFFLINE · ' : alts ? (selIdx + 1) + '/' + alts.length + ' · ' : '') + brg(bearing(a, b)) + '</span><button class="rtUndo" onclick="routePtDelAsk(' + (navState.rPts.length - 1) + ')" title="Obriši tačku ' + lastPtLbl + '">↩ ' + lastPtLbl + '</button></div>' +
    '<div class="rtStats">' + statsHtml + '</div>' +
    altBtns + actBtns + foot + '</div>';
  const my = ++token;
  if (pf === 'car' || hasDirect) {
    const h = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf, routerDurationSec: pf === 'car' ? totalDurSec : null });
    navState.routeEstMs = h;
    info.innerHTML = renderDock('<span>' + (pf === 'car' ? '🚗' : '⏱') + ' <b>≈ ' + HikeMath.fmtDurationShort(h) + '</b></span><span>' + (hasDirect ? 'Offline zračna linija' : 'Zračno: <b>' + fmtD(dist(a, b)) + '</b>') + '</span>');
    prof.style.display = 'none';
    return;
  }
  let el = all.every(p => p.alt != null) ? all.map(p => p.alt) : null;
  if (!el) {
    const quickH = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf });
    info.innerHTML = renderDock('<span>⏱ <b>≈ ' + HikeMath.fmtDurationShort(quickH) + '</b></span><span><i>Računam visine…</i></span>');
    const n = Math.min(100, all.length), S = []; for (let i = 0; i < n; i++) S.push(all[Math.round(i * (all.length - 1) / Math.max(1, n - 1))]);
    el = await safeElev(S);
    if (my !== token || navState.rPts.length < 2 || !navState.rSegs.length) return;
  }
  if (!el) {
    const h = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf }); navState.routeEstMs = h;
    info.innerHTML = renderDock('<span>⏱ <b>≈ ' + HikeMath.fmtDurationShort(h) + '</b></span><span>Zračno: <b>' + fmtD(dist(a, b)) + '</b></span>');
    return;
  }
  const [up, dn] = asc(el), h = HikeMath.calcRouteEtaMs({ distanceM: d, ascentM: up, profile: pf }); navState.routeEstMs = h;
  info.innerHTML = renderDock('<span>▲ <b>+' + Math.round(up) + ' m</b></span><span>▼ <b>−' + Math.round(dn) + ' m</b></span><span>⏱ <b>≈ ' + HikeMath.fmtDurationShort(h) + '</b></span>');
  drawProfile(el, d);
}
async function routeSave() {
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const nm = navState.routeDestName
    ? pi.short + ' → ' + navState.routeDestName
    : pi.short + ' ' + new Date().toLocaleDateString() + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const t = { id: 'trk' + Date.now(), name: nm, pts: navState.rSegs.flatMap(s => s.pts), turns: HikeMath.mergeSegmentTurns(navState.rSegs), date: Date.now(), prof: pf, estMs: navState.routeEstMs || null };
  await dbSet('tracks', t.id, t); trackCache[t.id] = t;
  const fm = $('rtFootMsg');
  if (fm) { fm.textContent = '✓ Spremljeno u Rute'; fm.classList.add('rtSaved'); }
  else info.innerHTML += '<br>✓ Spremljeno u Rute.';
}
function routeExportGpx() {
  if (!navState.rSegs.length) return;
  const pf = (navState.rSegs[0] && navState.rSegs[0].prof) || navState.rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const nm = navState.routeDestName ? pi.short + ' - ' + navState.routeDestName : 'Planirana ruta (' + pi.short + ')';
  const pts = navState.rSegs.flatMap(s => s.pts);
  const xml = HikeMath.buildRouteGpxXml(nm, pts, pi.label);
  const slug = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'planirana-ruta';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }));
  a.download = slug + '.gpx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  const fm = $('rtFootMsg');
  if (fm) { fm.textContent = '✓ GPX izvezen'; fm.classList.add('rtSaved'); }
}

initScaleBar();

/* ---------- Teren: markeri, vrati me do, zalazak sunca, hitna pozicija ---------- */
navState.mkLayer = L.layerGroup().addTo(map);
const saveMarks = () => dbSet('meta', 'marks', navState.MK);
function drawMarks() { navState.mkLayer.clearLayers(); const perm = map.getZoom() >= 13;
  navState.MK.forEach(m => { const c = catOf(m.cat), isSnap = typeof gSnapMk !== 'undefined' && gSnapMk && gSnapMk.id === m.id;
    const mk = L.marker([m.lat, m.lng], { zIndexOffset: isSnap ? 520 : 0, icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: '<div class="mkp' + (isSnap ? ' mk-snap' : '') + '" style="background:' + c.c + '">' + mkSvg(m.cat, 17) + '</div>' }) }).addTo(navState.mkLayer);
    mk.bindTooltip('<span class="cr">' + esc(m.name) + '</span>', { permanent: perm, direction: 'top', className: 'lbl', offset: [0, -16] });
    mk.on('click', e => {
      if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
      if (typeof gAimActive === 'function' && gAimActive()) return;
      L.DomEvent.stopPropagation(e);
      navState.gRouteTapBlockUntil = Date.now() + 350;
      if (typeof gBeep === 'function') gBeep(true);
      markInfo(m.id);
    });
  }); }
map.on('zoomend', () => { drawMarks(); if (navState.calOn && navState.calSunSt) drawSunRay(navState.calSunSt.ref, navState.calSunSt.az, navState.calSunSt.shadow); });
function markHere() { const p = me || map.getCenter(); markForm({ lat: p.lat, lng: p.lng, alt: me ? navState.meAlt : null }); }
function markPick() { gMarkMode = true; gMarkDraftPaused = false; sheet(); mode = null; gObjPick = false; gSnapMk = null; info.innerHTML = ''; prof.style.display = 'none'; navState.pickCb = p => { const nm = gLastPlace && dist(p, gLastPlace.ll) < 250 ? gLastPlace.name : ''; markForm({ lat: p.lat, lng: p.lng, name: nm }); }; gUpdateCross(); gTickHud(); }
function markForm(d) { gMarkMode = true; gMarkDraftPaused = false; navState.mkDraft = d; gMkKbdOn = false; gMkKr = 0; gMkKc = 0;
  sheet('<b>' + (d.id ? 'Uredi marker' : 'Novi marker') + '</b><div class="kv" style="margin:2px 0 4px"><small>' + fmtLL(d) + (d.alt != null ? ' · ' + Math.round(d.alt) + ' m' : '') + '</small></div>' +
    '<div class="row" style="margin:4px 0"><input id="mkN" ' + (gTouchMode ? '' : 'readonly inputmode="none"') + ' placeholder="Naziv (prazno = ime simbola)" value="' + esc(d.name || '') + '" style="flex:1;min-width:0;padding:6px 8px;font:700 12.5px ui-monospace,Menlo,monospace"></div>' +
    '<div id="gMkKbd" aria-label="Tastatura za naziv"></div>' +
    '<input type="hidden" id="mkC" value="' + (d.cat || 'parking') + '"><div class="icg">' + MCAT.map(c => '<button class="icb' + (c.k === (d.cat || 'parking') ? ' sel' : '') + '" data-k="' + c.k + '" onclick="mkPick(\'' + c.k + '\')"><span class="mki" style="background:' + c.c + '">' + mkSvg(c.k, 13) + '</span>' + c.n + '</button>').join('') + '</div>' +
    '<input type="hidden" id="mkT" value="' + esc(d.note || '') + '">' +
    '<div style="font:500 9.5px ui-monospace,Menlo,monospace;color:#87918b;margin:3px 0 2px">' + (gTouchMode ? 'Dodirni polje za tastaturu · MENU opcije markera' : '◄► Simbol · ▲▼ Dugme · OK Potvrdi') + '</div>' +
    '<div class="row mkFormAct"><button class="gray" id="bMkName" onclick="gMkKbdToggle(true)">' + (gTouchMode ? '⌨ Tastatura' : 'Upiši naziv') + '</button><button id="bMkSave" onclick="markSave()">Spremi</button></div>'); }
const mkPick = k => { $('mkC').value = k; document.querySelectorAll('.icb').forEach(b => b.classList.toggle('sel', b.dataset.k === k)); };
async function markSave() { const d = navState.mkDraft, c = $('mkC').value, m = { id: d.id || 'mk' + Date.now(), name: $('mkN').value.trim() || catOf(c).n, cat: c, note: $('mkT').value.trim(), lat: d.lat, lng: d.lng, alt: d.alt != null ? d.alt : null, t: d.t || Date.now() };
  gMarkMode = false; gMarkDraftPaused = false; navState.mkDraft = null;
  const i = navState.MK.findIndex(x => x.id === m.id); if (i >= 0) navState.MK[i] = m; else navState.MK.push(m); drawMarks(); sheet(); gUpdateCross(); gTickHud(); info.innerHTML = '✓ Marker „' + esc(m.name) + '“ spremljen.'; saveMarks();
  if (m.alt == null) safeElev([m]).then(el => { if (el) { m.alt = Math.round(el[0]); saveMarks(); } }); }
function markInfo(id) { const m = navState.MK.find(x => x.id === id); if (!m) return; const r = me || map.getCenter();
  info.innerHTML = '<b class="big">' + mkIc(m.cat) + esc(m.name) + '</b><br>' + catOf(m.cat).n + (m.alt != null ? ' · ' + Math.round(m.alt) + ' m' : '') + '<br>' + fmtLL(m) + (m.note ? '<br>' + esc(m.note) : '') +
    '<br>' + (me ? 'Od tebe' : 'Od centra mape') + ': ' + fmtD(dist(r, m)) + ' · ' + brg(bearing(r, m)) +
    '<div class="mkCardAct">' +
      '<button class="mkRoute" onclick="routeToMark(\'' + id + '\')">🥾 Ruta do ovdje</button>' +
      '<button class="mkDir" onclick="navMark(\'' + id + '\')">🧭 Pravac</button>' +
      '<button class="mkDir" style="grid-column:1/-1" onclick="wxForMark(\'' + id + '\')">🌤 Vrijeme za ovu lokaciju</button>' +
      '<button class="gray" onclick="markEdit(\'' + id + '\')">Uredi</button>' +
      '<button class="red" onclick="markDel(\'' + id + '\')">Obriši</button>' +
    '</div>'; }
function wxForMark(id) {
  const m = navState.MK.find(x => x.id === id); if (!m) return;
  gReturnMenu = null;
  gOpenWeather(L.latLng(m.lat, m.lng), m.name || '');
}
async function routeToPoint(pt, name = '', retryMarkId = '') {
  if (!pt || navState.busy) return;
  const destLbl = name || 'Tačka s karte';
  const origRes = HikeMath.resolveRouteOrigin(me, map.getCenter(), pt, 30);
  if (!origRes.origin) {
    navState.gRetryRoutePt = { lat: pt.lat, lng: pt.lng, name: name || '' };
    startWatch();
    sheet(); closeSearch();
    if (typeof gMenuClose === 'function') gMenuClose();
    const retryAct = retryMarkId ? 'routeToMark(\'' + retryMarkId + '\')' : 'routeToPoint(gRetryRoutePt, gRetryRoutePt ? gRetryRoutePt.name : \'\')';
    const dirAct = retryMarkId ? 'navMark(\'' + retryMarkId + '\')' : 'navTo(L.latLng(' + Number(pt.lat) + ',' + Number(pt.lng) + '), \'' + esc(destLbl).replace(/'/g, '&#39;') + '\')';
    info.innerHTML = '<b class="big">🥾 Ruta → ' + esc(destLbl) + '</b><br>Čekam tvoju GPS lokaciju (ili pomjeri kartu na polazište pa pokušaj opet).' +
      '<div class="mkCardAct">' +
        '<button class="mkRoute" onclick="' + retryAct + '">↻ Pokušaj opet</button>' +
        '<button class="mkDir" onclick="' + dirAct + '">🧭 Pravac (zračno)</button>' +
      '</div>';
    return;
  }
  sheet(); closeSearch();
  if (typeof gMenuClose === 'function') gMenuClose();
  setMode('route', true);
  navState.routeDestName = name || '';
  locLock = false; gSnapMk = null; gSnapTrk = null;
  await routeAdd(L.latLng(origRes.origin.lat, origRes.origin.lng));
  await routeAdd(L.latLng(pt.lat, pt.lng));
}
async function routeToMark(id) {
  const m = navState.MK.find(x => x.id === id); if (!m || navState.busy) return;
  return routeToPoint(m, m.name, id);
}
const markEdit = id => markForm({ ...navState.MK.find(x => x.id === id) });
function markDel(id, fromList = false) {
  const m = navState.MK.find(x => x.id === id); if (!m) return;
  sheet('<b>Obrisati marker?</b><div class="kv">Želite li obrisati marker <b>„' + esc(m.name) + '“</b>?</div>' +
    '<div class="row actRow"><button class="red" onclick="markDelYes(\'' + id + '\',' + (fromList ? 'true' : 'false') + ')">Da, obriši</button><button class="gray" onclick="' + (fromList ? 'markList()' : 'sheet()') + '">Odustani</button></div>');
}
async function markDelYes(id, fromList = false) {
  navState.MK = navState.MK.filter(x => x.id !== id);
  await saveMarks();
  drawMarks();
  gSnapMk = null;
  info.innerHTML = '';
  gUpdateCross();
  gTickHud();
  if (fromList) markList();
  else sheet();
}
function markList() { const r = refPt(), a = navState.MK.map(m => ({ m, d: dist(r, m) })).sort((x, y) => x.d - y.d);
  sheet('<b>MARKERI (' + navState.MK.length + ')</b>' + (a.length ? a.map(({ m, d }) =>
    '<div class="mkRow"><div class="mkTop"><span class="mkName">' + mkIc(m.cat) + esc(m.name) + '</span><span class="mkMeta">' + fmtD(d) + '</span></div>' +
    '<div class="mkMeta">' + catOf(m.cat).n + (m.alt != null ? ' · ' + Math.round(m.alt) + ' m' : '') + ' · ' + brg(bearing(r, m)) + '</div>' +
    '<div class="mkAct"><button onclick="gReturnMenu=null;sheet();locLock=false;gViewAtCross(L.latLng(' + m.lat + ',' + m.lng + '),Math.max(map.getZoom(),15));markInfo(\'' + m.id + '\')">Idi</button>' +
    '<button onclick="gReturnMenu=null;routeToMark(\'' + m.id + '\')">Ruta</button>' +
    '<button class="gray" onclick="gReturnMenu=null;navMark(\'' + m.id + '\')">Pravac</button>' +
    '<button class="red" onclick="markDel(\'' + m.id + '\',true)">Obriši</button></div></div>').join('') +
    '<div class="row actRow" style="margin-top:10px"><button class="gray" onclick="exportMarks()">Izvezi GPX</button></div>' : '<p class="sheetEmpty">Nema spremljenih markera.</p>')); }
const markListRefresh = () => { if ($('sheet').style.display === 'block' && $('sheet').textContent.includes('MARKERI (')) markList(); };
function exportMarks() { const x = '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1">' +
    navState.MK.map(m => '<wpt lat="' + m.lat + '" lon="' + m.lng + '">' + (m.alt != null ? '<ele>' + m.alt + '</ele>' : '') + '<time>' + new Date(m.t).toISOString() + '</time><name>' + esc(m.name) + '</name><desc>' + esc(m.note || catOf(m.cat).n) + '</desc></wpt>').join('') + '</gpx>';
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([x], { type: 'application/gpx+xml' })); a.download = 'markeri.gpx'; a.click(); }
dbGet('meta', 'marks').then(v => { navState.MK = v || []; drawMarks(); });

/* --- Vrati me do… (strelica, udaljenost, bearing uživo) --- */
function navOpen() { const r = refPt(), a = navState.MK.map(m => ({ m, d: dist(r, m) })).sort((x, y) => x.d - y.d);
  sheet('<b>Vrati me do…</b>' + (navState.navT ? '<div class="row"><button class="red" onclick="navAskStop()">Prekini navigaciju prema „' + esc(navState.navT.name) + '“</button></div>' : '') +
    '<div class="item"><span>Tačka na mapi</span><button onclick="navPick()">Odaberi</button></div>' +
    (rec && rec.pts.length ? '<div class="item"><span>Početak snimane rute</span><button onclick="navTo(L.latLng(' + rec.pts[0].lat + ',' + rec.pts[0].lng + '),\'Početak rute\')">Idi</button></div>' : '') +
    a.map(({ m, d }) => '<div class="item"><span><b>' + mkIc(m.cat) + esc(m.name) + '</b><br><small>' + catOf(m.cat).n + ' · ' + fmtD(d) + '</small></span><button onclick="navMark(\'' + m.id + '\')">Idi</button></div>').join('') +
    (a.length ? '' : '<p><small>Tip: označi parking ili početak ture markerom, pa ga ovdje izaberi za povratak.</small></p>')); }
const navMark = id => { const m = navState.MK.find(x => x.id === id); if (m) navTo(L.latLng(m.lat, m.lng), m.name); };
function navPick() { sheet(); locLock = false; info.innerHTML = ''; prof.style.display = 'none'; navState.pickCb = p => navTo(p, 'Tačka na mapi'); gUpdateCross(); gTickHud(); }
function gSyncCarViewBtn() {
  const btn = $('tCarViewBtn'), lbl = $('tCarViewLbl');
  if (!btn) return;
  const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode)
    : { mode: navState.gCarNavViewMode === '2d' ? '2d' : '3d', label: navState.gCarNavViewMode === '2d' ? '2D' : '3D', title: 'Režim auto navigacije' };
  if (btn.dataset.mode !== cfg.mode) btn.dataset.mode = cfg.mode;
  if (lbl) lbl.textContent = cfg.label;
  if (btn.getAttribute('aria-label') !== cfg.title) {
    btn.setAttribute('aria-label', cfg.title);
    btn.setAttribute('title', cfg.title);
  }
}
function gCancelCarNavResume() {
  if (navState.gCarNavResumeTimer) {
    clearTimeout(navState.gCarNavResumeTimer);
    navState.gCarNavResumeTimer = null;
  }
}
function gStopCarNavLoop() {
  if (navState.gCarNavRafId) {
    cancelAnimationFrame(navState.gCarNavRafId);
    navState.gCarNavRafId = 0;
  }
  navState.gCarNavEngine = null;
  navState.gCarNavLastSnap = null;
  if (map) {
    map._carNavCameraLockUntil = 0;
    map._inCarNavJump = false;
  }
}
function gGetCarNavBottomUiHeight() {
  const vh = window.innerHeight || (map && map.getSize && map.getSize().y) || 800;
  const vw = window.innerWidth || (map && map.getSize && map.getSize().x) || 400;
  let maxBottomH = 0;
  const checkEl = (el) => {
    if (!el) return;
    const cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)) return;
    const r = el.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return;
    // Measure only visible bottom bars/controls that overlap the horizontal center corridor
    if (r.top > vh * 0.55 && r.left < vw * 0.65 && r.right > vw * 0.35) {
      const h = Math.max(0, vh - r.top);
      if (h > maxBottomH) maxBottomH = h;
    }
  };
  checkEl($('gStatus'));
  checkEl($('nav'));
  checkEl($('gKeys'));
  const touchBar = $('gTouchBar');
  if (touchBar) {
    const btns = touchBar.querySelectorAll('button');
    for (let i = 0; i < btns.length; i++) checkEl(btns[i]);
  }
  return Math.round(maxBottomH);
}
function gGetCarNavPadding(mode) {
  const m = mode || navState.gCarNavViewMode || '3d';
  const vh = window.innerHeight || (map && map.getSize && map.getSize().y) || 800;
  const bottomUiHeightPx = gGetCarNavBottomUiHeight();
  if (typeof HikeMath !== 'undefined' && HikeMath.computeCarNavPadding) {
    return HikeMath.computeCarNavPadding({
      viewportHeight: vh,
      viewMode: m,
      bottomUiHeightPx,
      clearancePx: 44
    });
  }
  const frac = m === '2d' ? 0.52 : 0.58;
  return { top: Math.round(vh * frac), bottom: 0, left: 0, right: 0 };
}
function gSyncCarNavArrowMode(active) {
  if (!meMarker) return;
  const el = meMarker.getElement();
  if (active) {
    if (el) {
      el.classList.add('car-nav-marker');
      if (el.firstChild) el.firstChild.style.transform = '';
    }
    if (typeof meMarker.setAlignment === 'function') {
      meMarker.setAlignment({ pitchAlignment: 'map', rotationAlignment: 'map' });
    }
  } else {
    if (el) {
      el.classList.remove('car-nav-marker');
    }
    if (typeof meMarker.setAlignment === 'function') {
      meMarker.setAlignment({ pitchAlignment: 'viewport', rotationAlignment: 'viewport', rotation: 0 });
    }
  }
}
function gCarNavSyncArrowRotation(carBearingDeg) {
  if (!meMarker) return;
  gSyncCarNavArrowMode(true);
  if (typeof meMarker.setRotation === 'function') {
    meMarker.setRotation(carBearingDeg);
  }
}
function gCarNavTick() {
  if (!gIsCarNavActive() || !navState.gCarNavEngine) {
    gStopCarNavLoop();
    return;
  }
  const desiredPad = gGetCarNavPadding(navState.gCarNavViewMode);
  if (navState.gCarNavEngine.targetPaddingTop !== desiredPad.top) {
    navState.gCarNavEngine.targetPaddingTop = desiredPad.top;
    navState.gCarNavEngine._wasSettled = false;
  }
  const now = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const prevSettled = !!navState.gCarNavEngine._wasSettled;
  const frame = HikeMath.stepCarNavInterpolator(navState.gCarNavEngine, now);
  if (!frame) {
    gStopCarNavLoop();
    return;
  }
  navState.gCarNavFrameCount++;
  navState.gCarNavEngine._wasSettled = !!frame.settled;

  // Keep heading globals cleanly aligned to interpolated car bearing without spawning legacy hdgRaf
  navState.hdg = frame.bearing;
  navState.rot = frame.bearing;
  navState.rawHdg = frame.bearing;
  navState.hdgTgt = frame.bearing;
  navState.hdgAt = Date.now();

  const canDriveCam = !!(locLock && !navState.calOn && map && typeof map.jumpCarNavFrame === 'function');
  const padTop = frame.paddingTop != null ? Math.round(frame.paddingTop) : desiredPad.top;
  const curPadTop = map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : 0;
  const needUpdate = !frame.settled || !prevSettled || (canDriveCam && Math.abs(curPadTop - padTop) > 2);

  if (needUpdate) {
    // Smoothly glide HTML user location marker every frame at 60 FPS while moving/transitioning
    if (meMarker && Number.isFinite(frame.lat) && Number.isFinite(frame.lng)) {
      meMarker.setLatLng([frame.lat, frame.lng]);
    }

    // Unified single-jumpTo camera update when following (skips camera override while user manually pans)
    if (canDriveCam) {
      const manualZoomPaused = Date.now() < gAutoZoomPauseUntil;
      const liveZoom = map.getZoom();
      if (manualZoomPaused && Number.isFinite(liveZoom)) {
        navState.gCarNavEngine.zoom = liveZoom;
        navState.gCarNavEngine.targetZoom = liveZoom;
      }
      const desiredZoom = manualZoomPaused ? liveZoom : frame.zoom;
      map.jumpCarNavFrame({
        center: [frame.lat, frame.lng],
        bearing: mapRot ? frame.bearing : map.getBearing(),
        zoom: desiredZoom,
        pitch: frame.pitch,
        padding: { top: padTop, bottom: 0, left: 0, right: 0 },
        terrainWanted: navState.gCarNavViewMode === '3d'
      });
    }

    gCarNavSyncArrowRotation(frame.bearing);
    gSyncSmartLocBtn();
  }
  navState.gCarNavRafId = requestAnimationFrame(gCarNavTick);
}
function gStartCarNavLoop() {
  if (navState.gCarNavRafId) cancelAnimationFrame(navState.gCarNavRafId);
  navState.gCarNavFrameCount = 0;
  navState.gCarNavRafId = requestAnimationFrame(gCarNavTick);
}
function gCarNavOnGps(pos, autoZoomTarget) {
  if (!gIsCarNavActive() || !pos || !pos.coords) return;
  const c = pos.coords;
  const rt = navState.navT.rt;
  const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const prevLocked = navState.gCarNavEngine ? navState.gCarNavEngine.lockedBearing : navState.hdg;
  const snap = HikeMath.snapCarToRoute({
    pos: { lat: c.latitude, lng: c.longitude },
    routePts: rt.pts,
    cumD: rt.cumD,
    hintIdx: navState.navT.idx,
    prevSnapped: navState.gCarNavEngine ? navState.gCarNavEngine.snapped : false,
    headingDeg: (c.heading != null && !isNaN(c.heading) && c.heading >= 0) ? c.heading : null,
    speedMps: (c.speed != null && !isNaN(c.speed) && c.speed >= 0) ? c.speed : null,
    lastLockedBearingDeg: prevLocked
  });
  navState.gCarNavLastSnap = snap;
  navState.navT.idx = snap.idx;

  // Update accuracy circle on 1 Hz GPS ticks only (avoids 60 FPS GeoJSON source rebuilds)
  if (meCircle && snap.displayPos) {
    meCircle.setLatLng(snap.displayPos).setRadius(snap.snapped ? Math.min(c.accuracy || 15, 18) : (c.accuracy || 15));
  }

  if (!navState.gCarNavEngine) {
    const cfg = HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode);
    const pad = gGetCarNavPadding(navState.gCarNavViewMode);
    const curPadTop = map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : pad.top;
    navState.gCarNavEngine = HikeMath.createCarNavInterpolator({
      lat: snap.displayPos.lat,
      lng: snap.displayPos.lng,
      bearing: snap.displayBearing,
      zoom: autoZoomTarget != null ? autoZoomTarget : (cfg.startupZoom || 17.9),
      pitch: cfg.pitch,
      paddingTop: curPadTop,
      targetPaddingTop: pad.top,
      snapped: snap.snapped,
      nowMs: nowPerf
    });
    gSyncCarNavArrowMode(true);
    gStartCarNavLoop();
  } else {
    navState.gCarNavEngine._wasSettled = false;
    HikeMath.pushCarNavGpsTarget(navState.gCarNavEngine, {
      lat: snap.displayPos.lat,
      lng: snap.displayPos.lng,
      bearing: snap.displayBearing,
      lockedBearing: snap.lockedBearing,
      zoom: (autoZoomTarget != null && Date.now() >= gAutoZoomPauseUntil) ? autoZoomTarget : null,
      speedMps: (c.speed != null && !isNaN(c.speed) && c.speed >= 0) ? c.speed : null,
      snapped: snap.snapped,
      nowMs: nowPerf
    });
  }
}
function gCarNavResumeCamera() {
  if (!gIsCarNavActive() || !navState.gCarNavEngine) return;
  gCancelCarNavResume();
  gAutoZoomPauseUntil = 0;
  const cfg = HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode);
  const pad = gGetCarNavPadding(navState.gCarNavViewMode);
  const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const c = map && typeof map.getCenter === 'function' ? map.getCenter() : null;
  const curPadTop = map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : pad.top;
  const targetPt = navState.gCarNavLastSnap && navState.gCarNavLastSnap.displayPos
    ? navState.gCarNavLastSnap.displayPos
    : (me || (navState.navT && navState.navT.rt && navState.navT.rt.pts && navState.navT.rt.pts[0]));
  mapRot = true;
  locLock = true;
  setRotOrig(navState.gCarNavViewMode === '2d' ? 0.76 : 0.79);
  navState.gCarNavEngine._wasSettled = false;
  HikeMath.setCarNavInterpolatorTargets(navState.gCarNavEngine, {
    syncCamera: c ? {
      lat: c.lat,
      lng: c.lng,
      bearing: map.getBearing(),
      zoom: map.getZoom(),
      pitch: map._ml && map._ml.getPitch ? map._ml.getPitch() : cfg.pitch,
      paddingTop: curPadTop
    } : null,
    targetLat: targetPt ? targetPt.lat : navState.gCarNavEngine.targetLat,
    targetLng: targetPt ? targetPt.lng : navState.gCarNavEngine.targetLng,
    targetBearing: navState.gCarNavEngine.lockedBearing,
    targetPitch: cfg.pitch,
    targetPaddingTop: pad.top,
    durationMs: 420,
    nowMs: nowPerf
  });
  updRotLabel();
  gSyncSmartLocBtn();
  if (typeof gTickHud === 'function') gTickHud();
}
function gScheduleCarNavResume() {
  if (!gIsCarNavActive()) return;
  const pauseMs = (typeof HikeMath !== 'undefined' && HikeMath.CAR_AUTO_ZOOM_PAUSE_MS) ? HikeMath.CAR_AUTO_ZOOM_PAUSE_MS : 9000;
  gAutoZoomUntil = 0;
  gAutoZoomPauseUntil = Date.now() + pauseMs;
  gCancelCarNavResume();
  navState.gCarNavResumeTimer = setTimeout(() => {
    navState.gCarNavResumeTimer = null;
    if (!gIsCarNavActive()) return;
    if (typeof gOverlayBlocksStatus === 'function' && gOverlayBlocksStatus()) return;
    gCarNavResumeCamera();
  }, pauseMs);
}
function gToggleCarNavViewMode() {
  if (!gIsCarNavActive()) return;
  if (typeof gBeep === 'function') gBeep(true);
  const curCfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode)
    : { nextMode: navState.gCarNavViewMode === '2d' ? '3d' : '2d' };
  navState.gCarNavViewMode = curCfg.nextMode;
  const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(navState.gCarNavViewMode)
    : { mode: navState.gCarNavViewMode, pitch: navState.gCarNavViewMode === '2d' ? 0 : 62, terrainEnabled: navState.gCarNavViewMode !== '2d', headingUp: true, startupZoom: navState.gCarNavViewMode === '2d' ? 17.4 : 17.9 };
  const pad = gGetCarNavPadding(navState.gCarNavViewMode);
  mapRot = true;
  setRotOrig(navState.gCarNavViewMode === '2d' ? 0.76 : 0.79);
  gAutoZoomState = null;
  const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const manualZoomPaused = Date.now() < gAutoZoomPauseUntil;
  let nextZoom = null;
  if (!manualZoomPaused && typeof HikeMath !== 'undefined' && HikeMath.calcCarSpeedZoomTarget) {
    const hasSpd = typeof lastGpsSpeedMps !== 'undefined' && lastGpsSpeedMps != null && Number.isFinite(lastGpsSpeedMps) && lastGpsSpeedMps >= 0.8;
    const nt = navState.navT && navState.navT.lastTurn && navState.navT.lastTurn.idx >= 0 ? navState.navT.lastTurn : null;
    nextZoom = hasSpd
      ? HikeMath.calcCarSpeedZoomTarget(lastGpsSpeedMps * 3.6, nt ? nt.distM : null, nt ? nt.type : null, navState.gCarNavViewMode)
      : (cfg.startupZoom || (navState.gCarNavViewMode === '2d' ? 17.4 : 17.9));
  }
  if (navState.gCarNavEngine) {
    if (!locLock) {
      gCarNavResumeCamera();
    }
    navState.gCarNavEngine._wasSettled = false;
    HikeMath.setCarNavInterpolatorTargets(navState.gCarNavEngine, {
      targetPitch: cfg.pitch,
      targetPaddingTop: pad.top,
      targetZoom: nextZoom != null ? nextZoom : undefined,
      nowMs: nowPerf
    });
  } else if (map && typeof map.setCarNavCamera === 'function') {
    map.setCarNavCamera({
      center: locLock && me ? me : undefined,
      bearing: navState.hdg,
      zoom: nextZoom != null ? nextZoom : undefined,
      pitch: cfg.pitch,
      terrainEnabled: cfg.terrainEnabled,
      padding: { top: pad.top, bottom: 0, left: 0, right: 0 },
      duration: 380,
      animate: true
    });
  }
  gSyncCarViewBtn();
  updRotLabel();
  if (typeof gTickHud === 'function') gTickHud();
}
function gGetCarNavState() {
  const align = meMarker && typeof meMarker.getAlignment === 'function' ? meMarker.getAlignment() : { pitchAlignment: 'viewport', rotationAlignment: 'viewport', rotation: 0 };
  const mkEl = meMarker && typeof meMarker.getElement === 'function' ? meMarker.getElement() : null;
  const rect = mkEl ? mkEl.getBoundingClientRect() : null;
  const vh = window.innerHeight || 1;
  const markerYRatio = rect && rect.height > 0 ? +((rect.top + rect.height / 2) / vh).toFixed(3) : null;
  return {
    active: gIsCarNavActive(),
    rafRunning: !!navState.gCarNavRafId,
    frameCount: navState.gCarNavFrameCount,
    snapped: !!(navState.gCarNavEngine && navState.gCarNavEngine.snapped),
    lockedBearing: navState.gCarNavEngine ? +Number(navState.gCarNavEngine.lockedBearing || 0).toFixed(1) : 0,
    viewMode: navState.gCarNavViewMode,
    headingUp: !!mapRot,
    bearingDeg: map && typeof map.getBearing === 'function' ? +Number(map.getBearing()).toFixed(1) : 0,
    pitchDeg: map && map._ml && typeof map._ml.getPitch === 'function' ? +Number(map._ml.getPitch()).toFixed(1) : 0,
    paddingTop: map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : 0,
    bottomUiHeightPx: gGetCarNavBottomUiHeight(),
    terrainEnabled: !!(map && map._ml && typeof map._ml.getTerrain === 'function' && map._ml.getTerrain()),
    zoom: map && typeof map.getZoom === 'function' ? +Number(map.getZoom()).toFixed(2) : 0,
    autoZoomPaused: Date.now() < gAutoZoomPauseUntil,
    markerPitchAlignment: align.pitchAlignment,
    markerRotationAlignment: align.rotationAlignment,
    markerRotation: +Number(align.rotation || 0).toFixed(1),
    markerChildTransform: mkEl && mkEl.firstChild ? (mkEl.firstChild.style.transform || '') : '',
    markerCarClass: !!(mkEl && mkEl.classList.contains('car-nav-marker')),
    markerYRatio,
    settled: !!(navState.gCarNavEngine && navState.gCarNavEngine._wasSettled)
  };
}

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
  const setSlope = (sl) => {
    const el = $('navSlope'); if (!el) return;
    el.className = 'navSlope';
    if (!sl) { el.classList.add('hide'); el.textContent = ''; return; }
    const cls = sl.pct >= 12 ? 'slope-steep-up' : sl.pct >= 5 ? 'slope-up' : sl.pct <= -12 ? 'slope-steep-down' : sl.pct <= -5 ? 'slope-down' : '';
    if (cls) el.classList.add(cls);
    el.textContent = sl.arrow + ' ' + sl.label;
  };
  const renderReturnPointer = (ptr) => {
    const box = $('navTurn'), ico = $('navTurnIco'), dst = $('navTurnDist'), lBox = $('navLanes');
    if (!box || !ico || !dst) return;
    box.className = 'navTurn turn-return';
    if (lBox) { lBox.className = 'navLanes hide'; lBox.innerHTML = ''; }
    const navCard = $('nav');
    if (navCard) navCard.classList.remove('nav-approach', 'nav-imminent');
    if (!navState.navT.returnPtrOn || !ico.querySelector('.retPtrArrow')) {
      ico.innerHTML =
        '<svg class="retPtrSvg" viewBox="-30 -30 60 60" aria-hidden="true">' +
          '<circle r="26" fill="none" stroke="rgba(255,255,255,.34)" stroke-width="2.2" stroke-dasharray="4 4"/>' +
          '<g class="retPtrArrow" transform="rotate(' + ptr.rotDeg.toFixed(1) + ')">' +
            '<path d="M0-21L13.5 15L0 8.5L-13.5 15Z" fill="#ffffff"/>' +
          '</g>' +
        '</svg>';
      navState.navT.returnPtrOn = true;
    } else {
      const g = ico.querySelector('.retPtrArrow');
      if (g) g.setAttribute('transform', 'rotate(' + ptr.rotDeg.toFixed(1) + ')');
    }
    dst.textContent = HikeMath.fmtTurnDist(ptr.distM);
  };
  const renderTurn = (nt, atEnd, doneD = 0) => {
    const box = $('navTurn'), ico = $('navTurnIco'), dst = $('navTurnDist'), lBox = $('navLanes');
    if (!box || !ico || !dst) return;
    if (navState.navT) navState.navT.returnPtrOn = false;
    box.className = 'navTurn';
    const lg = HikeMath.selectActiveLaneGuidance({
      navProfile: navState.navT ? navState.navT.prof : '',
      atEnd,
      nextTurn: nt,
      turns: navState.navT && navState.navT.rt ? navState.navT.rt.turns : null,
      cumD: navState.navT && navState.navT.rt ? navState.navT.rt.cumD : null,
      doneD
    });
    if (lBox) {
      if (lg && Array.isArray(lg.lanes) && lg.lanes.length >= 2) {
        lBox.className = 'navLanes' + (lg.imminent ? ' lane-imminent' : '');
        lBox.innerHTML = lg.lanes.map(l =>
          '<div class="laneCell ' + (l.active ? 'active' : (l.valid ? 'valid' : 'off')) + '">' + laneSvg(l) + '</div>'
        ).join('');
      } else {
        lBox.className = 'navLanes hide';
        lBox.innerHTML = '';
      }
    }
    if ($('gPlaceSign') && $('gPlaceSign').classList.contains('on') && typeof gPositionPlaceSign === 'function') gPositionPlaceSign();
    const navCard = $('nav');
    if (navCard) navCard.classList.remove('nav-approach', 'nav-imminent');
    if (atEnd || !nt || nt.type === 'finish') {
      box.classList.add('turn-finish');
      ico.innerHTML = turnSvg('finish', 0);
      dst.textContent = atEnd ? '✓' : 'CILJ';
      return;
    }
    if (nt.urgency === 'imminent') {
      box.classList.add('turn-imminent');
      if (navCard) navCard.classList.add('nav-imminent');
    } else if (nt.urgency === 'approach') {
      box.classList.add('turn-approach');
      if (navCard) navCard.classList.add('nav-approach');
    }
    ico.innerHTML = turnSvg(nt.type, nt.exitNo, nt.exitAngleDeg);
    dst.textContent = HikeMath.fmtTurnDist(nt.distM);
  };
  const renderTrailEtaHtml = (etaDate, sunObj, hasFix) => {
    const sunDisp = HikeMath.buildTrailNavSunDisplay({
      etaMs: etaDate ? etaDate.getTime() : NaN,
      sunsetMs: sunObj && sunObj.ss ? sunObj.ss.getTime() : NaN,
      duskMs: sunObj && sunObj.dusk ? sunObj.dusk.getTime() : NaN,
      hasFix,
      fmtHm: ms => hm(new Date(ms))
    });
    const etaPart = hasFix && etaDate
      ? '<span class="etaAt">Dolazak <b>' + hm(etaDate) + '</b></span>'
      : '<span class="etaAt is-wait">Čekam GPS</span>';
    if (!sunDisp.text) return etaPart;
    const ico = (sunDisp.tone === 'danger' || sunDisp.tone === 'warn') ? '⚠ ' : '☾ ';
    return etaPart + '<span class="navSun tone-' + sunDisp.tone + '">' + ico + sunDisp.text + '</span>';
  };
  if (navState.navT.rt) {
    const rt = navState.navT.rt, pf = navState.navT.prof || 'trail', pi = HikeMath.getRouteProfile(pf);
    const estTotalMs = pf === 'car' && navState.navT.estMs ? navState.navT.estMs : HikeMath.calcRouteEtaMs({ distanceM: rt.totalD, ascentM: rt.remUp[0] || 0, profile: pf });
    if (!me) {
      $('nav').classList.remove('off-trail');
      const nt0 = HikeMath.getNextTurn(rt.turns, rt.cumD, 0, rt.totalD, pf);
      navState.navT.lastTurn = nt0;
      renderTurn(nt0, false, 0);
      const isFin0 = !nt0 || nt0.type === 'finish';
      const dest0 = HikeMath.buildNavDestinationTexts({
        atEnd: false,
        isFinishTurn: isFin0,
        hasFix: false,
        routeName: navState.navT.name,
        turnLabel: nt0 && nt0.idx >= 0 ? nt0.label : '',
        turnName: nt0 && nt0.idx >= 0 ? nt0.name : '',
        turnDistText: nt0 ? HikeMath.fmtTurnDist(nt0.distM) : '',
        remDistText: fmtD(rt.totalD)
      });
      $('navD').textContent = dest0.distMain;
      if ($('navDLbl')) $('navDLbl').textContent = dest0.distLbl;
      $('navB').textContent = pf === 'car' ? HikeMath.fmtDurationShort(estTotalMs) : '⏱ ' + HikeMath.fmtDurationShort(estTotalMs);
      if ($('navBLbl')) $('navBLbl').textContent = 'VOŽNJE';
      const sun0 = rt.pts && rt.pts[0] ? sunTimes(new Date(), rt.pts[0].lat, rt.pts[0].lng) : null;
      if ($('navEta')) $('navEta').innerHTML = renderTrailEtaHtml(null, sun0, false);
      if (pf === 'car') {
        if ($('navCarLbl')) $('navCarLbl').textContent = 'DOLAZAK';
        if ($('navCarTime')) { $('navCarTime').textContent = 'Čekam GPS…'; $('navCarTime').classList.add('is-wait'); }
        if ($('navCarWarn')) $('navCarWarn').textContent = '';
      }
      setSlope(pf !== 'car' && rt.hasAlt ? HikeMath.calcRouteSlopePct(rt.pts, rt.cumD, 0, 80) : null);
      if (pf === 'car') {
        $('navE').textContent = 'Profil: Auto';
      } else if (rt.hasAlt) {
        const s0 = rt.pts[0] && rt.pts[0].alt != null ? Math.round(rt.pts[0].alt) : null;
        $('navE').innerHTML = (s0 != null ? '<b class="curAlt">' + s0 + 'm</b> · ' : '') + '▲+' + Math.round(rt.remUp[0]) + 'm';
      } else {
        $('navE').textContent = 'Računam visine…';
      }
      if ($('navPct')) $('navPct').textContent = '0%';
      $('navN').textContent = dest0.footText;
      $('navProg').firstChild.style.width = '0%';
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
      renderReturnPointer(retPtr);
    } else {
      renderTurn(nt, atEnd, s.doneD);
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
    setSlope(slope);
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
  $('nav').classList.remove('off-trail');
  setSlope(null);
  if ($('navPct')) $('navPct').textContent = '';
  if (!me) {
    $('navD').textContent = '…';
    if ($('navDLbl')) $('navDLbl').textContent = 'ZRAČNO';
    $('navB').textContent = 'GPS…';
    const sunWait = navState.navT.ll ? sunTimes(new Date(), navState.navT.ll.lat, navState.navT.ll.lng) : null;
    if ($('navEta')) $('navEta').innerHTML = renderTrailEtaHtml(null, sunWait, false);
    $('navE').textContent = '';
    return;
  }
  const t = navState.navT.ll, d = dist(me, t), b = bearing(me, t), okH = Date.now() - navState.hdgAt < 8000, rel = okH ? b - navState.hdg : b;
  navState.navRot += (((rel - navState.navRot) % 360) + 540) % 360 - 180; $('navA').style.transform = 'rotate(' + navState.navRot + 'deg)'; navState.navLine.setLatLngs([me, t]);
  const msDir = (d / 1.1) * 1000, etaDir = new Date(Date.now() + msDir), sunDir = sunTimes(new Date(), me.lat, me.lng);
  const atDirEnd = d < 25;
  $('navD').textContent = atDirEnd ? 'Stigao si!' : fmtD(d);
  if ($('navDLbl')) $('navDLbl').textContent = atDirEnd ? '' : 'ZRAČNO';
  $('navB').textContent = atDirEnd ? '✓ Gotovo' : '⏱ ' + HikeMath.fmtDurationShort(msDir);
  if ($('navEta')) $('navEta').innerHTML = atDirEnd ? '' : renderTrailEtaHtml(etaDir, sunDir, true);
  $('navE').textContent = 'Azimut ' + brg(b) + (okH ? '' : ' · sjever gore');
  if (atDirEnd && !navState.navT.done) { navState.navT.done = true; playTurnBeep('done'); } }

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
