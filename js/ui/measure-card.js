// ViaPeak — Alat #3: Field Swiss Instrument Measure Card (.vp-card Glance -> Deep Dive, 2D g-glove D-pad, 0 inline styles)
// Zero DEM Z* badges, zero header back/undo buttons, zero close/chevron buttons, 4 clean Deep zones.
import { restoreGloveSpatialFocus, resetGloveSpatialAnchor } from './glove-spatial-nav.js';
import { buildMeasureProfileSvg, bindMeasureProfileScrub } from './measure-profile-svg.js';
import { t, getLang } from '../core/i18n.js';

const STAGE_DEEP = 'measure:deep';

let expanded = false;
let copiedOn = false;
let copiedTimer = null;

const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});
const getSnap = () => (typeof globalThis.gGetMeasureSnapshot === 'function' ? globalThis.gGetMeasureSnapshot() : null);
const isGloveActive = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-glove'));
const isTouchActive = () => typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('g-touch'));
const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');

export function shouldHideMeasureCardAtZero(snap, opts = {}) {
  return Boolean(opts.touch && !opts.glove && snap && snap.active && Array.isArray(snap.points) && snap.points.length === 0);
}

function buildBoxHtml(box) {
  return '<div class="vp-cell vp-m-cell">' +
    '<span class="vp-k">' + escHtml(box.label) + '</span>' +
    '<strong class="vp-v">' + escHtml(box.value) + '</strong>' +
    '<span class="vp-m">' + escHtml(box.sub) + '</span>' +
  '</div>';
}

function buildProfileZoneHtml(snap, pres, opts) {
  const compact = Boolean(opts && opts.compact);
  const glove = Boolean(opts && opts.glove);
  const boxCls = compact ? ' vp-m-prof-glance' : ' vp-m-prof-deep';
  if (!pres.hasDem) {
    return '<div class="vp-m-prof-empty' + boxCls + '" data-vp-prof-empty="1">' + escHtml(pres.profileIdleHeader) + '</div>';
  }
  const svgHtml = buildMeasureProfileSvg(snap.samples, { compact, glove });
  if (!svgHtml) {
    return '<div class="vp-m-prof-empty' + boxCls + '" data-vp-prof-empty="1">' + escHtml(t('msr.waitDem')) + '</div>';
  }
  const idleText = pres.profileIdleHeader;
  return '<div class="vp-prof-box vp-m-prof-box' + boxCls + '" data-vp-prof-box="1">' +
    '<div class="vp-m-prof-hd" data-vp-prof-hd="1" data-vp-default="' + escHtml(idleText) + '">' + escHtml(idleText) + '</div>' +
    svgHtml +
  '</div>';
}

function buildDeepBodyHtml(pres, opts) {
  const copied = Boolean(opts && opts.copiedOn);
  const n = pres.pointCount;
  const isArea = pres.mode === 'area';
  const canArea = n >= 3;
  const warnHtml = pres.selfIntersects
    ? '<div class="vp-m-warn">' + escHtml(t('msr.selfIntersect')) + '</div>'
    : '';

  return '<div class="vp-body">' +
    warnHtml +
    '<div class="vp-grid vp-m-grid">' +
      buildBoxHtml(pres.boxes.relief) +
      buildBoxHtml(pres.boxes.slope) +
      buildBoxHtml(pres.boxes.time) +
    '</div>' +
    '<div class="vp-acts vp-acts-4 vp-m-acts">' +
      '<button type="button" class="vp-btn vp-act" data-vp-msr="undo"' + (n === 0 ? ' disabled' : '') + '>' + ic('undo') + '<span>' + escHtml(t('tool.undo')) + '</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (isArea ? ' is-active' : '') + '" data-vp-msr="toggle-area" aria-pressed="' + (isArea ? 'true' : 'false') + '"' + (canArea ? '' : ' disabled') + '>' + ic('polygon') + '<span>' + escHtml(t('msr.area')) + '</span></button>' +
      '<button type="button" class="vp-btn vp-act vp-act-danger" data-vp-msr="clear">' + ic('trash') + '<span>' + escHtml(t('tool.clear')) + '</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (copied ? ' is-ok' : '') + '" data-vp-msr="copy">' + ic(copied ? 'check' : 'copy') + '<span>' + escHtml(copied ? t('tool.copied') : t('tool.copy')) + '</span></button>' +
    '</div>' +
  '</div>';
}

