// ViaPeak — Tactical Field Marker Workflow Controller (Create/Edit/Inspect, GPS/Point Switch, Quick Tags, <= 270 lines)
import { coreState } from './state.js';
import { syncMarkerLayer, redrawMarkerLayer, queryMarkerAtPoint } from './marker-layer.js';
import {
  setMarkerStoreSync, initMarkerStore, getMarkers, getMarkerById, setMarkersList,
  persistMarkers, upsertMarkerRecord, removeMarkerRecord, queryOfflineDemEle
} from './marker-store.js';
import {
  getLiveGpsEle, closeCompetingMarkerTools, flyToMarkerCoords, createMarkerRelocator
} from './marker-relocate.js';

let mode = 'closed'; // 'closed' | 'inspect' | 'create' | 'edit' | 'relocate'
let selectedId = null;
let draft = null;
let demReqSeq = 0;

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

const relocator = createMarkerRelocator({
  isRelocating: () => mode === 'relocate',
  onCardUpdate: notifyCard
});

export function isMarkerToolActive() { return mode !== 'closed'; }
export function isMarkerRelocating() { return mode === 'relocate'; }

function refreshDraftDem(fallbackEle = null, fallbackSource = null) {
  if (!draft) return;
  const reqId = ++demReqSeq;
  draft.loadingDem = fallbackEle === null;
  queryOfflineDemEle(draft.lat, draft.lon).then((q) => {
    if (reqId !== demReqSeq || !draft) return;
    if (q.ele != null) { draft.ele = q.ele; draft.eleSource = q.eleSource || 'dem'; }
    else if (fallbackEle !== null) { draft.ele = fallbackEle; draft.eleSource = fallbackSource; }
    else { draft.ele = null; draft.eleSource = null; }
    if (draft.posSource === 'point' && draft.pointPos) {
      draft.pointPos.ele = draft.ele;
      draft.pointPos.eleSource = draft.eleSource;
    }
    draft.loadingDem = false;
    notifyCard();
  });
}

export function openMarkerInspect(id, opts = {}) {
  const mk = getMarkerById(id);
  if (!mk) return false;
  relocator.reset();
  closeCompetingMarkerTools();
  mode = 'inspect';
  selectedId = mk.id;
  draft = null;
  if (opts.fly) flyToMarkerCoords(mk.lat, mk.lon);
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

  relocator.reset();
  closeCompetingMarkerTools();

  const existing = input.id ? getMarkerById(input.id) : null;
  const isEdit = Boolean(existing);
  const cat = m.normalizeMarkerCategory(input.cat || (existing && existing.cat) || 'pin');
  const color = m.normalizeMarkerColor(input.color || (existing && existing.color), cat);
  const rawEle = input.ele !== undefined ? input.ele : (input.alt !== undefined ? input.alt : (existing ? existing.ele : null));
  const ele = Number.isFinite(Number(rawEle)) && rawEle !== null ? Math.round(Number(rawEle)) : null;
  const eleSource = ele !== null ? (input.eleSource || (existing && existing.eleSource) || 'manual') : null;
  const nearby = m.findNearbyMarkers(lat, lon, getMarkers(), { excludeId: existing ? existing.id : null });
  const initTags = m.normalizeMarkerTags ? m.normalizeMarkerTags(input.tags || (existing && existing.tags) || []) : [];
  const initNote = typeof input.note === 'string' ? input.note : (existing ? existing.note : '');
  const posSource = !isEdit && input.source === 'gps' && Boolean(coreState.me) ? 'gps' : 'point';
  const mapCtr = posSource === 'gps' && coreState.map && typeof coreState.map.getCenter === 'function' ? coreState.map.getCenter() : null;
  const ptLat = mapCtr && m.isValidMarkerCoords(mapCtr.lat, mapCtr.lng) ? +Number(mapCtr.lat).toFixed(6) : +lat.toFixed(6);
  const ptLon = mapCtr && m.isValidMarkerCoords(mapCtr.lat, mapCtr.lng) ? +Number(mapCtr.lng).toFixed(6) : +lon.toFixed(6);

  mode = isEdit ? 'edit' : 'create';
  selectedId = existing ? existing.id : null;
  draft = {
    id: existing ? existing.id : null,
    lat: +lat.toFixed(6), lon: +lon.toFixed(6),
    pointPos: { lat: ptLat, lon: ptLon, ele: posSource === 'gps' ? null : ele, eleSource: posSource === 'gps' ? null : eleSource },
    posSource, ele, eleSource, cat, color, tags: initTags,
    name: typeof input.name === 'string' ? input.name : (existing ? existing.name : ''),
    note: initNote,
    noteOpen: isEdit && Boolean(String(initNote || '').trim()),
    nearbyCount: nearby.length, loadingDem: ele === null
  };
  notifyCard();
  if (ele === null || posSource === 'gps') refreshDraftDem(ele, eleSource);
  return true;
}

export function openMarkerEdit(id) {
  const mk = getMarkerById(id || selectedId);
  return mk ? openMarkerCreate(mk) : false;
}

