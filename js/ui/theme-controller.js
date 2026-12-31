// ViaPeak — Theme Initialization & Runtime Theme Application (split from menu-core.js)
import { coreState } from '../core/state.js';
import { uiState } from './state.js';
import { wxRenderChart } from './weather-chart.js';

let themeInitDone = false;

function getSystemPrefersDark() {
  return Boolean(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

export function initTheme() {
  if (themeInitDone) return;
  themeInitDone = true;
  try {
    const saved = localStorage.getItem('hike_theme');
    const pref = (typeof HikeMath !== 'undefined' && typeof HikeMath.resolveThemePref === 'function')
      ? HikeMath.resolveThemePref(saved)
      : (saved === 'auto' || saved === 'night' ? saved : 'day');
    uiState.gThemePref = pref;
    uiState.gThemeId = (typeof HikeMath !== 'undefined' && typeof HikeMath.resolveInitialThemeId === 'function')
      ? HikeMath.resolveInitialThemeId(saved, getSystemPrefersDark())
      : (pref === 'auto' ? (getSystemPrefersDark() ? 'night' : 'day') : pref);
  } catch (e) {
    uiState.gThemePref = 'day';
    uiState.gThemeId = 'day';
  }
  try {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onSysChange = () => {
        if (uiState.gThemePref === 'auto') gApplyTheme('auto', false);
      };
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onSysChange);
      else if (typeof mq.addListener === 'function') mq.addListener(onSysChange);
    }
  } catch (e) {}
}

export function gApplyTheme(id, save = true) {
  const raw = String(id ?? '').trim().toLowerCase();
  let pref = uiState.gThemePref || 'day';
  if (save || raw === 'auto') {
    pref = (raw === 'auto' || raw === 'night' || raw === 'day') ? raw : 'day';
    uiState.gThemePref = pref;
  }
  const effectiveId = pref === 'auto'
    ? (getSystemPrefersDark() ? 'night' : 'day')
    : (save ? pref : (raw === 'night' || raw === 'day' ? raw : pref));
  const th = HikeMath.resolveAppTheme(effectiveId);
  uiState.gThemeId = th.id;
  document.body.dataset.theme = th.id;
  document.body.classList.toggle('g-night', th.id === 'night');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', th.themeColor);
  const iosMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (iosMeta) iosMeta.setAttribute('content', th.id === 'night' ? 'black-translucent' : 'default');
  if (save) { try { localStorage.setItem('hike_theme', pref); } catch (e) {} }
  if (typeof map !== 'undefined' && map && typeof map.setTheme === 'function') {
    map.setTheme(th.id);
  }
  if (uiState.gWxOn && uiState.gWxRaw && typeof wxRenderChart === 'function') wxRenderChart();
  if (typeof lastProfData !== 'undefined' && lastProfData && prof && prof.style.display === 'block' && typeof drawProfile === 'function') {
    drawProfile(lastProfData.el, lastProfData.totalDistM);
  }
  if (typeof gHorizOn !== 'undefined' && gHorizOn && typeof gHorizDraw === 'function') gHorizDraw(false);
  if (typeof gTerrain3dRedrawTheme === 'function') gTerrain3dRedrawTheme();
  if (typeof gRedrawBearingOverlay === 'function') gRedrawBearingOverlay();
  if (typeof gRedrawPointInfoPin === 'function') gRedrawPointInfoPin();
  if (typeof gRedrawMeasureOverlay === 'function') gRedrawMeasureOverlay();
  if (typeof gRedrawRadiusOverlay === 'function') gRedrawRadiusOverlay();
  if (typeof gRedrawMarkerLayer === 'function') gRedrawMarkerLayer();
  if (typeof gRedrawRoutePlanOverlay === 'function') gRedrawRoutePlanOverlay();
  if (coreState.returnZoneApi) coreState.returnZoneApi.redraw();
  if ($('gMenu') && $('gMenu').classList.contains('on') && typeof gMenuRender === 'function') gMenuRender();
}
