// ViaPeak — Active Navigation Dedicated MapLibre GL Layers (Passed, Remaining, Off-Track, Go-To)
import { coreState, dist } from '../core/state.js';

const SRC_PASSED = 'vp-anav-passed-src';
const SRC_REM = 'vp-anav-rem-src';
const SRC_OFF = 'vp-anav-off-src';
const SRC_GOTO_REF = 'vp-anav-goto-ref-src';
const SRC_GOTO_VEC = 'vp-anav-goto-vec-src';
const SRC_DEST = 'vp-anav-dest-src';

const LYR_PASSED = 'vp-anav-passed';
const LYR_REM_CASING = 'vp-anav-rem-casing';
const LYR_REM = 'vp-anav-rem';
const LYR_OFF = 'vp-anav-off';
const LYR_GOTO_REF = 'vp-anav-goto-ref';
const LYR_GOTO_VEC = 'vp-anav-goto-vec';
const LYR_DEST = 'vp-anav-dest';

const ALL_LAYERS = [LYR_PASSED, LYR_REM_CASING, LYR_REM, LYR_OFF, LYR_GOTO_REF, LYR_GOTO_VEC, LYR_DEST];
const ALL_SOURCES = [SRC_PASSED, SRC_REM, SRC_OFF, SRC_GOTO_REF, SRC_GOTO_VEC, SRC_DEST];
const EMPTY_FC = { type: 'FeatureCollection', features: [] };

let lastRenderSnap = null;
let lastPos = null;
let lastStateSig = '';
let retryBound = false;

function getMl() { return coreState.map && coreState.map._ml ? coreState.map._ml : null; }

function detectTheme() {
  if (typeof document === 'undefined' || !document.body) return 'day';
  const b = document.body;
  if (b.getAttribute('data-theme') === 'night' || b.classList.contains('g-night')) return 'night';
  if (b.classList.contains('sat-on')) return 'sat';
  return 'day';
}

function getPalette(theme) {
  if (theme === 'night') {
    return {
      passed: '#64748b', passedOp: 0.52,
      casing: '#0f1419', rem: '#38bdf8',
      off: '#f87171', gotoRef: '#94a3b8', gotoVec: '#e0a458',
      destFill: '#e0a458', destStroke: '#0f1419'
    };
  }
  if (theme === 'sat') {
    return {
      passed: '#cbd5e1', passedOp: 0.56,
      casing: '#0f172a', rem: '#22d3ee',
      off: '#fb7185', gotoRef: '#e2e8f0', gotoVec: '#f59e0b',
      destFill: '#f59e0b', destStroke: '#0f172a'
    };
  }
  return {
    passed: '#64748b', passedOp: 0.5,
    casing: '#ffffff', rem: '#1d4ed8',
    off: '#dc2626', gotoRef: '#475569', gotoVec: '#d96b1f',
    destFill: '#d96b1f', destStroke: '#ffffff'
  };
}

function hasAllLayers(ml) {
  if (!ml || typeof ml.getLayer !== 'function') return false;
  for (let i = 0; i < ALL_LAYERS.length; i++) if (!ml.getLayer(ALL_LAYERS[i])) return false;
  for (let i = 0; i < ALL_SOURCES.length; i++) if (!ml.getSource(ALL_SOURCES[i])) return false;
  return true;
}

function ensureLayers(ml, pal) {
  if (!ml || typeof ml.getStyle !== 'function' || !ml.getStyle()) return false;
  try {
    for (let i = 0; i < ALL_SOURCES.length; i++) {
      if (!ml.getSource(ALL_SOURCES[i])) ml.addSource(ALL_SOURCES[i], { type: 'geojson', data: EMPTY_FC });
    }
  } catch (e) { return false; }

  const add = (def) => {
    if (ml.getLayer(def.id)) return;
    try { ml.addLayer(def); } catch (e) {}
  };

  add({
    id: LYR_PASSED, type: 'line', source: SRC_PASSED,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': pal.passed, 'line-width': 4, 'line-opacity': pal.passedOp }
  });
  add({
    id: LYR_REM_CASING, type: 'line', source: SRC_REM,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': pal.casing, 'line-width': 7.5, 'line-opacity': 0.9 }
  });
  add({
    id: LYR_REM, type: 'line', source: SRC_REM,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': pal.rem, 'line-width': 4.6, 'line-opacity': 0.98 }
  });
  add({
    id: LYR_OFF, type: 'line', source: SRC_OFF,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': pal.off, 'line-width': 3.6, 'line-dasharray': [2.2, 1.8], 'line-opacity': 0.95 }
  });
  add({
    id: LYR_GOTO_REF, type: 'line', source: SRC_GOTO_REF,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': pal.gotoRef, 'line-width': 2.6, 'line-dasharray': [2.5, 2.2], 'line-opacity': 0.65 }
  });
  add({
    id: LYR_GOTO_VEC, type: 'line', source: SRC_GOTO_VEC,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': pal.gotoVec, 'line-width': 4.2, 'line-opacity': 0.96 }
  });
  add({
    id: LYR_DEST, type: 'circle', source: SRC_DEST,
    paint: {
      'circle-radius': 7, 'circle-color': pal.destFill,
      'circle-stroke-color': pal.destStroke, 'circle-stroke-width': 2.5
    }
  });
  return hasAllLayers(ml);
}

