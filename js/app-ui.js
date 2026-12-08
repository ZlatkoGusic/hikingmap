// ViaPeak — Handheld/Touch UI, Main Menu, 5-Day Weather Ensemble & PWA/Native Platform Bridge
/* === HANDHELD BUTTON-DECK + FULLSCREEN TOUCH MODE CONTROLLER === */
let gTouchMode = true;
try {
  const savedTouch = localStorage.getItem('hike_touch');
  gTouchMode = (typeof HikeMath !== 'undefined' && HikeMath.resolveInitialGloveMode)
    ? !HikeMath.resolveInitialGloveMode(savedTouch)
    : savedTouch !== '0';
} catch (e) {}
if (!gTouchMode) {
  ['dragging','touchZoom','doubleClickZoom','scrollWheelZoom','boxZoom','tapHold'].forEach(h => map[h] && map[h].disable());
  $('q').setAttribute('readonly', 'readonly'); $('q').setAttribute('inputmode', 'none');
}
function gSetTouchMode(on, silent = false) {
  gTouchMode = !!on;
  try { localStorage.setItem('hike_touch', gTouchMode ? '1' : '0'); } catch (e) {}
  document.body.classList.toggle('g-touch', gTouchMode);
  document.body.classList.toggle('g-glove', !gTouchMode);
  const deck = $('gDeck');
  if (deck) deck.hidden = gTouchMode;
  if (!gTouchMode && gStack.length && gStack[gStack.length - 1].id === 'layers') {
    gStack.pop();
    if (!gStack.length) gMenuClose();
  }
  ['dragging','touchZoom','doubleClickZoom','scrollWheelZoom','boxZoom'].forEach(h => {
    if (!map[h]) return;
    if (gTouchMode) map[h].enable(); else map[h].disable();
  });
  if (gTouchMode) { $('q').removeAttribute('readonly'); $('q').removeAttribute('inputmode'); }
  else { $('q').setAttribute('readonly', 'readonly'); $('q').setAttribute('inputmode', 'none'); }
  if (typeof gSnapAltIdx !== 'undefined' && (gSnapAltIdx !== null || gSnapRouteOpen)) {
    gSnapAltIdx = null; gSnapRouteOpen = false;
    if (rSegs.length) routeDraw();
  }
  if (!silent) gBeep(true);
  if ($('gMenu').classList.contains('on')) gMenuRender();
  if ($('ip').style.display === 'block' && $('ip').classList.contains('route-dock') && rSegs.length) routeInfo();
  gUpdateCross(); gTickHud();
  setTimeout(gRefit, 80);
}
map.on('dragstart', () => {
  if (!gTouchMode) return;
  locLock = false;
  if (typeof follow !== 'undefined') follow = false;
  if (typeof mapRot !== 'undefined' && mapRot) {
    if (typeof window.gReleaseCompassBearingLock === 'function') window.gReleaseCompassBearingLock();
    else { mapRot = false; mapRotDeg = 0; mapAng = 0; lastCrDeg = 0; }
  }
  const hadRt = gSnapRtIdx !== null || gSnapAltIdx !== null || gSnapRouteOpen;
  const hadMk = !!gSnapMk;
  if (hadRt || hadMk || gSnapTrk) {
    gSnapMk = null; gSnapTrk = null; gSnapRtIdx = null; gSnapAltIdx = null; gSnapRouteOpen = false;
    if (hadRt && rPts.length) routeDraw();
    if (hadMk) drawMarks();
  }
  if (typeof navT !== 'undefined' && navT && navT.rt && navT.prof === 'car' && typeof gScheduleCarNavResume === 'function') {
    gScheduleCarNavResume();
  }
  if (typeof updRotLabel === 'function') updRotLabel();
  gTickHud();
});
map.on('moveend', () => {
  if (!gTouchMode) return;
  if ($('sheet').style.display === 'block' || $('gMenu').classList.contains('on')) return;
  if ($('ip').style.display === 'block' && $('ip').classList.contains('route-dock')) return;
  const canSnapRoute = mode === 'route' && rPts.length > 0;
  const canSnapMapObj = !locLock && !gAimActive() && (MK.length > 0 || (curTrack && trk.getLayers().length > 0));
  if (!canSnapRoute && !canSnapMapObj) return;
  gCheckSnap(); gUpdateCross(); gTickHud();
});

let gStack = [], gIdx = 0, gLayIdx = 0, gSheetIdx = 0, gObjPick = false, gDispMode = 0, gSosHintUntil = 0, gNavExitUntil = 0, gTrkClearUntil = 0, gRotHintUntil = 0, gSnapMk = null, gSnapTrk = null, gSnapRtIdx = null, gSnapAltIdx = null, gSnapRouteOpen = false, gSnapCool = 0, gReturnMenu = null;
let gKbdOn = true, gSearchZone = 'kbd', gSearchPrevZone = 'kbd', gCatIdx = 0, gActiveQuickCat = '', gKr = 0, gKc = 0, gMkKbdOn = false, gMkKr = 0, gMkKc = 0;
let gRadOn = false, gRadStr = '500', gRadR = 4, gRadC = 0, gRadCenter = null;
const gRadRows = [
  ['1','2','3'],
  ['4','5','6'],
  ['7','8','9'],
  ['CLR','0','⌫'],
  ['NACRTAJ','NACRTAJ','NACRTAJ']
];
function gOpenRadius(centerPt = null) {
  if (calOn) calToggle(false);
  mode = null; pickCb = null; gObjPick = false;
  gRadOn = false; gRadCenter = null; gReturnMenu = null;
  sheet();
  const r = HikeMath.resolveInitialRadiusMeters(gRadStr, (typeof gRadProt !== 'undefined' && gRadProt) ? gRadProt.radiusM : null);
  gRadStr = String(r);
  const hadCustomCenter = !!centerPt;
  const c = hadCustomCenter
    ? L.latLng(centerPt.lat, centerPt.lng)
    : ((typeof gRadProt !== 'undefined' && gRadProt && !gRadProt.followMe) ? gRadProt.center : (me || gCrossLatLng()));
  const followMe = hadCustomCenter
    ? false
    : ((typeof gRadProt !== 'undefined' && gRadProt) ? !!gRadProt.followMe : !!me);
  drawRadius(c, r, null, { followMe });
  gUpdateCross(); gTickHud();
}
function gRadTap(r, c) { gRadR = r; gRadC = c; gBeep(true); gRadPress(); }
function gRadRender() {
  const v = $('gNumVal'), el = $('gNumKbd'); if (!v || !el) return;
  const num = parseInt(gRadStr, 10) || 0;
  v.textContent = (gRadStr || '0') + ' m' + (num >= 1000 ? ' (' + (num / 1000).toFixed(2) + ' km)' : '');
  let out = '';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      const ch = gRadRows[r][c], isAct = ch === 'CLR' || ch === '⌫';
      const sel = r === gRadR && c === gRadC;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gRadTap(' + r + ',' + c + ')">' + ch + '</i>';
    }
  }
  out += '<i class="go ' + (gRadR === 4 ? 'kSel' : '') + '" onclick="gRadTap(4,0)">NACRTAJ KRUG</i>';
  el.innerHTML = out;
}
function gRadPress() {
  if (gRadR === 4) {
    const r = parseInt(gRadStr, 10);
    if (!r || r < 1) { gBeep(false); return; }
    const hadCustomCenter = !!gRadCenter;
    const c = gRadCenter || me || gCrossLatLng();
    gRadCenter = null; gRadOn = false; gReturnMenu = null; sheet();
    drawRadius(c, r, null, { followMe: !hadCustomCenter && !!me });
    gUpdateCross(); gTickHud();
    return;
  }
  const ch = gRadRows[gRadR][gRadC];
  if (ch === 'CLR') gRadStr = '';
  else if (ch === '⌫') gRadStr = gRadStr.slice(0, -1);
  else if (gRadStr.length < 6) gRadStr = (gRadStr === '0' ? '' : gRadStr) + ch;
  gRadRender();
}

/* ---------- 5-Dnevna Vremenska Prognoza (Prosjek / ICON / ECMWF / ALADIN) ---------- */
const WX_MODELS_UI = [
  { id: 'prosjek', label: 'Prosjek' },
  { id: 'icon_seamless', label: 'ICON' },
  { id: 'ecmwf_ifs025', label: 'ECMWF' },
  { id: 'chmi_aladin_seamless', label: 'ALADIN' }
];
const WX_DAYS_FULL = ['Nedjelja', 'Ponedjeljak', 'Utorak', 'Srijeda', 'Četvrtak', 'Petak', 'Subota'];
const WX_DAYS_SHORT = ['Ned', 'Pon', 'Uto', 'Sri', 'Čet', 'Pet', 'Sub'];
const WX_TEMP_STOPS = [
  { t: -15, c: [30, 58, 138] },
  { t: 0, c: [59, 130, 246] },
  { t: 10, c: [34, 197, 94] },
  { t: 20, c: [234, 179, 8] },
  { t: 28, c: [249, 115, 22] },
  { t: 35, c: [239, 68, 68] },
  { t: 42, c: [127, 29, 29] }
];
let gWxOn = false, gWxModel = 'prosjek', gWxZone = 'chart', gWxModelFocus = 0, gWxUnbindWin = null;
let gWxRaw = null, gWxData = [], gWxSunMap = {}, gWxIdx = 0, gWxNowIdx = 0, gWxReqId = 0, gWxPlaceReqId = 0;
let gWxActiveLine = false, gWxHideTimer = null, gWxIconUid = 0, gWxLastLL = null, gWxLastFetchMs = 0;
const gWxPlaceCache = {};

