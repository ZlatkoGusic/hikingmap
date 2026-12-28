// ViaPeak — Tactical Field Marker Draft Mutation Helpers (extracted from marker-tool.js, <= 90 lines)
import { coreState } from './state.js';
import { getMarkers } from './marker-store.js';
import { getLiveGpsEle } from './marker-relocate.js';

export function createMarkerDraftOps({ getMode, getDraft, getHm, notifyCard, refreshDraftDem }) {
  function setMarkerDraftSource(source) {
    const draft = getDraft();
    if (!draft || getMode() !== 'create') return false;
    const m = getHm();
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

  function setMarkerDraftCategory(catId) {
    const draft = getDraft();
    if (!draft) return;
    const m = getHm();
    const nextCat = m ? m.normalizeMarkerCategory(catId) : catId;
    if (nextCat !== draft.cat && m && typeof m.filterMarkerTagsForCategory === 'function') {
      draft.tags = m.filterMarkerTagsForCategory(draft.tags, nextCat);
    }
    draft.cat = nextCat;
    if (m) draft.color = m.getMarkerCategory(draft.cat).defaultColor;
    notifyCard();
  }

  function setMarkerDraftColor(colorId) {
    const draft = getDraft();
    if (!draft) return;
    const m = getHm();
    draft.color = m ? m.normalizeMarkerColor(colorId, draft.cat) : colorId;
    notifyCard();
  }

  function toggleMarkerDraftTag(tagLabel) {
    const draft = getDraft();
    if (!draft) return;
    const m = getHm();
    if (m && typeof m.toggleMarkerTagInList === 'function') draft.tags = m.toggleMarkerTagInList(draft.tags, tagLabel);
    notifyCard();
  }

  function toggleMarkerDraftNote(forceOpen) {
    const draft = getDraft();
    if (!draft) return;
    draft.noteOpen = typeof forceOpen === 'boolean' ? forceOpen : !draft.noteOpen;
    notifyCard();
  }

  function setMarkerDraftField(field, value) {
    const draft = getDraft();
    if (!draft) return;
    if (field === 'name') draft.name = String(value == null ? '' : value);
    else if (field === 'note') draft.note = String(value == null ? '' : value);
  }

  return {
    setMarkerDraftSource,
    setMarkerDraftCategory,
    setMarkerDraftColor,
    toggleMarkerDraftTag,
    toggleMarkerDraftNote,
    setMarkerDraftField
  };
}
