// ViaPeak — Pure HTML View Builders for Alat #2: Azimut (0 inline styles, <= 160 lines)
import { t, getLang } from '../core/i18n.js';

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');

function buildModeActionBtn(originMode, hasGps) {
  if (originMode === 'gps') {
    return '<button type="button" class="vp-btn vp-act" data-vp-brg="manualA">' + ic('target') + '<span>' + escHtml(t('brg.manualA')) + '</span></button>';
  }
  if (hasGps) {
    return '<button type="button" class="vp-btn vp-act" data-vp-brg="fromGps">' + ic('locate') + '<span>' + escHtml(t('brg.fromGps')) + '</span></button>';
  }
  return '<button type="button" class="vp-btn vp-act" data-vp-brg="manualA">' + ic('target') + '<span>' + escHtml(t('brg.newA')) + '</span></button>';
}

function buildMetricBoxHtml(box, cls) {
  return '<div class="vp-cell' + (cls ? ' ' + cls : '') + '">' +
    '<span class="vp-k">' + escHtml(box.label) + '</span>' +
    '<strong class="vp-v">' + escHtml(box.value) + '</strong>' +
    '<span class="vp-m">' + escHtml(box.sub) + '</span>' +
  '</div>';
}

function buildDeepBodyHtml(pres, opts) {
  const { boxes, strip, originMode } = pres;
  const hasGps = Boolean(opts.hasGps);
  const copiedOn = Boolean(opts.copiedOn);
  const waitingGps = Boolean(pres.waitingGps);
  const swapDisabled = waitingGps ? ' disabled' : '';
  const routeDisabled = waitingGps ? ' disabled' : '';
  const copyDisabled = waitingGps ? ' disabled' : '';

  return '<div class="vp-body">' +
    '<div class="vp-grid vp-brg-grid">' +
      buildMetricBoxHtml(boxes.trueBox, 'vp-brg-cell') +
      buildMetricBoxHtml(boxes.magBox, 'vp-brg-cell') +
      buildMetricBoxHtml(boxes.elevBox, 'vp-brg-cell') +
    '</div>' +
    '<div class="vp-brg-strip">' +
      '<span class="vp-brg-slope">' + escHtml(strip.leftText) + '</span>' +
      '<span class="vp-los-tag" data-los="' + escHtml(strip.losState) + '">' + escHtml(strip.losText) + '</span>' +
    '</div>' +
    '<div class="vp-acts vp-acts-4 vp-brg-acts">' +
      '<button type="button" class="vp-btn vp-act" data-vp-brg="swap"' + swapDisabled + '>' + ic('swap') + '<span>' + escHtml(t('brg.swap')) + '</span></button>' +
      buildModeActionBtn(originMode, hasGps) +
      '<button type="button" class="vp-btn vp-act" data-vp-brg="route"' + routeDisabled + '>' + ic('routePlan') + '<span>' + escHtml(t('brg.route')) + '</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (copiedOn ? ' is-ok' : '') + '" data-vp-brg="copy"' + copyDisabled + '>' +
        ic(copiedOn ? 'check' : 'copy') + '<span>' + escHtml(copiedOn ? t('tool.copied') : t('tool.copy')) + '</span>' +
      '</button>' +
    '</div>' +
  '</div>';
}

function buildStandbyCardHtml(pres, opts) {
  const isPickA = pres.stage === 'pick-a';
  const hasGps = Boolean(opts.hasGps);
  let actBtn = '';
  if (isPickA) {
    if (hasGps) {
      actBtn = '<button type="button" class="vp-btn vp-mini" data-vp-brg="fromGps">' + escHtml(t('brg.fromGps')) + '</button>';
    } else {
      actBtn = '<button type="button" class="vp-btn vp-mini" data-vp-brg="manualA">' + escHtml(t('brg.manualA')) + '</button>';
    }
  } else if (pres.originMode === 'gps') {
    actBtn = '<button type="button" class="vp-btn vp-mini" data-vp-brg="manualA">' + escHtml(t('brg.manualA')) + '</button>';
  } else if (hasGps) {
    actBtn = '<button type="button" class="vp-btn vp-mini" data-vp-brg="fromGps">' + escHtml(t('brg.fromGps')) + '</button>';
  }

  return '<div class="vp-card" data-vp-tool="bearing" data-vp-stage="' + escHtml(pres.stage) + '" data-vp-origin="' + escHtml(pres.originMode) + '">' +
    '<div class="vp-head-row">' +
      '<div class="vp-head-static">' +
        '<strong class="vp-hero vp-hero-sm">' + escHtml(pres.heroText) + '</strong>' +
      '</div>' +
    '</div>' +
    '<div class="vp-sub vp-brg-standby-sub">' +
      '<span class="vp-brg-sub-txt">' + escHtml(pres.glanceSub) + '</span>' +
      actBtn +
    '</div>' +
  '</div>';
}

export function buildBearingCardHtml(opts = {}) {
  const hm = globalThis.HikeMath;
  const lang = opts.lang || getLang();
  const pres = opts.presentation || (hm && typeof hm.buildBearingPresentation === 'function'
    ? hm.buildBearingPresentation({ ...opts, lang })
    : null);
  if (!pres) return '';

  if (pres.stage === 'pick-a' || pres.stage === 'pick-b') {
    return buildStandbyCardHtml(pres, opts);
  }

  const expanded = Boolean(opts.expanded);
  const sourceId = typeof opts.sourceId === 'string' && opts.sourceId ? opts.sourceId : 'offline-missing';
  const subText = expanded ? pres.deepSub : pres.glanceSub;

  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="bearing" data-vp-stage="ready" data-vp-origin="' +
      escHtml(pres.originMode) + '" data-vp-source="' + escHtml(sourceId) + '">' +
    '<div class="vp-grab" data-vp-brg="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head" data-vp-brg="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
        '<span class="vp-hero-row"><strong class="vp-hero vp-hero-brg">' + escHtml(pres.heroText) + '</strong></span>' +
      '</button>' +
    '</div>' +
    '<div class="vp-sub vp-brg-sub" data-vp-brg="toggle">' + escHtml(subText) + '</div>' +
    (expanded ? buildDeepBodyHtml(pres, opts) : '') +
  '</div>';
}
