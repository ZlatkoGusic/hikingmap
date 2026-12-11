// ViaPeak — Sky compass calibration (Sun, Shadow, Moon, Polaris), ray overlay, prompt & toggle (Level 4)
import {
  navState,
  CAL_HINT,
  fmtSign,
  aimNote,
  calErr
} from './state.js';
import { calTick } from './audio.js';
import {
  setMapRot,
  updCalPill,
  updCalMeta,
  updRotLabel,
  compassListen
} from './compass-heading.js';
import {
  initCalDial,
  syncCalDial,
  setHdgOff,
  rawAim,
  calWalk
} from './compass-dial.js';

let compassSkyListenersBound = false;

export const sunAzPos = (lat, lng, dt) => HikeMath.calcSunPosition(lat, lng, dt);
export const moonAzPos = (lat, lng, dt) => HikeMath.calcMoonPosition(lat, lng, dt);
export const polarisAzPos = (lat, lng, dt) => HikeMath.calcPolarisPosition(lat, lng, dt);

export function gSkyOpts() {
  const ref = me || map.getCenter();
  return HikeMath.getSkyCalibrationOptions(ref.lat, ref.lng, new Date());
}

export function drawSunRay(ref, az, kind) {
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

export function syncCalSkyUi() {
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

export async function calAlignSky() {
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

export function syncSkyListFor(kind) {
  const { opts } = gSkyOpts();
  navState.gSkyList = opts;
  const idx = opts.findIndex(o => o.k === kind);
  if (idx >= 0) navState.gSkyIdx = idx;
}

export function calMoon() {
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

export function calPolaris() {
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

export function calSun(shadow) {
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

export function calSky(idx = 0) {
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

export function calReset() {
  navState.calDone = false; navState.calSavedOff = null; navState.calTarget = null; navState.calSkyAligned = false; navState.driftDeg = null; navState.gpsDiff = 0; navState.gpsBadN = 0; navState.walk = null;
  if (navState.calLine) { map.removeLayer(navState.calLine); navState.calLine = null; } if (navState.calPin) { map.removeLayer(navState.calPin); navState.calPin = null; } navState.calSunSt = null;
  syncCalSkyUi();
  setHdgOff(0, false, false, true);
  $('calHint').textContent = 'Vraćeno na početni kompas telefona.';
}

export function calToggle(on) {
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

export function gStartStandardCompassCal() {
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

export function gStartWalkCompassCal() {
  sheet();
  if (typeof gObjPick !== 'undefined') gObjPick = false;
  calToggle(true);
  setTimeout(() => calWalk(), 80);
}

export function gStartSkyCompassCal() {
  sheet();
  if (typeof gObjPick !== 'undefined') gObjPick = false;
  calToggle(true);
  setTimeout(() => calSky(0), 80);
}

export function gDismissCalPill(permanent = false) {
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

export function gToggleCalPillReminder() {
  navState.gCalPillHidePerm = !navState.gCalPillHidePerm;
  if (!navState.gCalPillHidePerm) navState.gCalPillHideSess = false;
  try { localStorage.setItem('hike_cal_pill_hide', navState.gCalPillHidePerm ? '1' : '0'); } catch (e) {}
  updCalPill();
}

export function gOpenCompassAlignPrompt() {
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

export function initCompassSkyListeners() {
  if (compassSkyListenersBound) return;
  compassSkyListenersBound = true;
  map.on('zoomend', () => {
    if (navState.calOn && navState.calSunSt) drawSunRay(navState.calSunSt.ref, navState.calSunSt.az, navState.calSunSt.shadow);
  });
}
