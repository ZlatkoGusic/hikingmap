// ViaPeak — 5-Day Weather Sheet Opener, Pointer/Touch Scrub Binding, Open-Meteo Fetch & Reverse Geocoding (Level 4)
import { uiState, WX_MODELS_UI, gWxPlaceCache, gCrossLatLng } from './state.js';
import { t, getLang, getAppAcceptLanguage } from '../core/i18n.js';
import { wxBuildSeries } from './weather-icons.js';
import {
  wxRenderChart,
  wxUpdateIndicator,
  wxSetIdx,
  wxStepHour,
  wxSyncFocusUi
} from './weather-chart.js';

let lastPlaceCtx = null;

export function getCachedWeatherSnapshot() {
  return {
    raw: uiState.gWxRaw || null,
    ll: uiState.gWxLastLL || null,
    fetchedAtMs: Number(uiState.gWxLastFetchMs) || 0
  };
}

export function wxBindChart() {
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

export async function wxFetch(lat, lon) {
  const notice = $('wxNotice');
  if (notice) { notice.className = 'wxNotice'; notice.textContent = t('wx.loading'); notice.style.display = 'block'; }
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
    if (!data || !data.hourly || !data.hourly.time) throw new Error(t('wx.emptyResp'));
    uiState.gWxRaw = { hourly: data.hourly, daily: data.daily || {}, offsetSec: data.utc_offset_seconds || 0 };
    uiState.gWxLastLL = { lat, lng: lon };
    uiState.gWxLastFetchMs = Date.now();
    const built = wxBuildSeries(uiState.gWxRaw.hourly, uiState.gWxRaw.daily, uiState.gWxRaw.offsetSec);
    uiState.gWxData = built.rows;
    wxRenderChart();
    wxSetIdx(uiState.gWxNowIdx, false, false);
    const wrapEl = $('wxWrap');
    if (wrapEl) wrapEl.scrollLeft = 0;
    wxSyncFocusUi();
  } catch (err) {
    if (reqId !== uiState.gWxReqId || !uiState.gWxOn) return;
    if (notice) {
      notice.className = 'wxNotice err';
      notice.textContent = t('wx.fetchErr');
      notice.style.display = 'block';
    }
  }
}

const WX_LOC_PIN_SVG =
  '<svg class="vp-wx-loc-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.4"/></svg>';

