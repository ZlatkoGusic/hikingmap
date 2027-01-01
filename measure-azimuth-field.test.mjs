import test from 'node:test';
import assert from 'node:assert/strict';
import './hike-math.js';
import {
  normalizeScreenLabelAngleDeg,
  computeBearingArrowAndLabelPlacement
} from './js/math/bearing-overlay-math.js';
import {
  openMeasureStandby,
  addMeasurePoint,
  undoMeasurePoint,
  clearMeasurePoints,
  toggleMeasureAreaMode,
  closeMeasureTool,
  getMeasureSnapshot
} from './js/core/measure-tool.js';
import {
  buildMeasureCardHtml,
  shouldHideMeasureCardAtZero
} from './js/ui/measure-card.js';
import { buildBearingCardHtml } from './js/ui/bearing-card-view.js';
import { resolveActiveToolBar } from './js/ui/bottom-bar-tools.js';
import { resolveBottomBarContext } from './js/ui/bottom-bar-context.js';
import { buildCtxHtml } from './js/ui/bottom-bar-render.js';
import { coreState } from './js/core/state.js';
import {
  drawBearingMapOverlay,
  clearBearingMapOverlay
} from './js/core/bearing-overlay.js';

const P1 = { lat: 43.8563, lng: 18.4131 };
const P2 = { lat: 43.8603, lng: 18.4131 };
const P3 = { lat: 43.8603, lng: 18.4191 };
const P4 = { lat: 43.8563, lng: 18.4191 };

