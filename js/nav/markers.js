// ViaPeak — Tactical Field Markers Bridge, Upgraded Folder List & GPX 1.1 Export (<= 350 lines)
import { navState, catOf } from './state.js';
import { t, getLang, onLangChange } from '../core/i18n.js';
import { routeToPoint } from './route-planner.js';
import { markerIconSvg } from '../ui/marker-icons.js';

let markersBound = false;
let listFilterCat = 'all';

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

export const saveMarks = () => {
  if (typeof globalThis.gPersistMarkers === 'function') return globalThis.gPersistMarkers();
  return dbSet('meta', 'marks', navState.MK);
};

export function drawMarks() {
  if (navState.mkLayer && typeof navState.mkLayer.clearLayers === 'function') {
    navState.mkLayer.clearLayers();
  }
  if (typeof globalThis.gSyncMarkerMapLayer === 'function') {
    globalThis.gSyncMarkerMapLayer();
  }
}

export function markHere() {
  const p = me || map.getCenter();
  markForm({ lat: p.lat, lng: p.lng, alt: me ? navState.meAlt : null, source: me ? 'gps' : 'point' });
}

export function markPick() {
  gMarkMode = true;
  gMarkDraftPaused = false;
  sheet();
  mode = null;
  gObjPick = false;
  gSnapMk = null;
  info.innerHTML = '';
  prof.style.display = 'none';
  navState.pickCb = p => {
    gMarkMode = false;
    const nm = gLastPlace && dist(p, gLastPlace.ll) < 250 ? gLastPlace.name : '';
    markForm({ lat: p.lat, lng: p.lng, name: nm });
  };
  gUpdateCross();
  gTickHud();
}

export function markForm(d) {
  if (!d) return;
  gMarkMode = false;
  gMarkDraftPaused = false;
  navState.mkDraft = null;
  if (typeof globalThis.gOpenMarkerCreate === 'function') {
    globalThis.gOpenMarkerCreate(d);
  }
}

export const mkPick = k => {
  if (typeof globalThis.gSetMarkerDraftCategory === 'function') {
    globalThis.gSetMarkerDraftCategory(k);
  }
};

export async function markSave() {
  if (typeof globalThis.gSaveMarkerDraft === 'function') {
    return globalThis.gSaveMarkerDraft();
  }
  return null;
}

export function markInfo(id) {
  if (typeof globalThis.gOpenMarkerInspect === 'function') {
    globalThis.gOpenMarkerInspect(id);
  }
}

export async function routeToMark(id) {
  const m = navState.MK.find(x => x.id === id);
  if (!m) return;
  return routeToPoint(L.latLng(m.lat, m.lng !== undefined ? m.lng : m.lon), m.name, id);
}

export const markEdit = id => {
  if (typeof globalThis.gOpenMarkerEdit === 'function') {
    globalThis.gOpenMarkerEdit(id);
  }
};

export function markDel(id, fromList = false) {
  const m = navState.MK.find(x => x.id === id);
  if (!m) return;
  sheet('<b>' + escHtml(t('mark.delTitle')) + '</b><div class="kv">' + escHtml(t('mark.delMsg', { name: m.name })) + '</div>' +
    '<div class="row actRow"><button class="red" onclick="markDelYes(\'' + escHtml(id) + '\',' + (fromList ? 'true' : 'false') + ')">' + escHtml(t('mark.delYes')) + '</button>' +
    '<button class="gray" onclick="' + (fromList ? 'markList()' : 'sheet()') + '">' + escHtml(t('nav.cancel')) + '</button></div>');
}

export async function markDelYes(id, fromList = false) {
  if (typeof globalThis.gDeleteMarkerById === 'function') {
    await globalThis.gDeleteMarkerById(id);
  } else {
    navState.MK = navState.MK.filter(x => x.id !== id);
    await saveMarks();
    drawMarks();
  }
  if (fromList) markList();
  else sheet();
}

export function markListFilter(catId) {
  listFilterCat = catId || 'all';
  markList();
  if (typeof document !== 'undefined' && document.body && document.body.classList.contains('g-glove') && typeof gSheetItems === 'function' && typeof gSheetHighlight === 'function') {
    const items = gSheetItems();
    const idx = items.findIndex(el => el.getAttribute('data-ml-cat') === listFilterCat);
    if (idx >= 0 && typeof gSheetIdx !== 'undefined') gSheetIdx = idx;
    gSheetHighlight(0);
  }
}

export function markListOpen(id) {
  gReturnMenu = null;
  sheet();
  if (typeof globalThis.gOpenMarkerInspect === 'function') {
    globalThis.gOpenMarkerInspect(id, { fly: true });
  }
}

