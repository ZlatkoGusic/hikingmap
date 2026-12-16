// ViaPeak — Tactical Field Marker .vp-card HTML Builders (0 inline styles, <= 350 lines)
import { markerIconSvg } from './marker-icons.js';

export const MARKER_COORD_MODES = ['dd', 'dms', 'utm'];
export const MARKER_COORD_LABELS = { dd: 'DD', dms: 'DMS', utm: 'UTM' };

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');

function fmtEle(ele) {
  if (!Number.isFinite(ele)) return '—';
  return String(Math.round(ele)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' m';
}

function fmtDateShort(ts) {
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  const d = new Date(ts);
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.';
}

export function fmtMarkerCoords(pt, fmt) {
  if (!pt || !Number.isFinite(pt.lat)) return '—';
  const lon = pt.lon !== undefined ? pt.lon : pt.lng;
  if (!Number.isFinite(lon)) return '—';
  if (fmt === 'dms' && typeof dms === 'function') return dms(pt.lat, 'N', 'S') + ' ' + dms(lon, 'E', 'W');
  if (fmt === 'utm' && typeof utm === 'function') return utm(pt.lat, lon);
  return pt.lat.toFixed(5) + ', ' + lon.toFixed(5);
}

function buildInspectDeepHtml(mk, tel, catDef, ui) {
  const coordTxt = fmtMarkerCoords(mk, ui.coordFmt);
  const eleVal = fmtEle(mk.ele);
  const eleSub = tel && tel.deltaEleText
    ? ((tel.deltaEleM >= 0 ? '▲ ' : '▼ ') + tel.deltaEleText)
    : (mk.eleSource === 'dem' ? 'DEM' : (mk.eleSource === 'gpx' ? 'GPX' : (mk.ele != null ? 'Ručno' : 'Bez DEM')));
  const distVal = tel ? tel.distText : '—';
  const azSub = tel && tel.bearingDeg != null ? (tel.bearingText + (tel.cardinal ? ' ' + tel.cardinal : '')) : '—';
  const isDelArm = ui.delConfirmId === mk.id;

  return '<div class="vp-body">' +
    '<div class="vp-coords" data-vp-coords-row="deep">' +
      '<span class="vp-coord-txt vp-coord-val' + (ui.copiedOn ? ' is-copied' : '') + '" data-vp-mk="copy" role="button" tabindex="0">' +
        escHtml(ui.copiedOn ? 'Kopirano ✓' : coordTxt) + '</span>' +
      '<div class="vp-coords-ctls">' +
        '<button type="button" class="vp-btn vp-fmt-btn" data-vp-mk="fmt" aria-label="Format koordinata">' + MARKER_COORD_LABELS[ui.coordFmt] + '</button>' +
        '<button type="button" class="vp-btn vp-copy-ico' + (ui.copiedOn ? ' is-ok' : '') + '" data-vp-mk="copy" aria-label="Kopiraj koordinate">' + ic(ui.copiedOn ? 'check' : 'copy') + '</button>' +
      '</div></div>' +
    '<div class="vp-grid">' +
      '<div class="vp-cell"><span class="vp-k">Visina / Δ</span><strong class="vp-v">' + escHtml(eleVal) + '</strong><span class="vp-m">' + escHtml(eleSub) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">Udalj. / Azimut</span><strong class="vp-v">' + escHtml(distVal) + '</strong><span class="vp-m">' + escHtml(azSub) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">Kat. / Datum</span><strong class="vp-v">' + escHtml(catDef.label) + '</strong><span class="vp-m">' + escHtml(fmtDateShort(mk.createdAt)) + '</span></div>' +
    '</div>' +
    (mk.note ? '<div class="vp-mk-note-box">' + escHtml(mk.note) + '</div>' : '') +
    '<div class="vp-acts vp-acts-5">' +
      '<button type="button" class="vp-btn vp-act" data-vp-mk="edit">' + ic('edit') + '<span>Uredi</span></button>' +
      '<button type="button" class="vp-btn vp-act" data-vp-mk="relocate">' + ic('move') + '<span>Pomjeri</span></button>' +
      '<button type="button" class="vp-btn vp-act" data-vp-mk="route">' + ic('routeTo') + '<span>Ruta</span></button>' +
      '<button type="button" class="vp-btn vp-act" data-vp-mk="bearing">' + ic('compass') + '<span>Azimut</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (isDelArm ? ' is-danger' : '') + '" data-vp-mk="delete">' +
        ic('trash') + '<span>' + (isDelArm ? 'Potvrdi?' : 'Obriši') + '</span></button>' +
    '</div></div>';
}

export function buildInspectHtml(snap, ui) {
  const mk = snap.marker;
  const tel = snap.telemetry;
  const hm = globalThis.HikeMath;
  const catDef = hm && hm.getMarkerCategory ? hm.getMarkerCategory(mk.cat) : { id: mk.cat, label: 'Tačka' };

  const rightParts = [];
  if (tel && tel.distM != null) rightParts.push(tel.distText);
  if (tel && tel.bearingDeg != null) rightParts.push(tel.bearingText);
  if (mk.ele != null) rightParts.push(Math.round(mk.ele) + ' m');
  const rightTxt = rightParts.join(' · ') || '—';

  const subParts = [catDef.label];
  if (tel && tel.deltaEleText) subParts.push((tel.deltaEleM >= 0 ? '▲ ' : '▼ ') + tel.deltaEleText);
  if (mk.note) subParts.push(mk.note);
  else subParts.push(fmtMarkerCoords(mk, 'dd'));

  return '<div class="vp-card' + (ui.expanded ? ' is-expanded' : '') + '" data-vp-tool="marker" data-vp-stage="inspect" data-mcat="' + escHtml(mk.cat) + '" data-mcolor="' + escHtml(mk.color) + '">' +
    '<div class="vp-grab" data-vp-mk="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row"><button type="button" class="vp-btn vp-head" data-vp-mk="toggle" aria-expanded="' + (ui.expanded ? 'true' : 'false') + '">' +
      '<span class="vp-mk-head-main">' +
        '<span class="vp-mk-badge" data-mcolor="' + escHtml(mk.color) + '">' + markerIconSvg(mk.cat) + '</span>' +
        '<strong class="vp-mk-title">' + escHtml(mk.name) + '</strong>' +
      '</span>' +
      '<span class="vp-mk-tel">' + escHtml(rightTxt) + '</span>' +
    '</button></div>' +
    '<div class="vp-sub vp-mk-sub"><span>' + escHtml(subParts.join(' · ')) + '</span></div>' +
    (ui.expanded ? buildInspectDeepHtml(mk, tel, catDef, ui) : '') +
  '</div>';
}

export function buildEditorHtml(snap, glove) {
  const d = snap.draft;
  const hm = globalThis.HikeMath;
  const cats = (hm && hm.MARKER_CATEGORIES) || [];
  const cols = (hm && hm.MARKER_COLORS) || [];
  const isEdit = snap.mode === 'edit';
  const eleTxt = d.loadingDem ? 'DEM…' : (d.ele != null ? Math.round(d.ele) + ' m' : '—');
  const titleTxt = glove ? (isEdit && d.name ? d.name : d.autoName) : (isEdit ? 'Uredi marker' : 'Novi marker');

  let catHtml = '<div class="vp-mk-cats" role="group" aria-label="Kategorija">';
  for (let i = 0; i < cats.length; i++) {
    const c = cats[i];
    const act = c.id === d.cat;
    catHtml += '<button type="button" class="vp-btn vp-mk-cat' + (act ? ' is-active' : '') + '" data-vp-mk="cat:' + c.id + '" data-mcolor="' + (act ? escHtml(d.color) : c.defaultColor) + '">' +
      markerIconSvg(c.id) + '<span>' + escHtml(c.label) + '</span></button>';
  }
  catHtml += '</div>';

  let colHtml = '<div class="vp-mk-colors" role="group" aria-label="Boja">';
  for (let i = 0; i < cols.length; i++) {
    const co = cols[i];
    const act = co.id === d.color;
    colHtml += '<button type="button" class="vp-btn vp-mk-col' + (act ? ' is-active' : '') + '" data-vp-mk="col:' + co.id + '" data-mcolor="' + co.id + '" aria-label="' + escHtml(co.label) + '" aria-pressed="' + (act ? 'true' : 'false') + '">' +
      '<span class="vp-mk-dot" data-mcolor="' + co.id + '"></span></button>';
  }
  colHtml += '</div>';

  const proxHtml = d.nearbyCount > 0 ? '<div class="vp-mk-prox">Blizu postojeći marker (≤ 15 m)</div>' : '';
  const inputsHtml = glove ? '' : (
    '<div class="vp-mk-inputs">' +
      '<input type="text" class="vp-mk-in" data-vp-mk-in="name" maxlength="60" placeholder="' + escHtml(d.autoName) + '" value="' + escHtml(d.name) + '" aria-label="Naziv markera">' +
      '<input type="text" class="vp-mk-in" data-vp-mk-in="note" maxlength="160" placeholder="Bilješka (opciono)" value="' + escHtml(d.note) + '" aria-label="Bilješka">' +
    '</div>'
  );

  return '<div class="vp-card is-expanded" data-vp-tool="marker" data-vp-stage="' + escHtml(snap.mode) + '" data-mcat="' + escHtml(d.cat) + '" data-mcolor="' + escHtml(d.color) + '">' +
    '<div class="vp-grab" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row"><div class="vp-head-static">' +
      '<span class="vp-mk-head-main">' +
        '<span class="vp-mk-badge" data-mcolor="' + escHtml(d.color) + '">' + markerIconSvg(d.cat) + '</span>' +
        '<strong class="vp-mk-title">' + escHtml(titleTxt) + '</strong>' +
      '</span>' +
      '<span class="vp-mk-tel">' + escHtml(eleTxt) + '</span>' +
    '</div></div>' +
    '<div class="vp-body">' +
      catHtml +
      '<div class="vp-mk-col-row">' + colHtml + proxHtml + '</div>' +
      inputsHtml +
      '<div class="vp-acts vp-acts-2">' +
        '<button type="button" class="vp-btn vp-act is-primary" data-vp-mk="save">' + ic('check') + '<span>Sačuvaj</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="cancel">' + ic('x') + '<span>Odustani</span></button>' +
      '</div>' +
    '</div></div>';
}

export function buildRelocateHtml(snap) {
  const rel = snap.relocate || {};
  const mk = snap.marker;
  const ptTxt = fmtMarkerCoords(rel.pt || mk, 'dd');
  const eleTxt = rel.loading ? 'DEM…' : (rel.ele != null ? Math.round(rel.ele) + ' m' : '—');
  return '<div class="vp-card" data-vp-tool="marker" data-vp-stage="relocate" data-mcolor="' + escHtml(mk ? mk.color : 'amber') + '">' +
    '<div class="vp-head-row"><div class="vp-head-static">' +
      '<strong class="vp-mk-title">Pomjeri nišan</strong>' +
      '<span class="vp-mk-tel">' + escHtml(eleTxt) + '</span>' +
    '</div></div>' +
    '<div class="vp-sub vp-mk-sub"><span>' + escHtml(ptTxt) + '</span></div>' +
    '<div class="vp-acts vp-acts-2 vp-mk-reloc-acts">' +
      '<button type="button" class="vp-btn vp-act is-primary vp-mk-reloc-btn" data-vp-mk="reloc-ok">' + ic('check') + '<span>Potvrdi</span></button>' +
      '<button type="button" class="vp-btn vp-act vp-mk-reloc-btn" data-vp-mk="reloc-cancel">' + ic('x') + '<span>Odustani</span></button>' +
    '</div></div>';
}
