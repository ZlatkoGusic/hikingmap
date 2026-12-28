// ViaPeak — Menu Items Catalog & Builders (Level 5: depends on state, platform, layers, hud-bar, hud, radius-tracks, keyboards, touch-mode, menu-cross)
import { uiState, gLayers, gDispNames, gCrossLatLng } from './state.js';
import { HikePlatform, gOpenInstallApp } from './platform.js';
import { gSelectLayerById, gIsHikingTrailsHighlighted, gToggleHikingTrails } from './layers.js';
import { gUpdateCross } from './hud-bar.js';
import { gMenuClose, gTickHud } from './hud.js';
import { gOpenRadius } from './radius-tracks.js';
import { gOpenSearch } from './keyboards.js';
import { gSetTouchMode } from './touch-mode.js';
import { isTouchCrossUi, getCrossMeta, gCrossSubItems } from './menu-cross.js';
import { t } from '../core/i18n.js';

let onMenuRender = () => {};
let onApplyTheme = () => {};

export function bindMenuItemsHandlers(handlers = {}) {
  if (typeof handlers.onMenuRender === 'function') onMenuRender = handlers.onMenuRender;
  if (typeof handlers.onApplyTheme === 'function') onApplyTheme = handlers.onApplyTheme;
}

function getRouteProfLabel() {
  const key = 'prof.' + rtProfVal;
  const translated = t(key);
  if (translated !== key) return translated;
  return HikeMath.getRouteProfile(rtProfVal).short;
}

export function gRecMenuItems() {
  if (!rec) return [];
  const dTxt = fmtD(stats(rec.pts).d), tTxt = fmtT(recElapsed()), col = recColor();
  return [
    { ico: 'stop', tone: 'red', t: t('menu.recStop'), s: dTxt + ' · ' + tTxt, cls: 'recStop', fn: () => { gMenuClose(true); recAskStop(); } },
    { ico: rec.paused ? 'play' : 'pause', tone: 'amber', t: rec.paused ? t('menu.recResume') : t('menu.recPause'), s: t(rec.paused ? 'menu.recPausedSub' : 'menu.recActiveSub', { dist: dTxt }), cls: 'recAct', fn: () => { recTogglePause(); onMenuRender(); } },
    { ico: 'x', tone: 'red', t: t('menu.recDiscard'), s: t('menu.recDiscardSub'), cls: 'recAct', fn: () => { gMenuClose(true); recAskDiscard(); } },
    { ico: 'circleDot', tone: 'slate', t: '<span class="recSw" style="background:' + col.hex + '"></span>' + t('menu.recColor', { name: col.name }), s: t('menu.recColorSub'), cls: 'recAct', fn: () => { recNextColor(); onMenuRender(); } }
  ];
}

