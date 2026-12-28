// ViaPeak — 1:1 2.5D Terrain Horizon (Full-HD DEM, Optical Zoom & Peak DB)
/* ---------- 1:1 2.5D Reljefni horizont (Dual-res Terrarium DEM + Globalna baza + 2D Karta) ---------- */
import {
  G_HORIZ_FOV,
  G_HORIZ_DEFAULT_ZOOM,
  hz,
  gGetHorizonSamplingSpec,
  gBuildHorizonPanoCanvas,
  gHorizSyncFitBtn,
  gHorizSyncCompBtn,
  gHorizSyncZoomUi,
  gHorizSyncMapToggleUi,
  gHorizSyncObsEle
} from './horizon/state.js';
import {
  G_DEM_CACHE_NAME,
  gSampleDemElev,
  gLoadDemGridProgressive
} from './horizon/dem.js';
import {
  G_MVT_CACHE_NAME,
  gGetOpenFreeMapTileTemplate
} from './horizon/mvt-peaks.js';
import {
  gLoadHorizOsmCache,
  gCollectLocalHorizonTargets,
  gFetchHorizonOsmTargets
} from './horizon/targets.js';
import {
  gHorizBindMapSyncHandlers,
  gHorizFrameMap,
  gHorizMapZoom
} from './horizon/map-sync.js';
import {
  gHorizBindRenderHandlers,
  gHorizReproject,
  gHorizDraw
} from './horizon/render.js';
import {
  gHorizBindDrawerHandlers,
  gHorizCloseDrawer,
  gHorizToggleList,
  gHorizSetListTab,
  gHorizOpenDetail,
  gHorizPickFromList,
  gHorizRenderDrawer,
  gHorizAct
} from './horizon/drawer.js';
import {
  gHorizBindControlsHandlers,
  gHorizOnHeading,
  gHorizSetMode,
  gHorizToggleCompass,
  gHorizGloveRenderFocus,
  gHorizGloveKey,
  gHorizStepZoom,
  gHorizSetMapOpen,
  gHorizToggleMap,
  gHorizCancelMapResize,
  bindHorizonGestures
} from './horizon/controls.js';
import { t, onLangChange } from './core/i18n.js';

async function gOpenHorizon(customPt = null, customLabel = '') {
  if (typeof gMenuClose === 'function') gMenuClose();
  sheet(); closeSearch();
  if (calOn) calToggle(false);
  if (typeof globalThis.gTerrain3dIsActive === 'function' && globalThis.gTerrain3dIsActive() && typeof globalThis.gTerrain3dExit === 'function') {
    globalThis.gTerrain3dExit(true, true);
  }
  const pt = customPt || (me ? me : map.getCenter());
  const isMe = !customPt && !!me;
  const initEle = isMe && meAlt != null && isFinite(meAlt) ? Math.round(meAlt) : null;
  hz.obs = { lat: pt.lat, lng: pt.lng, ele: initEle, label: customLabel || (isMe ? t('hz.myLoc') : fmtLL(pt)) };
  hz.on = true;
  const hm = globalThis.HikeMath;
  const initZ = hm.calcHorizonZoomFov(G_HORIZ_FOV, G_HORIZ_DEFAULT_ZOOM);
  hz.zoom = initZ.zoom;
  hz.fov = initZ.fovDeg;
  hz.mapOpen = false;
  hz.gloveZone = 'pano';
  hz.gloveIdx = 0;
  hz.pitchOff = 0;
  hz.panoCvs = null;
  hz.panoMeta = null;
  hz.mapManualZoom = false;
  hz.demDone = false;
  gHorizCancelMapResize();
  gHorizCloseDrawer();
  gHorizSyncFitBtn();
  hz.profile = null;
  // Seed immediately with user markers + offline points + permanently cached OSM peaks for instant 0ms display!
  const cachedOsm = gLoadHorizOsmCache(pt.lat, pt.lng) || [];
  hz.rawTargets = gCollectLocalHorizonTargets().concat(cachedOsm);
  hz.targets = [];
  hz.placed = [];
  hz.extraDots = [];
  hz.locked = null;
  if ($('hzVisCnt')) $('hzVisCnt').textContent = '0';
  hz.prevMapRot = mapRot;
  hz.prevLocLock = locLock;
  locLock = false;
  if (mapRot) setMapRot(false);
  document.body.classList.add('horiz-on');
  $('gHoriz').classList.add('on');
  gHorizSyncMapToggleUi();
  gHorizSyncZoomUi();
  hz.followComp = !!(gotOri || gpsMode);
  hz.az = Number.isFinite(hdg) && (gotOri || gpsMode) ? ((hdg % 360) + 360) % 360 : 295;
  gHorizSyncCompBtn();
  gHorizSetMode(hz.mode);
  gHorizSyncObsEle(initEle);
  if ($('hzLoad')) { $('hzLoad').textContent = t('hz.loadingRelief'); $('hzLoad').classList.add('on'); }
  gUpdateCross(); gTickHud();
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  setTimeout(() => { map.invalidateSize(); gHorizFrameMap(); gHorizDraw(true); }, 40);
  if (gotOri || window.DeviceOrientationEvent) { try { compassListen(); } catch (e) {} }

  const seq = ++hz.reqSeq;
  let autoAimed = false;
  const rebuildProfile = (allowAutoAim) => {
    if (seq !== hz.reqSeq || !hz.on) return;
    const demObsEle = gSampleDemElev(pt.lat, pt.lng);
    if (demObsEle != null && Number.isFinite(demObsEle)) {
      hz.obs.ele = Math.round(demObsEle);
      gHorizSyncObsEle(hz.obs.ele);
    }
    const spec = gGetHorizonSamplingSpec();
    const obsEle = Number.isFinite(hz.obs.ele) ? hz.obs.ele : 350;
    hz.profile = hm.computeHorizonProfile(pt.lat, pt.lng, obsEle, gSampleDemElev, {
      numRays: spec.numRays, stepCount: spec.stepCount, eyeHeightM: 2, maxDistM: 80000
    });
    gBuildHorizonPanoCanvas(hz.profile);
    gHorizReproject();
    if (allowAutoAim && !autoAimed && !hz.followComp && hz.targets.length) {
      const bestVis = hz.targets.find(t => t.visible);
      if (bestVis) { autoAimed = true; hz.az = bestVis.azDeg; gHorizDraw(true); }
    }
  };

  // 2-phase dual-res DEM (z=12 3x3 + z=10 3x3 instant -> z=10 outer 80 km) & global 2-stage Overpass + Wiki fallback
  const demPromise = gLoadDemGridProgressive(pt.lat, pt.lng, () => {
    if (seq !== hz.reqSeq || !hz.on) return;
    hz.demDone = true;
    rebuildProfile(true);
    if ($('hzLoad')) $('hzLoad').textContent = t('hz.loadingFar');
  }).then(ok => {
    if (seq !== hz.reqSeq || !hz.on) return;
    hz.demDone = true;
    if (ok) rebuildProfile(true);
    else gHorizReproject();
    if ($('hzLoad')) $('hzLoad').classList.remove('on');
  }).catch(() => {
    hz.demDone = true;
    gHorizReproject();
    if (seq === hz.reqSeq && $('hzLoad')) $('hzLoad').classList.remove('on');
  });

  const osmPromise = gFetchHorizonOsmTargets(pt.lat, pt.lng, partialList => {
    if (seq !== hz.reqSeq || !hz.on || !Array.isArray(partialList) || !partialList.length) return;
    hz.rawTargets = gCollectLocalHorizonTargets().concat(partialList);
    if (hz.profile || hz.demDone) gHorizReproject();
  }).then(osmList => {
    if (seq !== hz.reqSeq || !hz.on) return;
    if (Array.isArray(osmList) && osmList.length) {
      hz.rawTargets = gCollectLocalHorizonTargets().concat(osmList);
      if (hz.profile || hz.demDone) gHorizReproject();
    }
  }).catch(() => {});

  await Promise.allSettled([demPromise, osmPromise]);
  if (seq === hz.reqSeq && hz.on && $('hzLoad')) {
    $('hzLoad').classList.remove('on');
  }
}

