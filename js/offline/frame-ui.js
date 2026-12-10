// ViaPeak — Offline Maps Interactive Topo Frame UI & Controls (Nivo 3)
import {
  G_OFF_FRAME_MAX_TILES,
  offState,
  offFormatProgStatsHtml,
  offSyncBgPill
} from './state.js';
import {
  offAutoAlpFrameName,
  offFormatMb
} from './storage.js';

let frameHandlers = {};

export function offBindFrameHandlers(handlers) {
  frameHandlers = { ...frameHandlers, ...handlers };
}

export function offGetFrameBounds() {
  const hm = globalThis.HikeMath;
  const LRef = globalThis.L;
  const box = $('gOffFrameBox');
  const mapEl = $('map');
  if (box && mapEl && offState.frameOn) {
    const br = box.getBoundingClientRect();
    const mr = mapEl.getBoundingClientRect();
    if (br.width > 20 && br.height > 20 && mr.width > 20) {
      const nw = map.containerPointToLatLng([br.left - mr.left, br.top - mr.top]);
      const se = map.containerPointToLatLng([br.right - mr.left, br.bottom - mr.top]);
      const sw = map.containerPointToLatLng([br.left - mr.left, br.bottom - mr.top]);
      const ne = map.containerPointToLatLng([br.right - mr.left, br.top - mr.top]);
      const south = Math.min(nw.lat, se.lat, sw.lat, ne.lat);
      const north = Math.max(nw.lat, se.lat, sw.lat, ne.lat);
      const west = Math.min(nw.lng, se.lng, sw.lng, ne.lng);
      const east = Math.max(nw.lng, se.lng, sw.lng, ne.lng);
      const midLat = (south + north) / 2;
      return {
        bounds: LRef.latLngBounds([south, west], [north, east]),
        south, west, north, east,
        widthKm: Math.round((dist({ lat: midLat, lng: west }, { lat: midLat, lng: east }) / 1000) * 10) / 10,
        heightKm: Math.round((dist({ lat: south, lng: (west + east) / 2 }, { lat: north, lng: (west + east) / 2 }) / 1000) * 10) / 10
      };
    }
  }
  const mb = map.getBounds();
  const fb = hm.computeFrameSelectionBounds({ south: mb.getSouth(), west: mb.getWest(), north: mb.getNorth(), east: mb.getEast() });
  return {
    bounds: LRef.latLngBounds([fb.south, fb.west], [fb.north, fb.east]),
    ...fb
  };
}

export function offFrameSetPreset(presetId) {
  if (offState.frameBusy) return;
  const ok = globalThis.HikeMath.ALPTOPO_OFFLINE_PRESETS.some(p => p.id === presetId);
  offState.framePreset = ok ? presetId : 'full';
  const wrap = $('ofdPresets');
  if (wrap) {
    wrap.querySelectorAll('.ofdChip').forEach(btn => {
      const isOn = btn.getAttribute('data-preset') === offState.framePreset;
      btn.classList.toggle('on', isOn);
      btn.setAttribute('aria-checked', isOn ? 'true' : 'false');
    });
  }
  offFrameSync();
}

export function offFrameRenderActRow() {
  const row = $('ofdActRow');
  if (!row) return;
  if (offState.frameBusy) {
    row.innerHTML =
      '<button class="ohBtn upd" style="flex:1" id="ofdPauseBtn" onclick="offFramePause()">' + gIco('pause', 'xs') + ' Pauziraj</button>' +
      '<button class="ohBtn red" style="flex:1" id="ofdCancelBtn" onclick="offFrameCancelDl()">' + gIco('x', 'xs') + ' Otkaži</button>';
  } else {
    const f = offState.offB ? { south: offState.offB.getSouth(), west: offState.offB.getWest(), north: offState.offB.getNorth(), east: offState.offB.getEast() } : null;
    const plan = f ? globalThis.HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Okvir', bbox: [f.south, f.west, f.north, f.east] }, { preset: offState.framePreset }) : null;
    const mbLbl = plan ? (' (~' + offFormatMb(plan.estMb) + ' MB)') : '';
    row.innerHTML =
      '<button class="ohBtn" style="flex:1" id="ofdGoBtn" onclick="offGo()">' + gIco('download', 'xs') + ' Preuzmi Alpsku' + mbLbl + '</button>' +
      '<button class="ohBtn sec" id="ofdBackBtn" onclick="offCloseFrame(true)">← Mape</button>';
  }
}

