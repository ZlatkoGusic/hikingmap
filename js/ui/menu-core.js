// ViaPeak — Menu Rendering, Navigation, Theme & Status Tap
import { coreState } from '../core/state.js';
import { t, onLangChange } from '../core/i18n.js';
import { uiState, gBeep, gAimActive, gCrossLatLng, gClearMenuPin } from './state.js';
import { gUpdateCross } from './hud-bar.js';
import { gMenuClose, gTickHud } from './hud.js';
import { trkCard } from './radius-tracks.js';
import { wxRenderChart } from './weather-chart.js';
import { gCurMenu } from './menu-items.js';

let themeInitDone = false;
let _onToggleTouchAccount = null;
let _onCloseAccountSheet = null;

export function bindMenuCoreHandlers({ onToggleTouchAccount, onCloseAccountSheet } = {}) {
  _onToggleTouchAccount = typeof onToggleTouchAccount === 'function' ? onToggleTouchAccount : null;
  _onCloseAccountSheet = typeof onCloseAccountSheet === 'function' ? onCloseAccountSheet : null;
}

function prepMenuOpen(stashPlannedRoute = false) {
  if (uiState.gAccountOpen && _onCloseAccountSheet) _onCloseAccountSheet(false);
  gClearMenuPin();
  uiState.gRotHintUntil = 0; uiState.gSosHintUntil = 0;
  uiState.gObjPick = false;
  sheet(); closeSearch();
  if (typeof gCloseMarkerTool === 'function') gCloseMarkerTool();
  if (stashPlannedRoute) {
    const rpSnap = typeof gGetPlannedRouteSnapshot === 'function' ? gGetPlannedRouteSnapshot() : null;
    if (rpSnap && rpSnap.active && rpSnap.waypoints && rpSnap.waypoints.length >= 2 && coreState.returnZoneApi) {
      coreState.returnZoneApi.stashRouteSnap(rpSnap);
    }
  }
  if (typeof gCloseRoutePlanTool === 'function') gCloseRoutePlanTool();
  if (coreState.returnZoneApi && coreState.returnZoneApi.isCardOpen()) coreState.returnZoneApi.close();
  info.innerHTML = ''; prof.style.display = 'none'; $('ip').style.display = 'none'; $('ip').classList.remove('route-dock');
  if (calOn) calToggle(false);
}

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
  if ($('gMenu') && $('gMenu').classList.contains('on')) gMenuRender();
}

export function gOpenFolderMenu() {
  gBeep(true);
  const el = $('gMenu');
  if (el && el.classList.contains('on') && uiState.gStack.length && uiState.gStack[uiState.gStack.length - 1].id === 'folder') {
    gMenuClose();
    return;
  }
  prepMenuOpen(false);
  uiState.gStack = [{ id: 'folder', titleKey: 'menu.titleFolder', title: t('menu.titleFolder'), prevIdx: 0, root: true }];
  uiState.gIdx = 0;
  el.classList.add('on');
  gMenuRender(); gUpdateCross(); gTickHud();
}

export function gOpenLayersMenu() {
  gBeep(true);
  const el = $('gMenu');
  if (el && el.classList.contains('on') && uiState.gStack.length && uiState.gStack[uiState.gStack.length - 1].id === 'layers') {
    gMenuClose();
    return;
  }
  prepMenuOpen(false);
  uiState.gStack = [{ id: 'layers', titleKey: 'menu.titleLayers', title: t('menu.titleLayers'), prevIdx: 0, root: true }];
  uiState.gIdx = uiState.gLayIdx;
  el.classList.add('on');
  gMenuRender(); gUpdateCross(); gTickHud();
}