export function setMarkerDraftSource(source) {
  if (!draft || mode !== 'create') return false;
  const m = hm();
  if (!m) return false;
  if (source === 'gps') {
    if (!coreState.me || !m.isValidMarkerCoords(coreState.me.lat, coreState.me.lng)) return false;
    draft.posSource = 'gps';
    draft.lat = +Number(coreState.me.lat).toFixed(6);
    draft.lon = +Number(coreState.me.lng).toFixed(6);
    const gpsEle = getLiveGpsEle();
    draft.ele = gpsEle;
    draft.eleSource = gpsEle !== null ? 'gps' : null;
    draft.nearbyCount = m.findNearbyMarkers(draft.lat, draft.lon, getMarkers()).length;
    notifyCard();
    refreshDraftDem(gpsEle, gpsEle !== null ? 'gps' : null);
    return true;
  }
  if (source === 'point' && draft.pointPos) {
    draft.posSource = 'point';
    draft.lat = draft.pointPos.lat; draft.lon = draft.pointPos.lon;
    draft.ele = draft.pointPos.ele; draft.eleSource = draft.pointPos.eleSource;
    draft.nearbyCount = m.findNearbyMarkers(draft.lat, draft.lon, getMarkers()).length;
    notifyCard();
    if (draft.ele === null) refreshDraftDem(null, null);
    return true;
  }
  return false;
}

export function setMarkerDraftCategory(catId) {
  if (!draft) return;
  const m = hm();
  const nextCat = m ? m.normalizeMarkerCategory(catId) : catId;
  if (nextCat !== draft.cat && m && typeof m.filterMarkerTagsForCategory === 'function') {
    draft.tags = m.filterMarkerTagsForCategory(draft.tags, nextCat);
  }
  draft.cat = nextCat;
  if (m) draft.color = m.getMarkerCategory(draft.cat).defaultColor;
  notifyCard();
}

export function setMarkerDraftColor(colorId) {
  if (!draft) return;
  const m = hm();
  draft.color = m ? m.normalizeMarkerColor(colorId, draft.cat) : colorId;
  notifyCard();
}

export function toggleMarkerDraftTag(tagLabel) {
  if (!draft) return;
  const m = hm();
  if (m && typeof m.toggleMarkerTagInList === 'function') draft.tags = m.toggleMarkerTagInList(draft.tags, tagLabel);
  notifyCard();
}

export function toggleMarkerDraftNote(forceOpen) {
  if (!draft) return;
  draft.noteOpen = typeof forceOpen === 'boolean' ? forceOpen : !draft.noteOpen;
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
    cat: draft.cat, color: draft.color, tags: draft.tags,
    note: String(draft.note || '').trim(),
    createdAt: existing ? existing.createdAt : now, updatedAt: now
  }, { nowMs: now });
  if (!norm) return null;

  upsertMarkerRecord(norm);
  draft = null; mode = 'inspect'; selectedId = norm.id;
  await persistMarkers();
  notifyCard(); notifyHud();
  return norm;
}

export function cancelMarkerEdit() {
  if (mode === 'edit' && selectedId && getMarkerById(selectedId)) {
    draft = null; mode = 'inspect'; notifyCard(); return;
  }
  closeMarkerTool();
}

export function startMarkerRelocate(id) {
  const mk = getMarkerById(id || selectedId);
  if (!mk) return false;
  mode = 'relocate'; selectedId = mk.id; draft = null;
  relocator.start(mk);
  notifyCard(); notifyHud();
  return true;
}

export async function confirmMarkerRelocate() {
  if (mode !== 'relocate' || !selectedId) return false;
  const mk = getMarkerById(selectedId);
  if (!mk) { closeMarkerTool(); return false; }
  await relocator.resolveTarget(mk);
  mode = 'inspect';
  await persistMarkers();
  notifyCard(); notifyHud();
  return true;
}

export function cancelMarkerRelocate() {
  relocator.reset();
  if (selectedId && getMarkerById(selectedId)) { mode = 'inspect'; notifyCard(); }
  else closeMarkerTool();
  notifyHud();
}

export async function deleteMarkerById(id) {
  const targetId = id || selectedId;
  if (!targetId || !removeMarkerRecord(targetId)) return false;
  if (typeof globalThis.gSnapMk !== 'undefined' && globalThis.gSnapMk && globalThis.gSnapMk.id === targetId) globalThis.gSnapMk = null;
  if (selectedId === targetId) { relocator.reset(); mode = 'closed'; selectedId = null; draft = null; }
  await persistMarkers();
  notifyCard(); notifyHud();
  return true;
}

export function closeMarkerTool() {
  relocator.reset();
  const wasActive = mode !== 'closed';
  mode = 'closed'; selectedId = null; draft = null;
  if (wasActive) notifyCard();
  else syncMarkerMapLayer();
}

export function getMarkerSnapshot() {
  const m = hm();
  const list = getMarkers();
  const marker = selectedId ? getMarkerById(selectedId) : null;
  const hasGps = Boolean(coreState.me && m && m.isValidMarkerCoords(coreState.me.lat, coreState.me.lng));
  const gpsEle = hasGps ? getLiveGpsEle() : null;
  const telemetry = (marker && m && typeof m.computeMarkerTelemetry === 'function')
    ? m.computeMarkerTelemetry(marker, hasGps ? coreState.me : null, gpsEle) : null;
  const autoName = (draft && m && typeof m.generateMarkerAutoName === 'function')
    ? m.generateMarkerAutoName(draft.cat, draft.ele, list, draft.id) : '';
  return {
    active: mode !== 'closed', mode, selectedId, marker, telemetry, hasGps, gpsEle,
    draft: draft ? { ...draft, tags: Array.isArray(draft.tags) ? draft.tags.slice() : [], autoName } : null,
    relocate: mode === 'relocate' ? relocator.getSnapshot() : null,
    count: list.length
  };
}

export {
  initMarkerStore, getMarkers, getMarkerById, setMarkersList,
  persistMarkers, redrawMarkerLayer, queryMarkerAtPoint
};
