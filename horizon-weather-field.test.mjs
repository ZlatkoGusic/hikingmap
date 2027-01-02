import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBottomBarContext } from './js/ui/bottom-bar-context.js';
import { buildCtxHtml } from './js/ui/bottom-bar-render.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(__dirname, rel), 'utf8');

test('hike-v192: Horizon holds highest Touch bottom-bar priority (panel-l1, icon-only, no backdrop)', () => {
  const hzBar = {
    mode: 'panel-l1',
    panelOpen: true,
    backdrop: false,
    canUndo: false,
    primaryAct: null,
    primaryKey: '',
    primaryIcon: ''
  };
  // Direct open from clean map
  assert.deepEqual(resolveBottomBarContext({ touchMode: true, horizOpen: true }), hzBar);
  // Opened from Radius -> Highest Peak -> Point Info underneath
  assert.deepEqual(resolveBottomBarContext({
    touchMode: true,
    horizOpen: true,
    ipOpen: true,
    ipExpanded: true,
    ipPointInfo: true,
    toolActive: true,
    toolBar: { active: true, kind: 'radius', primaryAct: 'primary', primaryKey: 'shell.ctxSetEdge', primaryIcon: 'plus', canUndo: false }
  }), hzBar);
  // Even if account/menu/sheet flags were transiently set, Horizon stays top-priority panel-l1 without backdrop
  assert.deepEqual(resolveBottomBarContext({
    touchMode: true,
    horizOpen: true,
    accountOpen: true,
    menuOpen: true,
    sheetOpen: true
  }), hzBar);
  // Glove mode untouched
  assert.equal(resolveBottomBarContext({ touchMode: false, horizOpen: true }).mode, 'idle');
  // Icon-only single Back button with zero text labels
  const html = buildCtxHtml(hzBar);
  assert.match(html, /data-ctx-act="back"/);
  assert.match(html, /<svg\b/);
  assert.equal(html.replace(/<[^>]+>/g, '').trim(), '');
  // Closing Horizon cleanly restores idle 5-icon bar when nothing else is open
  const afterClose = resolveBottomBarContext({ touchMode: true, horizOpen: false });
  assert.equal(afterClose.mode, 'idle');
  assert.equal(afterClose.backdrop, false);
  assert.equal(afterClose.panelOpen, false);
});

test('hike-v192: Horizon back dispatch works above open Point Info/Radius and obeys Touch vs Glove contract', () => {
  const dispatchSrc = read('js/ui/key-dispatch.js');
  assert.match(dispatchSrc, /const sheetDisp = \$\('sheet'\)\.style\.display === 'block';/);
  assert.match(dispatchSrc, /gHorizOn && !menuOpen && !sheetDisp && !sbOpen/);

  const gloveNavSrc = read('js/horizon/glove-nav.js');
  assert.match(gloveNavSrc, /if \(hz\.drawerMode\)\s*\{\s*gHorizCloseDrawer\(\);/);
  assert.match(gloveNavSrc, /else if \(hz\.mapOpen && !isTouch\)/);

  const hzStateSrc = read('js/horizon/state.js');
  assert.match(hzStateSrc, /replace\(\/\\s\*\[▲▼\]\\s\*\$\/u,\s*''\)/);

  const mapSyncSrc = read('js/horizon/map-sync.js');
  assert.match(mapSyncSrc, /\$\('gTouchBar'\)/);
  assert.match(mapSyncSrc, /mapH - barH - 12/);
});

test('hike-v192: Weather removes emoji pin, preserves inline 16x16 SVG across updates, and starts meteogram at scrollLeft 0', () => {
  const wxOpenSrc = read('js/ui/weather-open.js');
  assert.doesNotMatch(wxOpenSrc, /📍|🎯/);
  assert.match(wxOpenSrc, /class="vp-wx-loc-ico"[^>]*width="16" height="16"/);
  assert.match(wxOpenSrc, /id="wxLocTxt" class="vp-wx-loc-txt"/);
  assert.match(wxOpenSrc, /const txtEl = \$\('wxLocTxt'\);\s*if \(txtEl\)\s*\{\s*txtEl\.textContent = label;/);
  // Both initial fetch and cached sameSpot start cleanly from left edge (scrollLeft = 0)
  const scrollResets = wxOpenSrc.match(/wrapEl\.scrollLeft = 0;/g) || [];
  assert.equal(scrollResets.length, 2, 'Expected scrollLeft = 0 reset in both wxFetch and cached sameSpot');
  assert.doesNotMatch(wxOpenSrc, /wxSetIdx\(uiState\.gWxNowIdx,\s*true/);

  const dismissSrc = read('js/ui/sheet-dismiss.js');
  assert.match(dismissSrc, /\.sheetTopBar,\s*\.wxTopBar/);
});

test('hike-v192: CSS hygiene, visibility fix, and strict scoping in 32-vp-horizon-weather-field.css', () => {
  const visCss = read('css/views/04-visibility-and-night-views.css');
  assert.doesNotMatch(visCss, /body\.horiz-on\s+#gTouchBar/);
  assert.doesNotMatch(visCss, /body\.horiz-on\s+#tOkBtn/);
  assert.doesNotMatch(visCss, /body\.horiz-on\s+#tMenuBtn/);
  assert.match(visCss, /body\.horiz-on\s+#tLocBtn/);

  const fieldCss = read('css/core/32-vp-horizon-weather-field.css');
  const lines = fieldCss.split('\n').length;
  assert.ok(lines <= 350, `Expected <= 350 lines, got ${lines}`);
  // Zero backdrop-filter blur and zero box-shadow values other than none
  const blurMatches = [...fieldCss.matchAll(/backdrop-filter\s*:\s*([^;]+);/gi)].map(m => m[1].trim());
  for (const val of blurMatches) assert.match(val, /^none(\s*!important)?$/i);
  const shadowMatches = [...fieldCss.matchAll(/box-shadow\s*:\s*([^;]+);/gi)].map(m => m[1].trim());
  for (const val of shadowMatches) assert.match(val, /^none(\s*!important)?$/i);
  // Horizon stops above --vp-f-bar-h and hides duplicate close & grab bar in Touch mode
  assert.match(fieldCss, /height:\s*calc\(100% - var\(--vp-f-bar-h\)\)/);
  assert.match(fieldCss, /#gHoriz\s+#hzCloseBtn\s*\{\s*display:\s*none\s*!important;/);
  assert.match(fieldCss, /#gHoriz\s+\.hzGrabBar\s*\{\s*display:\s*none\s*!important;/);
  assert.match(fieldCss, /#hzMapZoom\s*\{[^}]*bottom:\s*calc\(var\(--vp-f-bar-h\) \+ 12px\)/);
  // Weather hides .sheetTopBar and .vp-grab STRICTLY inside #sheet.wx-sheet
  assert.match(fieldCss, /#sheet\.wx-sheet\s+\.sheetTopBar,\s*html body\.g-touch:not\(\.g-glove\) #gScreen #sheet\.wx-sheet\s+\.vp-grab/);
  assert.match(fieldCss, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  // All 3 themes explicitly covered for Weather & Horizon Sunlight active states
  assert.match(fieldCss, /body\[data-theme="night"\]\.g-touch:not\(\.g-glove\)\s+#gScreen #sheet\.wx-sheet/);
  assert.match(fieldCss, /body\.g-sun\.g-touch:not\(\.g-glove\)\s+#gScreen #sheet\.wx-sheet/);
  assert.match(fieldCss, /body\.g-sun\.g-touch:not\(\.g-glove\)\s+#gHoriz \.hzSwBtn\.on/);
});
