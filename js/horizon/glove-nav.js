// ViaPeak — 2.5D Horizon 2D Glove Mode D-pad navigation with modern .gFocus (Nivo 4)
import { hz } from './state.js';
import { gHorizMapZoom } from './map-sync.js';
import { gHorizCloseDrawer, gHorizSetListTab } from './drawer.js';
import { gHorizSetMapOpen } from './gestures.js';

let _onCloseHorizon = null;
let _onNudge = null;

export function gHorizBindGloveHandlers(handlers = {}) {
  _onCloseHorizon = typeof handlers.onCloseHorizon === 'function' ? handlers.onCloseHorizon : null;
  _onNudge = typeof handlers.onNudge === 'function' ? handlers.onNudge : null;
}

function isVisEnabled(el) {
  if (!el || el.disabled) return false;
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden';
}

export function gHorizGloveItems(zone) {
  const elHz = $('gHoriz');
  if (!elHz || !hz.on) return [];
  if (zone === 'drawer') {
    const dr = $('hzDrawer');
    if (!dr || !hz.drawerMode) return [];
    const sel = hz.drawerMode === 'list' ? '.hzListRow' : '.hzInfoActs button';
    return [...dr.querySelectorAll(sel)].filter(isVisEnabled);
  }
  if (zone === 'foot') {
    return [$('hzMapToggle'), $('hzActRoute'), $('hzActNav'), $('hzActInfo')].filter(isVisEnabled);
  }
  if (zone === 'head') {
    return [$('hzCloseBtn'), $('hzModePeaks'), $('hzModeMtn'), $('hzListBtn'), $('hzCompBtn')].filter(isVisEnabled);
  }
  return [];
}

export function gHorizGloveRenderFocus() {
  const elHz = $('gHoriz');
  if (!elHz) return;
  elHz.querySelectorAll('.gFocus').forEach(el => el.classList.remove('gFocus'));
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
  el.classList.add('gFocus');
  try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
}

export function gHorizGloveKey(k, fast = false) {
  // BACK hierarchy: Glove (drawer -> split map -> close); Touch (drawer -> close)
  if (k === 'back') {
    gBeep(false);
    const isTouch = typeof gTouchMode !== 'undefined' && !!gTouchMode;
    if (hz.drawerMode) {
      gHorizCloseDrawer();
    } else if (hz.mapOpen && !isTouch) {
      gHorizSetMapOpen(false);
    } else if (typeof _onCloseHorizon === 'function') {
      _onCloseHorizon();
    }
    return;
  }

  // Hardware zin/zout NEVER zooms panorama in g-glove: no-op in Fullscreen, bottom-map only in Split
  if (k === 'zin' || k === 'zout') {
    if (hz.mapOpen && !hz.drawerMode) {
      gBeep(false);
      gHorizMapZoom(k === 'zin' ? 1 : -1);
    }
    return;
  }

  // Drawer navigation (list: up/down rows, left/right tab switch; detail: 2x2 actions)
  if (hz.drawerMode) {
    if (hz.drawerMode === 'list' && (k === 'left' || k === 'right')) {
      gBeep(false);
      gHorizSetListTab(hz.listTab === 'view' ? 'all' : 'view');
      return;
    }
    const items = gHorizGloveItems('drawer');
    if (!items.length) return;
    if (k === 'up' || k === 'left') {
      gBeep(false);
      hz.gloveIdx = (hz.gloveIdx - 1 + items.length) % items.length;
      gHorizGloveRenderFocus();
      return;
    }
    if (k === 'down' || k === 'right') {
      gBeep(false);
      hz.gloveIdx = (hz.gloveIdx + 1) % items.length;
      gHorizGloveRenderFocus();
      return;
    }
    if (k === 'ok') {
      gBeep(true);
      items[Math.max(0, Math.min(items.length - 1, hz.gloveIdx))].click();
      return;
    }
    return;
  }

  // Bottom bar ('foot'): #hzMapToggle, Ruta, Vodi, Info
  if (hz.gloveZone === 'foot') {
    const foot = gHorizGloveItems('foot');
    if (!foot.length) {
      hz.gloveZone = 'pano';
      gHorizGloveRenderFocus();
      return;
    }
    if (k === 'left') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + foot.length) % foot.length; gHorizGloveRenderFocus(); return; }
    if (k === 'right') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % foot.length; gHorizGloveRenderFocus(); return; }
    if (k === 'up') { gBeep(false); hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); return; }
    if (k === 'down') { return; }
    if (k === 'ok') {
      const targetBtn = foot[Math.max(0, Math.min(foot.length - 1, hz.gloveIdx))];
      gBeep(true);
      targetBtn.click();
      if (hz.on && !hz.drawerMode) gHorizGloveRenderFocus();
      return;
    }
    return;
  }

  // Top bar ('head'): <-, Vrhovi, Planine, List, Compass
  if (hz.gloveZone === 'head') {
    const head = gHorizGloveItems('head');
    if (!head.length) {
      hz.gloveZone = 'pano';
      gHorizGloveRenderFocus();
      return;
    }
    if (k === 'left') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + head.length) % head.length; gHorizGloveRenderFocus(); return; }
    if (k === 'right') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % head.length; gHorizGloveRenderFocus(); return; }
    if (k === 'down') { gBeep(false); hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); return; }
    if (k === 'up') { return; }
    if (k === 'ok') {
      const targetBtn = head[Math.max(0, Math.min(head.length - 1, hz.gloveIdx))];
      gBeep(true);
      targetBtn.click();
      if (hz.on && !hz.drawerMode) gHorizGloveRenderFocus();
      return;
    }
    return;
  }

  // Default zone ('pano'): left/right pan 360°, up -> head, down/ok -> foot
  if (k === 'left') { gBeep(false); if (typeof _onNudge === 'function') _onNudge(-(fast ? 10 : 5)); return; }
  if (k === 'right') { gBeep(false); if (typeof _onNudge === 'function') _onNudge(fast ? 10 : 5); return; }
  if (k === 'up') {
    const head = gHorizGloveItems('head');
    if (head.length) { gBeep(false); hz.gloveZone = 'head'; hz.gloveIdx = 0; gHorizGloveRenderFocus(); }
    return;
  }
  if (k === 'down' || k === 'ok') {
    const foot = gHorizGloveItems('foot');
    if (foot.length) {
      gBeep(k === 'ok');
      hz.gloveZone = 'foot';
      hz.gloveIdx = 0;
      gHorizGloveRenderFocus();
    }
  }
}