export function gMarkMenuItems() {
  if (!uiState.gMarkMode) return [];
  const items = [];
  if (uiState.gMarkDraftPaused && mkDraft) {
    items.push({ ico: 'check', tone: 'green', t: t('menu.mkResume'), s: mkDraft.name ? '“' + mkDraft.name + '”' : t('menu.mkResumeSub'), cls: 'mkAct', fn: () => { gMenuClose(); markForm(mkDraft); } });
    items.push({ ico: 'pin', tone: 'amber', t: t('menu.mkReposition'), s: uiState.gTouchMode ? t('menu.mkRepositionTouch') : t('menu.mkRepositionGlove'), cls: 'mkAct', fn: () => { gMenuClose(); locLock = false; markPick(); } });
  } else {
    const mp = HikeMath.resolveFrozenMenuPoint(uiState.gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
    items.push({ ico: 'pin', tone: 'amber', t: t('menu.mkDropCross'), s: fmtLL(mp), cls: 'mkAct', fn: () => {
        gMenuClose(); pickCb = null;
        const nm = gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : '';
        markForm({ lat: mp.lat, lng: mp.lng, name: nm });
      } });
    items.push({ ico: 'target', tone: 'green', t: t('menu.mkDropMe'), s: me ? fmtLL(me) : t('menu.mkMapCenter'), cls: 'mkAct', fn: () => { gMenuClose(); pickCb = null; markHere(); } });
  }
  items.push({ ico: 'list', tone: 'slate', t: t('menu.mkListCount', { n: MK.length }), s: t('menu.mkListSub'), cls: 'mkAct', fn: () => { gMenuClose(true); markList(); } });
  if (MK.length) items.push({ ico: 'download', tone: 'sky', t: t('menu.mkExportGpx'), s: t('menu.mkPointsCount', { n: MK.length }), cls: 'mkAct', fn: () => { gMenuClose(); exportMarks(); } });
  items.push({ ico: 'x', tone: 'red', t: t('menu.mkExit'), s: t('menu.mkExitSub'), cls: 'toolExit', fn: () => { uiState.gMarkMode = false; uiState.gMarkDraftPaused = false; mkDraft = null; pickCb = null; gMenuClose(); gUpdateCross(); gTickHud(); } });
  return items;
}

export function gMainItems() {
  const list = [];
  if (uiState.gMarkMode) list.push(...gMarkMenuItems());
  const actTool = (calOn || uiState.gObjPick) ? t('tool.name.cal')
    : ((!uiState.gMarkMode && !!pickCb) ? t('tool.name.pick') : (mode ? (t('tool.name.' + mode) !== 'tool.name.' + mode ? t('tool.name.' + mode) : mode) : ''));
  if (actTool) {
    if (mode === 'route' && rSegs.length > 0) {
      list.push({ ico: 'list', tone: 'green', t: t('menu.rtOpts'), s: fmtD(rSegs.reduce((a, s) => a + s.d, 0)) + ' · ' + t('menu.mkPointsCount', { n: rPts.length }), cls: 'mkAct', fn: () => {
          gMenuClose(); routeInfo(); gUpdateCross(); gTickHud();
        } });
    }
    list.push({ ico: 'x', tone: 'red', t: t('menu.toolClose', { tool: actTool }), s: t('menu.toolCloseSub'), cls: 'toolExit', fn: () => {
        mode = null; pickCb = null; uiState.gObjPick = false; if (calOn) calToggle(false);
        resetTools(); info.innerHTML = ''; $('ip').classList.remove('route-dock');
        gMenuClose(); gUpdateCross(); gTickHud();
      } });
  }
  if (navT) {
    list.push({ ico: 'stop', tone: 'red', t: t('menu.navStop'), s: navT.name || t('menu.navActiveSub'), cls: 'toolExit', fn: () => { uiState.gReturnMenu = { stack: uiState.gStack.slice(), idx: uiState.gIdx }; gMenuClose(); navAskStop(); } });
    if (navT.rt) {
      list.push({ ico: navSoundOn ? 'volume' : 'mute', tone: 'sky', t: navSoundOn ? t('menu.navSoundOn') : t('menu.navSoundOff'), s: t('menu.navSoundSub'), fn: () => { toggleNavSound(); onMenuRender(); } });
    }
  }
  if (rec) list.push(...gRecMenuItems());
  const layNm = gLayers[uiState.gLayIdx].name;
  list.push(
    { ico: 'locate', tone: 'green', t: t('menu.myLoc'), s: me ? fmtLL(me) : t('menu.myLocWait'), fn: () => { gMenuClose(); locGo(); gUpdateCross(); gTickHud(); } },
    { ico: 'search', tone: 'sky', t: t('menu.search'), s: t('menu.searchSub'), fn: () => { gMenuClose(); gOpenSearch(); } },
    { ico: 'route', tone: 'green', t: t('menu.routesGpx'), s: rec ? t('menu.routesRecSub') : t('menu.routesPlanSub'), sub: 'routes', titleKey: 'menu.routesGpx' },
    { ico: 'pin', tone: 'amber', t: t('menu.markers'), s: t('menu.markersCountSub', { n: MK.length }), sub: 'marks', titleKey: 'menu.markers' },
    { ico: 'ruler', tone: 'sky', t: t('menu.measure'), s: t('menu.measureSub'), sub: 'measure', titleKey: 'menu.measure' },
    { ico: 'mountain', tone: 'green', t: t('menu.horizon'), s: t('menu.horizonSub'), fn: () => { gMenuClose(true); gOpenHorizon(); } },
    { ico: 'sunset', tone: 'amber', t: t('menu.sunset'), s: t('menu.sunsetSub'), fn: () => { gMenuClose(true); sunOpen(0); } },
    { ico: 'settings', tone: 'slate', t: t('menu.settings'), s: t(uiState.gTouchMode ? 'menu.settingsSub' : 'menu.settingsSubGlove', { layer: layNm }), sub: 'tools', titleKey: 'menu.settings' }
  );
  if (!HikePlatform.isStandalone && !HikePlatform.isNative) {
    list.push({
      ico: 'smartphone', tone: 'green', t: t('menu.install'),
      s: HikePlatform.canPrompt ? t('menu.installPrompt') : (HikePlatform.isIOS ? t('menu.installIos') : t('menu.installPwa')),
      fn: () => { gMenuClose(); gOpenInstallApp(); }
    });
  }
  if (uiState.gTouchMode) {
    list.push({ ico: 'alert', tone: 'red', t: t('menu.sos'), s: t('menu.sosSub'), cls: 'sosAct', fn: () => { gMenuClose(); sosOpen(); } });
  }
  return list;
}

export function gSubItems(id) {
  if (id === 'folder') {
    return [
      { ico: 'globe', tone: 'sky', t: t('menu.offlineMaps'), s: offMenuSubtitle(), fn: () => { gMenuClose(true); offOpen(); } },
      { ico: 'pin', tone: 'amber', t: t('menu.mkList'), s: t('menu.markersCountSub', { n: MK.length }), fn: () => { gMenuClose(true); markList(); } },
      { ico: 'route', tone: 'green', t: t('menu.savedRoutes'), s: t('menu.savedRoutesSub'), fn: () => { gMenuClose(true); tracksOpen(); } },
      { ico: 'upload', tone: 'slate', t: t('menu.importGpx'), s: t('menu.importGpxSub'), fn: () => { gMenuClose(); $('gpxIn').click(); } }
    ];
  }
  if (id === 'cross') return gCrossSubItems();
  if (id === 'measure') {
    const rSnap = typeof gGetRadiusSnapshot === 'function' ? gGetRadiusSnapshot() : null;
    const rAct = Boolean(rSnap && rSnap.active && rSnap.metrics);
    return [
      { ico: 'ruler', tone: 'sky', t: t('menu.mMeasure'), s: uiState.gTouchMode ? t('menu.mMeasureTouch') : t('menu.mMeasureGlove'), fn: () => { gMenuClose(); locLock = false; setMode('measure', true); prof.style.display = 'none'; if (typeof gOpenMeasureStandby === 'function') gOpenMeasureStandby(); else info.innerHTML = ''; gUpdateCross(); gTickHud(); } },
      { ico: 'compass', tone: 'sky', t: t('menu.crossShortAzimuth'), s: me ? t('menu.mAzGpsSub') : t('menu.mAzAbSub'), fn: () => { gMenuClose(); locLock = false; setMode('bearing', true); prof.style.display = 'none'; if (typeof gOpenBearingStandby === 'function') gOpenBearingStandby(); else info.innerHTML = ''; gUpdateCross(); gTickHud(); } },
      { ico: 'mountain', tone: 'green', t: t('menu.crossShortInfo'), s: uiState.gTouchMode ? t('menu.mInfoTouch') : t('menu.mInfoGlove'), fn: () => { gMenuClose(); locLock = false; setMode('elev', true); info.innerHTML = ''; prof.style.display = 'none'; gUpdateCross(); gTickHud(); } },
      { ico: 'circleDot', tone: 'amber', t: t('menu.crossShortRadius') + (rAct ? ' · ' + rSnap.metrics.radiusText : ''), s: rAct ? (rSnap.originMode === 'gps' ? t('menu.mRadGps') : t('menu.mRadMan')) : t('menu.crossRadSub'), fn: () => { gMenuClose(); gOpenRadius(); } },
      { ico: 'sliders', tone: 'slate', t: t('menu.rtProf', { prof: getRouteProfLabel() }), s: t('menu.rtProfSub'), fn: () => { rtProfNext(false); onMenuRender(); } },
      { ico: 'route', tone: 'green', t: t('menu.rtPlan'), s: t('menu.rtPlanSub'), fn: () => { gMenuClose(); locLock = false; if (typeof gOpenRoutePlan === 'function') gOpenRoutePlan(); } }
    ];
  }
  if (id === 'cal') {
    const sky = gSkyOpts();
    const skySub = sky.opts.length ? (sky.isDay ? t('menu.calSkyDay') : t('menu.calSkyNight')) + sky.opts.map(o => o.lbl).join(' / ') : t('menu.calSkyClear');
    const remOn = typeof gCalPillHidePerm === 'undefined' ? true : !gCalPillHidePerm;
    return [
      { ico: 'nav', tone: 'green', t: t('menu.calHeading') + (mapRot ? ' ✓' : ''), s: t('menu.calHeadingSub'), fn: () => { compassListen(); setMapRot(true); onMenuRender(); gTickHud(); } },
      { ico: 'compass', tone: 'sky', t: t('menu.calNorth') + (!mapRot ? ' ✓' : ''), s: t('menu.calNorthSub'), fn: () => { if (typeof gAlignNorth === 'function') gAlignNorth(); else setMapRot(false); onMenuRender(); gTickHud(); } },
      { ico: 'sliders', tone: 'slate', t: t('menu.calStd'), s: t('menu.calStdSub'), fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); gUpdateCross(); } },
      { ico: 'footprints', tone: 'green', t: t('menu.calWalk'), s: t('menu.calWalkSub'), fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calWalk(), 80); } },
      { ico: 'target', tone: 'amber', t: t('menu.calObj'), s: t('menu.calObjSub'), fn: () => {
          gMenuClose(); uiState.gObjPick = true; calToggle(true); locLock = false;
          $('calHint').textContent = t('menu.calObjHint');
          gUpdateCross(); gTickHud();
        } },
      { ico: 'sun', tone: 'amber', t: t('menu.calSky'), s: skySub, fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calSky(0), 80); } },
      { ico: 'bell', tone: 'sky', t: t('menu.calReminder', { val: remOn ? t('menu.yes') : t('menu.no') }), s: t('menu.calReminderSub'), fn: () => { if (typeof gToggleCalPillReminder === 'function') gToggleCalPillReminder(); onMenuRender(); } },
      { ico: 'settings', tone: 'slate', t: t('menu.calAdv'), s: t('menu.calAdvSub'), sub: 'cal_adv', titleKey: 'menu.calAdv' }
    ];
  }
  if (id === 'cal_adv') {
    const sky = gSkyOpts();
    const skySub = sky.opts.length ? (sky.isDay ? t('menu.calSkyDay') : t('menu.calSkyNight')) + sky.opts.map(o => o.lbl).join(' / ') : t('menu.calSkyNone');
    return [
      { ico: 'sun', tone: 'amber', t: t('menu.calCelestial'), s: skySub, fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calSky(0), 80); } },
      { ico: 'footprints', tone: 'green', t: t('menu.calWalk'), s: t('menu.calWalkShort'), fn: () => { gMenuClose(); uiState.gObjPick = false; calToggle(true); setTimeout(() => calWalk(), 80); } },
      { ico: 'compass', tone: 'sky', t: t('menu.calDecl', { val: declOn ? '✓' : '✗' }), s: (declDeg >= 0 ? '+' : '−') + Math.abs(declDeg).toFixed(1) + '°', fn: () => { toggleDecl(); onMenuRender(); } },
      { ico: 'refresh', tone: 'slate', t: t('menu.calReset'), s: t('menu.calResetSub'), fn: () => { calReset(); onMenuRender(); } }
    ];
  }
  if (id === 'routes') {
    return [
      ...(rec ? gRecMenuItems() : [{ ico: 'record', tone: 'red', t: t('menu.recStart'), s: t('menu.recStartSub'), fn: () => { gMenuClose(true); recAskStart(); } }]),
      { ico: 'folder', tone: 'green', t: t('menu.savedRoutes'), s: t('menu.savedRoutesShort'), fn: () => { gMenuClose(true); tracksOpen(); } },
      { ico: 'upload', tone: 'sky', t: t('menu.importGpx'), s: t('menu.importGpxSub'), fn: () => { gMenuClose(); $('gpxIn').click(); } },
      { ico: 'sliders', tone: 'slate', t: t('menu.rtProf', { prof: getRouteProfLabel() }), s: t('menu.rtProfSub'), fn: () => { rtProfNext(false); onMenuRender(); } },
      { ico: 'route', tone: 'green', t: t('menu.rtPlan'), s: t('menu.rtPlanSub'), fn: () => { gMenuClose(); locLock = false; if (typeof gOpenRoutePlan === 'function') gOpenRoutePlan(); } },
      { ico: 'nav', tone: 'sky', t: t('menu.navTo'), s: t('menu.navToSub'), fn: () => { gMenuClose(true); navOpen(); } }
    ];
  }
  if (id === 'marks') {
    const locked = HikeMath.resolveFrozenMenuPoint(uiState.gMenuCrossPt, gCrossLatLng()) || gCrossLatLng();
    const mp = L.latLng(locked.lat, locked.lng);
    return [
      { ico: 'pin', tone: 'amber', t: !locLock ? t('menu.mkMarkCross') : t('menu.mkMarkMe'), s: !locLock ? (gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : t('menu.mkCenterSub')) : t('menu.mkGpsSub'), fn: () => {
          gMenuClose(true);
          if (!locLock) {
            const nm = gLastPlace && dist(mp, gLastPlace.ll) < 250 ? gLastPlace.name : '';
            markForm({ lat: mp.lat, lng: mp.lng, name: nm });
          } else { markHere(); }
        } },
      { ico: 'target', tone: 'green', t: t('menu.mkOnMap'), s: uiState.gTouchMode ? t('menu.mkRepositionTouch') : t('menu.mkRepositionGlove'), fn: () => {
          if (!uiState.gTouchMode && !locLock && gLastPlace && dist(mp, gLastPlace.ll) < 300) {
            gMenuClose(true); markForm({ lat: mp.lat, lng: mp.lng, name: gLastPlace.name });
          } else {
            gMenuClose(); locLock = false; markPick(); gUpdateCross(); gTickHud();
          }
        } },
      { ico: 'list', tone: 'sky', t: t('menu.mkList'), s: t('menu.mkSavedCount', { n: MK.length }), fn: () => { gMenuClose(true); markList(); } }
    ];
  }
  if (id === 'layers') {
    const items = gLayers.map((lay, i) => ({
      ico: i === uiState.gLayIdx ? 'check' : 'layers',
      tone: i === uiState.gLayIdx ? 'green' : 'sky',
      t: lay.name + (i === uiState.gLayIdx ? ' ✓' : ''),
      s: lay.desc || t('layer.baseFallback'),
      cls: i === uiState.gLayIdx ? 'mkAct' : '',
      fn: () => { gSelectLayerById(lay.id, true); gMenuClose(); }
    }));
    const htOn = gIsHikingTrailsHighlighted();
    items.push({
      ico: 'route', tone: htOn ? 'amber' : 'slate',
      t: t('menu.trailsToggle', { state: htOn ? t('menu.trailsHigh') : t('menu.trailsSubtle') }),
      s: htOn ? t('menu.trailsHighSub') : t('menu.trailsSubtleSub'),
      cls: htOn ? 'mkAct' : '',
      fn: () => { gToggleHikingTrails(); onMenuRender(); }
    });
    return items;
  }
  if (id === 'tools') {
    const isNight = uiState.gThemeId === 'night';
    const yes = t('menu.yes'), no = t('menu.no');
    return [
      { ico: 'globe', tone: 'sky', t: t('menu.offlineMaps'), s: offMenuSubtitle(), fn: () => { gMenuClose(true); offOpen(); } },
      { ico: 'layers', tone: 'sky', t: t('menu.layerRow', { name: gLayers[uiState.gLayIdx].name }), s: t('menu.layerRowSub'), sub: 'layers', titleKey: 'menu.titleLayers' },
      {
        ico: isNight ? 'moon' : 'sun', tone: isNight ? 'amber' : 'sky',
        t: t('menu.themeRow', { name: isNight ? t('menu.themeNightVal') : t('menu.themeDayVal') }),
        s: isNight ? t('menu.themeNightSub') : t('menu.themeDaySub'),
        cls: isNight ? 'mkAct' : '',
        fn: () => { onApplyTheme(isNight ? 'day' : 'night', true); onMenuRender(); }
      },
      { ico: 'compass', tone: 'sky', t: t('menu.compassMenu'), s: (mapRot ? t('menu.calHeading') : t('menu.calNorth')) + (hdgOff ? ' · ' + fmtSign(hdgOff) : ''), sub: 'cal', titleKey: 'menu.titleCal' },
      { ico: 'hand', tone: 'green', t: t('menu.ctrlRow', { mode: uiState.gTouchMode ? t('menu.ctrlTouch') : t('menu.ctrlGlove') }), s: t('menu.ctrlSub'), fn: () => { gSetTouchMode(!uiState.gTouchMode); } },
      { ico: 'sun', tone: 'amber', t: t('menu.dispRow', { mode: gDispNames[uiState.gDispMode] }), s: t('menu.dispSub'), fn: () => {
          uiState.gDispMode = (uiState.gDispMode + 1) % gDispNames.length;
          document.body.classList.toggle('g-sun', uiState.gDispMode === 1);
          onMenuRender();
        } },
      { ico: 'bulb', tone: 'amber', t: t('menu.awakeRow', { val: gKeepAwake ? yes : no }), s: t('menu.awakeSub'), fn: () => { toggleKeepAwake(); onMenuRender(); } },
      { ico: 'moon', tone: 'sky', t: t('menu.oledRow', { val: gAutoOled ? yes : no }), s: t('menu.oledSub'), fn: () => { toggleAutoOled(); onMenuRender(); } },
      { ico: 'car', tone: 'sky', t: t('menu.autoZoomRow', { val: gAutoZoom ? yes : no }), s: t('menu.autoZoomSub'), fn: () => { toggleAutoZoom(); onMenuRender(); } },
      { ico: 'maximize', tone: 'slate', t: gIsFs() ? t('menu.fsExit') : t('menu.fsEnter'), s: gCanFs() ? t('menu.fsCanSub') : t('menu.fsIosSub'), fn: () => { gToggleFs(); onMenuRender(); } },
      { ico: 'save', tone: 'slate', t: t('menu.backup'), s: t('menu.backupSub'), fn: () => { gMenuClose(true); backupOpen(); } },
      { ico: 'eraser', tone: 'red', t: t('menu.clearDraw'), s: t('menu.clearDrawSub'), fn: () => { gMenuClose(); clearDrawings(); gUpdateCross(); gTickHud(); } }
    ];
  }
  return gMainItems();
}

export function gCurMenu() {
  if (!uiState.gStack.length) return { id: 'main', title: t('menu.titleMain'), sub: '', items: gMainItems() };
  const top = uiState.gStack[uiState.gStack.length - 1];
  const touchCross = top.id === 'cross' && isTouchCrossUi();
  return {
    id: top.id,
    title: touchCross ? t('menu.titleTouchCross') : (top.titleKey ? t(top.titleKey) : top.title),
    sub: touchCross ? getCrossMeta().hdrSub : '',
    items: gSubItems(top.id)
  };
}
