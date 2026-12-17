// ViaPeak — Tactical Field Marker Workflow & Crosshair Relocate Controller (<= 350 lines)
import { coreState } from './state.js';
import { syncMarkerLayer, redrawMarkerLayer, queryMarkerAtPoint } from './marker-layer.js';
import { sheet } from './map-init.js';
import {
  setMarkerStoreSync, initMarkerStore, getMarkers, getMarkerById, setMarkersList,
  persistMarkers, upsertMarkerRecord, removeMarkerRecord, queryOfflineDemEle
} from './marker-store.js';

let mode = 'closed'; // 'closed' | 'inspect' | 'create' | 'edit' | 'relocate'
let selectedId = null;
let draft = null;
let reloc = null; // { origin, pt, ele, eleSource, loading }
let demReqSeq = 0;
let relocateBound = false, relocDragging = false;

const hm = () => globalThis.HikeMath || null;
const getSnapId = () => (typeof gSnapMk !== 'undefined' && gSnapMk && gSnapMk.id) ? gSnapMk.id : null;

export function syncMarkerMapLayer() {
  syncMarkerLayer(getMarkers(), {
    selectedId: mode !== 'closed' ? selectedId : null,
    relocatingId: mode === 'relocate' ? selectedId : null,
    snapId: getSnapId()
  });
}

setMarkerStoreSync(syncMarkerMapLayer);

function notifyHud() {
  if (typeof globalThis.gUpdateCross === 'function') globalThis.gUpdateCross();
  if (typeof globalThis.gTickHud === 'function') globalThis.gTickHud();
}

function notifyCard() {
  syncMarkerMapLayer();
  if (mode === 'closed') {
    if (typeof globalThis.gCloseMarkerCard === 'function') globalThis.gCloseMarkerCard();
  } else if (typeof globalThis.gRenderMarkerCard === 'function') {
    globalThis.gRenderMarkerCard();
  }
  if (typeof globalThis.markListRefresh === 'function') globalThis.markListRefresh();
}

export function isMarkerToolActive() { return mode !== 'closed'; }
export function isMarkerRelocating() { return mode === 'relocate'; }