export function markList() {
  const hm = globalThis.HikeMath;
  const all = navState.MK || [];
  const r = refPt();

  // Keep category filter valid if markers changed
  const presentCats = new Set(all.map(m => (hm && hm.normalizeMarkerCategory ? hm.normalizeMarkerCategory(m.cat) : m.cat)));
  if (listFilterCat !== 'all' && !presentCats.has(listFilterCat)) listFilterCat = 'all';

  const items = (hm && typeof hm.filterAndSortMarkers === 'function')
    ? hm.filterAndSortMarkers(all, { cat: listFilterCat, sortBy: 'dist', refPt: r })
    : all.slice();

  const lang = getLang();
  let chipsHtml = '';
  if (all.length > 0 && hm && Array.isArray(hm.MARKER_CATEGORIES)) {
    const allCats = hm.MARKER_CATEGORIES.concat(Array.isArray(hm.LEGACY_MARKER_CATEGORIES) ? hm.LEGACY_MARKER_CATEGORIES : []);
    chipsHtml = '<div class="vp-ml-chips" role="group" aria-label="' + escHtml(t('mark.filterAria')) + '">' +
      '<button type="button" class="vp-ml-chip' + (listFilterCat === 'all' ? ' is-active' : '') + '" data-ml-cat="all" onclick="markListFilter(\'all\')">' + escHtml(t('mark.allCount', { n: all.length })) + '</button>';
    for (let i = 0; i < allCats.length; i++) {
      const c = allCats[i];
      if (!presentCats.has(c.id)) continue;
      const cnt = all.filter(m => hm.normalizeMarkerCategory(m.cat) === c.id).length;
      const chipLbl = typeof hm.getMarkerCategoryLabel === 'function' ? hm.getMarkerCategoryLabel(c.id, lang) : catOf(c.id).n;
      chipsHtml += '<button type="button" class="vp-ml-chip' + (listFilterCat === c.id ? ' is-active' : '') + '" data-ml-cat="' + c.id + '" data-cat="' + c.id + '" data-mcolor="' + c.defaultColor + '" onclick="markListFilter(\'' + c.id + '\')">' +
        markerIconSvg(c.id, 'vp-ml-chip-ico') + '<span>' + escHtml(chipLbl) + ' ' + cnt + '</span></button>';
    }
    chipsHtml += '</div>';
  }

  const fmtTag = (tg) => (hm && typeof hm.getMarkerQuickTagLabel === 'function' ? hm.getMarkerQuickTagLabel(tg, lang) : tg);
  const rowsHtml = items.map(m => {
    const cat = hm && hm.normalizeMarkerCategory ? hm.normalizeMarkerCategory(m.cat) : (m.cat || 'pin');
    const col = hm && hm.normalizeMarkerColor ? hm.normalizeMarkerColor(m.color, cat) : 'amber';
    const tel = hm && hm.computeMarkerTelemetry ? hm.computeMarkerTelemetry(m, r) : null;
    const distTxt = tel ? tel.distText : fmtD(dist(r, m));
    const ele = m.ele != null ? m.ele : m.alt;
    const catLbl = hm && typeof hm.getMarkerCategoryLabel === 'function' ? hm.getMarkerCategoryLabel(cat, lang) : catOf(cat).n;
    const metaParts = [catLbl];
    if (ele != null) metaParts.push(Math.round(ele) + ' m');
    if (tel && tel.bearingDeg != null) metaParts.push(tel.bearingText);
    if (Array.isArray(m.tags) && m.tags.length) metaParts.push(m.tags.slice(0, 2).map(fmtTag).join(', '));
    return '<div class="vp-ml-row">' +
      '<button type="button" class="vp-ml-main" onclick="markListOpen(\'' + escHtml(m.id) + '\')">' +
        '<span class="vp-mk-badge vp-ml-badge" data-cat="' + escHtml(cat) + '" data-mcolor="' + escHtml(col) + '">' + markerIconSvg(cat) + '</span>' +
        '<span class="vp-ml-txt">' +
          '<strong class="vp-ml-name">' + escHtml(m.name) + '</strong>' +
          '<span class="vp-ml-meta">' + escHtml(metaParts.join(' · ')) + '</span>' +
        '</span>' +
        '<span class="vp-ml-dist">' + escHtml(distTxt) + '</span>' +
      '</button>' +
    '</div>';
  }).join('');

  const body = all.length
    ? chipsHtml + '<div class="vp-ml-list">' + (rowsHtml || '<p class="sheetEmpty">' + escHtml(t('mark.emptyCat')) + '</p>') + '</div>' +
      '<div class="row actRow vp-ml-foot"><button type="button" class="gray" onclick="exportMarks()">' + escHtml(t('mark.exportGpxCount', { n: items.length })) + '</button></div>'
    : '<p class="sheetEmpty">' + escHtml(t('mark.empty')) + '</p>';

  sheet('<div data-vp-sheet="marks"><b>' + escHtml(t('mark.listTitle', { n: all.length })) + '</b>' + body + '</div>');
}

export const markListRefresh = () => {
  if ($('sheet') && $('sheet').style.display === 'block' && $('sheet').querySelector('[data-vp-sheet="marks"]')) {
    markList();
  }
};

export function exportMarks() {
  const hm = globalThis.HikeMath;
  const all = navState.MK || [];
  const toExport = (listFilterCat !== 'all' && hm && typeof hm.filterAndSortMarkers === 'function')
    ? hm.filterAndSortMarkers(all, { cat: listFilterCat, sortBy: 'name' })
    : all;
  const x = (hm && typeof hm.serializeMarkersToGpx === 'function')
    ? hm.serializeMarkersToGpx(toExport, { creator: 'ViaPeak' })
    : '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1"></gpx>';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([x], { type: 'application/gpx+xml' }));
  a.download = 'viapeak-markeri.gpx';
  a.click();
}

export function initMarkers() {
  if (markersBound) return;
  markersBound = true;
  if (typeof globalThis !== 'undefined') {
    globalThis.markListFilter = markListFilter;
    globalThis.markListOpen = markListOpen;
  }
  navState.mkLayer = globalThis.L ? globalThis.L.layerGroup().addTo(map) : null;
  if (typeof globalThis.gInitMarkerStore === 'function') {
    globalThis.gInitMarkerStore();
  }
  onLangChange(() => markListRefresh());
}
