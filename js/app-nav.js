// ViaPeak — Compass (WMM-2025), Route Planner, Scale, Markers, Turn-by-Turn Nav, Sunset & SOS
/* ---------- Kompas, strelica, ladica ---------- */
let pickCb = null, routeEstMs = 0, MK = [], mkDraft = null, navT = null, navLine = null, navLineCasing = null, navSnapDot = null, navDot = null, navRot = 0, sunOff = 0, sosOn = false, lastFix = null, lastSave = 0;
let hdg = 0, hdgAt = 0, lastOri = 0, meAlt = null, meAcc = null, rPts = [], rSegs = [], busy = false;
const ARROW = L.divIcon({ className: '', iconSize: [36, 36], iconAnchor: [18, 18],
  html: '<svg class="arrow" viewBox="0 0 36 36" width="36" height="36"><path d="M18 3 L29 31 L18 24 L7 31 Z" fill="#d93025" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>' });
/* --- magnetna deklinacija (WMM-2025), radi offline --- */
const WMM = { e: 2025, g: [0,-29351.8,-1410.8,-2556.6,2951.1,1649.3,1361,-2404.1,1243.8,453.6,895,799.5,55.7,-281.1,12.1,-233.2,368.9,187.2,-138.7,-142,20.9,64.4,63.8,76.9,-115.7,-40.9,14.9,-60.7,79.5,-77,-8.8,59.3,15.8,2.5,-11.1,14.2,23.2,10.8,-17.5,2,-21.7,16.9,15,-16.8,0.9,4.6,7.8,3,-0.2,-2.5,-13.1,2.4,8.6,-8.7,-12.9,-1.3,-6.4,0.2,2,-1,-0.6,-0.9,1.5,0.9,-2.7,-3.9,2.9,-1.5,-2.5,2.4,-0.6,-0.1,-0.6,-0.1,1.1,-1,-0.2,2.6,-2,-0.2,0.3,1.2,-1.3,0.6,0.6,0.5,-0.1,-0.4,-0.2,-1.3,-0.7], h: [0,0,4545.4,0,-3133.6,-815.1,0,-56.6,237.5,-549.5,0,278.6,-133.9,212,-375.6,0,45.4,220.2,-122.9,43,106.1,0,-18.4,16.8,48.8,-59.8,10.9,72.7,0,-48.9,-14.4,-1,23.4,-7.4,-25.1,-2.3,0,7.1,-12.6,11.4,-9.7,12.7,0.7,-5.2,3.9,0,-24.8,12.2,8.3,-3.3,-5.2,7.2,-0.6,0.8,10,0,3.3,0,2.4,5.3,-9.1,0.4,-4.2,-3.8,0.9,-9.1,0,0,2.9,-0.6,0.2,0.5,-0.3,-1.2,-1.7,-2.9,-1.8,-2.3,0,-1.3,0.7,1,-1.4,0,0.6,-0.1,0.8,0.1,-1,0.1,0.2], sg: [0,12,9.7,-11.6,-5.2,-8,-1.3,-4.2,0.4,-15.6,-1.6,-2.4,-6,5.6,-7,0.6,1.4,0,0.6,2.2,0.9,-0.2,-0.4,0.9,1.2,-0.9,0.3,0.9,0,-0.1,-0.1,0.5,-0.1,-0.8,-0.8,0.8,-0.1,0.2,0,0.5,-0.1,0.3,0.2,0,0.2,0,-0.1,0.1,0.3,-0.3,0,0.3,-0.1,0.1,-0.1,0.1,0,0.1,0.1,0,-0.3,0,-0.1,-0.1,0,0,0,0,0,0,0,-0.1,0,0,-0.1,-0.1,-0.1,-0.1,0,0,0,0,0,0,0.1,0,0,0,-0.1,0,-0.1], sh: [0,0,-21.5,0,-27.7,-12.1,0,4,-0.3,-4.1,0,-1.1,4.1,1.6,-4.4,0,-0.5,2.2,0.4,1.7,1.9,0,0.3,-1.6,-0.4,0.9,0.7,0.9,0,0.6,0.5,-0.8,0,-1,0.6,-0.2,0,-0.2,0.5,-0.4,0.4,-0.5,-0.6,0.3,0.2,0,-0.3,0.3,-0.3,0.3,0.2,-0.1,-0.2,0.4,0.1,0,0,0,-0.2,0.1,-0.1,0.1,0,-0.1,0.2,0,0,0,0.1,0,0.1,0,0,0.1,0,0,0,0,0,0,0,-0.1,0.1,0,0,0,0,0,0,0,-0.1] };
function wmmDecl(lat, lng, date) {   // magnetna deklinacija (stepeni, istok +) po WMM-2025, radi offline
  const dt = date || new Date(), y = dt.getUTCFullYear(), dy = y + (dt - Date.UTC(y, 0, 1)) / (365 * 864e5) - WMM.e, N = 12, a = 6378.137, es = 0.00669437999014, re = 6371.2, R = Math.PI / 180;
  const sl = Math.sin(lat * R), cl = Math.cos(lat * R), rc = a / Math.sqrt(1 - es * sl * sl), xp = rc * cl, zp = rc * (1 - es) * sl, r = Math.hypot(xp, zp), pg = Math.asin(zp / r), x = Math.sin(pg), z = Math.sqrt((1 - x) * (1 + x));
  const P = [1], dP = [0], q = [1];
  for (let n = 1; n <= N; n++) for (let m = 0; m <= n; m++) { const i = n * (n + 1) / 2 + m;
    if (n === m) { const i1 = (n - 1) * n / 2 + m - 1; P[i] = z * P[i1]; dP[i] = z * dP[i1] + x * P[i1]; }
    else if (n === 1 && m === 0) { P[i] = x * P[0]; dP[i] = x * dP[0] - z * P[0]; }
    else { const i1 = (n - 2) * (n - 1) / 2 + m, i2 = (n - 1) * n / 2 + m; if (m > n - 2) { P[i] = x * P[i2]; dP[i] = x * dP[i2] - z * P[i2]; } else { const k = ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3)); P[i] = x * P[i2] - k * P[i1]; dP[i] = x * dP[i2] - z * P[i2] - k * dP[i1]; } } }
  for (let n = 1; n <= N; n++) { let i = n * (n + 1) / 2; q[i] = q[(n - 1) * n / 2] * (2 * n - 1) / n; for (let m = 1; m <= n; m++) { i = n * (n + 1) / 2 + m; q[i] = q[i - 1] * Math.sqrt((n - m + 1) * (m === 1 ? 2 : 1) / (n + m)); } }
  let bx = 0, by = 0, bz = 0; const lam = lng * R;
  for (let n = 1; n <= N; n++) { const rp = Math.pow(re / r, n + 2); for (let m = 0; m <= n; m++) { const i = n * (n + 1) / 2 + m, g = WMM.g[i] + dy * WMM.sg[i], h = WMM.h[i] + dy * WMM.sh[i], c = Math.cos(m * lam), s = Math.sin(m * lam), p = P[i] * q[i], d = -dP[i] * q[i];
    bz -= rp * (g * c + h * s) * (n + 1) * p; by += rp * (g * s - h * c) * m * p; bx -= rp * (g * c + h * s) * d; } }
  by /= Math.cos(pg); const psi = pg - lat * R, X = bx * Math.cos(psi) - bz * Math.sin(psi); return Math.atan2(by, X) / R; }
let rot = 0, rawHdg = 0, rawRot = 0, hdgOff = 0, calOn = false, gotOri = false, hasAbs = false;
let declOn = true, declDeg = wmmDecl(44.2, 17.9), rawBuf = [], lastBeta = 0, gpsMode = false, walk = null, aimSd = null;
let calDone = false, calSavedOff = null, calTarget = null, calLine = null, calPin = null, calSunSt = null, calSkyAligned = false, calInitOff = 0, driftDeg = null, sensAcc = null, gpsDiff = 0, gpsBadN = 0, dragHoldUntil = 0;
try { hdgOff = parseFloat(localStorage.getItem('hike_hdgOff')) || 0; declOn = localStorage.getItem('hike_decl') !== '0';
  if (hdgOff && declOn && localStorage.getItem('hike_declv') !== '1') { hdgOff = Math.round((((hdgOff - declDeg + 540) % 360) - 180) * 10) / 10; localStorage.setItem('hike_hdgOff', String(hdgOff)); }   // stara korekcija je već sadržavala deklinaciju
  localStorage.setItem('hike_declv', '1'); if (hdgOff) { calDone = true; calSavedOff = hdgOff; } } catch (e) {}
let lastCrDeg = 0, lastTileRotDeg = 0, hdgTgt = 0, hdgRaf = 0, hdgTs = 0, lastHdgTxt = -1, mapRotAnimUntil = 0;
function applyMapRot(smooth = false) {
  clearTimeout(rotSnapT);
  if (map && typeof map.isManualRotating === 'function' && map.isManualRotating()) return;
  if (mapRot) {
    const d = (((-hdg - mapRotDeg) % 360) + 540) % 360 - 180;
    mapRotDeg += d; mapAng = rad(mapRotDeg);
    map.setBearing(hdg, smooth);
  } else {
    mapRotDeg = 0; mapAng = 0; lastCrDeg = 0;
    map.setBearing(0, smooth);
    if (!locLock || calOn) setRotOrig(0.5);
  }
}
function setMapRot(on) {
  mapRot = !!on; if (mapRot) compassListen();
  updRotLabel();
  if (mapRot && !calOn) { setRotOrig(0.68); if (me) { locLock = true; centerOnMe(map.getZoom(), false); } }
  else if (calOn) setRotOrig(0.5);
  applyMapRot(true);
}
window.gReleaseCompassBearingLock = function () {
  clearTimeout(rotSnapT);
  if (map && typeof map.clearPendingBearing === 'function') map.clearPendingBearing();
  if (!mapRot) return;
  mapRot = false;
  mapRotDeg = 0; mapAng = 0; lastCrDeg = 0;
  updRotLabel();
};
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
window.gAlignNorth = function () {
  clearTimeout(rotSnapT);
  if (typeof gBeep === 'function') gBeep(true);
  const plan = (typeof HikeMath !== 'undefined' && typeof HikeMath.computeNorthAlignState === 'function')
    ? HikeMath.computeNorthAlignState({ locLock: !!locLock, follow: !!(typeof follow !== 'undefined' && follow), mapRot: !!mapRot }, { duration: 300 })
    : { easeToOpts: { bearing: 0, duration: 300 }, nextMapRot: false };
  if (map && typeof map.clearPendingBearing === 'function') map.clearPendingBearing();
  if (mapRot) {
    mapRot = plan.nextMapRot;
    mapRotDeg = 0; mapAng = 0; lastCrDeg = 0;
    updRotLabel();
  }
  if (map && typeof map.alignNorth === 'function') {
    map.alignNorth(plan.easeToOpts.duration);
  } else if (map && map._ml && typeof map._ml.easeTo === 'function') {
    map._ml.easeTo(plan.easeToOpts);
  }
  gSyncNorthBtn();
  if (typeof gTickHud === 'function') gTickHud();
};
const CAL_HINT = 'Strelice ◄► poravnavaju kompas po 1°, OK sprema, NAZAD izlazi.';
const norm180 = a => ((((a + 180) % 360) + 360) % 360) - 180;
const fmtSign = n => (n > 0 ? '+' : '') + Math.round(n) + '°';
let gCalPillHidePerm = false;
let gCalPillHideSess = false;
try { gCalPillHidePerm = localStorage.getItem('hike_cal_pill_hide') === '1'; } catch (e) {}