export function offFrameSync() {
  if (!offState.frameOn) return;
  const f = offGetFrameBounds();
  offState.offB = f.bounds;
  offState.offZ = Math.round(map.getZoom());
  if ($('gOffFrameTag')) $('gOffFrameTag').textContent = 'ALPSKA TOPO · ' + f.widthKm.toFixed(1) + ' × ' + f.heightKm.toFixed(1) + ' km';
  if ($('ofdNameIn') && !$('ofdNameIn').value.trim()) {
    const autoNm = offAutoAlpFrameName([f.south, f.west, f.north, f.east], offState.framePreset);
    $('ofdNameIn').placeholder = 'Naziv (auto: ' + autoNm + ')';
  }
  offEst();
  if (!offState.frameBusy) offFrameRenderActRow();
  if (typeof gTouchMode !== 'undefined' && !gTouchMode && offState.frameOn && offState.frameFocus === 'dock') {
    offFrameHighlight(0, offState.frameDockIdx);
  }
}

export function offFrameDockItems() {
  return [...document.querySelectorAll('#ofdPresets .ofdChip'), $('ofdGoBtn'), $('ofdPauseBtn'), $('ofdCancelBtn'), $('ofdBackBtn')]
    .filter(el => el && el.offsetParent !== null);
}

export function offFrameHighlight(delta = 0, explicitIdx = null) {
  document.querySelectorAll('#gOffFrame .g-sel').forEach(el => el.classList.remove('g-sel'));
  if ((typeof gTouchMode !== 'undefined' && gTouchMode) || !offState.frameOn || offState.frameFocus !== 'dock') return;
  const items = offFrameDockItems();
  if (!items.length) { offState.frameDockIdx = 0; return; }
  if (explicitIdx != null) offState.frameDockIdx = ((explicitIdx % items.length) + items.length) % items.length;
  else offState.frameDockIdx = ((offState.frameDockIdx + delta) % items.length + items.length) % items.length;
  const el = items[offState.frameDockIdx];
  if (el) {
    el.classList.add('g-sel');
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
  }
}

export function offFrameKey(k, fast = false) {
  if (!offState.frameOn) return;
  if (k === 'zin') {
    gBeep(false);
    map.zoomIn(1);
    setTimeout(() => { if (typeof offFrameSync === 'function') offFrameSync(); }, 180);
    return;
  }
  if (k === 'zout') {
    gBeep(false);
    map.zoomOut(1);
    setTimeout(() => { if (typeof offFrameSync === 'function') offFrameSync(); }, 180);
    return;
  }
  if (offState.frameFocus === 'dock') {
    if (k === 'back') {
      gBeep(false);
      offState.frameFocus = 'map';
      offFrameHighlight();
      return;
    }
    if (k === 'left' || k === 'up') { gBeep(false); offFrameHighlight(-1); return; }
    if (k === 'right' || k === 'down') { gBeep(false); offFrameHighlight(1); return; }
    if (k === 'ok') {
      const items = offFrameDockItems();
      const el = items[offState.frameDockIdx];
      gBeep(true);
      if (el) el.click();
      return;
    }
    return;
  }
  if (k === 'back') { gBeep(false); offCloseFrame(true); return; }
  if (k === 'up' || k === 'down' || k === 'left' || k === 'right') {
    gBeep(false);
    gPanDir(k === 'left' ? -1 : k === 'right' ? 1 : 0, k === 'up' ? -1 : k === 'down' ? 1 : 0, fast);
    setTimeout(() => { if (typeof offFrameSync === 'function') offFrameSync(); }, 160);
    return;
  }
  if (k === 'ok') {
    gBeep(true);
    offState.frameFocus = 'dock';
    const items = offFrameDockItems();
    const goIdx = items.indexOf($('ofdGoBtn'));
    offFrameHighlight(0, goIdx >= 0 ? goIdx : 0);
  }
}

