// ViaPeak — Alat #4: Pure HTML View Builder for Field Swiss Instrument Radius Card (0 inline styles)
// Zero DEM Z12 badges, zero 'Ručni', zero 'O ...', zero nested buttons, zero close/chevron buttons.
import { t, getLang } from '../core/i18n.js';

const PRESET_DEFS = [
  { m: 500, lbl: '500m' },
  { m: 1000, lbl: '1km' },
  { m: 2000, lbl: '2km' },
  { m: 5000, lbl: '5km' },
  { m: 10000, lbl: '10km' }
];

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');

function buildPresetStripHtml(snap) {
  const hm = globalThis.HikeMath;
  const minM = hm && hm.RADIUS_MIN_M ? hm.RADIUS_MIN_M : 50;
  const maxM = hm && hm.RADIUS_MAX_M ? hm.RADIUS_MAX_M : 50000;
  const atMin = snap.radiusM <= minM + 1e-6;
  const atMax = snap.radiusM >= maxM - 1e-6;

  let html = '<div class="vp-rad-strip" role="group" aria-label="' + escHtml(t('rad.ariaGroup')) + '">' +
    '<button type="button" class="vp-btn vp-rad-ctl vp-rad-step" data-vp-rad="step-down" aria-label="' + escHtml(t('rad.stepDown')) + '"' + (atMin ? ' disabled' : '') + '>−</button>';
  for (let i = 0; i < PRESET_DEFS.length; i++) {
    const p = PRESET_DEFS[i];
    const isAct = Math.abs(snap.radiusM - p.m) < 1;
    html += '<button type="button" class="vp-btn vp-rad-ctl' + (isAct ? ' is-active' : '') + '" data-vp-rad="preset:' + p.m + '" aria-pressed="' + (isAct ? 'true' : 'false') + '">' + p.lbl + '</button>';
  }
  html += '<button type="button" class="vp-btn vp-rad-ctl vp-rad-step" data-vp-rad="step-up" aria-label="' + escHtml(t('rad.stepUp')) + '"' + (atMax ? ' disabled' : '') + '>+</button></div>';
  return html;
}

function buildPeakBarHtml(pres) {
  if (pres.peakClickable) {
    return '<button type="button" class="vp-btn vp-rad-peak-btn" data-vp-rad="peak-info">' +
      '<span class="vp-rad-peak-txt">' + escHtml(pres.peakText) + '</span>' +
      '<span class="vp-rad-peak-arr" aria-hidden="true">›</span></button>';
  }
  return '<div class="vp-rad-peak-row is-muted"><span class="vp-rad-peak-txt">' + escHtml(pres.peakText) + '</span></div>';
}

function buildDeepBodyHtml(snap, pres, opts) {
  const copiedOn = Boolean(opts && opts.copiedOn);
  const isGps = snap.originMode === 'gps';
  return '<div class="vp-body">' +
    buildPresetStripHtml(snap) +
    '<div class="vp-grid vp-rad-grid">' +
      '<div class="vp-cell"><span class="vp-k">' + escHtml(pres.areaBox.label) + '</span><strong class="vp-v">' + escHtml(pres.areaBox.value) + '</strong><span class="vp-m">' + escHtml(pres.areaBox.sub) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">' + escHtml(pres.reliefBox.label) + '</span><strong class="vp-v">' + escHtml(pres.reliefBox.value) + '</strong><span class="vp-m">' + escHtml(pres.reliefBox.sub) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">' + escHtml(pres.zoneBox.label) + '</span><strong class="vp-v">' + escHtml(pres.zoneBox.value) + '</strong><span class="vp-m">' + escHtml(pres.zoneBox.sub) + '</span></div>' +
    '</div>' +
    buildPeakBarHtml(pres) +
    '<div class="vp-acts vp-acts-4 vp-rad-acts">' +
      '<button type="button" class="vp-btn vp-act" data-vp-rad="pick-center">' + ic('target') + '<span>' + escHtml(t('rad.newCenter')) + '</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (isGps ? ' is-active' : '') + '" data-vp-rad="gps"' + (snap.hasGps ? '' : ' disabled') + '>' + ic('locate') + '<span>' + escHtml(t('rad.toGps')) + '</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (copiedOn ? ' is-ok' : '') + '" data-vp-rad="copy">' + ic(copiedOn ? 'check' : 'copy') + '<span>' + escHtml(copiedOn ? t('tool.copied') : t('tool.copy')) + '</span></button>' +
      '<button type="button" class="vp-btn vp-act vp-act-danger" data-vp-rad="clear">' + ic('trash') + '<span>' + escHtml(t('tool.clear')) + '</span></button>' +
    '</div></div>';
}

export function buildRadiusCardHtml(snap, opts = {}) {
  const expanded = Boolean(opts && opts.expanded);
  if (snap.pickCenter) {
    return '<div class="vp-card" data-vp-tool="radius" data-vp-stage="pick-center" data-vp-origin="' + escHtml(snap.originMode) + '">' +
      '<div class="vp-head-row"><div class="vp-head-static">' +
        '<strong class="vp-hero vp-hero-sm">' + escHtml(t('rad.pickHero')) + '</strong>' +
      '</div></div>' +
      '<div class="vp-sub"><span>' + escHtml(t('rad.pickSub')) + '</span></div></div>';
  }
  const hm = globalThis.HikeMath;
  const lang = (opts && opts.lang) || getLang();
  const pres = hm && typeof hm.buildRadiusPresentation === 'function'
    ? hm.buildRadiusPresentation(snap, lang)
    : {
      glanceHero: t('rad.fallbackTitle'), glanceSub: '', deepHero: t('rad.fallbackTitle'), deepSub: '',
      hasDem: false, peakClickable: false, peakText: t('rad.fallbackPeak'),
      areaBox: { label: t('rad.fallbackArea'), value: '—', sub: t('rad.fallbackPerim') },
      reliefBox: { label: t('rad.fallbackRelief'), value: '—', sub: t('tool.noDem') },
      zoneBox: { label: t('rad.fallbackZone'), value: t('rad.fallbackZeroMk'), sub: t('rad.fallbackEmpty') }
    };

  const hero = expanded ? pres.deepHero : pres.glanceHero;
  const sub = expanded ? pres.deepSub : pres.glanceSub;
  const demSrc = pres.hasDem ? 'dem' : (snap.demStatus === 'loading' ? 'loading' : 'missing');

  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="radius" data-vp-stage="active" data-vp-origin="' + escHtml(snap.originMode) + '" data-vp-source="' + escHtml(demSrc) + '">' +
    '<div class="vp-grab" data-vp-rad="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row"><button type="button" class="vp-btn vp-head" data-vp-rad="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
      '<span class="vp-hero-row"><strong class="vp-hero vp-hero-rad">' + escHtml(hero) + '</strong></span></button></div>' +
    '<div class="vp-sub"><span>' + escHtml(sub) + '</span></div>' +
    (expanded ? buildDeepBodyHtml(snap, pres, opts) : '') +
  '</div>';
}
