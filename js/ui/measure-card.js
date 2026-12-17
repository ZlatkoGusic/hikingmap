// ViaPeak — Alat #3: Mjeri udaljenost + Površina poligona (.vp-card Glance -> Deep Dive, 0 inline styles)
// Interactive Swiss SVG elevation profile with pointer-capture scrubbing synced to map, Alpine Day/Sat/Night + Glove safe.

const SVG_W = 320;
const SVG_H = 92;
const SVG_PAD = { top: 10, right: 8, bottom: 10, left: 8 };

let expanded = false;
let copiedOn = false;
let copiedTimer = null;
let chartGeom = null;

const escHtml = (s) => (typeof esc === 'function' ? esc(s)
  : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const ic = (name) => (typeof gIco === 'function' ? gIco(name) : '');
const getEls = () => ({
  ip: typeof $ === 'function' ? $('ip') : document.getElementById('ip'),
  info: typeof $ === 'function' ? $('info') : document.getElementById('info')
});
const getSnap = () => (typeof globalThis.gGetMeasureSnapshot === 'function' ? globalThis.gGetMeasureSnapshot() : null);

function ptsLabel(n, areaMode) {
  if (areaMode) return n + ' tjemena';
  if (n === 1) return '1 tačka';
  return n >= 2 && n <= 4 ? (n + ' tačke') : (n + ' tačaka');
}

function getDemBadge(snap) {
  if (!snap || snap.points.length === 0) return { id: 'idle', cls: 'vp-b-wait', text: '0 tačaka' };
  if (snap.demStatus === 'loading') return { id: 'loading', cls: 'vp-b-wait', text: 'DEM…' };
  if (snap.demStatus === 'dem') return { id: 'dem', cls: 'vp-b-dem', text: snap.demZoom ? 'DEM Z' + snap.demZoom : 'DEM' };
  return { id: 'missing', cls: 'vp-b-miss', text: 'Bez DEM' };
}

function buildHeroAndSub(snap) {
  const hm = globalThis.HikeMath, n = snap.points.length;
  if (n === 0) return { expandable: false, hero: 'Mjeri udaljenost', sub: 'Dodirni kartu ili nišan + OK za 1. tačku' };
  if (n === 1) {
    const p0 = snap.points[0];
    const elTxt = Number.isFinite(p0.elevM) ? ' · ' + Math.round(p0.elevM) + ' m' : '';
    return { expandable: false, hero: '1. tačka · ' + p0.lat.toFixed(4) + '°, ' + p0.lng.toFixed(4) + '°', sub: 'Dodaj 2. tačku za udaljenost' + elTxt };
  }
  if (snap.areaMode && snap.polygon && n >= 3) {
    const parts = [ptsLabel(n, true)];
    if (snap.polygon.selfIntersects) parts.push('Siječe se');
    if (snap.profile && snap.profile.hasDem) parts.push(Math.round(snap.profile.minElevM) + '–' + Math.round(snap.profile.maxElevM) + ' m');
    else if (snap.demStatus === 'missing') parts.push('Bez DEM');
    return { expandable: true, hero: snap.polygon.areaText + ' · Obim ' + snap.polygon.perimeterText, sub: parts.join(' · ') };
  }
  const heroParts = [hm ? hm.formatMeasureDist(snap.polyline ? snap.polyline.dist2DM : 0) : '0 m'];
  if (snap.profile && snap.profile.hasDem) heroParts.push('↗ ' + Math.round(snap.profile.gainM) + ' m');
  if (Number.isFinite(snap.toblerMin) && hm) heroParts.push('~' + hm.formatDurationMin(snap.toblerMin));
  const subParts = [];
  if (snap.profile && snap.profile.hasDem && hm) {
    subParts.push('3D ' + hm.formatMeasureDist(snap.profile.dist3DM), '↘ ' + Math.round(snap.profile.lossM) + ' m');
  } else if (snap.demStatus === 'missing') subParts.push('Ravna 2D procjena');
  subParts.push(ptsLabel(n, false));
  return { expandable: true, hero: heroParts.join(' · '), sub: subParts.join(' · ') };
}

function buildProfileSectionHtml(snap) {
  const hm = globalThis.HikeMath;
  chartGeom = null;
  if (!hm || !snap.profile || !snap.profile.hasDem) {
    const msg = snap.demStatus === 'loading' ? 'Učitavam lokalni offline DEM…' : 'Offline DEM nije u kešu — prikazana 2D geometrija.';
    return '<div class="vp-prof-box vp-prof-empty"><span class="vp-prof-msg">' + escHtml(msg) + '</span></div>';
  }
  const g = hm.buildProfileChartGeometry(snap.samples, SVG_W, SVG_H, SVG_PAD);
  if (!g.hasData) return '';
  chartGeom = g;
  const midY = ((g.plotTop + g.plotBottom) / 2).toFixed(1);
  return '<div class="vp-prof-box" data-vp-prof-wrap="1">' +
    '<div class="vp-prof-hd"><span class="vp-prof-lbl" data-vp-prof-readout="1">Profil visine · ' +
      escHtml(Math.round(g.minElevM) + ' m – ' + Math.round(g.maxElevM) + ' m') +
    '</span><span class="vp-prof-hint">Prevlači profil</span></div>' +
    '<svg class="vp-prof-svg" data-vp-prof-svg="1" viewBox="0 0 ' + SVG_W + ' ' + SVG_H + '" preserveAspectRatio="none" aria-label="Visinski profil">' +
      '<line class="vp-prof-grid" x1="' + g.plotLeft + '" y1="' + g.plotTop + '" x2="' + g.plotRight + '" y2="' + g.plotTop + '"/>' +
      '<line class="vp-prof-grid" x1="' + g.plotLeft + '" y1="' + midY + '" x2="' + g.plotRight + '" y2="' + midY + '"/>' +
      '<line class="vp-prof-grid" x1="' + g.plotLeft + '" y1="' + g.plotBottom + '" x2="' + g.plotRight + '" y2="' + g.plotBottom + '"/>' +
      '<path class="vp-prof-area" d="' + g.areaPath + '"/><path class="vp-prof-line" d="' + g.linePath + '"/>' +
      '<line class="vp-prof-cur" data-vp-prof-cur="1" x1="' + g.plotLeft + '" y1="' + g.plotTop + '" x2="' + g.plotLeft + '" y2="' + g.plotBottom + '"/>' +
      '<circle class="vp-prof-dot" data-vp-prof-dot="1" cx="' + g.plotLeft + '" cy="' + midY + '" r="4"/>' +
    '</svg></div>';
}

function buildDeepHtml(snap) {
  if (!expanded || snap.points.length < 2) return '';
  const hm = globalThis.HikeMath;
  const hasDem = Boolean(snap.profile && snap.profile.hasDem);
  const isArea = Boolean(snap.areaMode && snap.polygon && snap.points.length >= 3);
  const c1Key = isArea ? 'Površina' : 'Dužina';
  const c1Val = isArea ? snap.polygon.areaText : (hm ? hm.formatMeasureDist(snap.polyline ? snap.polyline.dist2DM : 0) : '—');
  const c1Sub = isArea ? ('Obim ' + snap.polygon.perimeterText) : (hasDem && hm ? '3D ' + hm.formatMeasureDist(snap.profile.dist3DM) : '2D ravna');
  const c2Val = hasDem ? '+' + Math.round(snap.profile.gainM) + ' / −' + Math.round(snap.profile.lossM) + ' m' : '—';
  const c2Sub = hasDem ? Math.round(snap.profile.minElevM) + '–' + Math.round(snap.profile.maxElevM) + ' m' : 'Bez DEM';
  const c3Val = Number.isFinite(snap.toblerMin) && hm ? '~' + hm.formatDurationMin(snap.toblerMin) : '—';
  const c3Sub = hasDem ? '↑' + Math.round(snap.profile.maxGradePct) + '% · Ø' + Math.round(snap.profile.avgGradePct) + '%' : 'Tobler 2D';
  const warnHtml = isArea && snap.polygon.selfIntersects ? '<div class="vp-m-warn">Poligon se siječe — provjeri redoslijed tjemena</div>' : '';

  return '<div class="vp-body">' + warnHtml + buildProfileSectionHtml(snap) +
    '<div class="vp-grid">' +
      '<div class="vp-cell"><span class="vp-k">' + c1Key + '</span><strong class="vp-v">' + escHtml(c1Val) + '</strong><span class="vp-m">' + escHtml(c1Sub) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">Reljef</span><strong class="vp-v">' + escHtml(c2Val) + '</strong><span class="vp-m">' + escHtml(c2Sub) + '</span></div>' +
      '<div class="vp-cell"><span class="vp-k">Tempo</span><strong class="vp-v">' + escHtml(c3Val) + '</strong><span class="vp-m">' + escHtml(c3Sub) + '</span></div>' +
    '</div>' +
    '<div class="vp-acts vp-acts-4">' +
      '<button type="button" class="vp-btn vp-act" data-vp-msr="undo">' + ic('undo') + '<span>Poništi</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (isArea ? ' is-active' : '') + '" data-vp-msr="area"' + (snap.points.length < 3 ? ' disabled' : '') + '>' + ic(isArea ? 'ruler' : 'polygon') + '<span>' + (isArea ? 'Dužina' : 'Površina') + '</span></button>' +
      '<button type="button" class="vp-btn vp-act" data-vp-msr="clear">' + ic('trash') + '<span>Očisti</span></button>' +
      '<button type="button" class="vp-btn vp-act' + (copiedOn ? ' is-ok' : '') + '" data-vp-msr="copy">' + ic(copiedOn ? 'check' : 'copy') + '<span>' + (copiedOn ? 'Kopirano ✓' : 'Kopiraj') + '</span></button>' +
    '</div>' +
    (!isArea && snap.points.length >= 2
      ? '<button type="button" class="vp-btn vp-m-bridge" data-vp-msr="to-route">' + ic('routePlan') + '<span>Po stazi →</span></button>'
      : '') +
    '</div>';
}

function buildCardHtml(snap) {
  const n = snap.points.length, info = buildHeroAndSub(snap), badge = getDemBadge(snap);
  const modeAttr = snap.areaMode ? 'area' : 'distance';
  const undoHdrBtn = n >= 1
    ? '<button type="button" class="vp-btn vp-head-undo" data-vp-msr="undo" aria-label="Poništi zadnju tačku">' + ic('undo') + '</button>'
    : '';
  if (!info.expandable) {
    return '<div class="vp-card" data-vp-tool="measure" data-vp-mode="' + modeAttr + '" data-vp-pts="' + n + '">' +
      '<div class="vp-head-row"><div class="vp-head-static"><strong class="vp-hero vp-hero-sm">' + escHtml(info.hero) + '</strong>' +
      '<span class="vp-badge ' + badge.cls + '">' + escHtml(badge.text) + '</span></div>' + undoHdrBtn + '</div>' +
      '<div class="vp-sub"><span>' + escHtml(info.sub) + '</span></div></div>';
  }
  return '<div class="vp-card' + (expanded ? ' is-expanded' : '') + '" data-vp-tool="measure" data-vp-mode="' + modeAttr + '" data-vp-pts="' + n + '" data-vp-source="' + escHtml(badge.id) + '">' +
    '<div class="vp-grab" data-vp-msr="toggle" aria-hidden="true"><span></span></div>' +
    '<div class="vp-head-row"><button type="button" class="vp-btn vp-head" data-vp-msr="toggle" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
      '<span class="vp-hero-row"><strong class="vp-hero vp-hero-msr">' + escHtml(info.hero) + '</strong>' +
      '<span class="vp-badge ' + badge.cls + '">' + escHtml(badge.text) + '</span></span></button>' + undoHdrBtn + '</div>' +
    '<div class="vp-sub"><span>' + escHtml(info.sub) + '</span></div>' + buildDeepHtml(snap) + '</div>';
}

function bindProfileScrub(root) {
  if (!root || !chartGeom || !chartGeom.hasData) return;
  const svg = root.querySelector('[data-vp-prof-svg]');
  const wrap = root.querySelector('[data-vp-prof-wrap]');
  const curEl = root.querySelector('[data-vp-prof-cur]');
  const dotEl = root.querySelector('[data-vp-prof-dot]');
  const readoutEl = root.querySelector('[data-vp-prof-readout]');
  if (!svg || !wrap || !curEl || !dotEl || !readoutEl) return;

  const baseReadout = readoutEl.textContent, hm = globalThis.HikeMath;
  let activePtr = null;

  const applyClientX = (clientX) => {
    const rect = svg.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * SVG_W;
    const ratio = Math.max(0, Math.min(1, (svgX - chartGeom.plotLeft) / Math.max(1, chartGeom.plotRight - chartGeom.plotLeft)));
    const hit = typeof globalThis.gSetMeasureScrubRatio === 'function' ? globalThis.gSetMeasureScrubRatio(ratio) : null;
    if (!hit) return;
    const cx = chartGeom.xOf(hit.distM).toFixed(1);
    const cy = (hit.elevM != null ? chartGeom.yOf(hit.elevM) : ((chartGeom.plotTop + chartGeom.plotBottom) / 2)).toFixed(1);
    curEl.setAttribute('x1', cx); curEl.setAttribute('x2', cx);
    dotEl.setAttribute('cx', cx); dotEl.setAttribute('cy', cy);
    wrap.classList.add('is-scrubbing');
    const dTxt = hm ? hm.formatMeasureDist(hit.distM) : '', remTxt = hm ? hm.formatMeasureDist(hit.remainM) : '';
    const eTxt = hit.elevM != null ? Math.round(hit.elevM) + ' m' : '—';
    const gTxt = hit.gradePct != null ? ((hit.gradePct >= 0 ? '+' : '−') + Math.abs(Math.round(hit.gradePct)) + '%') : '';
    readoutEl.textContent = dTxt + ' · ' + eTxt + (gTxt ? ' (' + gTxt + ')' : '') + ' · ost ' + remTxt;
  };
  const endScrub = () => {
    if (activePtr === null) return;
    activePtr = null;
    wrap.classList.remove('is-scrubbing');
    readoutEl.textContent = baseReadout;
    if (typeof globalThis.gSetMeasureScrubRatio === 'function') globalThis.gSetMeasureScrubRatio(null);
  };

  svg.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.stopPropagation(); ev.preventDefault();
    activePtr = ev.pointerId;
    try { svg.setPointerCapture(ev.pointerId); } catch (e) {}
    applyClientX(ev.clientX);
  });
  svg.addEventListener('pointermove', (ev) => {
    if (activePtr === null || ev.pointerId !== activePtr) return;
    ev.stopPropagation(); applyClientX(ev.clientX);
  });
  svg.addEventListener('pointerup', (ev) => {
    if (ev.pointerId !== activePtr) return;
    ev.stopPropagation();
    try { svg.releasePointerCapture(ev.pointerId); } catch (e) {}
    endScrub();
  });
  svg.addEventListener('pointercancel', (ev) => { if (ev.pointerId === activePtr) endScrub(); });
}

