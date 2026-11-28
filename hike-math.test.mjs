import test from 'node:test';
import assert from 'node:assert/strict';
import './hike-math.js';

const { HikeMath } = globalThis;

test('calcRouteEtaMs uses realistic driving speed for car profile', () => {
  // 14 km by car with OSRM duration 900s (15 min)
  const withRouter = HikeMath.calcRouteEtaMs({
    distanceM: 14000,
    ascentM: 350,
    profile: 'car',
    routerDurationSec: 900
  });
  assert.equal(withRouter, 15 * 60 * 1000);
  assert.equal(HikeMath.fmtDurationShort(withRouter), '15 min');

  // 14 km by car fallback without routerDurationSec (~15 min at 55 km/h, NOT ~3.4 hours hiking)
  const fallbackCar = HikeMath.calcRouteEtaMs({
    distanceM: 14000,
    ascentM: 350,
    profile: 'car'
  });
  assert.ok(fallbackCar > 12 * 60 * 1000 && fallbackCar < 20 * 60 * 1000);

  // Same 14 km with +350 m ascent on hiking trail (~3h 23m)
  const trail = HikeMath.calcRouteEtaMs({
    distanceM: 14000,
    ascentM: 350,
    profile: 'trail'
  });
  assert.ok(trail > 3 * 3600000 && trail < 4 * 3600000);
});

test('calcRecElapsedMs freezes elapsed time during pause and resumes cleanly', () => {
  const t0 = 1000000;
  // Active for 10 min
  assert.equal(HikeMath.calcRecElapsedMs({ t0, paused: false, pausedMs: 0, pauseAt: null }, t0 + 600000), 600000);

  // Paused at +10 min, inspected at +70 min (1 hour break at mountain hut) -> still 10 min
  const pausedRec = { t0, paused: true, pausedMs: 0, pauseAt: t0 + 600000 };
  assert.equal(HikeMath.calcRecElapsedMs(pausedRec, t0 + 4200000), 600000);

  // Resumed after 60 min break (pausedMs = 3600000), inspected 5 min later -> 15 min total
  const resumedRec = { t0, paused: false, pausedMs: 3600000, pauseAt: null };
  assert.equal(HikeMath.calcRecElapsedMs(resumedRec, t0 + 4500000), 900000);
});

test('formatSosText safely handles missing GPS fix without crashing', () => {
  assert.equal(HikeMath.formatSosText(null), null);
  assert.equal(HikeMath.formatSosText(undefined), null);
  assert.equal(HikeMath.formatSosText({ lat: NaN, lng: 18 }), null);

  const valid = HikeMath.formatSosText(
    { lat: 43.8563, lng: 18.4131, alt: 540, acc: 8, t: 1700000000000 },
    () => '34T 292114 4859123'
  );
  assert.match(valid, /43\.85630, 18\.41310/);
  assert.match(valid, /UTM 34T 292114 4859123/);
  assert.match(valid, /Visina: 540 m/);
});

test('calcScaleBar produces crisp metric labels and bounded widths across zoom levels', () => {
  const z15 = HikeMath.calcScaleBar(43.85, 15, 90);
  assert.ok(z15.widthPx >= 24 && z15.widthPx <= 90);
  assert.match(z15.label, /^(100|200|500) m$/);

  const z8 = HikeMath.calcScaleBar(43.85, 8, 90);
  assert.ok(z8.widthPx >= 24 && z8.widthPx <= 90);
  assert.match(z8.label, /km$/);
  assert.ok(z8.ratio > z15.ratio);
});

test('estimateTileCount computes bounded tile counts accurately', () => {
  const n = HikeMath.estimateTileCount(
    { south: 43.8, west: 18.3, north: 43.9, east: 18.5 },
    10,
    12,
    [17]
  );
  assert.ok(n > 0 && n < 200);
});

test('getActiveToolLabel returns consistent Bosnian labels for active tools', () => {
  assert.equal(HikeMath.getActiveToolLabel({}), null);
  assert.equal(HikeMath.getActiveToolLabel({ mode: 'bearing' }), 'Azimut');
  assert.equal(HikeMath.getActiveToolLabel({ mode: 'route' }), 'Planiraj rutu');
  assert.equal(HikeMath.getActiveToolLabel({ markMode: true, pickCb: true }), 'Dodaj marker');
  assert.equal(HikeMath.getActiveToolLabel({ pickCb: true }), 'Odabir tačke');
  assert.equal(HikeMath.getActiveToolLabel({ calOn: true }), 'Kalibracija');
});

test('resolveMenuButtonAction returns to main menu from submenus like OK cross menu', () => {
  assert.equal(HikeMath.resolveMenuButtonAction(false, 0), 'open_main');
  assert.equal(HikeMath.resolveMenuButtonAction(true, 1), 'return_main');
  assert.equal(HikeMath.resolveMenuButtonAction(true, 2), 'return_main');
  assert.equal(HikeMath.resolveMenuButtonAction(true, 0), 'close');
});

