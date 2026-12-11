// ViaPeak — Handheld/Touch UI, Main Menu, 5-Day Weather Ensemble & PWA/Native Platform Bridge
import {
  uiState,
  gLayers,
  gRadRows,
  WX_MODELS_UI,
  WX_DAYS_SHORT,
  gWxPlaceCache,
  gKbdRows,
  gKbdCols,
  gDispNames,
  initUiPersistedState,
  gHaptic,
  gBeep,
  gAimActive,
  gCrossLatLng,
  gViewAtCross,
  gOverlayBlocksStatus,
  gClearMenuPin,
  gSrItems,
  gQuickCatBtns,
  gSheetItems,
  gSheetHighlight
} from './ui/state.js';
import { HikePlatform, initPlatform, gOpenInstallApp } from './ui/platform.js';
import { gSelectLayerById, initUiLayers } from './ui/layers.js';
import { gSyncTouchBar, gUpdateCross, initSheetObservers } from './ui/hud-bar.js';
import { gCheckSnap } from './ui/snap.js';
import { wxShiftDate, wxParseTime, wxHeroIconSvg, wxBuildSeries } from './ui/weather-icons.js';
import {
  wxDrawNightAndWindBands,
  wxDrawTempAndCloudLayers,
  wxDrawPrecipAndPressure,
  wxDrawDayColumnsAndNow
} from './ui/weather-chart-layers.js';

initUiPersistedState();

const UI_WINDOW_STATE_KEYS = [
  'gTouchMode', 'gStack', 'gIdx', 'gLayIdx', 'gSheetIdx', 'gObjPick',
  'gNavExitUntil', 'gTrkClearUntil',
  'gSnapMk', 'gSnapTrk', 'gSnapRtIdx', 'gSnapAltIdx', 'gSnapRouteOpen', 'gSnapCool',
  'gReturnMenu', 'gSearchZone', 'gSearchPrevZone', 'gActiveQuickCat',
  'gMkKbdOn', 'gMkKr', 'gMkKc', 'gRadStr',
  'gWxOn', 'gWxUnbindWin', 'gWxSearchTimer',
  'gThemeId', 'gMarkMode', 'gMarkDraftPaused', 'gNavRulerMode'
];
for (const key of UI_WINDOW_STATE_KEYS) {
  Object.defineProperty(window, key, {
    get: () => uiState[key],
    set: (v) => { uiState[key] = v; },
    configurable: true
  });
}
window.gLayers = gLayers;

/* === HANDHELD BUTTON-DECK + FULLSCREEN TOUCH MODE CONTROLLER === */
if (!uiState.gTouchMode) {
  ['dragging','touchZoom','doubleClickZoom','scrollWheelZoom','boxZoom','tapHold'].forEach(h => map[h] && map[h].disable());
  $('q').setAttribute('readonly', 'readonly'); $('q').setAttribute('inputmode', 'none');
}
function gSetTouchMode(on, silent = false) {
  uiState.gTouchMode = !!on;
  try { localStorage.setItem('hike_touch', uiState.gTouchMode ? '1' : '0'); } catch (e) {}
  document.body.classList.toggle('g-touch', uiState.gTouchMode);
  document.body.classList.toggle('g-glove', !uiState.gTouchMode);
  const deck = $('gDeck');
  if (deck) deck.hidden = uiState.gTouchMode;
  if (!uiState.gTouchMode && uiState.gStack.length && uiState.gStack[uiState.gStack.length - 1].id === 'layers') {
    uiState.gStack.pop();
    if (!uiState.gStack.length) gMenuClose();
  }
  ['dragging','touchZoom','doubleClickZoom','scrollWheelZoom','boxZoom'].forEach(h => {
    if (!map[h]) return;
    if (uiState.gTouchMode) map[h].enable(); else map[h].disable();
  });
  if (uiState.gTouchMode) { $('q').removeAttribute('readonly'); $('q').removeAttribute('inputmode'); }
  else { $('q').setAttribute('readonly', 'readonly'); $('q').setAttribute('inputmode', 'none'); }
  if (uiState.gSnapAltIdx !== null || uiState.gSnapRouteOpen) {
    uiState.gSnapAltIdx = null; uiState.gSnapRouteOpen = false;
    if (rSegs.length) routeDraw();
  }
  if (!silent) gBeep(true);
  if ($('gMenu').classList.contains('on')) gMenuRender();
  if ($('ip').style.display === 'block' && $('ip').classList.contains('route-dock') && rSegs.length) routeInfo();
  gUpdateCross(); gTickHud();
  setTimeout(gRefit, 80);
}
map.on('dragstart', () => {
  if (!uiState.gTouchMode) return;
  locLock = false;
  if (typeof follow !== 'undefined') follow = false;
  if (typeof mapRot !== 'undefined' && mapRot) {
    if (typeof window.gReleaseCompassBearingLock === 'function') window.gReleaseCompassBearingLock();
    else { mapRot = false; mapRotDeg = 0; mapAng = 0; lastCrDeg = 0; }
  }
  const hadRt = uiState.gSnapRtIdx !== null || uiState.gSnapAltIdx !== null || uiState.gSnapRouteOpen;
  const hadMk = !!uiState.gSnapMk;
  if (hadRt || hadMk || uiState.gSnapTrk) {
    uiState.gSnapMk = null; uiState.gSnapTrk = null; uiState.gSnapRtIdx = null; uiState.gSnapAltIdx = null; uiState.gSnapRouteOpen = false;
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
  if (!uiState.gTouchMode) return;
  if ($('sheet').style.display === 'block' || $('gMenu').classList.contains('on')) return;
  if ($('ip').style.display === 'block' && $('ip').classList.contains('route-dock')) return;
  const canSnapRoute = mode === 'route' && rPts.length > 0;
  const canSnapMapObj = !locLock && !gAimActive() && (MK.length > 0 || (curTrack && trk.getLayers().length > 0));
  if (!canSnapRoute && !canSnapMapObj) return;
  gCheckSnap(); gUpdateCross(); gTickHud();
});

function gOpenRadius(centerPt = null) {
  if (calOn) calToggle(false);
  mode = null; pickCb = null; uiState.gObjPick = false;
  uiState.gRadOn = false; uiState.gRadCenter = null; uiState.gReturnMenu = null;
  sheet();
  const r = HikeMath.resolveInitialRadiusMeters(uiState.gRadStr, (typeof gRadProt !== 'undefined' && gRadProt) ? gRadProt.radiusM : null);
  uiState.gRadStr = String(r);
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
function gRadTap(r, c) { uiState.gRadR = r; uiState.gRadC = c; gBeep(true); gRadPress(); }
function gRadRender() {
  const v = $('gNumVal'), el = $('gNumKbd'); if (!v || !el) return;
  const num = parseInt(uiState.gRadStr, 10) || 0;
  v.textContent = (uiState.gRadStr || '0') + ' m' + (num >= 1000 ? ' (' + (num / 1000).toFixed(2) + ' km)' : '');
  let out = '';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      const ch = gRadRows[r][c], isAct = ch === 'CLR' || ch === '⌫';
      const sel = r === uiState.gRadR && c === uiState.gRadC;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gRadTap(' + r + ',' + c + ')">' + ch + '</i>';
    }
  }
  out += '<i class="go ' + (uiState.gRadR === 4 ? 'kSel' : '') + '" onclick="gRadTap(4,0)">NACRTAJ KRUG</i>';
  el.innerHTML = out;
}
function gRadPress() {
  if (uiState.gRadR === 4) {
    const r = parseInt(uiState.gRadStr, 10);
    if (!r || r < 1) { gBeep(false); return; }
    const hadCustomCenter = !!uiState.gRadCenter;
    const c = uiState.gRadCenter || me || gCrossLatLng();
    uiState.gRadCenter = null; uiState.gRadOn = false; uiState.gReturnMenu = null; sheet();
    drawRadius(c, r, null, { followMe: !hadCustomCenter && !!me });
    gUpdateCross(); gTickHud();
    return;
  }
  const ch = gRadRows[uiState.gRadR][uiState.gRadC];
  if (ch === 'CLR') uiState.gRadStr = '';
  else if (ch === '⌫') uiState.gRadStr = uiState.gRadStr.slice(0, -1);
  else if (uiState.gRadStr.length < 6) uiState.gRadStr = (uiState.gRadStr === '0' ? '' : uiState.gRadStr) + ch;
  gRadRender();
}

/* ---------- 5-Dnevna Vremenska Prognoza (Prosjek / ICON / ECMWF / ALADIN) ---------- */