function handleAction(act) {
  if (act === 'toggle') {
    const snap = getSnap();
    if (!snap || snap.points.length < 2) return;
    expanded = !expanded;
    if (!expanded && typeof globalThis.gSetMeasureScrubRatio === 'function') globalThis.gSetMeasureScrubRatio(null);
    renderMeasureCard();
    if (typeof gSheetHighlight === 'function') gSheetHighlight(0);
  } else if (act === 'undo') {
    copiedOn = false;
    if (typeof globalThis.gUndoMeasurePoint === 'function') globalThis.gUndoMeasurePoint();
    if (typeof gUpdateCross === 'function') gUpdateCross();
  } else if (act === 'area') {
    copiedOn = false;
    if (typeof globalThis.gToggleMeasureAreaMode === 'function') globalThis.gToggleMeasureAreaMode();
  } else if (act === 'clear') {
    copiedOn = false; expanded = false;
    if (typeof globalThis.gClearMeasurePoints === 'function') globalThis.gClearMeasurePoints();
    if (typeof gUpdateCross === 'function') gUpdateCross();
  } else if (act === 'copy') {
    const snap = getSnap(), hm = globalThis.HikeMath;
    const txt = snap && hm && typeof hm.formatMeasureCopyText === 'function' ? hm.formatMeasureCopyText(snap) : '';
    if (!txt) return;
    const done = () => {
      copiedOn = true; clearTimeout(copiedTimer); renderMeasureCard();
      copiedTimer = setTimeout(() => { copiedOn = false; if (getSnap() && getSnap().active) renderMeasureCard(); }, 1600);
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(txt).then(done).catch(done);
    } else done();
  } else if (act === 'to-route') {
    const snap = getSnap();
    if (!snap || !Array.isArray(snap.points) || snap.points.length < 2) return;
    const pts = snap.points.map((p) => ({ lat: p.lat, lng: p.lng }));
    if (typeof globalThis.gOpenRoutePlanFromPoints === 'function') {
      globalThis.gOpenRoutePlanFromPoints(pts, { mode: 'trail' });
    }
  }
}

