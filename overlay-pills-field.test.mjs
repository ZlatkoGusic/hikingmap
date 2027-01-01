import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './hike-math.js';
import {
  computeScreenAxisOrientation,
  computeMeasureSegmentPillLayout,
  computeBearingArrowPillLayout
} from './js/math/bearing-overlay-math.js';
import { coreState } from './js/core/state.js';
import {
  drawBearingMapOverlay,
  syncBearingOverlayGeometry,
  clearBearingMapOverlay
} from './js/core/bearing-overlay.js';
import {
  drawMeasureOverlay,
  syncMeasureOverlayGeometry,
  clearMeasureOverlay
} from './js/core/measure-overlay.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function makeMockEl(widthPx = 64) {
  let widthReads = 0;
  const classes = new Set();
  const children = new Map();
  const el = {
    style: { transform: '' },
    dataset: {},
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); },
      toggle(c, force) {
        const next = force === undefined ? !classes.has(c) : Boolean(force);
        if (next) classes.add(c); else classes.delete(c);
        return next;
      }
    },
    get offsetWidth() { widthReads++; return widthPx; },
    get _widthReads() { return widthReads; },
    querySelector(sel) { return children.get(sel) || null; },
    _setChild(sel, child) { children.set(sel, child); }
  };
  return el;
}

function createMapHarness(projectFn) {
  const handlers = new Map();
  const layers = new Set();
  let curProject = projectFn;
  const map = {
    getBearing: () => 0,
    latLngToContainerPoint: (ll) => curProject(ll),
    on(ev, fn) {
      for (const n of String(ev).split(/\s+/).filter(Boolean)) {
        if (!handlers.has(n)) handlers.set(n, new Set());
        handlers.get(n).add(fn);
      }
    },
    off(ev, fn) {
      for (const n of String(ev).split(/\s+/).filter(Boolean)) {
        if (handlers.has(n)) handlers.get(n).delete(fn);
      }
    },
    removeLayer(lyr) { layers.delete(lyr); }
  };
  const tools = {
    addLayer(lyr) { layers.add(lyr); },
    hasLayer(lyr) { return layers.has(lyr); },
    removeLayer(lyr) { layers.delete(lyr); }
  };
  const LMock = {
    latLng: (lat, lng) => ({ lat, lng }),
    divIcon: (opts) => opts,
    polyline: (pts, opts) => ({ _kind: 'polyline', _pts: pts, _opts: opts, addTo(t) { t.addLayer(this); return this; } }),
    polygon: (pts, opts) => ({ _kind: 'polygon', _pts: pts, _opts: opts, addTo(t) { t.addLayer(this); return this; } }),
    marker(ll, opts) {
      const host = makeMockEl(0);
      const html = String(opts?.icon?.html || '');
      if (html.includes('vp-brg-unit-rot')) {
        const rot = makeMockEl(0);
        const body = makeMockEl(94);
        host._setChild('.vp-brg-unit-rot', rot);
        host._setChild('.vp-brg-pill-body', body);
      }
      if (html.includes('vp-m-pill-rot')) {
        const rot = makeMockEl(0);
        const pill = makeMockEl(56);
        host._setChild('.vp-m-pill-rot', rot);
        host._setChild('.vp-m-pill', pill);
      }
      if (html.includes('vp-m-area-pill')) {
        const area = makeMockEl(70);
        host._setChild('.vp-m-area-pill', area);
      }
      return {
        _kind: 'marker', _ll: ll, _opts: opts, _el: host,
        getElement: () => host,
        setLatLng(next) { this._ll = next; },
        addTo(t) { t.addLayer(this); return this; }
      };
    }
  };
  return { map, tools, LMock, handlers, layers, setProject(fn) { curProject = fn; } };
}

test('hike-v191: computeScreenAxisOrientation handles 0, 90, -90, 180 and full 360 with zero jitter', () => {
  const east = computeScreenAxisOrientation({ x: 0, y: 0 }, { x: 100, y: 0 });
  assert.equal(east.rawDeg, 0);
  assert.equal(east.pointsRight, true);
  assert.equal(east.normDeg, 0);

  const west = computeScreenAxisOrientation({ x: 100, y: 0 }, { x: 0, y: 0 });
  assert.equal(west.rawDeg, 180);
  assert.equal(west.pointsRight, false);
  assert.equal(west.normDeg, 0);

  const south = computeScreenAxisOrientation({ x: 0, y: 0 }, { x: 0, y: 100 });
  assert.equal(south.rawDeg, 90);
  assert.equal(south.pointsRight, true);
  assert.equal(south.normDeg, 90);

  const north = computeScreenAxisOrientation({ x: 0, y: 100 }, { x: 0, y: 0 });
  assert.equal(north.rawDeg, -90);
  assert.equal(north.pointsRight, false);
  assert.equal(north.normDeg, 90);

  for (let deg = 0; deg < 360; deg++) {
    const rad = deg * (Math.PI / 180);
    const ori = computeScreenAxisOrientation({ x: 0, y: 0 }, { x: Math.cos(rad) * 120, y: Math.sin(rad) * 120 });
    assert.equal(ori.valid, true);
    assert.ok(ori.normDeg > -90 && ori.normDeg <= 90, `normDeg ${ori.normDeg} out of (-90, 90] at ${deg}`);
    assert.equal(ori.pointsRight, ori.rawDeg > -90 && ori.rawDeg <= 90);
  }

  const invalid = computeScreenAxisOrientation({ x: NaN, y: 0 }, { x: 10, y: 10 });
  assert.equal(invalid.valid, false);
});