function updCalPill() {
  const pill = $('calPill'), txt = $('calPillT'); if (!pill) return;
  const st = (typeof HikeMath !== 'undefined' && HikeMath.computeCompassPillState)
    ? HikeMath.computeCompassPillState({
        mapRot,
        calOn,
        calDone,
        driftDeg,
        sensAcc,
        dismissedPermanently: gCalPillHidePerm,
        dismissedSession: gCalPillHideSess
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
    gCalPillHidePerm = true;
    try { localStorage.setItem('hike_cal_pill_hide', '1'); } catch (e) {}
  } else {
    gCalPillHideSess = true;
  }
  sheet();
  updCalPill();
  if (typeof gTickHud === 'function') gTickHud();
}

function gToggleCalPillReminder() {
  gCalPillHidePerm = !gCalPillHidePerm;
  if (!gCalPillHidePerm) gCalPillHideSess = false;
  try { localStorage.setItem('hike_cal_pill_hide', gCalPillHidePerm ? '1' : '0'); } catch (e) {}
  updCalPill();
}

function gOpenCompassAlignPrompt() {
  const sky = typeof gSkyOpts === 'function' ? gSkyOpts() : { opts: [], isDay: true };
  const skySub = sky.opts && sky.opts.length
    ? (sky.isDay ? 'Dan · ' : 'Noć · ') + sky.opts.map(o => o.lbl).join(' / ')
    : 'Dostupno kada je vedro nebo';
  const intro = driftDeg != null
    ? 'Senzor kompasa odstupa ' + fmtSign(driftDeg) + '. Izaberi način poravnanja:'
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

window.gOpenCompassAlignPrompt = gOpenCompassAlignPrompt;
window.gStartStandardCompassCal = gStartStandardCompassCal;
window.gStartWalkCompassCal = gStartWalkCompassCal;
window.gStartSkyCompassCal = gStartSkyCompassCal;
window.gDismissCalPill = gDismissCalPill;
window.gToggleCalPillReminder = gToggleCalPillReminder;
function calErr() {
  if (calTarget != null) return ((hdg - calTarget + 540) % 360) - 180;
  if (calSavedOff != null) return ((hdgOff - calSavedOff + 540) % 360) - 180;
  return null;
}
function updCalMeta() {
  const b = $('calBadge'), v = $('calVal'), sg = $('sight');
  const err = calErr();
  if (b && v) {
    let ok = false, txt = '';
    if (calTarget != null && calSunSt) {
      const nm = { sun: 'Sunce', shadow: 'Sjena', moon: 'Mjesec', polaris: 'Sjevernjača' }[calSunSt.shadow] || 'Cilj';
      const e = Math.round(err);
      ok = !!calSkyAligned;
      if (ok) {
        txt = '✓ Karta je poravnata (' + nm + ' ' + Math.round(calTarget) + '° · korekcija ' + fmtSign(hdgOff) + ')';
      } else if (gotOri && !gpsMode) {
        txt = nm + ' ' + Math.round(calTarget) + '° · kompas ' + Math.round(hdg) + '° (odstupanje ' + fmtSign(e) + ')';
      } else {
        txt = nm + ' ' + Math.round(calTarget) + '° · usmjeri vrh telefona i klikni Poravnaj';
      }
    } else if (calTarget != null) {
      const e = Math.round(err);
      ok = Math.abs(e) <= 2;
      txt = ok ? 'Karta je poravnata' : 'Cilj je ' + Math.abs(e) + '° ' + (e > 0 ? 'ulijevo' : 'udesno');
    } else if (calSavedOff != null && calDone) {
      const e = Math.round(err);
      ok = Math.abs(e) <= 2;
      txt = ok ? 'Karta je poravnata' : 'Pomjereno ' + Math.abs(e) + '° ' + (e > 0 ? 'udesno' : 'ulijevo');
    } else {
      ok = false;
      txt = hdgOff ? 'Zakrenuto ' + Math.abs(hdgOff) + '° ' + (hdgOff > 0 ? 'udesno' : 'ulijevo') : 'Okreni kartu da se poklopi';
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
let lastNavHdg = 0;
function renderHdg() {
  const rDeg = Math.round(hdg) % 360;
  if (rDeg !== lastHdgTxt) {
    lastHdgTxt = rDeg;
    const ht = $('gHdgTop');
    if (ht && (gotOri || gpsMode)) ht.textContent = brg(hdg);
  }
  if (mapRot) applyMapRot(false);
  const el = meMarker && meMarker.getElement();
  if (el && el.firstChild && !(typeof gIsCarNavActive === 'function' && gIsCarNavActive())) {
    const b = map && typeof map.getBearing === 'function' ? map.getBearing() : 0;
    const arrowDeg = mapRot ? (hdg - b) : (rot - b);
    el.firstChild.style.transform = 'rotate(' + arrowDeg.toFixed(2) + 'deg)';
  }
  if (gRadProt) updateProtractorHeading();
  if (navT) {
    if (navT.returnPtrOn && typeof updateTrailReturnArrow === 'function') updateTrailReturnArrow();
    const now = Date.now();
    if (now - lastNavHdg > 140) { lastNavHdg = now; navUpdate(); }
  }
  if (calOn) updCalMeta();
}
map.on('rotate', () => {
  gSyncSmartLocBtn();
  const el = meMarker && meMarker.getElement();
  if (el && el.firstChild && !(typeof gIsCarNavActive === 'function' && gIsCarNavActive())) {
    const b = map && typeof map.getBearing === 'function' ? map.getBearing() : 0;
    const arrowDeg = mapRot ? (hdg - b) : (rot - b);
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
  const dt = hdgTs ? Math.min(50, Math.max(4, ts - hdgTs)) : 16;
  hdgTs = ts;
  const err = norm180(hdgTgt - hdg), aErr = Math.abs(err);
  if (aErr < 0.06) {
    rot += err; hdg = ((rot % 360) + 360) % 360;
    renderHdg(); hdgRaf = 0; hdgTs = 0; return;
  }
  const tau = aErr < 3 ? 260 : Math.max(70, 260 - (aErr - 3) * 10.5);
  const k = 1 - Math.exp(-dt / tau);
  rot += err * k; hdg = ((rot % 360) + 360) % 360;
  renderHdg();
  hdgRaf = requestAnimationFrame(hdgStep);
}
function applyHdg(snap = false) {
  hdgAt = Date.now();
  hdgTgt = HikeMath.applyCompassHeading({ rawHeadingDeg: rawHdg, hdgOff, declDeg, declOn, gpsMode });
  if (snap) {
    if (hdgRaf) { cancelAnimationFrame(hdgRaf); hdgRaf = 0; hdgTs = 0; }
    const d = norm180(hdgTgt - hdg);
    rot += d; hdg = ((rot % 360) + 360) % 360;
    renderHdg(); return;
  }
  if (!hdgRaf) { hdgTs = 0; hdgRaf = requestAnimationFrame(hdgStep); }
}
function checkGpsDrift(gpsH) {
  const diff = norm180(gpsH - hdg);
  gpsDiff = gpsBadN || driftDeg != null ? norm180(gpsDiff + norm180(diff - gpsDiff) * 0.35) : diff;
  if (Math.abs(gpsDiff) >= 18) {
    if (++gpsBadN >= 4) { driftDeg = Math.round(gpsDiff); updCalPill(); updCalMeta(); }
  } else {
    gpsBadN = 0;
    if (driftDeg != null && Math.abs(gpsDiff) < 10) { driftDeg = null; updCalPill(); updCalMeta(); }
  }
}
function setHdg(h, snap = false) {
  if (Date.now() < dragHoldUntil) return;
  rawHdg = ((h % 360) + 360) % 360;
  applyHdg(snap);
  if (typeof gHorizOnHeading === 'function') gHorizOnHeading(hdg);
}
const DIAL_STEP = 8;
let dialSync = false, lastDialDeg = hdgOff, tickCtx = null;
function unlockTick() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!tickCtx) tickCtx = new AC();
    if (tickCtx.state === 'suspended') tickCtx.resume().catch(() => {});
    return tickCtx;
  } catch (e) { return null; }
}
addEventListener('pointerdown', () => { unlockTick(); }, { passive: true, once: true });
function calTick(major) {
  try {
    const ctx = unlockTick(); if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(major ? 1550 : 1150, t);
    o.frequency.exponentialRampToValueAtTime(major ? 420 : 320, t + 0.014);
    g.gain.setValueAtTime(major ? 0.09 : 0.055, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.016);
    if (navigator.vibrate) navigator.vibrate(major ? 7 : 3);
  } catch (e) {}
}
let navSoundOn = true;
try { navSoundOn = localStorage.getItem('hike_navSound') !== '0'; } catch (e) {}
function syncNavMuteUi() {
  const b = $('navMuteBtn'); if (!b) return;
  b.innerHTML = navSoundOn
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.5a9 9 0 0 1 0 13"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>';
  b.classList.toggle('muted', !navSoundOn);
  b.dataset.sound = navSoundOn ? 'on' : 'off';
  b.setAttribute('aria-label', navSoundOn ? 'Zvuk skretanja uključen' : 'Zvuk skretanja utišan');
}
function toggleNavSound() {
  navSoundOn = !navSoundOn;
  try { localStorage.setItem('hike_navSound', navSoundOn ? '1' : '0'); } catch (e) {}
  syncNavMuteUi();
  if (navSoundOn) playTurnBeep('pre');
}
function playTurnBeep(kind) {
  const pat = HikeMath.getNavSoundPattern(kind);
  if (!pat) return;
  if (navigator.vibrate && pat.vibrate && (navSoundOn || pat.vibrateWhenMuted)) {
    try { navigator.vibrate(pat.vibrate); } catch (e) {}
  }
  if (!navSoundOn) return;
  try {
    const ctx = unlockTick(); if (!ctx) return;
    const fire = () => {
      try {
        const t0 = ctx.currentTime + 0.01;
        for (let i = 0; i < pat.tones.length; i++) {
          const tn = pat.tones[i];
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.type = tn.type || 'triangle';
          o.frequency.setValueAtTime(tn.freq, t0 + tn.startOff);
          g.gain.setValueAtTime(0.0001, t0 + tn.startOff);
          g.gain.linearRampToValueAtTime(tn.gain, t0 + tn.startOff + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0008, t0 + tn.startOff + tn.dur);
          o.connect(g); g.connect(ctx.destination);
          o.start(t0 + tn.startOff); o.stop(t0 + tn.startOff + tn.dur + 0.015);
        }
      } catch (e) {}
    };
    if (ctx.state === 'suspended') ctx.resume().then(fire).catch(() => {});
    else fire();
  } catch (e) {}
}
function turnSvg(type, exitNo, exitAngleDeg) {
  const s = 'fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"';
  switch (type) {
    case 'left':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M18 24V12H7"/><path d="M11.5 7.5L6.5 12L11.5 16.5"/></svg>';
    case 'right':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M10 24V12H21"/><path d="M16.5 7.5L21.5 12L16.5 16.5"/></svg>';
    case 'slight-left':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M16.5 24V15.5L8.5 7.5"/><path d="M8.5 13.5V7.5H14.5"/></svg>';
    case 'slight-right':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M11.5 24V15.5L19.5 7.5"/><path d="M13.5 7.5H19.5V13.5"/></svg>';
    case 'sharp-left':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M18.5 24V8.5L7.5 18"/><path d="M7.5 12.2V18H13.3"/></svg>';
    case 'sharp-right':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M9.5 24V8.5L20.5 18"/><path d="M14.7 18H20.5V12.2"/></svg>';
    case 'keep-left':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M14 24V14.5L20.5 8" opacity=".32"/><path d="M14 24V14.5L7.5 8"/><path d="M7.5 13.5V8H13"/></svg>';
    case 'keep-right':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M14 24V14.5L7.5 8" opacity=".32"/><path d="M14 24V14.5L20.5 8"/><path d="M15 8H20.5V13.5"/></svg>';
    case 'uturn':
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M19 24V11a5 5 0 0 0-10 0v9"/><path d="M5.2 16.2L9 20.5L12.8 16.2"/></svg>';
    case 'roundabout': {
      const rb = HikeMath.buildRoundaboutIconSpec(exitNo, exitAngleDeg);
      return '<svg viewBox="0 0 28 28" ' + s + '>' +
        '<circle cx="' + rb.cx + '" cy="' + rb.cy + '" r="' + rb.r + '" stroke-width="2.1" opacity=".28"/>' +
        '<path d="' + rb.entryPath + '" stroke-width="2.4"/>' +
        '<path d="' + rb.arcPath + '" stroke-width="2.6"/>' +
        '<path d="' + rb.stemPath + '" stroke-width="2.4"/>' +
        '<path d="' + rb.headPath + '" stroke-width="2.2"/>' +
        '<text x="' + rb.cx + '" y="' + (rb.cy + 3.1) + '" text-anchor="middle" fill="currentColor" stroke="none" font-size="9" font-weight="800" font-family="ui-monospace,Menlo,monospace">' + rb.exitNo + '</text>' +
      '</svg>';
    }
    case 'finish':
      return '<svg viewBox="0 0 28 28" ' + s + '><circle cx="14" cy="14" r="8.5" stroke-width="2.4"/><circle cx="14" cy="14" r="3.4" fill="currentColor" stroke="none"/></svg>';
    default:
      return '<svg viewBox="0 0 28 28" ' + s + '><path d="M14 24V6"/><path d="M9 11L14 6L19 11"/></svg>';
  }
}
function laneSvg(lane) {
  const paths = {
    straight: '<path d="M12 21V4.5"/><path d="M8.6 8.1L12 4.3L15.4 8.1"/>',
    left: '<path d="M12 21V11.5H4.8"/><path d="M8.1 8.2L4.6 11.5L8.1 14.8"/>',
    right: '<path d="M12 21V11.5H19.2"/><path d="M15.9 8.2L19.4 11.5L15.9 14.8"/>',
    'slight-left': '<path d="M12 21V13.4L6.6 6.6"/><path d="M6.5 11.1L6.4 6.4L10.9 7.5"/>',
    'slight-right': '<path d="M12 21V13.4L17.4 6.6"/><path d="M13.1 7.5L17.6 6.4L17.5 11.1"/>',
    'sharp-left': '<path d="M12 21V10.4L5.2 16.5"/><path d="M5.4 12.2L5 16.7L9.5 16.6"/>',
    'sharp-right': '<path d="M12 21V10.4L18.8 16.5"/><path d="M14.5 16.6L19 16.7L18.6 12.2"/>',
    uturn: '<path d="M15.5 21V10a3.5 3.5 0 0 0-7 0v6.2"/><path d="M5.7 13.6L8.5 16.8L11.3 13.6"/>'
  };
  const inds = Array.isArray(lane && lane.indications) && lane.indications.length ? lane.indications : ['straight'];
  const validInd = lane && lane.valid ? (lane.validIndication && inds.includes(lane.validIndication) ? lane.validIndication : null) : null;
  const dim = [], hi = [];
  for (let i = 0; i < inds.length; i++) {
    const k = inds[i], p = paths[k] || paths.straight;
    const isHi = !!(lane && lane.valid && (!validInd || validInd === k));
    (isHi ? hi : dim).push(p);
  }
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (dim.length ? '<g stroke-width="2.1" opacity=".28">' + dim.join('') + '</g>' : '') +
    (hi.length ? '<g stroke-width="2.55" opacity="1">' + hi.join('') + '</g>' : '') +
  '</svg>';
}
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
  dialSync = true; lastDialDeg = Math.round(hdgOff);
  w.scrollLeft = (hdgOff + 180) * DIAL_STEP;
  requestAnimationFrame(() => { dialSync = false; });
}
function setHdgOff(v, fromRef = false, fromDial = false, snapHdg = false) {
  hdgOff = norm180(fromDial ? Math.round(v) : Math.round(v * 10) / 10);
  if (fromRef) { calDone = true; calSavedOff = hdgOff; driftDeg = null; gpsDiff = 0; gpsBadN = 0; }
  try { localStorage.setItem('hike_hdgOff', String(hdgOff)); } catch (e) {}
  if (!fromDial) syncCalDial();
  updRotLabel(); applyHdg(fromDial || snapHdg);
}
function calReset() {
  calDone = false; calSavedOff = null; calTarget = null; calSkyAligned = false; driftDeg = null; gpsDiff = 0; gpsBadN = 0; walk = null;
  if (calLine) { map.removeLayer(calLine); calLine = null; } if (calPin) { map.removeLayer(calPin); calPin = null; } calSunSt = null;
  syncCalSkyUi();
  setHdgOff(0, false, false, true);
  $('calHint').textContent = 'Vraćeno na početni kompas telefona.';
}
const declTerm = () => declOn ? declDeg : 0;
function cmean(a) { let sn = 0, cs = 0; a.forEach(x => { sn += Math.sin(rad(x)); cs += Math.cos(rad(x)); }); const n = a.length || 1; return { m: (deg(Math.atan2(sn, cs)) + 360) % 360, sd: deg(Math.sqrt(-2 * Math.log(Math.max(Math.hypot(sn, cs) / n, 1e-6)))) }; }
function rawAim() {   // sirovi smjer telefona = prosjek posljednje ~1 s (ili zadnje očitanje ako je telefon miran)
  const t = Date.now(), b = rawBuf.filter(x => t - x[0] < 1000); if (b.length < 3) { aimSd = null; return rawHdg; } const r = cmean(b.map(x => x[1])); aimSd = r.sd; return r.m; }
const aimNote = () => aimSd == null ? '' : ' · stabilnost ±' + aimSd.toFixed(1) + '°' + (aimSd > 4 ? ' (drži telefon mirnije)' : '');
function updDecl() { const p = me || map.getCenter(), d = wmmDecl(p.lat, p.lng); if (Math.abs(d - declDeg) > 0.02) { declDeg = d; applyHdg(); } updDeclBtn(); }
function updDeclBtn() { const b = $('bDecl'); if (b) b.textContent = 'Dekl. ' + (declDeg >= 0 ? '+' : '−') + Math.abs(declDeg).toFixed(1).replace('.', ',') + '° ' + (declOn ? '✓' : '✗'); }
function toggleDecl() { declOn = !declOn; try { localStorage.setItem('hike_decl', declOn ? '1' : '0'); } catch (e) {}
  if (calDone) { hdgOff = norm180(Math.round((hdgOff + (declOn ? -declDeg : declDeg)) * 10) / 10); calSavedOff = hdgOff; try { localStorage.setItem('hike_hdgOff', String(hdgOff)); } catch (e) {} syncCalDial(); updRotLabel(); }
  updDeclBtn(); applyHdg();
  $('calHint').textContent = (declOn ? 'Deklinacija uključena (' + fmtSign(declDeg) + ' ovdje).' : 'Deklinacija isključena (sirov smjer telefona).') + (calDone ? ' Postojeće poravnanje je sačuvano.' : ''); }
map.on('moveend', () => { if (!me) updDecl(); }); updDeclBtn();
function calAlignTo(p) {
  if (!me) { $('calHint').textContent = 'Za poravnanje po objektu treba GPS pozicija – izađi na otvoreno.'; return; }
  if (!gotOri || gpsMode || Date.now() - lastOri > 10000) { $('calHint').textContent = 'Kompas telefona još ne šalje podatke – uključi kompas ili pomjeri telefon u osmicu (∞).'; return; }
  const d = dist(me, p), tb = bearing(me, p), exp = deg(Math.atan((meAcc || 10) / d));
  if (d < 150) { $('calHint').textContent = 'Objekat je preblizu (' + fmtD(d) + '). Izaberi nešto dalje od 500 m.'; return; }
  map.panTo(me, { animate: false }); calTarget = tb;
  if (calLine) map.removeLayer(calLine);
  calLine = L.polyline([me, p], { color: '#6b8f4e', weight: 2.5, dashArray: '5 5', opacity: .9 }).addTo(map);
  const aim = rawAim(); if (aimSd != null && aimSd > 12) { $('calHint').textContent = 'Telefon se pomjera (±' + Math.round(aimSd) + '°) – umiri ruku na 1 sekundu pa dodirni ponovo.'; return; }
  const off = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: tb, rawHeadingDeg: aim, declDeg, declOn });
  setHdgOff(off, true, false, true);
  $('calHint').textContent = '✓ Poravnano prema mjestu (' + fmtD(d) + ', ' + brg(tb) + '). Očekivana greška ≈ ±' + exp.toFixed(1) + '°' + aimNote() + '. Pritisni „Gotovo“.';
  const f = L.circleMarker(p, { radius: 13, color: '#6b8f4e', weight: 2.5, fill: false }).addTo(map);
  setTimeout(() => map.removeLayer(f), 1400);
}
function calWalk() {
  if (!me) { $('calHint').textContent = 'Za poravnanje po hodanju treba GPS pozicija – izađi na otvoreno.'; return; }
  walk = { g: [], r: [], t0: Date.now() }; $('calHint').textContent = 'Hodaj ravno naprijed (brže od ~5 km/h), telefon vodoravno s vrhom prema naprijed… (0/8)'; }
function walkSample(c) {
  if (Date.now() - walk.t0 > 60000) { walk = null; $('calHint').textContent = 'Poravnanje po hodanju je isteklo. Pokušaj na ravnom dijelu puta.'; return; }
  if (c.heading == null || isNaN(c.heading) || c.speed == null || c.speed < 1.2 || (c.accuracy != null && c.accuracy > 25) || Date.now() - lastOri > 5000) return;
  walk.g.push(c.heading); walk.r.push(rawAim()); if (walk.g.length > 8) { walk.g.shift(); walk.r.shift(); }
  if (walk.g.length < 8) { $('calHint').textContent = 'Hodaj ravno naprijed… (' + walk.g.length + '/8)'; return; }
  const G = cmean(walk.g), Rw = cmean(walk.r);
  if (G.sd > 8 || Rw.sd > 8) { $('calHint').textContent = 'Hodaj ravnije i drži telefon mirno… (rasipanje ±' + Math.round(Math.max(G.sd, Rw.sd)) + '°)'; return; }
  calTarget = null;
  const off = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: G.m, rawHeadingDeg: Rw.m, declDeg, declOn });
  setHdgOff(off, true, false, true); walk = null;
  $('calHint').textContent = '✓ Poravnano po hodanju (smjer ' + brg(G.m) + ', ±' + G.sd.toFixed(1) + '°). Pritisni „Gotovo“.'; }