export function buildMeasureCardHtml(snap, opts = {}) {
  const hm = globalThis.HikeMath;
  const lang = (opts && opts.lang) || getLang();
  const pres = (opts && opts.presentation) || (hm && typeof hm.buildMeasurePresentation === 'function'
    ? hm.buildMeasurePresentation(snap, lang)
    : null);
  if (!pres) return '';

  const n = pres.pointCount;
  if (!pres.canExpand) {
    return '<div class="vp-card" data-vp-tool="measure" data-vp-stage="' + escHtml(pres.stage) + '" data-vp-mode="line" data-vp-pts="' + n + '" data-vp-prof="0">' +
      '<div class="vp-head-row"><div class="vp-head-static">' +
        '<strong class="vp-hero vp-hero-sm">' + escHtml(pres.glanceHero) + '</strong>' +
      '</div></div>' +
      '<div class="vp-sub vp-m-sub"><span>' + escHtml(pres.glanceSub) + '</span></div>' +
    '</div>';
  }

  const isExpanded = Boolean(opts && opts.expanded);
  const glove = Boolean(opts && opts.glove);
  const srcAttr = pres.hasDem ? 'dem' : (pres.loading ? 'loading' : 'missing');
  const hero = isExpanded ? pres.deepHero : pres.glanceHero;
  const sub = isExpanded ? pres.deepSub : pres.glanceSub;
  const profHtml = buildProfileZoneHtml(snap, pres, { compact: !isExpanded, glove });

  return '<div class="vp-card' + (isExpanded ? ' is-expanded' : '') + '" data-vp-tool="measure" data-vp-stage="ready" data-vp-mode="' + escHtml(pres.mode) + '" data-vp-pts="' + n + '" data-vp-source="' + escHtml(srcAttr) + '" data-vp-prof="1">' +
    '<div class="vp-grab" data-vp-msr="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row">' +
      '<button type="button" class="vp-btn vp-head" data-vp-msr="toggle" aria-expanded="' + (isExpanded ? 'true' : 'false') + '">' +
        '<span class="vp-hero-row"><strong class="vp-hero vp-hero-msr">' + escHtml(hero) + '</strong></span>' +
      '</button>' +
    '</div>' +
    '<div class="vp-sub vp-m-sub" data-vp-msr="toggle"><span>' + escHtml(sub) + '</span></div>' +
    profHtml +
    (isExpanded ? buildDeepBodyHtml(pres, opts) : '') +
  '</div>';
}

function restoreMeasureGloveFocus(targetAct) {
  if (!expanded || !isGloveActive()) return;
  const { info } = getEls();
  const card = info ? info.querySelector('.vp-card[data-vp-tool="measure"]') : null;
  if (!card) return;
  restoreGloveSpatialFocus(card, 'data-vp-msr', targetAct || null, STAGE_DEEP);
}