function wxShiftDate(datumStr, days) {
  const [g, m, d] = datumStr.split('-').map(Number);
  const dt = new Date(g, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
function wxParseTime(apiStr) { return new Date(apiStr + 'Z'); }
function wxIsSnow(code) { return (code >= 71 && code <= 77) || code === 85 || code === 86; }
function wxEstCloud(code) {
  if (code === 0) return 5;
  if (code === 1) return 25;
  if (code === 2) return 55;
  if (code === 3) return 95;
  if (code === 45 || code === 48) return 90;
  if (code >= 51) return 90;
  return 50;
}
function wxTempColor(temp) {
  const s = WX_TEMP_STOPS;
  if (temp <= s[0].t) return `rgb(${s[0].c.join(',')})`;
  for (let i = 0; i < s.length - 1; i++) {
    if (temp >= s[i].t && temp <= s[i + 1].t) {
      const f = (temp - s[i].t) / (s[i + 1].t - s[i].t);
      const c = s[i].c.map((v, k) => Math.round(v + (s[i + 1].c[k] - v) * f));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return `rgb(${s[s.length - 1].c.join(',')})`;
}
function wxSmoothPath(pts) {
  if (!pts || !pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}
function wxFindDaily(daily, base, idx) {
  const ms = HikeMath.WEATHER_MODELS;
  for (let i = 0; i < ms.length; i++) {
    const arr = daily[base + '_' + ms[i]];
    if (arr && arr[idx] != null) return arr[idx];
  }
  return daily[base] ? daily[base][idx] : null;
}
function wxIconVariant(code, dark, mm) {
  if (code === 0) return dark ? 'vedro_noc' : 'vedro_dan';
  if (code === 1) return dark ? 'malo_oblacno_noc' : 'malo_oblacno_dan';
  if (code === 2) return dark ? 'umjereno_oblacno_noc' : 'umjereno_oblacno_dan';
  if (code === 3) return 'oblacno';
  if (code === 45) return 'magla';
  if (code === 48) return 'ledena_magla';
  if (code === 51) return 'rosulja_slaba';
  if (code === 53) return 'rosulja_srednja';
  if (code === 55) return 'rosulja_jaka';
  if (code === 56 || code === 66) return 'ledena_kisa_slaba';
  if (code === 57 || code === 67) return 'ledena_kisa_jaka';
  if (code >= 61 && code <= 65) {
    if (code === 65 || mm >= 3.5) return 'kisa_jaka';
    if (code === 63 || mm >= 1.2) return 'kisa_srednja';
    return 'kisa_slaba';
  }
  if (code >= 80 && code <= 82) {
    if (code === 82 || mm >= 4.0) return dark ? 'pljusak_jak_noc' : 'pljusak_jak_dan';
    if (code === 81 || mm >= 1.5) return dark ? 'pljusak_srednji_noc' : 'pljusak_srednji_dan';
    return dark ? 'pljusak_slab_noc' : 'pljusak_slab_dan';
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    if (code === 75 || code === 86 || mm >= 2.5) return 'snijeg_jak';
    if (code === 73 || code === 77 || mm >= 1.0) return 'snijeg_srednji';
    return 'snijeg_slab';
  }
  if (code === 95) return mm >= 4.0 ? 'nevrijeme_jako' : 'grmljavina';
  if (code >= 96) return 'nevrijeme_grad';
  return dark ? 'malo_oblacno_noc' : 'malo_oblacno_dan';
}
function wxIconInner(code, dark, mm, uid) {
  const v = wxIconVariant(code, dark, mm || 0);
  const defs = `<defs>
    <radialGradient id="wxSun_${uid}" cx="35%" cy="30%" r="65%"><stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="#facc15"/><stop offset="100%" stop-color="#ea580c"/></radialGradient>
    <radialGradient id="wxMoon_${uid}" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#fef9c3"/><stop offset="60%" stop-color="#fde047"/><stop offset="100%" stop-color="#ca8a04"/></radialGradient>
    <linearGradient id="wxCL_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#ffffff"/><stop offset="60%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#94a3b8"/></linearGradient>
    <linearGradient id="wxCM_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#f1f5f9"/><stop offset="55%" stop-color="#94a3b8"/><stop offset="100%" stop-color="#475569"/></linearGradient>
    <linearGradient id="wxCD_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#64748b"/><stop offset="55%" stop-color="#334155"/><stop offset="100%" stop-color="#0f172a"/></linearGradient>
    <linearGradient id="wxDL_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#7dd3fc"/><stop offset="100%" stop-color="#2563eb"/></linearGradient>
    <linearGradient id="wxDH_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient>
    <linearGradient id="wxBt_${uid}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="#facc15"/><stop offset="100%" stop-color="#ea580c"/></linearGradient>
  </defs>`;
  const sun = (cx, cy, r) => {
    let rays = '';
    for (let a = 0; a < 360; a += 45) {
      const rd = a * Math.PI / 180;
      rays += `<line x1="${(cx + Math.cos(rd) * (r + 3.2)).toFixed(1)}" y1="${(cy + Math.sin(rd) * (r + 3.2)).toFixed(1)}" x2="${(cx + Math.cos(rd) * (r + 7.2)).toFixed(1)}" y2="${(cy + Math.sin(rd) * (r + 7.2)).toFixed(1)}" stroke="#f59e0b" stroke-width="2.8" stroke-linecap="round"/>`;
    }
    return `<g>${rays}<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#wxSun_${uid})"/></g>`;
  };
  const moon = (tx, ty, sc) => `<g transform="translate(${tx},${ty}) scale(${sc || 1})"><path d="M 28,12 A 14,14 0 1,0 42,28 A 11,11 0 1,1 28,12 Z" fill="url(#wxMoon_${uid})"/><circle cx="16" cy="14" r="1.4" fill="#fef08a"/><circle cx="44" cy="13" r="1.7" fill="#fef08a"/></g>`;
  const cloud = (gId, tx, ty, sc, op) => `<g transform="translate(${tx || 0},${ty || 0}) scale(${sc || 1})" opacity="${op == null ? 1 : op}"><path d="M 17,42 H 47 A 9,9 0 0,0 49,24.3 A 12.5,12.5 0 0,0 25.2,20.5 A 9.5,9.5 0 0,0 11,29.5 A 7.5,7.5 0 0,0 17,42 Z" fill="url(#${gId}_${uid})"/></g>`;
  const drop = (x, y, len, w, g) => `<line x1="${x}" y1="${y}" x2="${(x - len * 0.35).toFixed(1)}" y2="${(y + len).toFixed(1)}" stroke="url(#${g || 'wxDL'}_${uid})" stroke-width="${w || 2.6}" stroke-linecap="round"/>`;
  const flake = (cx, cy, r) => {
    const rr = r || 3.6;
    return `<g stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"><line x1="${cx - rr}" y1="${cy}" x2="${cx + rr}" y2="${cy}"/><line x1="${(cx - rr * 0.5).toFixed(1)}" y1="${(cy - rr * 0.86).toFixed(1)}" x2="${(cx + rr * 0.5).toFixed(1)}" y2="${(cy + rr * 0.86).toFixed(1)}"/><line x1="${(cx + rr * 0.5).toFixed(1)}" y1="${(cy - rr * 0.86).toFixed(1)}" x2="${(cx - rr * 0.5).toFixed(1)}" y2="${(cy + rr * 0.86).toFixed(1)}"/></g>`;
  };
  const bolt = (tx, ty, sc) => `<g transform="translate(${tx || 0},${ty || 0}) scale(${sc || 1})"><polygon points="31,34 22,47 29,47 26,59 40,43 32,43 36,34" fill="url(#wxBt_${uid})"/></g>`;
  let body = '';
  switch (v) {
    case 'vedro_dan': body = sun(32, 32, 13.5); break;
    case 'vedro_noc': body = moon(2, 4, 1.15); break;
    case 'malo_oblacno_dan': body = sun(23, 23, 10.5) + cloud('wxCL', 4, 6, 0.95); break;
    case 'malo_oblacno_noc': body = moon(-5, -2, 0.95) + cloud('wxCL', 4, 6, 0.95); break;
    case 'umjereno_oblacno_dan': body = sun(21, 21, 9.5) + cloud('wxCM', 8, 1, 0.82, 0.85) + cloud('wxCL', 1, 6, 0.98); break;
    case 'umjereno_oblacno_noc': body = moon(-7, -4, 0.88) + cloud('wxCM', 8, 1, 0.82, 0.85) + cloud('wxCL', 1, 6, 0.98); break;
    case 'oblacno': body = cloud('wxCM', 8, -2, 0.88, 0.9) + cloud('wxCL', -2, 5, 1.0); break;
    case 'magla': body = cloud('wxCM', 0, -3, 0.95, 0.75) + '<g stroke="#94a3b8" stroke-width="2.8" stroke-linecap="round"><line x1="14" y1="45" x2="50" y2="45"/><line x1="18" y1="51" x2="46" y2="51"/><line x1="22" y1="57" x2="42" y2="57"/></g>'; break;
    case 'ledena_magla': body = cloud('wxCM', 0, -3, 0.95, 0.78) + '<g stroke="#06b6d4" stroke-width="2.6" stroke-linecap="round"><line x1="14" y1="45" x2="50" y2="45"/><line x1="18" y1="52" x2="46" y2="52"/></g>' + flake(32, 58, 3.2); break;
    case 'rosulja_slaba': body = cloud('wxCL', 0, -2, 0.98) + drop(26, 45, 5, 2.0) + drop(38, 46, 5, 2.0); break;
    case 'rosulja_srednja': body = cloud('wxCM', 0, -2, 0.98) + drop(22, 45, 5.5, 2.1) + drop(32, 47, 5.5, 2.1) + drop(42, 45, 5.5, 2.1); break;
    case 'rosulja_jaka': body = cloud('wxCM', 6, -5, 0.84, 0.85) + cloud('wxCM', -2, 0, 0.98) + drop(20, 45, 6, 2.2) + drop(28, 48, 6, 2.2) + drop(36, 45, 6, 2.2) + drop(44, 48, 6, 2.2); break;
    case 'kisa_slaba': body = cloud('wxCL', 0, -2, 0.98) + drop(26, 44, 8.5, 2.6, 'wxDL') + drop(38, 45, 8.5, 2.6, 'wxDL'); break;
    case 'kisa_srednja': body = cloud('wxCM', 6, -5, 0.84, 0.8) + cloud('wxCM', -2, 0, 0.98) + drop(21, 44, 10, 2.8, 'wxDH') + drop(32, 46, 10.5, 2.8, 'wxDH') + drop(43, 44, 10, 2.8, 'wxDH'); break;
    case 'kisa_jaka': body = cloud('wxCD', 7, -5, 0.86, 0.9) + cloud('wxCD', -2, 0, 1.0) + drop(18, 43, 13, 3.0, 'wxDH') + drop(25, 45, 13.5, 3.0, 'wxDH') + drop(32, 43, 13.5, 3.0, 'wxDH') + drop(39, 45, 13.5, 3.0, 'wxDH') + drop(46, 43, 13, 3.0, 'wxDH'); break;
    case 'pljusak_slab_dan': body = sun(20, 19, 9) + cloud('wxCL', 2, 1, 0.95) + drop(27, 45, 8.5, 2.6, 'wxDL') + drop(39, 46, 8.5, 2.6, 'wxDL'); break;
    case 'pljusak_slab_noc': body = moon(-7, -5, 0.85) + cloud('wxCL', 2, 1, 0.95) + drop(27, 45, 8.5, 2.6, 'wxDL') + drop(39, 46, 8.5, 2.6, 'wxDL'); break;
    case 'pljusak_srednji_dan': body = sun(20, 19, 9) + cloud('wxCM', 2, 1, 0.96) + drop(22, 44, 10, 2.8, 'wxDH') + drop(33, 46, 10.5, 2.8, 'wxDH') + drop(44, 44, 10, 2.8, 'wxDH'); break;
    case 'pljusak_srednji_noc': body = moon(-7, -5, 0.85) + cloud('wxCM', 2, 1, 0.96) + drop(22, 44, 10, 2.8, 'wxDH') + drop(33, 46, 10.5, 2.8, 'wxDH') + drop(44, 44, 10, 2.8, 'wxDH'); break;
    case 'pljusak_jak_dan': body = sun(19, 18, 8.5) + cloud('wxCD', 2, 1, 0.98) + drop(19, 44, 12.5, 3.0, 'wxDH') + drop(27, 46, 13, 3.0, 'wxDH') + drop(35, 44, 13, 3.0, 'wxDH') + drop(43, 46, 12.5, 3.0, 'wxDH'); break;
    case 'pljusak_jak_noc': body = moon(-7, -5, 0.85) + cloud('wxCD', 2, 1, 0.98) + drop(19, 44, 12.5, 3.0, 'wxDH') + drop(27, 46, 13, 3.0, 'wxDH') + drop(35, 44, 13, 3.0, 'wxDH') + drop(43, 46, 12.5, 3.0, 'wxDH'); break;
    case 'ledena_kisa_slaba': body = cloud('wxCM', 0, -2, 0.98) + drop(23, 44, 9, 2.6, 'wxDL') + flake(33, 50, 3.4) + drop(43, 44, 9, 2.6, 'wxDL'); break;
    case 'ledena_kisa_jaka': body = cloud('wxCD', 0, -2, 1.0) + drop(19, 44, 11, 2.8, 'wxDH') + flake(27, 51, 3.6) + drop(35, 44, 11, 2.8, 'wxDH') + flake(43, 51, 3.6); break;
    case 'snijeg_slab': body = cloud('wxCL', 0, -2, 0.98) + flake(25, 49, 3.5) + flake(39, 50, 3.5); break;
    case 'snijeg_srednji': body = cloud('wxCM', 0, -2, 0.98) + flake(21, 48, 3.6) + flake(32, 53, 3.8) + flake(43, 48, 3.6); break;
    case 'snijeg_jak': body = cloud('wxCD', 6, -5, 0.85, 0.88) + cloud('wxCM', -2, 0, 1.0) + flake(18, 47, 3.5) + flake(27, 54, 3.8) + flake(35, 47, 3.6) + flake(44, 54, 3.8); break;
    case 'grmljavina': body = cloud('wxCD', 6, -5, 0.85, 0.88) + cloud('wxCD', -2, 0, 0.98) + drop(20, 44, 9.5, 2.6, 'wxDH') + drop(44, 44, 9.5, 2.6, 'wxDH') + bolt(0, 0, 1); break;
    case 'nevrijeme_jako': body = cloud('wxCD', 7, -5, 0.86, 0.92) + cloud('wxCD', -2, 0, 1.0) + drop(18, 43, 12.5, 2.9, 'wxDH') + drop(25, 45, 12.5, 2.9, 'wxDH') + drop(42, 44, 12.5, 2.9, 'wxDH') + drop(48, 43, 12.5, 2.9, 'wxDH') + bolt(0, 0, 1.04); break;
    case 'nevrijeme_grad': body = cloud('wxCD', 7, -5, 0.86, 0.95) + cloud('wxCD', -2, 0, 1.0) + drop(18, 43, 11, 2.8, 'wxDH') + drop(45, 43, 11, 2.8, 'wxDH') + bolt(-4, 0, 1.0) + '<circle cx="23" cy="56" r="2.5" fill="#e0f2fe" stroke="#38bdf8" stroke-width="1"/><circle cx="38" cy="55" r="2.7" fill="#e0f2fe" stroke="#38bdf8" stroke-width="1"/><circle cx="44" cy="58" r="2.3" fill="#e0f2fe" stroke="#38bdf8" stroke-width="1"/>'; break;
  }
  return defs + body;
}
function wxHeroIconSvg(code, dark, mm) {
  gWxIconUid++;
  return `<svg width="38" height="38" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${wxIconInner(code, dark, mm, 'h' + gWxIconUid)}</svg>`;
}
function wxBuildSeries(hourly, daily, offsetSec) {
  const now = new Date(Date.now() + (offsetSec || 0) * 1000);
  gWxSunMap = {};
  if (daily && Array.isArray(daily.time)) {
    daily.time.forEach((ds, i) => {
      const sr = wxFindDaily(daily, 'sunrise', i), ss = wxFindDaily(daily, 'sunset', i);
      if (sr && ss) gWxSunMap[ds] = { sunrise: wxParseTime(sr), sunset: wxParseTime(ss) };
    });
  }
  let curIdx = hourly.time.findIndex(t => wxParseTime(t) > now) - 1;
  if (curIdx < 0) curIdx = 0;
  const todayStr = hourly.time[curIdx]
    ? hourly.time[curIdx].split('T')[0]
    : `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
  let startIdx = hourly.time.findIndex(t => t.startsWith(todayStr));
  if (startIdx < 0) startIdx = curIdx;
  const totalHrs = 24 * 5;
  gWxNowIdx = Math.max(0, Math.min(totalHrs - 1, curIdx - startIdx));
  let validCount = 0;
  const rows = hourly.time.slice(startIdx, startIdx + totalHrs).map((t, i) => {
    const gi = startIdx + i;
    const parts = t.split('T');
    const datum = parts[0], vreme = parts[1] || '00:00';
    const satNum = parseInt(vreme.split(':')[0], 10) || 0;
    const itemDate = wxParseTime(t);
    const sunD = gWxSunMap[datum];
    const jeMrak = sunD ? (itemDate < sunD.sunrise || itemDate > sunD.sunset) : (satNum < 5 || satNum > 20);
    const agg = HikeMath.aggregateWeatherHour(hourly, gi, gWxModel);
    if (agg.hasData) validCount++;
    return {
      fullIso: t, datum, vreme, satNum, jeMrak,
      hasData: agg.hasData,
      temp: agg.temp !== null ? Math.round(agg.temp) : null,
      rawTemp: agg.temp,
      feels: agg.feels !== null ? agg.feels : agg.temp,
      pop: agg.pop,
      mm: agg.mm,
      vjetar: Math.round(agg.wind),
      udari: Math.round(agg.gusts),
      smjer: agg.windDir,
      pritisak: agg.pressure,
      oblacnost: agg.cloud !== null ? Math.min(100, Math.max(0, agg.cloud)) : wxEstCloud(agg.code),
      picto: agg.code
    };
  });
  return { rows, validCount };
}
function wxRenderChart() {
  const bg = $('wxChartBg'), svg = $('wxSvg'), horiz = $('wxHorizon'), notice = $('wxNotice');
  if (!bg || !svg) return;
  bg.innerHTML = '';
  if (!gWxRaw || !gWxData.length) return;
  const startDatum = gWxData[0].datum;
  const ns = 'http://www.w3.org/2000/svg';
  const Y_HDR = 22, Y_TOP = 66, Y_BASE = 122, Y_WIND_BOT = 152, Y_CLD_TOP = 154, BASE_Y = 232;
  const DAY_W = 320, DAYS = 5, TOT_W = DAY_W * DAYS;
  svg.setAttribute('viewBox', `0 0 ${TOT_W} 236`);
  svg.style.width = `${TOT_W}px`;
  if (horiz) {
    horiz.setAttribute('x1', '0'); horiz.setAttribute('y1', BASE_Y.toFixed(1));
    horiz.setAttribute('x2', TOT_W.toFixed(1)); horiz.setAttribute('y2', BASE_Y.toFixed(1));
  }
  const isDay = (document.body.dataset.theme || gThemeId || 'day') === 'day';
  const colMain = isDay ? '#0f172a' : '#ecf1ee';
  const colSub = isDay ? '#475569' : '#93a19b';
  const colLine = isDay ? '#cbd5e1' : '#2d373c';
  const colNight = isDay ? '#cbd5e1' : '#06080a';
  const colNightOp = isDay ? '0.34' : '0.52';
  const colWindBg = isDay ? '#f1f5f9' : '#161b1e';
  const colHalo = isDay ? '#ffffff' : '#0e1214';
  const colPress = isDay ? '#1d4ed8' : '#93c5fd';
  const colTempStroke = isDay ? '#d97706' : '#fbbf24';
  const colRainTxt = isDay ? '#1d4ed8' : '#60a5fa';
  const colSnowTxt = isDay ? '#0284c7' : '#22d3ee';
  const startAll = wxParseTime(`${startDatum}T00:00`);
  const endAll = wxParseTime(`${wxShiftDate(startDatum, DAYS - 1)}T23:59`);
  const spanAll = Math.max(1, endAll - startAll);
  const samples = [];
  gWxData.forEach((p, idx) => {
    if (!p.hasData || p.rawTemp === null) return;
    const t = wxParseTime(p.fullIso);
    const x = ((t - startAll) / spanAll) * TOT_W;
    samples.push({
      idx, t, x, iso: p.fullIso, temp: p.rawTemp, feels: p.feels !== null ? p.feels : p.rawTemp,
      pop: p.pop, oblacnost: p.oblacnost, mm: p.mm, vjetar: p.vjetar, udari: p.udari,
      smjer: p.smjer, pritisak: p.pritisak, code: p.picto
    });
  });
  if (samples.length < 2) {
    if (notice) {
      notice.className = 'wxNotice';
      notice.textContent = gWxModel === 'chmi_aladin_seamless'
        ? 'ALADIN ne pokriva ovu regiju — izaberi Prosjek, ICON ili ECMWF.'
        : 'Nema podataka za odabrani model na ovoj lokaciji.';
      notice.style.display = 'block';
    }
    const ind = $('wxInd'); if (ind) ind.innerHTML = '';
    return;
  }
  if (notice) notice.style.display = 'none';

  const temps = samples.map(u => u.temp);
  const minT = Math.min(...temps), maxT = Math.max(...temps), spanT = Math.max(4, maxT - minT);
  const press = samples.map(u => u.pritisak);
  const minP = Math.min(...press) - 2, maxP = Math.max(...press) + 2, spanP = Math.max(6, maxP - minP);
  const yTemp = v => (Y_BASE - 16) - ((v - minT) / spanT) * (Y_BASE - 16 - (Y_TOP + 6));
  const yPress = v => (BASE_Y - 36) - ((v - minP) / spanP) * ((BASE_Y - 36) - (Y_CLD_TOP + 12));

  // 1. Night shading per day
  for (let d = 0; d < DAYS; d++) {
    const ds = wxShiftDate(startDatum, d), sInfo = gWxSunMap[ds], xOff = d * DAY_W;
    const d0 = wxParseTime(`${ds}T00:00`), d1 = wxParseTime(`${ds}T23:59`);
    const xDay = t => xOff + Math.min(1, Math.max(0, (t - d0) / (d1 - d0))) * DAY_W;
    if (sInfo) {
      if (sInfo.sunrise > d0) {
        const w = Math.max(0, xDay(sInfo.sunrise) - xOff);
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', xOff.toFixed(1)); r.setAttribute('y', Y_HDR.toFixed(1));
        r.setAttribute('width', w.toFixed(1)); r.setAttribute('height', (BASE_Y - Y_HDR).toFixed(1));
        r.setAttribute('fill', colNight); r.setAttribute('opacity', colNightOp);
        bg.appendChild(r);
      }
      if (sInfo.sunset < d1) {
        const xv = xDay(sInfo.sunset), w = Math.max(0, (xOff + DAY_W) - xv);
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', xv.toFixed(1)); r.setAttribute('y', Y_HDR.toFixed(1));
        r.setAttribute('width', w.toFixed(1)); r.setAttribute('height', (BASE_Y - Y_HDR).toFixed(1));
        r.setAttribute('fill', colNight); r.setAttribute('opacity', colNightOp);
        bg.appendChild(r);
      }
    }
  }
  // Wind band background
  const wb = document.createElementNS(ns, 'rect');
  wb.setAttribute('x', '0'); wb.setAttribute('y', Y_BASE.toFixed(1));
  wb.setAttribute('width', TOT_W.toFixed(1)); wb.setAttribute('height', (Y_WIND_BOT - Y_BASE).toFixed(1));
  wb.setAttribute('fill', colWindBg); wb.setAttribute('opacity', '0.94');
  bg.appendChild(wb);

  // 2. Temperature gradient fill + curve
  samples.forEach(u => {
    u.yT = yTemp(u.temp);
    if (gWxData[u.idx]) { gWxData[u.idx].svgX = u.x; gWxData[u.idx].svgYTemp = u.yT; }
  });
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', `${a.x.toFixed(1)},${Y_BASE.toFixed(1)} ${a.x.toFixed(1)},${a.yT.toFixed(1)} ${b.x.toFixed(1)},${b.yT.toFixed(1)} ${b.x.toFixed(1)},${Y_BASE.toFixed(1)}`);
    poly.setAttribute('fill', wxTempColor((a.temp + b.temp) / 2));
    poly.setAttribute('opacity', isDay ? '0.28' : '0.42');
    bg.appendChild(poly);
  }
  const tPath = document.createElementNS(ns, 'path');
  tPath.setAttribute('d', wxSmoothPath(samples.map(u => ({ x: u.x, y: u.yT }))));
  tPath.setAttribute('fill', 'none'); tPath.setAttribute('stroke', colTempStroke);
  tPath.setAttribute('stroke-width', '2.2'); tPath.setAttribute('opacity', '0.92');
  bg.appendChild(tPath);

  // 3. Cloud altitude grid + cloud layers + pressure + precipitation
  [168, 184, 200, 216].forEach((gy, i) => {
    const gl = document.createElementNS(ns, 'line');
    gl.setAttribute('x1', '0'); gl.setAttribute('y1', gy.toFixed(1));
    gl.setAttribute('x2', TOT_W.toFixed(1)); gl.setAttribute('y2', gy.toFixed(1));
    gl.setAttribute('stroke', colLine); gl.setAttribute('stroke-width', '0.7');
    gl.setAttribute('stroke-dasharray', '3,3'); gl.setAttribute('opacity', '0.55');
    bg.appendChild(gl);
    const vl = document.createElementNS(ns, 'text');
    vl.setAttribute('x', '4'); vl.setAttribute('y', (gy - 2).toFixed(1));
    vl.setAttribute('font-size', '7.5'); vl.setAttribute('font-weight', '600');
    vl.setAttribute('fill', colSub); vl.setAttribute('opacity', '0.78');
    vl.textContent = ['9km', '5km', '3km', '1km'][i];
    bg.appendChild(vl);
  });
  const yCldMid = 183;
  const addCld = (thr, f, col, op) => {
    const top = [], bot = [];
    samples.forEach(u => {
      const act = Math.max(0, u.oblacnost - thr) / (100 - thr);
      const hh = act * 23 * f;
      top.push({ x: u.x, y: yCldMid - hh });
      bot.unshift({ x: u.x, y: yCldMid + hh * 0.85 });
    });
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', top.concat(bot).map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    poly.setAttribute('fill', col); poly.setAttribute('opacity', op);
    bg.appendChild(poly);
  };
  addCld(12, 1.0, '#64748b', '0.25');
  addCld(38, 0.72, '#475569', '0.35');
  addCld(65, 0.45, '#334155', '0.50');

  const pPath = document.createElementNS(ns, 'path');
  pPath.setAttribute('d', wxSmoothPath(samples.map(u => ({ x: u.x, y: yPress(u.pritisak) }))));
  pPath.setAttribute('fill', 'none'); pPath.setAttribute('stroke', colPress);
  pPath.setAttribute('stroke-width', '1.2'); pPath.setAttribute('opacity', '0.85');
  bg.appendChild(pPath);

  samples.forEach(u => {
    const hasP = u.mm >= 0.1 || (u.pop >= 55 && u.oblacnost >= 35);
    u.barH = 0;
    if (hasP) {
      const eff = u.mm >= 0.1 ? u.mm : ((u.pop - 50) / 50) * 0.6;
      const h = Math.min(30, Math.max(4, eff * 7 + (u.pop / 100) * 6));
      u.barH = h;
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', (u.x - 2.2).toFixed(1)); r.setAttribute('y', (BASE_Y - h).toFixed(1));
      r.setAttribute('width', '4.4'); r.setAttribute('height', h.toFixed(1)); r.setAttribute('rx', '1');
      r.setAttribute('fill', wxIsSnow(u.code) ? '#06b6d4' : '#2563eb'); r.setAttribute('opacity', '0.92');
      bg.appendChild(r);
    }
  });
  let lastMmIdx = -10;
  samples.forEach((u, idx) => {
    if (u.mm >= 0.2 && idx - lastMmIdx >= 4) {
      const pm = idx > 0 ? samples[idx - 1].mm : 0;
      const nm = idx < samples.length - 1 ? samples[idx + 1].mm : 0;
      if (u.mm >= pm && u.mm >= nm) {
        let mh = u.barH || 0;
        for (let k = Math.max(0, idx - 1); k <= Math.min(samples.length - 1, idx + 1); k++) {
          if ((samples[k].barH || 0) > mh) mh = samples[k].barH;
        }
        const tx = document.createElementNS(ns, 'text');
        tx.setAttribute('x', u.x.toFixed(1)); tx.setAttribute('y', (BASE_Y - mh - 4).toFixed(1));
        tx.setAttribute('text-anchor', 'middle'); tx.setAttribute('font-size', '7.5'); tx.setAttribute('font-weight', '800');
        tx.setAttribute('fill', wxIsSnow(u.code) ? colSnowTxt : colRainTxt);
        tx.setAttribute('stroke', colHalo); tx.setAttribute('stroke-width', '2.5'); tx.setAttribute('paint-order', 'stroke');
        tx.textContent = `${u.mm.toFixed(1)}mm`;
        bg.appendChild(tx);
        lastMmIdx = idx;
      }
    }
  });

  [Y_HDR, Y_BASE, Y_WIND_BOT].forEach(yL => {
    const hl = document.createElementNS(ns, 'line');
    hl.setAttribute('x1', '0'); hl.setAttribute('y1', yL.toFixed(1));
    hl.setAttribute('x2', TOT_W.toFixed(1)); hl.setAttribute('y2', yL.toFixed(1));
    hl.setAttribute('stroke', colLine); hl.setAttribute('stroke-width', '1');
    bg.appendChild(hl);
  });

  // 4. Per-day headers, 3h icons, temps, wind arrows & gusts
  const COLS = [1, 4, 7, 10, 13, 16, 19, 22];
  for (let d = 0; d < DAYS; d++) {
    const ds = wxShiftDate(startDatum, d), sInfo = gWxSunMap[ds], xOff = d * DAY_W;
    if (d > 0) {
      const sep = document.createElementNS(ns, 'line');
      sep.setAttribute('x1', xOff.toFixed(1)); sep.setAttribute('y1', '0');
      sep.setAttribute('x2', xOff.toFixed(1)); sep.setAttribute('y2', BASE_Y.toFixed(1));
      sep.setAttribute('stroke', colLine); sep.setAttribute('stroke-width', '1.3');
      bg.appendChild(sep);
    }
    const [gN, mN, dN] = ds.split('-').map(Number);
    const txtDay = `${WX_DAYS_FULL[new Date(gN, mN - 1, dN).getDay()]} ${dN}`;
    const dl = document.createElementNS(ns, 'text');
    dl.setAttribute('x', (xOff + 10).toFixed(1)); dl.setAttribute('y', '15');
    dl.setAttribute('text-anchor', 'start'); dl.setAttribute('font-size', '11'); dl.setAttribute('font-weight', '800');
    dl.setAttribute('fill', colMain); dl.textContent = txtDay;
    bg.appendChild(dl);

    const daySamples = samples.filter(u => u.iso.startsWith(ds));
    const maxPop = daySamples.length ? Math.max(...daySamples.map(u => u.pop)) : 0;
    const dotC = maxPop >= 60 ? '#3b82f6' : (maxPop >= 30 ? '#eab308' : '#22c55e');
    const cDot = document.createElementNS(ns, 'circle');
    cDot.setAttribute('cx', (xOff + 16 + txtDay.length * 6.2).toFixed(1)); cDot.setAttribute('cy', '11');
    cDot.setAttribute('r', '3.5'); cDot.setAttribute('fill', dotC);
    bg.appendChild(cDot);

    const noon = daySamples.find(u => u.t.getUTCHours() === 13) || daySamples[Math.floor(daySamples.length / 2)];
    if (noon) {
      const pIdx = samples.indexOf(noon);
      let mh = 0;
      for (let k = Math.max(0, pIdx - 2); k <= Math.min(samples.length - 1, pIdx + 2); k++) {
        if ((samples[k].barH || 0) > mh) mh = samples[k].barH;
      }
      const yp = Math.min(yPress(noon.pritisak) - 5, BASE_Y - mh - 14);
      const pt = document.createElementNS(ns, 'text');
      pt.setAttribute('x', noon.x.toFixed(1)); pt.setAttribute('y', Math.max(Y_CLD_TOP + 11, yp).toFixed(1));
      pt.setAttribute('text-anchor', 'middle'); pt.setAttribute('font-size', '8'); pt.setAttribute('font-weight', '700');
      pt.setAttribute('fill', colPress); pt.setAttribute('stroke', colHalo); pt.setAttribute('stroke-width', '2.5');
      pt.setAttribute('paint-order', 'stroke');
      pt.textContent = `${Math.round(noon.pritisak)}hPa`;
      bg.appendChild(pt);
    }

    COLS.forEach(hr => {
      const iso = `${ds}T${String(hr).padStart(2, '0')}:00`;
      const u = samples.find(it => it.iso === iso);
      if (!u) return;
      const ht = document.createElementNS(ns, 'text');
      ht.setAttribute('x', u.x.toFixed(1)); ht.setAttribute('y', '34');
      ht.setAttribute('text-anchor', 'middle'); ht.setAttribute('font-size', '9.5'); ht.setAttribute('font-weight', '700');
      ht.setAttribute('fill', colSub); ht.textContent = String(hr);
      bg.appendChild(ht);

      const darkHr = sInfo ? (u.t < sInfo.sunrise || u.t > sInfo.sunset) : (hr < 6 || hr >= 20);
      gWxIconUid++;
      const ig = document.createElementNS(ns, 'g');
      const sz = 26, sc = sz / 64;
      ig.setAttribute('transform', `translate(${(u.x - sz / 2).toFixed(1)}, 36) scale(${sc.toFixed(4)})`);
      ig.innerHTML = wxIconInner(u.code, darkHr, u.mm, `c${gWxIconUid}`);
      bg.appendChild(ig);

      const tt = document.createElementNS(ns, 'text');
      tt.setAttribute('x', u.x.toFixed(1)); tt.setAttribute('y', '106');
      tt.setAttribute('text-anchor', 'middle'); tt.setAttribute('font-size', '11'); tt.setAttribute('font-weight', '800');
      tt.setAttribute('fill', colMain); tt.textContent = `${Math.round(u.temp)}°`;
      bg.appendChild(tt);

      const ft = document.createElementNS(ns, 'text');
      ft.setAttribute('x', u.x.toFixed(1)); ft.setAttribute('y', '118');
      ft.setAttribute('text-anchor', 'middle'); ft.setAttribute('font-size', '8.2'); ft.setAttribute('font-weight', '600');
      ft.setAttribute('fill', colSub); ft.textContent = `${Math.round(u.feels)}°`;
      bg.appendChild(ft);

      if (u.vjetar >= 12 || u.udari >= 40) {
        const wbg = document.createElementNS(ns, 'rect');
        wbg.setAttribute('x', (u.x - 16).toFixed(1)); wbg.setAttribute('y', (Y_BASE + 1).toFixed(1));
        wbg.setAttribute('width', '32'); wbg.setAttribute('height', (Y_WIND_BOT - Y_BASE - 2).toFixed(1));
        wbg.setAttribute('fill', u.udari >= 48 ? '#f59e0b' : '#38bdf8'); wbg.setAttribute('opacity', '0.22');
        bg.appendChild(wbg);
      }
      const rot = (u.smjer + 180) % 360;
      const ag = document.createElementNS(ns, 'g');
      ag.setAttribute('transform', `translate(${(u.x - 9.5).toFixed(1)}, 133) rotate(${rot.toFixed(0)})`);
      const ap = document.createElementNS(ns, 'path');
      ap.setAttribute('d', 'M 0,-4.2 L 3.0,3.5 L 0,1.6 L -3.0,3.5 Z');
      ap.setAttribute('fill', 'none'); ap.setAttribute('stroke', colSub); ap.setAttribute('stroke-width', '1.2');
      ag.appendChild(ap); bg.appendChild(ag);

      const ws = document.createElementNS(ns, 'text');
      ws.setAttribute('x', (u.x + 5).toFixed(1)); ws.setAttribute('y', '136');
      ws.setAttribute('text-anchor', 'middle'); ws.setAttribute('font-size', '9.5'); ws.setAttribute('font-weight', '800');
      ws.setAttribute('fill', colMain); ws.textContent = String(u.vjetar);
      bg.appendChild(ws);

      const wg = document.createElementNS(ns, 'text');
      wg.setAttribute('x', u.x.toFixed(1)); wg.setAttribute('y', '148');
      wg.setAttribute('text-anchor', 'middle'); wg.setAttribute('font-size', '8');
      wg.setAttribute('font-weight', u.udari >= 48 ? '800' : '600');
      wg.setAttribute('fill', u.udari >= 65 ? '#ef4444' : (u.udari >= 48 ? '#f59e0b' : colSub));
      wg.textContent = String(Math.max(u.vjetar, u.udari));
      bg.appendChild(wg);
    });
  }

  // Red dashed "now" line
  const realNow = new Date(Date.now() + (gWxRaw.offsetSec || 0) * 1000);
  if (realNow >= startAll && realNow <= endAll) {
    const xNow = ((realNow - startAll) / spanAll) * TOT_W;
    const nl = document.createElementNS(ns, 'line');
    nl.setAttribute('x1', xNow.toFixed(1)); nl.setAttribute('y1', '0');
    nl.setAttribute('x2', xNow.toFixed(1)); nl.setAttribute('y2', BASE_Y.toFixed(1));
    nl.setAttribute('stroke', '#ef4444'); nl.setAttribute('stroke-width', '1.5');
    nl.setAttribute('stroke-dasharray', '4,3'); nl.setAttribute('opacity', '0.88');
    bg.appendChild(nl);
  }
  wxUpdateIndicator(gWxIdx, gWxActiveLine);
}
function wxUpdateIndicator(idx, fullLine) {
  const ind = $('wxInd');
  if (!ind || !gWxData || !gWxData[idx]) return;
  ind.innerHTML = '';
  const p = gWxData[idx];
  if (!p.hasData) return;
  const totW = 320 * 5, totH = Math.max(1, gWxData.length - 1);
  const x = p.svgX !== undefined ? p.svgX : (idx / totH) * totW;
  const yt = p.svgYTemp !== undefined ? p.svgYTemp : 95;
  const ns = 'http://www.w3.org/2000/svg';
  const showFull = fullLine || (!gTouchMode && gWxZone === 'chart' && idx !== gWxNowIdx);
  if (showFull) {
    const tr = document.createElementNS(ns, 'rect');
    tr.setAttribute('x', (x - 8).toFixed(1)); tr.setAttribute('y', '22');
    tr.setAttribute('width', '16'); tr.setAttribute('height', '210');
    tr.setAttribute('fill', '#38bdf8'); tr.setAttribute('opacity', '0.16');
    ind.appendChild(tr);
    const ln = document.createElementNS(ns, 'line');
    ln.setAttribute('x1', x.toFixed(1)); ln.setAttribute('y1', '22');
    ln.setAttribute('x2', x.toFixed(1)); ln.setAttribute('y2', '232');
    ln.setAttribute('stroke', '#38bdf8'); ln.setAttribute('stroke-width', '2.2');
    ind.appendChild(ln);
    const halo = document.createElementNS(ns, 'circle');
    halo.setAttribute('cx', x.toFixed(1)); halo.setAttribute('cy', yt.toFixed(1));
    halo.setAttribute('r', '9'); halo.setAttribute('fill', '#38bdf8'); halo.setAttribute('opacity', '0.28');
    ind.appendChild(halo);
    const dotC = document.createElementNS(ns, 'circle');
    dotC.setAttribute('cx', x.toFixed(1)); dotC.setAttribute('cy', yt.toFixed(1));
    dotC.setAttribute('r', '5'); dotC.setAttribute('fill', '#38bdf8');
    dotC.setAttribute('stroke', '#ffffff'); dotC.setAttribute('stroke-width', '2');
    ind.appendChild(dotC);
  } else if (idx !== gWxNowIdx) {
    const xs = Math.min(totW - 6, Math.max(6, x));
    const ln = document.createElementNS(ns, 'line');
    ln.setAttribute('x1', xs.toFixed(1)); ln.setAttribute('y1', '22');
    ln.setAttribute('x2', xs.toFixed(1)); ln.setAttribute('y2', '232');
    ln.setAttribute('stroke', '#38bdf8'); ln.setAttribute('stroke-width', '1.4');
    ln.setAttribute('stroke-dasharray', '3,3'); ln.setAttribute('opacity', '0.55');
    ind.appendChild(ln);
    const halo = document.createElementNS(ns, 'circle');
    halo.setAttribute('cx', xs.toFixed(1)); halo.setAttribute('cy', yt.toFixed(1));
    halo.setAttribute('r', '7.5'); halo.setAttribute('fill', '#38bdf8'); halo.setAttribute('opacity', '0.22');
    ind.appendChild(halo);
    const dotC = document.createElementNS(ns, 'circle');
    dotC.setAttribute('cx', xs.toFixed(1)); dotC.setAttribute('cy', yt.toFixed(1));
    dotC.setAttribute('r', '4.2'); dotC.setAttribute('fill', '#38bdf8');
    dotC.setAttribute('stroke', '#ffffff'); dotC.setAttribute('stroke-width', '1.8');
    ind.appendChild(dotC);
  }
}
function wxScrollTo(idx, smooth) {
  const wrap = $('wxWrap');
  if (!wrap || !gWxData || gWxData.length <= 1) return;
  const p = gWxData[idx];
  const x = (p && p.svgX !== undefined) ? p.svgX : (idx / (gWxData.length - 1)) * 1600;
  const maxS = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
  if (maxS <= 0) return;
  const target = Math.min(maxS, Math.max(0, x - wrap.clientWidth / 2));
  if (smooth && typeof wrap.scrollTo === 'function') {
    try { wrap.scrollTo({ left: target, behavior: 'smooth' }); } catch (e) { wrap.scrollLeft = target; }
  } else {
    wrap.scrollLeft = target;
  }
}
function wxSetIdx(idx, scrollChart, smooth) {
  if (!gWxData || !gWxData.length) return;
  idx = Math.max(0, Math.min(gWxData.length - 1, idx));
  gWxIdx = idx;
  const p = gWxData[idx];
  const titleEl = $('wxSubTitle'), resetEl = $('wxResetBtn'), tempEl = $('wxTemp'), iconEl = $('wxIcon');
  const isNow = idx === gWxNowIdx;
  if (p) {
    const [gN, mN, dN] = p.datum.split('-').map(Number);
    const dayS = WX_DAYS_SHORT[new Date(gN, mN - 1, dN).getDay()];
    if (titleEl) {
      titleEl.textContent = isNow
        ? 'Trenutna temperatura'
        : `${dayS}, ${String(dN).padStart(2, '0')}.${String(mN).padStart(2, '0')}. • ${p.vreme}h`;
    }
    if (resetEl) resetEl.classList.toggle('on', !isNow);
    if (tempEl) tempEl.textContent = p.hasData && p.temp !== null ? `${p.temp} °C` : '-- °C';
    if (iconEl) iconEl.innerHTML = p.hasData ? wxHeroIconSvg(p.picto, p.jeMrak, p.mm) : '';
  }
  wxUpdateIndicator(idx, gWxActiveLine);
  if (scrollChart) wxScrollTo(idx, smooth);
}
function wxResetNow() {
  gWxActiveLine = false;
  wxSetIdx(gWxNowIdx, true, true);
}
function wxStepHour(delta) {
  if (!gWxData || !gWxData.length) return;
  const nxt = Math.max(0, Math.min(gWxData.length - 1, gWxIdx + delta));
  gWxActiveLine = true;
  clearTimeout(gWxHideTimer);
  wxSetIdx(nxt, true, false);
  gWxHideTimer = setTimeout(() => {
    gWxActiveLine = false;
    wxUpdateIndicator(gWxIdx, false);
  }, 900);
}
function wxSyncFocusUi() {
  const wrap = $('wxWrap'), hint = $('wxGloveHint');
  if (wrap) wrap.classList.toggle('wxFocus', !gTouchMode && gWxZone === 'chart');
  const btns = document.querySelectorAll('#wxModels .wxModBtn');
  btns.forEach((b, i) => {
    b.classList.toggle('active', b.dataset.model === gWxModel);
    b.classList.toggle('wxFocus', !gTouchMode && gWxZone === 'models' && i === gWxModelFocus);
  });
  if (hint) {
    hint.textContent = gWxZone === 'chart'
      ? '← → Sat · ↓ Modeli · OK Sada · NAZAD'
      : '← → Izbor · OK Primijeni · ↑ Graf · NAZAD';
  }
}
function wxSetModel(modelId) {
  const idxM = WX_MODELS_UI.findIndex(m => m.id === modelId);
  if (idxM < 0) return;
  gWxModel = modelId;
  gWxModelFocus = idxM;
  wxSyncFocusUi();
  if (!gWxRaw) return;
  const keepIdx = gWxIdx;
  const built = wxBuildSeries(gWxRaw.hourly, gWxRaw.daily, gWxRaw.offsetSec);
  gWxData = built.rows;
  wxRenderChart();
  wxSetIdx(Math.min(keepIdx, Math.max(0, gWxData.length - 1)), true, false);
}
function wxHandleKey(k, fast) {
  if (!gWxOn) return;
  const res = HikeMath.stepGloveWeatherNav(
    { zone: gWxZone, hourIdx: gWxIdx, modelFocus: gWxModelFocus },
    k,
    { hourCount: Math.max(1, gWxData.length), modelCount: WX_MODELS_UI.length, nowIdx: gWxNowIdx, fast: !!fast }
  );
  gWxZone = res.zone;
  gWxModelFocus = res.modelFocus;
  if (res.action === 'hour') {
    gBeep(false);
    gWxActiveLine = true;
    clearTimeout(gWxHideTimer);
    wxSetIdx(res.hourIdx, true, false);
    gWxHideTimer = setTimeout(() => { gWxActiveLine = false; wxUpdateIndicator(gWxIdx, false); }, 1100);
  } else if (res.action === 'reset_now') {
    gBeep(true);
    wxResetNow();
  } else if (res.action === 'select_model') {
    gBeep(true);
    const chosen = WX_MODELS_UI[gWxModelFocus];
    if (chosen) wxSetModel(chosen.id);
  } else if (res.action === 'focus') {
    gBeep(false);
  }
  wxSyncFocusUi();
  wxUpdateIndicator(gWxIdx, gWxActiveLine);
}
function wxBindChart() {
  const wrap = $('wxWrap'), svg = $('wxSvg');
  if (!wrap || !svg) return;
  let holdTimer = null, scrubbing = false, dragging = false, mouseDown = false;
  let sx = 0, sy = 0, sLeft = 0, touchMoved = false;

  const idxAtX = clientX => {
    if (!gWxData || gWxData.length <= 1) return 0;
    const r = svg.getBoundingClientRect();
    if (!r || r.width <= 0) return gWxIdx;
    const rel = Math.max(0, Math.min(r.width, clientX - r.left));
    return Math.round((rel / r.width) * (gWxData.length - 1));
  };
  const startScrub = clientX => {
    scrubbing = true; gWxActiveLine = true; clearTimeout(gWxHideTimer);
    wrap.classList.add('scrub');
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) {} }
    wxSetIdx(idxAtX(clientX), false, false);
    wxUpdateIndicator(gWxIdx, true);
  };
  const stopScrub = () => {
    clearTimeout(holdTimer); holdTimer = null;
    if (scrubbing || gWxActiveLine) {
      scrubbing = false; gWxActiveLine = false;
      wrap.classList.remove('scrub');
      wxUpdateIndicator(gWxIdx, false);
    }
    dragging = false; mouseDown = false;
  };
  const moveScrub = clientX => {
    const wr = wrap.getBoundingClientRect();
    if (clientX > wr.right - 30) wrap.scrollLeft += 10;
    else if (clientX < wr.left + 30) wrap.scrollLeft -= 10;
    const i = idxAtX(clientX);
    if (i !== gWxIdx) wxSetIdx(i, false, false);
    else wxUpdateIndicator(i, true);
  };

  wrap.addEventListener('touchstart', e => {
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    sx = t.clientX; sy = t.clientY; sLeft = wrap.scrollLeft;
    scrubbing = false; touchMoved = false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => startScrub(sx), 300);
  }, { passive: true });
  wrap.addEventListener('touchmove', e => {
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = Math.abs(t.clientX - sx), dy = Math.abs(t.clientY - sy);
    if (scrubbing) {
      if (e.cancelable) e.preventDefault();
      moveScrub(t.clientX);
    } else if (dx > 8 || dy > 8) {
      touchMoved = true;
      clearTimeout(holdTimer); holdTimer = null;
    }
  }, { passive: false });
  wrap.addEventListener('touchend', e => {
    const wasTap = !scrubbing && !touchMoved;
    stopScrub();
    if (wasTap && e.changedTouches && e.changedTouches[0]) {
      wxSetIdx(idxAtX(e.changedTouches[0].clientX), false, false);
      wxUpdateIndicator(gWxIdx, false);
    }
  }, { passive: true });
  wrap.addEventListener('touchcancel', stopScrub, { passive: true });

  svg.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    mouseDown = true; sx = e.clientX; sy = e.clientY; sLeft = wrap.scrollLeft;
    scrubbing = false; dragging = false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { if (mouseDown && !dragging) startScrub(sx); }, 200);
  });
  const onMove = e => {
    if (!mouseDown) return;
    const dx = e.clientX - sx;
    if (scrubbing) moveScrub(e.clientX);
    else if (Math.abs(dx) > 7) {
      clearTimeout(holdTimer); holdTimer = null; dragging = true;
      wrap.scrollLeft = sLeft - dx;
    }
  };
  const onUp = e => {
    if (!mouseDown) return;
    const shortClick = !scrubbing && !dragging && Math.abs(e.clientX - sx) < 7;
    stopScrub();
    if (shortClick) {
      wxSetIdx(idxAtX(e.clientX), false, false);
      wxUpdateIndicator(gWxIdx, false);
    }
  };
  if (typeof gWxUnbindWin === 'function') { gWxUnbindWin(); gWxUnbindWin = null; }
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  gWxUnbindWin = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  wrap.addEventListener('wheel', e => {
    if (!gWxData || !gWxData.length) return;
    e.preventDefault();
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (d !== 0) wxStepHour(d > 0 ? 1 : -1);
  }, { passive: false });
}
async function wxFetch(lat, lon) {
  const notice = $('wxNotice');
  if (notice) { notice.className = 'wxNotice'; notice.textContent = 'Učitavam prognozu (ICON · ECMWF · ALADIN)…'; notice.style.display = 'block'; }
  gWxReqId++;
  const reqId = gWxReqId;
  try {
    const models = HikeMath.WEATHER_MODELS.join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,pressure_msl,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,cloud_cover&daily=sunrise,sunset&timezone=auto&past_days=1&forecast_days=7&models=${models}`;
    const res = await fetch(url);
    if (reqId !== gWxReqId || !gWxOn) return;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (reqId !== gWxReqId || !gWxOn) return;
    if (!data || !data.hourly || !data.hourly.time) throw new Error('Prazan odgovor');
    gWxRaw = { hourly: data.hourly, daily: data.daily || {}, offsetSec: data.utc_offset_seconds || 0 };
    gWxLastLL = { lat, lng: lon };
    gWxLastFetchMs = Date.now();
    const built = wxBuildSeries(gWxRaw.hourly, gWxRaw.daily, gWxRaw.offsetSec);
    gWxData = built.rows;
    wxRenderChart();
    wxSetIdx(gWxNowIdx, true, false);
    wxSyncFocusUi();
  } catch (err) {
    if (reqId !== gWxReqId || !gWxOn) return;
    if (notice) {
      notice.className = 'wxNotice err';
      notice.textContent = 'Nije moguće učitati prognozu. Provjeri internet konekciju.';
      notice.style.display = 'block';
    }
  }
}
async function wxResolvePlace(lat, lon, placeReqId, presetName, prefix) {
  const key = lat.toFixed(3) + ',' + lon.toFixed(3);
  const applyText = (areaName) => {
    if (placeReqId !== gWxPlaceReqId || !gWxOn) return;
    const el = $('wxLoc');
    if (!el) return;
    const pClean = (presetName || '').trim();
    let label = '';
    if (pClean && areaName) {
      const same = pClean.toLowerCase() === areaName.toLowerCase() || areaName.toLowerCase().includes(pClean.toLowerCase());
      label = same ? areaName : `${pClean} · ${areaName}`;
    } else {
      label = areaName || pClean || `${lat.toFixed(3)}, ${lon.toFixed(3)}`;
    }
    el.textContent = `${prefix} ${label}`;
    el.title = `${label} (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
  };
  if (gWxPlaceCache[key]) {
    applyText(gWxPlaceCache[key]);
    return;
  }
  const fetchT = (url, ms) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms || 4500);
    return fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } }).finally(() => clearTimeout(t));
  };
  let areaName = null;
  try {
    const r = await fetchT(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&zoom=14&addressdetails=1&accept-language=bs,hr,sr-Latn,en`, 4500);
    if (r && r.ok) {
      const j = await r.json();
      areaName = HikeMath.formatWeatherPlaceName(j && j.address, null);
    }
  } catch (e) {}
  if (!areaName) {
    try {
      const r2 = await fetchT(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(5)}&longitude=${lon.toFixed(5)}&localityLanguage=bs`, 4500);
      if (r2 && r2.ok) {
        const j2 = await r2.json();
        areaName = HikeMath.formatWeatherPlaceName(null, j2);
      }
    } catch (e) {}
  }
  if (areaName) gWxPlaceCache[key] = areaName;
  applyText(areaName);
}
let gWxSearchTimer = null, gWxSearchSeq = 0, gWxSearchItems = [];
function wxCloseSearchDrop() {
  const res = $('wxRes');
  if (res) res.classList.remove('on');
}
function wxClearSearch() {
  const q = $('wxQ'), clr = $('wxSearchClr');
  if (q) { q.value = ''; q.focus(); }
  if (clr) clr.classList.remove('on');
  gWxSearchItems = [];
  wxCloseSearchDrop();
}
function wxApplyLocation(lat, lng, label, prefix = '📍', resolveReverse = false) {
  wxCloseSearchDrop();
  const c = (typeof HikeMath !== 'undefined' && typeof HikeMath.parseSafeSearchCoord === 'function')
    ? HikeMath.parseSafeSearchCoord({ lat, lng })
    : { lat: parseFloat(lat), lng: parseFloat(lng) };
  if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lng) || c.lat < -90 || c.lat > 90 || c.lng < -180 || c.lng > 180) return;
  const pt = { lat: c.lat, lng: c.lng };
  const cleanLabel = (label || '').trim();
  const locEl = $('wxLoc');
  gWxPlaceReqId++;
  if (locEl) {
    const txt = cleanLabel || `${pt.lat.toFixed(3)}, ${pt.lng.toFixed(3)}`;
    locEl.textContent = `${prefix} ${txt}`;
    locEl.title = `${txt} (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)})`;
  }
  if (resolveReverse) {
    wxResolvePlace(pt.lat, pt.lng, gWxPlaceReqId, cleanLabel, prefix);
  }
  wxFetch(pt.lat, pt.lng);
}
function wxUseMyLoc() {
  const q = $('wxQ'), clr = $('wxSearchClr');
  if (q) q.value = '';
  if (clr) clr.classList.remove('on');
  const pt = me || gCrossLatLng();
  wxApplyLocation(pt.lat, pt.lng, '', me ? '📍' : '🎯', true);
}
function wxPickSearch(idx) {
  const it = gWxSearchItems[idx];
  if (!it) return;
  const q = $('wxQ'), clr = $('wxSearchClr');
  if (q) { q.value = it.name; q.blur(); }
  if (clr) clr.classList.add('on');
  const display = it.sub
    ? (it.ele != null ? `${it.name}, ${it.sub} · ${it.ele} m` : `${it.name}, ${it.sub}`)
    : (it.ele != null ? `${it.name} · ${it.ele} m` : it.name);
  wxApplyLocation(it.lat, it.lng, display, '📍', false);
}
async function wxRunSearch(rawQ) {
  const q = String(rawQ || '').trim();
  const resEl = $('wxRes');
  if (!resEl || !gWxOn) return;
  if (q.length < 2) {
    gWxSearchItems = [];
    resEl.classList.remove('on');
    return;
  }
  // Support direct coordinate paste like "43.704, 18.257"
  const coord = HikeMath.parseCoordinateQuery(q);
  if (coord) {
    gWxSearchItems = [{ name: `${coord.lat.toFixed(4)}, ${coord.lng.toFixed(4)}`, sub: 'Koordinate', lat: coord.lat, lng: coord.lng, ele: null, badge: '🎯' }];
    resEl.innerHTML = `<button type="button" class="wxResItem" onclick="wxPickSearch(0)"><span class="wxResIco">🎯</span><span class="wxResTxt"><span class="wxResNm">${esc(gWxSearchItems[0].name)}</span><span class="wxResSub">Koordinate</span></span></button>`;
    resEl.classList.add('on');
    return;
  }
  const seq = ++gWxSearchSeq;
  resEl.innerHTML = '<div class="wxResEmpty">Tražim lokaciju…</div>';
  resEl.classList.add('on');
  const fetchT = (url, ms) => {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms || 4500);
    return fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } }).finally(() => clearTimeout(t));
  };
  let omList = [], nomList = [];
  try {
    const r = await fetchT(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=bs&format=json`, 4500);
    if (r && r.ok) {
      const j = await r.json();
      if (j && Array.isArray(j.results)) omList = j.results;
    }
  } catch (e) {}
  if (seq !== gWxSearchSeq || !gWxOn) return;
  if (omList.length < 2) {
    try {
      const r2 = await fetchT(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&q=${encodeURIComponent(q)}&limit=5&accept-language=bs,hr,sr-Latn,en`, 4500);
      if (r2 && r2.ok) {
        const j2 = await r2.json();
        if (Array.isArray(j2)) nomList = j2;
      }
    } catch (e) {}
  }
  if (seq !== gWxSearchSeq || !gWxOn) return;
  const items = HikeMath.formatWeatherSearchResults({
    query: q,
    markers: typeof MK !== 'undefined' ? MK : [],
    openMeteo: omList,
    nominatim: nomList
  });
  gWxSearchItems = items;
  if (!items.length) {
    resEl.innerHTML = '<div class="wxResEmpty">Nema pronađenih mjesta.</div>';
    resEl.classList.add('on');
    return;
  }
  resEl.innerHTML = items.map((it, i) =>
    `<button type="button" class="wxResItem" onclick="wxPickSearch(${i})"><span class="wxResIco">${it.badge}</span><span class="wxResTxt"><span class="wxResNm">${esc(it.name)}</span>${it.sub ? `<span class="wxResSub">${esc(it.sub)}</span>` : ''}</span>${it.ele != null ? `<span class="wxResEle">${it.ele} m</span>` : ''}</button>`
  ).join('');
  resEl.classList.add('on');
}
function wxOnSearchInput(val) {
  const clr = $('wxSearchClr');
  if (clr) clr.classList.toggle('on', String(val || '').length > 0);
  if (gWxSearchTimer) clearTimeout(gWxSearchTimer);
  const q = String(val || '').trim();
  if (q.length < 2) { wxCloseSearchDrop(); return; }
  gWxSearchTimer = setTimeout(() => { wxRunSearch(q); }, 260);
}
function wxOnSearchKey(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (gWxSearchTimer) { clearTimeout(gWxSearchTimer); gWxSearchTimer = null; }
    if (gWxSearchItems.length && $('wxRes') && $('wxRes').classList.contains('on')) {
      wxPickSearch(0);
    } else {
      wxRunSearch(e.target.value);
    }
  } else if (e.key === 'Escape') {
    wxCloseSearchDrop();
    e.target.blur();
  }
}
function gOpenWeather(targetPt = null, presetName = '') {
  if (calOn) calToggle(false);
  mode = null; pickCb = null; gObjPick = false;
  const allowSearch = !targetPt;
  const pt = targetPt || me || gCrossLatLng();
  const prefix = (targetPt || me) ? '📍' : '🎯';
  const cleanPreset = (presetName || '').trim();
  const initPlace = cleanPreset || `${pt.lat.toFixed(3)}, ${pt.lng.toFixed(3)}`;
  gWxZone = 'chart';
  gWxModelFocus = Math.max(0, WX_MODELS_UI.findIndex(m => m.id === gWxModel));
  gWxSearchItems = [];
  const modBtns = WX_MODELS_UI.map(m =>
    `<button type="button" class="wxModBtn${m.id === gWxModel ? ' active' : ''}" data-model="${m.id}" onclick="wxSetModel('${m.id}')">${m.label}</button>`
  ).join('');
  const searchHtml = allowSearch
    ? `<div class="wxSearchBox" id="wxSearchBox">
        <div class="wxSearchWrap">
          <input id="wxQ" class="wxSearchInput" type="search" placeholder="Traži mjesto, planinu, vrh…" autocomplete="off" autocapitalize="off" enterkeyhint="search" oninput="wxOnSearchInput(this.value)" onkeydown="wxOnSearchKey(event)">
          <button type="button" id="wxSearchClr" class="wxSearchClr" onclick="wxClearSearch()" aria-label="Obriši pretragu">✕</button>
        </div>
        <button type="button" id="wxSearchMyBtn" class="wxSearchMyBtn" onclick="wxUseMyLoc()" aria-label="Moja lokacija" title="Moja lokacija"><svg class="uiIco" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22"/></svg></button>
        <div id="wxRes" class="wxRes" role="listbox" aria-label="Rezultati pretrage"></div>
      </div>`
    : '';
  sheet(
    `${searchHtml}
    <div class="wxTopBar">
      <div id="wxLoc" class="wxLoc">${prefix} ${esc(initPlace)}</div>
      <button type="button" id="wxResetBtn" class="wxResetBtn" onclick="wxResetNow()">↺ Sada</button>
    </div>
    <div class="wxHero">
      <div id="wxSubTitle" class="wxSubTitle">Trenutna temperatura</div>
      <div class="wxTempRow">
        <div id="wxIcon" class="wxIcon"></div>
        <div id="wxTemp" class="wxTempVal">-- °C</div>
      </div>
    </div>
    <div class="wxWrap" id="wxWrap">
      <svg id="wxSvg" class="wxSvg" viewBox="0 0 320 236" xmlns="http://www.w3.org/2000/svg">
        <g id="wxChartBg"></g>
        <line id="wxHorizon" x1="0" y1="232" x2="1600" y2="232" class="wxHorizon"></line>
        <g id="wxInd"></g>
      </svg>
    </div>
    <div id="wxNotice" class="wxNotice"></div>
    <div id="wxModels" class="wxModels" role="group" aria-label="Meteo modeli">${modBtns}</div>
    <div id="wxGloveHint" class="wxGloveHint">← → Sat · ↓ Modeli · OK Sada · NAZAD</div>`
  );
  gWxOn = true;
  $('sheet').classList.add('wx-sheet');
  wxBindChart();
  wxSyncFocusUi();
  gWxPlaceReqId++;
  wxResolvePlace(pt.lat, pt.lng, gWxPlaceReqId, cleanPreset, prefix);
  const sameSpot = gWxRaw && gWxLastLL && dist(gWxLastLL, pt) < 350 && (Date.now() - gWxLastFetchMs) < 15 * 60 * 1000;
  if (sameSpot) {
    const built = wxBuildSeries(gWxRaw.hourly, gWxRaw.daily, gWxRaw.offsetSec);
    gWxData = built.rows;
    wxRenderChart();
    wxSetIdx(gWxNowIdx, true, false);
  } else {
    wxFetch(pt.lat, pt.lng);
  }
}
const gKbdRows = [
  ['A','B','C','Č','Ć','D','Đ','E'],
  ['F','G','H','I','J','K','L','M'],
  ['N','O','P','Q','R','S','Š','T'],
  ['U','V','W','X','Y','Z','Ž','-'],
  ['0','1','2','3','4','5','6','7'],
  ['8','9','.',',','␣','⌫','CLR','GO']
];
const gKbdCols = gKbdRows[0].length;
function gMkKbdTap(r, c) { gMkKr = r; gMkKc = c; gBeep(true); gMkKbdPress(); gMkKbdRender(); }
function gMkKbdRender() {
  const el = $('gMkKbd'); if (!el) return;
  el.classList.toggle('on', gMkKbdOn);
  if (!gMkKbdOn) return;
  let out = '';
  for (let r = 0; r < gKbdRows.length; r++) {
    for (let c = 0; c < gKbdCols; c++) {
      let ch = gKbdRows[r][c];
      const lbl = ch === 'GO' ? 'OK✓' : ch;
      const isAct = ch.length > 1 || ch === '␣' || ch === '⌫';
      const sel = r === gMkKr && c === gMkKc;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gMkKbdTap(' + r + ',' + c + ')">' + lbl + '</i>';
    }
  }
  el.innerHTML = out;
}
function gMkKbdToggle(on) {
  if (gTouchMode) { const inp = $('mkN'); if (inp) { inp.removeAttribute('readonly'); inp.removeAttribute('inputmode'); inp.focus(); } return; }
  gMkKbdOn = on == null ? !gMkKbdOn : !!on;
  if (gMkKbdOn) { gMkKr = 0; gMkKc = 0; document.querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus')); }
  gMkKbdRender();
  if (!gMkKbdOn) gSheetHighlight(0);
}
function gMkKbdPress() {
  const ch = gKbdRows[gMkKr][gMkKc], inp = $('mkN'); if (!inp) return;
  if (ch === '⌫') inp.value = inp.value.slice(0, -1);
  else if (ch === 'CLR') inp.value = '';
  else if (ch === '␣') inp.value += ' ';
  else if (ch === 'GO') { gMkKbdToggle(false); return; }
  else inp.value += ch;
}
function gRenKbdTap(r, c) { gRenKr = r; gRenKc = c; gBeep(true); gRenKbdPress(); gRenKbdRender(); }
function gRenKbdRender() {
  const el = $('gRenKbd'); if (!el) return;
  el.classList.toggle('on', gRenKbdOn);
  if (!gRenKbdOn) return;
  let out = '';
  for (let r = 0; r < gKbdRows.length; r++) {
    for (let c = 0; c < gKbdCols; c++) {
      let ch = gKbdRows[r][c];
      const lbl = ch === 'GO' ? 'OK✓' : ch;
      const isAct = ch.length > 1 || ch === '␣' || ch === '⌫';
      const sel = r === gRenKr && c === gRenKc;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gRenKbdTap(' + r + ',' + c + ')">' + lbl + '</i>';
    }
  }
  el.innerHTML = out;
}
function gRenKbdToggle(on) {
  if (gTouchMode) { const inp = $('renN'); if (inp) { inp.removeAttribute('readonly'); inp.removeAttribute('inputmode'); inp.focus(); } return; }
  gRenKbdOn = on == null ? !gRenKbdOn : !!on;
  if (gRenKbdOn) { gRenKr = 0; gRenKc = 0; document.querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus')); }
  gRenKbdRender();
  if (!gRenKbdOn) gSheetHighlight(0);
}
function gRenKbdPress() {
  const ch = gKbdRows[gRenKr][gRenKc], inp = $('renN'); if (!inp) return;
  if (ch === '⌫') inp.value = inp.value.slice(0, -1);
  else if (ch === 'CLR') inp.value = '';
  else if (ch === '␣') inp.value += ' ';
  else if (ch === 'GO') { gRenKbdToggle(false); return; }
  else inp.value += ch;
}
function gSrItems() { return [...$('sr').querySelectorAll('.item')].filter(el => el.offsetParent !== null); }
function gQuickCatBtns() { return [...$('gQuickCats').querySelectorAll('button')]; }
function gSearchRenderFocus() {
  const btns = gQuickCatBtns();
  const qc = $('gQuickCats');
  if (qc) qc.classList.toggle('dim', !gTouchMode && gSearchZone !== 'cats');
  btns.forEach((b, i) => {
    const sel = !gTouchMode && gSearchZone === 'cats' && i === gCatIdx;
    b.classList.toggle('gCatSel', sel);
    b.classList.toggle('catOn', !!gActiveQuickCat && b.dataset.term === gActiveQuickCat);
    if (sel && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
  });
  gKbdOn = !gTouchMode && gSearchZone === 'kbd';
  $('sb').classList.toggle('kbd-active', gKbdOn);
  const kbd = $('gKbd');
  if (kbd) kbd.classList.toggle('folded', !gTouchMode && gSearchZone === 'sr');
  gKbdRender();
  const hint = $('gSbHint');
  if (hint && !gTouchMode) {
    if (gSearchZone === 'kbd') hint.innerHTML = '<span>Upiši mjesto · OK Slovo</span><span>▼ Kategorije</span>';
    else if (gSearchZone === 'cats') hint.innerHTML = '<span>D-pad Kategorija · OK Traži</span><span>▲ Tast. · ▼ Rez.</span>';
    else hint.innerHTML = '<span>▲▼ Izaberi · OK Idi</span><span>NAZAD Nazad</span>';
  }
  if (!gTouchMode && gSearchZone === 'sr') {
    gSheetHighlight(0);
  } else {
    $('sr').querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus'));
  }
}
function gEnterSr(fromZone) {
  const res = gSrItems(); if (!res.length) return false;
  $('sr').scrollTop = 0;
  gSearchPrevZone = fromZone === 'cats' ? 'cats' : 'kbd';
  gSearchZone = 'sr'; gSheetIdx = 0;
  gSearchRenderFocus();
  return true;
}
function gKbdTap(r, c) { gSearchZone = 'kbd'; gKr = r; gKc = c; gBeep(true); gKbdPress(); gSearchRenderFocus(); }
function gKbdRender() {
  const el = $('gKbd'); if (!el) return;
  el.classList.toggle('dim', !gKbdOn);
  const hasRes = gSrItems().length > 0;
  let out = '';
  for (let r = 0; r < gKbdRows.length; r++) {
    for (let c = 0; c < gKbdCols; c++) {
      let ch = gKbdRows[r][c];
      const lbl = (ch === 'GO' && hasRes) ? '↓REZ' : ch;
      const isAct = ch.length > 1 || ch === '␣' || ch === '⌫';
      const sel = gKbdOn && r === gKr && c === gKc;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gKbdTap(' + r + ',' + c + ')">' + lbl + '</i>';
    }
  }
  el.innerHTML = out;
}
function gOpenSearch() {
  if (calOn) calToggle(false);
  if ($('gMenu') && $('gMenu').classList.contains('on')) gMenuClose();
  sheet();
  info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  const sb = $('sb');
  sb.style.display = 'flex'; sb.classList.add('g-open');
  gSearchZone = gTouchMode ? 'sr' : 'kbd';
  gSearchPrevZone = 'kbd';
  gCatIdx = 0; gKr = 0; gKc = 0; gSheetIdx = 0; gActiveQuickCat = '';
  if ($('q').value.trim().length < 2) renderQuickSuggest();
  syncSearchClearBtn();
  gSearchRenderFocus();
  if (gTouchMode) {
    setTimeout(() => { try { $('q').focus(); } catch (e) {} }, 40);
  }
  gUpdateCross();
}
function gCloseSearch() {
  $('sb').classList.remove('g-open');
  gActiveQuickCat = '';
  closeSearch();
  if (map && typeof map.invalidateSize === 'function') map.invalidateSize();
  gUpdateCross();
}
function gKbdPress() {
  const ch = gKbdRows[gKr][gKc], q = $('q');
  if (ch === '⌫') { q.value = q.value.slice(0, -1); gActiveQuickCat = ''; syncSearchClearBtn(); }
  else if (ch === 'CLR') { q.value = ''; gActiveQuickCat = ''; syncSearchClearBtn(); renderQuickSuggest(); gSearchRenderFocus(); return; }
  else if (ch === '␣') { q.value += ' '; gActiveQuickCat = ''; syncSearchClearBtn(); }
  else if (ch === 'GO') {
    if (gEnterSr('kbd')) return;
    clearTimeout(tPh);
    runSearch(q.value, true);
    setTimeout(() => gEnterSr('kbd'), 400);
    return;
  } else { q.value += ch; gActiveQuickCat = ''; }
  clearTimeout(tPh);
  tPh = setTimeout(() => runSearch(q.value, false), 220);
}
const gDispNames = ['Standard', 'Sunce (kontrast)'];
let gThemeId = 'day';
function gApplyTheme(_id, save = true) {
  // Temporarily lock standard daylight theme across all loads (Night Mode disabled for now)
  const th = HikeMath.resolveAppTheme('day');
  gThemeId = th.id;
  document.body.dataset.theme = th.id;
  document.body.classList.remove('g-night');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', th.themeColor);
  const iosMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (iosMeta) iosMeta.setAttribute('content', 'default');
  if (save) { try { localStorage.setItem('hike_theme', 'day'); } catch (e) {} }
  if (typeof gWxOn !== 'undefined' && gWxOn && gWxRaw && typeof wxRenderChart === 'function') wxRenderChart();
  if (typeof lastProfData !== 'undefined' && lastProfData && prof && prof.style.display === 'block' && typeof drawProfile === 'function') {
    drawProfile(lastProfData.el, lastProfData.totalDistM);
  }
  if (typeof gHorizOn !== 'undefined' && gHorizOn && typeof gHorizDraw === 'function') gHorizDraw(false);
  if (typeof gTerrain3dRedrawTheme === 'function') gTerrain3dRedrawTheme();
  if ($('gMenu') && $('gMenu').classList.contains('on')) gMenuRender();
}
try { localStorage.setItem('hike_theme', 'day'); } catch (e) {}
const gLayers = [
  { id: 'alptopo', name: 'Alpska Topo', desc: 'Reljef, izohipse, planinarske staze i vrhovi', layer: alptopo },
  { id: 'vec', name: 'Vektor (Offline)', desc: 'Lagana vektorska karta za offline rad', layer: vec },
  { id: 'street', name: 'Street', desc: 'OpenStreetMap putevi i naselja', layer: street },
  { id: 'sat', name: 'Satelit', desc: 'Esri satelitski snimak terena', layer: sat }
];
function gSelectLayerById(id, save = true) {
  const idx = gLayers.findIndex(x => x.id === id);
  const targetIdx = idx >= 0 ? idx : 0;
  if (targetIdx !== gLayIdx) {
    if (gLayers[gLayIdx]) map.removeLayer(gLayers[gLayIdx].layer);
    gLayIdx = targetIdx;
    map.addLayer(gLayers[gLayIdx].layer);
    if (trailsOn) trails.bringToFront();
  }
  if (save) {
    try {
      localStorage.setItem('hike_lay_id', gLayers[gLayIdx].id);
      localStorage.removeItem('hike_lay_idx');
    } catch (e) {}
  }
  return gLayers[gLayIdx];
}
try {
  const savedLayId = localStorage.getItem('hike_lay_id');
  const savedLegacyIdx = localStorage.getItem('hike_lay_idx');
  const resolvedId = (typeof HikeMath !== 'undefined' && typeof HikeMath.resolveInitialBaseLayerId === 'function')
    ? HikeMath.resolveInitialBaseLayerId(savedLayId, savedLegacyIdx, gLayers.map(x => x.id))
    : 'alptopo';
  gSelectLayerById(resolvedId, true);
} catch (e) {}
function gHaptic(mode = 'tap') {
  try {
    if (navigator.vibrate) {
      navigator.vibrate(mode === 'sos' ? [30, 35, 30] : mode === 'ok' ? 18 : 12);
    } else if ($('gHapL')) {
      $('gHapL').click();
    }
  } catch (e) {}
}
function gBeep(strong = false) { gHaptic(strong ? 'ok' : 'tap'); calTick(strong); }
function gAimActive() { return !!(pickCb || mode || gObjPick); }
function gViewAtCross(ll, z, anim = false, extraOpts = null) {
  const curZ = map && typeof map.getZoom === 'function' ? Number(map.getZoom()) : 14;
  const rawZ = z != null ? Number(z) : curZ;
  const tz = Number.isFinite(rawZ) ? rawZ : (Number.isFinite(curZ) ? curZ : 14);
  const opts = extraOpts ? Object.assign({ animate: anim }, extraOpts) : { animate: anim };
  map.setView(ll, tz, opts);
}
function gCheckSnap() {
  const prevRt = gSnapRtIdx, prevAlt = gSnapAltIdx, prevOpen = gSnapRouteOpen, prevMk = gSnapMk;
  if (calOn || Date.now() < gSnapCool) {
    gSnapMk = null; gSnapTrk = null; gSnapRtIdx = null; gSnapAltIdx = null; gSnapRouteOpen = false;
    if (prevRt !== null || prevAlt !== null || prevOpen) routeDraw();
    if (prevMk) drawMarks();
    return;
  }
  const c = gCrossLatLng(), cp = map.latLngToContainerPoint(c);
  if (!routeViaMode && rPts.length > 0 && (mode === 'route' || (!locLock && !gAimActive()))) {
    let bestIdx = -1, bestRD = 26;
    for (let i = 0; i < rPts.length; i++) {
      const rp = map.latLngToContainerPoint(L.latLng(rPts[i].lat, rPts[i].lng));
      const d = cp.distanceTo(rp);
      if (d < bestRD) { bestRD = d; bestIdx = i; }
    }
    if (bestIdx >= 0) {
      gSnapMk = null; gSnapTrk = null; gSnapAltIdx = null; gSnapRouteOpen = false;
      const changed = bestIdx !== prevRt || prevAlt !== null || prevOpen;
      if (bestIdx !== gSnapRtIdx) {
        gSnapRtIdx = bestIdx;
        gViewAtCross(L.latLng(rPts[bestIdx].lat, rPts[bestIdx].lng), map.getZoom(), true);
        gHaptic('tap');
      }
      if (changed) routeDraw();
      if (prevMk) drawMarks();
      return;
    }
  }
  gSnapRtIdx = null;
  if (prevRt !== null) routeDraw();
  const dockOpen = $('ip').style.display === 'block' && $('ip').classList.contains('route-dock');
  if (mode === 'route' && !routeViaMode && rSegs.length > 0 && !dockOpen) {
    const projPts = pts => {
      const step = Math.max(1, Math.floor(pts.length / 90)), out = [];
      for (let i = 0; i < pts.length; i += step) {
        const pt = map.latLngToContainerPoint(L.latLng(pts[i].lat, pts[i].lng));
        out.push({ x: pt.x, y: pt.y, lat: pts[i].lat, lng: pts[i].lng });
      }
      if (pts.length > 1) {
        const last = pts[pts.length - 1], pt = map.latLngToContainerPoint(L.latLng(last.lat, last.lng));
        out.push({ x: pt.x, y: pt.y, lat: last.lat, lng: last.lng });
      }
      return out;
    };
    const cands = [];
    const lastSeg = rSegs[rSegs.length - 1];
    if (rSegs.length === 1 && lastSeg && lastSeg.alts && lastSeg.alts.length > 1) {
      lastSeg.alts.forEach((al, idx) => {
        if (idx === (lastSeg.altIdx || 0)) return;
        cands.push({ kind: 'alt', altIdx: idx, points: projPts(al.pts) });
      });
    }
    const selAll = rSegs.flatMap(s => s.pts);
    if (selAll.length > 1) cands.push({ kind: 'selected', altIdx: null, points: projPts(selAll) });
    const hit = HikeMath.findBestRouteSnap({ x: cp.x, y: cp.y }, cands, 24);
    if (hit && hit.kind === 'alt') {
      gSnapMk = null; gSnapTrk = null; gSnapAltIdx = hit.altIdx; gSnapRouteOpen = false;
      if (prevAlt !== gSnapAltIdx || prevOpen) {
        gViewAtCross(L.latLng(hit.point.lat, hit.point.lng), map.getZoom(), true);
        gHaptic('tap');
        routeDraw();
      }
      return;
    }
    if (hit && hit.kind === 'selected') {
      gSnapMk = null; gSnapTrk = null; gSnapAltIdx = null; gSnapRouteOpen = true;
      if (!prevOpen || prevAlt !== null) {
        gViewAtCross(L.latLng(hit.point.lat, hit.point.lng), map.getZoom(), true);
        gHaptic('tap');
        routeDraw();
      }
      return;
    }
  }
  gSnapAltIdx = null; gSnapRouteOpen = false;
  if (prevAlt !== null || prevOpen) routeDraw();
  if (locLock || gAimActive()) { gSnapMk = null; gSnapTrk = null; if (prevMk) drawMarks(); return; }
  let best = null, bestD = 26;
  for (const m of MK) {
    const mp = map.latLngToContainerPoint(L.latLng(m.lat, m.lng));
    const d = cp.distanceTo(mp);
    if (d < bestD) { bestD = d; best = m; }
  }
  if (best) {
    gSnapTrk = null;
    if (best !== gSnapMk) {
      gSnapMk = best;
      if (!gTouchMode) gViewAtCross(L.latLng(best.lat, best.lng), map.getZoom(), true);
      gHaptic('tap');
      drawMarks();
    }
    return;
  }
  gSnapMk = null;
  if (prevMk) drawMarks();
  if (curTrack && curTrack.pts && curTrack.pts.length > 1 && trk.getLayers().length && !navT) {
    const pts = curTrack.pts, step = Math.max(1, Math.floor(pts.length / 220));
    let bestP = null, bestTD = 24;
    for (let i = 0; i < pts.length; i += step) {
      const pp = map.latLngToContainerPoint(L.latLng(pts[i].lat, pts[i].lng));
      const d = cp.distanceTo(pp);
      if (d < bestTD) { bestTD = d; bestP = pts[i]; }
    }
    if (bestP) {
      if (!gSnapTrk) { gSnapTrk = curTrack; if (!gTouchMode) gViewAtCross(L.latLng(bestP.lat, bestP.lng), map.getZoom(), true); gHaptic('tap'); }
      return;
    }
  }
  gSnapTrk = null;
}
function trkCard(t) {
  if (!t) return;
  const s = stats(t.pts), pf = t.prof || 'trail';
  const h = pf === 'car' && t.estMs ? t.estMs : HikeMath.calcRouteEtaMs({ distanceM: s.d, ascentM: s.up, profile: pf });
  sheet('<b>' + esc(t.name) + '</b><div class="kv">Dužina: <b>' + fmtD(s.d) + '</b>' +
    (s.el.length ? '<br>Uspon <b>+' + Math.round(s.up) + ' m</b> · Spust <b>−' + Math.round(s.dn) + ' m</b>' : '') +
    '<br>Procjena (' + HikeMath.getRouteProfile(pf).short + '): ≈ <b>' + HikeMath.fmtDurationShort(h) + '</b></div>' +
    '<div class="row"><button onclick="gReturnMenu=null;sheet();navFollow(curTrack)">▶ Prati</button>' +
    (t.id ? '<button class="gray" onclick="trkRenameOpen(\'' + t.id + '\')">Naziv</button>' : '') +
    '<button class="gray" onclick="trkHideMap()">Sakrij</button>' +
    (t.id ? '<button class="red" onclick="trkDelAsk(\'' + t.id + '\',false)">Obriši</button>' : '') + '</div>');
}
function trkHideMap() { trk.clearLayers(); curTrack = null; gSnapTrk = null; gTrkClearUntil = 0; sheet(); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); }
function trkDelAsk(id, backToList = false) {
  const t = trackCache[id] || curTrack; if (!t) return;
  sheet('<b>Obrisati stazu?</b><div class="kv">Želite li trajno obrisati stazu <b>„' + esc(t.name) + '“</b>?</div>' +
    '<div class="row"><button class="red" onclick="trkDelYes(\'' + id + '\',' + (backToList ? 'true' : 'false') + ')">Da, obriši</button>' +
    '<button class="gray" onclick="' + (backToList ? 'tracksOpen()' : 'sheet()') + '">Ne, odustani</button></div>');
}
async function trkDelYes(id, backToList = false) {
  await dbDel('tracks', id); delete trackCache[id];
  if (curTrack && curTrack.id === id) { trk.clearLayers(); curTrack = null; }
  gSnapTrk = null;
  if (backToList) { tracksOpen(); }
  else { sheet(); info.innerHTML = ''; prof.style.display = 'none'; }
  gUpdateCross(); gTickHud();
}
let gMarkMode = false, gMarkDraftPaused = false, gMenuSlideBlockUntil = 0, gOkSlideBlockUntil = 0;
let gNavRulerMode = false;
let gMenuCrossPt = null, gMenuPinMk = null, gLastOkDownPt = null;
function gClearMenuPin() {
  gMenuCrossPt = null;
  if (gMenuPinMk) { try { map.removeLayer(gMenuPinMk); } catch (e) {} gMenuPinMk = null; }
}
function gOverlayBlocksStatus() {
  const ip = $('ip');
  return $('gMenu').classList.contains('on')
    || (typeof gHorizOn !== 'undefined' && gHorizOn)
    || $('sheet').style.display === 'block'
    || $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block'
    || calOn
    || (ip.style.display === 'block' && ip.classList.contains('route-dock'));
}
function gLocCycle() {
  const b = (map && typeof map.getBearing === 'function') ? Number(map.getBearing()) || 0 : 0;
  const plan = (typeof HikeMath !== 'undefined' && typeof HikeMath.computeSmartNavButtonAction === 'function')
    ? HikeMath.computeSmartNavButtonAction({
        locLock: !!locLock,
        follow: !!(typeof follow !== 'undefined' && follow),
        mapRot: !!mapRot,
        bearing: b,
        duration: 300
      })
    : {
        action: !locLock ? (Math.abs(b) > 2 ? 'align-north-only' : 'enable-follow-north') : (!mapRot ? 'enable-heading-up' : 'disable-heading-up-keep-follow'),
        easeToOpts: { bearing: 0, duration: 300 }
      };

  // State A (free-rot): ONLY rotate current view to North, strictly preserving center, zoom & 3D pitch
  if (plan.action === 'align-north-only') {
    if (typeof window.gAlignNorth === 'function') {
      window.gAlignNorth();
    } else {
      gBeep(true);
      if (map && typeof map.alignNorth === 'function') map.alignNorth(300);
      else if (map && map._ml && typeof map._ml.easeTo === 'function') map._ml.easeTo({ bearing: 0, duration: 300 });
      if (typeof updRotLabel === 'function') updRotLabel();
      gTickHud();
    }
    return;
  }

  gBeep(true);

  // State B (free-north): enable GPS follow (North-Up), center in lower third preserving 3D pitch
  if (plan.action === 'enable-follow-north') {
    if (typeof mapRot !== 'undefined' && mapRot) {
      if (typeof window.gReleaseCompassBearingLock === 'function') window.gReleaseCompassBearingLock();
      else { mapRot = false; mapRotDeg = 0; mapAng = 0; lastCrDeg = 0; }
    }
    if (Math.abs(b) > 0.1 && map && map._ml && typeof map._ml.setBearing === 'function') {
      map._ml.setBearing(0);
    }
    locGo();
    if (typeof updRotLabel === 'function') updRotLabel();
    gUpdateCross();
    gTickHud();
    return;
  }

  // State C (follow-north): enable Compass / Heading-Up while keeping GPS in lower third
  if (plan.action === 'enable-heading-up') {
    compassListen();
    setMapRot(true);
    gRotHintUntil = Date.now() + 2200;
    gTickHud();
    return;
  }

  // State D (follow-heading): disable Heading-Up and ease bearing to 0, KEEPING GPS follow active
  if (typeof rotSnapT !== 'undefined') clearTimeout(rotSnapT);
  mapRot = false;
  mapRotDeg = 0; mapAng = 0; lastCrDeg = 0;
  if (map && typeof map.clearPendingBearing === 'function') map.clearPendingBearing();
  if (map && typeof map.alignNorth === 'function') {
    map.alignNorth(plan.easeToOpts ? plan.easeToOpts.duration : 300);
  } else if (map && map._ml && typeof map._ml.easeTo === 'function') {
    map._ml.easeTo(plan.easeToOpts || { bearing: 0, duration: 300 });
  }
  if (typeof updRotLabel === 'function') updRotLabel();
  gRotHintUntil = Date.now() + 2200;
  gTickHud();
}
function gOpenFolderMenu() {
  gBeep(true);
  const el = $('gMenu');
  if (el && el.classList.contains('on') && gStack.length && gStack[gStack.length - 1].id === 'folder') {
    gMenuClose();
    return;
  }
  gClearMenuPin();
  gRotHintUntil = 0; gSosHintUntil = 0;
  gStack = [{ id: 'folder', title: 'MOJA FASCIKLA', prevIdx: 0, root: true }];
  gIdx = 0; gObjPick = false;
  sheet(); closeSearch();
  info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  if (calOn) calToggle(false);
  el.classList.add('on');
  gMenuRender();
  gUpdateCross();
  gTickHud();
}
function gOpenLayersMenu() {
  gBeep(true);
  const el = $('gMenu');
  if (el && el.classList.contains('on') && gStack.length && gStack[gStack.length - 1].id === 'layers') {
    gMenuClose();
    return;
  }
  gClearMenuPin();
  gRotHintUntil = 0; gSosHintUntil = 0;
  gStack = [{ id: 'layers', title: 'SLOJEVI KARTE', prevIdx: 0, root: true }];
  gIdx = gLayIdx; gObjPick = false;
  sheet(); closeSearch();
  info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  if (calOn) calToggle(false);
  el.classList.add('on');
  gMenuRender();
  gUpdateCross();
  gTickHud();
}
function gTouchToolTap() {
  if (typeof navT !== 'undefined' && navT && navT.prof === 'car') return;
  const okBtn = $('tOkBtn');
  if (okBtn && okBtn.dataset.action === 'confirm') {
    gKey('ok');
    return;
  }
  const menuOpen = $('gMenu') && $('gMenu').classList.contains('on');
  if (typeof navT !== 'undefined' && navT && navT.prof !== 'car' && !gNavRulerMode && !gAimActive() && !menuOpen) {
    gNavRulerMode = true;
    gBeep(true);
    gUpdateCross();
    gTickHud();
    return;
  }
  gToggleCrossMenu();
}
function gToggleCrossMenu() {
  const el = $('gMenu');
  if (el && el.classList.contains('on') && gStack.length && gStack[gStack.length - 1].id === 'cross') {
    gBeep(false);
    gMenuClose();
    return;
  }
  gBeep(true);
  gOpenCrossMenu();
}
function gSyncTouchBar() {
  const tb = $('gTouchBar');
  const menuOpen = $('gMenu').classList.contains('on');
  const shOpen = $('sheet').style.display === 'block';
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const ipOpen = $('ip').style.display === 'block';
  const dockOpen = ipOpen && $('ip').classList.contains('route-dock');
  const offOpenNow = (typeof gOffHubOn !== 'undefined' && gOffHubOn) || (typeof gOffFrameOn !== 'undefined' && gOffFrameOn);
  const horizOpenNow = typeof gHorizOn !== 'undefined' && gHorizOn;
  const hasInfo = !!info.textContent.trim();
  const hasTool = !!(mode || pickCb || gMarkMode || gObjPick || calOn);
  const hasDrawings = !!(tools.getLayers().length || trk.getLayers().length);
  const menuCanPop = menuOpen && HikeMath.resolveMenuBackAction(gStack) === 'pop' && !(gStack.length === 1 && gStack[0].root);
  const actSt = (typeof HikeMath !== 'undefined' && HikeMath.getTouchActionButtonState)
    ? HikeMath.getTouchActionButtonState({
        isMenuOpen: menuOpen,
        menuCanPop,
        isSheetOpen: shOpen,
        isSearchOpen: sbOpen,
        isCalOn: calOn,
        isObjPick: gObjPick,
        isOffOpen: offOpenNow,
        isHorizOpen: horizOpenNow,
        hasInfo,
        hasTool,
        hasNav: !!navT,
        hasDrawings
      })
    : { kind: menuOpen ? 'back' : 'hidden', label: 'Nazad / Zatvori' };
  const backBtn = $('tBackBtn');
  if (backBtn) {
    if (backBtn.dataset.state !== actSt.kind) backBtn.dataset.state = actSt.kind;
    if (actSt.label && backBtn.getAttribute('aria-label') !== actSt.label) {
      backBtn.setAttribute('aria-label', actSt.label);
      backBtn.title = actSt.label;
    }
  }
  if (tb) tb.classList.toggle('has-back', actSt.kind !== 'hidden');
  if (typeof updRotLabel === 'function') updRotLabel();
  const curMenuId = menuOpen && gStack.length ? gStack[0].id : '';
  const okBtn = $('tOkBtn');
  if (okBtn) {
    const snapped = gSnapRtIdx !== null || gSnapAltIdx !== null || gSnapRouteOpen || (!gAimActive() && !!(gSnapMk || gSnapTrk));
    const toolSt = (typeof HikeMath !== 'undefined' && HikeMath.getTouchToolButtonState)
      ? HikeMath.getTouchToolButtonState({
          isMenuOpen: menuOpen,
          isSheetOpen: shOpen,
          isSearchOpen: sbOpen,
          isDockOpen: dockOpen,
          isOffOpen: offOpenNow,
          isHorizOpen: horizOpenNow,
          isCalOn: calOn,
          isObjPick: gObjPick,
          mode,
          hasPickCb: !!pickCb,
          isMarkMode: gMarkMode,
          snapped
        })
      : { kind: 'ruler', action: 'menu', label: 'Alati za tačku pod krstićem' };
    if (okBtn.dataset.kind !== toolSt.kind) okBtn.dataset.kind = toolSt.kind;
    if (okBtn.dataset.action !== toolSt.action) okBtn.dataset.action = toolSt.action;
    if (okBtn.getAttribute('aria-label') !== toolSt.label) {
      okBtn.setAttribute('aria-label', toolSt.label);
      okBtn.title = toolSt.label;
    }
    okBtn.classList.toggle('active', toolSt.action === 'menu' && ((menuOpen && curMenuId === 'cross') || gNavRulerMode));
  }
  const menuBtn = $('tMenuBtn');
  if (menuBtn) menuBtn.classList.toggle('active', menuOpen && curMenuId !== 'cross' && curMenuId !== 'folder' && curMenuId !== 'layers');
  const searchBtn = $('tSearchBtn');
  if (searchBtn) searchBtn.classList.toggle('active', sbOpen);
  const folderBtn = $('tFolderBtn');
  if (folderBtn) folderBtn.classList.toggle('active', (menuOpen && curMenuId === 'folder') || offOpenNow);
  const layersBtn = $('tLayersBtn');
  if (layersBtn) {
    const showLayers = gTouchMode && !menuOpen && !shOpen && !sbOpen && !calOn && !dockOpen && !offOpenNow && !horizOpenNow;
    layersBtn.classList.toggle('show', gTouchMode && (showLayers || (menuOpen && curMenuId === 'layers')));
    layersBtn.classList.toggle('active', gTouchMode && menuOpen && curMenuId === 'layers');
  }
  const st = $('gStatus');
  if (st) {
    // Never duplicate #gStatExit red button in Touch Mode — #tBackBtn handles Back/Exit cleanly
    st.classList.remove('has-exit');
    if (gOverlayBlocksStatus() && Date.now() >= gSosHintUntil && Date.now() >= gRotHintUntil) st.style.display = 'none';
  }
  const sc = $('gScaleBar');
  if (sc) sc.style.display = (menuOpen || (!gTouchMode && sbOpen)) ? 'none' : 'flex';
  const tZoom = $('tZoomStack');
  if (tZoom) tZoom.classList.toggle('show', gTouchMode && !menuOpen && !shOpen && !sbOpen && !calOn && !dockOpen && !offOpenNow && !horizOpenNow);
  const carViewBtn = $('tCarViewBtn');
  if (carViewBtn) {
    const showCarView = !!(typeof navT !== 'undefined' && navT && navT.rt && navT.prof === 'car') && !menuOpen && !shOpen && !sbOpen && !calOn && !dockOpen && !offOpenNow && !horizOpenNow;
    carViewBtn.classList.toggle('show', showCarView);
    if (showCarView && typeof gSyncCarViewBtn === 'function') gSyncCarViewBtn();
  }
}
function gUpdateCross() {
  const cr = $('gCross'), menuOpen = $('gMenu').classList.contains('on'), shOpen = $('sheet').style.display === 'block';
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const dockOpen = $('ip').style.display === 'block' && $('ip').classList.contains('route-dock');
  const hasNav = typeof navT !== 'undefined' && !!navT;
  if (!hasNav && gNavRulerMode) gNavRulerMode = false;
  const navRulerActive = hasNav && navT.prof !== 'car' && (gNavRulerMode || gAimActive());
  document.body.classList.toggle('nav-ruler-aim', navRulerActive);
  const navHidesCross = !!(hasNav && !gAimActive() && !gNavRulerMode);
  const horizOpen = typeof gHorizOn !== 'undefined' && gHorizOn;
  const show = !menuOpen && !shOpen && !sbOpen && !dockOpen && !navHidesCross && !horizOpen && (!calOn || gObjPick);
  const snapped = gSnapRtIdx !== null || gSnapAltIdx !== null || gSnapRouteOpen || (!gAimActive() && !!(gSnapMk || gSnapTrk));
  cr.classList.toggle('on', show);
  cr.classList.toggle('aim', (gAimActive() || gNavRulerMode) && !snapped);
  cr.classList.toggle('snap', snapped);
  cr.classList.toggle('mini', !gAimActive() && !gNavRulerMode && !snapped);
  gSyncTouchBar();
}
function gSheetItems() {
  if ($('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block') return gSrItems();
  if ($('sheet').style.display === 'block') return [...$('sheet').querySelectorAll($('mkC') ? 'button:not(.icb)' : 'button')].filter(el => el.offsetParent !== null);
  if ($('ip').style.display === 'block') {
    const btns = [...$('info').querySelectorAll('button')].filter(el => el.offsetParent !== null);
    return [...btns.filter(b => !b.classList.contains('rtUndo')), ...btns.filter(b => b.classList.contains('rtUndo'))];
  }
  return [];
}
function gSheetHighlight(delta = 0) {
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  document.querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus'));
  if (gTouchMode) return;
  if (sbOpen && gSearchZone !== 'sr') return;
  const items = gSheetItems();
  if (!items.length) { gSheetIdx = 0; return; }
  gSheetIdx = (gSheetIdx + delta + items.length) % items.length;
  const el = items[gSheetIdx];
  el.classList.add('gFocus');
  const box = el.closest('#sheet, #sr, #ip');
  if (box) {
    const br = box.getBoundingClientRect(), er = el.getBoundingClientRect();
    if (er.top < br.top) box.scrollTop -= (br.top - er.top) + 6;
    else if (er.bottom > br.bottom) box.scrollTop += (er.bottom - br.bottom) + 6;
  }
}
new MutationObserver(() => {
  gSheetIdx = $('mkC') ? 1 : 0; setTimeout(() => { gSheetHighlight(0); gUpdateCross(); }, 25);
}).observe($('sheet'), { childList: true, attributes: true, attributeFilter: ['style'] });
new MutationObserver(() => {
  if ($('sheet').style.display !== 'block' && $('sb').style.display !== 'block') {
    const keep = gRouteKeepFocus;
    gSheetIdx = keep != null ? keep : 0;
    setTimeout(() => { gSheetHighlight(0); if (gRouteKeepFocus === keep) gRouteKeepFocus = null; }, 25);
  }
}).observe(info, { childList: true, subtree: true });
new MutationObserver(() => {
  if ($('sb').classList.contains('g-open')) {
    gKbdRender();
    if (!gTouchMode && gSearchZone === 'sr') gSheetHighlight(0);
  }
}).observe($('sr'), { childList: true });

function gRecMenuItems() {
  if (!rec) return [];
  const dTxt = fmtD(stats(rec.pts).d), tTxt = fmtT(recElapsed()), col = recColor();
  return [
    { ico: 'stop', tone: 'red', t: 'Zaustavi i spremi rutu', s: dTxt + ' · ' + tTxt, cls: 'recStop', fn: () => { gMenuClose(true); recAskStop(); } },
    { ico: rec.paused ? 'play' : 'pause', tone: 'amber', t: rec.paused ? 'Nastavi snimanje' : 'Pauziraj snimanje', s: (rec.paused ? 'Pauzirano · ' : 'Snimanje aktivno · ') + dTxt, cls: 'recAct', fn: () => { recTogglePause(); gMenuRender(); } },
    { ico: 'x', tone: 'red', t: 'Odbaci snimanje', s: 'Prekini bez spremanja', cls: 'recAct', fn: () => { gMenuClose(true); recAskDiscard(); } },
    { ico: 'circleDot', tone: 'slate', t: '<span class="recSw" style="background:' + col.hex + '"></span>Boja rute: ' + col.name, s: 'Promijeni boju traga', cls: 'recAct', fn: () => { recNextColor(); gMenuRender(); } }
  ];
}
function gMarkMenuItems() {
  if (!gMarkMode) return [];
  const items = [];
  if (gMarkDraftPaused && mkDraft) {
    items.push({ ico: 'check', tone: 'green', t: 'Nastavi / Spremi marker', s: mkDraft.name ? '„' + mkDraft.name + '“' : 'Povratak na formu', cls: 'mkAct', fn: () => { gMenuClose(); markForm(mkDraft); } });
    items.push({ ico: 'pin', tone: 'amber', t: 'Promijeni poziciju na mapi', s: gTouchMode ? 'Dodirni mapu' : 'Pomjeri krstić + OK', cls: 'mkAct', fn: () => { gMenuClose(); locLock = false; markPick(); } });
  } else {
    const mp = HikeMath.resolveFrozenMenuPoint(gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
    items.push({ ico: 'pin', tone: 'amber', t: 'Postavi marker pod krstićem', s: fmtLL(mp), cls: 'mkAct', fn: () => {
        gMenuClose(); pickCb = null;
        const nm = gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : '';
        markForm({ lat: mp.lat, lng: mp.lng, name: nm });
      } });
    items.push({ ico: 'target', tone: 'green', t: 'Postavi marker na mojoj lokaciji', s: me ? fmtLL(me) : 'Centar mape', cls: 'mkAct', fn: () => { gMenuClose(); pickCb = null; markHere(); } });
  }
  items.push({ ico: 'list', tone: 'slate', t: 'Lista markera (' + MK.length + ')', s: 'Pregled / Idi / Obriši', cls: 'mkAct', fn: () => { gMenuClose(true); markList(); } });
  if (MK.length) items.push({ ico: 'download', tone: 'sky', t: 'Izvezi markere (GPX)', s: MK.length + ' tačaka', cls: 'mkAct', fn: () => { gMenuClose(); exportMarks(); } });
  items.push({ ico: 'x', tone: 'red', t: 'Izađi iz dodavanja markera', s: 'Nazad na kartu', cls: 'toolExit', fn: () => { gMarkMode = false; gMarkDraftPaused = false; mkDraft = null; pickCb = null; gMenuClose(); gUpdateCross(); gTickHud(); } });
  return items;
}
function gOpenCrossMenu(frozenPt = null) {
  const freshDown = !frozenPt && gLastOkDownPt && (Date.now() - gLastOkDownPt.t < 800) ? gLastOkDownPt.pt : null;
  gLastOkDownPt = null;
  const locked = HikeMath.resolveFrozenMenuPoint(frozenPt || freshDown, gCrossLatLng()) || gCrossLatLng();
  gClearMenuPin();
  gRotHintUntil = 0; gSosHintUntil = 0;
  gMenuCrossPt = L.latLng(locked.lat, locked.lng);
  gMenuPinMk = L.circleMarker(gMenuCrossPt, {
    radius: 8, color: '#ffffff', weight: 2.5, fillColor: '#f0622b', fillOpacity: 0.95, interactive: false
  }).addTo(map);
  gStack = [{ id: 'cross', title: 'ALATI · TAČKA', prevIdx: 0, pt: gMenuCrossPt, root: true }];
  gIdx = 0; gObjPick = false;
  sheet(); closeSearch();
  info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  if (calOn) calToggle(false);
  $('gMenu').classList.add('on');
  gMenuRender();
  gUpdateCross();
  gTickHud();
}
/* ---------- PWA Instalacija & Nativni Mobile (Capacitor) Bridge ---------- */
const HikePlatform = (() => {
  let deferredPrompt = null;
  const isNative = () => !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  const isStandalone = () => !!(
    isNative() ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true
  );
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let installed = isStandalone();

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    if (typeof gMenuOn !== 'undefined' && gMenuOn && typeof gMenuRender === 'function') gMenuRender();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    if (typeof gMenuOn !== 'undefined' && gMenuOn && typeof gMenuRender === 'function') gMenuRender();
  });

  return {
    get isNative() { return isNative(); },
    get isStandalone() { return installed || isStandalone(); },
    get isIOS() { return isIOS(); },
    get canPrompt() { return !!deferredPrompt; },
    get platform() {
      if (isNative() && window.Capacitor.getPlatform) return window.Capacitor.getPlatform();
      if (isIOS()) return 'ios-web';
      if (/android/i.test(navigator.userAgent || '')) return 'android-web';
      return 'web';
    },
    async promptInstall() {
      if (!deferredPrompt) return false;
      deferredPrompt.prompt();
      try {
        const res = await deferredPrompt.userChoice;
        if (res && res.outcome === 'accepted') {
          installed = true;
          deferredPrompt = null;
          return true;
        }
      } catch (e) {}
      return false;
    }
  };
})();
window.HikePlatform = HikePlatform;

async function gOpenInstallApp() {
  if (HikePlatform.canPrompt) {
    const ok = await HikePlatform.promptInstall();
    if (ok) return;
  }
  if (HikePlatform.isIOS) {
    sheet('<b>📲 Instaliraj ViaPeak na iPhone / iPad</b>' +
      '<div class="kv">1. Dodirni dugme <b>Dijeli (Share ⬆)</b> na dnu Safari preglednika.<br>' +
      '2. Pomjeri listu i izaberi <b>Dodaj na početni ekran</b> (Add to Home Screen).<br>' +
      '3. Potvrdi <b>Dodaj</b> — aplikacija radi preko cijelog ekrana i 100% offline.</div>' +
      '<div class="row"><button onclick="sheet()">Razumijem</button></div>');
    return;
  }
  sheet('<b>📲 Instaliraj ViaPeak kao aplikaciju</b>' +
    '<div class="kv">Otvori meni preglednika (<b>⋮</b> u gornjem desnom uglu Chrome/Edge) i izaberi <b>Instaliraj aplikaciju</b> ili <b>Dodaj na početni ekran</b>.<br>' +
    'Nakon instalacije otvara se bez adresne trake i čuva sve offline karte, rute i markere.</div>' +
    '<div class="row"><button onclick="sheet()">U redu</button></div>');
}

function gMainItems() {
  const list = [];
  if (gMarkMode) list.push(...gMarkMenuItems());
  const actTool = HikeMath.getActiveToolLabel({ mode, pickCb: !gMarkMode && !!pickCb, markMode: false, objPick: gObjPick, calOn });
  if (actTool) {
    if (mode === 'route' && rSegs.length > 0) {
      list.push({ ico: 'list', tone: 'green', t: 'Opcije rute (Prati / Spremi / GPX)', s: fmtD(rSegs.reduce((a, s) => a + s.d, 0)) + ' · ' + rPts.length + ' tačaka', cls: 'mkAct', fn: () => {
          gMenuClose(); routeInfo(); gUpdateCross(); gTickHud();
        } });
    }
    list.push({ ico: 'x', tone: 'red', t: 'Zatvori alat: ' + actTool, s: 'Izađi i očisti mod', cls: 'toolExit', fn: () => {
        mode = null; pickCb = null; gObjPick = false; if (calOn) calToggle(false);
        resetTools(); info.innerHTML = ''; $('ip').classList.remove('route-dock');
        gMenuClose(); gUpdateCross(); gTickHud();
      } });
  }
  if (navT) {
    list.push({ ico: 'stop', tone: 'red', t: 'Prekini navigaciju', s: navT.name || 'Aktivna ruta', cls: 'toolExit', fn: () => { gReturnMenu = { stack: gStack.slice(), idx: gIdx }; gMenuClose(); navAskStop(); } });
    if (navT.rt) {
      list.push({ ico: navSoundOn ? 'volume' : 'mute', tone: 'sky', t: navSoundOn ? 'Zvuk skretanja: UKLJUČEN' : 'Zvuk skretanja: UTIŠAN', s: 'Samo ton bez glasa · Promijeni', fn: () => { toggleNavSound(); gMenuRender(); } });
    }
  }
  if (rec) list.push(...gRecMenuItems());
  list.push(
    { ico: 'locate', tone: 'green', t: 'Moja lokacija', s: me ? fmtLL(me) : 'Traži GPS', fn: () => { gMenuClose(); locGo(); gUpdateCross(); gTickHud(); } },
    { ico: 'search', tone: 'sky', t: 'Traži mjesto', s: 'Vrhovi, domovi, benzinske, parking…', fn: () => { gMenuClose(); gOpenSearch(); } },
    { ico: 'route', tone: 'green', t: 'Rute i GPX', s: rec ? 'Snimanje aktivno' : 'Planiraj / Snimi / Uvezi', sub: 'routes' },
    { ico: 'pin', tone: 'amber', t: 'Markeri', s: MK.length + ' spremljenih tačaka', sub: 'marks' },
    { ico: 'ruler', tone: 'sky', t: 'Mjerenje', s: 'Udaljenost / Azimut / Visina / Krug', sub: 'measure' },
    { ico: 'mountain', tone: 'green', t: 'Panoramski horizont', s: 'Vrhovi i planine oko tebe · 2.5D', fn: () => { gMenuClose(true); gOpenHorizon(); } },
    { ico: 'cloudSun', tone: 'sky', t: 'Vrijeme (5 dana)', s: 'Prosjek · ICON · ECMWF · ALADIN', fn: () => { gMenuClose(true); gOpenWeather(); } },
    { ico: 'sunset', tone: 'amber', t: 'Zalazak sunca', s: 'Izlazak / zalazak · Mrak i sumrak', fn: () => { gMenuClose(true); sunOpen(0); } },
    { ico: 'settings', tone: 'slate', t: 'Podešavanja', s: gTouchMode ? ('Sloj: ' + gLayers[gLayIdx].name) : 'Kompas, ekran, backup', sub: 'tools' }
  );
  if (!HikePlatform.isStandalone && !HikePlatform.isNative) {
    list.push({
      ico: 'smartphone', tone: 'green',
      t: 'Instaliraj aplikaciju',
      s: HikePlatform.canPrompt ? 'Instaliraj jednim dodirom (offline)' : (HikePlatform.isIOS ? 'Dodaj na početni ekran (iPhone/iPad)' : 'Dodaj na početni ekran · PWA'),
      fn: () => { gMenuClose(); gOpenInstallApp(); }
    });
  }
  if (gTouchMode) {
    list.push({ ico: 'alert', tone: 'red', t: 'Hitno SOS', s: 'GPS lokacija · Koordinate / SMS / 112', cls: 'sosAct', fn: () => { gMenuClose(); sosOpen(); } });
  }
  return list;
}
function gSubItems(id) {
  if (id === 'folder') {
    return [
      { ico: 'globe', tone: 'sky', t: 'Offline mape', s: offMenuSubtitle(), fn: () => { gMenuClose(true); offOpen(); } },
      { ico: 'pin', tone: 'amber', t: 'Lista markera', s: MK.length + ' spremljenih tačaka', fn: () => { gMenuClose(true); markList(); } },
      { ico: 'route', tone: 'green', t: 'Spremljene rute', s: 'Prati / Naziv / GPX izvoz', fn: () => { gMenuClose(true); tracksOpen(); } },
      { ico: 'upload', tone: 'slate', t: 'Uvezi GPX fajl', s: 'Iz memorije telefona', fn: () => { gMenuClose(); $('gpxIn').click(); } }
    ];
  }
  if (id === 'cross') {
    const top = gStack[gStack.length - 1];
    const locked = HikeMath.resolveFrozenMenuPoint((top && top.pt) || gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
    const p = L.latLng(locked.lat, locked.lng);
    const nearNm = gLastPlace && dist(p, gLastPlace.ll) < 250 ? gLastPlace.name : '';
    const subPt = me ? fmtD(dist(me, p)) + ' · ' + brg(bearing(me, p)) : fmtLL(p);
    return [
      { ico: 'pin', tone: 'amber', t: 'Dodaj marker ovdje', s: nearNm || subPt, cls: 'mkAct', fn: () => { gMenuClose(); markForm({ lat: p.lat, lng: p.lng, name: nearNm }); } },
      { ico: 'routeTo', tone: 'green', t: 'Ruta do ovdje', s: me ? 'Od tebe · ' + subPt : 'Od moje lokacije (GPS)', fn: () => { routeToPoint(p, nearNm); } },
      { ico: 'routePlan', tone: 'sky', t: 'Planiraj rutu odavde', s: 'Postavlja tačku A · Po sjeveru', fn: () => { gMenuClose(); locLock = false; setMode('route', true); routeAdd(p); gUpdateCross(); gTickHud(); } },
      { ico: 'nav', tone: 'sky', t: 'Vrati me do ove tačke', s: 'Navigacija strelicom', fn: () => { gMenuClose(); navTo(p, nearNm || 'Tačka s karte'); gUpdateCross(); gTickHud(); } },
      { ico: 'elevation', tone: 'green', t: 'Nadmorska visina', s: 'Visina tačke pod krstićem', fn: () => { gMenuClose(); locLock = false; setMode('elev', true); elevAt(p); gUpdateCross(); gTickHud(); } },
      { ico: 'ruler', tone: 'sky', t: 'Mjeri udaljenost odavde', s: 'Početna tačka mjerenja', fn: () => { gMenuClose(); locLock = false; setMode('measure', true); measureAdd(p); gUpdateCross(); gTickHud(); } },
      { ico: 'compass', tone: 'sky', t: 'Azimut do ove tačke', s: subPt, fn: () => { gMenuClose(); locLock = false; setMode('bearing', true); bearingTo(p); gUpdateCross(); gTickHud(); } },
      { ico: 'circleDot', tone: 'amber', t: 'Radius (uglomjer) odavde', s: 'Krug sa stepenima i smjerom iz ove tačke', fn: () => { gMenuClose(true); gOpenRadius(p); } },
      { ico: 'horizon', tone: 'sky', t: 'Pogled sa ove tačke', s: '360° horizont vrhova i planina', fn: () => { gMenuClose(true); gOpenHorizon(p, nearNm); } },
      { ico: 'cloudSun', tone: 'sky', t: 'Vrijeme za ovu tačku', s: nearNm || '5-dnevna prognoza · 3 modela', fn: () => { gMenuClose(true); gOpenWeather(p, nearNm); } },
      { ico: 'search', tone: 'slate', t: 'Traži mjesto', s: 'Vrhovi, domovi, benzinske, parking…', fn: () => { gMenuClose(); gOpenSearch(); } }
    ];
  }
  if (id === 'measure') {
    const pi = HikeMath.getRouteProfile(rtProfVal);
    return [
      { ico: 'ruler', tone: 'sky', t: 'Mjeri udaljenost', s: gTouchMode ? 'Dodirni tačke na karti' : 'Krstić + OK', fn: () => { gMenuClose(); locLock = false; setMode('measure', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } },
      { ico: 'compass', tone: 'sky', t: 'Azimut', s: gTouchMode ? 'Dodirni tačku na karti' : 'Linija na mapi', fn: () => { gMenuClose(); locLock = false; setMode('bearing', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } },
      { ico: 'mountain', tone: 'green', t: 'Nadmorska visina', s: gTouchMode ? 'Dodirni tačku na karti' : 'Krstić + OK', fn: () => { gMenuClose(); locLock = false; setMode('elev', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } },
      { ico: 'circleDot', tone: 'amber', t: 'Radius (krug)' + (typeof gRadProt !== 'undefined' && gRadProt ? ' · ' + fmtD(gRadProt.radiusM) : ''), s: (typeof gRadProt !== 'undefined' && gRadProt) ? (gRadProt.followMe ? 'Aktivan · Prati moju lokaciju' : 'Aktivan · Promijeni ili ugasi') : 'Od moje lokacije (m)', fn: () => { gMenuClose(true); gOpenRadius(); } },
      { ico: 'sliders', tone: 'slate', t: 'Profil rute: ' + pi.short, s: 'Staza / Pješke / Auto', fn: () => { rtProfNext(false); gMenuRender(); } },
      { ico: 'route', tone: 'green', t: 'Planiraj rutu (' + pi.short + ')', s: 'A→B opcije · C+ vlastita ruta', fn: () => { gMenuClose(); locLock = false; setMode('route', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } }
    ];
  }
  if (id === 'cal') {
    const sky = gSkyOpts();
    const skySub = sky.opts.length ? (sky.isDay ? 'Dan · ' : 'Noć · ') + sky.opts.map(o => o.lbl).join(' / ') : 'Dostupno kad je vedro';
    const remOn = typeof gCalPillHidePerm === 'undefined' ? true : !gCalPillHidePerm;
    return [
      { ico: 'nav', tone: 'green', t: 'Po smjeru' + (mapRot ? ' ✓' : ''), s: 'Rotira kartu prema kretanju', fn: () => { compassListen(); setMapRot(true); gMenuRender(); gTickHud(); } },
      { ico: 'compass', tone: 'sky', t: 'Po sjeveru' + (!mapRot ? ' ✓' : ''), s: 'Sjever fiksno gore', fn: () => { if (typeof gAlignNorth === 'function') gAlignNorth(); else setMapRot(false); gMenuRender(); gTickHud(); } },
      { ico: 'sliders', tone: 'slate', t: 'Standardna / ručna kalibracija', s: 'Senzor ili fino podešavanje po 1°', fn: () => { gMenuClose(); gObjPick = false; calToggle(true); gUpdateCross(); } },
      { ico: 'footprints', tone: 'green', t: 'Poravnaj po hodanju', s: 'Hodaj ravno 30–50 m (šuma / oblačno)', fn: () => { gMenuClose(); gObjPick = false; calToggle(true); setTimeout(() => calWalk(), 80); } },
      { ico: 'target', tone: 'amber', t: 'Poravnaj po objektu (krstić)', s: 'Nanišani poznat objekat + OK', fn: () => {
          gMenuClose(); gObjPick = true; calToggle(true); locLock = false;
          $('calHint').textContent = 'Pomjeri krstić (▲▼◄►) na poznat objekat na mapi i pritisni OK.';
          gUpdateCross(); gTickHud();
        } },
      { ico: 'sun', tone: 'amber', t: 'Po Suncu / Mjesecu / Sjevernjači', s: skySub, fn: () => { gMenuClose(); gObjPick = false; calToggle(true); setTimeout(() => calSky(0), 80); } },
      { ico: 'bell', tone: 'sky', t: 'Podsjetnik „Poravnaj kompas“: ' + (remOn ? 'DA ✓' : 'NE'), s: 'Poruka na glavnom ekranu', fn: () => { if (typeof gToggleCalPillReminder === 'function') gToggleCalPillReminder(); gMenuRender(); } },
      { ico: 'settings', tone: 'slate', t: 'Napredna kalibracija', s: 'Deklinacija / Reset na 0°', sub: 'cal_adv' }
    ];
  }
  if (id === 'cal_adv') {
    const sky = gSkyOpts();
    const skySub = sky.opts.length ? (sky.isDay ? 'Dan · ' : 'Noć · ') + sky.opts.map(o => o.lbl).join(' / ') : 'Nedostupno';
    return [
      { ico: 'sun', tone: 'amber', t: 'Prema nebeskim tijelima', s: skySub, fn: () => { gMenuClose(); gObjPick = false; calToggle(true); setTimeout(() => calSky(0), 80); } },
      { ico: 'footprints', tone: 'green', t: 'Poravnaj po hodanju', s: 'Hodaj ravno 30–50 m', fn: () => { gMenuClose(); gObjPick = false; calToggle(true); setTimeout(() => calWalk(), 80); } },
      { ico: 'compass', tone: 'sky', t: 'Deklinacija ' + (declOn ? '✓' : '✗'), s: (declDeg >= 0 ? '+' : '−') + Math.abs(declDeg).toFixed(1) + '°', fn: () => { toggleDecl(); gMenuRender(); } },
      { ico: 'refresh', tone: 'slate', t: 'Vrati kompas na 0°', s: 'Reset poravnanja', fn: () => { calReset(); gMenuRender(); } }
    ];
  }
  if (id === 'routes') {
    const pi = HikeMath.getRouteProfile(rtProfVal);
    return [
      ...(rec ? gRecMenuItems() : [{ ico: 'record', tone: 'red', t: 'Snimaj rutu', s: 'Nova GPS ruta', fn: () => { gMenuClose(true); recAskStart(); } }]),
      { ico: 'folder', tone: 'green', t: 'Spremljene rute', s: 'Prati / Naziv / GPX', fn: () => { gMenuClose(true); tracksOpen(); } },
      { ico: 'upload', tone: 'sky', t: 'Uvezi GPX fajl', s: 'Iz memorije telefona', fn: () => { gMenuClose(); $('gpxIn').click(); } },
      { ico: 'sliders', tone: 'slate', t: 'Profil rute: ' + pi.short, s: 'Staza / Pješke / Auto', fn: () => { rtProfNext(false); gMenuRender(); } },
      { ico: 'route', tone: 'green', t: 'Planiraj rutu (' + pi.short + ')', s: 'A→B opcije · C+ vlastita ruta', fn: () => { gMenuClose(); locLock = false; setMode('route', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } },
      { ico: 'nav', tone: 'sky', t: 'Vrati me do…', s: 'Navigacija do tačke', fn: () => { gMenuClose(true); navOpen(); } }
    ];
  }
  if (id === 'marks') {
    const locked = HikeMath.resolveFrozenMenuPoint(gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
    const mp = L.latLng(locked.lat, locked.lng);
    return [
      { ico: 'pin', tone: 'amber', t: !locLock ? 'Označi pod krstićem' : 'Označi moju lokaciju', s: !locLock ? (gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : 'Tačka u centru') : 'Trenutna GPS pozicija', fn: () => {
          gMenuClose(true);
          if (!locLock) {
            const nm = gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : '';
            markForm({ lat: mp.lat, lng: mp.lng, name: nm });
          } else { markHere(); }
        } },
      { ico: 'target', tone: 'green', t: 'Marker na mapi', s: gTouchMode ? 'Dodir na mapu' : 'Pomjeri krstić + OK', fn: () => {
          if (!gTouchMode && !locLock && gLastPlace && dist(mp, gLastPlace.ll) < 300) {
            gMenuClose(true); markForm({ lat: mp.lat, lng: mp.lng, name: gLastPlace.name });
          } else {
            gMenuClose(); locLock = false; markPick(); gUpdateCross(); gTickHud();
          }
        } },
      { ico: 'list', tone: 'sky', t: 'Lista markera', s: MK.length + ' spremljenih', fn: () => { gMenuClose(true); markList(); } }
    ];
  }
  if (id === 'layers') {
    return gLayers.map((lay, i) => ({
      ico: i === gLayIdx ? 'check' : 'layers',
      tone: i === gLayIdx ? 'green' : 'sky',
      t: lay.name + (i === gLayIdx ? ' ✓' : ''),
      s: lay.desc || 'Osnovna karta',
      cls: i === gLayIdx ? 'mkAct' : '',
      fn: () => {
        gSelectLayerById(lay.id, true);
        gMenuClose();
      }
    }));
  }
  if (id === 'tools') {
    const items = [
      { ico: 'globe', tone: 'sky', t: 'Offline mape', s: offMenuSubtitle(), fn: () => { gMenuClose(true); offOpen(); } }
    ];
    if (gTouchMode) {
      items.push({ ico: 'layers', tone: 'sky', t: 'Sloj karte: ' + gLayers[gLayIdx].name, s: 'Izaberi osnovnu kartu', sub: 'layers' });
    }
    items.push(
      { ico: 'compass', tone: 'sky', t: 'Kompas i orijentacija', s: (mapRot ? 'Po smjeru' : 'Po sjeveru') + (hdgOff ? ' · ' + fmtSign(hdgOff) : ''), sub: 'cal' },
      { ico: 'hand', tone: 'green', t: 'Upravljanje: ' + (gTouchMode ? 'Slobodan dodir' : 'Rukavice (tipke)'), s: 'Cijeli ekran / tipke za rukavice', fn: () => { gSetTouchMode(!gTouchMode); } },
      { ico: 'sun', tone: 'amber', t: 'Ekran karte: ' + gDispNames[gDispMode], s: 'Standard / Sunce (kontrast)', fn: () => {
          gDispMode = (gDispMode + 1) % gDispNames.length;
          document.body.classList.toggle('g-sun', gDispMode === 1);
          document.body.classList.remove('g-night');
          gMenuRender();
        } },
      { ico: 'bulb', tone: 'amber', t: 'Ekran uvijek upaljen: ' + (gKeepAwake ? 'DA ✓' : 'NE'), s: 'Ne gasi ekran tokom hoda / rute', fn: () => { toggleKeepAwake(); gMenuRender(); } },
      { ico: 'moon', tone: 'sky', t: 'Auto-OLED štednja (45 s): ' + (gAutoOled ? 'DA ✓' : 'NE'), s: 'Crni ekran tokom staze/snimanja · Drži NAZAD', fn: () => { toggleAutoOled(); gMenuRender(); } },
      { ico: 'car', tone: 'sky', t: 'Auto-zum pri vožnji: ' + (gAutoZoom ? 'DA ✓' : 'NE'), s: 'Zumira kartu po brzini auta i skretanju', fn: () => { toggleAutoZoom(); gMenuRender(); } },
      { ico: 'maximize', tone: 'slate', t: gIsFs() ? 'Izađi iz punog ekrana' : 'Puni ekran', s: gCanFs() ? 'Sakrij traku browsera' : 'iOS: Dodaj na početni', fn: () => { gToggleFs(); gMenuRender(); } },
      { ico: 'save', tone: 'slate', t: 'Backup podataka', s: 'Izvoz / Uvoz JSON (rute i markeri)', fn: () => { gMenuClose(true); backupOpen(); } },
      { ico: 'eraser', tone: 'red', t: 'Obriši crteže', s: 'Očisti mjerenja i rute sa karte', fn: () => { gMenuClose(); clearDrawings(); gUpdateCross(); gTickHud(); } }
    );
    return items;
  }
  return gMainItems();
}
function gCurMenu() {
  if (!gStack.length) return { title: 'MENI', items: gMainItems() };
  const top = gStack[gStack.length - 1];
  return { title: top.title, items: gSubItems(top.id) };
}
let gLastMenuKey = '', gSlideHoverIdx = -1;
function gMenuTap(i) {
  if (Date.now() < gMenuSlideBlockUntil) return;
  gIdx = i; gBeep(true); gMenuActivate();
}
function gMenuSetSlideIdx(idx, silent = false) {
  const list = $('gMenuList'); if (!list) return;
  const rows = list.querySelectorAll('.gItem');
  const valid = idx >= 0 && idx < rows.length ? idx : -1;
  rows.forEach((el, i) => {
    const active = i === valid;
    el.classList.toggle('slide-hot', active);
    if (!gTouchMode) el.classList.toggle('sel', active);
    else el.classList.remove('sel');
  });
  if (valid >= 0) {
    if (!silent && gSlideHoverIdx !== valid) gBeep(false);
    gSlideHoverIdx = valid;
    gIdx = valid;
    $('gMenuPos').textContent = (valid + 1) + '/' + rows.length;
  } else {
    gSlideHoverIdx = -1;
  }
}
function gMenuRender(resetScroll = false) {
  const m = gCurMenu(), list = $('gMenuList');
  const menuKey = gStack.map(s => s.id).join('/') || 'main';
  const changedMenu = resetScroll || menuKey !== gLastMenuKey;
  gLastMenuKey = menuKey;
  if (gIdx >= m.items.length) gIdx = Math.max(0, m.items.length - 1);
  $('gMenuTitle').textContent = m.title;
  $('gMenuPos').textContent = (gIdx + 1) + '/' + m.items.length;
  if ($('gMenuBackBtn')) $('gMenuBackBtn').classList.toggle('hide', HikeMath.resolveMenuBackAction(gStack) !== 'pop');
  if ($('gMenuFt')) {
    $('gMenuFt').innerHTML = gTouchMode
      ? '<span>Dodirni stavku · Crveno dugme nazad</span><span>✕ Zatvori</span>'
      : '<span>▲▼ Izbor · OK Potvrdi</span><span>NAZAD Izlaz</span>';
  }
  list.classList.remove('is-sliding');
  gSlideHoverIdx = -1;
  list.innerHTML = m.items.map((it, i) => {
    const icoHtml = it.ico ? '<span class="mIco tone-' + (it.tone || 'slate') + '">' + gIco(it.ico) + '</span>' : '';
    const arrHtml = it.sub ? '<span class="mArr">' + gIco('chevron', 'sm') + '</span>' : '';
    const isSel = !gTouchMode && i === gIdx;
    return '<div class="gItem' + (it.cls ? ' ' + it.cls : '') + (isSel ? ' sel' : '') + '" data-idx="' + i + '" onclick="gMenuTap(' + i + ')">' +
      icoHtml +
      '<div class="gItemTxt"><span>' + it.t + '</span><small>' + (it.s || '') + '</small></div>' +
      arrHtml +
    '</div>';
  }).join('');
  if (changedMenu) {
    list.scrollTop = 0;
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => { if ($('gMenuList')) $('gMenuList').scrollTop = 0; });
    }
  } else {
    const sel = list.querySelector('.gItem.sel');
    if (sel) {
      const br = list.getBoundingClientRect(), er = sel.getBoundingClientRect();
      if (er.top < br.top) list.scrollTop -= (br.top - er.top) + 4;
      else if (er.bottom > br.bottom) list.scrollTop += (er.bottom - br.bottom) + 4;
    }
  }
}
function gMenuToggle(force) {
  const el = $('gMenu');
  if (force == null) {
    const act = HikeMath.resolveMenuButtonAction(el.classList.contains('on'), gStack.length);
    if (act === 'return_main') {
      gClearMenuPin(); gStack = []; gIdx = 0; gMenuRender(true); gUpdateCross(); return;
    }
    force = act === 'open_main';
  }
  const open = !!force;
  if (open) {
    gNavRulerMode = false;
    if ($('sheet').style.display === 'block' && $('mkC') && mkDraft) {
      mkDraft.name = $('mkN') ? $('mkN').value : mkDraft.name;
      mkDraft.cat = $('mkC').value || mkDraft.cat;
      gMarkMode = true; gMarkDraftPaused = true;
    }
    gClearMenuPin();
    gRotHintUntil = 0; gSosHintUntil = 0;
    const curPt = gCrossLatLng();
    gMenuCrossPt = L.latLng(curPt.lat, curPt.lng);
    gStack = []; gIdx = 0; gObjPick = false;
    sheet(); closeSearch();
    token++; info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
    if (calOn) calToggle(false);
    el.classList.add('on'); gMenuRender(true);
  } else { el.classList.remove('on'); el.classList.remove('cross-menu'); gStack = []; gLastMenuKey = ''; gClearMenuPin(); }
  gUpdateCross();
  gTickHud();
}
function gMenuClose(keepReturn = false) {
  gReturnMenu = keepReturn && gStack.length ? { stack: gStack.map(x => ({ ...x })), idx: gIdx } : null;
  $('gMenu').classList.remove('on'); $('gMenu').classList.remove('cross-menu'); gStack = []; gLastMenuKey = ''; gClearMenuPin(); gUpdateCross(); gTickHud();
}
function gMenuActivate() {
  const it = gCurMenu().items[gIdx]; if (!it) return;
  if (it.sub) { gStack.push({ id: it.sub, title: it.sub === 'theme' ? 'TEMA IZGLEDA' : it.t, prevIdx: gIdx }); gIdx = 0; gMenuRender(true); }
  else if (it.fn) it.fn();
}
function gPanDir(sx, sy, fast = false) {
  locLock = false;
  const hadRouteSnap = gSnapRtIdx !== null || gSnapAltIdx !== null || gSnapRouteOpen;
  const hadMkSnap = !!gSnapMk;
  if (hadMkSnap || gSnapTrk || hadRouteSnap) {
    gSnapMk = null; gSnapTrk = null; gSnapRtIdx = null; gSnapAltIdx = null; gSnapRouteOpen = false;
    gSnapCool = Date.now() + 450;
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
function gCrossLatLng() {
  const sz = map.getSize();
  return map.containerPointToLatLng(L.point(sz.x / 2, sz.y / 2));
}
async function gPickCenter() {
  if (!routeViaMode) {
    if (gSnapRtIdx !== null && rPts[gSnapRtIdx]) {
      routePtDelAsk(gSnapRtIdx);
      return;
    }
    if (gSnapAltIdx !== null) {
      routePickAlt(gSnapAltIdx);
      return;
    }
    if (gSnapRouteOpen && rSegs.length > 0) {
      gSnapRouteOpen = false;
      routeDraw(); routeInfo();
      return;
    }
  }
  const p = gCrossLatLng();
  if (gObjPick) {
    gObjPick = false;
    calAlignTo(p);
    gUpdateCross(); gTickHud();
    return;
  }
  if (pickCb) { const f = pickCb; pickCb = null; info.innerHTML = ''; f(p); gUpdateCross(); gTickHud(); return; }
  if (mode === 'measure') { measureAdd(p); gUpdateCross(); gTickHud(); }
  else if (mode === 'bearing') { await bearingTo(p); gUpdateCross(); gTickHud(); }
  else if (mode === 'elev') { await elevAt(p); gUpdateCross(); gTickHud(); }
  else if (mode === 'radius') { radiusClick(p); gUpdateCross(); gTickHud(); }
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
function gKey(k, fast = false) {
  unlockTick();
  if (gOledOn) { gOledToggle(false); gBeep(false); return; }
  const menuOpen = $('gMenu').classList.contains('on');
  const shItems = gSheetItems();
  const sbOpen = $('sb').classList.contains('g-open') || $('sb').style.display === 'flex' || $('sb').style.display === 'block';
  const shOpen = $('sheet').style.display === 'block' || (!sbOpen && shItems.length > 0);
  if (typeof gTerrain3dIsActive === 'function' && gTerrain3dIsActive() && typeof gTerrain3dHandleKey === 'function') {
    if (gTerrain3dHandleKey(k)) return;
  }
  if (k === 'sos') { gHaptic('sos'); calTick(true); gMenuClose(); if (typeof gHorizOn !== 'undefined' && gHorizOn) gCloseHorizon(); if (typeof gOffFrameOn !== 'undefined' && gOffFrameOn) offCloseFrame(false); if (typeof gOffHubOn !== 'undefined' && gOffHubOn) offHubClose(); gObjPick = false; if (calOn) calToggle(false); sosOpen(); return; }
  if (k === 'menu') { gBeep(true); if (typeof gHorizOn !== 'undefined' && gHorizOn) gCloseHorizon(); if (typeof gOffFrameOn !== 'undefined' && gOffFrameOn) offCloseFrame(false); if (typeof gOffHubOn !== 'undefined' && gOffHubOn) offHubClose(); gMenuToggle(); return; }
  if (typeof gOffFrameOn !== 'undefined' && gOffFrameOn && !menuOpen && !shOpen && !sbOpen) {
    if (typeof offFrameKey === 'function') offFrameKey(k, fast);
    return;
  }
  if (typeof gOffHubOn !== 'undefined' && gOffHubOn && !menuOpen && !shOpen && !sbOpen) {
    if (k === 'back') {
      gBeep(false);
      if (gOffQuery) { gOffQuery = ''; gOffHubIdx = 0; offHubRender(); }
      else if (gOffCountry) { gOffCountry = null; gOffHubIdx = 2; offHubRender(); }
      else if (gOffCont) { gOffCont = null; gOffHubIdx = 2; offHubRender(); }
      else offHubClose();
      return;
    }
    if (k === 'up' || k === 'left') { gBeep(false); if (typeof offHubHighlight === 'function') offHubHighlight(-1); return; }
    if (k === 'down' || k === 'right') { gBeep(false); if (typeof offHubHighlight === 'function') offHubHighlight(1); return; }
    if (k === 'ok') { gBeep(true); if (typeof offHubActivate === 'function') offHubActivate(); return; }
    if (k === 'zin' || k === 'zout') {
      const b = $('ohBody');
      if (b) b.scrollTop += (k === 'zout' ? 160 : -160);
      return;
    }
    return;
  }
  if (typeof gHorizOn !== 'undefined' && gHorizOn && !menuOpen && !shOpen && !sbOpen) {
    if (typeof gHorizGloveKey === 'function') {
      gHorizGloveKey(k, fast);
    }
    return;
  }
  if (k === 'zin') {
    if (map.isTerrainTransitioning && map.isTerrainTransitioning()) return;
    gBeep(false); gAutoZoomUntil = 0; gAutoZoomPauseUntil = Date.now() + 18000;
    if (!locLock && map.clearFollowPadding) map.clearFollowPadding();
    map.zoomIn(1, { duration: 250 });
    return;
  }
  if (k === 'zout') {
    if (map.isTerrainTransitioning && map.isTerrainTransitioning()) return;
    gBeep(false); gAutoZoomUntil = 0; gAutoZoomPauseUntil = Date.now() + 18000;
    if (!locLock && map.clearFollowPadding) map.clearFollowPadding();
    map.zoomOut(1, { duration: 250 });
    return;
  }
  if (k === 'back') {
    gBeep(false);
    if (menuOpen) {
      if (HikeMath.resolveMenuBackAction(gStack) === 'pop' && !(gStack.length === 1 && gStack[0].root)) {
        const p = gStack.pop(); gIdx = p.prevIdx || 0; gMenuRender();
      } else {
        gMenuClose();
      }
      return;
    }
    if (gObjPick) { gObjPick = false; $('calHint').textContent = CAL_HINT; gUpdateCross(); gTickHud(); return; }
    if (calOn) { calToggle(false); gUpdateCross(); return; }
    if ($('sb').classList.contains('g-open') || $('sb').style.display === 'block' || $('sb').style.display === 'flex') {
      if (!gTouchMode) {
        const res = gSrItems();
        const nxt = HikeMath.stepGloveSearchNav(
          { zone: gSearchZone, prevZone: gSearchPrevZone, catIdx: gCatIdx, kr: gKr, kc: gKc, srIdx: gSheetIdx },
          'back',
          { catCount: gQuickCatBtns().length, catCols: 3, kbdRows: gKbdRows.length, kbdCols: gKbdCols, srCount: res.length }
        );
        if (nxt.action === 'move') {
          gSearchZone = nxt.zone; gSearchPrevZone = nxt.prevZone; gCatIdx = nxt.catIdx; gKr = nxt.kr; gKc = nxt.kc; gSheetIdx = nxt.srIdx;
          gSearchRenderFocus(); return;
        }
      }
      gCloseSearch(); return;
    }
    if ($('sheet').style.display === 'block') {
      if (gMkKbdOn) { gMkKbdToggle(false); return; }
      if (gRenKbdOn) { gRenKbdToggle(false); return; }
      if ($('mkC')) { gMarkMode = false; gMarkDraftPaused = false; mkDraft = null; }
      gRadOn = false; gRadCenter = null;
      sheet();
      if (gReturnMenu) {
        gStack = gReturnMenu.stack; gIdx = gReturnMenu.idx; gReturnMenu = null;
        $('gMenu').classList.add('on'); gMenuRender(); gUpdateCross();
      }
      return;
    }
    if (info.textContent.trim() && (!mode || $('ip').classList.contains('route-dock'))) {
      if (info.querySelector('.radPanel') && typeof closeRadiusPanel === 'function') {
        closeRadiusPanel({ trigger: 'escape' });
        return;
      }
      token++;
      info.innerHTML = ''; prof.style.display = 'none'; $('ip').classList.remove('route-dock', 'rad-panel');
      if (!mode) gNavRulerMode = false;
      gSheetHighlight(0); gUpdateCross(); gTickHud(); return;
    }
    if (pickCb || gMarkMode) { pickCb = null; gMarkMode = false; gMarkDraftPaused = false; gNavRulerMode = false; gUpdateCross(); gTickHud(); return; }
    if (mode === 'route' && routeViaMode && rSegs.length > 0) {
      routeViaMode = false;
      routeInfo(); gUpdateCross(); gTickHud(); return;
    }
    if (mode) { mode = null; gSnapRtIdx = null; gNavRulerMode = false; resetTools(); info.innerHTML = ''; $('ip').classList.remove('route-dock'); gUpdateCross(); gTickHud(); return; }
    if (gNavRulerMode) {
      gNavRulerMode = false;
      gUpdateCross(); gTickHud(); return;
    }
    if (navT) {
      navAskStop();
      return;
    }
    if (typeof gRadProt !== 'undefined' && gRadProt) {
      clearRadius();
      return;
    }
    if (trk.getLayers().length) {
      if (Date.now() < gTrkClearUntil) {
        gTrkClearUntil = 0; trkHideMap();
        if (me) { locLock = true; centerOnMe(map.getZoom(), true); }
        gUpdateCross(); gTickHud();
      } else { gTrkClearUntil = Date.now() + 3500; gTickHud(); }
      return;
    }
    if (!locLock || tools.getLayers().length) {
      if (tools.getLayers().length) resetTools();
      if (me) { locLock = true; centerOnMe(map.getZoom(), true); }
      gUpdateCross(); gTickHud(); return;
    }
    return;
  }
  if (menuOpen) {
    const n = gCurMenu().items.length;
    if (k === 'up') { gIdx = (gIdx - 1 + n) % n; gBeep(false); gMenuRender(); }
    else if (k === 'down') { gIdx = (gIdx + 1) % n; gBeep(false); gMenuRender(); }
    else if (k === 'ok' || k === 'right') { gBeep(true); gMenuActivate(); }
    else if (k === 'left') { gKey('back'); }
    return;
  }
  if (sbOpen) {
    const res = gSrItems(), cats = gQuickCatBtns();
    if (k === 'ok') {
      if (gSearchZone === 'cats') {
        const btn = cats[gCatIdx];
        if (btn) { gBeep(true); gQuickSearch(btn.dataset.term); }
      } else if (gSearchZone === 'kbd') {
        gBeep(true); gKbdPress();
      } else {
        const it = res[gSheetIdx];
        if (it) { gBeep(true); locLock = false; it.click(); $('sb').classList.remove('g-open'); gUpdateCross(); gTickHud(); }
        else { gSearchZone = gSearchPrevZone; gSearchRenderFocus(); }
      }
      return;
    }
    if (k === 'left' || k === 'right' || k === 'up' || k === 'down') {
      const nxt = HikeMath.stepGloveSearchNav(
        { zone: gSearchZone, prevZone: gSearchPrevZone, catIdx: gCatIdx, kr: gKr, kc: gKc, srIdx: gSheetIdx },
        k,
        { catCount: cats.length, catCols: 3, kbdRows: gKbdRows.length, kbdCols: gKbdCols, srCount: res.length }
      );
      gSearchZone = nxt.zone; gSearchPrevZone = nxt.prevZone; gCatIdx = nxt.catIdx; gKr = nxt.kr; gKc = nxt.kc; gSheetIdx = nxt.srIdx;
      gBeep(false);
      gSearchRenderFocus();
    }
    return;
  }
  if (shOpen) {
    if ($('sheet').style.display === 'block' && gWxOn) {
      wxHandleKey(k, fast);
      return;
    }
    if ($('sheet').style.display === 'block' && gRadOn && $('gNumKbd')) {
      if (k === 'left') { if (gRadR < 4) gRadC = (gRadC + 2) % 3; gBeep(false); gRadRender(); }
      else if (k === 'right') { if (gRadR < 4) gRadC = (gRadC + 1) % 3; gBeep(false); gRadRender(); }
      else if (k === 'up') { gRadR = (gRadR + 4) % 5; gBeep(false); gRadRender(); }
      else if (k === 'down') { gRadR = (gRadR + 1) % 5; gBeep(false); gRadRender(); }
      else if (k === 'ok') { gBeep(true); gRadPress(); }
      return;
    }
    if ($('sheet').style.display === 'block' && $('gRenKbd') && gRenKbdOn) {
      if (k === 'left') { gRenKc = (gRenKc + gKbdCols - 1) % gKbdCols; gBeep(false); gRenKbdRender(); }
      else if (k === 'right') { gRenKc = (gRenKc + 1) % gKbdCols; gBeep(false); gRenKbdRender(); }
      else if (k === 'up') { gRenKr = (gRenKr + gKbdRows.length - 1) % gKbdRows.length; gBeep(false); gRenKbdRender(); }
      else if (k === 'down') { gRenKr = (gRenKr + 1) % gKbdRows.length; gBeep(false); gRenKbdRender(); }
      else if (k === 'ok') { gBeep(true); gRenKbdPress(); }
      return;
    }
    if ($('sheet').style.display === 'block' && $('mkC')) {
      if (gMkKbdOn) {
        if (k === 'left') { gMkKc = (gMkKc + gKbdCols - 1) % gKbdCols; gBeep(false); gMkKbdRender(); }
        else if (k === 'right') { gMkKc = (gMkKc + 1) % gKbdCols; gBeep(false); gMkKbdRender(); }
        else if (k === 'up') { gMkKr = (gMkKr + gKbdRows.length - 1) % gKbdRows.length; gBeep(false); gMkKbdRender(); }
        else if (k === 'down') { gMkKr = (gMkKr + 1) % gKbdRows.length; gBeep(false); gMkKbdRender(); }
        else if (k === 'ok') { gBeep(true); gMkKbdPress(); }
        return;
      }
      const icons = [...$('sheet').querySelectorAll('.icb')];
      if (k === 'left' || k === 'right') {
        let cur = icons.findIndex(b => b.classList.contains('sel'));
        if (cur < 0) cur = 0;
        const nxt = (cur + (k === 'right' ? 1 : -1) + icons.length) % icons.length;
        gBeep(false); mkPick(icons[nxt].dataset.k);
        const strip = icons[nxt].parentElement;
        if (strip) strip.scrollLeft = Math.max(0, icons[nxt].offsetLeft - (strip.clientWidth - icons[nxt].offsetWidth) / 2);
        return;
      }
      if (k === 'up' || k === 'down') { gBeep(false); gSheetHighlight(k === 'down' ? 1 : -1); return; }
      if (k === 'ok') {
        const btnsMk = gSheetItems();
        gBeep(true);
        if (btnsMk[gSheetIdx]) btnsMk[gSheetIdx].click();
        else markSave();
        return;
      }
      return;
    }
    if (k === 'up' || k === 'left') { gBeep(false); gSheetHighlight(-1); }
    else if (k === 'down' || k === 'right') { gBeep(false); gSheetHighlight(1); }
    else if (k === 'ok') {
      if (shItems[gSheetIdx]) { gBeep(true); shItems[gSheetIdx].click(); }
    }
    return;
  }
  if (calOn && !gObjPick) {
    if (k === 'left' || k === 'right') {
      const nv = norm180(Math.round(hdgOff) + (k === 'right' ? 1 : -1));
      dragHoldUntil = Date.now() + 1200;
      if (!calSunSt) calTarget = null;
      gBeep(nv % 5 === 0);
      setHdgOff(nv, false, false);
      return;
    }
    if ((k === 'up' || k === 'down') && calSunSt && gSkyList.length > 1) {
      gBeep(false); calSky(gSkyIdx + (k === 'down' ? 1 : -1)); return;
    }
    if (k === 'ok') {
      gBeep(true);
      if (calSunSt && !calSkyAligned) { calAlignSky(); return; }
      calToggle(false); gUpdateCross(); return;
    }
    return;
  }
  if (k === 'up') { gBeep(false); gPanDir(0, -1, fast); }
  else if (k === 'down') { gBeep(false); gPanDir(0, 1, fast); }
  else if (k === 'left') { gBeep(false); gPanDir(-1, 0, fast); }
  else if (k === 'right') { gBeep(false); gPanDir(1, 0, fast); }
  else if (k === 'ok') {
    if (mode === 'route' && routeViaMode) { gBeep(true); gPickCenter(); }
    else if (gSnapRtIdx !== null && rPts[gSnapRtIdx]) { gBeep(true); routePtDelAsk(gSnapRtIdx); }
    else if (gSnapAltIdx !== null) { gBeep(true); routePickAlt(gSnapAltIdx); }
    else if (gSnapRouteOpen && rSegs.length > 0) { gBeep(true); gSnapRouteOpen = false; routeDraw(); routeInfo(); }
    else if (gAimActive()) { gBeep(true); gPickCenter(); }
    else if (gSnapMk) { gBeep(true); markInfo(gSnapMk.id); }
    else if (gSnapTrk) { gBeep(true); trkCard(gSnapTrk); }
    else {
      if (!oriOn && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) compassListen();
      gBeep(true);
      gOpenCrossMenu();
    }
  }
}

/* Bulletproof Mobile (iOS/Android) + PC Deck Controls */
(() => {
  let repT = 0, repI = 0, lastTouch = 0;
  const stopRep = () => { clearTimeout(repT); clearInterval(repI); repT = 0; repI = 0; };
  document.querySelectorAll('#gDeck [data-k]').forEach(btn => {
    const k = btn.dataset.k, canRep = btn.dataset.rep === '1';
    if (!canRep) {
      if (k === 'ok') {
        let okT = 0, okLong = false, okBlockClickUntil = 0;
        const clearOk = () => {
          clearTimeout(okT); okT = 0;
          btn.classList.remove('hold');
          if (okLong) okBlockClickUntil = Math.max(okBlockClickUntil, Date.now() + 650);
        };
        const startOk = () => {
          clearTimeout(okT); okT = 0;
          okLong = false;
          btn.classList.add('hold');
          okT = setTimeout(() => {
            okLong = true; okT = 0;
            okBlockClickUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            btn.classList.add('flash');
            setTimeout(() => btn.classList.remove('flash'), 240);
            gHaptic('ok'); calTick(true);
            gMenuClose(); sheet(); closeSearch();
            if (calOn) calToggle(false);
            if (mode) resetTools();
            gObjPick = false; pickCb = null; mode = null;
            info.innerHTML = ''; prof.style.display = 'none'; $('ip').classList.remove('route-dock');
            locGo(); gUpdateCross(); gTickHud();
          }, 550);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startOk();
        });
        btn.addEventListener('pointerup', clearOk);
        btn.addEventListener('pointercancel', clearOk);
        btn.addEventListener('pointerleave', clearOk);
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (okLong || Date.now() < okBlockClickUntil) {
            e.preventDefault();
            okLong = false;
            return;
          }
          if (mapRot && !oriOn) compassListen();
          gKey(k);
        });
        return;
      }
      if (k === 'menu') {
        let mT = 0, mLong = false, mBlockClickUntil = 0;
        const clearM = () => {
          clearTimeout(mT); mT = 0;
          btn.classList.remove('hold');
          if (mLong) {
            mBlockClickUntil = Math.max(mBlockClickUntil, Date.now() + 650);
            if (mapRot && !oriOn) compassListen();
          }
        };
        const startM = () => {
          clearTimeout(mT); mT = 0; mLong = false;
          btn.classList.add('hold');
          mT = setTimeout(() => {
            mLong = true; mT = 0;
            mBlockClickUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            btn.classList.add('flash');
            setTimeout(() => btn.classList.remove('flash'), 240);
            gHaptic('ok'); calTick(true);
            setMapRot(!mapRot);
            gRotHintUntil = Date.now() + 2400;
            if ($('gMenu').classList.contains('on')) gMenuRender();
            gTickHud();
          }, 500);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startM();
        });
        btn.addEventListener('pointerup', clearM);
        btn.addEventListener('pointercancel', clearM);
        btn.addEventListener('pointerleave', clearM);
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (mLong || Date.now() < mBlockClickUntil) {
            e.preventDefault();
            mLong = false;
            return;
          }
          if (mapRot && !oriOn) compassListen();
          gKey(k);
        });
        return;
      }
      if (k === 'back') {
        let bT = 0, bLong = false, bBlockClickUntil = 0;
        const clearB = () => {
          clearTimeout(bT); bT = 0;
          btn.classList.remove('hold');
          if (bLong) bBlockClickUntil = Math.max(bBlockClickUntil, Date.now() + 650);
        };
        const startB = () => {
          clearTimeout(bT); bT = 0; bLong = false;
          btn.classList.add('hold');
          bT = setTimeout(() => {
            bLong = true; bT = 0;
            bBlockClickUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            btn.classList.add('flash');
            setTimeout(() => btn.classList.remove('flash'), 240);
            gHaptic('ok'); calTick(true);
            gMenuClose(); sheet(); closeSearch();
            gOledToggle(!gOledOn, true);
          }, 500);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startB();
        });
        btn.addEventListener('pointerup', clearB);
        btn.addEventListener('pointercancel', clearB);
        btn.addEventListener('pointerleave', clearB);
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (bLong || Date.now() < bBlockClickUntil) {
            e.preventDefault();
            bLong = false;
            return;
          }
          gKey(k);
        });
        return;
      }
      if (k === 'sos') {
        let sT = 0, sLong = false, sDown = false, sBlockUntil = 0;
        const cancelS = (showHint = false) => {
          clearTimeout(sT); sT = 0;
          btn.classList.remove('hold');
          if (sDown && !sLong && showHint) {
            gBeep(false);
            gSosHintUntil = Date.now() + 2600;
            gTickHud();
          }
          sDown = false;
          if (sLong) sBlockUntil = Math.max(sBlockUntil, Date.now() + 650);
        };
        const startS = () => {
          clearTimeout(sT); sT = 0; sLong = false; sDown = true;
          btn.classList.add('hold');
          gSosHintUntil = Date.now() + 1800;
          gTickHud();
          sT = setTimeout(() => {
            sLong = true; sDown = false; sT = 0;
            sBlockUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            gSosHintUntil = 0;
            gKey('sos');
            gTickHud();
          }, 1000);
        };
        btn.addEventListener('pointerdown', e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.stopPropagation();
          startS();
        });
        btn.addEventListener('pointerup', () => cancelS(true));
        btn.addEventListener('pointercancel', () => cancelS(false));
        btn.addEventListener('pointerleave', () => cancelS(false));
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          e.preventDefault();
          if (sLong || Date.now() < sBlockUntil) { sLong = false; return; }
          if (Date.now() >= gSosHintUntil) {
            gBeep(false);
            gSosHintUntil = Date.now() + 2600;
            gTickHud();
          }
        });
        return;
      }
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (mapRot && !oriOn) compassListen();
        gKey(k);
      });
      return;
    }
    const startHold = () => {
      stopRep(); gKey(k);
      repT = setTimeout(() => { repI = setInterval(() => gKey(k, true), 115); }, 300);
    };
    btn.addEventListener('touchstart', e => {
      lastTouch = Date.now();
      e.preventDefault();
      startHold();
    }, { passive: false });
    btn.addEventListener('touchend', stopRep, { passive: true });
    btn.addEventListener('touchcancel', stopRep, { passive: true });
    btn.addEventListener('mousedown', e => {
      if (Date.now() - lastTouch < 700) return;
      e.preventDefault();
      startHold();
    });
    btn.addEventListener('mouseup', stopRep);
    btn.addEventListener('mouseleave', stopRep);
  });

  // One-handed thumb-slide inside #gMenuList (single-item highlight, single click sound, swipe right to close)
  const menuEl = $('gMenu'), listEl = $('gMenuList');
  if (menuEl && listEl) {
    const itemIdxAt = (x, y) => {
      const hit = document.elementFromPoint(x, y);
      const row = hit && hit.closest ? hit.closest('#gMenuList .gItem') : null;
      return row && row.dataset.idx != null ? Number(row.dataset.idx) : -1;
    };
    let st = null;
    listEl.addEventListener('pointerdown', e => {
      if (!gTouchMode || !menuEl.classList.contains('on')) return;
      const scrollable = listEl.scrollHeight > listEl.clientHeight + 4;
      const idx = itemIdxAt(e.clientX, e.clientY);
      st = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false, scrollable, idx };
      listEl.classList.add('is-sliding');
      if (idx >= 0) gMenuSetSlideIdx(idx, true);
    });
    window.addEventListener('pointermove', e => {
      if (!st || e.pointerId !== st.id) return;
      st.dx = e.clientX - st.x0;
      st.dy = e.clientY - st.y0;
      if (Math.hypot(st.dx, st.dy) > 7) st.moved = true;
      if (!st.scrollable) {
        const idx = itemIdxAt(e.clientX, e.clientY);
        if (idx !== st.idx) {
          st.idx = idx;
          gMenuSetSlideIdx(idx, false);
        }
      } else if (st.moved) {
        gMenuSetSlideIdx(-1, true);
      }
    });
    const finishMenuSlide = e => {
      if (!st || e.pointerId !== st.id) return;
      const cur = st; st = null;
      listEl.classList.remove('is-sliding');
      listEl.querySelectorAll('.gItem.slide-hot').forEach(el => el.classList.remove('slide-hot'));
      gSlideHoverIdx = -1;
      if (e.type === 'pointercancel') return;
      const res = HikeMath.resolveMenuSlideRelease({
        dx: cur.dx, dy: cur.dy, hoveredIdx: cur.idx, scrollable: cur.scrollable, moved: cur.moved
      });
      if (res.action === 'close') {
        gMenuSlideBlockUntil = Date.now() + 450;
        gKey('back');
      } else if (res.action === 'select' && cur.moved) {
        gMenuSlideBlockUntil = Date.now() + 450;
        gIdx = res.idx; gBeep(true); gMenuActivate();
      }
    };
    window.addEventListener('pointerup', finishMenuSlide);
    window.addEventListener('pointercancel', finishMenuSlide);
  }
})();

addEventListener('keydown', e => {
  if (e.key === 'Escape' && typeof isRadiusPanelOpen === 'function' && isRadiusPanelOpen()) {
    e.preventDefault();
    if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
    closeRadiusPanel({ trigger: 'escape' });
    return;
  }
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
  const mapKey = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Escape: 'back', '+': 'zin', '=': 'zin', '-': 'zout', m: 'menu', M: 'menu' };
  if (mapKey[e.key]) { e.preventDefault(); gKey(mapKey[e.key]); }
});
map.on('move', () => { if (!locLock || gAimActive()) gTickHud(); });
function gTickHud() {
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
  if (st) st.classList.toggle('has-oled', !!(gTouchMode && rec && !navT));
  const transientToast = Date.now() < gSosHintUntil || Date.now() < gRotHintUntil;
  if (!transientToast && gOverlayBlocksStatus()) {
    st.style.display = 'none';
    gUpdateCross();
    return;
  }
  st.style.display = 'flex';
  if (Date.now() < gSosHintUntil) {
    st.classList.add('rec'); tag.textContent = 'SOS ZAŠTITA';
    txt.textContent = 'Drži SOS 1 sekundu za aktivaciju';
  } else if (Date.now() < gRotHintUntil) {
    st.classList.remove('rec'); tag.textContent = 'KOMPAS';
    txt.textContent = mapRot ? 'Po smjeru · karta se rotira' : 'Po sjeveru · sjever fiksno gore';
  } else if (Date.now() < gNavExitUntil && navT) {
    st.classList.add('rec'); tag.textContent = 'IZLAZ?';
    txt.textContent = 'Pritisni NAZAD opet za prekid';
  } else if (Date.now() < gTrkClearUntil && trk.getLayers().length) {
    st.classList.add('rec'); tag.textContent = 'UKLONI?';
    txt.textContent = 'Pritisni NAZAD opet za uklanjanje rute';
  } else if (gSnapRtIdx !== null && rPts[gSnapRtIdx]) {
    const lbl = String.fromCharCode(65 + (gSnapRtIdx % 26));
    st.classList.add('rec'); tag.textContent = 'TAČKA ' + lbl;
    txt.textContent = gTouchMode ? 'Dodirni ovdje · obriši tačku' : fmtLL(rPts[gSnapRtIdx]) + ' · OK obriši tačku';
  } else if (gSnapAltIdx !== null && rSegs.length === 1 && rSegs[0].alts && rSegs[0].alts[gSnapAltIdx]) {
    const al = rSegs[0].alts[gSnapAltIdx];
    const pf = rSegs[0].prof || rtProfVal;
    st.classList.remove('rec'); tag.textContent = (pf === 'car' ? 'PUT ' : 'STAZA ') + (gSnapAltIdx + 1);
    txt.textContent = fmtD(al.d) + (al.up ? ' · +' + Math.round(al.up) + 'm' : '') + ' · OK izaberi';
  } else if (gSnapRouteOpen && rSegs.length > 0) {
    const totD = rSegs.reduce((a, s) => a + s.d, 0);
    st.classList.remove('rec'); tag.textContent = 'RUTA';
    txt.textContent = fmtD(totD) + ' · OK opcije (Prati / GPX)';
  } else if (gNavRulerMode && !gAimActive()) {
    st.classList.remove('rec'); tag.textContent = 'LENIJAR';
    txt.textContent = 'Pomjeri krstić · Dodirni lenijar za alate';
  } else if (gAimActive()) {
    const c = gCrossLatLng();
    const nextLbl = String.fromCharCode(65 + (rPts.length % 26));
    const nextRt = routeViaMode ? 'MEĐUTAČKA' : 'RUTA → ' + nextLbl;
    const tName = gObjPick ? 'OBJEKAT' : pickCb ? (gMarkMode ? 'MARKER' : 'TAČKA') : ({ measure: 'MJERI', bearing: (!me && bStart ? 'AZIMUT → B' : 'AZIMUT'), elev: 'VISINA', radius: rCenter ? 'RADIUS → RUB' : 'RADIUS → CENTAR', route: nextRt }[mode] || 'KRSTIĆ');
    st.classList.remove('rec'); tag.textContent = tName;
    if (mode === 'route' && routeViaMode) {
      txt.textContent = gTouchMode
        ? 'Dodirni kartu ili ＋ (prije cilja)'
        : 'Pomjeri krstić + OK (prije cilja) · NAZAD';
    } else if (mode === 'route' && rSegs.length > 0) {
      const hasAlts = rSegs.length === 1 && rSegs[0].alts && rSegs[0].alts.length > 1;
      txt.textContent = gTouchMode
        ? (hasAlts ? 'Dodirni kartu ili ＋ za ' + nextLbl + ' · staza Opcije' : 'Dodirni kartu ili ＋ za ' + nextLbl + ' · staza Opcije')
        : (hasAlts ? 'Krstić na stazu · OK tačka ' + nextLbl : 'OK tačka ' + nextLbl + ' · Krstić na rutu');
    } else if (mode === 'bearing' && !me && bStart) {
      txt.textContent = gTouchMode ? 'Pomjeri krstić + ✓ ili dodirni tačku B' : 'Pomjeri krstić na tačku B + OK';
    } else {
      const addHint = (mode === 'measure' || mode === 'route' || mode === 'radius' || gMarkMode) ? ' · Dodirni kartu ili ＋' : ' · Dodirni kartu ili ✓';
      txt.textContent = (me ? fmtD(dist(me, c)) + ' · ' + brg(bearing(me, c)) : c.lat.toFixed(4) + ', ' + c.lng.toFixed(4)) + (gTouchMode ? addHint : ' · OK / NAZAD');
    }
  } else if (!locLock && !gAimActive() && gSnapMk) {
    st.classList.remove('rec'); tag.textContent = 'MARKER';
    txt.textContent = gSnapMk.name + (gTouchMode ? ' · Dodirni ovdje' : ' · OK otvori / obriši');
  } else if (!locLock && !gAimActive() && gSnapTrk) {
    st.classList.remove('rec'); tag.textContent = 'STAZA';
    txt.textContent = gSnapTrk.name + (gTouchMode ? ' · Dodirni ovdje' : ' · OK prati / obriši');
  } else if (!locLock && !gTouchMode) {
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
      txt.textContent = navMainTxt + (navSubNm ? ' · ' + navSubNm : '') + (gTouchMode ? '' : ' · NAZAD izlaz');
    }
  } else if (typeof gRadProt !== 'undefined' && gRadProt && !info.querySelector('.radPanel')) {
    st.style.display = 'flex'; st.classList.remove('rec'); tag.textContent = 'RADIJUS';
    txt.textContent = fmtD(gRadProt.radiusM) + ' · Dodirni za podešavanje';
  } else if (!oriOn && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) {
    st.style.display = 'flex'; st.classList.remove('rec'); tag.textContent = 'KOMPAS';
    txt.textContent = gTouchMode ? 'Dodirni ovdje za uključivanje kompasa' : 'Pritisni OK za uključivanje kompasa';
  } else {
    st.style.display = 'none';
  }
  gUpdateCross();
}
function gStatusTap() {
  if (!oriOn && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission && $('gStatTag') && $('gStatTag').textContent === 'KOMPAS') {
    gBeep(true); compassListen(); gTickHud(); return;
  }
  if (typeof gRadProt !== 'undefined' && gRadProt && $('gStatTag') && $('gStatTag').textContent === 'RADIJUS') {
    gBeep(true); renderRadiusInfoCard(); gUpdateCross(); gTickHud(); return;
  }
  if (gSnapRtIdx !== null && rPts[gSnapRtIdx]) {
    gBeep(true); routePtDelAsk(gSnapRtIdx); return;
  }
  if (!gAimActive() && gSnapMk) {
    gBeep(true); markInfo(gSnapMk.id); return;
  }
  if (!gAimActive() && gSnapTrk) {
    gBeep(true); trkCard(gSnapTrk); return;
  }
  const dockOpen = $('ip').style.display === 'block' && $('ip').classList.contains('route-dock');
  if (mode === 'route' && rSegs.length > 0 && !dockOpen) {
    gBeep(true); routeInfo(); return;
  }
  gMenuToggle(true);
}