test('resolveMenuBackAction closes OK quick menu directly instead of entering main menu', () => {
  assert.equal(HikeMath.resolveMenuBackAction([]), 'close');
  assert.equal(HikeMath.resolveMenuBackAction([{ id: 'cross', title: 'TAČKA POD KRSTIĆEM' }]), 'close');
  assert.equal(HikeMath.resolveMenuBackAction([{ id: 'measure', title: 'Mjerenje' }]), 'pop');
  assert.equal(
    HikeMath.resolveMenuBackAction([{ id: 'cross' }, { id: 'marks' }]),
    'pop'
  );
});

test('resolveMenuSlideRelease supports one-handed slide-to-select, swipe-close, and safe scrolling', () => {
  // Slide vertically over non-scrolling OK menu and release on item 3
  assert.deepEqual(
    HikeMath.resolveMenuSlideRelease({ dx: 6, dy: -110, hoveredIdx: 3, scrollable: false, moved: true }),
    { action: 'select', idx: 3 }
  );
  // Slide off the left edge of the menu -> cancel safely
  assert.deepEqual(
    HikeMath.resolveMenuSlideRelease({ dx: -120, dy: -20, hoveredIdx: -1, scrollable: false, moved: true }),
    { action: 'none' }
  );
  // Swipe right to dismiss menu
  assert.deepEqual(
    HikeMath.resolveMenuSlideRelease({ dx: 88, dy: 12, hoveredIdx: 2, scrollable: false, moved: true }),
    { action: 'close' }
  );
  // Vertical scroll on tall scrollable menu should NOT accidentally select an item
  assert.deepEqual(
    HikeMath.resolveMenuSlideRelease({ dx: 2, dy: -90, hoveredIdx: 4, scrollable: true, moved: true }),
    { action: 'none' }
  );
  // Direct tap on tall scrollable menu selects item
  assert.deepEqual(
    HikeMath.resolveMenuSlideRelease({ dx: 1, dy: 2, hoveredIdx: 4, scrollable: true, moved: false }),
    { action: 'select', idx: 4 }
  );
});

test('buildDirectSegment computes offline straight-line distance and ETA fallback', () => {
  const seg = HikeMath.buildDirectSegment(
    { lat: 43.8563, lng: 18.4131 },
    { lat: 43.8663, lng: 18.4131 },
    'trail'
  );
  assert.equal(seg.direct, true);
  assert.equal(seg.pts.length, 2);
  // ~1.11 km north
  assert.ok(seg.d > 1050 && seg.d < 1160);
  assert.ok(seg.ms > 10 * 60000 && seg.ms < 20 * 60000);

  const carSeg = HikeMath.buildDirectSegment(
    { lat: 43.8563, lng: 18.4131 },
    { lat: 43.9563, lng: 18.4131 },
    'car'
  );
  assert.equal(carSeg.direct, true);
  assert.ok(carSeg.durSec > 600 && carSeg.durSec < 900);
});

test('shouldHoldWakeLock keeps screen awake during active app use and A->B tracking', () => {
  assert.equal(HikeMath.shouldHoldWakeLock({ isVisible: false, keepAwake: true }), false);
  assert.equal(HikeMath.shouldHoldWakeLock({ isVisible: true, keepAwake: true }), true);
  assert.equal(HikeMath.shouldHoldWakeLock({ isVisible: true, keepAwake: false, isRouting: true }), true);
  assert.equal(HikeMath.shouldHoldWakeLock({ isVisible: true, keepAwake: false, isNavigating: true }), true);
  assert.equal(HikeMath.shouldHoldWakeLock({ isVisible: true, keepAwake: false, isRecording: true }), true);
  assert.equal(HikeMath.shouldHoldWakeLock({ isVisible: true, keepAwake: false }), false);
});

test('computeElevationProfile filters invalid nulls and prevents squashed vertical scaling', () => {
  // Missing null/NaN samples must NOT drag baseline down to 0 m
  const climb = HikeMath.computeElevationProfile([null, 1120, 1240, undefined, 1629, NaN, 1380]);
  assert.ok(climb);
  assert.equal(climb.values.length, 4);
  assert.equal(climb.min, 1120);
  assert.equal(climb.max, 1629);
  assert.equal(climb.maxIdx, 2);
  assert.ok(climb.yMin > 1000 && climb.yMin < 1120);
  assert.ok(climb.yMax > 1629 && climb.yMax < 1720);
  // Real climb should occupy ~85% of chart height (not squashed into top sliver)
  const ys = climb.points.map(p => p.yNorm);
  const verticalUsage = Math.max(...ys) - Math.min(...ys);
  assert.ok(verticalUsage > 0.78 && verticalUsage < 0.94);

  // Flat terrain uses minSpan so 2m GPS jitter is not wildly exaggerated
  const flat = HikeMath.computeElevationProfile([510, 511, 512, 511]);
  assert.ok(flat);
  assert.ok(flat.yMax - flat.yMin >= 20);

  // Fewer than 2 valid samples returns null safely
  assert.equal(HikeMath.computeElevationProfile([null, 500, undefined]), null);
});