test('hike-v191: Measure segment pill and Bearing arrow-pill layout thresholds & side flip', () => {
  // Measure threshold: pillW + 28
  const mShow = computeMeasureSegmentPillLayout({ x: 0, y: 0 }, { x: 90, y: 0 }, 56);
  assert.equal(mShow.hidden, false);
  assert.equal(mShow.normDeg, 0);
  const mHide = computeMeasureSegmentPillLayout({ x: 0, y: 0 }, { x: 83, y: 0 }, 56);
  assert.equal(mHide.hidden, true);

  // Bearing threshold: pillW + 44, right vs left red tip
  const bRight = computeBearingArrowPillLayout({ x: 100, y: 300 }, { x: 300, y: 200 }, 94);
  assert.equal(bRight.side, 'right');
  assert.equal(bRight.compact, false);
  assert.ok(bRight.normDeg > -90 && bRight.normDeg <= 90);

  const bSwapped = computeBearingArrowPillLayout({ x: 300, y: 200 }, { x: 100, y: 300 }, 94);
  assert.equal(bSwapped.side, 'left');
  assert.equal(bSwapped.compact, false);
  assert.ok(Math.abs(bSwapped.normDeg - bRight.normDeg) < 1e-6, 'Swapped line keeps same upright readable angle');

  const bCompact = computeBearingArrowPillLayout({ x: 100, y: 100 }, { x: 220, y: 100 }, 94);
  assert.equal(bCompact.compact, true, '120px < 94 + 44 must switch to tip-only compact mode');
});