export async function wxResolvePlace(lat, lon, placeReqId, presetName) {
  const lang = getLang();
  const key = lang + ':' + lat.toFixed(3) + ',' + lon.toFixed(3);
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
    const txtEl = $('wxLocTxt');
    if (txtEl) {
      txtEl.textContent = label;
    } else {
      el.innerHTML = `${WX_LOC_PIN_SVG}<span id="wxLocTxt" class="vp-wx-loc-txt">${esc(label)}</span>`;
    }
    el.title = `${label} (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
  };
  if (gWxPlaceCache[key]) {
    applyText(gWxPlaceCache[key]);
    return;
  }
  const fetchT = (url, ms) => {
    const ctrl = new AbortController();
    const tmr = setTimeout(() => ctrl.abort(), ms || 4500);
    return fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } }).finally(() => clearTimeout(tmr));
  };
  let areaName = null;
  try {
    const accLang = encodeURIComponent(getAppAcceptLanguage());
    const r = await fetchT(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&zoom=14&addressdetails=1&accept-language=${accLang}`, 4500);
    if (r && r.ok) {
      const j = await r.json();
      areaName = HikeMath.formatWeatherPlaceName(j && j.address, null);
    }
  } catch (e) {}
  if (!areaName) {
    try {
      const r2 = await fetchT(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(5)}&longitude=${lon.toFixed(5)}&localityLanguage=${lang}`, 4500);
      if (r2 && r2.ok) {
        const j2 = await r2.json();
        areaName = HikeMath.formatWeatherPlaceName(null, j2);
      }
    } catch (e) {}
  }
  if (areaName) gWxPlaceCache[key] = areaName;
  applyText(areaName);
}

export function wxRefreshLang() {
  if (!uiState.gWxOn) return;
  const resetBtn = $('wxResetBtn');
  if (resetBtn) resetBtn.textContent = t('wx.resetNow');
  const modBox = $('wxModels');
  if (modBox) {
    modBox.setAttribute('aria-label', t('wx.modelsAria'));
    modBox.querySelectorAll('.wxModBtn').forEach((b) => {
      const m = WX_MODELS_UI.find(x => x.id === b.dataset.model);
      if (m) b.textContent = m.label;
    });
  }
  wxSyncFocusUi();
  if (uiState.gWxData && uiState.gWxData.length) {
    wxRenderChart();
    wxSetIdx(uiState.gWxIdx, false, false);
  } else {
    const sub = $('wxSubTitle');
    if (sub) sub.textContent = t('wx.curTemp');
  }
  if (lastPlaceCtx) {
    uiState.gWxPlaceReqId++;
    wxResolvePlace(lastPlaceCtx.lat, lastPlaceCtx.lng, uiState.gWxPlaceReqId, lastPlaceCtx.preset);
  }
}

export function gOpenWeather(targetPt = null, presetName = '') {
  if (calOn) calToggle(false);
  mode = null; pickCb = null; uiState.gObjPick = false;
  const pt = targetPt || me || gCrossLatLng();
  const cleanPreset = (presetName || '').trim();
  lastPlaceCtx = { lat: pt.lat, lng: pt.lng, preset: cleanPreset };
  const initPlace = cleanPreset || `${pt.lat.toFixed(3)}, ${pt.lng.toFixed(3)}`;
  uiState.gWxZone = 'chart';
  uiState.gWxModelFocus = Math.max(0, WX_MODELS_UI.findIndex(m => m.id === uiState.gWxModel));
  const modBtns = WX_MODELS_UI.map(m =>
    `<button type="button" class="wxModBtn${m.id === uiState.gWxModel ? ' active' : ''}" data-model="${m.id}" onclick="wxSetModel('${m.id}')">${esc(m.label)}</button>`
  ).join('');
  sheet(
    `<div class="wxTopBar">
      <div id="wxLoc" class="wxLoc">${WX_LOC_PIN_SVG}<span id="wxLocTxt" class="vp-wx-loc-txt">${esc(initPlace)}</span></div>
      <button type="button" id="wxResetBtn" class="wxResetBtn" onclick="wxResetNow()">${esc(t('wx.resetNow'))}</button>
    </div>
    <div class="wxHero">
      <div id="wxSubTitle" class="wxSubTitle">${esc(t('wx.curTemp'))}</div>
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
    <div id="wxModels" class="wxModels" role="group" aria-label="${esc(t('wx.modelsAria'))}">${modBtns}</div>
    <div id="wxGloveHint" class="wxGloveHint">${esc(t('wx.hintChart'))}</div>`
  );
  uiState.gWxOn = true;
  $('sheet').classList.add('wx-sheet');
  wxBindChart();
  wxSyncFocusUi();
  uiState.gWxPlaceReqId++;
  wxResolvePlace(pt.lat, pt.lng, uiState.gWxPlaceReqId, cleanPreset);
  const sameSpot = uiState.gWxRaw && uiState.gWxLastLL && dist(uiState.gWxLastLL, pt) < 350 && (Date.now() - uiState.gWxLastFetchMs) < 15 * 60 * 1000;
  if (sameSpot) {
    const built = wxBuildSeries(uiState.gWxRaw.hourly, uiState.gWxRaw.daily, uiState.gWxRaw.offsetSec);
    uiState.gWxData = built.rows;
    wxRenderChart();
    wxSetIdx(uiState.gWxNowIdx, false, false);
    const wrapEl = $('wxWrap');
    if (wrapEl) wrapEl.scrollLeft = 0;
  } else {
    wxFetch(pt.lat, pt.lng);
  }
}