test('stepGloveSearchNav prioritizes keypad first, then quick categories below, then results', () => {
  const opts = { catCount: 6, catCols: 3, kbdRows: 6, kbdCols: 8, srCount: 4 };
  let st = { zone: 'kbd', prevZone: 'kbd', catIdx: 0, kr: 5, kc: 0, srIdx: 0 };

  // Down from bottom row of keypad enters row 0 of quick categories (Vrhovi)
  st = HikeMath.stepGloveSearchNav(st, 'down', opts);
  assert.equal(st.zone, 'cats');
  assert.equal(st.catIdx, 0);

  // Move right across row 0 of quick categories: Vrhovi -> Pl. dom -> Jezera
  st = HikeMath.stepGloveSearchNav(st, 'right', opts);
  assert.equal(st.catIdx, 1);
  st = HikeMath.stepGloveSearchNav(st, 'right', opts);
  assert.equal(st.catIdx, 2);

  // Up from row 0 of quick categories returns to bottom row of keypad
  const backToKbd = HikeMath.stepGloveSearchNav(st, 'up', opts);
  assert.equal(backToKbd.zone, 'kbd');
  assert.equal(backToKbd.kr, 5);

  // Down from row 0 -> row 1 of quick categories -> down enters results list
  st = HikeMath.stepGloveSearchNav(st, 'down', opts);
  assert.equal(st.zone, 'cats');
  assert.equal(st.catIdx, 5);
  st = HikeMath.stepGloveSearchNav(st, 'down', opts);
  assert.equal(st.zone, 'sr');
  assert.equal(st.prevZone, 'cats');
  assert.equal(st.srIdx, 0);

  // Down moves through results; BACK returns to previous zone (cats), second BACK closes
  st = HikeMath.stepGloveSearchNav(st, 'down', opts);
  assert.equal(st.srIdx, 1);
  st = HikeMath.stepGloveSearchNav(st, 'back', opts);
  assert.equal(st.action, 'move');
  assert.equal(st.zone, 'cats');
  const closeStep = HikeMath.stepGloveSearchNav(st, 'back', opts);
  assert.equal(closeStep.action, 'close');
});

test('resolveRouteOrigin prefers GPS, falls back to distant map center, and rejects zero-distance start', () => {
  const target = { lat: 43.8208, lng: 18.4646 };
  const gps = { lat: 43.8563, lng: 18.4131 };

  // GPS available -> uses GPS
  const fromGps = HikeMath.resolveRouteOrigin(gps, target, target, 30);
  assert.equal(fromGps.source, 'gps');
  assert.deepEqual(fromGps.origin, gps);

  // No GPS, map center is far from marker -> uses map center
  const fromMap = HikeMath.resolveRouteOrigin(null, gps, target, 30);
  assert.equal(fromMap.source, 'map');
  assert.deepEqual(fromMap.origin, gps);

  // No GPS, map center is right on top of the marker -> returns none
  const tooClose = HikeMath.resolveRouteOrigin(null, { lat: 43.82081, lng: 18.46461 }, target, 30);
  assert.equal(tooClose.source, 'none');
  assert.equal(tooClose.origin, null);
});

test('shouldOfferRouteAlternatives enables 3 trails only for 2-point legs (A->B)', () => {
  assert.equal(HikeMath.shouldOfferRouteAlternatives(0), false);
  assert.equal(HikeMath.shouldOfferRouteAlternatives(1), false);
  assert.equal(HikeMath.shouldOfferRouteAlternatives(2), true);
  assert.equal(HikeMath.shouldOfferRouteAlternatives(3), false);
  assert.equal(HikeMath.shouldOfferRouteAlternatives(5), false);
});