test('hike-v189: Measure Povrsina toggles at >=3 points, updates on 4th point, and disables below 3', () => {
  openMeasureStandby();
  addMeasurePoint(P1);
  addMeasurePoint(P2);

  // < 3 points: area toggle is blocked and button is disabled
  let snap = toggleMeasureAreaMode();
  assert.equal(snap.areaMode, false);
  const html2 = buildMeasureCardHtml(snap, { expanded: true, lang: 'bs' });
  assert.match(html2, /data-vp-msr="toggle-area"[^>]*disabled/);
  assert.match(html2, /class="vp-grab" data-vp-msr="toggle"/);

  // 3 points: enabled & toggles cleanly
  snap = addMeasurePoint(P3);
  const html3Off = buildMeasureCardHtml(snap, { expanded: true, lang: 'bs' });
  assert.doesNotMatch(html3Off, /data-vp-msr="toggle-area"[^>]*disabled/);

  snap = toggleMeasureAreaMode();
  assert.equal(snap.areaMode, true);
  assert.ok(snap.polygon && snap.polygon.areaM2 > 10000);
  const area3 = snap.polygon.areaM2;

  const html3OnBs = buildMeasureCardHtml(snap, { expanded: true, lang: 'bs' });
  assert.match(html3OnBs, /vp-act is-active" data-vp-msr="toggle-area" aria-pressed="true"/);
  assert.ok(html3OnBs.includes(snap.polygon.areaText));
  const html3OnEn = buildMeasureCardHtml(snap, { expanded: true, lang: 'en' });
  assert.ok(html3OnEn.includes(snap.polygon.areaText));

  // 4th point updates polygon area live
  snap = addMeasurePoint(P4);
  assert.equal(snap.areaMode, true);
  assert.ok(snap.polygon && snap.polygon.areaM2 > area3 * 1.5);

  // Toggle off and back on, then undo down to 2 points -> auto-disables areaMode
  snap = toggleMeasureAreaMode();
  assert.equal(snap.areaMode, false);
  snap = toggleMeasureAreaMode();
  assert.equal(snap.areaMode, true);

  undoMeasurePoint(); // 3 pts
  assert.equal(getMeasureSnapshot().areaMode, true);
  snap = undoMeasurePoint(); // 2 pts
  assert.equal(snap.points.length, 2);
  assert.equal(snap.areaMode, false);
  assert.equal(snap.polygon, null);

  closeMeasureTool();
});

test('hike-v189: Measure Ocisti clears points while keeping tool active and bottom bar in exit-red state', () => {
  openMeasureStandby();
  addMeasurePoint(P1);
  addMeasurePoint(P2);
  addMeasurePoint(P3);
  toggleMeasureAreaMode();
  assert.equal(getMeasureSnapshot().areaMode, true);

  const cleared = clearMeasurePoints();
  assert.equal(cleared.active, true);
  assert.equal(cleared.points.length, 0);
  assert.equal(cleared.areaMode, false);
  assert.equal(cleared.polygon, null);

  // Touch hides empty results card so #tZoomStack drops immediately; Glove keeps standby card
  assert.equal(shouldHideMeasureCardAtZero(cleared, { touch: true, glove: false }), true);
  assert.equal(shouldHideMeasureCardAtZero(cleared, { touch: true, glove: true }), false);
  assert.equal(shouldHideMeasureCardAtZero(cleared, { touch: false, glove: false }), false);

  // Bottom bar remains in active Measure tool mode (+ | red ↩ with canUndo: false)
  const toolBar = resolveActiveToolBar({ mode: 'measure', msActive: cleared.active, msPts: cleared.points.length });
  assert.deepEqual(toolBar, {
    active: true,
    kind: 'measure',
    primaryAct: 'primary',
    primaryKey: 'shell.ctxAddPt',
    primaryIcon: 'plus',
    canUndo: false,
    exitKey: 'shell.ctxExit'
  });
  const ctx = resolveBottomBarContext({ touchMode: true, toolBar });
  assert.equal(ctx.mode, 'tool');
  assert.equal(ctx.canUndo, false);
  assert.equal(ctx.backdrop, false);
  const ctxHtml = buildCtxHtml(ctx);
  assert.match(ctxHtml, /data-ctx-act="primary"/);
  assert.match(ctxHtml, /is-smart-undo is-exit-next/);
  assert.match(ctxHtml, /data-can-undo="0"/);

  // Can immediately place new 1st point after clear
  const afterAdd = addMeasurePoint(P1);
  assert.equal(afterAdd.active, true);
  assert.equal(afterAdd.points.length, 1);
  assert.equal(shouldHideMeasureCardAtZero(afterAdd, { touch: true, glove: false }), false);

  closeMeasureTool();
});

test('hike-v189: Measure & Bearing cards render .vp-grab in both collapsed and expanded ready states', () => {
  openMeasureStandby();
  addMeasurePoint(P1);
  const msSnap = addMeasurePoint(P2);
  const msCollapsed = buildMeasureCardHtml(msSnap, { expanded: false, lang: 'bs' });
  const msExpanded = buildMeasureCardHtml(msSnap, { expanded: true, lang: 'bs' });
  assert.match(msCollapsed, /class="vp-grab" data-vp-msr="toggle"/);
  assert.match(msExpanded, /class="vp-grab" data-vp-msr="toggle"/);
  closeMeasureTool();

  const metrics = globalThis.HikeMath.computeBearingMetrics(P1, P3, { elevA: 550, elevB: 820, date: new Date('2026-06-01T12:00:00Z') });
  const brgCollapsed = buildBearingCardHtml({ ptA: P1, ptB: P3, metrics, originMode: 'manual', hasGps: false, hasDem: true, expanded: false, lang: 'bs' });
  const brgExpanded = buildBearingCardHtml({ ptA: P1, ptB: P3, metrics, originMode: 'manual', hasGps: false, hasDem: true, expanded: true, lang: 'bs' });
  assert.match(brgCollapsed, /class="vp-grab" data-vp-brg="toggle"/);
  assert.match(brgExpanded, /class="vp-grab" data-vp-brg="toggle"/);
});

test('hike-v189: Bearing screen label angle normalization stays strictly within (-90, +90] for all directions', () => {
  assert.equal(normalizeScreenLabelAngleDeg(100, 0), 0);      // East
  assert.equal(normalizeScreenLabelAngleDeg(-100, 0), 0);     // West (flipped upright)
  assert.equal(normalizeScreenLabelAngleDeg(0, -100), 90);    // North
  assert.equal(normalizeScreenLabelAngleDeg(0, 100), 90);     // South
  assert.ok(Math.abs(normalizeScreenLabelAngleDeg(100, -100) - (-45)) < 1e-6);  // NE
  assert.ok(Math.abs(normalizeScreenLabelAngleDeg(-100, -100) - 45) < 1e-6);    // NW
  assert.ok(Math.abs(normalizeScreenLabelAngleDeg(-100, 100) - (-45)) < 1e-6);  // SW
  assert.ok(Math.abs(normalizeScreenLabelAngleDeg(100, 100) - 45) < 1e-6);      // SE

  for (let deg = 0; deg < 360; deg++) {
    const rad = deg * (Math.PI / 180);
    const norm = normalizeScreenLabelAngleDeg(Math.cos(rad) * 100, Math.sin(rad) * 100);
    assert.ok(norm > -90 && norm <= 90, `Angle ${norm} out of (-90, 90] for input ${deg} deg`);
  }
});

test('hike-v189: Bearing arrow & top-end label placement stays near B, swaps cleanly, and clamps short lines', () => {
  const pA = { x: 100, y: 300 };
  const pB = { x: 300, y: 100 }; // NE, len ~= 282.84px
  const pl = computeBearingArrowAndLabelPlacement(pA, pB, { labelHalfWidthPx: 44 });
  assert.equal(pl.visible, true);
  assert.ok(Math.abs(pl.arrowAngleDeg - (-45)) < 1e-6);
  assert.ok(Math.abs(pl.labelAngleDeg - (-45)) < 1e-6);
  const dToB = Math.hypot(pl.labelScreenPt.x - pB.x, pl.labelScreenPt.y - pB.y);
  const dToA = Math.hypot(pl.labelScreenPt.x - pA.x, pl.labelScreenPt.y - pA.y);
  assert.ok(dToB < dToA, 'Label must sit near top end B, not midpoint or A');
  assert.ok(pl.backFromBPx >= 56, 'Label must back off from red arrow tip');
  assert.ok(pl.perpOffsetPx >= 14, 'Label must have perpendicular separation from line');

  // Swapped direction (B -> A): arrow flips 180 deg, label stays readable in (-90, 90] and moves near new B
  const sw = computeBearingArrowAndLabelPlacement(pB, pA, { labelHalfWidthPx: 44 });
  assert.equal(sw.visible, true);
  assert.ok(Math.abs(sw.arrowAngleDeg - 135) < 1e-6);
  assert.ok(sw.labelAngleDeg > -90 && sw.labelAngleDeg <= 90);
  const swToNewB = Math.hypot(sw.labelScreenPt.x - pA.x, sw.labelScreenPt.y - pA.y);
  const swToNewA = Math.hypot(sw.labelScreenPt.x - pB.x, sw.labelScreenPt.y - pB.y);
  assert.ok(swToNewB < swToNewA, 'After swap, label must move near new B');

  // Short line clamping (70px): stays visible with boosted perpendicular clearance
  const shortPl = computeBearingArrowAndLabelPlacement({ x: 100, y: 100 }, { x: 170, y: 100 }, { labelHalfWidthPx: 44 });
  assert.equal(shortPl.visible, true);
  assert.ok(shortPl.backFromBPx <= 35);
  assert.ok(shortPl.perpOffsetPx >= 20);

  // Tiny line (< 44px): hidden to avoid clutter
  const tinyPl = computeBearingArrowAndLabelPlacement({ x: 100, y: 100 }, { x: 120, y: 100 });
  assert.equal(tinyPl.visible, false);
});

test('hike-v189: Bearing map overlay unbinds all move/zoom/rotate/pitch listeners on clear (0 leaks)', () => {
  const prevMap = coreState.map;
  const prevTools = coreState.tools;
  const prevL = globalThis.L;
  const handlers = new Map();
  const layers = new Set();

  const mockMap = {
    getBearing: () => 15,
    latLngToContainerPoint: (ll) => ({ x: ll.lng * 1000, y: -ll.lat * 1000 }),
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
  const mockTools = {
    addLayer(lyr) { layers.add(lyr); },
    hasLayer(lyr) { return layers.has(lyr); },
    removeLayer(lyr) { layers.delete(lyr); }
  };
  globalThis.L = {
    latLng: (lat, lng) => ({ lat, lng }),
    divIcon: (opts) => opts,
    polyline: (pts, opts) => ({ _pts: pts, _opts: opts, addTo(t) { t.addLayer(this); return this; } }),
    marker: (ll, opts) => ({ _ll: ll, _opts: opts, getElement: () => null, addTo(t) { t.addLayer(this); return this; } })
  };
  coreState.map = mockMap;
  coreState.tools = mockTools;

  try {
    drawBearingMapOverlay(P1, P3, { trueAzDeg: 45, midLabel: '045° · 0.65 km', originMode: 'manual' });
    for (const ev of ['move', 'zoom', 'rotate', 'pitch', 'rotateend', 'zoomend']) {
      assert.equal(handlers.get(ev)?.size || 0, 1, `Expected 1 listener on ${ev}`);
    }
    const createdUnit = [...layers].filter((l) => l._opts && l._opts.icon && l._opts.icon.className === 'vp-brg-unit-host');
    const createdOldSeparate = [...layers].some((l) => l._opts && l._opts.icon && (l._opts.icon.className === 'vp-brg-arrow-host' || l._opts.icon.className === 'vp-brg-mid-host'));
    const createdLegacyB = [...layers].some((l) => l._opts && l._opts.icon && String(l._opts.icon.html || '').includes('vp-pin-b'));
    assert.equal(createdUnit.length, 1, 'Must render single unified arrow-pill marker at B');
    assert.equal(createdOldSeparate, false, 'Must not render separate arrow or side-pill markers');
    assert.equal(createdLegacyB, false, 'Must not render legacy orange B circle');

    clearBearingMapOverlay();
    for (const [ev, set] of handlers.entries()) {
      assert.equal(set.size, 0, `Expected 0 leaked listeners on ${ev} after clearBearingMapOverlay()`);
    }
    assert.equal(layers.size, 0, 'Expected all bearing overlay layers removed');
  } finally {
    coreState.map = prevMap;
    coreState.tools = prevTools;
    globalThis.L = prevL;
  }
});
