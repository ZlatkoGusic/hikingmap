// ViaPeak — Pure HTML/SVG View Builder for Zona povratka (.vp-card, 0 inline styles, 0 emojis, no X close button)

const PACE_OPTIONS = [
  { id: 'auto', label: 'Auto' },
  { id: 'easy', label: 'Lagano' },
  { id: 'std', label: 'Normalno' },
  { id: 'fast', label: 'Brzo' }
];

const MARGIN_OPTIONS = [
  { min: 0, label: '0 min' },
  { min: 30, label: '30 min' },
  { min: 60, label: '60 min' }
];

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');

function buildPaceRowHtml(activeMode) {
  const btns = PACE_OPTIONS.map((o) =>
    '<button type="button" class="vp-btn vp-rz-pill' + (activeMode === o.id ? ' is-active' : '') +
    '" data-vp-rz="pace:' + o.id + '" aria-pressed="' + (activeMode === o.id ? 'true' : 'false') + '">' +
    escHtml(o.label) + '</button>'
  ).join('');
  return '<div class="vp-rz-row">' +
    '<span class="vp-rz-row-lbl">Tempo</span>' +
    '<div class="vp-rz-seg vp-rz-seg-4" role="group" aria-label="Profil tempa">' + btns + '</div>' +
  '</div>';
}

function buildMarginRowHtml(activeMargin) {
  const btns = MARGIN_OPTIONS.map((o) =>
    '<button type="button" class="vp-btn vp-rz-pill' + (Number(activeMargin) === o.min ? ' is-active' : '') +
    '" data-vp-rz="margin:' + o.min + '" aria-pressed="' + (Number(activeMargin) === o.min ? 'true' : 'false') + '">' +
    escHtml(o.label) + '</button>'
  ).join('');
  return '<div class="vp-rz-row">' +
    '<span class="vp-rz-row-lbl">Rezerva</span>' +
    '<div class="vp-rz-seg vp-rz-seg-3" role="group" aria-label="Sigurnosna rezerva">' + btns + '</div>' +
  '</div>';
}

function buildActionsRowHtml(snap, pres) {
  const simActive = snap && snap.simMode === 'tomorrow';
  const stormActive = Boolean(pres && pres.stormBtnActive);
  return '<div class="vp-acts vp-rz-acts">' +
    '<button type="button" class="vp-btn vp-act" data-vp-rz="pick-base">' + ic('pin') + '<span>Baza</span></button>' +
    '<button type="button" class="vp-btn vp-act' + (simActive ? ' is-active' : '') + '" data-vp-rz="toggle-sim" aria-pressed="' + (simActive ? 'true' : 'false') + '">' +
      ic('sunrise') + '<span>' + escHtml(pres.simBtnLabel) + '</span></button>' +
    '<button type="button" class="vp-btn vp-act' + (stormActive ? ' is-active' : '') + '" data-vp-rz="toggle-storm" aria-pressed="' + (stormActive ? 'true' : 'false') + '">' +
      ic('cloudSun') + '<span>Oluja</span></button>' +
    '<button type="button" class="vp-btn vp-act" data-vp-rz="fit">' + ic('maximize') + '<span>Uklopi</span></button>' +
  '</div>';
}