export function offStartFrame() {
  if (offState.hubOn) { offState.hubOn = false; $('gOffHub').classList.remove('on'); }
  if (typeof globalThis.gTerrain3dIsActive === 'function' && globalThis.gTerrain3dIsActive() && typeof globalThis.gTerrain3dExit === 'function') {
    globalThis.gTerrain3dExit(true, true);
  }
  const resumingActive = offState.frameBusy && offState.frameState;
  offState.frameOn = true;
  if (!resumingActive) offState.frameDidDl = false;
  offState.frameFocus = 'map';
  offState.frameDockIdx = 0;
  locLock = false;
  // Auto-show Alpska Topo while framing so user sees the exact cartography being saved
  if (offState.framePrevLayIdx < 0) offState.framePrevLayIdx = gLayIdx;
  const aIdx = typeof alptopo !== 'undefined' ? gLayers.findIndex(x => x.layer === alptopo) : -1;
  if (aIdx >= 0 && aIdx !== gLayIdx) {
    map.removeLayer(gLayers[gLayIdx].layer);
    gLayIdx = aIdx;
    map.addLayer(gLayers[gLayIdx].layer);
    if (trailsOn) trails.bringToFront();
  }
  document.body.classList.add('off-ui-on');
  $('gOffFrame').classList.add('on');
  offSyncBgPill();
  if (map.dragging && !map.dragging.enabled()) map.dragging.enable();
  if (map.touchZoom && !map.touchZoom.enabled()) map.touchZoom.enable();
  if ($('gOffFrameSub')) {
    $('gOffFrameSub').textContent = (typeof gTouchMode === 'undefined' || gTouchMode)
      ? 'Pomjeri i zumiraj kartu — preuzima Vektor + DEM + fontove'
      : '▲▼◄► pomjeri · +/− zum · OK preuzmi · NAZAD nazad';
  }
  map.on('move', offFrameSync);
  map.on('zoom', offFrameSync);
  if (resumingActive) {
    const st = offState.frameState;
    if ($('gOffFrameProg')) {
      $('gOffFrameProg').innerHTML =
        '<div id="ofdProgMsg">' + esc(st.msg || 'Preuzimanje…') + '</div>' +
        '<div class="ohProgStats" id="ofdProgStats">' + offFormatProgStatsHtml(st) + '</div>' +
        '<div class="ohBar"><i id="ofdProgFill" style="width:' + (st.pct || 0) + '%"></i></div>';
    }
    offFrameRenderActRow();
  } else {
    if ($('ofdNameIn')) $('ofdNameIn').value = '';
    if ($('gOffFrameProg')) $('gOffFrameProg').innerHTML = '';
    offFrameSetPreset(offState.framePreset);
  }
  offFrameHighlight();
  gUpdateCross(); gTickHud();
}

export function offCloseFrame(reopenHub = false) {
  // Closing the frame overlay MUST NOT abort an active download — let it continue in background with floating pill
  offState.frameOn = false;
  offState.frameFocus = 'map';
  document.querySelectorAll('#gOffFrame .g-sel').forEach(el => el.classList.remove('g-sel'));
  $('gOffFrame').classList.remove('on');
  map.off('move', offFrameSync);
  map.off('zoom', offFrameSync);
  if (!offState.frameBusy) {
    if (!offState.frameDidDl && offState.framePrevLayIdx >= 0 && offState.framePrevLayIdx < gLayers.length && offState.framePrevLayIdx !== gLayIdx) {
      map.removeLayer(gLayers[gLayIdx].layer);
      gLayIdx = offState.framePrevLayIdx;
      map.addLayer(gLayers[gLayIdx].layer);
      if (trailsOn) trails.bringToFront();
    } else if (offState.frameDidDl) {
      try {
        const curLay = gLayers[gLayIdx];
        if (curLay && curLay.id) localStorage.setItem('hike_lay_id', curLay.id);
      } catch (e) {}
    }
    offState.framePrevLayIdx = -1;
  }
  if (reopenHub) {
    offState.country = null;
    offState.cont = null;
    offState.query = '';
    if (typeof frameHandlers.onReopenHub === 'function') frameHandlers.onReopenHub();
  } else {
    document.body.classList.remove('off-ui-on');
    offSyncBgPill();
    gUpdateCross(); gTickHud();
  }
}

export function offEst() {
  if (!offState.offB) return;
  const bbox = [offState.offB.getSouth(), offState.offB.getWest(), offState.offB.getNorth(), offState.offB.getEast()];
  const plan = globalThis.HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Okvir', bbox }, { preset: offState.framePreset });
  if (!plan) return;
  const el = $('gOffFrameEst');
  if (el) {
    const warn = plan.totalTiles > G_OFF_FRAME_MAX_TILES
      ? (' <span class="warn">– previše (max ' + nf(G_OFF_FRAME_MAX_TILES) + '), zumiraj (+) ili smanji kvalitet</span>')
      : '';
    el.innerHTML = 'Pločica: <b>' + nf(plan.totalTiles) + '</b> · ≈ <b>' + offFormatMb(plan.estMb) + ' MB</b> ' +
      '<span style="opacity:.78">(Vektor Z' + plan.vecMaxZ + ' + DEM Z' + plan.demMaxZ + ')</span>' + warn;
  }
}