function wxRenderChart() {
  const bg = $('wxChartBg'), svg = $('wxSvg'), horiz = $('wxHorizon'), notice = $('wxNotice');
  if (!bg || !svg) return;
  bg.innerHTML = '';
  if (!uiState.gWxRaw || !uiState.gWxData.length) return;
  const startDatum = uiState.gWxData[0].datum;
  const ns = 'http://www.w3.org/2000/svg';
  const DAY_W = 320, DAYS = 5;
  const metrics = {
    Y_HDR: 22, Y_TOP: 66, Y_BASE: 122, Y_WIND_BOT: 152,
    Y_CLD_TOP: 154, BASE_Y: 232, DAY_W, DAYS, TOT_W: DAY_W * DAYS
  };
  svg.setAttribute('viewBox', `0 0 ${metrics.TOT_W} 236`);
  svg.style.width = `${metrics.TOT_W}px`;
  if (horiz) {
    horiz.setAttribute('x1', '0'); horiz.setAttribute('y1', metrics.BASE_Y.toFixed(1));
    horiz.setAttribute('x2', metrics.TOT_W.toFixed(1)); horiz.setAttribute('y2', metrics.BASE_Y.toFixed(1));
  }
  const isDay = (document.body.dataset.theme || uiState.gThemeId || 'day') === 'day';
  const palette = {
    isDay,
    colMain: isDay ? '#0f172a' : '#ecf1ee',
    colSub: isDay ? '#475569' : '#93a19b',
    colLine: isDay ? '#cbd5e1' : '#2d373c',
    colNight: isDay ? '#cbd5e1' : '#06080a',
    colNightOp: isDay ? '0.34' : '0.52',
    colWindBg: isDay ? '#f1f5f9' : '#161b1e',
    colHalo: isDay ? '#ffffff' : '#0e1214',
    colPress: isDay ? '#1d4ed8' : '#93c5fd',
    colTempStroke: isDay ? '#d97706' : '#fbbf24',
    colRainTxt: isDay ? '#1d4ed8' : '#60a5fa',
    colSnowTxt: isDay ? '#0284c7' : '#22d3ee'
  };
  const startAll = wxParseTime(`${startDatum}T00:00`);
  const endAll = wxParseTime(`${wxShiftDate(startDatum, DAYS - 1)}T23:59`);
  const spanAll = Math.max(1, endAll - startAll);
  const samples = [];
  uiState.gWxData.forEach((p, idx) => {
    if (!p.hasData || p.rawTemp === null) return;
    const t = wxParseTime(p.fullIso);
    const x = ((t - startAll) / spanAll) * metrics.TOT_W;
    samples.push({
      idx, t, x, iso: p.fullIso, temp: p.rawTemp, feels: p.feels !== null ? p.feels : p.rawTemp,
      pop: p.pop, oblacnost: p.oblacnost, mm: p.mm, vjetar: p.vjetar, udari: p.udari,
      smjer: p.smjer, pritisak: p.pritisak, code: p.picto
    });
  });
  if (samples.length < 2) {
    if (notice) {
      notice.className = 'wxNotice';
      notice.textContent = uiState.gWxModel === 'chmi_aladin_seamless'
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
  const yTemp = v => (metrics.Y_BASE - 16) - ((v - minT) / spanT) * (metrics.Y_BASE - 16 - (metrics.Y_TOP + 6));
  const yPress = v => (metrics.BASE_Y - 36) - ((v - minP) / spanP) * ((metrics.BASE_Y - 36) - (metrics.Y_CLD_TOP + 12));

  wxDrawNightAndWindBands(bg, ns, startDatum, metrics, palette);
  wxDrawTempAndCloudLayers(bg, ns, samples, yTemp, metrics, palette);
  wxDrawPrecipAndPressure(bg, ns, samples, yPress, metrics, palette);
  wxDrawDayColumnsAndNow(bg, ns, startDatum, samples, yPress, startAll, endAll, spanAll, metrics, palette);
  wxUpdateIndicator(uiState.gWxIdx, uiState.gWxActiveLine);
}
function wxUpdateIndicator(idx, fullLine) {
  const ind = $('wxInd');
  if (!ind || !uiState.gWxData || !uiState.gWxData[idx]) return;
  ind.innerHTML = '';
  const p = uiState.gWxData[idx];
  if (!p.hasData) return;
  const totW = 320 * 5, totH = Math.max(1, uiState.gWxData.length - 1);
  const x = p.svgX !== undefined ? p.svgX : (idx / totH) * totW;
  const yt = p.svgYTemp !== undefined ? p.svgYTemp : 95;
  const ns = 'http://www.w3.org/2000/svg';
  const showFull = fullLine || (!uiState.gTouchMode && uiState.gWxZone === 'chart' && idx !== uiState.gWxNowIdx);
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
  } else if (idx !== uiState.gWxNowIdx) {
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
  if (!wrap || !uiState.gWxData || uiState.gWxData.length <= 1) return;
  const p = uiState.gWxData[idx];
  const x = (p && p.svgX !== undefined) ? p.svgX : (idx / (uiState.gWxData.length - 1)) * 1600;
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
  if (!uiState.gWxData || !uiState.gWxData.length) return;
  idx = Math.max(0, Math.min(uiState.gWxData.length - 1, idx));
  uiState.gWxIdx = idx;
  const p = uiState.gWxData[idx];
  const titleEl = $('wxSubTitle'), resetEl = $('wxResetBtn'), tempEl = $('wxTemp'), iconEl = $('wxIcon');
  const isNow = idx === uiState.gWxNowIdx;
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
  wxUpdateIndicator(idx, uiState.gWxActiveLine);
  if (scrollChart) wxScrollTo(idx, smooth);
}
function wxResetNow() {
  uiState.gWxActiveLine = false;
  wxSetIdx(uiState.gWxNowIdx, true, true);
}
function wxStepHour(delta) {
  if (!uiState.gWxData || !uiState.gWxData.length) return;
  const nxt = Math.max(0, Math.min(uiState.gWxData.length - 1, uiState.gWxIdx + delta));
  uiState.gWxActiveLine = true;
  clearTimeout(uiState.gWxHideTimer);
  wxSetIdx(nxt, true, false);
  uiState.gWxHideTimer = setTimeout(() => {
    uiState.gWxActiveLine = false;
    wxUpdateIndicator(uiState.gWxIdx, false);
  }, 900);
}
function wxSyncFocusUi() {
  const wrap = $('wxWrap'), hint = $('wxGloveHint');
  if (wrap) wrap.classList.toggle('wxFocus', !uiState.gTouchMode && uiState.gWxZone === 'chart');
  const btns = document.querySelectorAll('#wxModels .wxModBtn');
  btns.forEach((b, i) => {
    b.classList.toggle('active', b.dataset.model === uiState.gWxModel);
    b.classList.toggle('wxFocus', !uiState.gTouchMode && uiState.gWxZone === 'models' && i === uiState.gWxModelFocus);
  });
  if (hint) {
    hint.textContent = uiState.gWxZone === 'chart'
      ? '← → Sat · ↓ Modeli · OK Sada · NAZAD'
      : '← → Izbor · OK Primijeni · ↑ Graf · NAZAD';
  }
}
function wxSetModel(modelId) {
  const idxM = WX_MODELS_UI.findIndex(m => m.id === modelId);
  if (idxM < 0) return;
  uiState.gWxModel = modelId;
  uiState.gWxModelFocus = idxM;
  wxSyncFocusUi();
  if (!uiState.gWxRaw) return;
  const keepIdx = uiState.gWxIdx;
  const built = wxBuildSeries(uiState.gWxRaw.hourly, uiState.gWxRaw.daily, uiState.gWxRaw.offsetSec);
  uiState.gWxData = built.rows;
  wxRenderChart();
  wxSetIdx(Math.min(keepIdx, Math.max(0, uiState.gWxData.length - 1)), true, false);
}
function wxHandleKey(k, fast) {
  if (!uiState.gWxOn) return;
  const res = HikeMath.stepGloveWeatherNav(
    { zone: uiState.gWxZone, hourIdx: uiState.gWxIdx, modelFocus: uiState.gWxModelFocus },
    k,
    { hourCount: Math.max(1, uiState.gWxData.length), modelCount: WX_MODELS_UI.length, nowIdx: uiState.gWxNowIdx, fast: !!fast }
  );
  uiState.gWxZone = res.zone;
  uiState.gWxModelFocus = res.modelFocus;
  if (res.action === 'hour') {
    gBeep(false);
    uiState.gWxActiveLine = true;
    clearTimeout(uiState.gWxHideTimer);
    wxSetIdx(res.hourIdx, true, false);
    uiState.gWxHideTimer = setTimeout(() => { uiState.gWxActiveLine = false; wxUpdateIndicator(uiState.gWxIdx, false); }, 1100);
  } else if (res.action === 'reset_now') {
    gBeep(true);
    wxResetNow();
  } else if (res.action === 'select_model') {
    gBeep(true);
    const chosen = WX_MODELS_UI[uiState.gWxModelFocus];
    if (chosen) wxSetModel(chosen.id);
  } else if (res.action === 'focus') {
    gBeep(false);
  }
  wxSyncFocusUi();
  wxUpdateIndicator(uiState.gWxIdx, uiState.gWxActiveLine);
}
function wxBindChart() {
  const wrap = $('wxWrap'), svg = $('wxSvg');
  if (!wrap || !svg) return;
  let holdTimer = null, scrubbing = false, dragging = false, mouseDown = false;
  let sx = 0, sy = 0, sLeft = 0, touchMoved = false;

  const idxAtX = clientX => {
    if (!uiState.gWxData || uiState.gWxData.length <= 1) return 0;
    const r = svg.getBoundingClientRect();
    if (!r || r.width <= 0) return uiState.gWxIdx;
    const rel = Math.max(0, Math.min(r.width, clientX - r.left));
    return Math.round((rel / r.width) * (uiState.gWxData.length - 1));
  };
  const startScrub = clientX => {
    scrubbing = true; uiState.gWxActiveLine = true; clearTimeout(uiState.gWxHideTimer);
    wrap.classList.add('scrub');
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) {} }
    wxSetIdx(idxAtX(clientX), false, false);
    wxUpdateIndicator(uiState.gWxIdx, true);
  };
  const stopScrub = () => {
    clearTimeout(holdTimer); holdTimer = null;
    if (scrubbing || uiState.gWxActiveLine) {
      scrubbing = false; uiState.gWxActiveLine = false;
      wrap.classList.remove('scrub');
      wxUpdateIndicator(uiState.gWxIdx, false);
    }
    dragging = false; mouseDown = false;
  };
  const moveScrub = clientX => {
    const wr = wrap.getBoundingClientRect();
    if (clientX > wr.right - 30) wrap.scrollLeft += 10;
    else if (clientX < wr.left + 30) wrap.scrollLeft -= 10;
    const i = idxAtX(clientX);
    if (i !== uiState.gWxIdx) wxSetIdx(i, false, false);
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
      wxUpdateIndicator(uiState.gWxIdx, false);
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
      wxUpdateIndicator(uiState.gWxIdx, false);
    }
  };
  if (typeof uiState.gWxUnbindWin === 'function') { uiState.gWxUnbindWin(); uiState.gWxUnbindWin = null; }
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  uiState.gWxUnbindWin = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  wrap.addEventListener('wheel', e => {
    if (!uiState.gWxData || !uiState.gWxData.length) return;
    e.preventDefault();
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (d !== 0) wxStepHour(d > 0 ? 1 : -1);
  }, { passive: false });
}
async function wxFetch(lat, lon) {
  const notice = $('wxNotice');
  if (notice) { notice.className = 'wxNotice'; notice.textContent = 'Učitavam prognozu (ICON · ECMWF · ALADIN)…'; notice.style.display = 'block'; }
  uiState.gWxReqId++;
  const reqId = uiState.gWxReqId;
  try {
    const models = HikeMath.WEATHER_MODELS.join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,pressure_msl,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,cloud_cover&daily=sunrise,sunset&timezone=auto&past_days=1&forecast_days=7&models=${models}`;
    const res = await fetch(url);
    if (reqId !== uiState.gWxReqId || !uiState.gWxOn) return;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (reqId !== uiState.gWxReqId || !uiState.gWxOn) return;
    if (!data || !data.hourly || !data.hourly.time) throw new Error('Prazan odgovor');
    uiState.gWxRaw = { hourly: data.hourly, daily: data.daily || {}, offsetSec: data.utc_offset_seconds || 0 };
    uiState.gWxLastLL = { lat, lng: lon };
    uiState.gWxLastFetchMs = Date.now();
    const built = wxBuildSeries(uiState.gWxRaw.hourly, uiState.gWxRaw.daily, uiState.gWxRaw.offsetSec);
    uiState.gWxData = built.rows;
    wxRenderChart();
    wxSetIdx(uiState.gWxNowIdx, true, false);
    wxSyncFocusUi();
  } catch (err) {
    if (reqId !== uiState.gWxReqId || !uiState.gWxOn) return;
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
    if (placeReqId !== uiState.gWxPlaceReqId || !uiState.gWxOn) return;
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
function wxCloseSearchDrop() {
  const res = $('wxRes');
  if (res) res.classList.remove('on');
}
function wxClearSearch() {
  const q = $('wxQ'), clr = $('wxSearchClr');
  if (q) { q.value = ''; q.focus(); }
  if (clr) clr.classList.remove('on');
  uiState.gWxSearchItems = [];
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
  uiState.gWxPlaceReqId++;
  if (locEl) {
    const txt = cleanLabel || `${pt.lat.toFixed(3)}, ${pt.lng.toFixed(3)}`;
    locEl.textContent = `${prefix} ${txt}`;
    locEl.title = `${txt} (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)})`;
  }
  if (resolveReverse) {
    wxResolvePlace(pt.lat, pt.lng, uiState.gWxPlaceReqId, cleanLabel, prefix);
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
  const it = uiState.gWxSearchItems[idx];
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
  if (!resEl || !uiState.gWxOn) return;
  if (q.length < 2) {
    uiState.gWxSearchItems = [];
    resEl.classList.remove('on');
    return;
  }
  // Support direct coordinate paste like "43.704, 18.257"
  const coord = HikeMath.parseCoordinateQuery(q);
  if (coord) {
    uiState.gWxSearchItems = [{ name: `${coord.lat.toFixed(4)}, ${coord.lng.toFixed(4)}`, sub: 'Koordinate', lat: coord.lat, lng: coord.lng, ele: null, badge: '🎯' }];
    resEl.innerHTML = `<button type="button" class="wxResItem" onclick="wxPickSearch(0)"><span class="wxResIco">🎯</span><span class="wxResTxt"><span class="wxResNm">${esc(uiState.gWxSearchItems[0].name)}</span><span class="wxResSub">Koordinate</span></span></button>`;
    resEl.classList.add('on');
    return;
  }
  const seq = ++uiState.gWxSearchSeq;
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
  if (seq !== uiState.gWxSearchSeq || !uiState.gWxOn) return;
  if (omList.length < 2) {
    try {
      const r2 = await fetchT(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&q=${encodeURIComponent(q)}&limit=5&accept-language=bs,hr,sr-Latn,en`, 4500);
      if (r2 && r2.ok) {
        const j2 = await r2.json();
        if (Array.isArray(j2)) nomList = j2;
      }
    } catch (e) {}
  }
  if (seq !== uiState.gWxSearchSeq || !uiState.gWxOn) return;
  const items = HikeMath.formatWeatherSearchResults({
    query: q,
    markers: typeof MK !== 'undefined' ? MK : [],
    openMeteo: omList,
    nominatim: nomList
  });
  uiState.gWxSearchItems = items;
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
  if (uiState.gWxSearchTimer) clearTimeout(uiState.gWxSearchTimer);
  const q = String(val || '').trim();
  if (q.length < 2) { wxCloseSearchDrop(); return; }
  uiState.gWxSearchTimer = setTimeout(() => { wxRunSearch(q); }, 260);
}
function wxOnSearchKey(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (uiState.gWxSearchTimer) { clearTimeout(uiState.gWxSearchTimer); uiState.gWxSearchTimer = null; }
    if (uiState.gWxSearchItems.length && $('wxRes') && $('wxRes').classList.contains('on')) {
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
  mode = null; pickCb = null; uiState.gObjPick = false;
  const allowSearch = !targetPt;
  const pt = targetPt || me || gCrossLatLng();
  const prefix = (targetPt || me) ? '📍' : '🎯';
  const cleanPreset = (presetName || '').trim();
  const initPlace = cleanPreset || `${pt.lat.toFixed(3)}, ${pt.lng.toFixed(3)}`;
  uiState.gWxZone = 'chart';
  uiState.gWxModelFocus = Math.max(0, WX_MODELS_UI.findIndex(m => m.id === uiState.gWxModel));
  uiState.gWxSearchItems = [];
  const modBtns = WX_MODELS_UI.map(m =>
    `<button type="button" class="wxModBtn${m.id === uiState.gWxModel ? ' active' : ''}" data-model="${m.id}" onclick="wxSetModel('${m.id}')">${m.label}</button>`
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
  uiState.gWxOn = true;
  $('sheet').classList.add('wx-sheet');
  wxBindChart();
  wxSyncFocusUi();
  uiState.gWxPlaceReqId++;
  wxResolvePlace(pt.lat, pt.lng, uiState.gWxPlaceReqId, cleanPreset, prefix);
  const sameSpot = uiState.gWxRaw && uiState.gWxLastLL && dist(uiState.gWxLastLL, pt) < 350 && (Date.now() - uiState.gWxLastFetchMs) < 15 * 60 * 1000;
  if (sameSpot) {
    const built = wxBuildSeries(uiState.gWxRaw.hourly, uiState.gWxRaw.daily, uiState.gWxRaw.offsetSec);
    uiState.gWxData = built.rows;
    wxRenderChart();
    wxSetIdx(uiState.gWxNowIdx, true, false);
  } else {
    wxFetch(pt.lat, pt.lng);
  }
}
function gMkKbdTap(r, c) { uiState.gMkKr = r; uiState.gMkKc = c; gBeep(true); gMkKbdPress(); gMkKbdRender(); }
function gMkKbdRender() {
  const el = $('gMkKbd'); if (!el) return;
  el.classList.toggle('on', uiState.gMkKbdOn);
  if (!uiState.gMkKbdOn) return;
  let out = '';
  for (let r = 0; r < gKbdRows.length; r++) {
    for (let c = 0; c < gKbdCols; c++) {
      let ch = gKbdRows[r][c];
      const lbl = ch === 'GO' ? 'OK✓' : ch;
      const isAct = ch.length > 1 || ch === '␣' || ch === '⌫';
      const sel = r === uiState.gMkKr && c === uiState.gMkKc;
      out += '<i class="' + (isAct ? 'act ' : '') + (sel ? 'kSel' : '') + '" onclick="gMkKbdTap(' + r + ',' + c + ')">' + lbl + '</i>';
    }
  }
  el.innerHTML = out;
}
function gMkKbdToggle(on) {
  if (uiState.gTouchMode) { const inp = $('mkN'); if (inp) { inp.removeAttribute('readonly'); inp.removeAttribute('inputmode'); inp.focus(); } return; }
  uiState.gMkKbdOn = on == null ? !uiState.gMkKbdOn : !!on;
  if (uiState.gMkKbdOn) { uiState.gMkKr = 0; uiState.gMkKc = 0; document.querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus')); }
  gMkKbdRender();
  if (!uiState.gMkKbdOn) gSheetHighlight(0);
}
function gMkKbdPress() {
  const ch = gKbdRows[uiState.gMkKr][uiState.gMkKc], inp = $('mkN'); if (!inp) return;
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
  if (uiState.gTouchMode) { const inp = $('renN'); if (inp) { inp.removeAttribute('readonly'); inp.removeAttribute('inputmode'); inp.focus(); } return; }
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
function gSearchRenderFocus() {
  const btns = gQuickCatBtns();
  const qc = $('gQuickCats');
  if (qc) qc.classList.toggle('dim', !uiState.gTouchMode && uiState.gSearchZone !== 'cats');
  btns.forEach((b, i) => {
    const sel = !uiState.gTouchMode && uiState.gSearchZone === 'cats' && i === uiState.gCatIdx;
    b.classList.toggle('gCatSel', sel);
    b.classList.toggle('catOn', !!uiState.gActiveQuickCat && b.dataset.term === uiState.gActiveQuickCat);
    if (sel && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
  });
  uiState.gKbdOn = !uiState.gTouchMode && uiState.gSearchZone === 'kbd';
  $('sb').classList.toggle('kbd-active', uiState.gKbdOn);
  const kbd = $('gKbd');
  if (kbd) kbd.classList.toggle('folded', !uiState.gTouchMode && uiState.gSearchZone === 'sr');
  gKbdRender();
  const hint = $('gSbHint');
  if (hint && !uiState.gTouchMode) {
    if (uiState.gSearchZone === 'kbd') hint.innerHTML = '<span>Upiši mjesto · OK Slovo</span><span>▼ Kategorije</span>';
    else if (uiState.gSearchZone === 'cats') hint.innerHTML = '<span>D-pad Kategorija · OK Traži</span><span>▲ Tast. · ▼ Rez.</span>';
    else hint.innerHTML = '<span>▲▼ Izaberi · OK Idi</span><span>NAZAD Nazad</span>';
  }
  if (!uiState.gTouchMode && uiState.gSearchZone === 'sr') {
    gSheetHighlight(0);
  } else {
    $('sr').querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus'));
  }
}
function gEnterSr(fromZone) {
  const res = gSrItems(); if (!res.length) return false;
  $('sr').scrollTop = 0;
  uiState.gSearchPrevZone = fromZone === 'cats' ? 'cats' : 'kbd';
  uiState.gSearchZone = 'sr'; uiState.gSheetIdx = 0;
  gSearchRenderFocus();
  return true;
}
function gKbdTap(r, c) { uiState.gSearchZone = 'kbd'; uiState.gKr = r; uiState.gKc = c; gBeep(true); gKbdPress(); gSearchRenderFocus(); }
function gKbdRender() {
  const el = $('gKbd'); if (!el) return;
  el.classList.toggle('dim', !uiState.gKbdOn);
  const hasRes = gSrItems().length > 0;
  let out = '';
  for (let r = 0; r < gKbdRows.length; r++) {
    for (let c = 0; c < gKbdCols; c++) {
      let ch = gKbdRows[r][c];
      const lbl = (ch === 'GO' && hasRes) ? '↓REZ' : ch;
      const isAct = ch.length > 1 || ch === '␣' || ch === '⌫';
      const sel = uiState.gKbdOn && r === uiState.gKr && c === uiState.gKc;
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
  uiState.gSearchZone = uiState.gTouchMode ? 'sr' : 'kbd';
  uiState.gSearchPrevZone = 'kbd';
  uiState.gCatIdx = 0; uiState.gKr = 0; uiState.gKc = 0; uiState.gSheetIdx = 0; uiState.gActiveQuickCat = '';
  if ($('q').value.trim().length < 2) renderQuickSuggest();
  syncSearchClearBtn();
  gSearchRenderFocus();
  if (uiState.gTouchMode) {
    setTimeout(() => { try { $('q').focus(); } catch (e) {} }, 40);
  }
  gUpdateCross();
}
function gCloseSearch() {
  $('sb').classList.remove('g-open');
  uiState.gActiveQuickCat = '';
  closeSearch();
  if (map && typeof map.invalidateSize === 'function') map.invalidateSize();
  gUpdateCross();
}
function gKbdPress() {
  const ch = gKbdRows[uiState.gKr][uiState.gKc], q = $('q');
  if (ch === '⌫') { q.value = q.value.slice(0, -1); uiState.gActiveQuickCat = ''; syncSearchClearBtn(); }
  else if (ch === 'CLR') { q.value = ''; uiState.gActiveQuickCat = ''; syncSearchClearBtn(); renderQuickSuggest(); gSearchRenderFocus(); return; }
  else if (ch === '␣') { q.value += ' '; uiState.gActiveQuickCat = ''; syncSearchClearBtn(); }
  else if (ch === 'GO') {
    if (gEnterSr('kbd')) return;
    clearTimeout(tPh);
    runSearch(q.value, true);
    setTimeout(() => gEnterSr('kbd'), 400);
    return;
  } else { q.value += ch; uiState.gActiveQuickCat = ''; }
  clearTimeout(tPh);
  tPh = setTimeout(() => runSearch(q.value, false), 220);
}
function gApplyTheme(_id, save = true) {
  // Temporarily lock standard daylight theme across all loads (Night Mode disabled for now)
  const th = HikeMath.resolveAppTheme('day');
  uiState.gThemeId = th.id;
  document.body.dataset.theme = th.id;
  document.body.classList.remove('g-night');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', th.themeColor);
  const iosMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (iosMeta) iosMeta.setAttribute('content', 'default');
  if (save) { try { localStorage.setItem('hike_theme', 'day'); } catch (e) {} }
  if (uiState.gWxOn && uiState.gWxRaw && typeof wxRenderChart === 'function') wxRenderChart();
  if (typeof lastProfData !== 'undefined' && lastProfData && prof && prof.style.display === 'block' && typeof drawProfile === 'function') {
    drawProfile(lastProfData.el, lastProfData.totalDistM);
  }
  if (typeof gHorizOn !== 'undefined' && gHorizOn && typeof gHorizDraw === 'function') gHorizDraw(false);
  if (typeof gTerrain3dRedrawTheme === 'function') gTerrain3dRedrawTheme();
  if ($('gMenu') && $('gMenu').classList.contains('on')) gMenuRender();
}
try { localStorage.setItem('hike_theme', 'day'); } catch (e) {}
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
function trkHideMap() { trk.clearLayers(); curTrack = null; uiState.gSnapTrk = null; uiState.gTrkClearUntil = 0; sheet(); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); }
function trkDelAsk(id, backToList = false) {
  const t = trackCache[id] || curTrack; if (!t) return;
  sheet('<b>Obrisati stazu?</b><div class="kv">Želite li trajno obrisati stazu <b>„' + esc(t.name) + '“</b>?</div>' +
    '<div class="row"><button class="red" onclick="trkDelYes(\'' + id + '\',' + (backToList ? 'true' : 'false') + ')">Da, obriši</button>' +
    '<button class="gray" onclick="' + (backToList ? 'tracksOpen()' : 'sheet()') + '">Ne, odustani</button></div>');
}
async function trkDelYes(id, backToList = false) {
  await dbDel('tracks', id); delete trackCache[id];
  if (curTrack && curTrack.id === id) { trk.clearLayers(); curTrack = null; }
  uiState.gSnapTrk = null;
  if (backToList) { tracksOpen(); }
  else { sheet(); info.innerHTML = ''; prof.style.display = 'none'; }
  gUpdateCross(); gTickHud();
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
    uiState.gRotHintUntil = Date.now() + 2200;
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
  uiState.gRotHintUntil = Date.now() + 2200;
  gTickHud();
}
function gOpenFolderMenu() {
  gBeep(true);
  const el = $('gMenu');
  if (el && el.classList.contains('on') && uiState.gStack.length && uiState.gStack[uiState.gStack.length - 1].id === 'folder') {
    gMenuClose();
    return;
  }
  gClearMenuPin();
  uiState.gRotHintUntil = 0; uiState.gSosHintUntil = 0;
  uiState.gStack = [{ id: 'folder', title: 'MOJA FASCIKLA', prevIdx: 0, root: true }];
  uiState.gIdx = 0; uiState.gObjPick = false;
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
  if (el && el.classList.contains('on') && uiState.gStack.length && uiState.gStack[uiState.gStack.length - 1].id === 'layers') {
    gMenuClose();
    return;
  }
  gClearMenuPin();
  uiState.gRotHintUntil = 0; uiState.gSosHintUntil = 0;
  uiState.gStack = [{ id: 'layers', title: 'SLOJEVI KARTE', prevIdx: 0, root: true }];
  uiState.gIdx = uiState.gLayIdx; uiState.gObjPick = false;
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
  if (typeof navT !== 'undefined' && navT && navT.prof !== 'car' && !uiState.gNavRulerMode && !gAimActive() && !menuOpen) {
    uiState.gNavRulerMode = true;
    gBeep(true);
    gUpdateCross();
    gTickHud();
    return;
  }
  gToggleCrossMenu();
}
function gToggleCrossMenu() {
  const el = $('gMenu');
  if (el && el.classList.contains('on') && uiState.gStack.length && uiState.gStack[uiState.gStack.length - 1].id === 'cross') {
    gBeep(false);
    gMenuClose();
    return;
  }
  gBeep(true);
  gOpenCrossMenu();
}
new MutationObserver(() => {
  if ($('sb').classList.contains('g-open')) {
    gKbdRender();
    if (!uiState.gTouchMode && uiState.gSearchZone === 'sr') gSheetHighlight(0);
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
  if (!uiState.gMarkMode) return [];
  const items = [];
  if (uiState.gMarkDraftPaused && mkDraft) {
    items.push({ ico: 'check', tone: 'green', t: 'Nastavi / Spremi marker', s: mkDraft.name ? '„' + mkDraft.name + '“' : 'Povratak na formu', cls: 'mkAct', fn: () => { gMenuClose(); markForm(mkDraft); } });
    items.push({ ico: 'pin', tone: 'amber', t: 'Promijeni poziciju na mapi', s: uiState.gTouchMode ? 'Dodirni mapu' : 'Pomjeri krstić + OK', cls: 'mkAct', fn: () => { gMenuClose(); locLock = false; markPick(); } });
  } else {
    const mp = HikeMath.resolveFrozenMenuPoint(uiState.gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
    items.push({ ico: 'pin', tone: 'amber', t: 'Postavi marker pod krstićem', s: fmtLL(mp), cls: 'mkAct', fn: () => {
        gMenuClose(); pickCb = null;
        const nm = gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : '';
        markForm({ lat: mp.lat, lng: mp.lng, name: nm });
      } });
    items.push({ ico: 'target', tone: 'green', t: 'Postavi marker na mojoj lokaciji', s: me ? fmtLL(me) : 'Centar mape', cls: 'mkAct', fn: () => { gMenuClose(); pickCb = null; markHere(); } });
  }
  items.push({ ico: 'list', tone: 'slate', t: 'Lista markera (' + MK.length + ')', s: 'Pregled / Idi / Obriši', cls: 'mkAct', fn: () => { gMenuClose(true); markList(); } });
  if (MK.length) items.push({ ico: 'download', tone: 'sky', t: 'Izvezi markere (GPX)', s: MK.length + ' tačaka', cls: 'mkAct', fn: () => { gMenuClose(); exportMarks(); } });
  items.push({ ico: 'x', tone: 'red', t: 'Izađi iz dodavanja markera', s: 'Nazad na kartu', cls: 'toolExit', fn: () => { uiState.gMarkMode = false; uiState.gMarkDraftPaused = false; mkDraft = null; pickCb = null; gMenuClose(); gUpdateCross(); gTickHud(); } });
  return items;
}
function gOpenCrossMenu(frozenPt = null) {
  const freshDown = !frozenPt && uiState.gLastOkDownPt && (Date.now() - uiState.gLastOkDownPt.t < 800) ? uiState.gLastOkDownPt.pt : null;
  uiState.gLastOkDownPt = null;
  const locked = HikeMath.resolveFrozenMenuPoint(frozenPt || freshDown, gCrossLatLng()) || gCrossLatLng();
  gClearMenuPin();
  uiState.gRotHintUntil = 0; uiState.gSosHintUntil = 0;
  uiState.gMenuCrossPt = L.latLng(locked.lat, locked.lng);
  uiState.gMenuPinMk = L.circleMarker(uiState.gMenuCrossPt, {
    radius: 8, color: '#ffffff', weight: 2.5, fillColor: '#f0622b', fillOpacity: 0.95, interactive: false
  }).addTo(map);
  uiState.gStack = [{ id: 'cross', title: 'ALATI · TAČKA', prevIdx: 0, pt: uiState.gMenuCrossPt, root: true }];
  uiState.gIdx = 0; uiState.gObjPick = false;
  sheet(); closeSearch();
  info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  if (calOn) calToggle(false);
  $('gMenu').classList.add('on');
  gMenuRender();
  gUpdateCross();
  gTickHud();
}

function gMainItems() {
  const list = [];
  if (uiState.gMarkMode) list.push(...gMarkMenuItems());
  const actTool = HikeMath.getActiveToolLabel({ mode, pickCb: !uiState.gMarkMode && !!pickCb, markMode: false, objPick: uiState.gObjPick, calOn });
  if (actTool) {
    if (mode === 'route' && rSegs.length > 0) {
      list.push({ ico: 'list', tone: 'green', t: 'Opcije rute (Prati / Spremi / GPX)', s: fmtD(rSegs.reduce((a, s) => a + s.d, 0)) + ' · ' + rPts.length + ' tačaka', cls: 'mkAct', fn: () => {
          gMenuClose(); routeInfo(); gUpdateCross(); gTickHud();
        } });
    }
    list.push({ ico: 'x', tone: 'red', t: 'Zatvori alat: ' + actTool, s: 'Izađi i očisti mod', cls: 'toolExit', fn: () => {
        mode = null; pickCb = null; uiState.gObjPick = false; if (calOn) calToggle(false);
        resetTools(); info.innerHTML = ''; $('ip').classList.remove('route-dock');
        gMenuClose(); gUpdateCross(); gTickHud();
      } });
  }
  if (navT) {
    list.push({ ico: 'stop', tone: 'red', t: 'Prekini navigaciju', s: navT.name || 'Aktivna ruta', cls: 'toolExit', fn: () => { uiState.gReturnMenu = { stack: uiState.gStack.slice(), idx: uiState.gIdx }; gMenuClose(); navAskStop(); } });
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
    { ico: 'settings', tone: 'slate', t: 'Podešavanja', s: uiState.gTouchMode ? ('Sloj: ' + gLayers[uiState.gLayIdx].name) : 'Kompas, ekran, backup', sub: 'tools' }
  );
  if (!HikePlatform.isStandalone && !HikePlatform.isNative) {
    list.push({
      ico: 'smartphone', tone: 'green',
      t: 'Instaliraj aplikaciju',
      s: HikePlatform.canPrompt ? 'Instaliraj jednim dodirom (offline)' : (HikePlatform.isIOS ? 'Dodaj na početni ekran (iPhone/iPad)' : 'Dodaj na početni ekran · PWA'),
      fn: () => { gMenuClose(); gOpenInstallApp(); }
    });
  }
  if (uiState.gTouchMode) {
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
    const top = uiState.gStack[uiState.gStack.length - 1];
    const locked = HikeMath.resolveFrozenMenuPoint((top && top.pt) || uiState.gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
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
      { ico: 'ruler', tone: 'sky', t: 'Mjeri udaljenost', s: uiState.gTouchMode ? 'Dodirni tačke na karti' : 'Krstić + OK', fn: () => { gMenuClose(); locLock = false; setMode('measure', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } },
      { ico: 'compass', tone: 'sky', t: 'Azimut', s: uiState.gTouchMode ? 'Dodirni tačku na karti' : 'Linija na mapi', fn: () => { gMenuClose(); locLock = false; setMode('bearing', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } },
      { ico: 'mountain', tone: 'green', t: 'Nadmorska visina', s: uiState.gTouchMode ? 'Dodirni tačku na karti' : 'Krstić + OK', fn: () => { gMenuClose(); locLock = false; setMode('elev', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } },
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
      { ico: 'sliders', tone: 'slate', t: 'Standardna / ručna kalibracija', s: 'Senzor ili fino podešavanje po 1°', fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); gUpdateCross(); } },
      { ico: 'footprints', tone: 'green', t: 'Poravnaj po hodanju', s: 'Hodaj ravno 30–50 m (šuma / oblačno)', fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calWalk(), 80); } },
      { ico: 'target', tone: 'amber', t: 'Poravnaj po objektu (krstić)', s: 'Nanišani poznat objekat + OK', fn: () => {
          gMenuClose(); uiState.gObjPick = true; calToggle(true); locLock = false;
          $('calHint').textContent = 'Pomjeri krstić (▲▼◄►) na poznat objekat na mapi i pritisni OK.';
          gUpdateCross(); gTickHud();
        } },
      { ico: 'sun', tone: 'amber', t: 'Po Suncu / Mjesecu / Sjevernjači', s: skySub, fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calSky(0), 80); } },
      { ico: 'bell', tone: 'sky', t: 'Podsjetnik „Poravnaj kompas“: ' + (remOn ? 'DA ✓' : 'NE'), s: 'Poruka na glavnom ekranu', fn: () => { if (typeof gToggleCalPillReminder === 'function') gToggleCalPillReminder(); gMenuRender(); } },
      { ico: 'settings', tone: 'slate', t: 'Napredna kalibracija', s: 'Deklinacija / Reset na 0°', sub: 'cal_adv' }
    ];
  }
  if (id === 'cal_adv') {
    const sky = gSkyOpts();
    const skySub = sky.opts.length ? (sky.isDay ? 'Dan · ' : 'Noć · ') + sky.opts.map(o => o.lbl).join(' / ') : 'Nedostupno';
    return [
      { ico: 'sun', tone: 'amber', t: 'Prema nebeskim tijelima', s: skySub, fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calSky(0), 80); } },
      { ico: 'footprints', tone: 'green', t: 'Poravnaj po hodanju', s: 'Hodaj ravno 30–50 m', fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calWalk(), 80); } },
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
    const locked = HikeMath.resolveFrozenMenuPoint(uiState.gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
    const mp = L.latLng(locked.lat, locked.lng);
    return [
      { ico: 'pin', tone: 'amber', t: !locLock ? 'Označi pod krstićem' : 'Označi moju lokaciju', s: !locLock ? (gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : 'Tačka u centru') : 'Trenutna GPS pozicija', fn: () => {
          gMenuClose(true);
          if (!locLock) {
            const nm = gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : '';
            markForm({ lat: mp.lat, lng: mp.lng, name: nm });
          } else { markHere(); }
        } },
      { ico: 'target', tone: 'green', t: 'Marker na mapi', s: uiState.gTouchMode ? 'Dodir na mapu' : 'Pomjeri krstić + OK', fn: () => {
          if (!uiState.gTouchMode && !locLock && gLastPlace && dist(mp, gLastPlace.ll) < 300) {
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
      ico: i === uiState.gLayIdx ? 'check' : 'layers',
      tone: i === uiState.gLayIdx ? 'green' : 'sky',
      t: lay.name + (i === uiState.gLayIdx ? ' ✓' : ''),
      s: lay.desc || 'Osnovna karta',
      cls: i === uiState.gLayIdx ? 'mkAct' : '',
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
    if (uiState.gTouchMode) {
      items.push({ ico: 'layers', tone: 'sky', t: 'Sloj karte: ' + gLayers[uiState.gLayIdx].name, s: 'Izaberi osnovnu kartu', sub: 'layers' });
    }
    items.push(
      { ico: 'compass', tone: 'sky', t: 'Kompas i orijentacija', s: (mapRot ? 'Po smjeru' : 'Po sjeveru') + (hdgOff ? ' · ' + fmtSign(hdgOff) : ''), sub: 'cal' },
      { ico: 'hand', tone: 'green', t: 'Upravljanje: ' + (uiState.gTouchMode ? 'Slobodan dodir' : 'Rukavice (tipke)'), s: 'Cijeli ekran / tipke za rukavice', fn: () => { gSetTouchMode(!uiState.gTouchMode); } },
      { ico: 'sun', tone: 'amber', t: 'Ekran karte: ' + gDispNames[uiState.gDispMode], s: 'Standard / Sunce (kontrast)', fn: () => {
          uiState.gDispMode = (uiState.gDispMode + 1) % gDispNames.length;
          document.body.classList.toggle('g-sun', uiState.gDispMode === 1);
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
  if (!uiState.gStack.length) return { title: 'MENI', items: gMainItems() };
  const top = uiState.gStack[uiState.gStack.length - 1];
  return { title: top.title, items: gSubItems(top.id) };
}
function gMenuTap(i) {
  if (Date.now() < uiState.gMenuSlideBlockUntil) return;
  uiState.gIdx = i; gBeep(true); gMenuActivate();
}
function gMenuSetSlideIdx(idx, silent = false) {
  const list = $('gMenuList'); if (!list) return;
  const rows = list.querySelectorAll('.gItem');
  const valid = idx >= 0 && idx < rows.length ? idx : -1;
  rows.forEach((el, i) => {
    const active = i === valid;
    el.classList.toggle('slide-hot', active);
    if (!uiState.gTouchMode) el.classList.toggle('sel', active);
    else el.classList.remove('sel');
  });
  if (valid >= 0) {
    if (!silent && uiState.gSlideHoverIdx !== valid) gBeep(false);
    uiState.gSlideHoverIdx = valid;
    uiState.gIdx = valid;
    $('gMenuPos').textContent = (valid + 1) + '/' + rows.length;
  } else {
    uiState.gSlideHoverIdx = -1;
  }
}
function gMenuRender(resetScroll = false) {
  const m = gCurMenu(), list = $('gMenuList');
  const menuKey = uiState.gStack.map(s => s.id).join('/') || 'main';
  const changedMenu = resetScroll || menuKey !== uiState.gLastMenuKey;
  uiState.gLastMenuKey = menuKey;
  if (uiState.gIdx >= m.items.length) uiState.gIdx = Math.max(0, m.items.length - 1);
  $('gMenuTitle').textContent = m.title;
  $('gMenuPos').textContent = (uiState.gIdx + 1) + '/' + m.items.length;
  if ($('gMenuBackBtn')) $('gMenuBackBtn').classList.toggle('hide', HikeMath.resolveMenuBackAction(uiState.gStack) !== 'pop');
  if ($('gMenuFt')) {
    $('gMenuFt').innerHTML = uiState.gTouchMode
      ? '<span>Dodirni stavku · Crveno dugme nazad</span><span>✕ Zatvori</span>'
      : '<span>▲▼ Izbor · OK Potvrdi</span><span>NAZAD Izlaz</span>';
  }
  list.classList.remove('is-sliding');
  uiState.gSlideHoverIdx = -1;
  list.innerHTML = m.items.map((it, i) => {
    const icoHtml = it.ico ? '<span class="mIco tone-' + (it.tone || 'slate') + '">' + gIco(it.ico) + '</span>' : '';
    const arrHtml = it.sub ? '<span class="mArr">' + gIco('chevron', 'sm') + '</span>' : '';
    const isSel = !uiState.gTouchMode && i === uiState.gIdx;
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
    const act = HikeMath.resolveMenuButtonAction(el.classList.contains('on'), uiState.gStack.length);
    if (act === 'return_main') {
      gClearMenuPin(); uiState.gStack = []; uiState.gIdx = 0; gMenuRender(true); gUpdateCross(); return;
    }
    force = act === 'open_main';
  }
  const open = !!force;
  if (open) {
    uiState.gNavRulerMode = false;
    if ($('sheet').style.display === 'block' && $('mkC') && mkDraft) {
      mkDraft.name = $('mkN') ? $('mkN').value : mkDraft.name;
      mkDraft.cat = $('mkC').value || mkDraft.cat;
      uiState.gMarkMode = true; uiState.gMarkDraftPaused = true;
    }
    gClearMenuPin();
    uiState.gRotHintUntil = 0; uiState.gSosHintUntil = 0;
    const curPt = gCrossLatLng();
    uiState.gMenuCrossPt = L.latLng(curPt.lat, curPt.lng);
    uiState.gStack = []; uiState.gIdx = 0; uiState.gObjPick = false;
    sheet(); closeSearch();
    token++; info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
    if (calOn) calToggle(false);
    el.classList.add('on'); gMenuRender(true);
  } else { el.classList.remove('on'); el.classList.remove('cross-menu'); uiState.gStack = []; uiState.gLastMenuKey = ''; gClearMenuPin(); }
  gUpdateCross();
  gTickHud();
}
function gMenuClose(keepReturn = false) {
  uiState.gReturnMenu = keepReturn && uiState.gStack.length ? { stack: uiState.gStack.map(x => ({ ...x })), idx: uiState.gIdx } : null;
  $('gMenu').classList.remove('on'); $('gMenu').classList.remove('cross-menu'); uiState.gStack = []; uiState.gLastMenuKey = ''; gClearMenuPin(); gUpdateCross(); gTickHud();
}
function gMenuActivate() {
  const it = gCurMenu().items[uiState.gIdx]; if (!it) return;
  if (it.sub) { uiState.gStack.push({ id: it.sub, title: it.sub === 'theme' ? 'TEMA IZGLEDA' : it.t, prevIdx: uiState.gIdx }); uiState.gIdx = 0; gMenuRender(true); }
  else if (it.fn) it.fn();
}
function gPanDir(sx, sy, fast = false) {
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
async function gPickCenter() {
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
  if (k === 'sos') { gHaptic('sos'); calTick(true); gMenuClose(); if (typeof gHorizOn !== 'undefined' && gHorizOn) gCloseHorizon(); if (typeof gOffFrameOn !== 'undefined' && gOffFrameOn) offCloseFrame(false); if (typeof gOffHubOn !== 'undefined' && gOffHubOn) offHubClose(); uiState.gObjPick = false; if (calOn) calToggle(false); sosOpen(); return; }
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
      if (HikeMath.resolveMenuBackAction(uiState.gStack) === 'pop' && !(uiState.gStack.length === 1 && uiState.gStack[0].root)) {
        const p = uiState.gStack.pop(); uiState.gIdx = p.prevIdx || 0; gMenuRender();
      } else {
        gMenuClose();
      }
      return;
    }
    if (uiState.gObjPick) { uiState.gObjPick = false; $('calHint').textContent = CAL_HINT; gUpdateCross(); gTickHud(); return; }
    if (calOn) { calToggle(false); gUpdateCross(); return; }
    if ($('sb').classList.contains('g-open') || $('sb').style.display === 'block' || $('sb').style.display === 'flex') {
      if (!uiState.gTouchMode) {
        const res = gSrItems();
        const nxt = HikeMath.stepGloveSearchNav(
          { zone: uiState.gSearchZone, prevZone: uiState.gSearchPrevZone, catIdx: uiState.gCatIdx, kr: uiState.gKr, kc: uiState.gKc, srIdx: uiState.gSheetIdx },
          'back',
          { catCount: gQuickCatBtns().length, catCols: 3, kbdRows: gKbdRows.length, kbdCols: gKbdCols, srCount: res.length }
        );
        if (nxt.action === 'move') {
          uiState.gSearchZone = nxt.zone; uiState.gSearchPrevZone = nxt.prevZone; uiState.gCatIdx = nxt.catIdx; uiState.gKr = nxt.kr; uiState.gKc = nxt.kc; uiState.gSheetIdx = nxt.srIdx;
          gSearchRenderFocus(); return;
        }
      }
      gCloseSearch(); return;
    }
    if ($('sheet').style.display === 'block') {
      if (uiState.gMkKbdOn) { gMkKbdToggle(false); return; }
      if (gRenKbdOn) { gRenKbdToggle(false); return; }
      if ($('mkC')) { uiState.gMarkMode = false; uiState.gMarkDraftPaused = false; mkDraft = null; }
      uiState.gRadOn = false; uiState.gRadCenter = null;
      sheet();
      if (uiState.gReturnMenu) {
        uiState.gStack = uiState.gReturnMenu.stack; uiState.gIdx = uiState.gReturnMenu.idx; uiState.gReturnMenu = null;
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
      if (!mode) uiState.gNavRulerMode = false;
      gSheetHighlight(0); gUpdateCross(); gTickHud(); return;
    }
    if (pickCb || uiState.gMarkMode) { pickCb = null; uiState.gMarkMode = false; uiState.gMarkDraftPaused = false; uiState.gNavRulerMode = false; gUpdateCross(); gTickHud(); return; }
    if (mode === 'route' && routeViaMode && rSegs.length > 0) {
      routeViaMode = false;
      routeInfo(); gUpdateCross(); gTickHud(); return;
    }
    if (mode) { mode = null; uiState.gSnapRtIdx = null; uiState.gNavRulerMode = false; resetTools(); info.innerHTML = ''; $('ip').classList.remove('route-dock'); gUpdateCross(); gTickHud(); return; }
    if (uiState.gNavRulerMode) {
      uiState.gNavRulerMode = false;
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
      if (Date.now() < uiState.gTrkClearUntil) {
        uiState.gTrkClearUntil = 0; trkHideMap();
        if (me) { locLock = true; centerOnMe(map.getZoom(), true); }
        gUpdateCross(); gTickHud();
      } else { uiState.gTrkClearUntil = Date.now() + 3500; gTickHud(); }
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
    if (k === 'up') { uiState.gIdx = (uiState.gIdx - 1 + n) % n; gBeep(false); gMenuRender(); }
    else if (k === 'down') { uiState.gIdx = (uiState.gIdx + 1) % n; gBeep(false); gMenuRender(); }
    else if (k === 'ok' || k === 'right') { gBeep(true); gMenuActivate(); }
    else if (k === 'left') { gKey('back'); }
    return;
  }
  if (sbOpen) {
    const res = gSrItems(), cats = gQuickCatBtns();
    if (k === 'ok') {
      if (uiState.gSearchZone === 'cats') {
        const btn = cats[uiState.gCatIdx];
        if (btn) { gBeep(true); gQuickSearch(btn.dataset.term); }
      } else if (uiState.gSearchZone === 'kbd') {
        gBeep(true); gKbdPress();
      } else {
        const it = res[uiState.gSheetIdx];
        if (it) { gBeep(true); locLock = false; it.click(); $('sb').classList.remove('g-open'); gUpdateCross(); gTickHud(); }
        else { uiState.gSearchZone = uiState.gSearchPrevZone; gSearchRenderFocus(); }
      }
      return;
    }
    if (k === 'left' || k === 'right' || k === 'up' || k === 'down') {
      const nxt = HikeMath.stepGloveSearchNav(
        { zone: uiState.gSearchZone, prevZone: uiState.gSearchPrevZone, catIdx: uiState.gCatIdx, kr: uiState.gKr, kc: uiState.gKc, srIdx: uiState.gSheetIdx },
        k,
        { catCount: cats.length, catCols: 3, kbdRows: gKbdRows.length, kbdCols: gKbdCols, srCount: res.length }
      );
      uiState.gSearchZone = nxt.zone; uiState.gSearchPrevZone = nxt.prevZone; uiState.gCatIdx = nxt.catIdx; uiState.gKr = nxt.kr; uiState.gKc = nxt.kc; uiState.gSheetIdx = nxt.srIdx;
      gBeep(false);
      gSearchRenderFocus();
    }
    return;
  }
  if (shOpen) {
    if ($('sheet').style.display === 'block' && uiState.gWxOn) {
      wxHandleKey(k, fast);
      return;
    }
    if ($('sheet').style.display === 'block' && uiState.gRadOn && $('gNumKbd')) {
      if (k === 'left') { if (uiState.gRadR < 4) uiState.gRadC = (uiState.gRadC + 2) % 3; gBeep(false); gRadRender(); }
      else if (k === 'right') { if (uiState.gRadR < 4) uiState.gRadC = (uiState.gRadC + 1) % 3; gBeep(false); gRadRender(); }
      else if (k === 'up') { uiState.gRadR = (uiState.gRadR + 4) % 5; gBeep(false); gRadRender(); }
      else if (k === 'down') { uiState.gRadR = (uiState.gRadR + 1) % 5; gBeep(false); gRadRender(); }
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
      if (uiState.gMkKbdOn) {
        if (k === 'left') { uiState.gMkKc = (uiState.gMkKc + gKbdCols - 1) % gKbdCols; gBeep(false); gMkKbdRender(); }
        else if (k === 'right') { uiState.gMkKc = (uiState.gMkKc + 1) % gKbdCols; gBeep(false); gMkKbdRender(); }
        else if (k === 'up') { uiState.gMkKr = (uiState.gMkKr + gKbdRows.length - 1) % gKbdRows.length; gBeep(false); gMkKbdRender(); }
        else if (k === 'down') { uiState.gMkKr = (uiState.gMkKr + 1) % gKbdRows.length; gBeep(false); gMkKbdRender(); }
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
        if (btnsMk[uiState.gSheetIdx]) btnsMk[uiState.gSheetIdx].click();
        else markSave();
        return;
      }
      return;
    }
    if (k === 'up' || k === 'left') { gBeep(false); gSheetHighlight(-1); }
    else if (k === 'down' || k === 'right') { gBeep(false); gSheetHighlight(1); }
    else if (k === 'ok') {
      if (shItems[uiState.gSheetIdx]) { gBeep(true); shItems[uiState.gSheetIdx].click(); }
    }
    return;
  }
  if (calOn && !uiState.gObjPick) {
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
    else if (uiState.gSnapRtIdx !== null && rPts[uiState.gSnapRtIdx]) { gBeep(true); routePtDelAsk(uiState.gSnapRtIdx); }
    else if (uiState.gSnapAltIdx !== null) { gBeep(true); routePickAlt(uiState.gSnapAltIdx); }
    else if (uiState.gSnapRouteOpen && rSegs.length > 0) { gBeep(true); uiState.gSnapRouteOpen = false; routeDraw(); routeInfo(); }
    else if (gAimActive()) { gBeep(true); gPickCenter(); }
    else if (uiState.gSnapMk) { gBeep(true); markInfo(uiState.gSnapMk.id); }
    else if (uiState.gSnapTrk) { gBeep(true); trkCard(uiState.gSnapTrk); }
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
            uiState.gObjPick = false; pickCb = null; mode = null;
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
            uiState.gRotHintUntil = Date.now() + 2400;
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
            uiState.gSosHintUntil = Date.now() + 2600;
            gTickHud();
          }
          sDown = false;
          if (sLong) sBlockUntil = Math.max(sBlockUntil, Date.now() + 650);
        };
        const startS = () => {
          clearTimeout(sT); sT = 0; sLong = false; sDown = true;
          btn.classList.add('hold');
          uiState.gSosHintUntil = Date.now() + 1800;
          gTickHud();
          sT = setTimeout(() => {
            sLong = true; sDown = false; sT = 0;
            sBlockUntil = Date.now() + 1200;
            btn.classList.remove('hold');
            uiState.gSosHintUntil = 0;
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
          if (Date.now() >= uiState.gSosHintUntil) {
            gBeep(false);
            uiState.gSosHintUntil = Date.now() + 2600;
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
      if (!uiState.gTouchMode || !menuEl.classList.contains('on')) return;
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
      uiState.gSlideHoverIdx = -1;
      if (e.type === 'pointercancel') return;
      const res = HikeMath.resolveMenuSlideRelease({
        dx: cur.dx, dy: cur.dy, hoveredIdx: cur.idx, scrollable: cur.scrollable, moved: cur.moved
      });
      if (res.action === 'close') {
        uiState.gMenuSlideBlockUntil = Date.now() + 450;
        gKey('back');
      } else if (res.action === 'select' && cur.moved) {
        uiState.gMenuSlideBlockUntil = Date.now() + 450;
        uiState.gIdx = res.idx; gBeep(true); gMenuActivate();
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
    const tName = uiState.gObjPick ? 'OBJEKAT' : pickCb ? (uiState.gMarkMode ? 'MARKER' : 'TAČKA') : ({ measure: 'MJERI', bearing: (!me && bStart ? 'AZIMUT → B' : 'AZIMUT'), elev: 'VISINA', radius: rCenter ? 'RADIUS → RUB' : 'RADIUS → CENTAR', route: nextRt }[mode] || 'KRSTIĆ');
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
    } else if (mode === 'bearing' && !me && bStart) {
      txt.textContent = uiState.gTouchMode ? 'Pomjeri krstić + ✓ ili dodirni tačku B' : 'Pomjeri krstić na tačku B + OK';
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
function gStatusTap() {
  if (!oriOn && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission && $('gStatTag') && $('gStatTag').textContent === 'KOMPAS') {
    gBeep(true); compassListen(); gTickHud(); return;
  }
  if (typeof gRadProt !== 'undefined' && gRadProt && $('gStatTag') && $('gStatTag').textContent === 'RADIJUS') {
    gBeep(true); renderRadiusInfoCard(); gUpdateCross(); gTickHud(); return;
  }
  if (uiState.gSnapRtIdx !== null && rPts[uiState.gSnapRtIdx]) {
    gBeep(true); routePtDelAsk(uiState.gSnapRtIdx); return;
  }
  if (!gAimActive() && uiState.gSnapMk) {
    gBeep(true); markInfo(uiState.gSnapMk.id); return;
  }
  if (!gAimActive() && uiState.gSnapTrk) {
    gBeep(true); trkCard(uiState.gSnapTrk); return;
  }
  const dockOpen = $('ip').style.display === 'block' && $('ip').classList.contains('route-dock');
  if (mode === 'route' && rSegs.length > 0 && !dockOpen) {
    gBeep(true); routeInfo(); return;
  }
  gMenuToggle(true);
}

window.HikePlatform = HikePlatform;
Object.assign(window, {
  gSetTouchMode,
  gLocCycle,
  gApplyTheme,
  gSelectLayerById,
  gTouchToolTap,
  gBeep,
  gAimActive,
  gViewAtCross,
  gOverlayBlocksStatus,
  gSyncTouchBar,
  gUpdateCross,
  gTickHud,
  gStatusTap,
  gMkKbdToggle,
  gMkKbdTap,
  gRenKbdRender,
  gRenKbdToggle,
  gRenKbdTap,
  gSearchRenderFocus,
  gKbdRender,
  gKbdTap,
  gOpenSearch,
  gSheetHighlight,
  gOpenFolderMenu,
  gOpenLayersMenu,
  gMenuTap,
  gMenuRender,
  gMenuToggle,
  gMenuClose,
  gPanDir,
  gKey,
  gRadTap,
  trkHideMap,
  trkDelAsk,
  trkDelYes,
  gOpenWeather,
  wxPickSearch,
  wxSetModel,
  wxOnSearchInput,
  wxOnSearchKey,
  wxClearSearch,
  wxUseMyLoc,
  wxResetNow
});

initPlatform({ onMenuRender: () => gMenuRender() });
initUiLayers();
initSheetObservers();