export function buildReturnZoneCardHtml(snap, opts = {}) {
  const expanded = Boolean(opts.expanded && snap && !snap.pickingBase);
  const pres = (snap && snap.presentation) || {
    status: 'safe',
    statusLabel: 'SIGURNO',
    heroLabel: 'Vrijeme do odluke',
    heroValue: '—',
    heroSub: 'Početak / Auto',
    sunsetLabel: 'ZALAZAK',
    sunsetValue: '—',
    sunsetSub: 'Bez proračuna',
    returnValue: '0 min',
    returnSub: 'Na bazi',
    paceValue: 'Normalno',
    paceSub: 'Ručni profil',
    turnaroundText: null,
    partialDemNote: null,
    stormNote: null,
    simBtnLabel: 'Sutra',
    stormBtnActive: false
  };

  const turnChipHtml = (!expanded && pres.turnaroundShort)
    ? '<span class="vp-rz-turn-chip">' + escHtml(pres.turnaroundShort) + '</span>'
    : '';
  const turnLineHtml = (expanded && pres.turnaroundText)
    ? '<div class="vp-rz-turn-line">' + ic('routeTo') + '<span>' + escHtml(pres.turnaroundText) + '</span></div>'
    : '';

  const legItems = [];
  if (expanded && pres.legendSafeText) {
    legItems.push('<span class="vp-rz-leg-item"><span class="vp-rz-sw vp-rz-sw-safe is-' + escHtml(pres.status) + '" aria-hidden="true"></span><span>' + escHtml(pres.legendSafeText) + '</span></span>');
  }
  if (expanded && pres.legendRiskText) {
    legItems.push('<span class="vp-rz-leg-item"><span class="vp-rz-sw vp-rz-sw-risk" aria-hidden="true"></span><span>' + escHtml(pres.legendRiskText) + '</span></span>');
  }
  if (expanded && pres.legendTwilightText) {
    legItems.push('<span class="vp-rz-leg-item"><span>' + escHtml(pres.legendTwilightText) + '</span></span>');
  }
  const legendHtml = legItems.length
    ? '<div class="vp-rz-legend">' + legItems.join('<span class="vp-rz-leg-sep" aria-hidden="true">·</span>') + '</div>'
    : '';

  const noteStr = pres.noteText || [pres.partialDemNote, pres.stormNote].filter(Boolean).join(' · ');
  const noteHtml = noteStr
    ? '<div class="vp-rz-note">' + escHtml(noteStr) + '</div>'
    : '';

  const deepHtml = expanded
    ? '<div class="vp-body">' +
        turnLineHtml +
        legendHtml +
        buildPaceRowHtml(snap ? snap.paceMode : 'auto') +
        buildMarginRowHtml(snap ? snap.marginMin : 30) +
        buildActionsRowHtml(snap, pres) +
        noteHtml +
      '</div>'
    : '';

  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + (snap && snap.pickingBase ? ' is-picking' : '') +
    '" data-vp-tool="return-zone" data-vp-status="' + escHtml(pres.status) + '">' +
    '<div class="vp-grab" data-vp-rz="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head vp-rz-head" data-vp-rz="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
        '<span class="vp-rz-ico-circle is-' + escHtml(pres.status) + '" aria-hidden="true">' + ic('returnZone') + '</span>' +
        '<span class="vp-rz-head-txt">' +
          '<span class="vp-rz-title">Zona povratka</span>' +
          '<span class="vp-rz-sub">' + escHtml(pres.heroSub) + '</span>' +
        '</span>' +
        '<span class="vp-rz-badge is-' + escHtml(pres.status) + '">' + escHtml(pres.statusLabel) + '</span>' +
      '</button>' +
    '</div>' +
    '<div class="vp-rz-hero-row" data-vp-rz="toggle">' +
      '<span class="vp-rz-hero-lbl">' + escHtml(pres.heroLabel) + '</span>' +
      turnChipHtml +
      '<strong class="vp-rz-hero-val is-' + escHtml(pres.status) + '">' + escHtml(pres.heroValue) + '</strong>' +
    '</div>' +
    '<div class="vp-grid vp-rz-grid">' +
      '<div class="vp-cell">' +
        '<span class="vp-k">' + escHtml(pres.sunsetLabel) + '</span>' +
        '<strong class="vp-v">' + escHtml(pres.sunsetValue) + '</strong>' +
        '<span class="vp-m">' + escHtml(pres.sunsetSub) + '</span>' +
      '</div>' +
      '<div class="vp-cell">' +
        '<span class="vp-k">POVRATAK</span>' +
        '<strong class="vp-v">' + escHtml(pres.returnValue) + '</strong>' +
        '<span class="vp-m">' + escHtml(pres.returnSub) + '</span>' +
      '</div>' +
      '<div class="vp-cell">' +
        '<span class="vp-k">TEMPO</span>' +
        '<strong class="vp-v">' + escHtml(pres.paceValue) + '</strong>' +
        '<span class="vp-m">' + escHtml(pres.paceSub) + '</span>' +
      '</div>' +
    '</div>' +
    deepHtml +
  '</div>';
}
