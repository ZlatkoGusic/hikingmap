// ViaPeak — Tactical Field Marker .vp-card HTML Builders (Unified Slide-Sheet Standard, 0 inline styles, <= 280 lines)
import { markerIconSvg } from './marker-icons.js';
import { MARKER_CHEV_UP_SVG, MARKER_CHEV_DOWN_SVG } from './marker-card-sheet.js';
import { t, getLang } from '../core/i18n.js';

export const MARKER_COORD_MODES = ['dd', 'dms', 'utm'];
export const MARKER_COORD_LABELS = { dd: 'DD', dms: 'DMS', utm: 'UTM' };

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');

function fmtEle(ele) {
  if (!Number.isFinite(ele)) return '—';
  return String(Math.round(ele)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' m';
}

export function fmtMarkerCoords(pt, fmt) {
  if (!pt || !Number.isFinite(pt.lat)) return '—';
  const lon = pt.lon !== undefined ? pt.lon : pt.lng;
  if (!Number.isFinite(lon)) return '—';
  if (fmt === 'dms' && typeof dms === 'function') return dms(pt.lat, 'N', 'S') + ' ' + dms(lon, 'E', 'W');
  if (fmt === 'utm' && typeof utm === 'function') return utm(pt.lat, lon);
  return pt.lat.toFixed(5) + ', ' + lon.toFixed(5);
}

export function getQuickTagListForDraft(draft) {
  const hm = globalThis.HikeMath;
  const presets = (hm && typeof hm.getMarkerQuickTags === 'function') ? hm.getMarkerQuickTags(draft.cat) : [];
  const active = Array.isArray(draft.tags) ? draft.tags : [];
  const out = presets.slice();
  const seen = new Set(out.map(t => t.toLowerCase()));
  for (let i = 0; i < active.length; i++) {
    const t = active[i];
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}

export function buildInspectHtml(snap, ui = {}) {
  const mk = snap.marker;
  const tel = snap.telemetry;
  const hasGps = Boolean(snap.hasGps);
  const expanded = Boolean(ui.expanded);
  const isDelArm = ui.delConfirmId === mk.id;
  const hm = globalThis.HikeMath;
  const lang = ui.lang || getLang();
  const catLbl = hm && typeof hm.getMarkerCategoryLabel === 'function'
    ? hm.getMarkerCategoryLabel(mk.cat, lang)
    : ((hm && hm.getMarkerCategory ? hm.getMarkerCategory(mk.cat).label : t('mark.cat.other')));
  const coordTxt = fmtMarkerCoords(mk, ui.coordFmt || 'dd');
  const eleTxt = fmtEle(mk.ele);

  const distVal = hasGps && tel && tel.distM != null ? tel.distText : '—';
  const distSub = hasGps && tel && tel.distM != null ? t('mk.airDist') : t('tool.waitGps');

  let dEleVal = '—';
  let dEleSub = t('tool.waitGps');
  if (hasGps) {
    if (tel && tel.deltaEleText != null) {
      dEleVal = tel.deltaEleText;
      dEleSub = t('mk.fromYourElev');
    } else {
      dEleVal = '—';
      dEleSub = t('tool.noElev');
    }
  }

  const azVal = hasGps && tel && tel.bearingDeg != null
    ? (tel.bearingText + (tel.cardinal ? ' ' + tel.cardinal : ''))
    : '—';
  const azSub = hasGps && tel && tel.backBearingText && tel.backBearingText !== '—'
    ? t('mk.backAz', { val: tel.backBearingText })
    : t('tool.waitGps');

  const glanceParts = [coordTxt];
  if (distVal !== '—') glanceParts.push(distVal);
  if (azVal !== '—') glanceParts.push(azVal);
  const glanceSub = glanceParts.join(' · ');

  const tags = Array.isArray(mk.tags) ? mk.tags : [];
  const hasMeta = tags.length > 0 || Boolean(mk.note);
  let metaHtml = '';
  if (hasMeta) {
    const fmtTag = (tag) => (hm && typeof hm.getMarkerQuickTagLabel === 'function' ? hm.getMarkerQuickTagLabel(tag, lang) : tag);
    const tagsHtml = tags.length
      ? '<div class="vp-mk-tag-list">' + tags.map(tag => '<span class="vp-mk-tag-pill" data-cat="' + escHtml(mk.cat) + '">' + escHtml(fmtTag(tag)) + '</span>').join('') + '</div>'
      : '';
    const noteHtml = mk.note ? '<div class="vp-mk-note-txt">' + escHtml(mk.note) + '</div>' : '';
    metaHtml = '<div class="vp-mk-meta-box">' + tagsHtml + noteHtml + '</div>';
  }

  const touch = Boolean(ui.touch);
  const chev = expanded ? MARKER_CHEV_DOWN_SVG : MARKER_CHEV_UP_SVG;
  const headAria = expanded ? t('mk.collapseAria') : t('mk.expandAria');
  const headInner =
    '<span class="vp-mk-head-main">' +
      '<span class="vp-mk-badge" data-cat="' + escHtml(mk.cat) + '" data-mcolor="' + escHtml(mk.color) + '">' + markerIconSvg(mk.cat) + '</span>' +
      '<span class="vp-mk-head-txt">' +
        '<strong class="vp-mk-title">' + escHtml(mk.name) + '</strong>' +
        '<span class="vp-mk-cat-lbl">' + escHtml(catLbl) + '</span>' +
      '</span>' +
    '</span>' +
    '<span class="vp-mk-head-r">' +
      '<span class="vp-mk-ele">' + escHtml(eleTxt) + '</span>' +
      (touch ? '' : '<span class="vp-mk-chev" aria-hidden="true">' + chev + '</span>') +
    '</span>';

  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="marker" data-vp-stage="inspect" data-cat="' + escHtml(mk.cat) + '" data-mcolor="' + escHtml(mk.color) + '">' +
    (touch ? '' : '<div class="vp-grab" data-vp-mk="toggle" aria-hidden="true"><span></span></div>') +
    '<div class="vp-head-row">' +
      (touch
        ? '<div class="vp-head-static vp-mk-head">' + headInner + '</div>'
        : '<button type="button" class="vp-btn vp-head vp-mk-head" data-vp-mk="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-label="' + escHtml(headAria) + '">' + headInner + '</button>') +
    '</div>' +
    '<div class="vp-sub vp-mk-sub"' + (touch ? '' : ' data-vp-mk="toggle"') + '><span>' + escHtml(glanceSub) + '</span></div>' +
    '<div class="vp-body vp-deep">' +
      metaHtml +
      '<div class="vp-coords" data-vp-coords-row="inspect">' +
        '<span class="vp-coord-txt vp-coord-val' + (ui.copiedOn ? ' is-copied' : '') + '" data-vp-mk="copy" role="button" tabindex="0">' +
          escHtml(ui.copiedOn ? t('tool.copied') : coordTxt) + '</span>' +
        '<div class="vp-coords-ctls">' +
          '<button type="button" class="vp-btn vp-fmt-btn" data-vp-mk="fmt" aria-label="' + escHtml(t('tool.coordFmtAria')) + '">' + MARKER_COORD_LABELS[ui.coordFmt || 'dd'] + '</button>' +
          '<button type="button" class="vp-btn vp-copy-ico' + (ui.copiedOn ? ' is-ok' : '') + '" data-vp-mk="copy" aria-label="' + escHtml(t('tool.copyCoordsAria')) + '">' + ic(ui.copiedOn ? 'check' : 'copy') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="vp-grid">' +
        '<div class="vp-cell"><span class="vp-k">' + escHtml(t('mk.lblDist')) + '</span><strong class="vp-v">' + escHtml(distVal) + '</strong><span class="vp-m">' + escHtml(distSub) + '</span></div>' +
        '<div class="vp-cell"><span class="vp-k">' + escHtml(t('mk.lblElevDiff')) + '</span><strong class="vp-v">' + escHtml(dEleVal) + '</strong><span class="vp-m">' + escHtml(dEleSub) + '</span></div>' +
        '<div class="vp-cell"><span class="vp-k">' + escHtml(t('mk.lblBearing')) + '</span><strong class="vp-v">' + escHtml(azVal) + '</strong><span class="vp-m">' + escHtml(azSub) + '</span></div>' +
      '</div>' +
      '<div class="vp-acts vp-acts-5 vp-mk-sec-acts">' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="edit">' + ic('edit') + '<span>' + escHtml(t('mk.edit')) + '</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="relocate">' + ic('target') + '<span>' + escHtml(t('mk.move')) + '</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="add-to-route">' + ic('routePlan') + '<span>' + escHtml(t('mk.addToRoute')) + '</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="bearing">' + ic('compass') + '<span>' + escHtml(t('mk.bearing')) + '</span></button>' +
        '<button type="button" class="vp-btn vp-act' + (isDelArm ? ' is-danger' : '') + '" data-vp-mk="delete">' +
          ic('trash') + '<span>' + escHtml(isDelArm ? t('tool.confirmAsk') : t('tool.delete')) + '</span></button>' +
      '</div>' +
    '</div>' +
    '<div class="vp-acts vp-acts-1 vp-mk-foot">' +
      '<button type="button" class="vp-btn vp-act is-primary" data-vp-mk="route">' + ic('routeTo') + '<span>' + escHtml(t('mk.routeTo')) + '</span></button>' +
    '</div></div>';
}

export function buildEditorHtml(snap, ui = {}) {
  const d = snap.draft;
  const hm = globalThis.HikeMath;
  const lang = ui.lang || getLang();
  const cats = (hm && hm.MARKER_CATEGORIES) || [];
  const catLbl = hm && typeof hm.getMarkerCategoryLabel === 'function'
    ? hm.getMarkerCategoryLabel(d.cat, lang)
    : ((hm && hm.getMarkerCategory ? hm.getMarkerCategory(d.cat).label : t('mark.cat.other')));
  const isEdit = snap.mode === 'edit';
  const expanded = typeof ui.expanded === 'boolean' ? ui.expanded : true;
  const glove = Boolean(ui.glove);
  const isDelArm = isEdit && ui.delConfirmId === d.id;

  const coordShort = fmtMarkerCoords(d, 'dd');
  const elePart = d.loadingDem ? 'DEM…' : (d.ele != null ? Math.round(d.ele) + ' m' : '');
  const metaRight = elePart ? (coordShort + ' · ' + elePart) : coordShort;
  const trimmedName = String(d.name || '').trim();
  const titleTxt = isEdit ? (trimmedName || t('mk.editTitle')) : t('mk.newTitle');

  let srcHtml = '';
  if (!isEdit) {
    const gpsOn = d.posSource === 'gps';
    const hasGps = Boolean(snap.hasGps);
    srcHtml = '<div class="vp-mk-src-row" role="group" aria-label="' + escHtml(t('mk.posSrcAria')) + '">' +
      '<button type="button" class="vp-btn vp-mk-src' + (gpsOn ? ' is-active' : '') + '" data-vp-mk="src:gps"' + (!hasGps ? ' disabled' : '') + ' aria-pressed="' + (gpsOn ? 'true' : 'false') + '">' +
        ic('locate') + '<span>' + escHtml(hasGps ? t('mk.whereIStand') : t('mk.noGps')) + '</span></button>' +
      '<button type="button" class="vp-btn vp-mk-src' + (!gpsOn ? ' is-active' : '') + '" data-vp-mk="src:point" aria-pressed="' + (!gpsOn ? 'true' : 'false') + '">' +
        ic('target') + '<span>' + escHtml(t('mk.selectedPt')) + '</span></button>' +
    '</div>';
  }

  let catHtml = '<div class="vp-mk-cats" role="group" aria-label="' + escHtml(t('mk.catAria')) + '">';
  for (let i = 0; i < cats.length; i++) {
    const c = cats[i];
    const act = c.id === d.cat;
    const cDisp = hm && typeof hm.getMarkerCategoryLabel === 'function' ? hm.getMarkerCategoryLabel(c.id, lang) : c.label;
    catHtml += '<button type="button" class="vp-btn vp-mk-cat' + (act ? ' is-active' : '') + '" data-vp-mk="cat:' + c.id + '" data-cat="' + c.id + '" data-mcolor="' + c.defaultColor + '" aria-pressed="' + (act ? 'true' : 'false') + '">' +
      markerIconSvg(c.id) + '<span>' + escHtml(cDisp) + '</span></button>';
  }
  catHtml += '</div>';

  const quickTags = getQuickTagListForDraft(d);
  const activeSet = new Set((d.tags || []).map(tag => tag.toLowerCase()));
  let tagsHtml = '<div class="vp-mk-tags-sec">' +
    '<span class="vp-mk-sec-lbl">' + escHtml(t('mk.quickTagsHdr')) + '</span>' +
    '<div class="vp-mk-tags" role="group" aria-label="' + escHtml(t('mk.quickTagsAria')) + '">';
  for (let i = 0; i < quickTags.length; i++) {
    const rawLbl = quickTags[i];
    const dispLbl = hm && typeof hm.getMarkerQuickTagLabel === 'function' ? hm.getMarkerQuickTagLabel(rawLbl, lang) : rawLbl;
    const act = activeSet.has(rawLbl.toLowerCase());
    tagsHtml += '<button type="button" class="vp-btn vp-mk-tag' + (act ? ' is-active' : '') + '" data-vp-mk="tag:' + i + '" data-cat="' + escHtml(d.cat) + '" aria-pressed="' + (act ? 'true' : 'false') + '">' +
      escHtml(dispLbl) + '</button>';
  }
  tagsHtml += '</div></div>';

  const proxHtml = d.nearbyCount > 0 ? '<div class="vp-mk-prox">' + escHtml(t('mk.nearbyWarn')) + '</div>' : '';

  let inputsHtml = '';
  if (!glove) {
    inputsHtml = '<div class="vp-mk-inputs">' +
      '<input type="text" class="vp-mk-in" data-vp-mk-in="name" maxlength="60" placeholder="' + escHtml(t('mk.namePh', { cat: catLbl })) + '" value="' + escHtml(d.name) + '" aria-label="' + escHtml(t('mk.nameAria')) + '">' +
      '<textarea class="vp-mk-in vp-mk-note-in" data-vp-mk-in="note" rows="2" maxlength="160" placeholder="' + escHtml(t('mk.notePh')) + '" aria-label="' + escHtml(t('mk.noteAria')) + '">' + escHtml(d.note) + '</textarea>' +
    '</div>';
  }

  const touch = Boolean(ui.touch);
  const actsHtml = isEdit
    ? '<div class="vp-acts vp-acts-3 vp-mk-foot">' +
        '<button type="button" class="vp-btn vp-act is-primary" data-vp-mk="save">' + ic('check') + '<span>' + escHtml(t('tool.save')) + '</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="relocate">' + ic('target') + '<span>' + escHtml(t('mk.move')) + '</span></button>' +
        '<button type="button" class="vp-btn vp-act' + (isDelArm ? ' is-danger' : '') + '" data-vp-mk="delete">' +
          ic('trash') + '<span>' + escHtml(isDelArm ? t('tool.confirmAsk') : t('tool.delete')) + '</span></button>' +
      '</div>'
    : (touch
      ? '<div class="vp-acts vp-acts-1 vp-mk-foot">' +
          '<button type="button" class="vp-btn vp-act is-primary" data-vp-mk="save">' + ic('check') + '<span>' + escHtml(t('tool.save')) + '</span></button>' +
        '</div>'
      : '<div class="vp-acts vp-acts-2 vp-mk-foot">' +
          '<button type="button" class="vp-btn vp-act is-primary" data-vp-mk="save">' + ic('check') + '<span>' + escHtml(t('tool.save')) + '</span></button>' +
          '<button type="button" class="vp-btn vp-act" data-vp-mk="cancel">' + ic('x') + '<span>' + escHtml(t('tool.cancel')) + '</span></button>' +
        '</div>');

  const chev = expanded ? MARKER_CHEV_DOWN_SVG : MARKER_CHEV_UP_SVG;
  const headAria = expanded ? t('mk.collapseAria') : t('mk.expandAria');
  const edHeadInner =
    '<span class="vp-mk-head-main">' +
      '<span class="vp-mk-badge" data-cat="' + escHtml(d.cat) + '" data-mcolor="' + escHtml(d.color) + '">' + markerIconSvg(d.cat) + '</span>' +
      '<strong class="vp-mk-title">' + escHtml(titleTxt) + '</strong>' +
    '</span>' +
    (touch ? '' : '<span class="vp-mk-chev" aria-hidden="true">' + chev + '</span>');

  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="marker" data-vp-stage="' + escHtml(snap.mode) + '" data-cat="' + escHtml(d.cat) + '" data-mcolor="' + escHtml(d.color) + '">' +
    (touch ? '' : '<div class="vp-grab" data-vp-mk="toggle" aria-hidden="true"><span></span></div>') +
    '<div class="vp-head-row">' +
      (touch
        ? '<div class="vp-head-static vp-mk-head">' + edHeadInner + '</div>'
        : '<button type="button" class="vp-btn vp-head vp-mk-head" data-vp-mk="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-label="' + escHtml(headAria) + '">' + edHeadInner + '</button>') +
    '</div>' +
    '<div class="vp-sub vp-mk-sub"' + (touch ? '' : ' data-vp-mk="toggle"') + '><span>' + escHtml(metaRight) + '</span></div>' +
    '<div class="vp-body vp-deep">' +
      srcHtml +
      catHtml +
      tagsHtml +
      proxHtml +
      inputsHtml +
    '</div>' +
    actsHtml +
  '</div>';
}

export function buildRelocateHtml(snap) {
  const rel = snap.relocate || {};
  const mk = snap.marker;
  const ptTxt = fmtMarkerCoords(rel.pt || mk, 'dd');
  const eleTxt = rel.loading ? 'DEM…' : (rel.ele != null ? Math.round(rel.ele) + ' m' : '—');
  return '<div class="vp-card" data-vp-tool="marker" data-vp-stage="relocate" data-cat="' + escHtml(mk ? mk.cat : 'pin') + '" data-mcolor="' + escHtml(mk ? mk.color : 'amber') + '">' +
    '<div class="vp-head-row"><div class="vp-head-static">' +
      '<strong class="vp-mk-title">' + escHtml(t('mk.relocTitle')) + '</strong>' +
      '<span class="vp-mk-tel">' + escHtml(eleTxt) + '</span>' +
    '</div></div>' +
    '<div class="vp-sub vp-mk-sub"><span>' + escHtml(ptTxt) + '</span></div>' +
    '<div class="vp-acts vp-acts-2 vp-mk-reloc-acts">' +
      '<button type="button" class="vp-btn vp-act is-primary vp-mk-reloc-btn" data-vp-mk="reloc-ok">' + ic('check') + '<span>' + escHtml(t('tool.confirm')) + '</span></button>' +
      '<button type="button" class="vp-btn vp-act vp-mk-reloc-btn" data-vp-mk="reloc-cancel">' + ic('x') + '<span>' + escHtml(t('tool.cancel')) + '</span></button>' +
    '</div></div>';
}