function closeCompetingTools() {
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

const onRelocDragStart = () => { relocDragging = true; };
const onRelocDragEnd = () => { relocDragging = false; onRelocateMoveEnd(); };
function unbindRelocateListener() {
  if (!relocateBound) return;
  relocateBound = false; relocDragging = false;
  const mp = coreState.map;
  if (mp && typeof mp.off === 'function') {
    mp.off('moveend', onRelocateMoveEnd); mp.off('dragstart', onRelocDragStart); mp.off('dragend', onRelocDragEnd);
  }
}

function onRelocateMoveEnd() {
  const ml = coreState.map && coreState.map._ml;
  if (relocDragging || (ml && ml.dragPan && typeof ml.dragPan.isActive === 'function' && ml.dragPan.isActive())) return;
  if (mode !== 'relocate' || !reloc || !coreState.map || typeof coreState.map.getCenter !== 'function') return;
  const ctr = coreState.map.getCenter();
  if (!ctr || !Number.isFinite(ctr.lat) || !Number.isFinite(ctr.lng)) return;
  reloc.pt = { lat: +ctr.lat.toFixed(6), lon: +ctr.lng.toFixed(6) };
  reloc.loading = true;
  notifyCard();
  const reqId = ++demReqSeq;
  queryOfflineDemEle(reloc.pt.lat, reloc.pt.lon).then((q) => {
    if (reqId !== demReqSeq || mode !== 'relocate' || !reloc) return;
    reloc.ele = q.ele;
    reloc.eleSource = q.eleSource;
    reloc.loading = false;
    notifyCard();
  });
}

function flyToCoords(lat, lon) {
  if (!coreState.map || typeof L === 'undefined') return;
  coreState.locLock = false;
  const z = Math.max(coreState.map.getZoom ? coreState.map.getZoom() : 15, 15);
  if (typeof globalThis.gViewAtCross === 'function') globalThis.gViewAtCross(L.latLng(lat, lon), z, false);
  else coreState.map.setView(L.latLng(lat, lon), z);
}

export function openMarkerInspect(id, opts = {}) {
  const mk = getMarkerById(id);
  if (!mk) return false;
  unbindRelocateListener();
  closeCompetingTools();
  mode = 'inspect';
  selectedId = mk.id;
  draft = null;
  reloc = null;
  if (opts.fly) flyToCoords(mk.lat, mk.lon);
  notifyCard();
  if (mk.ele == null) {
    const reqId = ++demReqSeq;
    queryOfflineDemEle(mk.lat, mk.lon).then((q) => {
      if (reqId !== demReqSeq || q.ele == null) return;
      const cur = getMarkerById(mk.id);
      if (!cur || cur.ele != null) return;
      cur.ele = cur.alt = q.ele;
      cur.eleSource = 'dem';
      persistMarkers();
      if (mode === 'inspect' && selectedId === mk.id) notifyCard();
    });
  }
  return true;
}

export function openMarkerCreate(input = {}) {
  const m = hm();
  const lat = Number(input.lat);
  const lon = input.lon !== undefined ? Number(input.lon) : Number(input.lng);
  if (!m || !m.isValidMarkerCoords(lat, lon)) return false;

  unbindRelocateListener();
  closeCompetingTools();

  const existing = input.id ? getMarkerById(input.id) : null;
  const isEdit = Boolean(existing);
  const cat = m.normalizeMarkerCategory(input.cat || (existing && existing.cat) || 'pin');
  const color = m.normalizeMarkerColor(input.color || (existing && existing.color), cat);
  const rawEle = input.ele !== undefined ? input.ele : (input.alt !== undefined ? input.alt : (existing ? existing.ele : null));
  const ele = Number.isFinite(Number(rawEle)) && rawEle !== null ? Math.round(Number(rawEle)) : null;
  const eleSource = ele !== null ? (input.eleSource || (existing && existing.eleSource) || 'manual') : null;
  const nearby = m.findNearbyMarkers(lat, lon, getMarkers(), { excludeId: existing ? existing.id : null });

  mode = isEdit ? 'edit' : 'create';
  selectedId = existing ? existing.id : null;
  reloc = null;
  draft = {
    id: existing ? existing.id : null,
    lat: +lat.toFixed(6), lon: +lon.toFixed(6),
    ele, eleSource, cat, color,
    colorTouched: isEdit || Boolean(input.color),
    name: typeof input.name === 'string' ? input.name : (existing ? existing.name : ''),
    note: typeof input.note === 'string' ? input.note : (existing ? existing.note : ''),
    nearbyCount: nearby.length,
    loadingDem: ele === null
  };
  notifyCard();

  if (ele === null) {
    const reqId = ++demReqSeq;
    queryOfflineDemEle(draft.lat, draft.lon).then((q) => {
      if (reqId !== demReqSeq || !draft) return;
      draft.ele = q.ele;
      draft.eleSource = q.eleSource;
      draft.loadingDem = false;
      notifyCard();
    });
  }
  return true;
}

export function openMarkerEdit(id) {
  const mk = getMarkerById(id || selectedId);
  return mk ? openMarkerCreate(mk) : false;
}

export function setMarkerDraftCategory(catId) {
  if (!draft) return;
  const m = hm();
  draft.cat = m ? m.normalizeMarkerCategory(catId) : catId;
  if (!draft.colorTouched && m) draft.color = m.getMarkerCategory(draft.cat).defaultColor;
  notifyCard();
}

export function setMarkerDraftColor(colorId) {
  if (!draft) return;
  const m = hm();
  draft.color = m ? m.normalizeMarkerColor(colorId, draft.cat) : colorId;
  draft.colorTouched = true;
  notifyCard();
}

export function setMarkerDraftField(field, value) {
  if (!draft) return;
  if (field === 'name') draft.name = String(value == null ? '' : value);
  else if (field === 'note') draft.note = String(value == null ? '' : value);
}

export async function saveMarkerDraft() {
  if (!draft) return null;
  const m = hm();
  if (!m) return null;
  const now = Date.now();
  const existing = draft.id ? getMarkerById(draft.id) : null;
  const isGlove = typeof document !== 'undefined' && document.body && document.body.classList.contains('g-glove');
  const trimmedName = isGlove ? (existing ? existing.name : '') : String(draft.name || '').trim();
  const finalName = trimmedName || m.generateMarkerAutoName(draft.cat, draft.ele, getMarkers(), existing ? existing.id : null);

  const norm = m.normalizeMarker({
    id: existing ? existing.id : ('mk' + now),
    name: finalName, lat: draft.lat, lon: draft.lon,
    ele: draft.ele, eleSource: draft.eleSource,
    cat: draft.cat, color: draft.color,
    note: String(draft.note || '').trim(),
    createdAt: existing ? existing.createdAt : now, updatedAt: now
  }, { nowMs: now });
  if (!norm) return null;

  upsertMarkerRecord(norm);
  draft = null;
  mode = 'inspect';
  selectedId = norm.id;
  await persistMarkers();
  notifyCard();
  notifyHud();
  return norm;
}

export function cancelMarkerEdit() {
  if (mode === 'edit' && selectedId && getMarkerById(selectedId)) {
    draft = null;
    mode = 'inspect';
    notifyCard();
    return;
  }
  closeMarkerTool();
}

export function startMarkerRelocate(id) {
  const mk = getMarkerById(id || selectedId);
  if (!mk) return false;
  unbindRelocateListener();
  mode = 'relocate';
  selectedId = mk.id;
  draft = null;
  reloc = {
    origin: { lat: mk.lat, lon: mk.lon, ele: mk.ele, eleSource: mk.eleSource },
    pt: { lat: mk.lat, lon: mk.lon },
    ele: mk.ele, eleSource: mk.eleSource, loading: false
  };
  flyToCoords(mk.lat, mk.lon);
  if (coreState.map && typeof coreState.map.on === 'function') {
    relocateBound = true; relocDragging = false;
    coreState.map.on('moveend', onRelocateMoveEnd);
    coreState.map.on('dragstart', onRelocDragStart);
    coreState.map.on('dragend', onRelocDragEnd);
  }
  notifyCard(); notifyHud();
  return true;
}

export async function confirmMarkerRelocate() {
  if (mode !== 'relocate' || !selectedId) return false;
  const mk = getMarkerById(selectedId), curReloc = reloc;
  unbindRelocateListener();
  if (!mk) { closeMarkerTool(); return false; }
  const liveCtr = coreState.map && typeof coreState.map.getCenter === 'function' ? coreState.map.getCenter() : null;
  const pt = liveCtr ? { lat: liveCtr.lat, lon: liveCtr.lng } : ((curReloc && curReloc.pt) || (curReloc && curReloc.origin));
  const samePt = Boolean(pt && curReloc && curReloc.pt && Math.abs(curReloc.pt.lat - pt.lat) < 1e-6 && Math.abs(curReloc.pt.lon - pt.lon) < 1e-6);
  if (pt) { mk.lat = +Number(pt.lat).toFixed(6); mk.lon = mk.lng = +Number(pt.lon).toFixed(6); }
  if (samePt && curReloc && curReloc.ele != null) {
    mk.ele = mk.alt = curReloc.ele; mk.eleSource = curReloc.eleSource || 'dem';
  } else {
    const q = await queryOfflineDemEle(mk.lat, mk.lon);
    mk.ele = mk.alt = q.ele; mk.eleSource = q.eleSource;
  }
  mk.updatedAt = Date.now(); mode = 'inspect'; reloc = null;
  await persistMarkers();
  notifyCard(); notifyHud();
  return true;
}

export function cancelMarkerRelocate() {
  unbindRelocateListener(); reloc = null;
  if (selectedId && getMarkerById(selectedId)) { mode = 'inspect'; notifyCard(); }
  else closeMarkerTool();
  notifyHud();
}

export async function deleteMarkerById(id) {
  const targetId = id || selectedId;
  if (!targetId || !removeMarkerRecord(targetId)) return false;
  if (typeof globalThis.gSnapMk !== 'undefined' && globalThis.gSnapMk && globalThis.gSnapMk.id === targetId) {
    globalThis.gSnapMk = null;
  }
  if (selectedId === targetId) {
    unbindRelocateListener();
    mode = 'closed'; selectedId = null; draft = null; reloc = null;
  }
  await persistMarkers();
  notifyCard(); notifyHud();
  return true;
}

export function closeMarkerTool() {
  unbindRelocateListener();
  const wasActive = mode !== 'closed';
  mode = 'closed'; selectedId = null; draft = null; reloc = null;
  if (wasActive) notifyCard();
  else syncMarkerMapLayer();
}

export function getMarkerSnapshot() {
  const m = hm();
  const list = getMarkers();
  const marker = selectedId ? getMarkerById(selectedId) : null;
  const refPt = coreState.me || (coreState.map && typeof coreState.map.getCenter === 'function' ? coreState.map.getCenter() : null);
  const refEle = coreState.me ? (typeof globalThis.meAlt !== 'undefined' ? globalThis.meAlt : null) : null;
  const telemetry = (marker && m && typeof m.computeMarkerTelemetry === 'function')
    ? m.computeMarkerTelemetry(marker, refPt, refEle) : null;
  const autoName = (draft && m && typeof m.generateMarkerAutoName === 'function')
    ? m.generateMarkerAutoName(draft.cat, draft.ele, list, draft.id) : '';
  return {
    active: mode !== 'closed', mode, selectedId, marker, telemetry,
    hasGps: Boolean(coreState.me),
    draft: draft ? { ...draft, autoName } : null,
    relocate: mode === 'relocate' && reloc ? { ...reloc } : null,
    count: list.length
  };
}

export {
  initMarkerStore, getMarkers, getMarkerById, setMarkersList,
  persistMarkers, redrawMarkerLayer, queryMarkerAtPoint
};
