// ViaPeak — Marker Relocate & Core Environment Helpers (DI podmodul for marker-tool.js, <= 145 lines)
import { coreState } from './state.js';
import { sheet } from './map-init.js';
import { queryOfflineDemEle } from './marker-store.js';

export function getLiveGpsEle() {
  if (!coreState.me) return null;
  const raw = (typeof globalThis.meAlt !== 'undefined' && globalThis.meAlt != null)
    ? globalThis.meAlt
    : (coreState.me.alt != null ? coreState.me.alt : null);
  const n = Number(raw);
  return raw !== null && Number.isFinite(n) && n >= -500 && n <= 9000 ? Math.round(n) : null;
}

export function closeCompetingMarkerTools() {
  for (const fn of ['gClosePointInfo', 'gCloseBearingCard', 'gCloseMeasureTool', 'gCloseRadiusTool', 'gCloseRoutePlanTool', 'gClearMenuPin']) {
    if (typeof globalThis[fn] === 'function') globalThis[fn]();
  }
  sheet();
  if (coreState.mode) {
    coreState.mode = null;
    if (coreState.tools) coreState.tools.clearLayers();
    if (coreState.prof) coreState.prof.removeAttribute('style');
  }
  if (typeof globalThis.gMarkMode !== 'undefined') globalThis.gMarkMode = false;
  if (typeof globalThis.gMarkDraftPaused !== 'undefined') globalThis.gMarkDraftPaused = false;
  if (typeof globalThis.pickCb !== 'undefined') globalThis.pickCb = null;
}

export function flyToMarkerCoords(lat, lon) {
  if (!coreState.map || typeof L === 'undefined') return;
  coreState.locLock = false;
  const z = Math.max(coreState.map.getZoom ? coreState.map.getZoom() : 15, 15);
  if (typeof globalThis.gViewAtCross === 'function') globalThis.gViewAtCross(L.latLng(lat, lon), z, false);
  else coreState.map.setView(L.latLng(lat, lon), z);
}

export function createMarkerRelocator(hooks) {
  let state = null;
  let bound = false;
  let dragging = false;
  let demSeq = 0;

  const onDragStart = () => { dragging = true; };
  const onDragEnd = () => { dragging = false; onMoveEnd(); };

  function unbind() {
    if (!bound) return;
    bound = false;
    dragging = false;
    const mp = coreState.map;
    if (mp && typeof mp.off === 'function') {
      mp.off('moveend', onMoveEnd);
      mp.off('dragstart', onDragStart);
      mp.off('dragend', onDragEnd);
    }
  }

  function onMoveEnd() {
    const ml = coreState.map && coreState.map._ml;
    if (dragging || (ml && ml.dragPan && typeof ml.dragPan.isActive === 'function' && ml.dragPan.isActive())) return;
    if (!hooks.isRelocating() || !state || !coreState.map || typeof coreState.map.getCenter !== 'function') return;
    const ctr = coreState.map.getCenter();
    if (!ctr || !Number.isFinite(ctr.lat) || !Number.isFinite(ctr.lng)) return;
    state.pt = { lat: +ctr.lat.toFixed(6), lon: +ctr.lng.toFixed(6) };
    state.loading = true;
    hooks.onCardUpdate();
    const reqId = ++demSeq;
    queryOfflineDemEle(state.pt.lat, state.pt.lon).then((q) => {
      if (reqId !== demSeq || !hooks.isRelocating() || !state) return;
      state.ele = q.ele;
      state.eleSource = q.eleSource;
      state.loading = false;
      hooks.onCardUpdate();
    });
  }

  function start(mk) {
    unbind();
    state = {
      origin: { lat: mk.lat, lon: mk.lon, ele: mk.ele, eleSource: mk.eleSource },
      pt: { lat: mk.lat, lon: mk.lon },
      ele: mk.ele, eleSource: mk.eleSource, loading: false
    };
    flyToMarkerCoords(mk.lat, mk.lon);
    if (coreState.map && typeof coreState.map.on === 'function') {
      bound = true; dragging = false;
      coreState.map.on('moveend', onMoveEnd);
      coreState.map.on('dragstart', onDragStart);
      coreState.map.on('dragend', onDragEnd);
    }
    return state;
  }

  async function resolveTarget(mk) {
    const cur = state;
    unbind();
    state = null;
    const liveCtr = coreState.map && typeof coreState.map.getCenter === 'function' ? coreState.map.getCenter() : null;
    const pt = liveCtr ? { lat: liveCtr.lat, lon: liveCtr.lng } : ((cur && cur.pt) || (cur && cur.origin));
    const samePt = Boolean(pt && cur && cur.pt && Math.abs(cur.pt.lat - pt.lat) < 1e-6 && Math.abs(cur.pt.lon - pt.lon) < 1e-6);
    if (pt) { mk.lat = +Number(pt.lat).toFixed(6); mk.lon = mk.lng = +Number(pt.lon).toFixed(6); }
    if (samePt && cur && cur.ele != null) {
      mk.ele = mk.alt = cur.ele; mk.eleSource = cur.eleSource || 'dem';
    } else {
      const q = await queryOfflineDemEle(mk.lat, mk.lon);
      mk.ele = mk.alt = q.ele; mk.eleSource = q.eleSource;
    }
    mk.updatedAt = Date.now();
  }

  function reset() { unbind(); demSeq++; state = null; }

  return { start, resolveTarget, reset, getSnapshot: () => (state ? { ...state } : null) };
}
