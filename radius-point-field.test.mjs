import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TOOL_DOCK_SET, computeToolZoomLayout } from './js/ui/tool-card-layout.js';
import { resolveBottomBarContext } from './js/ui/bottom-bar-context.js';
import {
  POINT_INFO_COORD_MODES,
  formatPointInfoCoords,
  buildPointInfoCardHtml
} from './js/ui/point-info-view.js';
import { buildRadiusCardHtml } from './js/ui/radius-card-view.js';

test('Point Info is registered in TOOL_DOCK_SET and computes zoom-safe mobile/desktop layout', () => {
  assert.equal(TOOL_DOCK_SET.has('point-info'), true);
  assert.equal(TOOL_DOCK_SET.has('radius'), true);

  // 360x800 collapsed Point Info (~82px tall): zoom lifted, no collision with layers
  const col = computeToolZoomLayout({
    touchMode: true, glove: false, viewportW: 360,
    cardVisible: true, cardHeight: 82, cardTop: 670, layersBottom: 56, zoomHeight: 126
  });
  assert.deepEqual(col, { dockOn: true, cardH: 82, hideZoom: false });

  // 360x800 expanded Point Info (~390px tall): cardTop = 362 -> zoom bottom 352, zoom top 226 >> layersBottom + 16 (72)
  const exp = computeToolZoomLayout({
    touchMode: true, glove: false, viewportW: 360,
    cardVisible: true, cardHeight: 390, cardTop: 362, layersBottom: 56, zoomHeight: 126
  });
  assert.deepEqual(exp, { dockOn: true, cardH: 390, hideZoom: false });

  // Desktop 1440x900: dockOn true, zoom stays at bottom (cardH: 0)
  const desk = computeToolZoomLayout({
    touchMode: true, glove: false, viewportW: 1440,
    cardVisible: true, cardHeight: 410, cardTop: 442, layersBottom: 56, zoomHeight: 126
  });
  assert.deepEqual(desk, { dockOn: true, cardH: 0, hideZoom: false });

  // Glove mode stays completely untouched
  const glove = computeToolZoomLayout({
    touchMode: true, glove: true, viewportW: 360,
    cardVisible: true, cardHeight: 390, cardTop: 362, layersBottom: 56, zoomHeight: 126
  });
  assert.deepEqual(glove, { dockOn: false, cardH: 0, hideZoom: false });
});

test('Expanded Point Info keeps #vpSheetBackdrop hidden and #tZoomStack visible while Marker sheet retains backdrop', () => {
  const piExp = resolveBottomBarContext({ touchMode: true, ipExpanded: true, ipPointInfo: true });
  assert.equal(piExp.mode, 'panel-l1');
  assert.equal(piExp.panelOpen, false);
  assert.equal(piExp.backdrop, false);

  const mkSheet = resolveBottomBarContext({ touchMode: true, ipMarkerSheet: true });
  assert.equal(mkSheet.mode, 'panel-l1');
  assert.equal(mkSheet.panelOpen, true);
  assert.equal(mkSheet.backdrop, true);
});

test('Point Info card renders .vp-grab in both states, cycles DD/DMS/UTM, and preserves Copy SVG when copied', () => {
  assert.deepEqual(POINT_INFO_COORD_MODES, ['dd', 'dms', 'utm']);
  const pt = { lat: 43.8563, lng: 18.4131 };
  assert.equal(formatPointInfoCoords(pt, 'dd'), '43.85630, 18.41310');

  const prevIco = globalThis.gIco;
  globalThis.gIco = (name) => `<svg data-ico="${name}"></svg>`;
  try {
    const collapsed = buildPointInfoCardHtml({
      pt, data: { elevM: 1234, source: 'dem' }, loading: false, expanded: false,
      coordFmt: 'dd', copiedOn: false, userFix: null, userElevM: null, locationName: 'Trebević', lang: 'bs'
    });
    assert.match(collapsed, /data-vp-tool="point-info"/);
    assert.match(collapsed, /<div class="vp-grab" data-vp-act="toggle"/);
    assert.doesNotMatch(collapsed, /data-vp-coords-row="deep"/);

    const expanded = buildPointInfoCardHtml({
      pt, data: { elevM: 1234, source: 'dem' }, loading: false, expanded: true,
      coordFmt: 'dd', copiedOn: false, userFix: null, userElevM: null, locationName: 'Trebević', lang: 'bs'
    });
    assert.match(expanded, /<div class="vp-grab" data-vp-act="toggle"/);
    assert.match(expanded, /data-vp-fmt="cycle"[^>]*>DD</);
    assert.match(expanded, /data-vp-act="copy"[^>]*><svg data-ico="copy"><\/svg>/);
    for (const act of ['marker', 'route', 'bearing', 'horizon', 'weather']) {
      assert.match(expanded, new RegExp(`data-vp-act="${act}"`));
    }

    const copied = buildPointInfoCardHtml({
      pt, data: { elevM: 1234, source: 'dem' }, loading: false, expanded: true,
      coordFmt: 'dd', copiedOn: true, userFix: null, userElevM: null, locationName: 'Trebević', lang: 'bs'
    });
    assert.match(copied, /class="vp-btn vp-copy-ico is-ok" data-vp-act="copy"[^>]*><svg data-ico="check"><\/svg>/);
  } finally {
    if (prevIco === undefined) delete globalThis.gIco;
    else globalThis.gIco = prevIco;
  }
});

test('Radius card renders .vp-grab in both states and exposes clickable highest-peak bar', () => {
  const prevIco = globalThis.gIco;
  globalThis.gIco = (name) => `<svg data-ico="${name}"></svg>`;
  try {
    const snap = {
      active: true, originMode: 'manual', radiusM: 1000, pickCenter: false, hasGps: false,
      demStatus: 'dem', center: { lat: 43.85, lng: 18.41 }
    };
    const col = buildRadiusCardHtml(snap, { expanded: false, lang: 'bs' });
    assert.match(col, /data-vp-tool="radius"/);
    assert.match(col, /<div class="vp-grab" data-vp-rad="toggle"/);
    assert.doesNotMatch(col, /vp-rad-strip/);

    const exp = buildRadiusCardHtml(snap, { expanded: true, lang: 'bs' });
    assert.match(exp, /<div class="vp-grab" data-vp-rad="toggle"/);
    assert.match(exp, /class="vp-rad-strip"/);
    assert.match(exp, /data-vp-rad="preset:1000"/);
    assert.match(exp, /data-vp-rad="clear"/);
  } finally {
    if (prevIco === undefined) delete globalThis.gIco;
    else globalThis.gIco = prevIco;
  }
});

test('30-vp-radius-point-field.css enforces VPstil tokens, zero rgba/backdrop-filter, and Touch-only scoping', () => {
  const raw = fs.readFileSync(new URL('./css/core/30-vp-radius-point-field.css', import.meta.url), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /rgba\s*\(/i, 'No translucent rgba() surfaces allowed in VPstil Radius/Point Info CSS');
  assert.doesNotMatch(css, /backdrop-filter\s*:\s*(?!none\b)\S/i, 'No backdrop-filter blur allowed');
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, 'All colors must come exclusively from 00-vp-field-tokens.css');
  assert.match(css, /\[data-vp-tool="radius"\], \[data-vp-tool="point-info"\]\)\s+\.vp-grab/);
  assert.match(css, /grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /touch-action:\s*none/);
  assert.doesNotMatch(css, /vpAccountSheet|g-glove\s+#/);
});
