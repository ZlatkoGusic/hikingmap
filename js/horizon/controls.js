// ViaPeak — 2.5D Horizon compass/mode controls, Glove D-pad navigation & pointer/resize gestures (Nivo 4)
import {
  hz,
  gGetHorizonSamplingSpec,
  gBuildHorizonPanoCanvas,
  gHorizSyncFitBtn,
  gHorizSyncCompBtn
} from './state.js';
import { gSampleDemElev } from './dem.js';
import { gHorizSyncMap, gHorizMapZoom } from './map-sync.js';
import { gHorizReproject, gHorizDraw } from './render.js';
import { gHorizCloseDrawer, gHorizOpenDetail } from './drawer.js';

let _onCloseHorizon = null;

export function gHorizBindControlsHandlers(handlers = {}) {
  _onCloseHorizon = typeof handlers.onCloseHorizon === 'function' ? handlers.onCloseHorizon : null;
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

function gHorizGloveItems(zone) {
  const elHz = $('gHoriz');
  if (!elHz || !hz.on) return [];
  const vis = el => {
    if (!el || el.disabled) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  };
  if (zone === 'drawer') {
    const dr = $('hzDrawer');
    if (!dr || !hz.drawerMode) return [];
    return [...dr.querySelectorAll('.hzInfoActs button, .hzDrTabs button, .hzListRow')].filter(vis);
  }
  if (zone === 'acts') {
    return [$('hzActRoute'), $('hzActNav'), $('hzActInfo')].filter(vis);
  }
  if (zone === 'head') {
    return [$('hzModePeaks'), $('hzModeMtn'), $('hzListBtn'), $('hzCompBtn')].filter(vis);
  }
  return [];
}

export function gHorizGloveRenderFocus() {
  const elHz = $('gHoriz');
  if (!elHz) return;
  elHz.querySelectorAll('.g-sel').forEach(el => el.classList.remove('g-sel'));
  if (!hz.on || (typeof gTouchMode !== 'undefined' && gTouchMode)) return;
  const zone = hz.drawerMode ? 'drawer' : hz.gloveZone;
  if (zone === 'pano') return;
  const items = gHorizGloveItems(zone);
  if (!items.length) {
    if (!hz.drawerMode) hz.gloveZone = 'pano';
    return;
  }
  hz.gloveIdx = ((hz.gloveIdx % items.length) + items.length) % items.length;
  const el = items[hz.gloveIdx];
  el.classList.add('g-sel');
  try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
}

export function gHorizGloveKey(k, fast = false) {
  if (hz.drawerMode) {
    if (k === 'back') { gBeep(false); gHorizCloseDrawer(); return; }
    const items = gHorizGloveItems('drawer');
    if (!items.length) return;
    if (k === 'up' || k === 'left') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + items.length) % items.length; gHorizGloveRenderFocus(); return; }
    if (k === 'down' || k === 'right') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % items.length; gHorizGloveRenderFocus(); return; }
    if (k === 'ok') { gBeep(true); items[Math.max(0, Math.min(items.length - 1, hz.gloveIdx))].click(); return; }
    return;
  }
  if (k === 'zin') { gBeep(false); gHorizMapZoom(1); return; }
  if (k === 'zout') { gBeep(false); gHorizMapZoom(-1); return; }

  if (hz.gloveZone === 'acts') {
    const acts = gHorizGloveItems('acts');
    if (!acts.length) { hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); }
    else {
      if (k === 'left') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + acts.length) % acts.length; gHorizGloveRenderFocus(); return; }
      if (k === 'right') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % acts.length; gHorizGloveRenderFocus(); return; }
      if (k === 'ok') { gBeep(true); acts[Math.max(0, Math.min(acts.length - 1, hz.gloveIdx))].click(); return; }
      if (k === 'up' || k === 'back') { gBeep(false); hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); return; }
      if (k === 'down') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % acts.length; gHorizGloveRenderFocus(); return; }
      return;
    }
  }

  if (hz.gloveZone === 'head') {
    const head = gHorizGloveItems('head');
    if (!head.length) { hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); }
    else {
      if (k === 'left') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + head.length) % head.length; gHorizGloveRenderFocus(); return; }
      if (k === 'right') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % head.length; gHorizGloveRenderFocus(); return; }
      if (k === 'ok') { gBeep(true); head[Math.max(0, Math.min(head.length - 1, hz.gloveIdx))].click(); gHorizGloveRenderFocus(); return; }
      if (k === 'down' || k === 'back') { gBeep(false); hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); return; }
      if (k === 'up') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + head.length) % head.length; gHorizGloveRenderFocus(); return; }
      return;
    }
  }

  // Default zone: 'pano' — pan 360° with left/right, step down to Ruta/Vodi/Info, step up to header controls
  if (k === 'back') { gBeep(false); if (typeof _onCloseHorizon === 'function') _onCloseHorizon(); return; }
  if (k === 'left') { gBeep(false); gHorizNudge(-(fast ? 10 : 5)); return; }
  if (k === 'right') { gBeep(false); gHorizNudge(fast ? 10 : 5); return; }
  if (k === 'down') {
    const acts = gHorizGloveItems('acts');
    if (acts.length) {
      gBeep(false); hz.gloveZone = 'acts'; hz.gloveIdx = 0; gHorizGloveRenderFocus();
    } else {
      gBeep(true); gHorizSetMode(hz.mode === 'peaks' ? 'mountains' : 'peaks');
    }
    return;
  }
  if (k === 'up') {
    const head = gHorizGloveItems('head');
    if (head.length) {
      gBeep(false); hz.gloveZone = 'head'; hz.gloveIdx = 0; gHorizGloveRenderFocus();
    }
    return;
  }
  if (k === 'ok') {
    const acts = gHorizGloveItems('acts');
    if (acts.length) {
      gBeep(true); hz.gloveZone = 'acts'; hz.gloveIdx = 0; gHorizGloveRenderFocus();
    } else {
      gBeep(true); gHorizToggleCompass();
    }
  }
}