export function gOpenCrossMenu(frozenPt = null) {
  const freshDown = !frozenPt && uiState.gLastOkDownPt && (Date.now() - uiState.gLastOkDownPt.t < 800) ? uiState.gLastOkDownPt.pt : null;
  uiState.gLastOkDownPt = null;
  const locked = HikeMath.resolveFrozenMenuPoint(frozenPt || freshDown, gCrossLatLng()) || gCrossLatLng();
  prepMenuOpen(true);
  uiState.gMenuCrossPt = L.latLng(locked.lat, locked.lng);
  uiState.gMenuPinMk = L.circleMarker(uiState.gMenuCrossPt, {
    radius: 8, color: '#ffffff', weight: 2.5, fillColor: '#f0622b', fillOpacity: 0.95, interactive: false
  }).addTo(map);
  uiState.gStack = [{ id: 'cross', titleKey: 'menu.titleCross', title: t('menu.titleCross'), prevIdx: 0, pt: uiState.gMenuCrossPt, root: true }];
  uiState.gIdx = 0;
  $('gMenu').classList.add('on', 'cross-menu');
  gMenuRender(); gUpdateCross(); gTickHud();
}

export function gToggleCrossMenu() {
  const el = $('gMenu');
  if (el && el.classList.contains('on') && uiState.gStack.length && uiState.gStack[uiState.gStack.length - 1].id === 'cross') {
    gBeep(false); gMenuClose(); return;
  }
  gBeep(true);
  gOpenCrossMenu();
}

export function gOpenCalRootMenu() {
  if (uiState.gAccountOpen && _onCloseAccountSheet) _onCloseAccountSheet(false);
  gClearMenuPin();
  uiState.gStack = [{ id: 'cal', titleKey: 'menu.titleCal', title: t('menu.titleCal'), prevIdx: 0, root: true }];
  uiState.gIdx = 0; uiState.gObjPick = false; sheet(); closeSearch();
  $('gMenu').classList.add('on'); gMenuRender(true); gUpdateCross(); gTickHud();
}

export function gMenuTap(i) {
  if (Date.now() < uiState.gMenuSlideBlockUntil) return;
  uiState.gIdx = i; gBeep(true); gMenuActivate();
}

export function gMenuSetSlideIdx(idx, silent = false) {
  const list = $('gMenuList'); if (!list) return;
  const rows = list.querySelectorAll('.gItem');
  let matched = false;
  rows.forEach((el) => {
    const raw = el.dataset.i ?? el.dataset.idx;
    const itemIdx = raw != null && raw !== '' ? Number(raw) : -1;
    const active = idx >= 0 && itemIdx === idx;
    if (active) matched = true;
    el.classList.toggle('slide-hot', active);
    if (!uiState.gTouchMode) el.classList.toggle('sel', active);
    else el.classList.remove('sel');
  });
  const valid = matched ? idx : -1;
  if (valid >= 0) {
    if (!silent && uiState.gSlideHoverIdx !== valid) gBeep(false);
    uiState.gSlideHoverIdx = valid;
    uiState.gIdx = valid;
    $('gMenuPos').textContent = (valid + 1) + '/' + rows.length;
  } else {
    uiState.gSlideHoverIdx = -1;
  }
}