test('findBestRouteSnap magnetically snaps onto polyline segments and prioritizes grey alternatives', () => {
  const selCand = {
    kind: 'selected',
    altIdx: 0,
    points: [
      { x: 0, y: 100, lat: 43.8, lng: 18.4 },
      { x: 200, y: 100, lat: 43.8, lng: 18.5 }
    ]
  };
  const altCand = {
    kind: 'alt',
    altIdx: 1,
    points: [
      { x: 0, y: 112, lat: 43.81, lng: 18.4 },
      { x: 200, y: 112, lat: 43.81, lng: 18.5 }
    ]
  };

  // Crosshair right between selected (y=100) and alternative (y=112), within 24px -> prefers alt
  const hitAlt = HikeMath.findBestRouteSnap({ x: 100, y: 105 }, [selCand, altCand], 24);
  assert.ok(hitAlt);
  assert.equal(hitAlt.kind, 'alt');
  assert.equal(hitAlt.altIdx, 1);
  assert.ok(Math.abs(hitAlt.point.lat - 43.81) < 1e-6);
  assert.ok(Math.abs(hitAlt.point.lng - 18.45) < 1e-6);

  // Far from alternative, near selected trail -> snaps to selected
  const hitSel = HikeMath.findBestRouteSnap({ x: 100, y: 85 }, [selCand, altCand], 20);
  assert.ok(hitSel);
  assert.equal(hitSel.kind, 'selected');
  assert.ok(Math.abs(hitSel.point.lng - 18.45) < 1e-6);

  // Too far from both -> null
  assert.equal(HikeMath.findBestRouteSnap({ x: 100, y: 200 }, [selCand, altCand], 24), null);
});

test('buildRouteGpxXml builds valid escaped GPX 1.1 XML with optional elevation', () => {
  const xml = HikeMath.buildRouteGpxXml(
    'Trebević & Vidikovac <1>',
    [
      { lat: 43.845, lng: 18.43, alt: 764.4 },
      { lat: 43.8208, lng: 18.4646, alt: null }
    ],
    'Planinarska staza'
  );
  assert.match(xml, /<gpx version="1\.1"/);
  assert.match(xml, /<name>Trebević &amp; Vidikovac &lt;1&gt;<\/name>/);
  assert.match(xml, /<desc>Planinarska staza<\/desc>/);
  assert.match(xml, /<trkpt lat="43\.845000" lon="18\.430000"><ele>764<\/ele><\/trkpt>/);
  assert.match(xml, /<trkpt lat="43\.820800" lon="18\.464600"><\/trkpt>/);
});

test('calcRouteSlopePct computes smoothed ahead trail gradient and severity levels', () => {
  const pts = [
    { alt: 1000 },
    { alt: 1018 }, // +18m over 100m -> +18% steep-up
    { alt: 1026 }, // +8m over 100m -> +8% up
    { alt: 1027 }, // +1m over 100m -> +1% flat
    { alt: 1015 }  // -12m over 100m -> -12% steep-down
  ];
  const cumD = [0, 100, 200, 300, 400];

  const steep = HikeMath.calcRouteSlopePct(pts, cumD, 0, 80);
  assert.equal(steep.pct, 18);
  assert.equal(steep.level, 'steep-up');
  assert.equal(steep.label, '+18%');

  const moderate = HikeMath.calcRouteSlopePct(pts, cumD, 100, 80);
  assert.equal(moderate.pct, 8);
  assert.equal(moderate.level, 'up');
  assert.equal(moderate.label, '+8%');

  const flat = HikeMath.calcRouteSlopePct(pts, cumD, 200, 80);
  assert.equal(flat.pct, 1);
  assert.equal(flat.level, 'flat');

  const down = HikeMath.calcRouteSlopePct(pts, cumD, 310, 80);
  assert.equal(down.pct, -12);
  assert.equal(down.level, 'steep-down');
  assert.equal(down.label, '-12%');

  // At very end of route (395m / 400m) looks back smoothly instead of returning null
  const nearEnd = HikeMath.calcRouteSlopePct(pts, cumD, 395, 80);
  assert.equal(nearEnd.pct, -12);

  // Works with Float64Array as produced by prepRouteNav
  const typedSteep = HikeMath.calcRouteSlopePct(pts, new Float64Array(cumD), 0, 80);
  assert.equal(typedSteep.pct, 18);
  assert.equal(typedSteep.level, 'steep-up');

  // Missing elevation returns null safely
  assert.equal(HikeMath.calcRouteSlopePct([{ alt: null }, { alt: null }], [0, 100], 0, 80), null);
});

test('findNearestPointIdx selects closest waypoint within tap radius and ignores distant taps', () => {
  const pts = [
    { x: 50, y: 100 },  // A
    { x: 140, y: 100 }, // B
    { x: 220, y: 180 }  // C
  ];
  assert.equal(HikeMath.findNearestPointIdx({ x: 235, y: 192 }, pts, 28), 2);
  assert.equal(HikeMath.findNearestPointIdx({ x: 52, y: 104 }, pts, 28), 0);
  assert.equal(HikeMath.findNearestPointIdx({ x: 300, y: 300 }, pts, 28), -1);
  assert.equal(HikeMath.findNearestPointIdx({ x: 50, y: 100 }, [], 28), -1);
});




