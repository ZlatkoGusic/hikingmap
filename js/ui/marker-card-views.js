// ViaPeak — Tactical Field Marker .vp-card HTML Builders (Unified Slide-Sheet Standard, 0 inline styles, <= 280 lines)
import { markerIconSvg } from './marker-icons.js';
import { MARKER_CHEV_UP_SVG, MARKER_CHEV_DOWN_SVG } from './marker-card-sheet.js';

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
  const catDef = hm && hm.getMarkerCategory ? hm.getMarkerCategory(mk.cat) : { id: mk.cat, label: 'Tačka' };
  const coordTxt = fmtMarkerCoords(mk, ui.coordFmt || 'dd');
  const eleTxt = fmtEle(mk.ele);

  const distVal = hasGps && tel && tel.distM != null ? tel.distText : '—';
  const distSub = hasGps && tel && tel.distM != null ? 'zračno od tebe' : 'Čeka GPS';

  let dEleVal = '—';
  let dEleSub = 'Čeka GPS';
  if (hasGps) {
    if (tel && tel.deltaEleText != null) {
      dEleVal = tel.deltaEleText;
      dEleSub = 'od tvoje visine';
    } else {
      dEleVal = '—';
      dEleSub = 'Bez visine';
    }
  }

  const azVal = hasGps && tel && tel.bearingDeg != null
    ? (tel.bearingText + (tel.cardinal ? ' ' + tel.cardinal : ''))
    : '—';
  const azSub = hasGps && tel && tel.backBearingText && tel.backBearingText !== '—'
    ? ('Nazad ' + tel.backBearingText)
    : 'Čeka GPS';

  const glanceParts = [coordTxt];
  if (distVal !== '—') glanceParts.push(distVal);
  if (azVal !== '—') glanceParts.push(azVal);
  const glanceSub = glanceParts.join(' · ');

  const tags = Array.isArray(mk.tags) ? mk.tags : [];
  const hasMeta = tags.length > 0 || Boolean(mk.note);
  let metaHtml = '';
  if (hasMeta) {
    const tagsHtml = tags.length
      ? '<div class="vp-mk-tag-list">' + tags.map(t => '<span class="vp-mk-tag-pill" data-cat="' + escHtml(mk.cat) + '">' + escHtml(t) + '</span>').join('') + '</div>'
      : '';
    const noteHtml = mk.note ? '<div class="vp-mk-note-txt">' + escHtml(mk.note) + '</div>' : '';
    metaHtml = '<div class="vp-mk-meta-box">' + tagsHtml + noteHtml + '</div>';
  }

  const chev = expanded ? MARKER_CHEV_DOWN_SVG : MARKER_CHEV_UP_SVG;
  const headAria = expanded ? 'Sažmi karticu markera' : 'Proširi karticu markera';

  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="marker" data-vp-stage="inspect" data-cat="' + escHtml(mk.cat) + '" data-mcolor="' + escHtml(mk.color) + '">' +
    '<div class="vp-grab" data-vp-mk="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head vp-mk-head" data-vp-mk="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-label="' + headAria + '">' +
        '<span class="vp-mk-head-main">' +
          '<span class="vp-mk-badge" data-cat="' + escHtml(mk.cat) + '" data-mcolor="' + escHtml(mk.color) + '">' + markerIconSvg(mk.cat) + '</span>' +
          '<span class="vp-mk-head-txt">' +
            '<strong class="vp-mk-title">' + escHtml(mk.name) + '</strong>' +
            '<span class="vp-mk-cat-lbl">' + escHtml(catDef.label) + '</span>' +
          '</span>' +
        '</span>' +
        '<span class="vp-mk-head-r">' +
          '<span class="vp-mk-ele">' + escHtml(eleTxt) + '</span>' +
          '<span class="vp-mk-chev" aria-hidden="true">' + chev + '</span>' +
        '</span>' +
      '</button>' +
    '</div>' +
    '<div class="vp-sub vp-mk-sub" data-vp-mk="toggle"><span>' + escHtml(glanceSub) + '</span></div>' +
    '<div class="vp-body vp-deep">' +
      metaHtml +
      '<div class="vp-coords" data-vp-coords-row="inspect">' +
        '<span class="vp-coord-txt vp-coord-val' + (ui.copiedOn ? ' is-copied' : '') + '" data-vp-mk="copy" role="button" tabindex="0">' +
          escHtml(ui.copiedOn ? 'Kopirano ✓' : coordTxt) + '</span>' +
        '<div class="vp-coords-ctls">' +
          '<button type="button" class="vp-btn vp-fmt-btn" data-vp-mk="fmt" aria-label="Format koordinata">' + MARKER_COORD_LABELS[ui.coordFmt || 'dd'] + '</button>' +
          '<button type="button" class="vp-btn vp-copy-ico' + (ui.copiedOn ? ' is-ok' : '') + '" data-vp-mk="copy" aria-label="Kopiraj koordinate">' + ic(ui.copiedOn ? 'check' : 'copy') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="vp-grid">' +
        '<div class="vp-cell"><span class="vp-k">UDALJENOST</span><strong class="vp-v">' + escHtml(distVal) + '</strong><span class="vp-m">' + escHtml(distSub) + '</span></div>' +
        '<div class="vp-cell"><span class="vp-k">VIS. RAZLIKA</span><strong class="vp-v">' + escHtml(dEleVal) + '</strong><span class="vp-m">' + escHtml(dEleSub) + '</span></div>' +
        '<div class="vp-cell"><span class="vp-k">AZIMUT</span><strong class="vp-v">' + escHtml(azVal) + '</strong><span class="vp-m">' + escHtml(azSub) + '</span></div>' +
      '</div>' +
      '<div class="vp-acts vp-acts-5 vp-mk-sec-acts">' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="edit">' + ic('edit') + '<span>Uredi</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="relocate">' + ic('target') + '<span>Pomjeri</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="add-to-route">' + ic('routePlan') + '<span>+ U rutu</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="bearing">' + ic('compass') + '<span>Azimut</span></button>' +
        '<button type="button" class="vp-btn vp-act' + (isDelArm ? ' is-danger' : '') + '" data-vp-mk="delete">' +
          ic('trash') + '<span>' + (isDelArm ? 'Potvrdi?' : 'Obriši') + '</span></button>' +
      '</div>' +
    '</div>' +
    '<div class="vp-acts vp-acts-2 vp-mk-foot">' +
      '<button type="button" class="vp-btn vp-act is-primary" data-vp-mk="route">' + ic('routeTo') + '<span>Ruta do</span></button>' +
      '<button type="button" class="vp-btn vp-act" data-vp-mk="goto">' + ic('nav') + '<span>Direktno</span></button>' +
    '</div></div>';
}