export function gMenuRender(resetScroll = false) {
  const m = gCurMenu(), list = $('gMenuList'), menuEl = $('gMenu');
  const menuKey = uiState.gStack.map(s => s.id).join('/') || 'main';
  const changedMenu = resetScroll || menuKey !== uiState.gLastMenuKey;
  uiState.gLastMenuKey = menuKey;
  if (uiState.gIdx >= m.items.length) uiState.gIdx = Math.max(0, m.items.length - 1);
  if (menuEl) menuEl.classList.toggle('cross-menu', m.id === 'cross');
  $('gMenuTitle').textContent = m.title;
  if ($('gMenuSub')) $('gMenuSub').textContent = m.sub || '';
  $('gMenuPos').textContent = (uiState.gIdx + 1) + '/' + m.items.length;
  if ($('gMenuBackBtn')) $('gMenuBackBtn').classList.toggle('hide', HikeMath.resolveMenuBackAction(uiState.gStack) !== 'pop');
  if ($('gMenuFt')) {
    $('gMenuFt').innerHTML = uiState.gTouchMode
      ? '<span>' + t('shell.menuFootTouch') + '</span><span>' + t('shell.menuFootClose') + '</span>'
      : '<span>' + t('shell.menuFootGlove') + '</span><span>' + t('shell.menuFootGloveExit') + '</span>';
  }
  list.classList.remove('is-sliding');
  uiState.gSlideHoverIdx = -1;
  const isTouchCross = m.id === 'cross' && document.body.classList.contains('g-touch');
  if (isTouchCross) {
    let lastGrp = '';
    list.innerHTML = m.items.map((it, i) => {
      const grpHtml = it.grp && it.grp !== lastGrp ? (lastGrp = it.grp, '<div class="cm-grp" aria-hidden="true">' + it.grp + '</div>') : '';
      const icoHtml = it.ico ? '<span class="mIco tone-' + (it.tone || 'slate') + '">' + gIco(it.ico) + '</span>' : '';
      const cls = 'gItem cm-s' + (it.span || 2) + (it.prio ? ' cm-' + it.prio : '') + (it.cls ? ' ' + it.cls : '');
      return grpHtml + '<div class="' + cls + '" data-i="' + i + '" data-idx="' + i + '" onclick="gMenuTap(' + i + ')">' +
        icoHtml + '<div class="gItemTxt"><span>' + it.t + '</span></div></div>';
    }).join('');
  } else {
    list.innerHTML = m.items.map((it, i) => {
      const icoHtml = it.ico ? '<span class="mIco tone-' + (it.tone || 'slate') + '">' + gIco(it.ico) + '</span>' : '';
      const arrHtml = it.sub ? '<span class="mArr">' + gIco('chevron', 'sm') + '</span>' : '';
      const isSel = !uiState.gTouchMode && i === uiState.gIdx;
      return '<div class="gItem' + (it.cls ? ' ' + it.cls : '') + (isSel ? ' sel' : '') + '" data-i="' + i + '" data-idx="' + i + '" onclick="gMenuTap(' + i + ')">' +
        icoHtml + '<div class="gItemTxt"><span>' + it.t + '</span><small>' + (it.s || '') + '</small></div>' + arrHtml + '</div>';
    }).join('');
  }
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

export function gMenuToggle(force) {
  if (uiState.gTouchMode && _onToggleTouchAccount) { _onToggleTouchAccount(force); return; }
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
    prepMenuOpen(false);
    const curPt = gCrossLatLng();
    uiState.gMenuCrossPt = L.latLng(curPt.lat, curPt.lng);
    uiState.gStack = []; uiState.gIdx = 0;
    token++;
    el.classList.add('on'); gMenuRender(true);
  } else { el.classList.remove('on'); el.classList.remove('cross-menu'); uiState.gStack = []; uiState.gLastMenuKey = ''; gClearMenuPin(); }
  gUpdateCross();
  gTickHud();
}

export function gMenuActivate() {
  const it = gCurMenu().items[uiState.gIdx]; if (!it) return;
  if (it.sub) {
    const titleKey = it.sub === 'theme' ? 'menu.titleTheme' : (it.titleKey || '');
    uiState.gStack.push({ id: it.sub, titleKey, title: titleKey ? t(titleKey) : it.t, prevIdx: uiState.gIdx });
    uiState.gIdx = 0; gMenuRender(true);
  } else if (it.fn) it.fn();
}

export function gStatusTap() {
  const tagEl = $('gStatTag');
  const tagKey = tagEl && tagEl.dataset ? tagEl.dataset.tagKey : '';
  if (!oriOn && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission && tagKey === 'compass') {
    gBeep(true); compassListen(); gTickHud(); return;
  }
  if (typeof gRadProt !== 'undefined' && gRadProt && tagKey === 'radius') {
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

onLangChange(() => {
  if (typeof $ === 'function' && $('gMenu') && $('gMenu').classList.contains('on')) gMenuRender(false);
});
