// ViaPeak — 2.5D Horizon compass/mode controls, viewport resize & gesture coordinator (Nivo 4)
import {
  hz,
  gGetHorizonSamplingSpec,
  gBuildHorizonPanoCanvas,
  gHorizSyncFitBtn,
  gHorizSyncCompBtn
} from './state.js';
import { gSampleDemElev } from './dem.js';
import { gHorizReproject, gHorizDraw } from './render.js';
import {
  gHorizBindGestureHandlers,
  gHorizStepZoom,
  gHorizSetMapOpen,
  gHorizToggleMap,
  gHorizCancelMapResize,
  bindHorizonStageGestures,
  bindHorizonMapSwipe
} from './gestures.js';
import {
  gHorizBindGloveHandlers,
  gHorizGloveRenderFocus,
  gHorizGloveKey
} from './glove-nav.js';

let _resizeRefineTimer = null;

export function gHorizBindControlsHandlers(handlers = {}) {
  gHorizBindGestureHandlers({
    onViewportResize: gHorizResize,
    onGloveRenderFocus: gHorizGloveRenderFocus
  });
  gHorizBindGloveHandlers({
    onCloseHorizon: handlers.onCloseHorizon,
    onNudge: gHorizNudge
  });
}

export function gHorizOnHeading(deg) {
  if (!hz.on || !hz.followComp || !Number.isFinite(deg)) return;
  hz.az = ((deg % 360) + 360) % 360;
  const dAz = Math.abs((((hz.az - hz.lastFrameAz) % 360) + 540) % 360 - 180);
  gHorizDraw(dAz >= 16);
}

export function gHorizSetMode(m) {
  hz.mode = m === 'mountains' ? 'mountains' : 'peaks';
  hz.pitchOff = 0;
  if ($('hzModePeaks')) {
    $('hzModePeaks').classList.toggle('on', hz.mode === 'peaks');
    $('hzModePeaks').setAttribute('aria-selected', hz.mode === 'peaks' ? 'true' : 'false');
  }
  if ($('hzModeMtn')) {
    $('hzModeMtn').classList.toggle('on', hz.mode === 'mountains');
    $('hzModeMtn').setAttribute('aria-selected', hz.mode === 'mountains' ? 'true' : 'false');
  }
  gHorizReproject();
}

export function gHorizToggleCompass() {
  hz.followComp = !hz.followComp;
  if (hz.followComp) {
    compassListen();
    if (Number.isFinite(hdg)) hz.az = ((hdg % 360) + 360) % 360;
  }
  gHorizSyncCompBtn();
  gHorizDraw(true);
}

export function gHorizNudge(deltaDeg) {
  hz.followComp = false;
  hz.az = (((hz.az + deltaDeg) % 360) + 360) % 360;
  gHorizSyncCompBtn();
  gHorizDraw(true);
}

export function gHorizResize() {
  if (!hz.on) return;
  gHorizDraw(true);
  clearTimeout(_resizeRefineTimer);
  _resizeRefineTimer = setTimeout(() => {
    if (!hz.on || !hz.obs || !hz.profile) return;
    const hm = globalThis.HikeMath;
    const spec = gGetHorizonSamplingSpec();
    if (spec.numRays > (hz.profile.numRays || 0) || spec.stepCount > (hz.profile.stepCount || 0)) {
      hz.profile = hm.computeHorizonProfile(
        hz.obs.lat,
        hz.obs.lng,
        Number.isFinite(hz.obs.ele) ? hz.obs.ele : 350,
        gSampleDemElev,
        { numRays: spec.numRays, stepCount: spec.stepCount, eyeHeightM: 2, maxDistM: 80000 }
      );
      gBuildHorizonPanoCanvas(hz.profile);
      gHorizReproject();
    }
  }, 150);
}

export function bindHorizonGestures() {
  bindHorizonStageGestures();
  bindHorizonMapSwipe();
  const stg = $('hzStage');
  addEventListener('resize', gHorizResize);
  if (stg && typeof ResizeObserver !== 'undefined') {
    try { new ResizeObserver(gHorizResize).observe(stg); } catch (e) {}
  }
  map.on('zoomstart', () => {
    if (hz.on && !hz.framingMap) {
      hz.mapManualZoom = true;
      gHorizSyncFitBtn();
    }
  });
}

export {
  gHorizGloveRenderFocus,
  gHorizGloveKey,
  gHorizStepZoom,
  gHorizSetMapOpen,
  gHorizToggleMap,
  gHorizCancelMapResize
};