function gCloseHorizon() {
  if (!hz.on) return;
  hz.on = false;
  hz.mapOpen = false;
  hz.reqSeq++;
  gHorizCancelMapResize();
  gHorizCloseDrawer();
  document.body.classList.remove('horiz-on', 'horiz-map-open');
  const elHz = $('gHoriz');
  if (elHz) {
    elHz.classList.remove('on');
    elHz.dataset.hzMap = '0';
  }
  if (hz.layer) { hz.layer.clearLayers(); map.removeLayer(hz.layer); hz.layer = null; }
  if (hz.prevMapRot) setMapRot(true);
  if (hz.prevLocLock && me) { locLock = true; markAutoZoom(650); centerOnMe(Math.max(map.getZoom(), 14), false); }
  setTimeout(() => map.invalidateSize(), 40);
  gUpdateCross(); gTickHud();
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
}

gHorizBindMapSyncHandlers({ onDraw: gHorizDraw });
gHorizBindRenderHandlers({ onRenderDrawer: gHorizRenderDrawer });
gHorizBindDrawerHandlers({
  onGloveRenderFocus: gHorizGloveRenderFocus,
  onCloseHorizon: gCloseHorizon
});
gHorizBindControlsHandlers({ onCloseHorizon: gCloseHorizon });
bindHorizonGestures();
onLangChange(() => {
  if (!hz.on) return;
  gHorizSyncMapToggleUi();
  gHorizDraw(false);
  if (hz.drawerMode) gHorizRenderDrawer();
});

/* ---------- Public Window Contract (ESM Bridge) ---------- */
window.G_DEM_CACHE_NAME = G_DEM_CACHE_NAME;
window.G_MVT_CACHE_NAME = G_MVT_CACHE_NAME;

Object.defineProperty(window, 'gHorizOn', {
  get: () => hz.on,
  set: (v) => { hz.on = v; },
  configurable: true
});
Object.defineProperty(window, 'gHorizDetailTgt', {
  get: () => hz.detailTgt,
  set: (v) => { hz.detailTgt = v; },
  configurable: true
});

window.gOpenHorizon = gOpenHorizon;
window.gCloseHorizon = gCloseHorizon;
window.gHorizDraw = gHorizDraw;
window.gHorizGloveKey = gHorizGloveKey;
window.gHorizOnHeading = gHorizOnHeading;
window.gGetOpenFreeMapTileTemplate = gGetOpenFreeMapTileTemplate;
window.gHorizSetMode = gHorizSetMode;
window.gHorizToggleList = gHorizToggleList;
window.gHorizToggleCompass = gHorizToggleCompass;
window.gHorizOpenDetail = gHorizOpenDetail;
window.gHorizAct = gHorizAct;
window.gHorizMapZoom = gHorizMapZoom;
window.gHorizPickFromList = gHorizPickFromList;
window.gHorizSetListTab = gHorizSetListTab;
window.gHorizStepZoom = gHorizStepZoom;
window.gHorizToggleMap = gHorizToggleMap;
window.gHorizSetMapOpen = gHorizSetMapOpen;