function applyPaint(ml, pal) {
  const sp = (id, k, v) => { try { if (ml.getLayer(id)) ml.setPaintProperty(id, k, v); } catch (e) {} };
  sp(LYR_PASSED, 'line-color', pal.passed);
  sp(LYR_PASSED, 'line-opacity', pal.passedOp);
  sp(LYR_REM_CASING, 'line-color', pal.casing);
  sp(LYR_REM, 'line-color', pal.rem);
  sp(LYR_OFF, 'line-color', pal.off);
  sp(LYR_GOTO_REF, 'line-color', pal.gotoRef);
  sp(LYR_GOTO_VEC, 'line-color', pal.gotoVec);
  sp(LYR_DEST, 'circle-color', pal.destFill);
  sp(LYR_DEST, 'circle-stroke-color', pal.destStroke);
}

function lineFc(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return EMPTY_FC;
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }] };
}

function pointFc(pt) {
  if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) return EMPTY_FC;
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [pt.lng, pt.lat] } }] };
}

function scheduleRetry(ml) {
  if (retryBound || !ml || typeof ml.once !== 'function') return;
  retryBound = true;
  const run = () => { retryBound = false; redrawActiveNavLayers(); };
  try { ml.once('style.load', run); } catch (e) { retryBound = false; }
}

function setSrc(ml, id, data) {
  try { const s = ml.getSource(id); if (s && typeof s.setData === 'function') s.setData(data); } catch (e) {}
}

export function clearActiveNavLayers() {
  lastRenderSnap = null;
  lastPos = null;
  lastStateSig = '';
  const ml = getMl();
  if (!ml) return;
  for (let i = 0; i < ALL_LAYERS.length; i++) {
    try { if (ml.getLayer(ALL_LAYERS[i])) ml.removeLayer(ALL_LAYERS[i]); } catch (e) {}
  }
  for (let i = 0; i < ALL_SOURCES.length; i++) {
    try { if (ml.getSource(ALL_SOURCES[i])) ml.removeSource(ALL_SOURCES[i]); } catch (e) {}
  }
}

export function syncActiveNavLayers(snap, force = false) {
  if (!snap || !snap.active) { clearActiveNavLayers(); return; }
  lastRenderSnap = snap;
  const ml = getMl();
  if (!ml) return;

  const pos = snap.kin && snap.kin.pos ? snap.kin.pos : null;
  const offOn = Boolean(snap.kin && snap.kin.offTrackState && snap.kin.offTrackState.offTrack);
  const sig = [snap.mode, snap.revSeq, offOn ? 1 : 0, detectTheme(), snap.hasFix ? 1 : 0].join('|');
  if (!force && sig === lastStateSig && pos && lastPos && dist(pos, lastPos) < 3) return;

  const pal = getPalette(detectTheme());
  const ready = hasAllLayers(ml) || ensureLayers(ml, pal);
  if (!ready) { scheduleRetry(ml); return; }
  applyPaint(ml, pal);

  if (snap.mode === 'route' && snap.route && Array.isArray(snap.route.pts) && snap.route.pts.length >= 2) {
    const pts = snap.route.pts;
    const kin = snap.kin;
    if (kin && kin.snap && kin.snap.nearestPt) {
      const idx = Math.max(0, Math.min(pts.length - 2, kin.snap.segIdx));
      const np = kin.snap.nearestPt;
      const passed = pts.slice(0, idx + 1).map((p) => [p.lng, p.lat]);
      passed.push([np.lng, np.lat]);
      const rem = [[np.lng, np.lat]].concat(pts.slice(idx + 1).map((p) => [p.lng, p.lat]));
      setSrc(ml, SRC_PASSED, lineFc(passed));
      setSrc(ml, SRC_REM, lineFc(rem));
      setSrc(ml, SRC_OFF, offOn && pos ? lineFc([[pos.lng, pos.lat], [np.lng, np.lat]]) : EMPTY_FC);
    } else {
      setSrc(ml, SRC_PASSED, EMPTY_FC);
      setSrc(ml, SRC_REM, lineFc(pts.map((p) => [p.lng, p.lat])));
      setSrc(ml, SRC_OFF, EMPTY_FC);
    }
    setSrc(ml, SRC_GOTO_REF, EMPTY_FC);
    setSrc(ml, SRC_GOTO_VEC, EMPTY_FC);
    setSrc(ml, SRC_DEST, pointFc(pts[pts.length - 1]));
  } else if (snap.mode === 'goto' && snap.targetPt) {
    setSrc(ml, SRC_PASSED, EMPTY_FC);
    setSrc(ml, SRC_REM, EMPTY_FC);
    setSrc(ml, SRC_OFF, EMPTY_FC);
    setSrc(ml, SRC_GOTO_REF, snap.startPt ? lineFc([[snap.startPt.lng, snap.startPt.lat], [snap.targetPt.lng, snap.targetPt.lat]]) : EMPTY_FC);
    setSrc(ml, SRC_GOTO_VEC, pos ? lineFc([[pos.lng, pos.lat], [snap.targetPt.lng, snap.targetPt.lat]]) : EMPTY_FC);
    setSrc(ml, SRC_DEST, pointFc(snap.targetPt));
  }

  lastStateSig = sig;
  lastPos = pos ? { lat: pos.lat, lng: pos.lng } : null;
  try { if (typeof ml.triggerRepaint === 'function') ml.triggerRepaint(); } catch (e) {}
}

export function redrawActiveNavLayers() {
  if (lastRenderSnap && lastRenderSnap.active) syncActiveNavLayers(lastRenderSnap, true);
}