test('hike-v191: Measure overlay creates aligned segment pills, caches width (0 thrash), and cleans up listeners', () => {
  const prevMap = coreState.map;
  const prevTools = coreState.tools;
  const prevL = globalThis.L;
  const h = createMapHarness((ll) => ({ x: ll.lng * 10000, y: -ll.lat * 10000 }));
  coreState.map = h.map;
  coreState.tools = h.tools;
  globalThis.L = h.LMock;

  const pts = [
    { lat: 43.850, lng: 18.400 },
    { lat: 43.860, lng: 18.420 },
    { lat: 43.855, lng: 18.445 },
    { lat: 43.840, lng: 18.435 }
  ];
  const polyline = globalThis.HikeMath.computePolylineMetrics(pts);
  const polygon = globalThis.HikeMath.computePolygonMetrics(pts);

  try {
    drawMeasureOverlay({ active: true, points: pts, areaMode: false, polyline, polygon: null });
    const segMarkers = [...h.layers].filter((l) => l._opts?.icon?.className === 'vp-m-pill-host');
    assert.equal(segMarkers.length, 3, '4-point polyline must render 3 segment pills');
    for (const m of segMarkers) {
      assert.equal(m._el.style.transform, '', 'MapLibre marker root must NEVER be rotated');
      const rot = m._el.querySelector('.vp-m-pill-rot');
      assert.match(rot.style.transform, /^rotate\(/);
      const pill = m._el.querySelector('.vp-m-pill');
      const readsAfterInit = pill._widthReads;
      assert.equal(readsAfterInit, 1, 'Pill width must be measured once on creation');
      syncMeasureOverlayGeometry();
      syncMeasureOverlayGeometry();
      assert.equal(pill._widthReads, readsAfterInit, '0 layout reads during move/zoom/rotate sync');
    }

    // Zoom out -> segments shrink below 56 + 28 -> non-destructive hide class
    h.setProject((ll) => ({ x: ll.lng * 100, y: -ll.lat * 100 }));
    syncMeasureOverlayGeometry();
    for (const m of segMarkers) {
      assert.equal(m._el.querySelector('.vp-m-pill-rot').classList.contains('is-compact-hidden'), true);
    }

    // Area mode adds 4th closing edge + upright centroid area pill
    h.setProject((ll) => ({ x: ll.lng * 10000, y: -ll.lat * 10000 }));
    drawMeasureOverlay({ active: true, points: pts, areaMode: true, polyline, polygon });
    const areaEdges = [...h.layers].filter((l) => l._opts?.icon?.className === 'vp-m-pill-host');
    const areaCentroids = [...h.layers].filter((l) => l._opts?.icon?.className === 'vp-m-pill-host vp-m-area-host');
    assert.equal(areaEdges.length, 4, '4-vertex closed polygon renders 4 edge segment pills');
    assert.equal(areaCentroids.length, 1, 'Area mode renders 1 upright centroid area pill');

    clearMeasureOverlay();
    for (const [ev, set] of h.handlers.entries()) {
      assert.equal(set.size, 0, `Expected 0 leaked Measure listeners on ${ev}`);
    }
    assert.equal(h.layers.size, 0);
  } finally {
    clearMeasureOverlay();
    coreState.map = prevMap;
    coreState.tools = prevTools;
    globalThis.L = prevL;
  }
});

test('hike-v191: Bearing unified arrow-pill flips right/left, enters compact mode, and avoids layout thrash', () => {
  const prevMap = coreState.map;
  const prevTools = coreState.tools;
  const prevL = globalThis.L;
  const h = createMapHarness((ll) => ({ x: ll.lng * 10000, y: -ll.lat * 10000 }));
  coreState.map = h.map;
  coreState.tools = h.tools;
  globalThis.L = h.LMock;

  const pA = { lat: 43.850, lng: 18.400 };
  const pB = { lat: 43.860, lng: 18.430 }; // NE (pointsRight)

  try {
    drawBearingMapOverlay(pA, pB, { trueAzDeg: 70, midLabel: '070° · 2.65 km', originMode: 'manual' });
    const unitMarkers = [...h.layers].filter((l) => l._opts?.icon?.className === 'vp-brg-unit-host');
    assert.equal(unitMarkers.length, 1, 'Must render exactly 1 unified bearing marker at B');
    const host = unitMarkers[0]._el;
    assert.equal(host.style.transform, '', 'MapLibre marker root must NEVER be rotated');
    const rot = host.querySelector('.vp-brg-unit-rot');
    const body = host.querySelector('.vp-brg-pill-body');
    assert.equal(rot.dataset.side, 'right');
    assert.equal(rot.classList.contains('is-side-right'), true);
    assert.equal(rot.classList.contains('is-compact'), false);
    const readsAfterInit = body._widthReads;
    assert.equal(readsAfterInit, 1, 'Bearing pill width must be measured once on creation');

    // Rotate view 180 deg so A -> B now points leftward -> switches to left side with 0 layout reads
    h.setProject((ll) => ({ x: -ll.lng * 10000, y: ll.lat * 10000 }));
    syncBearingOverlayGeometry();
    assert.equal(rot.dataset.side, 'left');
    assert.equal(rot.classList.contains('is-side-left'), true);
    assert.equal(body._widthReads, readsAfterInit, '0 layout reads on map rotate/move');

    // Zoom out -> short line triggers compact tip-only mode
    h.setProject((ll) => ({ x: ll.lng * 1000, y: -ll.lat * 1000 }));
    syncBearingOverlayGeometry();
    assert.equal(rot.classList.contains('is-compact'), true);

    clearBearingMapOverlay();
    for (const [ev, set] of h.handlers.entries()) {
      assert.equal(set.size, 0, `Expected 0 leaked Bearing listeners on ${ev}`);
    }
  } finally {
    clearBearingMapOverlay();
    coreState.map = prevMap;
    coreState.tools = prevTools;
    globalThis.L = prevL;
  }
});

test('hike-v191: 31-vp-overlay-pills-field.css enforces VPstil tokens, medium 500 font, and Glove isolation', () => {
  const css = fs.readFileSync(path.join(__dirname, 'css/core/31-vp-overlay-pills-field.css'), 'utf8');
  assert.match(css, /font-weight:\s*500\s*!important/);
  assert.match(css, /font-variant-numeric:\s*tabular-nums\s*!important/);
  assert.match(css, /background:\s*var\(--vp-f-surface\)\s*!important/);
  assert.match(css, /color:\s*var\(--vp-f-ink\)\s*!important/);
  assert.match(css, /var\(--vp-f-border-strong\)/);
  assert.match(css, /stroke:\s*var\(--vp-f-danger\)\s*!important/);
  assert.match(css, /box-shadow:\s*none\s*!important/);
  assert.match(css, /backdrop-filter:\s*none\s*!important/);
  assert.match(css, /pointer-events:\s*none\s*!important/);
  assert.match(css, /body:not\(\.g-glove\)/);
  assert.doesNotMatch(css, /backdrop-filter:\s*blur/i);
});