const sunAzPos = (lat, lng, dt) => HikeMath.calcSunPosition(lat, lng, dt);
const moonAzPos = (lat, lng, dt) => HikeMath.calcMoonPosition(lat, lng, dt);
const polarisAzPos = (lat, lng, dt) => HikeMath.calcPolarisPosition(lat, lng, dt);
function drawSunRay(ref, az, kind) {
  if (calLine) { map.removeLayer(calLine); calLine = null; }
  if (calPin) { map.removeLayer(calPin); calPin = null; }
  const modeK = kind === true ? 'shadow' : kind === false ? 'sun' : kind;
  calSunSt = { ref, az, shadow: modeK };
  const z = map.getZoom(), p0 = map.project(ref, z), ar = rad(az), dx = Math.sin(ar), dy = -Math.cos(ar);
  const pFar = map.unproject(p0.add([dx * 900, dy * 900]), z);
  const pBadge = map.unproject(p0.add([dx * 130, dy * 130]), z);
  const cfg = {
    sun: { col: '#ff9f1c', dash: null, cls: '', lbl: '☀ SUNCE ' + Math.round(az) + '°' },
    shadow: { col: '#cbd5e1', dash: '8 6', cls: ' sh', lbl: '◐ SJENA ' + Math.round(az) + '°' },
    moon: { col: '#00d4ff', dash: null, cls: ' mn', lbl: '☾ MJESEC ' + Math.round(az) + '°' },
    polaris: { col: '#4ade80', dash: null, cls: ' pl', lbl: '★ SJEVERNJAČA 0°' }
  }[modeK] || { col: '#ff9f1c', dash: null, cls: '', lbl: Math.round(az) + '°' };
  calLine = L.layerGroup([
    L.polyline([ref, pFar], { color: '#101214', weight: 8.5, dashArray: cfg.dash, opacity: .9 }),
    L.polyline([ref, pFar], { color: cfg.col, weight: 4.5, dashArray: cfg.dash, opacity: 1 })
  ]).addTo(map);
  calPin = L.marker(pBadge, { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: '<div class="sunPin' + cfg.cls + '">' + cfg.lbl + '</div>' }) }).addTo(map);
}
function syncCalSkyUi() {
  const act = $('calSkyAct'), btn = $('calAlignSkyBtn'), optsEl = $('calSkyOpts');
  if (act && btn) {
    if (calOn && calSunSt) {
      const labels = {
        sun: '☀ Poravnaj prema Suncu',
        shadow: '◐ Poravnaj po sjeni',
        moon: '☾ Poravnaj prema Mjesecu',
        polaris: '★ Poravnaj prema Sjevernjači'
      };
      btn.textContent = calSkyAligned ? '✓ Poravnano — klikni opet za novo' : (labels[calSunSt.shadow] || 'Poravnaj prema cilju');
      btn.classList.toggle('done', !!calSkyAligned);
      act.style.display = 'flex';
    } else {
      act.style.display = 'none';
    }
  }
  if (optsEl) {
    if (calOn && calSunSt && gSkyList.length > 1) {
      optsEl.style.display = 'flex';
      optsEl.innerHTML = gSkyList.map((o, i) =>
        '<button type="button" class="' + (i === gSkyIdx ? 'on' : '') + '" onclick="calSky(' + i + ')">' + esc(o.lbl) + '</button>'
      ).join('');
    } else {
      optsEl.style.display = 'none';
      optsEl.innerHTML = '';
    }
  }
}
async function calAlignSky() {
  if (!calSunSt || calTarget == null) return;
  if (!oriOn) await compassListen();
  if (!calOn || !calSunSt || calTarget == null) return;
  if (!gotOri || gpsMode || Date.now() - lastOri > 10000) {
    $('calHint').textContent = 'Kompas telefona još ne šalje podatke — pomjeri telefon u osmicu (∞) ili uključi dozvolu senzora pa pokušaj opet.';
    return;
  }
  const ref = me || calSunSt.ref || map.getCenter();
  const now = new Date();
  let az = calTarget;
  if (calSunSt.shadow === 'sun') az = sunAzPos(ref.lat, ref.lng, now).az;
  else if (calSunSt.shadow === 'shadow') az = HikeMath.normAngle360(sunAzPos(ref.lat, ref.lng, now).az + 180);
  else if (calSunSt.shadow === 'moon') az = moonAzPos(ref.lat, ref.lng, now).az;
  else if (calSunSt.shadow === 'polaris') az = polarisAzPos(ref.lat, ref.lng, now).az;
  calTarget = az;
  const aim = rawAim();
  if (aimSd != null && aimSd > 22) {
    $('calHint').textContent = 'Telefon se pomjera (±' + Math.round(aimSd) + '°) — umiri vrh telefona prema cilju na 1 sekundu pa klikni Poravnaj opet.';
    return;
  }
  const off = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: az, rawHeadingDeg: aim, declDeg, declOn });
  calSkyAligned = true;
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, calSunSt.shadow);
  setHdgOff(off, true, false, true);
  if (typeof calTick === 'function') calTick(true);
  const nm = { sun: 'Suncu', shadow: 'sjeni', moon: 'Mjesecu', polaris: 'Sjevernjači' }[calSunSt.shadow] || 'cilju';
  $('calHint').textContent = '✓ Karta je poravnata prema ' + nm + ' (' + Math.round(az) + '°, korekcija ' + fmtSign(off) + ')' + aimNote() + '. Klikni „Gotovo“.';
  syncCalSkyUi();
  updCalMeta();
}
function syncSkyListFor(kind) {
  const { opts } = gSkyOpts();
  gSkyList = opts;
  const idx = opts.findIndex(o => o.k === kind);
  if (idx >= 0) gSkyIdx = idx;
}
function calMoon() {
  const ref = me || map.getCenter(), m = moonAzPos(ref.lat, ref.lng, new Date());
  if (m.alt < -1) { $('calHint').textContent = 'Mjesec je trenutno ispod horizonta (' + Math.round(m.alt) + '°) — koristi Sjevernjaču ili objekat na mapi.'; return; }
  if (m.alt > 68) { $('calHint').textContent = 'Mjesec je previsoko (' + Math.round(m.alt) + '°) za tačno nišanjenje — koristi Sjevernjaču.'; return; }
  const az = m.az; calTarget = az; calSkyAligned = false;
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
  const p = polarisAzPos(ref.lat, ref.lng, new Date()), az = p.az; calTarget = az; calSkyAligned = false;
  syncSkyListFor('polaris');
  map.panTo(ref, { animate: false });
  drawSunRay(ref, az, 'polaris');
  syncCalSkyUi();
  updCalMeta();
  $('calHint').textContent = '1. Usmjeri vrh telefona pravo prema Sjevernjači (0°, visina ' + Math.round(p.alt) + '°). 2. Klikni „Poravnaj prema Sjevernjači“ — karta će se sama okrenuti.';
}
let gSkyList = [], gSkyIdx = 0;
function gSkyOpts() {
  const ref = me || map.getCenter();
  return HikeMath.getSkyCalibrationOptions(ref.lat, ref.lng, new Date());
}
function calSky(idx = 0) {
  const { opts } = gSkyOpts();
  gSkyList = opts;
  if (!opts.length) { $('calHint').textContent = 'Trenutno nijedno nebesko tijelo nije pogodno – koristi objekat na mapi ili ◄►.'; syncCalSkyUi(); return; }
  gSkyIdx = ((idx % opts.length) + opts.length) % opts.length;
  const cur = opts[gSkyIdx];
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
  const az = HikeMath.normAngle360(s.az + (shadow ? 180 : 0)); calTarget = az; calSkyAligned = false;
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
  calOn = on == null ? !calOn : !!on;
  if (calOn) {
    if (typeof gTerrain3dIsActive === 'function' && gTerrain3dIsActive() && typeof gTerrain3dExit === 'function') {
      gTerrain3dExit(true, true);
    }
    calInitOff = hdgOff;
    calSkyAligned = false;
    sheet(); closeSearch(); $('ip').style.display = 'none'; $('nav').style.display = 'none';
    setRotOrig(0.5); compassListen(); if (!mapRot) setMapRot(true);
    if (me) map.setView(me, map.getZoom(), { animate: false, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    else if (map.clearFollowPadding) map.clearFollowPadding();
    $('calHint').textContent = (typeof gTouchMode !== 'undefined' && gTouchMode) ? 'Povuci skalu, dodirni objekat na karti ili koristi −1° / +1°.' : CAL_HINT;
  } else {
    if (me && locLock) { setRotOrig(0.68); centerOnMe(map.getZoom(), false); }
    else if (mapRot) { setRotOrig(0.68); }
    if (info.textContent.trim()) $('ip').style.display = 'block';
    if (navT) $('nav').style.display = 'flex';
    const wasAligned = calSkyAligned || Math.abs(hdgOff - calInitOff) >= 0.5 || (calTarget != null && !calSunSt && Math.abs(calErr()) <= 4);
    if (calLine) { map.removeLayer(calLine); calLine = null; } if (calPin) { map.removeLayer(calPin); calPin = null; } calSunSt = null;
    walk = null;
    calTarget = null;
    calSkyAligned = false;
    if (wasAligned) { calDone = true; calSavedOff = hdgOff; driftDeg = null; }
  }
  $('sight').style.display = calOn ? 'block' : 'none';
  $('calBar').style.display = calOn ? 'block' : 'none';
  syncCalSkyUi();
  if (calOn) { initCalDial(); requestAnimationFrame(() => syncCalDial()); }
  updRotLabel();
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
}
(() => {
  const w = $('calWheel');
  w.addEventListener('scroll', () => {
    if (dialSync || !calOn) return;
    const v = Math.max(-180, Math.min(180, Math.round(w.scrollLeft / DIAL_STEP) - 180));
    if (v !== lastDialDeg) {
      lastDialDeg = v; dragHoldUntil = Date.now() + 1200;
      if (!calSunSt) calTarget = null;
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
updRotLabel(); if (hdgOff) applyHdg(true);
let oriOn = false, oriListenAt = 0, hasWebkitOri = false, usingRelOri = false;
function oriEvt(e) { let h = null;
  if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) hasWebkitOri = true;
  if (e.type === 'deviceorientationabsolute' && e.alpha != null) {
    if (!hasAbs && usingRelOri) { rawBuf = []; usingRelOri = false; }
    hasAbs = true;
  } else if (hasAbs && e.webkitCompassHeading == null) return;
  if (e.webkitCompassAccuracy != null) { sensAcc = e.webkitCompassAccuracy; updCalPill(); if (e.webkitCompassAccuracy < 0) return; }
  const scrAng = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) {
    h = HikeMath.normAngle360(e.webkitCompassHeading + scrAng);
  } else if ((e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null) {
    if (usingRelOri) { rawBuf = []; usingRelOri = false; }
    h = HikeMath.calcDeviceOrientationHeading({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, screenAngle: scrAng });
  } else if (!hasAbs && !hasWebkitOri && e.alpha != null && oriListenAt > 0 && (Date.now() - oriListenAt) > 900) {
    usingRelOri = true;
    h = HikeMath.calcDeviceOrientationHeading({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, screenAngle: scrAng });
  }
  if (h == null) return;
  rawBuf.push([Date.now(), h]); if (rawBuf.length > 60) rawBuf.shift(); if (e.beta != null) lastBeta = e.beta;
  if (navT && navT.rt && navT.prof === 'car') return;
  gpsMode = false; const first = !gotOri; gotOri = true; lastOri = Date.now(); setHdg(h, first); }
async function compassListen() {
  if (oriOn) return;
  try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return; } catch (e) { return; }
  oriOn = true; oriListenAt = Date.now(); addEventListener('deviceorientationabsolute', oriEvt, true); addEventListener('deviceorientation', oriEvt, true); }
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
let rtProfVal = 'trail', routeDestName = '', routeViaMode = false, gRouteTapBlockUntil = 0;
try { const sp = localStorage.getItem('hike_rtProf'); if (['trail', 'foot', 'car'].includes(sp)) rtProfVal = sp; } catch (e) {}
function rtProfNext(recalc = false) {
  const list = HikeMath.ROUTE_PROFILES;
  const idx = list.findIndex(p => p.id === rtProfVal);
  rtProfVal = list[(idx + 1) % list.length].id;
  try { localStorage.setItem('hike_rtProf', rtProfVal); } catch (e) {}
  if (recalc && rPts.length >= 2) routeRecalcAll();
}
async function routeRecalcAll() {
  if (busy || rPts.length < 2) return;
  busy = true; rSegs = [];
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  const pf = rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(rPts.length);
  info.innerHTML = '<i>Preračunavam rutu (' + pi.icon + ' ' + pi.short + ')…</i>';
  for (let i = 1; i < rPts.length; i++) {
    const alts = await routeSegAlts(rPts[i - 1], rPts[i], pf, wantAlts);
    if (!alts || !alts.length) { busy = false; info.textContent = 'Ruta za profil „' + pi.short + '“ nije nađena.'; return; }
    rSegs.push({ pts: alts[0].pts, d: alts[0].d, durSec: alts[0].durSec, ms: alts[0].ms, prof: pf, direct: !!alts[0].direct, turns: alts[0].turns || [], via: alts[0].via || '', alts: wantAlts && alts.length > 1 ? alts : null, altIdx: 0 });
  }
  busy = false; routeDraw(); routeInfo(); setTimeout(routeFitMap, 60);
}
async function routeSegAlts(a, b, pf, wantAlts = true, headingDeg = null) {
  const directFallback = () => [HikeMath.buildDirectSegment(a, b, pf)];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return directFallback();

  const fetchWithTimeout = (url, init, ms) => {
    const c = new AbortController(), tm = setTimeout(() => c.abort(), ms || 8500);
    return fetch(url, Object.assign({}, init || {}, { signal: c.signal })).finally(() => clearTimeout(tm));
  };

  const valhalla = async (targetPf) => {
    const queryValhalla = async (relaxedFilter) => {
      const body = HikeMath.buildValhallaRequest(a, b, targetPf, { wantAlts, headingDeg, relaxedFilter });
      return fetchWithTimeout('https://valhalla1.openstreetmap.de/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }, 9000);
    };
    let r = await queryValhalla(false);
    if (!r.ok && targetPf === 'car') {
      // Fallback without motorway/tunnel arrival filter if pin is directly on a highway/rest stop
      r = await queryValhalla(true);
    }
    if (!r.ok) throw 0;
    const j = await r.json();
    let parsed = [];
    if (j && Array.isArray(j.routes) && j.routes.length) {
      // Valhalla OSRM-formatted response (car profile: includes real OSM turn-lane guidance!)
      parsed = j.routes
        .filter(rt => rt && rt.geometry && Array.isArray(rt.legs) && rt.legs.length)
        .map(rt => {
          const pts = HikeMath.decodePolyline6(rt.geometry);
          const d = Math.round(Number(rt.distance) || 0) || stats(pts).d;
          const durSec = Number.isFinite(Number(rt.duration)) ? Number(rt.duration) : null;
          const ms = HikeMath.calcRouteEtaMs({ distanceM: d, profile: targetPf, routerDurationSec: targetPf === 'car' ? durSec : null });
          const turns = HikeMath.parseOsrmTurns(rt.legs, pts);
          const steps = rt.legs.flatMap(lg => (lg && Array.isArray(lg.steps) ? lg.steps : []));
          const roadNames = steps.flatMap(st => [st && st.ref, st && st.name].filter(v => typeof v === 'string' && v.trim()));
          const unnamedTurns = steps.filter(st => {
            const m = st && st.maneuver;
            if (!m) return false;
            const mt = String(m.type || '').toLowerCase();
            const md = String(m.modifier || '').toLowerCase();
            if (mt !== 'turn' && mt !== 'end of road') return false;
            if (md === 'straight' || !md) return false;
            return !(st.name && st.name.trim()) && !(st.ref && st.ref.trim());
          }).length;
          const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
          const hasHighway = steps.some(st => /\b(A\d|M-\d|E\s?\d)/i.test((st && st.ref) || ''));
          return { pts, d, up: 0, dn: 0, durSec: targetPf === 'car' ? durSec : null, ms, prof: targetPf, turns, unnamedTurns, via, hasHighway, engine: 'valhalla' };
        });
    } else {
      const trips = [j && j.trip, ...((j && j.alternates) || []).map(x => x && x.trip)].filter(t => t && t.legs && t.legs[0] && t.legs[0].shape);
      parsed = trips.map(t => {
        const leg = t.legs[0];
        const pts = HikeMath.decodePolyline6(leg.shape);
        const d = Math.round(((t.summary && Number(t.summary.length)) || 0) * 1000) || stats(pts).d;
        const durSec = t.summary && Number.isFinite(Number(t.summary.time)) ? Number(t.summary.time) : null;
        const ms = HikeMath.calcRouteEtaMs({ distanceM: d, profile: targetPf, routerDurationSec: targetPf === 'car' ? durSec : null });
        const turns = HikeMath.parseValhallaTurns(t.legs, pts);
        const man = Array.isArray(leg.maneuvers) ? leg.maneuvers : [];
        const roadNames = man.flatMap(m => (m && Array.isArray(m.street_names) ? m.street_names : []));
        const unnamedTurns = man.filter(m => m && [9, 10, 11, 14, 15, 16].includes(Number(m.type)) && (!Array.isArray(m.street_names) || !m.street_names.length)).length;
        const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
        const hasHighway = !!(t.summary && t.summary.has_highway);
        return { pts, d, up: 0, dn: 0, durSec: targetPf === 'car' ? durSec : null, ms, prof: targetPf, turns, unnamedTurns, via, hasHighway, engine: 'valhalla' };
      });
    }
    if (!parsed.length) throw 0;
    const ranked = HikeMath.rankRouteAlternatives(parsed, targetPf);
    if (!ranked.length) throw 0;
    return ranked;
  };

  const brouterProfile = async (bProf, targetPf, idx) => {
    const r = await fetchWithTimeout(
      'https://brouter.de/brouter?lonlats=' + a.lng + ',' + a.lat + '|' + b.lng + ',' + b.lat + '&profile=' + bProf + '&alternativeidx=' + idx + '&format=geojson&turnInstructionMode=3',
      null, 8500
    );
    if (!r.ok) throw 0;
    const f = (await r.json()).features[0];
    const pts = f.geometry.coordinates.map(x => ({ lat: x[1], lng: x[0], alt: x[2] }));
    const d = +f.properties['track-length'] || stats(pts).d;
    const [up, dn] = asc(pts.map(p => p.alt));
    const durSec = targetPf === 'car' && f.properties['total-time'] ? Number(f.properties['total-time']) : null;
    const ms = HikeMath.calcRouteEtaMs({ distanceM: d, ascentM: up, profile: targetPf, routerDurationSec: durSec });
    const turns = HikeMath.parseBrouterTurns(f.properties && f.properties.voicehints, pts);
    return { pts, d, up, dn, durSec, ms, prof: targetPf, turns, via: '', engine: 'brouter' };
  };

  const osm = (k, targetPf) => async () => {
    const r = await fetchWithTimeout(
      'https://routing.openstreetmap.de/routed-' + k + '/route/v1/driving/' + a.lng + ',' + a.lat + ';' + b.lng + ',' + b.lat + '?overview=full&geometries=geojson&steps=true&alternatives=' + (wantAlts ? 'true' : 'false'),
      null, 8500
    );
    if (!r.ok) throw 0;
    const j = await r.json();
    const routes = (j.routes || []).slice(0, wantAlts ? 3 : 1);
    if (!routes.length) throw 0;
    const parsed = routes.map(o => {
      const pts = o.geometry.coordinates.map(x => ({ lat: x[1], lng: x[0], alt: null }));
      const ms = HikeMath.calcRouteEtaMs({ distanceM: o.distance, profile: targetPf, routerDurationSec: targetPf === 'car' ? o.duration : null });
      const turns = HikeMath.parseOsrmTurns(o.legs, pts);
      const roadNames = (o.legs || []).flatMap(l => (l.steps || []).flatMap(s => [s.ref, s.name].filter(Boolean)));
      const via = targetPf === 'car' ? HikeMath.extractRouteCorridorLabel(roadNames) : '';
      return { pts, d: o.distance, up: 0, dn: 0, durSec: targetPf === 'car' ? o.duration : null, ms, prof: targetPf, turns, via, engine: 'osrm' };
    });
    const ranked = HikeMath.rankRouteAlternatives(parsed, targetPf);
    if (!ranked.length) throw 0;
    return ranked;
  };

  if (pf === 'trail') {
    const idxs = wantAlts ? [0, 1, 2] : [0];
    const res = await Promise.allSettled(idxs.map(idx => brouterProfile('hiking-mountain', 'trail', idx)));
    const raw = res.filter(x => x.status === 'fulfilled' && x.value && x.value.pts.length > 1).map(x => x.value);
    const ranked = HikeMath.rankRouteAlternatives(raw, 'trail');
    if (ranked.length) return ranked;
    try { return await valhalla('trail'); } catch (e) {}
    try { return await osm('foot', 'foot')(); } catch (e) { return directFallback(); }
  }

  if (pf === 'car') {
    try { return await valhalla('car'); } catch (e) {}
    try { return await osm('car', 'car')(); } catch (e) {}
    try {
      const bCar = await brouterProfile('car-fast', 'car', 0);
      if (bCar && bCar.pts && bCar.pts.length > 1) return [bCar];
    } catch (e) {}
    return directFallback();
  }

  // pf === 'foot'
  try { return await valhalla('foot'); } catch (e) {}
  try { return await osm('foot', 'foot')(); } catch (e) { return directFallback(); }
}
let gRouteKeepFocus = null;
function routeFitMap() {
  const ll = [];
  rPts.forEach(p => ll.push([p.lat, p.lng]));
  rSegs.forEach(s => {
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
  const seg = rSegs[rSegs.length - 1];
  if (!seg || !seg.alts || !seg.alts[idx]) return;
  const al = seg.alts[idx];
  seg.altIdx = idx; seg.pts = al.pts; seg.d = al.d; seg.durSec = al.durSec; seg.ms = al.ms; seg.direct = !!al.direct; seg.turns = al.turns || []; seg.via = al.via || '';
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 550;
  if (fromMap) { gRouteTapBlockUntil = Date.now() + 350; if (typeof gBeep === 'function') gBeep(true); }
  gRouteKeepFocus = idx;
  routeDraw(); routeInfo();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}
function routeDraw() { tools.clearLayers();
  const multiSeg = rSegs.length > 1;
  rSegs.forEach((s, segI) => {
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
        if (routeViaMode) return;
        L.DomEvent.stopPropagation(e);
        gRouteTapBlockUntil = Date.now() + 350;
        const dockOpen = $('ip').style.display === 'block' && $('ip').classList.contains('route-dock');
        if (!dockOpen) { if (typeof gBeep === 'function') gBeep(true); routeInfo(); }
      });
    const m = s.direct ? L.latLng((s.pts[0].lat + s.pts[s.pts.length - 1].lat) / 2, (s.pts[0].lng + s.pts[s.pts.length - 1].lng) / 2) : s.pts[s.pts.length >> 1];
    if (m) label([m.lat, m.lng], (s.direct ? 'Zračno · ' : showAlts ? '#' + ((s.altIdx || 0) + 1) + ' · ' : '') + fmtD(s.d));
  });
  rPts.forEach((p, i) => {
    const isPtSnap = typeof gSnapRtIdx !== 'undefined' && gSnapRtIdx === i;
    const lbl = String.fromCharCode(65 + (i % 26));
    const onPtTap = e => {
      if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
      L.DomEvent.stopPropagation(e);
      gRouteTapBlockUntil = Date.now() + 350;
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
  if (busy) return;
  routeViaMode = false;
  rPts.push(p);
  if (rPts.length > 2) routeDestName = '';
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 650;
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(rPts.length);
  if (!wantAlts && rSegs.length > 0) rSegs.forEach(s => { s.alts = null; s.altIdx = 0; });
  routeDraw();
  if (rPts.length < 2) { info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); syncWakeLock(); return; }
  const pf = rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const liveDriveHdg = pf === 'car' && rPts.length === 2 && me && dist(me, rPts[0]) < 35 && meCourse != null && (Date.now() - meCourseAt < 15000) ? meCourse : null;
  busy = true; const myTok = ++token; info.innerHTML = '<i>Tražim rute (' + pi.icon + ' ' + pi.short + ')…</i>';
  const alts = await routeSegAlts(rPts[rPts.length - 2], p, pf, wantAlts, liveDriveHdg); busy = false;
  if (myTok !== token || mode !== 'route' || rPts.length < 2) return;
  if (!alts || !alts.length) { rPts.pop(); routeDraw(); info.textContent = 'Ruta nije nađena.'; return; }
  rSegs.push({ pts: alts[0].pts, d: alts[0].d, durSec: alts[0].durSec, ms: alts[0].ms, prof: pf, direct: !!alts[0].direct, turns: alts[0].turns || [], via: alts[0].via || '', alts: wantAlts && alts.length > 1 ? alts : null, altIdx: 0 });
  routeDraw(); routeInfo(); syncWakeLock();
  setTimeout(routeFitMap, 60);
}
function routeStartVia() {
  if (busy || rPts.length < 2) return;
  token++;
  mode = 'route';
  locLock = false;
  routeViaMode = true;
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
  if (busy) return;
  if (rPts.length < 2) { routeViaMode = false; return routeAdd(p); }
  const insRes = HikeMath.insertRouteWaypoint(rPts, p, true);
  const prevPts = rPts.slice(), prevSegs = rSegs.slice();
  const ins = insRes.insertedIdx, segIdx = insRes.replaceSegIdx;
  routeViaMode = false;
  rPts = insRes.pts;
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 650;
  rSegs.forEach(s => { s.alts = null; s.altIdx = 0; });
  routeDraw();
  const pf = rtProfVal, pi = HikeMath.getRouteProfile(pf);
  busy = true; const myTok = ++token; info.innerHTML = '<i>Ubacujem međutačku (' + pi.icon + ' ' + pi.short + ')…</i>';
  const [alts1, alts2] = await Promise.all([
    routeSegAlts(rPts[ins - 1], p, pf, false),
    routeSegAlts(p, rPts[ins + 1], pf, false)
  ]);
  busy = false;
  if (myTok !== token || mode !== 'route' || rPts.length < 2) return;
  if (!alts1 || !alts1.length || !alts2 || !alts2.length) {
    rPts = prevPts; rSegs = prevSegs; routeDraw(); routeInfo();
    const fm = $('rtFootMsg'); if (fm) fm.textContent = 'Međutačka nije mogla biti povezana';
    return;
  }
  const mkSeg = al => ({ pts: al.pts, d: al.d, durSec: al.durSec, ms: al.ms, prof: pf, direct: !!al.direct, turns: al.turns || [], via: al.via || '', alts: null, altIdx: 0 });
  rSegs.splice(segIdx, 1, mkSeg(alts1[0]), mkSeg(alts2[0]));
  routeDraw(); routeInfo(); syncWakeLock();
  setTimeout(routeFitMap, 60);
}
function routePtDelAsk(idx) {
  if (!rPts[idx]) return;
  const lbl = String.fromCharCode(65 + (idx % 26));
  sheet('<b>Obrisati tačku ' + lbl + '?</b><div class="kv">Želite li obrisati tačku <b>' + lbl + '</b> (' + fmtLL(rPts[idx]) + ') iz planirane rute?</div>' +
    '<div class="row"><button class="red" onclick="routePtDelYes(' + idx + ')">Da, obriši</button>' +
    '<button class="gray" onclick="sheet();gUpdateCross();gTickHud()">Ne, odustani</button></div>');
}
async function routePtDelYes(idx) {
  sheet();
  if (typeof gSnapRtIdx !== 'undefined') gSnapRtIdx = null;
  if (typeof gSnapAltIdx !== 'undefined') gSnapAltIdx = null;
  if (typeof gSnapRouteOpen !== 'undefined') gSnapRouteOpen = false;
  if (typeof gSnapCool !== 'undefined') gSnapCool = Date.now() + 550;
  if (idx < 0 || idx >= rPts.length) { gUpdateCross(); gTickHud(); return; }
  if (rPts.length === 1) {
    rPts = []; rSegs = []; routeDraw(); info.innerHTML = ''; prof.style.display = 'none';
    $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
    gUpdateCross(); gTickHud(); return;
  }
  if (idx === rPts.length - 1) {
    rPts.pop(); rSegs.pop(); routeDraw();
    if (rSegs.length) routeInfo(); else { info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock'); }
    gUpdateCross(); gTickHud(); return;
  }
  if (idx === 0) {
    rPts.shift(); rSegs.shift(); routeDraw();
    if (rSegs.length) routeInfo(); else { info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock'); }
    gUpdateCross(); gTickHud(); return;
  }
  rPts.splice(idx, 1); rSegs.splice(idx - 1, 2);
  routeDraw();
  const pf = rtProfVal;
  const wantAlts = HikeMath.shouldOfferRouteAlternatives(rPts.length);
  busy = true; const myTok = ++token; info.innerHTML = '<i>Preračunavam dionicu…</i>';
  const alts = await routeSegAlts(rPts[idx - 1], rPts[idx], pf, wantAlts); busy = false;
  if (myTok !== token || mode !== 'route' || rPts.length < 2) return;
  if (alts && alts.length) {
    rSegs.splice(idx - 1, 0, { pts: alts[0].pts, d: alts[0].d, durSec: alts[0].durSec, ms: alts[0].ms, prof: pf, direct: !!alts[0].direct, turns: alts[0].turns || [], via: alts[0].via || '', alts: wantAlts && alts.length > 1 ? alts : null, altIdx: 0 });
    routeDraw(); routeInfo(); setTimeout(routeFitMap, 60);
  } else {
    rPts = rPts.slice(0, idx); rSegs = rSegs.slice(0, Math.max(0, idx - 1));
    routeDraw();
    if (rSegs.length) routeInfo(); else { info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock'); }
  }
  gUpdateCross(); gTickHud();
}
async function routeInfo() {
  if (rPts.length < 2 || !rSegs.length) return;
  routeViaMode = false;
  if (typeof gSnapRtIdx !== 'undefined' && gSnapRtIdx !== null) { gSnapRtIdx = null; routeDraw(); }
  if (typeof gSnapAltIdx !== 'undefined' && gSnapAltIdx !== null) { gSnapAltIdx = null; routeDraw(); }
  if (typeof gSnapRouteOpen !== 'undefined' && gSnapRouteOpen) { gSnapRouteOpen = false; routeDraw(); }
  const all = rSegs.flatMap(s => s.pts), d = rSegs.reduce((a, s) => a + s.d, 0), a = rPts[0], b = rPts[rPts.length - 1];
  const lastSeg = rSegs[rSegs.length - 1], selIdx = lastSeg ? (lastSeg.altIdx || 0) : 0;
  const pf = (lastSeg && lastSeg.prof) || rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const alts = rSegs.length === 1 && lastSeg && lastSeg.alts && lastSeg.alts.length > 1 ? lastSeg.alts : null;
  const totalDurSec = rSegs.every(s => s.durSec != null) ? rSegs.reduce((acc, s) => acc + s.durSec, 0) : null;
  const altBtns = alts
    ? '<div class="rtAlts' + (alts.length === 2 ? ' c2' : '') + '">' + alts.map((al, i) => {
        const lbl = pf === 'car' ? (al.via ? esc(al.via) : 'Put ' + (i + 1)) : 'Staza ' + (i + 1);
        return '<button class="rtAlt' + (i === selIdx ? ' rtSel' : '') + '" onclick="routePickAlt(' + i + ')"><span>' + (i === 0 ? '★ ' : '') + lbl + '</span><small>' + fmtD(al.d) + (pf === 'car' ? ' · ' + HikeMath.fmtDurationShort(al.ms) : al.up ? ' · +' + Math.round(al.up) + 'm' : '') + '</small></button>';
      }).join('') + '</div>' : '';
  const actBtns = '<div class="rtActPrimary"><button class="rtGo" onclick="navFollowRoute()">▶ Prati</button><button class="rtVia" onclick="routeStartVia()">＋ Međutačka</button></div>' +
    '<div class="rtAct"><button class="gray" id="bRtSave" onclick="routeSave()">Spremi</button><button class="gray" onclick="routeExportGpx()">GPX</button><button class="gray" onclick="rtProfNext(true)">' + pi.icon + ' ' + pi.short + ' ↻</button></div>';
  const hasDirect = rSegs.some(s => s.direct);
  const nextPtLbl = String.fromCharCode(65 + (rPts.length % 26));
  const foot = '<div class="rtFoot"><span>' + (gTouchMode ? (alts ? 'Dodirni stazu · ili NAZAD → ' + nextPtLbl : 'NAZAD mapa → dodaj ' + nextPtLbl + ', ' + String.fromCharCode(65 + ((rPts.length + 1) % 26)) + '…') : '◀▶ Izbor · OK Potvrdi') + '</span><span id="rtFootMsg">' + (rPts.length > 2 ? rPts.length + ' tačaka · NAZAD → ' + nextPtLbl : 'NAZAD → ' + nextPtLbl) + '</span></div>';
  const lastPtLbl = String.fromCharCode(65 + ((rPts.length - 1) % 26));
  const destTag = routeDestName ? (rPts.length > 2 ? 'A→' + lastPtLbl + ' · ' : '') + '→ ' + esc(routeDestName) + ' · ' : (rPts.length > 2 ? 'A→' + lastPtLbl + ' · ' : '');
  const renderDock = (statsHtml) => '<div class="rtDock">' +
    '<div class="rtHd"><span class="rtDist">' + pi.icon + ' ' + fmtD(d) + '</span><span class="rtMeta">' + destTag + (hasDirect ? 'OFFLINE · ' : alts ? (selIdx + 1) + '/' + alts.length + ' · ' : '') + brg(bearing(a, b)) + '</span><button class="rtUndo" onclick="routePtDelAsk(' + (rPts.length - 1) + ')" title="Obriši tačku ' + lastPtLbl + '">↩ ' + lastPtLbl + '</button></div>' +
    '<div class="rtStats">' + statsHtml + '</div>' +
    altBtns + actBtns + foot + '</div>';
  const my = ++token;
  if (pf === 'car' || hasDirect) {
    const h = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf, routerDurationSec: pf === 'car' ? totalDurSec : null });
    routeEstMs = h;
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
    if (my !== token || rPts.length < 2 || !rSegs.length) return;
  }
  if (!el) {
    const h = HikeMath.calcRouteEtaMs({ distanceM: d, profile: pf }); routeEstMs = h;
    info.innerHTML = renderDock('<span>⏱ <b>≈ ' + HikeMath.fmtDurationShort(h) + '</b></span><span>Zračno: <b>' + fmtD(dist(a, b)) + '</b></span>');
    return;
  }
  const [up, dn] = asc(el), h = HikeMath.calcRouteEtaMs({ distanceM: d, ascentM: up, profile: pf }); routeEstMs = h;
  info.innerHTML = renderDock('<span>▲ <b>+' + Math.round(up) + ' m</b></span><span>▼ <b>−' + Math.round(dn) + ' m</b></span><span>⏱ <b>≈ ' + HikeMath.fmtDurationShort(h) + '</b></span>');
  drawProfile(el, d);
}
async function routeSave() {
  const pf = (rSegs[0] && rSegs[0].prof) || rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const nm = routeDestName
    ? pi.short + ' → ' + routeDestName
    : pi.short + ' ' + new Date().toLocaleDateString() + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const t = { id: 'trk' + Date.now(), name: nm, pts: rSegs.flatMap(s => s.pts), turns: HikeMath.mergeSegmentTurns(rSegs), date: Date.now(), prof: pf, estMs: routeEstMs || null };
  await dbSet('tracks', t.id, t); trackCache[t.id] = t;
  const fm = $('rtFootMsg');
  if (fm) { fm.textContent = '✓ Spremljeno u Rute'; fm.classList.add('rtSaved'); }
  else info.innerHTML += '<br>✓ Spremljeno u Rute.';
}
function routeExportGpx() {
  if (!rSegs.length) return;
  const pf = (rSegs[0] && rSegs[0].prof) || rtProfVal, pi = HikeMath.getRouteProfile(pf);
  const nm = routeDestName ? pi.short + ' - ' + routeDestName : 'Planirana ruta (' + pi.short + ')';
  const pts = rSegs.flatMap(s => s.pts);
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

/* ---------- Mjerilo karte (vidljiva metarska skala + 1:N) ---------- */
const MPP0 = 156543.03392, CSSPX = 0.0254 / 96;
const gScalePresets = [10000, 25000, 50000, 100000];
let gScalePreIdx = 1;
const fmtS = S => Number(S).toLocaleString('en').replace(/,/g, ' ');
function updScale() {
  const sc = HikeMath.calcScaleBar(map.getCenter().lat, map.getZoom(), 90);
  if ($('gScaleTxt')) $('gScaleTxt').textContent = sc.label;
  if ($('gScaleLine')) $('gScaleLine').style.width = sc.widthPx + 'px';
}
function setScale(S) { if (!(S > 0)) return; map.setZoom(Math.log2(MPP0 * Math.cos(rad(map.getCenter().lat)) / (S * CSSPX))); }
function cycleScalePreset() {
  gScalePreIdx = (gScalePreIdx + 1) % gScalePresets.length;
  setScale(gScalePresets[gScalePreIdx]);
}
map.on('zoom move', updScale); updScale();
document.addEventListener('gesturestart', e => e.preventDefault());

/* ---------- Teren: markeri, vrati me do, zalazak sunca, hitna pozicija ---------- */
const mkLayer = L.layerGroup().addTo(map), nfd = (x, n) => x.toFixed(n).replace('.', ',');
const MI = {
  parking: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3"/>',
  water: '<path d="M12 3.5C9 8 6.5 10.8 6.5 14a5.5 5.5 0 0 0 11 0c0-3.2-2.5-6-5.5-10.5z"/>',
  shelter: '<path d="M3.5 11L12 4l8.5 7"/><path d="M6 10v9.5h12V10"/><path d="M10 19.5v-5h4v5"/>',
  view: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  peak: '<path d="M3 19.5l6-11 4 7 2.5-3.5 5.5 7.5z"/>',
  camp: '<path d="M3 19.5L12 5l9 14.5z"/><path d="M10 19.5l2-5 2 5"/>',
  food: '<path d="M6 3.5v6M8.5 3.5v6M11 3.5v6M6 9.5a2.5 2.5 0 0 0 5 0M8.5 12v8.5"/><path d="M17 20.5V3.5c-2 1.5-3 4-3 7h3"/>',
  bed: '<path d="M3.5 18.5v-10M3.5 15h17v3.5M20.5 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.8"/>',
  danger: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.4v.1"/>',
  aid: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
  wc: '<rect x="7" y="3.5" width="10" height="5" rx="1.5"/><path d="M5.5 10.5h13c0 4.5-2.5 7-6.5 7s-6.5-2.5-6.5-7zM9 20.5h6M12 17.5v3"/>',
  bridge: '<path d="M3 9.5h18M5.5 9.5v9M18.5 9.5v9M3 18.5h18"/><path d="M5.5 18.5C7 13 9.5 11 12 11s5 2 6.5 7.5"/>',
  fork: '<path d="M12 21v-9M12 12L6 5.5M12 12l6-6.5"/><path d="M6 9V5.5h3.5M18 9V5.5h-3.5"/>',
  photo: '<path d="M4 8h3.5l1.5-2.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  flag: '<path d="M6 21V4M6 4h11l-2.5 4 2.5 4H6"/>',
  star: '<path d="M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z"/>',
  bus: '<rect x="5" y="4" width="14" height="13" rx="2.5"/><path d="M5 11h14M8 20.5V17M16 20.5V17"/><circle cx="8.5" cy="14" r=".6"/><circle cx="15.5" cy="14" r=".6"/>',
  cave: '<path d="M3 19.5c0-8 3.5-14 9-14s9 6 9 14z"/><path d="M8.5 19.5c0-4 1.5-7 3.5-7s3.5 3 3.5 7"/>',
  other: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>' };
const MCAT = [{ k: 'parking', n: 'Parking', c: '#378ADD' }, { k: 'water', n: 'Voda / izvor', c: '#1D9E75' }, { k: 'shelter', n: 'Sklonište / dom', c: '#BA7517' }, { k: 'view', n: 'Vidikovac', c: '#7F77DD' }, { k: 'peak', n: 'Vrh', c: '#6D5E4B' },
  { k: 'camp', n: 'Kamp / šator', c: '#2F7D4F' }, { k: 'food', n: 'Hrana / piće', c: '#D9702A' }, { k: 'bed', n: 'Smještaj', c: '#5B6FB5' }, { k: 'danger', n: 'Opasnost', c: '#E24B4A' }, { k: 'aid', n: 'Prva pomoć', c: '#D4375B' },
  { k: 'wc', n: 'WC', c: '#4A8FA8' }, { k: 'bridge', n: 'Most / prijelaz', c: '#8A7A3B' }, { k: 'fork', n: 'Raskrsnica', c: '#A0522D' }, { k: 'photo', n: 'Fotografija', c: '#9E5BB5' }, { k: 'flag', n: 'Cilj / zastava', c: '#C2462B' },
  { k: 'star', n: 'Omiljeno', c: '#D9A21B' }, { k: 'bus', n: 'Prijevoz', c: '#3F6FD1' }, { k: 'cave', n: 'Pećina', c: '#7A6F66' }, { k: 'other', n: 'Ostalo', c: '#888780' }];
const catOf = k => MCAT.find(c => c.k === k) || MCAT[MCAT.length - 1];
const mkSvg = (k, sz) => '<svg viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (MI[k] || MI.other) + '</svg>';
const mkIc = k => '<span class="mki" style="background:' + catOf(k).c + '">' + mkSvg(k, 13) + '</span>';
const saveMarks = () => dbSet('meta', 'marks', MK);
function drawMarks() { mkLayer.clearLayers(); const perm = map.getZoom() >= 13;
  MK.forEach(m => { const c = catOf(m.cat), isSnap = typeof gSnapMk !== 'undefined' && gSnapMk && gSnapMk.id === m.id;
    const mk = L.marker([m.lat, m.lng], { zIndexOffset: isSnap ? 520 : 0, icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: '<div class="mkp' + (isSnap ? ' mk-snap' : '') + '" style="background:' + c.c + '">' + mkSvg(m.cat, 17) + '</div>' }) }).addTo(mkLayer);
    mk.bindTooltip('<span class="cr">' + esc(m.name) + '</span>', { permanent: perm, direction: 'top', className: 'lbl', offset: [0, -16] });
    mk.on('click', e => {
      if (typeof gTouchMode !== 'undefined' && !gTouchMode) return;
      if (typeof gAimActive === 'function' && gAimActive()) return;
      L.DomEvent.stopPropagation(e);
      gRouteTapBlockUntil = Date.now() + 350;
      if (typeof gBeep === 'function') gBeep(true);
      markInfo(m.id);
    });
  }); }
map.on('zoomend', () => { drawMarks(); if (calOn && calSunSt) drawSunRay(calSunSt.ref, calSunSt.az, calSunSt.shadow); });
function markHere() { const p = me || map.getCenter(); markForm({ lat: p.lat, lng: p.lng, alt: me ? meAlt : null }); }
function markPick() { gMarkMode = true; gMarkDraftPaused = false; sheet(); mode = null; gObjPick = false; gSnapMk = null; info.innerHTML = ''; prof.style.display = 'none'; pickCb = p => { const nm = gLastPlace && dist(p, gLastPlace.ll) < 250 ? gLastPlace.name : ''; markForm({ lat: p.lat, lng: p.lng, name: nm }); }; gUpdateCross(); gTickHud(); }
function markForm(d) { gMarkMode = true; gMarkDraftPaused = false; mkDraft = d; gMkKbdOn = false; gMkKr = 0; gMkKc = 0;
  sheet('<b>' + (d.id ? 'Uredi marker' : 'Novi marker') + '</b><div class="kv" style="margin:2px 0 4px"><small>' + fmtLL(d) + (d.alt != null ? ' · ' + Math.round(d.alt) + ' m' : '') + '</small></div>' +
    '<div class="row" style="margin:4px 0"><input id="mkN" ' + (gTouchMode ? '' : 'readonly inputmode="none"') + ' placeholder="Naziv (prazno = ime simbola)" value="' + esc(d.name || '') + '" style="flex:1;min-width:0;padding:6px 8px;font:700 12.5px ui-monospace,Menlo,monospace"></div>' +
    '<div id="gMkKbd" aria-label="Tastatura za naziv"></div>' +
    '<input type="hidden" id="mkC" value="' + (d.cat || 'parking') + '"><div class="icg">' + MCAT.map(c => '<button class="icb' + (c.k === (d.cat || 'parking') ? ' sel' : '') + '" data-k="' + c.k + '" onclick="mkPick(\'' + c.k + '\')"><span class="mki" style="background:' + c.c + '">' + mkSvg(c.k, 13) + '</span>' + c.n + '</button>').join('') + '</div>' +
    '<input type="hidden" id="mkT" value="' + esc(d.note || '') + '">' +
    '<div style="font:500 9.5px ui-monospace,Menlo,monospace;color:#87918b;margin:3px 0 2px">' + (gTouchMode ? 'Dodirni polje za tastaturu · MENU opcije markera' : '◄► Simbol · ▲▼ Dugme · OK Potvrdi') + '</div>' +
    '<div class="row mkFormAct"><button class="gray" id="bMkName" onclick="gMkKbdToggle(true)">' + (gTouchMode ? '⌨ Tastatura' : 'Upiši naziv') + '</button><button id="bMkSave" onclick="markSave()">Spremi</button></div>'); }
const mkPick = k => { $('mkC').value = k; document.querySelectorAll('.icb').forEach(b => b.classList.toggle('sel', b.dataset.k === k)); };
async function markSave() { const d = mkDraft, c = $('mkC').value, m = { id: d.id || 'mk' + Date.now(), name: $('mkN').value.trim() || catOf(c).n, cat: c, note: $('mkT').value.trim(), lat: d.lat, lng: d.lng, alt: d.alt != null ? d.alt : null, t: d.t || Date.now() };
  gMarkMode = false; gMarkDraftPaused = false; mkDraft = null;
  const i = MK.findIndex(x => x.id === m.id); if (i >= 0) MK[i] = m; else MK.push(m); drawMarks(); sheet(); gUpdateCross(); gTickHud(); info.innerHTML = '✓ Marker „' + esc(m.name) + '“ spremljen.'; saveMarks();
  if (m.alt == null) safeElev([m]).then(el => { if (el) { m.alt = Math.round(el[0]); saveMarks(); } }); }
function markInfo(id) { const m = MK.find(x => x.id === id); if (!m) return; const r = me || map.getCenter();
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
  const m = MK.find(x => x.id === id); if (!m) return;
  gReturnMenu = null;
  gOpenWeather(L.latLng(m.lat, m.lng), m.name || '');
}
let gRetryRoutePt = null;
async function routeToPoint(pt, name = '', retryMarkId = '') {
  if (!pt || busy) return;
  const destLbl = name || 'Tačka s karte';
  const origRes = HikeMath.resolveRouteOrigin(me, map.getCenter(), pt, 30);
  if (!origRes.origin) {
    gRetryRoutePt = { lat: pt.lat, lng: pt.lng, name: name || '' };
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
  routeDestName = name || '';
  locLock = false; gSnapMk = null; gSnapTrk = null;
  await routeAdd(L.latLng(origRes.origin.lat, origRes.origin.lng));
  await routeAdd(L.latLng(pt.lat, pt.lng));
}
async function routeToMark(id) {
  const m = MK.find(x => x.id === id); if (!m || busy) return;
  return routeToPoint(m, m.name, id);
}
const markEdit = id => markForm({ ...MK.find(x => x.id === id) });
function markDel(id, fromList = false) {
  const m = MK.find(x => x.id === id); if (!m) return;
  sheet('<b>Obrisati marker?</b><div class="kv">Želite li obrisati marker <b>„' + esc(m.name) + '“</b>?</div>' +
    '<div class="row actRow"><button class="red" onclick="markDelYes(\'' + id + '\',' + (fromList ? 'true' : 'false') + ')">Da, obriši</button><button class="gray" onclick="' + (fromList ? 'markList()' : 'sheet()') + '">Odustani</button></div>');
}
async function markDelYes(id, fromList = false) {
  MK = MK.filter(x => x.id !== id);
  await saveMarks();
  drawMarks();
  gSnapMk = null;
  info.innerHTML = '';
  gUpdateCross();
  gTickHud();
  if (fromList) markList();
  else sheet();
}
function markList() { const r = refPt(), a = MK.map(m => ({ m, d: dist(r, m) })).sort((x, y) => x.d - y.d);
  sheet('<b>MARKERI (' + MK.length + ')</b>' + (a.length ? a.map(({ m, d }) =>
    '<div class="mkRow"><div class="mkTop"><span class="mkName">' + mkIc(m.cat) + esc(m.name) + '</span><span class="mkMeta">' + fmtD(d) + '</span></div>' +
    '<div class="mkMeta">' + catOf(m.cat).n + (m.alt != null ? ' · ' + Math.round(m.alt) + ' m' : '') + ' · ' + brg(bearing(r, m)) + '</div>' +
    '<div class="mkAct"><button onclick="gReturnMenu=null;sheet();locLock=false;gViewAtCross(L.latLng(' + m.lat + ',' + m.lng + '),Math.max(map.getZoom(),15));markInfo(\'' + m.id + '\')">Idi</button>' +
    '<button onclick="gReturnMenu=null;routeToMark(\'' + m.id + '\')">Ruta</button>' +
    '<button class="gray" onclick="gReturnMenu=null;navMark(\'' + m.id + '\')">Pravac</button>' +
    '<button class="red" onclick="markDel(\'' + m.id + '\',true)">Obriši</button></div></div>').join('') +
    '<div class="row actRow" style="margin-top:10px"><button class="gray" onclick="exportMarks()">Izvezi GPX</button></div>' : '<p class="sheetEmpty">Nema spremljenih markera.</p>')); }
const markListRefresh = () => { if ($('sheet').style.display === 'block' && $('sheet').textContent.includes('MARKERI (')) markList(); };
function exportMarks() { const x = '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1">' +
    MK.map(m => '<wpt lat="' + m.lat + '" lon="' + m.lng + '">' + (m.alt != null ? '<ele>' + m.alt + '</ele>' : '') + '<time>' + new Date(m.t).toISOString() + '</time><name>' + esc(m.name) + '</name><desc>' + esc(m.note || catOf(m.cat).n) + '</desc></wpt>').join('') + '</gpx>';
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([x], { type: 'application/gpx+xml' })); a.download = 'markeri.gpx'; a.click(); }
dbGet('meta', 'marks').then(v => { MK = v || []; drawMarks(); });

/* --- Vrati me do… (strelica, udaljenost, bearing uživo) --- */
function navOpen() { const r = refPt(), a = MK.map(m => ({ m, d: dist(r, m) })).sort((x, y) => x.d - y.d);
  sheet('<b>Vrati me do…</b>' + (navT ? '<div class="row"><button class="red" onclick="navAskStop()">Prekini navigaciju prema „' + esc(navT.name) + '“</button></div>' : '') +
    '<div class="item"><span>Tačka na mapi</span><button onclick="navPick()">Odaberi</button></div>' +
    (rec && rec.pts.length ? '<div class="item"><span>Početak snimane rute</span><button onclick="navTo(L.latLng(' + rec.pts[0].lat + ',' + rec.pts[0].lng + '),\'Početak rute\')">Idi</button></div>' : '') +
    a.map(({ m, d }) => '<div class="item"><span><b>' + mkIc(m.cat) + esc(m.name) + '</b><br><small>' + catOf(m.cat).n + ' · ' + fmtD(d) + '</small></span><button onclick="navMark(\'' + m.id + '\')">Idi</button></div>').join('') +
    (a.length ? '' : '<p><small>Tip: označi parking ili početak ture markerom, pa ga ovdje izaberi za povratak.</small></p>')); }
const navMark = id => { const m = MK.find(x => x.id === id); if (m) navTo(L.latLng(m.lat, m.lng), m.name); };
function navPick() { sheet(); locLock = false; info.innerHTML = ''; prof.style.display = 'none'; pickCb = p => navTo(p, 'Tačka na mapi'); gUpdateCross(); gTickHud(); }
let navTrk = null, navTrkCasing = null, navTrkSegs = null;
function navRenderAhead(rt, snap, pf) {
  if (!navTrkCasing || !navTrkSegs || !rt || !rt.pts || rt.pts.length < 2) return;
  const aheadLL = HikeMath.sliceRemainingRoute(rt.pts, snap);
  navTrkCasing.setLatLngs(aheadLL);
  navTrkSegs.clearLayers();
  if (pf === 'car' || !rt.hasAlt) {
    L.polyline(aheadLL, { color: '#00e5ff', weight: 4.5, opacity: .98, interactive: false }).addTo(navTrkSegs);
    return;
  }
  const runs = HikeMath.buildSlopeColoredSegments(rt.pts, rt.cumD, snap);
  for (let i = 0; i < runs.length; i++) {
    L.polyline(runs[i].latlngs, {
      color: runs[i].color, weight: 4.8, opacity: .98, lineCap: 'round', lineJoin: 'round', interactive: false
    }).addTo(navTrkSegs);
  }
}
function prepRouteNav(t) {
  const pts = t.pts.map(p => ({ lat: p.lat, lng: p.lng, alt: p.alt != null ? +p.alt : null }));
  const n = pts.length, cumD = new Float64Array(n), remUp = new Float64Array(n), remDn = new Float64Array(n);
  for (let i = 1; i < n; i++) cumD[i] = cumD[i - 1] + dist(pts[i - 1], pts[i]);
  let up = 0, dn = 0, ref = null;
  for (let i = n - 1; i >= 0; i--) {
    const e = pts[i].alt;
    if (e != null) {
      if (ref == null) ref = e;
      else if (Math.abs(e - ref) >= 3) { e < ref ? up += ref - e : dn += e - ref; ref = e; }
    }
    remUp[i] = up; remDn[i] = dn;
  }
  const turns = HikeMath.resolveNavTurns(t.turns, pts, cumD);
  return { pts, cumD, remUp, remDn, totalD: cumD[n - 1], hasAlt: pts.some(p => p.alt != null), turns };
}
function snapToRoute(pos, rt, hintIdx) {
  const pts = rt.pts, n = pts.length, ky = 111320, kx = Math.cos(rad(pos.lat)) * 111320;
  const scan = (i0, i1) => {
    let best = { idx: 0, t: 0, d: Infinity, pt: pts[0] };
    for (let i = i0; i < i1; i++) {
      const a = pts[i], b = pts[i + 1], dx = (b.lng - a.lng) * kx, dy = (b.lat - a.lat) * ky, l2 = dx * dx + dy * dy;
      const px = (pos.lng - a.lng) * kx, py = (pos.lat - a.lat) * ky;
      const u = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
      const qx = px - u * dx, qy = py - u * dy, d = Math.hypot(qx, qy);
      if (d < best.d) best = { idx: i, t: u, d, pt: { lat: a.lat + u * (b.lat - a.lat), lng: a.lng + u * (b.lng - a.lng) } };
    }
    return best;
  };
  let res = hintIdx != null ? scan(Math.max(0, hintIdx - 4), Math.min(n - 2, hintIdx + 35)) : null;
  if (!res || res.d > 110) {
    const endCap = (hintIdx == null || hintIdx < n * 0.55) && dist(pts[0], pts[n - 1]) < 250 ? Math.max(1, Math.floor(n * 0.85)) : n - 1;
    const full = scan(0, endCap);
    if (!res || full.d + 25 < res.d) res = full;
  }
  const segLen = res.idx < n - 1 ? rt.cumD[res.idx + 1] - rt.cumD[res.idx] : 0;
  const doneD = rt.cumD[res.idx] + res.t * segLen, remD = Math.max(0, rt.totalD - doneD);
  const aA = pts[res.idx].alt, bA = res.idx + 1 < n ? pts[res.idx + 1].alt : aA;
  const routeAlt = aA != null && bA != null ? aA + res.t * (bA - aA) : (aA != null ? aA : bA);
  const rUp = res.idx + 1 < n ? rt.remUp[res.idx] + res.t * (rt.remUp[res.idx + 1] - rt.remUp[res.idx]) : 0;
  const rDn = res.idx + 1 < n ? rt.remDn[res.idx] + res.t * (rt.remDn[res.idx + 1] - rt.remDn[res.idx]) : 0;
  let aim = pts[n - 1], targetD = doneD + 40;
  for (let i = res.idx + 1; i < n; i++) { if (rt.cumD[i] >= targetD) { aim = pts[i]; break; } }
  return { ...res, doneD, remD, routeAlt, rUp: Math.max(0, rUp), rDn: Math.max(0, rDn), aim };
}
let gCarNavViewMode = '3d', gCarNavResumeTimer = null;
let gCarNavEngine = null, gCarNavRafId = 0, gCarNavLastSnap = null, gCarNavFrameCount = 0;
function gIsCarNavActive() {
  return !!(navT && navT.rt && navT.prof === 'car');
}
function gSyncCarViewBtn() {
  const btn = $('tCarViewBtn'), lbl = $('tCarViewLbl');
  if (!btn) return;
  const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(gCarNavViewMode)
    : { mode: gCarNavViewMode === '2d' ? '2d' : '3d', label: gCarNavViewMode === '2d' ? '2D' : '3D', title: 'Režim auto navigacije' };
  if (btn.dataset.mode !== cfg.mode) btn.dataset.mode = cfg.mode;
  if (lbl) lbl.textContent = cfg.label;
  if (btn.getAttribute('aria-label') !== cfg.title) {
    btn.setAttribute('aria-label', cfg.title);
    btn.setAttribute('title', cfg.title);
  }
}
function gCancelCarNavResume() {
  if (gCarNavResumeTimer) {
    clearTimeout(gCarNavResumeTimer);
    gCarNavResumeTimer = null;
  }
}
function gStopCarNavLoop() {
  if (gCarNavRafId) {
    cancelAnimationFrame(gCarNavRafId);
    gCarNavRafId = 0;
  }
  gCarNavEngine = null;
  gCarNavLastSnap = null;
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
  const m = mode || gCarNavViewMode || '3d';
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
  if (!gIsCarNavActive() || !gCarNavEngine) {
    gStopCarNavLoop();
    return;
  }
  const desiredPad = gGetCarNavPadding(gCarNavViewMode);
  if (gCarNavEngine.targetPaddingTop !== desiredPad.top) {
    gCarNavEngine.targetPaddingTop = desiredPad.top;
    gCarNavEngine._wasSettled = false;
  }
  const now = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const prevSettled = !!gCarNavEngine._wasSettled;
  const frame = HikeMath.stepCarNavInterpolator(gCarNavEngine, now);
  if (!frame) {
    gStopCarNavLoop();
    return;
  }
  gCarNavFrameCount++;
  gCarNavEngine._wasSettled = !!frame.settled;

  // Keep heading globals cleanly aligned to interpolated car bearing without spawning legacy hdgRaf
  hdg = frame.bearing;
  rot = frame.bearing;
  rawHdg = frame.bearing;
  hdgTgt = frame.bearing;
  hdgAt = Date.now();

  const canDriveCam = !!(locLock && !calOn && map && typeof map.jumpCarNavFrame === 'function');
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
        gCarNavEngine.zoom = liveZoom;
        gCarNavEngine.targetZoom = liveZoom;
      }
      const desiredZoom = manualZoomPaused ? liveZoom : frame.zoom;
      map.jumpCarNavFrame({
        center: [frame.lat, frame.lng],
        bearing: mapRot ? frame.bearing : map.getBearing(),
        zoom: desiredZoom,
        pitch: frame.pitch,
        padding: { top: padTop, bottom: 0, left: 0, right: 0 },
        terrainWanted: gCarNavViewMode === '3d'
      });
    }

    gCarNavSyncArrowRotation(frame.bearing);
    gSyncSmartLocBtn();
  }
  gCarNavRafId = requestAnimationFrame(gCarNavTick);
}
function gStartCarNavLoop() {
  if (gCarNavRafId) cancelAnimationFrame(gCarNavRafId);
  gCarNavFrameCount = 0;
  gCarNavRafId = requestAnimationFrame(gCarNavTick);
}
function gCarNavOnGps(pos, autoZoomTarget) {
  if (!gIsCarNavActive() || !pos || !pos.coords) return;
  const c = pos.coords;
  const rt = navT.rt;
  const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const prevLocked = gCarNavEngine ? gCarNavEngine.lockedBearing : hdg;
  const snap = HikeMath.snapCarToRoute({
    pos: { lat: c.latitude, lng: c.longitude },
    routePts: rt.pts,
    cumD: rt.cumD,
    hintIdx: navT.idx,
    prevSnapped: gCarNavEngine ? gCarNavEngine.snapped : false,
    headingDeg: (c.heading != null && !isNaN(c.heading) && c.heading >= 0) ? c.heading : null,
    speedMps: (c.speed != null && !isNaN(c.speed) && c.speed >= 0) ? c.speed : null,
    lastLockedBearingDeg: prevLocked
  });
  gCarNavLastSnap = snap;
  navT.idx = snap.idx;

  // Update accuracy circle on 1 Hz GPS ticks only (avoids 60 FPS GeoJSON source rebuilds)
  if (meCircle && snap.displayPos) {
    meCircle.setLatLng(snap.displayPos).setRadius(snap.snapped ? Math.min(c.accuracy || 15, 18) : (c.accuracy || 15));
  }

  if (!gCarNavEngine) {
    const cfg = HikeMath.resolveCarNavViewModeConfig(gCarNavViewMode);
    const pad = gGetCarNavPadding(gCarNavViewMode);
    const curPadTop = map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : pad.top;
    gCarNavEngine = HikeMath.createCarNavInterpolator({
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
    gCarNavEngine._wasSettled = false;
    HikeMath.pushCarNavGpsTarget(gCarNavEngine, {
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
  if (!gIsCarNavActive() || !gCarNavEngine) return;
  gCancelCarNavResume();
  gAutoZoomPauseUntil = 0;
  const cfg = HikeMath.resolveCarNavViewModeConfig(gCarNavViewMode);
  const pad = gGetCarNavPadding(gCarNavViewMode);
  const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const c = map && typeof map.getCenter === 'function' ? map.getCenter() : null;
  const curPadTop = map && map._ml && typeof map._ml.getPadding === 'function' ? Math.round(map._ml.getPadding().top || 0) : pad.top;
  const targetPt = gCarNavLastSnap && gCarNavLastSnap.displayPos
    ? gCarNavLastSnap.displayPos
    : (me || (navT && navT.rt && navT.rt.pts && navT.rt.pts[0]));
  mapRot = true;
  locLock = true;
  setRotOrig(gCarNavViewMode === '2d' ? 0.76 : 0.79);
  gCarNavEngine._wasSettled = false;
  HikeMath.setCarNavInterpolatorTargets(gCarNavEngine, {
    syncCamera: c ? {
      lat: c.lat,
      lng: c.lng,
      bearing: map.getBearing(),
      zoom: map.getZoom(),
      pitch: map._ml && map._ml.getPitch ? map._ml.getPitch() : cfg.pitch,
      paddingTop: curPadTop
    } : null,
    targetLat: targetPt ? targetPt.lat : gCarNavEngine.targetLat,
    targetLng: targetPt ? targetPt.lng : gCarNavEngine.targetLng,
    targetBearing: gCarNavEngine.lockedBearing,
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
  gCarNavResumeTimer = setTimeout(() => {
    gCarNavResumeTimer = null;
    if (!gIsCarNavActive()) return;
    if (typeof gOverlayBlocksStatus === 'function' && gOverlayBlocksStatus()) return;
    gCarNavResumeCamera();
  }, pauseMs);
}
function gToggleCarNavViewMode() {
  if (!gIsCarNavActive()) return;
  if (typeof gBeep === 'function') gBeep(true);
  const curCfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(gCarNavViewMode)
    : { nextMode: gCarNavViewMode === '2d' ? '3d' : '2d' };
  gCarNavViewMode = curCfg.nextMode;
  const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
    ? HikeMath.resolveCarNavViewModeConfig(gCarNavViewMode)
    : { mode: gCarNavViewMode, pitch: gCarNavViewMode === '2d' ? 0 : 62, terrainEnabled: gCarNavViewMode !== '2d', headingUp: true, startupZoom: gCarNavViewMode === '2d' ? 17.4 : 17.9 };
  const pad = gGetCarNavPadding(gCarNavViewMode);
  mapRot = true;
  setRotOrig(gCarNavViewMode === '2d' ? 0.76 : 0.79);
  gAutoZoomState = null;
  const nowPerf = performance && typeof performance.now === 'function' ? performance.now() : Date.now();
  const manualZoomPaused = Date.now() < gAutoZoomPauseUntil;
  let nextZoom = null;
  if (!manualZoomPaused && typeof HikeMath !== 'undefined' && HikeMath.calcCarSpeedZoomTarget) {
    const hasSpd = typeof lastGpsSpeedMps !== 'undefined' && lastGpsSpeedMps != null && Number.isFinite(lastGpsSpeedMps) && lastGpsSpeedMps >= 0.8;
    const nt = navT && navT.lastTurn && navT.lastTurn.idx >= 0 ? navT.lastTurn : null;
    nextZoom = hasSpd
      ? HikeMath.calcCarSpeedZoomTarget(lastGpsSpeedMps * 3.6, nt ? nt.distM : null, nt ? nt.type : null, gCarNavViewMode)
      : (cfg.startupZoom || (gCarNavViewMode === '2d' ? 17.4 : 17.9));
  }
  if (gCarNavEngine) {
    if (!locLock) {
      gCarNavResumeCamera();
    }
    gCarNavEngine._wasSettled = false;
    HikeMath.setCarNavInterpolatorTargets(gCarNavEngine, {
      targetPitch: cfg.pitch,
      targetPaddingTop: pad.top,
      targetZoom: nextZoom != null ? nextZoom : undefined,
      nowMs: nowPerf
    });
  } else if (map && typeof map.setCarNavCamera === 'function') {
    map.setCarNavCamera({
      center: locLock && me ? me : undefined,
      bearing: hdg,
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
window.gToggleCarNavViewMode = gToggleCarNavViewMode;
window.gSyncCarViewBtn = gSyncCarViewBtn;
window.gScheduleCarNavResume = gScheduleCarNavResume;
window.gCancelCarNavResume = gCancelCarNavResume;
window.gCarNavOnGps = gCarNavOnGps;
window.gCarNavResumeCamera = gCarNavResumeCamera;
window.gGetCarNavState = () => {
  const align = meMarker && typeof meMarker.getAlignment === 'function' ? meMarker.getAlignment() : { pitchAlignment: 'viewport', rotationAlignment: 'viewport', rotation: 0 };
  const mkEl = meMarker && typeof meMarker.getElement === 'function' ? meMarker.getElement() : null;
  const rect = mkEl ? mkEl.getBoundingClientRect() : null;
  const vh = window.innerHeight || 1;
  const markerYRatio = rect && rect.height > 0 ? +((rect.top + rect.height / 2) / vh).toFixed(3) : null;
  return {
    active: gIsCarNavActive(),
    rafRunning: !!gCarNavRafId,
    frameCount: gCarNavFrameCount,
    snapped: !!(gCarNavEngine && gCarNavEngine.snapped),
    lockedBearing: gCarNavEngine ? +Number(gCarNavEngine.lockedBearing || 0).toFixed(1) : 0,
    viewMode: gCarNavViewMode,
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
    settled: !!(gCarNavEngine && gCarNavEngine._wasSettled)
  };
};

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
  navT = { name: t.name || 'Ruta', rt, prof: pf, estMs: t.estMs || null, idx: null, startT: null, startDone: null, startRemUp: null, lastSnap: null, lastMeKey: '', lastTxtT: 0, lastOffAlert: 0, offSince: 0, wasOff: false, rerouting: false, lastRerouteT: 0, lastReroutePos: null, rerouteSeq: 0, beepPreIdx: -1, beepNowIdx: -1, wokeTurnIdx: -1, wokeOff: false, lastTurn: null, returnPtrOn: false, retRot: 0, done: false };
  const ll = rt.pts.map(p => [p.lat, p.lng]);
  navTrkCasing = L.polyline(ll, { color: '#0b1116', weight: 7.8, opacity: .88, interactive: false });
  navTrkSegs = L.layerGroup();
  navTrk = L.layerGroup([navTrkCasing, navTrkSegs]).addTo(map);
  navRenderAhead(rt, null, pf);
  navLineCasing = L.polyline([], { color: '#0f1316', weight: 6, opacity: .78, dashArray: '9 8', lineCap: 'round', interactive: false }).addTo(map);
  navLine = L.polyline([], { color: '#ef4444', weight: 3.4, opacity: .98, dashArray: '9 8', lineCap: 'round', interactive: false }).addTo(map);
  navSnapDot = L.circleMarker([0, 0], { radius: 5, color: '#fff', weight: 2, fillColor: '#ef4444', fillOpacity: 1, interactive: false });
  navDot = L.circleMarker(rt.pts[rt.pts.length - 1], { radius: 8, color: '#fff', weight: 2.5, fillColor: '#d93025', fillOpacity: 1 }).addTo(map);
  $('nav').style.display = 'flex'; document.body.classList.add('nav-on'); document.body.classList.toggle('nav-car', pf === 'car'); gResetTravelPlace();
  if ($('navA')) $('navA').classList.add('hide');
  if ($('navTurn')) $('navTurn').classList.remove('hide');
  if ($('navMuteBtn')) $('navMuteBtn').classList.remove('hide');
  if ($('navOledBtn')) $('navOledBtn').classList.remove('hide');
  syncNavMuteUi();
  $('navN').textContent = '→ ' + navT.name;
  navUpdate();
  if (pf === 'car') {
    gCancelCarNavResume();
    gStopCarNavLoop();
    gCarNavViewMode = '3d';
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
    gCarNavLastSnap = initSnap;
    if (initSnap) navT.idx = initSnap.idx;
    const startPt = initSnap ? initSnap.displayPos : rt.pts[0];
    const startBearing = initSnap ? initSnap.displayBearing : initHdg.headingDeg;
    const cfg = (typeof HikeMath !== 'undefined' && HikeMath.resolveCarNavViewModeConfig)
      ? HikeMath.resolveCarNavViewModeConfig('3d')
      : { pitch: 62, terrainEnabled: true, startupZoom: 17.9 };
    const initPad = gGetCarNavPadding('3d');
    if (hdgRaf) { cancelAnimationFrame(hdgRaf); hdgRaf = 0; hdgTs = 0; }
    gpsMode = true;
    rawHdg = startBearing;
    hdg = startBearing;
    hdgTgt = startBearing;
    rot = startBearing;
    hdgAt = Date.now();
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
    gCarNavEngine = HikeMath.createCarNavInterpolator({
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
      if (!el || !navT || navT.rt !== rt) return;
      idxs.forEach((k, i) => { rt.pts[k].alt = el[i]; });
      for (let i = 0; i < idxs.length - 1; i++) {
        const a = idxs[i], b = idxs[i + 1];
        for (let k = a + 1; k < b; k++) rt.pts[k].alt = el[i] + ((k - a) / (b - a)) * (el[i + 1] - el[i]);
      }
      const up = prepRouteNav({ pts: rt.pts, turns: rt.turns });
      rt.remUp = up.remUp; rt.remDn = up.remDn; rt.hasAlt = true; navT.lastSnap = null; navT.lastTxtT = 0;
      navRenderAhead(rt, null, pf);
      navUpdate();
    });
  }
}
function navFollowRoute() {
  if (!rSegs.length) return;
  const pts = rSegs.flatMap(s => s.pts);
  const turns = HikeMath.mergeSegmentTurns(rSegs);
  const pf = (rSegs[0] && rSegs[0].prof) || rtProfVal;
  const estMs = routeEstMs || null;
  const name = routeDestName || 'Planirana ruta';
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
  navT = { ll, name, done: false };
  navLine = L.polyline([], { color: '#E24B4A', weight: 3, dashArray: '6 7' }).addTo(map);
  navDot = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 2.5, fillColor: '#E24B4A', fillOpacity: 1 }).addTo(map);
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
    const curHdg = curNav.prof === 'car' ? (freshCourse != null ? freshCourse : ((gpsMode || gotOri) && typeof hdg === 'number' && isFinite(hdg) ? hdg : null)) : null;
    const alts = await routeSegAlts(pos, tgt.target, curNav.prof, false, curHdg);
    if (navT !== curNav || curNav.rerouteSeq !== seq) return;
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
    if (curNav.prof === 'car') { gCarNavLastSnap = null; if (gCarNavEngine) gCarNavEngine.snapped = false; }
    curNav.offSince = 0; curNav.wokeOff = false;
    curNav.beepPreIdx = -1; curNav.beepNowIdx = -1; curNav.wokeTurnIdx = -1;
    navRenderAhead(newRt, null, curNav.prof);
    if (curNav.prof !== 'car' && !newRt.hasAlt && navigator.onLine) {
      const n = Math.min(100, newRt.pts.length), S = [], idxs = [];
      for (let i = 0; i < n; i++) { const k = Math.round(i * (newRt.pts.length - 1) / Math.max(1, n - 1)); idxs.push(k); S.push(newRt.pts[k]); }
      safeElev(S).then(el => {
        if (!el || navT !== curNav || curNav.rt !== newRt) return;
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
    if (navSoundOn) calTick(true);
  } catch (e) {} finally {
    if (navT === curNav && curNav.rerouteSeq === seq) {
      curNav.rerouting = false;
      $('nav').classList.remove('rerouting');
      navUpdate();
      if (typeof gTickHud === 'function') gTickHud();
    }
  }
}
function navAskStop() {
  if (!navT) return;
  const rem = navT.rt
    ? (navT.lastSnap ? fmtD(navT.lastSnap.remD) : fmtD(navT.rt.totalD))
    : (me && navT.ll ? fmtD(dist(me, navT.ll)) : '');
  const nm = navT.name || 'Aktivna ruta';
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
function updateTrailReturnArrow() {
  if (!navT || !navT.rt || !navT.returnPtrOn || !me || !navT.lastSnap || !navT.lastSnap.pt) return;
  const ptr = HikeMath.getTrailReturnPointer({
    navProfile: navT.prof || 'trail',
    atEnd: false,
    offDistM: navT.lastSnap.d,
    redLineThresholdM: 15,
    bearingToTrailDeg: bearing(me, navT.lastSnap.pt),
    headingDeg: hdg,
    headingFresh: Date.now() - hdgAt < 8000,
    prevRotDeg: navT.retRot || 0
  });
  if (!ptr.active) return;
  navT.retRot = ptr.rotDeg;
  const g = $('navTurnIco') && $('navTurnIco').querySelector('.retPtrArrow');
  if (g) g.setAttribute('transform', 'rotate(' + ptr.rotDeg.toFixed(1) + ')');
}
function navStop() {
  const wasCar = document.body.classList.contains('nav-car');
  if (navLineCasing) map.removeLayer(navLineCasing);
  if (navLine) map.removeLayer(navLine);
  if (navSnapDot && map.hasLayer(navSnapDot)) map.removeLayer(navSnapDot);
  if (navDot) map.removeLayer(navDot);
  if (navTrk) map.removeLayer(navTrk);
  navT = navLine = navLineCasing = navSnapDot = navDot = navTrk = navTrkCasing = navTrkSegs = null;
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
    gCarNavViewMode = '3d';
    gAutoZoomState = null;
    gAutoZoomPauseUntil = 0;
    mapRot = false; mapRotDeg = 0; mapAng = 0; lastCrDeg = 0;
    setRotOrig(0.5);
    gSyncCarNavArrowMode(false);
    if (meMarker && me) meMarker.setLatLng(me);
    if (meCircle && me) meCircle.setLatLng(me).setRadius(meAcc || 15);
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
function navUpdate() { if (!navT) return;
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
    if (!navT.returnPtrOn || !ico.querySelector('.retPtrArrow')) {
      ico.innerHTML =
        '<svg class="retPtrSvg" viewBox="-30 -30 60 60" aria-hidden="true">' +
          '<circle r="26" fill="none" stroke="rgba(255,255,255,.34)" stroke-width="2.2" stroke-dasharray="4 4"/>' +
          '<g class="retPtrArrow" transform="rotate(' + ptr.rotDeg.toFixed(1) + ')">' +
            '<path d="M0-21L13.5 15L0 8.5L-13.5 15Z" fill="#ffffff"/>' +
          '</g>' +
        '</svg>';
      navT.returnPtrOn = true;
    } else {
      const g = ico.querySelector('.retPtrArrow');
      if (g) g.setAttribute('transform', 'rotate(' + ptr.rotDeg.toFixed(1) + ')');
    }
    dst.textContent = HikeMath.fmtTurnDist(ptr.distM);
  };
  const renderTurn = (nt, atEnd, doneD = 0) => {
    const box = $('navTurn'), ico = $('navTurnIco'), dst = $('navTurnDist'), lBox = $('navLanes');
    if (!box || !ico || !dst) return;
    if (navT) navT.returnPtrOn = false;
    box.className = 'navTurn';
    const lg = HikeMath.selectActiveLaneGuidance({
      navProfile: navT ? navT.prof : '',
      atEnd,
      nextTurn: nt,
      turns: navT && navT.rt ? navT.rt.turns : null,
      cumD: navT && navT.rt ? navT.rt.cumD : null,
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
  if (navT.rt) {
    const rt = navT.rt, pf = navT.prof || 'trail', pi = HikeMath.getRouteProfile(pf);
    const estTotalMs = pf === 'car' && navT.estMs ? navT.estMs : HikeMath.calcRouteEtaMs({ distanceM: rt.totalD, ascentM: rt.remUp[0] || 0, profile: pf });
    if (!me) {
      $('nav').classList.remove('off-trail');
      const nt0 = HikeMath.getNextTurn(rt.turns, rt.cumD, 0, rt.totalD, pf);
      navT.lastTurn = nt0;
      renderTurn(nt0, false, 0);
      const isFin0 = !nt0 || nt0.type === 'finish';
      const dest0 = HikeMath.buildNavDestinationTexts({
        atEnd: false,
        isFinishTurn: isFin0,
        hasFix: false,
        routeName: navT.name,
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
    const meKey = me.lat.toFixed(6) + ',' + me.lng.toFixed(6) + '|' + (meAlt != null ? Math.round(meAlt) : '');
    const nowMs = Date.now(), meMoved = !navT.lastSnap || meKey !== navT.lastMeKey;
    let s = navT.lastSnap;
    if (meMoved) {
      if (pf === 'car' && gCarNavLastSnap) {
        const cs = gCarNavLastSnap;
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
        s = snapToRoute(me, rt, navT.idx);
      }
      navT.idx = s.idx; navT.lastSnap = s; navT.lastMeKey = meKey;
      const showOffLine = pf === 'car' ? (s.offRoute || s.d > 40) : (s.d > 15);
      const offPts = showOffLine ? [me, s.pt] : [];
      if (navLineCasing) navLineCasing.setLatLngs(offPts);
      navLine.setLatLngs(offPts);
      if (navSnapDot) {
        if (offPts.length) {
          navSnapDot.setLatLng(s.pt);
          if (!map.hasLayer(navSnapDot)) navSnapDot.addTo(map);
        } else if (map.hasLayer(navSnapDot)) {
          map.removeLayer(navSnapDot);
        }
      }
      navRenderAhead(rt, s, pf);
    }
    const pct = rt.totalD > 0 ? Math.min(100, Math.round(s.doneD / rt.totalD * 100)) : 0;
    if (!meMoved && nowMs - navT.lastTxtT < 900 && navT.startT != null) return;
    navT.lastTxtT = nowMs;
    $('navProg').firstChild.style.width = pct + '%';
    const atEnd = s.remD < 30 && pct >= 85;
    const nt = HikeMath.getNextTurn(rt.turns, rt.cumD, s.doneD, rt.totalD, pf);
    navT.lastTurn = nt;
    const retPtr = HikeMath.getTrailReturnPointer({
      navProfile: pf,
      atEnd,
      offDistM: s.d,
      redLineThresholdM: 15,
      bearingToTrailDeg: bearing(me, s.pt),
      headingDeg: hdg,
      headingFresh: Date.now() - hdgAt < 8000,
      prevRotDeg: navT.retRot || 0
    });
    if (retPtr.active) {
      navT.retRot = retPtr.rotDeg;
      renderReturnPointer(retPtr);
    } else {
      renderTurn(nt, atEnd, s.doneD);
    }
    const isFin = !nt || nt.type === 'finish';
    const destTxt = HikeMath.buildNavDestinationTexts({
      atEnd,
      isFinishTurn: isFin,
      hasFix: true,
      routeName: navT.name,
      turnLabel: nt && nt.idx >= 0 ? nt.label : '',
      turnName: nt && nt.idx >= 0 ? nt.name : '',
      turnDistText: nt ? HikeMath.fmtTurnDist(nt.distM) : '',
      remDistText: fmtD(s.remD)
    });
    $('navD').textContent = destTxt.distMain;
    if ($('navDLbl')) $('navDLbl').textContent = destTxt.distLbl;
    if (navT.startT == null) { navT.startT = nowMs; navT.startDone = s.doneD; navT.startRemUp = s.rUp; }
    let ms = pf === 'car'
      ? (navT.estMs && rt.totalD > 0 ? navT.estMs * (s.remD / rt.totalD) : HikeMath.calcRouteEtaMs({ distanceM: s.remD, profile: 'car' }))
      : HikeMath.calcRouteEtaMs({ distanceM: s.remD, ascentM: s.rUp, profile: pf });
    if (pf !== 'car') {
      const elT = nowMs - navT.startT, walked = s.doneD - navT.startDone, walkedUp = Math.max(0, (navT.startRemUp || 0) - s.rUp);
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
    const curEl = meAlt != null ? Math.round(meAlt) : (s.routeAlt != null ? Math.round(s.routeAlt) : null);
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
      if (navT.wasOff) {
        navT.wasOff = false;
        navT.lastOffAlert = 0;
        playTurnBeep('back');
      }
      navT.wokeOff = false;
      navT.offSince = 0;
    } else {
      navT.wasOff = true;
      if (!navT.offSince) navT.offSince = nowMs;
    }
    const wakeChk = HikeMath.shouldWakeOledForNav({
      oledOn: gOledOn,
      isOffTrail: isOff,
      turnUrgency: nt.urgency,
      turnIdx: nt.idx,
      lastWokeTurnIdx: navT.wokeTurnIdx,
      lastWokeOffTrail: navT.wokeOff
    });
    if (wakeChk.wake) {
      if (wakeChk.reason === 'off-trail') navT.wokeOff = true;
      else if (wakeChk.reason === 'turn') navT.wokeTurnIdx = nt.idx;
      gOledToggle(false);
    }
    if (isOff) {
      $('nav').classList.add('off-trail');
      const movedSinceRe = navT.lastReroutePos ? dist(me, navT.lastReroutePos) : Infinity;
      if (HikeMath.shouldTriggerReroute({
        isRouteNav: true,
        isOnline: typeof navigator === 'undefined' || navigator.onLine !== false,
        inFlight: navT.rerouting,
        atEnd,
        offTrailDistM: s.d,
        offTrailSinceMs: navT.offSince,
        nowMs,
        lastRerouteMs: navT.lastRerouteT,
        lastRerouteDistFromPosM: movedSinceRe,
        accuracyM: meAcc,
        inRoundabout: !!(nt && nt.type === 'roundabout' && nt.distM <= 35),
        profile: pf
      })) {
        navTryReroute(navT, me, s);
      }
      if (navT.rerouting) {
        $('nav').classList.add('rerouting');
        $('navN').textContent = '↻ Preračunavam novu rutu…';
      } else {
        $('nav').classList.remove('rerouting');
        $('navN').textContent = '⚠ VAN RUTE · ' + fmtD(s.d) + ' · Pravac ' + brg(bearing(me, s.pt));
      }
      if (nowMs - (navT.lastOffAlert || 0) > 25000) {
        navT.lastOffAlert = nowMs;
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
        if (nt.urgency === 'imminent' && navT.beepNowIdx < nt.idx) {
          navT.beepNowIdx = nt.idx;
          navT.beepPreIdx = Math.max(navT.beepPreIdx, nt.idx);
          playTurnBeep('now');
        } else if (nt.urgency === 'approach' && navT.beepPreIdx < nt.idx) {
          navT.beepPreIdx = nt.idx;
          playTurnBeep('pre');
        }
      } else {
        $('navN').textContent = destTxt.footText;
      }
    }
    if (atEnd && !navT.done) { navT.done = true; playTurnBeep('done'); }
    return;
  }
  $('nav').classList.remove('off-trail');
  setSlope(null);
  if ($('navPct')) $('navPct').textContent = '';
  if (!me) {
    $('navD').textContent = '…';
    if ($('navDLbl')) $('navDLbl').textContent = 'ZRAČNO';
    $('navB').textContent = 'GPS…';
    const sunWait = navT.ll ? sunTimes(new Date(), navT.ll.lat, navT.ll.lng) : null;
    if ($('navEta')) $('navEta').innerHTML = renderTrailEtaHtml(null, sunWait, false);
    $('navE').textContent = '';
    return;
  }
  const t = navT.ll, d = dist(me, t), b = bearing(me, t), okH = Date.now() - hdgAt < 8000, rel = okH ? b - hdg : b;
  navRot += (((rel - navRot) % 360) + 540) % 360 - 180; $('navA').style.transform = 'rotate(' + navRot + 'deg)'; navLine.setLatLngs([me, t]);
  const msDir = (d / 1.1) * 1000, etaDir = new Date(Date.now() + msDir), sunDir = sunTimes(new Date(), me.lat, me.lng);
  const atDirEnd = d < 25;
  $('navD').textContent = atDirEnd ? 'Stigao si!' : fmtD(d);
  if ($('navDLbl')) $('navDLbl').textContent = atDirEnd ? '' : 'ZRAČNO';
  $('navB').textContent = atDirEnd ? '✓ Gotovo' : '⏱ ' + HikeMath.fmtDurationShort(msDir);
  if ($('navEta')) $('navEta').innerHTML = atDirEnd ? '' : renderTrailEtaHtml(etaDir, sunDir, true);
  $('navE').textContent = 'Azimut ' + brg(b) + (okH ? '' : ' · sjever gore');
  if (atDirEnd && !navT.done) { navT.done = true; playTurnBeep('done'); } }

/* --- Zalazak sunca (računa se na uređaju, radi offline) --- */
function sunTimes(date, lat, lng) {
  const R = Math.PI / 180, dm = 864e5, J1970 = 2440588, J2000 = 2451545, J0 = 0.0009, ob = R * 23.4397, toJ = d => d.valueOf() / dm - 0.5 + J1970, fromJ = j => new Date((j + 0.5 - J1970) * dm);
  const lw = R * -lng, phi = R * lat, dd = toJ(date) - J2000, n = Math.round(dd - J0 - lw / (2 * Math.PI)), ds = J0 + lw / (2 * Math.PI) + n, M = R * (357.5291 + 0.98560028 * ds),
    C = R * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)), Lg = M + C + R * 102.9372 + Math.PI, dec = Math.asin(Math.sin(ob) * Math.sin(Lg)), Jn = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * Lg);
  const at = h => { const c = (Math.sin(h * R) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec)); if (c > 1 || c < -1) return [null, null];
    const w = Math.acos(c), a = J0 + (w + lw) / (2 * Math.PI) + n, Js = J2000 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * Lg); return [fromJ(Jn - (Js - Jn)), fromJ(Js)]; };
  const [sr, ss] = at(-0.833), [dawn, dusk] = at(-6); return { sr, ss, dawn, dusk, noon: fromJ(Jn) }; }
const hm = x => x ? x.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '—', hmin = ms => Math.floor(ms / 36e5) + ' h ' + String(Math.round(ms % 36e5 / 6e4)).padStart(2, '0') + ' min';
function sunOpen(off = 0) {
  sunOff = Number.isFinite(off) ? off : 0;
  const r = refPt() || map.getCenter();
  const d = new Date();
  d.setDate(d.getDate() + sunOff);
  const t = sunTimes(d, r.lat, r.lng), now = new Date();
  let h = '<b>Dnevno svjetlo</b> <small>(' + d.toLocaleDateString() + ' · ' + (r === me ? 'tvoja lokacija' : 'centar mape') + ')</small>';
  if (!t.ss) h += '<p>Na ovoj lokaciji danas nema izlaska ili zalaska sunca.</p>';
  else {
    if (!sunOff) {
      h += '<div class="kv"><span class="' + (now > t.dusk || now < t.dawn ? 'warn' : now > t.ss ? 'warn' : 'okc') + '" style="font-size:18px">' +
        (now < t.sr ? 'Sunce još nije izašlo' : now < t.ss ? 'Još ' + hmin(t.ss - now) + ' dnevnog svjetla' : now < t.dusk ? 'Sunce je zašlo · sumrak još ' + hmin(t.dusk - now) : 'Noć') +
        '</span></div>';
    }
    h += '<div class="kv">Izlazak <b>' + hm(t.sr) + '</b> · Zalazak <b>' + hm(t.ss) + '</b><small>Svjetlo (civilni zora/sumrak): ' + hm(t.dawn) + ' – ' + hm(t.dusk) + ' · dan traje ' + hmin(t.ss - t.sr) + '</small></div>';
    if (routeEstMs) {
      const baseMs = Math.max(now.getTime(), new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
      const arr = new Date(baseMs + (sunOff ? 0 : routeEstMs));
      const lastGo = new Date(t.ss.getTime() - routeEstMs);
      h += '<div class="kv"><b>Zadnja planirana ruta</b> (≈ ' + HikeMath.fmtDurationShort(routeEstMs) + ')' +
        (sunOff ? '' : '<br>Ako kreneš sad, stižeš oko <b class="' + (arr > t.ss ? 'warn' : 'okc') + '">' + hm(arr) + '</b>' + (arr > t.ss ? ' – nakon zalaska' : ' – ' + hmin(t.ss - arr) + ' prije zalaska')) +
        '<br>Kreni najkasnije u <b>' + hm(lastGo) + '</b> da stigneš prije zalaska</div>';
    }
  }
  sheet(h + '<div class="row actRow"><button class="gray" onclick="sunOpen(' + (sunOff - 1) + ')">‹ Dan prije</button><button onclick="sunOpen(0)">Danas</button><button class="gray" onclick="sunOpen(' + (sunOff + 1) + ')">Dan poslije ›</button></div>');
}

/* --- Hitno: moja pozicija --- */
function utm(lat, lng) { const a = 6378137, k0 = 0.9996, e2 = 0.00669438, ep2 = e2 / (1 - e2), zone = Math.floor((lng + 180) / 6) + 1, ph = rad(lat), la = rad(lng) - rad((zone - 1) * 6 - 180 + 3), N = a / Math.sqrt(1 - e2 * Math.sin(ph) ** 2),
    T = Math.tan(ph) ** 2, C = ep2 * Math.cos(ph) ** 2, A = Math.cos(ph) * la, M = a * ((1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256) * ph - (3 * e2 / 8 + 3 * e2 * e2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * ph) + (15 * e2 * e2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * ph) - 35 * e2 ** 3 / 3072 * Math.sin(6 * ph));
  const E = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 5e5;
  let Nn = k0 * (M + N * Math.tan(ph) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720)); if (lat < 0) Nn += 1e7;
  return zone + 'CDEFGHJKLMNPQRSTUVWX'[Math.max(0, Math.min(19, Math.floor((lat + 80) / 8)))] + ' ' + Math.round(E) + ' ' + Math.round(Nn); }
const dms = (v, p, n) => { const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = ((a - d) * 60 - m) * 60; return d + '°' + String(m).padStart(2, '0') + '′' + nfd(s, 1).padStart(4, '0') + '″ ' + (v >= 0 ? p : n); };
function sosTick(pos) { const c = pos.coords; lastFix = { lat: c.latitude, lng: c.longitude, alt: c.altitude, acc: c.accuracy, t: pos.timestamp };
  if (Date.now() - lastSave > 20000) { lastSave = Date.now(); dbSet('meta', 'last', lastFix); } if (sosOn) sosDraw(); }
const sosText = f => HikeMath.formatSosText(f, utm);
function sosMsg(txt, warn = false) {
  const el = $('sMsg');
  if (!el) return;
  el.style.display = txt ? 'block' : 'none';
  el.innerHTML = txt ? '<span class="' + (warn ? 'warn' : 'okc') + '">' + esc(txt) + '</span>' : '';
}
async function sosOpen() { sosOn = true; startWatch(); if (!lastFix) lastFix = await dbGet('meta', 'last');
  sheet('<b class="warn">Hitno: moja pozicija</b><div id="sSt" class="kv"></div><div id="sMsg" class="kv" style="display:none"></div><div class="kv"><small>Koordinate (WGS84)</small><div class="mono" id="sDD">—</div><span id="sDMS"></span></div><div class="kv"><small>UTM</small><b id="sUTM">—</b></div><div class="kv" id="sMeta"></div><div class="kv" id="sNear"></div>' +
    '<div class="row actRow"><button onclick="sosCopy()">Kopiraj</button><button class="gray" onclick="sosShare()">Podijeli</button><button class="gray" onclick="sosSms()">SMS</button><button class="red" onclick="location.href=\'tel:112\'">Pozovi 112</button></div><small>Ako nemaš signal, izađi na otvoren prostor i pokušaj SMS – on često prođe i kad poziv ne može.</small>'); sosDraw(); }
function sosDraw() { if (!$('sDD')) { sosOn = false; return; } const f = lastFix; if (!f) { $('sSt').innerHTML = '<span class="warn">Nema GPS pozicije.</span> Izađi na otvoreno i sačekaj.'; $('sDD').textContent = '—'; $('sDMS').textContent = ''; $('sUTM').textContent = '—'; $('sMeta').textContent = ''; $('sNear').innerHTML = '<small>Preuzmi offline regiju (Podešavanja → Offline mape) da se ovdje ispisuje najbliže mjesto i bez interneta.</small>'; return; }
  const age = (Date.now() - f.t) / 6e4; $('sSt').innerHTML = age > 2 ? '<span class="warn">Zadnja poznata pozicija – prije ' + Math.round(age) + ' min</span>' : '<span class="okc">Pozicija uživo</span>';
  $('sDD').textContent = f.lat.toFixed(5) + ', ' + f.lng.toFixed(5); $('sDMS').textContent = dms(f.lat, 'N', 'S') + '  ' + dms(f.lng, 'E', 'W'); $('sUTM').textContent = utm(f.lat, f.lng);
  $('sMeta').innerHTML = 'Visina (GPS): <b>' + (f.alt != null ? Math.round(f.alt) + ' m' : '—') + '</b> · Tačnost: <b>±' + Math.round(f.acc) + ' m</b>';
  const k = Math.cos(rad(f.lat)) * 111.3, best = []; (PL || []).forEach(p => { const dy = (p.a - f.lat) * 111.3, dx = (p.o - f.lng) * k, q = dx * dx + dy * dy; if (best.length < 3 || q < best[best.length - 1].q) { best.push({ p, q }); best.sort((x, y) => x.q - y.q); if (best.length > 3) best.pop(); } });
  $('sNear').innerHTML = best.length ? '<small>Najbliže poznato</small>' + best.map(({ p }) => esc(p.n) + ' <small style="display:inline">(' + (KIND[p.k] || p.k) + ') · ' + fmtD(dist(f, { lat: p.a, lng: p.o })) + ' ' + CARD[Math.round(bearing(f, { lat: p.a, lng: p.o }) / 22.5) % 16] + '</small>').join('<br>') : '<small>Preuzmi offline regiju (Podešavanja → Offline mape) da se ovdje ispisuje najbliže mjesto i bez interneta.</small>'; }
const sosCopy = () => {
  const t = sosText(lastFix);
  if (!t) { sosMsg('Nema GPS signala – izađi na otvoreno i sačekaj lokaciju.', true); gBeep(false); return; }
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(
    () => sosMsg('✓ Pozicija kopirana u međuspremnik.'),
    () => sosMsg('Kopiranje nije podržano – pročitaj koordinate iznad.', true)
  );
};
const sosShare = () => {
  const t = sosText(lastFix);
  if (!t) { sosMsg('Nema GPS signala – izađi na otvoreno i sačekaj lokaciju.', true); gBeep(false); return; }
  if (navigator.share) navigator.share({ text: t }).catch(() => {}); else sosCopy();
};
const sosSms = () => {
  const t = sosText(lastFix);
  if (!t) { sosMsg('Nema GPS signala – izađi na otvoreno i sačekaj lokaciju.', true); gBeep(false); return; }
  location.href = 'sms:?&body=' + encodeURIComponent(t);
};

