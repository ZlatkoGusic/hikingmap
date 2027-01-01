import test from 'node:test';
import assert from 'node:assert/strict';
import './hike-math.js';
import { resolveBottomBarContext } from './js/ui/bottom-bar-context.js';
import { buildCtxHtml } from './js/ui/bottom-bar-render.js';
import { TOOL_DOCK_SET } from './js/ui/tool-card-layout.js';
import {
  resolveMarkerDefaultExpanded,
  resolveMarkerBackTransition
} from './js/ui/marker-card-sheet.js';
import {
  buildEditorHtml,
  buildInspectHtml
} from './js/ui/marker-card-views.js';

const SAMPLE_DRAFT = {
  id: 'mk_test_1',
  name: 'Vrelo Bosne',
  category: 'water',
  color: 'blue',
  lat: 43.8186,
  lng: 18.2695,
  ele: 512,
  tags: ['flow'],
  note: ''
};

test('hike-v188: Marker Touch single-view defaults expanded and 1-tap Back closes/cancels', () => {
  assert.equal(resolveMarkerDefaultExpanded('create', true), true);
  assert.equal(resolveMarkerDefaultExpanded('edit', true), true);
  assert.equal(resolveMarkerDefaultExpanded('inspect', true), true);
  assert.equal(resolveMarkerDefaultExpanded('relocate', true), false);
  // Glove / non-Touch behavior preserved (create/edit expanded, inspect collapsed)
  assert.equal(resolveMarkerDefaultExpanded('create', false), true);
  assert.equal(resolveMarkerDefaultExpanded('inspect', false), false);

  assert.equal(resolveMarkerBackTransition({ mode: 'create', expanded: true, touchMode: true }), 'cancel-edit');
  assert.equal(resolveMarkerBackTransition({ mode: 'edit', expanded: true, touchMode: true }), 'cancel-edit');
  assert.equal(resolveMarkerBackTransition({ mode: 'inspect', expanded: true, touchMode: true }), 'close');
  assert.equal(resolveMarkerBackTransition({ mode: 'relocate', expanded: false, touchMode: true }), 'cancel-relocate');
  // Non-Touch still collapses expanded sheet first
  assert.equal(resolveMarkerBackTransition({ mode: 'create', expanded: true, touchMode: false }), 'collapse');
});

test('hike-v188: Marker Touch HTML omits drag-handle, chevrons, and Odustani button', () => {
  const createSnap = {
    mode: 'create',
    draft: SAMPLE_DRAFT,
    sourceMode: 'pick',
    hasGps: true,
    noteOpen: false,
    coord: { lat: 43.8186, lng: 18.2695, ele: 512 },
    eleStatus: 'ok'
  };
  const createHtml = buildEditorHtml(createSnap, { touch: true, expanded: true });
  assert.equal(createHtml.includes('vp-grab'), false, 'Touch create must not render .vp-grab');
  assert.equal(createHtml.includes('vp-mk-chev'), false, 'Touch create must not render v/^ chevron');
  assert.equal(createHtml.includes('data-vp-mk="toggle"'), false, 'Touch create must not have toggle header button');
  assert.equal(createHtml.includes('data-vp-mk="cancel"'), false, 'Touch create must not render Odustani button');
  assert.equal(createHtml.includes('data-vp-mk="save"'), true, 'Touch create must render Save button');

  const inspectSnap = {
    mode: 'inspect',
    marker: { ...SAMPLE_DRAFT, createdAt: 1700000000000 },
    metrics: { distM: 420, bearingDeg: 112, cardinal: 'ESE', eleDeltaM: 35 }
  };
  const inspectHtml = buildInspectHtml(inspectSnap, { touch: true, expanded: true, coordFmt: 'dd' });
  assert.equal(inspectHtml.includes('vp-grab'), false, 'Touch inspect must not render .vp-grab');
  assert.equal(inspectHtml.includes('vp-mk-chev'), false, 'Touch inspect must not render v/^ chevron');
  assert.equal(inspectHtml.includes('data-vp-mk="toggle"'), false, 'Touch inspect must not have toggle button');
});

test('hike-v188: Marker sheet routes to panel-l1 (← bar) and Route A->B joins TOOL_DOCK_SET', () => {
  const mkCtx = resolveBottomBarContext({ touchMode: true, ipMarkerSheet: true });
  assert.deepEqual(mkCtx, {
    mode: 'panel-l1',
    panelOpen: true,
    backdrop: true,
    canUndo: false,
    primaryAct: null,
    primaryKey: '',
    primaryIcon: ''
  });
  const html = buildCtxHtml(mkCtx);
  assert.match(html, /data-ctx-act="back"/);
  assert.equal(TOOL_DOCK_SET.has('route-to'), true);
});
