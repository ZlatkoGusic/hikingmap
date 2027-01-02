// ViaPeak — 5-Day Weather Meteogram Controller, Indicator, Scroll, Model Switch & Glove Key Nav (Level 3)
import { uiState, WX_MODELS_UI, WX_DAYS_SHORT, gBeep } from './state.js';
import { t, getLang } from '../core/i18n.js';
import { wxShiftDate, wxParseTime, wxHeroIconSvg, wxBuildSeries } from './weather-icons.js';
import {
  wxDrawNightAndWindBands,
  wxDrawTempAndCloudLayers,
  wxDrawPrecipAndPressure,
  wxDrawDayColumnsAndNow
} from './weather-chart-layers.js';

export function wxRenderChart() {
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
  const isSun = document.body.classList.contains('g-sun');
  const palette = {
    isDay: isDay || isSun,
    colMain: isSun ? '#000000' : (isDay ? '#141615' : '#ECEAE4'),
    colSub: isSun ? '#111111' : (isDay ? '#5C625E' : '#929994'),
    colLine: isSun ? '#111111' : (isDay ? '#D2CCC0' : '#2A302D'),
    colNight: isSun ? '#EBEBEB' : (isDay ? '#E5E1D8' : '#101211'),
    colNightOp: isSun ? '0.65' : (isDay ? '0.52' : '0.62'),
    colWindBg: isSun ? '#EBEBEB' : (isDay ? '#F2EFE9' : '#1C211E'),
    colHalo: isSun ? '#FFFFFF' : (isDay ? '#FAF8F4' : '#1A1E1C'),
    colPress: isSun ? '#000000' : (isDay ? '#163C32' : '#93C5FD'),
    colTempStroke: isSun ? '#CC3300' : (isDay ? '#D94E1F' : '#FBBF24'),
    colRainTxt: isSun ? '#000000' : (isDay ? '#1D4ED8' : '#60A5FA'),
    colSnowTxt: isSun ? '#000000' : (isDay ? '#0284C7' : '#22D3EE')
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
        ? t('wx.aladinNoCov')
        : t('wx.noModelData');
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

export function wxUpdateIndicator(idx, fullLine) {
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

export function wxScrollTo(idx, smooth) {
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

export function wxSetIdx(idx, scrollChart, smooth) {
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
      const dd = String(dN).padStart(2, '0'), mm = String(mN).padStart(2, '0');
      titleEl.textContent = isNow
        ? t('wx.curTemp')
        : (getLang() === 'en' ? `${dayS}, ${dd}/${mm} • ${p.vreme}` : `${dayS}, ${dd}.${mm}. • ${p.vreme}h`);
    }
    if (resetEl) resetEl.classList.toggle('on', !isNow);
    if (tempEl) tempEl.textContent = p.hasData && p.temp !== null ? `${p.temp} °C` : '-- °C';
    if (iconEl) iconEl.innerHTML = p.hasData ? wxHeroIconSvg(p.picto, p.jeMrak, p.mm) : '';
  }
  wxUpdateIndicator(idx, uiState.gWxActiveLine);
  if (scrollChart) wxScrollTo(idx, smooth);
}

export function wxResetNow() {
  uiState.gWxActiveLine = false;
  wxSetIdx(uiState.gWxNowIdx, true, true);
}

export function wxStepHour(delta) {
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

export function wxSyncFocusUi() {
  const wrap = $('wxWrap'), hint = $('wxGloveHint');
  if (wrap) wrap.classList.toggle('wxFocus', !uiState.gTouchMode && uiState.gWxZone === 'chart');
  const btns = document.querySelectorAll('#wxModels .wxModBtn');
  btns.forEach((b, i) => {
    b.classList.toggle('active', b.dataset.model === uiState.gWxModel);
    b.classList.toggle('wxFocus', !uiState.gTouchMode && uiState.gWxZone === 'models' && i === uiState.gWxModelFocus);
  });
  if (hint) {
    hint.textContent = uiState.gWxZone === 'chart'
      ? t('wx.hintChart')
      : t('wx.hintModels');
  }
}

export function wxSetModel(modelId) {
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

export function wxHandleKey(k, fast) {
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