export function renderMeasureCard() {
  const snap = getSnap();
  if (!snap || !snap.active) { closeMeasureCard(); return; }
  if (snap.points.length < 2) expanded = false;
  const { ip, info } = getEls();
  if (!ip || !info) return;
  ip.classList.remove('route-dock', 'rad-panel');
  ip.classList.add('vp-host');
  ip.classList.toggle('vp-expanded', Boolean(expanded && snap.points.length >= 2));
  info.innerHTML = buildCardHtml(snap);
  info.onclick = (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-vp-msr]') : null;
    if (!btn || btn.disabled) return;
    ev.stopPropagation();
    handleAction(btn.getAttribute('data-vp-msr'));
  };
  if (expanded && snap.points.length >= 2) bindProfileScrub(info);
  ip.style.display = 'block';
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  if (typeof gTickHud === 'function') gTickHud();
}

export function closeMeasureCard() {
  expanded = false; copiedOn = false; chartGeom = null; clearTimeout(copiedTimer);
  const { ip, info } = getEls();
  if (info && info.querySelector('[data-vp-tool="measure"]')) {
    info.onclick = null; info.innerHTML = '';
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
    if (typeof globalThis.gSetMeasureScrubRatio === 'function') globalThis.gSetMeasureScrubRatio(null);
    renderMeasureCard();
    return true;
  }
  if (typeof globalThis.gCloseMeasureTool === 'function') globalThis.gCloseMeasureTool();
  else closeMeasureCard();
  if (typeof mode !== 'undefined' && mode === 'measure') {
    mode = null;
    if (typeof resetTools === 'function') resetTools();
  }
  return true;
}