// Pointer drag (1:1 horizontal 360° + vertical pitch look) & click-to-lock on fixed 1.7x Horizon canvas
export function bindHorizonGestures() {
  const stg = $('hzStage');
  if (!stg) return;
  let dragging = false, startX = 0, startY = 0, startAz = 0, startPitch = 0, moved = false;
  stg.addEventListener('pointerdown', e => {
    if (!hz.on || e.target.closest('button')) return;
    dragging = true; moved = false;
    startX = e.clientX; startY = e.clientY;
    startAz = hz.az; startPitch = hz.pitchOff;
    try { stg.setPointerCapture(e.pointerId); } catch (err) {}
  });
  stg.addEventListener('pointermove', e => {
    if (!hz.on || !dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 4) moved = true;
    if (!moved) return;
    hz.followComp = false;
    gHorizSyncCompBtn();
    const W = stg.clientWidth || 360;
    hz.az = (((startAz - (dx / W) * hz.fov) % 360) + 360) % 360;
    hz.pitchOff = Math.max(-14, Math.min(18, startPitch + (dy / W) * hz.fov));
    gHorizDraw(false);
  });
  const endDrag = e => {
    if (!dragging) return;
    dragging = false;
    const tapPool = hz.placed.concat(hz.extraDots);
    if (!moved && hz.on && tapPool.length) {
      const rect = stg.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      let best = null, bestD = 42;
      for (let i = 0; i < tapPool.length; i++) {
        const it = tapPool[i];
        const dDot = Math.hypot(px - it.x, py - it.y);
        const dLbl = it.lx != null && it.ly != null ? Math.hypot(px - it.lx, py - it.ly) : Infinity;
        const d = Math.min(dLbl, dDot);
        if (d < bestD) { bestD = d; best = it; }
      }
      if (best) {
        const alreadyLocked = hz.locked && best.name === hz.locked.name && Math.abs(best.azDeg - hz.locked.azDeg) < 0.4;
        if (alreadyLocked) {
          gHorizOpenDetail(best);
        } else {
          hz.followComp = false;
          hz.az = best.azDeg;
          hz.pitchOff = 0;
          gHorizSyncCompBtn();
          gHorizDraw(true);
        }
      }
    } else if (moved) {
      gHorizSyncMap(true);
    }
  };
  stg.addEventListener('pointerup', endDrag);
  stg.addEventListener('pointercancel', endDrag);
  stg.addEventListener('dblclick', () => {
    if (!hz.on) return;
    if (Math.abs(hz.pitchOff) > 0.2) { hz.pitchOff = 0; gHorizDraw(false); }
  });
  let resizeRefineTimer = null;
  const onHorizonViewportResize = () => {
    if (!hz.on) return;
    gHorizDraw(true);
    clearTimeout(resizeRefineTimer);
    resizeRefineTimer = setTimeout(() => {
      if (!hz.on || !hz.obs || !hz.profile) return;
      const hm = globalThis.HikeMath;
      const spec = gGetHorizonSamplingSpec();
      if (spec.numRays > (hz.profile.numRays || 0) || spec.stepCount > (hz.profile.stepCount || 0)) {
        hz.profile = hm.computeHorizonProfile(
          hz.obs.lat,
          hz.obs.lng,
          hz.obs.ele || 350,
          gSampleDemElev,
          { numRays: spec.numRays, stepCount: spec.stepCount, eyeHeightM: 2, maxDistM: 80000 }
        );
        gBuildHorizonPanoCanvas(hz.profile);
        gHorizReproject();
      }
    }, 150);
  };
  addEventListener('resize', onHorizonViewportResize);
  if (typeof ResizeObserver !== 'undefined') {
    try { new ResizeObserver(onHorizonViewportResize).observe(stg); } catch (e) {}
  }
  map.on('zoomstart', () => { if (hz.on && !hz.framingMap) { hz.mapManualZoom = true; gHorizSyncFitBtn(); } });
}