function clearAndCloseMeasure() {
  if (typeof globalThis.gCloseMeasureTool === 'function') globalThis.gCloseMeasureTool();
  else closeMeasureCard();
  if (typeof mode !== 'undefined' && mode === 'measure') {
    mode = null;
    if (typeof resetTools === 'function') resetTools();
  }
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

function clearMeasureKeepActive() {
  expanded = false;
  copiedOn = false;
  clearTimeout(copiedTimer);
  resetGloveSpatialAnchor('');
  if (typeof globalThis.gClearMeasurePoints === 'function') globalThis.gClearMeasurePoints();
  if (typeof gUpdateCross === 'function') gUpdateCross();
  if (typeof gTickHud === 'function') gTickHud();
}

function handleAction(act) {
  const snap = getSnap();
  if (!act || !snap || !snap.active) return;

  if (act === 'toggle') {
    if (snap.points.length < 2) return;
    expanded = !expanded;
    if (!expanded && typeof globalThis.gSetMeasureScrubRatio === 'function') globalThis.gSetMeasureScrubRatio(null);
    resetGloveSpatialAnchor(expanded ? '' : 'measure:glance');
    renderMeasureCard();
    if (expanded) restoreMeasureGloveFocus(null);
    return;
  }
  if (act === 'undo') {
    copiedOn = false;
    if (typeof globalThis.gUndoMeasurePoint === 'function') globalThis.gUndoMeasurePoint();
    restoreMeasureGloveFocus('undo');
    return;
  }
  if (act === 'toggle-area') {
    copiedOn = false;
    const toggleFn = typeof globalThis.gToggleMeasureAreaMode === 'function'
      ? globalThis.gToggleMeasureAreaMode
      : globalThis.gToggleMeasureArea;
    if (typeof toggleFn === 'function') toggleFn();
    restoreMeasureGloveFocus('toggle-area');
    return;
  }
  if (act === 'clear') {
    clearMeasureKeepActive();
    return;
  }
  if (act === 'copy') {
    const hm = globalThis.HikeMath;
    const txt = hm && typeof hm.formatMeasureSummaryCopyText === 'function'
      ? hm.formatMeasureSummaryCopyText(snap, getLang())
      : (hm && typeof hm.formatMeasureCopyText === 'function' ? hm.formatMeasureCopyText(snap) : '');
    if (!txt) return;
    const done = () => {
      copiedOn = true;
      clearTimeout(copiedTimer);
      renderMeasureCard();
      restoreMeasureGloveFocus('copy');
      copiedTimer = setTimeout(() => {
        copiedOn = false;
        const cur = getSnap();
        if (cur && cur.active) {
          const { info } = getEls();
          const curF = info ? info.querySelector('.gFocus') : null;
          const prevA = curF ? curF.getAttribute('data-vp-msr') : null;
          renderMeasureCard();
          if (prevA) restoreMeasureGloveFocus(prevA);
        }
      }, 1600);
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(txt).then(done).catch(done);
    } else done();
  }
}

export function renderMeasureCard() {
  const snap = getSnap();
  if (!snap || !snap.active) { closeMeasureCard(); return; }
  const { ip, info } = getEls();
  if (!ip || !info) return;

  if (snap.points.length < 2 && expanded) {
    expanded = false;
    resetGloveSpatialAnchor('');
  }
  const glove = isGloveActive();
  const touch = isTouchActive();
  if (shouldHideMeasureCardAtZero(snap, { touch, glove })) {
    expanded = false;
    copiedOn = false;
    clearTimeout(copiedTimer);
    resetGloveSpatialAnchor('');
    info.onclick = null;
    info.innerHTML = '';
    ip.classList.remove('vp-host', 'vp-expanded');
    ip.style.display = 'none';
    if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
    if (typeof gTickHud === 'function') gTickHud();
    return;
  }
  const prevFocused = glove && expanded ? info.querySelector('.gFocus') : null;
  const prevAct = prevFocused ? prevFocused.getAttribute('data-vp-msr') : null;

  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', Boolean(expanded && snap.points.length >= 2));

  info.innerHTML = buildMeasureCardHtml(snap, {
    expanded: Boolean(expanded && snap.points.length >= 2),
    copiedOn,
    glove
  });

  info.onclick = (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest('[data-vp-prof-box="1"], [data-vp-prof-svg="1"], [data-vp-prof-empty="1"]')) {
      ev.stopPropagation();
      return;
    }
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-msr]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-msr'));
  };
  ip.style.display = 'block';

  if (snap.points.length >= 2) {
    const svgEl = info.querySelector('[data-vp-prof-svg="1"]');
    const hdEl = info.querySelector('[data-vp-prof-hd="1"]');
    if (svgEl) {
      const defText = hdEl ? (hdEl.getAttribute('data-vp-default') || hdEl.textContent || '') : '';
      bindMeasureProfileScrub(svgEl, hdEl, defText, snap.samples, (ratio) => (
        typeof globalThis.gSetMeasureScrubRatio === 'function' ? globalThis.gSetMeasureScrubRatio(ratio) : null
      ));
    }
  }

  if (glove && expanded && snap.points.length >= 2) restoreMeasureGloveFocus(prevAct);
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function closeMeasureCard() {
  expanded = false;
  copiedOn = false;
  clearTimeout(copiedTimer);
  resetGloveSpatialAnchor('');
  const { ip, info } = getEls();
  if (info && info.querySelector('[data-vp-tool="measure"]')) {
    info.onclick = null;
    info.innerHTML = '';
    if (ip) { ip.classList.remove('vp-host', 'vp-expanded'); ip.style.display = 'none'; }
    if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
    if (typeof gTickHud === 'function') gTickHud();
  }
}

export function handleMeasureBack() {
  const { ip, info } = getEls();
  if (!ip || !ip.classList.contains('vp-host') || !info || !info.querySelector('[data-vp-tool="measure"]')) return false;
  if (expanded) {
    expanded = false;
    resetGloveSpatialAnchor('measure:glance');
    if (typeof globalThis.gSetMeasureScrubRatio === 'function') globalThis.gSetMeasureScrubRatio(null);
    renderMeasureCard();
    return true;
  }
  clearAndCloseMeasure();
  return true;
}