export function buildEditorHtml(snap, ui = {}) {
  const d = snap.draft;
  const hm = globalThis.HikeMath;
  const cats = (hm && hm.MARKER_CATEGORIES) || [];
  const catDef = hm && hm.getMarkerCategory ? hm.getMarkerCategory(d.cat) : { id: d.cat, label: 'Tačka' };
  const isEdit = snap.mode === 'edit';
  const expanded = typeof ui.expanded === 'boolean' ? ui.expanded : true;
  const glove = Boolean(ui.glove);
  const isDelArm = isEdit && ui.delConfirmId === d.id;

  const coordShort = fmtMarkerCoords(d, 'dd');
  const elePart = d.loadingDem ? 'DEM…' : (d.ele != null ? Math.round(d.ele) + ' m' : '');
  const metaRight = elePart ? (coordShort + ' · ' + elePart) : coordShort;
  const trimmedName = String(d.name || '').trim();
  const titleTxt = isEdit ? (trimmedName || 'Uredi marker') : 'Novi marker';

  let srcHtml = '';
  if (!isEdit) {
    const gpsOn = d.posSource === 'gps';
    const hasGps = Boolean(snap.hasGps);
    srcHtml = '<div class="vp-mk-src-row" role="group" aria-label="Izvor pozicije">' +
      '<button type="button" class="vp-btn vp-mk-src' + (gpsOn ? ' is-active' : '') + '" data-vp-mk="src:gps"' + (!hasGps ? ' disabled' : '') + ' aria-pressed="' + (gpsOn ? 'true' : 'false') + '">' +
        ic('locate') + '<span>' + (hasGps ? 'Gdje stojim (GPS)' : 'Nema GPS') + '</span></button>' +
      '<button type="button" class="vp-btn vp-mk-src' + (!gpsOn ? ' is-active' : '') + '" data-vp-mk="src:point" aria-pressed="' + (!gpsOn ? 'true' : 'false') + '">' +
        ic('target') + '<span>Odabrana tačka</span></button>' +
    '</div>';
  }

  let catHtml = '<div class="vp-mk-cats" role="group" aria-label="Kategorija">';
  for (let i = 0; i < cats.length; i++) {
    const c = cats[i];
    const act = c.id === d.cat;
    catHtml += '<button type="button" class="vp-btn vp-mk-cat' + (act ? ' is-active' : '') + '" data-vp-mk="cat:' + c.id + '" data-cat="' + c.id + '" data-mcolor="' + c.defaultColor + '" aria-pressed="' + (act ? 'true' : 'false') + '">' +
      markerIconSvg(c.id) + '<span>' + escHtml(c.label) + '</span></button>';
  }
  catHtml += '</div>';

  const quickTags = getQuickTagListForDraft(d);
  const activeSet = new Set((d.tags || []).map(t => t.toLowerCase()));
  let tagsHtml = '<div class="vp-mk-tags-sec">' +
    '<span class="vp-mk-sec-lbl">BRZE OZNAKE / STANJE</span>' +
    '<div class="vp-mk-tags" role="group" aria-label="Brze oznake">';
  for (let i = 0; i < quickTags.length; i++) {
    const lbl = quickTags[i];
    const act = activeSet.has(lbl.toLowerCase());
    tagsHtml += '<button type="button" class="vp-btn vp-mk-tag' + (act ? ' is-active' : '') + '" data-vp-mk="tag:' + i + '" data-cat="' + escHtml(d.cat) + '" aria-pressed="' + (act ? 'true' : 'false') + '">' +
      escHtml(lbl) + '</button>';
  }
  tagsHtml += '</div></div>';

  const proxHtml = d.nearbyCount > 0 ? '<div class="vp-mk-prox">Blizu postojeći marker (≤ 15 m)</div>' : '';

  let inputsHtml = '';
  if (!glove) {
    inputsHtml = '<div class="vp-mk-inputs">' +
      '<input type="text" class="vp-mk-in" data-vp-mk-in="name" maxlength="60" placeholder="Naziv markera (npr. ' + escHtml(catDef.label) + ')" value="' + escHtml(d.name) + '" aria-label="Naziv markera">' +
      '<textarea class="vp-mk-in vp-mk-note-in" data-vp-mk-in="note" rows="2" maxlength="160" placeholder="Bilješka (opciono)" aria-label="Bilješka">' + escHtml(d.note) + '</textarea>' +
    '</div>';
  }

  const actsHtml = isEdit
    ? '<div class="vp-acts vp-acts-3 vp-mk-foot">' +
        '<button type="button" class="vp-btn vp-act is-primary" data-vp-mk="save">' + ic('check') + '<span>Spremi</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="relocate">' + ic('target') + '<span>Pomjeri</span></button>' +
        '<button type="button" class="vp-btn vp-act' + (isDelArm ? ' is-danger' : '') + '" data-vp-mk="delete">' +
          ic('trash') + '<span>' + (isDelArm ? 'Potvrdi?' : 'Obriši') + '</span></button>' +
      '</div>'
    : '<div class="vp-acts vp-acts-2 vp-mk-foot">' +
        '<button type="button" class="vp-btn vp-act is-primary" data-vp-mk="save">' + ic('check') + '<span>Spremi</span></button>' +
        '<button type="button" class="vp-btn vp-act" data-vp-mk="cancel">' + ic('x') + '<span>Odustani</span></button>' +
      '</div>';

  const chev = expanded ? MARKER_CHEV_DOWN_SVG : MARKER_CHEV_UP_SVG;
  const headAria = expanded ? 'Sažmi karticu markera' : 'Proširi karticu markera';

  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="marker" data-vp-stage="' + escHtml(snap.mode) + '" data-cat="' + escHtml(d.cat) + '" data-mcolor="' + escHtml(d.color) + '">' +
    '<div class="vp-grab" data-vp-mk="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head vp-mk-head" data-vp-mk="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-label="' + headAria + '">' +
        '<span class="vp-mk-head-main">' +
          '<span class="vp-mk-badge" data-cat="' + escHtml(d.cat) + '" data-mcolor="' + escHtml(d.color) + '">' + markerIconSvg(d.cat) + '</span>' +
          '<strong class="vp-mk-title">' + escHtml(titleTxt) + '</strong>' +
        '</span>' +
        '<span class="vp-mk-chev" aria-hidden="true">' + chev + '</span>' +
      '</button>' +
    '</div>' +
    '<div class="vp-sub vp-mk-sub" data-vp-mk="toggle"><span>' + escHtml(metaRight) + '</span></div>' +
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
      '<strong class="vp-mk-title">Pomjeri nišan</strong>' +
      '<span class="vp-mk-tel">' + escHtml(eleTxt) + '</span>' +
    '</div></div>' +
    '<div class="vp-sub vp-mk-sub"><span>' + escHtml(ptTxt) + '</span></div>' +
    '<div class="vp-acts vp-acts-2 vp-mk-reloc-acts">' +
      '<button type="button" class="vp-btn vp-act is-primary vp-mk-reloc-btn" data-vp-mk="reloc-ok">' + ic('check') + '<span>Potvrdi</span></button>' +
      '<button type="button" class="vp-btn vp-act vp-mk-reloc-btn" data-vp-mk="reloc-cancel">' + ic('x') + '<span>Odustani</span></button>' +
    '</div></div>';
}
