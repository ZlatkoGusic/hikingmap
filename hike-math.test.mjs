import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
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
  assert.match(xml, /<gpx version="1\.1" creator="ViaPeak"/);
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

test('parseBrouterTurns maps official BRouter voicehints and skips straight/continue noise', () => {
  const pts = Array.from({ length: 40 }, (_, i) => ({ lat: 43.8 + i * 0.0005, lng: 18.4 }));
  const voicehints = [
    [4, 1, 0, 120, 2],    // 1 = Continue (straight) -> skipped
    [10, 5, 0, 200, 88],  // 5 = TR (right)
    [18, 7, 0, 150, 112], // 7 = TSHR (sharp-right)
    [25, 2, 0, 180, -85], // 2 = TL (left)
    [30, 8, 0, 90, -25],  // 8 = KL (keep-left)
    [33, 18, 0, 60, 35],  // 18 = ER (exit right -> keep-right)
    [35, 13, 2, 100, 45]  // 13 = RNDB (roundabout exit 2)
  ];
  const turns = HikeMath.parseBrouterTurns(voicehints, pts);
  assert.equal(turns.length, 6);
  assert.deepEqual(turns.map(t => [t.ptIdx, t.type]), [
    [10, 'right'],
    [18, 'sharp-right'],
    [25, 'left'],
    [30, 'keep-left'],
    [33, 'keep-right'],
    [35, 'roundabout']
  ]);
  assert.equal(turns[0].label, 'Skreni desno');
  assert.equal(turns[5].label, 'Kružni tok · 2. izlaz');
});

test('parseOsrmTurns aligns steps monotonically to geometry and keeps street names', () => {
  const pts = [
    { lat: 43.850, lng: 18.400 },
    { lat: 43.851, lng: 18.400 },
    { lat: 43.852, lng: 18.400 }, // step 1: turn right onto Zmaja od Bosne
    { lat: 43.852, lng: 18.402 },
    { lat: 43.852, lng: 18.404 }, // step 2: roundabout exit 3
    { lat: 43.854, lng: 18.404 }
  ];
  const legs = [{
    steps: [
      { name: 'Start', maneuver: { type: 'depart', location: [18.400, 43.850] } },
      { name: 'Isti put', maneuver: { type: 'new name', modifier: 'straight', bearing_before: 0, bearing_after: 5, location: [18.400, 43.851] } },
      { name: 'Zmaja od Bosne', maneuver: { type: 'turn', modifier: 'right', location: [18.400, 43.852] } },
      { name: 'Kružni', maneuver: { type: 'roundabout', exit: 3, location: [18.404, 43.852] } },
      { name: '', maneuver: { type: 'arrive', location: [18.404, 43.854] } }
    ]
  }];
  const turns = HikeMath.parseOsrmTurns(legs, pts);
  assert.equal(turns.length, 2);
  assert.equal(turns[0].ptIdx, 2);
  assert.equal(turns[0].type, 'right');
  assert.equal(turns[0].name, 'Zmaja od Bosne');
  assert.equal(turns[1].ptIdx, 4);
  assert.equal(turns[1].type, 'roundabout');
  assert.equal(turns[1].label, 'Kružni tok · 3. izlaz');
});

test('extractFallbackTurns detects real 90-deg GPX junction while suppressing switchback serpentines', () => {
  // 1) Clean L-shaped trail: 100m North then 100m East -> single right turn at vertex 5
  const lPts = [];
  const lCum = [];
  for (let i = 0; i <= 5; i++) { lPts.push({ lat: 43.800 + i * 0.00018, lng: 18.400 }); lCum.push(i * 20); }
  for (let i = 1; i <= 5; i++) { lPts.push({ lat: 43.800 + 5 * 0.00018, lng: 18.400 + i * 0.00025 }); lCum.push(100 + i * 20); }
  const lTurns = HikeMath.extractFallbackTurns(lPts, new Float64Array(lCum));
  assert.equal(lTurns.length, 1);
  assert.equal(lTurns[0].type, 'right');

  // 2) Switchback serpentine: East 60m -> hairpin left (West 60m) -> hairpin right (East 60m)
  const sPts = [
    { lat: 43.8000, lng: 18.4000 },
    { lat: 43.8000, lng: 18.4004 },
    { lat: 43.8000, lng: 18.4008 }, // hairpin 1 (~64m)
    { lat: 43.8002, lng: 18.4004 },
    { lat: 43.8004, lng: 18.4000 }, // hairpin 2 (~68m later, opposite sign)
    { lat: 43.8006, lng: 18.4004 },
    { lat: 43.8008, lng: 18.4008 }
  ];
  const sCum = [0, 32, 64, 98, 132, 166, 200];
  const sTurns = HikeMath.extractFallbackTurns(sPts, sCum);
  assert.equal(sTurns.length, 0);
});

test('mergeSegmentTurns and getNextTurn handle multi-segment offsets, urgency states, and finish', () => {
  const seg1 = {
    pts: [{}, {}, {}, {}],
    turns: [{ ptIdx: 2, type: 'left', label: 'Skreni lijevo', exitNo: 0, name: '' }]
  };
  const seg2 = {
    pts: [{}, {}, {}, {}],
    turns: [{ ptIdx: 1, type: 'right', label: 'Skreni desno', exitNo: 0, name: 'Staza 2' }]
  };
  const merged = HikeMath.mergeSegmentTurns([seg1, seg2]);
  assert.deepEqual(merged.map(t => t.ptIdx), [2, 5]);

  const cumD = new Float64Array([0, 60, 120, 180, 240, 300, 360, 420]);
  // Far from turn 0 (at 120m): doneD=10 -> distM=110 -> far
  const tFar = HikeMath.getNextTurn(merged, cumD, 10, 420, 'trail');
  assert.equal(tFar.idx, 0);
  assert.equal(tFar.type, 'left');
  assert.equal(tFar.urgency, 'far');
  assert.equal(HikeMath.fmtTurnDist(tFar.distM), '110 m');

  // Approaching turn 0: doneD=70 -> distM=50 <= 70 -> approach
  const tApp = HikeMath.getNextTurn(merged, cumD, 70, 420, 'trail');
  assert.equal(tApp.urgency, 'approach');
  assert.equal(HikeMath.fmtTurnDist(tApp.distM), '50 m');

  // Imminent turn 0: doneD=105 -> distM=15 <= 22 -> imminent
  const tNow = HikeMath.getNextTurn(merged, cumD, 105, 420, 'trail');
  assert.equal(tNow.urgency, 'imminent');
  assert.equal(HikeMath.fmtTurnDist(tNow.distM), '15 m');

  // Past turn 0 (doneD=135 > 120+8) -> advances to turn 1 (at 300m)
  const tNext = HikeMath.getNextTurn(merged, cumD, 135, 420, 'car');
  assert.equal(tNext.idx, 1);
  assert.equal(tNext.type, 'right');
  assert.equal(tNext.name, 'Staza 2');
  // Car pre-alert is 180m: distM = 165 <= 180 -> approach
  assert.equal(tNext.urgency, 'approach');

  // Past all turns (doneD=320) -> finish
  const tFin = HikeMath.getNextTurn(merged, cumD, 320, 420, 'trail');
  assert.equal(tFin.type, 'finish');
  assert.equal(tFin.idx, -1);
  assert.equal(tFin.distM, 100);
});

test('shouldWarnOnBackground triggers immediately when locking screen during active recording or navigation', () => {
  assert.equal(HikeMath.shouldWarnOnBackground({ isHidden: true, isRecording: true, isRecPaused: false, isNavigating: false }), true);
  assert.equal(HikeMath.shouldWarnOnBackground({ isHidden: true, isRecording: true, isRecPaused: true, isNavigating: false }), false);
  assert.equal(HikeMath.shouldWarnOnBackground({ isHidden: true, isRecording: false, isRecPaused: false, isNavigating: true }), true);
  assert.equal(HikeMath.shouldWarnOnBackground({ isHidden: true, isRecording: false, isRecPaused: false, isNavigating: false }), false);
  assert.equal(HikeMath.shouldWarnOnBackground({ isHidden: false, isRecording: true, isRecPaused: false, isNavigating: true }), false);
});

test('sliceRemainingRoute trims passed points behind user and starts from snapped point', () => {
  const pts = [
    { lat: 43.840, lng: 18.420 },
    { lat: 43.841, lng: 18.420 },
    { lat: 43.842, lng: 18.420 },
    { lat: 43.843, lng: 18.420 }
  ];
  const ahead = HikeMath.sliceRemainingRoute(pts, { idx: 1, pt: { lat: 43.8415, lng: 18.420 } });
  assert.deepEqual(ahead, [
    [43.8415, 18.420],
    [43.842, 18.420],
    [43.843, 18.420]
  ]);
  // Near very end still yields a 2-point valid polyline
  const endSlice = HikeMath.sliceRemainingRoute(pts, { idx: 3, pt: { lat: 43.8429, lng: 18.420 } });
  assert.equal(endSlice.length, 2);
});

test('shouldTriggerReroute enforces hysteresis, car-only auto-reroute, and cooldown', () => {
  const base = {
    isRouteNav: true,
    isOnline: true,
    inFlight: false,
    atEnd: false,
    offTrailDistM: 65,
    offTrailSinceMs: 10000,
    nowMs: 14000,
    lastRerouteMs: 0,
    lastRerouteDistFromPosM: Infinity,
    profile: 'car'
  };
  assert.equal(HikeMath.shouldTriggerReroute(base), true);
  // Too brief (1.5s < 3s hold) -> ignore GPS spike
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, nowMs: 11500 }), false);
  // Within car cooldown (<10s) -> wait
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, lastRerouteMs: 8000 }), false);
  // Standing still after recent reroute (<20m moved within 3x cooldown) -> wait
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, nowMs: 30000, lastRerouteMs: 15000, lastRerouteDistFromPosM: 5 }), false);
  // Trail & Foot profiles never auto-reroute (use direct red dashed line back to planned route instead)
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, profile: 'trail', offTrailDistM: 120, nowMs: 25000 }), false);
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, profile: 'foot', offTrailDistM: 120, nowMs: 25000 }), false);
  // Offline -> never fire
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, isOnline: false }), false);
});

test('pickRerouteTarget and spliceRerouteTail route cars to dest and rejoin trails smoothly', () => {
  const pts = Array.from({ length: 31 }, (_, i) => ({ lat: 43.840 + i * 0.0002, lng: 18.420 }));
  const cumD = Array.from({ length: 31 }, (_, i) => i * 22);
  const rt = { pts, cumD, totalD: 660, turns: [{ ptIdx: 25, type: 'left', label: 'Skreni lijevo', exitNo: 0, name: 'Vrh' }] };
  const snap = { idx: 5, doneD: 110, d: 80 };

  // Car (non-loop) routes straight to destination
  const carTgt = HikeMath.pickRerouteTarget(rt, snap, 'car');
  assert.equal(carTgt.mode, 'to-dest');
  assert.equal(carTgt.rejoinIdx, 30);

  // Trail rejoins ahead on original planned route and preserves tail turns with exact shifted index
  const trailTgt = HikeMath.pickRerouteTarget(rt, snap, 'trail');
  assert.equal(trailTgt.mode, 'rejoin');
  assert.ok(trailTgt.rejoinIdx > 5 && trailTgt.rejoinIdx < 25);

  const conn = {
    pts: [
      { lat: 43.841, lng: 18.421 },
      { lat: 43.842, lng: 18.4205 },
      trailTgt.target
    ],
    turns: [{ ptIdx: 1, type: 'right', label: 'Skreni desno', exitNo: 0, name: 'Spoj' }]
  };
  const spliced = HikeMath.spliceRerouteTail(conn, rt, trailTgt.rejoinIdx, 'rejoin');
  assert.equal(spliced.pts.length, conn.pts.length + (pts.length - (trailTgt.rejoinIdx + 1)));
  assert.equal(spliced.turns.length, 2);
  assert.equal(spliced.turns[0].ptIdx, 1);
  assert.equal(spliced.turns[1].ptIdx, 25 + (conn.pts.length - (trailTgt.rejoinIdx + 1)));
});

test('slopeColorForPct and buildSlopeColoredSegments color uphill/flat/downhill and trim passed trail', () => {
  assert.equal(HikeMath.slopeColorForPct(18), '#ef4444');
  assert.equal(HikeMath.slopeColorForPct(8), '#f59e0b');
  assert.equal(HikeMath.slopeColorForPct(1), '#22c55e');
  assert.equal(HikeMath.slopeColorForPct(-8), '#38bdf8');
  assert.equal(HikeMath.slopeColorForPct(-16), '#a855f7');

  // 4 distinct 100m sections: steep up (+16%), flat (0%), moderate down (-8%), steep down (-16%)
  const pts = [];
  const cumD = [];
  let alt = 800;
  for (let i = 0; i <= 20; i++) {
    if (i > 0) {
      if (i <= 5) alt += 3.2;       // +16%
      else if (i <= 10) alt += 0;   // 0%
      else if (i <= 15) alt -= 1.6; // -8%
      else alt -= 3.2;              // -16%
    }
    pts.push({ lat: 43.84 + i * 0.00018, lng: 18.42, alt });
    cumD.push(i * 20);
  }
  const fullRuns = HikeMath.buildSlopeColoredSegments(pts, cumD, null);
  const colors = fullRuns.map(r => r.color);
  assert.ok(colors.includes('#ef4444'));
  assert.ok(colors.includes('#22c55e'));
  assert.ok(colors.includes('#38bdf8'));
  assert.ok(colors.includes('#a855f7'));
  // Contiguous runs share boundary coordinates with zero gaps
  for (let i = 1; i < fullRuns.length; i++) {
    const prevEnd = fullRuns[i - 1].latlngs[fullRuns[i - 1].latlngs.length - 1];
    const curStart = fullRuns[i].latlngs[0];
    assert.deepEqual(prevEnd, curStart);
  }

  // Trimming past the steep uphill section removes red from ahead runs
  const aheadRuns = HikeMath.buildSlopeColoredSegments(pts, cumD, { idx: 7, doneD: 150, pt: { lat: pts[7].lat + 0.00009, lng: 18.42 } });
  assert.equal(aheadRuns.some(r => r.color === '#ef4444'), false);
  assert.ok(aheadRuns.some(r => r.color === '#38bdf8'));

  // Missing elevation falls back cleanly to single cyan polyline
  const noAltPts = pts.map(p => ({ lat: p.lat, lng: p.lng, alt: null }));
  const fallback = HikeMath.buildSlopeColoredSegments(noAltPts, cumD, null);
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].color, '#00e5ff');
});

test('getTouchOkButtonState maps idle map to pin, add-point tools to plus, and confirm states to check', () => {
  assert.equal(HikeMath.getTouchOkButtonState({}).kind, 'pin');
  assert.equal(HikeMath.getTouchOkButtonState({ mode: 'route' }).kind, 'plus');
  assert.equal(HikeMath.getTouchOkButtonState({ mode: 'measure' }).kind, 'plus');
  assert.equal(HikeMath.getTouchOkButtonState({ mode: 'radius' }).kind, 'plus');
  assert.equal(HikeMath.getTouchOkButtonState({ hasPickCb: true, isMarkMode: true }).kind, 'plus');
  assert.equal(HikeMath.getTouchOkButtonState({ hasPickCb: true, isMarkMode: false }).kind, 'check');
  assert.equal(HikeMath.getTouchOkButtonState({ mode: 'bearing' }).kind, 'check');
  assert.equal(HikeMath.getTouchOkButtonState({ mode: 'elev' }).kind, 'check');
  assert.equal(HikeMath.getTouchOkButtonState({ isCalOn: true }).kind, 'check');
  assert.equal(HikeMath.getTouchOkButtonState({ isMenuOpen: true }).kind, 'check');
  assert.equal(HikeMath.getTouchOkButtonState({ mode: 'route', snapped: true }).kind, 'check');
});

test('getTouchActionButtonState and getTouchToolButtonState coordinate Back/Exit and Ruler/Confirm across all Touch Mode states', () => {
  // Idle map hides Back; Offline Maps and Horizon overlays show bottom red Back (no top-right X buttons)
  assert.equal(HikeMath.getTouchActionButtonState({}).kind, 'hidden');
  assert.equal(HikeMath.getTouchActionButtonState({ isOffOpen: true }).kind, 'back');
  assert.equal(HikeMath.getTouchActionButtonState({ isHorizOpen: true }).kind, 'back');
  assert.deepEqual(HikeMath.getTouchToolButtonState({}), { kind: 'ruler', action: 'menu', label: 'Alati za tačku pod krstićem' });

  // Inside menus, sheets, search, and route dock: Back is red, Tool button stays Ruler (never duplicate check)
  for (const ctx of [
    { isMenuOpen: true, mode: 'elev' },
    { isSheetOpen: true, mode: 'measure' },
    { isSearchOpen: true, mode: 'route' },
    { isDockOpen: true, mode: 'route' }
  ]) {
    assert.equal(HikeMath.getTouchToolButtonState(ctx).kind, 'ruler');
    assert.equal(HikeMath.getTouchToolButtonState(ctx).action, 'menu');
  }

  // Active map aiming tools show BOTH red Back AND green Confirm (check/plus) for crosshair confirmation
  assert.equal(HikeMath.getTouchToolButtonState({ mode: 'elev' }).kind, 'check');
  assert.equal(HikeMath.getTouchToolButtonState({ mode: 'elev' }).action, 'confirm');
  assert.equal(HikeMath.getTouchToolButtonState({ mode: 'bearing' }).kind, 'check');
  assert.equal(HikeMath.getTouchToolButtonState({ mode: 'measure' }).kind, 'plus');
  assert.equal(HikeMath.getTouchToolButtonState({ mode: 'route' }).kind, 'plus');
  assert.equal(HikeMath.getTouchToolButtonState({ mode: 'radius' }).kind, 'plus');
  assert.equal(HikeMath.getTouchToolButtonState({ hasPickCb: true, isMarkMode: true }).kind, 'plus');
  assert.equal(HikeMath.getTouchToolButtonState({ hasPickCb: true, isMarkMode: false }).kind, 'check');
  assert.equal(HikeMath.getTouchToolButtonState({ isCalOn: true }).kind, 'check');
  assert.equal(HikeMath.getTouchToolButtonState({ isCalOn: true, isObjPick: true }).kind, 'check');
  assert.equal(HikeMath.getTouchToolButtonState({ snapped: true }).kind, 'check');

  // Back button shows red exit across menus, submenus, sheets, search, info, tools, calibration, nav, and drawings
  assert.equal(HikeMath.getTouchActionButtonState({ isMenuOpen: true, menuCanPop: false }).kind, 'back');
  assert.match(HikeMath.getTouchActionButtonState({ isMenuOpen: true, menuCanPop: true }).label, /prethodni meni/i);
  assert.equal(HikeMath.getTouchActionButtonState({ isSheetOpen: true }).kind, 'back');
  assert.equal(HikeMath.getTouchActionButtonState({ isSearchOpen: true }).kind, 'back');
  assert.equal(HikeMath.getTouchActionButtonState({ isCalOn: true }).kind, 'back');
  assert.equal(HikeMath.getTouchActionButtonState({ isCalOn: true, isObjPick: true }).kind, 'back');
  assert.equal(HikeMath.getTouchActionButtonState({ hasInfo: true }).kind, 'back');
  assert.equal(HikeMath.getTouchActionButtonState({ hasTool: true }).kind, 'back');
  assert.equal(HikeMath.getTouchActionButtonState({ hasNav: true }).kind, 'back');
  assert.equal(HikeMath.getTouchActionButtonState({ hasDrawings: true }).kind, 'back');
});

test('calcRotatedCrossPoint inverts heading-up CSS rotation accurately around rotOrigY pivot', () => {
  // No rotation (0 deg): always exact center (180, 320) regardless of rotOrigY
  const p0 = HikeMath.calcRotatedCrossPoint(360, 640, 0.68, 0);
  assert.ok(Math.abs(p0.x - 180) < 1e-6);
  assert.ok(Math.abs(p0.y - 320) < 1e-6);

  // Facing East (hdg = 90 deg -> mapAng = -PI/2): screen center above pivot maps East (+x) of pivot
  const pE = HikeMath.calcRotatedCrossPoint(360, 640, 0.68, -Math.PI / 2);
  const offset = (0.68 - 0.5) * 640; // 115.2 px
  assert.ok(Math.abs(pE.x - (180 + offset)) < 1e-6);
  assert.ok(Math.abs(pE.y - (640 * 0.68)) < 1e-6);

  // Facing South (hdg = 180 deg -> mapAng = -PI): screen center above pivot maps South (+y) of pivot
  const pS = HikeMath.calcRotatedCrossPoint(360, 640, 0.68, -Math.PI);
  assert.ok(Math.abs(pS.x - 180) < 1e-6);
  assert.ok(Math.abs(pS.y - (640 * 0.68 + offset)) < 1e-6);
});

test('resolveFrozenMenuPoint locks initial menu coordinate against rotation/GPS drift', () => {
  const frozen = { lat: 43.8563, lng: 18.4131 };
  const drifted = { lat: 43.8612, lng: 18.4205 };
  const out = HikeMath.resolveFrozenMenuPoint(frozen, drifted);
  assert.deepEqual(out, { lat: 43.8563, lng: 18.4131 });
  // Returned object is detached from source reference
  frozen.lat = 0;
  assert.equal(out.lat, 43.8563);
  // Falls back to live point if frozen point is absent
  assert.deepEqual(HikeMath.resolveFrozenMenuPoint(null, drifted), drifted);
});

test('resolveQuickCatToggle toggles active category off on second click and switches cleanly', () => {
  assert.deepEqual(HikeMath.resolveQuickCatToggle('', 'jezero'), { active: true, nextCat: 'jezero', clearInput: false });
  assert.deepEqual(HikeMath.resolveQuickCatToggle('jezero', 'jezero'), { active: false, nextCat: '', clearInput: true });
  assert.deepEqual(HikeMath.resolveQuickCatToggle('jezero', 'parking'), { active: true, nextCat: 'parking', clearInput: false });
  assert.deepEqual(HikeMath.resolveQuickCatToggle('', '__marks__'), { active: true, nextCat: '__marks__', clearInput: true });
  assert.deepEqual(HikeMath.resolveQuickCatToggle('__marks__', '__marks__'), { active: false, nextCat: '', clearInput: true });
});

test('getCategorySearchPlan uses tight local radius for parking and wider rings for mountain POIs', () => {
  const park = HikeMath.getCategorySearchPlan([['amenity', 'parking']]);
  assert.equal(park.isParking, true);
  assert.equal(park.ringsM[0], 4000);
  assert.equal(park.nomTag, '[amenity=parking]');
  assert.ok(park.nomBoxDeg <= 0.08);

  const lake = HikeMath.getCategorySearchPlan([['natural', 'water']]);
  assert.equal(lake.isLake, true);
  assert.equal(lake.nomTag, '[water=lake]');
  assert.deepEqual(lake.ringsM, [8000, 25000, 55000]);
  assert.equal(lake.targetRadiusM, 25000);

  const peak = HikeMath.getCategorySearchPlan([['natural', 'peak']]);
  assert.equal(peak.nomTag, '[natural=peak]');
  assert.deepEqual(peak.ringsM, [8000, 25000, 55000]);
  assert.equal(peak.targetRadiusM, 25000);
  assert.ok(peak.limit >= 300);
  assert.equal(peak.requireName, true);
  assert.equal(peak.allowEleFallback, true);
  assert.ok(peak.nomBoxDeg <= 0.25);

  const hut = HikeMath.getCategorySearchPlan([['tourism', 'alpine_hut|wilderness_hut']]);
  assert.equal(hut.nomTag, '[tourism=alpine_hut]');
  assert.deepEqual(hut.ringsM, [8000, 25000, 60000]);
  assert.equal(hut.targetRadiusM, 25000);
});

test('resolveSearchRefPoint prefers GPS when nearby or locked and map center when panned >5km away', () => {
  const sarajevo = { lat: 43.8563, lng: 18.4131 };
  const nearSjj = { lat: 43.8600, lng: 18.4150 };
  const zenica = { lat: 44.2034, lng: 17.9077 };
  assert.equal(HikeMath.resolveSearchRefPoint(sarajevo, nearSjj, false).source, 'me');
  assert.equal(HikeMath.resolveSearchRefPoint(sarajevo, zenica, false).source, 'map');
  assert.equal(HikeMath.resolveSearchRefPoint(sarajevo, zenica, true).source, 'me');
  assert.equal(HikeMath.resolveSearchRefPoint(null, zenica, false).source, 'map');
});

test('buildSearchDedupKey preserves distinct nearby unnamed parkings (~120m apart) while merging duplicates', () => {
  const k1 = HikeMath.buildSearchDedupKey('parkiraliste', 44.2034, 17.9077, true);
  const k2 = HikeMath.buildSearchDedupKey('parkiraliste', 44.2045, 17.9077, true); // ~122m north
  const k1Dup = HikeMath.buildSearchDedupKey('parkiraliste', 44.20341, 17.90771, true); // ~1m away
  assert.notEqual(k1, k2);
  assert.equal(k1, k1Dup);
});

test('parseCoordinateQuery parses decimal, geo URI, hemisphere decimal, DM, and DMS and rejects invalid coordinates', () => {
  const dec = HikeMath.parseCoordinateQuery('44.2034, 17.9077');
  assert.ok(dec);
  assert.ok(Math.abs(dec.lat - 44.2034) < 1e-6);
  assert.ok(Math.abs(dec.lng - 17.9077) < 1e-6);

  const geo = HikeMath.parseCoordinateQuery('geo:43.8563,18.4131?z=15');
  assert.ok(geo);
  assert.ok(Math.abs(geo.lat - 43.8563) < 1e-6);
  assert.ok(Math.abs(geo.lng - 18.4131) < 1e-6);

  const hemi = HikeMath.parseCoordinateQuery('44.2034°N 17.9077°E');
  assert.ok(hemi);
  assert.ok(Math.abs(hemi.lat - 44.2034) < 1e-6);
  assert.ok(Math.abs(hemi.lng - 17.9077) < 1e-6);

  const southWest = HikeMath.parseCoordinateQuery('33.8688 S, 70.6693 W');
  assert.ok(southWest);
  assert.ok(Math.abs(southWest.lat + 33.8688) < 1e-6);
  assert.ok(Math.abs(southWest.lng + 70.6693) < 1e-6);

  const dm = HikeMath.parseCoordinateQuery("44°12.204'N 17°54.462'E");
  assert.ok(dm);
  assert.ok(Math.abs(dm.lat - 44.2034) < 1e-4);
  assert.ok(Math.abs(dm.lng - 17.9077) < 1e-4);

  const dms = HikeMath.parseCoordinateQuery(`44°12'12.2"N 17°54'27.7"E`);
  assert.ok(dms);
  assert.ok(Math.abs(dms.lat - 44.20339) < 1e-4);
  assert.ok(Math.abs(dms.lng - 17.90769) < 1e-4);

  assert.equal(HikeMath.parseCoordinateQuery('95.0, 18.0'), null);
  assert.equal(HikeMath.parseCoordinateQuery("44°75'10\"N 17°54'10\"E"), null);
  assert.equal(HikeMath.parseCoordinateQuery('Bjelašnica'), null);
});

test('isEditDistanceOne catches 1-char deletion, insertion, substitution, and adjacent swap', () => {
  assert.equal(HikeMath.isEditDistanceOne('bjelasnca', 'bjelasnica'), true);
  assert.equal(HikeMath.isEditDistanceOne('trebevc', 'trebevic'), true);
  assert.equal(HikeMath.isEditDistanceOne('sarjaevo', 'sarajevo'), true);
  assert.equal(HikeMath.isEditDistanceOne('saraejvo', 'sarajevo'), true);
  assert.equal(HikeMath.isEditDistanceOne('sarajevo', 'zenica'), false);
});

test('rankAndDedupeSearchResults ranks exact city/peak above nearby street, collapses duplicate regions, supports 1-edit typos, and sorts pure categories by nearest distance', () => {
  const sarajevoRank = HikeMath.rankAndDedupeSearchResults([
    { name: 'Sarajevska', normName: 'sarajevska', normSub: 'ulica zenica', kind: 'residential', lat: 44.204, lng: 17.908, distM: 300 },
    { name: 'Sarajevo', normName: 'sarajevo', normSub: 'grad bosna i hercegovina', kind: 'city', lat: 43.8563, lng: 18.4131, distM: 55000 }
  ], { toks: ['sarajevo'], pureCat: false });
  assert.equal(sarajevoRank[0].name, 'Sarajevo');

  const trebRank = HikeMath.rankAndDedupeSearchResults([
    { name: 'Trebevićka', normName: 'trebevicka', normSub: 'ulica sarajevo', kind: 'residential', lat: 43.855, lng: 18.414, distM: 300 },
    { name: 'Trebević (Vrh)', normName: 'trebevic vrh', normSub: 'vrh 1629 m', kind: 'peak', isPopular: true, lat: 43.8208, lng: 18.4646, distM: 6000 }
  ], { toks: ['trebevic'], pureCat: false });
  assert.equal(trebRank[0].name, 'Trebević (Vrh)');

  const bjelRank = HikeMath.rankAndDedupeSearchResults([
    { name: 'Bjelašnica', normName: 'bjelasnica', normSub: 'planinski lanac', kind: 'mountain_range', lat: 43.704, lng: 18.257, distM: 60000 },
    { name: 'Bjelašnica', normName: 'bjelasnica', normSub: 'regija', kind: 'region', lat: 43.714, lng: 18.264, distM: 59000 },
    { name: 'Bjelašnica', normName: 'bjelasnica', normSub: 'planina', kind: 'mountain_range', lat: 43.698, lng: 18.251, distM: 61000 },
    { name: 'Moj dom Bjelašnica', normName: 'moj dom bjelasnica', normSub: 'marker', kind: 'marker', isMarker: true, lat: 43.710, lng: 18.250, distM: 60200 }
  ], { toks: ['bjelasnca'], pureCat: false });
  assert.equal(bjelRank.filter(r => r.name === 'Bjelašnica').length, 1);
  assert.equal(bjelRank.length, 2);

  const parkRank = HikeMath.rankAndDedupeSearchResults([
    { name: 'Parking Centar', normName: 'parking centar', normSub: 'parkiraliste', kind: 'parking', lat: 44.210, lng: 17.910, distM: 1200, isGeneric: false },
    { name: 'Parkiralište', normName: 'parkiraliste', normSub: 'parkiraliste', kind: 'parking', lat: 44.2035, lng: 17.9078, distM: 150, isGeneric: true },
    { name: 'Parkiralište', normName: 'parkiraliste', normSub: 'parkiraliste', kind: 'parking', lat: 44.2046, lng: 17.9078, distM: 280, isGeneric: true }
  ], { toks: [], pureCat: true });
  assert.equal(parkRank.length, 3);
  assert.equal(parkRank[0].distM, 150);
  assert.equal(parkRank[1].distM, 280);
  assert.equal(parkRank[2].distM, 1200);

  const comboRank = HikeMath.rankAndDedupeSearchResults([
    { name: 'Parking Kiseljak', normName: 'parking kiseljak', normSub: 'parkiraliste', kind: 'parking', lat: 43.94, lng: 18.08, distM: 25000 },
    { name: 'Parking Školska', normName: 'parking skolska', normSub: 'parkiraliste kod zenica', kind: 'parking', lat: 44.202, lng: 17.908, distM: 55000, anchorDistM: 220 },
    { name: 'Parking Mokušnice', normName: 'parking mokusnice', normSub: 'parkiraliste kod zenica', kind: 'parking', lat: 44.206, lng: 17.912, distM: 55400, anchorDistM: 640 }
  ], { toks: ['zenica'], pureCat: false, hasAnchor: true });
  assert.equal(comboRank[0].name, 'Parking Školska');
  assert.equal(comboRank[1].name, 'Parking Mokušnice');
});

test('shouldRunComboAnchorSearch returns true whenever both category and place tokens exist', () => {
  assert.equal(HikeMath.shouldRunComboAnchorSearch([['amenity', 'parking']], ['zenica']), true);
  assert.equal(HikeMath.shouldRunComboAnchorSearch([['tourism', 'alpine_hut']], ['vlasic']), true);
  assert.equal(HikeMath.shouldRunComboAnchorSearch([['amenity', 'parking']], []), false);
  assert.equal(HikeMath.shouldRunComboAnchorSearch([], ['zenica']), false);
});

test('destinationPoint computes accurate north and east coordinates for radius projection', () => {
  const north1km = HikeMath.destinationPoint(44.2034, 17.9077, 1000, 0);
  assert.ok(Math.abs(north1km.lat - (44.2034 + 1000 / 111320)) < 0.0002);
  assert.ok(Math.abs(north1km.lng - 17.9077) < 1e-6);

  const east1km = HikeMath.destinationPoint(44.2034, 17.9077, 1000, 90);
  assert.ok(Math.abs(east1km.lat - 44.2034) < 0.0001);
  assert.ok(east1km.lng > 17.9077 + 0.011 && east1km.lng < 17.9077 + 0.014);
});

test('buildProtractorSpec adapts tick and label density across zoom levels and aligns N/E/S/W geometry', () => {
  // Too small or invalid -> null
  assert.equal(HikeMath.buildProtractorSpec(8), null);
  assert.equal(HikeMath.buildProtractorSpec(2000), null);

  // Full tier (pxRadius >= 115): 72 ticks (5°), 4 cardinals + 8 degrees + 4 intercardinals = 16 labels
  const full = HikeMath.buildProtractorSpec(140, { edgeBearingDeg: 62 });
  assert.equal(full.tier, 'full');
  assert.equal(full.ticks.length, 72);
  assert.equal(full.labels.length, 16);
  assert.equal(full.showHalfRing, true);
  assert.equal(full.edgeSpoke.text, '62°');

  // Verify exact cardinal geometry: N top (x=cx, y<cy), E right (x>cx, y=cy), S bottom, W left
  const nLbl = full.labels.find(l => l.text === 'N');
  const eLbl = full.labels.find(l => l.text === 'E');
  const sLbl = full.labels.find(l => l.text === 'S');
  const wLbl = full.labels.find(l => l.text === 'W');
  assert.equal(nLbl.kind, 'north');
  assert.equal(nLbl.x, full.cx);
  assert.ok(nLbl.y < full.cy - 140);
  assert.ok(eLbl.x > full.cx + 140 && eLbl.y === full.cy);
  assert.ok(sLbl.x === full.cx && sLbl.y > full.cy + 140);
  assert.ok(wLbl.x < full.cx - 140 && wLbl.y === full.cy);

  // Medium tier (70..114): 36 ticks (10°), cardinals + 30° degrees, no intercardinals
  const med = HikeMath.buildProtractorSpec(90);
  assert.equal(med.tier, 'medium');
  assert.equal(med.ticks.length, 36);
  assert.equal(med.labels.length, 12);

  // Compact tier (34..69): 12 ticks (30°), N/E/S/W only
  const comp = HikeMath.buildProtractorSpec(50);
  assert.equal(comp.tier, 'compact');
  assert.equal(comp.ticks.length, 12);
  assert.equal(comp.labels.length, 4);

  // Minimal tier (14..33): N only
  const min = HikeMath.buildProtractorSpec(24);
  assert.equal(min.tier, 'minimal');
  assert.equal(min.labels.length, 1);
  assert.equal(min.labels[0].text, 'N');
});

test('calcHeadingRayGeometry maps heading degrees cleanly to protractor ray tip and label coordinates', () => {
  assert.equal(HikeMath.calcHeadingRayGeometry(180, 180, 0, 90), null);
  assert.equal(HikeMath.calcHeadingRayGeometry(180, 180, 120, NaN), null);

  const north = HikeMath.calcHeadingRayGeometry(200, 200, 100, 0);
  assert.equal(north.text, '0°');
  assert.equal(north.tipX, 200);
  assert.equal(north.tipY, 102);
  assert.equal(north.labelX, 200);
  assert.equal(north.labelY, 138);

  const east = HikeMath.calcHeadingRayGeometry(200, 200, 100, 90);
  assert.equal(east.text, '90°');
  assert.equal(east.tipX, 298);
  assert.equal(east.tipY, 200);
  assert.equal(east.labelX, 262);
  assert.equal(east.labelY, 200);

  const south = HikeMath.calcHeadingRayGeometry(200, 200, 100, 180);
  assert.equal(south.text, '180°');
  assert.equal(south.tipX, 200);
  assert.equal(south.tipY, 298);

  const wrapNeg = HikeMath.calcHeadingRayGeometry(200, 200, 100, -90);
  assert.equal(wrapNeg.text, '270°');
  assert.equal(wrapNeg.deg, 270);
  assert.equal(wrapNeg.tipX, 102);
  assert.equal(wrapNeg.tipY, 200);

  const wrap360 = HikeMath.calcHeadingRayGeometry(200, 200, 100, 359.7);
  assert.equal(wrap360.text, '0°');
});

test('getNavSoundPattern provides distinct outdoor-audible tones and vibration for all route alerts', () => {
  const pre = HikeMath.getNavSoundPattern('pre');
  const now = HikeMath.getNavSoundPattern('now');
  const off = HikeMath.getNavSoundPattern('off');
  const back = HikeMath.getNavSoundPattern('back');
  const done = HikeMath.getNavSoundPattern('done');

  assert.equal(pre.tones.length, 2);
  assert.ok(pre.tones[1].freq > pre.tones[0].freq); // ascending pre-turn chime
  assert.ok(pre.tones[0].gain >= 0.22);

  assert.equal(now.tones.length, 2);
  assert.ok(now.tones[0].freq > pre.tones[1].freq); // higher urgent pitch for imminent turn

  assert.equal(off.tones.length, 3);
  assert.ok(off.tones[0].freq > off.tones[2].freq); // descending off-route warning
  assert.equal(off.vibrateWhenMuted, true);
  assert.ok(Array.isArray(off.vibrate) && off.vibrate.length === 3);

  assert.equal(back.tones.length, 2);
  assert.ok(back.tones[1].freq > back.tones[0].freq);

  assert.equal(done.tones.length, 3);
  assert.equal(HikeMath.getNavSoundPattern('unknown'), null);
});

test('resolveNavTurns keeps router turns when non-empty and falls back to geometry turns when empty', () => {
  const lPts = [];
  const lCum = [];
  for (let i = 0; i <= 5; i++) { lPts.push({ lat: 43.800 + i * 0.00018, lng: 18.400 }); lCum.push(i * 20); }
  for (let i = 1; i <= 5; i++) { lPts.push({ lat: 43.800 + 5 * 0.00018, lng: 18.400 + i * 0.00025 }); lCum.push(100 + i * 20); }

  // Empty router turns array -> falls back to geometry detector and finds the 90-deg right turn
  const fallback = HikeMath.resolveNavTurns([], lPts, new Float64Array(lCum));
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].type, 'right');

  // Non-empty router turns -> preserved directly
  const provided = [{ ptIdx: 3, type: 'left', label: 'Skreni lijevo', exitNo: 0, name: 'Staza' }];
  assert.equal(HikeMath.resolveNavTurns(provided, lPts, new Float64Array(lCum)), provided);
});

test('aggregateWeatherHour computes ensemble average, circular wind mean, max gusts, max code, and handles missing regional ALADIN', () => {
  const hourly = {
    temperature_2m_icon_seamless: [12, 10],
    temperature_2m_ecmwf_ifs025: [14, 12],
    temperature_2m_chmi_aladin_seamless: [10, null],
    apparent_temperature_icon_seamless: [11, 9],
    apparent_temperature_ecmwf_ifs025: [13, 11],
    apparent_temperature_chmi_aladin_seamless: [9, null],
    precipitation_probability_icon_seamless: [30, 20],
    precipitation_probability_ecmwf_ifs025: [60, 40],
    precipitation_probability_chmi_aladin_seamless: [0, null],
    precipitation_icon_seamless: [0.6, 0.2],
    precipitation_ecmwf_ifs025: [1.2, 0.4],
    precipitation_chmi_aladin_seamless: [0.0, null],
    pressure_msl_icon_seamless: [1012, 1014],
    pressure_msl_ecmwf_ifs025: [1015, 1016],
    pressure_msl_chmi_aladin_seamless: [1018, null],
    wind_speed_10m_icon_seamless: [10, 8],
    wind_speed_10m_ecmwf_ifs025: [20, 12],
    wind_speed_10m_chmi_aladin_seamless: [15, null],
    wind_gusts_10m_icon_seamless: [25, 22],
    wind_gusts_10m_ecmwf_ifs025: [30, 28],
    wind_gusts_10m_chmi_aladin_seamless: [54, null],
    wind_direction_10m_icon_seamless: [350, 90],
    wind_direction_10m_ecmwf_ifs025: [10, 90],
    wind_direction_10m_chmi_aladin_seamless: [0, null],
    cloud_cover_icon_seamless: [40, 20],
    cloud_cover_ecmwf_ifs025: [70, 50],
    cloud_cover_chmi_aladin_seamless: [10, null],
    weather_code_icon_seamless: [2, 1],
    weather_code_ecmwf_ifs025: [61, 3],
    weather_code_chmi_aladin_seamless: [3, null]
  };

  // Prosjek with all 3 models available (idx 0)
  const avg0 = HikeMath.aggregateWeatherHour(hourly, 0, 'prosjek');
  assert.equal(avg0.hasData, true);
  assert.equal(avg0.temp, 12);
  assert.equal(avg0.feels, 11);
  assert.equal(avg0.pop, 30);
  assert.ok(Math.abs(avg0.mm - 0.6) < 1e-9);
  assert.equal(avg0.pressure, 1015);
  assert.equal(avg0.wind, 15);
  assert.equal(avg0.gusts, 54); // safety max across models
  assert.equal(avg0.code, 61); // consensus max code
  assert.ok(avg0.windDir < 1 || avg0.windDir > 359); // circular mean of 350, 10, 0

  // Prosjek when ALADIN is null (idx 1 — e.g. outside Central Europe)
  const avg1 = HikeMath.aggregateWeatherHour(hourly, 1, 'prosjek');
  assert.equal(avg1.hasData, true);
  assert.equal(avg1.temp, 11);
  assert.equal(avg1.gusts, 28);
  assert.equal(avg1.code, 3);

  // Single model selection: ICON
  const icon0 = HikeMath.aggregateWeatherHour(hourly, 0, 'icon_seamless');
  assert.equal(icon0.hasData, true);
  assert.equal(icon0.temp, 12);
  assert.equal(icon0.gusts, 25);
  assert.equal(icon0.code, 2);

  // Single model selection: ALADIN unavailable at idx 1
  const aladinMissing = HikeMath.aggregateWeatherHour(hourly, 1, 'chmi_aladin_seamless');
  assert.equal(aladinMissing.hasData, false);
  assert.equal(aladinMissing.temp, null);
});

test('stepGloveWeatherNav navigates hours in chart zone and switches models in models zone', () => {
  const opts = { hourCount: 120, modelCount: 4, nowIdx: 14 };
  let st = { zone: 'chart', hourIdx: 14, modelFocus: 0 };

  let r = HikeMath.stepGloveWeatherNav(st, 'right', opts);
  assert.equal(r.action, 'hour');
  assert.equal(r.hourIdx, 15);

  r = HikeMath.stepGloveWeatherNav(r, 'right', { ...opts, fast: true });
  assert.equal(r.hourIdx, 18);

  r = HikeMath.stepGloveWeatherNav(r, 'ok', opts);
  assert.equal(r.action, 'reset_now');
  assert.equal(r.hourIdx, 14);

  r = HikeMath.stepGloveWeatherNav(r, 'down', opts);
  assert.equal(r.zone, 'models');

  r = HikeMath.stepGloveWeatherNav(r, 'right', opts);
  assert.equal(r.modelFocus, 1);

  r = HikeMath.stepGloveWeatherNav(r, 'ok', opts);
  assert.equal(r.action, 'select_model');
  assert.equal(r.modelFocus, 1);

  r = HikeMath.stepGloveWeatherNav(r, 'left', opts);
  assert.equal(r.modelFocus, 0);
  r = HikeMath.stepGloveWeatherNav(r, 'left', opts);
  assert.equal(r.modelFocus, 3); // wraps cleanly

  r = HikeMath.stepGloveWeatherNav(r, 'up', opts);
  assert.equal(r.zone, 'chart');
});

test('formatWeatherPlaceName builds clean area names from Nominatim or BigDataCloud without duplicates', () => {
  assert.equal(
    HikeMath.formatWeatherPlaceName({ village: 'Umoljani', municipality: 'Trnovo' }, null),
    'Umoljani, Trnovo'
  );
  assert.equal(
    HikeMath.formatWeatherPlaceName({ peak: 'Bjelašnica', municipality: 'Trnovo' }, null),
    'Bjelašnica, Trnovo'
  );
  assert.equal(
    HikeMath.formatWeatherPlaceName({ city: 'Zenica', municipality: 'Grad Zenica' }, null),
    'Zenica'
  );
  assert.equal(
    HikeMath.formatWeatherPlaceName(null, { locality: 'Babanovac', city: 'Travnik' }),
    'Babanovac, Travnik'
  );
  assert.equal(HikeMath.formatWeatherPlaceName({}, {}), null);
});

test('decodePolyline6 decodes Valhalla 6-digit precision coordinates accurately', () => {
  // Encode two known BiH points (44.202000, 17.908000) -> (44.203000, 17.909500)
  const encVal = (v) => {
    let n = v < 0 ? ~(v << 1) : (v << 1);
    let out = '';
    while (n >= 0x20) {
      out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return out + String.fromCharCode(n + 63);
  };
  const encoded = encVal(44202000) + encVal(17908000) + encVal(1000) + encVal(1500);
  const pts = HikeMath.decodePolyline6(encoded);
  assert.equal(pts.length, 2);
  assert.ok(Math.abs(pts[0].lat - 44.202) < 1e-6);
  assert.ok(Math.abs(pts[0].lng - 17.908) < 1e-6);
  assert.ok(Math.abs(pts[1].lat - 44.203) < 1e-6);
  assert.ok(Math.abs(pts[1].lng - 17.9095) < 1e-6);
  assert.deepEqual(HikeMath.decodePolyline6(''), []);
});

test('buildValhallaRequest prioritizes highways/magistrale for car, heading on reroute, and sidewalks for foot', () => {
  const carReq = HikeMath.buildValhallaRequest(
    { lat: 44.202, lng: 17.908 },
    { lat: 44.2264, lng: 17.6658 },
    'car',
    { wantAlts: true, headingDeg: 275.4 }
  );
  assert.equal(carReq.costing, 'auto');
  assert.equal(carReq.alternates, 2);
  assert.equal(carReq.costing_options.auto.shortest, false);
  assert.ok(carReq.costing_options.auto.use_highways >= 0.9);
  assert.equal(carReq.costing_options.auto.use_tracks, 0);
  assert.equal(carReq.locations[0].heading, 275);
  assert.equal(carReq.locations[0].heading_tolerance, 45);
  assert.equal(carReq.locations[0].radius, 15);
  assert.equal(carReq.locations[1].radius, 45);
  assert.equal(carReq.locations[1].rank_candidates, false);
  assert.deepEqual(carReq.locations[1].search_filter, { max_road_class: 'trunk', exclude_tunnel: true });
  assert.equal(carReq.costing_options.auto.use_distance, 0.01);
  assert.equal(carReq.format, 'osrm');
  assert.ok(carReq.costing_options.auto.service_penalty >= 180);
  assert.ok(carReq.costing_options.auto.alley_factor >= 10);
  assert.ok(carReq.costing_options.auto.alley_penalty >= 200);
  assert.ok(carReq.costing_options.auto.destination_only_penalty >= 200);
  assert.equal(carReq.costing_options.auto.exclude_unpaved, true);
  assert.ok(carReq.costing_options.auto.maneuver_penalty >= 25);
  assert.ok(carReq.costing_options.auto.use_living_streets <= 0.02);
  assert.ok(carReq.costing_options.auto.gate_penalty >= 350);
  assert.ok(carReq.costing_options.auto.private_access_penalty >= 500);
  assert.ok(carReq.costing_options.auto.use_ferry <= 0.2);

  const relaxedReq = HikeMath.buildValhallaRequest(
    { lat: 44.202, lng: 17.908 },
    { lat: 44.2264, lng: 17.6658 },
    'car',
    { wantAlts: false, relaxedFilter: true }
  );
  assert.equal(relaxedReq.locations[1].search_filter, undefined);
  assert.equal(relaxedReq.costing_options.auto.exclude_unpaved, undefined);

  const footReq = HikeMath.buildValhallaRequest(
    { lat: 43.856, lng: 18.413 },
    { lat: 43.848, lng: 18.431 },
    'foot',
    { wantAlts: false }
  );
  assert.equal(footReq.costing, 'pedestrian');
  assert.equal(footReq.alternates, 0);
  assert.equal(footReq.locations[0].heading, undefined);
});

test('parseValhallaTurns maps Valhalla maneuver types with exact shape index and roundabout exit', () => {
  const pts = Array.from({ length: 20 }, (_, i) => ({ lat: 44.2 + i * 0.001, lng: 17.9, alt: null }));
  const legs = [{
    maneuvers: [
      { type: 3, begin_shape_index: 0, street_names: ['Bulevar Kulina Bana'] }, // depart (skip)
      { type: 26, begin_shape_index: 4, roundabout_exit_count: 3, street_names: [] }, // roundabout enter
      { type: 27, begin_shape_index: 6, street_names: ['Školska'] }, // roundabout exit (skip, supplies street name)
      { type: 10, begin_shape_index: 10, street_names: ['M-5'] }, // right
      { type: 15, begin_shape_index: 14, street_names: ['Travnička'] }, // left
      { type: 4, begin_shape_index: 19 } // arrive (skip)
    ]
  }];
  const turns = HikeMath.parseValhallaTurns(legs, pts);
  assert.equal(turns.length, 3);
  assert.equal(turns[0].type, 'roundabout');
  assert.equal(turns[0].exitNo, 3);
  assert.equal(turns[0].ptIdx, 4);
  assert.equal(turns[0].name, 'Školska');
  assert.equal(turns[1].type, 'right');
  assert.equal(turns[1].ptIdx, 10);
  assert.equal(turns[1].name, 'M-5');
  assert.equal(turns[2].type, 'left');
  assert.equal(turns[2].ptIdx, 14);
});

test('extractRouteCorridorLabel and rankRouteAlternatives prefer fast highway/magistrala routes over twisty local detours and backyard alleys', () => {
  assert.equal(
    HikeMath.extractRouteCorridorLabel(['Bulevar', 'R-441', 'M-5', 'E 661', 'M-5']),
    'M-5 · R-441'
  );
  assert.equal(
    HikeMath.extractRouteCorridorLabel(['R-445a', 'M-18', 'A1', 'E 73', 'M-17']),
    'A1 · M-18'
  );

  const localDetour = {
    pts: [{ lat: 44.2, lng: 17.9 }, { lat: 44.25, lng: 17.8 }, { lat: 44.22, lng: 17.66 }],
    d: 31800,
    ms: 40 * 60000,
    via: 'R-413a',
    hasHighway: false,
    turns: Array.from({ length: 24 }, (_, i) => ({ ptIdx: i + 1 }))
  };
  const magistrala = {
    pts: [{ lat: 44.2, lng: 17.9 }, { lat: 44.16, lng: 17.78 }, { lat: 44.22, lng: 17.66 }],
    d: 29500,
    ms: 41 * 60000, // 1 min nominal diff, but stays on M-5 with 12 fewer turns!
    via: 'M-5',
    hasHighway: true,
    turns: Array.from({ length: 12 }, (_, i) => ({ ptIdx: i + 1 }))
  };
  const ranked = HikeMath.rankRouteAlternatives([localDetour, magistrala], 'car');
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].via, 'M-5');

  // Urban boulevard vs backyard unnamed alley cut-through
  const alleyCut = {
    pts: [{ lat: 44.209, lng: 17.911 }, { lat: 44.2095, lng: 17.910 }, { lat: 44.210, lng: 17.911 }],
    d: 290,
    ms: 42000,
    via: '',
    hasHighway: false,
    turns: [{ ptIdx: 1 }, { ptIdx: 2 }, { ptIdx: 3 }],
    unnamedTurns: 3
  };
  const mainBlvd = {
    pts: [{ lat: 44.209, lng: 17.911 }, { lat: 44.2098, lng: 17.9116 }, { lat: 44.210, lng: 17.911 }],
    d: 450,
    ms: 52000,
    via: '',
    hasHighway: false,
    turns: [{ ptIdx: 1 }],
    unnamedTurns: 0
  };
  const urbRanked = HikeMath.rankRouteAlternatives([alleyCut, mainBlvd], 'car');
  assert.equal(urbRanked[0].d, 450);
});

test('classifyTravelRoad and parseTravelPlace enforce global road tiers, trunk != motorway, block hillside villages on highways, and dedupe subtitles', () => {
  assert.equal(HikeMath.classifyTravelRoad('highway', 'trunk_link', 14), 'highway');
  assert.equal(HikeMath.classifyTravelRoad('highway', 'motorway', 20), 'highway');
  assert.equal(HikeMath.classifyTravelRoad('highway', 'trunk', 22.2), 'major'); // 80 km/h stays major
  assert.equal(HikeMath.classifyTravelRoad('highway', 'trunk', 27.8), 'major'); // 100 km/h stays major
  assert.equal(HikeMath.classifyTravelRoad('place', 'village', 31.6), 'highway'); // >=113.4 km/h
  assert.equal(HikeMath.classifyTravelRoad('place', 'village', 25.0), 'major'); // 90 km/h
  assert.equal(HikeMath.classifyTravelRoad('highway', 'primary', 14), 'major');
  assert.equal(HikeMath.classifyTravelRoad('highway', 'residential', 19.5), 'major'); // 70 km/h
  assert.equal(HikeMath.classifyTravelRoad('highway', 'residential', 11.1), 'local'); // 40 km/h
  assert.equal(HikeMath.classifyTravelRoad('highway', 'service', 8), 'ignore');
  assert.equal(HikeMath.classifyTravelRoad('highway', 'track', 8), 'ignore');

  // Gumanci regression on trunk_link: village blocked, falls back cleanly to Region
  const gumanci = HikeMath.parseTravelPlace({
    category: 'highway',
    type: 'trunk_link',
    address: {
      village: 'Gumanci',
      county: 'Zeničko-dobojski kanton',
      country: 'Bosna i Hercegovina'
    }
  }, { source: 'nominatim', speedMps: 18 });
  assert.equal(gumanci.roadTier, 'highway');
  assert.equal(gumanci.minAllowedRank, 3);
  assert.equal(gumanci.levels[2], undefined);
  assert.equal(gumanci.primary, 'Zeničko-dobojski kanton');
  assert.equal(gumanci.kind, 'REGIJA');
  assert.equal(gumanci.secondary, 'Bosna i Hercegovina');

  // Service road ignored completely
  const svc = HikeMath.parseTravelPlace({
    category: 'highway',
    type: 'service',
    address: { suburb: 'Parking', city: 'Zenica', country: 'Bosna i Hercegovina' }
  }, { source: 'nominatim', speedMps: 8 });
  assert.equal(svc, null);

  // Local road: Nova Zenica with deduped Zenica / Grad Zenica
  const naselje = HikeMath.parseTravelPlace({
    category: 'highway',
    type: 'residential',
    address: {
      suburb: 'Nova Zenica',
      city: 'Zenica',
      county: 'Grad Zenica',
      state_district: 'Zeničko-dobojski kanton',
      country: 'Bosna i Hercegovina'
    }
  }, { source: 'nominatim', speedMps: 10 });
  assert.equal(naselje.primary, 'Nova Zenica');
  assert.equal(naselje.kind, 'NASELJE');
  assert.equal(naselje.secondary, 'Zenica · Zeničko-dobojski kanton');

  // Village beats hamlet/quarter & admin-prefixed town stays subtitle-only
  const micro = HikeMath.parseTravelPlace({
    category: 'highway',
    type: 'unclassified',
    address: {
      hamlet: 'Kolotin',
      quarter: 'Donji Dio',
      village: 'Umoljani',
      town: 'Općina Trnovo (FBiH)',
      state_district: 'Kanton Sarajevo'
    }
  }, { source: 'nominatim', speedMps: 10 });
  assert.equal(micro.primary, 'Umoljani');
  assert.equal(micro.kind, 'SELO');
  assert.equal(micro.levels[3], undefined);
  assert.equal(micro.secondary, 'Općina Trnovo · Kanton Sarajevo');

  // Photon fallback: maps district/locality & respects road speed tier
  const photon = HikeMath.parseTravelPlace({
    properties: {
      district: 'Kolotin',
      city: 'Vitez',
      county: 'Srednjobosanski kanton / Županija Središnja Bosna',
      country: 'Bosna i Hercegovina'
    }
  }, { source: 'photon', speedMps: 15 });
  assert.equal(photon.minAllowedRank, 1);
  assert.equal(photon.primary, 'Kolotin');
  assert.equal(photon.kind, 'NASELJE');
  assert.equal(photon.levels[3].primary, 'Vitez');
  assert.equal(photon.levels[3].kind, 'GRAD');
  assert.equal(photon.levels[3].secondary, 'Srednjobosanski kanton · Bosna i Hercegovina');
});

test('shouldPollTravelPlace and evaluateTravelPlaceChange enforce Car-only tier polling, 1-poll villages, poor-GPS confirm & 120s/1500m cooldown', () => {
  const base = {
    enabled: true, online: true, inFlight: false, navActive: true, navProfile: 'car',
    onRoute: true, accuracyM: 12, speedMps: 14, roadTier: 'major', initialized: true, lastPollMs: 5000, nowMs: 13000, movedM: 200
  };
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, enabled: false }), false);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, online: false }), false);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, navActive: false }), false);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, navProfile: 'trail' }), false);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, navProfile: 'foot' }), false);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, onRoute: false }), false);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, accuracyM: 1500 }), false);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, accuracyM: 50 }), false);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, speedMps: 2.0 }), false);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, initialized: false, movedM: 0, lastPollMs: 0 }), true);
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, lastPollMs: 8000, nowMs: 13000, movedM: 250 }), false); // <7s on major
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, movedM: 150 }), false); // <180m on major
  assert.equal(HikeMath.shouldPollTravelPlace(base), true);
  // Highway tier requires 10s & 350m
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, roadTier: 'highway', lastPollMs: 5000, nowMs: 13000, movedM: 400 }), false); // <10s
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, roadTier: 'highway', lastPollMs: 5000, nowMs: 16000, movedM: 300 }), false); // <350m
  assert.equal(HikeMath.shouldPollTravelPlace({ ...base, roadTier: 'highway', lastPollMs: 5000, nowMs: 16000, movedM: 360 }), true);

  const mkParsed = (addr, type = 'primary') => HikeMath.parseTravelPlace({
    category: 'highway', type, address: addr
  }, { source: 'nominatim', speedMps: 14 });

  // Poll 1: silent start (never mutates input state)
  const s0 = { initialized: false, levels: {}, pendingKey: '', recent: [], lastSuburbMs: 0 };
  const pInit = mkParsed({ village: 'Selo A', city: 'Zenica', state_district: 'ZDK', country: 'BiH' });
  const r1 = HikeMath.evaluateTravelPlaceChange(s0, pInit, 10000);
  assert.equal(r1.show, false);
  assert.equal(r1.reason, 'init');
  assert.equal(s0.initialized, false);
  assert.equal(r1.state.initialized, true);
  assert.equal(r1.state.levels[3], undefined); // Rule 2: rural village poll did not poison levels[3]

  // Urban city arrival (with suburb) shows CITY immediately
  const pCity = mkParsed({ suburb: 'Centar', city: 'Kakanj', state_district: 'ZDK', country: 'BiH' });
  const r2 = HikeMath.evaluateTravelPlaceChange(r1.state, pCity, 30000);
  assert.equal(r2.show, true);
  assert.equal(r2.place.rank, 3);
  assert.equal(r2.place.primary, 'Kakanj');
  const r2Same = HikeMath.evaluateTravelPlaceChange(r2.state, pCity, 50000);
  assert.equal(r2Same.show, false);

  // Good GPS (acc <= 35m): village shows immediately on 1st poll
  const pVilB = mkParsed({ village: 'Selo B', city: 'Kakanj', state_district: 'ZDK', country: 'BiH' });
  const r3 = HikeMath.evaluateTravelPlaceChange(r2.state, pVilB, 70000, Infinity, { accM: 12 });
  assert.equal(r3.show, true);
  assert.equal(r3.place.primary, 'Selo B');

  // Poor GPS (acc > 35m): village still requires 2-poll confirmation
  const pVilC = mkParsed({ village: 'Selo C', city: 'Kakanj', state_district: 'ZDK', country: 'BiH' });
  const rC1 = HikeMath.evaluateTravelPlaceChange(r3.state, pVilC, 90000, Infinity, { accM: 42 });
  assert.equal(rC1.show, false);
  assert.equal(rC1.reason, 'pending');
  const rC2 = HikeMath.evaluateTravelPlaceChange(rC1.state, pVilC, 100000, Infinity, { accM: 42 });
  assert.equal(rC2.show, true);
  assert.equal(rC2.place.primary, 'Selo C');

  // Anti-ping-pong A -> B -> A within 120s suppressed, allowed after 120s
  const rBackEarly = HikeMath.evaluateTravelPlaceChange(rC2.state, pVilB, 140000, Infinity, { accM: 12 });
  assert.equal(rBackEarly.show, false);
  assert.equal(rBackEarly.reason, 'cooldown');
  const rBackLate = HikeMath.evaluateTravelPlaceChange(rC2.state, pVilB, 200000, Infinity, { accM: 12 });
  assert.equal(rBackLate.show, true);
  assert.equal(rBackLate.place.primary, 'Selo B');

  // Suburb anti-spam (60s + 1000m)
  const pSub1 = mkParsed({ suburb: 'Blatuša', city: 'Zenica', state_district: 'ZDK', country: 'BiH' }, 'residential');
  const pSub2 = mkParsed({ suburb: 'Crkvice', city: 'Zenica', state_district: 'ZDK', country: 'BiH' }, 'residential');
  const rZen = HikeMath.evaluateTravelPlaceChange(r1.state, pSub1, 100000, Infinity); // enters Zenica CITY + syncs Blatuša
  assert.equal(rZen.show, true);
  assert.equal(rZen.place.rank, 3);
  const pSub3 = mkParsed({ suburb: 'Mokušnice', city: 'Zenica', state_district: 'ZDK', country: 'BiH' }, 'residential');
  const rs1 = HikeMath.evaluateTravelPlaceChange(rZen.state, pSub3, 120000, Infinity, { accM: 10 });
  assert.equal(rs1.show, true);
  assert.equal(rs1.place.rank, 1);
  assert.equal(rs1.place.primary, 'Mokušnice');
  const rs2Blocked = HikeMath.evaluateTravelPlaceChange(rs1.state, pSub2, 140000, 500, { accM: 10 });
  assert.equal(rs2Blocked.show, false);
  assert.equal(rs2Blocked.reason, 'suburb-throttle');
  const rs2Ok = HikeMath.evaluateTravelPlaceChange(rs1.state, pSub2, 200000, 1200, { accM: 10 });
  assert.equal(rs2Ok.show, true);
  assert.equal(rs2Ok.place.primary, 'Crkvice');
});

test('computePlaceSideAndFilter widens non-highway hillside tolerance (1200m / 160m) and resolves Left/Right/Center side accurately', () => {
  const carPos = { lat: 44.2000, lng: 17.9000 };
  // Non-highway (major/local): |Δh| = 95m <= 160m and dist ~650m <= 1200m PASS
  const valleyPass = HikeMath.computePlaceSideAndFilter({
    carPos, courseDeg: 0, placePos: { lat: 44.2015, lng: 17.8980 }, carElevM: 320, placeElevM: 415, rank: 2, roadTier: 'major'
  });
  assert.equal(valleyPass.reject, false);

  // Non-highway hilltop |Δh| = 185m > 160m -> rejected
  const elevRej = HikeMath.computePlaceSideAndFilter({
    carPos, courseDeg: 0, placePos: { lat: 44.2015, lng: 17.8980 }, carElevM: 320, placeElevM: 505, rank: 2, roadTier: 'major'
  });
  assert.equal(elevRej.reject, true);
  assert.equal(elevRej.reason, 'elev');

  // Non-highway distant village ~1350m > 1200m -> rejected
  const distRej = HikeMath.computePlaceSideAndFilter({
    carPos, courseDeg: 0, placePos: { lat: 44.2000, lng: 17.9170 }, carElevM: 320, placeElevM: 335, rank: 2, roadTier: 'major'
  });
  assert.equal(distRej.reject, true);
  assert.equal(distRej.reason, 'dist');

  // Highway keeps strict 70m / 550m limits
  const hwyRej = HikeMath.computePlaceSideAndFilter({
    carPos, courseDeg: 0, placePos: { lat: 44.2015, lng: 17.8980 }, carElevM: 320, placeElevM: 415, rank: 2, roadTier: 'highway'
  });
  assert.equal(hwyRej.reject, true);
  assert.equal(hwyRej.reason, 'elev');

  // courseDeg 0 (North): West -> left, East -> right, 5° ahead -> center, <120m -> center
  const leftRes = HikeMath.computePlaceSideAndFilter({
    carPos, courseDeg: 0, placePos: { lat: 44.2008, lng: 17.8965 }, carElevM: 320, placeElevM: 340, rank: 2
  });
  assert.equal(leftRes.reject, false);
  assert.equal(leftRes.side, 'left');

  const rightRes = HikeMath.computePlaceSideAndFilter({
    carPos, courseDeg: 0, placePos: { lat: 44.2008, lng: 17.9035 }, carElevM: 320, placeElevM: 340, rank: 2
  });
  assert.equal(rightRes.reject, false);
  assert.equal(rightRes.side, 'right');

  const aheadRes = HikeMath.computePlaceSideAndFilter({
    carPos, courseDeg: 0, placePos: { lat: 44.2030, lng: 17.9003 }, carElevM: 320, placeElevM: 330, rank: 2
  });
  assert.equal(aheadRes.reject, false);
  assert.equal(aheadRes.side, 'center');

  const closeRes = HikeMath.computePlaceSideAndFilter({
    carPos, courseDeg: 0, placePos: { lat: 44.2000, lng: 17.8990 }, carElevM: 320, placeElevM: 330, rank: 2
  });
  assert.equal(closeRes.reject, false);
  assert.equal(closeRes.side, 'center');

  // City (rank 3) East at 1500m & Δh=200m -> NEVER rejected, ALWAYS center
  const cityRes = HikeMath.computePlaceSideAndFilter({
    carPos, courseDeg: 0, placePos: { lat: 44.2000, lng: 17.9190 }, carElevM: 320, placeElevM: 520, rank: 3
  });
  assert.equal(cityRes.reject, false);
  assert.equal(cityRes.side, 'center');
});

test('formatWeatherSearchResults merges markers, prioritizes BA/regional matches, includes region & full country, and dedupes', () => {
  const res = HikeMath.formatWeatherSearchResults({
    query: 'Bjelasnica',
    markers: [
      { name: 'Bjelašnica vrh', lat: 43.7042, lng: 18.2567, alt: 2067 },
      { name: 'Sarajevo stan', lat: 43.856, lng: 18.413, alt: 520 }
    ],
    openMeteo: [
      { name: 'Bjelašnica', latitude: 43.704, longitude: 18.257, admin1: 'Federacija Bosne i Hercegovine', country_code: 'BA', elevation: 2062 },
      { name: 'Bjelasnica', latitude: 43.7041, longitude: 18.2572, admin1: 'Federacija Bosne i Hercegovine', country_code: 'BA', elevation: 2060 } // near-dup
    ],
    nominatim: [
      {
        name: 'Bjelašnica Konjic',
        lat: '43.65',
        lon: '18.18',
        address: { state_district: 'Hercegovačko-neretvanski kanton', state: 'Federacija Bosne i Hercegovine', country: 'Bosna i Hercegovina', country_code: 'ba' }
      }
    ]
  });
  assert.equal(res.length, 3);
  assert.equal(res[0].badge, '📍');
  assert.equal(res[0].name, 'Bjelašnica vrh');
  assert.equal(res[1].badge, '⛰');
  assert.equal(res[1].sub, 'FBiH, Bosna i Hercegovina');
  assert.equal(res[1].ele, 2062);
  assert.equal(res[2].name, 'Bjelašnica Konjic');
  assert.equal(res[2].sub, 'Hercegovačko-neretvanski kanton, Bosna i Hercegovina');

  const splitRes = HikeMath.formatWeatherSearchResults({
    query: 'Split',
    markers: [],
    openMeteo: [
      { name: 'Split', latitude: 43.508, longitude: 16.44, admin1: 'Split-Dalmatia County', country: 'Hrvatska', country_code: 'HR', elevation: 12 },
      { name: 'Zenica', latitude: 43.35, longitude: 19.35, admin1: 'Pljevlja', country: 'Crna Gora', country_code: 'ME', elevation: 811 }
    ],
    nominatim: []
  });
  assert.equal(splitRes[0].sub, 'Split-Dalmatia, Hrvatska');
  assert.equal(splitRes[1].sub, 'Pljevlja, Crna Gora');
});

test('insertRouteWaypoint inserts via points before destination and appends sequential points after', () => {
  const A = { lat: 44.20, lng: 17.90 };
  const B = { lat: 44.23, lng: 17.66 };
  const V1 = { lat: 44.21, lng: 17.78 };
  const V2 = { lat: 44.22, lng: 17.72 };
  const D = { lat: 44.25, lng: 17.60 };

  // Insert first via point between A and destination B -> [A, V1, B]
  const r1 = HikeMath.insertRouteWaypoint([A, B], V1, true);
  assert.equal(r1.mode, 'via');
  assert.equal(r1.insertedIdx, 1);
  assert.equal(r1.replaceSegIdx, 0);
  assert.deepEqual(r1.pts, [A, V1, B]);

  // Insert second via point before destination B -> [A, V1, V2, B]
  const r2 = HikeMath.insertRouteWaypoint(r1.pts, V2, true);
  assert.equal(r2.mode, 'via');
  assert.equal(r2.insertedIdx, 2);
  assert.equal(r2.replaceSegIdx, 1);
  assert.deepEqual(r2.pts, [A, V1, V2, B]);

  // Append next point after backing out of dock -> [A, V1, V2, B, D]
  const r3 = HikeMath.insertRouteWaypoint(r2.pts, D, false);
  assert.equal(r3.mode, 'append');
  assert.equal(r3.insertedIdx, 4);
  assert.equal(r3.replaceSegIdx, -1);
  assert.deepEqual(r3.pts, [A, V1, V2, B, D]);

  // Via flag with <2 points safely falls back to append
  const r0 = HikeMath.insertRouteWaypoint([A], B, true);
  assert.equal(r0.mode, 'append');
  assert.deepEqual(r0.pts, [A, B]);
});

test('calcRoundaboutExitAngle and buildRoundaboutIconSpec compute true geometric exit direction across 3-arm, 4-arm, and U-turn roundabouts', () => {
  // Helper: approach north along lng=17.900, enter roundabout at idx 3, exit at idx 5 heading in bearingDeg
  const mkRoundaboutPts = (exitBearingDeg) => {
    const pts = [];
    // Approach north: 4 points spaced ~12m apart
    for (let i = 0; i <= 3; i++) {
      pts.push({ lat: 44.2000 + i * 0.00011, lng: 17.9000 });
    }
    // Roundabout ring mid + exit vertex
    const exStart = { lat: 44.20045, lng: 17.9001 };
    pts.push({ lat: 44.2004, lng: 17.90018 });
    pts.push(exStart);
    // Leave exit along exitBearingDeg for ~36m (3 steps of 12m)
    for (let k = 1; k <= 3; k++) {
      const p = HikeMath.destinationPoint(exStart.lat, exStart.lng, k * 12, exitBearingDeg);
      pts.push({ lat: p.lat, lng: p.lng });
    }
    return pts;
  };

  assert.equal(HikeMath.calcRoundaboutExitAngle(mkRoundaboutPts(0), 3, 5), 0);       // straight
  assert.equal(HikeMath.calcRoundaboutExitAngle(mkRoundaboutPts(90), 3, 5), 90);     // right
  assert.equal(HikeMath.calcRoundaboutExitAngle(mkRoundaboutPts(45), 3, 5), 45);     // slight right
  assert.equal(HikeMath.calcRoundaboutExitAngle(mkRoundaboutPts(270), 3, 5), -90);   // left
  assert.equal(HikeMath.calcRoundaboutExitAngle(mkRoundaboutPts(315), 3, 5), -45);   // slight left
  assert.equal(HikeMath.calcRoundaboutExitAngle(mkRoundaboutPts(225), 3, 5), -135);  // sharp left
  assert.equal(HikeMath.calcRoundaboutExitAngle(mkRoundaboutPts(180), 3, 5), 180);   // U-turn

  // 3-arm roundabout where Exit 1 is STRAIGHT (0°) and Exit 2 is LEFT (-90°)
  const straight1 = HikeMath.buildRoundaboutIconSpec(1, 0);
  assert.equal(straight1.exitNo, 1);
  assert.equal(straight1.angleDeg, 0);
  assert.ok(straight1.arcPath.includes(' 0 0 0 ')); // 180° CCW arc on right side
  assert.ok(straight1.stemPath.endsWith('L14 1.9')); // shoots straight UP

  const left2 = HikeMath.buildRoundaboutIconSpec(2, -90);
  assert.equal(left2.exitNo, 2);
  assert.equal(left2.angleDeg, -90);
  assert.ok(left2.arcPath.includes(' 0 1 0 ')); // 270° CCW large-arc around right->top->left
  assert.ok(left2.stemPath.endsWith('L1.9 14')); // shoots straight LEFT

  const right1 = HikeMath.buildRoundaboutIconSpec(1, 90);
  assert.equal(right1.angleDeg, 90);
  assert.ok(right1.arcPath.includes(' 0 0 0 ')); // 90° CCW short arc
  assert.ok(right1.stemPath.endsWith('L26.1 14')); // shoots straight RIGHT

  const uturn4 = HikeMath.buildRoundaboutIconSpec(4, 180);
  assert.equal(uturn4.angleDeg, 180);
  assert.ok(uturn4.arcPath.includes(' 0 1 0 '));
  assert.notEqual(uturn4.entryPath, uturn4.stemPath); // separate entry & downward exit stems

  // Fallback when exitAngleDeg is omitted
  assert.equal(HikeMath.buildRoundaboutIconSpec(1, null).angleDeg, 90);
  assert.equal(HikeMath.buildRoundaboutIconSpec(2, null).angleDeg, 0);
  assert.equal(HikeMath.buildRoundaboutIconSpec(3, null).angleDeg, -90);
  assert.equal(HikeMath.buildRoundaboutIconSpec(4, null).angleDeg, 180);

  // Preserve exitAngleDeg through parseValhallaTurns -> mergeSegmentTurns -> getNextTurn
  const leftPts = mkRoundaboutPts(270);
  const valTurns = HikeMath.parseValhallaTurns([{
    maneuvers: [
      { type: 3, begin_shape_index: 0 },
      { type: 26, begin_shape_index: 3, roundabout_exit_count: 2 },
      { type: 27, begin_shape_index: 5, street_names: ['Dr. Abdulaziza'] },
      { type: 4, begin_shape_index: leftPts.length - 1 }
    ]
  }], leftPts);
  assert.equal(valTurns.length, 1);
  assert.equal(valTurns[0].exitNo, 2);
  assert.equal(valTurns[0].exitAngleDeg, -90);

  const merged = HikeMath.mergeSegmentTurns([{ pts: leftPts, turns: valTurns }]);
  assert.equal(merged[0].exitAngleDeg, -90);

  const cumD = leftPts.map((_, i) => i * 15);
  const nt = HikeMath.getNextTurn(merged, cumD, 0, cumD[cumD.length - 1], 'car');
  assert.equal(nt.type, 'roundabout');
  assert.equal(nt.exitNo, 2);
  assert.equal(nt.exitAngleDeg, -90);
});

test('shouldTriggerReroute adapts calmly to poor GPS accuracy and roundabout grace, and rankRouteAlternatives avoids U-turn shortcuts', () => {
  const base = {
    isRouteNav: true,
    isOnline: true,
    inFlight: false,
    atEnd: false,
    profile: 'car',
    offTrailDistM: 55,
    offTrailSinceMs: 10000,
    nowMs: 13500,
    lastRerouteMs: 0
  };
  // Crisp GPS (±8m): 55m > 45m and 3.5s >= 3s -> triggers
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, accuracyM: 8 }), true);
  // Poor GPS (±60m -> effective minOffM = 69m): 55m drift is within GPS jitter -> suppressed
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, accuracyM: 60 }), false);
  // Poor GPS (±60m) with genuine 80m departure -> triggers
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, accuracyM: 60, offTrailDistM: 80 }), true);
  // Inside roundabout: 3.5s < 5s grace -> suppressed; at 5.2s -> triggers
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, accuracyM: 8, inRoundabout: true }), false);
  assert.equal(HikeMath.shouldTriggerReroute({ ...base, accuracyM: 8, inRoundabout: true, nowMs: 15200 }), true);

  // Ranking prefers smooth forward route over 6s-faster route containing an awkward U-turn
  const withUturn = {
    pts: [{ lat: 44.20, lng: 17.90 }, { lat: 44.205, lng: 17.905 }, { lat: 44.21, lng: 17.90 }],
    d: 800,
    ms: 54000,
    via: '',
    turns: [{ ptIdx: 1, type: 'uturn' }]
  };
  const smoothForward = {
    pts: [{ lat: 44.20, lng: 17.90 }, { lat: 44.205, lng: 17.912 }, { lat: 44.21, lng: 17.90 }],
    d: 950,
    ms: 60000,
    via: '',
    turns: [{ ptIdx: 1, type: 'right' }]
  };
  const ranked = HikeMath.rankRouteAlternatives([withUturn, smoothForward], 'car');
  assert.equal(ranked[0].d, 950);
});

test('normalizeTurnLanes and parseOsrmTurns extract and propagate multi-lane separation guidance cleanly', () => {
  // Single lane or identical straight-only lanes -> null (no clutter)
  assert.equal(HikeMath.normalizeTurnLanes([{ indications: ['straight'], valid: true }]), null);
  assert.equal(HikeMath.normalizeTurnLanes([
    { indications: ['straight'], valid: true, active: true },
    { indications: ['straight'], valid: true, active: true }
  ]), null);

  // 3-lane highway exit: two straight lanes inactive, far-right split lane active on 'right'
  const lanes = HikeMath.normalizeTurnLanes([
    { indications: ['straight'], valid: false, active: false },
    { indications: ['straight'], valid: false, active: false },
    { indications: ['straight', 'right'], valid: true, active: true, valid_indication: 'right' }
  ]);
  assert.ok(Array.isArray(lanes) && lanes.length === 3);
  assert.equal(lanes[0].valid, false);
  assert.equal(lanes[2].active, true);
  assert.deepEqual(lanes[2].indications, ['straight', 'right']);
  assert.equal(lanes[2].validIndication, 'right');

  // parseOsrmTurns -> mergeSegmentTurns -> getNextTurn preserves lanes & car Valhalla request enables format=osrm
  const pts = [
    { lat: 43.855, lng: 18.400 },
    { lat: 43.856, lng: 18.405 },
    { lat: 43.857, lng: 18.410 },
    { lat: 43.858, lng: 18.410 }
  ];
  const legs = [{
    steps: [
      { maneuver: { type: 'depart', location: [18.400, 43.855] }, name: 'Zmaja od Bosne', intersections: [] },
      {
        maneuver: { type: 'turn', modifier: 'right', location: [18.405, 43.856] },
        name: 'Hamze Hume',
        intersections: [{
          lanes: [
            { indications: ['left'], valid: false, active: false },
            { indications: ['straight'], valid: false, active: false },
            { indications: ['right'], valid: true, active: true, valid_indication: 'right' }
          ]
        }]
      },
      { maneuver: { type: 'arrive', location: [18.410, 43.858] }, name: '', intersections: [] }
    ]
  }];
  const turns = HikeMath.parseOsrmTurns(legs, pts);
  assert.equal(turns.length, 1);
  assert.equal(turns[0].lanes.length, 3);
  assert.equal(turns[0].lanes[2].active, true);

  const merged = HikeMath.mergeSegmentTurns([{ pts, turns }]);
  assert.equal(merged[0].lanes.length, 3);
  const cumD = [0, 120, 240, 360];
  const nt = HikeMath.getNextTurn(merged, cumD, 0, 360, 'car');
  assert.equal(nt.lanes.length, 3);
  assert.equal(nt.lanes[2].validIndication, 'right');

  const carReq = HikeMath.buildValhallaRequest(pts[0], pts[3], 'car', { wantAlts: true });
  assert.equal(carReq.format, 'osrm');
  assert.equal(carReq.shape_format, 'polyline6');
});

test('SEARCH_QUICK_CATS and getCategorySearchPlan cover hiking, car, emergency, and marker categories cleanly', () => {
  const cats = HikeMath.SEARCH_QUICK_CATS;
  assert.equal(cats.length, 15);
  assert.equal(cats.length % 3, 0, 'must form symmetrical 3-column Glove Mode D-pad grid');
  const terms = new Set(cats.map(c => c.term));
  assert.equal(terms.size, cats.length, 'every quick category term must be unique');

  // Logical group ordering: hike -> road -> help -> mine
  const grpOrder = { hike: 0, road: 1, help: 2, mine: 3 };
  for (let i = 1; i < cats.length; i++) {
    assert.ok(grpOrder[cats[i].grp] >= grpOrder[cats[i - 1].grp], 'categories must stay logically grouped');
  }
  assert.equal(cats[0].term, 'vrh');
  assert.equal(cats[cats.length - 1].term, '__marks__');

  // Car/road & emergency search plans
  const fuel = HikeMath.getCategorySearchPlan([['amenity', 'fuel']]);
  assert.equal(fuel.isDense, true);
  assert.deepEqual(fuel.ringsM, [5000, 20000]);
  assert.equal(fuel.nomTag, '[amenity=fuel]');

  const food = HikeMath.getCategorySearchPlan([['amenity', 'restaurant|cafe|fast_food|bar|pub']]);
  assert.equal(food.isDense, true);
  assert.equal(food.nomTag, '[amenity=restaurant]');

  const lodging = HikeMath.getCategorySearchPlan([['tourism', 'hotel|guest_house|hostel|motel|chalet|apartment']]);
  assert.equal(lodging.isDense, true);
  assert.deepEqual(lodging.ringsM, [6000, 25000]);
  assert.equal(lodging.nomTag, '[tourism=hotel]');

  const market = HikeMath.getCategorySearchPlan([['shop', 'supermarket|convenience|general']]);
  assert.equal(market.isDense, true);
  assert.equal(market.nomTag, '[shop=supermarket]');

  const hosp = HikeMath.getCategorySearchPlan([['amenity', 'hospital|clinic']]);
  assert.equal(hosp.isDense, true);
  assert.deepEqual(hosp.ringsM, [8000, 35000]);
  assert.equal(hosp.nomTag, '[amenity=hospital]');

  // Hiking/nature search plans (unified local-first 8 km -> 25 km primary radius + sparse fallback)
  const wf = HikeMath.getCategorySearchPlan([['waterway', 'waterfall']]);
  assert.equal(wf.isDense, false);
  assert.deepEqual(wf.ringsM, [8000, 25000, 55000]);
  assert.equal(wf.targetRadiusM, 25000);
  assert.equal(wf.nomTag, '[waterway=waterfall]');

  const vp = HikeMath.getCategorySearchPlan([['tourism', 'viewpoint']]);
  assert.deepEqual(vp.ringsM, [8000, 25000, 50000]);
  assert.equal(vp.targetRadiusM, 25000);
  assert.equal(vp.nomTag, '[tourism=viewpoint]');

  const camp = HikeMath.getCategorySearchPlan([['tourism', 'camp_site']]);
  assert.deepEqual(camp.ringsM, [8000, 25000, 55000]);
  assert.equal(camp.targetRadiusM, 25000);
  assert.equal(camp.nomTag, '[tourism=camp_site]');

  // Glove D-pad navigation across 5x3 grid reaches row 5 (index 14) and steps to results
  let nav = { zone: 'cats', prevZone: 'cats', catIdx: 0, kr: 0, kc: 0, srIdx: 0 };
  const opts = { catCount: cats.length, catCols: 3, kbdRows: 5, kbdCols: 8, srCount: 4 };
  for (let r = 0; r < 4; r++) {
    nav = HikeMath.stepGloveSearchNav(nav, 'down', opts);
  }
  assert.equal(nav.zone, 'cats');
  assert.equal(nav.catIdx, 12); // Apoteka (row 5 col 1)
  nav = HikeMath.stepGloveSearchNav(nav, 'right', opts);
  nav = HikeMath.stepGloveSearchNav(nav, 'right', opts);
  assert.equal(nav.catIdx, 14); // Markeri (row 5 col 3)
  nav = HikeMath.stepGloveSearchNav(nav, 'down', opts);
  assert.equal(nav.zone, 'sr');
});

test('calcCarSpeedZoomTarget and stepCarAutoZoom scale smoothly by car speed, zoom in for turns, and respect manual zoom & hiking modes', () => {
  // 3D speed curve (bridge scale): 0-20 -> 18.6, 50 -> 18.1, 80 -> 17.4, 110 -> 16.7, >=130 -> 16.1
  assert.equal(HikeMath.calcCarSpeedZoomTarget(15, null, null), 18.6);
  assert.equal(HikeMath.calcCarSpeedZoomTarget(50, null, null), 18.1);
  assert.equal(HikeMath.calcCarSpeedZoomTarget(80, null, null), 17.4);
  assert.equal(HikeMath.calcCarSpeedZoomTarget(110, null, null), 16.7);
  assert.equal(HikeMath.calcCarSpeedZoomTarget(130, null, null), 16.1);

  // Approaching roundabout within 220 m at 80 km/h smoothly zooms in
  const nearRb = HikeMath.calcCarSpeedZoomTarget(80, 55, 'roundabout');
  assert.equal(nearRb, 18.75);
  const midTurn = HikeMath.calcCarSpeedZoomTarget(80, 140, 'right');
  assert.ok(midTurn > 17.6 && midTurn < 18.6, `expected mid-approach blend within 220m, got ${midTurn}`);
  // Beyond 220 m at 80 km/h returns cleanly to pure speed zoom
  assert.equal(HikeMath.calcCarSpeedZoomTarget(80, 260, 'right'), HikeMath.calcCarSpeedZoomTarget(80, null, null));

  // Step controller during car navigation at highway speed (108 km/h = 30 m/s)
  const t0 = 1_700_000_000_000;
  let res = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
    speedMps: 30, accuracyM: 8, currentZoom: 18.4, nowMs: t0
  });
  assert.equal(res.active, true);
  // Step capped at 0.8 from 18.4 -> 17.6 (smooth, non-jarring)
  assert.equal(res.zoom, 17.6);

  // Within cooldown (0.8s later): does NOT thrash
  res = HikeMath.stepCarAutoZoom(res.nextState, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
    speedMps: 30, accuracyM: 8, currentZoom: 17.6, nowMs: t0 + 800
  });
  assert.equal(res.zoom, null);

  // After cooldown (2.5s later): steps smoothly closer to highway zoom (~16.75)
  res = HikeMath.stepCarAutoZoom(res.nextState, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
    speedMps: 30, accuracyM: 8, currentZoom: 17.6, nowMs: t0 + 2500
  });
  assert.ok(res.zoom != null && res.zoom < 17.6 && res.zoom >= 16.7);

  // Manual pinch pause blocks auto-zoom until pause expires
  const paused = HikeMath.stepCarAutoZoom(res.nextState, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
    speedMps: 5, accuracyM: 8, currentZoom: 16.8,
    manualPauseUntil: t0 + 20000, nowMs: t0 + 10000
  });
  assert.equal(paused.zoom, null);
  assert.equal(paused.active, false);

  // Hiking/trail navigation or walking speed (<18 km/h) never triggers car auto-zoom
  const hikeRes = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'trail', recActive: false,
    speedMps: 2, accuracyM: 6, currentZoom: 15, nowMs: t0
  });
  assert.equal(hikeRes.active, false);
  assert.equal(hikeRes.zoom, null);

  // Free driving without active route engages automatically at >= 18 km/h (e.g. 90 km/h = 25 m/s)
  const freeDrive = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: false, navProfile: '', recActive: false,
    speedMps: 25, accuracyM: 8, currentZoom: 18.4, nowMs: t0
  });
  assert.equal(freeDrive.active, true);
  assert.equal(freeDrive.zoom, 17.6);
});

test('selectActiveLaneGuidance and parseOsrmTurns handle 1400m highway exits and calm boulevard through-lane traps without spam', () => {
  // Multi-point straight boulevard -> highway off-ramp -> destination
  const pts = [
    { lat: 43.8560, lng: 18.4130 },
    { lat: 43.8580, lng: 18.4130 }, // ~222m: lane-trap (left | *straight | *straight)
    { lat: 43.8584, lng: 18.4130 }, // ~267m: duplicate identical trap 45m later -> deduped
    { lat: 43.8610, lng: 18.4130 }, // ~556m: all-valid (*straight | *straight+right) -> ignored!
    { lat: 43.8750, lng: 18.4130 }, // ~2112m: highway off-ramp (straight | straight | *right)
    { lat: 43.8760, lng: 18.4150 }
  ];
  const cumD = [0, 222, 267, 556, 2112, 2310];
  const legs = [{
    steps: [
      {
        maneuver: { type: 'depart', location: [18.4130, 43.8560] },
        name: 'Zmaja od Bosne',
        intersections: [
          { location: [18.4130, 43.8560] },
          {
            location: [18.4130, 43.8580],
            lanes: [
              { indications: ['left'], valid: false, active: false },
              { indications: ['straight'], valid: true, active: true, valid_indication: 'straight' },
              { indications: ['straight'], valid: true, active: true, valid_indication: 'straight' }
            ]
          },
          {
            // Duplicate same signature 45m later -> must be deduped
            location: [18.4130, 43.8584],
            lanes: [
              { indications: ['left'], valid: false, active: false },
              { indications: ['straight'], valid: true, active: true, valid_indication: 'straight' },
              { indications: ['straight'], valid: true, active: true, valid_indication: 'straight' }
            ]
          },
          {
            // All lanes valid -> NOT a lane trap -> must be skipped
            location: [18.4130, 43.8610],
            lanes: [
              { indications: ['straight'], valid: true, active: true, valid_indication: 'straight' },
              { indications: ['straight', 'right'], valid: true, active: true, valid_indication: 'straight' }
            ]
          }
        ]
      },
      {
        maneuver: { type: 'off ramp', modifier: 'slight right', location: [18.4130, 43.8750] },
        name: 'A1',
        destinations: 'M-17: Zenica-jug',
        intersections: [{
          location: [18.4130, 43.8750],
          lanes: [
            { indications: ['straight'], valid: false, active: false },
            { indications: ['straight'], valid: false, active: false },
            { indications: ['right'], valid: true, active: true, valid_indication: 'right' }
          ]
        }]
      },
      { maneuver: { type: 'arrive', location: [18.4150, 43.8760] }, name: '', intersections: [] }
    ]
  }];

  const turns = HikeMath.parseOsrmTurns(legs, pts);
  // Expect 1 calm through lane-hint (deduped, all-valid ignored) + 1 real keep-right exit turn
  assert.equal(turns.filter(t => t.type === 'lane-hint').length, 1);
  assert.equal(turns.filter(t => t.type !== 'lane-hint').length, 1);

  // getNextTurn NEVER returns a lane-hint as a maneuver turn!
  const nt0 = HikeMath.getNextTurn(turns, cumD, 0, 2310, 'car');
  assert.equal(nt0.type, 'keep-right');
  assert.equal(nt0.distM, 2112);

  // At doneD=0 (222m before boulevard lane-trap): calmly shows through-lane hint (imminent=false)
  const lgBoulevard = HikeMath.selectActiveLaneGuidance({
    navProfile: 'car', atEnd: false, nextTurn: nt0, turns, cumD, doneD: 0
  });
  assert.ok(lgBoulevard);
  assert.equal(lgBoulevard.source, 'through');
  assert.equal(lgBoulevard.imminent, false);
  assert.equal(lgBoulevard.lanes.length, 3);
  assert.equal(lgBoulevard.lanes[0].valid, false);

  // At doneD=400 (passed boulevard hint, still 1712m from off-ramp): clean, no clutter
  const ntMid = HikeMath.getNextTurn(turns, cumD, 400, 2310, 'car');
  const lgFar = HikeMath.selectActiveLaneGuidance({
    navProfile: 'car', atEnd: false, nextTurn: ntMid, turns, cumD, doneD: 400
  });
  assert.equal(lgFar, null);

  // At doneD=862 (1250m before A1 off-ramp keep-right): activates early at <= 1400m!
  const ntRamp = HikeMath.getNextTurn(turns, cumD, 862, 2310, 'car');
  const lgRamp = HikeMath.selectActiveLaneGuidance({
    navProfile: 'car', atEnd: false, nextTurn: ntRamp, turns, cumD, doneD: 862
  });
  assert.ok(lgRamp);
  assert.equal(lgRamp.source, 'turn');
  assert.equal(lgRamp.lanes[2].active, true);

  // Regular city turn at 900m still waits until <= 650m
  const cityTurnFar = { type: 'right', distM: 900, urgency: 'far', lanes: lgRamp.lanes };
  assert.equal(HikeMath.selectActiveLaneGuidance({ navProfile: 'car', atEnd: false, nextTurn: cityTurnFar }), null);
  const cityTurnNear = { type: 'right', distM: 500, urgency: 'far', lanes: lgRamp.lanes };
  assert.equal(HikeMath.selectActiveLaneGuidance({ navProfile: 'car', atEnd: false, nextTurn: cityTurnNear }).source, 'turn');

  // Never shows for hiking/foot profiles or at destination
  assert.equal(HikeMath.selectActiveLaneGuidance({ navProfile: 'trail', atEnd: false, nextTurn: ntRamp, turns, cumD, doneD: 862 }), null);
  assert.equal(HikeMath.selectActiveLaneGuidance({ navProfile: 'car', atEnd: true, nextTurn: ntRamp, turns, cumD, doneD: 862 }), null);
});

test('shouldHideCarNavStatusStrip hides redundant bottom bar in car navigation while preserving tools, alerts, and hiking mode', () => {
  // Active idle car navigation -> hide redundant bottom RUTA bar
  assert.equal(HikeMath.shouldHideCarNavStatusStrip({
    navActive: true, navProfile: 'car',
    hasTransientToast: false, hasActiveTool: false, isRecording: false, hasSnap: false
  }), true);

  // Preserve strip when transient alert, active tool, recording, or snap needs user attention
  assert.equal(HikeMath.shouldHideCarNavStatusStrip({
    navActive: true, navProfile: 'car',
    hasTransientToast: true, hasActiveTool: false, isRecording: false, hasSnap: false
  }), false);
  assert.equal(HikeMath.shouldHideCarNavStatusStrip({
    navActive: true, navProfile: 'car',
    hasTransientToast: false, hasActiveTool: true, isRecording: false, hasSnap: false
  }), false);
  assert.equal(HikeMath.shouldHideCarNavStatusStrip({
    navActive: true, navProfile: 'car',
    hasTransientToast: false, hasActiveTool: false, isRecording: true, hasSnap: false
  }), false);
  assert.equal(HikeMath.shouldHideCarNavStatusStrip({
    navActive: true, navProfile: 'car',
    hasTransientToast: false, hasActiveTool: false, isRecording: false, hasSnap: true
  }), false);

  // Trail and foot route navigation also hide redundant bottom RUTA bar
  assert.equal(HikeMath.shouldHideCarNavStatusStrip({
    navActive: true, navProfile: 'trail',
    hasTransientToast: false, hasActiveTool: false, isRecording: false, hasSnap: false
  }), true);
  assert.equal(HikeMath.shouldHideCarNavStatusStrip({
    navActive: true, navProfile: 'foot',
    hasTransientToast: false, hasActiveTool: false, isRecording: false, hasSnap: false
  }), true);
  // Direct marker nav or inactive nav keep normal status strip behavior
  assert.equal(HikeMath.shouldHideCarNavStatusStrip({
    navActive: true, navProfile: 'marker',
    hasTransientToast: false, hasActiveTool: false, isRecording: false, hasSnap: false
  }), false);
  assert.equal(HikeMath.shouldHideCarNavStatusStrip({
    navActive: false, navProfile: 'car',
    hasTransientToast: false, hasActiveTool: false, isRecording: false, hasSnap: false
  }), false);
});

test('2D Panoramic Horizon math: Terrarium DEM decoding, LOS occlusion, Vrhovi vs Planine switch, and anti-collision layout', () => {
  // 1) Terrarium RGB elevation decoding: (R*256 + G + B/256) - 32768
  assert.equal(HikeMath.decodeTerrariumElev(128, 0, 0), 0); // sea level
  assert.ok(Math.abs(HikeMath.decodeTerrariumElev(135, 141, 0) - 1933) < 0.01); // Vlašić Paljenik ~1933m
  assert.ok(Math.abs(HikeMath.decodeTerrariumElev(127, 255, 0) - (-1)) < 0.01);

  // 2) Web Mercator tile + pixel mapping at z=9
  const tp = HikeMath.latLngToTilePx(44.2016, 17.9039, 9);
  assert.ok(tp.tx >= 0 && tp.tx < 512 && tp.ty >= 0 && tp.ty < 512);
  assert.ok(tp.px >= 0 && tp.px < 256 && tp.py >= 0 && tp.py < 256);

  // 3) Apparent elevation angle accounts for Earth curvature drop at 50 km (~171 m drop -> slightly negative for same elev)
  const flat50 = HikeMath.calcHorizonElevationAngle(1000, 1000, 50000);
  assert.ok(flat50 < -0.15 && flat50 > -0.25, `expected curvature drop ~-0.196 deg, got ${flat50}`);
  const highNear = HikeMath.calcHorizonElevationAngle(400, 1400, 10000);
  assert.ok(highNear > 5.5 && highNear < 5.9, `expected ~5.67 deg, got ${highNear}`);

  // 4) Synthetic terrain LOS occlusion: a 1200m ridge at 4 km due North (az ~0 deg)
  //    must occlude a 1300m peak at 20 km due North, while a towering 2600m summit at 20 km stays visible!
  const obsLat = 44.20, obsLng = 17.90, obsEle = 350;
  const synthDem = (lat, lng) => {
    const dLatM = (lat - obsLat) * 111320;
    const dLngM = (lng - obsLng) * 111320 * Math.cos(obsLat * Math.PI / 180);
    // Ridge wall running E-W at 4 km North (3.7..4.3 km), height 1200m
    if (dLatM > 3700 && dLatM < 4300 && Math.abs(dLngM) < 3500) return 1200;
    return 350;
  };
  const prof = HikeMath.computeHorizonProfile(obsLat, obsLng, obsEle, synthDem, { numRays: 720, eyeHeightM: 2 });
  assert.equal(prof.bands.length, 5);
  assert.equal(prof.skyline.length, 720);
  // Band 1 (3.25-8km) due North should see the 1200m ridge at ~11.8 deg
  assert.ok(prof.bands[1][0] > 10 && prof.bands[1][0] < 13.5, `expected near ridge ~11.8 deg, got ${prof.bands[1][0]}`);
  // Low peak (1300m at 20km -> ~2.6 deg) behind 11.8 deg near ridge -> OCCLUDED
  const angLow = HikeMath.calcHorizonElevationAngle(obsEle + 2, 1300, 20000);
  assert.equal(HikeMath.checkHorizonVisibility(prof, 0, 20000, angLow), false);
  // Towering peak (5000m at 20km -> ~13.0 deg) rises above 11.8 deg ridge -> VISIBLE
  const angTower = HikeMath.calcHorizonElevationAngle(obsEle + 2, 5000, 20000);
  assert.equal(HikeMath.checkHorizonVisibility(prof, 0, 20000, angTower), true);
  // Peak due South (180 deg, flat 350m terrain) at 10km, 1100m -> VISIBLE
  const angSouth = HikeMath.calcHorizonElevationAngle(obsEle + 2, 1100, 10000);
  assert.equal(HikeMath.checkHorizonVisibility(prof, 180, 10000, angSouth), true);

  // 5) projectHorizonTargets: 'peaks' (Vrhovi) vs 'mountains' (Planine) switch around Zenica
  const obs = { lat: 44.2016, lng: 17.9039, ele: 320 };
  const rawOsm = [
    { name: 'Paljenik', lat: 44.2896, lng: 17.6484, ele: 1933, kind: 'peak', source: 'osm' },
    { name: 'Lisac', lat: 44.2738, lng: 17.9167, ele: 1348, kind: 'peak', source: 'osm' },
    { name: 'Vlašić', lat: 44.2896, lng: 17.6484, ele: 1933, kind: 'mountain', source: 'osm' }
  ];
  const peaks = HikeMath.projectHorizonTargets(obs, rawOsm, null, { mode: 'peaks', maxDistKm: 65 });
  const mtns = HikeMath.projectHorizonTargets(obs, rawOsm, null, { mode: 'mountains', maxDistKm: 65 });
  assert.ok(peaks.length >= 5, `expected curated+OSM peaks around Zenica, got ${peaks.length}`);
  assert.ok(mtns.length >= 5, `expected curated+OSM mountains around Zenica, got ${mtns.length}`);
  assert.ok(peaks.every(t => t.kind === 'peak'));
  assert.ok(mtns.every(t => t.kind === 'mountain'));
  // Paljenik in Vrhovi mode should carry parent mountain Vlašić
  const palj = peaks.find(t => t.name === 'Paljenik');
  assert.ok(palj && palj.mountain === 'Vlašić', `expected Paljenik -> Vlašić, got ${JSON.stringify(palj)}`);
  // Vlašić in Planine mode should carry peakName Paljenik and NW azimuth (~295 deg)
  const vlasic = mtns.find(t => t.name === 'Vlašić');
  assert.ok(vlasic && vlasic.azDeg > 280 && vlasic.azDeg < 310, `expected Vlašić NW az ~296, got ${JSON.stringify(vlasic)}`);

  // 6) layoutHorizonLabels: centers locked target, NEVER shows occluded targets, & guarantees zero collisions
  const lay = HikeMath.layoutHorizonLabels(mtns, vlasic.azDeg, 56, 360, 260, -6, 22);
  assert.ok(lay.locked && lay.locked.name === 'Vlašić', `expected locked Vlašić, got ${lay.locked && lay.locked.name}`);
  assert.ok(lay.placed.length >= 1);
  assert.equal(lay.placed[0].isLocked, true);
  for (let i = 0; i < lay.placed.length; i++) {
    for (let j = i + 1; j < lay.placed.length; j++) {
      const a = lay.placed[i], b = lay.placed[j];
      const overlapX = Math.abs(a.lx - b.lx) < (a.halfW + b.halfW + 5);
      const overlapY = Math.abs(a.ly - b.ly) < 19;
      assert.equal(overlapX && overlapY, false, `labels collided: ${a.name} and ${b.name}`);
    }
  }

  // 7) Strict LoS: occluded peak behind Lisac/ridge MUST NEVER leak into layout even if visCount === 0!
  const occludedOnly = [{
    name: 'Ozren', kind: 'mountain', lat: 44.59, lng: 18.27, eleM: 918, relElevM: 598,
    distM: 51000, azDeg: 35, elevAngleDeg: 0.4, anchorAngleDeg: 0.4, depthBand: 3, visible: false, score: 500
  }];
  const layOcc = HikeMath.layoutHorizonLabels(occludedOnly, 35, 56, 360, 220, -4, 16);
  assert.equal(layOcc.placed.length, 0, 'occluded peak must NEVER be displayed');
  assert.equal(layOcc.locked, null);

  // 8) Ridge anchoring, natural pitch framing, and sight-reach distance
  const pr = HikeMath.calcHorizonPitchRange(prof, 0, 56, 360, 220);
  assert.ok(pr.pSpan >= 14 && pr.pSpan <= 38, `expected natural pitch span, got ${pr.pSpan}`);
  assert.ok(pr.pMax > prof.skyline[0] + 4, 'sky headroom above ridge must leave clean room for labels');
  // Looking North into the 4 km ridge wall -> sight reach stays tight (~4-5 km, NOT 65 km!)
  const reachNorth = HikeMath.calcHorizonViewReachM(prof, [], 0, 56);
  assert.ok(reachNorth >= 3500 && reachNorth <= 6000, `expected short 4km ridge reach, got ${reachNorth}`);
  // Looking West toward a visible 26 km mountain -> sight reach extends past 26 km so bottom map frames it!
  const reachWest = HikeMath.calcHorizonViewReachM(prof, [{ azDeg: 283, distM: 26200, visible: true }], 283, 56);
  assert.ok(reachWest >= 28000 && reachWest <= 35000, `expected ~29 km reach for Vlašić, got ${reachWest}`);
});

test('Horizon full-info helpers: BALKAN_PEAKS, subKind labels, extraDots for dense visible peaks, formatHorizonTargetDetails, and buildHorizonVisibleList', () => {
  assert.ok(Array.isArray(HikeMath.BALKAN_PEAKS) && HikeMath.BALKAN_PEAKS.length >= 40);

  // 1) formatHorizonTargetDetails produces Bosnian feature type, Naismith hike estimate, slope %, depth band, and coords
  const detPeak = HikeMath.formatHorizonTargetDetails({
    name: 'Lisac', subKind: 'peak', lat: 44.2673, lng: 17.8520,
    eleM: 1303, relElevM: 978, distM: 8400, azDeg: 330.5, elevAngleDeg: 6.5, depthBand: 2
  }, { ele: 325 });
  assert.equal(detPeak.typeLabel, 'Vrh');
  assert.equal(detPeak.dirTxt, 'NNW');
  assert.equal(detPeak.distTxt, '8.4 km');
  assert.ok(detPeak.gradePct > 10 && detPeak.gradePct < 13);
  assert.ok(detPeak.estHikeMin > 120 && detPeak.estHikeTxt.startsWith('~'));
  assert.ok(detPeak.coordsTxt.includes('44.2673° N'));

  const detHill = HikeMath.formatHorizonTargetDetails({
    name: 'Nemilsko brdo', subKind: 'hill', lat: 44.3168, lng: 17.9265,
    eleM: 821, relElevM: 496, distM: 12800, azDeg: 8, elevAngleDeg: 2.1, depthBand: 2
  }, { ele: 325 });
  assert.equal(detHill.typeLabel, 'Brdo');

  // Far horizon (>25 km) omits hiking time
  const detFar = HikeMath.formatHorizonTargetDetails({
    name: 'Vlašić', subKind: 'mountain', lat: 44.2926, lng: 17.6364,
    eleM: 1933, relElevM: 1006, distM: 26500, azDeg: 284, elevAngleDeg: 2.1, depthBand: 3
  }, { ele: 927 });
  assert.equal(detFar.typeLabel, 'Planina');
  assert.equal(detFar.estHikeMin, null);
  assert.equal(detFar.estHikeTxt, '');

  // 2) layoutHorizonLabels preserves EVERY visible in-view target via placed + extraDots when >10 peaks cluster
  const dense = [];
  for (let i = 0; i < 16; i++) {
    dense.push({
      name: 'Vrh ' + i, kind: 'peak', subKind: 'peak', lat: 44.2 + i * 0.002, lng: 17.9,
      eleM: 1000 + i * 25, relElevM: 650 + i * 25, distM: 6000 + i * 200,
      azDeg: 270 + i * 2.5, elevAngleDeg: 5, anchorAngleDeg: 5, depthBand: 1,
      visible: true, score: 2000 - i * 10
    });
  }
  const lay = HikeMath.layoutHorizonLabels(dense, 288, 56, 360, 220, -4, 16);
  assert.ok(lay.placed.length >= 6 && lay.placed.length <= 10);
  assert.ok(Array.isArray(lay.extraDots) && lay.extraDots.length >= 4, `expected extraDots for overflow peaks, got ${lay.extraDots && lay.extraDots.length}`);
  assert.equal(lay.placed.length + lay.extraDots.length, dense.length);

  // 3) buildHorizonVisibleList excludes occluded peaks and splits inView vs allVisible cleanly
  const mix = [
    { name: 'VisibleNear', azDeg: 48, distM: 5900, eleM: 1025, visible: true },
    { name: 'VisibleBack', azDeg: 220, distM: 9000, eleM: 1200, visible: true },
    { name: 'HiddenOzren', azDeg: 45, distM: 50000, eleM: 918, visible: false }
  ];
  const vl = HikeMath.buildHorizonVisibleList(mix, 49, 56);
  assert.equal(vl.totalCount, 2);
  assert.equal(vl.inViewCount, 1);
  assert.equal(vl.inView[0].name, 'VisibleNear');
  assert.ok(vl.allVisible.every(x => x.visible));
});

test('1:1 2.5D Terrain Relief & Global DB: visSpans ridge/skyline flags, aerial-perspective hillshading, strict 1:1 pitch scale, and worldwide Alpine/Volcano projection', () => {
  // 1) shadeHorizonTerrainPixel: pure white foreground hills -> subtle pale light-gray depth -> crisp black ridge & skyline lines
  const nearDark = HikeMath.shadeHorizonTerrainPixel(1200, 0.2, false, false);
  const nearLit = HikeMath.shadeHorizonTerrainPixel(1200, 0.9, false, false);
  const farHaze = HikeMath.shadeHorizonTerrainPixel(65000, 0.5, false, false);
  const farSky = HikeMath.shadeHorizonTerrainPixel(65000, 0.5, true, false);
  const nearRidge = HikeMath.shadeHorizonTerrainPixel(3000, 0.5, false, true);
  assert.ok(nearLit[0] >= 245 && nearLit[1] >= 245 && nearLit[2] >= 245, 'sunlit foreground hill must be pure white');
  assert.ok(nearLit[0] > nearDark[0] && nearDark[0] >= 225, 'shaded foreground slope must stay light white-gray with subtle modeling');
  assert.ok(farHaze[0] >= 210 && farHaze[0] < nearLit[0], 'distant hills must step subtly from pure white to soft pale light-gray for depth');
  assert.ok(farSky[0] <= 60 && farSky[1] <= 65 && farSky[2] <= 72, 'skyline contour must be crisp dark black/charcoal ink');
  assert.ok(nearRidge[0] <= 35 && nearRidge[1] <= 40 && nearRidge[2] <= 45, 'foreground ridge line must be sharp black ink');

  // 2) computeHorizonProfile visSpans with 2 overlapping synthetic ridges due North:
  //    Ridge A at 3 km (1100m), taller Ridge B at 18 km (3600m) -> must emit isRidge (bit 1) + isSkyline (bit 2)
  const obsLat = 45.9237, obsLng = 6.8694, obsEle = 1035; // Chamonix
  const twoRidgeDem = (lat, lng) => {
    const dLatM = (lat - obsLat) * 111320;
    const dLngM = (lng - obsLng) * 111320 * Math.cos(obsLat * Math.PI / 180);
    const slopeTilt = Math.max(-120, Math.min(120, dLngM * 0.04));
    if (dLatM > 2600 && dLatM < 3400) return 1350 + slopeTilt;
    if (dLatM > 16500 && dLatM < 19500) return 4600 + slopeTilt;
    return obsEle;
  };
  const prof = HikeMath.computeHorizonProfile(obsLat, obsLng, obsEle, twoRidgeDem, { numRays: 180, eyeHeightM: 2, maxDistM: 80000 });
  assert.ok(prof.visSpans && prof.visSpans.rayOffsets.length === 181);
  const r0Start = prof.visSpans.rayOffsets[0];
  const r0End = prof.visSpans.rayOffsets[1];
  assert.ok(r0End - r0Start >= 2, `expected multiple visible 2.5D spans on ray 0, got ${r0End - r0Start}`);
  let hasRidgeFlag = false, hasSkyFlag = false;
  for (let i = r0Start; i < r0End; i++) {
    if (prof.visSpans.flags[i] & 1) hasRidgeFlag = true;
    if (prof.visSpans.flags[i] & 2) hasSkyFlag = true;
    assert.ok(prof.visSpans.shade[i] >= 0.14 && prof.visSpans.shade[i] <= 1.0);
  }
  assert.equal(hasRidgeFlag, true, 'far ridge emerging behind near ridge must carry horizon ridge flag (bit 1)');
  assert.equal(hasSkyFlag, true, 'top slice on ray must carry skyline flag (bit 2)');

  // 3) Strict 1:1 human-eye optical scale in calcHorizonPitchRange (pxPerDegY === pxPerDegX, zero stretching)
  const W = 360, H = 220, fov = 56;
  const plotH = H - 30 - 14;
  const expectedPxPerDeg = W / fov;
  const expectedPSpan = plotH / expectedPxPerDeg;
  const pr0 = HikeMath.calcHorizonPitchRange(prof, 0, fov, W, H, 0);
  assert.ok(Math.abs(pr0.pxPerDeg - expectedPxPerDeg) < 1e-6);
  assert.ok(Math.abs(pr0.pSpan - expectedPSpan) < 1e-6, `expected exact 1:1 pSpan ${expectedPSpan}, got ${pr0.pSpan}`);
  const prUp = HikeMath.calcHorizonPitchRange(prof, 0, fov, W, H, 8);
  assert.ok(Math.abs((prUp.pMax - pr0.pMax) - 8) < 1e-6 && Math.abs(prUp.pSpan - pr0.pSpan) < 1e-6, 'vertical pitch offset must pan cleanly without altering 1:1 scale');

  // 4) Global non-Balkan projection (Chamonix, France -> Mont Blanc + Aiguille du Midi + Volcano type)
  const alpsObs = { lat: 45.9237, lng: 6.8694, ele: 1035 };
  const globalRaw = [
    { name: 'Mont Blanc', lat: 45.8326, lng: 6.8652, ele: 4808, kind: 'peak', subKind: 'peak', famous: true, prominence: 4695, source: 'osm' },
    { name: 'Aiguille du Midi', lat: 45.8790, lng: 6.8875, ele: 3842, kind: 'peak', subKind: 'peak', famous: true, prominence: 310, source: 'osm' },
    { name: 'Col du Midi', lat: 45.8700, lng: 6.8840, ele: 3532, kind: 'saddle', subKind: 'saddle', source: 'osm' },
    { name: 'Puy de Dôme', lat: 45.9720, lng: 6.9500, ele: 1465, kind: 'volcano', subKind: 'volcano', famous: true, source: 'osm' }
  ];
  const alpsPeaks = HikeMath.projectHorizonTargets(alpsObs, globalRaw, null, { mode: 'peaks', maxDistKm: 80 });
  assert.equal(alpsPeaks[0].name, 'Mont Blanc', 'famous high-prominence Mont Blanc must rank #1 globally');
  assert.ok(alpsPeaks.every(p => p.name !== 'Vlašić' && p.name !== 'Lisac'), 'Balkan peaks must not appear in French Alps');
  const volc = alpsPeaks.find(p => p.name === 'Puy de Dôme');
  assert.equal(HikeMath.formatHorizonTargetDetails(volc, alpsObs).typeLabel, 'Vulkan');
  // Automatic global massif clustering when no explicit mountain_range tags exist
  const alpsMtns = HikeMath.projectHorizonTargets(alpsObs, globalRaw, null, { mode: 'mountains', maxDistKm: 80 });
  assert.ok(alpsMtns.some(m => m.name === 'Mont Blanc'), 'global massif clustering must surface Mont Blanc in Planine mode');
});

test('decodeMvtMountainPeaks parses binary OpenMapTiles protobuf mountain_peak layers, skips other layers, cleans bilingual/non-Latin names, and projects WGS84 coordinates', () => {
  // Minimal protobuf encoder helpers for constructing a real MVT tile buffer
  const encVarint = (n) => {
    const out = [];
    let v = n >>> 0;
    while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v >>>= 7; }
    out.push(v);
    return out;
  };
  const encZigZag = (n) => ((n << 1) ^ (n >> 31)) >>> 0;
  const encBytes = (fieldNum, bytes) => [...encVarint((fieldNum << 3) | 2), ...encVarint(bytes.length), ...bytes];
  const encStr = (fieldNum, s) => encBytes(fieldNum, [...new TextEncoder().encode(s)]);
  const encPacked = (fieldNum, nums) => {
    const body = [];
    for (const n of nums) body.push(...encVarint(n));
    return encBytes(fieldNum, body);
  };
  const encVal = (v) => {
    if (typeof v === 'string') return encStr(1, v);
    return [...encVarint((4 << 3) | 0), ...encVarint(v)];
  };
  const encPointFeat = (tagPairs, x, y) => {
    const geom = [(1 << 3) | 1, encZigZag(x), encZigZag(y)];
    return [
      ...encPacked(2, tagPairs),
      ...encVarint((3 << 3) | 0), ...encVarint(1), // POINT
      ...encPacked(4, geom)
    ];
  };

  // Layer 1: 'transportation' (must be skipped in O(1))
  const roadLayer = [
    ...encStr(1, 'transportation'),
    ...encBytes(2, encPointFeat([0, 0], 100, 100)),
    ...encStr(3, 'name'),
    ...encBytes(4, encVal('M17'))
  ];

  // Tile z=12 containing Zenica / Debela Meda (44.1689304, 17.9179501)
  const tp = HikeMath.latLngToTilePx(44.1689304, 17.9179501, 12);
  const cx = Math.round((tp.pxF / 256) * 4096);
  const cy = Math.round((tp.pyF / 256) * 4096);

  // Layer 2: 'mountain_peak' with 5 features: Debela Meda, bilingual border peak, volcano, unnamed peak (ignored), out-of-tile buffer point (ignored)
  const keys = ['name', 'name:en', 'ele', 'class', 'rank'];
  const vals = [
    'Debela Meda', 866, 'peak', 2,
    'Mont Blanc / Monte Bianco', 'Mont Blanc', 4807, 1,
    '富士山', 'Mount Fuji', 3776, 'volcano',
    'saddle', 950
  ];
  const f1 = encPointFeat([0, 0, 2, 1, 3, 2, 4, 3], cx, cy); // Debela Meda, 866m, peak, rank 2
  const f2 = encPointFeat([0, 4, 1, 5, 2, 6, 3, 2, 4, 7], 2048, 2048); // Mont Blanc / Monte Bianco -> Mont Blanc
  const f3 = encPointFeat([0, 8, 1, 9, 2, 10, 3, 11], 1024, 1024); // Japanese volcano -> Mount Fuji
  const f4 = encPointFeat([2, 13, 3, 12], 512, 512); // Unnamed saddle -> skipped
  const f5 = encPointFeat([0, 0, 2, 1, 3, 2], -20, 100); // Tile buffer duplicate outside [0,4096) -> skipped

  const peakLayer = [
    ...encStr(1, 'mountain_peak'),
    ...encBytes(2, f1),
    ...encBytes(2, f2),
    ...encBytes(2, f3),
    ...encBytes(2, f4),
    ...encBytes(2, f5),
    ...keys.flatMap(k => encStr(3, k)),
    ...vals.flatMap(v => encBytes(4, encVal(v))),
    ...encVarint((5 << 3) | 0), ...encVarint(4096)
  ];

  const mvt = new Uint8Array([
    ...encBytes(3, roadLayer),
    ...encBytes(3, peakLayer)
  ]);

  const decoded = HikeMath.decodeMvtMountainPeaks(mvt, 12, tp.tx, tp.ty);
  assert.equal(decoded.length, 3, `expected 3 valid named in-tile peaks, got ${decoded.length}`);

  const dm = decoded.find(p => p.name === 'Debela Meda');
  assert.ok(dm, 'must decode Debela Meda');
  assert.equal(dm.ele, 866);
  assert.equal(dm.kind, 'peak');
  assert.equal(dm.famous, true);
  assert.ok(Math.abs(dm.lat - 44.1689304) < 0.0005 && Math.abs(dm.lng - 17.9179501) < 0.0005, 'WGS84 round-trip must be accurate within ~30m');

  const mb = decoded.find(p => p.name === 'Mont Blanc');
  assert.ok(mb, 'must clean bilingual slash name to Mont Blanc');
  assert.equal(mb.ele, 4807);
  assert.equal(mb.famous, true);

  const fuji = decoded.find(p => p.name === 'Mount Fuji');
  assert.ok(fuji, 'must prefer Latin/English name for non-Latin script');
  assert.equal(fuji.kind, 'volcano');
  assert.equal(fuji.subKind, 'volcano');
  assert.equal(fuji.ele, 3776);
});

test('Global Offline Catalog, detectCountryAtPoint, planCountryOfflineDownload, and computeFrameSelectionBounds cover all continents and resolve concave borders accurately', () => {
  // All 6 inhabited continents covered
  assert.equal(HikeMath.WORLD_OFFLINE_CONTINENTS.length, 6);
  for (const ct of HikeMath.WORLD_OFFLINE_CONTINENTS) {
    assert.ok(HikeMath.WORLD_OFFLINE_CATALOG.some(c => c.cont === ct.id), `continent ${ct.id} must have entries`);
  }

  // Concave border disambiguation: Zenica/Sarajevo/Mostar -> BA, Split/Zagreb -> HR, Chamonix -> FR, Zurich -> CH, Tokyo -> JP
  assert.equal(HikeMath.detectCountryAtPoint(44.2016, 17.9039).id, 'BA', 'Zenica must resolve to Bosnia and Herzegovina');
  assert.equal(HikeMath.detectCountryAtPoint(43.8563, 18.4131).id, 'BA', 'Sarajevo must resolve to Bosnia and Herzegovina');
  assert.equal(HikeMath.detectCountryAtPoint(43.5081, 16.4402).id, 'HR', 'Split must resolve to Croatia despite BA bbox overlap');
  assert.equal(HikeMath.detectCountryAtPoint(45.8150, 15.9819).id, 'HR', 'Zagreb must resolve to Croatia');
  assert.equal(HikeMath.detectCountryAtPoint(45.9237, 6.8694).id, 'FR', 'Chamonix must resolve to France');
  assert.equal(HikeMath.detectCountryAtPoint(47.3769, 8.5417).id, 'CH', 'Zurich must resolve to Switzerland');
  assert.equal(HikeMath.detectCountryAtPoint(35.6762, 139.6503).id, 'JP', 'Tokyo must resolve to Japan');

  // Bosnia & Herzegovina download plan (vector z=6..12 + DEM z=10)
  const ba = HikeMath.WORLD_OFFLINE_CATALOG.find(c => c.id === 'BA');
  const plan = HikeMath.planCountryOfflineDownload(ba);
  assert.equal(plan.vecMaxZ, 12);
  assert.ok(plan.vecTilesCount > 2000 && plan.vecTilesCount < 3500, `unexpected BiH vector tile count ${plan.vecTilesCount}`);
  assert.ok(plan.demTilesCount > 50 && plan.demTilesCount < 350, `unexpected BiH DEM tile count ${plan.demTilesCount}`);
  assert.ok(plan.estMb >= 30 && plan.estMb <= 120, `unexpected BiH MB estimate ${plan.estMb}`);

  // Tile enumerator matches plan counts exactly
  const enumerated = HikeMath.enumerateBboxTiles(ba.bbox, plan.vecMinZ, plan.vecMaxZ);
  assert.equal(enumerated.length, plan.vecTilesCount);

  // Interactive on-screen framing bounds for OpenTopoMap hiking region
  const frame = HikeMath.computeFrameSelectionBounds({ south: 44.10, west: 17.75, north: 44.30, east: 18.05 }, 0.12, 0.16);
  assert.ok(frame.south > 44.10 && frame.north < 44.30);
  assert.ok(frame.west > 17.75 && frame.east < 18.05);
  assert.ok(frame.widthKm > 10 && frame.widthKm < 30);
  assert.ok(frame.heightKm > 10 && frame.heightKm < 25);
});

test('decodeMvtVectorTile decodes OpenMapTiles polygons, roads/trails, places, and mountain peaks while skipping unneeded layers', () => {
  const encVarint = (n) => {
    const out = [];
    let v = n >>> 0;
    while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v >>>= 7; }
    out.push(v);
    return out;
  };
  const encZZ = (n) => ((n << 1) ^ (n >> 31)) >>> 0;
  const encBytes = (f, b) => [...encVarint((f << 3) | 2), ...encVarint(b.length), ...b];
  const encStr = (f, s) => encBytes(f, [...new TextEncoder().encode(s)]);
  const encPacked = (f, arr) => encBytes(f, arr.flatMap(encVarint));
  const encVal = (v) => typeof v === 'string' ? encStr(1, v) : [...encVarint((4 << 3) | 0), ...encVarint(v)];
  const encFeat = (tags, gtype, geom) => [
    ...encPacked(2, tags),
    ...encVarint((3 << 3) | 0), ...encVarint(gtype),
    ...encPacked(4, geom)
  ];

  // Polygon in 'landcover' (wood)
  const polyGeom = [(1 << 3) | 1, encZZ(0), encZZ(0), (3 << 3) | 2, encZZ(100), encZZ(0), encZZ(0), encZZ(100), encZZ(-100), encZZ(0), (1 << 3) | 7];
  const lcLayer = [
    ...encStr(1, 'landcover'),
    ...encBytes(2, encFeat([0, 0], 3, polyGeom)),
    ...encStr(3, 'class'),
    ...encBytes(4, encVal('wood'))
  ];
  // LineString in 'transportation' (hiking path)
  const lineGeom = [(1 << 3) | 1, encZZ(50), encZZ(50), (2 << 3) | 2, encZZ(100), encZZ(20), encZZ(80), encZZ(40)];
  const trpLayer = [
    ...encStr(1, 'transportation'),
    ...encBytes(2, encFeat([0, 0], 2, lineGeom)),
    ...encStr(3, 'class'),
    ...encBytes(4, encVal('path'))
  ];
  // Hiking 'poi' layer (must be decoded with _label for Alpska Topo POIs)
  const poiLayer = [
    ...encStr(1, 'poi'),
    ...encBytes(2, encFeat([0, 0, 1, 1], 1, [(1 << 3) | 1, encZZ(10), encZZ(10)])),
    ...encStr(3, 'name'), ...encStr(3, 'subclass'),
    ...encBytes(4, encVal('Dom Rosinj')), ...encBytes(4, encVal('alpine_hut'))
  ];
  // Unused 'housenumber' layer (must be skipped)
  const houseLayer = [
    ...encStr(1, 'housenumber'),
    ...encBytes(2, encFeat([0, 0], 1, [(1 << 3) | 1, encZZ(15), encZZ(15)])),
    ...encStr(3, 'housenumber'),
    ...encBytes(4, encVal('42'))
  ];
  // Point in 'place' (Zenica)
  const placeLayer = [
    ...encStr(1, 'place'),
    ...encBytes(2, encFeat([0, 0, 1, 1], 1, [(1 << 3) | 1, encZZ(2048), encZZ(2048)])),
    ...encStr(3, 'name'), ...encStr(3, 'class'),
    ...encBytes(4, encVal('Zenica')), ...encBytes(4, encVal('city'))
  ];

  const mvt = new Uint8Array([
    ...encBytes(3, lcLayer),
    ...encBytes(3, trpLayer),
    ...encBytes(3, poiLayer),
    ...encBytes(3, houseLayer),
    ...encBytes(3, placeLayer)
  ]);

  const layers = HikeMath.decodeMvtVectorTile(mvt);
  assert.ok(layers.landcover && layers.landcover.features.length === 1);
  assert.equal(layers.landcover.features[0].props.class, 'wood');
  assert.equal(layers.landcover.features[0].rings[0].length, 8);
  assert.ok(layers.transportation && layers.transportation.features[0].props.class === 'path');
  assert.deepEqual(layers.transportation.features[0].rings[0], [50, 50, 150, 70, 230, 110]);
  assert.equal(layers.poi.features[0].props._label, 'Dom Rosinj');
  assert.equal(layers.poi.features[0].props.subclass, 'alpine_hut');
  assert.equal(layers.housenumber, undefined, 'unwanted layers must be skipped');
  assert.equal(layers.place.features[0].props._label, 'Zenica');
});

test('Complete Europe catalog covers all 48 European countries/territories without microstate false positives', () => {
  const eu = HikeMath.WORLD_OFFLINE_CATALOG.filter(c => c.cont === 'EU');
  assert.ok(eu.length >= 47, `expected at least 47 European entries, got ${eu.length}`);
  const euIds = new Set(eu.map(c => c.id));
  for (const reqId of ['BA', 'HR', 'ME', 'RS', 'SI', 'MK', 'AL', 'XK', 'AD', 'MC', 'SM', 'VA', 'LI', 'LU', 'BE', 'NL', 'EE', 'LV', 'LT', 'BY', 'MD', 'MT', 'CY', 'IS', 'FO', 'NO', 'SE', 'FI', 'UA', 'RU-EU']) {
    assert.ok(euIds.has(reqId), `Europe catalog missing ${reqId}`);
  }
  assert.equal(HikeMath.detectCountryAtPoint(59.4370, 24.7536).id, 'EE', 'Tallinn -> Estonia');
  assert.equal(HikeMath.detectCountryAtPoint(56.9496, 24.1052).id, 'LV', 'Riga -> Latvia');
  assert.equal(HikeMath.detectCountryAtPoint(54.6872, 25.2797).id, 'LT', 'Vilnius -> Lithuania');
  assert.equal(HikeMath.detectCountryAtPoint(53.9006, 27.5590).id, 'BY', 'Minsk -> Belarus');
  assert.equal(HikeMath.detectCountryAtPoint(47.0105, 28.8638).id, 'MD', 'Chisinau -> Moldova');
  assert.equal(HikeMath.detectCountryAtPoint(49.6116, 6.1319).id, 'LU', 'Luxembourg -> LU');
  assert.equal(HikeMath.detectCountryAtPoint(35.8989, 14.5146).id, 'MT', 'Valletta -> Malta');
  assert.equal(HikeMath.detectCountryAtPoint(35.1856, 33.3823).id, 'CY', 'Nicosia -> Cyprus');
  assert.equal(HikeMath.detectCountryAtPoint(42.5063, 1.5218).id, 'AD', 'Andorra la Vella -> Andorra');
  assert.equal(HikeMath.detectCountryAtPoint(55.7558, 37.6173).id, 'RU-EU', 'Moscow -> Russia EU');
  // Microstates must NOT hijack nearby major cities
  assert.equal(HikeMath.detectCountryAtPoint(41.8902, 12.4922).id, 'IT', 'Colosseum Rome -> Italy, not Vatican');
  assert.equal(HikeMath.detectCountryAtPoint(43.7102, 7.2620).id, 'FR', 'Nice -> France, not Monaco');
});

test('computeTopoRegionTileKeys and computeDeletableTopoTileKeys protect shared tiles during individual Topo region deletion', () => {
  const regA = { id: 'reg_a', layerId: 'topo', minZ: 10, maxZ: 12, bounds: [44.15, 17.85, 44.25, 17.98] };
  const regB = { id: 'reg_b', layerId: 'topo', minZ: 10, maxZ: 12, bounds: [44.20, 17.90, 44.32, 18.08] };
  const regBoth = { id: 'reg_c', layerId: 'both', minZ: 11, maxZ: 11, bounds: [43.80, 18.30, 43.90, 18.45] };

  const keysA = HikeMath.computeTopoRegionTileKeys(regA);
  const keysB = HikeMath.computeTopoRegionTileKeys(regB);
  assert.ok(keysA.length > 0 && keysA.every(k => k.startsWith('topo/')));
  const keysBoth = HikeMath.computeTopoRegionTileKeys(regBoth);
  assert.ok(keysBoth.some(k => k.startsWith('topo/')) && keysBoth.some(k => k.startsWith('street/')));

  // Deleting regA while regB remains must delete ONLY regA's non-overlapping tiles
  const setB = new Set(keysB);
  const sharedCount = keysA.filter(k => setB.has(k)).length;
  assert.ok(sharedCount > 0, 'expected overlapping zoom 10-12 tiles between adjacent regions');
  const delKeys = HikeMath.computeDeletableTopoTileKeys(regA, [regA, regB]);
  assert.equal(delKeys.length, keysA.length - sharedCount);
  assert.ok(delKeys.every(k => !setB.has(k)), 'no tile belonging to regB may be deleted');

  // Deleting regA when it is the only region deletes all its tiles
  const delAllA = HikeMath.computeDeletableTopoTileKeys(regA, [regA]);
  assert.equal(delAllA.length, keysA.length);
});

test('calcHorizonZoomFov, stepHorizonZoom, and 1800-ray high-resolution Horizon profile stay accurate and fast', () => {
  assert.deepEqual(HikeMath.calcHorizonZoomFov(84, 1), { zoom: 1, fovDeg: 84 });
  assert.deepEqual(HikeMath.calcHorizonZoomFov(84, 2), { zoom: 2, fovDeg: 42 });
  assert.deepEqual(HikeMath.calcHorizonZoomFov(84, 4), { zoom: 4, fovDeg: 21 });
  assert.deepEqual(HikeMath.calcHorizonZoomFov(84, 9), { zoom: 4, fovDeg: 21 });
  assert.deepEqual(HikeMath.calcHorizonZoomFov(84, 0.2), { zoom: 1, fovDeg: 84 });

  assert.equal(HikeMath.stepHorizonZoom(1, 1), 1.5);
  assert.equal(HikeMath.stepHorizonZoom(1.5, 1), 2);
  assert.equal(HikeMath.stepHorizonZoom(2, 1), 3);
  assert.equal(HikeMath.stepHorizonZoom(3, 1), 4);
  assert.equal(HikeMath.stepHorizonZoom(4, 1), 4);
  assert.equal(HikeMath.stepHorizonZoom(3, -1), 2);
  assert.equal(HikeMath.stepHorizonZoom(3, 0), 1);

  const t0 = Date.now();
  const prof = HikeMath.computeHorizonProfile(44.20, 17.90, 350, (lat, lng) => 450 + 700 * Math.exp(-((lat - 44.29) ** 2 + (lng - 17.92) ** 2) / 0.002), {
    numRays: 1800, eyeHeightM: 2, maxDistM: 60000
  });
  const dt = Date.now() - t0;
  assert.equal(prof.numRays, 1800);
  assert.ok(prof.skyline.length === 1800);
  assert.ok(dt < 400, `1800-ray horizon profile took too long: ${dt}ms`);
});

test('APP_THEMES provides only Alpski Dan (default) and Alpine Slate Noćni režim with safe fallback and cycling', () => {
  assert.equal(HikeMath.APP_THEMES.length, 2);
  assert.deepEqual(
    HikeMath.APP_THEMES.map(t => t.id),
    ['day', 'night']
  );
  assert.equal(HikeMath.resolveAppTheme('day').name, 'Alpski Dan');
  assert.equal(HikeMath.resolveAppTheme('night').name, 'Noćni režim');
  assert.equal(HikeMath.resolveAppTheme('night').themeColor, '#0f1419');
  assert.equal(HikeMath.resolveAppTheme('pine').id, 'day');
  assert.equal(HikeMath.resolveAppTheme('slate').id, 'day');
  assert.equal(HikeMath.resolveAppTheme('unknown').id, 'day');
  assert.equal(HikeMath.resolveAppTheme(null).id, 'day');

  assert.equal(HikeMath.nextAppTheme('day').id, 'night');
  assert.equal(HikeMath.nextAppTheme('night').id, 'day');
});

test('Celestial azimuth math (Sun, Shadow, Moon, Polaris) and sky calibration options are astronomically accurate', () => {
  // Sarajevo (43.8563N, 18.4131E): Solar noon on Dec 3, 2026 (~10:36 UTC) -> Due South (180 deg)
  const decNoon = HikeMath.calcSunPosition(43.8563, 18.4131, new Date('2026-12-03T10:36:00Z'));
  assert.ok(Math.abs(decNoon.az - 180) < 1.0, `Expected solar noon ~180°, got ${decNoon.az}`);
  assert.ok(decNoon.alt > 22 && decNoon.alt < 26, `Expected Dec noon alt ~24°, got ${decNoon.alt}`);

  // Summer morning (June 21, 06:00 UTC) -> East (~84°), afternoon (15:00 UTC) -> West (~270°)
  const junAm = HikeMath.calcSunPosition(43.8563, 18.4131, new Date('2026-06-21T06:00:00Z'));
  const junPm = HikeMath.calcSunPosition(43.8563, 18.4131, new Date('2026-06-21T15:00:00Z'));
  assert.ok(junAm.az > 75 && junAm.az < 95, `Expected morning East ~84°, got ${junAm.az}`);
  assert.ok(junPm.az > 260 && junPm.az < 280, `Expected afternoon West ~270°, got ${junPm.az}`);

  // Night (00:00 UTC) -> Sun below horizon, Polaris near 0° North with alt ≈ latitude
  const nightSky = HikeMath.getSkyCalibrationOptions(43.8563, 18.4131, new Date('2026-12-03T00:00:00Z'));
  assert.equal(nightSky.isDay, false);
  assert.ok(nightSky.opts.some(o => o.k === 'polaris'), 'Polaris must be offered at night in Northern Hemisphere');
  const pol = HikeMath.calcPolarisPosition(43.8563, 18.4131, new Date('2026-12-03T00:00:00Z'));
  assert.ok(Math.abs(HikeMath.normAngle180(pol.az)) < 2.0, `Polaris azimuth should be ~0°, got ${pol.az}`);
  assert.ok(Math.abs(pol.alt - 43.8563) < 1.5, `Polaris altitude should match latitude ~43.9°, got ${pol.alt}`);

  // High summer noon (alt > 68°) offers Shadow (180° opposite Sun)
  const highNoon = HikeMath.getSkyCalibrationOptions(43.8563, 18.4131, new Date('2026-06-21T10:48:00Z'));
  assert.equal(highNoon.isDay, true);
  assert.ok(highNoon.opts.some(o => o.k === 'shadow'), 'High summer noon must offer Shadow calibration');
  const shOpt = highNoon.opts.find(o => o.k === 'shadow');
  assert.ok(Math.abs(HikeMath.normAngle180(shOpt.az - 0)) < 2.0, 'Shadow at solar noon in Northern Hemisphere points North (0°)');
});

test('computeCompassCalibrationOffset and applyCompassHeading align an arbitrarily miscalibrated compass exactly to the Sun and track subsequent turns', () => {
  // User points phone at Sun (true azimuth 145°), but uncalibrated compass reads 290° (off by 145°!), decl = +4.8°
  const sunAz = 145.0;
  const rawSensor = 290.0;
  const decl = 4.8;
  const off = HikeMath.computeCompassCalibrationOffset({
    targetAzDeg: sunAz,
    rawHeadingDeg: rawSensor,
    declDeg: decl,
    declOn: true
  });
  const alignedHdg = HikeMath.applyCompassHeading({
    rawHeadingDeg: rawSensor,
    hdgOff: off,
    declDeg: decl,
    declOn: true
  });
  assert.ok(Math.abs(HikeMath.normAngle180(alignedHdg - sunAz)) < 0.15, `Aligned heading must equal Sun azimuth ${sunAz}°, got ${alignedHdg}`);

  // Now user rotates phone 90° clockwise (to 235° SW): raw sensor increases by 90° -> 20°
  const turnedHdg = HikeMath.applyCompassHeading({
    rawHeadingDeg: (rawSensor + 90) % 360,
    hdgOff: off,
    declDeg: decl,
    declOn: true
  });
  assert.ok(Math.abs(HikeMath.normAngle180(turnedHdg - 235.0)) < 0.15, `After 90° CW turn expected 235°, got ${turnedHdg}`);

  // Wrap-around across 0°/360° (target 5°, raw 350°, decl 0°)
  const offWrap = HikeMath.computeCompassCalibrationOffset({ targetAzDeg: 5, rawHeadingDeg: 350, declDeg: 0, declOn: false });
  assert.equal(offWrap, 15);
  assert.equal(HikeMath.applyCompassHeading({ rawHeadingDeg: 350, hdgOff: offWrap, declDeg: 0, declOn: false }), 5);
});

test('calcDeviceOrientationHeading handles flat, tilted, upright, and screen-rotated phone angles consistently', () => {
  // Flat phone pointing North (alpha=0), East (alpha=270), South (alpha=180), West (alpha=90)
  assert.ok(Math.abs(HikeMath.normAngle180(HikeMath.calcDeviceOrientationHeading({ alpha: 0, beta: 0, gamma: 0 }) - 0)) < 0.5);
  assert.ok(Math.abs(HikeMath.normAngle180(HikeMath.calcDeviceOrientationHeading({ alpha: 270, beta: 0, gamma: 0 }) - 90)) < 0.5);
  assert.ok(Math.abs(HikeMath.normAngle180(HikeMath.calcDeviceOrientationHeading({ alpha: 180, beta: 0, gamma: 0 }) - 180)) < 0.5);
  assert.ok(Math.abs(HikeMath.normAngle180(HikeMath.calcDeviceOrientationHeading({ alpha: 90, beta: 0, gamma: 0 }) - 270)) < 0.5);
  // Tilted 45° and upright 90° still point East when alpha=270, gamma=0
  assert.ok(Math.abs(HikeMath.normAngle180(HikeMath.calcDeviceOrientationHeading({ alpha: 270, beta: 45, gamma: 0 }) - 90)) < 0.5);
  assert.ok(Math.abs(HikeMath.normAngle180(HikeMath.calcDeviceOrientationHeading({ alpha: 270, beta: 90, gamma: 0 }) - 90)) < 0.5);
  // Null alpha returns null safely
  assert.equal(HikeMath.calcDeviceOrientationHeading({ alpha: null, beta: 0, gamma: 0 }), null);
});

test('Faulty phone compass with persistent +25°/-30° bias aligns accurately via Sun, Shadow, Moon, and Polaris across all directions', () => {
  const lat = 43.8563, lng = 18.4131, decl = 4.9;
  const dtDay = new Date('2026-12-03T11:30:00Z');
  const dtNight = new Date('2026-12-03T22:00:00Z');
  const targets = [
    { name: 'Sun', az: HikeMath.calcSunPosition(lat, lng, dtDay).az, bias: +25 },
    { name: 'Shadow', az: HikeMath.normAngle360(HikeMath.calcSunPosition(lat, lng, dtDay).az + 180), bias: -30 },
    { name: 'Moon', az: HikeMath.calcMoonPosition(lat, lng, dtNight).az, bias: +28 },
    { name: 'Polaris', az: HikeMath.calcPolarisPosition(lat, lng, dtNight).az, bias: -22 }
  ];

  for (const tc of targets) {
    // Faulty magnetometer always reads trueHeading + bias (ignoring declination)
    const rawWhenAimingAtTarget = HikeMath.normAngle360(tc.az + tc.bias);
    const off = HikeMath.computeCompassCalibrationOffset({
      targetAzDeg: tc.az,
      rawHeadingDeg: rawWhenAimingAtTarget,
      declDeg: decl,
      declOn: true
    });
    // Now user turns phone to face every cardinal & intercardinal direction (0°, 45°, 90°, ..., 315°)
    for (let trueDir = 0; trueDir < 360; trueDir += 45) {
      const faultyRaw = HikeMath.normAngle360(trueDir + tc.bias);
      const corrected = HikeMath.applyCompassHeading({
        rawHeadingDeg: faultyRaw,
        hdgOff: off,
        declDeg: decl,
        declOn: true
      });
      const err = Math.abs(HikeMath.normAngle180(corrected - trueDir));
      assert.ok(err < 0.15, `${tc.name} (bias ${tc.bias}°): facing ${trueDir}° yielded ${corrected}° (err ${err}°)`);
    }
  }
});

test('shouldRestartGpsWatch recovers frozen iOS PWA GPS on resume, timeout, and stale watchdog while honoring cooldown & permission denial', () => {
  assert.equal(HikeMath.shouldRestartGpsWatch({
    watchActive: true, permissionDenied: false, isVisible: true,
    reason: 'resume', wasHidden: true, lastPosAt: 99000, lastStartAt: 50000, lastRestartAt: 0, nowMs: 100000
  }), true);

  assert.equal(HikeMath.shouldRestartGpsWatch({
    watchActive: true, permissionDenied: false, isVisible: true,
    reason: 'resume', wasHidden: true, lastPosAt: 99000, lastStartAt: 50000, lastRestartAt: 96000, nowMs: 100000
  }), false);

  assert.equal(HikeMath.shouldRestartGpsWatch({
    watchActive: true, permissionDenied: true, isVisible: true,
    reason: 'resume', wasHidden: true, nowMs: 100000
  }), false);
  assert.equal(HikeMath.shouldRestartGpsWatch({
    watchActive: false, permissionDenied: false, isVisible: true,
    reason: 'watchdog', lastPosAt: 50000, nowMs: 100000
  }), false);
  assert.equal(HikeMath.shouldRestartGpsWatch({
    watchActive: true, permissionDenied: false, isVisible: false,
    reason: 'watchdog', lastPosAt: 50000, nowMs: 100000
  }), false);

  assert.equal(HikeMath.shouldRestartGpsWatch({
    watchActive: true, isVisible: true, reason: 'watchdog',
    lastPosAt: 90000, lastStartAt: 50000, lastRestartAt: 0, nowMs: 100000
  }), false);
  assert.equal(HikeMath.shouldRestartGpsWatch({
    watchActive: true, isVisible: true, reason: 'watchdog',
    lastPosAt: 84000, lastStartAt: 50000, lastRestartAt: 0, nowMs: 100000
  }), true);

  assert.equal(HikeMath.shouldRestartGpsWatch({
    watchActive: true, isVisible: true, reason: 'timeout',
    lastPosAt: 0, lastStartAt: 80000, lastRestartAt: 0, nowMs: 100000
  }), true);
});

test('getTrailReturnPointer switches to compass pointer when off-trail red line appears and restores turn-by-turn on return', () => {
  const onTrail = HikeMath.getTrailReturnPointer({
    navProfile: 'trail', atEnd: false, offDistM: 12,
    bearingToTrailDeg: 90, headingDeg: 0, headingFresh: true, prevRotDeg: 0
  });
  assert.equal(onTrail.active, false);

  const offTrail = HikeMath.getTrailReturnPointer({
    navProfile: 'trail', atEnd: false, offDistM: 38,
    bearingToTrailDeg: 90, headingDeg: 30, headingFresh: true, prevRotDeg: 0
  });
  assert.equal(offTrail.active, true);
  assert.equal(offTrail.rotDeg, 60);
  assert.equal(offTrail.distM, 38);

  const wrapped = HikeMath.getTrailReturnPointer({
    navProfile: 'trail', atEnd: false, offDistM: 38,
    bearingToTrailDeg: 10, headingDeg: 0, headingFresh: true, prevRotDeg: 350
  });
  assert.equal(wrapped.active, true);
  assert.equal(wrapped.rotDeg, 370);

  const noHdg = HikeMath.getTrailReturnPointer({
    navProfile: 'trail', atEnd: false, offDistM: 25,
    bearingToTrailDeg: 215, headingDeg: 90, headingFresh: false, prevRotDeg: 0
  });
  assert.equal(noHdg.active, true);
  assert.equal(HikeMath.normAngle360(noHdg.rotDeg), 215);

  const backOnTrail = HikeMath.getTrailReturnPointer({
    navProfile: 'trail', atEnd: false, offDistM: 8,
    bearingToTrailDeg: 90, headingDeg: 30, headingFresh: true, prevRotDeg: 60
  });
  assert.equal(backOnTrail.active, false);

  assert.equal(HikeMath.getTrailReturnPointer({
    navProfile: 'foot', atEnd: false, offDistM: 60,
    bearingToTrailDeg: 90, headingDeg: 0, headingFresh: true
  }).active, false);
  assert.equal(HikeMath.getTrailReturnPointer({
    navProfile: 'car', atEnd: false, offDistM: 60,
    bearingToTrailDeg: 90, headingDeg: 0, headingFresh: true
  }).active, false);
  assert.equal(HikeMath.getTrailReturnPointer({
    navProfile: 'trail', atEnd: true, offDistM: 28,
    bearingToTrailDeg: 90, headingDeg: 0, headingFresh: true
  }).active, false);
});

test('Alpska Topo relief math: hypsometric ramp, NW hillshade + slope darkening, 20m/100m contours, and POI classification', () => {
  // 1) Nonlinear 0–8,850 m hypsometric palette + 1D LUT (day & night, plus legacy numeric fallback)
  assert.equal(HikeMath.ALPTOPO_RELIEF_MAX_M, 8850);
  const dayLut = HikeMath.getAlpTopoHypsometricLut('day');
  assert.ok(dayLut instanceof Uint8Array && dayLut.length === 886 * 3);
  assert.deepEqual(HikeMath.alpTopoHypsometricRgb(0), [217, 230, 205]);
  assert.deepEqual(HikeMath.alpTopoHypsometricRgb(1000), [244, 238, 215]);
  assert.deepEqual(HikeMath.alpTopoHypsometricRgb(1450), [239, 227, 196]);
  assert.deepEqual(HikeMath.alpTopoHypsometricRgb(2500), [220, 212, 197]);
  assert.deepEqual(HikeMath.alpTopoHypsometricRgb(4200), [227, 234, 241]);
  assert.deepEqual(HikeMath.alpTopoHypsometricRgb(5500), [238, 244, 249]);
  assert.deepEqual(HikeMath.alpTopoHypsometricRgb(8850), [248, 251, 255]);
  assert.deepEqual(HikeMath.alpTopoHypsometricRgb(1200, 0, 2400), HikeMath.alpTopoHypsometricRgb(1200));
  const nightZero = HikeMath.alpTopoHypsometricRgb(0, 'night');
  const nightPeak = HikeMath.alpTopoHypsometricRgb(8850, 'night');
  assert.ok(nightZero[0] < 40 && nightPeak[2] > nightPeak[0], 'Night palette must stay low-glare and cool-tinted at high peaks');

  // 2) Relief RGBA: NW 315° warm-sunlit vs SE cool-alpine shadow at mid & high altitude + DEM cliffs + border parity
  const W = 5, H = 5;
  const nwSlope = new Float32Array(W * H); // higher to SE -> faces NW (lit)
  const seSlope = new Float32Array(W * H); // higher to NW -> faces SE (shadowed)
  const flat1500 = new Float32Array(W * H);
  const cliff1500 = new Float32Array(W * H);
  const highNw = new Float32Array(W * H);
  const highSe = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      nwSlope[idx] = 1500 + (x + y) * 18;
      seSlope[idx] = 1500 + ((W - 1 - x) + (H - 1 - y)) * 18;
      flat1500[idx] = 1500;
      // > 55° slope on 20 m cells (dz = 32 m per cell)
      cliff1500[idx] = 1500 + (x + y) * 32;
      highNw[idx] = 5500 + (x + y) * 18;
      highSe[idx] = 5500 + ((W - 1 - x) + (H - 1 - y)) * 18;
    }
  }
  const rgbaLit = HikeMath.computeAlpTopoReliefRgba(nwSlope, W, H, 20);
  const rgbaShd = HikeMath.computeAlpTopoReliefRgba(seSlope, W, H, 20);
  const rgbaFlat = HikeMath.computeAlpTopoReliefRgba(flat1500, W, H, 20);
  const rgbaCliff = HikeMath.computeAlpTopoReliefRgba(cliff1500, W, H, 20);
  const rgbaHighLit = HikeMath.computeAlpTopoReliefRgba(highNw, W, H, 20);
  const rgbaHighShd = HikeMath.computeAlpTopoReliefRgba(highSe, W, H, 20);
  const cIdx = (2 * W + 2) * 4;
  const lumLit = rgbaLit[cIdx] + rgbaLit[cIdx + 1] + rgbaLit[cIdx + 2];
  const lumShd = rgbaShd[cIdx] + rgbaShd[cIdx + 1] + rgbaShd[cIdx + 2];
  assert.ok(lumLit > lumShd + 40, `Expected NW-facing slope (${lumLit}) brighter than SE-facing shadow (${lumShd})`);
  assert.equal(rgbaLit[cIdx + 3], 255);

  // Automatic DEM cliffs (> 45°): markedly darker mineral slate than flat terrain at identical elevation
  const lumFlat = rgbaFlat[cIdx] + rgbaFlat[cIdx + 1] + rgbaFlat[cIdx + 2];
  const lumCliff = rgbaCliff[cIdx] + rgbaCliff[cIdx + 1] + rgbaCliff[cIdx + 2];
  assert.ok(lumCliff < lumFlat - 45, `Expected >45° cliff (${lumCliff}) markedly darker than flat terrain (${lumFlat})`);

  // High-alpine 5500 m snow peak: strong contrast and cool alpine shadow (B > R)
  const lumHighLit = rgbaHighLit[cIdx] + rgbaHighLit[cIdx + 1] + rgbaHighLit[cIdx + 2];
  const lumHighShd = rgbaHighShd[cIdx] + rgbaHighShd[cIdx + 1] + rgbaHighShd[cIdx + 2];
  assert.ok(lumHighLit > lumHighShd + 45, `Expected 5500m NW peak (${lumHighLit}) brighter than SE shadow (${lumHighShd})`);
  assert.ok(rgbaHighShd[cIdx + 2] > rgbaHighShd[cIdx], 'High-alpine SE shadow must shift cool (B > R)');

  // Unpadded tile border parity: uniform linear slope must have zero 1px tile-seam drop at edges
  const uniformSlope = new Float32Array(9 * 9);
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 9; x++) uniformSlope[y * 9 + x] = 2000 + x * 14 + y * 14;
  }
  const rgbaUni = HikeMath.computeAlpTopoReliefRgba(uniformSlope, 9, 9, 20);
  const inner = (4 * 9 + 4) * 4;
  for (const [bx, by] of [[0, 4], [8, 4], [4, 0], [4, 8]]) {
    const bi = (by * 9 + bx) * 4;
    const diff = Math.abs(rgbaUni[bi] - rgbaUni[inner]) + Math.abs(rgbaUni[bi + 1] - rgbaUni[inner + 1]) + Math.abs(rgbaUni[bi + 2] - rgbaUni[inner + 2]);
    assert.ok(diff <= 14, `Expected unpadded border (${bx},${by}) to match interior slope without seam drop, got diff=${diff}`);
  }

  // 3) Marching Squares contours extract exact 20m minor & 100m major index lines + labels
  const cols = 11, rows = 11;
  const ramp = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      ramp[y * cols + x] = 1550 + x * 12; // 1550m .. 1670m -> crosses 1560, 1580, 1600 (major!), 1620, 1640, 1660
    }
  }
  const cnt = HikeMath.extractDemContours(ramp, cols, rows, 20, 100);
  assert.ok(cnt.minor.length > 0, 'Expected 20m minor contour segments');
  assert.ok(cnt.major.length > 0, 'Expected 100m index contour segments');
  assert.ok(cnt.labels.some(l => l.elev === 1600), 'Expected 1600m index contour label');

  // 4) POI classifier maps alpine hiking categories cleanly and prioritizes izvor & putokaz
  assert.equal(HikeMath.classifyAlpTopoPoi({ subclass: 'alpine_hut' }).key, 'planinarski_dom');
  assert.equal(HikeMath.classifyAlpTopoPoi({ subclass: 'shelter' }).key, 'planinarska_koliba');
  assert.equal(HikeMath.classifyAlpTopoPoi({ subclass: 'camp_site' }).key, 'kamp');
  assert.equal(HikeMath.classifyAlpTopoPoi({ subclass: 'viewpoint' }).key, 'vidikovac');
  const izvor = HikeMath.classifyAlpTopoPoi({ class: 'drinking_water', subclass: 'drinking_water' });
  assert.equal(izvor.key, 'izvor');
  assert.ok(izvor.rank >= 4);
  const putokaz = HikeMath.classifyAlpTopoPoi({ class: 'information', subclass: 'guidepost' });
  assert.equal(putokaz.key, 'putokaz');
  assert.ok(putokaz.rank >= 4);
  assert.equal(HikeMath.classifyAlpTopoPoi({ subclass: 'waterfall' }).key, 'vodopad');
  assert.equal(HikeMath.classifyAlpTopoPoi({ subclass: 'unknown_thing' }), null);

  // 5) Road/track/trail classifier separates hiking trails, makadam (including unpaved minor), paved asphalt & urban footways
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'path', subclass: 'path' }), 'trail');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'path', subclass: 'footway', surface: 'unpaved' }), 'trail');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'path', subclass: 'footway', surface: 'paved' }), 'footway');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'path', subclass: 'pedestrian' }), 'footway');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'path', subclass: 'platform' }), null);
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'track' }), 'track');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'minor', surface: 'unpaved' }), 'track');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'secondary', surface: 'unpaved' }), 'track');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'minor', surface: 'paved' }), 'local');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'secondary', surface: 'paved' }), 'secondary');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'primary' }), 'primary');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'motorway' }), 'motorway');
  assert.equal(HikeMath.classifyAlpTopoRoad({ class: 'aerialway' }), 'aerialway');

  // 6) Visible LineString anchor locates elongated lake labels inside the tile even when endpoints sit in MVT buffer
  const lakeLine = [[5328, -48, 3200, 1200, 1800, 2200, -400, 3600]];
  const anc = HikeMath.pickVisibleLineLabelAnchor(lakeLine, 4096, 1, 0, 0, 256, 14);
  assert.ok(anc && anc.x >= 14 && anc.x <= 242 && anc.y >= 14 && anc.y <= 242);
});

test('Alpska Topo zoom typography: monotonic scaling across fractional zooms, Cities/Villages > Peaks, zero peaks at >=10km scale, and single centered lake label', () => {
  const zooms = [7, 8, 9, 9.5, 10, 10.7, 11.5, 12.3, 13, 13.85, 14.2, 15, 16, 17, 18];
  const keys = ['cityPx', 'townPx', 'villagePx', 'hamletPx', 'lakePx', 'peakTier1Px', 'peakTier2Px', 'poiMajorPx', 'poiMinorPx', 'cityDotR', 'villageDotR', 'poiMajorIcon'];
  let prev = null;
  for (const z of zooms) {
    const sc = HikeMath.calcScaleBar(43.85, z, 90);
    const st = HikeMath.getAlpTopoZoomStyle(z, sc.meters);

    // 1) Strict typographic hierarchy at EVERY zoom: City > Town > Village > Hamlet > Peak1 > Peak2
    assert.ok(st.cityPx > st.townPx, `z=${z}: city (${st.cityPx}) > town (${st.townPx})`);
    assert.ok(st.townPx > st.villagePx, `z=${z}: town (${st.townPx}) > village (${st.villagePx})`);
    assert.ok(st.villagePx > st.hamletPx, `z=${z}: village (${st.villagePx}) > hamlet (${st.hamletPx})`);
    assert.ok(st.hamletPx > st.peakTier1Px, `z=${z}: hamlet (${st.hamletPx}) > peakTier1 (${st.peakTier1Px})`);
    assert.ok(st.peakTier1Px > st.peakTier2Px, `z=${z}: peakTier1 (${st.peakTier1Px}) > peakTier2 (${st.peakTier2Px})`);

    // 2) Monotonic growth across zooms (NEVER shrinks when zooming in, even across 13.85 -> 14.2!)
    if (prev) {
      for (const k of keys) {
        assert.ok(st[k] >= prev[k], `z=${z}: expected ${k} (${st[k]}) >= prev (${prev[k]})`);
      }
    }
    prev = st;

    // 3) Strict scale visibility tiers:
    //    - Peaks ONLY up to 2 km scale (sc.meters <= 2000)
    //    - Villages ONLY up to 5 km scale (sc.meters <= 5000)
    //    - > 5 km scale: ONLY cities (+ major towns at 10 km), NO villages, hamlets, peaks, or POIs
    if (sc.meters > 2000) {
      assert.equal(st.showPeaks, false, `Expected no peaks at ${sc.label} (z=${z})`);
      assert.equal(st.peakTier, 0);
    } else {
      assert.equal(st.showPeaks, true, `Expected peaks visible at ${sc.label} (z=${z})`);
      assert.ok(st.peakTier >= 1);
    }
    if (sc.meters > 5000) {
      assert.equal(st.showVillages, false, `Expected no villages at ${sc.label} (z=${z})`);
      assert.equal(st.showHamlets, false, `Expected no hamlets at ${sc.label} (z=${z})`);
      assert.equal(st.showPois, false, `Expected no POIs at ${sc.label} (z=${z})`);
    } else {
      assert.equal(st.showVillages, true, `Expected villages visible at ${sc.label} (z=${z})`);
    }
    if (sc.meters > 1000) {
      assert.equal(st.showHamlets, false, `Expected no hamlets/suburbs clutter at ${sc.label} (z=${z})`);
      assert.equal(st.showPois, false, `Expected no POIs at ${sc.label} (z=${z})`);
    }
    if (sc.meters <= 500) {
      assert.ok(st.poiMajorIcon >= 24, `Expected larger major POI icons (>=24px) at ${sc.label}, got ${st.poiMajorIcon}`);
      assert.ok(st.poiMedIcon >= 20, `Expected larger medium POI icons (>=20px) at ${sc.label}, got ${st.poiMedIcon}`);
      assert.ok(st.poiMinorIcon >= 16.5, `Expected larger minor POI icons (>=16.5px) at ${sc.label}, got ${st.poiMinorIcon}`);
    }
    if (sc.meters >= 1000) {
      assert.equal(st.showContourLabels, false, `Expected no contour labels at ${sc.label} (z=${z})`);
    }
  }

  // 2b) Reduced light typography check (calm, readable, never bulky)
  const st14 = HikeMath.getAlpTopoZoomStyle(14, 500);
  assert.ok(st14.cityPx >= 17 && st14.cityPx <= 22, `Expected refined light city font (17..22px) at z=14, got ${st14.cityPx}`);
  assert.ok(st14.townPx >= 14 && st14.townPx <= 19, `Expected refined light town font (14..19px) at z=14, got ${st14.townPx}`);
  assert.ok(st14.villagePx >= 12 && st14.villagePx <= 16, `Expected refined light village font (12..16px) at z=14, got ${st14.villagePx}`);
  assert.ok(st14.peakTier1Px >= 10.5 && st14.peakTier1Px <= 14, `Expected refined light peak font (10.5..14px) at z=14, got ${st14.peakTier1Px}`);
  assert.ok(st14.peakTier2Px >= 9.5 && st14.peakTier2Px <= 12.5, `Expected refined light minor peak font (9.5..12.5px) at z=14, got ${st14.peakTier2Px}`);

  // 3b) Contours are barely noticeable from 2 km outwards (z <= 12), gently visible at 1 km (z=13), and crisp at <= 500 m (z >= 14)
  for (const tz of [11, 12]) {
    const sc = HikeMath.calcScaleBar(43.85, tz, 90);
    const cs = HikeMath.getAlpTopoContourStyle(tz, sc.meters);
    assert.equal(cs.enabled, true);
    assert.equal(cs.intervalM, 100, `z=${tz} (${sc.label}) should skip 20m minor contours`);
    assert.equal(cs.minorAlpha, 0);
    assert.ok(cs.majorAlpha > 0 && cs.majorAlpha <= 0.16, `z=${tz} (${sc.label}) majorAlpha=${cs.majorAlpha} should be barely noticeable`);
    assert.ok(cs.majorWidth <= 0.5, `z=${tz} (${sc.label}) majorWidth=${cs.majorWidth} should be whisper-thin`);
  }
  {
    const sc1 = HikeMath.calcScaleBar(43.85, 13, 90);
    const cs1 = HikeMath.getAlpTopoContourStyle(13, sc1.meters);
    assert.equal(cs1.enabled, true);
    assert.equal(cs1.intervalM, 20);
    assert.ok(cs1.minorAlpha >= 0.25 && cs1.minorAlpha < 0.55, `1 km minorAlpha=${cs1.minorAlpha} should be gently visible`);
    assert.ok(cs1.majorAlpha >= 0.45 && cs1.majorAlpha < 0.75, `1 km majorAlpha=${cs1.majorAlpha} should be clearly visible yet softer than 500m`);
  }
  for (const tz of [14, 15, 16]) {
    const sc = HikeMath.calcScaleBar(43.85, tz, 90);
    const cs = HikeMath.getAlpTopoContourStyle(tz, sc.meters);
    assert.equal(cs.enabled, true);
    assert.equal(cs.intervalM, 20);
    assert.ok(cs.minorAlpha >= 0.7 && cs.majorAlpha >= 0.85);
  }
  assert.equal(HikeMath.getAlpTopoContourStyle(10, 5000).enabled, false);

  // 4) Single centered lake label across multi-tile samples (Blidinje) and curved reservoir medoid (stays on water!)
  const blidinjeSamples = [
    { x: 40, y: 310 }, { x: 110, y: 290 }, { x: 185, y: 270 }, { x: 186, y: 270 },
    { x: 260, y: 250 }, { x: 330, y: 230 }
  ];
  const ctr = HikeMath.computeLakeCenterLabel(blidinjeSamples);
  assert.ok(ctr && ctr.x >= 180 && ctr.x <= 265 && ctr.y >= 245 && ctr.y <= 275);

  // Curved C-shaped reservoir: geometric mean is on dry land (160, 200), medoid snaps onto the curved water apex (100, 200)
  const curvedLake = [
    { x: 220, y: 100 }, { x: 120, y: 140 }, { x: 100, y: 200 }, { x: 120, y: 260 }, { x: 220, y: 300 }
  ];
  const curvedCtr = HikeMath.computeLakeCenterLabel(curvedLake);
  assert.deepEqual(curvedCtr, { x: 100, y: 200 });

  // 5) Viewport feature deduplication drops MVT tile-buffer duplicates within radius while preserving distinct peaks
  const deduped = HikeMath.dedupeViewportFeatures([
    { dedupeKey: 'pk:pločno', x: 150, y: 200, nm: 'Pločno' },
    { dedupeKey: 'pk:pločno', x: 152, y: 201, nm: 'Pločno' }, // tile buffer duplicate -> drop
    { dedupeKey: 'pk:kapci', x: 156, y: 205, nm: 'Kapci' },    // different key -> keep
    { dedupeKey: 'pk:pločno', x: 300, y: 200, nm: 'Pločno' }  // far away -> keep
  ], 18);
  assert.equal(deduped.length, 3);

  // 6) Scale-based highest-peak filter: ZERO peaks > 2 km (5km/10km), dominant summits at 2km/1km, all at <=500m
  const samplePeaks = [
    { nm: 'Mala Kapa', eleNum: 897, rank: 1, x: 100, y: 100 },
    { nm: 'Vidikovac', eleNum: 1169, rank: 2, x: 130, y: 120 },
    { nm: 'Bijela stijena', eleNum: 1428, rank: 2, x: 150, y: 140 },
    { nm: 'Trebević', eleNum: 1627, rank: 3, x: 160, y: 150 },
    { nm: 'Bjelašnica', eleNum: 2067, rank: 1, x: 320, y: 260 },
    { nm: '', eleNum: 1990, rank: 4, x: 330, y: 265 }
  ];
  assert.equal(HikeMath.filterAlpTopoPeaksByScale(samplePeaks, 10000).length, 0);
  assert.equal(HikeMath.filterAlpTopoPeaksByScale(samplePeaks, 5000).length, 0);
  const at2km = HikeMath.filterAlpTopoPeaksByScale(samplePeaks, 2000);
  assert.deepEqual(at2km.map(p => p.nm), ['Bjelašnica', 'Trebević']); // Bijela stijena suppressed by taller Trebević within 100px
  const at1km = HikeMath.filterAlpTopoPeaksByScale(samplePeaks, 1000);
  assert.ok(at1km.some(p => p.nm === 'Trebević') && !at1km.some(p => p.nm === ''));
  const at200m = HikeMath.filterAlpTopoPeaksByScale(samplePeaks, 200);
  assert.ok(at200m.some(p => p.nm === 'Mala Kapa') && at200m.some(p => p.nm === 'Vidikovac'));

  // 6b) Strict place tiering & spatial thinning: >5km cities only, <=5km adds airy villages, <=1km adds hamlets
  const samplePlaces = [
    { cls: 'city', lbl: 'Sarajevo', rank: 1, x: 200, y: 200, dedupeKey: 'pl:sarajevo' },
    { cls: 'town', lbl: 'Pale', rank: 5, x: 360, y: 210, dedupeKey: 'pl:pale' },
    { cls: 'village', lbl: 'Hreša', rank: 10, x: 300, y: 75, dedupeKey: 'pl:hreša' },
    { cls: 'village', lbl: 'Hreša', rank: 12, x: 325, y: 82, dedupeKey: 'pl:hreša' }, // duplicate twin node -> drop
    { cls: 'village', lbl: 'Bulozi', rank: 14, x: 325, y: 95, dedupeKey: 'pl:bulozi' }, // too close to Hreša at 5km/2km -> thin
    { cls: 'village', lbl: 'Nahorevo', rank: 11, x: 100, y: 60, dedupeKey: 'pl:nahorevo' },
    { cls: 'suburb', lbl: 'Breka', rank: 15, x: 240, y: 170, dedupeKey: 'pl:breka' },
    { cls: 'hamlet', lbl: 'Karaula', rank: 18, x: 420, y: 100, dedupeKey: 'pl:karaula' },
    { cls: 'locality', lbl: 'Ravne', rank: 20, x: 480, y: 300, dedupeKey: 'pl:ravne' }
  ];
  const pl20km = HikeMath.filterAlpTopoPlacesByScale(samplePlaces, 20000);
  assert.deepEqual(pl20km.map(p => p.lbl), ['Sarajevo']);
  const pl10km = HikeMath.filterAlpTopoPlacesByScale(samplePlaces, 10000);
  assert.deepEqual(pl10km.map(p => p.lbl), ['Sarajevo', 'Pale']);
  const pl5km = HikeMath.filterAlpTopoPlacesByScale(samplePlaces, 5000);
  assert.ok(pl5km.some(p => p.lbl === 'Hreša') && pl5km.some(p => p.lbl === 'Nahorevo'));
  assert.equal(pl5km.filter(p => p.lbl === 'Hreša').length, 1); // zero duplicate twin names
  assert.ok(!pl5km.some(p => p.lbl === 'Breka' || p.lbl === 'Karaula' || p.lbl === 'Ravne'));
  const pl2km = HikeMath.filterAlpTopoPlacesByScale(samplePlaces, 2000);
  assert.ok(!pl2km.some(p => p.lbl === 'Breka' || p.lbl === 'Karaula' || p.lbl === 'Bulozi'));
  const pl1km = HikeMath.filterAlpTopoPlacesByScale(samplePlaces, 1000);
  assert.ok(pl1km.some(p => p.lbl === 'Karaula') && !pl1km.some(p => p.lbl === 'Ravne'));
  const pl200m = HikeMath.filterAlpTopoPlacesByScale(samplePlaces, 200);
  assert.ok(pl200m.some(p => p.lbl === 'Ravne'));

  // 7) Fixed geographic lake anchor never drifts when edge tiles unload during map panning
  const fullBlidinje = [
    { lat: 43.600, lon: 17.480, isPoint: false },
    { lat: 43.608, lon: 17.495, isPoint: false },
    { lat: 43.616, lon: 17.510, isPoint: false }
  ];
  const locked = HikeMath.computeFixedLakeAnchor(fullBlidinje, null);
  assert.ok(locked && Math.abs(locked.lat - 43.608) < 0.002 && Math.abs(locked.lon - 17.495) < 0.002);
  // Pan map so only eastern half remains loaded -> anchor MUST stay locked at the true center!
  const pannedHalf = [
    { lat: 43.612, lon: 17.503, isPoint: false },
    { lat: 43.616, lon: 17.510, isPoint: false }
  ];
  const afterPan = HikeMath.computeFixedLakeAnchor(pannedHalf, locked);
  assert.deepEqual(afterPan, locked);

  // 8) Expanded POI classification catches mosques/churches, aerialway stations, caves, and unnamed-dot suppression
  assert.equal(HikeMath.classifyAlpTopoPoi({ class: 'place_of_worship', subclass: 'muslim' })?.key, 'znamenitost');
  assert.equal(HikeMath.classifyAlpTopoPoi({ class: 'aerialway', subclass: 'station' })?.key, 'zicara');
  assert.equal(HikeMath.classifyAlpTopoPoi({ class: 'restaurant', subclass: 'restaurant' })?.showWhenUnnamed, false);
  assert.equal(HikeMath.classifyAlpTopoPoi({ class: 'drinking_water', subclass: 'drinking_water' })?.showWhenUnnamed, true);

  // 9) Per-slot viewport vector resolution keeps 100% coverage during partial zoom loads + builds 1-tile prefetch ring
  const cacheKeys = new Set(['14/9032/5968', '13/4516/2984']);
  const slots = HikeMath.resolveViewportVectorSlots(9032, 9033, 5968, 5969, 14, k => cacheKeys.has(k));
  assert.ok(slots.tiles.some(t => t.key === '14/9032/5968' && !t.isFallback), 'Loaded z=14 tile renders directly');
  assert.ok(slots.tiles.some(t => t.key === '13/4516/2984' && t.isFallback), 'Missing sibling z=14 slots fall back to cached z=13 parent instead of blanking screen');
  assert.equal(slots.missing.length, 3, '3 unloaded visible z=14 tiles queued for immediate fetch');
  assert.equal(slots.prefetch.length, 12, '1-tile border ring around 2x2 viewport queues 12 prefetch tiles');
});

test('3D Terrain Relief math: free-mode-only gate, two-finger tilt vs pinch classifier, gimbal-free projection, and camera step', () => {
  // 1) Free-mode-only predicate allows strictly clean map browsing and blocks nav, recording, tools, and overlays
  const clean = {
    navActive: false, recActive: false, mode: null, pickCb: false, markMode: false,
    objPick: false, calOn: false, radOn: false, wxOn: false,
    menuOpen: false, searchOpen: false, sheetOpen: false, dockOpen: false,
    horizOpen: false, offOpen: false
  };
  assert.equal(HikeMath.isTerrain3dFreeMode(clean), true);
  assert.equal(HikeMath.isTerrain3dFreeMode({ ...clean, navActive: true }), false);
  assert.equal(HikeMath.isTerrain3dFreeMode({ ...clean, recActive: true }), false);
  assert.equal(HikeMath.isTerrain3dFreeMode({ ...clean, mode: 'route' }), false);
  assert.equal(HikeMath.isTerrain3dFreeMode({ ...clean, menuOpen: true }), false);
  assert.equal(HikeMath.isTerrain3dFreeMode({ ...clean, searchOpen: true }), false);
  assert.equal(HikeMath.isTerrain3dFreeMode({ ...clean, horizOpen: true }), false);
  assert.equal(HikeMath.isTerrain3dFreeMode({ ...clean, offOpen: true }), false);
  assert.equal(HikeMath.isTerrain3dFreeMode({ ...clean, calOn: true }), false);

  // 2) Two-finger gesture classifier: parallel vertical drag (including natural slight finger drift) => tilt, deliberate spread/pinch => pinch
  const tiltUp = HikeMath.classifyTwoFingerGesture(
    { x: 140, y: 400 }, { x: 240, y: 405 },
    { x: 142, y: 365 }, { x: 241, y: 368 }
  );
  assert.equal(tiltUp.kind, 'tilt');
  assert.ok(tiltUp.avgDy < -30);

  // Natural mobile upward swipe with ~12% finger spread and slight tilt still classifies as tilt
  const naturalTiltUp = HikeMath.classifyTwoFingerGesture(
    { x: 140, y: 420 }, { x: 240, y: 425 },
    { x: 134, y: 385 }, { x: 246, y: 392 }
  );
  assert.equal(naturalTiltUp.kind, 'tilt');
  assert.ok(naturalTiltUp.avgDy < -30);

  const pinchZoom = HikeMath.classifyTwoFingerGesture(
    { x: 160, y: 400 }, { x: 220, y: 400 },
    { x: 120, y: 390 }, { x: 260, y: 390 }
  );
  assert.equal(pinchZoom.kind, 'pinch');
  assert.ok(pinchZoom.distRatio > 1.8);

  const tinyJitter = HikeMath.classifyTwoFingerGesture(
    { x: 160, y: 400 }, { x: 220, y: 400 },
    { x: 161, y: 396 }, { x: 221, y: 396 }
  );
  assert.equal(tinyJitter.kind, 'undecided');

  // 3) Gimbal-free camera projection: target projects to exact center, North peak projects above center when facing North
  const matNorth = HikeMath.calcTerrain3dCameraMatrices(
    { lat: 43.82, lon: 18.46, zoom: 13, pitchDeg: 52, bearingDeg: 0, targetX: 0, targetY: 900, targetZ: 0 },
    { width: 1000, height: 800, fovDeg: 46 }
  );
  const centerProj = HikeMath.projectWorldTo3dScreen(0, 900, 0, matNorth.viewProj, 1000, 800);
  assert.equal(centerProj.visible, true);
  assert.ok(Math.abs(centerProj.x - 500) < 1 && Math.abs(centerProj.y - 400) < 1, 'target must project to screen center');

  const northSummit = HikeMath.projectWorldTo3dScreen(0, 1627, -2000, matNorth.viewProj, 1000, 800);
  const eastPoint = HikeMath.projectWorldTo3dScreen(1500, 900, 0, matNorth.viewProj, 1000, 800);
  assert.equal(northSummit.visible, true);
  assert.ok(northSummit.y < 360, 'north summit must appear in upper half when facing North');
  assert.ok(eastPoint.x > 550, 'east point must appear to the right when facing North');

  // Zero gimbal lock at pitch = 0 deg
  const matTopDown = HikeMath.calcTerrain3dCameraMatrices(
    { lat: 43.82, lon: 18.46, zoom: 13, pitchDeg: 0, bearingDeg: 0, targetX: 0, targetY: 0, targetZ: 0 },
    { width: 800, height: 600, fovDeg: 46 }
  );
  const tdCenter = HikeMath.projectWorldTo3dScreen(0, 0, 0, matTopDown.viewProj, 800, 600);
  assert.equal(tdCenter.visible, true);
  assert.ok(Math.abs(tdCenter.x - 400) < 1 && Math.abs(tdCenter.y - 300) < 1);

  // 4) Camera step clamps pitch, rotates bearing, pans north when dragging down, and auto-exits when flattened on release
  const tilted = HikeMath.stepTerrain3dCamera(
    { lat: 43.82, lon: 18.46, zoom: 13, pitchDeg: 40, bearingDeg: 0 },
    { dPitchDeg: 50, dBearingDeg: -30, dZoom: 0.5, panPxX: 0, panPxY: 80, released: false }
  );
  assert.equal(tilted.pitchDeg, 68);
  assert.equal(tilted.bearingDeg, 330);
  assert.equal(tilted.zoom, 13.5);
  assert.ok(tilted.lat > 43.82, 'dragging downward while facing North pans camera northward');
  assert.equal(tilted.shouldExitTo2d, false);

  const flatExit = HikeMath.stepTerrain3dCamera(
    { lat: 43.82, lon: 18.46, zoom: 13, pitchDeg: 8, bearingDeg: 45 },
    { dPitchDeg: -5, released: true }
  );
  assert.equal(flatExit.shouldExitTo2d, true);
  assert.equal(flatExit.pitchDeg, 0);

  // 5) Exaggeration tapers smoothly from regional to close trail zoom
  assert.ok(HikeMath.calcTerrain3dExag(11) > HikeMath.calcTerrain3dExag(15.5));

  // 6) Dual-ring LOD planner keeps exact 1:1 foreground zoom (no resolution drop!) with sharp 2048px desktop rings
  const lod14Gpu = HikeMath.calcTerrain3dLodPlan(14.0, 43.82, 7200, false);
  assert.equal(lod14Gpu.innerTileZ, 14, 'z=14 2D view must keep exact z=14 inner foreground tiles in 3D');
  assert.equal(lod14Gpu.innerTexSize, 2048);
  assert.equal(lod14Gpu.outerTexSize, 2048, 'PC GPU outer ring uses 2048px to eliminate horizon blur');
  assert.equal(lod14Gpu.innerDpr, 2);
  assert.equal(lod14Gpu.outerDpr, 1.5);
  assert.ok(lod14Gpu.outerTileZ < lod14Gpu.innerTileZ, 'outer horizon ring uses regional zoom');
  assert.ok(lod14Gpu.innerScale > 1.5 && lod14Gpu.innerScale < 5.0, 'inner ring covers crisp foreground patch');
  assert.equal(lod14Gpu.demZ, 12, 'z=14 uses full z=12 Terrarium DEM precision');

  const lod16Gpu = HikeMath.calcTerrain3dLodPlan(16.0, 43.82, 4200, false);
  assert.equal(lod16Gpu.innerTileZ, 16, 'PC GPU z=16 hiking zoom preserves full z=16 foreground detail');
  assert.equal(lod16Gpu.innerTexSize, 2048);

  const lod15Sw = HikeMath.calcTerrain3dLodPlan(15.2, 43.82, 4500, true);
  assert.equal(lod15Sw.innerTileZ, 15, 'z=15 hiking view preserves full z=15 foreground detail');
  assert.equal(lod15Sw.innerTexSize, 1024, 'software WebGL uses 1024px power-of-two inner ring');
  assert.equal(lod15Sw.outerTexSize, 512);

  // 7) Per-layer 3D style isolation: baked-hillshade layers use gentle relief boost and unique neutral base fills
  const sAlp = HikeMath.getTerrain3dLayerStyle(4);
  const sTopo = HikeMath.getTerrain3dLayerStyle(0);
  const sSat = HikeMath.getTerrain3dLayerStyle(3);
  const sVec = HikeMath.getTerrain3dLayerStyle(1);
  assert.equal(sAlp.id, 'alptopo');
  assert.equal(sAlp.bakedHillshade, true);
  assert.ok(sAlp.reliefStrength <= 0.4, 'Alpska Topo keeps authentic cartographic palette without heavy double shading');
  assert.equal(sTopo.bakedHillshade, true);
  assert.equal(sSat.bakedHillshade, false);
  assert.ok(sSat.reliefStrength > sAlp.reliefStrength * 2.2, 'Satelit gets strong directional 3D sunlight');
  assert.notEqual(sAlp.baseHex, sSat.baseHex);
  assert.notEqual(sAlp.baseHex, sVec.baseHex);
});

test('DEM Catmull-Rom bicubic interpolation: exact node values, C1 slope continuity across DEM cells, and safe border extrapolation', () => {
  const elev = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      elev[y * 256 + x] = 1000 + 80 * Math.sin(x * 0.35) * Math.cos(y * 0.25);
    }
  }
  // 1) Exact match on integer DEM nodes
  for (const [nx, ny] of [[0, 0], [50, 80], [128, 128], [255, 255]]) {
    const v = HikeMath.sampleDemBicubic(elev, nx, ny);
    assert.ok(Math.abs(v - elev[ny * 256 + nx]) < 1e-4, `Exact node (${nx},${ny}) mismatch`);
  }
  // 2) C1 derivative continuity across integer DEM cell boundary x=50 (eliminates 100m hillshade checkerboard blocks!)
  const eps = 1e-3;
  const vMid = HikeMath.sampleDemBicubic(elev, 50, 80.35);
  const vLeft = HikeMath.sampleDemBicubic(elev, 50 - eps, 80.35);
  const vRight = HikeMath.sampleDemBicubic(elev, 50 + eps, 80.35);
  const dLeft = (vMid - vLeft) / eps;
  const dRight = (vRight - vMid) / eps;
  assert.ok(Math.abs(dRight - dLeft) < 0.05, `Expected C1 smooth slope across DEM boundary, got jump ${Math.abs(dRight - dLeft)}`);

  // 3) Smooth finite extrapolation outside [0..255]
  for (const [ox, oy] of [[-0.5, 40], [255.5, 40], [40, -0.5], [40, 255.5]]) {
    const v = HikeMath.sampleDemBicubic(elev, ox, oy);
    assert.ok(Number.isFinite(v), `Border sample (${ox},${oy}) must be finite`);
  }
});

test('DEM Uniform Cubic B-Spline (sampleDemBSpline): affine reproduction, zero overshoot on steps, and C2 curvature continuity across DEM grid lines', () => {
  const W = 24, H = 24;
  // 1) Exact reproduction of any linear slope (planar hillside)
  const plane = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) plane[y * W + x] = 500 + 12.5 * x - 7.25 * y;
  }
  for (const [fx, fy] of [[5.25, 8.75], [10.0, 12.0], [14.8, 6.1]]) {
    const expected = 500 + 12.5 * fx - 7.25 * fy;
    const actual = HikeMath.sampleDemBSpline(plane, W, H, fx, fy);
    assert.ok(Math.abs(actual - expected) < 1e-3, `Expected exact plane ${expected}, got ${actual}`);
  }

  // 2) Strictly non-ringing (zero overshoot below min or above max on a sharp 100m cliff)
  const cliff = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) cliff[y * W + x] = x >= 12 ? 1200 : 1100;
  }
  for (let fx = 9; fx <= 15; fx += 0.1) {
    const v = HikeMath.sampleDemBSpline(cliff, W, H, fx, 10.3);
    assert.ok(v >= 1100 - 1e-4 && v <= 1200 + 1e-4, `B-Spline must never overshoot step bounds, got ${v} at x=${fx}`);
  }

  // 3) C2 continuity (smooth 2nd derivative across integer DEM cell edge x=12)
  const wave = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) wave[y * W + x] = 900 + 120 * Math.sin(x * 0.45) * Math.cos(y * 0.35);
  }
  const h = 1e-2;
  const f = (x) => HikeMath.sampleDemBSpline(wave, W, H, x, 11.4);
  const d2Left = (f(12 - 2 * h) - 2 * f(12 - h) + f(12)) / (h * h);
  const d2Right = (f(12) - 2 * f(12 + h) + f(12 + 2 * h)) / (h * h);
  assert.ok(Math.abs(d2Right - d2Left) < 0.8, `Expected C2 continuous curvature across x=12, got jump ${Math.abs(d2Right - d2Left)}`);
});

test('Alpska Topo offline country planner: Z14 vector + Z12 Terrarium DEM with border halo, presets, and font URL extraction', () => {
  assert.equal(HikeMath.ALPTOPO_DEM_SOURCE.encoding, 'terrarium');
  assert.equal(HikeMath.ALPTOPO_DEM_SOURCE.tileSize, 256);
  assert.equal(HikeMath.ALPTOPO_DEM_SOURCE.maxzoom, 12);
  assert.equal(HikeMath.ALPTOPO_DEM_SOURCE.minzoom, 7);

  const ba = HikeMath.WORLD_OFFLINE_CATALOG.find(c => c.id === 'BA');
  const li = HikeMath.WORLD_OFFLINE_CATALOG.find(c => c.id === 'LI');
  assert.ok(ba && li);

  const fullBa = HikeMath.planAlpTopoCountryDownload(ba, { preset: 'full' });
  const balBa = HikeMath.planAlpTopoCountryDownload(ba, { preset: 'balanced' });
  const cmpBa = HikeMath.planAlpTopoCountryDownload(ba, { preset: 'compact' });

  assert.equal(fullBa.vecMinZ, 6);
  assert.equal(fullBa.vecMaxZ, 14);
  assert.equal(fullBa.overzoomMaxZ, 18);
  assert.equal(fullBa.demMinZ, 7);
  assert.equal(fullBa.demMaxZ, 12);
  assert.equal(fullBa.demEncoding, 'terrarium');
  assert.equal(fullBa.demTileSize, 256);
  assert.ok(cmpBa.estMb < balBa.estMb && balBa.estMb < fullBa.estMb, 'Compact < Balanced < Full MB estimates');
  assert.ok(cmpBa.totalTiles < balBa.totalTiles && balBa.totalTiles < fullBa.totalTiles);

  // Exact match between planned counts and enumerated tile arrays (including +1 border halo on demMaxZ)
  const fullLi = HikeMath.planAlpTopoCountryDownload(li, { preset: 'full' });
  const liVec = HikeMath.enumerateBboxTiles(li.bbox, fullLi.vecMinZ, fullLi.vecMaxZ);
  const liDemHalo = HikeMath.enumerateBboxTilesWithHalo(li.bbox, fullLi.demMinZ, fullLi.demMaxZ, 1);
  const liDemNoHalo = HikeMath.enumerateBboxTilesWithHalo(li.bbox, fullLi.demMinZ, fullLi.demMaxZ, 0);
  assert.equal(liVec.length, fullLi.vecTilesCount);
  assert.equal(liDemHalo.length, fullLi.demTilesCount);
  assert.equal(liVec.length + liDemHalo.length, fullLi.totalTiles);
  assert.ok(liDemHalo.length > liDemNoHalo.length, 'DEM border halo must add neighbor tiles around country edge');

  // Google Fonts CSS glyph URL extraction deduplicates and extracts all .woff2 URLs
  const sampleCss = `
    @font-face { font-family: 'Noto Sans'; src: url(https://fonts.gstatic.com/s/notosans/v36/a.woff2) format('woff2'); }
    @font-face { font-family: 'Noto Sans'; src: url('https://fonts.gstatic.com/s/notosans/v36/b.woff2') format('woff2'); }
    @font-face { font-family: 'Noto Serif'; src: url("https://fonts.gstatic.com/s/notosans/v36/a.woff2") format('woff2'); }
    @font-face { font-family: 'Local'; src: url(/local/foo.woff2); }
  `;
  const urls = HikeMath.extractFontAssetUrlsFromCss(sampleCss);
  assert.deepEqual(urls, [
    'https://fonts.gstatic.com/s/notosans/v36/a.woff2',
    'https://fonts.gstatic.com/s/notosans/v36/b.woff2'
  ]);
});

test('Alpska Topo sub-regions catalog: Bosnia & neighbors regions, compact MB estimates, lookup, and search', () => {
  const ba = HikeMath.WORLD_OFFLINE_CATALOG.find(c => c.id === 'BA');
  const baFull = HikeMath.planAlpTopoCountryDownload(ba, { preset: 'full' });
  const baRegs = HikeMath.getCountryRegions('BA');
  assert.equal(baRegs.length, 5, 'Bosna i Hercegovina must provide 5 regional subdivisions');

  const expectedNames = ['Centralna Bosna', 'Hercegovina', 'Krajina', 'Sjeveroistočna Bosna', 'Istočna Bosna / Podrinje'];
  assert.deepEqual(baRegs.map(r => r.name), expectedNames);

  // Each BiH sub-region must be valid, strictly smaller than full country, and resolvable via findAlpTopoItem
  for (const r of baRegs) {
    assert.equal(r.parentId, 'BA');
    assert.equal(r.bbox.length, 4);
    assert.ok(r.bbox[0] < r.bbox[2] && r.bbox[1] < r.bbox[3]);
    assert.equal(HikeMath.findAlpTopoItem(r.id).id, r.id);
    const p = HikeMath.planAlpTopoCountryDownload(r, { preset: 'full' });
    assert.ok(p.totalTiles > 100 && p.totalTiles < baFull.totalTiles * 0.45, `Region ${r.name} (${p.totalTiles}) must be much smaller than full BiH (${baFull.totalTiles})`);
    assert.ok(p.estMb < baFull.estMb * 0.45, `Region ${r.name} (${p.estMb} MB) must save memory vs full BiH (${baFull.estMb} MB)`);
  }

  // Neighboring countries also expose sub-regions
  assert.ok(HikeMath.getCountryRegions('HR').length >= 4);
  assert.ok(HikeMath.getCountryRegions('ME').length >= 2);
  assert.ok(HikeMath.getCountryRegions('RS').length >= 3);
  assert.ok(HikeMath.getCountryRegions('SI').length >= 2);
  assert.ok(HikeMath.getCountryRegions('AT').length >= 3);
  assert.deepEqual(HikeMath.getCountryRegions('LI'), []);

  // Search matches both countries and sub-regions (including peak/city descriptions)
  const herHits = HikeMath.searchAlpTopoCatalog('Hercegovina');
  assert.ok(herHits.some(x => x.id === 'BA-HER'));
  const durHits = HikeMath.searchAlpTopoCatalog('Durmitor');
  assert.ok(durHits.some(x => x.id === 'ME-SJV'));

  // Small Topo frame (~15x15 km around Bjelašnica) yields sub-10MB 1-decimal precision estimate
  const framePlan = HikeMath.planAlpTopoCountryDownload({ id: 'frame', name: 'Bjelašnica', bbox: [43.65, 18.18, 43.78, 18.35] }, { preset: 'full' });
  assert.ok(framePlan.totalTiles > 10 && framePlan.totalTiles < 500);
  assert.ok(framePlan.estMb >= 0.4 && framePlan.estMb < 25);
});

test('Alpska Topo adaptive download controller, rolling speed/ETA calculator, and download Screen Wake Lock lifecycle', () => {
  // 1) Adaptive concurrency controller: full 6/8 concurrency with zero pause while healthy,
  //    drops to 2/3 with 2s -> 4s -> 8s exponential backoff ONLY on HTTP 429/503, then smoothly recovers
  const vecCtrl = HikeMath.createAdaptiveDownloadController({
    baseConcurrency: 6,
    minConcurrency: 2,
    backoffSeqMs: [2000, 4000, 8000],
    recoverThreshold: 6
  });
  assert.equal(vecCtrl.getConcurrency(), 6);
  assert.equal(vecCtrl.isThrottled(1000), false);
  assert.equal(vecCtrl.getThrottleWaitMs(1000), 0);

  const t1 = vecCtrl.onThrottle(0, 1000);
  assert.equal(t1.pauseMs, 2000);
  assert.equal(t1.concurrency, 2);
  assert.equal(vecCtrl.getConcurrency(), 2);
  assert.equal(vecCtrl.isThrottled(1500), true);
  assert.equal(vecCtrl.getThrottleWaitMs(1500), 1500);

  const t2 = vecCtrl.onThrottle(0, 3500);
  assert.equal(t2.pauseMs, 4000);
  assert.equal(t2.concurrency, 2);

  const t3 = vecCtrl.onThrottle(0, 8000);
  assert.equal(t3.pauseMs, 8000);
  assert.equal(vecCtrl.getTotalThrottles(), 3);

  // Retry-After header honored when larger than backoff sequence
  const t4 = vecCtrl.onThrottle(10, 17000);
  assert.equal(t4.pauseMs, 10000);

  // Smooth recovery back to 6 after sustained healthy responses
  for (let i = 0; i < 6; i++) vecCtrl.onSuccess();
  assert.equal(vecCtrl.getConcurrency(), 3);
  for (let i = 0; i < 18; i++) vecCtrl.onSuccess();
  assert.equal(vecCtrl.getConcurrency(), 6);
  assert.equal(vecCtrl.isThrottled(30000), false);

  // DEM controller runs at 8 parallel requests and drops to 3 on throttle
  const demCtrl = HikeMath.createAdaptiveDownloadController({ baseConcurrency: 8, minConcurrency: 3 });
  assert.equal(demCtrl.getConcurrency(), 8);
  demCtrl.onThrottle(0, 5000);
  assert.equal(demCtrl.getConcurrency(), 3);

  // 2) Rolling throughput (tiles/sec) and human-readable Bosnian ETA
  assert.equal(HikeMath.formatEtaShort(5), '~<10 s');
  assert.equal(HikeMath.formatEtaShort(42), '~42 s');
  assert.equal(HikeMath.formatEtaShort(185), '~3 min');
  assert.equal(HikeMath.formatEtaShort(3900), '~1 h 5 min');

  const samples = [
    { t: 0, n: 0 },
    { t: 1000, n: 28 },
    { t: 2000, n: 56 },
    { t: 3000, n: 84 }
  ];
  const rate = HikeMath.calcDownloadRateAndEta(samples, 5040, 6000);
  assert.equal(rate.tilesPerSec, 28);
  assert.equal(rate.etaSec, 180);
  assert.equal(rate.etaText, '~3 min');

  // 3) Wake Lock stays held while downloading even if keepAwake is disabled, and releases once download stops
  assert.equal(HikeMath.shouldHoldWakeLock({
    keepAwake: false, isVisible: true, isRecording: false, isNavigating: false, isRouting: false, isDownloading: true
  }), true);
  assert.equal(HikeMath.shouldHoldWakeLock({
    keepAwake: false, isVisible: true, isRecording: false, isNavigating: false, isRouting: false, isDownloading: false
  }), false);
  assert.equal(HikeMath.shouldHoldWakeLock({
    keepAwake: false, isVisible: false, isRecording: false, isNavigating: false, isRouting: false, isDownloading: true
  }), false);

  // 4) Fast (Z13 + DEM Z12) vs Detailed (Z14 + DEM Z12) presets are ~4x apart in vector tiles
  const ba = HikeMath.WORLD_OFFLINE_CATALOG.find(c => c.id === 'BA');
  const fastPlan = HikeMath.planAlpTopoCountryDownload(ba, { preset: 'balanced' });
  const detPlan = HikeMath.planAlpTopoCountryDownload(ba, { preset: 'full' });
  assert.equal(fastPlan.vecMaxZ, 13);
  assert.equal(fastPlan.demMaxZ, 12);
  assert.equal(detPlan.vecMaxZ, 14);
  assert.equal(detPlan.demMaxZ, 12);
  assert.ok(detPlan.vecTilesCount > fastPlan.vecTilesCount * 3.2 && detPlan.vecTilesCount < fastPlan.vecTilesCount * 4.5);
});

test('Alpska Topo canonical sourceId/z/x/y cache keys, strict 200/PNG tile validation, and exact rotated viewport pixel bounds', () => {
  // 1) Explicit vector & DEM maxzoom specs
  assert.equal(HikeMath.ALPTOPO_VEC_SOURCE.id, 'alptopo-vec');
  assert.equal(HikeMath.ALPTOPO_VEC_SOURCE.maxzoom, 14);
  assert.equal(HikeMath.ALPTOPO_DEM_SOURCE.id, 'alptopo-dem');
  assert.equal(HikeMath.ALPTOPO_DEM_SOURCE.maxzoom, 12);
  assert.equal(HikeMath.ALPTOPO_DEM_SOURCE.tileSize, 256);
  assert.equal(HikeMath.ALPTOPO_DEM_SOURCE.encoding, 'terrarium');

  // 2) Canonical key generation & parsing across versioned OpenFreeMap URLs, subdomains, query params, and Terrarium S3 URLs
  const vecCanon = HikeMath.makeCanonicalTileCacheKey('alptopo-vec', 14, 9012, 5944);
  assert.equal(vecCanon, '/__alptopo_cache__/alptopo-vec/14/9012/5944');
  const demCanon = HikeMath.makeCanonicalTileCacheKey('alptopo-dem', 12, 2253, 1486);
  assert.equal(demCanon, '/__alptopo_cache__/alptopo-dem/12/2253/1486');

  assert.deepEqual(
    HikeMath.parseCanonicalTileCacheKey('https://tiles.openfreemap.org/planet/20261122_124456_pt/14/9012/5944.pbf?v=2'),
    { sourceId: 'alptopo-vec', z: 14, x: 9012, y: 5944 }
  );
  assert.deepEqual(
    HikeMath.parseCanonicalTileCacheKey('https://my-worker.workers.dev/alptopo/14/9012/5944.pbf'),
    { sourceId: 'alptopo-vec', z: 14, x: 9012, y: 5944 }
  );
  assert.deepEqual(
    HikeMath.parseCanonicalTileCacheKey('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2253/1486.png?cache=1'),
    { sourceId: 'alptopo-dem', z: 12, x: 2253, y: 1486 }
  );
  assert.deepEqual(
    HikeMath.parseCanonicalTileCacheKey('https://example.github.io/__alptopo_cache__/alptopo-dem/12/2253/1486'),
    { sourceId: 'alptopo-dem', z: 12, x: 2253, y: 1486 }
  );

  // 3) Strict cache payload validation: MUST reject non-200, 0-byte, truncated, or HTML-for-PNG responses
  const fakeMvt = new Uint8Array([0x1a, 0x05, 0x68, 0x65, 0x6c, 0x6c, 0x6f]);
  assert.equal(HikeMath.isValidCachedTilePayload('alptopo-vec', 200, fakeMvt), true);
  assert.equal(HikeMath.isValidCachedTilePayload('alptopo-vec', 204, fakeMvt), false);
  assert.equal(HikeMath.isValidCachedTilePayload('alptopo-vec', 404, fakeMvt), false);
  assert.equal(HikeMath.isValidCachedTilePayload('alptopo-vec', 200, new Uint8Array(0)), false);

  const fakePng = new Uint8Array(128);
  fakePng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const fakeHtml = new TextEncoder().encode('<html><body>429 Too Many Requests — retry later please wait</body></html>');
  assert.equal(HikeMath.isValidCachedTilePayload('alptopo-dem', 200, fakePng), true);
  assert.equal(HikeMath.isValidCachedTilePayload('alptopo-dem', 200, fakeHtml), false, 'HTML error page must never be cached as a DEM PNG');
  assert.equal(HikeMath.isValidCachedTilePayload('alptopo-dem', 200, new Uint8Array([0x89, 0x50, 0x4e, 0x47])), false, 'truncated 4-byte PNG must be rejected');
  assert.equal(HikeMath.isValidCachedTilePayload('alptopo-dem', 206, fakePng), false);

  // 4) Exact rotated viewport pixel bounds for 430x932 iPhone at 123° ESE (rotOrigY = 0.68) and 180° S
  // Must strictly enclose ALL 4 inverse-rotated screen corners (fixing the diagonal gray half-screen bug!)
  const W = 430, H = 932, origY = 0.68;
  for (const hdgDeg of [0, 45, 123, 180, 247, 315]) {
    const mapAng = (-hdgDeg * Math.PI) / 180;
    const rb = HikeMath.computeRotatedViewportPixelBounds(W, H, origY, mapAng, 64);
    const px = W * 0.5, py = H * origY;
    const ca = Math.cos(-mapAng), sa = Math.sin(-mapAng);
    for (const [sx, sy] of [[0, 0], [W, 0], [0, H], [W, H]]) {
      const ux = px + (sx - px) * ca - (sy - py) * sa;
      const uy = py + (sx - px) * sa + (sy - py) * ca;
      assert.ok(ux >= rb.minX + 10 && ux <= rb.maxX - 10, `hdg ${hdgDeg}° corner (${sx},${sy}) ux=${ux} outside [${rb.minX},${rb.maxX}]`);
      assert.ok(uy >= rb.minY + 10 && uy <= rb.maxY - 10, `hdg ${hdgDeg}° corner (${sx},${sy}) uy=${uy} outside [${rb.minY},${rb.maxY}]`);
    }
  }
  // Specifically check the exact 123° ESE top-right corner where the old symmetric formula fell short at +547px
  const rb123 = HikeMath.computeRotatedViewportPixelBounds(430, 932, 0.68, (-123 * Math.PI) / 180, 64);
  assert.ok(rb123.maxDy > 693, `expected maxDy > 693 for 123° ESE with rotOrigY=0.68, got ${rb123.maxDy}`);
});

test('Alpska Topo rendered tile cache keys, cache-first ancestor strategy, and cancellable priority fetch pool eliminate zoom-out stalls and gray strips', async () => {
  // 1) Rendered composite PNG cache key normalization
  assert.equal(HikeMath.makeRenderedTileCacheKey(13, 4506, 2972, '20:0.42'), '/__alptopo_cache__/alptopo-tile/13/4506/2972/20:0.42');
  assert.equal(HikeMath.makeRenderedTileCacheKey(10, 563, 371, '0'), '/__alptopo_cache__/alptopo-tile/10/563/371/0');
  assert.equal(HikeMath.makeRenderedTileCacheKey(-1, 0, 0, '0'), '');

  // 2) Tile load strategy: exact cache -> 0 network; online with cached ancestor (e.g. Brzo Z13 viewed at Z14) -> paint ancestor immediately!
  const exact = HikeMath.resolveTileLoadStrategy({ zoom: 13, vecMaxZ: 14, isOffline: false, hasExactCache: true, hasAncestorCache: true });
  assert.equal(exact.mode, 'exact-cache');
  assert.equal(exact.allowNetwork, false);

  const onlineAnc = HikeMath.resolveTileLoadStrategy({ zoom: 14, vecMaxZ: 14, isOffline: false, hasExactCache: false, hasAncestorCache: true });
  assert.equal(onlineAnc.mode, 'ancestor-then-upgrade');
  assert.equal(onlineAnc.paintAncestorFirst, true);
  assert.equal(onlineAnc.allowNetwork, true);
  assert.ok(onlineAnc.networkTimeoutMs <= 2500);

  const offAnc = HikeMath.resolveTileLoadStrategy({ zoom: 15, vecMaxZ: 14, isOffline: true, hasExactCache: false, hasAncestorCache: true });
  assert.equal(offAnc.mode, 'ancestor-cache');
  assert.equal(offAnc.paintAncestorFirst, true);
  assert.equal(offAnc.allowNetwork, false);

  const coldNet = HikeMath.resolveTileLoadStrategy({ zoom: 12, vecMaxZ: 14, isOffline: false, hasExactCache: false, hasAncestorCache: false });
  assert.equal(coldNet.mode, 'network');
  assert.equal(coldNet.allowNetwork, true);

  // 3) Priority-ordered cancellable fetch pool: skips dead unloaded zoom tiles in 0ms and dispatches center tiles first!
  const pool = HikeMath.createCancellableFetchPool(1);
  let releaseBlocker;
  const blocker = new Promise(r => { releaseBlocker = r; });
  const executed = [];

  const p0 = pool(async () => { executed.push('blocker'); await blocker; return 'ok0'; }, { priority: 0 });
  let staleAlive = true;
  const pStale = pool(async () => { executed.push('stale-zoom14'); return 'stale'; }, { priority: 1, isAlive: () => staleAlive });
  const pEdge = pool(async () => { executed.push('edge-zoom11'); return 'edge'; }, { priority: 50, isAlive: () => true });
  const pCenter = pool(async () => { executed.push('center-zoom11'); return 'center'; }, { priority: 2, isAlive: () => true });

  // User zooms out rapidly -> stale Z14 tile unloads before getting a pool slot!
  staleAlive = false;
  const purged = pool.purgeDead();
  assert.equal(purged, 1);

  releaseBlocker();
  const [r0, rStale, rEdge, rCenter] = await Promise.all([p0, pStale, pEdge, pCenter]);
  assert.equal(r0, 'ok0');
  assert.equal(rStale, null, 'unloaded zoom tile must resolve null without ever running');
  assert.equal(rCenter, 'center');
  assert.equal(rEdge, 'edge');
  assert.deepEqual(executed, ['blocker', 'center-zoom11', 'edge-zoom11'], 'center tile must dispatch before edge tile and stale tile must never execute');
  assert.equal(pool.stats().skippedDead, 1);
});

test('buildAlpTopoMapLibreStyle translates Alpska Topo palette, DEM/vector maxzooms, upright Noto Sans labels, and valid OpenFreeMap glyphs', () => {
  const P = HikeMath.ALPTOPO_QGIS_PALETTE;
  assert.equal(P.ground, '#f3efdc');
  assert.equal(P.forest, '#9fbe84');
  assert.equal(P.forestOpacity, 0.34);
  assert.equal(P.landcoverRock, '#d4d2cc');
  assert.equal(P.landcoverIce, '#eef5fb');
  assert.equal(P.trailHighlight, '#ffe531');
  assert.equal(P.contourMinorValley, '#9e8f6b');
  assert.equal(P.contourMinor, '#a6824e');
  assert.equal(P.contourIndexValley, '#746442');
  assert.equal(P.contourIndex, '#7c592a');
  assert.equal(P.contourMinorRock, '#7c7e80');
  assert.equal(P.contourIndexRock, '#53565a');
  assert.equal(P.contourMinorIce, '#6c99bf');
  assert.equal(P.contourIndexIce, '#3b6d9a');

  const style = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', trailsOn: true });
  assert.equal(style.version, 8);
  assert.equal(style.name, 'ViaPeak — Alpska Topo GPU');
  assert.equal(style.glyphs, 'alptopo-glyph://{fontstack}/{range}.pbf');

  // Sources: MVT maxzoom 14 (overzoom to Z18+), 3D terrain-dem Terrarium 256px maxzoom 12, alptopo-relief raster 7..12, contours vector, interactive GeoJSON
  assert.equal(style.sources['openmaptiles'].type, 'vector');
  assert.equal(style.sources['openmaptiles'].maxzoom, 14);
  assert.equal(style.sources['terrarium-dem'], undefined, 'redundant 2D terrarium-dem source must be removed');
  assert.equal(style.sources['terrain-dem'].type, 'raster-dem');
  assert.equal(style.sources['terrain-dem'].encoding, 'terrarium');
  assert.equal(style.sources['terrain-dem'].tileSize, 256);
  assert.equal(style.sources['terrain-dem'].maxzoom, 12);
  assert.equal(style.sources['alptopo-relief'].type, 'raster');
  assert.equal(style.sources['alptopo-relief'].tileSize, 256);
  assert.equal(style.sources['alptopo-relief'].minzoom, 7);
  assert.equal(style.sources['alptopo-relief'].maxzoom, 12);
  assert.deepEqual(style.sources['alptopo-relief'].tiles, ['alptopo-relief://{z}/{x}/{y}']);
  assert.equal(style.sources['contours'].type, 'vector');
  assert.equal(style.sources['hike-overlays'].type, 'geojson');

  // Night theme relief source URL parameter
  const nightStyle = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'night' });
  assert.deepEqual(nightStyle.sources['alptopo-relief'].tiles, ['alptopo-relief://{z}/{x}/{y}?theme=night']);

  // Unique layer IDs and visibility isolation
  const ids = style.layers.map(l => l.id);
  assert.equal(new Set(ids).size, ids.length, 'all MapLibre layer IDs must be unique');
  const byId = Object.fromEntries(style.layers.map(l => [l.id, l]));

  assert.equal(byId['at-bg'].layout.visibility, 'visible');
  assert.equal(byId['at-relief'].type, 'raster');
  assert.equal(byId['at-relief'].source, 'alptopo-relief');
  assert.equal(byId['at-relief'].layout.visibility, 'visible');
  assert.equal(byId['at-hillshade'], undefined, 'redundant 2D at-hillshade layer must be removed');
  assert.equal(byId['base-topo-layer'].layout.visibility, 'none');
  assert.equal(byId['overlay-trails-layer'].layout.visibility, 'visible');

  // Exact draw order: at-bg < at-relief < at-landcover-* < at-forest < at-contour-minor
  assert.ok(ids.indexOf('at-bg') < ids.indexOf('at-relief'));
  assert.ok(ids.indexOf('at-relief') < ids.indexOf('at-landcover-grass'));
  assert.ok(ids.indexOf('at-landcover-ice') < ids.indexOf('at-forest'));
  assert.ok(ids.indexOf('at-forest') < ids.indexOf('at-contour-minor'));

  // Rebalanced landcover & forest opacities + contours + trails
  assert.equal(byId['at-forest'].paint['fill-color'], '#9fbe84');
  assert.equal(byId['at-forest'].paint['fill-opacity'], 0.34);
  assert.equal(byId['at-landcover-grass'].paint['fill-opacity'], 0.16);
  assert.equal(byId['at-landcover-farmland'].paint['fill-opacity'], 0.20);
  assert.equal(byId['at-landcover-rock'].paint['fill-color'], '#d4d2cc');
  assert.equal(byId['at-landcover-rock'].paint['fill-opacity'], 0.24);
  assert.equal(byId['at-landcover-ice'].paint['fill-color'], '#eef5fb');
  assert.equal(byId['at-landcover-ice'].paint['fill-opacity'], 0.28);
  // Elevation-adaptive 4-belt GPU contour lines (0 / 1200 / 1900 / 2700 m thresholds, ele > 0) & engraved labels
  const eleInput = ['to-number', ['get', 'ele'], 0];
  const positiveEle = ['>', eleInput, 0];
  assert.equal(byId['at-contour-minor'].minzoom, 12);
  assert.deepEqual(byId['at-contour-minor'].filter, ['all', ['==', ['get', 'level'], 0], positiveEle]);
  assert.deepEqual(byId['at-contour-minor'].paint['line-color'], [
    'interpolate', ['linear'], eleInput,
    0, P.contourMinorValley, 1200, P.contourMinor, 1900, P.contourMinorRock, 2700, P.contourMinorIce
  ]);
  assert.deepEqual(byId['at-contour-minor'].paint['line-width'], ['interpolate', ['linear'], ['zoom'], 12, 0.38, 13.5, 0.48, 15, 0.58]);
  assert.deepEqual(byId['at-contour-minor'].paint['line-opacity'], ['interpolate', ['linear'], ['zoom'], 12, 0.0, 12.8, 0.21, 14.5, 0.35]);

  assert.equal(byId['at-contour-index'].minzoom, 10);
  assert.deepEqual(byId['at-contour-index'].filter, ['all', ['>=', ['get', 'level'], 1], positiveEle]);
  assert.deepEqual(byId['at-contour-index'].paint['line-color'], [
    'interpolate', ['linear'], eleInput,
    0, P.contourIndexValley, 1200, P.contourIndex, 1900, P.contourIndexRock, 2700, P.contourIndexIce
  ]);
  assert.deepEqual(byId['at-contour-index'].paint['line-width'], ['interpolate', ['linear'], ['zoom'], 10, 0.65, 11.5, 0.72, 12.5, 0.85, 14, 1.02, 15, 1.15]);
  assert.deepEqual(byId['at-contour-index'].paint['line-opacity'], ['interpolate', ['linear'], ['zoom'], 10, 0.15, 11.5, 0.25, 12.5, 0.46, 14.5, 0.58]);

  assert.equal(byId['at-contour-labels'].minzoom, 12);
  assert.deepEqual(byId['at-contour-labels'].filter, ['all', ['>=', ['get', 'level'], 1], positiveEle]);
  assert.deepEqual(byId['at-contour-labels'].layout['text-font'], ['Noto Sans Regular']);
  assert.equal(byId['at-contour-labels'].layout['text-max-angle'], 22);
  assert.deepEqual(byId['at-contour-labels'].layout['symbol-spacing'], ['interpolate', ['linear'], ['zoom'], 12, 420, 14.5, 340, 16, 280]);
  assert.deepEqual(byId['at-contour-labels'].layout['text-size'], ['interpolate', ['linear'], ['zoom'], 12, 11.0, 15, 13.0, 17, 13.8]);
  assert.deepEqual(byId['at-contour-labels'].paint['text-color'], [
    'interpolate', ['linear'], eleInput,
    0, P.contourLabelValley, 1200, P.contourLabel, 1900, P.contourLabelRock, 2700, P.contourLabelIce
  ]);
  assert.deepEqual(byId['at-contour-labels'].paint['text-halo-color'], [
    'interpolate', ['linear'], eleInput,
    0, P.contourLabelHaloValley,
    1200, P.contourLabelHalo,
    1900, P.contourLabelHaloRock,
    2700, P.contourLabelHaloIce
  ]);
  assert.equal(byId['at-contour-labels'].paint['text-halo-width'], 1.9);
  assert.equal(byId['at-contour-labels'].paint['text-halo-blur'], 0.7);

  // Night theme produces dedicated dark contour palette without affecting default day style
  const nightById = Object.fromEntries(nightStyle.layers.map(l => [l.id, l]));
  assert.deepEqual(nightById['at-contour-minor'].paint['line-color'], [
    'interpolate', ['linear'], eleInput,
    0, P.contourNight.minorValley, 1200, P.contourNight.minorLow, 1900, P.contourNight.minorRock, 2700, P.contourNight.minorIce
  ]);
  assert.deepEqual(nightById['at-contour-index'].paint['line-color'], [
    'interpolate', ['linear'], eleInput,
    0, P.contourNight.indexValley, 1200, P.contourNight.indexLow, 1900, P.contourNight.indexRock, 2700, P.contourNight.indexIce
  ]);
  assert.notDeepEqual(nightById['at-contour-labels'].paint['text-halo-color'], byId['at-contour-labels'].paint['text-halo-color']);
  assert.ok(ids.indexOf('at-contour-minor') < ids.indexOf('at-contour-index'));
  assert.ok(ids.indexOf('at-contour-index') < ids.indexOf('at-trail-highlight'));
  assert.ok(ids.indexOf('at-trail-highlight') < ids.indexOf('hike-radius-fill'));
  assert.equal(byId['at-trail-highlight'].paint['line-color'], '#ffe531');

  // All symbol layers must use ONLY verified OpenFreeMap Noto Sans Regular/Bold/Italic fonts and remain upright during compass rotation
  const allowedFonts = new Set(['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic']);
  const symbolLayers = style.layers.filter(l => l.type === 'symbol');
  assert.ok(symbolLayers.length >= 12);
  for (const sl of symbolLayers) {
    const fonts = sl.layout && sl.layout['text-font'];
    assert.ok(Array.isArray(fonts) && fonts.length > 0, `symbol layer ${sl.id} must specify text-font`);
    for (const f of fonts) {
      assert.ok(allowedFonts.has(f), `symbol layer ${sl.id} uses unsupported OpenFreeMap font "${f}"`);
    }
    if (sl.layout['symbol-placement'] === 'line' || sl.layout['symbol-placement'] === 'line-center') {
      assert.equal(sl.layout['text-keep-upright'], true, `line label ${sl.id} must keep upright`);
    } else {
      assert.equal(sl.layout['text-rotation-alignment'], 'viewport', `point label ${sl.id} must stay upright in viewport`);
    }
  }

  // Zoom-tier minzoom progression (Z_ML = Z_L - 1)
  assert.ok(byId['at-place-city'].minzoom < byId['at-place-village'].minzoom);
  assert.ok(byId['at-place-village'].minzoom < byId['at-place-hamlet'].minzoom);
  assert.ok(byId['at-peak-tier1'].minzoom < byId['at-peak-tier2'].minzoom);
  assert.ok(byId['at-peak-tier2'].minzoom < byId['at-peak-tier3'].minzoom);

  // Mid-zoom detail GeoJSON feeds for Z10+ 3D-safe trails, Z12+ POIs, and Z13+ dynamic red segment distance labels
  assert.equal(style.sources['alptopo-detail-trails'].type, 'geojson');
  assert.equal(style.sources['alptopo-detail-pois'].type, 'geojson');
  assert.equal(style.sources['alptopo-seg-distances'].type, 'geojson');
  assert.equal(typeof HikeMath.extractAlpTopoDetailGeoJson, 'function');

  // Unified Z10/Z13 3D-stable yellow hiking trail stack & connecting tracks (identical minzoom & trailFilter on native layers)
  assert.equal(byId['at-trail-detail-casing'].minzoom, 10);
  assert.equal(byId['at-trail-detail-casing'].maxzoom, 14);
  assert.equal(byId['at-trail-casing'].minzoom, 13);
  assert.equal(byId['at-trail-detail-highlight'].minzoom, 10);
  assert.equal(byId['at-trail-detail-highlight'].maxzoom, 14);
  assert.equal(byId['at-trail-highlight'].minzoom, 13);
  assert.equal(byId['at-trail-detail-center-low'].minzoom, 10);
  assert.equal(byId['at-trail-detail-center-low'].maxzoom, 13);
  assert.equal(byId['at-trail-detail-dash'].minzoom, 13);
  assert.equal(byId['at-trail-detail-dash'].maxzoom, 14);
  assert.equal(byId['at-trail-dash'].minzoom, 13);
  assert.equal(byId['at-track-detail-dots'].minzoom, 12);
  assert.equal(byId['at-track-detail-dots'].maxzoom, 14);
  assert.equal(byId['at-track-dots'].minzoom, 14);
  assert.equal(byId['at-track-detail-casing'], undefined);
  assert.equal(byId['at-track-casing'], undefined);
  assert.equal(byId['at-track-detail-fill'], undefined);
  assert.equal(byId['at-track-fill'], undefined);

  // POIs and peaks visible from Z12 (~1 km scale) with compact icon-padding and priority symbol-sort-key
  assert.equal(byId['at-poi-detail-major'].minzoom, 12);
  assert.equal(byId['at-poi-detail-major'].maxzoom, 14);
  assert.equal(byId['at-poi-major'].minzoom, 14);
  assert.equal(byId['at-poi-major'].layout['icon-padding'], 1);
  assert.ok(byId['at-poi-major'].layout['symbol-sort-key']);
  assert.equal(byId['at-poi-detail-minor'].minzoom, 12);
  assert.equal(byId['at-poi-detail-minor'].maxzoom, 14);
  assert.equal(byId['at-poi-minor'].minzoom, 14);
  assert.equal(byId['at-poi-minor'].layout['icon-padding'], 2);
  assert.ok(byId['at-poi-minor'].layout['symbol-sort-key']);
  assert.equal(byId['at-peak-tier3'].minzoom, 12);
  assert.equal(byId['at-peak-tier1'].layout['icon-padding'], 1);

  // Restored original QGIS/skripta_v6.py POI sprite mappings (house huts, A-frame shelters, double-arrow guideposts, eye viewpoints, blue droplets, compact P/hospital/bullseye dots)
  const poiExprJson = JSON.stringify(byId['at-poi-major'].layout['icon-image']);
  for (const spriteId of [
    'at-poi-dom', 'at-poi-koliba', 'at-poi-putokaz', 'at-poi-vidikovac',
    'at-poi-izvor', 'at-poi-kamp', 'at-poi-vodopad', 'at-poi-parking',
    'at-poi-fuel', 'at-poi-bolnica', 'at-poi-smjestaj', 'at-poi-restoran',
    'at-poi-znamenitost', 'at-poi-market'
  ]) {
    assert.ok(poiExprJson.includes(spriteId), `at-poi-major icon-image expression must include ${spriteId}`);
  }
  assert.equal(byId['at-peak-tier1'].layout['icon-image'], 'at-peak-1');
  assert.equal(byId['at-peak-tier2'].layout['icon-image'], 'at-peak-2');

  // Offline SDF glyph URL enumerator covers all 3 Noto Sans styles x Latin + Latin Extended-A ranges
  const glyphUrls = HikeMath.enumerateAlpTopoGlyphUrls();
  assert.equal(glyphUrls.length, 6);
  assert.ok(glyphUrls.includes('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf'));
  assert.ok(glyphUrls.includes('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Bold/256-511.pbf'));
  assert.ok(glyphUrls.includes('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Italic/0-255.pbf'));
});

test('buildAlpTopoMapLibreStyle defines dedicated terrain-dem source sharing AWS Terrarium cache and alpine 3D sky', () => {
  const sharedUrl = 'dem://https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  const style = HikeMath.buildAlpTopoMapLibreStyle({
    activeBase: 'alptopo',
    demTilesUrl: sharedUrl,
    terrainDemTilesUrl: sharedUrl,
    themeId: 'day',
  });

  // Dedicated 3D terrain-dem source shares AWS Terrarium URL/cache while redundant 2D terrarium-dem / at-hillshade are omitted
  assert.equal(style.sources['terrarium-dem'], undefined, 'redundant 2D terrarium-dem source must not exist');
  const terrainDem = style.sources['terrain-dem'];
  assert.ok(terrainDem, 'terrain-dem source must exist for 3D terrain');
  assert.equal(terrainDem.type, 'raster-dem');
  assert.equal(terrainDem.encoding, 'terrarium');
  assert.equal(terrainDem.tileSize, 256);
  assert.equal(terrainDem.maxzoom, 12);
  assert.equal(terrainDem.tiles[0], sharedUrl);

  // Redundant 2D at-hillshade layer is removed (at-relief provides day+night hillshade & cliffs)
  const hillshadeLayer = style.layers.find(l => l.id === 'at-hillshade');
  assert.equal(hillshadeLayer, undefined);

  // Alpine sky specification for Day & Night themes
  assert.equal(typeof HikeMath.getTerrain3dSkySpec, 'function');
  const daySky = HikeMath.getTerrain3dSkySpec('day');
  const nightSky = HikeMath.getTerrain3dSkySpec('night');
  assert.deepEqual(style.sky, daySky);
  assert.ok(daySky['sky-color'] && daySky['horizon-color'] && daySky['fog-color']);
  assert.ok(nightSky['sky-color'] && nightSky['horizon-color'] && nightSky['fog-color']);
  assert.notEqual(daySky['sky-color'], nightSky['sky-color']);

  const nightStyle = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'night' });
  assert.deepEqual(nightStyle.sky, nightSky);
});

test('resolvePitchTerrainAction applies 10°/3° hysteresis and clean 0° snap without fighting active gestures', () => {
  // Small accidental pitch during pinch-zoom (<= 10°) must NOT activate 3D terrain
  assert.deepEqual(HikeMath.resolvePitchTerrainAction(0, false, false), {
    enableTerrain: false, disableTerrain: false, snapToZero: false, nextActive: false
  });
  assert.deepEqual(HikeMath.resolvePitchTerrainAction(2.2, false, true), {
    enableTerrain: false, disableTerrain: false, snapToZero: false, nextActive: false
  });
  assert.deepEqual(HikeMath.resolvePitchTerrainAction(9.8, false, true), {
    enableTerrain: false, disableTerrain: false, snapToZero: false, nextActive: false
  });

  // Crossing above 10° enables 3D terrain & sky automatically
  assert.deepEqual(HikeMath.resolvePitchTerrainAction(10.5, false, true), {
    enableTerrain: true, disableTerrain: false, snapToZero: false, nextActive: true
  });
  // Already active above 10° does not redundantly re-enable
  assert.deepEqual(HikeMath.resolvePitchTerrainAction(45, true, true), {
    enableTerrain: false, disableTerrain: false, snapToZero: false, nextActive: true
  });

  // Hysteresis band (3°..10°) preserves active terrain smoothly without flickering
  assert.deepEqual(HikeMath.resolvePitchTerrainAction(6.5, true, true), {
    enableTerrain: false, disableTerrain: false, snapToZero: false, nextActive: true
  });

  // Dropping below 3° disables terrain immediately; snaps to 0° once gesture finishes
  assert.deepEqual(HikeMath.resolvePitchTerrainAction(2.4, true, true), {
    enableTerrain: false, disableTerrain: true, snapToZero: false, nextActive: false
  });
  assert.deepEqual(HikeMath.resolvePitchTerrainAction(2.4, true, false), {
    enableTerrain: false, disableTerrain: true, snapToZero: true, nextActive: false
  });
  assert.deepEqual(HikeMath.resolvePitchTerrainAction(1.8, false, false), {
    enableTerrain: false, disableTerrain: false, snapToZero: true, nextActive: false
  });
});

test('calcMiddleMousePitch tilts up on upward drag, down on downward drag, and clamps to [0, 70]', () => {
  // Dragging UP (deltaY < 0) increases pitch
  const p1 = HikeMath.calcMiddleMousePitch(0, -100);
  assert.ok(p1 > 25 && p1 < 40, `expected smooth upward pitch, got ${p1}`);

  // Dragging further UP clamps strictly to maxPitch = 70
  assert.equal(HikeMath.calcMiddleMousePitch(60, -200), 70);

  // Dragging DOWN (deltaY > 0) decreases pitch and clamps at 0
  const p2 = HikeMath.calcMiddleMousePitch(40, 50);
  assert.ok(p2 < 40 && p2 > 15, `expected smooth downward pitch, got ${p2}`);
  assert.equal(HikeMath.calcMiddleMousePitch(10, 200), 0);
});

test('resolveInitialBaseLayerId defaults to alptopo and automatically falls back from legacy OpenTopoMap', () => {
  // Fresh launch with no localStorage -> Alpska Topo
  assert.equal(HikeMath.resolveInitialBaseLayerId(null, null), 'alptopo');
  assert.equal(HikeMath.resolveInitialBaseLayerId('', ''), 'alptopo');

  // Legacy OpenTopoMap ('topo' or old hike_lay_idx='0') -> automatic fallback to Alpska Topo
  assert.equal(HikeMath.resolveInitialBaseLayerId('topo', null), 'alptopo');
  assert.equal(HikeMath.resolveInitialBaseLayerId(null, '0'), 'alptopo');

  // Valid visible layers are preserved (both new string ID and legacy index migration)
  assert.equal(HikeMath.resolveInitialBaseLayerId('street', null), 'street');
  assert.equal(HikeMath.resolveInitialBaseLayerId('sat', null), 'sat');
  assert.equal(HikeMath.resolveInitialBaseLayerId('vec', null), 'vec');
  assert.equal(HikeMath.resolveInitialBaseLayerId(null, '1'), 'vec');
  assert.equal(HikeMath.resolveInitialBaseLayerId(null, '2'), 'street');
  assert.equal(HikeMath.resolveInitialBaseLayerId(null, '3'), 'sat');
  assert.equal(HikeMath.resolveInitialBaseLayerId(null, '4'), 'alptopo');

  // Unknown or corrupted values -> safe fallback to Alpska Topo
  assert.equal(HikeMath.resolveInitialBaseLayerId('unknown', null), 'alptopo');
  assert.equal(HikeMath.resolveInitialBaseLayerId(null, '99'), 'alptopo');
});

test('calcMiddleMouseCamera computes simultaneous bearing (dx) and pitch (dy) with clean wrap-around and [0, 70] pitch clamp', () => {
  // Dragging right (+100px) and up (-100px) from 0°, 0°
  const c1 = HikeMath.calcMiddleMouseCamera(0, 0, 100, -100);
  assert.equal(c1.bearing, 35);
  assert.equal(c1.pitch, 32);

  // Dragging left (-100px) from 10° rotates counterclockwise to -25°
  const c2 = HikeMath.calcMiddleMouseCamera(10, 40, -100, 50);
  assert.equal(c2.bearing, -25);
  assert.equal(c2.pitch, 24);

  // Wrap-around across +180° stays cleanly inside [-180, 180]
  const c3 = HikeMath.calcMiddleMouseCamera(170, 50, 100, -200);
  assert.equal(c3.bearing, -155);
  assert.equal(c3.pitch, 70);

  // Downward drag clamps pitch at 0 while preserving bearing rotation
  const c4 = HikeMath.calcMiddleMouseCamera(-170, 15, -100, 200);
  assert.equal(c4.bearing, 155);
  assert.equal(c4.pitch, 0);
});

test('calcNorthNeedleDeg and computeNorthAlignState rotate strictly to North without enabling GPS follow or altering center/zoom/pitch', () => {
  assert.equal(HikeMath.calcNorthNeedleDeg(0), 0);
  assert.equal(HikeMath.calcNorthNeedleDeg(60), -60);
  assert.equal(HikeMath.calcNorthNeedleDeg(-45), 45);
  assert.equal(HikeMath.calcNorthNeedleDeg(270), 90);

  // When browsing a remote area (locLock=false, follow=false) with heading-up active (mapRot=true):
  // aligning north disables mapRot, keeps locLock/follow strictly FALSE, and passes ONLY { bearing: 0, duration: 300 }
  const remotePlan = HikeMath.computeNorthAlignState({ locLock: false, follow: false, mapRot: true });
  assert.deepEqual(remotePlan.easeToOpts, { bearing: 0, duration: 300 });
  assert.equal('center' in remotePlan.easeToOpts, false);
  assert.equal('zoom' in remotePlan.easeToOpts, false);
  assert.equal('pitch' in remotePlan.easeToOpts, false);
  assert.equal(remotePlan.nextMapRot, false);
  assert.equal(remotePlan.nextLocLock, false);
  assert.equal(remotePlan.nextFollow, false);

  // When GPS follow was already on (locLock=true), it stays on without forcing a separate jump
  const lockedPlan = HikeMath.computeNorthAlignState({ locLock: true, follow: true, mapRot: true });
  assert.equal(lockedPlan.nextMapRot, false);
  assert.equal(lockedPlan.nextLocLock, true);
  assert.equal(lockedPlan.nextFollow, true);
});

test('3D yellow hiking trails enforce anti-flicker LOD, layer ordering above relief, >=1px width, and clean Z13+ dash', () => {
  const style = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo' });
  const idxOf = (id) => style.layers.findIndex(l => l.id === id);
  const byId = Object.fromEntries(style.layers.map(l => [l.id, l]));

  // All yellow trail layers must render strictly above relief, forest, and contours
  const reliefTop = Math.max(idxOf('at-relief'), idxOf('at-forest'), idxOf('at-contour-minor'), idxOf('at-contour-index'));
  for (const id of ['at-trail-detail-casing', 'at-trail-casing', 'at-trail-detail-highlight', 'at-trail-highlight', 'at-trail-detail-center-low', 'at-trail-detail-dash', 'at-trail-dash']) {
    assert.ok(idxOf(id) > reliefTop, `${id} must be above relief/forest/contours`);
  }

  // Native casing, highlight, and dash share identical minzoom (13) and filter
  assert.equal(byId['at-trail-casing'].minzoom, byId['at-trail-highlight'].minzoom);
  assert.equal(byId['at-trail-highlight'].minzoom, byId['at-trail-dash'].minzoom);
  assert.deepEqual(byId['at-trail-casing'].filter, byId['at-trail-highlight'].filter);
  assert.deepEqual(byId['at-trail-highlight'].filter, byId['at-trail-dash'].filter);

  // Solid center line below Z13 (no dasharray) with minimum width >= 1.0px when highlighted ON for 3D stability; crisp [3.4, 2.0] dash from Z13+
  const styleOn = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', hikingTrailsHighlight: true });
  const byOnId = Object.fromEntries(styleOn.layers.map(l => [l.id, l]));
  assert.equal(byId['at-trail-detail-center-low'].paint['line-dasharray'], undefined);
  assert.ok(byOnId['at-trail-detail-center-low'].paint['line-width'][4] >= 1.0, 'Z10 highlighted trail center width must be >= 1px for 3D stability');
  assert.deepEqual(byId['at-trail-dash'].paint['line-dasharray'], [3.4, 2.0]);
  assert.deepEqual(byId['at-trail-detail-dash'].paint['line-dasharray'], [3.4, 2.0]);

  // Red road/trail segment distance symbol layer configured with alpine red + soft white halo + line-center from Z13+
  const segLayer = byId['at-road-seg-dist'];
  assert.ok(segLayer);
  assert.equal(segLayer.source, 'alptopo-seg-distances');
  assert.equal(segLayer.minzoom, 13);
  assert.equal(segLayer.layout['symbol-placement'], 'line-center');
  assert.equal(segLayer.layout['text-keep-upright'], true);
  assert.equal(segLayer.paint['text-color'], '#c62828');
  assert.equal(segLayer.paint['text-halo-color'], HikeMath.ALPTOPO_QGIS_PALETTE.haloSegDist);
});

test('formatSegmentDistanceLabel and buildRoadSegmentDistanceLabels split junctions, stitch tile cuts, and cap labels', () => {
  assert.equal(HikeMath.formatSegmentDistanceLabel(452), '450 m');
  assert.equal(HikeMath.formatSegmentDistanceLabel(996), '1.0 km');
  assert.equal(HikeMath.formatSegmentDistanceLabel(1240), '1.2 km');
  assert.equal(HikeMath.formatSegmentDistanceLabel(12400), '12 km');
  assert.equal(HikeMath.formatSegmentDistanceLabel(0), '');

  // Build synthetic trail network near Sarajevo (lat ~43.85):
  // - West arm: 18.400 -> 18.405 -> 18.410 (~800 m stitched across tile boundary!)
  // - East arm: 18.410 -> 18.420 (~800 m)
  // - North T-branch: 18.410,43.850 -> 18.410,43.856 (~667 m)
  // - Tiny 55m spur: should be filtered out (< 150 m)
  const features = [
    { type: 'Feature', properties: { class: 'path', subclass: 'path' }, geometry: { type: 'LineString', coordinates: [[18.400, 43.850], [18.405, 43.850]] } },
    { type: 'Feature', properties: { class: 'path', subclass: 'path' }, geometry: { type: 'LineString', coordinates: [[18.405, 43.850], [18.410, 43.850], [18.420, 43.850]] } },
    { type: 'Feature', properties: { class: 'path', subclass: 'path' }, geometry: { type: 'LineString', coordinates: [[18.410, 43.850], [18.410, 43.856]] } },
    { type: 'Feature', properties: { class: 'path', subclass: 'path' }, geometry: { type: 'LineString', coordinates: [[18.420, 43.850], [18.420, 43.8505]] } }
  ];

  const fc = HikeMath.buildRoadSegmentDistanceLabels(features, { minDistM: 150, maxLabels: 20, minLabelSpacingM: 100 });
  assert.equal(fc.type, 'FeatureCollection');
  assert.equal(fc.features.length, 3);
  const dists = fc.features.map(f => f.properties.distM).sort((a, b) => a - b);
  assert.ok(dists[0] >= 620 && dists[0] <= 710, `expected north arm ~667m, got ${dists[0]}`);
  assert.ok(dists[1] >= 750 && dists[1] <= 860, `expected west stitched arm ~802m, got ${dists[1]}`);
  assert.ok(dists[2] >= 750 && dists[2] <= 860, `expected east arm ~802m, got ${dists[2]}`);
  for (const f of fc.features) {
    assert.match(f.properties.label, /^(\d+ m|\d+\.\d km|\d+ km)$/);
  }

  // Enforces strict maxLabels cap for mobile 60 FPS
  const capped = HikeMath.buildRoadSegmentDistanceLabels(features, { minDistM: 150, maxLabels: 2, minLabelSpacingM: 100 });
  assert.equal(capped.features.length, 2);
});

test('computeGpsFollowCameraAction pins user arrow in lower third with jumpTo on routine GPS ticks and cancelPrev', () => {
  const tickNav = HikeMath.computeGpsFollowCameraAction({
    viewportHeight: 844,
    calOn: false,
    isGpsTick: true,
    animateRequested: true,
    movedM: 8,
    navActive: true,
    headingUp: true,
    currentPaddingTop: 295
  });
  assert.deepEqual(tickNav.padding, { top: 295, bottom: 0, left: 0, right: 0 });
  assert.equal(tickNav.mode, 'jumpTo');
  assert.equal(tickNav.cancelPrev, true);

  const tickLargeNav = HikeMath.computeGpsFollowCameraAction({
    viewportHeight: 844,
    calOn: false,
    isGpsTick: true,
    animateRequested: true,
    movedM: 300,
    navActive: true,
    headingUp: false,
    currentPaddingTop: 0
  });
  assert.equal(tickLargeNav.mode, 'jumpTo');
  assert.equal(tickLargeNav.padding.top, 295);

  const manualRecenter = HikeMath.computeGpsFollowCameraAction({
    viewportHeight: 844,
    calOn: false,
    isGpsTick: false,
    animateRequested: true,
    movedM: 500,
    navActive: false,
    headingUp: false,
    currentPaddingTop: 0
  });
  assert.equal(manualRecenter.mode, 'easeTo');
  assert.equal(manualRecenter.padding.top, 295);
  assert.equal(manualRecenter.cancelPrev, true);

  const calMode = HikeMath.computeGpsFollowCameraAction({
    viewportHeight: 844,
    calOn: true,
    isGpsTick: false,
    animateRequested: false
  });
  assert.deepEqual(calMode.padding, { top: 0, bottom: 0, left: 0, right: 0 });
  assert.equal(calMode.mode, 'jumpTo');
});

test('calcBridgeMarkerZIndex keeps user location marker strictly below popups, tooltips, and info cards', () => {
  const normal = HikeMath.calcBridgeMarkerZIndex({ zIndexOffset: 0 });
  const snapped = HikeMath.calcBridgeMarkerZIndex({ zIndexOffset: 520 });
  const userLoc = HikeMath.calcBridgeMarkerZIndex({ zIndexOffset: 1000, isUserLocation: true });
  const userLocByOffset = HikeMath.calcBridgeMarkerZIndex({ zIndexOffset: 1000 });
  const tooltip = HikeMath.calcBridgeMarkerZIndex({ isTooltip: true });

  assert.equal(normal, 5);
  assert.equal(snapped, 8);
  assert.equal(userLoc, 10);
  assert.equal(userLocByOffset, 10);
  assert.equal(tooltip, 30);
  assert.ok(normal < snapped && snapped < userLoc && userLoc < tooltip && tooltip < 1050);
});

test('buildAlpTopoMapLibreStyle sets icon-pitch-alignment: viewport on every symbol layer with icon-image', () => {
  const style = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', trailsOn: false });
  const iconLayers = style.layers.filter(l => l.type === 'symbol' && l.layout && l.layout['icon-image']);
  assert.ok(iconLayers.length >= 12, `expected at least 12 icon symbol layers, got ${iconLayers.length}`);
  for (const layer of iconLayers) {
    assert.equal(
      layer.layout['icon-pitch-alignment'],
      'viewport',
      `layer ${layer.id} must set icon-pitch-alignment: viewport so icons never squish in 3D`
    );
    assert.equal(
      layer.layout['icon-rotation-alignment'],
      'viewport',
      `layer ${layer.id} must set icon-rotation-alignment: viewport`
    );
  }
});

test('buildAlpTopoMapLibreStyle renders permanent water above terrain/waterways, subtle wetlands below hillshade/contours, and distinct opaque intermittent water without tile-seam outlines', () => {
  const style = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', trailsOn: false });
  const ids = style.layers.map(l => l.id);
  const idx = (id) => ids.indexOf(id);

  const waterFill = style.layers.find(l => l.id === 'at-water-fill');
  const waterOutline = style.layers.find(l => l.id === 'at-water-outline');
  const interFill = style.layers.find(l => l.id === 'at-water-intermittent-fill');
  const interOutline = style.layers.find(l => l.id === 'at-water-intermittent-outline');
  const wetlandFill = style.layers.find(l => l.id === 'at-landcover-wetland');
  const wetlandOutline = style.layers.find(l => l.id === 'at-landcover-wetland-outline');
  const waterBasin = style.layers.find(l => l.id === 'at-landuse-water-basin');
  const waterLabel = style.layers.find(l => l.id === 'at-water-label');
  const waterPointLabel = style.layers.find(l => l.id === 'at-water-label-point');

  assert.ok(waterFill, 'at-water-fill layer must exist');
  assert.equal(waterOutline, undefined, 'at-water-outline must be omitted to prevent MVT polygon tile seams');
  assert.ok(interFill, 'at-water-intermittent-fill layer must exist');
  assert.equal(interOutline, undefined, 'at-water-intermittent-outline must be omitted to prevent MVT polygon tile seams');
  assert.ok(wetlandFill, 'at-landcover-wetland layer must exist');
  assert.equal(wetlandOutline, undefined, 'at-landcover-wetland-outline must be removed for clean topo rendering');
  assert.ok(waterBasin, 'at-landuse-water-basin layer must exist');
  assert.ok(waterLabel, 'at-water-label layer must exist');
  assert.ok(waterPointLabel, 'at-water-label-point layer must exist');

  // Subtle topo wetland fill sits below contours (next to forest)
  assert.equal(wetlandFill.paint['fill-color'], '#cfe0d4');
  assert.equal(wetlandFill.paint['fill-opacity'], 0.42);
  assert.ok(idx('at-landcover-wetland') > idx('at-forest'), 'at-landcover-wetland sits right after at-forest');
  assert.ok(idx('at-landcover-wetland') < idx('at-contour-minor'), 'at-landcover-wetland must sit below contours');

  // Landuse water basin includes only reservoir and is 100% opaque to mask submerged waterways & contours
  assert.deepEqual(waterBasin.filter, ['==', ['get', 'class'], 'reservoir']);
  assert.equal(waterBasin.paint['fill-opacity'], 1);

  // Permanent water keeps full lake fill, excludes intermittent=1 and erroneous Bačevo 1223774057 (both get/id and top-level id)
  const wfStr = JSON.stringify(waterFill.filter);
  const ifStr = JSON.stringify(interFill.filter);
  assert.equal(waterFill['source-layer'], 'water');
  assert.equal(waterFill.paint['fill-color'], HikeMath.ALPTOPO_WATER_PALETTE.day.lakeFill);
  assert.equal(waterFill.paint['fill-opacity'], 1);
  assert.ok(wfStr.includes('["!=",["get","intermittent"],1]'), 'at-water-fill excludes intermittent water');
  assert.ok(wfStr.includes('["!=",["get","id"],1223774057]') && wfStr.includes('["!=",["id"],1223774057]'), 'at-water-fill excludes Bačevo 1223774057');

  // Intermittent water is opaque desaturated water tint (masks submerged wires & contours cleanly) and excludes Bačevo 1223774057
  assert.equal(interFill.paint['fill-color'], HikeMath.ALPTOPO_WATER_PALETTE.day.lakeIntermittentFill);
  assert.equal(interFill.paint['fill-opacity'], 1);
  assert.notEqual(interFill.paint['fill-color'], waterFill.paint['fill-color']);
  assert.ok(ifStr.includes('["==",["get","intermittent"],1]'), 'at-water-intermittent-fill matches intermittent=1');
  assert.ok(ifStr.includes('["!=",["get","id"],1223774057]') && ifStr.includes('["!=",["id"],1223774057]'), 'at-water-intermittent-fill excludes Bačevo 1223774057');

  // Both lake label layers hide erroneous Bačevo label
  assert.ok(JSON.stringify(waterLabel.filter).includes('"Bačevo"'), 'at-water-label must exclude Bačevo');
  assert.ok(JSON.stringify(waterPointLabel.filter).includes('"Bačevo"'), 'at-water-label-point must exclude Bačevo');

  // Permanent & intermittent water and reservoirs sit strictly ABOVE relief, forest, grass, park, contours & waterways
  for (const terrainId of ['at-relief', 'at-landcover-grass', 'at-forest', 'at-landcover-wetland', 'at-park-fill', 'at-contour-minor', 'at-contour-index', 'at-waterway-stream', 'at-waterway-river']) {
    assert.ok(idx('at-landuse-water-basin') > idx(terrainId), `at-landuse-water-basin must be above ${terrainId}`);
    assert.ok(idx('at-water-intermittent-fill') > idx(terrainId), `at-water-intermittent-fill must be above ${terrainId}`);
    assert.ok(idx('at-water-fill') > idx(terrainId), `at-water-fill must be above ${terrainId}`);
  }
  assert.ok(idx('at-water-fill') > idx('at-water-intermittent-fill'), 'permanent water fill sits on top of intermittent water fill');
});

test('buildAlpTopoMapLibreStyle includes dedicated hike-radius GeoJSON source and fill/line/half/spoke/point layers', () => {
  const style = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', trailsOn: false });
  assert.ok(style.sources['hike-radius'], 'hike-radius GeoJSON source must exist');
  assert.equal(style.sources['hike-radius'].type, 'geojson');

  const expectedLayers = [
    'hike-radius-fill',
    'hike-radius-half',
    'hike-radius-casing',
    'hike-radius-line',
    'hike-radius-spoke-casing',
    'hike-radius-spoke',
    'hike-radius-points'
  ];
  const ids = style.layers.map(l => l.id);
  for (const layerId of expectedLayers) {
    const layer = style.layers.find(l => l.id === layerId);
    assert.ok(layer, `layer ${layerId} must exist`);
    assert.equal(layer.source, 'hike-radius');
  }
  assert.ok(ids.indexOf('hike-radius-fill') > ids.indexOf('at-water-fill'), 'radius layers must sit above map terrain & water');
  assert.ok(ids.indexOf('hike-radius-line') > ids.indexOf('hike-radius-fill'), 'radius line sits above radius fill');
});

test('buildGeodeticCircleRing and buildRadiusGeoJson compute exact 64-point geodetic circles at mid and high latitudes', () => {
  const havM = (a, b) => {
    const R = 6371008.8;
    const dLat = (b.lat - a.lat) * Math.PI / 180;
    const dLng = (b.lng - a.lng) * Math.PI / 180;
    const s = Math.sin(dLat / 2) ** 2 +
      Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  };
  for (const [lat, lng, radiusM] of [[43.4709, 17.1121, 1000], [60.1699, 24.9384, 2500]]) {
    const ring = HikeMath.buildGeodeticCircleRing({ lat, lng }, radiusM, 64);
    assert.equal(ring.length, 65, '64 segments must produce 65 closed coordinates');
    assert.deepEqual(ring[0], ring[64], 'ring must be closed');
    // Verify N (0), E (16), S (32), W (48) vertices match exact geodetic radius within 0.5%
    for (const idx of [0, 16, 32, 48]) {
      const pt = { lat: ring[idx][1], lng: ring[idx][0] };
      const d = havM({ lat, lng }, pt);
      const errPct = Math.abs(d - radiusM) / radiusM * 100;
      assert.ok(errPct < 0.5, `vertex ${idx} at lat ${lat} expected ${radiusM}m, got ${d.toFixed(2)}m (${errPct.toFixed(3)}% err)`);
    }
  }

  const center = { lat: 43.856, lng: 18.413 };
  const edge = HikeMath.destinationPoint(center.lat, center.lng, 500, 45);
  const fc = HikeMath.buildRadiusGeoJson(center, 500, { edge, steps: 64 });
  assert.equal(fc.type, 'FeatureCollection');
  const kinds = fc.features.map(f => f.properties.kind);
  assert.ok(kinds.includes('outer'), 'includes outer polygon');
  assert.ok(kinds.includes('half'), 'includes 50% reference ring');
  assert.ok(kinds.includes('spoke'), 'includes center->edge spoke');
  assert.ok(kinds.includes('center'), 'includes center point');
  assert.ok(kinds.includes('edge'), 'includes edge point');
  const outer = fc.features.find(f => f.properties.kind === 'outer');
  assert.equal(outer.geometry.type, 'Polygon');
  assert.equal(outer.geometry.coordinates[0].length, 65);
});

test('resolveInitialGloveMode activates Glove Mode strictly when localStorage hike_touch is explicitly "0"', () => {
  assert.equal(HikeMath.resolveInitialGloveMode(null), false);
  assert.equal(HikeMath.resolveInitialGloveMode(undefined), false);
  assert.equal(HikeMath.resolveInitialGloveMode(''), false);
  assert.equal(HikeMath.resolveInitialGloveMode('1'), false);
  assert.equal(HikeMath.resolveInitialGloveMode('0'), true);
});

test('computeCompassPillState respects permanent and session dismissals and formats drift/accuracy states cleanly', () => {
  const drift = HikeMath.computeCompassPillState({ mapRot: true, calOn: false, calDone: false, driftDeg: 18.4, sensAcc: 10 });
  assert.equal(drift.visible, true);
  assert.equal(drift.warn, true);
  assert.equal(drift.text, 'Poravnaj kompas · skrenuto +18°');

  const badAcc = HikeMath.computeCompassPillState({ mapRot: true, calOn: false, calDone: false, driftDeg: null, sensAcc: 45 });
  assert.equal(badAcc.visible, true);
  assert.equal(badAcc.warn, true);
  assert.equal(badAcc.text, 'Poravnaj kompas');

  const permHidden = HikeMath.computeCompassPillState({ mapRot: true, calOn: false, calDone: false, driftDeg: 20, dismissedPermanently: true });
  assert.equal(permHidden.visible, false);

  const sessHidden = HikeMath.computeCompassPillState({ mapRot: true, calOn: false, calDone: false, driftDeg: 20, dismissedSession: true });
  assert.equal(sessHidden.visible, false);

  const northUp = HikeMath.computeCompassPillState({ mapRot: false, calOn: false, calDone: false, driftDeg: 20 });
  assert.equal(northUp.visible, false);
});

test('resolveSmartNavButtonState maps all 4 states (A, B, C, D) and bearing boundary thresholds accurately', () => {
  // State A: free browsing + rotated (|bearing| > 2°)
  const stA = HikeMath.resolveSmartNavButtonState({ locLock: false, follow: false, mapRot: false, bearing: 42 });
  assert.equal(stA.state, 'free-rot');
  assert.equal(stA.code, 'A');
  assert.equal(stA.variant, 'white');
  assert.equal(stA.icon, 'compass-needle');
  assert.equal(stA.needleDeg, -42);

  // Wrapped negative/360° bearing: 357° is -3° (|3| > 2 -> State A), 359° is -1° (|1| <= 2 -> State B)
  const stAWrap = HikeMath.resolveSmartNavButtonState({ locLock: false, mapRot: false, bearing: 357 });
  assert.equal(stAWrap.state, 'free-rot');
  assert.equal(stAWrap.needleDeg, 3);

  // State B: free browsing + North-aligned (|bearing| <= 2°)
  for (const b of [0, 1.5, -1.5, 2, -2, 359]) {
    const stB = HikeMath.resolveSmartNavButtonState({ locLock: false, follow: false, mapRot: false, bearing: b });
    assert.equal(stB.state, 'free-north', `bearing ${b} should be State B`);
    assert.equal(stB.code, 'B');
    assert.equal(stB.variant, 'white');
    assert.equal(stB.icon, 'gps-target');
  }

  // State C: GPS follow active, North-Up
  const stC = HikeMath.resolveSmartNavButtonState({ locLock: true, mapRot: false, bearing: 0 });
  assert.equal(stC.state, 'follow-north');
  assert.equal(stC.code, 'C');
  assert.equal(stC.variant, 'green');
  assert.equal(stC.icon, 'gps-target-active');

  // State D: GPS follow + Compass Heading-Up active
  const stD = HikeMath.resolveSmartNavButtonState({ locLock: true, mapRot: true, bearing: 115 });
  assert.equal(stD.state, 'follow-heading');
  assert.equal(stD.code, 'D');
  assert.equal(stD.variant, 'green');
  assert.equal(stD.icon, 'compass-active');
  assert.equal(stD.needleDeg, -115);
});

test('computeSmartNavButtonAction enforces exact A->B, B->C, C->D, D->C click transitions', () => {
  // State A click: ONLY rotate to North (300ms), strictly NEVER jump to GPS
  const actA = HikeMath.computeSmartNavButtonAction({ locLock: false, mapRot: false, bearing: -60 });
  assert.equal(actA.fromState, 'free-rot');
  assert.equal(actA.action, 'align-north-only');
  assert.equal(actA.nextLocLock, false);
  assert.equal(actA.nextFollow, false);
  assert.equal(actA.nextMapRot, false);
  assert.equal(actA.centerOnUser, false);
  assert.equal(actA.preservePitch, true);
  assert.deepEqual(actA.easeToOpts, { bearing: 0, duration: 300 });
  assert.equal(actA.expectedNextState, 'free-north');

  // State B click: enable GPS follow (North-Up), center in lower third preserving 3D pitch
  const actB = HikeMath.computeSmartNavButtonAction({ locLock: false, mapRot: false, bearing: 1 });
  assert.equal(actB.fromState, 'free-north');
  assert.equal(actB.action, 'enable-follow-north');
  assert.equal(actB.nextLocLock, true);
  assert.equal(actB.nextMapRot, false);
  assert.equal(actB.centerOnUser, true);
  assert.equal(actB.lowerThird, true);
  assert.equal(actB.preservePitch, true);
  assert.equal(actB.expectedNextState, 'follow-north');

  // State C click: enable Compass / Heading-Up while keeping GPS follow in lower third
  const actC = HikeMath.computeSmartNavButtonAction({ locLock: true, mapRot: false, bearing: 0 });
  assert.equal(actC.fromState, 'follow-north');
  assert.equal(actC.action, 'enable-heading-up');
  assert.equal(actC.nextLocLock, true);
  assert.equal(actC.nextMapRot, true);
  assert.equal(actC.lowerThird, true);
  assert.equal(actC.expectedNextState, 'follow-heading');

  // State D click: disable Heading-Up and ease bearing to 0, KEEPING GPS follow active
  const actD = HikeMath.computeSmartNavButtonAction({ locLock: true, mapRot: true, bearing: 75 });
  assert.equal(actD.fromState, 'follow-heading');
  assert.equal(actD.action, 'disable-heading-up-keep-follow');
  assert.equal(actD.nextLocLock, true);
  assert.equal(actD.nextMapRot, false);
  assert.deepEqual(actD.easeToOpts, { bearing: 0, duration: 300 });
  assert.equal(actD.expectedNextState, 'follow-north');
});

test('computeDragStartNavState disables GPS follow and Heading-Up and resolves to State A or B immediately', () => {
  const dragRot = HikeMath.computeDragStartNavState(48);
  assert.equal(dragRot.nextLocLock, false);
  assert.equal(dragRot.nextFollow, false);
  assert.equal(dragRot.nextMapRot, false);
  assert.equal(dragRot.buttonState.state, 'free-rot');
  assert.equal(dragRot.buttonState.needleDeg, -48);

  const dragNorth = HikeMath.computeDragStartNavState(0.5);
  assert.equal(dragNorth.nextLocLock, false);
  assert.equal(dragNorth.nextFollow, false);
  assert.equal(dragNorth.nextMapRot, false);
  assert.equal(dragNorth.buttonState.state, 'free-north');
});

test('Alpska Topo road & track layers preserve 100% skripta_v6 palette, OpenTopoMap zoom tiers, relief ordering, and 3D minzoom/filter uniformity', () => {
  const style = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo' });
  const P = HikeMath.ALPTOPO_QGIS_PALETTE;
  const idxOf = (id) => style.layers.findIndex(l => l.id === id);
  const byId = Object.fromEntries(style.layers.map(l => [l.id, l]));

  assert.equal(style.sources['alptopo-detail-roads'].type, 'geojson');

  // 1. Strict color preservation (100% skripta_v6.py palette, zero OpenTopoMap color overrides)
  assert.equal(byId['at-road-primary-fill'].paint['line-color'], P.roadPrimaryFill);
  assert.equal(byId['at-road-primary-casing'].paint['line-color'], P.roadPrimaryCasing);
  assert.equal(byId['at-road-secondary-fill'].paint['line-color'], P.roadSecondaryFill);
  assert.equal(byId['at-road-secondary-casing'].paint['line-color'], P.roadSecondaryCasing);
  assert.equal(byId['at-road-tertiary-fill'].paint['line-color'], P.roadSecondaryFill);
  assert.equal(byId['at-road-tertiary-casing'].paint['line-color'], P.roadSecondaryCasing);
  assert.equal(byId['at-road-minor-fill'].paint['line-color'], P.roadMinorFill);
  assert.equal(byId['at-road-minor-casing'].paint['line-color'], P.roadMinorCasing);
  assert.equal(byId['at-road-minor-detail-fill'].paint['line-color'], P.roadMinorFill);
  assert.equal(byId['at-road-minor-detail-casing'].paint['line-color'], P.roadMinorCasing);
  assert.equal(byId['at-track-dots'].paint['line-color'], P.trackDots);
  assert.equal(byId['at-track-detail-dots'].paint['line-color'], P.trackDots);

  // 2. Zoom-tier hierarchy: primary/secondary (Z6-Z8+), tertiary (Z9, 1.4-1.8px at Z10-Z11), minor/unclassified/residential (Z11, 1.2px+), track (Z11)
  assert.ok(byId['at-road-primary-fill'].minzoom <= 6);
  assert.ok(byId['at-road-secondary-fill'].minzoom <= 8);
  assert.equal(byId['at-road-tertiary-fill'].minzoom, 9);
  assert.equal(byId['at-road-tertiary-casing'].minzoom, 9);
  // Tertiary width stops: Z10 -> 1.5px, Z11 -> 1.8px (within 1.4-1.8px range with crisp casing)
  const tertFillW = byId['at-road-tertiary-fill'].paint['line-width'];
  assert.ok(tertFillW[tertFillW.indexOf(10) + 1] >= 1.4 && tertFillW[tertFillW.indexOf(10) + 1] <= 1.8);
  assert.ok(tertFillW[tertFillW.indexOf(11) + 1] >= 1.4 && tertFillW[tertFillW.indexOf(11) + 1] <= 1.8);

  // Minor/unclassified/residential/service unified at Z11 with 1.2px sharp line scaling smoothly to Z14+
  for (const id of ['at-road-minor-detail-casing', 'at-road-minor-casing', 'at-road-minor-detail-fill', 'at-road-minor-fill']) {
    assert.equal(byId[id].minzoom, 11, `${id} must have minzoom 11`);
    const filterClasses = byId[id].filter[2][1];
    for (const cls of ['minor', 'unclassified', 'residential', 'service']) {
      assert.ok(filterClasses.includes(cls), `${id} filter must include ${cls}`);
    }
  }
  const minorFillW = byId['at-road-minor-fill'].paint['line-width'];
  assert.equal(minorFillW[minorFillW.indexOf(11) + 1], 1.2);
  assert.ok(minorFillW[minorFillW.indexOf(14) + 1] > 2.0);
  assert.deepEqual(byId['at-road-minor-detail-fill'].paint['line-width'], byId['at-road-minor-fill'].paint['line-width']);
  assert.deepEqual(byId['at-road-minor-detail-casing'].paint['line-width'], byId['at-road-minor-casing'].paint['line-width']);

  // Track clean Z12/Z14 dots-only handoff across detail [12, 14) & native [14, ∞)
  assert.equal(byId['at-track-detail-dots'].minzoom, 12);
  assert.equal(byId['at-track-detail-dots'].maxzoom, 14);
  assert.equal(byId['at-track-dots'].minzoom, 14);
  assert.deepEqual(byId['at-track-detail-dots'].filter, ['==', ['get', 'class'], 'track']);
  assert.deepEqual(byId['at-track-dots'].filter, ['==', ['get', 'class'], 'track']);
  assert.deepEqual(byId['at-track-detail-dots'].paint['line-width'], byId['at-track-dots'].paint['line-width']);
  assert.deepEqual(byId['at-track-dots'].paint['line-dasharray'], [0.15, 2.3]);

  // 3. Casing & fill pairs always share identical minzoom & filter (no partial 3D pop-in)
  const pairs = [
    ['at-road-primary-casing', 'at-road-primary-fill'],
    ['at-road-secondary-casing', 'at-road-secondary-fill'],
    ['at-road-tertiary-casing', 'at-road-tertiary-fill'],
    ['at-road-tertiary-detail-casing', 'at-road-tertiary-detail-fill'],
    ['at-road-minor-casing', 'at-road-minor-fill'],
    ['at-road-minor-detail-casing', 'at-road-minor-detail-fill']
  ];
  for (const [casingId, fillId] of pairs) {
    assert.equal(byId[casingId].minzoom, byId[fillId].minzoom, `${casingId} and ${fillId} must share identical minzoom`);
    assert.deepEqual(byId[casingId].filter, byId[fillId].filter, `${casingId} and ${fillId} must share identical filter`);
    assert.ok(idxOf(casingId) < idxOf(fillId), `${casingId} must draw below ${fillId}`);
  }

  // 4. All road & track layers sit strictly ABOVE relief, forest, and contours
  const reliefTop = Math.max(idxOf('at-relief'), idxOf('at-forest'), idxOf('at-contour-minor'), idxOf('at-contour-index'));
  for (const id of [
    'at-track-detail-dots', 'at-track-dots',
    'at-road-minor-detail-casing', 'at-road-minor-casing', 'at-road-minor-detail-fill', 'at-road-minor-fill',
    'at-road-tertiary-detail-casing', 'at-road-tertiary-casing', 'at-road-tertiary-detail-fill', 'at-road-tertiary-fill',
    'at-road-secondary-casing', 'at-road-secondary-fill',
    'at-road-primary-casing', 'at-road-primary-fill'
  ]) {
    assert.ok(idxOf(id) > reliefTop, `${id} must sit strictly above relief/forest/contours`);
  }
});

test('Single-window Radius helpers resolve initial size and step cleanly without secondary sheet', () => {
  assert.equal(HikeMath.resolveInitialRadiusMeters('', null), 500);
  assert.equal(HikeMath.resolveInitialRadiusMeters('1250', null), 1250);
  assert.equal(HikeMath.resolveInitialRadiusMeters('500', 2000), 2000, 'active radius takes precedence over saved string');
  assert.equal(HikeMath.resolveInitialRadiusMeters('5', null), 500, 'sub-minimum invalid string falls back to 500 m');
  assert.equal(HikeMath.resolveInitialRadiusMeters('9999999', null), 500000, 'clamps max radius safely');

  assert.equal(HikeMath.stepRadiusMeters(500, -1), 450);
  assert.equal(HikeMath.stepRadiusMeters(500, 1), 600);
  assert.equal(HikeMath.stepRadiusMeters(2000, 1), 2500);
  assert.equal(HikeMath.stepRadiusMeters(2000, -1), 1900);
  assert.equal(HikeMath.stepRadiusMeters(50, -1), 50, 'clamps at 50 m minimum');
});

test('buildTrailNavSunDisplay always surfaces readable sunset/darkness time when valid and omits cleanly when missing', () => {
  const fmt = ms => {
    const d = new Date(ms);
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  };
  const ss = Date.UTC(2026, 6, 15, 18, 20);
  const dusk = Date.UTC(2026, 6, 15, 18, 55);

  // Daytime arrival before sunset -> calm info badge showing darkness ("Mrak")
  const day = HikeMath.buildTrailNavSunDisplay({
    etaMs: Date.UTC(2026, 6, 15, 14, 10),
    sunsetMs: ss,
    duskMs: dusk,
    hasFix: true,
    fmtHm: fmt
  });
  assert.deepEqual(day, { text: 'Mrak 18:55', tone: 'info' });

  // Arrival between sunset and dusk -> amber warn badge showing sunset
  const twi = HikeMath.buildTrailNavSunDisplay({
    etaMs: Date.UTC(2026, 6, 15, 18, 35),
    sunsetMs: ss,
    duskMs: dusk,
    hasFix: true,
    fmtHm: fmt
  });
  assert.deepEqual(twi, { text: 'Zalazak 18:20', tone: 'warn' });

  // Arrival after civil dusk -> red danger badge showing darkness
  const dark = HikeMath.buildTrailNavSunDisplay({
    etaMs: Date.UTC(2026, 6, 15, 19, 15),
    sunsetMs: ss,
    duskMs: dusk,
    hasFix: true,
    fmtHm: fmt
  });
  assert.deepEqual(dark, { text: 'Mrak 18:55', tone: 'danger' });

  // Waiting for GPS fix still shows darkness time cleanly
  const wait = HikeMath.buildTrailNavSunDisplay({
    etaMs: NaN,
    sunsetMs: ss,
    duskMs: dusk,
    hasFix: false,
    fmtHm: fmt
  });
  assert.deepEqual(wait, { text: 'Mrak 18:55', tone: 'info' });

  // Polar/missing astronomical data cleanly returns empty (no blank placeholder)
  const none = HikeMath.buildTrailNavSunDisplay({
    etaMs: Date.UTC(2026, 6, 15, 14, 10),
    sunsetMs: NaN,
    duskMs: NaN,
    hasFix: true,
    fmtHm: fmt
  });
  assert.deepEqual(none, { text: '', tone: '' });
});

test('buildNavDestinationTexts eliminates duplicate Cilj and arrival labels across walking, final stretch, and arrival', () => {
  // Active hiking with upcoming turn
  const mid = HikeMath.buildNavDestinationTexts({
    atEnd: false,
    isFinishTurn: false,
    hasFix: true,
    routeName: 'Maglić vrh',
    turnLabel: 'Skreni desno',
    turnName: 'Greben',
    turnDistText: '180 m',
    remDistText: '2.4 km'
  });
  assert.equal(mid.turnDist, '180 m');
  assert.equal(mid.distMain, '2.4 km');
  assert.equal(mid.distLbl, 'DO CILJA');
  assert.equal(mid.footText, 'Skreni desno · Greben');

  // Final stretch ("finish" turn) avoids repeating "DO CILJA" beside "CILJ" and avoids "Cilj · Cilj"
  const fin = HikeMath.buildNavDestinationTexts({
    atEnd: false,
    isFinishTurn: true,
    hasFix: true,
    routeName: 'Cilj',
    turnLabel: 'Cilj',
    turnDistText: '420 m',
    remDistText: '420 m'
  });
  assert.equal(fin.turnDist, 'CILJ');
  assert.equal(fin.distMain, '420 m');
  assert.equal(fin.distLbl, 'PREOSTALO');
  assert.equal(fin.footText, 'Prati stazu');

  // Arrival (atEnd) shows "Stigao si!" strictly once without duplicate "CILJ" or "Cilj dostignut"
  const arr = HikeMath.buildNavDestinationTexts({
    atEnd: true,
    isFinishTurn: true,
    hasFix: true,
    routeName: 'Maglić vrh',
    remDistText: '8 m'
  });
  assert.equal(arr.turnDist, '✓');
  assert.equal(arr.distMain, 'Stigao si!');
  assert.equal(arr.distLbl, '');
  assert.equal(arr.etaSub, '');
  assert.equal(arr.footText, 'Maglić vrh');
});

test('resolveRadiusPanelDismissAction handles outside, escape, popstate, green confirm, and off actions cleanly', () => {
  const confirmOk = HikeMath.resolveRadiusPanelDismissAction({
    trigger: 'confirm',
    inputVal: '850',
    currentRadiusM: 500
  });
  assert.deepEqual(confirmOk, {
    closePanel: true,
    applyRadiusM: 850,
    clearCircle: false,
    popHistory: true
  });

  const confirmFallback = HikeMath.resolveRadiusPanelDismissAction({
    trigger: 'confirm',
    inputVal: 'abc',
    currentRadiusM: 1200
  });
  assert.equal(confirmFallback.applyRadiusM, 1200);
  assert.equal(confirmFallback.closePanel, true);
  assert.equal(confirmFallback.clearCircle, false);
  assert.equal(confirmFallback.popHistory, true);

  assert.equal(
    HikeMath.resolveRadiusPanelDismissAction({ trigger: 'confirm', inputVal: '3', currentRadiusM: 500 }).applyRadiusM,
    500
  );
  assert.equal(
    HikeMath.resolveRadiusPanelDismissAction({ trigger: 'confirm', inputVal: '10', currentRadiusM: 500 }).applyRadiusM,
    10
  );
  assert.equal(
    HikeMath.resolveRadiusPanelDismissAction({ trigger: 'confirm', inputVal: '999999', currentRadiusM: 500 }).applyRadiusM,
    500000
  );

  for (const trigger of ['outside', 'escape']) {
    const res = HikeMath.resolveRadiusPanelDismissAction({ trigger, inputVal: '999', currentRadiusM: 500 });
    assert.deepEqual(res, {
      closePanel: true,
      applyRadiusM: null,
      clearCircle: false,
      popHistory: true
    });
  }

  const backRes = HikeMath.resolveRadiusPanelDismissAction({ trigger: 'popstate', currentRadiusM: 500 });
  assert.deepEqual(backRes, {
    closePanel: true,
    applyRadiusM: null,
    clearCircle: false,
    popHistory: false
  });

  const offRes = HikeMath.resolveRadiusPanelDismissAction({ trigger: 'off', currentRadiusM: 500 });
  assert.deepEqual(offRes, {
    closePanel: true,
    applyRadiusM: null,
    clearCircle: true,
    popHistory: true
  });
});

test('Vektor (Offline) base layer uses strictly the exact same openmaptiles vector tile + offline glyph font cache as Alpska Topo', () => {
  const style = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'vec', trailsOn: false });
  const vecLayers = style.layers.filter(l => l.id.startsWith('vec-'));
  assert.ok(vecLayers.length >= 8, 'vec base layer should define vector style layers');

  const allowedFonts = new Set(HikeMath.ALPTOPO_GLYPH_FONTS);
  for (const layer of vecLayers) {
    assert.equal(layer.layout?.visibility, 'visible', `${layer.id} should be visible when activeBase is vec`);
    if (layer.type !== 'background') {
      assert.equal(layer.source, 'openmaptiles', `${layer.id} must read strictly from shared openmaptiles offline cache`);
    }
    const fonts = layer.layout?.['text-font'];
    if (Array.isArray(fonts)) {
      for (const f of fonts) {
        assert.ok(allowedFonts.has(f), `${layer.id} font "${f}" must be in ALPTOPO_GLYPH_FONTS offline font cache`);
      }
    }
  }
});

test('calcHorizonSamplingSpec scales canvas backing store by DPR and increases ray/step density on wide PC monitors', () => {
  const mob = HikeMath.calcHorizonSamplingSpec(390, 320, 2, 32.94);
  assert.equal(mob.canvasW, 780);
  assert.equal(mob.canvasH, 640);
  assert.equal(mob.dpr, 2);
  assert.equal(mob.numRays, 2160);
  assert.equal(mob.stepCount, 132);

  const pc = HikeMath.calcHorizonSamplingSpec(1440, 440, 2, 32.94);
  assert.equal(pc.canvasW, 2880);
  assert.equal(pc.canvasH, 880);
  assert.equal(pc.dpr, 2);
  assert.ok(pc.numRays >= 3600, `PC 1440px should sample >= 3600 rays, got ${pc.numRays}`);
  assert.equal(pc.stepCount, 176);
  assert.ok(pc.skylineCols >= 1200, `PC skyline should sample >= 1200 columns, got ${pc.skylineCols}`);

  // DPR caps safely at 3 and floors cleanly at 1
  assert.equal(HikeMath.calcHorizonSamplingSpec(1200, 400, 4, 33).dpr, 3);
  assert.equal(HikeMath.calcHorizonSamplingSpec(1200, 400, 0, 33).dpr, 1);
});

test('extractHorizonRidgeChains connects interior mountain ridge crests smoothly across 0°/360° North wraparound', () => {
  const obsLat = 45.9237, obsLng = 6.8694, obsEle = 1035;
  const twoRidgeDem = (lat, lng) => {
    const dLatM = (lat - obsLat) * 111320;
    const dLngM = (lng - obsLng) * 111320 * Math.cos(obsLat * Math.PI / 180);
    // Two overlapping East-West ridges directly North (spanning 345° -> 0° -> 15°)
    if (dLatM > 2400 && dLatM < 3200 && Math.abs(dLngM) < 4000) return 1380;
    if (dLatM > 15000 && dLatM < 18500 && Math.abs(dLngM) < 12000) return 4400;
    return obsEle;
  };
  const prof = HikeMath.computeHorizonProfile(obsLat, obsLng, obsEle, twoRidgeDem, {
    numRays: 720, stepCount: 120, eyeHeightM: 2, maxDistM: 40000
  });
  const chains = HikeMath.extractHorizonRidgeChains(prof, 0, 34);
  assert.ok(chains.length >= 1, 'should extract continuous foreground ridge chain due North');
  const main = chains.reduce((a, b) => (b.pts.length > a.pts.length ? b : a), chains[0]);
  assert.ok(main.pts.length >= 20, `expected long connected ridge chain across North, got ${main.pts.length}`);
  assert.ok(main.pts.some(p => p.relAz < -5) && main.pts.some(p => p.relAz > 5), 'ridge chain must cross 0°/360° seamlessly without splitting');
});

test('computeInitialCarNavHeading computes route segment bearing when stationary and uses fresh GPS course when moving', () => {
  // Route heading roughly East-Northeast (~68°) with an initial coincident/2m duplicate point
  const routePts = [
    { lat: 43.85600, lng: 18.41300 },
    { lat: 43.85601, lng: 18.41301 }, // < 2m duplicate -> must be skipped
    { lat: 43.85680, lng: 18.41580 }, // ~240m ENE (~68°)
    { lat: 43.85800, lng: 18.41900 }
  ];

  // Stationary vehicle (heading === null, speed === 0) -> uses route bearing, NOT 0°
  const stationary = HikeMath.computeInitialCarNavHeading({
    gpsHeading: null,
    gpsSpeedMs: 0,
    headingFresh: false,
    routePts,
    pos: { lat: 43.85600, lng: 18.41300 }
  });
  assert.equal(stationary.source, 'route');
  assert.ok(stationary.headingDeg > 60 && stationary.headingDeg < 78, `expected ENE route bearing ~68°, got ${stationary.headingDeg}`);

  // Pre-fix (no pos yet) -> still derives bearing from route start
  const preFix = HikeMath.computeInitialCarNavHeading({
    gpsHeading: null,
    gpsSpeedMs: null,
    headingFresh: false,
    routePts,
    pos: null
  });
  assert.equal(preFix.source, 'route');
  assert.equal(preFix.headingDeg, stationary.headingDeg);

  // Moving vehicle with fresh GPS course -> prefers live GPS course
  const moving = HikeMath.computeInitialCarNavHeading({
    gpsHeading: 215.4,
    gpsSpeedMs: 12,
    headingFresh: true,
    routePts,
    pos: { lat: 43.85600, lng: 18.41300 }
  });
  assert.equal(moving.source, 'gps');
  assert.equal(moving.headingDeg, 215.4);
});

test('resolveCarNavViewModeConfig maps 3D default (pitch 62, lower-fourth padding 0.58, terrain off, zoom 18.6) and 2D (pitch 0, padding 0.52, terrain off, zoom 18.0) with Heading-Up', () => {
  const m3d = HikeMath.resolveCarNavViewModeConfig('3d');
  assert.equal(m3d.mode, '3d');
  assert.equal(m3d.nextMode, '2d');
  assert.equal(m3d.pitch, 62);
  assert.equal(m3d.paddingFraction, 0.58);
  assert.equal(m3d.startupZoom, 18.6);
  assert.equal(m3d.terrainEnabled, false);
  assert.equal(m3d.headingUp, true);
  assert.equal(m3d.label, '3D');

  const m2d = HikeMath.resolveCarNavViewModeConfig('2d');
  assert.equal(m2d.mode, '2d');
  assert.equal(m2d.nextMode, '3d');
  assert.equal(m2d.pitch, 0);
  assert.equal(m2d.paddingFraction, 0.52);
  assert.equal(m2d.startupZoom, 18.0);
  assert.equal(m2d.terrainEnabled, false);
  assert.equal(m2d.headingUp, true);
  assert.equal(m2d.label, '2D');
});

test('computeCarNavPadding places marker at ~79% (3D) / ~76% (2D) from top and enforces bottom bar clearance on short screens', () => {
  // Standard mobile portrait 844px without centered bottom bar
  const p3d = HikeMath.computeCarNavPadding({ viewportHeight: 844, viewMode: '3d', bottomUiHeightPx: 0 });
  assert.equal(p3d.top, Math.round(844 * 0.58));
  assert.equal(p3d.bottom, 0);
  const yRatio3d = (844 + p3d.top) / (2 * 844);
  assert.ok(yRatio3d >= 0.78 && yRatio3d <= 0.82, `expected 3D marker Y ratio in [0.78, 0.82], got ${yRatio3d}`);

  const p2d = HikeMath.computeCarNavPadding({ viewportHeight: 844, viewMode: '2d', bottomUiHeightPx: 0 });
  assert.equal(p2d.top, Math.round(844 * 0.52));
  const yRatio2d = (844 + p2d.top) / (2 * 844);
  assert.ok(yRatio2d >= 0.74 && yRatio2d <= 0.78, `expected 2D marker Y ratio in [0.74, 0.78], got ${yRatio2d}`);

  // Short screen (420px) with 88px bottom bar -> must keep arrow bottom edge >= 44px above bottom bar
  const pShort = HikeMath.computeCarNavPadding({ viewportHeight: 420, viewMode: '3d', bottomUiHeightPx: 88, clearancePx: 44 });
  const markerCenterY = (420 + pShort.top) / 2;
  const arrowBottomY = markerCenterY + 18;
  const bottomBarTopY = 420 - 88;
  assert.ok(bottomBarTopY - arrowBottomY >= 44, `expected >=44px clearance above bottom bar, got ${bottomBarTopY - arrowBottomY}px`);
});

test('calcCarSpeedZoomTarget and stepCarAutoZoom apply closer 3D/2D speed tiers, prevent 49<->51 km/h jitter, handle speed===null, zoom in <220m turn, and honor 9s manual pause', () => {
  assert.ok(HikeMath.CAR_AUTO_ZOOM_PAUSE_MS >= 8000 && HikeMath.CAR_AUTO_ZOOM_PAUSE_MS <= 10000);

  // 0) Exact 3D vs 2D speed zoom tiers (3D is +0.6 closer than 2D)
  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(15, null, null, '3d') - 18.6) < 0.01);
  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(50, null, null, '3d') - 18.1) < 0.01);
  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(80, null, null, '3d') - 17.4) < 0.01);
  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(110, null, null, '3d') - 16.7) < 0.01);
  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(135, null, null, '3d') - 16.1) < 0.01);

  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(15, null, null, '2d') - 18.0) < 0.01);
  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(50, null, null, '2d') - 17.5) < 0.01);
  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(80, null, null, '2d') - 16.8) < 0.01);
  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(110, null, null, '2d') - 16.1) < 0.01);
  assert.ok(Math.abs(HikeMath.calcCarSpeedZoomTarget(135, null, null, '2d') - 15.5) < 0.01);

  const t0 = 1_700_100_000_000;
  // 1) Oscillating 49 <-> 51 km/h around boundary must NOT oscillate zoom
  let st = null;
  let curZ = 18.1;
  let zoomChanges = 0;
  for (let i = 0; i < 12; i++) {
    const kmh = i % 2 === 0 ? 49 : 51;
    const r = HikeMath.stepCarAutoZoom(st, {
      enabled: true, locLock: true, calOn: false, toolActive: false,
      navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
      speedMps: kmh / 3.6, accuracyM: 8, currentZoom: curZ, nowMs: t0 + i * 1000
    });
    st = r.nextState;
    if (r.zoom != null) { curZ = r.zoom; zoomChanges++; }
  }
  assert.equal(zoomChanges, 0, `expected zero zoom jitter on 49<->51 km/h oscillation, got ${zoomChanges}`);

  // 2) Turn approach (<220m) at 70 km/h zooms in toward 18.6 in 3D, then passing turn (>220m) returns to speed zoom
  let turnSt = null;
  let zDrive = 17.6;
  const appr = HikeMath.stepCarAutoZoom(turnSt, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
    speedMps: 70 / 3.6, accuracyM: 8, currentZoom: zDrive,
    nextTurnDistM: 85, nextTurnType: 'right', nowMs: t0
  });
  assert.ok(appr.zoom != null && appr.zoom > zDrive && appr.zoom > 17.5, `expected zoom-in past old 17.5 cap near 85m turn, got ${appr.zoom}`);
  assert.ok(appr.targetZoom > 18.2 && appr.targetZoom <= 18.6, `expected smooth 3D mid-approach target near 85m, got ${appr.targetZoom}`);
  assert.ok(HikeMath.calcCarSpeedZoomTarget(70, 50, 'right', '3d') >= 18.6, 'expected full 18.6 close-up within 60m of turn');
  turnSt = appr.nextState;
  zDrive = 18.6;

  const afterPass = HikeMath.stepCarAutoZoom(turnSt, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
    speedMps: 70 / 3.6, accuracyM: 8, currentZoom: zDrive,
    nextTurnDistM: 450, nextTurnType: 'left', nowMs: t0 + 3500
  });
  assert.ok(afterPass.zoom != null && afterPass.zoom < zDrive, `expected smooth zoom-out after passing turn, got ${afterPass.zoom}`);

  // 3) Lost GPS speed (speedMps: null) without position delta holds steady zoom
  const lostSpeed = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
    speedMps: null, accuracyM: 10, currentZoom: 16.8, nowMs: t0
  });
  assert.equal(lostSpeed.zoom, null);
  assert.equal(lostSpeed.targetZoom, 16.8);

  // 4) Manual pause (9s) blocks auto-zoom during pause and resumes cleanly after pause expires
  const pauseUntil = t0 + HikeMath.CAR_AUTO_ZOOM_PAUSE_MS;
  const duringPause = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
    speedMps: 120 / 3.6, accuracyM: 8, currentZoom: 18.4,
    manualPauseUntil: pauseUntil, nowMs: t0 + 5000
  });
  assert.equal(duringPause.zoom, null);
  assert.equal(duringPause.active, false);

  const afterPause = HikeMath.stepCarAutoZoom(duringPause.nextState, {
    enabled: true, locLock: true, calOn: false, toolActive: false,
    navActive: true, navProfile: 'car', recActive: false, viewMode: '3d',
    speedMps: 120 / 3.6, accuracyM: 8, currentZoom: 18.4,
    manualPauseUntil: pauseUntil, nowMs: pauseUntil + 100
  });
  assert.equal(afterPause.active, true);
  assert.ok(afterPause.zoom != null && afterPause.zoom < 18.4);
});

test('shortestAngleDelta and lerpAngleDeg interpolate via shortest arc across 359° <-> 0° North', () => {
  assert.equal(HikeMath.shortestAngleDelta(359, 1), 2);
  assert.equal(HikeMath.shortestAngleDelta(1, 359), -2);
  assert.equal(HikeMath.shortestAngleDelta(350, 10), 20);
  assert.equal(HikeMath.shortestAngleDelta(10, 350), -20);
  assert.equal(HikeMath.shortestAngleDelta(0, 360), 0);

  // Midpoint between 355° and 5° must be 0° (NOT 180°!)
  const midNorth = HikeMath.lerpAngleDeg(355, 5, 0.5);
  assert.ok(midNorth < 0.001 || midNorth > 359.999, `expected 0°, got ${midNorth}`);

  // 25% from 350° to 10° -> 355°
  const q1 = HikeMath.lerpAngleDeg(350, 10, 0.25);
  assert.ok(Math.abs(q1 - 355) < 1e-6, `expected 355°, got ${q1}`);

  // 75% from 350° to 10° -> 5°
  const q3 = HikeMath.lerpAngleDeg(350, 10, 0.75);
  assert.ok(Math.abs(q3 - 5) < 1e-6, `expected 5°, got ${q3}`);
});

test('snapCarToRoute applies 2-stage parking map-matching (<=18m & +-55deg entry, <=32m hysteresis), rejects opposite lanes, and locks bearing <3 km/h', () => {
  assert.equal(HikeMath.CAR_SNAP_IN_M, 18);
  assert.equal(HikeMath.CAR_SNAP_OUT_M, 40);

  // Build straight Eastbound road (~400m) along lat 43.8500
  const road = [
    { lat: 43.8500, lng: 18.4000 },
    { lat: 43.8500, lng: 18.4025 },
    { lat: 43.8500, lng: 18.4050 }
  ];
  const makeCumD = (pts) => {
    const out = [0];
    const toRad = (d) => d * Math.PI / 180;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const s = Math.sin(toRad(b.lat - a.lat) / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lng - a.lng) / 2) ** 2;
      out.push(out[i - 1] + 2 * 6371008.8 * Math.asin(Math.sqrt(Math.min(1, s))));
    }
    return out;
  };
  const cumD = makeCumD(road);

  // 1) 12m sideways GPS drift North of road + slightly crooked GPS heading (104° <= 55° off 90°)
  const drift12m = { lat: 43.8500 + 12 / 111320, lng: 18.4020 };
  const s1 = HikeMath.snapCarToRoute({
    pos: drift12m,
    routePts: road,
    cumD,
    hintIdx: 0,
    wasSnapped: false,
    headingDeg: 104,
    speedMps: 14, // ~50 km/h
    lastLockedBearingDeg: 90
  });
  assert.equal(s1.snapped, true);
  assert.equal(s1.offRoute, false);
  assert.ok(Math.abs(s1.displayPos.lat - 43.8500) < 1e-6, 'displayPos must sit strictly on road centerline');
  assert.ok(Math.abs(s1.displayBearing - 90) < 1.5, `expected road tangent ~90°, got ${s1.displayBearing}`);
  assert.equal(s1.bearingLocked, false);

  // 2) Hysteresis band (<=32m stays snapped if previously snapped; >32m releases; >40m off-route)
  const drift28m = { lat: 43.8500 + 28 / 111320, lng: 18.4020 };
  const sHold = HikeMath.snapCarToRoute({
    pos: drift28m, routePts: road, cumD, hintIdx: 0, wasSnapped: true,
    headingDeg: 90, speedMps: 14, lastLockedBearingDeg: 90
  });
  assert.equal(sHold.snapped, true);

  const drift35m = { lat: 43.8500 + 35 / 111320, lng: 18.4020 };
  const sRel = HikeMath.snapCarToRoute({
    pos: drift35m, routePts: road, cumD, hintIdx: 0, wasSnapped: true,
    headingDeg: 90, speedMps: 14, lastLockedBearingDeg: 90
  });
  assert.equal(sRel.snapped, false);
  assert.equal(sRel.offRoute, false);

  const drift48m = { lat: 43.8500 + 48 / 111320, lng: 18.4020 };
  const sOff = HikeMath.snapCarToRoute({
    pos: drift48m, routePts: road, cumD, hintIdx: 0, wasSnapped: true,
    headingDeg: 15, speedMps: 14, lastLockedBearingDeg: 90
  });
  assert.equal(sOff.snapped, false);
  assert.equal(sOff.offRoute, true);
  assert.equal(sOff.displayPos.lat, drift48m.lat, 'off-route must show raw GPS position');
  assert.equal(sOff.displayPos.lng, drift48m.lng);

  // 3) Opposite-lane / overpass protection:
  // Outbound Eastbound lane at lat 43.8500 (idx 0..1), U-turn far East, Return Westbound lane at lat 43.85009 (~10m north, idx 2..3)
  const dualLane = [
    { lat: 43.85000, lng: 18.4000 }, // 0 -> 1: East (~90°)
    { lat: 43.85000, lng: 18.4040 },
    { lat: 43.85009, lng: 18.4040 }, // 2: U-turn connector
    { lat: 43.85009, lng: 18.4000 }  // 2 -> 3: West (~270°)
  ];
  const dualCum = makeCumD(dualLane);
  // GPS point drifted 8m North -> physically closer (2m) to Westbound lane, 8m from Eastbound lane,
  // but vehicle is moving East (heading 88°) on hintIdx 0!
  const gpsNearOpp = { lat: 43.850072, lng: 18.4020 };
  const sLane = HikeMath.snapCarToRoute({
    pos: gpsNearOpp,
    routePts: dualLane,
    cumD: dualCum,
    hintIdx: 0,
    prevSnapped: true,
    headingDeg: 88,
    speedMps: 15,
    lastLockedBearingDeg: 90
  });
  assert.equal(sLane.snapped, true);
  assert.equal(sLane.idx, 0, 'must stay on Eastbound lane segment 0 and NEVER jump to opposite lane');
  assert.ok(Math.abs(sLane.displayPos.lat - 43.85000) < 1e-6);
  assert.ok(Math.abs(sLane.displayBearing - 90) < 1.5);

  // 4) Traffic light stationary lock (< 3 km/h = 0.833 m/s): ignores noisy GPS heading
  const sStop = HikeMath.snapCarToRoute({
    pos: drift12m,
    routePts: road,
    cumD,
    hintIdx: 0,
    prevSnapped: true,
    headingDeg: 215, // noisy sensor heading at red light
    speedMps: 0.3,   // ~1.1 km/h < 3 km/h
    lastLockedBearingDeg: 90
  });
  assert.equal(sStop.bearingLocked, true);
  assert.equal(sStop.displayBearing, 90);
});

test('60 FPS car nav interpolator glides smoothly across 1Hz fixes, wraps 355°->5° via North, clamps in tunnels, snaps on >150m tunnel exit, and glides 2D<->3D pitch', () => {
  let st = HikeMath.createCarNavInterpolator({
    lat: 43.8500, lng: 18.4000, bearing: 355, zoom: 16.5, pitch: 60, nowMs: 1000
  });

  // Push 1Hz GPS fix 15m north, bearing crossed North to 5°
  HikeMath.pushCarNavGpsTarget(st, {
    lat: 43.850135, lng: 18.4000, bearing: 5, zoom: 16.0, nowMs: 2000
  });

  // Step through 60fps frames (16ms each) over 1 second
  const bearings = [];
  let prevLat = st.lat;
  let monotonicLat = true;
  for (let t = 2016; t <= 3008; t += 16) {
    const f = HikeMath.stepCarNavInterpolator(st, t);
    if (f.lat < prevLat - 1e-12) monotonicLat = false;
    prevLat = f.lat;
    bearings.push(f.bearing);
  }
  assert.equal(monotonicLat, true, 'latitude must glide monotonically forward across 60fps frames');
  assert.ok(Math.abs(st.lat - 43.850135) < 1e-7, 'must arrive at target lat cleanly');
  // Every intermediate bearing MUST stay near North ([350..360] or [0..10]), NEVER pass through 180°!
  for (const b of bearings) {
    assert.ok(b >= 350 || b <= 10, `bearing must cross North via shortest arc, saw ${b}`);
  }
  assert.ok(Math.abs(HikeMath.shortestAngleDelta(st.bearing, 5)) < 0.25);

  // Tunnel GPS loss: advance 5 seconds with NO new GPS fixes -> clamps at target (never drifts off-road)
  const fTunnel = HikeMath.stepCarNavInterpolator(st, 8000);
  assert.ok(Math.abs(fTunnel.lat - 43.850135) < 1e-7);
  assert.equal(fTunnel.settled, true);

  // Switch 3D -> 2D pitch (60 -> 0) inside the SAME rAF loop while driving
  HikeMath.setCarNavInterpolatorTargets(st, { targetPitch: 0, nowMs: 8000 });
  const fMidPitch = HikeMath.stepCarNavInterpolator(st, 8100);
  assert.ok(fMidPitch.pitch > 5 && fMidPitch.pitch < 55, `expected smooth mid-transition pitch, got ${fMidPitch.pitch}`);
  let fEndPitch = fMidPitch;
  for (let t = 8116; t <= 9200; t += 16) {
    fEndPitch = HikeMath.stepCarNavInterpolator(st, t);
  }
  assert.equal(fEndPitch.pitch, 0, 'pitch must settle cleanly at 0 for 2D mode');

  // Tunnel exit (>150m jump, e.g. 300m ahead) snaps immediately without rubber-banding behind
  HikeMath.pushCarNavGpsTarget(st, {
    lat: 43.8530, lng: 18.4000, bearing: 5, nowMs: 9300
  });
  const fExit = HikeMath.stepCarNavInterpolator(st, 9316);
  assert.ok(Math.abs(fExit.lat - 43.8530) < 1e-7, 'tunnel exit >150m should snap cleanly to new fix');
});

test('parseSafeSearchCoord & parseGeoJsonLonLat strictly parse numeric [lon, lat] and reject invalid/out-of-range inputs', () => {
  // Valid objects (lat/lng, lat/lon, latitude/longitude, numeric strings)
  const a = HikeMath.parseSafeSearchCoord({ lat: '43.8563', lon: '18.4131' });
  assert.deepEqual(a, { lat: 43.8563, lng: 18.4131, lon: 18.4131, lngLat: [18.4131, 43.8563] });

  const b = HikeMath.parseSafeSearchCoord({ lat: 43.3436, lng: 17.8077 });
  assert.deepEqual(b.lngLat, [17.8077, 43.3436]);

  const c = HikeMath.parseSafeSearchCoord(['-33.8688', '151.2093']);
  assert.deepEqual(c, { lat: -33.8688, lng: 151.2093, lon: 151.2093, lngLat: [151.2093, -33.8688] });

  // Boundary values allowed
  assert.deepEqual(HikeMath.parseSafeSearchCoord({ lat: -90, lng: -180 }).lngLat, [-180, -90]);
  assert.deepEqual(HikeMath.parseSafeSearchCoord({ lat: 90, lng: 180 }).lngLat, [180, 90]);

  // GeoJSON [lon, lat] tuple (Photon API format)
  const g = HikeMath.parseGeoJsonLonLat(['18.4131', '43.8563']);
  assert.deepEqual(g, { lat: 43.8563, lng: 18.4131, lon: 18.4131, lngLat: [18.4131, 43.8563] });

  // Reject out-of-range latitudes/longitudes (e.g. swapped coordinates like lat=120, lon=43)
  assert.equal(HikeMath.parseSafeSearchCoord({ lat: 91, lng: 18 }), null);
  assert.equal(HikeMath.parseSafeSearchCoord({ lat: -90.1, lng: 18 }), null);
  assert.equal(HikeMath.parseSafeSearchCoord({ lat: 43.8, lng: 181 }), null);
  assert.equal(HikeMath.parseSafeSearchCoord({ lat: 43.8, lng: -180.5 }), null);
  assert.equal(HikeMath.parseGeoJsonLonLat([18.4, 95.2]), null);

  // Reject NaN, Infinity, null, undefined, booleans, empty strings, bad shapes
  for (const bad of [
    null,
    undefined,
    {},
    [],
    [43.8],
    { lat: NaN, lng: 18.4 },
    { lat: 43.8, lng: Infinity },
    { lat: 'abc', lng: '18.4' },
    { lat: '', lng: '' },
    { lat: true, lng: 18.4 },
    { lat: null, lng: 18.4 }
  ]) {
    assert.equal(HikeMath.parseSafeSearchCoord(bad), null);
  }
  assert.equal(HikeMath.parseGeoJsonLonLat([NaN, 43.8]), null);
  assert.equal(HikeMath.parseGeoJsonLonLat(null), null);
});

test('createInFlightDeduper deduplicates concurrent z/x/y fetches, isolates per-caller AbortError, clones ArrayBuffers, and aborts upstream only when all callers cancel', async () => {
  const deduper = HikeMath.createInFlightDeduper();
  let taskCalls = 0;
  let sharedAborted = false;
  let releaseTask;

  const startShared = () => new Promise(resolve => { releaseTask = resolve; });
  const ac1 = new AbortController();
  const ac2 = new AbortController();

  const p1 = deduper.run('14/9000/6000', ac1.signal, async (sharedSignal) => {
    taskCalls++;
    sharedSignal.addEventListener('abort', () => { sharedAborted = true; });
    await startShared();
    return new Uint8Array([0x1a, 0x04, 0x11, 0x22]).buffer;
  });
  const p2 = deduper.run('14/9000/6000', ac2.signal, async () => {
    taskCalls++;
    return new Uint8Array([0x99]).buffer;
  });

  ac1.abort();
  await assert.rejects(p1, err => err && err.name === 'AbortError');
  assert.equal(sharedAborted, false, 'upstream must NOT abort while Caller 2 is still waiting');
  assert.equal(taskCalls, 1, 'deduper must invoke taskFn strictly once');

  releaseTask();
  const buf2 = await p2;
  assert.equal(buf2.byteLength, 4);
  assert.equal(deduper.size(), 0);

  let releaseBoth;
  const bothGate = new Promise(r => { releaseBoth = r; });
  const b1 = deduper.run('12/100/200', null, async () => {
    await bothGate;
    return new Uint8Array([0x1a, 0x02, 0xaa]).buffer;
  });
  const b2 = deduper.run('12/100/200', null, async () => new ArrayBuffer(0));
  releaseBoth();
  const [resA, resB] = await Promise.all([b1, b2]);
  assert.notEqual(resA, resB, 'multiple waiters must receive independent ArrayBuffer clones');
  assert.equal(resA.byteLength, 3);
  assert.equal(resB.byteLength, 3);

  let allAborted = false;
  const acOnly = new AbortController();
  const pOnly = deduper.run('10/1/2', acOnly.signal, (sharedSignal) => new Promise((_, reject) => {
    sharedSignal.addEventListener('abort', () => {
      allAborted = true;
      reject(HikeMath.createAbortError());
    });
  }));
  await Promise.resolve();
  acOnly.abort();
  await assert.rejects(pOnly, err => err && err.name === 'AbortError');
  assert.equal(allAborted, true, 'upstream signal must abort when last waiter cancels');
});

test('fetchWithRetryAndTimeout retries 429/503/network errors with backoff, enforces timeout, respects AbortError, and rejects HTML payloads', async () => {
  const validPbf = new Uint8Array([0x1a, 0x05, 0x01, 0x02, 0x03]).buffer;
  const delaysSeen = [];
  let calls = 0;

  const okRes = await HikeMath.fetchWithRetryAndTimeout('https://example.test/14/1/2.pbf', {
    retries: 2,
    delaysMs: [250, 700],
    timeoutMs: 8000,
    isOnline: () => true,
    sleepImpl: (ms) => { delaysSeen.push(ms); },
    fetchImpl: async () => {
      calls++;
      if (calls === 1) return { status: 429, ok: false, headers: new Headers() };
      if (calls === 2) return { status: 503, ok: false, headers: new Headers() };
      return {
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'application/vnd.mapbox-vector-tile' }),
        arrayBuffer: async () => validPbf.slice(0)
      };
    }
  });
  assert.equal(calls, 3);
  assert.deepEqual(delaysSeen, [250, 700]);
  assert.equal(okRes.status, 200);
  assert.equal(okRes.arrayBuffer.byteLength, 5);

  let abortedCalls = 0;
  const preAc = new AbortController();
  preAc.abort();
  await assert.rejects(
    HikeMath.fetchWithRetryAndTimeout('https://example.test/abort.pbf', {
      signal: preAc.signal,
      fetchImpl: async () => { abortedCalls++; return { status: 200, ok: true }; }
    }),
    err => err && err.name === 'AbortError'
  );
  assert.equal(abortedCalls, 0);

  const htmlBytes = new TextEncoder().encode('  <!DOCTYPE html><html><body>502</body></html>').buffer;
  assert.equal(HikeMath.isHtmlPayload('text/html; charset=utf-8', validPbf), true);
  assert.equal(HikeMath.isHtmlPayload('application/octet-stream', htmlBytes), true);
  assert.equal(HikeMath.isHtmlPayload('application/vnd.mapbox-vector-tile', validPbf), false);
  assert.equal(HikeMath.isValidVectorTilePayload(200, 'application/octet-stream', htmlBytes), false);
  assert.equal(HikeMath.isValidVectorTilePayload(200, 'application/vnd.mapbox-vector-tile', validPbf), true);

  await assert.rejects(
    HikeMath.fetchWithRetryAndTimeout('https://example.test/captive.pbf', {
      retries: 1,
      delaysMs: [10],
      sleepImpl: () => {},
      fetchImpl: async () => ({
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'application/octet-stream' }),
        arrayBuffer: async () => htmlBytes.slice(0)
      })
    }),
    /Invalid HTML tile response/
  );

  await assert.rejects(
    HikeMath.fetchWithRetryAndTimeout('https://example.test/slow.pbf', {
      retries: 0,
      timeoutMs: 20,
      fetchImpl: (_url, init) => new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => reject(HikeMath.createAbortError()));
      })
    }),
    /Tile fetch timeout/
  );
});

test('createMvtTileFetcher single-flight refreshes OFM /planet on parallel 404s with cooldown and never caches HTML', async () => {
  const store = new Map();
  const mockCache = {
    async match(k) { return store.get(k) || undefined; },
    async put(k, resp) { store.set(k, resp); }
  };
  let now = 10000;
  let planetCalls = 0;
  const pbf = new Uint8Array([0x1a, 0x04, 0x08, 0x01]).buffer;

  const resolver = HikeMath.createOfmTemplateResolver({
    fallbackTemplate: 'https://tiles.openfreemap.org/planet/OLD/{z}/{x}/{y}.pbf',
    getGlobalTemplate: async () => 'https://tiles.openfreemap.org/planet/OLD/{z}/{x}/{y}.pbf',
    openCache: async () => mockCache,
    cooldownMs: 30000,
    nowImpl: () => now,
    fetchImpl: async (url) => {
      assert.equal(url, 'https://tiles.openfreemap.org/planet');
      planetCalls++;
      await new Promise(r => setTimeout(r, 15));
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ tiles: ['https://tiles.openfreemap.org/planet/NEW/{z}/{x}/{y}.pbf'] })
      };
    }
  });

  const fetcher = HikeMath.createMvtTileFetcher({
    openCache: async () => mockCache,
    templateResolver: resolver,
    retries: 0,
    sleepImpl: () => {},
    fetchImpl: async (url) => {
      if (url.includes('/OLD/')) return { status: 404, ok: false, headers: new Headers() };
      if (url.includes('/NEW/14/900/')) {
        return {
          status: 200,
          ok: true,
          headers: new Headers({ 'content-type': 'application/vnd.mapbox-vector-tile' }),
          arrayBuffer: async () => pbf.slice(0)
        };
      }
      return { status: 404, ok: false, headers: new Headers() };
    }
  });

  const results = await Promise.all([1, 2, 3, 4, 5].map(y => fetcher(14, 900, y)));
  assert.equal(planetCalls, 1, '5 parallel 404s must share a single /planet refresh');
  for (const ab of results) assert.equal(ab.byteLength, 4);
  assert.ok(store.has('/__alptopo_cache__/alptopo-vec/14/900/1'), 'valid MVT stored under canonical key');

  now += 5000;
  const emptyRes = await fetcher(14, 999, 999);
  assert.equal(planetCalls, 1, 'cooldown must suppress repeated /planet refresh');
  assert.equal(emptyRes.byteLength, 0);
});

test('createGlyphFetcher retries once online, throws on persistent online error (never returns empty), and falls back to empty only offline', async () => {
  let online = true;
  let calls = 0;
  const glyphBuf = new Uint8Array([0x0a, 0x03, 0x41, 0x42]).buffer;

  const glyphOk = HikeMath.createGlyphFetcher({
    isOnline: () => online,
    sleepImpl: () => {},
    fetchImpl: async () => {
      calls++;
      if (calls === 1) return { status: 502, ok: false, headers: new Headers() };
      return {
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'application/x-protobuf' }),
        arrayBuffer: async () => glyphBuf.slice(0)
      };
    }
  });
  const res = await glyphOk('alptopo-glyph://Noto Sans Regular/0-255.pbf');
  assert.equal(calls, 2, 'online glyph fetch retries once on transient 502');
  assert.equal(res.data.byteLength, 4);

  const glyphFail = HikeMath.createGlyphFetcher({
    isOnline: () => online,
    sleepImpl: () => {},
    fetchImpl: async () => ({ status: 500, ok: false, headers: new Headers() })
  });
  await assert.rejects(
    glyphFail('alptopo-glyph://Noto Sans Regular/256-511.pbf'),
    /Glyph HTTP 500/
  );

  online = false;
  const offRes = await glyphFail('alptopo-glyph://Noto Sans Regular/256-511.pbf');
  assert.equal(offRes.data.byteLength, 0);
});

test('createVectorTileRecoveryWatchdog reloads only errored tiles, enforces cooldown and maxAttemptsPerView, and resets on online force', () => {
  let now = 5000;
  const watchdog = HikeMath.createVectorTileRecoveryWatchdog({
    cooldownMs: 2500,
    maxAttemptsPerView: 2,
    nowImpl: () => now
  });

  const reloaded = [];
  const tiles = new Map([
    ['t1', { state: 'loaded' }],
    ['t2', { state: 'errored' }],
    ['t3', { state: 'errored' }]
  ]);
  const mockMap = {
    getZoom: () => 12.2,
    getCenter: () => ({ lat: 43.856, lng: 18.413 }),
    triggerRepaint: () => {},
    style: {
      tileManagers: {
        openmaptiles: {
          _inViewTiles: {
            getAllIds: () => Array.from(tiles.keys()),
            getTileById: (id) => tiles.get(id)
          },
          _reloadTile: (id, state) => { reloaded.push([id, state]); }
        }
      }
    }
  };

  assert.equal(watchdog(mockMap, { isOnline: false }).reason, 'skipped');
  assert.equal(watchdog(mockMap, { isOnline: true, isZooming: true }).reason, 'skipped');
  assert.equal(reloaded.length, 0);

  const r1 = watchdog(mockMap, { isOnline: true });
  assert.deepEqual(r1, { recovered: 2, reason: 'reloaded' });
  assert.deepEqual(reloaded, [['t2', 'loading'], ['t3', 'loading']]);

  now += 1000;
  assert.equal(watchdog(mockMap, { isOnline: true }).reason, 'cooldown');

  now += 2000;
  assert.equal(watchdog(mockMap, { isOnline: true }).reason, 'reloaded');

  now += 5000;
  assert.equal(watchdog(mockMap, { isOnline: true }).reason, 'max-attempts');

  const rForce = watchdog(mockMap, { isOnline: true, force: true });
  assert.deepEqual(rForce, { recovered: 2, reason: 'reloaded' });
});

test('buildAlpTopoMapLibreStyle assembles sources and all modular layer groups in exact draw order', () => {
  const style = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', trailsOn: true, themeId: 'day' });
  const srcKeys = Object.keys(style.sources);
  for (const s of [
    'openmaptiles', 'alptopo-detail-trails', 'alptopo-detail-roads', 'alptopo-detail-pois',
    'alptopo-seg-distances', 'terrain-dem', 'alptopo-relief', 'contours',
    'base-topo', 'base-street', 'base-sat', 'overlay-trails', 'hike-overlays', 'hike-radius'
  ]) {
    assert.ok(srcKeys.includes(s), `Missing expected source ${s}`);
  }
  assert.ok(!srcKeys.includes('terrarium-dem'), 'Redundant terrarium-dem source must be omitted');

  const ids = style.layers.map(l => l.id);
  const orderedMilestones = [
    // Base & raster/vector
    'app-bg', 'base-topo-layer', 'vec-bg', 'vec-places',
    // Terrain, hypsometric relief, contours, water, buildings, borders (alptopo-style-terrain.js + alptopo-style-water.js)
    'at-bg', 'at-relief', 'at-forest', 'at-contour-minor', 'at-contour-index',
    'at-waterway-river', 'at-water-fill', 'at-buildings', 'at-boundary-country',
    // Forest tracks (dots-only) below hiking trails (alptopo-style-trails.js)
    'at-track-detail-dots', 'at-track-dots',
    'at-trail-detail-casing', 'at-trail-dash',
    // Roads & railways (alptopo-style-roads.js)
    'at-road-minor-detail-casing', 'at-road-tertiary-fill', 'at-road-primary-fill', 'at-rail-dash',
    // Natural, minor POI, hamlet & major alpine POI labels (alptopo-style-labels.js + alptopo-style-water.js + alptopo-style-pois.js)
    'at-contour-labels', 'at-road-seg-dist', 'at-waterway-stream-label', 'at-waterway-river-label', 'at-water-sea-label', 'at-water-label-point', 'at-water-label',
    'at-place-locality', 'at-poi-detail-minor', 'at-place-hamlet', 'at-poi-detail-major', 'at-poi-major',
    // Peak & settlement labels 4h–4l (alptopo-style-labels-places.js)
    'at-peak-tier3', 'at-peak-tier2', 'at-peak-tier1',
    'at-place-village', 'at-place-town-all', 'at-place-town-major', 'at-place-city', 'at-place-country',
    // Overlays & radius
    'overlay-trails-layer', 'hike-ov-circle', 'hike-radius-points'
  ];

  let prevIdx = -1;
  for (const id of orderedMilestones) {
    const idx = ids.indexOf(id);
    assert.ok(idx > prevIdx, `Expected layer ${id} (idx=${idx}) after prevIdx=${prevIdx}`);
    prevIdx = idx;
  }
});

test('route-elevation buildSlopeColoredSegments composes sliceRemainingRoute across flat, steep uphill, and steep downhill stretches', () => {
  const pts = [
    { lat: 43.8200, lng: 18.4200, alt: 1000 },
    { lat: 43.8205, lng: 18.4200, alt: 1001 },
    { lat: 43.8210, lng: 18.4200, alt: 1002 },
    { lat: 43.8215, lng: 18.4200, alt: 1020 },
    { lat: 43.8220, lng: 18.4200, alt: 1038 },
    { lat: 43.8225, lng: 18.4200, alt: 1020 },
    { lat: 43.8230, lng: 18.4200, alt: 1002 }
  ];
  const cumD = [0, 55, 110, 165, 220, 275, 330];

  const full = HikeMath.buildSlopeColoredSegments(pts, cumD, null);
  assert.ok(full.length >= 3, `Expected >= 3 slope-colored runs, got ${full.length}`);
  const fullColors = full.map(r => r.color);
  assert.ok(fullColors.includes('#22c55e'), 'Expected flat emerald run');
  assert.ok(fullColors.includes('#ef4444'), 'Expected steep uphill red run');
  assert.ok(fullColors.includes('#a855f7'), 'Expected steep downhill violet run');

  const trimmed = HikeMath.buildSlopeColoredSegments(pts, cumD, {
    idx: 2,
    doneD: 130,
    pt: { lat: 43.8212, lng: 18.4200 }
  });
  assert.ok(trimmed.length >= 2);
  assert.deepEqual(trimmed[0].latlngs[0], [43.8212, 18.42]);
});

test('route-routing buildValhallaRequest, rankRouteAlternatives, and insertRouteWaypoint work cohesively', () => {
  const A = { lat: 43.8563, lng: 18.4131 };
  const B = { lat: 44.2034, lng: 17.9077 };
  const V = { lat: 43.9900, lng: 18.1800 };

  const req = HikeMath.buildValhallaRequest(A, B, 'car', { wantAlts: true, headingDeg: 375 });
  assert.equal(req.costing, 'auto');
  assert.equal(req.alternates, 2);
  assert.equal(req.locations[0].heading, 15);
  assert.equal(req.costing_options.auto.exclude_unpaved, true);

  const ranked = HikeMath.rankRouteAlternatives([
    { d: 68000, ms: 3400000, via: 'R-441', turns: [{ type: 'left' }, { type: 'uturn' }], unnamedTurns: 2, pts: [A, { lat: 44.01, lng: 18.10 }, B] },
    { d: 70200, ms: 3360000, via: 'A1 · M-17', hasHighway: true, turns: [{ type: 'right' }], unnamedTurns: 0, pts: [A, { lat: 44.05, lng: 18.22 }, B] }
  ], 'car');
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].via, 'A1 · M-17');

  const ins = HikeMath.insertRouteWaypoint([A, B], V, true);
  assert.equal(ins.mode, 'via');
  assert.equal(ins.insertedIdx, 1);
  assert.equal(ins.pts.length, 3);
  assert.deepEqual(ins.pts[1], V);
});

test('mvt-detail extractAlpTopoDetailGeoJson decodes real MVT buffer via decodeMvtVectorTile and extracts trails, roads, and in-extent POIs', () => {
  const encVarint = (n) => {
    const out = [];
    let v = n >>> 0;
    while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v >>>= 7; }
    out.push(v);
    return out;
  };
  const encZZ = (n) => ((n << 1) ^ (n >> 31)) >>> 0;
  const encBytes = (f, b) => [...encVarint((f << 3) | 2), ...encVarint(b.length), ...b];
  const encStr = (f, s) => encBytes(f, [...new TextEncoder().encode(s)]);
  const encPacked = (f, arr) => encBytes(f, arr.flatMap(encVarint));
  const encVal = (v) => encStr(1, v);
  const encFeat = (tags, gtype, geom) => [
    ...encPacked(2, tags),
    ...encVarint((3 << 3) | 0), ...encVarint(gtype),
    ...encPacked(4, geom)
  ];

  const trailGeom = [(1 << 3) | 1, encZZ(50), encZZ(50), (1 << 3) | 2, encZZ(100), encZZ(40)];
  const roadGeom = [(1 << 3) | 1, encZZ(400), encZZ(400), (1 << 3) | 2, encZZ(160), encZZ(30)];
  const trpLayer = [
    ...encStr(1, 'transportation'),
    ...encBytes(2, encFeat([0, 0], 2, trailGeom)),
    ...encBytes(2, encFeat([0, 1], 2, roadGeom)),
    ...encStr(3, 'class'),
    ...encBytes(4, encVal('path')), ...encBytes(4, encVal('secondary'))
  ];
  const poiLayer = [
    ...encStr(1, 'poi'),
    ...encBytes(2, encFeat([0, 0, 1, 1], 1, [(1 << 3) | 1, encZZ(512), encZZ(512)])),
    ...encBytes(2, encFeat([0, 2, 1, 1], 1, [(1 << 3) | 1, encZZ(4200), encZZ(100)])),
    ...encStr(3, 'name'), ...encStr(3, 'subclass'),
    ...encBytes(4, encVal('Dom Rosinj')), ...encBytes(4, encVal('alpine_hut')), ...encBytes(4, encVal('OutOfBounds'))
  ];
  const mvt = new Uint8Array([...encBytes(3, trpLayer), ...encBytes(3, poiLayer)]);

  const out = HikeMath.extractAlpTopoDetailGeoJson(mvt, 14, 9032, 5968);
  assert.equal(out.trails.length, 1);
  assert.equal(out.trails[0].properties.class, 'path');
  assert.equal(out.trails[0].geometry.type, 'LineString');
  assert.equal(out.roads.length, 1);
  assert.equal(out.roads[0].properties.class, 'secondary');
  assert.equal(out.pois.length, 1, 'Out-of-extent buffer POI must be excluded');
  assert.equal(out.pois[0].properties.name, 'Dom Rosinj');
  assert.equal(out.pois[0].properties.subclass, 'alpine_hut');
});

test('car-zoom calcCarSpeedZoomTarget and stepCarAutoZoom transition across urban, highway, and roundabout approach speeds', () => {
  const urbanZ = HikeMath.calcCarSpeedZoomTarget(18, null, null, '3d');
  const hwyZ = HikeMath.calcCarSpeedZoomTarget(115, null, null, '3d');
  const rbNearZ = HikeMath.calcCarSpeedZoomTarget(85, 60, 'roundabout', '3d');
  assert.ok(urbanZ > hwyZ, `Expected urban zoom (${urbanZ}) > highway zoom (${hwyZ})`);
  assert.ok(rbNearZ > hwyZ && rbNearZ >= 18.6, `Expected roundabout close-up zoom >= 18.6, got ${rbNearZ}`);

  const s1 = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, navActive: true, navProfile: 'car', viewMode: '3d',
    speedMps: 6, accuracyM: 8, lat: 43.8560, lng: 18.4130, currentZoom: 17.8, nowMs: 20000
  });
  assert.equal(s1.active, true);
  assert.ok(s1.zoom != null && s1.zoom > 17.8);

  const s2 = HikeMath.stepCarAutoZoom(s1.nextState, {
    enabled: true, locLock: true, navActive: true, navProfile: 'car', viewMode: '3d',
    speedMps: 31, accuracyM: 8, lat: 43.8572, lng: 18.4130, currentZoom: s1.zoom, nowMs: 23000
  });
  assert.equal(s2.active, true);
  assert.ok(s2.zoom != null && s2.zoom < s1.zoom, `Expected highway zoom (${s2.zoom}) < urban zoom (${s1.zoom})`);

  const s3 = HikeMath.stepCarAutoZoom(s2.nextState, {
    enabled: true, locLock: true, navActive: true, navProfile: 'car', viewMode: '3d',
    speedMps: 24, accuracyM: 8, lat: 43.8584, lng: 18.4130, currentZoom: s2.zoom,
    nextTurnDistM: 75, nextTurnType: 'roundabout', nowMs: 26500
  });
  assert.equal(s3.active, true);
  assert.ok(s3.zoom != null && s3.zoom > s2.zoom, `Expected roundabout approach zoom (${s3.zoom}) > highway zoom (${s2.zoom})`);
});

test('turns-osrm parseOsrmTurns composes turns-parse, roundabout, and geo for boulevard lane-hints and roundabout exit angles', () => {
  const pts = [
    { lat: 43.8560, lng: 18.4130 },
    { lat: 43.8580, lng: 18.4130 },
    { lat: 43.8610, lng: 18.4130 },
    { lat: 43.8640, lng: 18.4130 },
    { lat: 43.8645, lng: 18.4136 },
    { lat: 43.8645, lng: 18.4160 }
  ];
  const legs = [{
    steps: [
      {
        maneuver: { type: 'depart', location: [18.4130, 43.8560] },
        name: 'Zmaja od Bosne',
        intersections: [
          { location: [18.4130, 43.8560] },
          {
            location: [18.4130, 43.8580],
            lanes: [
              { indications: ['left'], valid: false, active: false },
              { indications: ['straight'], valid: true, active: true, valid_indication: 'straight' }
            ]
          }
        ]
      },
      {
        maneuver: { type: 'roundabout', exit: 2, bearing_before: 0, location: [18.4130, 43.8640] },
        name: '',
        intersections: [{ location: [18.4130, 43.8640] }]
      },
      {
        maneuver: { type: 'exit roundabout', bearing_after: 90, location: [18.4136, 43.8645] },
        name: 'Bulevar Meše Selimovića',
        intersections: [{ location: [18.4136, 43.8645] }]
      },
      { maneuver: { type: 'arrive', location: [18.4160, 43.8645] }, name: '', intersections: [] }
    ]
  }];

  const turns = HikeMath.parseOsrmTurns(legs, pts);
  const hint = turns.find(t => t.type === 'lane-hint');
  const rb = turns.find(t => t.type === 'roundabout');
  assert.ok(hint && Array.isArray(hint.lanes) && hint.lanes.length === 2, 'Expected boulevard lane-hint with 2 normalized lanes');
  assert.ok(rb, 'Expected roundabout turn');
  assert.equal(rb.exitNo, 2);
  assert.equal(rb.exitAngleDeg, 90);
  assert.equal(rb.label, 'Kružni tok · 2. izlaz');
  assert.equal(rb.name, 'Bulevar Meše Selimovića');
});

test('turns-fallback extractFallbackTurns, mergeSegmentTurns, and resolveNavTurns compose turns-parse for polyline fallback and multi-segment offsets', () => {
  const lPts = [
    { lat: 43.8560, lng: 18.4130 },
    { lat: 43.8564, lng: 18.4130 },
    { lat: 43.8568, lng: 18.4130 },
    { lat: 43.8572, lng: 18.4130 },
    { lat: 43.8572, lng: 18.4136 },
    { lat: 43.8572, lng: 18.4142 },
    { lat: 43.8572, lng: 18.4148 }
  ];
  const lCum = [0, 44, 89, 133, 181, 229, 277];

  const extracted = HikeMath.extractFallbackTurns(lPts, lCum);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].type, 'right');
  assert.equal(extracted[0].label, 'Skreni desno');

  const resolved = HikeMath.resolveNavTurns([], lPts, lCum);
  assert.deepEqual(resolved, extracted);

  const merged = HikeMath.mergeSegmentTurns([
    { pts: lPts.slice(0, 4), turns: [{ ptIdx: 2, type: 'left', exitNo: 0, label: 'Skreni lijevo', name: 'Prva' }] },
    { pts: lPts.slice(3), turns: [{ ptIdx: 1, type: 'right', exitNo: 0, label: 'Skreni desno', name: 'Druga' }] }
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].ptIdx, 2);
  assert.equal(merged[1].ptIdx, 5);
  assert.equal(merged[1].name, 'Druga');
});

test('ui-controls stepGloveSearchNav, Touch button states, and computeCompassPillState operate cleanly across states', () => {
  const s0 = { zone: 'kbd', prevZone: 'kbd', catIdx: 0, kr: 5, kc: 4, srIdx: 0 };
  const s1 = HikeMath.stepGloveSearchNav(s0, 'down', { catCount: 15, catCols: 3, kbdRows: 6, kbdCols: 8, srCount: 3 });
  assert.equal(s1.zone, 'cats');
  assert.equal(s1.action, 'move');

  const okRoute = HikeMath.getTouchOkButtonState({ mode: 'route' });
  assert.equal(okRoute.kind, 'plus');
  const backOff = HikeMath.getTouchActionButtonState({ isOffOpen: true });
  assert.equal(backOff.kind, 'back');
  const toolIdle = HikeMath.getTouchToolButtonState({});
  assert.equal(toolIdle.kind, 'ruler');
  assert.equal(toolIdle.action, 'menu');
  const toolMeasure = HikeMath.getTouchToolButtonState({ mode: 'measure' });
  assert.equal(toolMeasure.kind, 'plus');
  assert.equal(toolMeasure.action, 'confirm');

  const pillDrift = HikeMath.computeCompassPillState({ mapRot: true, driftDeg: 18.4 });
  assert.equal(pillDrift.visible, true);
  assert.equal(pillDrift.warn, true);
  assert.equal(pillDrift.text, 'Poravnaj kompas · skrenuto +18°');
  const pillDismissed = HikeMath.computeCompassPillState({ mapRot: true, driftDeg: 18.4, dismissedSession: true });
  assert.equal(pillDismissed.visible, false);
});

test('horizon-render-math composes horizon-profile on a rugged multi-ridge DEM for HiDPI specs, ridge chains, and shading', () => {
  const spec = HikeMath.calcHorizonSamplingSpec(1440, 900, 2, 33);
  assert.equal(spec.canvasW, 2880);
  assert.equal(spec.canvasH, 1800);
  assert.ok(spec.numRays >= 1800 && spec.stepCount === 176);

  const obsLat = 44.2016, obsLng = 17.9039, obsEle = 350;
  const ruggedDem = (lat, lng) => {
    const dN = (lat - obsLat) * 111320;
    const dE = (lng - obsLng) * 111320 * Math.cos((obsLat * Math.PI) / 180);
    const ridge1 = 360 * Math.exp(-Math.pow((dN - 3000) / 550, 2));
    const ridge2 = 3500 * Math.exp(-Math.pow((dN - 17000) / 2400, 2)) * (0.85 + 0.15 * Math.cos(dE / 4000));
    return 345 + ridge1 + ridge2;
  };
  const prof = HikeMath.computeHorizonProfile(obsLat, obsLng, obsEle, ruggedDem, {
    numRays: 180, eyeHeightM: 2, maxDistM: 60000, stepCount: 96
  });
  assert.ok(prof.visSpans.angHi.length > 0);
  const chains = HikeMath.extractHorizonRidgeChains(prof, 358, 60);
  assert.ok(chains.length >= 1, `Expected >= 1 extracted interior ridge chain across North wraparound, got ${chains.length}`);
  assert.ok(chains[0].pts.length >= 3);

  const litNear = HikeMath.shadeHorizonTerrainPixel(1500, 0.9, false, false);
  const skyFar = HikeMath.shadeHorizonTerrainPixel(35000, 0.5, true, false);
  assert.ok(litNear[0] > 240 && skyFar[0] < 45);
});

test('terrain-3d-camera calcTerrain3dCameraMatrices, projectWorldTo3dScreen, and stepTerrain3dCamera compose cleanly with terrain-3d pitch hysteresis', () => {
  const mat = HikeMath.calcTerrain3dCameraMatrices(
    { lat: 43.8563, zoom: 13.5, pitchDeg: 52, bearingDeg: 35, targetX: 120, targetY: 450, targetZ: -80 },
    { width: 1280, height: 720, fovDeg: 46 }
  );
  assert.equal(mat.viewProj.length, 16);
  const center = HikeMath.projectWorldTo3dScreen(120, 450, -80, mat.viewProj, 1280, 720);
  assert.equal(center.visible, true);
  assert.ok(Math.abs(center.x - 640) < 0.01 && Math.abs(center.y - 360) < 0.01);

  const next = HikeMath.stepTerrain3dCamera(
    { lat: 43.8563, lon: 18.4131, zoom: 13.5, pitchDeg: 48, bearingDeg: 350 },
    { dPitchDeg: 6, dBearingDeg: 25, dZoom: 0.4, panPxX: -40, panPxY: 30, released: false }
  );
  assert.equal(next.pitchDeg, 54);
  assert.equal(next.bearingDeg, 15);
  assert.equal(next.shouldExitTo2d, false);
  assert.notEqual(next.lat, 43.8563);

  const actHigh = HikeMath.resolvePitchTerrainAction(next.pitchDeg, false, true);
  assert.equal(actHigh.enableTerrain, true);
  const flatExit = HikeMath.stepTerrain3dCamera({ ...next, pitchDeg: 3 }, { dPitchDeg: -0.5, released: true });
  assert.equal(flatExit.shouldExitTo2d, true);
  assert.equal(flatExit.pitchDeg, 0);
});

test('Korak 3b Alpska Topo hiking trails toggle: two-mode opacity helper, dots-only tracks, draw order, allowed fonts & road hierarchy', () => {
  const P = HikeMath.ALPTOPO_QGIS_PALETTE;
  const opsOff = HikeMath.getAlpTopoHikingTrailOpacities(false);
  const opsOn = HikeMath.getAlpTopoHikingTrailOpacities(true);

  const styleOff = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'day' });
  const styleOn = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'day', hikingTrailsHighlight: true });
  const styleNight = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'night', hikingTrailsHighlight: true });

  const byOff = Object.fromEntries(styleOff.layers.map(l => [l.id, l]));
  const byOn = Object.fromEntries(styleOn.layers.map(l => [l.id, l]));
  const byNight = Object.fromEntries(styleNight.layers.map(l => [l.id, l]));
  const idxOf = (id) => styleOff.layers.findIndex(l => l.id === id);

  // 1. Default OFF mode: casing & yellow highlight at 0, center/dashes match single-source-of-truth helper (zoom-faded soft graphite)
  const paintsOff = HikeMath.getAlpTopoHikingTrailPaints(false, 'day');
  const paintsOn = HikeMath.getAlpTopoHikingTrailPaints(true, 'day');
  for (const id of ['at-trail-detail-casing', 'at-trail-casing', 'at-trail-detail-highlight', 'at-trail-highlight']) {
    assert.equal(opsOff[id], 0, `${id} opacity helper must be 0 when OFF`);
    assert.equal(byOff[id].paint['line-opacity'], 0, `${id} initial style must be 0 when OFF`);
    assert.deepEqual(byOn[id].paint['line-opacity'], opsOn[id], `${id} must match shared helper when ON`);
  }
  for (const id of ['at-trail-detail-center-low', 'at-trail-detail-dash', 'at-trail-dash']) {
    assert.deepEqual(byOff[id].paint['line-opacity'], opsOff[id]);
    assert.deepEqual(byOn[id].paint['line-opacity'], opsOn[id]);
    assert.deepEqual(byOff[id].paint['line-width'], paintsOff[id]['line-width']);
    assert.deepEqual(byOn[id].paint['line-width'], paintsOn[id]['line-width']);
    assert.equal(byOff[id].paint['line-color'], paintsOff[id]['line-color']);
    assert.equal(byOn[id].paint['line-color'], paintsOn[id]['line-color']);
  }
  assert.deepEqual(opsOn['at-trail-detail-casing'], ['interpolate', ['linear'], ['zoom'], 10, 0.80, 12, 0.72, 14, 0.62]);
  assert.equal(opsOn['at-trail-casing'], 0.62);
  assert.deepEqual(opsOn['at-trail-detail-highlight'], ['interpolate', ['linear'], ['zoom'], 10, 0.92, 12, 0.95, 14, 0.96]);
  assert.equal(opsOn['at-trail-highlight'], 0.96);

  // 2. Trail filter preserves all subclasses (zero urban/mountain filtering loss)
  const expectedTrailSubclasses = ['path', 'footway', 'steps', 'bridleway', 'hiking', 'trail'];
  for (const sub of expectedTrailSubclasses) {
    assert.ok(byOff['at-trail-dash'].filter[2][2][1].includes(sub), `trailFilter must preserve ${sub}`);
  }

  // 3. Forest tracks stay clean dots-only at Z12/Z14 (dead casing/fill layers removed)
  for (const id of ['at-track-detail-dots', 'at-track-dots']) {
    assert.equal(byOff[id].layout['line-cap'], 'round');
    assert.deepEqual(byOff[id].paint['line-dasharray'], [0.15, 2.3]);
    assert.equal(byOff[id].paint['line-color'], P.trackDots);
    assert.equal(byNight[id].paint['line-color'], P.trackNight.dots);
  }
  assert.equal(byOff['at-track-detail-dots'].minzoom, 12);
  assert.equal(byOff['at-track-detail-dots'].maxzoom, 14);
  assert.equal(byOff['at-track-dots'].minzoom, 14);
  assert.deepEqual(byOff['at-track-detail-dots'].paint['line-opacity'], ['interpolate', ['linear'], ['zoom'], 12, 0.35, 12.6, 0.64]);
  assert.equal(byOff['at-track-dots'].paint['line-opacity'], 0.64);
  for (const dead of ['at-track-detail-casing', 'at-track-casing', 'at-track-detail-fill', 'at-track-fill']) {
    assert.equal(byOff[dead], undefined, `Dead track layer ${dead} must be removed`);
  }

  // 4. Strict draw order: at-contour-index < at-track-* < at-trail-* < at-road-* < hike-radius-fill
  const contourTop = idxOf('at-contour-index');
  const trailBottom = idxOf('at-trail-detail-casing');
  const roadBottom = idxOf('at-road-minor-detail-casing');
  const radiusFill = idxOf('hike-radius-fill');
  assert.ok(idxOf('at-track-detail-dots') > contourTop && idxOf('at-track-dots') < trailBottom);
  assert.ok(idxOf('at-trail-dash') > trailBottom && idxOf('at-trail-dash') < roadBottom);
  assert.ok(roadBottom < radiusFill);

  // 5. All symbol layers use strictly allowed Noto Sans glyph fonts
  const allowedFonts = new Set(HikeMath.ALPTOPO_GLYPH_FONTS);
  for (const layer of styleOff.layers) {
    const fonts = layer.layout && layer.layout['text-font'];
    if (Array.isArray(fonts)) {
      for (const f of fonts) assert.ok(allowedFonts.has(f), `Disallowed font ${f} in ${layer.id}`);
    }
  }
});

test('Perf 1A: relief-protocol LRU capacity 96, ImageBitmap close() on eviction/clearCache, and offClearAlpMemoryCaches hook', async () => {
  const { registerAlpTopoReliefProtocol } = await import('./js/bridge/relief-protocol.js');
  const { offClearAlpMemoryCaches } = await import('./js/offline/state.js');

  const fakePngBlob = new Blob([new Uint8Array(128).fill(0x89)], { type: 'image/png' });
  const closedIds = [];
  let seq = 0;

  // Verify default LRU capacity is strictly 96
  const defaultProto = registerAlpTopoReliefProtocol(null, { useWorker: false });
  assert.equal(defaultProto.getStats().maxEntries, 96);

  const proto = registerAlpTopoReliefProtocol(null, {
    useWorker: false,
    maxCacheEntries: 8,
    getDemTile: async () => ({ data: fakePngBlob }),
    decodePngBlob: async () => ({ width: 4, height: 4, data: new Uint8ClampedArray(4 * 4 * 4) }),
    computeReliefRgba: HikeMath.computeAlpTopoReliefRgba,
    createOutputBitmap: async (rgba, w, h) => {
      const id = ++seq;
      return { id, width: w, height: h, rgbaLen: rgba.length, close() { closedIds.push(id); } };
    }
  });

  // Fill 8 entries (IDs 1..8)
  for (let x = 0; x < 8; x++) {
    const res = await proto.loadTile(`alptopo-relief://10/${x}/300`);
    assert.equal(res.data.id, x + 1);
    assert.equal(res.data.rgbaLen, 64);
  }
  assert.equal(closedIds.length, 0);
  assert.equal(proto.getStats().size, 8);

  // Cache hit promotes entry 1 (x=0) to MRU without allocating a new bitmap
  const hit = await proto.loadTile('alptopo-relief://10/0/300');
  assert.equal(hit.data.id, 1);
  assert.equal(proto.getStats().hits, 1);

  // Loading a 9th tile must evict entry 2 (x=1, oldest) and call its close()
  const ninth = await proto.loadTile('alptopo-relief://10/9/300');
  assert.equal(ninth.data.id, 9);
  assert.deepEqual(closedIds, [2], 'Evicted oldest ImageBitmap must have close() called');
  assert.equal(proto.getStats().size, 8);

  // Wire into global MapLibreBridge and verify offClearAlpMemoryCaches clears LRU & closes all remaining bitmaps
  const prevBridge = globalThis.MapLibreBridge;
  globalThis.MapLibreBridge = { getReliefProtocol: () => proto };
  try {
    offClearAlpMemoryCaches();
  } finally {
    if (prevBridge === undefined) delete globalThis.MapLibreBridge;
    else globalThis.MapLibreBridge = prevBridge;
  }

  assert.equal(proto.getStats().size, 0);
  assert.equal(closedIds.length, 9, 'clearCache via offClearAlpMemoryCaches must close all remaining bitmaps');
  assert.deepEqual([...closedIds].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('Perf 1A: reference-counted abort dedup in cachedDemGetTile and dem-dedup prevents cancelling shared fetch while another caller awaits', async () => {
  const { createRefCountedAbortDeduper } = await import('./js/bridge/dem-dedup.js');
  const { cachedDemGetTile } = await import('./js/bridge/protocols.js');

  // 1) Pure deduper: aborting 1 of 2 callers leaves shared signal alive; aborting both aborts shared signal
  const dedup = createRefCountedAbortDeduper();
  let starts = 0;
  let lastSignal = null;
  let finishFetch = null;
  const startFn = (sig) => {
    starts++;
    lastSignal = sig;
    return new Promise((resolve, reject) => {
      sig.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
      finishFetch = () => resolve('ok-tile');
    });
  };

  const c1 = new AbortController();
  const c2 = new AbortController();
  const p1 = dedup.run('k1', c1, startFn);
  const p2 = dedup.run('k1', c2.signal, startFn);
  assert.equal(starts, 1, 'Concurrent callers must share one underlying fetch');

  c1.abort();
  await assert.rejects(p1, (e) => e && e.name === 'AbortError');
  assert.equal(lastSignal.aborted, false, 'Aborting 1 of 2 callers must NOT abort shared fetch');

  finishFetch();
  assert.equal(await p2, 'ok-tile');
  assert.equal(dedup.size(), 0);

  // Now abort BOTH callers -> underlying signal must abort
  const c3 = new AbortController();
  const c4 = new AbortController();
  const p3 = dedup.run('k2', c3, startFn);
  const p4 = dedup.run('k2', c4.signal, startFn);
  assert.equal(starts, 2);
  c3.abort();
  await assert.rejects(p3, (e) => e && e.name === 'AbortError');
  assert.equal(lastSignal.aborted, false);
  c4.abort();
  await assert.rejects(p4, (e) => e && e.name === 'AbortError');
  assert.equal(lastSignal.aborted, true, 'Aborting all callers must abort shared fetch');
  assert.equal(dedup.size(), 0);

  // 2) cachedDemGetTile integration: pre-aborted signal never touches fetch, shared fetch survives single abort
  const prevFetch = globalThis.fetch;
  let fetchCalls = 0;
  let observedSig = null;
  let resolveResp = null;
  const pngBytes = new Uint8Array(80);
  pngBytes[0] = 0x89; pngBytes[1] = 0x50; pngBytes[2] = 0x4e; pngBytes[3] = 0x47;

  globalThis.fetch = (_url, init) => {
    fetchCalls++;
    observedSig = init && init.signal;
    return new Promise((resolve) => {
      resolveResp = () => resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'cache-control': 'max-age=60' }),
        arrayBuffer: async () => pngBytes.slice().buffer
      });
    });
  };

  try {
    const preAborted = new AbortController();
    preAborted.abort();
    await assert.rejects(
      cachedDemGetTile('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2250/1490.png', preAborted),
      (e) => e && e.name === 'AbortError'
    );
    assert.equal(fetchCalls, 0, 'Pre-aborted request must not call fetch');

    const acA = new AbortController();
    const acB = new AbortController();
    const url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2251/1491.png';
    const rA = cachedDemGetTile(url, acA);
    const rB = cachedDemGetTile(url, acB.signal);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(fetchCalls, 1, 'cachedDemGetTile must dedup concurrent requests for same tile');

    acA.abort();
    await assert.rejects(rA, (e) => e && e.name === 'AbortError');
    assert.equal(observedSig.aborted, false, 'Remaining consumer must keep shared fetch alive');

    resolveResp();
    const resB = await rB;
    assert.ok(resB && resB.data instanceof Blob, 'cachedDemGetTile must preserve { data: Blob } contract');
    assert.equal(resB.data.size, 80);
    assert.equal(resB.cacheControl, 'max-age=60');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('Perf 1A: relief zero-PNG worker path, abort queue drop, worker.onerror recovery, and main-thread fallback', async () => {
  const { registerAlpTopoReliefProtocol } = await import('./js/bridge/relief-protocol.js');
  const fakePngBlob = new Blob([new Uint8Array(128).fill(0x89)], { type: 'image/png' });

  // 1) Worker zero-PNG ImageBitmap path + aborting queued tile drops before worker dispatch + worker.onerror fallback
  let postedCount = 0;
  let fallbackCalls = 0;
  let workerBitmapClosed = 0;
  const mockWorkers = [];

  const proto = registerAlpTopoReliefProtocol(null, {
    useWorker: true,
    maxWorkers: 1,
    maxInFlightPerWorker: 1,
    workerFactory: () => {
      const w = {
        onmessage: null,
        onerror: null,
        onmessageerror: null,
        terminated: false,
        terminate() { this.terminated = true; },
        postMessage(msg) {
          postedCount++;
          if (postedCount === 1) {
            // Delay first job slightly so second job sits in queue and can be aborted
            setTimeout(() => {
              if (this.terminated || !this.onmessage) return;
              this.onmessage({
                data: {
                  id: msg.id,
                  bitmap: { tag: 'worker-bmp-1', width: 256, height: 256, close() { workerBitmapClosed++; } }
                }
              });
            }, 25);
          } else if (postedCount === 2) {
            // Trigger worker.onerror to verify automatic fallback recovery without hanging
            setTimeout(() => {
              if (this.onerror) this.onerror({ message: 'Simulated module worker failure' });
            }, 10);
          }
        }
      };
      mockWorkers.push(w);
      return w;
    },
    getDemTile: async () => ({ data: fakePngBlob }),
    decodePngBlob: async () => {
      fallbackCalls++;
      return { width: 4, height: 4, data: new Uint8ClampedArray(4 * 4 * 4) };
    },
    computeReliefRgba: HikeMath.computeAlpTopoReliefRgba,
    createOutputBitmap: async (_rgba, w, h) => ({ tag: 'fallback-bmp', width: w, height: h, close() {} })
  });

  // Dispatch tile 1 (in worker) and tile 2 (queued) simultaneously, wait for queue entry, then abort tile 2
  const ac2 = new AbortController();
  const p1 = proto.loadTile('alptopo-relief://11/100/200');
  const p2 = proto.loadTile('alptopo-relief://11/101/200', ac2);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(proto.getStats().worker.queued, 1, 'Second tile must be waiting in worker queue');
  ac2.abort();

  await assert.rejects(p2, (e) => e && e.name === 'AbortError');
  assert.equal(proto.getStats().worker.queued, 0, 'Aborted tile must be dropped from queue immediately');
  const r1 = await p1;
  assert.equal(r1.data.tag, 'worker-bmp-1', 'Worker path must return ImageBitmap directly');
  assert.equal(postedCount, 1, 'Aborted queued tile must never be posted to worker');
  assert.equal(fallbackCalls, 0);

  // Tile 3 triggers worker.onerror -> must automatically recover via main-thread fallback
  const r3 = await proto.loadTile('alptopo-relief://11/102/200');
  assert.equal(r3.data.tag, 'fallback-bmp', 'worker.onerror must seamlessly fall back to main thread');
  assert.equal(fallbackCalls, 1);
  assert.equal(proto.getStats().worker.broken, true);
  assert.equal(mockWorkers[0].terminated, true);

  // Subsequent tile goes straight to main-thread fallback without touching broken worker
  const r4 = await proto.loadTile('alptopo-relief://11/103/200');
  assert.equal(r4.data.tag, 'fallback-bmp');
  assert.equal(fallbackCalls, 2);

  proto.dispose();
  assert.equal(workerBitmapClosed, 1, 'dispose() must close cached worker ImageBitmap');
});

test('Perf 2: contour-setup feature-detect enables worker + same-origin workerUrl when supported and falls back cleanly on Safari < 16.4 / Node / worker error', async () => {
  const {
    canUseContourWorker,
    resolveContourWorkerUrl,
    setupContourDemSource,
    clearDemSourceMemoryCaches
  } = await import('./js/bridge/contour-setup.js');

  // 1) Node environment lacks Worker/OffscreenCanvas/document -> false
  assert.equal(canUseContourWorker(), false);

  // 2) Full browser env with working OffscreenCanvas 2D -> true + clean URL without ?v=
  const fullEnv = {
    Worker: function MockWorker() {},
    OffscreenCanvas: class { getContext(type) { return type === '2d' ? {} : null; } },
    createImageBitmap: () => {},
    document: { baseURI: 'https://viapeak.app/subpath/index.html' }
  };
  assert.equal(canUseContourWorker(fullEnv), true);
  assert.equal(
    resolveContourWorkerUrl(fullEnv),
    'https://viapeak.app/subpath/js/bridge/contour-worker.js',
    'Worker URL must resolve cleanly relative to document.baseURI without ?v='
  );

  // 3) Safari < 16.4 env where OffscreenCanvas exists but getContext("2d") returns null -> false
  const oldSafariEnv = {
    Worker: function MockWorker() {},
    OffscreenCanvas: class { getContext() { return null; } },
    createImageBitmap: () => {},
    document: { baseURI: 'https://viapeak.app/' }
  };
  assert.equal(canUseContourWorker(oldSafariEnv), false);

  // 4) setupContourDemSource in worker-capable env sets mlc.workerUrl, posts clearCache, and falls back to LocalDemManager on worker error
  const postedToWorker = [];
  let workerTerminated = false;
  let errorListener = null;
  let localCreatedOpts = null;
  let setupMaplibreCalled = false;
  let receivedOpts = null;

  const mockWorkerDest = {
    postMessage(msg) { postedToWorker.push(msg); },
    addEventListener(ev, fn) { if (ev === 'error') errorListener = fn; },
    terminate() { workerTerminated = true; }
  };

  const mockMlc = {
    workerUrl: '',
    LocalDemManager: class {
      constructor(o) { localCreatedOpts = o; this.tileCache = new Map(); }
    },
    DemSource: class {
      constructor(o) {
        receivedOpts = o;
        this.manager = o.worker
          ? { actor: { dest: mockWorkerDest }, loaded: Promise.resolve() }
          : { tileCache: new Map(), parsedCache: new Map(), contourCache: new Map() };
      }
      setupMaplibre() { setupMaplibreCalled = true; }
    }
  };

  const fakeGetTile = () => Promise.resolve({ data: new Blob([]) });
  const ds = setupContourDemSource({
    ml: {},
    mlc: mockMlc,
    terrariumUrlTpl: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    cachedDemGetTile: fakeGetTile,
    env: fullEnv
  });

  assert.equal(setupMaplibreCalled, true);
  assert.equal(receivedOpts.worker, true);
  assert.equal(mockMlc.workerUrl, 'https://viapeak.app/subpath/js/bridge/contour-worker.js');
  assert.equal(ds.__viaPeakWorkerMode(), true);

  // clearDemSourceMemoryCaches must post { type: 'clearCache' } to worker
  clearDemSourceMemoryCaches(ds);
  assert.deepEqual(postedToWorker, [{ type: 'clearCache' }]);

  // Runtime worker error -> terminates broken worker and hot-swaps to LocalDemManager with cachedDemGetTile
  assert.equal(typeof errorListener, 'function');
  errorListener(new Error('worker boom'));
  assert.equal(workerTerminated, true);
  assert.equal(ds.__viaPeakWorkerMode(), false);
  assert.equal(localCreatedOpts.getTile, fakeGetTile);

  // 5) Fallback env (Safari < 16.4) -> worker: false and injects cachedDemGetTile directly
  let fallbackOpts = null;
  const mockMlc2 = {
    workerUrl: 'unchanged',
    DemSource: class {
      constructor(o) {
        fallbackOpts = o;
        this.manager = { tileCache: new Map([['a', 1]]), parsedCache: new Map([['b', 2]]), contourCache: new Map([['c', 3]]) };
      }
      setupMaplibre() {}
    }
  };
  const ds2 = setupContourDemSource({
    ml: {},
    mlc: mockMlc2,
    terrariumUrlTpl: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    cachedDemGetTile: fakeGetTile,
    env: oldSafariEnv
  });
  assert.equal(fallbackOpts.worker, false);
  assert.equal(mockMlc2.workerUrl, 'unchanged');
  assert.equal(ds2.manager.getTile, fakeGetTile);
  clearDemSourceMemoryCaches(ds2);
  assert.equal(ds2.manager.tileCache.size, 0);
  assert.equal(ds2.manager.parsedCache.size, 0);
  assert.equal(ds2.manager.contourCache.size, 0);
});

test('Perf 2: dem-cache-core maps Terrarium URLs identically to canonical hike-dem-v1 keys, serves offline cache hits with 0 fetches, and handles QuotaExceededError safely', async () => {
  const { toDemCanonicalKey, createCachedDemFetcher } = await import('./js/bridge/dem-cache-core.js');

  const url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2252/1496.png';
  const expectedKey = HikeMath.makeCanonicalTileCacheKey('alptopo-dem', 12, 2252, 1496);
  assert.equal(toDemCanonicalKey(url), expectedKey);
  assert.equal(toDemCanonicalKey(url), '/__alptopo_cache__/alptopo-dem/12/2252/1496');

  const pngBytes = new Uint8Array(96);
  pngBytes[0] = 0x89; pngBytes[1] = 0x50; pngBytes[2] = 0x4e; pngBytes[3] = 0x47;

  // 1) Offline cache-hit -> 0 network fetch calls
  const store = new Map([[expectedKey, new Response(pngBytes.slice(0), { status: 200, headers: { 'Content-Type': 'image/png' } })]]);
  let netCalls = 0;
  const fakeCache = {
    match: async (k) => { const r = store.get(k); return r ? r.clone() : undefined; },
    put: async (k, resp) => { store.set(k, resp); }
  };
  const fetcherOfflineHit = createCachedDemFetcher({
    openCache: async () => fakeCache,
    isOnline: () => false,
    fetchImpl: async () => { netCalls++; throw new Error('Must not fetch offline'); }
  });
  const hitRes = await fetcherOfflineHit(url, new AbortController());
  assert.equal(netCalls, 0);
  assert.ok(hitRes.data instanceof Blob && hitRes.data.size === 96);

  // 2) Offline cache-miss -> rejects with status 404 (enables maplibre-contour sparse fallback)
  const missUrl = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2252/1497.png';
  await assert.rejects(
    fetcherOfflineHit(missUrl, new AbortController()),
    (e) => e && e.status === 404
  );

  // 3) Online cache-miss + write to hike-dem-v1 + QuotaExceededError catch does not break tile return
  let quotaPutAttempts = 0;
  const quotaCache = {
    match: async () => undefined,
    put: async () => {
      quotaPutAttempts++;
      const qe = new Error('Storage quota exceeded');
      qe.name = 'QuotaExceededError';
      throw qe;
    }
  };
  let onlineFetches = 0;
  const fetcherQuota = createCachedDemFetcher({
    openCache: async () => quotaCache,
    isOnline: () => true,
    fetchImpl: async () => {
      onlineFetches++;
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'cache-control': 'public, max-age=3600' }),
        arrayBuffer: async () => pngBytes.slice(0).buffer
      };
    }
  });
  const onlineRes = await fetcherQuota(missUrl, new AbortController());
  assert.equal(onlineFetches, 1);
  assert.equal(quotaPutAttempts, 1);
  assert.ok(onlineRes.data instanceof Blob && onlineRes.data.size === 96);
  assert.equal(onlineRes.cacheControl, 'public, max-age=3600');
});

test('Perf 2: contour-worker.js classic worker serves offline hike-dem-v1 hits, writes misses safely, decodes Terrarium PNG in pure JS (0 canvas/getImageData), and handles clearCache', async () => {
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const { deflateSync } = await import('node:zlib');
  const pngDecodeMod = await import('./js/math/png-decode.js');
  const workerSrc = fs.readFileSync(new URL('./js/bridge/contour-worker.js', import.meta.url), 'utf8');

  // Build a real 2x2 8-bit RGB Terrarium PNG encoding 1234.0 m
  const rawScan = new Uint8Array(2 * (1 + 2 * 3));
  const encVal = Math.round((1234 + 32768) * 256);
  const tr = (encVal >> 16) & 255, tg = (encVal >> 8) & 255, tb = encVal & 255;
  for (let y = 0; y < 2; y++) {
    const off = y * 7;
    rawScan[off] = 0;
    for (let x = 0; x < 2; x++) {
      rawScan[off + 1 + x * 3] = tr;
      rawScan[off + 2 + x * 3] = tg;
      rawScan[off + 3 + x * 3] = tb;
    }
  }
  const makeChunk = (type, data) => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    return out;
  };
  const ihdr = new Uint8Array(13);
  const idv = new DataView(ihdr.buffer);
  idv.setUint32(0, 2); idv.setUint32(4, 2); ihdr[8] = 8; ihdr[9] = 2;
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const c1 = makeChunk('IHDR', ihdr), c2 = makeChunk('IDAT', deflateSync(rawScan)), c3 = makeChunk('IEND', new Uint8Array(0));
  const pngBytes = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let ptr = 0;
  for (const s of [sig, c1, c2, c3]) { pngBytes.set(s, ptr); ptr += s.length; }

  const cacheStore = new Map();
  let cacheOpenedName = '';
  let netFetches = 0;
  let quotaFailOnce = false;
  let importedUrl = '';
  let bitmapCreatedCount = 0;
  let getImageDataCalls = 0;
  const posted = [];
  let createdManagerOpts = null;
  let clearedCaches = 0;

  const mockSelf = {
    location: { href: 'https://viapeak.app/js/bridge/contour-worker.js' },
    vpPngDecoder: pngDecodeMod,
    mlcontour: {
      LocalDemManager: class {
        constructor(opts) {
          createdManagerOpts = opts;
          this.tileCache = { clear() { clearedCaches++; } };
          this.parsedCache = { clear() { clearedCaches++; } };
          this.contourCache = { clear() { clearedCaches++; } };
        }
        fetchTile(z, x, y, ac) {
          const u = createdManagerOpts.demUrlPattern.replace('{z}', z).replace('{x}', x).replace('{y}', y);
          return createdManagerOpts.getTile(u, ac);
        }
        async fetchContourTile() {
          return { arrayBuffer: new Uint8Array([1, 2, 3, 4]).buffer };
        }
      },
      decodeParsedImage: (w, h) => ({ width: w, height: h, data: new Float32Array(w * h) })
    },
    postMessage(msg, transferables) {
      posted.push({ msg, transferables });
    }
  };

  const sandbox = {
    self: mockSelf,
    URL,
    Blob,
    Response,
    Headers,
    AbortController,
    Uint8Array,
    Float32Array,
    ArrayBuffer,
    Map,
    Promise,
    Error,
    navigator: { onLine: true },
    importScripts(u) { importedUrl = u; },
    caches: {
      open: async (name) => {
        cacheOpenedName = name;
        return {
          match: async (k) => { const v = cacheStore.get(k); return v ? v.clone() : undefined; },
          put: async (k, resp) => {
            if (quotaFailOnce) {
              quotaFailOnce = false;
              const qe = new Error('QuotaExceededError');
              qe.name = 'QuotaExceededError';
              throw qe;
            }
            cacheStore.set(k, resp);
          }
        };
      }
    },
    fetch: async () => {
      netFetches++;
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'cache-control': 'max-age=120' }),
        arrayBuffer: async () => pngBytes.slice(0).buffer
      };
    },
    createImageBitmap: async () => {
      bitmapCreatedCount++;
      return { width: 2, height: 2, close() {} };
    },
    OffscreenCanvas: class {
      constructor(w, h) { this.width = w; this.height = h; }
      getContext() {
        return {
          drawImage() {},
          getImageData: (x, y, w, h) => { getImageDataCalls++; return { data: new Uint8ClampedArray(w * h * 4) }; }
        };
      }
    }
  };

  vm.runInNewContext(workerSrc, sandbox);
  assert.equal(importedUrl, 'https://viapeak.app/js/maplibre-contour.min.js');
  assert.equal(typeof mockSelf.onmessage, 'function');

  // 1) init manager
  await mockSelf.onmessage({
    data: {
      id: 1,
      type: 'request',
      name: 'init',
      args: [{ managerId: 1, demUrlPattern: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png' }]
    }
  });
  assert.equal(posted[0].msg.id, 1);
  assert.equal(posted[0].msg.error, undefined);

  // 2) Online cache miss -> fetches once and populates hike-dem-v1 canonical key
  await mockSelf.onmessage({ data: { id: 2, type: 'request', name: 'fetchTile', args: [1, 12, 2252, 1496] } });
  assert.equal(cacheOpenedName, 'hike-dem-v1');
  assert.equal(netFetches, 1);
  assert.ok(cacheStore.has('/__alptopo_cache__/alptopo-dem/12/2252/1496'));
  assert.ok(posted[1].msg.response.data instanceof Blob);

  // 3) Offline cache hit -> 0 network fetches!
  sandbox.navigator.onLine = false;
  await mockSelf.onmessage({ data: { id: 3, type: 'request', name: 'fetchTile', args: [1, 12, 2252, 1496] } });
  assert.equal(netFetches, 1, 'Offline cache hit inside contour-worker must not touch network');
  assert.ok(posted[2].msg.response.data instanceof Blob);

  // 4) Online miss with QuotaExceededError -> still succeeds cleanly
  sandbox.navigator.onLine = true;
  quotaFailOnce = true;
  await mockSelf.onmessage({ data: { id: 4, type: 'request', name: 'fetchTile', args: [1, 12, 2252, 1499] } });
  assert.equal(netFetches, 2);
  assert.equal(posted[3].msg.error, undefined);

  // 5) workerDecodeImage decodes Terrarium PNG in pure JS (0 createImageBitmap, 0 OffscreenCanvas/getImageData)
  const parsed = await createdManagerOpts.decodeImage(new Blob([pngBytes]), 'terrarium', new AbortController());
  assert.equal(parsed.width, 2);
  assert.equal(parsed.height, 2);
  assert.ok(Math.abs(parsed.data[0] - 1234) < 0.01, `expected ~1234 m, got ${parsed.data[0]}`);
  assert.equal(bitmapCreatedCount, 0, 'contour-worker decodeImage must not call createImageBitmap');
  assert.equal(getImageDataCalls, 0, 'contour-worker decodeImage must not call getImageData');

  // 6) fetchContourTile transfers ArrayBuffer + includes valid timings for rt.addAll + clearCache clears manager caches
  await mockSelf.onmessage({ data: { id: 5, type: 'request', name: 'fetchContourTile', args: [1, 12, 2252, 1496, {}] } });
  assert.equal(posted[4].transferables.length, 1);
  assert.ok(posted[4].msg.timings && typeof posted[4].msg.timings.tilesUsed === 'number');
  assert.ok(Array.isArray(posted[4].msg.timings.resources));
  await mockSelf.onmessage({ data: { type: 'clearCache' } });
  assert.equal(clearedCaches, 3);
});

test('Perf 3: relief-worker.js runs Cache-First hike-dem-v1 offline hits (0 fetch), online misses + QuotaExceededError catch, 404 offline miss, and clearCache handle reset', async () => {
  const { createReliefWorkerHandler } = await import('./js/bridge/relief-worker.js');

  const pngBytes = new Uint8Array(80);
  pngBytes[0] = 0x89; pngBytes[1] = 0x50; pngBytes[2] = 0x4e; pngBytes[3] = 0x47;

  let activeCacheGen = 0;
  let openCount = 0;
  let quotaFailOnce = false;
  let online = true;
  let fetchCalls = 0;
  let srcBitmapsClosed = 0;
  let outBitmapsClosed = 0;
  const posted = [];

  function makeStore(gen) {
    const map = new Map();
    return {
      gen,
      map,
      async match(k) {
        return map.get(String(k)) || undefined;
      },
      async put(k, resp) {
        if (quotaFailOnce) {
          quotaFailOnce = false;
          const err = new Error('QuotaExceededError');
          err.name = 'QuotaExceededError';
          throw err;
        }
        map.set(String(k), resp);
      }
    };
  }

  let currentStore = makeStore(++activeCacheGen);
  const mockCaches = {
    async open(name) {
      assert.equal(name, 'hike-dem-v1');
      openCount++;
      return currentStore;
    },
    delete() {
      currentStore = makeStore(++activeCacheGen);
    }
  };

  let outSeq = 0;
  const handler = createReliefWorkerHandler({
    caches: mockCaches,
    isOnline: () => online,
    fetchImpl: async () => {
      fetchCalls++;
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'cache-control': 'max-age=3600' }),
        arrayBuffer: async () => pngBytes.slice().buffer
      };
    },
    decodeTerrarium: async () => ({ width: 4, height: 4, grid: new Float32Array(16) }),
    createImageBitmap: async (input) => {
      if (input instanceof Blob) {
        srcBitmapsClosed++;
        return { width: 4, height: 4, close() {} };
      }
      return { tag: 'out-bmp-' + (++outSeq), width: input.width, height: input.height, close() { outBitmapsClosed++; } };
    },
    createImageData: (rgba, w, h) => ({ data: rgba, width: w, height: h }),
    postMessage: (msg, transfer) => posted.push({ msg, transfer })
  });

  const url1 = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2252/1496.png';
  const canon1 = '/__alptopo_cache__/alptopo-dem/12/2252/1496';

  // 1) Online cache miss -> fetches once, populates hike-dem-v1 canonical key, uses pure-JS decoder (0 input ImageBitmap), transfers output ImageBitmap
  await handler.handleMessage({ id: 1, url: url1, mpp: 30, themeId: 'day' });
  assert.equal(openCount, 1);
  assert.equal(fetchCalls, 1);
  assert.ok(currentStore.map.has(canon1));
  assert.equal(srcBitmapsClosed, 0);
  assert.equal(posted[0].msg.id, 1);
  assert.equal(posted[0].msg.bitmap.tag, 'out-bmp-1');
  assert.equal(posted[0].msg.cacheControl, 'max-age=3600');
  assert.equal(posted[0].transfer.length, 1);

  // 2) Offline cache hit from hike-dem-v1 -> 0 network fetches!
  online = false;
  await handler.handleMessage({ id: 2, url: url1, mpp: 30, themeId: 'night' });
  assert.equal(fetchCalls, 1, 'Offline hit in relief-worker must not call fetch');
  assert.equal(srcBitmapsClosed, 0);
  assert.equal(posted[1].msg.bitmap.tag, 'out-bmp-2');

  // 3) Offline cache miss -> returns status: 404 and workerFallback: false (must not kill worker pool)
  const urlMiss = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2299/1499.png';
  await handler.handleMessage({ id: 3, url: urlMiss, mpp: 30, themeId: 'day' });
  assert.equal(fetchCalls, 1);
  assert.equal(posted[2].msg.status, 404);
  assert.equal(posted[2].msg.workerFallback, false);

  // 4) Online miss with QuotaExceededError -> still succeeds cleanly
  online = true;
  quotaFailOnce = true;
  await handler.handleMessage({ id: 4, url: urlMiss, mpp: 30, themeId: 'day' });
  assert.equal(fetchCalls, 2);
  assert.equal(posted[3].msg.error, undefined);
  assert.equal(posted[3].msg.bitmap.tag, 'out-bmp-3');

  // 5) Simulated offClearYes(): caches.delete('hike-dem-v1') + { type: 'clearCache' } -> opens FRESH Cache handle
  mockCaches.delete();
  await handler.handleMessage({ type: 'clearCache' });
  await handler.handleMessage({ id: 5, url: url1, mpp: 30, themeId: 'day' });
  assert.equal(openCount, 2, 'clearCache must reset cached hike-dem-v1 handle so next tile opens fresh Cache');
  assert.equal(fetchCalls, 3);
  assert.ok(currentStore.map.has(canon1), 'Fresh hike-dem-v1 Cache handle must receive newly fetched tile');
  assert.equal(outBitmapsClosed, 0);
});

test('Perf 3: relief-protocol runs 4 concurrent I/O jobs per worker with 0 main-thread getDemTile, ref-counted abort/cancel, and late bitmap cleanup', async () => {
  const { registerAlpTopoReliefProtocol } = await import('./js/bridge/relief-protocol.js');
  const { createReliefWorkerHandler } = await import('./js/bridge/relief-worker.js');
  const { canUseReliefWorker } = await import('./js/bridge/relief-worker-client.js');

  // Safari < 16.4 probe: OffscreenCanvas exists but getContext('2d') returns null -> false
  assert.equal(canUseReliefWorker({
    Worker: function MockW() {},
    OffscreenCanvas: class { getContext() { return null; } },
    createImageBitmap: () => {},
    ImageData: function MockID() {},
    document: {}
  }), false);

  const pngBytes = new Uint8Array(80);
  pngBytes[0] = 0x89; pngBytes[1] = 0x50; pngBytes[2] = 0x4e; pngBytes[3] = 0x47;

  let mainDemCalls = 0;
  let fetchAborts = 0;
  let cancelMsgs = 0;
  let clearCacheMsgs = 0;
  const pendingFetches = new Map();

  // Wire a real relief-worker handler behind a mock Worker transport
  let workerAdapter = null;
  const proto = registerAlpTopoReliefProtocol(null, {
    useWorker: true,
    maxWorkers: 1,
    getDemTile: async () => {
      mainDemCalls++;
      throw new Error('Main-thread getDemTile must not be called when worker is active');
    },
    workerFactory: () => {
      const w = {
        onmessage: null,
        onerror: null,
        onmessageerror: null,
        terminated: false,
        terminate() { this.terminated = true; },
        postMessage(msg) {
          if (msg && msg.type === 'cancel') cancelMsgs++;
          if (msg && msg.type === 'clearCache') clearCacheMsgs++;
          queueMicrotask(() => handler.handleMessage(msg));
        }
      };
      const handler = createReliefWorkerHandler({
        caches: null,
        fetchImpl: (url, init) => new Promise((resolve, reject) => {
          const sig = init && init.signal;
          const onAbort = () => {
            fetchAborts++;
            pendingFetches.delete(url);
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          };
          if (sig) sig.addEventListener('abort', onAbort, { once: true });
          pendingFetches.set(url, () => {
            if (sig) sig.removeEventListener('abort', onAbort);
            pendingFetches.delete(url);
            resolve({
              ok: true,
              status: 200,
              headers: new Headers(),
              arrayBuffer: async () => pngBytes.slice().buffer
            });
          });
        }),
        decodeTerrarium: async () => ({ width: 2, height: 2, grid: new Float32Array(4) }),
        createImageBitmap: async () => ({ tag: 'bmp-' + Math.random().toString(36).slice(2, 6), width: 2, height: 2, close() {} }),
        createImageData: (rgba, w, h) => ({ data: rgba, width: w, height: h }),
        postMessage: (msg) => {
          if (!w.terminated && w.onmessage) w.onmessage({ data: msg });
        }
      });
      workerAdapter = w;
      return w;
    }
  });

  // 1) Ref-counted dedup: 2 concurrent callers for same tile share 1 worker job; aborting 1 does NOT send cancel!
  const acA = new AbortController();
  const acB = new AbortController();
  const pA = proto.loadTile('alptopo-relief://12/100/200', acA);
  const pB = proto.loadTile('alptopo-relief://12/100/200', acB);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(proto.getStats().worker.active, 1, 'Duplicate tile requests must dedup to 1 worker job');
  assert.equal(pendingFetches.size, 1);

  acA.abort();
  await assert.rejects(pA, (e) => e && e.name === 'AbortError');
  assert.equal(cancelMsgs, 0, 'Aborting 1 of 2 callers must NOT cancel worker job');
  assert.equal(fetchAborts, 0);

  // Resolve the shared fetch -> caller B succeeds with 0 main-thread getDemTile calls
  for (const finish of [...pendingFetches.values()]) finish();
  const resB = await pB;
  assert.ok(resB && resB.data && resB.data.width === 2);
  assert.equal(mainDemCalls, 0);

  // 2) Concurrent I/O capacity: default 4 in-flight per worker + 5th queued; aborting both callers of an in-flight tile aborts worker fetch!
  const ac1 = new AbortController();
  const ac1b = new AbortController();
  const q1a = proto.loadTile('alptopo-relief://12/101/200', ac1);
  const q1b = proto.loadTile('alptopo-relief://12/101/200', ac1b);
  const q2 = proto.loadTile('alptopo-relief://12/102/200');
  const q3 = proto.loadTile('alptopo-relief://12/103/200');
  const q4 = proto.loadTile('alptopo-relief://12/104/200');
  const q5 = proto.loadTile('alptopo-relief://12/105/200');
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(proto.getStats().worker.active, 4, 'Worker must run 4 concurrent async I/O jobs');
  assert.equal(proto.getStats().worker.queued, 1, '5th job must wait in queue until a slot frees');

  // Abort both callers for tile 101 -> sends { type: 'cancel' }, aborts fetch, and pumps 5th job immediately!
  ac1.abort();
  ac1b.abort();
  await assert.rejects(q1a, (e) => e && e.name === 'AbortError');
  await assert.rejects(q1b, (e) => e && e.name === 'AbortError');
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(cancelMsgs, 1, 'Aborting all callers must send cancel message to worker');
  assert.equal(fetchAborts, 1, 'Worker cancel must abort in-flight DEM fetch');
  assert.equal(proto.getStats().worker.queued, 0, 'Cancelling in-flight job must pump queued 5th job immediately');

  // Complete remaining 4 tiles
  for (const finish of [...pendingFetches.values()]) finish();
  const results = await Promise.all([q2, q3, q4, q5]);
  assert.equal(results.length, 4);
  assert.equal(mainDemCalls, 0);

  // 3) Late bitmap delivered for an unknown/cancelled id must be closed immediately (0 leaks)
  let lateClosed = 0;
  workerAdapter.onmessage({ data: { id: 99999, bitmap: { close() { lateClosed++; } } } });
  assert.equal(lateClosed, 1, 'Late bitmap for cancelled job must be closed immediately');

  // 4) clearCache() propagates { type: 'clearCache' } to worker slots
  proto.clearCache();
  assert.equal(clearCacheMsgs, 1);
  proto.dispose();
});

test('Korak 4 Alpska Topo v2: soft halos on all symbol layers, terrain-first collision priority, softened OFF trails, MapLibre-valid contours, and full Night palette', async () => {
  const { applyHikingTrailsHighlight } = await import('./js/bridge/map-layers.js');
  const dayOff = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'day', hikingTrailsHighlight: false });
  const dayOn = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'day', hikingTrailsHighlight: true });
  const nightOff = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'night', hikingTrailsHighlight: false });

  const byDayOff = Object.fromEntries(dayOff.layers.map(l => [l.id, l]));
  const byNightOff = Object.fromEntries(nightOff.layers.map(l => [l.id, l]));
  const idxOf = (id) => dayOff.layers.findIndex(l => l.id === id);

  // 1) No unsupported ['pitch'] expression anywhere in line-opacity paint (MapLibre v6 compliance)
  for (const l of dayOff.layers) {
    if (l.paint && l.paint['line-opacity'] !== undefined) {
      assert.equal(JSON.stringify(l.paint['line-opacity']).includes('"pitch"'), false, `${l.id} line-opacity must not use unsupported pitch expression`);
    }
  }

  // 2) Soft halos (text-halo-color + width > 0 + blur > 0) on 100% of Alpska Topo symbol layers
  const atSymbols = dayOff.layers.filter(l => l.type === 'symbol' && l.id.startsWith('at-'));
  assert.ok(atSymbols.length >= 16, `expected >= 16 Alpska Topo symbol layers, got ${atSymbols.length}`);
  const allowedFonts = new Set(HikeMath.ALPTOPO_GLYPH_FONTS);
  for (const sl of atSymbols) {
    assert.ok(sl.paint && sl.paint['text-halo-color'], `${sl.id} must define text-halo-color`);
    assert.ok(sl.paint['text-halo-width'] > 0, `${sl.id} must define text-halo-width > 0`);
    assert.ok(sl.paint['text-halo-blur'] > 0, `${sl.id} must define text-halo-blur > 0`);
    for (const f of sl.layout['text-font']) {
      assert.ok(allowedFonts.has(f), `${sl.id} uses disallowed font ${f}`);
    }
  }

  // 3) Wider peak padding & strict terrain-first collision priority (higher layer index wins in MapLibre)
  assert.ok(byDayOff['at-peak-tier1'].layout['text-padding'] >= 12);
  assert.ok(byDayOff['at-peak-tier2'].layout['text-padding'] >= 10);
  assert.ok(byDayOff['at-peak-tier3'].layout['text-padding'] >= 9);
  assert.ok(idxOf('at-contour-labels') < idxOf('at-poi-minor'));
  assert.ok(idxOf('at-poi-minor') < idxOf('at-place-hamlet'));
  assert.ok(idxOf('at-place-hamlet') < idxOf('at-poi-major'), 'alpine huts/springs must outrank hamlets');
  assert.ok(idxOf('at-poi-major') < idxOf('at-peak-tier3'), 'peaks must outrank POIs');
  assert.ok(idxOf('at-peak-tier3') < idxOf('at-peak-tier2'));
  assert.ok(idxOf('at-peak-tier2') < idxOf('at-peak-tier1'));

  // 4) Runtime OFF -> ON -> OFF toggle via applyHikingTrailsHighlight restores 100% identical OFF paints with 0 setStyle
  const trailIds = Object.keys(HikeMath.getAlpTopoHikingTrailPaints(false, 'day'));
  const livePaints = {};
  for (const id of trailIds) livePaints[id] = { ...byDayOff[id].paint };
  let setStyleCalls = 0;
  const mockAdapter = {
    _styleReady: true,
    _hikingTrailsHighlight: false,
    _ml: {
      getLayer: (id) => (livePaints[id] ? { id } : null),
      setPaintProperty: (id, prop, val) => { livePaints[id][prop] = val; },
      setStyle: () => { setStyleCalls++; },
      triggerRepaint: () => {}
    }
  };
  mockAdapter._hikingTrailsHighlight = true;
  applyHikingTrailsHighlight(mockAdapter);
  for (const id of trailIds) {
    const byDayOn = Object.fromEntries(dayOn.layers.map(l => [l.id, l]));
    assert.deepEqual(livePaints[id]['line-opacity'], byDayOn[id].paint['line-opacity']);
    assert.deepEqual(livePaints[id]['line-width'], byDayOn[id].paint['line-width']);
    assert.equal(livePaints[id]['line-color'], byDayOn[id].paint['line-color']);
  }
  mockAdapter._hikingTrailsHighlight = false;
  applyHikingTrailsHighlight(mockAdapter);
  for (const id of trailIds) {
    assert.deepEqual(livePaints[id]['line-opacity'], byDayOff[id].paint['line-opacity'], `${id} OFF opacity drift after ON->OFF`);
    assert.deepEqual(livePaints[id]['line-width'], byDayOff[id].paint['line-width'], `${id} OFF width drift after ON->OFF`);
    assert.equal(livePaints[id]['line-color'], byDayOff[id].paint['line-color'], `${id} OFF color drift after ON->OFF`);
  }
  assert.equal(setStyleCalls, 0);

  // 5) Complete Night palette propagates across background, roads, water, peaks, settlements, POIs, and halos
  assert.equal(byNightOff['at-bg'].paint['background-color'], HikeMath.ALPTOPO_NIGHT_PALETTE.ground);
  assert.notEqual(byNightOff['at-bg'].paint['background-color'], byDayOff['at-bg'].paint['background-color']);
  assert.notEqual(byNightOff['at-water-fill'].paint['fill-color'], byDayOff['at-water-fill'].paint['fill-color']);
  assert.notEqual(byNightOff['at-peak-tier1'].paint['text-color'], byDayOff['at-peak-tier1'].paint['text-color']);
  assert.notEqual(byNightOff['at-peak-tier1'].paint['text-halo-color'], byDayOff['at-peak-tier1'].paint['text-halo-color']);
  assert.notEqual(byNightOff['at-place-city'].paint['text-color'], byDayOff['at-place-city'].paint['text-color']);
  assert.notEqual(byNightOff['at-trail-dash'].paint['line-color'], byDayOff['at-trail-dash'].paint['line-color']);
  assert.notEqual(byNightOff['at-road-secondary-fill'].paint['line-color'], byDayOff['at-road-secondary-fill'].paint['line-color']);
});

test('Global mountain ranges dataset covers all 6 inhabited continents with valid geometry, orientation, and offline Latin glyphs <= U+01FF', () => {
  const catalog = HikeMath.getAlpTopoMountainRangeCatalog();
  const tier1 = catalog.tier1;
  const tier2 = [...catalog.tier2Europe, ...catalog.tier2Global];
  const allByTier = [
    { tier: 1, items: tier1 },
    { tier: 2, items: tier2 }
  ];

  assert.ok(tier1.length >= 45 && tier1.length <= 60, `Expected 45–60 Tier 1 systems, got ${tier1.length}`);
  assert.ok(tier2.length >= 120 && tier2.length <= 170, `Expected 120–170 Tier 2 massifs, got ${tier2.length}`);
  const total = tier1.length + tier2.length;
  assert.ok(total >= 170 && total <= 220, `Expected 170–220 total ranges, got ${total}`);

  const requiredContinents = ['EU', 'AS', 'NA', 'SA', 'AF', 'OC'];
  for (const { tier, items } of allByTier) {
    const seenNames = new Set();
    const seenContinents = new Set();
    for (const [name, continent, coords] of items) {
      assert.equal(typeof name, 'string');
      assert.ok(name.trim().length >= 3, `Invalid short range name: ${name}`);
      const normName = name.toUpperCase();
      assert.ok(!seenNames.has(normName), `Duplicate range name "${name}" in Tier ${tier}`);
      seenNames.add(normName);
      assert.ok(requiredContinents.includes(continent), `Invalid continent "${continent}" for ${name}`);
      seenContinents.add(continent);

      // Every character must fit inside offline Noto Sans Italic PBF ranges (0-255, 256-511)
      for (let c = 0; c < name.length; c++) {
        const code = name.charCodeAt(c);
        assert.ok(code <= 511, `Range "${name}" contains char U+${code.toString(16).toUpperCase()} outside offline 0-511 PBF range`);
      }

      assert.ok(Array.isArray(coords) && coords.length >= 3, `${name} must have >= 3 control points`);
      let totalDist = 0;
      for (let i = 0; i < coords.length; i++) {
        const [lon, lat] = coords[i];
        assert.ok(Number.isFinite(lon) && lon >= -180 && lon <= 180, `${name} invalid lon ${lon}`);
        assert.ok(Number.isFinite(lat) && lat >= -85 && lat <= 85, `${name} invalid lat ${lat}`);
        if (i > 0) {
          const dLon = Math.abs(lon - coords[i - 1][0]);
          const dLat = Math.abs(lat - coords[i - 1][1]);
          assert.ok(dLon < 180, `${name} crosses antimeridian`);
          totalDist += Math.hypot(dLon, dLat);
        }
      }
      assert.ok(totalDist > 0.1, `${name} must have non-zero axis length`);

      const first = coords[0];
      const last = coords[coords.length - 1];
      const dx = last[0] - first[0];
      const dy = last[1] - first[1];
      assert.ok(dx > 0 || (Math.abs(dx) < Math.abs(dy) * 0.4 && dy > 0), `${name} must be oriented W->E (or S->N for meridional axis)`);
    }
    for (const cont of requiredContinents) {
      assert.ok(seenContinents.has(cont), `Tier ${tier} missing continent ${cont}`);
    }
  }
});

test('smoothChaikinLine preserves endpoints, smooths interior curves, and stays within control bounding box', () => {
  const raw = [[14.5, 45.6], [16.3, 44.3], [18.1, 43.3], [19.8, 42.3]];
  const sm = HikeMath.smoothChaikinLine(raw, 2);
  assert.ok(sm.length > raw.length, `Expected smoothed line length > ${raw.length}, got ${sm.length}`);
  assert.deepEqual(sm[0], raw[0]);
  assert.deepEqual(sm[sm.length - 1], raw[raw.length - 1]);

  const minLon = Math.min(...raw.map(p => p[0]));
  const maxLon = Math.max(...raw.map(p => p[0]));
  const minLat = Math.min(...raw.map(p => p[1]));
  const maxLat = Math.max(...raw.map(p => p[1]));
  for (const [lon, lat] of sm) {
    assert.ok(Number.isFinite(lon) && Number.isFinite(lat));
    assert.ok(lon >= minLon - 1e-9 && lon <= maxLon + 1e-9, `Smoothed lon ${lon} escaped bbox`);
    assert.ok(lat >= minLat - 1e-9 && lat <= maxLat + 1e-9, `Smoothed lat ${lat} escaped bbox`);
  }

  // Degenerate / short inputs remain safe
  assert.deepEqual(HikeMath.smoothChaikinLine([[0, 0], [1, 1]], 2), [[0, 0], [1, 1]]);
  assert.deepEqual(HikeMath.smoothChaikinLine([], 2), []);
});

test('Global curved atlas mountain range layers use Noto Sans Italic, fade-in/out opacity, Day/Night palettes, sit below peaks/settlements, and sync with LAYER_GROUPS.alptopo', async () => {
  const { LAYER_GROUPS } = await import('./js/bridge/map-layers.js');
  const dayStyle = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'day' });
  const nightStyle = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'night' });

  const cfg = HikeMath.ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG;
  const srcT1 = dayStyle.sources[cfg.t1.id];
  const srcT2 = dayStyle.sources[cfg.t2.id];
  assert.equal(srcT1.type, 'geojson');
  assert.equal(srcT2.type, 'geojson');
  assert.equal(srcT1.data.type, 'FeatureCollection');
  assert.equal(srcT2.data.type, 'FeatureCollection');
  assert.ok(srcT1.data.features.length + srcT2.data.features.length >= 170);
  // Anti-duplication source params: low maxzoom + full-tile buffer: 512 + tolerance: 0
  assert.equal(srcT1.maxzoom, 2);
  assert.equal(srcT1.buffer, 512);
  assert.equal(srcT1.tolerance, 0);
  assert.equal(srcT2.maxzoom, 5);
  assert.equal(srcT2.buffer, 512);
  assert.equal(srcT2.tolerance, 0);
  // Memoized references returned on repeated calls (zero rebuild work)
  assert.equal(HikeMath.buildAlpTopoMountainRangesTierGeoJson(1), srcT1.data);
  assert.equal(HikeMath.buildAlpTopoMountainRangesTierGeoJson(2), srcT2.data);
  assert.equal(HikeMath.buildAlpTopoMountainRangesGeoJson().features.length, srcT1.data.features.length + srcT2.data.features.length);

  const byDay = Object.fromEntries(dayStyle.layers.map(l => [l.id, l]));
  const byNight = Object.fromEntries(nightStyle.layers.map(l => [l.id, l]));
  const idxOf = (id) => dayStyle.layers.findIndex(l => l.id === id);

  const expectedSources = {
    'at-mountain-ranges-t1': cfg.t1.id,
    'at-mountain-ranges-t2': cfg.t2.id
  };

  for (const id of ['at-mountain-ranges-t1', 'at-mountain-ranges-t2']) {
    const d = byDay[id];
    const n = byNight[id];
    assert.ok(d, `Missing layer ${id}`);
    assert.equal(d.type, 'symbol');
    assert.equal(d.source, expectedSources[id]);
    assert.equal(d.layout['symbol-placement'], 'line-center');
    assert.deepEqual(d.layout['text-font'], ['Noto Sans Italic']);
    assert.equal(d.layout['text-transform'], 'uppercase');
    assert.equal(d.layout['text-keep-upright'], true);
    assert.equal(d.layout['text-pitch-alignment'], 'map');
    assert.equal(d.layout['text-rotation-alignment'], 'map');
    assert.equal(d.layout['symbol-avoid-edges'], false);
    assert.ok(d.layout['text-padding'] >= 4);

    // Smooth fade-in -> hold -> fade-out opacity curve
    const op = d.paint['text-opacity'];
    assert.ok(Array.isArray(op) && op[0] === 'interpolate');
    assert.equal(op[4], 0, `${id} must fade in from 0`);
    assert.ok(op[6] > 0.5 && op[8] > 0.5, `${id} must reach visible plateau`);
    assert.equal(op[op.length - 1], 0, `${id} must fade out cleanly to 0`);

    // Distinct Day vs Night engraving + soft halo
    assert.equal(d.paint['text-color'], '#3e352d');
    assert.equal(n.paint['text-color'], '#cbbda6');
    assert.notEqual(d.paint['text-halo-color'], n.paint['text-halo-color']);
    assert.ok(d.paint['text-halo-width'] > 0 && d.paint['text-halo-blur'] > 0);
    assert.ok(n.paint['text-halo-width'] > 0 && n.paint['text-halo-blur'] > 0);

    // Registered in LAYER_GROUPS.alptopo for clean base map switching
    assert.ok(LAYER_GROUPS.alptopo.includes(id), `${id} must be registered in LAYER_GROUPS.alptopo`);
  }

  // Zoom windows: Tier 1 (Z4..9.2) hands off cleanly to Tier 2 (Z7.5..13.0)
  assert.equal(byDay['at-mountain-ranges-t1'].minzoom, 4);
  assert.equal(byDay['at-mountain-ranges-t1'].maxzoom, 9.2);
  assert.equal(byDay['at-mountain-ranges-t2'].minzoom, 7.5);
  assert.equal(byDay['at-mountain-ranges-t2'].maxzoom, 13.0);

  // Layer stacking: above relief, contours, roads & rivers, strictly below POIs, peaks & settlements
  assert.ok(idxOf('at-relief') < idxOf('at-mountain-ranges-t1'));
  assert.ok(idxOf('at-contour-index') < idxOf('at-mountain-ranges-t1'));
  assert.ok(idxOf('at-road-primary-fill') < idxOf('at-mountain-ranges-t1'));
  assert.ok(idxOf('at-water-label') < idxOf('at-mountain-ranges-t1'));
  assert.ok(idxOf('at-mountain-ranges-t1') < idxOf('at-mountain-ranges-t2'));
  assert.ok(idxOf('at-mountain-ranges-t2') < idxOf('at-poi-major'), 'mountain ranges must sit below major POIs');
  assert.ok(idxOf('at-mountain-ranges-t2') < idxOf('at-peak-tier3'), 'mountain ranges must sit below peaks');
  assert.ok(idxOf('at-mountain-ranges-t2') < idxOf('at-place-village'), 'mountain ranges must sit below villages');
  assert.ok(idxOf('at-mountain-ranges-t2') < idxOf('at-place-city'), 'mountain ranges must sit below cities');
  assert.ok(idxOf('at-mountain-ranges-t2') < idxOf('at-place-country'), 'mountain ranges must sit below countries');
});

test('Anti-duplication theorem: all 190 mountain range curves fit strictly inside 1 tile buffer window at their source maxzoom and stay on dry ridge cores', () => {
  const cfg = HikeMath.ALPTOPO_MOUNTAIN_RANGES_SOURCE_CONFIG;
  const mercX = (lon) => (lon + 180) / 360;
  const mercY = (lat) => {
    const s = Math.sin((lat * Math.PI) / 180);
    return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  };

  for (const [tier, tierCfg] of [[1, cfg.t1], [2, cfg.t2]]) {
    const fc = HikeMath.buildAlpTopoMountainRangesTierGeoJson(tier);
    const scale = 1 << tierCfg.maxzoom;
    const bufferRatio = tierCfg.buffer / 512;
    assert.equal(bufferRatio, 1.0, `Tier ${tier} must use full-tile buffer 512`);
    for (const f of fc.features) {
      const coords = f.geometry.coordinates;
      const xs = coords.map(([lo]) => mercX(lo) * scale);
      const ys = coords.map(([, la]) => mercY(la) * scale);
      const dxTiles = Math.max(...xs) - Math.min(...xs);
      const dyTiles = Math.max(...ys) - Math.min(...ys);
      assert.ok(
        dxTiles < bufferRatio * 0.95 && dyTiles < bufferRatio * 0.95,
        `Tier ${tier} "${f.properties.name}" tile span (${dxTiles.toFixed(3)}, ${dyTiles.toFixed(3)}) must stay < 0.95 tiles at maxzoom ${tierCfg.maxzoom} to prevent geojson-vt clipping duplicates`
      );
    }
  }

  // Dry-core geographic regression checks for audited lake/fjord-adjacent massifs
  const t2ByName = Object.fromEntries(
    HikeMath.buildAlpTopoMountainRangesTierGeoJson(2).features.map((f) => [f.properties.name, f.geometry.coordinates])
  );
  const t1ByName = Object.fromEntries(
    HikeMath.buildAlpTopoMountainRangesTierGeoJson(1).features.map((f) => [f.properties.name, f.geometry.coordinates])
  );

  for (const [lon] of t2ByName['Čvrsnica']) {
    assert.ok(lon >= 17.54, `Čvrsnica point lon=${lon} must stay strictly east of Blidinjsko jezero (>= 17.54)`);
  }
  for (const [lon] of t2ByName['Prenj']) {
    assert.ok(lon >= 17.79, `Prenj point lon=${lon} must stay clear of Neretva/Grabovica reservoir`);
  }
  for (const [lon] of t2ByName['Lovćen']) {
    assert.ok(lon >= 18.77, `Lovćen point lon=${lon} must stay strictly east of Bay of Kotor`);
  }
  for (const [lon] of t2ByName['Remarkables']) {
    assert.ok(lon >= 168.76, `Remarkables point lon=${lon} must stay strictly east of Lake Wakatipu`);
  }
  for (const [lon] of t1ByName['Southern Alps']) {
    assert.ok(lon >= 168.2, `Southern Alps point lon=${lon} must stay NE of Lake Te Anau`);
  }
});

test('Hydrography v2: waterways sit below opaque seam-free water polygons, handle intermittent/tunnel/bridge, render Noto Sans Italic lakes & seas, support Day/Night, and sync LAYER_GROUPS.alptopo', async () => {
  const { LAYER_GROUPS } = await import('./js/bridge/map-layers.js');
  const dayStyle = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'day' });
  const nightStyle = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'night' });

  const byDay = Object.fromEntries(dayStyle.layers.map(l => [l.id, l]));
  const byNight = Object.fromEntries(nightStyle.layers.map(l => [l.id, l]));
  const idx = (id) => dayStyle.layers.findIndex(l => l.id === id);

  // 1) Zero line layers on source-layer 'water' (mathematically prevents MVT polygon tile-seam grid lines)
  const waterLineLayers = dayStyle.layers.filter(l => l['source-layer'] === 'water' && l.type === 'line');
  assert.equal(waterLineLayers.length, 0, `Found tile-seam water line layers: ${waterLineLayers.map(l => l.id).join(', ')}`);

  // 2) Exact geometry stacking order: contours < tunnels < streams < rivers < opaque water polygons < bridges < buildings/trails/roads
  const geomChain = [
    'at-relief',
    'at-contour-minor',
    'at-contour-index',
    ...HikeMath.ALPTOPO_WATER_GEOMETRY_LAYER_IDS,
    'at-buildings',
    'at-trail-dash',
    'at-road-primary-fill'
  ];
  for (let i = 1; i < geomChain.length; i++) {
    assert.ok(idx(geomChain[i - 1]) >= 0, `Missing layer ${geomChain[i - 1]}`);
    assert.ok(idx(geomChain[i]) > idx(geomChain[i - 1]), `Expected ${geomChain[i]} above ${geomChain[i - 1]}`);
  }

  // 3) All 3 water polygon layers are 100% opaque so submerged wires & contours never bleed through
  for (const id of ['at-landuse-water-basin', 'at-water-intermittent-fill', 'at-water-fill']) {
    assert.equal(byDay[id].paint['fill-opacity'], 1, `${id} Day must have fill-opacity === 1`);
    assert.equal(byNight[id].paint['fill-opacity'], 1, `${id} Night must have fill-opacity === 1`);
    assert.notEqual(byDay[id].paint['fill-color'], byNight[id].paint['fill-color'], `${id} must differentiate Day vs Night`);
  }

  // 4) Intermittent waterways and tunnels are dashed and properly filtered
  for (const id of ['at-waterway-tunnel', 'at-waterway-stream-intermittent', 'at-waterway-river-intermittent']) {
    assert.ok(Array.isArray(byDay[id].paint['line-dasharray']), `${id} must be dashed`);
    assert.notEqual(byDay[id].paint['line-color'], byNight[id].paint['line-color'], `${id} must differentiate Day vs Night`);
  }
  assert.ok(JSON.stringify(byDay['at-waterway-tunnel'].filter).includes('"tunnel"'));
  assert.ok(JSON.stringify(byDay['at-waterway-bridge'].filter).includes('"bridge"'));
  assert.ok(JSON.stringify(byDay['at-waterway-river'].filter).includes('["!=",["get","brunnel"],"tunnel"]'));
  assert.ok(JSON.stringify(byDay['at-waterway-stream'].filter).includes('["!=",["get","intermittent"],1]'));

  // 5) Water label stacking, strictly offline Noto Sans Italic, Day/Night palette & geometry-type coverage
  const labelChain = [
    'at-contour-labels',
    'at-road-seg-dist',
    ...HikeMath.ALPTOPO_WATER_LABEL_LAYER_IDS,
    'at-mountain-ranges-t1'
  ];
  for (let i = 1; i < labelChain.length; i++) {
    assert.ok(idx(labelChain[i - 1]) >= 0, `Missing label layer ${labelChain[i - 1]}`);
    assert.ok(idx(labelChain[i]) > idx(labelChain[i - 1]), `Expected ${labelChain[i]} above ${labelChain[i - 1]}`);
  }

  for (const id of HikeMath.ALPTOPO_WATER_LABEL_LAYER_IDS) {
    const d = byDay[id];
    const n = byNight[id];
    assert.equal(d.type, 'symbol');
    assert.deepEqual(d.layout['text-font'], ['Noto Sans Italic'], `${id} must use strictly offline Noto Sans Italic`);
    assert.notEqual(d.paint['text-color'], n.paint['text-color'], `${id} text-color must differ Day vs Night`);
    assert.notEqual(d.paint['text-halo-color'], n.paint['text-halo-color'], `${id} text-halo-color must differ Day vs Night`);
    assert.ok(d.paint['text-halo-blur'] >= 1.0, `${id} must have soft water halo blur >= 1.0`);
  }

  // Lakes support both OpenFreeMap LineString centerlines (line with wide spacing) and Point lakes
  assert.equal(byDay['at-water-label'].layout['symbol-placement'], 'line');
  assert.ok(byDay['at-water-label'].layout['symbol-spacing'] >= 360);
  assert.ok(JSON.stringify(byDay['at-water-label'].filter).includes('"LineString"'));
  assert.equal(byDay['at-water-label-point'].layout['symbol-placement'], 'point');
  assert.ok(JSON.stringify(byDay['at-water-label-point'].filter).includes('"Point"'));

  // Seas/oceans use uppercase wide-spaced italic and fade cleanly to 0 by Z11.5
  const sea = byDay['at-water-sea-label'];
  assert.equal(sea['source-layer'], 'water_name');
  assert.equal(sea.layout['text-transform'], 'uppercase');
  assert.equal(sea.minzoom, 3);
  assert.equal(sea.maxzoom, 12);
  const seaOp = sea.paint['text-opacity'];
  assert.ok(Array.isArray(seaOp) && seaOp[0] === 'interpolate');
  assert.equal(seaOp[seaOp.length - 1], 0, 'Sea/ocean labels must fade out cleanly to 0 at high zoom');

  // River/stream labels exclude underground tunnels and submerged canals from primary river labels
  assert.ok(JSON.stringify(byDay['at-waterway-river-label'].filter).includes('["!=",["get","brunnel"],"tunnel"]'));
  assert.ok(JSON.stringify(byDay['at-waterway-stream-label'].filter).includes('["!=",["get","brunnel"],"tunnel"]'));
  assert.ok(byDay['at-waterway-river-label'].layout['symbol-spacing'] >= 420);

  // 6) Every at-* layer in style is synced 1:1 with LAYER_GROUPS.alptopo (no missing or stale layer IDs)
  const styleAtIds = dayStyle.layers.filter(l => l.id.startsWith('at-')).map(l => l.id);
  const groupSet = new Set(LAYER_GROUPS.alptopo);
  const styleSet = new Set(styleAtIds);
  for (const id of styleAtIds) {
    assert.ok(groupSet.has(id), `Style layer ${id} missing from LAYER_GROUPS.alptopo`);
  }
  for (const id of LAYER_GROUPS.alptopo) {
    assert.ok(styleSet.has(id), `Stale layer ${id} in LAYER_GROUPS.alptopo not present in style`);
  }
});

test('Global local-first Latin naming & international sea atlas labels (hike-v150): zero hardcoded Balkan exonyms in Alpska Topo style and detail POIs', () => {
  const exprs = HikeMath.createAlpTopoStyleExpressions();
  const expectedNameExpr = [
    'coalesce',
    ['get', 'name:latin'],
    ['get', 'name_int'],
    ['get', 'name:en'],
    ['get', 'name'],
    ''
  ];
  assert.deepEqual(exprs.nameExpr, expectedNameExpr, 'nameExpr must follow global local-first Latin priority');

  const style = HikeMath.buildAlpTopoMapLibreStyle({ activeBase: 'alptopo', themeId: 'day' });
  const styleJson = JSON.stringify(style.layers);
  assert.ok(!styleJson.includes('name:bs'), 'Alpska Topo style must not hardcode name:bs');
  assert.ok(!styleJson.includes('name:hr'), 'Alpska Topo style must not hardcode name:hr');
  assert.ok(!styleJson.includes('name:sr-Latn'), 'Alpska Topo style must not hardcode name:sr-Latn');

  const byId = Object.fromEntries(style.layers.map(l => [l.id, l]));
  assert.deepEqual(byId['at-water-label'].layout['text-field'], expectedNameExpr);
  assert.deepEqual(byId['at-water-label-point'].layout['text-field'], expectedNameExpr);
  assert.deepEqual(byId['at-place-city'].layout['text-field'], expectedNameExpr);
  assert.ok(JSON.stringify(byId['at-water-label'].filter).includes('"Bačevo"'));
  assert.ok(JSON.stringify(byId['at-water-label-point'].filter).includes('"Bačevo"'));

  const expectedSeaExpr = [
    'coalesce',
    ['get', 'name:en'],
    ['get', 'name_int'],
    ['get', 'name:latin'],
    ['get', 'name'],
    ''
  ];
  assert.deepEqual(byId['at-water-sea-label'].layout['text-field'], expectedSeaExpr, 'at-water-sea-label must use clean international sea coalesce');

  // Mid-zoom detail POI extractor forwards global Latin tags (not Balkan-only overrides)
  const encV = (n) => { const o = []; let v = n >>> 0; while (v >= 0x80) { o.push((v & 0x7f) | 0x80); v >>>= 7; } o.push(v); return o; };
  const encZZ = (n) => ((n << 1) ^ (n >> 31)) >>> 0;
  const encB = (f, b) => [...encV((f << 3) | 2), ...encV(b.length), ...b];
  const encS = (f, s) => encB(f, [...new TextEncoder().encode(s)]);
  const encP = (f, a) => encB(f, a.flatMap(encV));
  const poiFeat = [
    ...encP(2, [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]),
    ...encV((3 << 3) | 0), ...encV(1),
    ...encP(4, [(1 << 3) | 1, encZZ(1024), encZZ(1024)])
  ];
  const poiLayer = [
    ...encS(1, 'poi'),
    ...encB(2, poiFeat),
    ...encS(3, 'class'), ...encS(3, 'name'), ...encS(3, 'name:latin'), ...encS(3, 'name_int'), ...encS(3, 'name:en'), ...encS(3, 'name:bs'),
    ...encB(4, encS(1, 'alpine_hut')), ...encB(4, encS(1, '富士山頂上')), ...encB(4, encS(1, 'Fujisan Hut')),
    ...encB(4, encS(1, 'Fuji Summit Hut')), ...encB(4, encS(1, 'Mt. Fuji Hut')), ...encB(4, encS(1, 'Fudži Dom'))
  ];
  const detail = HikeMath.extractAlpTopoDetailGeoJson(new Uint8Array(encB(3, poiLayer)), 14, 14500, 6450);
  assert.equal(detail.pois.length, 1);
  assert.equal(detail.pois[0].properties['name:latin'], 'Fujisan Hut');
  assert.equal(detail.pois[0].properties.name_int, 'Fuji Summit Hut');
  assert.equal(detail.pois[0].properties['name:en'], 'Mt. Fuji Hut');
  assert.equal(detail.pois[0].properties['name:bs'], undefined);
});

test('Alpine Slate Night Mode: persisted theme resolver and night Alpska Topo style contract', () => {
  assert.equal(HikeMath.resolveThemePref('auto'), 'auto');
  assert.equal(HikeMath.resolveThemePref(' AUTO '), 'auto');
  assert.equal(HikeMath.resolveThemePref('night'), 'night');
  assert.equal(HikeMath.resolveThemePref('day'), 'day');
  assert.equal(HikeMath.resolveThemePref(null), 'day');
  assert.equal(HikeMath.resolveThemePref('invalid'), 'day');
  assert.equal(HikeMath.resolveInitialThemeId('auto', true), 'night');
  assert.equal(HikeMath.resolveInitialThemeId('auto', false), 'day');
  assert.equal(HikeMath.resolveInitialThemeId('night'), 'night');
  assert.equal(HikeMath.resolveInitialThemeId(' NIGHT '), 'night');
  assert.equal(HikeMath.resolveInitialThemeId('day'), 'day');
  assert.equal(HikeMath.resolveInitialThemeId(''), 'day');
  assert.equal(HikeMath.resolveInitialThemeId(null), 'day');
  assert.equal(HikeMath.resolveInitialThemeId(undefined), 'day');
  assert.equal(HikeMath.resolveInitialThemeId('invalid'), 'day');

  const nightStyle = HikeMath.buildAlpTopoMapLibreStyle({
    activeBase: 'alptopo',
    themeId: 'night',
    hikingTrailsHighlight: true
  });
  assert.ok(
    nightStyle.sources['alptopo-relief'].tiles[0].includes('theme=night'),
    'Night Alpska Topo relief source must request ?theme=night worker tiles'
  );
  const byId = Object.fromEntries(nightStyle.layers.map(l => [l.id, l]));
  assert.equal(byId['at-water-fill'].paint['fill-color'], '#183b59');
  assert.equal(byId['at-water-label'].paint['text-color'], '#8ec7f2');
  assert.equal(byId['at-mountain-ranges-t2'].paint['text-color'], '#cbbda6');

  const dayStyle = HikeMath.buildAlpTopoMapLibreStyle({
    activeBase: 'alptopo',
    themeId: 'day',
    hikingTrailsHighlight: true
  });
  assert.ok(
    !dayStyle.sources['alptopo-relief'].tiles[0].includes('theme=night'),
    'Day Alpska Topo relief source must not include theme=night'
  );
  const dayById = Object.fromEntries(dayStyle.layers.map(l => [l.id, l]));
  assert.equal(dayById['at-water-fill'].paint['fill-color'], '#9ccce8');

  const fonts = new Set();
  for (const l of nightStyle.layers) {
    const tf = l.layout && l.layout['text-font'];
    if (Array.isArray(tf)) {
      for (const f of tf) {
        if (typeof f === 'string') fonts.add(f);
      }
    }
  }
  assert.deepEqual(
    [...fonts].sort(),
    ['Noto Sans Bold', 'Noto Sans Italic', 'Noto Sans Regular'],
    'Night style must use strictly the 3 offline Noto Sans fonts'
  );
});

test('Swiss Hairline crosshair motion controller (hike-v152): debounced moving-to-idle transitions without redundant writes', () => {
  assert.equal(HikeMath.CROSSHAIR_IDLE_DELAY_MS, 500);

  const changes = [];
  let nextId = 1;
  const timers = new Map();
  let clearedCount = 0;

  const ctrl = HikeMath.createCrosshairMotionController({
    onMovingChange: (moving) => changes.push(moving),
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer: (id) => {
      if (timers.delete(id)) clearedCount++;
    }
  });

  // Idle initially; moveEnd when already idle does nothing
  assert.equal(ctrl.isMoving(), false);
  ctrl.onMoveEnd();
  assert.deepEqual(changes, []);
  assert.equal(timers.size, 0);

  // Move start fires exactly one true transition (repeated starts are no-ops)
  ctrl.onMoveStart();
  ctrl.onMoveStart();
  assert.equal(ctrl.isMoving(), true);
  assert.deepEqual(changes, [true]);

  // Move end schedules a 500ms idle debounce timer
  ctrl.onMoveEnd();
  assert.equal(timers.size, 1);
  const [firstId, firstTimer] = [...timers.entries()][0];
  assert.equal(firstTimer.ms, 500);
  assert.equal(ctrl.isMoving(), true);

  // Continuing to pan before 500ms cancels the pending idle timer without flickering
  ctrl.onMoveStart();
  assert.equal(clearedCount, 1);
  assert.equal(timers.size, 0);
  assert.deepEqual(changes, [true]);

  // Final moveEnd fires idle transition when timer elapses
  ctrl.onMoveEnd();
  assert.equal(timers.size, 1);
  const [secondId, secondTimer] = [...timers.entries()][0];
  assert.notEqual(secondId, firstId);
  timers.delete(secondId);
  secondTimer.fn();
  assert.equal(ctrl.isMoving(), false);
  assert.deepEqual(changes, [true, false]);

  // Non-interactive compassTick bearing updates must not wake crosshair from idle
  ctrl.onMoveStart({ compassTick: true });
  ctrl.onMoveEnd({ compassTick: true });
  assert.equal(ctrl.isMoving(), false);
  assert.deepEqual(changes, [true, false]);

  // ensureIdleScheduled recovers a missed moveend without resetting an already pending timer
  ctrl.onMoveStart();
  assert.equal(timers.size, 0);
  ctrl.ensureIdleScheduled();
  assert.equal(timers.size, 1);
  const [idleGuardId] = [...timers.keys()];
  ctrl.ensureIdleScheduled(); // must be a no-op while timer is already pending
  assert.equal(timers.size, 1);
  assert.equal([...timers.keys()][0], idleGuardId);
  const idleGuardTimer = timers.get(idleGuardId);
  timers.delete(idleGuardId);
  idleGuardTimer.fn();
  assert.equal(ctrl.isMoving(), false);

  // Dispose clears active timer and resets moving cleanly
  ctrl.onMoveStart();
  ctrl.onMoveEnd();
  assert.equal(timers.size, 1);
  ctrl.dispose();
  assert.equal(timers.size, 0);
  assert.equal(ctrl.isMoving(), false);
  assert.deepEqual(changes, [true, false, true, false, true, false]);
});

test('v153 dem-terrain: Terrarium decode, bilinear, Horn 3x3 slope/aspect, 4 zones, TPI, ISA, lapse, 72-az horizon', () => {
  // Terrarium pixel decode: (133*256 + 150 + 128/256) - 32768 = 1430.5 m
  assert.equal(HikeMath.decodeTerrariumPixel(133, 150, 128), 1430.5);
  assert.equal(Number.isNaN(HikeMath.decodeTerrariumPixel(NaN, 0, 0)), true);

  // Bilinear interpolation on 2x2 grid
  const grid = new Float32Array([100, 200, 300, 400]);
  assert.equal(HikeMath.sampleBilinear(grid, 2, 2, 0.5, 0.5), 250);
  assert.equal(HikeMath.sampleBilinear(grid, 2, 2, 0, 0), 100);
  assert.equal(HikeMath.sampleBilinear(grid, 2, 2, 1, 1), 400);

  // 4 slope zones exact boundaries
  assert.equal(HikeMath.classifySlopeZone(24.9).id, 'gentle');
  assert.equal(HikeMath.classifySlopeZone(25).id, 'steep');
  assert.equal(HikeMath.classifySlopeZone(29.9).id, 'steep');
  assert.equal(HikeMath.classifySlopeZone(30).id, 'avalanche');
  assert.equal(HikeMath.classifySlopeZone(44.9).id, 'avalanche');
  assert.equal(HikeMath.classifySlopeZone(45).id, 'extreme');

  // Horn 3x3: North row = 130m, Mid = 100m, South = 70m at cell=30m -> 45° facing South (180°)
  const southFace = HikeMath.computeSlopeAspectHorn([130, 130, 130, 100, 100, 100, 70, 70, 70], 30);
  assert.ok(Math.abs(southFace.slopeDeg - 45) < 0.01);
  assert.ok(Math.abs(southFace.slopePct - 100) < 0.01);
  assert.ok(Math.abs(southFace.aspectDeg - 180) < 0.01);
  assert.equal(southFace.aspectCompass, 'S');
  assert.equal(southFace.zone.id, 'extreme');

  // East higher -> downhill faces West (270°), 30m cell, 20m rise over 2 cells -> ~18.4° gentle
  const westFace = HikeMath.computeSlopeAspectHorn([90, 100, 110, 90, 100, 110, 90, 100, 110], 30);
  assert.ok(Math.abs(westFace.aspectDeg - 270) < 0.01);
  assert.equal(westFace.aspectCompass, 'W');
  assert.equal(westFace.zone.id, 'gentle');

  // TPI classes
  assert.equal(HikeMath.computeTpiAndClass(1500, [1450, 1460, 1470]).id, 'ridge');
  assert.equal(HikeMath.computeTpiAndClass(1200, [1250, 1260, 1270]).id, 'valley');
  assert.equal(HikeMath.computeTpiAndClass(1300, [1295, 1305, 1302]).id, 'slope');

  // ISA barometric pressure & lapse rate
  assert.ok(Math.abs(HikeMath.stdPressureHpa(0) - 1013.25) < 0.1);
  assert.ok(Math.abs(HikeMath.stdPressureHpa(2000) - 795.0) < 1.0);
  assert.ok(Math.abs(HikeMath.tempDeltaC(1000) - (-6.5)) < 1e-6);
  assert.ok(Math.abs(HikeMath.tempDeltaC(-500) - 3.25) < 1e-6);

  // 72-azimuth horizon profile with Earth curvature
  const flatProfile = HikeMath.computeDemHorizonProfile(1000, () => 1000, { maxDistM: 10000 });
  assert.equal(flatProfile.count, 72);
  assert.equal(flatProfile.validCount, 72);
  assert.ok(flatProfile.maxAltDeg < 0, 'Flat ground at same elevation drops below 0° due to eye height + Earth curvature');

  // High ridge to the East (90°)
  const ridgeProfile = HikeMath.computeDemHorizonProfile(1000, (az, d) => (az >= 75 && az <= 105 && d === 1000 ? 1500 : 1000), {
    distancesM: [500, 1000, 5000]
  });
  const eastAlt = HikeMath.interpolateHorizonAlt(ridgeProfile, 90);
  assert.ok(eastAlt > 25 && eastAlt < 27, `Expected ~26.5° ridge to East, got ${eastAlt}`);
});

test('v153 solar-horizon: astronomical fallback vs topographic shadow loss', () => {
  const summerDate = new Date(Date.UTC(2026, 5, 21, 10, 0, 0)); // June 21, 12:00 CEST (UTC+120)
  const astroOnly = HikeMath.computeSolarHorizon(43.856, 18.413, summerDate, null, { tzOffsetMin: 120 });
  assert.equal(astroOnly.hasTopo, false);
  assert.equal(astroOnly.astroStatus, 'normal');
  assert.ok(astroOnly.astroDaylightMin > 880 && astroOnly.astroDaylightMin < 960);
  assert.equal(astroOnly.shadowLossMin, 0);
  assert.equal(astroOnly.isSunUpAstro, true);
  assert.ok(astroOnly.arcPoints.length >= 20);

  // Steep canyon wall (22° all around) must delay sunrise, hasten sunset, and produce measurable shadowLossMin
  const angles = new Float32Array(72).fill(22);
  const canyon = HikeMath.computeSolarHorizon(43.856, 18.413, summerDate, { stepDeg: 5, count: 72, validCount: 72, anglesDeg: angles }, { tzOffsetMin: 120 });
  assert.equal(canyon.hasTopo, true);
  assert.ok(canyon.topoSunriseMs > canyon.astroSunriseMs, 'Topo sunrise must be later than astro sunrise');
  assert.ok(canyon.topoSunsetMs < canyon.astroSunsetMs, 'Topo sunset must be earlier than astro sunset');
  assert.ok(canyon.shadowLossMin > 120, `Expected >120 min shadow loss in 22° canyon, got ${canyon.shadowLossMin}`);
  assert.ok(canyon.directSunMin < canyon.astroDaylightMin);
});

test('v153 relief-worker decodeDem: cache-only Float32Array transfer + cache miss without network', async () => {
  const { createReliefWorkerHandler } = await import('./js/bridge/relief-worker.js');
  const posted = [];
  let fetchCalls = 0;
  let closedCount = 0;

  // 2x2 synthetic Terrarium tile: (132, 16, 0) -> 1040 m
  const rgba = new Uint8ClampedArray([
    132, 16, 0, 255,
    132, 16, 0, 255,
    132, 16, 0, 255,
    132, 16, 0, 255
  ]);
  const fakeBlob = new Blob([new Uint8Array(128).fill(1)], { type: 'image/png' });
  const fakeCache = {
    async match(key) {
      if (String(key) === '/__alptopo_cache__/alptopo-dem/12/2257/1480') {
        return { status: 200, async blob() { return fakeBlob; } };
      }
      return null;
    }
  };

  const handler = createReliefWorkerHandler({
    postMessage: (msg, transfer) => posted.push({ msg, transfer }),
    openCache: async () => fakeCache,
    fetchImpl: async () => { fetchCalls++; throw new Error('Network should not be called'); },
    decodeTerrarium: async () => ({ width: 2, height: 2, grid: new Float32Array([1040, 1040, 1040, 1040]) })
  });

  // 1) Cache hit -> decodes to Float32Array(4) = 1040 m, transfers buffer, 0 canvas/bitmap, 0 network
  await handler.handleMessage({ type: 'decodeDem', id: 1, z: 12, x: 2257, y: 1480, cacheOnly: true });
  assert.equal(posted.length, 1);
  assert.equal(posted[0].msg.w, 2);
  assert.equal(posted[0].msg.h, 2);
  assert.ok(posted[0].msg.buffer instanceof ArrayBuffer);
  assert.equal(posted[0].transfer.length, 1);
  const grid = new Float32Array(posted[0].msg.buffer);
  assert.equal(grid[0], 1040);
  assert.equal(closedCount, 0);
  assert.equal(fetchCalls, 0);

  // 2) Cache miss with cacheOnly: true -> returns { id: 2, miss: true } with 0 network
  await handler.handleMessage({ type: 'decodeDem', id: 2, z: 12, x: 999, y: 999, cacheOnly: true });
  assert.equal(posted.length, 2);
  assert.equal(posted[1].msg.miss, true);
  assert.equal(fetchCalls, 0);
});

test('v154 bearing-calc: true/back azimuth, WMM-2025 East-is-least/West-is-best sign convention, 0°/360° wrap, and slope/grade metrics', () => {
  // 1) WMM-2025 offline declination sanity: BiH (+4.5°..+6° E), New York (-14°..-11° W)
  const d2026 = new Date(Date.UTC(2026, 5, 15));
  const decBih = HikeMath.wmmDecl(43.856, 18.413, d2026);
  const decNyc = HikeMath.wmmDecl(40.713, -74.006, d2026);
  assert.ok(decBih > 4.0 && decBih < 6.5, `Expected BiH East declination +4..+6.5°, got ${decBih}`);
  assert.ok(decNyc < -10 && decNyc > -15, `Expected NYC West declination -15..-10°, got ${decNyc}`);

  // 2) East declination ("East is least"): true 084°, decl +4.8° E -> mag 079.2° ('079°'), back 264°, magBack 259°
  const a = { lat: 43.856, lng: 18.413 };
  const b = HikeMath.destinationPoint(a.lat, a.lng, 1420, 84);
  const mEast = HikeMath.computeBearingMetrics(a, b, { declDeg: 4.8, elevA: 1150, elevB: 1390 });
  assert.equal(mEast.trueAzText, '084°');
  assert.equal(mEast.cardinal, 'E');
  assert.equal(mEast.backAzText, '264°');
  assert.equal(mEast.backCardinal, 'W');
  assert.equal(mEast.declText, '+4.8° E');
  assert.equal(mEast.magAzText, '079°');
  assert.equal(mEast.magBackAzText, '259°');
  assert.equal(mEast.distText, '1.42 km');
  assert.equal(mEast.deltaElevM, 240);
  assert.ok(Math.abs(mEast.slopeDistM - Math.hypot(mEast.distM, 240)) < 0.1);
  assert.ok(mEast.gradePct > 16.5 && mEast.gradePct < 17.5);
  assert.ok(mEast.gradeDeg > 9.4 && mEast.gradeDeg < 9.8);
  assert.equal(HikeMath.formatBearingGlance(mEast), '084° E · 1.42 km · ↔ 264°');

  // 3) West declination ("West is best") + 0°/360° wrap: true 358°, decl -12° W -> mag 010°, back 178°, magBack 190°
  const bNorth = HikeMath.destinationPoint(a.lat, a.lng, 800, 358);
  const mWest = HikeMath.computeBearingMetrics(a, bNorth, { declDeg: -12 });
  assert.equal(mWest.trueAzText, '358°');
  assert.equal(mWest.backAzText, '178°');
  assert.equal(mWest.declText, '−12.0° W');
  assert.equal(mWest.magAzText, '010°');
  assert.equal(mWest.magBackAzText, '190°');
  assert.equal(mWest.distText, '800 m');
  assert.equal(mWest.deltaElevM, null);
  assert.equal(mWest.slopeDistM, null);
  assert.equal(mWest.gradePct, null);
  assert.equal(mWest.gradeDeg, null);

  // 4) Wrap across 0° with East declination: true 002°, decl +5° E -> mag 357°
  const bWrap = HikeMath.destinationPoint(a.lat, a.lng, 500, 2);
  const mWrap = HikeMath.computeBearingMetrics(a, bWrap, { declDeg: 5 });
  assert.equal(mWrap.trueAzText, '002°');
  assert.equal(mWrap.magAzText, '357°');
  assert.equal(mWrap.magBackAzText, '177°');

  // 5) Edge case A ≈ B (dist < 0.5 m): 0 NaN, 0 Infinity
  const mSame = HikeMath.computeBearingMetrics(a, { lat: a.lat, lng: a.lng }, { declDeg: 4.8, elevA: 1000, elevB: 1000 });
  assert.equal(Number.isFinite(mSame.trueAzDeg), true);
  assert.equal(Number.isFinite(mSame.distM), true);
  assert.equal(mSame.gradePct, null);
  assert.equal(mSame.gradeDeg, null);
  assert.equal(mSame.slopeDistM, 0);

  // 6) Copy text includes core telemetry
  const copyTxt = HikeMath.formatBearingCopyText(mEast, a, b, { visible: true });
  assert.ok(copyTxt.includes('084° E') && copyTxt.includes('Mag 079°') && copyTxt.includes('↔ 264°') && copyTxt.includes('LOS: Vidljivo'));
});

test('v154 bearing-calc: buildLosSamplePoints and analyzeLineOfSight (clear, ridge-obstructed, Earth curvature, missing sample)', () => {
  const a = { lat: 43.856, lng: 18.413 };
  const b = HikeMath.destinationPoint(a.lat, a.lng, 2000, 90);

  // Sample clamping to [16, 32]
  assert.equal(HikeMath.buildLosSamplePoints(a, b, 5).length, 16);
  assert.equal(HikeMath.buildLosSamplePoints(a, b, 24).length, 24);
  assert.equal(HikeMath.buildLosSamplePoints(a, b, 99).length, 32);

  // 1) Clear valley between two 1200 m ridges -> visible: true
  const pts = HikeMath.buildLosSamplePoints(a, b, 24);
  const valleySamples = pts.map(p => ({ ...p, elevM: 1000 }));
  const losClear = HikeMath.analyzeLineOfSight(valleySamples, 1200, 1200, { totalDistM: 2000 });
  assert.equal(losClear.visible, true);
  assert.equal(losClear.maxObstructionM, 0);
  assert.equal(losClear.obstructionDistM, null);
  assert.ok(losClear.clearanceMinM > 195);

  // 2) Blocking ridge (+60 m above sightline) at ~640 m from A -> visible: false with accurate obstructionDistM
  const ridgeSamples = pts.map(p => ({
    ...p,
    elevM: Math.abs(p.distM - 640) < 60 ? 1265 : 1000
  }));
  const losBlocked = HikeMath.analyzeLineOfSight(ridgeSamples, 1200, 1200, { totalDistM: 2000 });
  assert.equal(losBlocked.visible, false);
  assert.ok(losBlocked.maxObstructionM > 60 && losBlocked.maxObstructionM < 66);
  assert.ok(Math.abs(losBlocked.obstructionDistM - 640) < 60);

  // 3) Earth curvature + refraction over 20 km flat sea (0 m): midpoint bulge ~6.83 m blocks 1.7 m eye -> visible: false
  const farPts = HikeMath.buildLosSamplePoints(a, HikeMath.destinationPoint(a.lat, a.lng, 20000, 90), 20);
  const seaSamples = farPts.map(p => ({ ...p, elevM: 0 }));
  const losCurv = HikeMath.analyzeLineOfSight(seaSamples, 0, 0, { totalDistM: 20000, eyeHeightM: 1.7, targetHeightM: 0 });
  assert.equal(losCurv.visible, false);
  assert.ok(losCurv.maxObstructionM > 5 && losCurv.maxObstructionM < 7, `Expected ~6m curvature obstruction at 20km, got ${losCurv.maxObstructionM}`);

  // 4) Missing / non-finite sample -> honest null (never guesses!)
  const partialSamples = valleySamples.map((s, idx) => idx === 10 ? { ...s, elevM: NaN } : s);
  assert.equal(HikeMath.analyzeLineOfSight(partialSamples, 1200, 1200, { totalDistM: 2000 }), null);
  assert.equal(HikeMath.analyzeLineOfSight(valleySamples, null, 1200, { totalDistM: 2000 }), null);
});

test('v154 wmmDecl: dynamic WMM-2025 global declination across 4 regions (2026) and secular variation (2025 -> 2028)', () => {
  const d2026 = new Date('2026-06-15T12:00:00Z');
  const d2025 = new Date('2025-06-15T12:00:00Z');
  const d2028 = new Date('2028-06-15T12:00:00Z');

  const declZenica = HikeMath.wmmDecl(44.20, 17.91, d2026);
  const declNy = HikeMath.wmmDecl(40.71, -74.01, d2026);
  const declTokio = HikeMath.wmmDecl(35.68, 139.65, d2026);
  const declSydney = HikeMath.wmmDecl(-33.87, 151.21, d2026);
  const declZenica2025 = HikeMath.wmmDecl(44.20, 17.91, d2025);
  const declZenica2028 = HikeMath.wmmDecl(44.20, 17.91, d2028);

  assert.ok(declZenica >= 5.0 && declZenica <= 5.5, `Zenica 2026 expected [+5.0, +5.5], got ${declZenica}`);
  assert.ok(declNy >= -13.5 && declNy <= -12.0, `New York 2026 expected [-13.5, -12.0], got ${declNy}`);
  assert.ok(declTokio >= -8.8 && declTokio <= -7.2, `Tokio 2026 expected [-8.8, -7.2], got ${declTokio}`);
  assert.ok(declSydney >= 12.0 && declSydney <= 13.5, `Sydney 2026 expected [+12.0, +13.5], got ${declSydney}`);
  assert.ok(declZenica2028 > declZenica2025, `Secular drift expected decl2028 (${declZenica2028}) > decl2025 (${declZenica2025})`);
});

test('v155 measure-calc: computePolylineMetrics, computeGeodesicAreaM2, hasSelfIntersection & formatters', () => {
  // 1) Polyline metrics & edge cases (0, 1, identical points)
  const p0 = { lat: 44.2000, lng: 17.9000 };
  const p1 = HikeMath.destinationPoint(p0.lat, p0.lng, 1000, 90);  // 1 km East
  const p2 = HikeMath.destinationPoint(p1.lat, p1.lng, 1000, 0);   // 1 km North
  const p3 = HikeMath.destinationPoint(p2.lat, p2.lng, 1000, 270); // 1 km West

  assert.equal(HikeMath.computePolylineMetrics([]).dist2DM, 0);
  assert.equal(HikeMath.computePolylineMetrics([p0]).dist2DM, 0);
  assert.equal(HikeMath.computePolylineMetrics([p0, { lat: p0.lat, lng: p0.lng }]).dist2DM, 0);

  const mPoly = HikeMath.computePolylineMetrics([p0, p1, p2]);
  assert.equal(mPoly.count, 3);
  assert.equal(mPoly.segDistsM.length, 2);
  assert.ok(Math.abs(mPoly.dist2DM - 2000) < 5, `expected ~2000m, got ${mPoly.dist2DM}`);
  assert.ok(Math.abs(mPoly.directDistM - Math.SQRT2 * 1000) < 10);

  // 2) Geodesic area: ~1 km x 1 km square at 44.2 deg N -> ~1,000,000 m^2, CW === CCW, <3 pts === 0
  assert.equal(HikeMath.computeGeodesicAreaM2([]), 0);
  assert.equal(HikeMath.computeGeodesicAreaM2([p0, p1]), 0);
  const sqCCW = [p0, p1, p2, p3];
  const sqCW = [p0, p3, p2, p1];
  const areaCCW = HikeMath.computeGeodesicAreaM2(sqCCW);
  const areaCW = HikeMath.computeGeodesicAreaM2(sqCW);
  assert.ok(Math.abs(areaCCW - 1000000) < 8000, `expected ~1 km^2, got ${areaCCW}`);
  assert.ok(Math.abs(areaCCW - areaCW) < 1e-6, 'CW and CCW polygon area must be identical');

  // 3) Self-intersection check: simple square false, figure-8/bowtie true, triangle false
  assert.equal(HikeMath.hasSelfIntersection([p0, p1, p2]), false);
  assert.equal(HikeMath.hasSelfIntersection(sqCCW), false);
  assert.equal(HikeMath.hasSelfIntersection([p0, p2, p1, p3]), true);

  const polyM = HikeMath.computePolygonMetrics(sqCCW);
  assert.ok(Math.abs(polyM.perimeterM - 4000) < 15);
  assert.equal(polyM.selfIntersects, false);

  // 4) Area, distance & duration formatting
  assert.equal(HikeMath.formatAreaM2(850), '850 m²');
  assert.equal(HikeMath.formatAreaM2(142000), '14.2 ha');
  assert.equal(HikeMath.formatAreaM2(2350000), '2.35 km²');
  assert.equal(HikeMath.formatMeasureDist(420), '420 m');
  assert.equal(HikeMath.formatMeasureDist(2840), '2.84 km');
  assert.equal(HikeMath.formatMeasureDist(14250), '14.3 km');
  assert.equal(HikeMath.formatDurationMin(54), '54 min');
  assert.equal(HikeMath.formatDurationMin(85), '1h 25m');
});

test('v155 measure-calc: samplePolylinePoints, analyzeElevationProfile (3D & 3m deadband), Tobler & SVG profile', () => {
  const a = { lat: 44.200, lng: 17.900 };
  const b = HikeMath.destinationPoint(a.lat, a.lng, 1000, 90);
  const c = HikeMath.destinationPoint(b.lat, b.lng, 1000, 0);

  // 1) Sampling includes vertices & supports closed polygon perimeter
  const openSamples = HikeMath.samplePolylinePoints([a, b, c], { closed: false });
  assert.ok(openSamples.length >= 24 && openSamples.length <= 68);
  assert.ok(openSamples.some(s => s.isVertex && Math.abs(s.distM - 0) < 0.1));
  assert.ok(openSamples.some(s => s.isVertex && Math.abs(s.distM - openSamples[openSamples.length - 1].distM) < 0.1));

  const closedSamples = HikeMath.samplePolylinePoints([a, b, c], { closed: true });
  const openTotal = openSamples[openSamples.length - 1].distM;
  const closedTotal = closedSamples[closedSamples.length - 1].distM;
  assert.ok(closedTotal > openTotal + 1300, 'closed sampling must cover closing segment');

  // 2) Hysteresis deadband (3 m) suppresses ±2 m noise while preserving real climbs/descents + 3D relief
  const noisyFlat = Array.from({ length: 20 }, (_, i) => ({
    lat: a.lat, lng: a.lng + i * 0.0005, distM: i * 50, elevM: 500 + (i % 2 === 0 ? 0 : 2)
  }));
  const flatProf = HikeMath.analyzeElevationProfile(noisyFlat);
  assert.equal(flatProf.hasDem, true);
  assert.equal(flatProf.gainM, 0);
  assert.equal(flatProf.lossM, 0);

  // 1000 m horizontal + 300 m climb -> 3D distance = hypot(1000, 300) ≈ 1044.03 m, grade 30%
  const climbSamples = Array.from({ length: 11 }, (_, i) => ({
    lat: a.lat, lng: a.lng + i * 0.001, distM: i * 100, elevM: 500 + i * 30
  }));
  const climbProf = HikeMath.analyzeElevationProfile(climbSamples);
  assert.equal(climbProf.hasDem, true);
  assert.ok(Math.abs(climbProf.dist3DM - Math.hypot(1000, 300)) < 0.5);
  assert.equal(climbProf.gainM, 300);
  assert.equal(climbProf.lossM, 0);
  assert.ok(Math.abs(climbProf.maxGradePct - 30) < 0.2);

  // 3) Tobler hiking function: uphill > flat > gentle downhill (-5%)
  const flat1km = [{ distM: 0, elevM: 500 }, { distM: 1000, elevM: 500 }];
  const down1km = [{ distM: 0, elevM: 550 }, { distM: 1000, elevM: 500 }]; // -5% optimal speed = 6 km/h = 10 min
  const up1km = [{ distM: 0, elevM: 500 }, { distM: 1000, elevM: 700 }];   // +20% climb
  const tFlat = HikeMath.estimateToblerMinutes(flat1km);
  const tDown = HikeMath.estimateToblerMinutes(down1km);
  const tUp = HikeMath.estimateToblerMinutes(up1km);
  assert.ok(Math.abs(tDown - 10) < 0.05, `Tobler -5% 1km expected 10 min, got ${tDown}`);
  assert.ok(tUp > tFlat && tFlat > tDown);

  // 4) Scrubbing interpolation & SVG chart geometry (zero NaN even on flat terrain or missing DEM)
  const midHit = HikeMath.interpolateProfileAtRatio(climbSamples, 0.5);
  assert.ok(Math.abs(midHit.distM - 500) < 0.1);
  assert.ok(Math.abs(midHit.remainM - 500) < 0.1);
  assert.ok(Math.abs(midHit.elevM - 650) < 0.1);
  assert.ok(Math.abs(midHit.gradePct - 30) < 0.2);

  const geom = HikeMath.buildProfileChartGeometry(climbSamples, 320, 92);
  assert.equal(geom.hasData, true);
  assert.ok(geom.linePath.startsWith('M') && !geom.linePath.includes('NaN'));
  assert.ok(geom.areaPath.endsWith('Z') && !geom.areaPath.includes('NaN'));

  const flatGeom = HikeMath.buildProfileChartGeometry(flat1km, 320, 92);
  assert.equal(flatGeom.hasData, true);
  assert.ok(!flatGeom.linePath.includes('NaN'));

  const noDem = HikeMath.analyzeElevationProfile([{ distM: 0, elevM: null }, { distM: 500, elevM: null }]);
  assert.equal(noDem.hasDem, false);
  assert.equal(noDem.dist3DM, null);
});

test('v156 radius-calc: geodesic circle ring @ 44° N & 65° N, bounds, spherical cap metrics & step clamping', () => {
  // 1) Geodesic circle ring accuracy (< 1 m error) at both mid-latitude (44° N) and high-latitude (65° N)
  for (const center of [{ lat: 44.203, lng: 17.908 }, { lat: 65.0, lng: 25.47 }]) {
    const ring = HikeMath.buildGeodesicCircleRing(center, 2000, 72);
    assert.equal(ring.length, 73);
    assert.equal(ring[0][0], ring[72][0]);
    assert.equal(ring[0][1], ring[72][1]);
    for (let i = 0; i < ring.length; i++) {
      const d = HikeMath.haversineApproxM(center.lat, center.lng, ring[i][1], ring[i][0]);
      assert.ok(Math.abs(d - 2000) < 1, `Expected 2000m ± 1m at lat ${center.lat}, got ${d}`);
    }
    const b = HikeMath.computeGeodesicBounds(center, 2000);
    assert.ok(Array.isArray(b) && b.length === 2);
    assert.ok(b[0][0] < center.lng && b[1][0] > center.lng);
    assert.ok(b[0][1] < center.lat && b[1][1] > center.lat);
    // At 65° N, longitude span in degrees must be noticeably wider than latitude span (1/cos(65°) ≈ 2.366)
    if (center.lat === 65.0) {
      const latSpan = b[1][1] - b[0][1];
      const lngSpan = b[1][0] - b[0][0];
      assert.ok(lngSpan / latSpan > 2.2, `Expected Mercator-free geodesic aspect at 65° N, got ${lngSpan / latSpan}`);
    }
  }

  // Invalid center returns empty ring & null bounds
  assert.deepEqual(HikeMath.buildGeodesicCircleRing(null, 1000), []);
  assert.equal(HikeMath.computeGeodesicBounds({ lat: NaN, lng: 17 }, 1000), null);

  // 2) Spherical cap metrics & clamping [50 m .. 50 km]
  const m1k = HikeMath.computeRadiusMetrics(1000);
  assert.equal(m1k.radiusM, 1000);
  assert.ok(Math.abs(m1k.areaM2 - Math.PI * 1e6) < 200, `Expected ~pi km^2, got ${m1k.areaM2}`);
  assert.ok(Math.abs(m1k.circumferenceM - 2 * Math.PI * 1000) < 1, `Expected ~6283.2m, got ${m1k.circumferenceM}`);
  assert.equal(m1k.diameterM, 2000);
  assert.equal(m1k.radiusText, '1.00 km');
  assert.equal(m1k.areaText, '3.14 km²');
  assert.equal(m1k.circumferenceText, '6.28 km');
  assert.equal(m1k.diameterText, '2.00 km');
  assert.equal('flatWalkMin' in m1k, false);
  assert.equal('walkText' in m1k, false);

  assert.equal(HikeMath.clampRadiusM(10), 50);
  assert.equal(HikeMath.clampRadiusM(999999), 50000);
  assert.equal(HikeMath.clampRadiusM(NaN), 1000);
  assert.equal(HikeMath.computeRadiusMetrics(5).radiusM, 50);
  assert.equal(HikeMath.computeRadiusMetrics(100000).radiusM, 50000);

  // 3) Step progression & bounds
  assert.equal(HikeMath.stepRadiusM(1000, 1), 2000);
  assert.equal(HikeMath.stepRadiusM(1000, -1), 500);
  assert.equal(HikeMath.stepRadiusM(1500, 1), 2000);
  assert.equal(HikeMath.stepRadiusM(1500, -1), 1000);
  assert.equal(HikeMath.stepRadiusM(50, -1), 50);
  assert.equal(HikeMath.stepRadiusM(50000, 1), 50000);
});

test('v156 radius-calc: 64-point Vogel disk + rim DEM sampling, analyzeRadiusTerrain & honest formatRadiusCopyText', () => {
  const center = { lat: 44.200, lng: 17.900 };
  const pts = HikeMath.buildRadiusSamplePoints(center, 1000);
  assert.equal(pts.length, 64);
  assert.equal(pts[0].distM, 0);
  assert.equal(pts[0].lat, center.lat);
  assert.equal(pts[0].lng, center.lng);

  let interiorCount = 0, rimCount = 0, prevDist = 0;
  for (let i = 0; i < pts.length; i++) {
    assert.ok(Number.isFinite(pts[i].lat) && Number.isFinite(pts[i].lng) && Number.isFinite(pts[i].distM) && Number.isFinite(pts[i].azDeg));
    assert.ok(pts[i].azDeg >= 0 && pts[i].azDeg < 360);
    if (i >= 1 && i <= 47) {
      interiorCount++;
      assert.ok(pts[i].distM > prevDist && pts[i].distM < 1000, `Expected strictly increasing interior distM at ${i}`);
      prevDist = pts[i].distM;
      const d = HikeMath.haversineApproxM(center.lat, center.lng, pts[i].lat, pts[i].lng);
      assert.ok(Math.abs(d - pts[i].distM) < 1, `Expected geodesic distance match at interior index ${i}`);
    } else if (i >= 48) {
      rimCount++;
      assert.equal(pts[i].distM, 1000);
      assert.equal(pts[i].azDeg, (i - 48) * 22.5);
      const d = HikeMath.haversineApproxM(center.lat, center.lng, pts[i].lat, pts[i].lng);
      assert.ok(Math.abs(d - 1000) < 1, `Expected 1000m rim distance at index ${i}`);
    }
  }
  assert.equal(interiorCount, 47);
  assert.equal(rimCount, 16);

  // Synthetic terrain with peak at rim index 50 (az 45° = NE, dist 1000 m -> 1482 m) and valley at index 10 (338 m)
  const samples = pts.map((p, idx) => ({
    ...p,
    elevM: idx === 0 ? 520 : (idx === 50 ? 1482 : (idx === 10 ? 338 : 600))
  }));
  const terrain = HikeMath.analyzeRadiusTerrain(samples);
  assert.ok(terrain);
  assert.equal(terrain.validCount, 64);
  assert.equal(terrain.centerElevM, 520);
  assert.equal(terrain.minElevM, 338);
  assert.equal(terrain.maxElevM, 1482);
  assert.equal(terrain.reliefSpanM, 1144);
  assert.equal(terrain.deltaToMaxM, 962);
  assert.equal(terrain.highestPoint.elevM, 1482);
  assert.equal(terrain.highestPoint.cardinal, 'NE');
  assert.equal(terrain.highestPoint.azDeg, 45);
  assert.equal(terrain.highestPoint.distM, 1000);

  // No valid DEM samples -> clean null (zero NaN)
  assert.equal(HikeMath.analyzeRadiusTerrain(pts.map(p => ({ ...p, elevM: null }))), null);
  assert.equal(HikeMath.analyzeRadiusTerrain([]), null);

  // Full DEM copy text includes diameter, circumference, area, markers, 64/64 samples and zero flat walk time
  const m1k = HikeMath.computeRadiusMetrics(1000);
  const copyTxt = HikeMath.formatRadiusCopyText(center, m1k, terrain, 3);
  assert.match(copyTxt, /ViaPeak Radijus: R 1\.00 km · Ø 2\.00 km · Obim 6\.28 km · 3\.14 km²/);
  assert.match(copyTxt, /Markeri u krugu: 3/);
  assert.match(copyTxt, /338–1482 m/);
  assert.match(copyTxt, /NE · 1\.00 km/);
  assert.match(copyTxt, /64\/64 uzoraka/);
  assert.doesNotMatch(copyTxt, /~\s*\d+\s*min\b/i);
  assert.doesNotMatch(copyTxt, /\b\d+\s*min\b/i);

  // Partial DEM (20 valid samples) MUST report actual 20/64 uzoraka (never hardcoded 64/64)
  const partialSamples = pts.map((p, idx) => ({ ...p, elevM: idx < 20 ? 500 + idx * 10 : null }));
  const partialTerrain = HikeMath.analyzeRadiusTerrain(partialSamples);
  assert.equal(partialTerrain.validCount, 20);
  const partialCopy = HikeMath.formatRadiusCopyText(center, m1k, partialTerrain, 1);
  assert.match(partialCopy, /20\/64 uzoraka/);
  assert.doesNotMatch(partialCopy, /64\/64 uzoraka/);
});

test('v156 radius-calc: buildRadiusCompassFeatures produces 24 geodesic ticks & 12 cardinal/30-deg labels with zero NaN', () => {
  const center = { lat: 44.203, lng: 17.908 };
  const fc = HikeMath.buildRadiusCompassFeatures(center, 2000);
  assert.equal(fc.type, 'FeatureCollection');
  const ticks = fc.features.filter((f) => f.properties.kind === 'tick');
  const labels = fc.features.filter((f) => f.properties.kind === 'label');
  assert.equal(ticks.length, 24);
  assert.equal(labels.length, 12);

  // Verify cardinal labels N 0°, E 90°, S 180°, W 270° and shortLabels
  const byDeg = Object.fromEntries(labels.map((f) => [f.properties.deg, f.properties]));
  assert.equal(byDeg[0].label, 'N 0°');
  assert.equal(byDeg[0].shortLabel, 'N');
  assert.equal(byDeg[90].label, 'E 90°');
  assert.equal(byDeg[90].shortLabel, 'E');
  assert.equal(byDeg[180].label, 'S 180°');
  assert.equal(byDeg[180].shortLabel, 'S');
  assert.equal(byDeg[270].label, 'W 270°');
  assert.equal(byDeg[270].shortLabel, 'W');
  assert.equal(byDeg[30].label, '30°');
  assert.equal(byDeg[330].label, '330°');

  // Verify tick tiers (4 cardinal, 8 major, 12 minor) & zero NaN/Infinity on all coordinates
  assert.equal(ticks.filter((t) => t.properties.tier === 'cardinal').length, 4);
  assert.equal(ticks.filter((t) => t.properties.tier === 'major').length, 8);
  assert.equal(ticks.filter((t) => t.properties.tier === 'minor').length, 12);
  for (const t of ticks) {
    assert.equal(t.geometry.type, 'LineString');
    assert.equal(t.geometry.coordinates.length, 2);
    for (const [lng, lat] of t.geometry.coordinates) {
      assert.ok(Number.isFinite(lng) && Number.isFinite(lat));
    }
    const [inLng, inLat] = t.geometry.coordinates[0];
    const [outLng, outLat] = t.geometry.coordinates[1];
    const dOut = HikeMath.haversineApproxM(center.lat, center.lng, outLat, outLng);
    const dIn = HikeMath.haversineApproxM(center.lat, center.lng, inLat, inLng);
    assert.ok(Math.abs(dOut - 2000) < 1);
    assert.ok(dIn < dOut);
  }
  for (const l of labels) {
    assert.equal(l.geometry.type, 'Point');
    const [lng, lat] = l.geometry.coordinates;
    assert.ok(Number.isFinite(lng) && Number.isFinite(lat));
    const dLbl = HikeMath.haversineApproxM(center.lat, center.lng, lat, lng);
    assert.ok(dLbl > 2080 && dLbl < 2180, `Expected label slightly outside 2000m ring, got ${dLbl}`);
  }

  // Invalid center returns empty FeatureCollection
  const empty = HikeMath.buildRadiusCompassFeatures(null, 1000);
  assert.equal(empty.type, 'FeatureCollection');
  assert.deepEqual(empty.features, []);
});

test('v157 marker-model: 8 field categories with fixed semantic colors, coordinate validation & legacy migration', () => {
  assert.equal(HikeMath.MARKER_CATEGORIES.length, 8);
  assert.deepEqual(
    HikeMath.MARKER_CATEGORIES.map(c => c.id),
    ['peak', 'water', 'shelter', 'camp', 'hazard', 'parking', 'view', 'pin']
  );
  assert.deepEqual(
    HikeMath.MARKER_CATEGORIES.map(c => c.defaultColor),
    ['slate', 'sky', 'brown', 'green', 'red', 'blue', 'violet', 'amber']
  );
  assert.equal(HikeMath.MARKER_COLORS.length, 8);
  assert.deepEqual(
    HikeMath.MARKER_COLORS.map(c => c.id),
    ['slate', 'sky', 'brown', 'green', 'red', 'blue', 'violet', 'amber']
  );
  assert.equal(HikeMath.LEGACY_MARKER_CATEGORIES.length, 1);
  assert.equal(HikeMath.LEGACY_MARKER_CATEGORIES[0].id, 'junction');

  // Coordinate validation
  assert.equal(HikeMath.isValidMarkerCoords(44.2, 17.9), true);
  assert.equal(HikeMath.isValidMarkerCoords(-90, 180), true);
  assert.equal(HikeMath.isValidMarkerCoords(90.1, 17.9), false);
  assert.equal(HikeMath.isValidMarkerCoords(44.2, -181), false);
  assert.equal(HikeMath.isValidMarkerCoords(NaN, 17.9), false);

  // Legacy MCAT + Bosnian aliases + parking + legacy junction + corrupted entries migration
  const migrated = HikeMath.migrateMarkersList([
    { id: 'old1', name: 'Stari vrh', cat: 'vrh', lat: 44.21, lng: 17.91, alt: 1642.4, t: 1700000000000 },
    { id: 'old2', name: 'Raskrsnica kod mosta', cat: 'fork', lat: 44.22, lng: 17.92, alt: null, t: 1700000001000 },
    { id: 'old3', name: 'Klizište', cat: 'danger', lat: 44.23, lng: 17.93, note: 'Oprez poslije kiše', tags: ['Odron', 'Klizavo'], t: 1700000002000 },
    { id: 'old4', name: 'Panoramska stijena', cat: 'vidikovac', lat: 44.24, lng: 17.94, color: 'amber', t: 1700000003000 },
    { id: 'old5', name: '', cat: 'parking', lat: 44.25, lng: 17.95, ele: 910, eleSource: 'gps', t: 1700000004000 },
    { id: 'old1', name: 'Duplikat ID', cat: 'peak', lat: 44.26, lng: 17.96 },
    { id: 'bad1', name: 'Korumpiran', lat: 95, lng: 17.9 },
    null,
    'broken'
  ], { nowMs: 1700000005000 });

  assert.equal(migrated.length, 5);
  assert.equal(migrated[0].cat, 'peak');
  assert.equal(migrated[0].color, 'slate');
  assert.equal(migrated[0].lon, 17.91);
  assert.equal(migrated[0].lng, 17.91);
  assert.equal(migrated[0].ele, 1642);
  assert.equal(migrated[0].alt, 1642);
  assert.equal(migrated[0].eleSource, 'manual');
  assert.deepEqual(migrated[0].tags, []);
  assert.equal(migrated[1].cat, 'junction');
  assert.equal(migrated[1].color, 'slate');
  assert.equal(migrated[1].ele, null);
  assert.equal(migrated[1].eleSource, null);
  assert.equal(migrated[2].cat, 'hazard');
  assert.equal(migrated[2].color, 'red');
  assert.equal(migrated[2].note, 'Oprez poslije kiše');
  assert.deepEqual(migrated[2].tags, ['Odron', 'Klizavo']);
  assert.equal(migrated[3].cat, 'view');
  assert.equal(migrated[3].color, 'amber');
  assert.equal(migrated[4].cat, 'parking');
  assert.equal(migrated[4].color, 'blue');
  assert.equal(migrated[4].name, 'Parking');
  assert.equal(migrated[4].eleSource, 'gps');
});

test('v157 marker-model: generateMarkerAutoName produces clean category names without elevation suffix', () => {
  assert.equal(HikeMath.generateMarkerAutoName('water', 1420.4, []), 'Izvor');
  assert.equal(HikeMath.generateMarkerAutoName('water', null, []), 'Izvor');
  assert.equal(HikeMath.generateMarkerAutoName('vidikovac', 976, []), 'Vidikovac');

  const existing = [
    { id: 'm1', name: 'Izvor', cat: 'water' },
    { id: 'm2', name: 'Izvor #2', cat: 'water' }
  ];
  assert.equal(HikeMath.generateMarkerAutoName('water', 1420, existing), 'Izvor #3');
  assert.equal(HikeMath.generateMarkerAutoName('water', 1420, existing, 'm1'), 'Izvor');
  assert.equal(HikeMath.generateMarkerAutoName('peak', 2116, existing), 'Vrh');
  assert.equal(HikeMath.generateMarkerAutoName('parking', 820, existing), 'Parking');
});

test('v157 marker-model: computeMarkerTelemetry with back-bearing & no-GPS fallback, proximity <= 15m, and filterAndSortMarkers', () => {
  const ref = { lat: 44.2000, lon: 17.9000, ele: 1000 };
  const target = { id: 'p1', name: 'Vrh', lat: 44.2090, lon: 17.9000, ele: 1245, cat: 'peak', color: 'slate' };
  const tel = HikeMath.computeMarkerTelemetry(target, ref, 1000);
  assert.ok(tel.distM > 980 && tel.distM < 1020);
  assert.equal(tel.bearingDeg, 0);
  assert.equal(tel.bearingText, '000°');
  assert.equal(tel.backBearingDeg, 180);
  assert.equal(tel.backBearingText, '180°');
  assert.equal(tel.cardinal, 'N');
  assert.equal(tel.deltaEleM, 245);
  assert.equal(tel.deltaEleText, '+245 m');

  const lower = HikeMath.computeMarkerTelemetry({ lat: 44.2000, lon: 17.9100, ele: 850 }, ref, 1000);
  assert.equal(lower.bearingDeg, 90);
  assert.equal(lower.bearingText, '090°');
  assert.equal(lower.backBearingDeg, 270);
  assert.equal(lower.backBearingText, '270°');
  assert.equal(lower.cardinal, 'E');
  assert.equal(lower.deltaEleM, -150);
  assert.equal(lower.deltaEleText, '−150 m');

  // No-GPS and missing elevation fallback must never emit NaN
  const noGps = HikeMath.computeMarkerTelemetry(target, null, null);
  assert.equal(noGps.distM, null);
  assert.equal(noGps.distText, '—');
  assert.equal(noGps.bearingDeg, null);
  assert.equal(noGps.bearingText, '—');
  assert.equal(noGps.backBearingDeg, null);
  assert.equal(noGps.backBearingText, '—');
  assert.equal(noGps.deltaEleM, null);
  assert.equal(noGps.deltaEleText, null);

  const noEle = HikeMath.computeMarkerTelemetry({ lat: 44.2090, lon: 17.9000, ele: null }, ref, 1000);
  assert.equal(noEle.deltaEleM, null);
  assert.equal(noEle.deltaEleText, null);
  assert.equal(noEle.bearingText, '000°');

  // Proximity detection <= 15m
  const near = HikeMath.destinationPoint(44.2000, 17.9000, 10, 45);
  const far = HikeMath.destinationPoint(44.2000, 17.9000, 40, 45);
  const list = [
    { id: 'a', name: 'Blizu', lat: near.lat, lon: near.lng, ele: 1100, cat: 'water', updatedAt: 100 },
    { id: 'b', name: 'Daleko', lat: far.lat, lon: far.lng, ele: 1500, cat: 'peak', updatedAt: 300 },
    { id: 'c', name: 'Alfa izvor', lat: 44.25, lon: 17.95, ele: 900, cat: 'water', updatedAt: 200 }
  ];
  const hits = HikeMath.findNearbyMarkers(44.2000, 17.9000, list);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].marker.id, 'a');
  assert.equal(HikeMath.findNearbyMarkers(44.2000, 17.9000, list, { excludeId: 'a' }).length, 0);

  // Filter & sort modes (including Bosnian alias filter)
  assert.deepEqual(HikeMath.filterAndSortMarkers(list, { sortBy: 'dist', refPt: ref }).map(m => m.id), ['a', 'b', 'c']);
  assert.deepEqual(HikeMath.filterAndSortMarkers(list, { sortBy: 'recent' }).map(m => m.id), ['b', 'c', 'a']);
  assert.deepEqual(HikeMath.filterAndSortMarkers(list, { sortBy: 'ele' }).map(m => m.id), ['b', 'a', 'c']);
  assert.deepEqual(HikeMath.filterAndSortMarkers(list, { sortBy: 'name' }).map(m => m.id), ['c', 'a', 'b']);
  assert.deepEqual(HikeMath.filterAndSortMarkers(list, { cat: 'water', sortBy: 'name' }).map(m => m.id), ['c', 'a']);
  assert.deepEqual(HikeMath.filterAndSortMarkers(list, { cat: 'izvor', sortBy: 'name' }).map(m => m.id), ['c', 'a']);
});

test('v157 marker-model: markersToGeoJson respects selectedId, relocatingId hiding, and 3-theme semantic fills', () => {
  const list = [
    { id: 'm1', name: 'Izvor', lat: 44.2, lon: 17.9, ele: 1200, cat: 'water', color: 'sky' },
    { id: 'm2', name: 'Parking', lat: 44.21, lon: 17.91, ele: null, cat: 'parking', color: 'blue' },
    { id: 'm3', name: 'Raskrsnica', lat: 44.22, lon: 17.92, ele: 980, cat: 'junction', color: 'slate' }
  ];
  const fcDay = HikeMath.markersToGeoJson(list, { selectedId: 'm1', theme: 'day' });
  assert.equal(fcDay.type, 'FeatureCollection');
  assert.equal(fcDay.features.length, 3);
  assert.equal(fcDay.features[0].properties.selected, 1);
  assert.equal(fcDay.features[0].properties.icon, 'vp-mk-water');
  assert.equal(fcDay.features[0].properties.fill, '#0284c7');
  assert.equal(fcDay.features[1].properties.icon, 'vp-mk-parking');
  assert.equal(fcDay.features[1].properties.fill, '#2563eb');
  assert.equal(fcDay.features[2].properties.icon, 'vp-mk-junction');
  assert.equal(fcDay.features[2].properties.fill, '#475569');

  const fcNightReloc = HikeMath.markersToGeoJson(list, { selectedId: 'm2', relocatingId: 'm2', theme: 'night' });
  assert.equal(fcNightReloc.features.length, 2);
  assert.equal(fcNightReloc.features[0].properties.id, 'm1');
  assert.equal(fcNightReloc.features[0].properties.fill, '#38bdf8');
  assert.equal(HikeMath.getMarkerCategoryFill('shelter', 'sat'), '#d97706');
});

test('v157 marker-model: GPX 1.1 <wpt> serialize & parse round-trip preserves XML entities, tags, note, category & elevation', () => {
  const input = [
    {
      id: 'w1',
      name: 'Izvor "Bistri" & <Kanjon> \'A\'',
      lat: 44.212345,
      lon: 17.923456,
      ele: 1385,
      eleSource: 'dem',
      cat: 'water',
      color: 'sky',
      tags: ['Pitka', 'Česma'],
      note: 'Pitka voda & hladovina < 5°C',
      createdAt: Date.UTC(2026, 5, 10, 8, 30, 0)
    },
    {
      id: 'w2',
      name: 'Greben',
      lat: 44.22,
      lon: 17.93,
      ele: null,
      eleSource: null,
      cat: 'hazard',
      color: 'red',
      tags: ['Odron'],
      note: '',
      createdAt: Date.UTC(2026, 5, 10, 9, 0, 0)
    }
  ];

  const gpx = HikeMath.serializeMarkersToGpx(input);
  assert.match(gpx, /version="1\.1"/);
  assert.match(gpx, /&amp;/);
  assert.match(gpx, /&lt;Kanjon&gt;/);
  assert.match(gpx, /<type>viapeak:water:sky<\/type>/);
  assert.match(gpx, /<sym>Drinking Water<\/sym>/);
  assert.match(gpx, /Oznake: Pitka, Česma/);

  const parsed = HikeMath.parseGpxWaypoints(gpx, { nowMs: 1700000000000 });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'Izvor "Bistri" & <Kanjon> \'A\'');
  assert.deepEqual(parsed[0].tags, ['Pitka', 'Česma']);
  assert.equal(parsed[0].note, 'Pitka voda & hladovina < 5°C');
  assert.equal(parsed[0].cat, 'water');
  assert.equal(parsed[0].color, 'sky');
  assert.equal(parsed[0].ele, 1385);
  assert.equal(parsed[0].eleSource, 'gpx');
  assert.equal(parsed[0].lat, 44.212345);
  assert.equal(parsed[0].lon, 17.923456);
  assert.equal(parsed[1].cat, 'hazard');
  assert.equal(parsed[1].color, 'red');
  assert.deepEqual(parsed[1].tags, ['Odron']);
  assert.equal(parsed[1].note, '');
  assert.equal(parsed[1].ele, null);

  // External GPX without viapeak:<type> falls back cleanly via <sym> and skips invalid coords
  const extGpx = '<gpx version="1.1"><wpt lat="43.85" lon="18.41"><name>Dom</name><desc>Samo bilješka bez oznaka</desc><sym>Shelter</sym></wpt><wpt lat="999" lon="18.4"><name>Bad</name></wpt></gpx>';
  const extParsed = HikeMath.parseGpxWaypoints(extGpx, { nowMs: 1700000000000 });
  assert.equal(extParsed.length, 1);
  assert.equal(extParsed[0].cat, 'shelter');
  assert.equal(extParsed[0].color, 'brown');
  assert.deepEqual(extParsed[0].tags, []);
  assert.equal(extParsed[0].note, 'Samo bilješka bez oznaka');
});

test('v158 marker-presets: category quick tags, Bosnian aliases, tag toggle/normalization & category-switch filtering', () => {
  // All 8 active categories + legacy junction return non-empty tag lists
  for (const cat of HikeMath.MARKER_CATEGORIES) {
    const tags = HikeMath.getMarkerQuickTags(cat.id);
    assert.ok(tags.length >= 4, `Expected >=4 quick tags for ${cat.id}`);
    assert.deepEqual(HikeMath.getMarkerQuickTags(cat.bsId), tags, `Alias ${cat.bsId} must match ${cat.id}`);
  }
  assert.ok(HikeMath.getMarkerQuickTags('junction').length >= 4);
  assert.deepEqual(HikeMath.getMarkerQuickTags('raskrsnica'), HikeMath.getMarkerQuickTags('junction'));

  // Normalization deduplicates case-insensitively, trims, and caps at MARKER_MAX_TAGS
  const norm = HikeMath.normalizeMarkerTags([' Pitka ', 'pitka', '', 'Česma', '1', '2', '3', '4', '5', '6', '7']);
  assert.equal(norm.length, HikeMath.MARKER_MAX_TAGS);
  assert.equal(norm[0], 'Pitka');
  assert.equal(norm[1], 'Česma');

  // Toggle adds and removes immutably
  const t1 = HikeMath.toggleMarkerTagInList([], 'Pitka');
  assert.deepEqual(t1, ['Pitka']);
  const t2 = HikeMath.toggleMarkerTagInList(t1, 'Česma');
  assert.deepEqual(t2, ['Pitka', 'Česma']);
  const t3 = HikeMath.toggleMarkerTagInList(t2, 'pitka');
  assert.deepEqual(t3, ['Česma']);

  // Category switch keeps shared tags ('Voda blizu') and drops incompatible ones
  const kept = HikeMath.filterMarkerTagsForCategory(['Otvoreno', 'Voda blizu', 'Peć / drva'], 'camp');
  assert.deepEqual(kept, ['Voda blizu']);
  const dropped = HikeMath.filterMarkerTagsForCategory(['Pitka', 'Česma'], 'hazard');
  assert.deepEqual(dropped, []);
});

test('v158 route-plan-model: immutable add/move/insert/undo, reverse preserving segment modes, and deterministic closeOrReturnRoutePlan', () => {
  const s0 = HikeMath.createRoutePlanState({ mode: 'trail', paceId: 'std' });
  const a = { lat: 44.2000, lng: 17.9000, eleM: 800, label: 'Start' };
  const b = { lat: 44.2100, lng: 17.9000, eleM: 1200, label: 'Greben' };
  const c = { lat: 44.2100, lng: 17.9150, eleM: 1450, label: 'Vrh' };

  const r1 = HikeMath.addRoutePlanWaypoint(s0, a);
  assert.equal(s0.waypoints.length, 0, 'original state must remain immutable');
  assert.equal(r1.changed, true);
  assert.equal(r1.segIndex, -1);

  const r2 = HikeMath.addRoutePlanWaypoint(r1.state, b, { mode: 'trail' });
  assert.equal(r2.segIndex, 0);
  assert.equal(r2.state.segments[0].mode, 'trail');

  const r3 = HikeMath.addRoutePlanWaypoint(r2.state, c, { mode: 'offtrail' });
  assert.equal(r3.segIndex, 1);
  assert.equal(r3.state.segments[1].mode, 'offtrail');
  assert.equal(r3.state.segments[1].pending, false);

  // Move middle waypoint marks both adjacent segments dirty
  const moved = HikeMath.moveRoutePlanWaypoint(r3.state, 1, { lat: 44.2110, lng: 17.9020, eleM: 1250 });
  assert.equal(moved.changed, true);
  assert.deepEqual(moved.dirtySegments, [0, 1]);
  assert.equal(r3.state.waypoints[1].lat, 44.21);

  // Insert waypoint into offtrail segment inherits 'offtrail'
  const ins = HikeMath.insertRoutePlanWaypoint(r3.state, 1, { lat: 44.2100, lng: 17.9075, eleM: 1320 });
  assert.equal(ins.changed, true);
  assert.equal(ins.insertedIdx, 2);
  assert.deepEqual(ins.dirtySegments, [1, 2]);
  assert.equal(ins.state.segments[1].mode, 'offtrail');
  assert.equal(ins.state.segments[2].mode, 'offtrail');

  // Undo pops last waypoint & segment cleanly
  const undone = HikeMath.undoRoutePlanWaypoint(ins.state);
  assert.equal(undone.changed, true);
  assert.equal(undone.state.waypoints.length, 3);
  assert.equal(undone.state.segments.length, 2);

  // Reverse reverses waypoints & segments while preserving each segment's mode
  const rev = HikeMath.reverseRoutePlanState(r3.state);
  assert.equal(rev.changed, true);
  assert.equal(rev.state.waypoints[0].label, 'Vrh');
  assert.equal(rev.state.waypoints[2].label, 'Start');
  assert.equal(rev.state.segments[0].mode, 'offtrail');
  assert.equal(rev.state.segments[1].mode, 'trail');

  // Deterministic closeOrReturnRoutePlan: <2 noop, 2 pts -> A->B->A return, >=3 pts -> close loop, <=25m -> already-closed noop
  assert.equal(HikeMath.closeOrReturnRoutePlan(r1.state).action, 'noop');
  const ret2 = HikeMath.closeOrReturnRoutePlan(r2.state);
  assert.equal(ret2.changed, true);
  assert.equal(ret2.action, 'return');
  assert.equal(ret2.state.waypoints.length, 3);
  assert.equal(ret2.state.waypoints[2].lat, a.lat);

  const closed3 = HikeMath.closeOrReturnRoutePlan(r3.state);
  assert.equal(closed3.changed, true);
  assert.equal(closed3.action, 'close');
  assert.equal(closed3.segIndex, 2);
  assert.equal(closed3.state.waypoints.length, 4);

  const alreadyClosed = HikeMath.closeOrReturnRoutePlan(closed3.state);
  assert.equal(alreadyClosed.changed, false);
  assert.equal(alreadyClosed.action, 'already-closed');
});

test('v158 route-plan-model: projectMarkersOntoRoute corridor <=150m, anti-overlap minDx=0.075, category priority & auto-naming', () => {
  // Straight ~2.22 km North-South route
  const s0 = HikeMath.createRoutePlanState({ mode: 'offtrail' });
  const s1 = HikeMath.addRoutePlanWaypoint(s0, { lat: 44.2000, lng: 17.9000 }).state;
  const s2 = HikeMath.addRoutePlanWaypoint(s1, { lat: 44.2200, lng: 17.9000 }).state;
  const flat = HikeMath.flattenRoutePlanPolyline(s2);

  const markers = [
    // Two markers near xRatio ~0.50: hazard must win over pin by priority!
    { id: 'mk_pin', name: 'Kamen', lat: 44.2100, lon: 17.9001, cat: 'pin', color: 'slate', ele: 1100 },
    { id: 'mk_haz', name: 'Odron', lat: 44.2102, lon: 17.9003, cat: 'hazard', color: 'red', ele: 1110 },
    // Water marker well separated at xRatio ~0.25 within ~40m
    { id: 'mk_wat', name: 'Izvor', lat: 44.2050, lon: 17.9005, cat: 'water', color: 'blue', ele: 950 },
    // Far marker ~400m east -> outside 150m corridor, must be excluded
    { id: 'mk_far', name: 'Daleko', lat: 44.2150, lon: 17.9050, cat: 'peak', color: 'amber', ele: 1500 }
  ];

  const proj = HikeMath.projectMarkersOntoRoute(flat.pts, markers);
  assert.equal(proj.length, 2, 'must exclude >150m marker and suppress overlapping lower-priority pin');
  assert.equal(proj[0].id, 'mk_wat');
  assert.equal(proj[0].category, 'water');
  assert.equal(proj[0].eleM, 950);
  assert.equal(proj[1].id, 'mk_haz');
  assert.equal(proj[1].category, 'hazard');
  assert.ok(Math.abs(proj[1].xRatio - proj[0].xRatio) >= 0.075);

  // Smart deterministic auto-naming
  assert.equal(HikeMath.buildRoutePlanAutoName([{ label: 'Dom' }, { label: 'Vrh' }], proj, { totalDistM: 5200 }), 'Dom → Vrh');
  assert.equal(HikeMath.buildRoutePlanAutoName([{ label: 'Dom' }, { label: 'Dom' }], proj, { totalDistM: 5200 }), 'Dom (krug)');
  assert.equal(HikeMath.buildRoutePlanAutoName([{}, {}], proj, { totalDistM: 2200 }), 'Odron · 2.2 km');
  assert.equal(HikeMath.buildRoutePlanAutoName([{}, {}], [], { totalDistM: 4800, gainM: 620 }), 'Ruta 4.8 km · +620 m');
});

test('v158 route-plan-model: buildRoutePlanGeoJson outputs solid/dashed lines, A/B/C pins, and scrub point', () => {
  let st = HikeMath.createRoutePlanState({ mode: 'trail' });
  st = HikeMath.addRoutePlanWaypoint(st, { lat: 44.20, lng: 17.90 }).state;
  st = HikeMath.addRoutePlanWaypoint(st, { lat: 44.21, lng: 17.90 }, { mode: 'trail' }).state;
  st = HikeMath.addRoutePlanWaypoint(st, { lat: 44.22, lng: 17.91 }, { mode: 'offtrail' }).state;

  const geo = HikeMath.buildRoutePlanGeoJson(st, { dragIdx: 1, scrubPt: { lat: 44.215, lng: 17.905, slopeBand: 'steep' } });
  assert.equal(geo.lines.features.length, 2);
  assert.equal(geo.lines.features[0].properties.dashed, 0);
  assert.equal(geo.lines.features[1].properties.dashed, 1);
  assert.equal(geo.pins.features.length, 3);
  assert.deepEqual(geo.pins.features.map(f => f.properties.label), ['A', 'B', 'C']);
  assert.deepEqual(geo.pins.features.map(f => f.properties.kind), ['start', 'via', 'end']);
  assert.equal(geo.pins.features[1].properties.active, 1);
  assert.equal(geo.scrub.features.length, 1);
  assert.equal(geo.scrub.features[0].properties.band, 'steep');
});

test('v158 route-plan-calc: adaptive sampling (48-96), 4 slope bands, Crux (long/short/no-DEM), and asymmetric Tobler 3 paces on reverse', () => {
  // Slope band boundaries: <12 gentle, 12-22 mod, 22-30 steep, >30 crit
  assert.equal(HikeMath.classifyRouteSlopeBand(0), 'gentle');
  assert.equal(HikeMath.classifyRouteSlopeBand(11.9), 'gentle');
  assert.equal(HikeMath.classifyRouteSlopeBand(12), 'mod');
  assert.equal(HikeMath.classifyRouteSlopeBand(21.9), 'mod');
  assert.equal(HikeMath.classifyRouteSlopeBand(22), 'steep');
  assert.equal(HikeMath.classifyRouteSlopeBand(30), 'steep');
  assert.equal(HikeMath.classifyRouteSlopeBand(30.5), 'crit');

  // Adaptive sampling bounds: 48..96
  const shortFlat = [
    { lat: 44.20, lng: 17.90, eleM: 1000, distM: 0, mode: 'trail' },
    { lat: 44.201, lng: 17.90, eleM: 1020, distM: 120, mode: 'trail' }
  ];
  const longFlat = [
    { lat: 44.20, lng: 17.90, eleM: 1000, distM: 0, mode: 'trail' },
    { lat: 44.30, lng: 17.90, eleM: 1800, distM: 12000, mode: 'trail' }
  ];
  assert.equal(HikeMath.sampleRoutePlanPoints(shortFlat).length, 48);
  assert.equal(HikeMath.sampleRoutePlanPoints(longFlat).length, 96);

  // Synthetic 1000m uphill route with a steep 100m crux (500m..600m rises +58m -> ~30.1 deg)
  const uphillSamples = [];
  for (let i = 0; i <= 50; i++) {
    const d = i * 20;
    let ele = 1000 + d * 0.1; // gentle ~5.7 deg
    if (d >= 500 && d <= 600) ele = 1050 + (d - 500) * 0.58;
    else if (d > 600) ele = 1108 + (d - 600) * 0.1;
    uphillSamples.push({ lat: 44.2 + i * 0.0002, lng: 17.9, distM: d, eleM: ele, mode: 'trail' });
  }
  const upAn = HikeMath.analyzePlannedRoute(uphillSamples, { paceId: 'std' });
  assert.equal(upAn.hasDem, true);
  assert.ok(upAn.gainM >= 140 && upAn.lossM === 0);
  assert.ok(upAn.crux && upAn.crux.deg >= 29 && upAn.crux.deg <= 31, `expected crux ~30 deg, got ${JSON.stringify(upAn.crux)}`);
  assert.ok(upAn.crux.midDistM >= 500 && upAn.crux.midDistM <= 600);
  assert.ok(upAn.pacesMs.easy > upAn.pacesMs.std && upAn.pacesMs.std > upAn.pacesMs.fast, 'easy > std > fast duration');

  // Reversing the exact same elevation profile produces asymmetric downhill Tobler ETA (faster downhill than uphill!) and swaps D+/D-
  const totalD = uphillSamples[uphillSamples.length - 1].distM;
  const downSamples = uphillSamples.slice().reverse().map((s) => ({ ...s, distM: totalD - s.distM }));
  const downAn = HikeMath.analyzePlannedRoute(downSamples, { paceId: 'std' });
  assert.equal(downAn.gainM, 0);
  assert.ok(Math.abs(downAn.lossM - upAn.gainM) <= 3, `expected reversed loss ${downAn.lossM} within 3m deadband of gain ${upAn.gainM}`);
  assert.ok(downAn.pacesMs.std < upAn.pacesMs.std, 'downhill Tobler time must be shorter than uphill');

  // Short 60m route uses adaptive crux window (>=20m) and still detects steep crux
  const shortSteep = [
    { lat: 44.2, lng: 17.9, distM: 0, eleM: 1000, mode: 'trail' },
    { lat: 44.2003, lng: 17.9, distM: 30, eleM: 1015, mode: 'trail' },
    { lat: 44.2006, lng: 17.9, distM: 60, eleM: 1030, mode: 'trail' }
  ];
  const shortAn = HikeMath.analyzePlannedRoute(shortSteep);
  assert.ok(shortAn.crux && shortAn.crux.deg >= 25 && shortAn.crux.deg <= 28);

  // Without DEM: crux, gainM, lossM, difficulty MUST be strict null
  const noDem = uphillSamples.map((s) => ({ ...s, eleM: null }));
  const noDemAn = HikeMath.analyzePlannedRoute(noDem);
  assert.equal(noDemAn.hasDem, false);
  assert.equal(noDemAn.crux, null);
  assert.equal(noDemAn.gainM, null);
  assert.equal(noDemAn.lossM, null);
  assert.equal(noDemAn.difficulty, null);
});

test('v158 route-plan-calc: calcRouteDifficulty K1-K4 thresholds, capped +1 terrain escalation, 3.85km/+169m calibration, cache key & findRouteSampleAtRatio', () => {
  // Strict null when validDemCount < 2
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 0, distKm: 15, gainM: 900, lossM: 900, cruxDeg: 25, offtrailPct: 60 }), null);
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 1, distKm: 5, gainM: 200, lossM: 200, cruxDeg: 10, offtrailPct: 0 }), null);

  // Pure effort thresholds: <10 K1, 10-18 K2, >18-28 K3, >28 K4
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 5, gainM: 200, lossM: 200, cruxDeg: 10, offtrailPct: 0 }).code, 'K1');
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 8, gainM: 400, lossM: 300, cruxDeg: 15, offtrailPct: 0 }).code, 'K2');
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 12, gainM: 700, lossM: 600, cruxDeg: 18, offtrailPct: 0 }).code, 'K3');
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 18, gainM: 1000, lossM: 900, cruxDeg: 20, offtrailPct: 0 }).code, 'K4');

  // Capped +1 terrain escalation (cruxDeg >= 24 or offtrailPct >= 50% raises at most +1 above base level)
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 3, gainM: 100, lossM: 100, cruxDeg: 23, offtrailPct: 0 }).code, 'K1');
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 3, gainM: 100, lossM: 100, cruxDeg: 24, offtrailPct: 0 }).code, 'K2');
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 3, gainM: 100, lossM: 100, cruxDeg: 10, offtrailPct: 30 }).code, 'K1');
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 3.85, gainM: 169, lossM: 120, cruxDeg: 35, offtrailPct: 100 }).level, 2);
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 3.85, gainM: 169, lossM: 120, cruxDeg: 35, offtrailPct: 0 }).label, 'Umjereno');
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 3.42, gainM: 389, lossM: 47, cruxDeg: 17, offtrailPct: 100 }).label, 'Umjereno');
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 8, gainM: 400, lossM: 300, cruxDeg: 15, offtrailPct: 55 }).label, 'Zahtjevno');
  assert.equal(HikeMath.calcRouteDifficulty({ validDemCount: 48, distKm: 12, gainM: 700, lossM: 600, cruxDeg: 28, offtrailPct: 0 }).code, 'K4');

  // Canonical LRU cache key (5 decimals, ~1.1m precision)
  assert.equal(
    HikeMath.buildRouteSegmentCacheKey({ lat: 44.1512345, lng: 17.9212345 }, { lat: 44.1612345, lng: 17.9312345 }, 'trail', false),
    '44.15123,17.92123->44.16123,17.93123|trail|0'
  );
  assert.equal(
    HikeMath.buildRouteSegmentCacheKey({ lat: 44.1512345, lon: 17.9212345 }, { lat: 44.1612345, lon: 17.9312345 }, 'trail', true),
    '44.15123,17.92123->44.16123,17.93123|trail|1'
  );
  assert.equal(HikeMath.buildRouteSegmentCacheKey(null, { lat: 44, lng: 17 }, 'trail', false), '');

  // Scrub interpolation at ratio 0.5
  const an = HikeMath.analyzePlannedRoute([
    { lat: 44.20, lng: 17.90, distM: 0, eleM: 1000, mode: 'trail' },
    { lat: 44.21, lng: 17.91, distM: 1000, eleM: 1200, mode: 'trail' }
  ]);
  const mid = HikeMath.findRouteSampleAtRatio(an, 0.5, 'std');
  assert.equal(mid.eleM, 1100);
  assert.equal(mid.distM, 500);
  assert.ok(Math.abs(mid.lat - 44.205) < 1e-6);
  assert.ok(mid.elapsedMs > 0 && mid.elapsedMs < an.pacesMs.std);
});

test('v158 route-plan-calc: pickLeastOverlapRouteAlt picks real loop alternative over overlapping outbound path and caps detour <= 2.2x', () => {
  const outbound = [
    { lat: 44.2000, lng: 17.9000 },
    { lat: 44.2050, lng: 17.9050 },
    { lat: 44.2100, lng: 17.9100 },
    { lat: 44.2150, lng: 17.9150 }
  ];
  const altSameWay = {
    d: 2100,
    pts: [
      { lat: 44.2150, lng: 17.9150 },
      { lat: 44.2100, lng: 17.9100 },
      { lat: 44.2050, lng: 17.9050 },
      { lat: 44.2000, lng: 17.9000 }
    ]
  };
  const altRealLoop = {
    d: 2600,
    pts: [
      { lat: 44.2150, lng: 17.9150 },
      { lat: 44.2120, lng: 17.9260 },
      { lat: 44.2030, lng: 17.9220 },
      { lat: 44.2000, lng: 17.9000 }
    ]
  };
  const altTooLongDetour = {
    d: 5500,
    pts: [
      { lat: 44.2150, lng: 17.9150 },
      { lat: 44.2250, lng: 17.9400 },
      { lat: 44.1950, lng: 17.9400 },
      { lat: 44.2000, lng: 17.9000 }
    ]
  };

  // Prefers real loop (alt 1) over same-way backtrack (alt 0)
  const picked = HikeMath.pickLeastOverlapRouteAlt([altSameWay, altRealLoop, altTooLongDetour], outbound);
  assert.equal(picked.index, 1);
  assert.ok(picked.overlapPct < 25, 'loop alt should have <25% overlap, got ' + picked.overlapPct);

  // Rejects >2.2x detour even when it has 0% overlap, falling back to valid shorter alt
  const capped = HikeMath.pickLeastOverlapRouteAlt([altSameWay, altTooLongDetour], outbound);
  assert.equal(capped.index, 0);
  assert.ok(capped.overlapPct >= 75, 'same-way alt should report >=75% overlap, got ' + capped.overlapPct);

  // Edge cases
  assert.equal(HikeMath.pickLeastOverlapRouteAlt([], outbound), null);
});

test('v158 route-plan-gpx: serializePlannedRouteGpx produces valid GPX 1.1 with deduplicated <wpt>, <trkpt><ele>, and XML escaping', () => {
  const xml = HikeMath.serializePlannedRouteGpx({
    name: 'Kanjon & "Greben" <A> \'1\'',
    desc: 'Hibrid ruta & test',
    waypoints: [
      { lat: 44.2000, lng: 17.9000, eleM: 1050.4, label: 'Start & Dom', markerId: 'mk1' },
      { lat: 44.2100, lng: 17.9100, eleM: 1420.0, label: 'Vrh <2>' }
    ],
    projectedMarkers: [
      // Duplicate of mk1 -> must be deduplicated!
      { id: 'mk1', lat: 44.2000, lng: 17.9000, eleM: 1050.4, name: 'Start & Dom', category: 'shelter' },
      // Distinct corridor marker -> must be emitted as <wpt>
      { id: 'mk2', lat: 44.2050, lng: 17.9050, eleM: 1210, name: 'Izvor "Bistri"', category: 'water' }
    ],
    pts: [
      { lat: 44.2000, lng: 17.9000, alt: 1050 },
      { lat: 44.2050, lng: 17.9050, alt: 1210 },
      { lat: 44.2100, lng: 17.9100, alt: 1420 }
    ]
  });

  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<gpx version="1\.1" creator="ViaPeak"/);
  assert.match(xml, /<name>Kanjon &amp; &quot;Greben&quot; &lt;A&gt; &apos;1&apos;<\/name>/);
  assert.match(xml, /<name>Start &amp; Dom<\/name>/);
  assert.match(xml, /<name>Vrh &lt;2&gt;<\/name>/);
  assert.match(xml, /<name>Izvor &quot;Bistri&quot;<\/name>/);
  const wptMatches = xml.match(/<wpt /g) || [];
  assert.equal(wptMatches.length, 3, '2 route waypoints + 1 deduplicated corridor marker');
  const trkptMatches = xml.match(/<trkpt /g) || [];
  assert.equal(trkptMatches.length, 3);
  assert.match(xml, /<ele>1420\.0<\/ele>/);
});

test('v158 route-plan-calc: classifyRouteSlopePctBand and analyzePlannedRoute match trail-route slopeColorForPct 1:1 across all 5 bands', () => {
  const expected = [
    [18, '#ef4444', 'steep-up'],
    [12, '#ef4444', 'steep-up'],
    [11.9, '#f59e0b', 'up'],
    [5, '#f59e0b', 'up'],
    [4.9, '#22c55e', 'flat'],
    [0, '#22c55e', 'flat'],
    [-4.9, '#22c55e', 'flat'],
    [-5, '#38bdf8', 'down'],
    [-11.9, '#38bdf8', 'down'],
    [-12, '#a855f7', 'steep-down'],
    [-18, '#a855f7', 'steep-down']
  ];
  for (const [pct, hex, band] of expected) {
    assert.equal(HikeMath.slopeColorForPct(pct), hex, `slopeColorForPct(${pct})`);
    assert.equal(HikeMath.classifyRouteSlopePctBand(pct), band, `classifyRouteSlopePctBand(${pct})`);
  }

  // Build 1000m profile covering all 5 trail-route bands: steep-up (+20%), up (+8%), flat (0%), down (-8%), steep-down (-20%)
  const samples = [];
  let ele = 1000;
  for (let i = 0; i <= 50; i++) {
    const d = i * 20;
    if (i > 0) {
      if (d <= 200) ele += 4.0;       // +20% -> steep-up
      else if (d <= 400) ele += 1.6;  // +8%  -> up
      else if (d <= 600) ele += 0;    // 0%   -> flat
      else if (d <= 800) ele -= 1.6;  // -8%  -> down
      else ele -= 4.0;                // -20% -> steep-down
    }
    samples.push({ lat: 44.2 + i * 0.0002, lng: 17.9, distM: d, eleM: ele, mode: 'trail' });
  }
  const an = HikeMath.analyzePlannedRoute(samples);
  const bands = new Set(an.samples.map((s) => s.slopeBand));
  assert.ok(bands.has('steep-up'), 'expected steep-up band');
  assert.ok(bands.has('up'), 'expected up band');
  assert.ok(bands.has('flat'), 'expected flat band');
  assert.ok(bands.has('down'), 'expected down band');
  assert.ok(bands.has('steep-down'), 'expected steep-down band');
  assert.equal(an.samples[5].slopeBand, 'steep-up');
  assert.equal(an.samples[15].slopeBand, 'up');
  assert.equal(an.samples[25].slopeBand, 'flat');
  assert.equal(an.samples[35].slopeBand, 'down');
  assert.equal(an.samples[45].slopeBand, 'steep-down');
});

test('v158 hybrid trail approach: 1000m snap radius, Case A (<=35m), Case B (120m / v157 marker >20m -> solid + dashed), Case C (V-detour guard) & GeoJSON/reverse continuity', () => {
  const A = { lat: 43.7300, lng: 18.2000 };
  const B = { lat: 43.7300, lng: 18.2150 }; // ~1206m east of A

  // Valhalla request supports optional maxSnapRadiusM up to 1000m without changing default calls
  const reqDefault = HikeMath.buildValhallaRequest(A, B, 'trail', { wantAlts: false });
  assert.equal(reqDefault.locations[0].search_cutoff, undefined);
  const reqSnap = HikeMath.buildValhallaRequest(A, B, 'trail', { wantAlts: false, maxSnapRadiusM: 1500 });
  assert.equal(reqSnap.locations[0].search_cutoff, 1000);
  assert.equal(reqSnap.locations[1].search_cutoff, 1000);

  // Case B: endpoints ~120m north of trail (0.00108 deg lat ~= 120m) -> 2 dashed approaches + 1 solid trail, continuous pts/coords
  const trail120 = [
    { lat: 43.72892, lng: 18.2000 },
    { lat: 43.72892, lng: 18.2075 },
    { lat: 43.72892, lng: 18.2150 }
  ];
  const segB = HikeMath.assembleHybridTrailSegment(A, B, trail120);
  assert.equal(segB.fallback, false);
  assert.equal(segB.hasApproach, true);
  assert.equal(segB.parts.length, 3);
  assert.deepEqual(segB.parts.map((p) => p.mode), ['offtrail', 'trail', 'offtrail']);
  assert.equal(segB.pts, segB.coords);
  assert.equal(segB.pts.length, 5);
  assert.equal(segB.pts[0].lat, A.lat);
  assert.equal(segB.pts[segB.pts.length - 1].lat, B.lat);
  assert.ok(segB.gapStartM >= 110 && segB.gapStartM <= 130, 'expected ~120m start gap, got ' + segB.gapStartM);
  assert.ok(segB.gapEndM >= 110 && segB.gapEndM <= 130, 'expected ~120m end gap, got ' + segB.gapEndM);

  // GeoJSON emits 1 solid + 2 dashed features on a single segment; flatten splits trail vs offtrail distances accurately
  const stateB = { waypoints: [A, B], segments: [segB], mode: 'trail', paceId: 'std' };
  const geoB = HikeMath.buildRoutePlanGeoJson(stateB);
  const solidB = geoB.lines.features.filter((f) => f.properties.dashed === 0);
  const dashedB = geoB.lines.features.filter((f) => f.properties.dashed === 1);
  assert.equal(solidB.length, 1);
  assert.equal(dashedB.length, 2);
  assert.ok(geoB.lines.features.every((f) => f.properties.segIdx === 0));
  const flatB = HikeMath.flattenRoutePlanPolyline(stateB);
  assert.equal(flatB.pts[0].lat, A.lat);
  assert.equal(flatB.pts[flatB.pts.length - 1].lat, B.lat);
  assert.ok(flatB.offtrailDistM >= 220 && flatB.offtrailDistM <= 260);
  assert.ok(flatB.trailDistM >= 1150);

  // Reverse preserves parts order & continuity
  const revB = HikeMath.reverseRoutePlanState(stateB).state;
  assert.deepEqual(revB.segments[0].parts.map((p) => p.mode), ['offtrail', 'trail', 'offtrail']);
  assert.equal(revB.segments[0].pts[0].lng, B.lng);
  assert.equal(revB.segments[0].pts[revB.segments[0].pts.length - 1].lng, A.lng);

  // Case A: gap ~25m (<= 35m) on non-marker -> quiet snap, 0 dashed approaches
  const trail25 = [
    { lat: 43.72978, lng: 18.2000 },
    { lat: 43.72978, lng: 18.2150 }
  ];
  const segA = HikeMath.assembleHybridTrailSegment(A, B, trail25);
  assert.equal(segA.fallback, false);
  assert.equal(segA.hasApproach, false);
  assert.equal(segA.parts.length, 1);
  assert.equal(segA.parts[0].mode, 'trail');

  // Case B for v157 marker with ~25m gap (> 20m threshold) -> keeps marker exact coord with dashed approach
  const segMk = HikeMath.assembleHybridTrailSegment({ ...A, markerId: 'mk-1' }, B, trail25);
  assert.equal(segMk.fallback, false);
  assert.equal(segMk.hasApproach, true);
  assert.equal(segMk.parts.length, 2);
  assert.deepEqual(segMk.parts.map((p) => p.mode), ['offtrail', 'trail']);
  assert.equal(segMk.pts[0].lat, A.lat);

  // Case C1: gapStart + gapEnd >= dist(A, B) -> pointless V-detour guard returns direct dashed line
  const closeB = { lat: 43.7300, lng: 18.2020 }; // ~160m from A, while trail is 120m away (120+120=240 >= 160)
  const trailV = [
    { lat: 43.72892, lng: 18.2000 },
    { lat: 43.72892, lng: 18.2020 }
  ];
  const segC1 = HikeMath.assembleHybridTrailSegment(A, closeB, trailV);
  assert.equal(segC1.fallback, true);
  assert.equal(segC1.hasApproach, false);
  assert.equal(segC1.pts.length, 2);

  // Case C2: trail shorter than 15m -> direct dashed line
  const tinyTrail = [{ lat: 43.72892, lng: 18.2070 }, { lat: 43.72892, lng: 18.2071 }]; // ~8m
  const segC2 = HikeMath.assembleHybridTrailSegment(A, B, tinyTrail);
  assert.equal(segC2.fallback, true);
});

test('point-info-present: exact -6 deg civil twilight end, seasonal variation, timezone independence & polar white-night guard', () => {
  const lat = 44.24263;
  const lng = 17.96653;

  // Equinox (March 20) vs Summer solstice (June 21) at 44.24N (explicit tzOffsetMin: 60 / 120)
  const equinoxNoon = Date.UTC(2026, 2, 20, 11, 0, 0);
  const summerNoon = Date.UTC(2026, 5, 21, 11, 0, 0);
  const equinoxSolar = HikeMath.computeSolarHorizon(lat, lng, equinoxNoon, null, { tzOffsetMin: 60 });
  const summerSolar = HikeMath.computeSolarHorizon(lat, lng, summerNoon, null, { tzOffsetMin: 120 });

  const eqTwi = HikeMath.computeCivilTwilightEndMs(lat, lng, equinoxNoon, {
    tzOffsetMin: 60,
    astroSunsetMs: equinoxSolar.astroSunsetMs
  });
  const summerTwi = HikeMath.computeCivilTwilightEndMs(lat, lng, summerNoon, {
    tzOffsetMin: 120,
    astroSunsetMs: summerSolar.astroSunsetMs
  });

  assert.ok(Number.isFinite(eqTwi), 'equinox civil twilight end must be finite');
  assert.ok(Number.isFinite(summerTwi), 'summer civil twilight end must be finite');
  assert.ok(eqTwi > equinoxSolar.astroSunsetMs, 'equinox twilight must follow sunset');
  assert.ok(summerTwi > summerSolar.astroSunsetMs, 'summer twilight must follow sunset');

  // Verify actual solar elevation at returned timestamp is -6.0 deg (+/- 0.08 deg)
  const eqAlt = HikeMath.calcSunPosition(lat, lng, new Date(eqTwi)).alt;
  const summerAlt = HikeMath.calcSunPosition(lat, lng, new Date(summerTwi)).alt;
  assert.ok(Math.abs(eqAlt - (-6)) < 0.08, `equinox twilight alt ${eqAlt} should be ~-6 deg`);
  assert.ok(Math.abs(summerAlt - (-6)) < 0.08, `summer twilight alt ${summerAlt} should be ~-6 deg`);

  // Seasonal twilight duration varies strongly between equinox (~28m) and summer solstice (~38m), never a fixed +35 min
  const eqDurMin = (eqTwi - equinoxSolar.astroSunsetMs) / 60000;
  const summerDurMin = (summerTwi - summerSolar.astroSunsetMs) / 60000;
  assert.ok(summerDurMin - eqDurMin >= 6, `summer twilight (${summerDurMin.toFixed(1)}m) must exceed equinox (${eqDurMin.toFixed(1)}m) by >= 6m`);

  // Explicit tzOffsetMin yields timezone-independent HH:MM
  const hmUtc1 = HikeMath.formatTimeHm(eqTwi, 60);
  const hmUtc2 = HikeMath.formatTimeHm(eqTwi, 120);
  assert.match(hmUtc1, /^\d{2}:\d{2}$/);
  assert.notEqual(hmUtc1, hmUtc2);

  // Without astroSunsetMs hint still finds exact -6 deg crossing
  const eqNoHint = HikeMath.computeCivilTwilightEndMs(lat, lng, equinoxNoon, { tzOffsetMin: 60 });
  assert.ok(Number.isFinite(eqNoHint) && Math.abs(eqNoHint - eqTwi) < 120000);

  // High-Arctic summer (Svalbard 78.2N on June 21: midnight sun never drops to -6 deg -> null)
  const arcticTwi = HikeMath.computeCivilTwilightEndMs(78.22, 15.63, summerNoon, { tzOffsetMin: 120 });
  assert.equal(arcticTwi, null);
});

test('point-info-present: deterministic sunVisible (day vs night vs invalid) & bottom solar row copy (shadow vs open horizon vs no DEM)', () => {
  const pt = { lat: 44.24263, lng: 17.96653 };
  const dayNoon = Date.UTC(2026, 2, 20, 11, 0, 0);
  const nightMs = Date.UTC(2026, 2, 20, 22, 30, 0);

  // Open summit horizon (-1.5 deg < -0.833 deg astro threshold) -> valid DEM horizon with 0 min shadow loss
  const openHoriz = { anglesDeg: new Float32Array(72).fill(-1.5), validCount: 72, stepDeg: 5 };
  const solarOpen = HikeMath.computeSolarHorizon(pt.lat, pt.lng, dayNoon, openHoriz, { tzOffsetMin: 60 });
  const presDayOpen = HikeMath.buildPointInfoSolarPresentation(solarOpen, pt, { nowMs: dayNoon, tzOffsetMin: 60 });

  assert.equal(presDayOpen.sunVisible, true);
  assert.ok(Number.isFinite(presDayOpen.progress) && presDayOpen.progress > 0.2 && presDayOpen.progress < 0.8);
  assert.ok(Number.isFinite(presDayOpen.cx) && Number.isFinite(presDayOpen.cy));
  assert.equal(presDayOpen.shadowLossMin, 0);
  assert.match(presDayOpen.metaText, /^Otvoren horizont · Mrak \d{2}:\d{2}$/);
  assert.ok(!presDayOpen.metaText.includes('-0 min'), 'must never render -0 min');

  // Sub-minute shadowLossMin (e.g. 0.4 min) also shows Otvoren horizont, never -0 min
  const presTinyShadow = HikeMath.buildPointInfoSolarPresentation({ ...solarOpen, shadowLossMin: 0.4 }, pt, { nowMs: dayNoon, tzOffsetMin: 60 });
  assert.match(presTinyShadow.metaText, /^Otvoren horizont · Mrak \d{2}:\d{2}$/);
  assert.ok(!presTinyShadow.metaText.includes('-0 min'));

  // Nighttime -> sunVisible === false and progress/cx/cy strictly null
  const presNight = HikeMath.buildPointInfoSolarPresentation(solarOpen, pt, { nowMs: nightMs, tzOffsetMin: 60 });
  assert.equal(presNight.sunVisible, false);
  assert.equal(presNight.progress, null);
  assert.equal(presNight.cx, null);
  assert.equal(presNight.cy, null);

  // Steep valley horizon -> shadowLossMin >= 1 -> Sjena terena -X min · Mrak HH:MM
  const deepValleyHoriz = { anglesDeg: new Float32Array(72).fill(22), validCount: 72, stepDeg: 5 };
  const solarValley = HikeMath.computeSolarHorizon(pt.lat, pt.lng, dayNoon, deepValleyHoriz, { tzOffsetMin: 60 });
  const presValley = HikeMath.buildPointInfoSolarPresentation(solarValley, pt, { nowMs: dayNoon, tzOffsetMin: 60 });
  assert.ok(presValley.shadowLossMin >= 1);
  assert.match(presValley.metaText, /^Sjena terena -\d+ min · Mrak \d{2}:\d{2}$/);

  // No DEM horizon -> Mrak HH:MM only
  const solarNoDem = HikeMath.computeSolarHorizon(pt.lat, pt.lng, dayNoon, null, { tzOffsetMin: 60 });
  const presNoDem = HikeMath.buildPointInfoSolarPresentation(solarNoDem, pt, { nowMs: dayNoon, tzOffsetMin: 60 });
  assert.match(presNoDem.metaText, /^Mrak \d{2}:\d{2}$/);

  // Invalid sunrise/sunset or polar case without twilight -> sunVisible false, no NaN, fallback '—'
  const presInvalid = HikeMath.buildPointInfoSolarPresentation(
    { hasTopo: false, astroSunriseMs: null, astroSunsetMs: null, astroDaylightMin: null },
    { lat: 78.22, lng: 15.63 },
    { nowMs: Date.UTC(2026, 5, 21, 12, 0, 0), tzOffsetMin: 120 }
  );
  assert.equal(presInvalid.sunVisible, false);
  assert.equal(presInvalid.progress, null);
  assert.equal(presInvalid.cx, null);
  assert.equal(presInvalid.cy, null);
  assert.equal(presInvalid.sunriseText, '—');
  assert.equal(presInvalid.sunsetText, '—');
  assert.equal(presInvalid.durationText, '—');
  assert.equal(presInvalid.metaText, '—');
});

test('solar-horizon & point-info-present: flat DEM horizon (-0.04 deg / 0 deg) yields 0 shadow loss & Otvoren horizont while +8 deg ridge yields terrain shadow', () => {
  const pt = { lat: 44.28, lng: 17.64 };
  const summerNoon = Date.UTC(2026, 5, 15, 10, 30, 0); // 2026-06-15 12:30 CEST (+02:00)

  // 1a) Flat DEM plateau with Earth-curvature dip (~ -0.04 deg) -> 0 min shadow loss
  const flatDip = { anglesDeg: new Float32Array(72).fill(-0.04), validCount: 72, stepDeg: 5 };
  const solarFlatDip = HikeMath.computeSolarHorizon(pt.lat, pt.lng, summerNoon, flatDip, { tzOffsetMin: 120 });
  const presFlatDip = HikeMath.buildPointInfoSolarPresentation(solarFlatDip, pt, { nowMs: summerNoon, tzOffsetMin: 120 });
  assert.equal(solarFlatDip.hasTopo, true);
  assert.equal(solarFlatDip.shadowLossMin, 0);
  assert.equal(presFlatDip.shadowLossMin, 0);
  assert.match(presFlatDip.metaText, /^Otvoren horizont · Mrak \d{2}:\d{2}$/);
  assert.ok(!presFlatDip.metaText.includes('Sjena terena'));

  // 1b) Exact 0 deg flat horizon -> 0 min shadow loss
  const flatZero = { anglesDeg: new Float32Array(72).fill(0), validCount: 72, stepDeg: 5 };
  const solarFlatZero = HikeMath.computeSolarHorizon(pt.lat, pt.lng, summerNoon, flatZero, { tzOffsetMin: 120 });
  const presFlatZero = HikeMath.buildPointInfoSolarPresentation(solarFlatZero, pt, { nowMs: summerNoon, tzOffsetMin: 120 });
  assert.equal(solarFlatZero.shadowLossMin, 0);
  assert.equal(presFlatZero.shadowLossMin, 0);
  assert.match(presFlatZero.metaText, /^Otvoren horizont · Mrak \d{2}:\d{2}$/);

  // 2) Real ridge (+8 deg) blocking horizon -> shadowLossMin > 0 & Sjena terena -X min · Mrak HH:MM
  const ridge8 = { anglesDeg: new Float32Array(72).fill(8), validCount: 72, stepDeg: 5 };
  const solarRidge8 = HikeMath.computeSolarHorizon(pt.lat, pt.lng, summerNoon, ridge8, { tzOffsetMin: 120 });
  const presRidge8 = HikeMath.buildPointInfoSolarPresentation(solarRidge8, pt, { nowMs: summerNoon, tzOffsetMin: 120 });
  assert.ok(solarRidge8.shadowLossMin > 40, `Expected >40 min shadow loss for +8 deg ridge, got ${solarRidge8.shadowLossMin}`);
  assert.ok(presRidge8.shadowLossMin >= 40);
  assert.match(presRidge8.metaText, /^Sjena terena -\d+ min · Mrak \d{2}:\d{2}$/);
});

test('point-info-present: smart NAGIB TLA classification, Bosnian RELJEF (0 TPI) & TEMP. RAZLIKA + Null-Island guards', () => {
  // Slope < 3 deg -> strictly NO compass direction even if aspectCompass is provided
  const flat = HikeMath.classifyPointInfoSlope({ slopeDeg: 1.4, slopePct: 2.4, aspectCompass: 'W' });
  assert.equal(flat.level, 'flat');
  assert.equal(flat.sub, 'Ravno · za odmor');
  assert.equal(flat.aspectCompass, null);
  assert.ok(!/\b[NSEW]{1,2}\b/.test(flat.sub), 'flat slope must omit compass direction');

  const gentle = HikeMath.classifyPointInfoSlope({ slopeDeg: 9, slopePct: 15.8, aspectCompass: 'sw' });
  assert.equal(gentle.level, 'gentle');
  assert.equal(gentle.sub, 'Blago · SW');

  const moderate = HikeMath.classifyPointInfoSlope({ slopeDeg: 22, slopePct: 40.4, aspectCompass: 'N' });
  assert.equal(moderate.level, 'moderate');
  assert.equal(moderate.sub, 'Umjereno · N');

  const steep = HikeMath.classifyPointInfoSlope({ slopeDeg: 34, slopePct: 67.5, aspectCompass: 'NE' });
  assert.equal(steep.level, 'steep');
  assert.equal(steep.sub, 'Strmo · NE');

  // Missing compass on >= 3 deg omits "· <DIR>" without "undefined"
  const steepNoDir = HikeMath.classifyPointInfoSlope({ slopeDeg: 32, slopePct: 62.5 });
  assert.equal(steepNoDir.level, 'steep');
  assert.equal(steepNoDir.sub, 'Strmo');
  assert.ok(!steepNoDir.sub.includes('undefined'));

  const noSlope = HikeMath.classifyPointInfoSlope(null);
  assert.equal(noSlope.level, 'unknown');
  assert.equal(noSlope.value, '—');
  assert.equal(noSlope.sub, 'Bez DEM-a');

  // Relief mapping: zero TPI string in any output
  const rRidge = HikeMath.classifyPointInfoRelief({ id: 'ridge', tpiM: 42 }, { slopeDeg: 18 });
  const rValley = HikeMath.classifyPointInfoRelief({ id: 'valley', tpiM: -35 }, { slopeDeg: 12 });
  const rSlope = HikeMath.classifyPointInfoRelief({ id: 'slope', tpiM: 3 }, { slopeDeg: 16 });
  const rFlat = HikeMath.classifyPointInfoRelief({ id: 'slope', tpiM: 1 }, { slopeDeg: 1.8 });
  const rNone = HikeMath.classifyPointInfoRelief(null, null);
  assert.deepEqual([rRidge.value, rRidge.sub], ['Greben / vrh', 'Izloženo · vidik']);
  assert.deepEqual([rValley.value, rValley.sub], ['Dolina / uvala', 'Zaklonjeno']);
  assert.deepEqual([rSlope.value, rSlope.sub], ['Padina', 'Otvorena padina']);
  assert.deepEqual([rFlat.value, rFlat.sub], ['Zaravan', 'Ravan teren']);
  assert.deepEqual([rNone.value, rNone.sub], ['—', 'Bez DEM-a']);
  for (const r of [rRidge, rValley, rSlope, rFlat, rNone]) {
    assert.ok(!`${r.value} ${r.sub}`.includes('TPI'), 'RELJEF must never expose raw TPI');
  }

  // Temp diff (-0.65 C / 100 m) + strict guards (never Number(null) === 0)
  const cooler = HikeMath.computePointInfoTempDiff(1018, 321, true);
  assert.equal(cooler.state, 'cooler');
  assert.equal(cooler.value, '−4.5 °C');
  assert.ok(cooler.value.startsWith('\u2212'), 'must use typographic minus');
  assert.equal(cooler.sub, 'od tvoje visine');

  const warmer = HikeMath.computePointInfoTempDiff(400, 1000, true);
  assert.equal(warmer.state, 'warmer');
  assert.equal(warmer.value, '+3.9 °C');
  assert.equal(warmer.sub, 'od tvoje visine');

  const same = HikeMath.computePointInfoTempDiff(820, 800, true);
  assert.equal(same.state, 'same');
  assert.equal(same.value, '~0 °C');
  assert.equal(same.sub, 'slično kao ovdje');

  const noGpsTemp = HikeMath.computePointInfoTempDiff(1018, 321, false);
  assert.equal(noGpsTemp.value, '—');
  assert.equal(noGpsTemp.sub, 'Čeka GPS');

  for (const bad of [null, undefined, '', '   ', NaN, Infinity]) {
    const tBad1 = HikeMath.computePointInfoTempDiff(1018, bad, true);
    const tBad2 = HikeMath.computePointInfoTempDiff(bad, 321, true);
    assert.equal(tBad1.value, '—');
    assert.equal(tBad1.sub, 'Bez visine');
    assert.equal(tBad2.value, '—');
    assert.equal(tBad2.sub, 'Bez visine');
  }

  // Header & Null-Island (0,0) / missing GPS guards
  const target = { lat: 44.24263, lng: 17.96653 };
  const gps = { lat: 44.2108, lng: 17.9114 };
  const hdrFull = HikeMath.buildPointInfoHeader(target, 1018, gps, 321, false);
  assert.equal(hdrFull.heroText, '1018 m');
  assert.equal(hdrFull.hasGps, true);
  assert.match(hdrFull.subText, /^\d+\.\d{2} km · \+697 m · \d+° [NSEW]{1,2}$/);

  const hdrDown = HikeMath.buildPointInfoHeader(target, 500, gps, 620, false);
  assert.ok(hdrDown.subText.includes(' · -120 m · '));

  const hdrNoEle = HikeMath.buildPointInfoHeader(target, 1018, gps, null, false);
  assert.equal(hdrNoEle.hasGps, true);
  assert.match(hdrNoEle.subText, /^\d+\.\d{2} km · \d+° [NSEW]{1,2}$/);
  assert.ok(!hdrNoEle.subText.includes('+1018 m'), 'null userElevM must never coerce to 0');

  for (const badFix of [null, undefined, { lat: 0, lng: 0 }, { lat: null, lng: null }, { lat: '', lng: 18 }, { lat: NaN, lng: 18 }]) {
    assert.equal(HikeMath.isValidGpsFix(badFix), false);
    const hdrNoGps = HikeMath.buildPointInfoHeader(target, null, badFix, null, false);
    assert.equal(hdrNoGps.heroText, '—');
    assert.equal(hdrNoGps.subText, 'Čeka GPS');
    assert.equal(hdrNoGps.hasGps, false);
  }
});

test('point-info-view & 2D glove-spatial-nav: clean DOM contract (0 inline styles, 0 TPI/ISA, night hides sun dot) & 2-row D-pad grid', async () => {
  const { buildPointInfoCardHtml } = await import('./js/ui/point-info-view.js');
  const { computeSpatialGridStep } = await import('./js/ui/glove-spatial-nav.js');

  const pt = { lat: 44.24263, lng: 17.96653 };
  const gps = { lat: 44.2108, lng: 17.9114 };
  const flatHoriz = { anglesDeg: new Float32Array(72).fill(0), validCount: 72, stepDeg: 5 };
  const dayNoon = Date.UTC(2026, 2, 20, 11, 0, 0);
  const nightMs = Date.UTC(2026, 2, 20, 22, 30, 0);

  const dayData = {
    source: 'offline-dem',
    elevM: 1018,
    slope: { slopeDeg: 32, slopePct: 62.5, aspectCompass: 'NE' },
    tpi: { id: 'ridge', tpiM: 38 },
    solar: HikeMath.computeSolarHorizon(pt.lat, pt.lng, dayNoon, flatHoriz, { tzOffsetMin: 60 })
  };
  const htmlDay = buildPointInfoCardHtml({
    pt, data: dayData, loading: false, expanded: true, coordFmt: 'dd', copiedOn: false, userFix: gps, userElevM: 321
  });
  assert.ok(htmlDay.includes('data-vp-tool="point-info"'));
  assert.ok(htmlDay.includes('data-slope="steep"'));
  assert.ok(htmlDay.includes('<circle class="vp-svg-sun'), 'daytime SVG must render sun dot');
  assert.ok(!htmlDay.includes('style='), 'must have 0 inline style attributes');
  assert.ok(!htmlDay.includes('TPI') && !htmlDay.includes('ISA') && !htmlDay.includes('hPa'), 'must omit TPI and ISA pressure');
  assert.ok(!htmlDay.includes('>Horizont<') || htmlDay.includes('data-vp-act="horizon"'), 'Horizont label only on action button, never inside SVG');
  assert.ok(!/<svg[\s\S]*Horizont[\s\S]*<\/svg>/.test(htmlDay), 'SVG must not contain Horizont text');

  const nightData = { ...dayData, solar: HikeMath.computeSolarHorizon(pt.lat, pt.lng, nightMs, flatHoriz, { tzOffsetMin: 60 }) };
  const htmlNight = buildPointInfoCardHtml({
    pt, data: nightData, loading: false, expanded: true, coordFmt: 'dd', copiedOn: false, userFix: gps, userElevM: 321
  });
  assert.ok(!htmlNight.includes('<circle class="vp-svg-sun'), 'nighttime SVG must omit sun circle completely');

  // 2-row 2D D-pad layout for Info tacke:
  // Row 0: [0: DD (cx=280), 1: Kopiraj (cx=330)] at cy=520
  // Row 1: [2: Marker (45), 3: Ruta (118), 4: Azimut (191), 5: Horizont (264), 6: Vrijeme (337)] at cy=572
  const entries = [
    { cx: 280, cy: 520 }, { cx: 330, cy: 520 },
    { cx: 45, cy: 572 }, { cx: 118, cy: 572 }, { cx: 191, cy: 572 }, { cx: 264, cy: 572 }, { cx: 337, cy: 572 }
  ];
  // Row 0 wrap left/right
  const r0Right = computeSpatialGridStep(entries, 0, 'right', null);
  assert.equal(r0Right.nextIdx, 1);
  assert.equal(r0Right.rowCount, 2);
  const r0Wrap = computeSpatialGridStep(entries, 1, 'right', r0Right.nextAnchorX);
  assert.equal(r0Wrap.nextIdx, 0);

  // Down from Kopiraj (cx=330) lands on Vrijeme (cx=337, idx 6), preserving anchorX=330
  const downToVrijeme = computeSpatialGridStep(entries, 1, 'down', 330);
  assert.equal(downToVrijeme.nextIdx, 6);
  assert.equal(downToVrijeme.nextAnchorX, 330);

  // Row 1 right wraps Vrijeme (6) -> Marker (2), left wraps Marker (2) -> Vrijeme (6)
  const r1WrapRight = computeSpatialGridStep(entries, 6, 'right', 337);
  assert.equal(r1WrapRight.nextIdx, 2);
  const r1WrapLeft = computeSpatialGridStep(entries, 2, 'left', 45);
  assert.equal(r1WrapLeft.nextIdx, 6);

  // Up from Marker (cx=45) lands on closest in Row 0 -> DD (cx=280, idx 0), preserving anchorX=45;
  // then Down immediately returns to Marker (idx 2) via preserved anchorX=45
  const upFromMarker = computeSpatialGridStep(entries, 2, 'up', 45);
  assert.equal(upFromMarker.nextIdx, 0);
  assert.equal(upFromMarker.nextAnchorX, 45);
  const backToMarker = computeSpatialGridStep(entries, 0, 'down', upFromMarker.nextAnchorX);
  assert.equal(backToMarker.nextIdx, 2);
});

test('bearing-present: Field Swiss Instrument hero, Glance vs Deep zero-duplication copy, Nazad boxes & LOS pills (0 DEM Z12)', () => {
  const ptA = { lat: 44.205, lng: 17.920 };
  const ptB = { lat: 44.2027, lng: 17.9001 }; // ~1.61 km West (261 deg)
  const m = HikeMath.computeBearingMetrics(ptA, ptB, { elevA: 338, elevB: 759, declDeg: 5.2 });

  // Hero: 'XXX° W · 1.61 km' (NO green DEM badge, NO duplicate back-azimuth)
  const hero = HikeMath.buildBearingHeroText(m);
  assert.match(hero, /^\d{3}° [NSEW]{1,2} · \d+\.\d{2} km$/);
  assert.ok(!hero.includes('↔') && !hero.includes('DEM'));

  // LOS pills: clear, blocked < 1000m, blocked >= 1000m, blocked without dist, nodem (0 zoom tags!)
  const pClear = HikeMath.buildBearingLosPill({ visible: true });
  assert.deepEqual(pClear, { state: 'clear', text: 'Vidljivo', shortText: 'Vidljivo' });

  const pBlkShort = HikeMath.buildBearingLosPill({ visible: false, obstructionDistM: 321 });
  assert.deepEqual(pBlkShort, { state: 'blocked', text: 'Zaklonjeno · 321 m', shortText: 'Zaklonjeno 321 m' });

  const pBlkKm = HikeMath.buildBearingLosPill({ visible: false, obstructionDistM: 1420 });
  assert.deepEqual(pBlkKm, { state: 'blocked', text: 'Zaklonjeno · 1.42 km', shortText: 'Zaklonjeno 1.42 km' });

  const pBlkNoDist = HikeMath.buildBearingLosPill({ visible: false, obstructionDistM: null });
  assert.deepEqual(pBlkNoDist, { state: 'blocked', text: 'Zaklonjeno', shortText: 'Zaklonjeno' });

  const pNoDem = HikeMath.buildBearingLosPill(null, { hasDem: false, distM: 1610 });
  assert.deepEqual(pNoDem, { state: 'nodem', text: 'Bez DEM-a', shortText: null });

  const pRange = HikeMath.buildBearingLosPill(null, { hasDem: true, distM: 25 });
  assert.deepEqual(pRange, { state: 'nodem', text: 'LOS 60 m–30 km', shortText: null });

  for (const pill of [pClear, pBlkShort, pBlkKm, pBlkNoDist, pNoDem, pRange]) {
    assert.ok(!/DEM Z\d/i.test(pill.text), 'LOS pill must never include DEM Zxx tag');
  }

  // Glance subtitle (rich 1-line summary) vs Deep subtitle (context + declination ONLY, zero duplication of boxes)
  const presGps = HikeMath.buildBearingPresentation({
    ptA, ptB, metrics: m, los: { visible: false, obstructionDistM: 321 },
    originMode: 'gps', hasGps: true, hasDem: true
  });
  assert.equal(presGps.stage, 'ready');
  assert.equal(presGps.heroText, hero);
  assert.equal(presGps.glanceSub, `GPS → Tačka · Mag ${m.magAzText} · +421 m · Zaklonjeno 321 m`);
  assert.equal(presGps.deepSub, 'GPS → Tačka · Dekl. +5.2° E');
  assert.ok(!presGps.deepSub.includes('Mag ') && !presGps.deepSub.includes('+421 m') && !presGps.deepSub.includes('Zaklonjeno'));

  // Manual A -> B mode
  const presMan = HikeMath.buildBearingPresentation({
    ptA, ptB, metrics: m, los: { visible: true },
    originMode: 'manual', hasGps: true, hasDem: true
  });
  assert.equal(presMan.glanceSub, `A → B · Mag ${m.magAzText} · +421 m · Vidljivo`);
  assert.equal(presMan.deepSub, 'A → B · Dekl. +5.2° E');

  // 3 metric boxes: Nazad XXX° (no ↔), Magnetni sub has NO declination, Visina signed +421 m / 338 → 759 m
  assert.equal(presGps.boxes.trueBox.value, `${m.trueAzText} ${m.cardinal}`);
  assert.equal(presGps.boxes.trueBox.sub, `Nazad ${m.backAzText} ${m.backCardinal}`);
  assert.equal(presGps.boxes.magBox.value, m.magAzText);
  assert.equal(presGps.boxes.magBox.sub, `Nazad ${m.magBackAzText}`);
  assert.ok(!presGps.boxes.magBox.sub.includes('° E') && !presGps.boxes.magBox.sub.includes('Dekl'));
  assert.equal(presGps.boxes.elevBox.value, '+421 m');
  assert.equal(presGps.boxes.elevBox.sub, '338 → 759 m');

  // Slope + 3D + LOS strip
  assert.match(presGps.strip.leftText, /^Nagib \+\d+\.\d° \(\+\d+%\) · 3D \d+\.\d{2} km$/);
  assert.equal(presGps.strip.losState, 'blocked');
  assert.equal(presGps.strip.losText, 'Zaklonjeno · 321 m');

  // Negative elevation uses typographic minus (\u2212)
  const mDown = HikeMath.computeBearingMetrics(ptA, ptB, { elevA: 759, elevB: 639, declDeg: -2.4 });
  const presDown = HikeMath.buildBearingPresentation({ ptA, ptB, metrics: mDown, los: { visible: true }, originMode: 'gps', hasGps: true, hasDem: true });
  assert.equal(presDown.boxes.elevBox.value, '−120 m');
  assert.ok(presDown.boxes.elevBox.value.startsWith('\u2212'));
  assert.ok(presDown.strip.leftText.includes('Nagib \u2212'));
  assert.equal(presDown.deepSub, 'GPS → Tačka · Dekl. −2.4° W');
});

test('bearing-present: No-DEM, same-point (< 1 m), and No-GPS / Null-Island edge guards (0 NaN, 0 false Vidljivo)', () => {
  const ptA = { lat: 44.205, lng: 17.920 };
  const ptB = { lat: 44.2027, lng: 17.9001 };

  // 1) No-DEM: PRAVI & MAGNETNI work; VISINA = '—' / 'Bez DEM-a'; strip = '2D ...' + data-los="nodem" ('Bez DEM-a')
  const mNoDem = HikeMath.computeBearingMetrics(ptA, ptB, { elevA: null, elevB: null, declDeg: 5.2 });
  const presNoDem = HikeMath.buildBearingPresentation({
    ptA, ptB, metrics: mNoDem, los: null, originMode: 'gps', hasGps: true, hasDem: false
  });
  assert.equal(presNoDem.boxes.trueBox.value, `${mNoDem.trueAzText} ${mNoDem.cardinal}`);
  assert.equal(presNoDem.boxes.magBox.value, mNoDem.magAzText);
  assert.equal(presNoDem.boxes.elevBox.value, '—');
  assert.equal(presNoDem.boxes.elevBox.sub, 'Bez DEM-a');
  assert.equal(presNoDem.strip.leftText, `2D ${mNoDem.distText}`);
  assert.equal(presNoDem.strip.losState, 'nodem');
  assert.equal(presNoDem.strip.losText, 'Bez DEM-a');
  assert.equal(presNoDem.glanceSub, `GPS → Tačka · Mag ${mNoDem.magAzText}`);
  assert.ok(!JSON.stringify(presNoDem).includes('NaN') && !JSON.stringify(presNoDem).includes('Vidljivo'));

  // 2) Same-point (< 1 m): zero division by zero, zero NaN
  const mSame = HikeMath.computeBearingMetrics(ptA, ptA, { elevA: 500, elevB: 500, declDeg: 5.2 });
  const presSame = HikeMath.buildBearingPresentation({
    ptA, ptB: ptA, metrics: mSame, los: null, originMode: 'manual', hasGps: true, hasDem: true
  });
  assert.equal(presSame.heroText, '000° N · 0 m');
  assert.equal(presSame.strip.leftText, '2D 0 m');
  assert.equal(presSame.strip.losState, 'nodem');
  assert.ok(!JSON.stringify(presSame).includes('NaN'));

  // 3) No-GPS or Null-Island (0,0) in GPS -> Tačka mode: header 'Čeka GPS', 3 boxes '—', 0 NaN
  for (const badA of [null, { lat: 0, lng: 0 }, { lat: NaN, lng: 18 }]) {
    const presNoGps = HikeMath.buildBearingPresentation({
      ptA: badA, ptB, metrics: null, los: null, originMode: 'gps', hasGps: false, hasDem: false
    });
    assert.equal(presNoGps.waitingGps, true);
    assert.equal(presNoGps.heroText, 'Čeka GPS');
    assert.equal(presNoGps.boxes.trueBox.value, '—');
    assert.equal(presNoGps.boxes.magBox.value, '—');
    assert.equal(presNoGps.boxes.elevBox.value, '—');
    assert.ok(!JSON.stringify(presNoGps).includes('NaN'));
  }
});

test('bearing-card-view & 2D glove-spatial-nav: DOM contract (0 inline styles, 0 DEM badge, data-los, 4 buttons) & 1-row D-pad containment', async () => {
  const { buildBearingCardHtml } = await import('./js/ui/bearing-card-view.js');
  const { computeSpatialGridStep } = await import('./js/ui/glove-spatial-nav.js');
  const { setLangPref } = await import('./js/core/i18n.js');

  const ptA = { lat: 44.205, lng: 17.920 };
  const ptB = { lat: 44.2027, lng: 17.9001 };
  const m = HikeMath.computeBearingMetrics(ptA, ptB, { elevA: 338, elevB: 759, declDeg: 5.2 });

  setLangPref('bs');
  try {
    // Glance HTML: no DEM badge, no ↔, rich 1-line subtitle, no vp-body
    const htmlGlance = buildBearingCardHtml({
      ptA, ptB, metrics: m, los: { visible: false, obstructionDistM: 321 },
      originMode: 'gps', hasGps: true, hasDem: true, expanded: false, copiedOn: false, sourceId: 'dem'
    });
    assert.ok(htmlGlance.includes('data-vp-tool="bearing"'));
    assert.ok(!htmlGlance.includes('vp-badge'), 'must remove green DEM badge from header');
    assert.ok(!htmlGlance.includes('↔'), 'must not show ↔ symbol in hero or boxes');
    assert.ok(!htmlGlance.includes('style='), 'must have 0 inline style attributes');
    assert.ok(htmlGlance.includes('Zaklonjeno 321 m'));
    assert.ok(!htmlGlance.includes('vp-body'));

    // Deep HTML: Dekl. in subtitle, Nazad in boxes, data-los="blocked", 4 action buttons, 0 DEM Z12, 0 inline styles
    const htmlDeep = buildBearingCardHtml({
      ptA, ptB, metrics: m, los: { visible: false, obstructionDistM: 1420 },
      originMode: 'gps', hasGps: true, hasDem: true, expanded: true, copiedOn: true, sourceId: 'dem'
    });
    assert.ok(htmlDeep.includes('GPS → Tačka · Dekl. +5.2° E'));
    assert.ok(htmlDeep.includes('Nazad ' + m.backAzText));
    assert.ok(htmlDeep.includes('Nazad ' + m.magBackAzText));
    assert.ok(htmlDeep.includes('data-los="blocked"'));
    assert.ok(htmlDeep.includes('Zaklonjeno · 1.42 km'));
    assert.ok(!/DEM Z\d/i.test(htmlDeep));
    assert.ok(!htmlDeep.includes('style='));
    assert.ok(htmlDeep.includes('data-vp-brg="swap"'));
    assert.ok(htmlDeep.includes('data-vp-brg="manualA"'));
    assert.ok(htmlDeep.includes('data-vp-brg="route"'));
    assert.ok(htmlDeep.includes('data-vp-brg="copy"'));
    assert.ok(htmlDeep.includes('Kopirano ✓'));
  } finally {
    setLangPref('auto');
  }

  // 1-row 4-button g-glove D-pad for Azimut: left/right wraps across all 4, up/down stays calmly on same button
  const btnRow = [
    { cx: 55, cy: 580 }, { cx: 145, cy: 580 }, { cx: 235, cy: 580 }, { cx: 325, cy: 580 }
  ];
  const stepR1 = computeSpatialGridStep(btnRow, 0, 'right', null);
  assert.equal(stepR1.nextIdx, 1);
  assert.equal(stepR1.rowCount, 1);
  const stepWrapR = computeSpatialGridStep(btnRow, 3, 'right', 325);
  assert.equal(stepWrapR.nextIdx, 0);
  const stepWrapL = computeSpatialGridStep(btnRow, 0, 'left', 55);
  assert.equal(stepWrapL.nextIdx, 3);
  const stepUp = computeSpatialGridStep(btnRow, 2, 'up', 235);
  assert.equal(stepUp.nextIdx, 2, 'up on 1-row Azimut card must stay on active button');
  const stepDown = computeSpatialGridStep(btnRow, 2, 'down', 235);
  assert.equal(stepDown.nextIdx, 2, 'down on 1-row Azimut card must stay on active button');
});

test('route-profile-geom: 15 unequal-spacing samples prove |dotY - polylineYAt(dotX)| <= 0.01 px across [0, totalDistM]', () => {
  const unequalSamples = [
    { distM: 0,    elevM: 420,  slopePct: 8 },
    { distM: 15,   elevM: 460,  slopePct: 14 },
    { distM: 40,   elevM: 445,  slopePct: -6 },
    { distM: 210,  elevM: 710,  slopePct: 16 },
    { distM: 260,  elevM: 890,  slopePct: 22 },
    { distM: 750,  elevM: 620,  slopePct: -9 },
    { distM: 820,  elevM: 610,  slopePct: -2 },
    { distM: 1400, elevM: 1180, slopePct: 15 },
    { distM: 1460, elevM: 1290, slopePct: 19 },
    { distM: 2300, elevM: 940,  slopePct: -8 },
    { distM: 2950, elevM: 1450, slopePct: 13 },
    { distM: 3010, elevM: 1410, slopePct: -7 },
    { distM: 3800, elevM: 1020, slopePct: -11 },
    { distM: 4120, elevM: 1190, slopePct: 9 },
    { distM: 5000, elevM: 860,  slopePct: -6 }
  ];

  const geom = HikeMath.buildProfileGeometry(unequalSamples, {
    width: 340, height: 96, padLeft: 8, padRight: 8, padTop: 18, padBottom: 6
  });
  assert.equal(geom.valid, true);
  assert.equal(geom.points.length, 15);
  assert.equal(geom.minElevM, 420);
  assert.equal(geom.maxElevM, 1450);
  assert.equal(geom.totalDistM, 5000);

  // Verify X is strictly proportional to cumulative distM (NOT array index!)
  // Point index 4 is at distM=260 (5.2% of 5000m), whereas uniform index would be 4/14 = 28.6%
  const expectedX4 = geom.plotLeft + (260 / 5000) * geom.plotWidth;
  assert.ok(Math.abs(geom.points[4].x - expectedX4) <= 0.02, 'X must map by cumulative distM, not index');

  const independentPolylineY = (targetX) => {
    const pts = geom.points;
    if (targetX <= pts[0].x) return pts[0].y;
    if (targetX >= pts[pts.length - 1].x) return pts[pts.length - 1].y;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (targetX >= a.x && targetX <= b.x) {
        const t = (b.x - a.x) > 1e-9 ? (targetX - a.x) / (b.x - a.x) : 0;
        return a.y + t * (b.y - a.y);
      }
    }
    return pts[pts.length - 1].y;
  };

  let maxErrDist = 0;
  for (let i = 0; i <= 100; i++) {
    const d = (i / 100) * geom.totalDistM;
    const hit = HikeMath.sampleProfileAt(geom, d);
    assert.ok(hit && Number.isFinite(hit.x) && Number.isFinite(hit.y));
    const polyY = independentPolylineY(hit.x);
    const err = Math.abs(hit.y - polyY);
    if (err > maxErrDist) maxErrDist = err;
    assert.ok(err <= 0.01, `sampleProfileAt error ${err}px at dist=${d}m exceeded 0.01px`);
  }

  let maxErrX = 0;
  for (let i = 0; i <= 100; i++) {
    const x = geom.plotLeft + (i / 100) * geom.plotWidth;
    const hit = HikeMath.sampleProfileAtX(geom, x);
    assert.ok(hit && Number.isFinite(hit.x) && Number.isFinite(hit.y));
    const polyY = independentPolylineY(hit.x);
    const err = Math.abs(hit.y - polyY);
    if (err > maxErrX) maxErrX = err;
    assert.ok(err <= 0.01, `sampleProfileAtX error ${err}px at svgX=${x} exceeded 0.01px`);
    assert.equal(HikeMath.evaluatePolylineYAtX(geom, x), hit.y);
  }
  assert.ok(maxErrDist <= 0.01 && maxErrX <= 0.01);
});

test('route-profile-geom: edge cases (<2 pts, totalDistM=0, flat terrain min=max, null/NaN No-DEM) & typographic readout', () => {
  assert.equal(HikeMath.buildProfileGeometry(null).valid, false);
  assert.equal(HikeMath.buildProfileGeometry([]).valid, false);
  assert.equal(HikeMath.buildProfileGeometry([{ distM: 0, elevM: 500 }]).valid, false);
  assert.equal(HikeMath.sampleProfileAt(HikeMath.buildProfileGeometry([]), 100), null);
  assert.equal(HikeMath.sampleProfileAtX(HikeMath.buildProfileGeometry([]), 50), null);

  // totalDistM === 0 must not produce NaN or Infinity
  const zeroDist = HikeMath.buildProfileGeometry([
    { distM: 0, elevM: 500 },
    { distM: 0, elevM: 500 }
  ]);
  assert.equal(zeroDist.valid, false);
  assert.ok(!JSON.stringify(zeroDist).includes('NaN'));

  // Flat terrain (minElevM === maxElevM) must center without div-by-zero
  const flat = HikeMath.buildProfileGeometry([
    { distM: 0, elevM: 850 },
    { distM: 500, elevM: 850 },
    { distM: 1200, elevM: 850 }
  ], { width: 340, height: 64, padLeft: 8, padRight: 8, padTop: 15, padBottom: 6 });
  assert.equal(flat.valid, true);
  assert.equal(flat.minElevM, 850);
  assert.equal(flat.maxElevM, 850);
  const flatMid = HikeMath.sampleProfileAtX(flat, 170);
  assert.ok(flatMid && Number.isFinite(flatMid.y) && Math.abs(flatMid.elevM - 850) < 1e-6);

  // All null/NaN elevations (No-DEM / Null-Island)
  const noDem = HikeMath.buildProfileGeometry([
    { distM: 0, eleM: null },
    { distM: 400, eleM: NaN },
    { distM: 900, elevM: undefined }
  ]);
  assert.equal(noDem.valid, false);
  assert.equal(HikeMath.sampleProfileAtX(noDem, 100), null);

  // Formatting with typographic minus
  assert.equal(HikeMath.formatRouteProfileReadout({ distM: 2420, elevM: 1245.4, slopePct: 11 }), '2.4 km · 1245 m · +11%');
  assert.equal(HikeMath.formatRouteProfileReadout({ distM: 640, elevM: 812, slopePct: -7 }), '640 m · 812 m · \u22127%');
  assert.equal(HikeMath.formatRoutePlanDuration(5400000), '~1h 30m');
});

test('route-plan-views, route-plan-svg & 2D glove-spatial-nav: inline Glance profile, 0 inline styles, no preserveAspectRatio=none, 9 Deep actions & 3-row D-pad', async () => {
  const { buildRoutePlanGlanceHtml, buildRoutePlanDeepHtml } = await import('./js/ui/route-plan-views.js');
  const { computeSpatialGridStep } = await import('./js/ui/glove-spatial-nav.js');
  const { setLangPref } = await import('./js/core/i18n.js');

  const baseSamples = [
    { distM: 0, eleM: 520, slopePct: 4, slopeDeg: 2, slopeBand: 'flat', lat: 44.2, lng: 17.9 },
    { distM: 900, eleM: 760, slopePct: 14, slopeDeg: 8, slopeBand: 'steep-up', lat: 44.21, lng: 17.91 },
    { distM: 2100, eleM: 1080, slopePct: 11, slopeDeg: 6, slopeBand: 'up', lat: 44.22, lng: 17.92 },
    { distM: 3200, eleM: 890, slopePct: -9, slopeDeg: -5, slopeBand: 'down', lat: 44.23, lng: 17.93 }
  ];
  const snapWithDem = {
    active: true,
    mode: 'trail',
    paceId: 'std',
    savedState: 'idle',
    waypoints: [{ lat: 44.2, lng: 17.9 }, { lat: 44.23, lng: 17.93 }],
    segments: [{ distM: 3200 }],
    projectedMarkers: [],
    analysis: {
      hasDem: true, totalDistM: 3200, gainM: 560, lossM: 190,
      minEleM: 520, maxEleM: 1080, etaMs: 4920000,
      crux: { deg: 14 }, difficulty: { level: 2, code: 'K2', label: 'Umjereno' },
      trailPct: 100, offtrailPct: 0, samples: baseSamples
    }
  };

  setLangPref('bs');
  try {
    // 0-waypoint & 1-waypoint standby: ultra-compact, no profile frame, no bottom action buttons
    const html0 = buildRoutePlanGlanceHtml({ ...snapWithDem, waypoints: [], segments: [], analysis: null });
    assert.ok(html0.includes('Dodirni kartu za tačku A'));
    assert.ok(!html0.includes('vp-rp-prof-box') && !html0.includes('vp-acts') && !html0.includes('style='));

    const html1 = buildRoutePlanGlanceHtml({ ...snapWithDem, waypoints: [snapWithDem.waypoints[0]], segments: [], analysis: null });
    assert.ok(html1.includes('Dodaj tačku B'));
    assert.ok(!html1.includes('vp-rp-prof-box') && !html1.includes('vp-acts') && !html1.includes('style='));

    // Glance with >= 2 waypoints & DEM: inline profile directly in Glance, NO bottom buttons, NO preserveAspectRatio="none"
    const htmlGlance = buildRoutePlanGlanceHtml(snapWithDem, { glove: false });
    assert.ok(htmlGlance.includes('data-vp-tool="route-plan"'));
    assert.ok(htmlGlance.includes('3.20 km') && htmlGlance.includes('~1h 22m'));
    assert.ok(htmlGlance.includes('+560 m') && htmlGlance.includes('\u2212190 m'));
    assert.ok(htmlGlance.includes('data-rp-svg="1"') && htmlGlance.includes('data-rp-compact="1"'));
    assert.ok(htmlGlance.includes('data-rp-polyline="1"'));
    assert.ok(htmlGlance.includes('preserveAspectRatio="xMidYMid meet"'));
    assert.ok(!htmlGlance.includes('preserveAspectRatio="none"'), 'SVG must never distort with preserveAspectRatio=none');
    assert.ok(!htmlGlance.includes('vp-acts') && !htmlGlance.includes('vp-rp-tools'), 'Glance must have ZERO bottom action buttons');
    assert.ok(!htmlGlance.includes('style=') && !/DEM Z\d/i.test(htmlGlance));

    // Glance without DEM: compact 1-line bar, 0 NaN, no empty SVG
    const snapNoDem = {
      ...snapWithDem,
      analysis: { ...snapWithDem.analysis, hasDem: false, gainM: null, lossM: null, minEleM: null, maxEleM: null, difficulty: null, samples: [] }
    };
    const htmlNoDem = buildRoutePlanGlanceHtml(snapNoDem, { glove: false });
    assert.ok(htmlNoDem.includes('Profil čeka offline DEM'));
    assert.ok(!htmlNoDem.includes('<svg') && !htmlNoDem.includes('NaN') && !htmlNoDem.includes('style='));

    // Deep: taller profile + all 9 existing actions, 0 inline styles, 0 preserveAspectRatio="none"
    const htmlDeep = buildRoutePlanDeepHtml(snapWithDem, { glove: false, clearArmed: false });
    assert.ok(htmlDeep.includes('data-rp-compact="0"') && htmlDeep.includes('data-rp-polyline="1"'));
    assert.ok(!htmlDeep.includes('preserveAspectRatio="none"') && !htmlDeep.includes('style='));
    for (const act of ['mode-toggle', 'pace', 'undo', 'reverse', 'return', 'clear', 'nav', 'save', 'gpx']) {
      assert.ok(htmlDeep.includes(`data-vp-rp="${act}"`), `Deep card must preserve action ${act}`);
    }
  } finally {
    setLangPref('auto');
  }

  // 3-row 2D g-glove D-pad grid for Route Planner Deep (2 + 4 + 3 = 9 buttons)
  const rpGrid = [
    { cx: 95, cy: 400 }, { cx: 265, cy: 400 },
    { cx: 55, cy: 520 }, { cx: 140, cy: 520 }, { cx: 225, cy: 520 }, { cx: 310, cy: 520 },
    { cx: 70, cy: 570 }, { cx: 185, cy: 570 }, { cx: 300, cy: 570 }
  ];
  const r0Wrap = computeSpatialGridStep(rpGrid, 1, 'right', 265);
  assert.equal(r0Wrap.nextIdx, 0);
  assert.equal(r0Wrap.rowCount, 3);
  const downFromPace = computeSpatialGridStep(rpGrid, 1, 'down', 265);
  assert.equal(downFromPace.nextIdx, 4, 'down from Pace (cx=265) lands on nearest Row 1 item (Krug cx=225 vs Očisti cx=310)');
  const downToRow2 = computeSpatialGridStep(rpGrid, downFromPace.nextIdx, 'down', downFromPace.nextAnchorX);
  assert.equal(downToRow2.nextIdx, 8, 'preserving anchorX=265 lands on GPX (cx=300) in Row 2');
});

test('route-plan mode-toggle: resolveNextRoutePlanMode deterministically unlocks busy trail -> offtrail & clears notice', async () => {
  const { buildRoutePlanDeepHtml } = await import('./js/ui/route-plan-views.js');
  const { setLangPref } = await import('./js/core/i18n.js');

  assert.equal(HikeMath.resolveNextRoutePlanMode('offtrail'), 'trail');
  assert.equal(HikeMath.resolveNextRoutePlanMode('trail'), 'offtrail');
  assert.equal(HikeMath.resolveNextRoutePlanMode(undefined), 'offtrail');

  const baseSnap = {
    active: true,
    mode: 'trail',
    paceId: 'std',
    savedState: 'idle',
    fallbackReason: 'busy',
    waypoints: [{ lat: 44.24, lng: 17.60 }, { lat: 44.252, lng: 17.618 }],
    segments: [{ distM: 1960, fallback: 'busy' }],
    projectedMarkers: [],
    analysis: {
      hasDem: true, totalDistM: 1960, gainM: 180, lossM: 40,
      minEleM: 610, maxEleM: 790, etaMs: 2400000,
      crux: { deg: 12 }, difficulty: { level: 2, code: 'K2', label: 'Umjereno' },
      trailPct: 0, offtrailPct: 100,
      samples: [
        { distM: 0, eleM: 610, slopePct: 5, slopeDeg: 3, slopeBand: 'up', lat: 44.24, lng: 17.60 },
        { distM: 1960, eleM: 790, slopePct: 9, slopeDeg: 5, slopeBand: 'up', lat: 44.252, lng: 17.618 }
      ]
    }
  };

  setLangPref('bs');
  try {
    const busyTrailHtml = buildRoutePlanDeepHtml(baseSnap, { glove: false, clearArmed: false });
    assert.ok(busyTrailHtml.includes('Po stazi'), 'Busy trail mode still shows Po stazi active');
    assert.ok(busyTrailHtml.includes('Ruter zauzet · prava linija'), 'Busy trail mode shows busy notice');

    // Clicking mode-toggle in busy trail mode MUST deterministically produce offtrail & clear notice
    const nextMode = HikeMath.resolveNextRoutePlanMode(baseSnap.mode);
    assert.equal(nextMode, 'offtrail');
    const offtrailHtml = buildRoutePlanDeepHtml({ ...baseSnap, mode: nextMode, fallbackReason: 'busy' }, { glove: false, clearArmed: false });
    assert.ok(offtrailHtml.includes('Prava linija'), 'Offtrail mode renders Prava linija');
    assert.ok(!offtrailHtml.includes('Ruter zauzet'), 'Offtrail mode must immediately clear Ruter zauzet notice');
    assert.ok(!offtrailHtml.includes('Offline · prava linija'), 'Offtrail mode must immediately clear Offline notice');
  } finally {
    setLangPref('auto');
  }
});

test('radius-present: buildRadiusPresentation, countMarkersInRadius & buildSpotlightPolygon', () => {
  assert.equal(HikeMath.formatRadiusHalfLabel(500), '250 m');
  assert.equal(HikeMath.formatRadiusHalfLabel(1000), '500 m');
  assert.equal(HikeMath.formatRadiusHalfLabel(2000), '1.0 km');
  assert.equal(HikeMath.formatRadiusHalfLabel(5000), '2.5 km');
  assert.equal(HikeMath.formatRadiusOriginLabel('manual'), 'Tačka na mapi');
  assert.equal(HikeMath.formatRadiusOriginLabel('gps'), 'Moj GPS');

  // Bosnian declension for 0, 1, 2, 4, 5, 11, 21 markers + Null-Island / NaN guard
  assert.equal(HikeMath.formatRadiusMarkerCount(0), '0 markera');
  assert.equal(HikeMath.formatRadiusMarkerCount(1), '1 marker');
  assert.equal(HikeMath.formatRadiusMarkerCount(2), '2 markera');
  assert.equal(HikeMath.formatRadiusMarkerCount(4), '4 markera');
  assert.equal(HikeMath.formatRadiusMarkerCount(5), '5 markera');
  assert.equal(HikeMath.formatRadiusMarkerCount(11), '11 markera');
  assert.equal(HikeMath.formatRadiusMarkerCount(21), '21 marker');

  const center = { lat: 44.2036, lng: 17.9077 };
  const sampleMarkers = [
    { lat: 44.2050, lon: 17.9080, name: 'Izvor' },
    { lat: 44.2085, lng: 17.9100, name: 'Vidikovac' },
    { lat: 44.2500, lon: 17.9500, name: 'Daleki vrh' },
    { lat: 0, lon: 0, name: 'Null Island' },
    { lat: NaN, lon: 17.9, name: 'Bad NaN' },
    null
  ];
  const zoneRes = HikeMath.countMarkersInRadius(center, 1000, sampleMarkers);
  assert.equal(zoneRes.count, 2);
  assert.equal(zoneRes.nearestName, 'Izvor');
  assert.ok(Number.isFinite(zoneRes.nearestDistM) && zoneRes.nearestDistM > 100 && zoneRes.nearestDistM < 250);
  assert.equal(HikeMath.countMarkersInRadius({ lat: 0, lng: 0 }, 1000, sampleMarkers).count, 0);

  // Spotlight GeoJSON: valid RFC 7946 Polygon with outer world ring + opposite-winding inner hole
  const ring = HikeMath.buildGeodesicCircleRing(center, 1000, 36);
  const spot = HikeMath.buildSpotlightPolygon(ring);
  assert.ok(spot && spot.type === 'Feature' && spot.geometry.type === 'Polygon');
  assert.equal(spot.geometry.coordinates.length, 2);
  assert.equal(spot.geometry.coordinates[0].length, 5);
  const signedArea = (r) => {
    let s = 0;
    for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
    return s * 0.5;
  };
  assert.ok(signedArea(spot.geometry.coordinates[0]) > 0, 'Outer world ring is CCW');
  assert.ok(signedArea(spot.geometry.coordinates[1]) < 0, 'Inner hole ring has opposite CW winding');
  assert.equal(HikeMath.buildSpotlightPolygon([]), null);
  assert.equal(HikeMath.buildSpotlightPolygon([[NaN, 44], [17, 44], [18, 45], [17, 44]]), null);

  // Glance vs Deep presentation with DEM
  const snapDem = {
    active: true,
    center,
    originMode: 'manual',
    radiusM: 1000,
    metrics: HikeMath.computeRadiusMetrics(1000),
    demStatus: 'ready',
    terrain: {
      validCount: 64, centerElevM: 472, minElevM: 298, maxElevM: 747, reliefSpanM: 449,
      highestPoint: { lat: 44.2126, lng: 17.9085, elevM: 747, azDeg: 4, cardinal: 'N', distM: 1000 }
    },
    markersInfo: zoneRes,
    markersInCount: zoneRes.count
  };
  const pres = HikeMath.buildRadiusPresentation(snapDem);
  assert.equal(pres.glanceHero, 'R 1.00 km · 3.14 km²');
  assert.equal(pres.glanceSub, 'Centar 472 m · Raspon 298–747 m');
  assert.equal(pres.deepHero, 'Radijus 1.00 km');
  assert.equal(pres.deepSub, 'Centar 472 m · Tačka na mapi');
  assert.equal(pres.areaBox.value, '3.14 km²');
  assert.equal(pres.areaBox.sub, 'Obim 6.28 km');
  assert.equal(pres.reliefBox.value, '298 – 747 m');
  assert.equal(pres.reliefBox.sub, '+275 / \u2212174 m');
  assert.equal(pres.zoneBox.value, '2 markera');
  assert.ok(pres.zoneBox.sub.startsWith('Najbliži '));
  assert.equal(pres.peakClickable, true);
  assert.equal(pres.peakText, '▲ Najviša · 747 m · 004° N · 1.00 km');

  // No-DEM & No-markers fallback: 0 NaN, clean Bosnian copy
  const presNoDem = HikeMath.buildRadiusPresentation({
    active: true, center, originMode: 'gps', radiusM: 2000,
    demStatus: 'nodem', terrain: null, markersInfo: { count: 0, nearestDistM: null }, markersInCount: 0
  });
  assert.equal(presNoDem.hasDem, false);
  assert.equal(presNoDem.reliefBox.value, '—');
  assert.equal(presNoDem.reliefBox.sub, 'Bez DEM-a');
  assert.equal(presNoDem.zoneBox.value, '0 markera');
  assert.equal(presNoDem.zoneBox.sub, 'Prazna zona');
  assert.equal(presNoDem.peakClickable, false);
  assert.equal(presNoDem.peakText, 'Najviša tačka · Bez DEM-a');
  assert.ok(!JSON.stringify(presNoDem).includes('NaN'));
});

test('radius-card-view: Glance/Deep HTML contract, zero forbidden copy/inline styles & 3-row 2D g-glove grid', async () => {
  const { buildRadiusCardHtml } = await import('./js/ui/radius-card-view.js');
  const { computeSpatialGridStep } = await import('./js/ui/glove-spatial-nav.js');
  const { setLangPref } = await import('./js/core/i18n.js');

  const center = { lat: 44.2036, lng: 17.9077 };
  const snapDem = {
    active: true,
    pickCenter: false,
    center,
    originMode: 'manual',
    hasGps: true,
    radiusM: 1000,
    metrics: HikeMath.computeRadiusMetrics(1000),
    demStatus: 'ready',
    terrain: {
      validCount: 64, centerElevM: 472, minElevM: 298, maxElevM: 747, reliefSpanM: 449,
      highestPoint: { lat: 44.2126, lng: 17.9085, elevM: 747, azDeg: 4, cardinal: 'N', distM: 1000 }
    },
    markersInfo: { count: 1, nearestDistM: 180, nearestName: 'Izvor' },
    markersInCount: 1
  };

  setLangPref('bs');
  try {
    // Glance: compact 2-line header, 0 bottom buttons, 0 badges, 0 inline styles, 0 DEM Z12 / Ručni
    const htmlGlance = buildRadiusCardHtml(snapDem, { expanded: false, copiedOn: false });
    assert.ok(htmlGlance.includes('data-vp-tool="radius"'));
    assert.ok(htmlGlance.includes('R 1.00 km · 3.14 km²'));
    assert.ok(htmlGlance.includes('Centar 472 m · Raspon 298–747 m'));
    assert.ok(!htmlGlance.includes('vp-rad-strip') && !htmlGlance.includes('vp-acts'));
    assert.ok(!htmlGlance.includes('style=') && !/DEM Z\d/i.test(htmlGlance) && !htmlGlance.includes('Ručni'));

    // Deep with DEM: 7 preset buttons, 3 boxes (POVRŠINA/RELJEF/U ZONI), clickable peak button, 4 bottom buttons, no Uklopi/×
    const htmlDeep = buildRadiusCardHtml(snapDem, { expanded: true, copiedOn: false });
    assert.ok(htmlDeep.includes('Radijus 1.00 km') && htmlDeep.includes('Centar 472 m · Tačka na mapi'));
    assert.ok(htmlDeep.includes('POVRŠINA') && htmlDeep.includes('Obim 6.28 km'));
    assert.ok(htmlDeep.includes('RELJEF') && htmlDeep.includes('+275 / \u2212174 m'));
    assert.ok(htmlDeep.includes('U ZONI') && htmlDeep.includes('1 marker'));
    assert.ok(htmlDeep.includes('<button type="button" class="vp-btn vp-rad-peak-btn" data-vp-rad="peak-info">'));
    for (const act of ['step-down', 'preset:500', 'preset:1000', 'preset:2000', 'preset:5000', 'preset:10000', 'step-up', 'peak-info', 'pick-center', 'gps', 'copy', 'clear']) {
      assert.ok(htmlDeep.includes(`data-vp-rad="${act}"`), `Deep card must include action ${act}`);
    }
    assert.ok(!htmlDeep.includes('Uklopi') && !htmlDeep.includes('DEM Z12') && !htmlDeep.includes('Ručni'));
    assert.ok(!htmlDeep.includes('O 6.28 km') && !htmlDeep.includes('style=') && !htmlDeep.includes('NaN'));

    // Deep without DEM: peak row is neutral non-button div, 0 NaN
    const htmlNoDem = buildRadiusCardHtml({ ...snapDem, demStatus: 'nodem', terrain: null, hasGps: false }, { expanded: true, copiedOn: true });
    assert.ok(!htmlNoDem.includes('data-vp-rad="peak-info"'));
    assert.ok(htmlNoDem.includes('Najviša tačka · Bez DEM-a'));
    assert.ok(htmlNoDem.includes('Kopirano ✓') && htmlNoDem.includes('data-vp-rad="gps" disabled'));
    assert.ok(!htmlNoDem.includes('NaN') && !htmlNoDem.includes('style='));
  } finally {
    setLangPref('auto');
  }

  // 3-row 2D g-glove D-pad grid for Radius Deep (Row 0: 7 strip btns, Row 1: 1 peak btn, Row 2: 4 action btns)
  const radGrid = [
    { cx: 36, cy: 360 }, { cx: 88, cy: 360 }, { cx: 140, cy: 360 }, { cx: 192, cy: 360 }, { cx: 244, cy: 360 }, { cx: 296, cy: 360 }, { cx: 348, cy: 360 },
    { cx: 192, cy: 480 },
    { cx: 56, cy: 530 }, { cx: 148, cy: 530 }, { cx: 240, cy: 530 }, { cx: 332, cy: 530 }
  ];
  const r0Wrap = computeSpatialGridStep(radGrid, 6, 'right', 348);
  assert.equal(r0Wrap.nextIdx, 0, 'Row 0 wraps right from + to −');
  assert.equal(r0Wrap.rowCount, 3);
  const downToPeak = computeSpatialGridStep(radGrid, 5, 'down', 296);
  assert.equal(downToPeak.nextIdx, 7, 'Down from Row 0 lands on full-width Peak row');
  const downToActions = computeSpatialGridStep(radGrid, downToPeak.nextIdx, 'down', downToPeak.nextAnchorX);
  assert.equal(downToActions.nextIdx, 11, 'Preserving anchorX=296 lands on Očisti (cx=332) or nearest Row 2 action');
  const r2Wrap = computeSpatialGridStep(radGrid, 8, 'left', 56);
  assert.equal(r2Wrap.nextIdx, 11, 'Row 2 wraps left from Novi centar to Očisti');
});

test('radius-sample: 3-phase adaptive DEM scan locks sharp 2228 m alpine summit on 10 km radius, rejects outside 2500 m peak, and guards partial/No-DEM', () => {
  const center = { lat: 43.6200, lng: 17.6000 };
  const radiusM = 10000;
  const shoulder = HikeMath.destinationPoint(center.lat, center.lng, 3690, 243);
  const summit = HikeMath.destinationPoint(center.lat, center.lng, 4100, 238);
  const valley = HikeMath.destinationPoint(center.lat, center.lng, 7500, 135);
  const outsidePeak = HikeMath.destinationPoint(center.lat, center.lng, 10800, 240);

  const elevAt = (lat, lng) => {
    const dSh = HikeMath.haversineApproxM(lat, lng, shoulder.lat, shoulder.lng);
    const dSum = HikeMath.haversineApproxM(lat, lng, summit.lat, summit.lng);
    const dVal = HikeMath.haversineApproxM(lat, lng, valley.lat, valley.lng);
    const dOut = HikeMath.haversineApproxM(lat, lng, outsidePeak.lat, outsidePeak.lng);
    const base = 1794 + 212 * Math.exp(-(dSh * dSh) / (2 * 950 * 950));
    const sumBump = 1794 + (2228 - 1794) * Math.exp(-(dSum * dSum) / (2 * 300 * 300));
    const outBump = 1794 + (2500 - 1794) * Math.exp(-(dOut * dOut) / (2 * 300 * 300));
    const valDip = (1794 - 195) * Math.exp(-(dVal * dVal) / (2 * 450 * 450));
    return Math.max(base, sumBump, outBump) - valDip;
  };

  // Phase 1: adaptive coarse Vogel grid
  const coarse = HikeMath.buildRadiusCoarseGrid(center, radiusM);
  assert.ok(coarse.points.length >= 500 && coarse.points.length <= 620, `Expected ~580 coarse points on 10km, got ${coarse.points.length}`);
  const p1 = coarse.points.map((p) => ({ ...p, elevM: elevAt(p.lat, p.lng) }));
  let acc = HikeMath.mergeRadiusExtrema(null, p1);

  // Phase 2: separated extrema + 5x5 local refinement
  const sep = HikeMath.pickSeparatedExtrema(p1, radiusM, coarse.coarseSpacingM);
  assert.ok(sep.highest.length >= 1 && sep.highest.length <= 6);
  assert.ok(sep.lowest.length >= 1 && sep.lowest.length <= 3);
  const p2Pts = HikeMath.buildLocalRefinementGrid(center, radiusM, sep.highest.concat(sep.lowest), coarse.phase2HalfSpanM);
  assert.ok(p2Pts.length > 0);
  const p2 = p2Pts.map((p) => ({ ...p, elevM: elevAt(p.lat, p.lng) }));
  acc = HikeMath.mergeRadiusExtrema(acc, p2);

  // Phase 3: 7x7 micro summit/valley lock
  const p3Pts = HikeMath.buildSummitLockGrid(center, radiusM, { highest: acc.highestPoint, lowest: acc.lowestPoint }, coarse.phase3StepM);
  assert.ok(p3Pts.length > 0);
  const p3 = p3Pts.map((p) => ({ ...p, elevM: elevAt(p.lat, p.lng) }));
  acc = HikeMath.mergeRadiusExtrema(acc, p3);

  // Every single sampled point across all 3 phases must strictly satisfy distM <= radiusM
  for (const pt of coarse.points.concat(p2Pts, p3Pts)) {
    const d = HikeMath.haversineApproxM(center.lat, center.lng, pt.lat, pt.lng);
    assert.ok(Number.isFinite(d) && d <= radiusM + 1e-6, `Sampled point leaked outside radius: ${d} m`);
  }

  const terrain = HikeMath.finalizeRadiusTerrain(acc);
  assert.ok(terrain && terrain.validCount === p1.length + p2.length + p3.length);
  assert.ok(terrain.maxElevM >= 2218 && terrain.maxElevM <= 2228.5, `Expected summit lock >= 2218 m (<= 10 m error vs 2228 m), got ${terrain.maxElevM}`);
  const horizErrM = HikeMath.haversineApproxM(terrain.highestPoint.lat, terrain.highestPoint.lng, summit.lat, summit.lng);
  assert.ok(horizErrM <= 60, `Expected horizontal error <= 60 m, got ${horizErrM.toFixed(1)} m`);
  assert.ok(terrain.minElevM >= 194.5 && terrain.minElevM <= 215, `Expected valley near 195 m, got ${terrain.minElevM}`);
  assert.ok(terrain.minElevM <= terrain.centerElevM && terrain.centerElevM <= terrain.maxElevM, 'Must satisfy minElev <= centerElev <= maxElev');

  // Partial null / NaN guard: missing tiles must never coerce to 0 m or NaN
  const partialSamples = p1.map((pt, i) => ({
    ...pt,
    elevM: i === 0 ? 1794 : (i % 3 === 0 ? null : (i % 5 === 0 ? NaN : 1650 + (i % 40) * 5))
  }));
  const partialTerrain = HikeMath.finalizeRadiusTerrain(HikeMath.mergeRadiusExtrema(null, partialSamples));
  assert.ok(partialTerrain && partialTerrain.minElevM >= 1650 && partialTerrain.maxElevM <= 1850);
  assert.ok(!JSON.stringify(partialTerrain).includes('NaN'));

  // All-null (No-DEM) guard: clean null result, zero 0 m / NaN
  const noDemAcc = HikeMath.mergeRadiusExtrema(null, coarse.points.map((p) => ({ ...p, elevM: null })));
  assert.equal(noDemAcc.validCount, 0);
  assert.equal(HikeMath.finalizeRadiusTerrain(noDemAcc), null);
});

test('radius-sample & radius-present: known-peak fusion upgrades Z12 DEM max to exact summit elevation, truncates long names, rejects outside peaks, and supports No-DEM + known peak', async () => {
  const { buildRadiusCardHtml } = await import('./js/ui/radius-card-view.js');
  // 1) parsePeakElevationM edge cases
  assert.equal(HikeMath.parsePeakElevationM(2228), 2228);
  assert.equal(HikeMath.parsePeakElevationM('2228 m'), 2228);
  assert.equal(HikeMath.parsePeakElevationM('2228.5 m n.v.'), 2228.5);
  assert.equal(HikeMath.parsePeakElevationM('2228.0'), 2228);
  assert.equal(HikeMath.parsePeakElevationM(0), null);
  assert.equal(HikeMath.parsePeakElevationM(-12), null);
  assert.equal(HikeMath.parsePeakElevationM(9000), null);
  assert.equal(HikeMath.parsePeakElevationM(null), null);
  assert.equal(HikeMath.parsePeakElevationM(undefined), null);
  assert.equal(HikeMath.parsePeakElevationM(true), null);
  assert.equal(HikeMath.parsePeakElevationM(''), null);
  assert.equal(HikeMath.parsePeakElevationM('abc'), null);

  // 2) Čvrsnica fusion: DEM max 2198 m + Pločno 2228 m inside 10 km + outside 2500 m at 10.8 km
  const center = { lat: 43.6200, lng: 17.6000 };
  const outsidePeak = HikeMath.destinationPoint(center.lat, center.lng, 10800, 240);
  const demTerrain = {
    centerElevM: 1794,
    minElevM: 195,
    maxElevM: 2198,
    reliefSpanM: 2003,
    deltaToMaxM: 404,
    highestPoint: { lat: 43.6001, lng: 17.5648, elevM: 2198, distM: 3610, azDeg: 232, cardinal: 'SW' },
    lowestPoint: { lat: 43.5720, lng: 17.6650, elevM: 195, distM: 7500, azDeg: 135, cardinal: 'SE' },
    validCount: 720
  };
  const fused = HikeMath.mergeKnownPeaksIntoTerrain(demTerrain, center, 10000, [
    { lat: 43.5994, lon: 17.5642, elevM: 2228, name: 'Pločno' },
    { lat: 43.6295, lon: 17.6197, elevM: 2118, name: 'Veliki Vilinac' },
    { lat: outsidePeak.lat, lon: outsidePeak.lng, elevM: 2500, name: 'Vanjski 2500' }
  ]);
  assert.equal(fused.maxElevM, 2228);
  assert.equal(fused.minElevM, 195);
  assert.equal(fused.reliefSpanM, 2033);
  assert.equal(fused.deltaToMaxM, 434);
  assert.equal(fused.highestPoint.name, 'Pločno');
  assert.equal(fused.highestPoint.source, 'map');
  assert.equal(fused.highestPoint.elevM, 2228);
  assert.equal(fused.highestPoint.lng, 17.5642);
  assert.equal(fused.highestPoint.lon, 17.5642);
  assert.equal(fused.peak.name, 'Pločno');

  const presFused = HikeMath.buildRadiusPresentation({
    center, radiusM: 10000, originMode: 'manual', demStatus: 'dem', terrain: fused,
    markersInfo: { count: 0, nearestDistM: null, nearestName: null }
  });
  assert.equal(presFused.hasDem, true);
  assert.equal(presFused.peakClickable, true);
  assert.equal(presFused.peakMapLabel, '2228 m');
  assert.ok(presFused.glanceSub.includes('195–2228 m'), `Glance sub must include fused max 2228 m: ${presFused.glanceSub}`);
  assert.ok(presFused.reliefBox.value === '195 – 2228 m');
  assert.ok(presFused.peakText.startsWith('▲ Pločno · 2228 m · '), `Unexpected peakText: ${presFused.peakText}`);

  // 3) Long 28-char peak name truncates cleanly to <= 16 chars with ellipsis without losing elevation/distance
  const longLine = HikeMath.formatRadiusPeakLine({
    lat: 43.5994, lng: 17.5642, elevM: 2228, azDeg: 231, cardinal: 'SW', distM: 3650,
    name: 'Vrlo Dugacki Planinski Vrhic'
  });
  assert.ok(longLine.startsWith('▲ Vrlo Dugacki Pl… · 2228 m · 231° SW · 3.65 km'), `Unexpected truncated peak line: ${longLine}`);

  // 4) No peaks in circle (or only lower than DEM max) keeps DEM highestPoint with source='dem' and '▲ Najviša'
  const demKept = HikeMath.mergeKnownPeaksIntoTerrain(demTerrain, center, 10000, [
    { lat: 43.6295, lon: 17.6197, elevM: 2118, name: 'Veliki Vilinac' },
    { lat: outsidePeak.lat, lon: outsidePeak.lng, elevM: 2500, name: 'Vanjski 2500' }
  ]);
  assert.equal(demKept.maxElevM, 2198);
  assert.equal(demKept.highestPoint.source, 'dem');
  assert.equal(demKept.highestPoint.name, '');
  assert.ok(HikeMath.formatRadiusPeakLine(demKept.highestPoint).startsWith('▲ Najviša · 2198 m · '));

  // 5) No-DEM + known peak inside circle: RELJEF stays '— / Bez DEM-a' (0 NaN), while peak bar & button work
  const noDemFused = HikeMath.mergeKnownPeaksIntoTerrain(null, center, 10000, [
    { lat: 43.5994, lon: 17.5642, elevM: 2228, name: 'Pločno' }
  ]);
  assert.equal(noDemFused.validCount, 0);
  assert.equal(noDemFused.minElevM, null);
  assert.equal(noDemFused.maxElevM, null);
  assert.equal(noDemFused.highestPoint.elevM, 2228);
  const presNoDem = HikeMath.buildRadiusPresentation({
    center, radiusM: 10000, originMode: 'manual', demStatus: 'offline-missing', terrain: noDemFused,
    markersInfo: { count: 0, nearestDistM: null, nearestName: null }
  });
  assert.equal(presNoDem.hasDem, false);
  assert.equal(presNoDem.reliefBox.value, '—');
  assert.equal(presNoDem.reliefBox.sub, 'Bez DEM-a');
  assert.equal(presNoDem.peakClickable, true);
  assert.equal(presNoDem.peakMapLabel, '2228 m');
  assert.ok(presNoDem.peakText.startsWith('▲ Pločno · 2228 m · '));
  assert.ok(!JSON.stringify(presNoDem).includes('NaN'));
  const { setLangPref } = await import('./js/core/i18n.js');
  setLangPref('bs');
  try {
    const htmlNoDemPeak = buildRadiusCardHtml({
      center, radiusM: 10000, originMode: 'manual', demStatus: 'offline-missing', terrain: noDemFused,
      markersInfo: { count: 0, nearestDistM: null, nearestName: null }, hasGps: false
    }, { expanded: true, copiedOn: false });
    assert.ok(htmlNoDemPeak.includes('data-vp-rad="peak-info"'));
    assert.ok(htmlNoDemPeak.includes('▲ Pločno · 2228 m'));
    assert.ok(htmlNoDemPeak.includes('Bez DEM-a') && !htmlNoDemPeak.includes('NaN'));
  } finally {
    setLangPref('auto');
  }
});

test('measure-present: Bosnian point declension, Glance vs Deep zero-duplication copy, Polygon, No-DEM & typographic minus (0 DEM Z*, 0 NaN)', () => {
  // 1) Bosnian declension: 0/1/2-4/5+/11-14/21/22
  assert.equal(HikeMath.formatMeasurePointsCount(0), '0 tačaka');
  assert.equal(HikeMath.formatMeasurePointsCount(1), '1 tačka');
  assert.equal(HikeMath.formatMeasurePointsCount(2), '2 tačke');
  assert.equal(HikeMath.formatMeasurePointsCount(4), '4 tačke');
  assert.equal(HikeMath.formatMeasurePointsCount(5), '5 tačaka');
  assert.equal(HikeMath.formatMeasurePointsCount(11), '11 tačaka');
  assert.equal(HikeMath.formatMeasurePointsCount(12), '12 tačaka');
  assert.equal(HikeMath.formatMeasurePointsCount(14), '14 tačaka');
  assert.equal(HikeMath.formatMeasurePointsCount(21), '21 tačka');
  assert.equal(HikeMath.formatMeasurePointsCount(22), '22 tačke');

  // 2) Standby (0 pts) & 1-point
  const p0 = HikeMath.buildMeasurePresentation({ active: true, points: [] });
  assert.equal(p0.stage, 'standby');
  assert.equal(p0.canExpand, false);
  assert.equal(p0.glanceHero, 'Mjerenje');
  assert.equal(p0.glanceSub, 'Dodirni kartu za prvu tačku');
  const p1 = HikeMath.buildMeasurePresentation({ active: true, points: [{ lat: 44.2, lng: 17.9 }] });
  assert.equal(p1.stage, 'one-point');
  assert.equal(p1.canExpand, false);
  assert.equal(p1.glanceSub, 'Dodaj drugu tačku');

  // 3) Line mode with DEM — exact getMeasureSnapshot() schema (6.92 km, 3D 7.10 km, +569 / -855, net -286, max 45%, avg 21%, ~2h 32m)
  const snapDem = {
    active: true,
    areaMode: false,
    points: [{ lat: 44.2, lng: 17.9 }, { lat: 44.25, lng: 17.96 }],
    polyline: { dist2DM: 6920, count: 2, segments: [6920] },
    profile: {
      hasDem: true, validCount: 30, minElevM: 342, maxElevM: 914,
      gainM: 569, lossM: 855, netElevM: -286,
      dist3DM: 7100, maxGradePct: 45, avgGradePct: 21
    },
    toblerMin: 152,
    demStatus: 'dem'
  };
  const presDem = HikeMath.buildMeasurePresentation(snapDem);
  assert.equal(presDem.canExpand, true);
  assert.equal(presDem.hasDem, true);
  assert.equal(presDem.glanceHero, '6.92 km · ~2h 32m');
  assert.equal(presDem.glanceSub, '+569 m · \u2212855 m · 2 tačke');
  assert.equal(presDem.deepHero, 'Mjerenje · 6.92 km');
  assert.equal(presDem.deepSub, '3D 7.10 km · 2 tačke');
  assert.equal(presDem.profileIdleHeader, '342 – 914 m');
  assert.deepEqual(presDem.boxes.relief, { label: 'RELJEF', value: '+569 m', sub: '\u2212855 m' });
  assert.deepEqual(presDem.boxes.slope, { label: 'NAGIB', value: 'Maks 45%', sub: 'Prosjek 21%' });
  assert.deepEqual(presDem.boxes.time, { label: 'VRIJEME', value: '~2h 32m', sub: 'Neto \u2212286 m' });
  assert.ok(!/DEM Z\d|↗|↘|↑/.test(JSON.stringify(presDem)));

  // 3b) When 3D === 2D, Deep sub omits redundant 3D label
  const snapFlat3D = { ...snapDem, profile: { ...snapDem.profile, dist3DM: 6920 } };
  assert.equal(HikeMath.buildMeasurePresentation(snapFlat3D).deepSub, '2 tačke');

  // 4) Polygon mode (3 points)
  const snapPoly = {
    ...snapDem,
    areaMode: true,
    points: [{ lat: 44.2, lng: 17.9 }, { lat: 44.21, lng: 17.91 }, { lat: 44.2, lng: 17.92 }],
    polygon: { areaM2: 142000, areaText: '14.2 ha', perimeterM: 6920, perimeterText: '6.92 km', selfIntersects: false }
  };
  const presPoly = HikeMath.buildMeasurePresentation(snapPoly);
  assert.equal(presPoly.mode, 'area');
  assert.equal(presPoly.glanceHero, '14.2 ha · 6.92 km');
  assert.equal(presPoly.glanceSub, '+569 m · \u2212855 m · 3 tačke');
  assert.equal(presPoly.deepHero, 'Poligon · 14.2 ha');
  assert.equal(presPoly.deepSub, 'Obim 6.92 km · 3 tačke');

  // 5) Offline No-DEM: clean flat Tobler ETA + 'Ravna staza', 0 NaN
  const snapNoDem = {
    active: true,
    areaMode: false,
    points: [{ lat: 44.2, lng: 17.9 }, { lat: 44.25, lng: 17.96 }],
    polyline: { dist2DM: 6920, count: 2, segments: [6920] },
    profile: { hasDem: false, validCount: 0, minElevM: null, maxElevM: null },
    demStatus: 'missing'
  };
  const presNoDem = HikeMath.buildMeasurePresentation(snapNoDem);
  assert.equal(presNoDem.hasDem, false);
  assert.equal(presNoDem.glanceHero, '6.92 km');
  assert.equal(presNoDem.glanceSub, '2 tačke · Bez DEM-a');
  assert.equal(presNoDem.deepSub, '2 tačke · Bez DEM-a');
  assert.equal(presNoDem.profileIdleHeader, 'Profil čeka offline DEM');
  assert.deepEqual(presNoDem.boxes.relief, { label: 'RELJEF', value: '—', sub: 'Bez DEM-a' });
  assert.deepEqual(presNoDem.boxes.slope, { label: 'NAGIB', value: '—', sub: 'Bez DEM-a' });
  assert.equal(presNoDem.boxes.time.sub, 'Ravna staza');
  assert.match(presNoDem.boxes.time.value, /^~\d+h \d{2}m$/);
  assert.ok(!JSON.stringify(presNoDem).includes('NaN'));

  // 6) Zero gain / zero loss / zero net formatting: strictly '0 m' (never '-0 m' or '+0 m')
  const snapZeroLoss = {
    ...snapDem,
    polyline: { dist2DM: 243, count: 2, segments: [243] },
    toblerMin: 5,
    profile: { ...snapDem.profile, gainM: 30, lossM: 0, netElevM: 30 }
  };
  const presZeroLoss = HikeMath.buildMeasurePresentation(snapZeroLoss);
  assert.equal(presZeroLoss.glanceHero, '243 m · ~5 min');
  assert.equal(presZeroLoss.glanceSub, '+30 m · 0 m · 2 tačke');
  assert.deepEqual(presZeroLoss.boxes.relief, { label: 'RELJEF', value: '+30 m', sub: '0 m' });
  const copyZeroLoss = HikeMath.formatMeasureSummaryCopyText(snapZeroLoss);
  assert.ok(copyZeroLoss.includes('+30 m / 0 m') && !copyZeroLoss.includes('\u22120 m') && !copyZeroLoss.includes('-0 m'));

  const snapAllZero = {
    ...snapDem,
    profile: { ...snapDem.profile, gainM: 0, lossM: 0, netElevM: -0.2 }
  };
  const presAllZero = HikeMath.buildMeasurePresentation(snapAllZero);
  assert.equal(presAllZero.glanceSub, '0 m · 0 m · 2 tačke');
  assert.deepEqual(presAllZero.boxes.relief, { label: 'RELJEF', value: '0 m', sub: '0 m' });
  assert.equal(presAllZero.boxes.time.sub, 'Neto 0 m');
  const allZeroJson = JSON.stringify(presAllZero) + HikeMath.formatMeasureSummaryCopyText(snapAllZero);
  assert.ok(!allZeroJson.includes('\u22120 m') && !allZeroJson.includes('-0 m') && !allZeroJson.includes('+0 m'));

  // 7) Summary copy text: clean, no DEM Zxx, typographic minus
  const copyTxt = HikeMath.formatMeasureSummaryCopyText(snapDem);
  assert.ok(copyTxt.includes('Mjerenje · 6.92 km') && copyTxt.includes('\u2212855 m') && !/DEM Z\d/i.test(copyTxt));
  assert.equal(HikeMath.formatMeasureSummaryCopyText(null), '');
});

test('measure-profile-svg, measure-card HTML contract & 2D glove-spatial-nav: inline Glance profile, 0px sync, #vp-meas-prof-grad, 0 -0%, 0 DEM badge/header undo/inline styles & 4-btn D-pad', async () => {
  const { buildMeasureProfileSvg, formatMeasureProfileReadout } = await import('./js/ui/measure-profile-svg.js');
  const { buildMeasureCardHtml } = await import('./js/ui/measure-card.js');
  const { computeSpatialGridStep } = await import('./js/ui/glove-spatial-nav.js');

  // Readout 0% sign hygiene: never '-0%' or '+0%'
  assert.equal(formatMeasureProfileReadout({ distM: 420, elevM: 615, slopePct: -0.3 }), '420 m · 615 m · 0%');
  assert.equal(formatMeasureProfileReadout({ distM: 420, elevM: 615, slopePct: -0 }), '420 m · 615 m · 0%');
  assert.equal(formatMeasureProfileReadout({ distM: 420, elevM: 615, slopePct: 0.2 }), '420 m · 615 m · 0%');
  assert.equal(formatMeasureProfileReadout({ distM: 1250, elevM: 810, slopePct: -9 }), '1.3 km · 810 m · \u22129%');

  const samples = [
    { distM: 0, elevM: 342, lat: 44.2, lng: 17.9 },
    { distM: 1200, elevM: 610, lat: 44.21, lng: 17.91 },
    { distM: 2800, elevM: 914, lat: 44.22, lng: 17.92 },
    { distM: 4900, elevM: 720, lat: 44.24, lng: 17.94 },
    { distM: 6920, elevM: 628, lat: 44.25, lng: 17.96 }
  ];
  const snap = {
    active: true,
    areaMode: false,
    points: [{ lat: 44.2, lng: 17.9 }, { lat: 44.25, lng: 17.96 }],
    polyline: { dist2DM: 6920, count: 2, segments: [6920] },
    samples,
    profile: {
      hasDem: true, validCount: 5, minElevM: 342, maxElevM: 914,
      gainM: 572, lossM: 286, netElevM: 286,
      dist3DM: 7050, maxGradePct: 24, avgGradePct: 12
    },
    toblerMin: 145,
    demStatus: 'dem'
  };

  // SVG profile contract: 1:1 5-band slope gradient + fade mask with unique vp-meas-* IDs, 0 collision with Route Plan, 0 inline styles
  const svgGlance = buildMeasureProfileSvg(samples, { compact: true, glove: false });
  assert.ok(svgGlance.includes('vp-m-svg-glance') && svgGlance.includes('viewBox="0 0 340 64"'));
  assert.ok(svgGlance.includes('id="vp-meas-slope-grad"') && svgGlance.includes('gradientUnits="userSpaceOnUse"'));
  assert.ok(svgGlance.includes('id="vp-meas-prof-grad"') && svgGlance.includes('id="vp-meas-prof-mask"'));
  assert.ok(svgGlance.includes('fill="url(#vp-meas-slope-grad)" mask="url(#vp-meas-prof-mask)"'));
  assert.ok(svgGlance.includes('data-vp-prof-line="1"') && svgGlance.includes('stroke="url(#vp-meas-slope-grad)"'));
  assert.ok(svgGlance.includes('vp-m-fade-top') && svgGlance.includes('vp-m-fade-bot'));
  assert.ok(!svgGlance.includes('vpRp') && !svgGlance.includes('vp-rp-'));
  assert.ok(svgGlance.includes('preserveAspectRatio="xMidYMid meet"') && !svgGlance.includes('preserveAspectRatio="none"'));
  assert.ok(!svgGlance.includes('style=') && !svgGlance.includes('Prevlači profil'));

  // Varied terrain (steep up +20%, mod up +8%, flat 0%, mod down -8%, steep down -20%) emits all 5 Route Plan slope bands
  const variedSamples = [];
  let vEle = 400;
  for (let i = 0; i <= 25; i++) {
    const distM = i * 100;
    if (i > 0) {
      if (i <= 5) vEle += 20;       // +20% -> steep-up
      else if (i <= 10) vEle += 8;  // +8%  -> up
      else if (i <= 15) vEle += 0;  // 0%   -> flat
      else if (i <= 20) vEle -= 8;  // -8%  -> down
      else vEle -= 20;              // -20% -> steep-down
    }
    variedSamples.push({ distM, elevM: vEle, lat: 44.2 + i * 0.001, lng: 17.9 });
  }
  const svgVaried = buildMeasureProfileSvg(variedSamples, { compact: false, glove: false });
  assert.ok(svgVaried.includes('vp-m-st-steep-up'), 'expected steep-up stop');
  assert.ok(svgVaried.includes('vp-m-st-up'), 'expected up stop');
  assert.ok(svgVaried.includes('vp-m-st-flat'), 'expected flat stop');
  assert.ok(svgVaried.includes('vp-m-st-down'), 'expected down stop');
  assert.ok(svgVaried.includes('vp-m-st-steep-down'), 'expected steep-down stop');
  assert.ok(!svgVaried.includes('vpRp') && !svgVaried.includes('NaN'));

  // Flat terrain stays valid with flat green stops and userSpaceOnUse gradient (never invisible)
  const flatSamples = [
    { distM: 0, elevM: 500, lat: 44.2, lng: 17.9 },
    { distM: 500, elevM: 500, lat: 44.205, lng: 17.9 },
    { distM: 1000, elevM: 500, lat: 44.21, lng: 17.9 }
  ];
  const svgFlat = buildMeasureProfileSvg(flatSamples, { compact: true, glove: false });
  assert.ok(svgFlat.includes('vp-m-st-flat') && svgFlat.includes('gradientUnits="userSpaceOnUse"') && !svgFlat.includes('NaN'));

  const { setLangPref } = await import('./js/core/i18n.js');
  setLangPref('bs');
  try {
    // 0-1 point standby: compact 2-line Glance without profile (no .style.display)
    const htmlStandby0 = buildMeasureCardHtml({ active: true, points: [] }, { expanded: false });
    const htmlStandby1 = buildMeasureCardHtml({ active: true, points: [{ lat: 44.2, lng: 17.9 }] }, { expanded: false });
    assert.ok(htmlStandby0.includes('data-vp-prof="0"') && !htmlStandby0.includes('<svg') && !htmlStandby0.includes('style='));
    assert.ok(htmlStandby1.includes('data-vp-prof="0"') && !htmlStandby1.includes('<svg') && !htmlStandby1.includes('style='));

    // 2+ pts Glance card: header + SINGLE inline profile (compact), 0 boxes, 0 bottom buttons, 0 DEM badge, 0 header undo
    const htmlGlance = buildMeasureCardHtml(snap, { expanded: false, copiedOn: false, glove: false });
    assert.ok(htmlGlance.includes('data-vp-tool="measure"') && htmlGlance.includes('data-vp-prof="1"'));
    assert.ok(htmlGlance.includes('6.92 km · ~2h 25m') && htmlGlance.includes('vp-m-prof-glance'));
    assert.equal((htmlGlance.match(/id="vp-meas-slope-grad"/g) || []).length, 1);
    assert.equal((htmlGlance.match(/id="vp-meas-prof-grad"/g) || []).length, 1);
    assert.equal((htmlGlance.match(/id="vp-meas-prof-mask"/g) || []).length, 1);
    assert.ok(!htmlGlance.includes('vp-body') && !htmlGlance.includes('vp-acts') && !htmlGlance.includes('RELJEF'));
    assert.ok(!htmlGlance.includes('vp-badge') && !htmlGlance.includes('vp-head-undo') && !htmlGlance.includes('style='));

    // 2+ pts Glance offline No-DEM: compact 1-line strip in Glance, 0 SVG, 0 NaN
    const htmlGlanceNoDem = buildMeasureCardHtml({ ...snap, samples: [], profile: { hasDem: false, validCount: 0, minElevM: null, maxElevM: null } }, { expanded: false, glove: false });
    assert.ok(htmlGlanceNoDem.includes('Profil čeka offline DEM') && !htmlGlanceNoDem.includes('<svg') && !htmlGlanceNoDem.includes('vp-body'));

    // Deep card (2 pts): SINGLE profile slot (0 duplication) + 3 boxes + exact 4 buttons, Površina disabled (<3 pts), 0 vp-m-bridge, 0 DEM Z*
    const htmlDeep2 = buildMeasureCardHtml(snap, { expanded: true, copiedOn: true, glove: false });
    assert.equal((htmlDeep2.match(/id="vp-meas-slope-grad"/g) || []).length, 1);
    assert.equal((htmlDeep2.match(/id="vp-meas-prof-grad"/g) || []).length, 1);
    assert.equal((htmlDeep2.match(/id="vp-meas-prof-mask"/g) || []).length, 1);
    assert.equal((htmlDeep2.match(/data-vp-prof-box="1"/g) || []).length, 1);
    assert.ok(htmlDeep2.includes('vp-m-prof-deep') && htmlDeep2.includes('342 – 914 m'));
    assert.ok(htmlDeep2.includes('RELJEF') && htmlDeep2.includes('NAGIB') && htmlDeep2.includes('VRIJEME'));
    assert.ok(htmlDeep2.includes('data-vp-msr="undo"'));
    assert.ok(htmlDeep2.includes('data-vp-msr="toggle-area" aria-pressed="false" disabled'));
    assert.ok(htmlDeep2.includes('data-vp-msr="clear"'));
    assert.ok(htmlDeep2.includes('data-vp-msr="copy"') && htmlDeep2.includes('Kopirano ✓'));
    assert.ok(!htmlDeep2.includes('vp-m-bridge') && !htmlDeep2.includes('to-route'));
    assert.ok(!htmlDeep2.includes('vp-badge') && !htmlDeep2.includes('vp-head-undo') && !htmlDeep2.includes('Prevlači profil'));
    assert.ok(!htmlDeep2.includes('preserveAspectRatio="none"') && !htmlDeep2.includes('style=') && !/DEM Z\d/i.test(htmlDeep2));

    // Deep card offline No-DEM: 1-line strip, 0 SVG, 0 NaN
    const htmlNoDem = buildMeasureCardHtml({ ...snap, samples: [], profile: { hasDem: false, validCount: 0, minElevM: null, maxElevM: null } }, { expanded: true, glove: false });
    assert.ok(htmlNoDem.includes('Profil čeka offline DEM') && !htmlNoDem.includes('vp-meas-slope-grad') && !htmlNoDem.includes('vp-meas-prof-grad') && !htmlNoDem.includes('NaN'));
  } finally {
    setLangPref('auto');
  }

  // 1-row 4-button g-glove D-pad containment for Measure Deep
  const msrRow = [{ cx: 52, cy: 590 }, { cx: 142, cy: 590 }, { cx: 232, cy: 590 }, { cx: 322, cy: 590 }];
  assert.equal(computeSpatialGridStep(msrRow, 0, 'right', null).nextIdx, 1);
  assert.equal(computeSpatialGridStep(msrRow, 3, 'right', 322).nextIdx, 0);
  assert.equal(computeSpatialGridStep(msrRow, 0, 'left', 52).nextIdx, 3);
  assert.equal(computeSpatialGridStep(msrRow, 2, 'up', 232).nextIdx, 2);
  assert.equal(computeSpatialGridStep(msrRow, 2, 'down', 232).nextIdx, 2);
});

test('Horizon Korak A1: strict 1:1 optical ratio (pxPerDegY === pxPerDegX) across 1.0x..4.0x zoom and half/full canvas heights', () => {
  assert.deepEqual(HikeMath.calcHorizonZoomFov(undefined, 1), { zoom: 1, fovDeg: 56 });
  assert.deepEqual(HikeMath.calcHorizonZoomFov(56, 2.4), { zoom: 2.4, fovDeg: 23.33 });
  assert.deepEqual(HikeMath.calcHorizonZoomFov(56, 2.8), { zoom: 2.8, fovDeg: 20 });
  assert.deepEqual(HikeMath.calcHorizonZoomFov(56, 4), { zoom: 4, fovDeg: 14 });

  const flatProf = { numRays: 360, skyline: new Float32Array(360).fill(3), maxAngle: 3 };
  const fovs = [56, 23.33, 20, 14];
  const widths = [390, 844];
  const heights = [300, 844];
  const topPad = 30, botPad = 14;
  for (const fov of fovs) {
    for (const W of widths) {
      for (const H of heights) {
        const pr = HikeMath.calcHorizonPitchRange(flatProf, 120, fov, W, H, 0);
        const pxPerDegX = W / fov;
        const plotH = Math.max(40, H - topPad - botPad);
        const pxPerDegY = plotH / pr.pSpan;
        assert.ok(Math.abs(pxPerDegY - pxPerDegX) < 1e-6, `Expected 1:1 ratio for fov=${fov} W=${W} H=${H}: X=${pxPerDegX} Y=${pxPerDegY}`);
        assert.ok(Math.abs(pr.pxPerDeg - pxPerDegX) < 1e-6);
      }
    }
  }
});

test('Horizon Korak A1: layoutHorizonLabels and buildHorizonVisibleList honor narrow optical FOV (23.33 deg and 14 deg) with 0 drift', () => {
  const W = 390, H = 300;
  for (const fov of [23.33, 14]) {
    const viewAz = 100;
    const dAz = fov * 0.25; // should land strictly at 75% of canvas width
    const targets = [
      { name: 'Lisac', eleM: 1348, azDeg: viewAz + dAz, elevAngleDeg: 5.5, anchorAngleDeg: 5.5, distM: 7500, visible: true, score: 1900, depthBand: 1 },
      { name: 'OutOfFovPeak', eleM: 1500, azDeg: viewAz + fov * 0.65, elevAngleDeg: 4.0, anchorAngleDeg: 4.0, distM: 12000, visible: true, score: 1800, depthBand: 2 }
    ];
    const pr = HikeMath.calcHorizonPitchRange(null, viewAz, fov, W, H, 0);
    const res = HikeMath.layoutHorizonLabels(targets, viewAz, fov, W, H, pr.pMin, pr.pMax);
    assert.equal(res.placed.length, 1);
    const expectedX = W * 0.5 + (dAz / fov) * W;
    assert.ok(Math.abs(res.placed[0].x - expectedX) < 1e-6, `fov=${fov}: expected x=${expectedX}, got ${res.placed[0].x}`);
    assert.equal(res.placed[0].pillH, 20);

    const vl = HikeMath.buildHorizonVisibleList(targets, viewAz, fov);
    assert.equal(vl.totalCount, 2);
    assert.equal(vl.inViewCount, 1);
    assert.equal(vl.inView[0].name, 'Lisac');
  }
  // Wide desktop canvas uses synced pillH = 23 and zero overlaps across dense summits
  const dense = [];
  for (let i = 0; i < 12; i++) {
    dense.push({
      name: 'Vrh Planine ' + i, eleM: 1400 + i * 25, azDeg: 100 + (i - 5.5) * 1.1,
      elevAngleDeg: 4 + (i % 3) * 0.6, anchorAngleDeg: 4 + (i % 3) * 0.6,
      distM: 10000 + i * 500, visible: true, score: 2000 - i * 10, depthBand: 2
    });
  }
  const prWide = HikeMath.calcHorizonPitchRange(null, 100, 23.33, 960, 420, 0);
  const layWide = HikeMath.layoutHorizonLabels(dense, 100, 23.33, 960, 420, prWide.pMin, prWide.pMax);
  assert.ok(layWide.placed.length >= 6);
  for (let i = 0; i < layWide.placed.length; i++) {
    assert.equal(layWide.placed[i].pillH, 23);
    for (let j = i + 1; j < layWide.placed.length; j++) {
      const a = layWide.placed[i], b = layWide.placed[j];
      const overlap = Math.abs(a.lx - b.lx) < (a.halfW + b.halfW + 8) && Math.abs(a.ly - b.ly) < 24;
      assert.equal(overlap, false, `Unexpected label collision between ${a.name} and ${b.name}`);
    }
  }
});

test('Horizon Korak A1: spherical raycast azimuth error stays < 0.02 deg at 50 km and 80 km (az=45 deg, lat=44.216)', () => {
  const obsLat = 44.21603, obsLng = 17.88626;
  let err50 = null, err80 = null;
  HikeMath.computeHorizonProfile(obsLat, obsLng, 315, (lat, lng) => {
    const d = HikeMath.haversineApproxM(obsLat, obsLng, lat, lng);
    const brg = HikeMath.calcHorizonBearing(obsLat, obsLng, lat, lng);
    if (Math.abs(brg - 45) < 0.35) {
      if (d > 48000 && d < 53000) err50 = Math.abs(brg - 45);
      if (d > 77000 && d <= 81000) err80 = Math.abs(brg - 45);
    }
    return 400;
  }, { numRays: 360, stepCount: 132, maxDistM: 80000 });

  assert.ok(err50 !== null && err50 < 0.02, `Expected < 0.02 deg azimuth error at ~50 km, got ${err50}`);
  assert.ok(err80 !== null && err80 < 0.02, `Expected < 0.02 deg azimuth error at ~80 km, got ${err80}`);
});

test('Horizon Korak A1: Zenica LoS (Lisac visible, Jelina occluded) and Z10 distant peak DEM allowance (+90 m at 40 km)', () => {
  assert.equal(HikeMath.calcHorizonDemCapAllowanceM(5000), 35);
  assert.equal(HikeMath.calcHorizonDemCapAllowanceM(10500), 35);
  assert.equal(HikeMath.calcHorizonDemCapAllowanceM(12000), 62.5);
  assert.equal(HikeMath.calcHorizonDemCapAllowanceM(13500), 90);
  assert.equal(HikeMath.calcHorizonDemCapAllowanceM(40000), 90);

  const obs = { lat: 44.21603, lng: 17.88626, ele: 315 };
  const lisac = { name: 'Lisac', lat: 44.2673, lng: 17.8520, ele: 1303, kind: 'peak', subKind: 'peak', source: 'maplibre' };
  const jelina = { name: 'Jelina', lat: 44.2742, lng: 17.8435, ele: 1331, kind: 'peak', subKind: 'peak', source: 'maplibre' };
  const farPeakPt = HikeMath.destinationPoint(obs.lat, obs.lng, 40000, 180);
  const farPeak = { name: 'Daleki Vrh', lat: farPeakPt.lat, lng: farPeakPt.lng, ele: 1600, kind: 'peak', subKind: 'peak', source: 'maplibre' };

  const azLisac = HikeMath.calcHorizonBearing(obs.lat, obs.lng, lisac.lat, lisac.lng);
  const distLisac = HikeMath.haversineApproxM(obs.lat, obs.lng, lisac.lat, lisac.lng);
  const azJelina = HikeMath.calcHorizonBearing(obs.lat, obs.lng, jelina.lat, jelina.lng);
  const distJelina = HikeMath.haversineApproxM(obs.lat, obs.lng, jelina.lat, jelina.lng);

  // Synthetic Zenica terrain: Lisac ridge (~1290 m DEM at 6.31 km, spanning both azLisac 334 deg & azJelina 332 deg)
  // rises cleanly in front of Jelina (7.31 km, 1331 m -> 7.9 deg < 8.8 deg Lisac crest), occluding Jelina;
  // South has a 920 m foreground hill at 20 km + Z10 DEM depressed by -65 m (1535 m) at 40 km farPeak summit.
  const sampleDem = (lat, lng) => {
    const d = HikeMath.haversineApproxM(obs.lat, obs.lng, lat, lng);
    if (d < 150) return 315;
    const brg = HikeMath.calcHorizonBearing(obs.lat, obs.lng, lat, lng);
    if (Math.abs(HikeMath.shortestAngleDelta(brg, azLisac)) < 4 || Math.abs(HikeMath.shortestAngleDelta(brg, azJelina)) < 3) {
      const lisacSlope = Math.max(0, 1 - Math.abs(d - distLisac) / 1400);
      const jelinaSlope = Math.max(0, 1 - Math.abs(d - distJelina) / 1000);
      const hLisac = 315 + 975 * lisacSlope;
      const hJelina = 315 + 995 * jelinaSlope;
      return Math.max(hLisac, hJelina);
    }
    if (Math.abs(HikeMath.shortestAngleDelta(brg, 180)) < 3) {
      const hillSlope = Math.max(0, 1 - Math.abs(d - 20000) / 1400);
      const farSlope = Math.max(0, 1 - Math.abs(d - 40000) / 1800);
      return Math.max(315 + 605 * hillSlope, 315 + 1220 * farSlope);
    }
    return 315;
  };

  const prof = HikeMath.computeHorizonProfile(obs.lat, obs.lng, obs.ele, sampleDem, {
    numRays: 720, stepCount: 132, eyeHeightM: 2, maxDistM: 60000
  });
  const projected = HikeMath.projectHorizonTargets(obs, [lisac, jelina, farPeak], prof, {
    mode: 'peaks', maxDistKm: 60, sampleElevFn: sampleDem
  });

  const pLisac = projected.find(t => t.name === 'Lisac');
  const pJelina = projected.find(t => t.name === 'Jelina');
  const pFar = projected.find(t => t.name === 'Daleki Vrh');
  assert.ok(pLisac && pLisac.visible === true, 'Lisac must be visible from Zenica');
  assert.ok(pJelina && pJelina.visible === false, 'Jelina behind Lisac foreground ridge must be occluded');
  assert.ok(pFar && pFar.visible === true, 'Z10 distant peak at 40km with -65m DEM depression must stay visible');

  // Unified LoS consistency between checkHorizonVisibility and evaluateHorizonTargetLos
  const ev = HikeMath.evaluateHorizonTargetLos(prof, pJelina.azDeg, pJelina.distM, prof.obsElevM, pJelina.eleM, sampleDem(jelina.lat, jelina.lng));
  assert.equal(ev.visible, false);
  assert.equal(HikeMath.checkHorizonVisibility(prof, pJelina.azDeg, pJelina.distM, ev.losAngleDeg), false);
});

test('Horizon Korak A1: sea-level observer (obsEle = 0 m) is preserved and never coerced to 350 m', () => {
  const obs = { lat: 42.6407, lng: 18.1082, ele: 0 };
  const peakPt = HikeMath.destinationPoint(obs.lat, obs.lng, 5000, 90);
  const prof = HikeMath.computeHorizonProfile(obs.lat, obs.lng, obs.ele, () => 0, {
    numRays: 180, stepCount: 64, eyeHeightM: 2, maxDistM: 20000
  });
  assert.equal(prof.obsElevM, 2);
  const targets = HikeMath.projectHorizonTargets(obs, [
    { name: 'Srdj', lat: peakPt.lat, lng: peakPt.lng, ele: 412, kind: 'peak', subKind: 'peak', source: 'maplibre' }
  ], prof, { mode: 'peaks', maxDistKm: 20, sampleElevFn: () => 400 });
  const srdj = targets.find(t => t.name === 'Srdj');
  assert.ok(srdj, 'expected Srdj peak');
  assert.equal(srdj.relElevM, 412);
  assert.ok(srdj.elevAngleDeg > 4.5 && srdj.elevAngleDeg < 4.8, `Expected ~4.67 deg from 0 m sea level, got ${srdj.elevAngleDeg}`);
});

test('Horizon Korak A2: typographic minus in formatHorizonTargetDetails, Fullscreen default, Touch-only zoom & 0 .g-sel/inline styles', () => {
  const detLower = HikeMath.formatHorizonTargetDetails({
    name: 'Klanac', eleM: 420, distM: 4500, azDeg: 185, elevAngleDeg: -2.4,
    kind: 'peak', subKind: 'hill', lat: 44.18, lng: 17.90, depthBand: 1
  }, { ele: 650 });
  assert.equal(detLower.relElevM, -230);
  assert.equal(detLower.relElevTxt, '−230 m');
  assert.equal(detLower.relElevTxt.includes('-'), false);

  const detHigher = HikeMath.formatHorizonTargetDetails({
    name: 'Lisac', eleM: 1303, distM: 6300, azDeg: 334, elevAngleDeg: 8.8,
    kind: 'peak', subKind: 'peak', lat: 44.2673, lng: 17.852, depthBand: 1
  }, { ele: 315 });
  assert.equal(detHigher.relElevTxt, '+988 m');

  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const hzStart = html.indexOf('<div id="gHoriz"');
  const hzEnd = html.indexOf('<div id="hzMapZoom"');
  assert.ok(hzStart > 0 && hzEnd > hzStart);
  const hzMarkup = html.slice(hzStart, hzEnd);
  assert.match(hzMarkup, /data-hz-map="0"/);
  assert.match(hzMarkup, /id="hzCloseBtn"/);
  assert.match(hzMarkup, /id="hzZoomPill"/);
  assert.match(hzMarkup, /id="hzMapToggle"/);
  assert.equal(/style\s*=/.test(hzMarkup), false, 'Expected 0 inline style= attributes inside #gHoriz');

  const drawerSrc = fs.readFileSync(new URL('./js/horizon/drawer.js', import.meta.url), 'utf8');
  const gloveSrc = fs.readFileSync(new URL('./js/horizon/glove-nav.js', import.meta.url), 'utf8');
  const gestSrc = fs.readFileSync(new URL('./js/horizon/gestures.js', import.meta.url), 'utf8');
  const cssSrc = fs.readFileSync(new URL('./css/core/08h-vp-horizon.css', import.meta.url), 'utf8');
  assert.equal(/style\s*=/.test(drawerSrc), false, 'Expected 0 inline style= in drawer.js');
  assert.equal(/g-sel/.test(gloveSrc), false, 'Expected 0 legacy .g-sel in glove-nav.js');
  assert.match(gloveSrc, /gFocus/);
  assert.match(gestSrc, /g-glove/);
  assert.match(cssSrc, /body\.sat-on:not\(\[data-theme="night"\]\):not\(\.g-night\)\s+#gHoriz/);
  assert.match(cssSrc, /body\[data-theme="night"\]\s+#gHoriz/);
  assert.match(cssSrc, /body\.g-glove\s+#gHoriz\s+\.hzZoomPill/);
});

test('Horizon Korak A3: normalized deduplication merges Šćit MVT + Šćit (Vranica) catalog + duplicate MVT Šćit into 1 peak', () => {
  assert.equal(HikeMath.normHorizonKey('Šćit (Vranica)'), 'scit');
  assert.equal(HikeMath.normHorizonKey('Šćit'), 'scit');
  assert.equal(HikeMath.normHorizonKey('Čvrsnica — Pločno'), 'cvrsnica plocno');

  const obs = { lat: 44.21603, lng: 17.88626, ele: 430 };
  const prof = HikeMath.computeHorizonProfile(obs.lat, obs.lng, obs.ele, () => 430, {
    numRays: 180, stepCount: 64, eyeHeightM: 2, maxDistM: 50000
  });
  const mvtScit1 = { name: 'Šćit', lat: 43.9914, lng: 17.7983, ele: 1781, kind: 'peak', subKind: 'peak', source: 'maplibre' };
  const mvtScit2 = { name: 'Šćit', lat: 43.9885, lng: 17.7965, ele: 1781, kind: 'peak', subKind: 'peak', source: 'openfreemap' }; // ~350 m away
  const catScitParen = { name: 'Šćit (Vranica)', lat: 43.9852, lng: 17.7920, ele: 1781, kind: 'peak', subKind: 'peak', source: 'osm' }; // ~850 m away
  const mvtScitOffset = { name: 'Šćit', lat: 43.9630, lng: 17.7750, ele: 1781, kind: 'peak', subKind: 'peak', source: 'maplibre' }; // ~3.7 km offset same ele
  // Distinct peak nearby (190 m away, ele diff 18 m <= 35 m) -> spatial merge into 1
  const altNameA = { name: 'Kosa A', lat: 44.2500, lng: 17.8500, ele: 1120, kind: 'peak', subKind: 'peak', source: 'maplibre' };
  const altNameB = { name: 'Kosa B', lat: 44.2516, lng: 17.8505, ele: 1105, kind: 'peak', subKind: 'peak', source: 'osm' };
  // Distinct far peak with same base name (> 70 km, different ele) -> must NOT merge
  const ozrenSa = { name: 'Ozren (Sarajevo)', lat: 43.9381, lng: 18.4589, ele: 1532, kind: 'peak', subKind: 'peak', source: 'curated' };
  const ozrenDo = { name: 'Ozren (Doboj)', lat: 44.5858, lng: 18.2733, ele: 918, kind: 'peak', subKind: 'peak', source: 'curated' };

  const projected = HikeMath.projectHorizonTargets(obs, [mvtScit1, mvtScit2, catScitParen, mvtScitOffset, altNameA, altNameB, ozrenSa, ozrenDo], prof, {
    mode: 'peaks', maxDistKm: 60, sampleElevFn: () => 430
  });
  const scitEntries = projected.filter(t => HikeMath.normHorizonKey(t.name) === 'scit');
  assert.equal(scitEntries.length, 1, `Expected strictly 1 Šćit entry, got ${scitEntries.length}`);
  assert.equal(scitEntries[0].eleM, 1781);
  assert.equal(scitEntries[0].mountain, 'Vranica');

  const kosaEntries = projected.filter(t => /^Kosa\s/.test(t.name));
  assert.equal(kosaEntries.length, 1, `Expected spatial <=250m merge for Kosa A/B, got ${kosaEntries.length}`);

  const ozrenEntries = projected.filter(t => HikeMath.normHorizonKey(t.name) === 'ozren');
  assert.equal(ozrenEntries.length, 2, 'Distinct Ozren peaks >70 km apart must remain separate');
});

test('Ruta do Korak A1: LRU cache separates profiles/wantAlts, deep-clones, expires TTL and evicts >32', async () => {
  const rc = await import('./js/nav/route-cache.js');
  rc.clearRouteCache();
  const a = { lat: 43.8563, lng: 18.4131 }, b = { lat: 43.8712, lng: 18.4315 };
  const kTrailAlts = rc.buildRouteCacheKey(a, b, 'trail', true);
  const kTrailSingle = rc.buildRouteCacheKey(a, b, 'trail', false);
  const kFootAlts = rc.buildRouteCacheKey(a, b, 'foot', true);
  const kCarAlts = rc.buildRouteCacheKey(a, b, 'car', true);
  assert.equal(new Set([kTrailAlts, kTrailSingle, kFootAlts, kCarAlts]).size, 4, 'Keys must stay distinct across profile & wantAlts');

  const sample = [{ pts: [{ lat: a.lat, lng: a.lng, alt: 0 }, { lat: b.lat, lng: b.lng, alt: 120 }], d: 2100, up: 120, dn: 0, prof: 'trail', turns: [{ text: 'Desno' }] }];
  assert.equal(rc.setCachedRouteAlts(kTrailAlts, [{ ...sample[0], direct: true }], 1000), false, 'Direct fallback must not be cached');
  assert.equal(rc.setCachedRouteAlts(kTrailAlts, sample, 1000), true);
  const hit1 = rc.getCachedRouteAlts(kTrailAlts, 2000);
  assert.ok(hit1 && hit1.length === 1);
  assert.equal(hit1[0].pts[0].alt, 0, '0 m sea level must be preserved');
  hit1[0].pts[0].alt = 999;
  hit1[0].turns[0].text = 'Mutated';
  const hit2 = rc.getCachedRouteAlts(kTrailAlts, 3000);
  assert.equal(hit2[0].pts[0].alt, 0, 'Cache must return deep copy immune to caller mutations');
  assert.equal(hit2[0].turns[0].text, 'Desno');
  assert.equal(rc.getCachedRouteAlts(kTrailAlts, 1000 + rc.ROUTE_CACHE_TTL_MS + 1), null, 'Expired TTL entry must return null');

  rc.clearRouteCache();
  for (let i = 0; i < rc.ROUTE_CACHE_MAX + 3; i++) {
    const k = rc.buildRouteCacheKey({ lat: 43.8 + i * 0.001, lng: 18.4 }, b, 'trail', true);
    rc.setCachedRouteAlts(k, sample, 1000 + i);
  }
  const oldestKey = rc.buildRouteCacheKey({ lat: 43.8, lng: 18.4 }, b, 'trail', true);
  const newestKey = rc.buildRouteCacheKey({ lat: 43.8 + (rc.ROUTE_CACHE_MAX + 2) * 0.001, lng: 18.4 }, b, 'trail', true);
  assert.equal(rc.getCachedRouteAlts(oldestKey, 5000), null, 'Oldest entry beyond 32 must be evicted');
  assert.ok(rc.getCachedRouteAlts(newestKey, 5000), 'Newest entry must remain cached');
  rc.clearRouteCache();
});

test('Ruta do Korak A1: mergeProgressiveRouteAlts merges late alts without duplicates and keeps active selection', async () => {
  const { mergeProgressiveRouteAlts } = await import('./js/nav/route-cache.js');
  const altA = { pts: [{ lat: 43.85, lng: 18.40, alt: 500 }, { lat: 43.86, lng: 18.41, alt: 620 }, { lat: 43.87, lng: 18.42, alt: 700 }], d: 2400, up: 200, dn: 0, prof: 'trail' };
  const altB = { pts: [{ lat: 43.85, lng: 18.40, alt: 500 }, { lat: 43.865, lng: 18.402, alt: 650 }, { lat: 43.87, lng: 18.42, alt: 700 }], d: 2850, up: 250, dn: 50, prof: 'trail' };
  const altC = { pts: [{ lat: 43.85, lng: 18.40, alt: 500 }, { lat: 43.855, lng: 18.425, alt: 580 }, { lat: 43.87, lng: 18.42, alt: 700 }], d: 3100, up: 210, dn: 10, prof: 'trail' };
  const seg = { ...altB, alts: [altA, altB], altIdx: 1 };
  const merged = mergeProgressiveRouteAlts(seg, [altA, altC], 'trail');
  assert.equal(merged.changed, true);
  assert.equal(merged.alts.length, 3, 'Duplicate altA must dedup while adding altC');
  assert.equal(merged.alts[merged.altIdx].d, altB.d, 'User active altIdx selection must be preserved');
});

test('Ruta do Korak A1: enrichRouteSegmentOfflineDem uses cacheOnly worker batch and preserves 0 m sea level', async () => {
  const { enrichRouteSegmentOfflineDem } = await import('./js/nav/route-cache.js');
  let sawCacheOnly = false;
  const mockSample = async (coords, opts) => {
    sawCacheOnly = Boolean(opts && opts.cacheOnly === true);
    return { elevations: coords.map((_, i) => i === 0 ? 0 : i * 25) };
  };
  const alt0 = { pts: [{ lat: 42.65, lng: 18.09, alt: null }, { lat: 42.66, lng: 18.10, alt: null }, { lat: 42.67, lng: 18.11, alt: null }], d: 3000, up: 0, dn: 0, ms: 0, prof: 'trail' };
  const alt1 = { pts: [{ lat: 42.65, lng: 18.09, alt: null }, { lat: 42.655, lng: 18.11, alt: null }, { lat: 42.67, lng: 18.11, alt: null }], d: 3400, up: 0, dn: 0, ms: 0, prof: 'trail' };
  const seg = { ...alt0, alts: [alt0, alt1], altIdx: 0 };
  const res = await enrichRouteSegmentOfflineDem(seg, mockSample);
  assert.equal(sawCacheOnly, true, 'Offline DEM enrichment must strictly pass cacheOnly: true');
  assert.equal(res.hasAlt, true);
  assert.equal(seg.pts[0].alt, 0, 'Sea level 0 m must be preserved as numeric 0');
  assert.ok(seg.up >= 45, `Expected computed ascent on primary seg, got ${seg.up}`);
  assert.ok(alt1.up >= 45, `Expected computed ascent on alt1 as well, got ${alt1.up}`);
  assert.ok(seg.ms > 0 && alt1.ms > 0, 'Trail ETA ms must be updated from ascent');
});

test('Ruta do Korak A1: beginRouteRequest/abortRouteRequest invalidates previous gen and aborts signal', async () => {
  const { beginRouteRequest, abortRouteRequest, isRouteRequestCurrent } = await import('./js/nav/route-cache.js');
  const r1 = beginRouteRequest();
  assert.equal(isRouteRequestCurrent(r1.gen, r1.signal), true);
  assert.equal(r1.signal.aborted, false);
  const r2 = beginRouteRequest();
  assert.equal(r1.signal.aborted, true, 'Starting new request must immediately abort previous AbortSignal');
  assert.equal(isRouteRequestCurrent(r1.gen, r1.signal), false);
  assert.equal(isRouteRequestCurrent(r2.gen, r2.signal), true);
  abortRouteRequest();
  assert.equal(r2.signal.aborted, true, 'abortRouteRequest must abort active signal');
  assert.equal(isRouteRequestCurrent(r2.gen, r2.signal), false);
});

test('Ruta do Korak A1: hedged trail route resolves idx=0 fast, preserves late BRouter idx=1/2, and honors AbortSignal', async () => {
  const { routeSegAlts } = await import('./js/nav/route-api.js');
  const origFetch = globalThis.fetch;
  const origStats = globalThis.stats;
  const origAsc = globalThis.asc;
  const makeBrouterRes = (lngMid, lenM) => ({
    ok: true,
    status: 200,
    json: async () => ({
      features: [{
        geometry: { coordinates: [[18.40, 43.85, 500], [lngMid, 43.86, 620], [18.42, 43.87, 700]] },
        properties: { 'track-length': String(lenM), voicehints: [] }
      }]
    })
  });
  let valhallaCalled = false;
  let progressiveUpdates = [];
  globalThis.stats = (pts) => ({ d: pts.length * 1000 });
  globalThis.asc = () => [200, 0];
  globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
    const sig = init && init.signal;
    if (sig && sig.aborted) { reject(new Error('aborted')); return; }
    const u = String(url);
    let delayMs = 20;
    let payload = null;
    if (u.includes('brouter.de')) {
      if (u.includes('alternativeidx=0')) { delayMs = 15; payload = makeBrouterRes(18.41, 2400); }
      else if (u.includes('alternativeidx=1')) { delayMs = 590; payload = makeBrouterRes(18.402, 2900); }
      else { delayMs = 640; payload = makeBrouterRes(18.425, 3200); }
    } else if (u.includes('valhalla')) {
      valhallaCalled = true;
      delayMs = 500;
      payload = { ok: false, status: 503 };
    } else {
      delayMs = 500;
      payload = { ok: false, status: 503 };
    }
    const tm = setTimeout(() => {
      if (sig) sig.removeEventListener('abort', onAb);
      resolve(payload);
    }, delayMs);
    const onAb = () => { clearTimeout(tm); reject(new Error('aborted')); };
    if (sig) sig.addEventListener('abort', onAb, { once: true });
  });
  try {
    const a = { lat: 43.85, lng: 18.40 }, b = { lat: 43.87, lng: 18.42 };
    const ctrl = new AbortController();
    const t0 = Date.now();
    const res = await routeSegAlts(a, b, 'trail', true, null, {
      hedged: true,
      preferBrouter: true,
      hedgeDelayMs: 700,
      hardTimeoutMs: 2500,
      signal: ctrl.signal,
      onAltsUpdate: (alts) => progressiveUpdates.push(alts)
    });
    const elapsed = Date.now() - t0;
    assert.ok(Array.isArray(res) && res.length === 1 && !res[0].direct, 'Fast idx=0 must win immediately after grace window');
    assert.equal(valhallaCalled, false, 'Valhalla hedge must not launch when BRouter idx=0 beats hedgeDelayMs');
    assert.ok(elapsed < 700, `Expected fast settle before hedgeDelayMs, got ${elapsed}ms`);

    // Wait briefly for late idx=1/2 to arrive via onAltsUpdate even though hedged race already settled!
    await new Promise((r) => setTimeout(r, 240));
    assert.ok(progressiveUpdates.length >= 1, 'Late BRouter idx=1/2 must survive hedged win and trigger onAltsUpdate');
    const latest = progressiveUpdates[progressiveUpdates.length - 1];
    assert.equal(latest.length, 3, `Expected all 3 merged alternatives after late arrival, got ${latest.length}`);

    // Verify AbortSignal returns directFallback('aborted') without throwing
    const abCtrl = new AbortController();
    abCtrl.abort();
    const abRes = await routeSegAlts(a, b, 'trail', true, null, {
      hedged: true, preferBrouter: true, hedgeDelayMs: 1200, hardTimeoutMs: 6000, signal: abCtrl.signal
    });
    assert.equal(abRes.fallbackReason, 'aborted');
    assert.equal(abRes[0].direct, true);
  } finally {
    globalThis.fetch = origFetch;
    globalThis.stats = origStats;
    globalThis.asc = origAsc;
  }
});

test('Ruta do Korak A2: buildRouteToProfileAnalysis preserves 0 m sea level and feeds shared 5-band SVG + clean metrics formatting', async () => {
  const prevHikeMath = globalThis.HikeMath;
  globalThis.HikeMath = HikeMath;
  try {
    const {
      buildRouteToProfileAnalysis,
      formatRouteCompactDist,
      formatRouteElevDelta,
      formatRouteAltCompactMeta,
      formatRouteMetricsSummary
    } = await import('./js/nav/route-card.js');
    const { buildRouteProfileSvg } = await import('./js/ui/route-plan-svg.js');

    const coastalPts = [
      { lat: 43.000, lng: 17.500, alt: 0 },
      { lat: 43.010, lng: 17.510, alt: 165 },
      { lat: 43.020, lng: 17.520, alt: 340 },
      { lat: 43.030, lng: 17.530, alt: 120 }
    ];
    const analysis = buildRouteToProfileAnalysis(coastalPts);
    assert.ok(analysis && analysis.hasDem, 'Expected valid DEM analysis');
    assert.equal(analysis.minEleM, 0, '0 m sea level must be preserved');
    assert.ok(analysis.samples.length >= 48 && analysis.samples.length <= 96);

    const svgGlance = buildRouteProfileSvg(analysis, [], { compact: true, glove: false });
    assert.match(svgGlance, /<svg[^>]*vp-rp-svg-glance/);
    assert.match(svgGlance, /data-rp-polyline="1"/);
    assert.match(svgGlance, /vp-rp-st-/);
    assert.doesNotMatch(svgGlance, /\bNaN\b/);

    assert.equal(formatRouteCompactDist(16840), '16.8 km');
    assert.equal(formatRouteCompactDist(845), '845 m');
    assert.equal(formatRouteElevDelta(0, true), '0 m');
    assert.equal(formatRouteElevDelta(-0, true), '0 m');
    assert.equal(formatRouteElevDelta(359.4, true), '\u2212359 m');
    assert.equal(formatRouteElevDelta(1160.2, false), '+1160 m');
    assert.equal(formatRouteAltCompactMeta({ d: 16840, up: 1160 }, 'trail'), '16.8 km · +1160m');
    assert.equal(formatRouteAltCompactMeta({ d: 16840, up: 0 }, 'trail'), '16.8 km');

    const summary = formatRouteMetricsSummary({
      distM: 16840, durMs: 5 * 3600000 + 18 * 60000, upM: 1160, dnM: 359, brgText: '341° NNW', pf: 'trail'
    });
    const joined = summary.map(s => s.text).join(' · ');
    assert.match(joined, /16\.8 km/);
    assert.match(joined, /\+1160 m/);
    assert.match(joined, /\u2212359 m/);
    assert.doesNotMatch(joined, /\u22120 m|\bNaN\b/);
  } finally {
    globalThis.HikeMath = prevHikeMath;
  }
});

test('Ruta do Korak A2: static Field Swiss .vp-card, 0 inline styles, 0 emojis, 2D g-glove & 3-theme CSS contracts', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const cardSrc = read('./js/nav/route-card.js');
  const fmtSrc = read('./js/nav/route-card-format.js');
  const viewSrc = read('./js/nav/route-view.js');
  const drawSrc = read('./js/nav/route-map-draw.js');
  const planSrc = read('./js/nav/route-planner.js');
  const navSrc = read('./js/ui/glove-spatial-nav.js');
  const cssSrc = read('./css/core/08i-vp-route-to.css');

  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}★▶＋↻↩▲▼⏱🧭]/u;
  for (const [name, src] of [['route-card.js', cardSrc], ['route-card-format.js', fmtSrc], ['route-view.js', viewSrc], ['route-map-draw.js', drawSrc], ['route-planner.js', planSrc]]) {
    assert.doesNotMatch(src, /\.style\./, `${name} must have 0 .style. mutations`);
    assert.doesNotMatch(src, /\bstyle\s*=/, `${name} must have 0 inline style= attributes`);
    assert.doesNotMatch(src, /\.g-sel\b/, `${name} must have 0 .g-sel classes`);
    assert.doesNotMatch(src, emojiRe, `${name} must have 0 emojis`);
    assert.doesNotMatch(src, /NAZAD →/, `${name} must not emit legacy NAZAD footer`);
  }
  assert.doesNotMatch(cardSrc, /\bonclick\s*=\s*["']/, 'route-card.js must have 0 inline HTML onclick= attributes');
  assert.doesNotMatch(cardSrc, /drawProfile\s*\(/, 'route-card.js must never call legacy drawProfile');
  assert.match(cardSrc, /data-vp-tool="route-to"/);
  assert.match(fmtSrc, /role="radiogroup"/);
  assert.match(navSrc, /\[data-vp-tool="route-to"\]/);
  assert.match(cssSrc, /body\.sat-on:not\(\[data-theme="night"\]\):not\(\.g-night\)/);
  assert.match(cssSrc, /body\[data-theme="night"\]/);
  assert.match(cssSrc, /minmax\(0,\s*1fr\)/);
  assert.match(cssSrc, /aspect-ratio:\s*340\s*\/\s*64/);
  assert.match(cssSrc, /aspect-ratio:\s*340\s*\/\s*96/);
  assert.match(cssSrc, /aspect-ratio:\s*340\s*\/\s*70/);
  assert.match(cssSrc, /body\.g-glove[^\n]*button\.gFocus/);
});

test('Ruta do Korak A3: Auto (car) supplements 1-route winner in background to 3 distinct routes without duplicates and skips supplement when wantAlts=false', async () => {
  const { routeSegAlts } = await import('./js/nav/route-api.js');
  const { mergeProgressiveRouteAlts } = await import('./js/nav/route-cache.js');
  const origFetch = globalThis.fetch;
  const origStats = globalThis.stats;
  const origAsc = globalThis.asc;
  const prevHikeMath = globalThis.HikeMath;
  globalThis.HikeMath = HikeMath;
  globalThis.stats = (pts) => ({ d: pts.length * 1000 });
  globalThis.asc = () => [120, 40];

  // Encode 3 geometrically distinct car corridors (10-14 km apart at midpoint) via Polyline6
  const encode6 = (coords) => {
    let out = '', pLat = 0, pLng = 0;
    const encVal = (v) => {
      let s = v < 0 ? ~(v << 1) : (v << 1), res = '';
      while (s >= 0x20) { res += String.fromCharCode((0x20 | (s & 0x1f)) + 63); s >>= 5; }
      return res + String.fromCharCode(s + 63);
    };
    for (const [lat, lng] of coords) {
      const iLat = Math.round(lat * 1e6), iLng = Math.round(lng * 1e6);
      out += encVal(iLat - pLat) + encVal(iLng - pLng);
      pLat = iLat; pLng = iLng;
    }
    return out;
  };

  const c1 = [[43.850, 18.400], [43.860, 18.450], [43.870, 18.500]]; // Primary (Valhalla)
  const c2 = [[43.850, 18.400], [43.905, 18.450], [43.870, 18.500]]; // Distinct north corridor (OSRM)
  const c3 = [[43.850, 18.400], [43.810, 18.450], [43.870, 18.500]]; // Distinct south corridor (BRouter)

  const seenUrls = [];
  let valhallaBodies = [];
  const updates = [];

  globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
    const sig = init && init.signal;
    if (sig && sig.aborted) { reject(new Error('aborted')); return; }
    const u = String(url);
    seenUrls.push(u);
    let delayMs = 15;
    let payload = { ok: false, status: 503 };
    if (u.includes('valhalla')) {
      try { valhallaBodies.push(JSON.parse(init && init.body ? init.body : '{}')); } catch (e) {}
      delayMs = 12;
      payload = {
        ok: true, status: 200,
        json: async () => ({
          trip: {
            summary: { length: 12.2, time: 920, has_highway: true },
            legs: [{ shape: encode6(c1), maneuvers: [{ street_names: ['M-18'] }] }]
          }
        })
      };
    } else if (u.includes('routed-car')) {
      delayMs = 28;
      payload = {
        ok: true, status: 200,
        json: async () => ({
          code: 'Ok',
          routes: [
            // Duplicate of c1 (must be deduplicated!)
            { distance: 12210, duration: 925, geometry: { coordinates: c1.map(([la, ln]) => [ln, la]) }, legs: [{ steps: [{ ref: 'M-18', name: 'M-18' }] }] },
            // Distinct corridor c2
            { distance: 13800, duration: 1050, geometry: { coordinates: c2.map(([la, ln]) => [ln, la]) }, legs: [{ steps: [{ ref: 'R-442', name: 'Sjeverna' }] }] }
          ]
        })
      };
    } else if (u.includes('brouter.de')) {
      delayMs = 45;
      const isAlt1 = u.includes('alternativeidx=1');
      const coords = isAlt1 ? c3 : c1; // idx=0/2 dup of c1, idx=1 is distinct c3
      const lenM = isAlt1 ? 14900 : 12220;
      payload = {
        ok: true, status: 200,
        json: async () => ({
          features: [{
            geometry: { coordinates: coords.map(([la, ln]) => [ln, la, 550]) },
            properties: { 'track-length': String(lenM), 'total-time': isAlt1 ? '1140' : '930', voicehints: [] }
          }]
        })
      };
    }
    const tm = setTimeout(() => {
      if (sig) sig.removeEventListener('abort', onAb);
      resolve(payload);
    }, delayMs);
    const onAb = () => { clearTimeout(tm); reject(new Error('aborted')); };
    if (sig) sig.addEventListener('abort', onAb, { once: true });
  });

  try {
    const a = { lat: 43.850, lng: 18.400 }, b = { lat: 43.870, lng: 18.500 };
    const ctrl = new AbortController();
    const t0 = Date.now();
    const initial = await routeSegAlts(a, b, 'car', true, null, {
      hedged: true, hedgeDelayMs: 600, hardTimeoutMs: 2500, signal: ctrl.signal,
      carSupplementTimeoutMs: 1500,
      onAltsUpdate: (alts) => updates.push(alts)
    });
    const elapsed = Date.now() - t0;
    assert.equal(initial.length, 1, 'Valhalla fast winner returns immediately with 1 route');
    assert.equal(initial[0].engine, 'valhalla');
    assert.ok(elapsed < 300, `First car render must not block on supplement, got ${elapsed}ms`);

    // Simulate route-planner holding initial seg and merging progressive background updates
    const seg = { ...initial[0], prof: 'car', alts: null, altIdx: 0 };
    await new Promise((r) => setTimeout(r, 140));
    assert.ok(updates.length >= 1, 'Background supplement must emit via onAltsUpdate');
    for (const incoming of updates) {
      const m = mergeProgressiveRouteAlts(seg, incoming, 'car');
      if (m.changed) { seg.alts = m.alts; seg.altIdx = m.altIdx; }
    }
    assert.ok(Array.isArray(seg.alts) && seg.alts.length === 3, `Expected 3 distinct merged Auto routes, got ${seg.alts ? seg.alts.length : 0}`);
    const dists = seg.alts.map((r) => Math.round(r.d)).sort((x, y) => x - y);
    assert.ok(dists[1] - dists[0] > 500 && dists[2] - dists[1] > 500, `Expected 3 distinct corridors without duplicates, got distances ${dists.join(',')}`);
    assert.ok(seenUrls.some((u) => u.includes('routed-car') && u.includes('alternatives=3')), 'OSRM car query must send alternatives=3');
    assert.ok(seenUrls.some((u) => u.includes('profile=car-fast') && u.includes('alternativeidx=1')), 'BRouter car supplement must query car-fast alternativeidx=1');

    // Verify wantAlts=false triggers ZERO supplement calls and sends alternates: 0
    seenUrls.length = 0;
    valhallaBodies = [];
    const singleUpdates = [];
    const singleRes = await routeSegAlts(a, b, 'car', false, null, {
      hedged: true, hedgeDelayMs: 600, hardTimeoutMs: 2500, onAltsUpdate: (al) => singleUpdates.push(al)
    });
    await new Promise((r) => setTimeout(r, 90));
    assert.equal(singleRes.length, 1);
    assert.equal(valhallaBodies[0].alternates, 0);
    assert.equal(singleUpdates.length, 0, 'wantAlts=false must not emit background supplements');
    assert.equal(seenUrls.filter((u) => u.includes('routed-car') || u.includes('brouter.de')).length, 0, 'wantAlts=false must not invoke extra car providers when winner succeeds');
  } finally {
    globalThis.fetch = origFetch;
    globalThis.stats = origStats;
    globalThis.asc = origAsc;
    globalThis.HikeMath = prevHikeMath;
  }
});

test('Ruta do Korak A3: canonical Cobalt/Sky map & card alignment, Ruta 1/2/3 tabs, routeViaMode preserveDeep + focus restore, routeFitMap top padding', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const cssSrc = read('./css/core/08i-vp-route-to.css');
  const cardSrc = read('./js/nav/route-card.js');
  const viewSrc = read('./js/nav/route-view.js');
  const drawSrc = read('./js/nav/route-map-draw.js');
  const planSrc = read('./js/nav/route-planner.js');
  const backSrc = read('./js/ui/key-back.js');

  assert.doesNotMatch(cssSrc, /#c85a11/i, 'Legacy low-contrast orange #c85a11 must be removed');
  assert.match(cssSrc, /--rt-acc:\s*#1e40af/i);
  assert.match(cssSrc, /--rt-line:\s*#2563eb/i);
  assert.match(cssSrc, /--rt-acc:\s*#38bdf8/i);
  assert.match(cssSrc, /\.vp-card\[data-vp-tool="route-to"\]\s+\.vp-rp-prof-hd[\s\S]*text-transform:\s*none/);
  assert.match(cardSrc, /pf === 'trail' \? t\('nav\.altTrail'/);
  assert.match(cardSrc, /class="vp-rp-prof-box"/);
  assert.match(cardSrc, /class="vp-rp-prof-empty"/);
  assert.doesNotMatch(cardSrc, /vp-rt-prof-box/);
  assert.match(drawSrc, /accent:\s*'#2563EB'/);
  assert.match(drawSrc, /accent:\s*'#38BDF8'/);
  assert.match(drawSrc, /radius:\s*6,\s*color:\s*pal\.scrubStroke,\s*weight:\s*2\.2/);
  assert.match(drawSrc, /stroke:\s*false,\s*weight:\s*0,\s*opacity:\s*0,\s*fillOpacity:\s*0/);
  assert.match(drawSrc, /paddingTopLeft:\s*topPad/);
  assert.match(drawSrc, /\[44,\s*96\]/);
  assert.match(drawSrc, /\[30,\s*56\]/);
  assert.match(viewSrc, /preserveDeep/);
  assert.match(viewSrc, /!navState\.routeViaMode/);
  assert.match(planSrc, /routeCloseCard\(\{\s*preserveDeep:\s*true\s*\}\)/);
  assert.match(backSrc, /routeInfo\('via'\)/);
});

test('Ruta do Korak A (1): 3-point distance-interpolated rankRouteAlternatives dedup & js/math/route-hybrid.js split parity', async () => {
  const hybridMod = await import('./js/math/route-hybrid.js');
  assert.equal(typeof hybridMod.assembleHybridTrailSegment, 'function');
  assert.equal(HikeMath.assembleHybridTrailSegment, hybridMod.assembleHybridTrailSegment);

  // X-crossing routes share the exact 50% midpoint, but diverge at 25% and 75% -> MUST NOT deduplicate
  const rCrossA = {
    d: 3200, ms: 2400000, up: 120, dn: 40, prof: 'trail',
    pts: [
      { lat: 44.000, lng: 18.000 },
      { lat: 44.005, lng: 18.015 },
      { lat: 44.010, lng: 18.005 },
      { lat: 44.015, lng: 17.995 },
      { lat: 44.020, lng: 18.010 }
    ]
  };
  const rCrossB = {
    d: 3210, ms: 2410000, up: 120, dn: 40, prof: 'trail',
    pts: [
      { lat: 44.000, lng: 18.000 },
      { lat: 44.005, lng: 17.995 },
      { lat: 44.010, lng: 18.005 },
      { lat: 44.015, lng: 18.015 },
      { lat: 44.020, lng: 18.010 }
    ]
  };
  const keptCross = HikeMath.rankRouteAlternatives([rCrossA, rCrossB], 'trail');
  assert.equal(keptCross.length, 2, 'X-crossing routes sharing midpoint must both be kept');

  // Same corridor with tiny 15 m provider offset -> MUST deduplicate
  const rSameA = {
    d: 3100, ms: 2300000, up: 100, dn: 20, prof: 'trail',
    pts: [
      { lat: 44.000, lng: 18.000 },
      { lat: 44.010, lng: 18.010 },
      { lat: 44.020, lng: 18.020 }
    ]
  };
  const rSameB = {
    d: 3115, ms: 2310000, up: 100, dn: 20, prof: 'trail',
    pts: [
      { lat: 44.000, lng: 18.000 },
      { lat: 44.01008, lng: 18.01008 },
      { lat: 44.020, lng: 18.020 }
    ]
  };
  const dedupSame = HikeMath.rankRouteAlternatives([rSameA, rSameB], 'trail');
  assert.equal(dedupSame.length, 1, 'Nearly identical corridor must deduplicate');

  // 2-vertex synthetic routes with slightly different paths/lengths
  const r2vA = { d: 2000, ms: 1400000, up: 0, dn: 0, prof: 'foot', pts: [{ lat: 44.0, lng: 18.0 }, { lat: 44.018, lng: 18.0 }] };
  const r2vB = { d: 2010, ms: 1410000, up: 0, dn: 0, prof: 'foot', pts: [{ lat: 44.0, lng: 18.0 }, { lat: 44.018, lng: 18.0001 }] };
  assert.equal(HikeMath.rankRouteAlternatives([r2vA, r2vB], 'foot').length, 1, '2-vertex near-identical routes must interpolate cleanly without NaN');
});

test('Ruta do Korak A (2): multi-profile 3-alt supplement (trail Valhalla->BRouter, OSRM alternatives=3, foot trekking+sequential shortest)', async () => {
  const { routeSegAlts } = await import('./js/nav/route-api.js');
  const origFetch = globalThis.fetch;
  const origStats = globalThis.stats;
  const origAsc = globalThis.asc;
  const prevHikeMath = globalThis.HikeMath;
  globalThis.HikeMath = HikeMath;
  globalThis.stats = (pts) => ({ d: pts.length * 1000 });
  globalThis.asc = () => [80, 30];

  const encode6 = (pts) => {
    let out = '', pLat = 0, pLng = 0;
    const encVal = (v) => {
      let s = v < 0 ? ~(v << 1) : (v << 1), res = '';
      while (s >= 0x20) { res += String.fromCharCode((0x20 | (s & 0x1f)) + 63); s >>= 5; }
      return res + String.fromCharCode(s + 63);
    };
    for (const p of pts) {
      const iLat = Math.round(p.lat * 1e6), iLng = Math.round(p.lng * 1e6);
      out += encVal(iLat - pLat) + encVal(iLng - pLng);
      pLat = iLat; pLng = iLng;
    }
    return out;
  };

  const mkPts = (offsetLng) => [
    { lat: 44.000, lng: 18.000 },
    { lat: 44.010, lng: 18.000 + offsetLng },
    { lat: 44.020, lng: 18.000 }
  ];
  const mkBrouter = (offsetLng, distM) => ({
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: { 'track-length': String(distM), 'filtered ascend': '80', 'total-time': '1200' },
      geometry: { type: 'LineString', coordinates: mkPts(offsetLng).map((p) => [p.lng, p.lat, 500]) }
    }]
  });
  const mkValhalla = (offsetLng, distKm) => ({
    trip: {
      summary: { length: distKm, time: 900 },
      legs: [{ shape: encode6(mkPts(offsetLng)), maneuvers: [] }]
    }
  });
  const mkOsrm = (offsets) => ({
    code: 'Ok',
    routes: offsets.map((off, idx) => ({
      distance: 2500 + idx * 350,
      duration: 1800 + idx * 200,
      geometry: { coordinates: mkPts(off).map((p) => [p.lng, p.lat]) },
      legs: [{ steps: [] }]
    }))
  });

  try {
    // 1) Trail: Valhalla wins with 1 route -> BRouter hiking-mountain supplements to 3 + done: true
    const seenUrls1 = [];
    globalThis.fetch = async (url) => {
      seenUrls1.push(String(url));
      const u = String(url);
      if (u.includes('valhalla')) return { ok: true, status: 200, json: async () => mkValhalla(0.0, 2.5) };
      if (u.includes('brouter') && u.includes('hiking-mountain')) {
        const idx = u.includes('alternativeidx=1') ? 1 : (u.includes('alternativeidx=2') ? 2 : 0);
        return { ok: true, status: 200, json: async () => mkBrouter(idx === 0 ? 0.015 : (idx === 1 ? -0.015 : 0.03), 2600 + idx * 200) };
      }
      if (u.includes('routing.openstreetmap.de')) {
        return { ok: true, status: 200, json: async () => mkOsrm([0.0]) };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    };
    const updates1 = [];
    const doneP1 = new Promise((resolve) => {
      routeSegAlts({ lat: 44.0, lng: 18.0 }, { lat: 44.02, lng: 18.0 }, 'trail', true, null, {
        hedged: true, preferBrouter: false, hedgeDelayMs: 600, hardTimeoutMs: 2500, supplementTimeoutMs: 2000,
        onAltsUpdate: (alts, meta) => {
          updates1.push({ count: alts.length, done: Boolean(meta && meta.done) });
          if (meta && meta.done) resolve(alts);
        }
      });
    });
    const final1 = await doneP1;
    assert.equal(final1.length, 3, 'Trail Valhalla winner must supplement to 3 unique routes via BRouter');
    assert.ok(updates1.some((u) => u.done === true), 'Supplement must emit done: true');
    assert.ok(seenUrls1.some((u) => u.includes('alternatives=3')), 'OSRM must request alternatives=3');

    // 2) Foot: phase 1 (Valhalla + OSRM + BRouter trekking) yields only 2 unique -> sequential phase 2 shortest adds 3rd and stops before idx=1/2
    const phase2Calls = [];
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('valhalla')) return { ok: true, status: 200, json: async () => mkValhalla(0.0, 2.4) };
      if (u.includes('routing.openstreetmap.de')) return { ok: true, status: 200, json: async () => mkOsrm([0.0]) };
      if (u.includes('profile=trekking')) {
        return { ok: true, status: 200, json: async () => mkBrouter(0.018, 2700) };
      }
      if (u.includes('profile=shortest')) {
        phase2Calls.push(u);
        const idx = u.includes('alternativeidx=1') ? 1 : (u.includes('alternativeidx=2') ? 2 : 0);
        return { ok: true, status: 200, json: async () => mkBrouter(-0.02 - idx * 0.01, 2850 + idx * 100) };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    };
    const doneP2 = new Promise((resolve) => {
      routeSegAlts({ lat: 44.0, lng: 18.0 }, { lat: 44.02, lng: 18.0 }, 'foot', true, null, {
        hedged: true, hedgeDelayMs: 600, hardTimeoutMs: 2500, supplementTimeoutMs: 2500,
        onAltsUpdate: (alts, meta) => { if (meta && meta.done) resolve(alts); }
      });
    });
    const final2 = await doneP2;
    assert.equal(final2.length, 3, 'Foot mode must reach 3 unique routes using phase 2 shortest fallback');
    assert.equal(phase2Calls.length, 1, 'Phase 2 shortest must stop sequentially right after 3rd unique route is found');
    assert.match(phase2Calls[0], /alternativeidx=0/);

    // 3) Foot: when phase 1 already reaches 3 unique routes, phase 2 shortest is NOT called
    const phase2Skipped = [];
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('valhalla')) return { ok: true, status: 200, json: async () => mkValhalla(0.0, 2.4) };
      if (u.includes('routing.openstreetmap.de')) return { ok: true, status: 200, json: async () => mkOsrm([0.015, -0.015]) };
      if (u.includes('profile=trekking')) return { ok: true, status: 200, json: async () => mkBrouter(0.015, 2600) };
      if (u.includes('profile=shortest')) { phase2Skipped.push(u); return { ok: true, status: 200, json: async () => mkBrouter(0.03, 2900) }; }
      return { ok: false, status: 500, json: async () => ({}) };
    };
    const doneP3 = new Promise((resolve) => {
      routeSegAlts({ lat: 44.0, lng: 18.0 }, { lat: 44.02, lng: 18.0 }, 'foot', true, null, {
        hedged: true, hedgeDelayMs: 600, hardTimeoutMs: 2500, supplementTimeoutMs: 2000,
        onAltsUpdate: (alts, meta) => { if (meta && meta.done) resolve(alts); }
      });
    });
    const final3 = await doneP3;
    assert.equal(final3.length, 3);
    assert.equal(phase2Skipped.length, 0, 'Phase 2 shortest must be skipped when phase 1 already reaches 3 routes');
  } finally {
    globalThis.fetch = origFetch;
    globalThis.stats = origStats;
    globalThis.asc = origAsc;
    globalThis.HikeMath = prevHikeMath;
  }
});

test('Ruta do Korak A (3): createPendingAltsBuffer, complete LRU flag, and stable active index in mergeProgressiveRouteAlts', async () => {
  const {
    buildRouteCacheKey, getCachedRouteEntry, setCachedRouteAlts, clearRouteCache,
    createPendingAltsBuffer, mergeProgressiveRouteAlts
  } = await import('./js/nav/route-cache.js');
  const prevHikeMath = globalThis.HikeMath;
  globalThis.HikeMath = HikeMath;
  try {
    clearRouteCache();
    // 1) Early onAltsUpdate buffered before flush, then delivered on flush
    const received = [];
    const buf = createPendingAltsBuffer((alts, meta) => received.push({ len: alts.length, done: meta.done }));
    buf.onUpdate([{ d: 1000 }, { d: 1200 }], { done: false });
    buf.onUpdate([{ d: 1000 }, { d: 1200 }, { d: 1400 }], { done: true });
    assert.equal(received.length, 0, 'Callbacks before flush must be buffered');
    buf.flush();
    assert.deepEqual(received, [{ len: 3, done: true }], 'Flush must deliver buffered latest alts + done flag');
    buf.onUpdate([{ d: 900 }], { done: true });
    assert.equal(received.length, 2, 'Updates after flush must pass straight through');

    // 2) LRU complete flag lifecycle (false -> true)
    const key = buildRouteCacheKey({ lat: 44.0, lng: 18.0 }, { lat: 44.02, lng: 18.02 }, 'car', true);
    const rSlow = { d: 3500, ms: 260000, up: 20, dn: 10, prof: 'car', pts: [{ lat: 44.0, lng: 18.0 }, { lat: 44.01, lng: 18.015 }, { lat: 44.02, lng: 18.02 }] };
    const rFast = { d: 3000, ms: 200000, up: 15, dn: 10, prof: 'car', pts: [{ lat: 44.0, lng: 18.0 }, { lat: 44.01, lng: 17.995 }, { lat: 44.02, lng: 18.02 }] };
    const rMid = { d: 3250, ms: 230000, up: 18, dn: 10, prof: 'car', pts: [{ lat: 44.0, lng: 18.0 }, { lat: 44.01, lng: 18.03 }, { lat: 44.02, lng: 18.02 }] };
    setCachedRouteAlts(key, [rSlow], 1000, false);
    const e1 = getCachedRouteEntry(key, 1500);
    assert.equal(e1.complete, false);
    assert.equal(e1.alts.length, 1);
    setCachedRouteAlts(key, [rSlow, rFast, rMid], 2000, true);
    const e2 = getCachedRouteEntry(key, 2500);
    assert.equal(e2.complete, true);
    assert.equal(e2.alts.length, 3);

    // 3) Re-ranking when faster routes arrive before user selects an alt (and preserving user pick once selected)
    const seg = { ...rSlow, alts: [rSlow], altIdx: 0, userPickedAlt: false };
    const merged = mergeProgressiveRouteAlts(seg, [rFast, rMid], 'car');
    assert.equal(merged.changed, true);
    assert.equal(merged.altIdx, 0, 'When user has not picked an alt, fastest route moves to slot 0');
    assert.equal(merged.alts[0], rFast, 'Fastest route must be ranked first in slot 0');
    assert.equal(merged.alts[1], rMid);
    assert.equal(merged.alts[2], rSlow);
    assert.equal(merged.alts.length, 3);
    assert.ok(!merged.alts.includes(seg), 'seg.alts must never alias the live mutable seg object');
    const segPicked = { ...rSlow, alts: [rSlow], altIdx: 0, userPickedAlt: true };
    const mergedPicked = mergeProgressiveRouteAlts(segPicked, [rFast, rMid], 'car');
    assert.equal(mergedPicked.alts[mergedPicked.altIdx], rSlow, 'Explicit userPickedAlt must stay active after progressive merge');
  } finally {
    clearRouteCache();
    globalThis.HikeMath = prevHikeMath;
  }
});

test('Ruta do Korak A (4): pickRouteAltBadgePoints separation + clean Loading card + Field Swiss circular 1/2/3 map badges', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const a = { lat: 44.000, lng: 18.000 };
  const b = { lat: 44.040, lng: 18.000 };
  const alts3 = [
    { pts: [a, { lat: 44.020, lng: 18.000 }, b] },
    { pts: [a, { lat: 44.020, lng: 18.020 }, b] },
    { pts: [a, { lat: 44.020, lng: 17.980 }, b] }
  ];
  const badgePts = HikeMath.pickRouteAltBadgePoints(alts3);
  assert.equal(badgePts.length, 3);
  badgePts.forEach((p, idx) => {
    assert.ok(HikeMath.haversineApproxM(p.lat, p.lng, a.lat, a.lng) > 500, `Badge ${idx + 1} must stay away from start A`);
    assert.ok(HikeMath.haversineApproxM(p.lat, p.lng, b.lat, b.lng) > 500, `Badge ${idx + 1} must stay away from goal B`);
  });
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      assert.ok(HikeMath.haversineApproxM(badgePts[i].lat, badgePts[i].lng, badgePts[j].lat, badgePts[j].lng) > 500, `Badges ${i + 1} & ${j + 1} must be separated`);
    }
  }

  // Overlapping corridors must still place badges at distinct positions along the line
  const overlap = [
    { pts: [a, { lat: 44.020, lng: 18.000 }, b] },
    { pts: [a, { lat: 44.020, lng: 18.000 }, b] }
  ];
  const ovPts = HikeMath.pickRouteAltBadgePoints(overlap);
  assert.equal(ovPts.length, 2);
  assert.ok(HikeMath.haversineApproxM(ovPts[0].lat, ovPts[0].lng, ovPts[1].lat, ovPts[1].lng) > 400, 'Overlapping routes must separate badge positions');

  // Clean Loading card + circular map badge contracts
  const cardSrc = read('./js/nav/route-card.js');
  const drawSrc = read('./js/nav/route-map-draw.js');
  const cssSrc = read('./css/core/08i-vp-route-to.css');
  const loadBlock = cardSrc.slice(cardSrc.indexOf('export function renderRouteLoadingCard'), cardSrc.indexOf('export function renderRouteGpsWaitCard'));
  assert.doesNotMatch(loadBlock, /buildModeSegmentHtml/, 'Loading card must not render Staza|Pješke|Auto segment');
  assert.match(loadBlock, /vp-rt-load-sub/);
  assert.match(loadBlock, /resetGloveSpatialAnchor\(STAGE_LOADING\)/);
  assert.doesNotMatch(cardSrc, /rtCloseBtn|vp-rt-close/, 'Ruta do card must have NO × close button');
  assert.doesNotMatch(cssSrc, /vp-rt-close/, '08i-vp-route-to.css must have NO vp-rt-close rules');
  assert.match(cardSrc, /fromTransient = prevState === 'loading' \|\| prevState === 'gps-wait'/);
  assert.match(drawSrc, /pickRouteAltBadgePoints/);
  assert.match(drawSrc, /vp-rt-map-badge/);
  assert.doesNotMatch(drawSrc, /alt-badge/);
  assert.doesNotMatch(drawSrc, /#1\s*·/);
  assert.match(cssSrc, /\.vp-rt-map-badge/);
  assert.match(cssSrc, /width:\s*38px;\s*height:\s*38px/);
  assert.match(cssSrc, /body\[data-theme="night"\]\s+\.vp-rt-map-badge/);
  assert.match(cssSrc, /body\.sat-on:not\(\[data-theme="night"\]\):not\(\.g-night\)\s+\.vp-rt-map-badge/);
});

test('Ruta do Korak A (5): smart 25 km resolveDefaultRouteProfile + launch-only wiring & stale navState.busy removal', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const a = { lat: 44.0, lng: 18.0 };
  const near = { lat: 44.05, lng: 18.0 }; // ~5.5 km
  const far = { lat: 44.30, lng: 18.0 };  // ~33.3 km
  assert.equal(HikeMath.resolveDefaultRouteProfile(a, near), 'trail');
  assert.equal(HikeMath.resolveDefaultRouteProfile(a, far), 'car');
  assert.equal(HikeMath.resolveDefaultRouteProfile(null, far), 'trail');
  assert.equal(HikeMath.resolveDefaultRouteProfile({ lat: NaN, lng: 18 }, far), 'trail');
  // Boundary: exact threshold stays 'trail' (strictly > thresholdM -> 'car')
  const dNear = HikeMath.haversineApproxM(a.lat, a.lng, near.lat, near.lng);
  assert.equal(HikeMath.resolveDefaultRouteProfile(a, near, dNear), 'trail');
  assert.equal(HikeMath.resolveDefaultRouteProfile(a, near, dNear - 1), 'car');

  const planSrc = read('./js/nav/route-planner.js');
  const toolsSrc = read('./js/core/tools.js');
  const mkCardSrc = read('./js/ui/marker-card.js');
  const mkSrc = read('./js/nav/markers.js');
  assert.match(planSrc, /resolveDefaultRouteProfile\(origRes\.origin,\s*pt,\s*25000,\s*saved\)/);
  assert.match(toolsSrc, /resolveDefaultRouteProfile\(a,\s*b,\s*25000,\s*saved\)/);
  assert.match(mkCardSrc, /startTrailRouteAB\(me,\s*L\.latLng\(mk\.lat,\s*mk\.lon\),\s*mk\.name\)/);
  const routeToMarkBlock = mkSrc.slice(mkSrc.indexOf('export function routeToMark'), mkSrc.indexOf('export function routeToMark') + 220);
  assert.doesNotMatch(routeToMarkBlock, /navState\.busy/, 'routeToMark must not be blocked by stale navState.busy');
});

test('Ruta do Korak A4: active/snap map badge z-index strictly above inactive & Touch routeFitMap topPad clears #gScaleBar', () => {
  const drawSrc = fs.readFileSync(new URL('./js/nav/route-map-draw.js', import.meta.url), 'utf8');
  const badgeZMatch = drawSrc.match(/zIndexOffset:\s*isSnap\s*\?\s*(-?\d+)\s*:\s*\(isActive\s*\?\s*(-?\d+)\s*:\s*(-?\d+)\)/);
  assert.ok(badgeZMatch, 'route-map-draw.js must define snap/active/inactive zIndexOffset for .vp-rt-map-badge');
  const snapOff = Number(badgeZMatch[1]);
  const activeOff = Number(badgeZMatch[2]);
  const inactiveOff = Number(badgeZMatch[3]);

  const inactiveZ = HikeMath.calcBridgeMarkerZIndex({ zIndexOffset: inactiveOff });
  const activeZ = HikeMath.calcBridgeMarkerZIndex({ zIndexOffset: activeOff });
  const snapZ = HikeMath.calcBridgeMarkerZIndex({ zIndexOffset: snapOff });
  const userLocZ = HikeMath.calcBridgeMarkerZIndex({ zIndexOffset: 1000, isUserLocation: true });

  assert.ok(inactiveZ >= 1, `inactiveZ (${inactiveZ}) must be >= 1`);
  assert.ok(activeZ > inactiveZ, `activeZ (${activeZ}) must be strictly greater than inactiveZ (${inactiveZ})`);
  assert.ok(snapZ >= activeZ, `snapZ (${snapZ}) must be >= activeZ (${activeZ})`);
  assert.ok(snapZ < userLocZ, `snapZ (${snapZ}) must remain strictly below user location marker (${userLocZ})`);

  const topPadMatch = drawSrc.match(/const\s+topPad\s*=\s*gTouchMode\s*\?\s*\[\s*(\d+)\s*,\s*(\d+)\s*\]\s*:\s*\[\s*(\d+)\s*,\s*(\d+)\s*\]/);
  assert.ok(topPadMatch, 'routeFitMap must define Touch and g-glove topPad arrays');
  assert.ok(Number(topPadMatch[2]) >= 96, `Touch topPad Y (${topPadMatch[2]}) must be >= 96 to clear #gScaleBar`);
  assert.equal(Number(topPadMatch[3]), 30, 'g-glove topPad X must remain 30');
  assert.equal(Number(topPadMatch[4]), 56, 'g-glove topPad Y must remain 56');
});

test('Zona povratka (1/7): resolveReturnCutoff — topographic sunset, -6° civil twilight & cached storm cutoff', () => {
  const lat = 43.8563, lng = 18.4131;
  const noonMs = new Date(2026, 5, 21, 12, 0, 0, 0).getTime();
  // Flat horizon vs 18° western mountain ridge (az ~ 250°..310°)
  const flatAngles = new Float32Array(72).fill(0);
  const ridgeAngles = new Float32Array(72).fill(0);
  for (let i = 50; i <= 63; i++) ridgeAngles[i] = 18;
  const flatRes = HikeMath.resolveReturnCutoff({ lat, lng, nowMs: noonMs, horizonProfile: { anglesDeg: flatAngles, stepDeg: 5, validCount: 72 }, marginMin: 30, useStormCutoff: false });
  const ridgeRes = HikeMath.resolveReturnCutoff({ lat, lng, nowMs: noonMs, horizonProfile: { anglesDeg: ridgeAngles, stepDeg: 5, validCount: 72 }, marginMin: 30, useStormCutoff: false });
  assert.equal(flatRes.isAfterSunset, false);
  assert.equal(ridgeRes.isAfterSunset, false);
  assert.ok(ridgeRes.topoSunsetMs < flatRes.topoSunsetMs - 15 * 60000, 'Western ridge must move topographic sunset earlier');
  assert.ok(ridgeRes.eveningLossMin > 15, `Expected eveningLossMin > 15, got ${ridgeRes.eveningLossMin}`);
  assert.ok(ridgeRes.civilTwilightEndMs > ridgeRes.topoSunsetMs, 'Civil twilight (-6°) must follow topographic sunset');
  assert.ok(ridgeRes.twilightBudgetMin > ridgeRes.budgetMin, 'Twilight budget must exceed safe sunset budget');
  assert.equal(ridgeRes.cutoffReason, 'topo_sunset');

  // Cached storm cutoff (15:00 local time, nearby & fresh) overrides later sunset
  const pad = (n) => String(n).padStart(2, '0');
  const d15 = new Date(2026, 5, 21, 15, 0, 0, 0);
  const offsetSec = -d15.getTimezoneOffset() * 60;
  const iso13 = `${d15.getFullYear()}-${pad(d15.getMonth() + 1)}-${pad(d15.getDate())}T13:00`;
  const iso15 = `${d15.getFullYear()}-${pad(d15.getMonth() + 1)}-${pad(d15.getDate())}T15:00`;
  const stormSnap = {
    ll: { lat, lng },
    fetchedAtMs: noonMs - 30 * 60000,
    raw: {
      offsetSec,
      hourly: {
        time: [iso13, iso15],
        weather_code: [1, 95],
        precipitation: [0, 6.5],
        wind_gusts_10m: [12, 62]
      }
    }
  };
  const stormRes = HikeMath.resolveReturnCutoff({ lat, lng, nowMs: noonMs, horizonProfile: { anglesDeg: flatAngles, stepDeg: 5, validCount: 72 }, marginMin: 30, useStormCutoff: true, weatherSnapshot: stormSnap });
  assert.equal(stormRes.cutoffReason, 'storm');
  assert.equal(stormRes.stormActive, true);
  assert.equal(stormRes.cutoffMs, d15.getTime());
  assert.ok(stormRes.budgetMin < flatRes.budgetMin - 60, 'Storm at 15:00 must shrink budget significantly');

  // Stale (>6h) or far (>25 km) weather must be ignored
  const staleRes = HikeMath.evaluateStormCutoff({ ...stormSnap, fetchedAtMs: noonMs - 7 * 3600000 }, lat, lng, noonMs);
  assert.equal(staleRes.triggered, false);
  assert.equal(staleRes.reason, 'stale');
  const farRes = HikeMath.evaluateStormCutoff({ ...stormSnap, ll: { lat: lat + 0.4, lng } }, lat, lng, noonMs);
  assert.equal(farRes.triggered, false);
  assert.equal(farRes.reason, 'far');
  const clearSnap = {
    ll: { lat, lng },
    fetchedAtMs: noonMs,
    raw: { offsetSec, hourly: { time: [iso15], weather_code: [2], precipitation: [0.4], wind_gusts_10m: [20] } }
  };
  const clearRes = HikeMath.evaluateStormCutoff(clearSnap, lat, lng, noonMs);
  assert.equal(clearRes.triggered, false);
  assert.equal(clearRes.reason, 'clear');
});

test('Zona povratka (2/7): computeReturnPolarGrid — return-slope asymmetry (summit downhill return > valley uphill return)', () => {
  const baseLat = 43.85, baseLng = 18.40;
  // Terrain rises steeply to the North (+25% grade -> summit), drops steeply to the South (-25% grade -> deep valley)
  // Returning from North summit goes DOWNHILL (-25% -> faster than climbing back up from South valley +25%!)
  const sampleSlope = (la) => {
    const dyM = (la - baseLat) * 111320;
    return 1200 + dyM * 0.25;
  };
  const grid = HikeMath.computeReturnPolarGrid(baseLat, baseLng, sampleSlope, { rays: 12, steps: 40, stepM: 120 });
  assert.ok(grid && grid.tRetMin instanceof Float32Array);
  assert.equal(grid.partialDem, false);
  const stride = grid.steps + 1;
  const tReturnFromNorthSummit = grid.tRetMin[0 * stride + 20]; // az = 0° (North, 2.4 km)
  const tReturnFromSouthValley = grid.tRetMin[6 * stride + 20]; // az = 180° (South, 2.4 km)
  assert.ok(tReturnFromNorthSummit < tReturnFromSouthValley * 0.75, `Return from summit (${tReturnFromNorthSummit.toFixed(1)}m) must be significantly faster than climbing out of valley (${tReturnFromSouthValley.toFixed(1)}m)`);

  // Safe polygon radius toward summit (North) must exceed radius toward deep valley (South) for same 45 min budget
  const poly = HikeMath.interpolateReturnPolygon(grid, 45, 1.0, 0);
  const northPt = poly.safeRing[0]; // ray 0 = North
  const southPt = poly.safeRing[6]; // ray 6 = South
  const northR = HikeMath.haversineApproxM(baseLat, baseLng, northPt[1], northPt[0]);
  const southR = HikeMath.haversineApproxM(baseLat, baseLng, southPt[1], southPt[0]);
  assert.ok(northR > southR * 1.25, `Safe radius toward summit (${northR.toFixed(0)}m) must exceed valley (${southR.toFixed(0)}m)`);
});

test('Zona povratka (3/7): interpolateReturnPolygon & evaluatePointReturn — 0ms shrink, RFC 7946 hole winding & >14.4 km extrapolation', () => {
  const baseLat = 43.85, baseLng = 18.40;
  const grid = HikeMath.computeReturnPolarGrid(baseLat, baseLng, () => 1000);
  const poly120 = HikeMath.interpolateReturnPolygon(grid, 120, 1.0, 150);
  const poly60 = HikeMath.interpolateReturnPolygon(grid, 60, 1.0, 90);
  assert.equal(poly120.safeRing.length, HikeMath.RETURN_ZONE_RAYS + 1);
  assert.equal(poly120.twilightRing.length, HikeMath.RETURN_ZONE_RAYS + 1);
  assert.ok(poly60.maxRadiusM < poly120.maxRadiusM * 0.6, 'Shrinking budget from 120m to 60m must shrink polygon');

  // RFC 7946 spotlight polygon: outer world ring CCW (+area), inner safe hole CW (-area)
  assert.ok(poly120.spotlightFeature && poly120.spotlightFeature.geometry.type === 'Polygon');
  const [outer, hole] = poly120.spotlightFeature.geometry.coordinates;
  const signedArea = (ring) => {
    let s = 0;
    for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    return s * 0.5;
  };
  assert.ok(signedArea(outer) > 0, 'Outer world ring must be CCW (>0)');
  assert.ok(signedArea(hole) < 0, 'Inner safe cutout hole must be CW (<0)');

  // Extrapolation beyond 14.4 km must stay finite (0 NaN) and set extrapolated: true
  const farPt = HikeMath.destinationPoint(baseLat, baseLng, 20000, 90);
  const ev = HikeMath.evaluatePointReturn(grid, farPt.lat, farPt.lng, 1.0, 120);
  assert.equal(ev.extrapolated, true);
  assert.equal(ev.inside, false);
  assert.ok(Number.isFinite(ev.returnMin) && ev.returnMin > 180);
  assert.ok(Number.isFinite(ev.distToEdgeM) && ev.distToEdgeM < 0);
});

test('Zona povratka (4/7): estimateRecentPaceFactor & resolveReturnPace — Tobler-normalized GPS track, clamping & fallback', () => {
  const baseLat = 43.85, baseLng = 18.40;
  const t0 = 1780000000000;
  // Fast uphill hiker: 400 m horizontal + 60 m gain (+15% slope) in 4 min (~6.0 km/h vs Tobler ~3.0 km/h) -> factor > 1.2 clamped <= 1.50
  const fastUphill = [0, 1, 2, 3, 4].map((i) => {
    const p = HikeMath.destinationPoint(baseLat, baseLng, i * 100, 0);
    return { lat: p.lat, lng: p.lng, eleM: 1000 + i * 15, ts: t0 + i * 60000 };
  });
  const fastEst = HikeMath.estimateRecentPaceFactor(fastUphill, t0 + 4 * 60000);
  assert.equal(fastEst.source, 'gps');
  assert.ok(fastEst.factor > 1.15 && fastEst.factor <= HikeMath.RETURN_ZONE_PACE_MAX);

  // Normal downhill hiker at DIN 33466 downhill speed (~2.86 km/h = 48 m/min on -10% grade) must stay near 1.0
  const normalDownhill = [0, 1, 2, 3, 4].map((i) => {
    const p = HikeMath.destinationPoint(baseLat, baseLng, i * 48, 180);
    return { lat: p.lat, lng: p.lng, eleM: 1200 - i * 4.8, ts: t0 + i * 60000 };
  });
  const downEst = HikeMath.estimateRecentPaceFactor(normalDownhill, t0 + 4 * 60000);
  assert.equal(downEst.source, 'gps');
  assert.ok(downEst.factor >= 0.85 && downEst.factor <= 1.15, `Downhill DIN 33466 factor should stay near 1.0, got ${downEst.factor}`);

  // Short/stationary track falls back cleanly to 1.0
  const shortEst = HikeMath.estimateRecentPaceFactor([{ lat: baseLat, lng: baseLng, eleM: 1000, ts: t0 }, { lat: baseLat, lng: baseLng, eleM: 1000, ts: t0 + 30000 }], t0 + 30000);
  assert.equal(shortEst.source, 'fallback');
  assert.equal(shortEst.factor, 1.0);
  assert.equal(HikeMath.resolveReturnPace('easy', fastUphill, { nowMs: t0 + 4 * 60000 }).factor, 0.80);
  assert.equal(HikeMath.resolveReturnPace('fast', fastUphill, { nowMs: t0 + 4 * 60000 }).factor, 1.25);
});

test('Zona povratka (5/7): computeRouteTurnaround — Planiraj rutu (with eleM) & Ruta do (flat without eleM, 0 NaN)', () => {
  const baseLat = 43.85, baseLng = 18.40;
  const nowMs = 1780000000000;
  const planSamples = Array.from({ length: 11 }, (_, i) => {
    const p = HikeMath.destinationPoint(baseLat, baseLng, i * 600, 45);
    return { lat: p.lat, lng: p.lng, eleM: 1000 + i * 60 }; // 6 km, +600 m
  });
  const taPlan = HikeMath.computeRouteTurnaround(planSamples, null, { nowMs, budgetMin: 90, paceFactor: 1.0 });
  assert.ok(taPlan && taPlan.reachableEnd === false);
  assert.ok(Number.isFinite(taPlan.lat) && Number.isFinite(taPlan.lng));
  assert.ok(taPlan.distM > 1500 && taPlan.distM < 5500, `Expected interpolated turnaround distM, got ${taPlan.distM}`);
  assert.ok(taPlan.turnaroundMs > nowMs && taPlan.outMin > 0 && taPlan.returnMinAtPoint > 0);
  assert.ok(Math.abs((taPlan.outMin + taPlan.returnMinAtPoint) - 90) < 0.5);

  // Flat Ruta do points without eleM -> 0 NaN
  const flatPts = planSamples.map(({ lat, lng }) => ({ lat, lng }));
  const taFlat = HikeMath.computeRouteTurnaround(flatPts, null, { nowMs, budgetMin: 300, paceFactor: 1.0 });
  assert.ok(taFlat && taFlat.reachableEnd === true);
  assert.ok(Number.isFinite(taFlat.distM) && Number.isFinite(taFlat.turnaroundMs));
});

test('Zona povratka (6/7): computeTomorrowStartMs & Sutra (08:00) simulation after sunset', () => {
  const lat = 43.8563, lng = 18.4131;
  const lateNightMs = new Date(2026, 5, 21, 22, 30, 0, 0).getTime();
  const liveCutoff = HikeMath.resolveReturnCutoff({ lat, lng, nowMs: lateNightMs, marginMin: 30 });
  assert.equal(liveCutoff.isAfterSunset, true);
  assert.equal(liveCutoff.budgetMin, 0);
  const liveDec = HikeMath.computeDecisionMetrics({
    cutoffMs: liveCutoff.cutoffMs, nowMs: lateNightMs, marginMin: 30,
    budgetMin: liveCutoff.budgetMin, returnMinFromUser: 0, isAfterSunset: liveCutoff.isAfterSunset
  });
  assert.equal(liveDec.status, 'after_sunset');

  const tomMs = HikeMath.computeTomorrowStartMs(lateNightMs);
  const tomDate = new Date(tomMs);
  assert.equal(tomDate.getHours(), 8);
  assert.equal(tomDate.getMinutes(), 0);
  assert.equal(tomDate.getDate(), 22);

  const tomCutoff = HikeMath.resolveReturnCutoff({ lat, lng, nowMs: tomMs, marginMin: 30 });
  assert.equal(tomCutoff.isAfterSunset, false);
  assert.ok(tomCutoff.budgetMin > 600, `Expected full summer daytime budget > 600 min, got ${tomCutoff.budgetMin}`);
  const tomDec = HikeMath.computeDecisionMetrics({
    cutoffMs: tomCutoff.cutoffMs, nowMs: tomMs, marginMin: 30,
    budgetMin: tomCutoff.budgetMin, returnMinFromUser: 0, isAfterSunset: false
  });
  assert.equal(tomDec.status, 'safe');
});

test('Zona povratka (7/7): relief-worker computeReturnZone (cacheOnly, 0 fetch) + Field Swiss hygiene & singleton contracts', async () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const { createReliefWorkerHandler } = await import('./js/bridge/relief-worker.js');

  let fetchCalls = 0;
  const posted = [];
  const handler = createReliefWorkerHandler({
    openCache: async () => ({ match: async () => null }),
    fetchImpl: async () => { fetchCalls++; throw new Error('Network forbidden in cacheOnly computeReturnZone'); },
    postMessage: (msg, transfer) => posted.push({ msg, transfer })
  });
  await handler.handleMessage({ type: 'computeReturnZone', id: 77, lat: 43.8563, lng: 18.4131, radiusM: 2000, gridSize: 32, cellM: 150 });
  assert.equal(fetchCalls, 0, 'computeReturnZone must perform 0 network fetch calls');
  assert.equal(posted.length, 1);
  assert.equal(posted[0].msg.id, 77);
  assert.ok(posted[0].msg.costGrid && posted[0].msg.costGrid.costMin instanceof Float32Array);
  assert.ok(posted[0].msg.costGrid.eleM instanceof Float32Array && posted[0].msg.costGrid.ascentM instanceof Uint16Array);
  assert.equal(posted[0].msg.loadedTiles, 0);
  assert.ok(posted[0].transfer.every((b) => b instanceof ArrayBuffer), 'All transferables must be valid ArrayBuffers');

  // True Unicode minus & never -0
  assert.equal(HikeMath.formatSignedMinutes(-0.2), '0 min');
  assert.equal(HikeMath.formatSignedMinutes(-14), '\u221214 min');
  assert.equal(HikeMath.formatReturnSlopeLabel(-0.3), '0% ravno');
  assert.equal(HikeMath.formatReturnSlopeLabel(-8.2), '\u22128% nizbrdo');
  assert.equal(HikeMath.formatReturnSlopeLabel(8.2), '+8% uzbrdo');

  // Field Swiss hygiene on all new UI/CSS/core Return Zone files
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
  const uiFiles = [
    './js/ui/return-zone-view.js',
    './js/ui/return-zone-card.js',
    './js/core/return-zone-layer.js',
    './js/core/return-zone-engine.js',
    './css/core/08j-vp-return-zone.css'
  ];
  for (const rel of uiFiles) {
    const src = read(rel);
    assert.doesNotMatch(src, /style\s*=/i, `${rel} must have 0 inline style=`);
    assert.doesNotMatch(src, /\.g-sel\b|\bg-sel\b/, `${rel} must have 0 .g-sel classes`);
    assert.doesNotMatch(src, emojiRe, `${rel} must have 0 emojis`);
    assert.doesNotMatch(src, /getImageData\s*\(/, `${rel} must have 0 main-thread getImageData calls`);
  }
  const viewSrc = read('./js/ui/return-zone-view.js');
  assert.doesNotMatch(viewSrc, /vp-close|&times;|×/, 'Return Zone card must have NO × close button');
  const piViewSrc = read('./js/ui/point-info-view.js');
  assert.doesNotMatch(piViewSrc, /data-vp-act="return-zone"|Zona povratka/, 'Korak A6: Info tačke must not expose Zona povratka');
  const coreSrc = read('./js/app-core.js');
  const uiSrc = read('./js/app-ui.js');
  assert.doesNotMatch(coreSrc, /window\.gReturnZone|window\.ReturnZone/, 'app-core.js must add 0 new window.* globals');
  assert.doesNotMatch(uiSrc, /window\.gReturnZone|window\.ReturnZone/, 'app-ui.js must add 0 new window.* globals');
});

test('Zona povratka (A1b): resolveReturnRouteHandoff (TTL & sanitization) + compact 360px labels & combined offline note', () => {
  const t0 = 1780000000000;
  const validSnap = {
    kind: 'plan',
    savedAt: t0,
    pts: [{ lat: 44.216, lng: 17.886, eleM: 320 }, { lat: 44.245, lng: 17.955, eleM: 980 }]
  };
  const live = HikeMath.resolveReturnRouteHandoff(validSnap, t0 + 12000, 60000);
  assert.ok(live && live.kind === 'plan' && live.pts.length === 2);
  assert.equal(live.pts[1].eleM, 980);
  assert.equal(HikeMath.resolveReturnRouteHandoff(validSnap, t0 + 61000, 60000), null, 'Expired stash must return null');
  assert.equal(HikeMath.resolveReturnRouteHandoff({ kind: 'plan', savedAt: t0, pts: [{ lat: 44.2, lng: 17.8 }] }, t0 + 1000, 60000), null);

  const presOpen = HikeMath.buildReturnZonePresentation({
    cutoff: { hasTopo: true, eveningLossMin: 0, sunsetMs: Date.UTC(2026, 11, 21, 14, 12) },
    pace: { mode: 'auto', isAuto: false, factor: 1.0, label: 'Normalno' },
    decision: { status: 'safe', decisionMin: 75, budgetMin: 120, returnMin: 45 },
    turnaround: { distM: 2700, turnaroundMs: Date.UTC(2026, 11, 21, 13, 14), reachableEnd: false },
    tzOffsetMin: 60
  });
  assert.equal(presOpen.sunsetSub, 'Bez brda');
  assert.equal(presOpen.paceSub, 'Ručno · 1.0×');
  assert.equal(presOpen.turnaroundShort, 'Okret 14:14');

  const presOffline = HikeMath.buildReturnZonePresentation({
    partialDem: true,
    useStormCutoff: true,
    cutoff: { hasTopo: false, sunsetMs: Date.UTC(2026, 11, 21, 14, 11), storm: { reason: 'missing' } },
    decision: { status: 'safe', decisionMin: 90, budgetMin: 120, returnMin: 30 },
    tzOffsetMin: 60
  });
  assert.equal(presOffline.sunsetSub, 'Astro · bez DEM');
  assert.equal(presOffline.noteText, 'Djelomičan DEM · Oluja: bez keša');
});

test('Zona povratka (A2-1): formatReturnZoneRouteBadge covers all statuses, turnaround, Unicode minus & never -0', () => {
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

  const loading = HikeMath.formatReturnZoneRouteBadge({ loading: true });
  assert.equal(loading.status, 'loading');
  assert.equal(loading.pillText, 'Zona · Računam…');

  const dark = HikeMath.formatReturnZoneRouteBadge({ decision: { status: 'after_sunset', decisionMin: -20 } });
  assert.equal(dark.status, 'after_sunset');
  assert.equal(dark.pillText, 'Mrak · Sutra ›');

  const turn = HikeMath.formatReturnZoneRouteBadge({
    decision: { status: 'warn', decisionMin: 18 },
    turnaround: { distM: 2700, turnaroundMs: Date.UTC(2026, 11, 21, 13, 14), reachableEnd: false },
    tzOffsetMin: 60
  });
  assert.equal(turn.status, 'warn');
  assert.equal(turn.pillText, 'Okret 2,7 km ›');
  assert.equal(turn.lineText, 'Okret 2,7 km · 14:14 ›');

  const safe = HikeMath.formatReturnZoneRouteBadge({
    decision: { status: 'safe', decisionMin: 72 },
    turnaround: { reachableEnd: true }
  });
  assert.equal(safe.status, 'safe');
  assert.equal(safe.pillText, 'Povratak +1h 12m ›');
  assert.equal(safe.lineText, 'Ruta sigurna · +1h 12m ›');

  const negZero = HikeMath.formatReturnZoneRouteBadge({ decision: { status: 'risk', decisionMin: -0.2 } });
  assert.equal(negZero.pillText, 'Povratak 0 min ›');
  assert.doesNotMatch(negZero.pillText, /\u22120|-0/);

  const risk = HikeMath.formatReturnZoneRouteBadge({ decision: { status: 'risk', decisionMin: -15 } });
  assert.equal(risk.status, 'risk');
  assert.equal(risk.pillText, 'Povratak \u221215 min ›');

  for (const out of [loading, dark, turn, safe, negZero, risk]) {
    assert.doesNotMatch(out.pillText, emojiRe);
    assert.doesNotMatch(out.lineText, emojiRe);
  }
});

test('Zona povratka (A2-2): overlay route sync helpers, Ruta do & Planiraj rutu integration, zero-X & strict boundaries', async () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const syncMod = await import('./js/core/return-zone-route-sync.js');

  assert.equal(syncMod.extractRoutePointsFromSnap({ prof: 'car', rPts: [{ lat: 44.2, lng: 17.8 }, { lat: 44.3, lng: 17.9 }] }), null, 'Car profile must be rejected');
  assert.equal(syncMod.extractRoutePointsFromSnap({ waypoints: [{ lat: 44.2, lng: 17.8 }] }), null, '< 2 waypoints must be rejected');
  const ext = syncMod.extractRoutePointsFromSnap({
    kind: 'plan',
    waypoints: [{ lat: 44.216, lng: 17.886 }, { lat: 44.265, lng: 17.855 }],
    segments: [{ pts: [{ lat: 44.216, lng: 17.886, alt: 320 }, { lat: 44.265, lng: 17.855, alt: 1050 }] }]
  });
  assert.ok(ext && ext.pts.length === 2 && ext.pts[0].eleM === 320);

  assert.equal(syncMod.hasBaseMovedBeyond({ lat: 44.216, lng: 17.886 }, { lat: 44.2161, lng: 17.886 }, 50), false, '11m shift must reuse grid');
  assert.equal(syncMod.hasBaseMovedBeyond({ lat: 44.216, lng: 17.886 }, { lat: 44.217, lng: 17.886 }, 50), true, '111m shift must trigger recalc');
  assert.equal(syncMod.buildOverlaySummary({ active: true, overlayVisible: true, cardOpen: true }, 'route').active, false, 'Full card must not report overlay-only summary');

  const rtCard = read('./js/nav/route-card.js');
  const rtView = read('./js/nav/route-view.js');
  const rtPlan = read('./js/nav/route-planner.js');
  const rpViews = read('./js/ui/route-plan-views.js');
  const rpCard = read('./js/ui/route-plan-card.js');
  const stripCss = read('./css/core/08k-vp-rz-strip.css');
  const layerSrc = read('./js/core/return-zone-layer.js');
  const menuSrc = read('./js/ui/menu-items.js');

  assert.doesNotMatch(rtCard, /rtCloseBtn|vp-rt-close|&times;|×/, 'Ruta do must have 0 × close buttons');
  assert.match(rtCard, /data-vp-act="rz-toggle"/);
  assert.match(rtCard, /data-vp-act="rz-open"/);
  assert.match(rtView, /stopOverlayOnly\('route'\)/);
  assert.match(rtView, /promoteOverlayToCard\(\)/);
  assert.match(rtPlan, /stopOverlayOnly\('route'\)/);
  assert.match(rpViews, /vp-acts-4/);
  assert.match(rpViews, /data-vp-rp="rz-toggle" data-vp-act="rz-toggle"/);
  assert.match(rpViews, /data-vp-rp="rz-open" data-vp-act="rz-open"/);
  assert.match(rpCard, /stopOverlayOnly\('route-plan'\)/);
  assert.match(rpCard, /promoteOverlayToCard\(\)/);
  assert.match(layerSrc, /!snap\.hideBasePin/);

  // Zero direct return-zone-engine imports outside app-core.js
  for (const rel of ['./js/nav/route-card.js', './js/nav/route-view.js', './js/nav/route-planner.js', './js/ui/route-plan-views.js', './js/ui/route-plan-card.js']) {
    const s = read(rel);
    assert.doesNotMatch(s, /return-zone-engine\.js/, `${rel} must use coreState.returnZoneApi, never direct engine import`);
  }

  // Strict 3-theme separation & Field Swiss hygiene on new CSS/JS
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
  assert.match(stripCss, /body\.sat-on:not\(\[data-theme="night"\]\):not\(\.g-night\)/);
  assert.match(stripCss, /body\[data-theme="night"\]/);
  for (const rel of ['./css/core/08k-vp-rz-strip.css', './js/core/return-zone-route-sync.js', './js/nav/route-card.js', './js/ui/route-plan-views.js']) {
    const s = read(rel);
    assert.doesNotMatch(s, /style\s*=/i, `${rel} must have 0 inline style=`);
    assert.doesNotMatch(s, /\.g-sel\b|\bg-sel\b/, `${rel} must have 0 .g-sel`);
    const cleaned = rel === './js/ui/route-plan-views.js' ? s.replaceAll('Sačuvano ✓', 'Sačuvano') : s;
    assert.doesNotMatch(cleaned, emojiRe, `${rel} must have 0 emojis`);
  }

  // Ruler menu item count unchanged (0 new items)
  assert.doesNotMatch(menuSrc, /rz-toggle|rz-open/, 'Ruler menu must not add Return Zone overlay entries');
});

test('Zona povratka (A3-1): SAC/DIN 33466 calibration — Zenica <-> Lisac downhill/uphill & +500/-500m ridge', () => {
  // 1. Lisac (1300 m) -> Zenica (330 m): 7.6 km air (9.5 km eff @ 1.25x), -970 m downhill
  const downMin = HikeMath.calcHikingEdgeMinutes(7600, -970, { tortuosity: HikeMath.RETURN_ZONE_TORTUOSITY, offRoute: true });
  assert.ok(downMin >= 195 && downMin <= 225, `Lisac->Zenica downhill should match DIN 33466 (~201-225 min), got ${downMin.toFixed(1)}`);

  // 2. Zenica (330 m) -> Lisac (1300 m): 7.6 km air (9.5 km eff @ 1.25x), +970 m uphill
  const upMin = HikeMath.calcHikingEdgeMinutes(7600, +970, { tortuosity: HikeMath.RETURN_ZONE_TORTUOSITY, offRoute: true });
  assert.ok(upMin >= 258 && upMin <= 285, `Zenica->Lisac uphill should match DIN 33466 (~265 min), got ${upMin.toFixed(1)}`);
  assert.ok(upMin > downMin + 45, 'Uphill return must be substantially slower than downhill return');

  // 3. Ridge +500 / -500 m over 8 km (4 km up +500 m, 4 km down -500 m): net dh = 0, real cumulative D+/D-
  const baseLat = 44.216, baseLng = 17.886;
  const ridgeGrid = HikeMath.computeReturnCostGrid(baseLat, baseLng, (lat, lng) => {
    const dx = (lng - baseLng) * 111320 * Math.cos((baseLat * Math.PI) / 180);
    const dy = (lat - baseLat) * 111320;
    const d = Math.hypot(dx, dy);
    if (d <= 4000) return 500 + (d / 4000) * 500;
    return Math.max(500, 1000 - ((d - 4000) / 4000) * 500);
  }, { size: 120, cellM: 150 });
  const flatGrid = HikeMath.computeReturnCostGrid(baseLat, baseLng, () => 500, { size: 120, cellM: 150 });

  const pt8km = HikeMath.destinationPoint(baseLat, baseLng, 8000, 90);
  const evRidge = HikeMath.evaluateGridReturn(ridgeGrid, pt8km.lat, pt8km.lng, 1.0, 300);
  const evFlat = HikeMath.evaluateGridReturn(flatGrid, pt8km.lat, pt8km.lng, 1.0, 300);
  assert.ok(evRidge.returnMin > evFlat.returnMin + 60, `Ridge +500/-500m (${evRidge.returnMin.toFixed(1)}) must be >60 min slower than flat (${evFlat.returnMin.toFixed(1)})`);
  assert.ok(evRidge.ascentM >= 420 && evRidge.ascentM <= 560, `Expected real cumulative ascent ~500m, got ${evRidge.ascentM}`);
  assert.ok(evRidge.descentM >= 420 && evRidge.descentM <= 560, `Expected real cumulative descent ~500m, got ${evRidge.descentM}`);

  const summary = HikeMath.formatReturnElevSummary(evRidge.ascentM, evRidge.descentM, 0);
  assert.match(summary, /\+\d+\/\u2212\d+ m/, `Ridge elevation summary must show +D+/−D− m, got ${summary}`);
  assert.doesNotMatch(summary, /0% ravno/);
});

test('Zona povratka (A3-2): 2D Reverse Dijkstra direction, cliff barrier (>39°), summit base & Marching Squares sentinel + RFC 7946', () => {
  const baseLat = 44.216, baseLng = 17.886;

  // Direction asymmetry on a linear east-west slope (+20% going east)
  const slopeSummitBase = HikeMath.computeReturnCostGrid(baseLat, baseLng, (lat, lng) => {
    const dx = (lng - baseLng) * 111320 * Math.cos((baseLat * Math.PI) / 180);
    return 1200 - Math.max(0, dx) * 0.20;
  }, { size: 48, cellM: 150 });
  const slopeValleyBase = HikeMath.computeReturnCostGrid(baseLat, baseLng, (lat, lng) => {
    const dx = (lng - baseLng) * 111320 * Math.cos((baseLat * Math.PI) / 180);
    return 400 + Math.max(0, dx) * 0.20;
  }, { size: 48, cellM: 150 });
  const eastPt = HikeMath.destinationPoint(baseLat, baseLng, 2100, 90);
  const tUp = HikeMath.evaluateGridReturn(slopeSummitBase, eastPt.lat, eastPt.lng, 1.0, 120).returnMin;
  const tDown = HikeMath.evaluateGridReturn(slopeValleyBase, eastPt.lat, eastPt.lng, 1.0, 120).returnMin;
  assert.ok(tUp > tDown + 12, `Returning uphill (${tUp.toFixed(1)}) must be slower than downhill (${tDown.toFixed(1)})`);

  // Cliff barrier (>39°, |grade| > 0.80) across east axis -> Dijkstra must detour around cliff
  const cliffGrid = HikeMath.computeReturnCostGrid(baseLat, baseLng, (lat, lng) => {
    const dx = (lng - baseLng) * 111320 * Math.cos((baseLat * Math.PI) / 180);
    const dy = (lat - baseLat) * 111320;
    if (dx > 500 && dx < 950 && Math.abs(dy) < 900) return 1500;
    return 500;
  }, { size: 48, cellM: 150 });
  const flatSmall = HikeMath.computeReturnCostGrid(baseLat, baseLng, () => 500, { size: 48, cellM: 150 });
  const behindCliff = HikeMath.destinationPoint(baseLat, baseLng, 1500, 90);
  const evDetour = HikeMath.evaluateGridReturn(cliffGrid, behindCliff.lat, behindCliff.lng, 1.0, 200);
  const evDirect = HikeMath.evaluateGridReturn(flatSmall, behindCliff.lat, behindCliff.lng, 1.0, 200);
  assert.ok(Number.isFinite(evDetour.returnMin) && evDetour.extrapolated === false, 'Point behind cliff must remain reachable via detour');
  assert.ok(evDetour.returnMin > evDirect.returnMin * 1.25, `Detour around cliff (${evDetour.returnMin.toFixed(1)}) must exceed direct flat (${evDirect.returnMin.toFixed(1)})`);

  // Steep summit Base (u === baseIdx allowCliff: true) must NOT block neighbors
  const spireGrid = HikeMath.computeReturnCostGrid(baseLat, baseLng, (lat, lng) => {
    const dx = (lng - baseLng) * 111320 * Math.cos((baseLat * Math.PI) / 180);
    const dy = (lat - baseLat) * 111320;
    return Math.hypot(dx, dy) < 100 ? 1500 : 1200;
  }, { size: 24, cellM: 150 });
  const nearSpire = HikeMath.destinationPoint(baseLat, baseLng, 450, 90);
  const evSpire = HikeMath.evaluateGridReturn(spireGrid, nearSpire.lat, nearSpire.lng, 1.0, 120);
  assert.ok(Number.isFinite(evSpire.returnMin) && evSpire.extrapolated === false, 'Steep summit Base must allow stepping out to neighbors');

  // Marching Squares with Infinity sentinel border: huge budget caps cleanly as closed ring + RFC 7946 spotlight
  const polyCapped = HikeMath.extractIsochronePolygon(flatSmall, 999, 1.0, 1050);
  assert.ok(polyCapped.safeRing.length >= 4, 'Capped budget must still close ring via Infinity sentinel border');
  assert.deepEqual(polyCapped.safeRing[0], polyCapped.safeRing[polyCapped.safeRing.length - 1], 'Safe ring must be closed');
  assert.ok(polyCapped.spotlightFeature && polyCapped.spotlightFeature.geometry.coordinates.length === 2, 'RFC 7946 spotlight must have outer + hole');

  const signedArea = (ring) => {
    let s = 0;
    for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    return s / 2;
  };
  assert.ok(signedArea(polyCapped.spotlightFeature.geometry.coordinates[0]) > 0, 'Outer world ring must be CCW');
  assert.ok(signedArea(polyCapped.spotlightFeature.geometry.coordinates[1]) < 0, 'Inner safe cutout hole must be CW');

  // Zero budget (MRAK) must return null
  const polyDark = HikeMath.extractIsochronePolygon(flatSmall, 0, 1.0, 0);
  assert.equal(polyDark, null);
});

test('Zona povratka (A3-3): Conservative missing-DEM fallback (2.8 km/h vs 5.04 km/h flat Tobler)', () => {
  const noDemEdge = HikeMath.calcHikingEdgeMinutes(1000, null, { tortuosity: HikeMath.RETURN_ZONE_TORTUOSITY, missingDem: true });
  assert.ok(noDemEdge > 25 && noDemEdge < 28, `Conservative missing-DEM edge should be ~26.8 min/km, got ${noDemEdge.toFixed(2)}`);

  const baseLat = 44.216, baseLng = 17.886;
  const noDemGrid = HikeMath.computeReturnCostGrid(baseLat, baseLng, () => NaN, { size: 32, cellM: 150 });
  assert.equal(noDemGrid.partialDem, true);
  const pt2km = HikeMath.destinationPoint(baseLat, baseLng, 2000, 90);
  const ev = HikeMath.evaluateGridReturn(noDemGrid, pt2km.lat, pt2km.lng, 1.0, 60);
  assert.ok(ev.returnMin > 50, `Missing-DEM 2 km return must be conservative (>50 min), got ${ev.returnMin.toFixed(1)}`);
});

test('Zona povratka (A3-4): Dual horizon sunset min(Baza, TI) — shaded user valley overrides open Base', () => {
  const baseLat = 44.216, baseLng = 17.886;
  const userLat = 44.245, userLng = 17.910;
  const nowMs = new Date(2026, 5, 21, 13, 0, 0, 0).getTime();

  const openAngles = new Float32Array(72).fill(0);
  const valleyAngles = new Float32Array(72).fill(0);
  for (let i = 45; i < 70; i++) valleyAngles[i] = 30;

  const openCutoff = HikeMath.resolveReturnCutoff({
    lat: baseLat, lng: baseLng, nowMs, marginMin: 30,
    horizonBase: { anglesDeg: openAngles, stepDeg: 5, validCount: 72 }
  });
  const dualCutoff = HikeMath.resolveReturnCutoff({
    lat: baseLat, lng: baseLng, userLat, userLng, nowMs, marginMin: 30,
    horizonBase: { anglesDeg: openAngles, stepDeg: 5, validCount: 72 },
    horizonUser: { anglesDeg: valleyAngles, stepDeg: 5, validCount: 72 }
  });

  assert.equal(openCutoff.sunsetSource, 'base');
  assert.equal(dualCutoff.sunsetSource, 'user', 'Shaded user valley must become limiting sunsetSource');
  assert.ok(dualCutoff.sunsetMs < openCutoff.sunsetMs - 20 * 60000, 'Dual horizon sunset must be strictly earlier (>20 min)');
  assert.ok(dualCutoff.budgetMin < openCutoff.budgetMin - 20, 'Safe budget must shrink accordingly');
});

test('Zona povratka (A3-5): Route-aware return & GPS-snapped computeRouteTurnaround', () => {
  const baseLat = 44.216, baseLng = 17.886;
  const nowMs = 1780000000000;
  const routePts = Array.from({ length: 17 }, (_, i) => {
    const p = HikeMath.destinationPoint(baseLat, baseLng, i * 500, 45);
    return { lat: p.lat, lng: p.lng, eleM: 400 + i * 50 };
  });

  const midPt = HikeMath.destinationPoint(routePts[8].lat, routePts[8].lng, 20, 135);
  const taMid = HikeMath.computeRouteTurnaround(routePts, null, {
    nowMs, budgetMin: 180, paceFactor: 1.0, userPt: midPt
  });
  assert.equal(taMid.snappedToRoute, true);
  assert.ok(taMid.routeReturn && taMid.routeReturn.source === 'route');
  assert.ok(Math.abs(taMid.routeReturn.distToBaseM - 4000) < 60, `Expected ~4000m back to A, got ${taMid.routeReturn.distToBaseM}`);
  assert.equal(taMid.routeReturn.ascentM, 0);
  assert.ok(Math.abs(taMid.routeReturn.descentM - 400) < 15, `Expected ~400m descent back to A, got ${taMid.routeReturn.descentM}`);
  assert.ok(taMid.distM > 4000 && taMid.turnaroundMs > nowMs, 'With 180 min budget, turnaround should lie ahead of user');

  const taLate = HikeMath.computeRouteTurnaround(routePts, null, {
    nowMs, budgetMin: 30, paceFactor: 1.0, userPt: midPt
  });
  assert.equal(taLate.snappedToRoute, true);
  assert.equal(taLate.outMin, 0);
  assert.equal(taLate.turnaroundMs, nowMs);
  assert.equal(taLate.reachableEnd, false);

  const farOff = HikeMath.destinationPoint(routePts[8].lat, routePts[8].lng, 800, 135);
  const taOff = HikeMath.computeRouteTurnaround(routePts, null, {
    nowMs, budgetMin: 180, paceFactor: 1.0, userPt: farOff
  });
  assert.equal(taOff.snappedToRoute, false);
  assert.equal(taOff.routeReturn, null);
});

test('Zona povratka (A3-6): Noise- & pause-resistant Auto GPS pace (rejects ±20m spikes, ignores 180s pause, uses DEM eleLookup)', () => {
  const baseLat = 44.216, baseLng = 17.886;
  const t0 = 1780000000000;

  const noisyFlat = [];
  for (let i = 0; i <= 20; i++) {
    const p = HikeMath.destinationPoint(baseLat, baseLng, i * 16.67, 0);
    noisyFlat.push({ lat: p.lat, lng: p.lng, eleM: 500 + (i % 2 === 0 ? 20 : -20), ts: t0 + i * 15000 });
  }
  const estNoisy = HikeMath.estimateRecentPaceFactor(noisyFlat, { nowMs: t0 + 20 * 15000 });
  assert.equal(estNoisy.source, 'gps');
  assert.ok(estNoisy.factor >= 0.85 && estNoisy.factor <= 1.15, `±20m GPS jitter must NOT inflate pace to 1.50x, got ${estNoisy.factor}`);

  const withPause = [];
  for (let i = 0; i <= 6; i++) {
    const p = HikeMath.destinationPoint(baseLat, baseLng, i * 66.67, 0);
    withPause.push({ lat: p.lat, lng: p.lng, eleM: 500, ts: t0 + i * 60000 });
  }
  const pauseEnd = t0 + 6 * 60000 + 180000;
  for (let i = 1; i <= 5; i++) {
    const p = HikeMath.destinationPoint(baseLat, baseLng, (6 + i) * 66.67, 0);
    withPause.push({ lat: p.lat, lng: p.lng, eleM: 500, ts: pauseEnd + i * 60000 });
  }
  const estPause = HikeMath.estimateRecentPaceFactor(withPause, { nowMs: pauseEnd + 5 * 60000 });
  assert.equal(estPause.source, 'gps');
  assert.ok(estPause.factor >= 0.88 && estPause.factor <= 1.12, `180s rest pause must not drag down pace, got ${estPause.factor}`);

  const estDem = HikeMath.estimateRecentPaceFactor(noisyFlat, { nowMs: t0 + 20 * 15000, eleLookup: () => 500 });
  assert.equal(estDem.source, 'gps');
  assert.ok(Math.abs(estDem.factor - 1.0) < 0.08, `DEM-backed flat 4 km/h walk should be ~1.0x, got ${estDem.factor}`);
});

test('Zona povratka (A3-7): relief-worker Z12 -> Z11 -> Z10 cacheOnly cascade + dual horizon (0 network fetch)', async () => {
  const { createReliefWorkerHandler } = await import('./js/bridge/relief-worker.js');
  const pngBytes = new Uint8Array(64);
  pngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let fetchCalls = 0;
  const posted = [];
  const rgba600 = new Uint8ClampedArray(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) {
    rgba600[i * 4] = 130;
    rgba600[i * 4 + 1] = 88;
    rgba600[i * 4 + 2] = 0;
    rgba600[i * 4 + 3] = 255;
  }

  const handler = createReliefWorkerHandler({
    openCache: async () => ({
      match: async (reqKey) => {
        const key = String(reqKey);
        if (key.includes('/alptopo-dem/11/')) {
          return { ok: true, status: 200, blob: async () => new Blob([pngBytes], { type: 'image/png' }) };
        }
        return null;
      }
    }),
    fetchImpl: async () => { fetchCalls++; throw new Error('Network forbidden in cacheOnly cascade'); },
    decodeTerrarium: async () => ({ width: 256, height: 256, grid: new Float32Array(256 * 256).fill(600) }),
    postMessage: (msg, transfer) => posted.push({ msg, transfer })
  });

  const baseLat = 44.216, baseLng = 17.886;
  const userPt = HikeMath.destinationPoint(baseLat, baseLng, 1200, 90);
  await handler.handleMessage({
    type: 'computeReturnZone', id: 88,
    lat: baseLat, lng: baseLng, userLat: userPt.lat, userLng: userPt.lng,
    radiusM: 2000, gridSize: 24, cellM: 150
  });

  assert.equal(fetchCalls, 0, 'Z12->Z11->Z10 cascade must make 0 network fetches');
  assert.equal(posted.length, 1);
  const res = posted[0].msg;
  assert.equal(res.id, 88);
  assert.ok(res.loadedTiles > 0, `Expected Z11 fallback tiles loaded, got ${res.loadedTiles}`);
  assert.equal(res.costGrid.demMinZoomUsed, 11, 'Expected demMinZoomUsed === 11');
  assert.ok(Math.abs(res.costGrid.baseEleM - 600) < 1, `Expected decoded Terrarium 600m, got ${res.costGrid.baseEleM}`);
  assert.ok(res.horizonBase && res.horizonBase.anglesDeg instanceof Float32Array, 'horizonBase must be computed');
  assert.ok(res.horizonUser && res.horizonUser.anglesDeg instanceof Float32Array, 'horizonUser must be computed for user >300m from Base');
});

test('Zona povratka (A3-8 / A4): Bright island + dual glowing boundary (4 GL layers, 24px icon, 1:1 base pin, Deep legend) & strict hygiene', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

  const palDay = HikeMath.getReturnZoneMapPalette('safe', 'day');
  const palSat = HikeMath.getReturnZoneMapPalette('safe', 'sat');
  const palNight = HikeMath.getReturnZoneMapPalette('safe', 'night');
  assert.equal(palDay.spotColor, '#0F172A');
  assert.equal(palDay.spotOp, 0.34);
  assert.equal(palSat.spotOp, 0.44);
  assert.equal(palNight.spotOp, 0.54);
  assert.equal(palDay.outerGlowOffset, 2);
  assert.equal(palDay.amberGlowOffset, -2.5);
  assert.equal(palDay.core, '#2563EB');
  assert.equal(palSat.core, '#38BDF8');
  assert.equal(palNight.core, '#38BDF8');

  const layerSrc = read('./js/core/return-zone-layer.js');
  for (const id of ['vp-rz-spot-fill', 'vp-rz-safe-outer-glow', 'vp-rz-safe-amber-glow', 'vp-rz-safe-line']) {
    assert.ok(layerSrc.includes(id), `return-zone-layer.js must define layer ${id}`);
  }
  const addedLayerIds = [...layerSrc.matchAll(/id:\s*(LYR_[A-Z_]+)/g)].map((m) => m[1]);
  assert.equal(addedLayerIds.length, 4, `return-zone-layer.js must add exact 4 GL layers, got ${addedLayerIds.length}`);
  for (const removed of ['id: \'vp-rz-safe-fill\'', 'id: \'vp-rz-twi-halo\'', 'id: \'vp-rz-twi-line\'', 'id: \'vp-rz-safe-halo\'']) {
    assert.ok(!layerSrc.includes(removed), `return-zone-layer.js must not add legacy layer ${removed}`);
  }

  const rzCss = read('./css/core/08j-vp-return-zone.css');
  const stripCss = read('./css/core/08k-vp-rz-strip.css');
  assert.match(rzCss, /\.vp-rz-ico-circle\s*\{[^}]*width:\s*24px[^}]*height:\s*24px[^}]*border-radius:\s*7px/s);
  assert.match(stripCss, /\.vp-rz-base-pin\s*\{[^}]*box-sizing:\s*border-box[^}]*aspect-ratio:\s*1\s*\/\s*1/s);
  assert.match(stripCss, /\.vp-rz-legend\b/);

  const viewSrc = read('./js/ui/return-zone-view.js');
  assert.match(viewSrc, /vp-rz-legend/, 'Deep Dive must render 1-line compact legend');

  const a3Files = [
    './js/math/return-zone-grid.js',
    './js/math/return-zone-contour.js',
    './js/math/return-zone-iso.js',
    './js/math/return-zone-model.js',
    './js/math/return-zone-present.js',
    './js/bridge/relief-worker-rz.js',
    './js/core/return-zone-worker.js',
    './js/core/return-zone-eval.js',
    './js/core/return-zone-engine.js',
    './js/core/return-zone-layer.js',
    './js/ui/return-zone-view.js',
    './css/core/08j-vp-return-zone.css',
    './css/core/08k-vp-rz-strip.css'
  ];
  for (const rel of a3Files) {
    const s = read(rel);
    assert.doesNotMatch(s, /style\s*=/i, `${rel} must have 0 inline style=`);
    assert.doesNotMatch(s, /\.g-sel\b|\bg-sel\b/, `${rel} must have 0 .g-sel`);
    assert.doesNotMatch(s, emojiRe, `${rel} must have 0 emojis`);
  }
  const evalSrc = read('./js/core/return-zone-eval.js');
  assert.doesNotMatch(evalSrc, /return-zone-engine\.js/, 'return-zone-eval.js must not import return-zone-engine.js');
});

test('Korak A3b: Planiraj rutu Satelit Dan WCAG isolation, promote mode reset & hygiene', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
  const routeCss = read('./css/core/08d-vp-route.css');
  const planCss = read('./css/core/14-vp-route-plan-card.css');
  const engJs = read('./js/core/return-zone-engine.js');
  assert.doesNotMatch(
    routeCss,
    /body\.sat-on:not\(\[data-theme="night"\]\):not\(\.g-night\)[^{]*\{[^}]*--vp-rp-line:\s*#38bdf8/i,
    '08d-vp-route.css must not group Satelit Dan with light-cyan #38bdf8 on translucent light bg'
  );
  assert.match(
    planCss,
    /body\.sat-on:not\(\[data-theme="night"\]\):not\(\.g-night\)[\s\S]*?button\.vp-rp-seg\.is-active[\s\S]*?background:\s*#0f172a/i,
    '14-vp-route-plan-card.css must use dark #0f172a bg for active/primary buttons in Satelit Dan'
  );
  assert.doesNotMatch(planCss, /#dcf0f7/i, '14-vp-route-plan-card.css must not use #dcf0f7');
  assert.match(
    engJs,
    /promoteReturnZoneOverlayToCard[\s\S]*?coreState\.mode\s*=\s*null/,
    'promoteReturnZoneOverlayToCard must cleanly reset stale route/routeplan mode to null'
  );
  for (const [rel, src] of [
    ['css/core/08d-vp-route.css', routeCss],
    ['css/core/14-vp-route-plan-card.css', planCss],
    ['js/core/return-zone-engine.js', engJs]
  ]) {
    assert.doesNotMatch(src, /style\s*=/i, `${rel} must have 0 inline style=`);
    assert.doesNotMatch(src, /\.g-sel\b|\bg-sel\b/, `${rel} must have 0 .g-sel`);
    assert.doesNotMatch(src, emojiRe, `${rel} must have 0 emojis`);
    assert.doesNotMatch(src, /window\.[a-zA-Z_$]/, `${rel} must not add new window.* globals`);
  }
});

test('Korak A4-1: Svijetlo ostrvo Return Zone — canonical CCW ring winding, computeDistanceToRingM & Do ivice hint', () => {
  const base = { lat: 44.2035, lng: 17.9078 };
  const costGrid = HikeMath.computeReturnCostGrid(base.lat, base.lng, () => 450, { gridSize: 24, cellM: 120, radiusM: 1200 });
  const poly = HikeMath.extractIsochronePolygon(costGrid, 20, 1.0, 45);
  assert.ok(poly && Array.isArray(poly.safeRing) && poly.safeRing.length >= 4, 'Expected valid safeRing');

  // Verify canonical CCW winding (signed geographic area > 0) so GL line-offset (+2 outside / -2.5 inside) is deterministic
  let signed2 = 0;
  for (let i = 0; i < poly.safeRing.length - 1; i++) {
    signed2 += poly.safeRing[i][0] * poly.safeRing[i + 1][1] - poly.safeRing[i + 1][0] * poly.safeRing[i][1];
  }
  assert.ok(signed2 > 0, `safeRing must be CCW (signed area > 0), got ${signed2}`);

  // computeDistanceToRingM on simple square ring around base
  const dLat = 0.0045; // ~500m
  const dLng = 0.0062; // ~500m
  const sq = [
    [base.lng - dLng, base.lat - dLat],
    [base.lng + dLng, base.lat - dLat],
    [base.lng + dLng, base.lat + dLat],
    [base.lng - dLng, base.lat + dLat],
    [base.lng - dLng, base.lat - dLat]
  ];
  const distCenter = HikeMath.computeDistanceToRingM(base, sq);
  assert.ok(Number.isFinite(distCenter) && distCenter > 420 && distCenter < 560, `Expected ~500m from center, got ${distCenter}`);
  const nearEdgePt = { lat: base.lat + dLat - 0.0005, lng: base.lng }; // ~55m from north edge
  const distNear = HikeMath.computeDistanceToRingM(nearEdgePt, sq);
  assert.ok(Number.isFinite(distNear) && distNear > 40 && distNear < 75, `Expected ~55m from edge, got ${distNear}`);

  // heroSub appends "Do ivice: XXX m" when inside && 0 < distToEdgeM < 1000
  const cutoff = {
    safeDeadlineMs: new Date(2026, 11, 21, 16, 12, 0).getTime(),
    civilTwilightEndMs: new Date(2026, 11, 21, 16, 46, 0).getTime(),
    isAfterSunset: false,
    stormActive: false,
    source: 'topo'
  };
  const dec = {
    status: 'safe',
    marginMin: 42,
    returnMin: 28,
    turnaroundMs: new Date(2026, 11, 21, 15, 0, 0).getTime(),
    effectiveLimitMs: cutoff.safeDeadlineMs
  };
  const nearVm = HikeMath.buildReturnZonePresentation({
    decision: dec, cutoff,
    pointEval: { inside: true, distM: 1200, distToEdgeM: 342, returnGradePct: -5, returnMin: 28 }
  });
  assert.match(nearVm.heroSub, /^Do ivice 342 m/);
  assert.ok(nearVm.heroSub.length <= 36, `heroSub must be <= 36 chars, got ${nearVm.heroSub.length}`);
  assert.equal(nearVm.legendRiskText, 'Rizik');

  const farVm = HikeMath.buildReturnZonePresentation({
    decision: dec, cutoff,
    pointEval: { inside: true, distM: 200, distToEdgeM: 1450, returnGradePct: 0, returnMin: 8 }
  });
  assert.doesNotMatch(farVm.heroSub, /Do ivice/);
});

test('Korak A4-2: Ruta A->B Focus Mode, 20%-80% badge separation & compact 1-line Deep Dive profile bar', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const drawSrc = read('./js/nav/route-map-draw.js');
  const cardSrc = read('./js/nav/route-card.js');
  const routeCss = read('./css/core/08i-vp-route-to.css');

  // Focus Mode hides unselected alternatives & 1/2/3 map badges while Return Zone is active
  assert.match(drawSrc, /isReturnZoneFocusActive/);
  assert.match(drawSrc, /showAlts\s*=\s*!multiSeg\s*&&\s*!rzFocus/);
  assert.match(drawSrc, /weight:\s*isSnap\s*\?\s*4\.2\s*:\s*2\.6/);
  assert.match(drawSrc, /opacity:\s*isSnap\s*\?\s*0\.96\s*:\s*0\.46/);

  // Compact 1-line Deep Dive profile summary (.vp-rt-prof-mini) instead of 110px SVG chart
  assert.match(cardSrc, /if\s*\(deep\)[\s\S]*?vp-rt-prof-mini/);
  assert.match(routeCss, /\.vp-rt-prof-mini\b/);

  // 3-route badge placement stays strictly inside 20%-80% corridor and avoids clustering
  const a = { lat: 44.100, lng: 17.900 };
  const b = { lat: 44.160, lng: 17.900 };
  const pts = HikeMath.pickRouteAltBadgePoints([
    { pts: [a, { lat: 44.130, lng: 17.900 }, b] },
    { pts: [a, { lat: 44.130, lng: 17.902 }, b] },
    { pts: [a, { lat: 44.130, lng: 17.898 }, b] }
  ]);
  assert.equal(pts.length, 3);
  for (let i = 0; i < 3; i++) {
    const dStart = HikeMath.haversineApproxM(pts[i].lat, pts[i].lng, a.lat, a.lng);
    const dEnd = HikeMath.haversineApproxM(pts[i].lat, pts[i].lng, b.lat, b.lng);
    assert.ok(dStart > 1100 && dEnd > 1100, `Badge ${i + 1} must stay inside 20%-80% span`);
  }
  const minPair = Math.min(
    HikeMath.haversineApproxM(pts[0].lat, pts[0].lng, pts[1].lat, pts[1].lng),
    HikeMath.haversineApproxM(pts[0].lat, pts[0].lng, pts[2].lat, pts[2].lng),
    HikeMath.haversineApproxM(pts[1].lat, pts[1].lng, pts[2].lat, pts[2].lng)
  );
  assert.ok(minPair > 700, `Expected badges separated >700m, got ${Math.round(minPair)}m`);
});

test('Korak A4-3: Active #nav zero-overlap (--vp-nav-h), #navRzBtn continuity, 0 emojis & strict engine boundary', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const html = read('./index.html');
  const navCss = read('./css/views/01-nav-banner.css');
  const navCam = read('./js/nav/nav-rz-camera.js');
  const navHud = read('./js/nav/nav-hud.js');
  const navUpd = read('./js/nav/nav-update.js');
  const navSess = read('./js/nav/nav-session.js');
  const rtView = read('./js/nav/route-view.js');
  const rpCard = read('./js/ui/route-plan-card.js');
  const eng = read('./js/core/return-zone-engine.js');

  assert.match(html, /id="navRzBtn"[^>]*data-vp-act="nav-rz-toggle"/);
  assert.match(navCss, /calc\(var\(--vp-nav-h,\s*156px\)\s*\+\s*12px\)\s*!important/);
  assert.match(navCam, /--vp-nav-h/);
  assert.match(navCam, /ResizeObserver/);
  assert.match(navCam, /coreState\.returnZoneApi/);
  assert.match(navCam, /transferOverlaySource/);
  assert.match(navSess, /navStop\(\{\s*preserveRz:\s*true\s*\}\)/);
  assert.match(navSess, /onNavFollowStart\(rt,\s*pf\)/);
  assert.match(rtView, /transferOverlaySource\('route',\s*'nav'/);
  assert.match(rpCard, /transferOverlaySource\('route-plan',\s*'nav'/);
  assert.match(eng, /export function transferReturnZoneOverlaySource/);

  // Zero emojis in nav-hud.js, nav-update.js, nav-rz-camera.js
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}⏱⚠☾]/u;
  for (const [name, src] of [['nav-hud.js', navHud.replaceAll("'✓'", "'OK'")], ['nav-update.js', navUpd], ['nav-rz-camera.js', navCam]]) {
    assert.doesNotMatch(src, emojiRe, `${name} must have 0 emojis`);
  }
  assert.match(navHud, /renderNavAlertPillHtml/);

  // Zero direct return-zone-engine.js imports anywhere in js/nav/* or js/ui/*
  for (const rel of [
    './js/nav/nav-rz-camera.js', './js/nav/nav-hud.js', './js/nav/nav-update.js',
    './js/nav/nav-session.js', './js/nav/route-map-draw.js', './js/nav/route-view.js',
    './js/nav/route-card.js', './js/nav/route-card-format.js', './js/ui/route-plan-card.js'
  ]) {
    assert.doesNotMatch(read(rel), /return-zone-engine\.js/, `${rel} must never import return-zone-engine.js directly`);
  }
});

test('Korak A4-4: Pedestrian auto Course-Up (computeInitialRouteBearing) & 30/70 look-ahead padding clamp', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

  // Northbound 500m route -> bearing ~0°
  const northPts = [
    { lat: 44.2000, lng: 17.9000 },
    { lat: 44.2025, lng: 17.9000 },
    { lat: 44.2050, lng: 17.9000 }
  ];
  const brgN = HikeMath.computeInitialRouteBearing(northPts);
  assert.ok(Number.isFinite(brgN) && (brgN < 2 || brgN > 358), `Expected ~0° northbound bearing, got ${brgN}`);

  // Eastbound 500m route -> bearing ~90°
  const eastPts = [
    { lat: 44.2000, lng: 17.9000 },
    { lat: 44.2000, lng: 17.9030 },
    { lat: 44.2000, lng: 17.9060 }
  ];
  const brgE = HikeMath.computeInitialRouteBearing(eastPts);
  assert.ok(Number.isFinite(brgE) && Math.abs(brgE - 90) < 2, `Expected ~90° eastbound bearing, got ${brgE}`);

  // L-shaped route: user snapped past the 90° turn -> looks ahead east, not north
  const lPts = [
    { lat: 44.2000, lng: 17.9000 },
    { lat: 44.2020, lng: 17.9000 },
    { lat: 44.2020, lng: 17.9040 }
  ];
  const brgSnap = HikeMath.computeInitialRouteBearing(lPts, { lat: 44.2020, lng: 17.9003 });
  assert.ok(Number.isFinite(brgSnap) && Math.abs(brgSnap - 90) < 3, `Expected ~90° after turn snap, got ${brgSnap}`);

  // Short 30m route (< 50m lookAheadMin) clamps to endpoint without NaN
  const shortPts = [
    { lat: 44.2000, lng: 17.9000 },
    { lat: 44.20027, lng: 17.9000 }
  ];
  const brgShort = HikeMath.computeInitialRouteBearing(shortPts);
  assert.ok(Number.isFinite(brgShort) && (brgShort < 2 || brgShort > 358), `Expected valid short-route bearing, got ${brgShort}`);

  // 30/70 look-ahead padding: normal 360x740 & tiny 390x667 clamp (top + bottom <= 55%)
  const padTouch = HikeMath.computeNavLookAheadPadding({ navHeightPx: 148, bottomBarHeightPx: 44, canvasHeightPx: 740 });
  assert.ok(padTouch.top >= 152, `Expected top >= 152, got ${padTouch.top}`);
  assert.equal(padTouch.bottom, 60);
  assert.ok(padTouch.top + padTouch.bottom <= Math.round(740 * 0.55) + 1);

  const padSmall = HikeMath.computeNavLookAheadPadding({ navHeightPx: 210, bottomBarHeightPx: 90, canvasHeightPx: 480 });
  assert.ok(padSmall.top + padSmall.bottom <= Math.round(480 * 0.55), `Padding must clamp <= 55% of canvas height, got ${padSmall.top + padSmall.bottom}`);

  // Touch gLocCycle 1-tap Course-Up restore + gps.js look-ahead preservation
  const touchSrc = read('./js/ui/touch-mode.js');
  const gpsSrc = read('./js/core/gps.js');
  assert.match(touchSrc, /resumePedestrianNavCourseUp/);
  assert.match(gpsSrc, /computeNavLookAheadPadding/);
});

test('Korak A4-5: GPS "Ti si ovdje" Field Swiss .vp-card[data-vp-tool="gps-loc"] & global A4 hygiene', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const gpsSrc = read('./js/core/gps-card.js');
  const hostCss = read('./css/core/06-vp-host-and-glove.css');
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

  assert.match(gpsSrc, /data-vp-tool="gps-loc"/);
  assert.match(gpsSrc, /data-vp-act="gps-close"/);
  assert.match(gpsSrc, /vp-host/);
  assert.doesNotMatch(gpsSrc, /border:none;border-radius:8px;background:#3a4a5c/, 'Legacy inline GPS card markup must be removed');
  assert.match(hostCss, /\.vp-card\[data-vp-tool="gps-loc"\]/);

  for (const rel of [
    './js/nav/route-map-draw.js',
    './js/nav/route-card-format.js',
    './js/nav/nav-rz-camera.js',
    './css/views/01-nav-banner.css'
  ]) {
    const s = read(rel);
    assert.doesNotMatch(s, /\bstyle\s*=/i, `${rel} must have 0 inline style=`);
    assert.doesNotMatch(s, /\.g-sel\b|\bg-sel\b/, `${rel} must have 0 .g-sel`);
    assert.doesNotMatch(s, emojiRe, `${rel} must have 0 emojis`);
    assert.doesNotMatch(s, /window\.[a-zA-Z_$]/, `${rel} must add 0 new window.* globals`);
  }
});

test('Korak A4b-1: resolveNavAlertPill 5-tier priority (Storm > Day RZ ON > Day RZ OFF > Night Zora > Car only Storm)', () => {
  const fmtHm = (ms) => {
    const d = new Date(ms);
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  };
  const dawnToday = Date.UTC(2026, 11, 21, 6, 42, 0);
  const sunsetToday = Date.UTC(2026, 11, 21, 16, 15, 0);
  const duskToday = Date.UTC(2026, 11, 21, 16, 48, 0);
  const dawnTomorrow = Date.UTC(2026, 11, 22, 6, 43, 0);
  const noon = Date.UTC(2026, 11, 21, 11, 30, 0);

  // Priority 1: Storm overrides Day RZ ON, Night, and Car
  const stormPed = HikeMath.resolveNavAlertPill({
    nowMs: noon, etaMs: noon + 3600000, hasFix: true, profile: 'trail',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: true, stormMs: Date.UTC(2026, 11, 21, 14, 0, 0), rzActive: true, rzAllSafe: true, fmtHm
  });
  assert.equal(stormPed.kind, 'storm');
  assert.equal(stormPed.tone, 'danger');
  assert.equal(stormPed.text, 'Oluja 14:00');

  // Priority 2: Day + RZ ON
  const rzSafe = HikeMath.resolveNavAlertPill({
    nowMs: noon, etaMs: noon + 3600000, hasFix: true, profile: 'trail',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: false, rzActive: true, rzStatus: 'safe', rzAllSafe: true, rzBudgetMin: 180, fmtHm
  });
  assert.equal(rzSafe.kind, 'rz');
  assert.equal(rzSafe.tone, 'safe');
  assert.equal(rzSafe.text, 'Ruta sigurna');

  const rzWarn = HikeMath.resolveNavAlertPill({
    nowMs: noon, etaMs: noon + 3600000, hasFix: true, profile: 'trail',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: false, rzActive: true, rzStatus: 'warn', rzAllSafe: false, rzTurnaroundMs: Date.UTC(2026, 11, 21, 14, 15, 0), fmtHm
  });
  assert.equal(rzWarn.kind, 'rz');
  assert.equal(rzWarn.tone, 'warn');
  assert.equal(rzWarn.text, 'Okret 14:15');

  // Priority 3: Day + RZ OFF -> null before sunset, Zalazak between sunset & dusk, red Mrak at/after dusk
  const daySafe = HikeMath.resolveNavAlertPill({
    nowMs: noon, etaMs: Date.UTC(2026, 11, 21, 14, 30, 0), hasFix: true, profile: 'trail',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: false, rzActive: false, fmtHm
  });
  assert.equal(daySafe, null);

  const daySunset = HikeMath.resolveNavAlertPill({
    nowMs: noon, etaMs: Date.UTC(2026, 11, 21, 16, 25, 0), hasFix: true, profile: 'trail',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: false, rzActive: false, fmtHm
  });
  assert.equal(daySunset.kind, 'dusk');
  assert.equal(daySunset.tone, 'warn');
  assert.equal(daySunset.text, 'Zalazak 16:15');

  const dayLate = HikeMath.resolveNavAlertPill({
    nowMs: noon, etaMs: Date.UTC(2026, 11, 21, 17, 10, 0), hasFix: true, profile: 'trail',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: false, rzActive: false, fmtHm
  });
  assert.equal(dayLate.kind, 'dusk');
  assert.equal(dayLate.tone, 'danger');
  assert.equal(dayLate.text, 'Mrak 16:48');

  // Priority 4: Night (22:00 -> D+1 dawn; 01:00 -> D dawn), NEVER red Mrak
  const night22 = HikeMath.resolveNavAlertPill({
    nowMs: Date.UTC(2026, 11, 21, 22, 0, 0), etaMs: Date.UTC(2026, 11, 21, 23, 15, 0), hasFix: true, profile: 'trail',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: false, rzActive: true, fmtHm
  });
  assert.equal(night22.kind, 'dawn');
  assert.equal(night22.tone, 'dawn');
  assert.equal(night22.text, 'Zora 06:43');

  const night01 = HikeMath.resolveNavAlertPill({
    nowMs: Date.UTC(2026, 11, 21, 1, 0, 0), etaMs: Date.UTC(2026, 11, 21, 2, 0, 0), hasFix: true, profile: 'foot',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: false, rzActive: false, fmtHm
  });
  assert.equal(night01.kind, 'dawn');
  assert.equal(night01.text, 'Zora 06:42');

  // Priority 5: Car -> ONLY storm; null otherwise
  const carCalm = HikeMath.resolveNavAlertPill({
    nowMs: noon, etaMs: Date.UTC(2026, 11, 21, 18, 0, 0), hasFix: true, profile: 'car',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: false, rzActive: false, fmtHm
  });
  assert.equal(carCalm, null);
  const carStorm = HikeMath.resolveNavAlertPill({
    nowMs: noon, etaMs: Date.UTC(2026, 11, 21, 18, 0, 0), hasFix: true, profile: 'car',
    todayCivilDawnMs: dawnToday, todayCivilDuskMs: duskToday, sunsetMs: sunsetToday, tomorrowCivilDawnMs: dawnTomorrow,
    stormActive: true, stormMs: Date.UTC(2026, 11, 21, 15, 0, 0), rzActive: false, fmtHm
  });
  assert.equal(carStorm.kind, 'storm');
  assert.equal(carStorm.text, 'Oluja 15:00');
});

test('Korak A4b-2: dedupeRouteAlternatives & expanded 12%-88% badge placement', () => {
  const mkLine = (lngOff, dM = 4670, upM = 200) => ({
    d: dM, up: upM,
    pts: Array.from({ length: 15 }, (_, i) => ({ lat: 44.10 + i * 0.003, lng: 17.90 + lngOff * Math.sin((i / 14) * Math.PI) }))
  });
  const r1 = mkLine(0.0);
  const r2 = mkLine(0.008, 4800, 240);
  const r3 = mkLine(0.0001, 4680, 205);
  const out3 = HikeMath.dedupeRouteAlternatives([r1, r2, r3]);
  assert.equal(out3.length, 2);
  assert.equal(out3[0], r1);
  assert.equal(out3[1], r2);
  assert.equal(HikeMath.dedupeRouteAlternatives([r1, r3]).length, 1);
  assert.equal(HikeMath.dedupeRouteAlternatives([r1, r2]).length, 2);

  const pts = HikeMath.pickRouteAltBadgePoints([mkLine(0), mkLine(0.0015), mkLine(-0.0015)]);
  assert.equal(pts.length, 3);
  const minPair = Math.min(
    HikeMath.haversineApproxM(pts[0].lat, pts[0].lng, pts[1].lat, pts[1].lng),
    HikeMath.haversineApproxM(pts[0].lat, pts[0].lng, pts[2].lat, pts[2].lng),
    HikeMath.haversineApproxM(pts[1].lat, pts[1].lng, pts[2].lat, pts[2].lng)
  );
  assert.ok(minPair > 700, `Expected separated badges >700m, got ${Math.round(minPair)}m`);
});

test('Korak A4b-3: P0 Prati Return Zone continuity & Night/Sat style survival without direct engine imports', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const toolsSrc = read('./js/core/tools.js');
  const sessSrc = read('./js/nav/nav-session.js');
  const engSrc = read('./js/core/return-zone-engine.js');
  const layerSrc = read('./js/core/return-zone-layer.js');
  const mapLayersSrc = read('./js/bridge/map-layers.js');
  const mapEventsSrc = read('./js/bridge/map-events.js');

  assert.match(toolsSrc, /keepNavReturnZone/);
  assert.match(engSrc, /isNavOverlay/);
  assert.match(engSrc, /getWeatherSnapshot/);
  assert.match(sessSrc, /resetTools\(\{\s*keepNavReturnZone:\s*keepNavRz\s*\}\)/);
  assert.match(sessSrc, /transferOverlaySource\('route',\s*'nav'/);

  assert.doesNotMatch(layerSrc, /!ml\.isStyleLoaded\(\)/);
  assert.match(layerSrc, /scheduleStyleRetry/);
  assert.match(layerSrc, /removeRzLayersAndSources/);
  assert.match(layerSrc, /hasValidZone/);
  assert.match(mapLayersSrc, /coreState\.returnZoneApi\.redraw/);
  assert.match(mapEventsSrc, /coreState\.returnZoneApi\.redraw/);

  for (const rel of [
    './js/bridge/map-layers.js', './js/bridge/map-adapter.js', './js/bridge/map-events.js',
    './js/nav/nav-rz-camera.js', './js/nav/nav-session.js', './js/nav/route-view.js', './js/ui/key-dispatch.js'
  ]) {
    assert.doesNotMatch(read(rel), /return-zone-engine\.js/, `${rel} must never import return-zone-engine.js directly`);
  }
});

test('Korak A4b-4: Map-edge #navRzBtn, Ruta A->B .vp-grab slide-sheet, WCAG tokens & store-readiness', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const html = read('./index.html');
  const tokCss = read('./css/core/01-tokens-and-shell.css');
  const navCss = read('./css/views/01-nav-banner.css');
  const rtCard = read('./js/nav/route-card.js');
  const rtView = read('./js/nav/route-view.js');
  const rtCss = read('./css/core/08i-vp-route-to.css');
  const bootSrc = read('./js/app-boot.js');
  const hudBar = read('./js/ui/hud-bar.js');

  const navBlock = html.match(/<div id="nav"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/)?.[0] || '';
  assert.doesNotMatch(navBlock, /id="navRzBtn"/);
  assert.match(html, /id="tCarViewBtn"[\s\S]*?id="navRzBtn"/);

  assert.match(html, /<meta name="color-scheme" content="light dark">/);
  assert.match(tokCss, /color-scheme:\s*light/);
  assert.match(tokCss, /color-scheme:\s*dark/);
  assert.match(bootSrc, /navigator\.storage\.persist/);

  assert.match(tokCss, /--ui-nav-lbl:\s*#475569/);
  assert.match(tokCss, /--ui-nav-lbl:\s*#94a3b8/);
  assert.match(tokCss, /--ui-nav-eta:\s*#166534/);
  assert.match(navCss, /#gScreen #nav \.navTurn\s*\{[\s\S]*?background-color:\s*#15803d;/);
  assert.match(navCss, /#gScreen #navRzBtn:not\(\.hide\):not\(\.is-blocked\)/);
  assert.match(hudBar, /navRzBtn/);

  assert.doesNotMatch(rtCard, /id="rtDeepBtn"/);
  assert.doesNotMatch(rtView, /#rtDeepBtn/);
  assert.match(rtCard, /class="vp-grab"/);
  assert.match(rtCard, /class="vp-head vp-rt-head"/);
  assert.match(rtCard, /t\('nav\.rzNight'/);
  assert.match(rtCss, /\.vp-rt-head\b/);
  assert.match(rtCss, /\.vp-rz-toggle-row\.is-night/);

  assert.match(read('./js/nav/route-cache.js'), /dedupeRouteAlternatives/);
  assert.match(read('./js/nav/route-map-draw.js'), /spaceRouteBadgePointsPx/);

  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
  for (const rel of ['./js/math/nav-alert-and-dedupe.js', './js/nav/nav-rz-camera.js', './js/nav/route-card.js', './css/views/01-nav-banner.css']) {
    const s = read(rel);
    assert.doesNotMatch(s, /\bstyle\s*=/i, `${rel} must have 0 inline style=`);
    assert.doesNotMatch(s, /\.g-sel\b|\bg-sel\b/, `${rel} must have 0 .g-sel`);
    assert.doesNotMatch(s, emojiRe, `${rel} must have 0 emojis`);
  }
});

test('Korak A4c: evaluateStormCutoff (triggered + stormMs) -> resolveNavAlertPill night 01:00 storm 03:00 priority + static contracts', () => {
  const lat = 44.21074, lng = 17.91056;
  const now01 = Date.parse('2026-12-21T01:00:00+01:00');
  const dawnMs = Date.parse('2026-12-21T06:48:00+01:00');
  const duskMs = Date.parse('2026-12-21T16:48:00+01:00');
  const sunsetMs = Date.parse('2026-12-21T16:12:00+01:00');
  const wxSnap = {
    ll: { lat, lng },
    fetchedAtMs: now01 - 10 * 60000,
    raw: {
      offsetSec: 3600,
      hourly: {
        time: ['2026-12-21T01:00', '2026-12-21T02:00', '2026-12-21T03:00', '2026-12-21T04:00'],
        weather_code: [1, 2, 95, 3],
        precipitation: [0, 0.2, 9.5, 0.4],
        wind_gusts_10m: [18, 22, 74, 28]
      }
    }
  };
  const storm = HikeMath.evaluateStormCutoff(wxSnap, lat, lng, now01, now01 + 6 * 3600000);
  assert.equal(storm.eligible, true);
  assert.equal(storm.triggered, true);
  assert.equal(storm.active, undefined, 'evaluateStormCutoff uses .triggered, not .active');
  assert.equal(storm.stormMs, Date.parse('2026-12-21T03:00:00+01:00'));

  const fmtCet = (ms) => {
    const d = new Date(ms + 3600000);
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  };
  const nightStormPill = HikeMath.resolveNavAlertPill({
    nowMs: now01, etaMs: now01 + 2 * 3600000, hasFix: true, profile: 'trail',
    todayCivilDawnMs: dawnMs, todayCivilDuskMs: duskMs, sunsetMs,
    tomorrowCivilDawnMs: dawnMs + 86400000,
    stormActive: Boolean(storm && storm.triggered), stormMs: storm.stormMs,
    rzActive: false, fmtHm: fmtCet
  });
  assert.deepEqual(nightStormPill, { kind: 'storm', tone: 'danger', icon: 'bolt', text: 'Oluja 03:00' });

  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  const rzCam = read('./js/nav/nav-rz-camera.js');
  const navHud = read('./js/nav/nav-hud.js');
  const navUpd = read('./js/nav/nav-update.js');
  const navSess = read('./js/nav/nav-session.js');
  const hudBar = read('./js/ui/hud-bar.js');
  const uiSt = read('./js/ui/state.js');
  const navCss = read('./css/views/01-nav-banner.css');

  assert.match(rzCam, /storm\s*&&\s*storm\.triggered/);
  assert.doesNotMatch(rzCam, /storm\s*&&\s*storm\.active/);

  assert.match(navHud, /'<b class="curAlt">'\s*\+\s*s0\s*\+\s*' m<\/b>'/);
  assert.doesNotMatch(navHud, /▲\+/);
  assert.match(navUpd, /'<b class="curAlt">'\s*\+\s*curEl\s*\+\s*' m<\/b>'/);
  assert.doesNotMatch(navUpd, /▲\+|▼−/);

  assert.match(navSess, /classList\.remove\('open',\s*'vp-host',\s*'vp-expanded',\s*'route-dock',\s*'rad-panel'\)/);
  assert.match(hudBar, /if \(!isIpOpen\(ipEl\) \|\| !info\.children\.length/);
  assert.match(uiSt, /keepNavRz/);

  assert.match(navCss, /body\[data-theme="night"\] #gScreen #navRzBtn\.is-on[^}]*?background:\s*#1d4ed8;/);
  assert.doesNotMatch(navCss, /body\[data-theme="night"\] #gScreen #navRzBtn\.is-on[^}]*?background:\s*#0284c7;/);

  // Alpha-composite WCAG 2.1 checks for storm pill (.tone-danger) & Alpine Night #navRzBtn.is-on
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const cr = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const over = (fg, a, bg) => [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a));
  const dayStormCr = cr([153, 27, 27], [254, 226, 226]);
  const nightNavBg = over([20, 27, 34], 0.92, [15, 20, 25]);
  const nightStormCr = cr([254, 202, 202], over([220, 38, 38], 0.32, nightNavBg));
  const nightRzBtnCr = cr([255, 255, 255], [29, 78, 216]);
  assert.ok(dayStormCr >= 5.0, `Day/Sat storm pill contrast ${dayStormCr.toFixed(2)} must be >= 5.0`);
  assert.ok(nightStormCr >= 4.5, `Night storm pill contrast ${nightStormCr.toFixed(2)} must be >= 4.5`);
  assert.ok(nightRzBtnCr >= 4.5, `Night #navRzBtn.is-on contrast ${nightRzBtnCr.toFixed(2)} must be >= 4.5`);
});

test('Korak A5: 8/8 .vp-card slide-sheet standard, marker unification, BACK cascade, glove focus & 3-theme WCAG', async () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  const vpCardViewFiles = [
    './js/ui/point-info-view.js',
    './js/ui/bearing-card-view.js',
    './js/ui/measure-card.js',
    './js/ui/radius-card-view.js',
    './js/ui/route-plan-views.js',
    './js/ui/return-zone-view.js',
    './js/nav/route-card.js',
    './js/ui/marker-card-views.js'
  ];

  // 1. All 8 .vp-card view modules use interactive .vp-grab + button.vp-head, 0 Opcije/Sakrij buttons, 0 .vp-grab + .vp-head-static combos
  for (const fp of vpCardViewFiles) {
    const src = read(fp);
    assert.match(src, /class="vp-grab"/, `${fp} must render .vp-grab`);
    assert.match(src, /<button[^>]*class="[^"]*\bvp-head\b/, `${fp} must render interactive button.vp-head`);
    assert.doesNotMatch(src, /id="rtDeepBtn"/, `${fp} must not contain legacy #rtDeepBtn`);
    assert.doesNotMatch(src, /<button[^>]*>[^<]*(?:Opcije|Sakrij)[^<]*<\/button>/, `${fp} must not render Opcije/Sakrij toggle buttons`);
    assert.doesNotMatch(src, /class="vp-grab"[\s\S]{0,180}class="vp-head-static"/, `${fp} must not pair .vp-grab with .vp-head-static`);
  }

  // 2. Fixed mini-cards ("Ti si ovdje" and marker relocate) must NOT have .vp-grab
  const gpsBlock = read('./js/core/gps-card.js');
  assert.match(gpsBlock, /Ti si ovdje/);
  assert.doesNotMatch(gpsBlock, /vp-grab/, 'GPS "Ti si ovdje" mini-card must not render .vp-grab');

  // 3. Direct runtime verification of marker views & slide-sheet state helpers
  const { buildInspectHtml, buildEditorHtml, buildRelocateHtml } = await import('./js/ui/marker-card-views.js');
  const {
    resolveMarkerDefaultExpanded,
    resolveMarkerBackTransition,
    blurActiveMarkerInput,
    syncMarkerExpandedDom,
    ensureMarkerGloveFocus
  } = await import('./js/ui/marker-card-sheet.js');

  assert.equal(resolveMarkerDefaultExpanded('create'), true);
  assert.equal(resolveMarkerDefaultExpanded('edit'), true);
  assert.equal(resolveMarkerDefaultExpanded('inspect'), false);
  assert.equal(resolveMarkerDefaultExpanded('relocate'), false);

  // BACK cascade: Deep -> Glance (1x), Glance -> cancel/close (2x), relocate -> cancel-relocate
  assert.equal(resolveMarkerBackTransition({ mode: 'create', expanded: true, delConfirmId: null }), 'collapse');
  assert.equal(resolveMarkerBackTransition({ mode: 'create', expanded: false, delConfirmId: null }), 'cancel-edit');
  assert.equal(resolveMarkerBackTransition({ mode: 'edit', expanded: true, delConfirmId: null }), 'collapse');
  assert.equal(resolveMarkerBackTransition({ mode: 'edit', expanded: false, delConfirmId: null }), 'cancel-edit');
  assert.equal(resolveMarkerBackTransition({ mode: 'inspect', expanded: true, delConfirmId: null }), 'collapse');
  assert.equal(resolveMarkerBackTransition({ mode: 'inspect', expanded: false, delConfirmId: null }), 'close');
  assert.equal(resolveMarkerBackTransition({ mode: 'relocate', expanded: false, delConfirmId: null }), 'cancel-relocate');
  assert.equal(resolveMarkerBackTransition({ mode: 'edit', expanded: true, delConfirmId: 'mk1' }), 'disarm-delete');

  const { setLangPref } = await import('./js/core/i18n.js');
  setLangPref('bs');
  try {
    const sampleDraft = {
      id: null, lat: 44.2035, lon: 17.9078, posSource: 'point', ele: 842,
      cat: 'water', color: 'sky', tags: ['Pitka'], name: 'Izvor Zmajevac', note: 'Hladna voda',
      nearbyCount: 0, loadingDem: false
    };
    const createDeepHtml = buildEditorHtml({ active: true, mode: 'create', hasGps: true, draft: sampleDraft }, { glove: false, expanded: true });
    const createGlanceHtml = buildEditorHtml({ active: true, mode: 'create', hasGps: true, draft: sampleDraft }, { glove: false, expanded: false });
    assert.match(createDeepHtml, /class="vp-card is-expanded"[^>]*data-vp-tool="marker" data-vp-stage="create"/);
    assert.match(createDeepHtml, /class="vp-grab" data-vp-mk="toggle"/);
    assert.match(createDeepHtml, /<button[^>]*class="vp-btn vp-head vp-mk-head" data-vp-mk="toggle" aria-expanded="true"/);
    assert.match(createDeepHtml, /<input[^>]*data-vp-mk-in="name"[^>]*value="Izvor Zmajevac"/);
    assert.match(createDeepHtml, /<textarea[^>]*data-vp-mk-in="note"[^>]*>Hladna voda<\/textarea>/);
    assert.equal((createDeepHtml.match(/data-vp-mk="save"/g) || []).length, 1, 'Create must have exactly 1 Spremi button');
    assert.equal((createGlanceHtml.match(/data-vp-mk="save"/g) || []).length, 1, 'Create Glance must keep the same single Spremi button');
    // Sandwich DOM keeps .vp-deep with input/textarea values intact across Deep -> Glance -> Deep
    assert.match(createGlanceHtml, /class="vp-body vp-deep"/);
    assert.match(createGlanceHtml, /value="Izvor Zmajevac"/);
    assert.match(createGlanceHtml, />Hladna voda<\/textarea>/);

    const editHtml = buildEditorHtml({ active: true, mode: 'edit', hasGps: true, draft: { ...sampleDraft, id: 'mk1' } }, { glove: false, expanded: true });
    assert.equal((editHtml.match(/data-vp-mk="save"/g) || []).length, 1, 'Edit must have exactly 1 Spremi button');
    assert.match(editHtml, /data-vp-mk="relocate"/);
    assert.match(editHtml, /data-vp-mk="delete"/);

    const inspectGlance = buildInspectHtml({
      active: true, mode: 'inspect', hasGps: true,
      marker: { id: 'mk1', name: 'Izvor Zmajevac', cat: 'water', color: 'sky', lat: 44.2035, lon: 17.9078, ele: 842, tags: ['Pitka'], note: 'Hladna voda' },
      telemetry: { distM: 420, distText: '420 m', deltaEleText: '+120 m', bearingDeg: 45, bearingText: '045°', cardinal: 'NE', backBearingText: '225°' }
    }, { coordFmt: 'dd', copiedOn: false, expanded: false });
    assert.match(inspectGlance, /class="vp-card" data-vp-tool="marker" data-vp-stage="inspect"/);
    assert.match(inspectGlance, /<button[^>]*class="vp-btn vp-head vp-mk-head" data-vp-mk="toggle" aria-expanded="false"/);
    assert.match(inspectGlance, /data-vp-mk="route"[^>]*>.*Ruta do/);
    assert.match(inspectGlance, /class="vp-body vp-deep"/);

    const relocateHtml = buildRelocateHtml({
      active: true, mode: 'relocate',
      marker: { id: 'mk1', cat: 'water', color: 'sky', lat: 44.2035, lon: 17.9078 },
      relocate: { pt: { lat: 44.204, lon: 17.908 }, ele: 850, loading: false }
    });
    assert.doesNotMatch(relocateHtml, /vp-grab/, 'Marker relocate must not render .vp-grab');
    assert.doesNotMatch(relocateHtml, /button[^>]*vp-head/, 'Marker relocate must not render interactive button.vp-head');
  } finally {
    setLangPref('auto');
  }

  // 4. In-place toggle + blur + g-glove focus rescue from hidden .vp-deep onto button.vp-mk-head
  const mkClassList = (init = []) => {
    const s = new Set(init);
    return {
      contains: (c) => s.has(c),
      add: (c) => s.add(c),
      remove: (c) => s.delete(c),
      toggle: (c, f) => (f === undefined ? (s.has(c) ? s.delete(c) : s.add(c)) : (f ? s.add(c) : s.delete(c)))
    };
  };
  const attrsMap = (init = {}) => {
    const m = new Map(Object.entries(init));
    return { getAttribute: (k) => (m.has(k) ? m.get(k) : null), setAttribute: (k, v) => m.set(k, String(v)) };
  };
  let blurred = false;
  const fakeInput = { tagName: 'TEXTAREA', blur: () => { blurred = true; } };
  const chevEl = { innerHTML: '' };
  const headBtn = {
    ...attrsMap({ 'data-vp-mk': 'toggle', 'aria-expanded': 'true' }),
    tagName: 'BUTTON', disabled: false, hidden: false, offsetParent: {},
    classList: mkClassList(['vp-btn', 'vp-head', 'vp-mk-head']),
    querySelector: (q) => (q === '.vp-mk-chev' ? chevEl : null),
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 300, height: 32 })
  };
  const deepCatBtn = {
    ...attrsMap({ 'data-vp-mk': 'cat:water' }),
    tagName: 'BUTTON', disabled: false, hidden: false, offsetParent: null,
    classList: mkClassList(['vp-btn', 'vp-mk-cat', 'gFocus']),
    closest: (sel) => (sel === '.vp-deep' ? {} : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 })
  };
  const ipMock = { classList: mkClassList(['vp-host', 'vp-expanded']) };
  const cardMock = {
    ...attrsMap({ 'data-vp-tool': 'marker', 'data-vp-stage': 'create' }),
    classList: mkClassList(['vp-card', 'is-expanded']),
    contains: (el) => el === fakeInput,
    querySelector: (sel) => {
      if (sel === 'button.vp-head') return headBtn;
      if (sel === '.gFocus') return deepCatBtn.classList.contains('gFocus') ? deepCatBtn : (headBtn.classList.contains('gFocus') ? headBtn : null);
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel === '.gFocus') return [headBtn, deepCatBtn].filter((el) => el.classList.contains('gFocus'));
      return [headBtn, deepCatBtn];
    }
  };
  const prevDoc = globalThis.document;
  try {
    globalThis.document = { activeElement: fakeInput };
    assert.equal(blurActiveMarkerInput(cardMock), true);
    assert.equal(blurred, true, 'Collapsing editor must blur active input/textarea');
    syncMarkerExpandedDom(ipMock, cardMock, false);
    assert.equal(ipMock.classList.contains('vp-expanded'), false);
    assert.equal(cardMock.classList.contains('is-expanded'), false);
    assert.equal(headBtn.getAttribute('aria-expanded'), 'false');
    ensureMarkerGloveFocus(cardMock, null, 'create:new', true);
    assert.equal(deepCatBtn.classList.contains('gFocus'), false, 'Hidden .vp-deep button must lose .gFocus on collapse');
    assert.equal(headBtn.classList.contains('gFocus'), true, 'button.vp-mk-head must receive .gFocus when collapsing from .vp-deep');
  } finally {
    globalThis.document = prevDoc;
  }

  // 5. Swipe isolation on marker create/edit & WCAG 2.1 contrast check for marker primary/danger/category tokens
  const hudBarSrc = read('./js/ui/hud-bar.js');
  assert.match(hudBarSrc, /if\s*\(\(mkStage === 'create' \|\| mkStage === 'edit'\) && !isHandle\)\s*return;/);
  const mkCardCss = read('./css/core/12-vp-markers-card.css');
  assert.match(mkCardCss, /\.vp-card\[data-vp-tool="marker"\]:not\(\.is-expanded\)\s+\.vp-deep\s*\{\s*display:\s*none;/);
  assert.match(mkCardCss, /background:\s*#9a3412\s*!important;/);
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const cr = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const over = (fg, a, bg) => [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a));
  assert.ok(cr([255, 255, 255], [154, 52, 18]) >= 5.0, 'Marker primary button Day/Sat contrast must be >= 5.0');
  assert.ok(cr([15, 20, 25], [224, 164, 88]) >= 4.5, 'Marker primary button Night contrast must be >= 4.5');
  assert.ok(cr([153, 27, 27], [254, 242, 242]) >= 5.0, 'Marker danger button Day/Sat contrast must be >= 5.0');
  assert.ok(cr([7, 89, 133], over([7, 89, 133], 0.10, [252, 251, 248])) >= 5.0, 'Water category tag Day/Sat contrast must be >= 5.0');
  assert.ok(cr([125, 211, 252], over([56, 189, 248], 0.16, [20, 27, 34])) >= 4.5, 'Water category tag Night contrast must be >= 4.5');
});

test('Korak A6: 100% offline location picker (HikeMath.pickOfflineLocationName) + point-info Glance/Deep Dive redesign', async () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const { buildPointInfoCardHtml } = await import('./js/ui/point-info-view.js');

  // 1. Language priority (bs > hr > sr-Latn > latin > name) & strict junk rejection
  assert.equal(
    HikeMath.extractLocalizedPlaceName({ name: 'Велика Брода', 'name:latin': 'Velika Broda', 'name:bs': 'Velika Broda' }),
    'Velika Broda'
  );
  assert.equal(
    HikeMath.extractLocalizedPlaceName({ name: 'Зеница', 'name:hr': 'Zenica', 'name:sr-Latn': 'Zenica SR' }),
    'Zenica'
  );
  assert.equal(
    HikeMath.extractLocalizedPlaceName({ name: 'М17', 'name:bs': 'M-17', 'name:latin': 'Smetovi' }),
    'Smetovi'
  );
  for (const junk of ['', ' ', 'A', 'undefined', 'null', '630 m', '1200', '1 250 m', '14a', 'bb', 'b.b.', 'M17', 'M-17', 'R445', 'A1', 'E73', 'E-73']) {
    assert.equal(HikeMath.isJunkLocationName(junk), true, `Expected "${junk}" to be rejected as junk`);
  }
  for (const valid of ['Velika Broda', 'Smetovi', 'Tvrtkovac', 'Rijeka Bosna', 'Planinarski dom']) {
    assert.equal(HikeMath.isJunkLocationName(valid), false, `Expected "${valid}" to be accepted`);
  }

  // 2. Tier 1: Marker <= 80m vs Map POI <= 36px (closer wins); out-of-range ignored
  assert.equal(HikeMath.pickOfflineLocationName([
    { source: 'marker', kind: 'marker', name: 'Moj izvor', distM: 30, distPx: 10 },
    { kind: 'peak', name: 'Tvrtkovac', distPx: 22 },
    { kind: 'village', name: 'Velika Broda', layerType: 'symbol', geomType: 'Point', distPx: 8 }
  ]), 'Moj izvor');

  assert.equal(HikeMath.pickOfflineLocationName([
    { source: 'marker', kind: 'marker', name: 'Moj kamp', distM: 65, distPx: 26 },
    { kind: 'spring', name: 'Hladna voda', distPx: 6 }
  ]), 'Hladna voda');

  assert.equal(HikeMath.pickOfflineLocationName([
    { source: 'marker', kind: 'marker', name: 'Predaleki marker', distM: 120, distPx: 12 },
    { kind: 'peak', name: 'Predaleki vrh', distPx: 50 },
    { kind: 'hamlet', props: { 'name:bs': 'Velika Broda' }, layerType: 'symbol', geomType: 'Point', distPx: 38 }
  ]), 'Velika Broda');

  // 3. Tier 2: symbol/Point settlement beats large background Polygon at 0 px; junk & roads ignored
  assert.equal(HikeMath.pickOfflineLocationName([
    { kind: 'water', name: 'Akumulacija', layerType: 'fill', geomType: 'Polygon', distPx: 0 },
    { kind: 'village', props: { 'name:latin': 'Velika Broda' }, layerType: 'symbol', geomType: 'Point', distPx: 42 },
    { layerId: 'at-contour-labels', name: '630 m', distPx: 2 },
    { layerId: 'at-road-primary-fill', name: 'M17', distPx: 1 }
  ]), 'Velika Broda');

  // 4. Tier 3: clean offline fallback 'Tačka na karti'
  assert.equal(HikeMath.pickOfflineLocationName([]), 'Tačka na karti');
  assert.equal(HikeMath.pickOfflineLocationName([
    { kind: 'village', name: '630 m', distPx: 5 },
    { kind: 'locality', name: 'M17', distPx: 3 },
    { kind: 'locality', name: 'undefined', distPx: 1 }
  ]), 'Tačka na karti');

  // 5. point-info-view.js Glance & Deep Dive DOM contract (location left + elevation right, 0 Zona povratka, 5 symmetric actions)
  const pt = { lat: 44.205, lng: 17.907 };
  const gps = { lat: 44.2014, lng: 17.9066 };
  const flatHoriz = { anglesDeg: new Float32Array(72).fill(0), validCount: 72, stepDeg: 5 };
  const solar = HikeMath.computeSolarHorizon(pt.lat, pt.lng, Date.UTC(2026, 5, 21, 10, 0, 0), flatHoriz, { tzOffsetMin: 120 });

  const { setLangPref } = await import('./js/core/i18n.js');
  setLangPref('bs');
  try {
    const glanceHtml = buildPointInfoCardHtml({
      pt, data: { source: 'offline-dem', elevM: 604, solar }, loading: false, expanded: false,
      coordFmt: 'dd', copiedOn: false, userFix: gps, userElevM: 320, locationName: 'Velika Broda'
    });
    assert.match(glanceHtml, /class="vp-grab"/);
    assert.match(glanceHtml, /button type="button" class="vp-btn vp-head vp-pi-head"/);
    assert.match(glanceHtml, /<strong class="vp-pi-loc">Velika Broda<\/strong>/);
    assert.match(glanceHtml, /<strong class="vp-hero vp-pi-elev">604 m<\/strong>/);
    assert.doesNotMatch(glanceHtml, /Zona povratka|return-zone|Opcije|Sakrij|style\s*=/i);

    const highHtml = buildPointInfoCardHtml({
      pt, data: { source: 'offline-dem', elevM: 2180, solar }, loading: false, expanded: true,
      coordFmt: 'dd', copiedOn: false, userFix: gps, userElevM: 320, locationName: ''
    });
    assert.match(highHtml, /<strong class="vp-pi-loc">Tačka na karti<\/strong>/);
    assert.match(highHtml, /<strong class="vp-hero vp-pi-elev">2 180 m<\/strong>/);
    assert.doesNotMatch(highHtml, /Zona povratka|data-vp-act="return-zone"|vp-pi-rz-btn|Opcije|Sakrij|style\s*=/i);
    const actButtons = [...highHtml.matchAll(/class="vp-btn vp-act" data-vp-act="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(actButtons, ['marker', 'route', 'bearing', 'horizon', 'weather']);
  } finally {
    setLangPref('auto');
  }

  // 6. Hygiene, offline purity, DEM persistence & untouched Return Zone entries elsewhere
  const piCtrl = read('./js/ui/point-info.js');
  const piCss = read('./css/core/08b-vp-point-info.css');
  const offLoc = read('./js/math/offline-location.js');
  const mapEvents = read('./js/bridge/map-events.js');
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

  assert.doesNotMatch(piCtrl, /return-zone|return-zone-engine|Zona povratka/);
  assert.match(piCtrl, /activeLocationName\s*=\s*resolveOfflineLocationName/);
  assert.match(piCtrl, /locationName:\s*activeLocationName/);
  assert.doesNotMatch(piCss, /vp-pi-rz-btn|vp-pi-solar-hd-r|\.g-sel\b|style\s*=/i);
  assert.doesNotMatch(offLoc, /\bfetch\s*\(|window\.|document\.|localStorage|indexedDB/);
  assert.doesNotMatch(mapEvents, /\bfetch\s*\(/);
  for (const s of [piCtrl, piCss, offLoc]) assert.doesNotMatch(s, emojiRe);

  // Other Zona povratka entry points remain untouched (i18n keys)
  assert.match(read('./js/ui/return-zone-view.js'), /t\('rz\.title'\)/);
  assert.match(read('./js/nav/route-card.js'), /t\('nav\.rzBtn'\)/);
  assert.match(read('./js/ui/route-plan-views.js'), /t\('plan\.zone'\)/);
  assert.match(read('./js/nav/nav-rz-camera.js'), /navRzBtn/);

  // 7. WCAG 2.1 contrast check for Glance header tokens (--vp-ink & --vp-ink-2 over --vp-bg)
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const cr = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const over = (fg, a, bg) => [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a));
  const dayCardBg = over([252, 251, 248], 0.96, [20, 27, 34]);
  const nightCardBg = over([20, 27, 34], 0.97, [255, 255, 255]);
  assert.ok(cr([30, 36, 43], dayCardBg) >= 5.0, 'Day/Sat location & elevation contrast must be >= 5.0');
  assert.ok(cr([82, 93, 105], dayCardBg) >= 5.0, 'Day/Sat subtitle contrast must be >= 5.0');
  assert.ok(cr([231, 225, 214], nightCardBg) >= 4.5, 'Night location & elevation contrast must be >= 4.5');
  assert.ok(cr([178, 188, 198], nightCardBg) >= 4.5, 'Night subtitle contrast must be >= 4.5');
});

test('Korak A6b: Dynamic Return Zone grid spec (12:30 Z12 vs 08:06/06:00 Z11), natural 08:06 closing, Z11->Z12 offline fallback & Ruta A->B metrics CSS', async () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const baseLat = 44.2107, baseLng = 17.9106; // Zenica

  // 1. Dynamic grid spec & adaptive zoom selection
  const cutAfternoon = HikeMath.resolveReturnCutoff({
    lat: baseLat, lng: baseLng, nowMs: Date.parse('2026-12-24T12:30:00+01:00'), tzOffsetMin: 60, marginMin: 30
  });
  const specAfternoon = HikeMath.computeReturnZoneGridSpec(cutAfternoon.budgetMin, {
    twilightBudgetMin: cutAfternoon.twilightBudgetMin, paceFactor: 1.0
  });
  assert.equal(specAfternoon.radiusM, 12000, 'Afternoon 12:30 should preserve 12 km high-res Z12 grid');
  assert.equal(specAfternoon.cellM, 150);
  assert.equal(specAfternoon.size, 160);
  assert.equal(specAfternoon.preferredDemZoom, 12);

  const cutMorning = HikeMath.resolveReturnCutoff({
    lat: baseLat, lng: baseLng, nowMs: Date.parse('2026-12-24T08:06:00+01:00'), tzOffsetMin: 60, marginMin: 30
  });
  const specMorning = HikeMath.computeReturnZoneGridSpec(cutMorning.budgetMin, {
    twilightBudgetMin: cutMorning.twilightBudgetMin, paceFactor: 1.0
  });
  assert.ok(specMorning.radiusM >= 26000 && specMorning.radiusM <= 32000, `Morning 08:06 radius must scale dynamically (got ${specMorning.radiusM})`);
  assert.ok(specMorning.size <= 160, `Grid size must stay compact <= 160 (got ${specMorning.size})`);
  assert.equal(specMorning.preferredDemZoom, 11, 'Wide morning 08:06 zone (>12 km) must select Z11');

  const cutSummer = HikeMath.resolveReturnCutoff({
    lat: baseLat, lng: baseLng, nowMs: Date.parse('2026-06-21T06:00:00+02:00'), tzOffsetMin: 120, marginMin: 30
  });
  const specSummer = HikeMath.computeReturnZoneGridSpec(cutSummer.budgetMin, {
    twilightBudgetMin: cutSummer.twilightBudgetMin, paceFactor: 1.25
  });
  assert.equal(specSummer.radiusM, 32000, 'Summer 06:00 fast pace must clamp cleanly to 32 km ceiling');
  assert.equal(specSummer.cellM, 400);
  assert.equal(specSummer.preferredDemZoom, 11);

  // 2. Natural terrain-driven polygon closing at 08:06 (0 straight rectangular grid walls)
  const cosLat = Math.cos((baseLat * Math.PI) / 180);
  const t0 = performance.now();
  const morningGrid = HikeMath.computeReturnCostGrid(baseLat, baseLng, (lat, lng) => {
    const dx = (lng - baseLng) * 111320 * cosLat;
    const dy = (lat - baseLat) * 111320;
    // N-S river valley (gentle 3% grade) + steep E-W mountain ridges (18% grade + undulating spurs)
    return 330 + Math.abs(dx) * 0.18 + Math.abs(dy) * 0.03 + Math.sin(dx / 2400) * 160 + Math.cos(dy / 2900) * 120;
  }, { size: specMorning.size, cellM: specMorning.cellM });
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 250, `160x160 morning Dijkstra must stay < 250 ms (got ${elapsedMs.toFixed(1)} ms)`);

  const poly = HikeMath.extractIsochronePolygon(morningGrid, cutMorning.budgetMin, 1.0, cutMorning.twilightBudgetMin);
  assert.ok(poly && poly.safeRing && poly.safeRing.length >= 16, `Morning 08:06 polygon must close with rich contour (got ${poly?.safeRing?.length})`);
  assert.equal(poly.cappedAtMax, false, 'Morning 08:06 sloped terrain polygon must NOT clip against grid border');

  let maxNsM = 0, maxEwM = 0;
  const edgeLimitM = morningGrid.maxRadiusM - morningGrid.cellM;
  let borderEdgeHits = 0;
  for (const [lo, la] of poly.safeRing) {
    const nsM = Math.abs(la - baseLat) * 111320;
    const ewM = Math.abs(lo - baseLng) * 111320 * cosLat;
    maxNsM = Math.max(maxNsM, nsM);
    maxEwM = Math.max(maxEwM, ewM);
    if (nsM >= edgeLimitM || ewM >= edgeLimitM) borderEdgeHits++;
  }
  assert.equal(borderEdgeHits, 0, 'Morning 08:06 contour must have 0 vertices clamped to rectangular grid walls');
  assert.ok(maxNsM > maxEwM * 1.25, `Valley reach (${Math.round(maxNsM)} m) must exceed steep mountain reach (${Math.round(maxEwM)} m)`);
  assert.ok(maxNsM > 14000, `Morning 08:06 valley reach must exceed legacy 12 km box (got ${Math.round(maxNsM)} m)`);

  // 3. Adaptive worker Z11 online load + mandatory strict-offline Z12 fallback (0 fetch when offline)
  const { createReliefWorkerHandler } = await import('./js/bridge/relief-worker.js');
  const pngBytes = new Uint8Array(64);
  pngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const rgba600 = new Uint8ClampedArray(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) {
    rgba600[i * 4] = 130; rgba600[i * 4 + 1] = 88; rgba600[i * 4 + 2] = 0; rgba600[i * 4 + 3] = 255;
  }
  const makeWorkerDeps = (opts) => ({
    openCache: async () => opts.cache,
    fetchImpl: opts.fetchImpl,
    isOnline: opts.isOnline,
    decodeTerrarium: async () => ({ width: 256, height: 256, grid: new Float32Array(256 * 256).fill(600) }),
    postMessage: (msg, transfer) => opts.posted.push({ msg, transfer })
  });

  // 3a. Online wide Z11 fetch -> populates hike-dem-v1 canonical Z11 keys
  const putKeys = [];
  const postedOnline = [];
  let onlineFetches = 0;
  const onlineHandler = createReliefWorkerHandler(makeWorkerDeps({
    cache: { match: async () => null, put: async (k) => { putKeys.push(String(k)); } },
    fetchImpl: async (url) => {
      onlineFetches++;
      assert.match(String(url), /\/terrarium\/11\//, 'Wide online fetch must request Z11 tiles only');
      return { ok: true, status: 200, headers: new Headers(), arrayBuffer: async () => pngBytes.buffer.slice(0) };
    },
    isOnline: () => true,
    posted: postedOnline
  }));
  await onlineHandler.handleMessage({
    type: 'computeReturnZone', id: 601, lat: baseLat, lng: baseLng,
    radiusM: specMorning.radiusM, gridSize: 32, cellM: 370, preferredZoom: 11, allowNetwork: true
  });
  assert.ok(onlineFetches > 0 && onlineFetches <= 36, `Online wide Z11 fetch should request compact Z11 tile set (got ${onlineFetches})`);
  assert.ok(putKeys.some((k) => k.includes('/alptopo-dem/11/')), 'Fetched Z11 tiles must persist into hike-dem-v1');
  assert.equal(postedOnline[0].msg.preferredZoom, 11);
  assert.equal(postedOnline[0].msg.costGrid.demMinZoomUsed, 11);
  assert.ok(Math.abs(postedOnline[0].msg.costGrid.baseEleM - 600) < 1);

  // 3b. Strict offline with only Z12 cached -> 0 network calls + falls back to cached Z12 children
  const postedOffline = [];
  let offlineFetches = 0;
  const offlineHandler = createReliefWorkerHandler(makeWorkerDeps({
    cache: {
      match: async (reqKey) => String(reqKey).includes('/alptopo-dem/12/')
        ? { ok: true, status: 200, blob: async () => new Blob([pngBytes], { type: 'image/png' }) }
        : null
    },
    fetchImpl: async () => { offlineFetches++; throw new Error('Network forbidden offline'); },
    isOnline: () => false,
    posted: postedOffline
  }));
  await offlineHandler.handleMessage({
    type: 'computeReturnZone', id: 602, lat: baseLat, lng: baseLng,
    radiusM: specMorning.radiusM, gridSize: 32, cellM: 370, preferredZoom: 11, allowNetwork: true
  });
  assert.equal(offlineFetches, 0, 'Offline wide Return Zone must make 0 network fetches');
  assert.ok(postedOffline[0].msg.loadedTiles > 0, 'Offline wide Return Zone must fall back to cached Z12 children');
  assert.equal(postedOffline[0].msg.costGrid.demMinZoomUsed, 12, 'Offline Z12 fallback must be reflected in demMinZoomUsed');
  assert.ok(Math.abs(postedOffline[0].msg.costGrid.baseEleM - 600) < 1);

  // 4. Ruta A -> B metrics row CSS guard (0 clipping of 296° WNW)
  const routeCss = read('./css/core/08i-vp-route-to.css');
  const metricsBlock = routeCss.match(/\.vp-card\[data-vp-tool="route-to"\]\s*\.vp-rt-metrics\s*\{[^}]+\}/);
  assert.ok(metricsBlock, 'Missing .vp-rt-metrics CSS rule');
  assert.match(metricsBlock[0], /flex-wrap:\s*wrap/);
  assert.match(metricsBlock[0], /overflow:\s*visible/);
  assert.doesNotMatch(metricsBlock[0], /flex-wrap:\s*nowrap|overflow:\s*hidden/);
  assert.match(routeCss, /\.vp-card\[data-vp-tool="route-to"\]\s*\.vp-rt-metrics\s*>\s*span\s*\{\s*white-space:\s*nowrap;/);
});

test('Korak A7: pure-JS Terrarium PNG decoder (5 filters, RGB/RGBA, multi-IDAT, 256x256 deadlock-free, corrupt reject)', async () => {
  const { decodePngRgba, decodeTerrariumPng } = HikeMath;
  assert.equal(typeof decodePngRgba, 'function');
  assert.equal(typeof decodeTerrariumPng, 'function');

  // Helper to encode valid PNG buffers with arbitrary filter per row, colorType (2 RGB / 6 RGBA), and multi-IDAT splitting
  const makeChunk = (typeStr, payload) => {
    const out = new Uint8Array(12 + payload.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, payload.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = typeStr.charCodeAt(i);
    out.set(payload, 8);
    return out;
  };
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
  };
  const encodePng = (w, h, pixels, colorType, rowFilters, idatChunkSize = 0) => {
    const bpp = colorType === 6 ? 4 : 3;
    const stride = w * bpp;
    const raw = new Uint8Array(h * (stride + 1));
    for (let y = 0; y < h; y++) {
      const ft = rowFilters[y % rowFilters.length];
      raw[y * (stride + 1)] = ft;
      for (let x = 0; x < stride; x++) {
        const cur = pixels[y * stride + x];
        const a = x >= bpp ? pixels[y * stride + x - bpp] : 0;
        const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
        const c = (x >= bpp && y > 0) ? pixels[(y - 1) * stride + x - bpp] : 0;
        let enc = cur;
        if (ft === 1) enc = (cur - a) & 0xff;
        else if (ft === 2) enc = (cur - b) & 0xff;
        else if (ft === 3) enc = (cur - ((a + b) >> 1)) & 0xff;
        else if (ft === 4) enc = (cur - paeth(a, b, c)) & 0xff;
        raw[y * (stride + 1) + 1 + x] = enc;
      }
    }
    const deflated = new Uint8Array(zlib.deflateSync(raw));
    const ihdr = new Uint8Array(13);
    const idv = new DataView(ihdr.buffer);
    idv.setUint32(0, w, false);
    idv.setUint32(4, h, false);
    ihdr[8] = 8;
    ihdr[9] = colorType;
    const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), makeChunk('IHDR', ihdr)];
    if (idatChunkSize > 0) {
      for (let off = 0; off < deflated.length; off += idatChunkSize) {
        parts.push(makeChunk('IDAT', deflated.subarray(off, Math.min(deflated.length, off + idatChunkSize))));
      }
    } else {
      parts.push(makeChunk('IDAT', deflated));
    }
    parts.push(makeChunk('IEND', new Uint8Array(0)));
    const total = parts.reduce((s, p) => s + p.length, 0);
    const png = new Uint8Array(total);
    let pos = 0;
    for (const p of parts) { png.set(p, pos); pos += p.length; }
    return png;
  };
  const terrariumRgb = (eleM) => {
    const v = eleM + 32768;
    const r = Math.floor(v / 256);
    const g = Math.floor(v - r * 256);
    const b = Math.round((v - r * 256 - g) * 256) & 0xff;
    return [r, g, b];
  };

  // 1) All 5 PNG filters (0 None, 1 Sub, 2 Up, 3 Average, 4 Paeth) on both RGB (2) and RGBA (6) + multi-IDAT
  for (const colorType of [2, 6]) {
    const bpp = colorType === 6 ? 4 : 3;
    const w = 10, h = 10;
    const src = new Uint8Array(w * h * bpp);
    for (let i = 0; i < w * h; i++) {
      const ele = (i % 3 === 0) ? 0 : (i % 3 === 1 ? 344.25 : 1943.5);
      const [r, g, b] = terrariumRgb(ele);
      src[i * bpp] = r; src[i * bpp + 1] = g; src[i * bpp + 2] = b;
      if (bpp === 4) src[i * bpp + 3] = 255;
    }
    const png = encodePng(w, h, src, colorType, [0, 1, 2, 3, 4], 17);
    const decRgba = await decodePngRgba(png.buffer);
    assert.equal(decRgba.width, w);
    assert.equal(decRgba.height, h);
    assert.equal(decRgba.data.length, w * h * 4);
    for (let i = 0; i < w * h; i++) {
      assert.equal(decRgba.data[i * 4], src[i * bpp]);
      assert.equal(decRgba.data[i * 4 + 1], src[i * bpp + 1]);
      assert.equal(decRgba.data[i * 4 + 2], src[i * bpp + 2]);
      assert.equal(decRgba.data[i * 4 + 3], 255);
    }
    const decDem = await decodeTerrariumPng(new Blob([png], { type: 'image/png' }));
    assert.ok(Math.abs(decDem.grid[0] - 0) <= 0.01);
    assert.ok(Math.abs(decDem.grid[1] - 344.25) <= 0.01);
    assert.ok(Math.abs(decDem.grid[2] - 1943.5) <= 0.01);
  }

  // 2) Full 256x256 realistic Terrarium tile (~197 KB uncompressed) with mixed filters & multi-IDAT -> zero deadlock + ±0.01 m accuracy
  const W = 256, H = 256;
  const fullRgb = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      let ele = 250 + ((x * 7 + y * 13) % 2200) + ((x + y) % 16) * 0.0625;
      if (idx === 0) ele = 0;
      else if (idx === 128 * W + 64) ele = 344;
      else if (idx === 200 * W + 200) ele = 1943;
      const [r, g, b] = terrariumRgb(ele);
      fullRgb[idx * 3] = r;
      fullRgb[idx * 3 + 1] = g;
      fullRgb[idx * 3 + 2] = b;
    }
  }
  const bigPng = encodePng(W, H, fullRgb, 2, [0, 1, 2, 3, 4], 4096);
  const bigDem = await decodeTerrariumPng(bigPng);
  assert.equal(bigDem.width, 256);
  assert.equal(bigDem.height, 256);
  assert.equal(bigDem.grid.length, 65536);
  assert.ok(Math.abs(bigDem.grid[0] - 0) <= 0.01, `Expected 0 m, got ${bigDem.grid[0]}`);
  assert.ok(Math.abs(bigDem.grid[128 * W + 64] - 344) <= 0.01, `Expected 344 m, got ${bigDem.grid[128 * W + 64]}`);
  assert.ok(Math.abs(bigDem.grid[200 * W + 200] - 1943) <= 0.01, `Expected 1943 m, got ${bigDem.grid[200 * W + 200]}`);

  // 3) Corrupt / invalid PNGs reject cleanly without crashing
  await assert.rejects(() => decodePngRgba(new Uint8Array(40)), /Invalid PNG signature/);
  await assert.rejects(() => decodeTerrariumPng(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), /PNG buffer too short/);
  const truncated = bigPng.slice(0, 60);
  await assert.rejects(() => decodeTerrariumPng(truncated), /Truncated|Missing/);
});

test('Korak A7: 0 getImageData() in Terrarium DEM/hillshade/contour paths + towns zoom-out, typography, halos & GPU-lightweight crosshair', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

  // 1) Zero getImageData() across ALL Terrarium DEM / hillshade / contour decode files
  const demPaths = [
    './js/math/png-decode.js',
    './js/bridge/relief-worker.js',
    './js/bridge/relief-protocol.js',
    './js/bridge/contour-worker.js',
    './js/bridge/contour-setup.js',
    './js/core/dem-worker-host.js',
    './js/core/dem-query.js',
    './js/horizon/dem.js',
    './js/core/return-zone-engine.js'
  ];
  for (const rel of demPaths) {
    const codeOnly = read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(codeOnly, /\bgetImageData\s*\(/, `${rel} must never call getImageData() on Terrarium DEM tiles`);
  }

  // 2) Cartography: smaller towns visible z7.5-z8, villages z9.5, strict sort-key hierarchy, enlarged fonts & halo >= 1.8px
  for (const themeId of ['day', 'night']) {
    const style = HikeMath.buildAlpTopoMapLibreStyle({ themeId });
    const byId = Object.fromEntries(style.layers.map((l) => [l.id, l]));

    assert.ok(byId['at-place-town-major'].minzoom <= 7.5, 'major towns must appear by z7.5');
    assert.ok(byId['at-place-town-all'].minzoom <= 8, 'smaller towns (Vitez/Busovača/Jablanica) must appear by z8');
    assert.ok(byId['at-place-village'].minzoom <= 10, 'villages must appear by z9.5-z10');
    assert.ok(byId['at-place-city'].layout['text-padding'] <= 4);
    assert.ok(byId['at-place-town-major'].layout['text-padding'] <= 4);
    assert.ok(byId['at-place-town-all'].layout['text-padding'] <= 4);
    assert.ok(byId['at-place-village'].layout['text-padding'] <= 4);

    // Strict symbol-sort-key hierarchy: city (<= 15) < town-major (20..28) < town-all (30..80) < peak (110..200) < village (300+) < hamlet (400+)
    assert.equal(byId['at-place-town-major'].layout['symbol-sort-key'][1], 20);
    assert.equal(byId['at-place-town-all'].layout['symbol-sort-key'][1], 30);
    assert.equal(byId['at-peak-tier1'].layout['symbol-sort-key'][1], 200);
    assert.equal(byId['at-place-village'].layout['symbol-sort-key'][1], 300);
    assert.equal(byId['at-place-hamlet'].layout['symbol-sort-key'][1], 400);

    // Enlarged dynamic text sizes & halo >= 1.8 px
    assert.deepEqual(byId['at-place-city'].layout['text-size'], ['interpolate', ['linear'], ['zoom'], 6, 13.0, 10, 17.0, 14, 20.0, 17, 22.0]);
    assert.deepEqual(byId['at-place-town-major'].layout['text-size'], ['interpolate', ['linear'], ['zoom'], 7.5, 12.5, 10, 15.0, 14, 18.0, 17, 19.5]);
    assert.deepEqual(byId['at-place-town-all'].layout['text-size'], ['interpolate', ['linear'], ['zoom'], 8, 12.5, 10, 15.0, 14, 18.0, 17, 19.5]);
    assert.deepEqual(byId['at-place-village'].layout['text-size'], ['interpolate', ['linear'], ['zoom'], 9.5, 12.5, 13, 14.5, 16, 16.5]);
    assert.deepEqual(byId['at-peak-tier1'].layout['text-size'], ['interpolate', ['linear'], ['zoom'], 10, 12.0, 14, 15.0, 16, 16.5]);
    assert.deepEqual(byId['at-contour-labels'].layout['text-size'], ['interpolate', ['linear'], ['zoom'], 12, 11.0, 15, 13.0, 17, 13.8]);

    for (const id of ['at-place-city', 'at-place-town-major', 'at-place-town-all', 'at-place-village', 'at-place-hamlet', 'at-peak-tier1', 'at-peak-tier2', 'at-peak-tier3', 'at-poi-major', 'at-poi-minor', 'at-contour-labels']) {
      assert.ok(byId[id].paint['text-halo-width'] >= 1.8, `${id} (${themeId}) must have text-halo-width >= 1.8`);
    }
  }

  // 3) GPU-lightweight Crosshair (#gCross): dual-layer SVG, 30px, 8px open center, 0 drop-shadow/backdrop-filter
  const html = read('./index.html');
  const crossSvg = html.match(/<div id="gCross"[\s\S]*?<\/svg><\/div>/);
  assert.ok(crossSvg, 'Missing #gCross SVG in index.html');
  assert.match(crossSvg[0], /width="30" height="30" viewBox="0 0 30 30"/);
  assert.match(crossSvg[0], /class="xh-ticks-halo"[^>]*stroke-width="6\.2"/);
  assert.match(crossSvg[0], /class="xh-ticks-ink"[^>]*stroke-width="2\.2"/);

  const crossCss = read('./css/base/02-deck-and-crosshair.css');
  const crossBlock = crossCss.slice(crossCss.indexOf('#gCross {'), crossCss.indexOf('/* Arrow-focused'));
  assert.match(crossBlock, /width:\s*30px;\s*height:\s*30px;/);
  assert.match(crossBlock, /pointer-events:\s*none;/);
  assert.doesNotMatch(crossBlock, /drop-shadow|backdrop-filter/i);

  const tokensCss = read('./css/core/01-tokens-and-shell.css');
  assert.match(tokensCss, /--xh-ink:\s*#0f172a;\s*--xh-halo:\s*#ffffff;/);
  assert.match(tokensCss, /--xh-ink:\s*#f8fafc;\s*--xh-halo:\s*#0b1220;/);
});

test('Korak A8: computeMapPerfProfile adapts WebGL, pixelRatio, tile cache, and worker pacing per device tier', () => {
  const a17 = HikeMath.computeMapPerfProfile({
    userAgent: 'Mozilla/5.0 (Linux; Android 15; SM-A175F) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
    devicePixelRatio: 2.625,
    deviceMemory: 4,
    hardwareConcurrency: 8,
    prefersReducedMotion: false
  });
  assert.equal(a17.tier, 'android-mid');
  assert.equal(a17.pixelRatio, 1.75);
  assert.equal(a17.antialias, false);
  assert.equal(a17.preserveDrawingBuffer, false);
  assert.equal(a17.powerPreference, 'high-performance');
  assert.equal(a17.maxTileCacheSize, 28);
  assert.equal(a17.fadeDuration, 90);
  assert.equal(a17.cancelPendingTileRequestsWhileZooming, true);
  assert.equal(a17.refreshExpiredTiles, false);
  assert.equal(a17.maxReliefInFlightPerWorker, 2);

  const a17_6 = HikeMath.computeMapPerfProfile({
    userAgent: 'Mozilla/5.0 (Linux; Android 15; SM-A176B) Mobile',
    devicePixelRatio: 2.625,
    deviceMemory: 6,
    hardwareConcurrency: 8
  });
  assert.equal(a17_6.tier, 'android-mid');
  assert.equal(a17_6.pixelRatio, 1.75);
  assert.equal(a17_6.antialias, false);

  const androidUnknownMem = HikeMath.computeMapPerfProfile({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 6a) Mobile',
    devicePixelRatio: 2.75,
    hardwareConcurrency: 8
  });
  assert.equal(androidUnknownMem.tier, 'android-mid');
  assert.equal(androidUnknownMem.pixelRatio, 1.75);

  const flagship = HikeMath.computeMapPerfProfile({
    userAgent: 'Mozilla/5.0 (Linux; Android 15; SM-S928B) Mobile',
    devicePixelRatio: 3,
    deviceMemory: 8,
    hardwareConcurrency: 8
  });
  assert.equal(flagship.tier, 'android-high');
  assert.equal(flagship.pixelRatio, 1.85);
  assert.equal(flagship.antialias, true);
  assert.equal(flagship.maxTileCacheSize, 44);
  assert.equal(flagship.fadeDuration, 110);
  assert.equal(flagship.maxReliefInFlightPerWorker, 3);

  const ios = HikeMath.computeMapPerfProfile({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    devicePixelRatio: 3
  });
  assert.equal(ios.tier, 'ios');
  assert.equal(ios.pixelRatio, 2);
  assert.equal(ios.antialias, true);
  assert.equal(ios.maxTileCacheSize, 48);
  assert.equal(ios.fadeDuration, 120);
  assert.equal(ios.maxReliefInFlightPerWorker, 3);

  const desk = HikeMath.computeMapPerfProfile({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0.0.0',
    devicePixelRatio: 1,
    prefersReducedMotion: true
  });
  assert.equal(desk.tier, 'desktop');
  assert.equal(desk.pixelRatio, 1);
  assert.equal(desk.antialias, true);
  assert.equal(desk.maxTileCacheSize, 56);
  assert.equal(desk.fadeDuration, 0);
});

test('Korak A8: zero backdrop-filter blur in all app CSS and MapLibre WebGL/main-thread guards', async () => {
  const path = await import('node:path');
  const walkCss = (dir) => {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walkCss(p));
      else if (ent.name.endsWith('.css') && ent.name !== 'maplibre-gl.css' && ent.name !== 'leaflet.css') out.push(p);
    }
    return out;
  };
  const cssFiles = walkCss(path.join(process.cwd(), 'css'));
  assert.ok(cssFiles.length >= 40, 'Expected full CSS tree');
  for (const file of cssFiles) {
    const stripped = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(
      stripped,
      /(?:-webkit-)?backdrop-filter\s*:\s*[^;]*blur\s*\(/i,
      `${path.relative(process.cwd(), file)} must not use backdrop-filter: blur(...)`
    );
  }

  const adapterSrc = fs.readFileSync(path.join(process.cwd(), 'js/bridge/map-adapter.js'), 'utf8');
  assert.match(adapterSrc, /computeMapPerfProfile\s*\(/);
  assert.match(adapterSrc, /preserveDrawingBuffer:\s*perf\.preserveDrawingBuffer/);
  assert.match(adapterSrc, /cancelPendingTileRequestsWhileZooming:\s*perf\.cancelPendingTileRequestsWhileZooming/);
  assert.match(adapterSrc, /refreshExpiredTiles:\s*perf\.refreshExpiredTiles/);
  assert.doesNotMatch(adapterSrc, /preserveDrawingBuffer:\s*true/);
  assert.doesNotMatch(adapterSrc, /cancelPendingTileRequestsWhileZooming:\s*false/);
});

test('Korak A8: DOMException AbortError, LIFO worker scheduling, and safe contour-worker buffer cloning', async () => {
  const path = await import('node:path');
  const { makeAbortError } = await import('./js/bridge/dem-dedup.js');
  const abErr = makeAbortError('test abort');
  assert.equal(abErr.name, 'AbortError');
  assert.ok(abErr instanceof DOMException, 'makeAbortError must return DOMException when available');

  const { createReliefWorkerPool } = await import('./js/bridge/relief-worker-client.js');
  const dispatched = [];
  const pendingWorkerJobs = new Map();
  const makeFakeWorker = () => {
    const w = {
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      terminate() {},
      postMessage(msg) {
        if (msg && !msg.type && msg.url) {
          dispatched.push(msg.url);
          pendingWorkerJobs.set(msg.id, { msg, worker: w });
        }
      },
      emitResult(id) {
        const entry = pendingWorkerJobs.get(id);
        if (!entry) return;
        pendingWorkerJobs.delete(id);
        if (typeof w.onmessage === 'function') {
          w.onmessage({ data: { id, bitmap: { close() {} } } });
        }
      }
    };
    return w;
  };
  const pool = createReliefWorkerPool({
    maxWorkers: 1,
    maxInFlightPerWorker: 1,
    workerFactory: makeFakeWorker
  });
  const p1 = pool.render({ url: 'tile/1', mpp: 20, themeId: 'day' });
  const c2 = new AbortController();
  const p2 = pool.render({ url: 'tile/2', mpp: 20, themeId: 'day' }, c2.signal);
  const p3 = pool.render({ url: 'tile/3', mpp: 20, themeId: 'day' });
  const p4 = pool.render({ url: 'tile/4', mpp: 20, themeId: 'day' });

  c2.abort();
  await assert.rejects(p2, (err) => err && err.name === 'AbortError' && err instanceof DOMException);

  const firstId = [...pendingWorkerJobs.keys()][0];
  pendingWorkerJobs.get(firstId).worker.emitResult(firstId);
  await p1;
  assert.deepEqual(dispatched, ['tile/1', 'tile/4'], 'LIFO pool must dispatch newest tile (tile/4) before older queued tile (tile/3)');
  const secondId = [...pendingWorkerJobs.keys()][0];
  pendingWorkerJobs.get(secondId).worker.emitResult(secondId);
  await p4;
  assert.deepEqual(dispatched, ['tile/1', 'tile/4', 'tile/3']);
  const thirdId = [...pendingWorkerJobs.keys()][0];
  pendingWorkerJobs.get(thirdId).worker.emitResult(thirdId);
  await p3;

  const vm = await import('node:vm');
  const workerSrc = fs.readFileSync(path.join(process.cwd(), 'js/bridge/contour-worker.js'), 'utf8');
  const cachedBuf = new Uint8Array([0x1a, 0x2b, 0x3c, 0x4d]).buffer;
  const posted = [];
  const sandbox = {
    Math, Number, String, Array, Object, Promise, Map, Set, Uint8Array, Uint16Array, Uint32Array, Float32Array, Int32Array, ArrayBuffer, DataView, Error, TypeError, RangeError, DOMException, URL, AbortController,
    setTimeout, clearTimeout,
    self: {
      location: { href: 'http://127.0.0.1:3000/js/bridge/contour-worker.js' },
      postMessage(msg, transfer) { posted.push({ msg, transfer }); },
      addEventListener() {}
    },
    postMessage(msg, transfer) { posted.push({ msg, transfer }); },
    importScripts() {},
    mlcontour: {
      LocalDemManager: class {
        async fetchContourTile() { return { arrayBuffer: cachedBuf }; }
        async fetchAndParseTile() { return { data: new Float32Array(4), width: 2, height: 2 }; }
      }
    }
  };
  sandbox.self.importScripts = sandbox.importScripts;
  sandbox.self.mlcontour = sandbox.mlcontour;
  vm.runInNewContext(workerSrc, sandbox);
  await sandbox.self.onmessage({
    data: { id: 1, type: 'request', name: 'init', args: [{ managerId: 'm1', demUrlPattern: 'https://t/{z}/{x}/{y}.png', encoding: 'terrarium', maxzoom: 12, cacheSize: 10 }] }
  });
  posted.length = 0;
  await sandbox.self.onmessage({
    data: { id: 42, type: 'request', name: 'fetchContourTile', args: ['m1', 12, 1, 2, {}] }
  });
  assert.equal(posted.length, 1);
  const reply = posted[0];
  assert.equal(reply.msg.id, 42);
  assert.equal(reply.msg.type, 'response');
  const transferredBuf = reply.transfer[0];
  assert.notEqual(transferredBuf, cachedBuf, 'fetchContourTile must transfer a sliced copy, never the cached ArrayBuffer itself');
  assert.equal(cachedBuf.byteLength, 4);
  assert.deepEqual([...new Uint8Array(transferredBuf)], [0x1a, 0x2b, 0x3c, 0x4d]);
});

test('Korak A9: rankAndDedupeRouteAlts — Auto ranking, invalid duration, extreme detour filter, geometric dedupe & foot/trail', () => {
  const mkPts = (midLat, midLng) => [
    { lat: 44.201, lng: 17.904 },
    { lat: (44.201 + midLat) / 2, lng: (17.904 + midLng) / 2 },
    { lat: midLat, lng: midLng },
    { lat: (midLat + 43.856) / 2, lng: (midLng + 18.413) / 2 },
    { lat: 43.856, lng: 18.413 }
  ];
  const rDetour = { d: 74500, ms: (3 * 60 + 12) * 60000, durSec: (3 * 60 + 12) * 60, pts: mkPts(44.18, 18.42), prof: 'car', engine: 'valhalla' };
  const rMid = { d: 43000, ms: 47 * 60000, durSec: 47 * 60, pts: mkPts(44.03, 18.18), prof: 'car', engine: 'osrm' };
  const rFast = { d: 37700, ms: 44 * 60000, durSec: 44 * 60, pts: mkPts(43.99, 18.08), prof: 'car', engine: 'osrm' };

  // 1) Auto: 37.7 km · 44 min first, 43.0 km · 47 min second, extreme detour 74.5 km · 3h 12m dropped when >= 2 normal routes exist
  const rankedCar = HikeMath.rankAndDedupeRouteAlts([rDetour, rMid, rFast], 'car');
  assert.equal(rankedCar.length, 2, 'Extreme detour (>2.2x dur & >1.7x dist) must be dropped when >=2 normal routes exist');
  assert.equal(rankedCar[0], rFast, 'Ruta 1 must be shortest valid duration (37.7 km · 44 min)');
  assert.equal(rankedCar[1], rMid, 'Ruta 2 must be second fastest (43.0 km · 47 min)');

  // 2) If only 1 normal route + 1 extreme detour exist, never return 0 routes — place detour last
  const rankedTwo = HikeMath.rankAndDedupeRouteAlts([rDetour, rFast], 'car');
  assert.equal(rankedTwo.length, 2);
  assert.equal(rankedTwo[0], rFast);
  assert.equal(rankedTwo[1], rDetour);

  // 3) Invalid / 0 / NaN / undefined duration sorts as Infinity (never ahead of valid routes)
  const rZero = { d: 20000, ms: 0, durSec: 0, pts: mkPts(44.05, 18.02), prof: 'car' };
  const rNan = { d: 19000, ms: NaN, durSec: undefined, pts: mkPts(43.95, 18.25), prof: 'car' };
  const rankedInvalid = HikeMath.rankAndDedupeRouteAlts([rZero, rNan, rFast], 'car');
  assert.equal(rankedInvalid[0], rFast, 'Route with valid positive duration must always sort ahead of 0/NaN/undefined duration');

  // 4) Geometric dedupe: two distinct roads of identical length & duration MUST both stay; identical corridor within ~1.5% + >85% overlap dedupes
  const rLeft = { d: 40000, ms: 45 * 60000, pts: mkPts(43.98, 17.95), prof: 'car' };
  const rRight = { d: 40000, ms: 45 * 60000, pts: mkPts(44.12, 18.30), prof: 'car' };
  const rLeftDup = { d: 40400, ms: 45.4 * 60000, pts: mkPts(43.9802, 17.9502), prof: 'car' };
  const distinctAndDup = HikeMath.rankAndDedupeRouteAlts([rLeft, rRight, rLeftDup], 'car');
  assert.equal(distinctAndDup.length, 2, 'Two distinct roads of same length/duration must both remain while near-identical corridor dedupes');
  assert.ok(distinctAndDup.includes(rLeft) && distinctAndDup.includes(rRight));

  // 5) Trail / Foot: BRouter mountain trail gets modest preference over nearly equal OSRM path, but extreme detour never wins slot 0
  const tBrouter = { d: 6200, ms: 92 * 60000, pts: mkPts(44.04, 18.12), prof: 'trail', engine: 'brouter' };
  const tOsrm = { d: 6000, ms: 90 * 60000, pts: mkPts(43.97, 18.05), prof: 'trail', engine: 'osrm' };
  const tHugeDetour = { d: 16500, ms: 260 * 60000, pts: mkPts(44.20, 18.38), prof: 'trail', engine: 'brouter' };
  const rankedTrail = HikeMath.rankAndDedupeRouteAlts([tHugeDetour, tOsrm, tBrouter], 'trail');
  assert.equal(rankedTrail[0], tBrouter, 'Modest BRouter hiking preference keeps realistic trail in slot 0');
  assert.equal(rankedTrail.length, 2, 'Huge trail detour dropped when >=2 normal trails exist');
});

test('Korak A9: Immutable route alternatives (0->1->2->0 never overwrites Ruta 1 or aliases seg)', async () => {
  const { mergeProgressiveRouteAlts, applyActiveAltToSeg, snapshotRouteAlt } = await import('./js/nav/route-cache.js');
  const prevHikeMath = globalThis.HikeMath;
  globalThis.HikeMath = HikeMath;
  try {
    const r1 = { pts: [{ lat: 44.2, lng: 17.9 }, { lat: 44.05, lng: 18.08 }, { lat: 43.85, lng: 18.41 }], d: 37700, up: 120, dn: 100, durSec: 2640, ms: 2640000, prof: 'car', engine: 'osrm', turns: [{ txt: 'R1' }], via: 'M-17' };
    const r2 = { pts: [{ lat: 44.2, lng: 17.9 }, { lat: 44.10, lng: 18.18 }, { lat: 43.85, lng: 18.41 }], d: 43000, up: 180, dn: 160, durSec: 2820, ms: 2820000, prof: 'car', engine: 'valhalla', turns: [{ txt: 'R2' }], via: 'A1' };
    const r3 = { pts: [{ lat: 44.2, lng: 17.9 }, { lat: 43.95, lng: 17.96 }, { lat: 43.85, lng: 18.41 }], d: 48500, up: 210, dn: 190, durSec: 3240, ms: 3240000, prof: 'car', engine: 'brouter', turns: [{ txt: 'R3' }], via: 'R-445' };

    // Simulate initial 1-route seg where seg.alts starts null (exact bug trigger from route-cache.js:183!)
    const seg = { ...snapshotRouteAlt(r1), alts: null, altIdx: 0, userPickedAlt: false };
    const merged = mergeProgressiveRouteAlts(seg, [r2, r3], 'car');
    assert.equal(merged.changed, true);
    assert.equal(merged.alts.length, 3);
    assert.ok(!merged.alts.includes(seg), 'seg.alts must NEVER contain direct reference to mutable seg');
    seg.alts = merged.alts;
    applyActiveAltToSeg(seg, merged.altIdx);

    const snap0 = { d: seg.alts[0].d, ms: seg.alts[0].ms, pts: seg.alts[0].pts, via: seg.alts[0].via };
    const snap1 = { d: seg.alts[1].d, ms: seg.alts[1].ms, pts: seg.alts[1].pts, via: seg.alts[1].via };
    const snap2 = { d: seg.alts[2].d, ms: seg.alts[2].ms, pts: seg.alts[2].pts, via: seg.alts[2].via };

    // Switch 0 -> 1 -> 2 -> 0 and assert seg.alts[0..2] stay 100% immutable!
    applyActiveAltToSeg(seg, 1);
    assert.equal(seg.altIdx, 1);
    assert.equal(seg.d, snap1.d);
    assert.equal(seg.alts[0].d, snap0.d, 'Picking Ruta 2 must NEVER overwrite Ruta 1');
    assert.equal(seg.alts[0].ms, snap0.ms);

    applyActiveAltToSeg(seg, 2);
    assert.equal(seg.altIdx, 2);
    assert.equal(seg.d, snap2.d);
    assert.equal(seg.alts[0].d, snap0.d, 'Picking Ruta 3 must NEVER overwrite Ruta 1');
    assert.equal(seg.alts[1].d, snap1.d, 'Picking Ruta 3 must NEVER overwrite Ruta 2');

    applyActiveAltToSeg(seg, 0);
    assert.equal(seg.altIdx, 0);
    assert.equal(seg.d, snap0.d, 'Returning to Ruta 1 must restore original Ruta 1 distance');
    assert.equal(seg.ms, snap0.ms, 'Returning to Ruta 1 must restore original Ruta 1 duration');
    assert.equal(seg.pts, snap0.pts, 'Returning to Ruta 1 must restore original Ruta 1 geometry');
  } finally {
    globalThis.HikeMath = prevHikeMath;
  }
});

test('Korak A9: formatCompactRoutePillDuration & car pill meta formatting without overflow', async () => {
  const { formatRouteAltCompactMeta } = await import('./js/nav/route-card-format.js');
  const prevHikeMath = globalThis.HikeMath;
  globalThis.HikeMath = HikeMath;
  try {
    assert.equal(HikeMath.formatCompactRoutePillDuration(44 * 60000), '44 min');
    assert.equal(HikeMath.formatCompactRoutePillDuration(120 * 60000), '2h');
    assert.equal(HikeMath.formatCompactRoutePillDuration((3 * 60 + 12) * 60000), '3h 12m');
    assert.equal(HikeMath.formatCompactRoutePillDuration((1 * 60 + 5) * 60000), '1h 05m');
    assert.equal(HikeMath.formatCompactRoutePillDuration(0), '');
    assert.equal(HikeMath.formatCompactRoutePillDuration(NaN), '');

    assert.equal(formatRouteAltCompactMeta({ d: 74500, ms: (3 * 60 + 12) * 60000 }, 'car'), '74.5 km · 3h 12m');
    assert.equal(formatRouteAltCompactMeta({ d: 37700, ms: 44 * 60000 }, 'car'), '37.7 km · 44 min');
    assert.equal(formatRouteAltCompactMeta({ d: 43000, durSec: 2820 }, 'car'), '43.0 km · 47 min');
    assert.equal(formatRouteAltCompactMeta({ d: 16840, up: 1160 }, 'trail'), '16.8 km · +1160m');
  } finally {
    globalThis.HikeMath = prevHikeMath;
  }
});

test('Korak A9: pickOfflineLocationName geographic distance limits & low-zoom guard (zoom < 10)', () => {
  const tap = { tapLat: 44.201, tapLng: 17.904, zoom: 7 }; // Zenica area, zoomed out to Z7
  // 1) Sarajevo ~60 km away at zoom 7 MUST be rejected even with small pixel distance
  assert.equal(
    HikeMath.pickOfflineLocationName([
      { kind: 'place', geomType: 'Point', layerId: 'place-city', props: { name: 'Sarajevo', class: 'city' }, distPx: 14, coords: { lat: 43.856, lng: 18.413 } }
    ], tap),
    'Tačka na karti',
    'City 60 km away at zoom 7 must be rejected'
  );

  // 2) Country / state / region / admin labels MUST ALWAYS be rejected (by props or layerId)
  assert.equal(
    HikeMath.pickOfflineLocationName([
      { kind: 'place', geomType: 'Point', layerId: 'label-country', props: { name: 'Bosna i Hercegovina', class: 'country' }, distPx: 4, coords: { lat: 44.201, lng: 17.904 } },
      { kind: 'place', geomType: 'Point', layerId: 'admin-region', props: { name: 'Federacija BiH' }, distPx: 5, coords: { lat: 44.201, lng: 17.904 } }
    ], { tapLat: 44.201, tapLng: 17.904, zoom: 12 }),
    'Tačka na karti',
    'Administrative macro labels must always be rejected'
  );

  // 3) City within 6000 m (~4 km) at zoom 8 MUST be accepted
  assert.equal(
    HikeMath.pickOfflineLocationName([
      { kind: 'place', geomType: 'Point', layerId: 'place-city', props: { name: 'Zenica', class: 'city' }, distPx: 10, coords: { lat: 44.228, lng: 17.925 } }
    ], { tapLat: 44.201, tapLng: 17.904, zoom: 8 }),
    'Zenica',
    'City within 6000 m at zoom 8 must be accepted'
  );

  // 4) Village 4 km away (> 2500 m cap) MUST be rejected; village 1.8 km away accepted
  assert.equal(
    HikeMath.pickOfflineLocationName([
      { kind: 'place', geomType: 'Point', layerId: 'place-village', props: { name: 'Daleko Selo', class: 'village' }, distPx: 12, coords: { lat: 44.237, lng: 17.904 } }
    ], { tapLat: 44.201, tapLng: 17.904, zoom: 11 }),
    'Tačka na karti'
  );
  assert.equal(
    HikeMath.pickOfflineLocationName([
      { kind: 'place', geomType: 'Point', layerId: 'place-village', props: { name: 'Blisko Selo', class: 'village' }, distPx: 12, coords: { lat: 44.215, lng: 17.904 } }
    ], { tapLat: 44.201, tapLng: 17.904, zoom: 11 }),
    'Blisko Selo'
  );

  // 5) Polygon / LineString ignored at zoom < 12
  assert.equal(
    HikeMath.pickOfflineLocationName([
      { kind: 'water', geomType: 'Polygon', layerId: 'water-name', props: { name: 'Jablaničko jezero', class: 'lake' }, distPx: 0, distM: 100 }
    ], { tapLat: 44.201, tapLng: 17.904, zoom: 11 }),
    'Tačka na karti',
    'Polygons must be ignored at zoom < 12'
  );

  // 6) Low-zoom guard (zoom < 10): missing coords/distM rejected, user marker <= 80 m still accepted
  assert.equal(
    HikeMath.pickOfflineLocationName([
      { kind: 'place', geomType: 'Point', layerId: 'place-city', props: { name: 'Sarajevo', class: 'city' }, distPx: 6 }
    ], tap),
    'Tačka na karti',
    'At zoom < 10 candidates without valid distM/coords must be rejected'
  );
  assert.equal(
    HikeMath.pickOfflineLocationName([
      { kind: 'marker', geomType: 'Point', name: 'Moj Kamp', distM: 45, distPx: 3 }
    ], tap),
    'Moj Kamp',
    'User marker within 80 m must remain valid even at zoom < 10'
  );
});

test('Korak A9: .gItem.toolExit Day/Night WCAG CSS & zero backdrop-filter invariant', () => {
  const overlaysCss = fs.readFileSync(new URL('./css/overlays/03-keyboards-docks-and-search.css', import.meta.url), 'utf8');
  const coreMenuCss = fs.readFileSync(new URL('./css/core/02-menu-and-windows.css', import.meta.url), 'utf8');
  assert.doesNotMatch(overlaysCss, /#ffad87/i, 'Low-contrast global #ffad87 must be removed from toolExit');
  assert.match(overlaysCss, /\.gItem\.toolExit span,\s*\.gItem\.toolExit \.mIco\s*\{\s*color:\s*#9a3412/i);
  assert.match(coreMenuCss, /body \.gItem\.toolExit[\s\S]*?#9a3412/i, 'Day toolExit must use dark rust #9a3412 (>= 6.8:1 WCAG)');
  assert.match(coreMenuCss, /body\[data-theme="night"\] \.gItem\.toolExit[\s\S]*?#ffbd9b/i, 'Night toolExit must scope #ffbd9b to night theme');
});

test('Korak A (hike-v162): computeSmartLocateZoom handles geodetic accuracy tiers, never zooms out, and respects maxZoom', () => {
  const base = { latDeg: 43.85, viewportMinPx: 390, currentZoom: 8, maxZoom: 19 };
  // Good GPS (12 m) -> clamped to upper cap 17.5 (ML 16.5)
  assert.equal(HikeMath.computeSmartLocateZoom({ ...base, accuracyM: 12 }), 17.5);
  // Medium-good GPS (50 m) -> 17.5
  assert.equal(HikeMath.computeSmartLocateZoom({ ...base, accuracyM: 50 }), 17.5);
  // 100 m accuracy -> ~16.6
  assert.equal(HikeMath.computeSmartLocateZoom({ ...base, accuracyM: 100 }), 16.6);
  // Coarse cell/IP accuracy (1500 m) -> ~12.7
  const z1500 = HikeMath.computeSmartLocateZoom({ ...base, accuracyM: 1500 });
  assert.ok(z1500 >= 12.6 && z1500 <= 12.8, `Expected ~12.7 for 1500m, got ${z1500}`);
  // Extreme coarse accuracy (5000 m) -> clamped to floor 12.0
  assert.equal(HikeMath.computeSmartLocateZoom({ ...base, accuracyM: 5000 }), 12.0);
  // Missing / invalid accuracy -> fallback 17.0
  for (const badAcc of [null, undefined, 0, -10, NaN, Infinity]) {
    assert.equal(HikeMath.computeSmartLocateZoom({ ...base, accuracyM: badAcc }), 17.0);
  }
  // Never zooms out when user is already zoomed in past target
  assert.equal(HikeMath.computeSmartLocateZoom({ ...base, accuracyM: 1500, currentZoom: 18.2 }), 18.2);
  assert.equal(HikeMath.computeSmartLocateZoom({ ...base, accuracyM: 12, currentZoom: 18.2 }), 18.2);
  // Respects maxZoom cap
  assert.equal(HikeMath.computeSmartLocateZoom({ ...base, accuracyM: 12, currentZoom: 8, maxZoom: 16 }), 16);
  assert.equal(HikeMath.computeSmartLocateZoom({ ...base, accuracyM: 12, currentZoom: 18.5, maxZoom: 18 }), 18);
});

test('Korak A (hike-v162): computeStableArrowAngle prevents North wrap-around jumps, applies deadzone & 0.5 deg quantization', () => {
  // Initial write always emits changed: true with 0.5° quantization in [-180, 180]
  const init = HikeMath.computeStableArrowAngle(359.6, 0, null, 1.5);
  assert.equal(init.changed, true);
  assert.equal(init.deg, -0.5);

  // Jitter across North (359.6° <-> 0.4°) stays locked within 1.5° deadzone -> 0 redundant writes
  for (const noisy of [0.4, 359.7, 0.3, 359.8, 0.1, 359.5, 0.5]) {
    const r = HikeMath.computeStableArrowAngle(noisy, 0, init.deg, 1.5);
    assert.equal(r.changed, false, `Expected deadzone hold at ${noisy}° from ${init.deg}°`);
    assert.equal(r.deg, init.deg);
  }

  // Real turn beyond deadzone (>= 1.5°) emits quantized update
  const turned = HikeMath.computeStableArrowAngle(3.2, 0, init.deg, 1.5);
  assert.equal(turned.changed, true);
  assert.equal(turned.deg, 3);

  // Heading-up with rotated map bearing keeps relative angle near 0° without 360° flip
  const courseUp = HikeMath.computeStableArrowAngle(0.3, 359.8, 0, 1.5);
  assert.equal(courseUp.changed, false);
  assert.equal(courseUp.deg, 0);

  // South wrap-around (179.6° <-> -179.7°) also holds steady inside deadzone
  const southInit = HikeMath.computeStableArrowAngle(179.6, 0, null, 1.5);
  assert.equal(southInit.changed, true);
  assert.equal(southInit.deg, 179.5);
  const southJitter = HikeMath.computeStableArrowAngle(-179.7, 0, southInit.deg, 1.5);
  assert.equal(southJitter.changed, false);
  assert.equal(southJitter.deg, 179.5);

  // Invalid / NaN target safely returns changed: false and preserves previous angle
  const bad = HikeMath.computeStableArrowAngle(NaN, 0, 42.5, 1.5);
  assert.equal(bad.changed, false);
  assert.equal(bad.deg, 42.5);
  const badNoPrev = HikeMath.computeStableArrowAngle(undefined, 0, null, 1.5);
  assert.equal(badNoPrev.changed, false);
  assert.equal(badNoPrev.deg, 0);
});

test('Korak B (hike-v163): car-zoom uses closer 3D/2D speed curve, highway 400m turn lookahead, asymmetric accel/decel filter, and 18.8 cap respecting maxZoom', () => {
  // Highway turn lookahead (> 80 km/h) starts zooming in within 400 m
  const hwyPlain = HikeMath.calcCarSpeedZoomTarget(105, null, null, '3d');
  const hwy320 = HikeMath.calcCarSpeedZoomTarget(105, 320, 'right', '3d');
  const hwy450 = HikeMath.calcCarSpeedZoomTarget(105, 450, 'right', '3d');
  assert.ok(hwy320 > hwyPlain + 0.25, `Expected highway 320m lookahead (${hwy320}) > plain (${hwyPlain})`);
  assert.equal(hwy450, hwyPlain);

  // Asymmetric speed filter: accel 50->110 zooms out faster (tau=2.0s) than decel 110->50 zooms in (tau=4.5s)
  const t0 = 1_700_200_000_000;
  const accelStart = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, navActive: true, navProfile: 'car', viewMode: '3d',
    speedMps: 50 / 3.6, accuracyM: 8, currentZoom: 18.1, nowMs: t0
  });
  const accelAfter2s = HikeMath.stepCarAutoZoom(accelStart.nextState, {
    enabled: true, locLock: true, navActive: true, navProfile: 'car', viewMode: '3d',
    speedMps: 110 / 3.6, accuracyM: 8, currentZoom: 18.1, nowMs: t0 + 2000
  });
  const decelStart = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, navActive: true, navProfile: 'car', viewMode: '3d',
    speedMps: 110 / 3.6, accuracyM: 8, currentZoom: 16.7, nowMs: t0
  });
  const decelAfter2s = HikeMath.stepCarAutoZoom(decelStart.nextState, {
    enabled: true, locLock: true, navActive: true, navProfile: 'car', viewMode: '3d',
    speedMps: 50 / 3.6, accuracyM: 8, currentZoom: 16.7, nowMs: t0 + 2000
  });
  const accelShift = Math.abs(accelAfter2s.targetZoom - 18.1);
  const decelShift = Math.abs(decelAfter2s.targetZoom - 16.7);
  assert.ok(accelShift > decelShift * 1.4, `Expected faster accel zoom-out shift (${accelShift}) than decel zoom-in (${decelShift})`);

  // Old 17.5 ceiling is lifted up to 18.8 and respects maxZoom
  const urbanStep = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, navActive: true, navProfile: 'car', viewMode: '3d',
    speedMps: 15 / 3.6, accuracyM: 8, currentZoom: 18.0, maxZoom: 19, nowMs: t0
  });
  assert.equal(urbanStep.zoom, 18.6);
  const maxCapped = HikeMath.stepCarAutoZoom(null, {
    enabled: true, locLock: true, navActive: true, navProfile: 'car', viewMode: '3d',
    speedMps: 15 / 3.6, accuracyM: 8, currentZoom: 17.0, maxZoom: 17.8, nowMs: t0
  });
  assert.equal(maxCapped.zoom, 17.8);
});

test('Korak B (hike-v163): snapCarToRoute 2-stage parking map-matching & weak GPS accuracy >150m guard', () => {
  const road = [
    { lat: 43.8500, lng: 18.4000 },
    { lat: 43.8500, lng: 18.4050 }
  ];
  const cumD = [0, 400];

  // Parking 24 m from road -> NEVER snaps, uses real GPS position & real heading
  const park24 = { lat: 43.8500 + 24 / 111320, lng: 18.4020 };
  const sPark = HikeMath.snapCarToRoute({
    pos: park24, routePts: road, cumD, hintIdx: 0, wasSnapped: false,
    headingDeg: 185, speedMps: 2.5, accuracyM: 8, lastLockedBearingDeg: 90
  });
  assert.equal(sPark.snapped, false);
  assert.equal(sPark.displayPos.lat, park24.lat);
  assert.equal(sPark.displayPos.lng, park24.lng);
  assert.equal(sPark.displayBearing, 185);

  // 15 m from road perpendicular (90 deg off road bearing 90 -> heading 0) -> stays free
  const park15 = { lat: 43.8500 + 15 / 111320, lng: 18.4020 };
  const sPerp = HikeMath.snapCarToRoute({
    pos: park15, routePts: road, cumD, hintIdx: 0, wasSnapped: false,
    headingDeg: 0, speedMps: 3, accuracyM: 8, lastLockedBearingDeg: 0
  });
  assert.equal(sPerp.snapped, false);

  // 15 m from road with no heading -> stays free (> 8 m stationary threshold)
  const sNoHdgFar = HikeMath.snapCarToRoute({
    pos: park15, routePts: road, cumD, hintIdx: 0, wasSnapped: false,
    headingDeg: null, speedMps: 0, accuracyM: 8, lastLockedBearingDeg: 180
  });
  assert.equal(sNoHdgFar.snapped, false);

  // 5 m from road with no heading (stationary start on road) -> locks cleanly
  const onRoad5 = { lat: 43.8500 + 5 / 111320, lng: 18.4020 };
  const sOnRoad = HikeMath.snapCarToRoute({
    pos: onRoad5, routePts: road, cumD, hintIdx: 0, wasSnapped: false,
    headingDeg: null, speedMps: 0, accuracyM: 8, lastLockedBearingDeg: 90
  });
  assert.equal(sOnRoad.snapped, true);

  // Exiting road while snapped: angle > 110 deg at 20 m releases to free
  const sTurnOff = HikeMath.snapCarToRoute({
    pos: { lat: 43.8500 + 20 / 111320, lng: 18.4020 }, routePts: road, cumD, hintIdx: 0, wasSnapped: true,
    headingDeg: 260, speedMps: 6, accuracyM: 8, lastLockedBearingDeg: 90
  });
  assert.equal(sTurnOff.snapped, false);

  // Weak GPS (accuracyM: 1500) -> does NOT force snap and does NOT trigger false offRoute within cone
  const sWeak = HikeMath.snapCarToRoute({
    pos: { lat: 43.8500 + 60 / 111320, lng: 18.4020 }, routePts: road, cumD, hintIdx: 0, wasSnapped: true,
    headingDeg: 90, speedMps: 10, accuracyM: 1500, lastLockedBearingDeg: 90
  });
  assert.equal(sWeak.snapped, false);
  assert.equal(sWeak.offRoute, false);
});

test('hike-v165 scoreCarRouteAlt and rankAndDedupeRouteAlts protect main roads against OSRM zig-zag, detours, and unpaved shortcuts', () => {
  const mkPts = (latOff) => [
    { lat: 43.850 + latOff, lng: 18.350 },
    { lat: 43.860 + latOff, lng: 18.390 },
    { lat: 43.870 + latOff, lng: 18.430 }
  ];
  const valhallaMain = {
    pts: mkPts(0), d: 9200, durSec: 615, ms: 615000, prof: 'car', via: 'M-17', hasHighway: true,
    unnamedTurns: 0, unpavedM: 0, unpavedHint: false, engine: 'valhalla',
    turns: [{ type: 'right' }, { type: 'lane-hint' }, { type: 'left' }, { type: 'roundabout' }, { type: 'straight' }]
  };
  const osrmZigZag = {
    pts: mkPts(0.025), d: 8900, durSec: 590, ms: 590000, prof: 'car', via: '', hasHighway: false,
    unnamedTurns: 8, unpavedM: 0, unpavedHint: false, engine: 'osrm',
    turns: Array.from({ length: 14 }, () => ({ type: 'left' }))
  };
  assert.ok(HikeMath.scoreCarRouteAlt(valhallaMain, [valhallaMain, osrmZigZag]) < HikeMath.scoreCarRouteAlt(osrmZigZag, [valhallaMain, osrmZigZag]));
  const ranked1 = HikeMath.rankAndDedupeRouteAlts([osrmZigZag, valhallaMain], 'car');
  assert.equal(ranked1[0].engine, 'valhalla');
  assert.equal(ranked1[1].engine, 'osrm');

  // Anti-detour guard: >=25% longer saving <45s loses to shorter route
  const shortDirect = { pts: mkPts(0), d: 10000, durSec: 600, ms: 600000, prof: 'car', engine: 'valhalla', turns: [] };
  const longDetour = { pts: mkPts(0.04), d: 13200, durSec: 570, ms: 570000, prof: 'car', hasHighway: true, engine: 'valhalla', turns: [] };
  assert.ok(HikeMath.scoreCarRouteAlt(shortDirect, [shortDirect, longDetour]) < HikeMath.scoreCarRouteAlt(longDetour, [shortDirect, longDetour]));
  const longFastDetour = { ...longDetour, durSec: 540, ms: 540000 }; // saves 60s >= 45s -> allowed to win
  assert.ok(HikeMath.scoreCarRouteAlt(longFastDetour, [shortDirect, longFastDetour]) < HikeMath.scoreCarRouteAlt(shortDirect, [shortDirect, longFastDetour]));

  // Unpaved penalty when paved route exists within +5 min (<300s)
  const paved = { pts: mkPts(0), d: 12000, durSec: 720, ms: 720000, prof: 'car', engine: 'valhalla', unpavedM: 0, turns: [] };
  const gravelCut = { pts: mkPts(0.03), d: 10500, durSec: 690, ms: 690000, prof: 'car', engine: 'valhalla', unpavedM: 600, turns: [] };
  const rankedSurface = HikeMath.rankAndDedupeRouteAlts([gravelCut, paved], 'car');
  assert.equal(rankedSurface[0], paved);

  // Extra turns (>2 -> +8s each), U-turn penalty (+45s) and lane-hint exclusion
  const clean4 = { d: 5000, durSec: 300, turns: [{ type: 'left' }, { type: 'right' }, { type: 'left' }, { type: 'right' }, { type: 'lane-hint' }, { type: 'lane-hint' }] };
  const withUturn = { d: 5000, durSec: 300, turns: [{ type: 'left' }, { type: 'uturn' }] };
  assert.equal(HikeMath.scoreCarRouteAlt(clean4, [clean4]), 316);
  assert.equal(HikeMath.scoreCarRouteAlt(withUturn, [withUturn]), 345);

  // Trail profile remains untouched by car scoring
  const trailA = { pts: mkPts(0), d: 4000, durSec: 3600, ms: 3600000, prof: 'trail', engine: 'brouter', turns: Array.from({ length: 20 }, () => ({ type: 'left' })) };
  const trailB = { pts: mkPts(0.02), d: 4000, durSec: 3500, ms: 3500000, prof: 'trail', engine: 'valhalla', turns: [] };
  assert.equal(HikeMath.rankAndDedupeRouteAlts([trailB, trailA], 'trail')[0], trailA);
});

test('hike-v165 selectCarRerouteHeading and pickTrailReturnTarget guard live reroute and pedestrian return', () => {
  assert.equal(HikeMath.selectCarRerouteHeading({ courseDeg: 89.6, courseAgeMs: 400, speedMps: 12, accuracyM: 10 }), 90);
  assert.equal(HikeMath.selectCarRerouteHeading({ courseDeg: -10, courseAgeMs: 1000, speedMps: 5, accuracyM: 25 }), 350);
  assert.equal(HikeMath.selectCarRerouteHeading({ courseDeg: 180, courseAgeMs: 200, speedMps: 0.4, accuracyM: 8 }), null);
  assert.equal(HikeMath.selectCarRerouteHeading({ courseDeg: 180, courseAgeMs: 6500, speedMps: 14, accuracyM: 8 }), null);
  assert.equal(HikeMath.selectCarRerouteHeading({ courseDeg: 180, courseAgeMs: 500, speedMps: 14, accuracyM: 60 }), null);
  assert.equal(HikeMath.selectCarRerouteHeading({ courseDeg: null, courseAgeMs: 200, speedMps: 12, accuracyM: 8 }), null);

  // Forward trail return picks snap.aim (~40m ahead) over perpendicular snap.pt
  const me = { lat: 43.8500, lng: 18.4000 + 60 / (111320 * Math.cos(43.85 * Math.PI / 180)) };
  const snap = {
    d: 60,
    pt: { lat: 43.8500, lng: 18.4000 },
    aim: { lat: 43.8500 + 40 / 111320, lng: 18.4000 }
  };
  const tgt = HikeMath.pickTrailReturnTarget(me, snap);
  assert.ok(Math.abs(tgt.lat - snap.aim.lat) < 1e-7);
  assert.ok(Math.abs(tgt.lng - snap.aim.lng) < 1e-7);

  // Fallback to snap.pt when aim is absent or wildly far
  assert.deepEqual(HikeMath.pickTrailReturnTarget(me, { d: 60, pt: snap.pt }), snap.pt);
  const wildSnap = { d: 60, pt: snap.pt, aim: { lat: 43.855, lng: 18.4000 } };
  assert.deepEqual(HikeMath.pickTrailReturnTarget(me, wildSnap), snap.pt);
  // Array input support
  const arrTgt = HikeMath.pickTrailReturnTarget([me.lat, me.lng], { pt: [snap.pt.lat, snap.pt.lng], aim: [snap.aim.lat, snap.aim.lng] });
  assert.ok(Math.abs(arrTgt.lat - snap.aim.lat) < 1e-7);
});

test('hike-v165 extracts unpaved surface metadata, survives stripped makeSeg via WeakMap, and formats Auto card notice', async () => {
  const [{ parseValhallaResponse, parseOsrmResponse }, { snapshotRouteAlt, getRouteSurfaceMeta, mergeProgressiveRouteAlts }, { formatCarUnpavedNotice }] = await Promise.all([
    import('./js/nav/route-providers.js'),
    import('./js/nav/route-cache.js'),
    import('./js/nav/route-card-format.js')
  ]);

  const osrmRes = parseOsrmResponse({
    code: 'Ok',
    routes: [{
      distance: 9000, duration: 590,
      geometry: { coordinates: [[18.35, 43.85], [18.39, 43.87], [18.43, 43.87]] },
      legs: [{
        steps: [
          { distance: 800, duration: 90, name: '', ref: '', maneuver: { type: 'turn', modifier: 'left', location: [18.36, 43.855] }, intersections: [{ classes: ['unpaved'] }] },
          { distance: 450, duration: 50, name: '', ref: '', maneuver: { type: 'turn', modifier: 'right', location: [18.37, 43.86] }, intersections: [{ classes: ['gravel'] }] }
        ]
      }]
    }]
  }, 'car', true);
  assert.equal(osrmRes[0].unpavedM, 1250);
  assert.equal(osrmRes[0].unnamedTurns, 2);
  assert.equal(osrmRes[0].unpavedHint, false);

  const enc6 = (pts) => {
    let out = '', pLat = 0, pLng = 0;
    const encV = (v) => { let n = v < 0 ? ~(v << 1) : (v << 1); while (n >= 0x20) { out += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; } out += String.fromCharCode(n + 63); };
    for (const p of pts) { const la = Math.round(p.lat * 1e6), ln = Math.round(p.lng * 1e6); encV(la - pLat); encV(ln - pLng); pLat = la; pLng = ln; }
    return out;
  };
  const valNative = parseValhallaResponse({
    trip: {
      summary: { length: 5.2, time: 420, has_highway: false, has_unpaved: true },
      legs: [{
        shape: enc6([{ lat: 43.85, lng: 18.35 }, { lat: 43.86, lng: 18.37 }]),
        maneuvers: [{ type: 10, length: 0.4, rough: true, begin_shape_index: 0, street_names: [] }]
      }]
    }
  }, 'car');
  assert.equal(valNative[0].unpavedM, 400);
  assert.equal(valNative[0].unpavedHint, true);

  // WeakMap preserves engine/hasHighway/unpavedHint across a stripped makeSeg object during progressive merge
  const valPrimary = {
    pts: [{ lat: 43.85, lng: 18.35 }, { lat: 43.85, lng: 18.39 }, { lat: 43.85, lng: 18.43 }],
    d: 9200, durSec: 615, ms: 615000, prof: 'car', via: 'M-17', hasHighway: true, unnamedTurns: 0,
    unpavedM: 0, unpavedHint: true, engine: 'valhalla', turns: [{ type: 'right' }]
  };
  const snap = snapshotRouteAlt(valPrimary);
  const strippedSeg = { pts: snap.pts, d: snap.d, durSec: snap.durSec, ms: snap.ms, prof: 'car', via: snap.via, turns: snap.turns, alts: null, altIdx: 0 };
  assert.deepEqual(getRouteSurfaceMeta(strippedSeg), { unpavedM: 0, unpavedHint: true });

  const osrmShortcut = {
    pts: [{ lat: 43.85, lng: 18.35 }, { lat: 43.875, lng: 18.39 }, { lat: 43.85, lng: 18.43 }],
    d: 8900, durSec: 590, ms: 590000, prof: 'car', via: '', hasHighway: false, unnamedTurns: 8,
    unpavedM: 0, unpavedHint: false, engine: 'osrm', turns: Array.from({ length: 14 }, () => ({ type: 'left' }))
  };
  const merged = mergeProgressiveRouteAlts(strippedSeg, [osrmShortcut], 'car');
  assert.equal(merged.alts.length, 2);
  assert.equal(merged.alts[0].engine, 'valhalla');
  assert.equal(merged.alts[1].engine, 'osrm');

  assert.equal(formatCarUnpavedNotice(1200, false), 'Makadam · 1.2 km');
  assert.equal(formatCarUnpavedNotice(0, true), 'Prilaz može imati makadam');
  assert.equal(formatCarUnpavedNotice(140, false), '');
});

test('hike-v167 entitlements-math: early access, billing gates, free account limits, grace period, malformed expiry guard, and UTF-8 JWT payload decoder', () => {
  const NOW = 1_750_000_000_000;
  const DAY = 86400000;

  // 1) billingEnabled = false (Early Access): every Account & PRO key is allowed with earlyAccess: true
  for (const key of Object.keys(HikeMath.ENTITLEMENT_FEATURES)) {
    const res = HikeMath.evaluateEntitlement(key, null, { billingEnabled: false, nowMs: NOW });
    assert.equal(res.allowed, true, `Early access must unlock ${key}`);
    assert.equal(res.reason, 'early_access');
    assert.equal(res.earlyAccess, true);
    assert.equal(res.requiresAuth, false);
    assert.equal(res.requiresPro, false);
  }

  // 2) billingEnabled = true: Guest (signedIn: false, plan: 'free')
  const guest = { plan: 'free', signedIn: false };
  const gMk = HikeMath.evaluateEntitlement('cloud_sync_markers', guest, { billingEnabled: true, nowMs: NOW });
  assert.equal(gMk.allowed, false);
  assert.equal(gMk.reason, 'auth_required');
  assert.equal(gMk.requiresAuth, true);
  assert.equal(gMk.requiresPro, false);
  assert.equal(gMk.limit, 15);

  const g3d = HikeMath.evaluateEntitlement('terrain_3d', guest, { billingEnabled: true, nowMs: NOW });
  assert.equal(g3d.allowed, false);
  assert.equal(g3d.reason, 'pro_required');
  assert.equal(g3d.requiresPro, true);
  assert.equal(g3d.requiresAuth, true);

  // Unknown/free key and mode: 'read' are ALWAYS allowed
  assert.equal(HikeMath.evaluateEntitlement('basic_map_2d', guest, { billingEnabled: true, nowMs: NOW }).allowed, true);
  const gRead = HikeMath.evaluateEntitlement('cloud_sync_markers', guest, { billingEnabled: true, nowMs: NOW, mode: 'read', currentCount: 99 });
  assert.equal(gRead.allowed, true);
  assert.equal(gRead.reason, 'read_always_free');
  assert.equal(HikeMath.evaluateEntitlement('terrain_3d', guest, { billingEnabled: true, nowMs: NOW, mode: 'read' }).allowed, true);

  // 3) billingEnabled = true: Free signed-in account resource limits
  const freeAcc = { plan: 'free', signedIn: true };
  assert.equal(HikeMath.evaluateEntitlement('cloud_sync_profile', freeAcc, { billingEnabled: true, nowMs: NOW }).allowed, true);

  // Markers limit 15
  assert.equal(HikeMath.evaluateEntitlement('cloud_sync_markers', freeAcc, { billingEnabled: true, nowMs: NOW, mode: 'create', currentCount: 14 }).allowed, true);
  const mkCap = HikeMath.evaluateEntitlement('cloud_sync_markers', freeAcc, { billingEnabled: true, nowMs: NOW, mode: 'create', currentCount: 15 });
  assert.equal(mkCap.allowed, false);
  assert.equal(mkCap.reason, 'limit_reached');
  assert.equal(mkCap.requiresPro, true);
  assert.equal(mkCap.limit, 15);
  assert.equal(HikeMath.evaluateEntitlement('cloud_sync_markers', freeAcc, { billingEnabled: true, nowMs: NOW, mode: 'read', currentCount: 40 }).allowed, true);

  // Tracks limit 3
  assert.equal(HikeMath.evaluateEntitlement('cloud_sync_tracks', freeAcc, { billingEnabled: true, nowMs: NOW, mode: 'create', currentCount: 2 }).allowed, true);
  const trkCap = HikeMath.evaluateEntitlement('cloud_sync_tracks', freeAcc, { billingEnabled: true, nowMs: NOW, mode: 'create', currentCount: 3 });
  assert.equal(trkCap.allowed, false);
  assert.equal(trkCap.reason, 'limit_reached');
  assert.equal(trkCap.requiresPro, true);

  // Offline region limit 1
  assert.equal(HikeMath.evaluateEntitlement('offline_region_1', freeAcc, { billingEnabled: true, nowMs: NOW, mode: 'create', currentCount: 0 }).allowed, true);
  const offCap = HikeMath.evaluateEntitlement('offline_region_1', freeAcc, { billingEnabled: true, nowMs: NOW, mode: 'create', currentCount: 1 });
  assert.equal(offCap.allowed, false);
  assert.equal(offCap.reason, 'limit_reached');
  assert.equal(offCap.requiresPro, true);

  // 4) PRO & Founding: lifetime, 3-day grace, expired, malformed expiresAt, unknown plan
  assert.equal(HikeMath.evaluateEntitlement('terrain_3d', { plan: 'pro', signedIn: true, expiresAt: null }, { billingEnabled: true, nowMs: NOW }).allowed, true);
  assert.equal(HikeMath.evaluateEntitlement('terrain_3d', { plan: 'founding', signedIn: true, expiresAt: null }, { billingEnabled: true, nowMs: NOW }).reason, 'founding');
  assert.equal(HikeMath.evaluateEntitlement('terrain_3d', { plan: 'pro', signedIn: true, expiresAt: NOW - 2 * DAY }, { billingEnabled: true, nowMs: NOW }).allowed, true);
  assert.equal(HikeMath.evaluateEntitlement('terrain_3d', { plan: 'pro', signedIn: true, expiresAt: NOW - 4 * DAY }, { billingEnabled: true, nowMs: NOW }).allowed, false);

  for (const badExp of [NaN, 'bad', 0, -5, Infinity, true, {}]) {
    const norm = HikeMath.normalizeEntitlementState({ plan: 'pro', signedIn: true, expiresAt: badExp }, NOW);
    assert.equal(norm.plan, 'free', `Malformed expiresAt=${String(badExp)} must downgrade to free`);
    assert.equal(norm.tokenValid, false);
    assert.equal(norm.expired, true);
    assert.equal(HikeMath.evaluateEntitlement('terrain_3d', { plan: 'pro', signedIn: true, expiresAt: badExp }, { billingEnabled: true, nowMs: NOW }).allowed, false);
  }
  assert.equal(HikeMath.normalizeEntitlementState({ plan: 'admin', signedIn: true }, NOW).plan, 'free');

  // 5) parseOfflineTokenPayload: pure JS base64url + UTF-8 (čćžšđ) and strict rejection
  const b64u = (str) => Buffer.from(str, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const hdr = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
  const expSec = Math.floor((NOW + DAY) / 1000);
  const iatSec = Math.floor((NOW - DAY) / 1000);
  const pay = b64u(JSON.stringify({ plan: 'founding', sub: 'planinar-čćžšđ-Žepa', exp: expSec, iat: iatSec }));
  const parsed = HikeMath.parseOfflineTokenPayload(`${hdr}.${pay}.sig123`, NOW);
  assert.ok(parsed);
  assert.equal(parsed.plan, 'founding');
  assert.equal(parsed.sub, 'planinar-čćžšđ-Žepa');
  assert.equal(parsed.expMs, expSec * 1000);
  assert.equal(parsed.iatMs, iatSec * 1000);
  assert.equal(parsed.expired, false);
  assert.equal(parsed.withinGrace, true);

  // Malformed / invalid tokens safely return null without throwing
  for (const badTok of [
    null, '', 'abc', 'a.b', 'a.b.c.d', '..c',
    `${hdr}.${b64u('[]')}.sig`,
    `${hdr}.${b64u('"str"')}.sig`,
    `${hdr}.${b64u(JSON.stringify({ plan: 'admin' }))}.sig`,
    `${hdr}.${b64u(JSON.stringify({ plan: 'pro', exp: 'bad' }))}.sig`,
    `${hdr}.${b64u(JSON.stringify({ plan: 'pro', exp: -10 }))}.sig`,
    `${hdr}.!!!invalid!!!.sig`
  ]) {
    assert.equal(HikeMath.parseOfflineTokenPayload(badTok, NOW), null, `Expected null for bad token ${String(badTok)}`);
  }
});

test('hike-v167 runtime entitlements module defaults to BILLING_ENABLED = false and unlocks all features', async () => {
  const ent = await import('./js/core/entitlements.js');
  assert.equal(ent.BILLING_ENABLED, false);
  assert.equal(ent.ENTITLEMENTS_STORAGE_KEY, 'hike_entitlements_v1');
  const snap = ent.getEntitlementSnapshot();
  assert.equal(snap.billingEnabled, false);
  assert.equal(snap.earlyAccess, true);
  assert.equal(ent.canUseFeature('terrain_3d'), true);
  assert.equal(ent.canUseFeature('cloud_sync_markers', { mode: 'create', currentCount: 99 }), true);
  let deniedCalled = false;
  assert.equal(ent.guardFeatureAccess('return_zone', () => { deniedCalled = true; }), true);
  assert.equal(deniedCalled, false);
  const cat = ent.getPlanCatalog();
  assert.ok(cat.freeForever.length >= 5 && cat.freeAccount.length === 3 && cat.proFeatures.length >= 5);
});

test('hike-v168 i18n-math: normalizeLangPref, resolveAppLang (EN default + Auto BS/HR/SR), template interpolation & locale helpers', () => {
  assert.deepEqual([...HikeMath.SUPPORTED_LANGS], ['en', 'bs']);
  assert.deepEqual([...HikeMath.LANG_PREFS], ['auto', 'en', 'bs']);

  assert.equal(HikeMath.normalizeLangPref('en'), 'en');
  assert.equal(HikeMath.normalizeLangPref('BS'), 'bs');
  assert.equal(HikeMath.normalizeLangPref('auto'), 'auto');
  assert.equal(HikeMath.normalizeLangPref('hr'), 'auto');
  assert.equal(HikeMath.normalizeLangPref(null), 'auto');
  assert.equal(HikeMath.normalizeLangPref(undefined), 'auto');

  // All language resolution scenarios (EN default, BS/HR/SR/SH/CNR -> bs)
  assert.equal(HikeMath.resolveAppLang('en', ['bs-BA']), 'en');
  assert.equal(HikeMath.resolveAppLang('bs', ['en-US']), 'bs');
  assert.equal(HikeMath.resolveAppLang('auto', ['bs-BA']), 'bs');
  assert.equal(HikeMath.resolveAppLang('auto', ['hr-HR']), 'bs');
  assert.equal(HikeMath.resolveAppLang('auto', ['sr-Latn-RS']), 'bs');
  assert.equal(HikeMath.resolveAppLang('auto', ['cnr-ME']), 'bs');
  assert.equal(HikeMath.resolveAppLang('auto', ['en-US']), 'en');
  assert.equal(HikeMath.resolveAppLang('auto', ['de-DE', 'bs-BA']), 'bs');
  assert.equal(HikeMath.resolveAppLang('auto', ['de-DE', 'en-GB']), 'en');
  assert.equal(HikeMath.resolveAppLang('auto', ['de-DE', 'fr-FR']), 'en');
  assert.equal(HikeMath.resolveAppLang('auto', []), 'en');
  assert.equal(HikeMath.resolveAppLang('auto', null), 'en');
  assert.equal(HikeMath.resolveAppLang('auto', undefined), 'en');

  // Template formatting & locale headers
  assert.equal(HikeMath.formatI18nTemplate('Hello {name}, {n} pins', { name: 'ViaPeak', n: 15 }), 'Hello ViaPeak, 15 pins');
  assert.equal(HikeMath.formatI18nTemplate('Clean {missing}!', {}), 'Clean !');
  assert.equal(HikeMath.getAcceptLanguageHeader('en'), 'en,en-US;q=0.9');
  assert.equal(HikeMath.getAcceptLanguageHeader('bs'), 'bs,hr,sr-Latn,en;q=0.7');
  assert.equal(HikeMath.getLocaleTag('en'), 'en-US');
  assert.equal(HikeMath.getLocaleTag('bs'), 'bs-BA');
});

test('hike-v168 i18n dictionaries: 100% key symmetry and 0 empty strings across EN/BS shell and account catalogs', async () => {
  const { EN_SHELL } = await import('./js/i18n/en-shell.js');
  const { BS_SHELL } = await import('./js/i18n/bs-shell.js');
  const { EN_ACCOUNT } = await import('./js/i18n/en-account.js');
  const { BS_ACCOUNT } = await import('./js/i18n/bs-account.js');

  for (const [label, a, b] of [['SHELL', EN_SHELL, BS_SHELL], ['ACCOUNT', EN_ACCOUNT, BS_ACCOUNT]]) {
    const keysA = Object.keys(a).sort();
    const keysB = Object.keys(b).sort();
    assert.deepEqual(keysA, keysB, `${label} dictionary keys must match 100% between EN and BS`);
    for (const k of keysA) {
      assert.ok(typeof a[k] === 'string' && a[k].trim().length > 0, `EN_${label}[${k}] must be non-empty`);
      assert.ok(typeof b[k] === 'string' && b[k].trim().length > 0, `BS_${label}[${k}] must be non-empty`);
    }
  }
});

test('hike-v168 entitlements store-channel prep: source/billingChannel whitelists and detectBillingChannel', async () => {
  const NOW = 1_750_000_000_000;
  assert.equal(HikeMath.normalizeEntitlementState({ plan: 'pro', signedIn: true, source: 'google_play', billingChannel: 'play' }, NOW).source, 'google_play');
  assert.equal(HikeMath.normalizeEntitlementState({ plan: 'pro', signedIn: true, source: 'google_play', billingChannel: 'play' }, NOW).billingChannel, 'play');
  assert.equal(HikeMath.normalizeEntitlementState({ plan: 'pro', signedIn: true, source: 'apple', billingChannel: 'appstore' }, NOW).source, 'apple');
  assert.equal(HikeMath.normalizeEntitlementState({ plan: 'pro', signedIn: true, source: 'apple', billingChannel: 'appstore' }, NOW).billingChannel, 'appstore');
  assert.equal(HikeMath.normalizeEntitlementState({ plan: 'pro', signedIn: true, source: 'polar', billingChannel: 'web' }, NOW).source, 'polar');
  assert.equal(HikeMath.normalizeEntitlementState({ plan: 'pro', signedIn: true, source: 'hacked', billingChannel: 'unknown' }, NOW).source, 'none');
  assert.equal(HikeMath.normalizeEntitlementState({ plan: 'pro', signedIn: true, source: 'hacked', billingChannel: 'unknown' }, NOW).billingChannel, 'web');

  assert.equal(HikeMath.detectBillingChannel({ referrer: 'android-app://com.viapeak.app' }), 'play');
  assert.equal(HikeMath.detectBillingChannel({ isAndroidTwa: true }), 'play');
  assert.equal(HikeMath.detectBillingChannel({ isIosNative: true }), 'appstore');
  assert.equal(HikeMath.detectBillingChannel({ isAndroidTwa: false, isIosNative: false, referrer: '' }), 'web');
  assert.equal(HikeMath.detectBillingChannel({}), 'web');

  // Runtime i18n + dynamic localized getPlanCatalog()
  const i18n = await import('./js/core/i18n.js');
  const ent = await import('./js/core/entitlements.js');
  assert.equal(i18n.LANG_STORAGE_KEY, 'hike_lang_v1');
  i18n.setLangPref('en');
  assert.equal(i18n.getLang(), 'en');
  assert.equal(i18n.t('acc.planPillEarly'), 'Early Access · All tools unlocked');
  const enCat = ent.getPlanCatalog();
  assert.ok(enCat.freeForever[0].includes('Alpine Topo'));
  assert.equal(ent.getEntitlementSnapshot().billingChannel, 'web');

  i18n.setLangPref('bs');
  assert.equal(i18n.getLang(), 'bs');
  assert.equal(i18n.t('acc.planPillEarly'), 'Rani pristup · Svi alati otključani');
  const bsCat = ent.getPlanCatalog();
  assert.ok(bsCat.freeForever[0].includes('Alpska Topo'));

  i18n.setLangPref('auto');
});

test('hike-v169 Zone 2 i18n dictionaries: 100% key symmetry and 0 empty strings across EN/BS nav & compass', async () => {
  const { EN_NAV } = await import('./js/i18n/en-nav.js');
  const { BS_NAV } = await import('./js/i18n/bs-nav.js');
  const { EN_COMPASS } = await import('./js/i18n/en-compass.js');
  const { BS_COMPASS } = await import('./js/i18n/bs-compass.js');

  for (const [label, a, b] of [['NAV', EN_NAV, BS_NAV], ['COMPASS', EN_COMPASS, BS_COMPASS]]) {
    const keysA = Object.keys(a).sort();
    const keysB = Object.keys(b).sort();
    assert.deepEqual(keysA, keysB, `${label} dictionary keys must match 100% between EN and BS`);
    for (const k of keysA) {
      assert.ok(typeof a[k] === 'string' && a[k].trim().length > 0, `EN_${label}[${k}] must be non-empty`);
      assert.ok(typeof b[k] === 'string' && b[k].trim().length > 0, `BS_${label}[${k}] must be non-empty`);
    }
  }
});

test('hike-v169 Zone 2 turns & destination texts: en/bs labels, cached turn live re-resolve, fmtTurnDist', () => {
  assert.equal(HikeMath.turnLabelFor('left', 0, 'en'), 'Turn left');
  assert.equal(HikeMath.turnLabelFor('left', 0, 'bs'), 'Skreni lijevo');
  assert.equal(HikeMath.turnLabelFor('roundabout', 2, 'en'), 'Roundabout · Exit 2');
  assert.equal(HikeMath.turnLabelFor('roundabout', 1, 'en'), 'Roundabout · Exit 1');
  assert.equal(HikeMath.turnLabelFor('roundabout', 3, 'en'), 'Roundabout · Exit 3');
  assert.equal(HikeMath.turnLabelFor('roundabout', 4, 'en'), 'Roundabout · Exit 4');
  assert.equal(HikeMath.turnLabelFor('roundabout', 2, 'bs'), 'Kružni tok · 2. izlaz');
  assert.equal(HikeMath.fmtTurnDist(4, 'en'), 'NOW');
  assert.equal(HikeMath.fmtTurnDist(4, 'bs'), 'SAD');
  assert.equal(HikeMath.fmtTurnDist(4), 'SAD');

  // Cached route turn with Bosnian label must live-resolve to English when lang === 'en'
  const cachedTurns = [{ ptIdx: 1, type: 'left', label: 'Skreni lijevo', name: 'Main St', exitNo: 0 }];
  const cumD = [0, 120, 400];
  const ntEn = HikeMath.getNextTurn(cachedTurns, cumD, 20, 400, 'car', 'en');
  assert.equal(ntEn.label, 'Turn left');
  const ntBs = HikeMath.getNextTurn(cachedTurns, cumD, 20, 400, 'car', 'bs');
  assert.equal(ntBs.label, 'Skreni lijevo');
  const finEn = HikeMath.getNextTurn([], cumD, 200, 400, 'trail', 'en');
  assert.equal(finEn.label, 'Destination');

  const dstEn = HikeMath.buildNavDestinationTexts({
    atEnd: true, routeName: 'Destination', lang: 'en'
  });
  assert.equal(dstEn.distMain, 'You arrived!');
  assert.equal(dstEn.footText, 'Route finished');

  const finTxtEn = HikeMath.buildNavDestinationTexts({
    atEnd: false, isFinishTurn: true, hasFix: true, routeName: 'Bjelašnica', remDistText: '300 m', lang: 'en'
  });
  assert.equal(finTxtEn.turnDist, 'GOAL');
  assert.equal(finTxtEn.distLbl, 'REMAINING');
  assert.equal(finTxtEn.footText, 'Follow trail · Bjelašnica');

  const dstBsDefault = HikeMath.buildNavDestinationTexts({ atEnd: true, routeName: 'Cilj' });
  assert.equal(dstBsDefault.distMain, 'Stigao si!');
  assert.equal(dstBsDefault.footText, 'Ruta završena');
});

test('hike-v169 Zone 2 parseTravelPlace: localized kind labels (EN vs BS default) with preserved kindCode', () => {
  const payload = {
    category: 'highway',
    type: 'residential',
    address: {
      suburb: 'Ilidža',
      village: 'Gornja Vogošća',
      city: 'Sarajevo',
      county: 'Kanton Sarajevo',
      country: 'Bosna i Hercegovina'
    }
  };
  const en = HikeMath.parseTravelPlace(payload, { lang: 'en' });
  const bs = HikeMath.parseTravelPlace(payload);
  assert.equal(en.levels[5].kind, 'COUNTRY');
  assert.equal(en.levels[4].kind, 'REGION');
  assert.equal(en.levels[3].kind, 'CITY');
  assert.equal(en.levels[2].kind, 'VILLAGE');
  assert.equal(en.levels[1].kind, 'AREA');
  assert.equal(en.levels[4].kindCode, 'regija');
  assert.equal(bs.levels[5].kind, 'DRŽAVA');
  assert.equal(bs.levels[4].kind, 'REGIJA');
  assert.equal(bs.levels[3].kind, 'GRAD');
  assert.equal(bs.levels[2].kind, 'SELO');
  assert.equal(bs.levels[1].kind, 'NASELJE');
  assert.equal(en.levels[4].key, bs.levels[4].key);
});

test('hike-v169 Zone 2 resolveNavAlertPill: EN and BS priority pill texts', () => {
  const fmt = (ms) => {
    const d = new Date(ms);
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  };
  const baseDay = Date.UTC(2026, 5, 15, 10, 0);
  const dawn = Date.UTC(2026, 5, 15, 4, 30);
  const sunset = Date.UTC(2026, 5, 15, 18, 30);
  const dusk = Date.UTC(2026, 5, 15, 19, 10);
  const nextDawn = Date.UTC(2026, 5, 16, 4, 31);

  assert.equal(HikeMath.resolveNavAlertPill({ stormActive: true, stormMs: baseDay + 3600000, nowMs: baseDay, fmtHm: fmt, lang: 'en' }).text, 'Storm 11:00');
  assert.equal(HikeMath.resolveNavAlertPill({ stormActive: true, nowMs: baseDay, fmtHm: fmt, lang: 'en' }).text, 'Storm');
  assert.equal(HikeMath.resolveNavAlertPill({ stormActive: true, nowMs: baseDay, fmtHm: fmt }).text, 'Oluja');

  assert.equal(HikeMath.resolveNavAlertPill({ nowMs: Date.UTC(2026, 5, 15, 22, 0), todayCivilDawnMs: dawn, todayCivilDuskMs: dusk, tomorrowCivilDawnMs: nextDawn, fmtHm: fmt, lang: 'en' }).text, 'Dawn 04:31');
  assert.equal(HikeMath.resolveNavAlertPill({ nowMs: Date.UTC(2026, 5, 15, 22, 0), todayCivilDawnMs: NaN, todayCivilDuskMs: dusk, tomorrowCivilDawnMs: NaN, fmtHm: fmt, lang: 'en' }).text, 'Night');

  assert.equal(HikeMath.resolveNavAlertPill({ nowMs: baseDay, todayCivilDawnMs: dawn, todayCivilDuskMs: dusk, rzActive: true, rzStatus: 'safe', rzAllSafe: true, lang: 'en' }).text, 'Route safe');
  assert.equal(HikeMath.resolveNavAlertPill({ nowMs: baseDay, todayCivilDawnMs: dawn, todayCivilDuskMs: dusk, rzActive: true, rzStatus: 'risk', rzTurnaroundMs: baseDay, lang: 'en' }).text, 'Turn now');
  assert.equal(HikeMath.resolveNavAlertPill({ nowMs: baseDay, todayCivilDawnMs: dawn, todayCivilDuskMs: dusk, rzActive: true, rzStatus: 'warn', rzTurnaroundMs: Date.UTC(2026, 5, 15, 14, 15), fmtHm: fmt, lang: 'en' }).text, 'Turn 14:15');

  assert.equal(HikeMath.resolveNavAlertPill({ nowMs: baseDay, todayCivilDawnMs: dawn, todayCivilDuskMs: dusk, sunsetMs: sunset, etaMs: dusk + 60000, fmtHm: fmt, lang: 'en' }).text, 'Dark 19:10');
  assert.equal(HikeMath.resolveNavAlertPill({ nowMs: baseDay, todayCivilDawnMs: dawn, todayCivilDuskMs: dusk, sunsetMs: sunset, etaMs: sunset + 60000, fmtHm: fmt, lang: 'en' }).text, 'Sunset 18:30');
});

test('hike-v169 Zone 2 SOS 24h format, sky calibration options, car view config & Node-safe route-card-format', async () => {
  const fix = { lat: 43.8563, lng: 18.4131, acc: 8, alt: 540, t: Date.UTC(2026, 5, 15, 15, 7) };
  const sosEn = HikeMath.formatSosText(fix, () => '34T BP 92145 58210', 'en');
  assert.ok(sosEn.startsWith('EMERGENCY – my location\n'));
  assert.ok(sosEn.includes('\nElevation: 540 m'));
  assert.ok(sosEn.includes('\nTime: '));
  assert.ok(!/\b(?:AM|PM)\b/i.test(sosEn), 'EN SOS timestamp must use 24-hour format without AM/PM');
  assert.match(sosEn, /\nTime: \d{2}:\d{2}$/);

  const sosBs = HikeMath.formatSosText(fix, () => '34T BP 92145 58210');
  assert.ok(sosBs.startsWith('HITNO – moja pozicija\n'));
  assert.ok(sosBs.includes('\nVisina: 540 m'));
  assert.ok(sosBs.includes('\nVrijeme: '));

  const skyDayEn = HikeMath.getSkyCalibrationOptions(43.8563, 18.4131, new Date(Date.UTC(2026, 5, 15, 10, 0)), 'en');
  assert.ok(skyDayEn.opts.some((o) => o.k === 'sun' && o.lbl.startsWith('Sun ')));
  assert.ok(skyDayEn.opts.some((o) => o.k === 'shadow' && o.lbl.startsWith('Shadow ')));
  const skyNightEn = HikeMath.getSkyCalibrationOptions(43.8563, 18.4131, new Date(Date.UTC(2026, 5, 15, 22, 0)), 'en');
  assert.ok(skyNightEn.opts.some((o) => o.k === 'polaris' && o.lbl === 'Polaris 0°'));
  const skyNightBs = HikeMath.getSkyCalibrationOptions(43.8563, 18.4131, new Date(Date.UTC(2026, 5, 15, 22, 0)));
  assert.ok(skyNightBs.opts.some((o) => o.k === 'polaris' && o.lbl === 'Sjevernjača 0°'));

  assert.equal(HikeMath.resolveCarNavViewModeConfig('3d', 'en').title, 'Car navigation view: 3D (tap for 2D)');
  assert.equal(HikeMath.resolveCarNavViewModeConfig('2d', 'en').title, 'Car navigation view: 2D (tap for 3D)');
  assert.equal(HikeMath.resolveCarNavViewModeConfig('3d').title, 'Režim auto navigacije: 3D (dodirni za 2D)');

  // Node-safe route-card-format.js helpers
  const rcf = await import('./js/nav/route-card-format.js');
  assert.equal(rcf.formatCarUnpavedNotice(1200, false, 'en'), 'Unpaved · 1.2 km');
  assert.equal(rcf.formatCarUnpavedNotice(0, true, 'en'), 'Approach may include unpaved road');
  assert.equal(rcf.formatCarUnpavedNotice(0, true), 'Prilaz može imati makadam');
  assert.ok(rcf.buildModeSegmentHtml('car', 'en').includes('>Drive<'));
  assert.ok(rcf.buildModeSegmentHtml('car', 'en').includes('aria-label="Movement mode"'));
  assert.ok(rcf.buildModeSegmentHtml('car').includes('>Auto<'));
  const mEn = rcf.formatRouteMetricsSummary({ distM: 4200, directDistM: 3100, pf: 'car', lang: 'en' });
  assert.ok(mEn.some((it) => it.text === 'Direct 3.1 km'));
  const mBs = rcf.formatRouteMetricsSummary({ distM: 4200, directDistM: 3100, pf: 'car' });
  assert.ok(mBs.some((it) => it.text === 'Zračno 3.1 km'));
});

test('hike-v170 Zone 3a i18n dictionaries: 100% key symmetry and 0 empty strings across math & UI bundles', async () => {
  const { EN_TOOLS } = await import('./js/i18n/en-tools.js');
  const { BS_TOOLS } = await import('./js/i18n/bs-tools.js');
  const { EN_PLAN } = await import('./js/i18n/en-plan.js');
  const { BS_PLAN } = await import('./js/i18n/bs-plan.js');
  const { TOOLS_I18N_EN } = await import('./js/math/tools-i18n-en.js');
  const { TOOLS_I18N_BS } = await import('./js/math/tools-i18n-bs.js');

  for (const [label, a, b] of [
    ['UI_TOOLS', EN_TOOLS, BS_TOOLS],
    ['UI_PLAN', EN_PLAN, BS_PLAN],
    ['MATH_TOOLS', TOOLS_I18N_EN, TOOLS_I18N_BS]
  ]) {
    const keysA = Object.keys(a).sort();
    const keysB = Object.keys(b).sort();
    assert.deepEqual(keysA, keysB, `${label} dictionary keys must match 100% between EN and BS`);
    for (const k of keysA) {
      assert.ok(typeof a[k] === 'string' && a[k].trim().length > 0, `EN_${label}[${k}] must be non-empty`);
      assert.ok(typeof b[k] === 'string' && b[k].trim().length > 0, `BS_${label}[${k}] must be non-empty`);
    }
  }
});

test('hike-v170 Zone 3a pure presenters & EN UI views: Measure, Bearing, Radius, Point Info & Return Zone (EN vs BS default)', async () => {
  // Measure
  const m0En = HikeMath.buildMeasurePresentation({ active: true, points: [] }, 'en');
  assert.equal(m0En.glanceHero, 'Measure');
  assert.equal(m0En.glanceSub, 'Tap map for first point');
  const m0Bs = HikeMath.buildMeasurePresentation({ active: true, points: [] });
  assert.equal(m0Bs.glanceHero, 'Mjerenje');
  assert.equal(m0Bs.glanceSub, 'Dodirni kartu za prvu tačku');
  assert.equal(HikeMath.formatMeasurePointsCount(1, 'en'), '1 point');
  assert.equal(HikeMath.formatMeasurePointsCount(3, 'en'), '3 points');
  assert.equal(HikeMath.formatMeasurePointsCount(3), '3 tačke');

  const mSnap = {
    active: true, areaMode: true,
    points: [{ lat: 44.2, lng: 17.9 }, { lat: 44.21, lng: 17.91 }, { lat: 44.2, lng: 17.92 }],
    polyline: { dist2DM: 3200, count: 3, segments: [1600, 1600] },
    polygon: { areaM2: 142000, areaText: '14.2 ha', perimeterM: 3200, perimeterText: '3.20 km', selfIntersects: false },
    profile: { hasDem: true, validCount: 12, minElevM: 500, maxElevM: 750, gainM: 250, lossM: 120, netElevM: 130, dist3DM: 3320, maxGradePct: 18, avgGradePct: 9 },
    toblerMin: 68, demStatus: 'dem'
  };
  const mEn = HikeMath.buildMeasurePresentation(mSnap, 'en');
  assert.equal(mEn.deepHero, 'Polygon · 14.2 ha');
  assert.equal(mEn.boxes.relief.label, 'RELIEF');
  assert.equal(mEn.boxes.slope.label, 'SLOPE');
  assert.equal(mEn.boxes.time.label, 'TIME');
  assert.ok(HikeMath.formatMeasureSummaryCopyText(mSnap, 'en').includes('Polygon · 14.2 ha'));

  // Bearing + summary copy text
  const ptA = { lat: 44.205, lng: 17.920 };
  const ptB = { lat: 44.2027, lng: 17.9001 };
  const bm = HikeMath.computeBearingMetrics(ptA, ptB, { elevA: 338, elevB: 759, declDeg: 5.2 });
  const bEn = HikeMath.buildBearingPresentation({
    ptA, ptB, metrics: bm, los: { visible: false, obstructionDistM: 321 },
    originMode: 'gps', hasGps: true, hasDem: true, lang: 'en'
  });
  assert.equal(bEn.boxes.trueBox.label, 'True');
  assert.equal(bEn.boxes.magBox.label, 'Magnetic');
  assert.ok(bEn.deepSub.includes('GPS → Point'));
  assert.ok(bEn.strip && bEn.strip.losText.includes('Blocked') && bEn.glanceSub.includes('Blocked 321 m'));
  const bCopyEn = HikeMath.formatBearingSummaryCopyText(bm, ptA, ptB, { visible: false, obstructionDistM: 321 }, 'en');
  assert.ok(bCopyEn.includes('ViaPeak Bearing:') && bCopyEn.includes('Back:') && bCopyEn.includes('Line of sight (LOS): Blocked'));
  const bCopyBs = HikeMath.formatBearingSummaryCopyText(bm, ptA, ptB, { visible: false, obstructionDistM: 321 });
  assert.ok(bCopyBs.includes('ViaPeak Azimut:') && bCopyBs.includes('Povratni:'));

  // Radius
  assert.equal(HikeMath.formatRadiusOriginLabel('gps', 'en'), 'My GPS');
  assert.equal(HikeMath.formatRadiusOriginLabel('manual', 'en'), 'Map point');
  assert.equal(HikeMath.formatRadiusMarkerCount(1, 'en'), '1 marker');
  assert.equal(HikeMath.formatRadiusMarkerCount(2, 'en'), '2 markers');
  assert.equal(HikeMath.formatRadiusMarkerCount(2), '2 markera');
  const rEn = HikeMath.buildRadiusPresentation({
    active: true, center: ptA, originMode: 'gps', radiusM: 1000,
    metrics: HikeMath.computeRadiusMetrics(1000), demStatus: 'nodem', terrain: null,
    markersInfo: { count: 2, nearestDistM: 150, nearestName: 'Spring' }, markersInCount: 2
  }, 'en');
  assert.equal(rEn.deepHero, 'Radius 1.00 km');
  assert.equal(rEn.areaBox.label, 'AREA');
  assert.equal(rEn.reliefBox.sub, 'No DEM');
  assert.equal(rEn.zoneBox.value, '2 markers');
  assert.equal(rEn.peakText, 'Highest point · No DEM');

  // Point Info presenters
  const piHdrEn = HikeMath.buildPointInfoHeader(ptB, 759, null, null, false, 'en');
  assert.equal(piHdrEn.subText, 'Waiting for GPS');
  const piSlopeEn = HikeMath.classifyPointInfoSlope({ slopeDeg: 22, aspectCompass: 'S' }, 'en');
  const piSlopeBs = HikeMath.classifyPointInfoSlope({ slopeDeg: 22, aspectCompass: 'S' });
  assert.equal(piSlopeEn.sub, 'Moderate · S');
  assert.notEqual(piSlopeEn.sub, piSlopeBs.sub);
  assert.equal(HikeMath.classifyPointInfoRelief({ id: 'ridge' }, null, 'en').value, 'Ridge / peak');
  assert.equal(HikeMath.computePointInfoTempDiff(1200, 700, true, 'en').sub, 'vs your elevation');

  // Return Zone (translates canonical default BS base label when lang === 'en')
  const rzSnap = {
    baseName: 'Početak / Auto',
    decision: { status: 'safe', decisionMin: 95, budgetMin: 170, returnMin: 75 },
    pace: { mode: 'std', factor: 1.0, isAuto: false },
    cutoff: { sunsetMs: Date.UTC(2026, 5, 15, 18, 30), marginMin: 30, hasTopo: true, eveningLossMin: 18 },
    pointEval: { returnMin: 75, distToBaseM: 4200, ascentM: 240, descentM: 0, inside: true },
    tzOffsetMin: 120, hasGps: true
  };
  const rzEn = HikeMath.buildReturnZonePresentation(rzSnap, 'en');
  assert.equal(rzEn.statusLabel, 'SAFE');
  assert.ok(rzEn.heroSub.includes('Start / Auto') && rzEn.heroSub.includes('Margin 30 min'));
  assert.equal(rzEn.paceValue, 'Normal');
  const rzBs = HikeMath.buildReturnZonePresentation(rzSnap);
  assert.equal(rzBs.statusLabel, 'SIGURNO');
  assert.ok(rzBs.heroSub.includes('Početak / Auto'));

  // Live EN UI views check (ensures default EN locale renders English HTML across Zone 3a cards)
  const { setLangPref } = await import('./js/core/i18n.js');
  const { buildMeasureCardHtml } = await import('./js/ui/measure-card.js');
  const { buildBearingCardHtml } = await import('./js/ui/bearing-card-view.js');
  const { buildRadiusCardHtml } = await import('./js/ui/radius-card-view.js');
  const { buildPointInfoCardHtml } = await import('./js/ui/point-info-view.js');
  const { buildRoutePlanGlanceHtml } = await import('./js/ui/route-plan-views.js');
  const { buildInspectHtml } = await import('./js/ui/marker-card-views.js');
  setLangPref('en');
  try {
    assert.ok(buildMeasureCardHtml({ active: true, points: [] }, { expanded: false }).includes('Tap map for first point'));
    assert.ok(buildBearingCardHtml({ ptA, ptB, metrics: bm, los: { visible: false, obstructionDistM: 321 }, originMode: 'gps', hasGps: true, hasDem: true, expanded: true, copiedOn: true }).includes('Copied ✓'));
    assert.ok(buildRadiusCardHtml({ active: true, center: ptA, originMode: 'manual', radiusM: 1000, metrics: HikeMath.computeRadiusMetrics(1000), demStatus: 'nodem', terrain: null, markersInfo: { count: 0 }, markersInCount: 0, hasGps: false }, { expanded: true }).includes('AREA'));
    assert.ok(buildPointInfoCardHtml({ pt: ptA, data: { source: 'offline-dem', elevM: 604 }, loading: false, expanded: true, coordFmt: 'dd', userFix: null, locationName: '' }).includes('Map point'));
    assert.ok(buildRoutePlanGlanceHtml({ active: true, mode: 'trail', waypoints: [], segments: [], analysis: null }).includes('Tap map for point A'));
    assert.ok(buildInspectHtml({ active: true, mode: 'inspect', hasGps: true, marker: { id: 'm1', name: 'Spring', cat: 'water', color: 'sky', lat: 44.2, lon: 17.9, tags: ['Pitka'] }, telemetry: { distText: '420 m' } }, { coordFmt: 'dd', expanded: false }).includes('Route to'));
  } finally {
    setLangPref('auto');
  }
});

test('hike-v170 Zone 3a Marker presets immutability, Marker model, UI controls, Route GPX & Weather search', () => {
  // Stored canonical IDs & tags remain strictly unchanged for backward compatibility
  assert.equal(HikeMath.MARKER_CATEGORIES[0].id, 'peak');
  assert.ok(Array.isArray(HikeMath.MARKER_QUICK_TAGS.water) && HikeMath.MARKER_QUICK_TAGS.water.includes('Pitka'));
  assert.equal(HikeMath.getMarkerCategoryLabel('water', 'en'), 'Water');
  assert.equal(HikeMath.getMarkerCategoryLabel('water', 'bs'), 'Izvor');
  assert.equal(HikeMath.getMarkerColorLabel('blue', 'parking', 'en'), 'Blue');
  assert.equal(HikeMath.getMarkerColorLabel('blue', 'parking', 'bs'), 'Plava');
  assert.equal(HikeMath.getMarkerQuickTagLabel('Pitka', 'en'), 'Drinkable');
  assert.equal(HikeMath.getMarkerQuickTagLabel('Pitka', 'bs'), 'Pitka');

  assert.equal(HikeMath.generateMarkerAutoName('water', null, [], null, 'en'), 'Water');
  assert.equal(HikeMath.generateMarkerAutoName('water', null, [{ name: 'Water' }], null, 'en'), 'Water #2');
  assert.equal(HikeMath.generateMarkerAutoName('water', null, [], null, 'bs'), 'Izvor');
  const mkEn = HikeMath.normalizeMarker({ lat: 43.85, lng: 18.41, cat: 'water' }, { lang: 'en' });
  assert.equal(mkEn.name, 'Water');
  const mkBs = HikeMath.normalizeMarker({ lat: 43.85, lng: 18.41, cat: 'water' });
  assert.equal(mkBs.name, 'Izvor');

  // UI controls EN vs BS default
  assert.equal(HikeMath.getTouchOkButtonState({ mode: 'route', lang: 'en' }).label, 'Add route point');
  assert.equal(HikeMath.getTouchOkButtonState({ mode: 'route' }).label, 'Dodaj tačku rute');
  assert.equal(HikeMath.getTouchActionButtonState({ isOffOpen: true, lang: 'en' }).label, 'Close offline maps');
  assert.equal(HikeMath.getTouchToolButtonState({ lang: 'en' }).label, 'Crosshair point tools');
  assert.equal(HikeMath.computeCompassPillState({ mapRot: true, driftDeg: 18, lang: 'en' }).text, 'Align compass · offset +18°');

  // Route Plan GPX localization
  const gpxEn = HikeMath.serializePlannedRouteGpx({
    name: '', pts: [{ lat: 43.85, lng: 18.41 }, { lat: 43.86, lng: 18.42 }],
    waypoints: [{ lat: 43.85, lng: 18.41 }, { lat: 43.86, lng: 18.42 }]
  }, 'en');
  assert.ok(gpxEn.includes('<name>Planned route</name>'));
  assert.ok(gpxEn.includes('<name>Point A</name>'));
  const gpxBs = HikeMath.serializePlannedRouteGpx({
    name: '', pts: [{ lat: 43.85, lng: 18.41 }, { lat: 43.86, lng: 18.42 }],
    waypoints: [{ lat: 43.85, lng: 18.41 }, { lat: 43.86, lng: 18.42 }]
  });
  assert.ok(gpxBs.includes('<name>Planirana ruta</name>'));
  assert.ok(gpxBs.includes('<name>Tačka A</name>'));

  // Weather search country labels in EN vs BS
  const wsRes = HikeMath.formatWeatherSearchResults({
    query: 'Sarajevo',
    openMeteo: [{ name: 'Sarajevo', country_code: 'BA', admin1: 'FBiH', latitude: 43.8563, longitude: 18.4131 }],
    lang: 'en'
  });
  assert.ok(wsRes.length === 1 && wsRes[0].sub.includes('Bosnia and Herzegovina'));
  const wsResBs = HikeMath.formatWeatherSearchResults({
    query: 'Sarajevo',
    openMeteo: [{ name: 'Sarajevo', country_code: 'BA', admin1: 'FBiH', latitude: 43.8563, longitude: 18.4131 }]
  });
  assert.ok(wsResBs.length === 1 && wsResBs[0].sub.includes('Bosna i Hercegovina'));
});

test('hike-v171 Zone 3b dictionaries have 100% EN/BS key symmetry and non-empty values', async () => {
  const { EN_OFFLINE } = await import('./js/i18n/en-offline.js');
  const { BS_OFFLINE } = await import('./js/i18n/bs-offline.js');
  const { EN_SEARCH } = await import('./js/i18n/en-search.js');
  const { BS_SEARCH } = await import('./js/i18n/bs-search.js');
  const { EN_HORIZON } = await import('./js/i18n/en-horizon.js');
  const { BS_HORIZON } = await import('./js/i18n/bs-horizon.js');

  for (const [label, a, b] of [
    ['UI_OFFLINE', EN_OFFLINE, BS_OFFLINE],
    ['UI_SEARCH', EN_SEARCH, BS_SEARCH],
    ['UI_HORIZON', EN_HORIZON, BS_HORIZON]
  ]) {
    const keysA = Object.keys(a).sort();
    const keysB = Object.keys(b).sort();
    assert.deepEqual(keysA, keysB, `${label} dictionary keys must match 100% between EN and BS`);
    for (const k of keysA) {
      assert.ok(typeof a[k] === 'string' && a[k].trim().length > 0, `EN_${label}[${k}] must be non-empty`);
      assert.ok(typeof b[k] === 'string' && b[k].trim().length > 0, `BS_${label}[${k}] must be non-empty`);
    }
  }
});

test('hike-v171 Zone 3b offline-catalog-i18n covers 100% of continents, countries, regions & presets without mutating canonical IDs', () => {
  // 100% coverage of all 6 continents
  assert.equal(HikeMath.WORLD_OFFLINE_CONTINENTS.length, 6);
  for (const c of HikeMath.WORLD_OFFLINE_CONTINENTS) {
    assert.ok(HikeMath.OFFLINE_CONTINENTS_EN[c.id], `Missing EN continent for ${c.id}`);
    assert.equal(HikeMath.localizeOfflineContinent(c, 'en').name, HikeMath.OFFLINE_CONTINENTS_EN[c.id]);
    assert.equal(HikeMath.localizeOfflineContinent(c, 'bs').name, c.name);
  }

  // 100% coverage of all WORLD_OFFLINE_CATALOG countries
  for (const c of HikeMath.WORLD_OFFLINE_CATALOG) {
    assert.ok(HikeMath.OFFLINE_REGIONS_EN[c.id], `Missing EN country name for ${c.id} (${c.name})`);
    const locEn = HikeMath.localizeOfflineRegion(c, 'en');
    assert.equal(locEn.id, c.id);
    assert.equal(locEn.name, HikeMath.OFFLINE_REGIONS_EN[c.id]);
    assert.equal(HikeMath.localizeOfflineRegion(c, 'bs').name, c.name);
  }

  // 100% coverage of all WORLD_COUNTRY_REGIONS sub-regions
  for (const [parentId, regs] of Object.entries(HikeMath.WORLD_COUNTRY_REGIONS)) {
    for (const r of regs) {
      assert.ok(HikeMath.OFFLINE_REGIONS_EN[r.id], `Missing EN sub-region name for ${parentId}/${r.id} (${r.name})`);
      const locEn = HikeMath.localizeOfflineRegion(r, 'en');
      assert.equal(locEn.id, r.id);
      assert.equal(locEn.name, HikeMath.OFFLINE_REGIONS_EN[r.id]);
    }
  }

  // 100% coverage of all ALPTOPO_OFFLINE_PRESETS
  for (const p of HikeMath.ALPTOPO_OFFLINE_PRESETS) {
    assert.ok(HikeMath.OFFLINE_PRESETS_EN[p.id], `Missing EN preset for ${p.id}`);
    const pEn = HikeMath.localizeOfflinePreset(p, 'en');
    assert.equal(pEn.id, p.id);
    assert.equal(pEn.title, HikeMath.OFFLINE_PRESETS_EN[p.id].title);
    assert.equal(pEn.label, HikeMath.OFFLINE_PRESETS_EN[p.id].label);
  }

  // Bilingual catalog search matches EN and BS names identically
  assert.ok(HikeMath.searchAlpTopoCatalog('Germany').some(r => r.id === 'DE'));
  assert.ok(HikeMath.searchAlpTopoCatalog('Njemačka').some(r => r.id === 'DE'));
  assert.ok(HikeMath.searchAlpTopoCatalog('Croatia').some(r => r.id === 'HR'));
  assert.ok(HikeMath.searchAlpTopoCatalog('Central Bosnia').some(r => r.id === 'BA-CEN'));
  assert.ok(HikeMath.searchAlpTopoCatalog('Bosnia and Herzegovina').some(r => r.id === 'BA'));
});

test('hike-v171 Zone 3b pure math i18n: offline-location, SEARCH_QUICK_CATS & formatHorizonTargetDetails (EN vs BS default)', () => {
  // offline-location EN vs BS default
  assert.equal(HikeMath.pickOfflineLocationName([], { lang: 'en' }), 'Map point');
  assert.equal(HikeMath.pickOfflineLocationName([]), 'Tačka na karti');
  assert.equal(HikeMath.extractLocalizedPlaceName({ 'name:bs': 'Beč', 'name:en': 'Vienna', name: 'Wien' }, '', 'en'), 'Vienna');
  assert.equal(HikeMath.extractLocalizedPlaceName({ 'name:bs': 'Beč', 'name:en': 'Vienna', name: 'Wien' }, '', 'bs'), 'Beč');

  // SEARCH_QUICK_CATS canonical BS unchanged + EN labels available
  assert.equal(HikeMath.SEARCH_QUICK_CATS[0].label, 'Vrhovi');
  const qcEn = HikeMath.getSearchQuickCats('en');
  const qcBs = HikeMath.getSearchQuickCats('bs');
  assert.equal(qcEn.length, HikeMath.SEARCH_QUICK_CATS.length);
  assert.equal(qcEn[0].label, 'Peaks');
  assert.equal(qcEn[0].term, HikeMath.SEARCH_QUICK_CATS[0].term);
  assert.equal(qcBs[0].label, 'Vrhovi');

  // Horizon target details EN vs BS default
  const obs = { lat: 43.8563, lng: 18.4131, ele: 550 };
  const peakTgt = { name: 'Trebević', lat: 43.8217, lng: 18.4631, eleM: 1627, distM: 5500, azDeg: 135, elevAngleDeg: 11.0, kind: 'peak', subKind: 'peak', depthBand: 1 };
  const detEn = HikeMath.formatHorizonTargetDetails(peakTgt, obs, 'en');
  assert.equal(detEn.typeLabel, 'Peak');
  assert.equal(detEn.depthLabel, 'Near · 3–8 km');
  assert.ok(detEn.estHikeTxt && detEn.estHikeTxt.includes('h'));
  const detBs = HikeMath.formatHorizonTargetDetails(peakTgt, obs);
  assert.equal(detBs.typeLabel, 'Vrh');
  assert.equal(detBs.depthLabel, 'Blizu · 3–8 km');

  const farMtn = { name: 'Bjelašnica', lat: 43.7042, lng: 18.2569, eleM: 2067, distM: 42000, azDeg: 210, elevAngleDeg: 2.0, kind: 'mountain', subKind: 'mountain', depthBand: 4 };
  const farEn = HikeMath.formatHorizonTargetDetails(farMtn, obs, 'en');
  assert.equal(farEn.typeLabel, 'Mountain');
  assert.equal(farEn.depthLabel, 'Horizon · 30+ km');
  assert.equal(farEn.estHikeMin, null);
  assert.equal(farEn.estHikeTxt, '');
});

test('hike-v172 saved profile priority over < 25 km heuristic without clobbering localStorage', () => {
  const zenica = { lat: 44.2017, lng: 17.9040 };
  const vitez = { lat: 44.1544, lng: 17.7897 }; // ~10.6 km straight line (< 25 km)
  const sarajevo = { lat: 43.8563, lng: 18.4131 }; // ~56 km (> 25 km)

  // Explicit saved profile ALWAYS wins over < 25 km heuristic
  assert.equal(HikeMath.resolveDefaultRouteProfile(zenica, vitez, 25000, 'car'), 'car');
  assert.equal(HikeMath.resolveDefaultRouteProfile(zenica, vitez, 25000, 'foot'), 'foot');
  assert.equal(HikeMath.resolveDefaultRouteProfile(zenica, sarajevo, 25000, 'trail'), 'trail');
  assert.equal(HikeMath.resolveDefaultRouteProfile(zenica, sarajevo, 25000, 'foot'), 'foot');
  // Without saved profile, > 25 km defaults to car and <= 25 km defaults to trail
  assert.equal(HikeMath.resolveDefaultRouteProfile(zenica, vitez, 25000, null), 'trail');
  assert.equal(HikeMath.resolveDefaultRouteProfile(zenica, sarajevo, 25000, ''), 'car');

  // Verify runtime entry points pass saved profile & never persist automatic fallback into localStorage['hike_rtProf']
  const plannerSrc = fs.readFileSync(new URL('./js/nav/route-planner.js', import.meta.url), 'utf8');
  const toolsSrc = fs.readFileSync(new URL('./js/core/tools.js', import.meta.url), 'utf8');
  const routeToPtBody = plannerSrc.slice(plannerSrc.indexOf('export async function routeToPoint'));
  assert.ok(routeToPtBody.includes("localStorage.getItem('hike_rtProf')"), 'routeToPoint reads saved hike_rtProf');
  assert.ok(routeToPtBody.includes('resolveDefaultRouteProfile'), 'routeToPoint delegates to resolveDefaultRouteProfile');
  assert.ok(!routeToPtBody.includes("localStorage.setItem('hike_rtProf'"), 'routeToPoint does not overwrite user hike_rtProf');
  assert.ok(toolsSrc.includes('resolveDefaultRouteProfile'), 'tools.js resolves profile with saved preference');
});

test('hike-v172 4-Continent Simulation — 1) Balkan (Zenica - Tišina - Lašvanska petlja - Vitez)', () => {
  const zenica = { lat: 44.2017, lng: 17.9040 };
  const vitez = { lat: 44.1544, lng: 17.7897 };

  // Anti-alley (Tišina) Valhalla car costing
  const req = HikeMath.buildValhallaRequest(zenica, vitez, 'car', { wantAlts: true });
  const aOpt = req.costing_options.auto;
  assert.equal(aOpt.alley_penalty, 200);
  assert.equal(aOpt.alley_factor, 10.0);
  assert.equal(aOpt.service_penalty, 180);
  assert.equal(aOpt.service_factor, 6.0);
  assert.equal(aOpt.destination_only_penalty, 200);
  assert.equal(aOpt.use_living_streets, 0.01);
  assert.equal(aOpt.maneuver_penalty, 25);

  // Top-3 car ranking: A1/M-5 highway beats Tišina narrow alley shortcut with unnamed turns
  const highwayAlt = {
    engine: 'valhalla',
    ms: 21 * 60 * 1000,
    d: 21200,
    via: 'A1 · M-5',
    hasHighway: true,
    unnamedTurns: 0,
    turns: [{ type: 'keep-right' }, { type: 'roundabout' }]
  };
  const tisinaAlleyAlt = {
    engine: 'osrm',
    ms: 20 * 60 * 1000,
    d: 18500,
    via: 'Tišina',
    hasHighway: false,
    unnamedTurns: 6,
    turns: [{ type: 'right' }, { type: 'left' }, { type: 'right' }, { type: 'left' }, { type: 'sharp-right' }, { type: 'left' }]
  };
  const sHw = HikeMath.scoreCarRouteAlt(highwayAlt, [highwayAlt, tisinaAlleyAlt]);
  const sAlley = HikeMath.scoreCarRouteAlt(tisinaAlleyAlt, [highwayAlt, tisinaAlleyAlt]);
  assert.ok(sHw < sAlley, `Expected A1/M-5 (${sHw}) to beat Tišina alley (${sAlley})`);

  // Lašvanska petlja smooth off-ramp (no left/right modifier, bearing delta ~3°, destinations + lanes) NEVER collapses to GOAL at 15 km
  const pts = [
    { lat: 44.2000, lng: 17.9000 },
    { lat: 44.1600, lng: 17.8500 },
    { lat: 44.1500, lng: 17.8350 }, // 15 km interchange off ramp
    { lat: 44.1544, lng: 17.7897 }
  ];
  const cum = [0, 8000, 15000, 21000];
  const legs = [{
    steps: [
      { maneuver: { type: 'depart', location: [17.9000, 44.2000], bearing_before: 0, bearing_after: 210 }, name: 'M-17', intersections: [] },
      {
        maneuver: { type: 'off ramp', modifier: 'straight', location: [17.8350, 44.1500], bearing_before: 210, bearing_after: 213 },
        name: '',
        destinations: 'Vitez; Travnik',
        ref: 'M-5',
        intersections: [{
          location: [17.8350, 44.1500],
          lanes: [
            { indications: ['straight'], valid: false },
            { indications: ['slight right'], valid: true }
          ]
        }]
      },
      { maneuver: { type: 'arrive', location: [17.7897, 44.1544], bearing_before: 280, bearing_after: 0 }, name: '', intersections: [] }
    ]
  }];
  const parsed = HikeMath.parseOsrmTurns(legs, pts);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].type, 'keep-right');
  assert.equal(parsed[0].name, 'Vitez / Travnik');
  assert.ok(Array.isArray(parsed[0].lanes) && parsed[0].lanes.length === 2);

  const nt = HikeMath.getNextTurn(parsed, cum, 0, 21000, 'car', 'en');
  assert.notEqual(nt.type, 'finish', 'Must NOT collapse to GOAL at 15 km');
  assert.equal(HikeMath.fmtTurnDist(nt.distM, 'en'), '15.0 km');

  // Car profile never glues destination name ("Vujević Company") onto unnamed turns and says "Continue on route" / "Nastavi cestom"
  const unnamedCarEn = HikeMath.buildNavDestinationTexts({
    atEnd: false, isFinishTurn: false, hasFix: true,
    routeName: 'Vujević Company', turnLabel: 'Turn right', turnName: '',
    turnDistText: '400 m', remDistText: '2.1 km', profile: 'car', lang: 'en'
  });
  assert.equal(unnamedCarEn.footText, 'Turn right');
  assert.ok(!unnamedCarEn.footText.includes('Vujević Company'));

  const finCarEn = HikeMath.buildNavDestinationTexts({
    atEnd: false, isFinishTurn: true, hasFix: true,
    routeName: 'Vujević Company', remDistText: '600 m', profile: 'car', lang: 'en'
  });
  assert.equal(finCarEn.footText, 'Continue on route · Vujević Company');
  const finCarBs = HikeMath.buildNavDestinationTexts({
    atEnd: false, isFinishTurn: true, hasFix: true,
    routeName: 'Vujević Company', remDistText: '600 m', profile: 'car', lang: 'bs'
  });
  assert.equal(finCarBs.footText, 'Nastavi cestom · Vujević Company');

  // Arrival fast-pass guard (60 m @ 50 km/h) + permanent arrival lock after 70 m drift
  const fastPass = HikeMath.evaluateNavArrival({
    prof: 'car', wasDone: false, remD: 60, distToRoute: 8, distToDest: 60, distToRouteEnd: 60,
    totalDist: 21000, pct: 99.7, speedMps: 13.9
  });
  assert.equal(fastPass.arrived, false);
  assert.equal(fastPass.reason, 'passing_fast');

  const arrivedDirect = HikeMath.evaluateNavArrival({
    prof: 'car', wasDone: false, remD: 18, distToRoute: 5, distToDest: 20, distToRouteEnd: 20,
    totalDist: 21000, pct: 99.9, speedMps: 2.0
  });
  assert.equal(arrivedDirect.arrived, true);
  assert.equal(arrivedDirect.suppressOffRoute, true);

  const lockedAfterDrift = HikeMath.evaluateNavArrival({
    prof: 'car', wasDone: true, remD: 90, distToRoute: 70, distToDest: 70, distToRouteEnd: 70,
    totalDist: 21000, pct: 99.5, speedMps: 1.0
  });
  assert.equal(lockedAfterDrift.arrived, true);
  assert.equal(lockedAfterDrift.suppressOffRoute, true);
  assert.equal(lockedAfterDrift.reason, 'locked');
});

test('hike-v172 4-Continent Simulation — 2) Alps / DACH (Innsbruck - Brenner A13/B182 overpass, tunnel & wrong-way)', () => {
  assert.ok(HikeMath.MAJOR_ROAD_RE.test('A13 · B182'));
  assert.ok(HikeMath.MAJOR_ROAD_RE.test('S16 Arlberg'));
  assert.ok(HikeMath.MAJOR_ROAD_RE.test('Autobahn 13'));

  // Overpass figure-8 / loop route: upper deck (idx 3->4, heading East ~90°) crosses above lower deck (idx 0->1, heading North ~0°)
  const pts = [
    { lat: 47.2500, lng: 11.4000 }, // 0: 0 m (lower deck heading N)
    { lat: 47.2550, lng: 11.4000 }, // 1: ~556 m (passes crossing lat 47.2525, lng 11.4000 at ~278 m)
    { lat: 47.2550, lng: 11.3960 }, // 2: ~858 m
    { lat: 47.2525, lng: 11.3960 }, // 3: ~1136 m
    { lat: 47.2525, lng: 11.4050 }, // 4: ~1816 m (upper deck crossing lat 47.2525, lng 11.4000 at ~1438 m heading E)
    { lat: 47.2525, lng: 11.4250 }, // 5: ~3328 m (1.5 km tunnel exit)
    { lat: 47.2525, lng: 11.4400 }  // 6: ~4462 m
  ];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + HikeMath.haversineApproxM(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng));
  }

  // Driving eastbound on upper deck near crossing (~1438 m), prevProgM = 1350 m, heading 90°:
  // Must stay on upper deck (~1438 m), NEVER snap backward onto lower deck (~278 m)
  const overpassSnap = HikeMath.snapRouteMonotonic(pts, cum, 47.2525, 11.4000, 1350, 22, 90);
  assert.ok(overpassSnap, 'overpassSnap valid');
  assert.ok(overpassSnap.doneD > 1300 && overpassSnap.doneD < 1600, `Expected upper deck (~1438 m), got ${overpassSnap.doneD}`);
  assert.equal(overpassSnap.monotonic, true);

  // Emerging from 1.8 km tunnel ahead (prevProgM = 1500 m, now at ~3328 m on route heading 90°):
  // Full-route fallback MUST accept legitimate forward tunnel exit (<= 35 m from route)
  const tunnelExitSnap = HikeMath.snapRouteMonotonic(pts, cum, 47.2525, 11.4250, 1500, 25, 90);
  assert.ok(tunnelExitSnap, 'tunnelExitSnap valid');
  assert.ok(tunnelExitSnap.doneD > 3100, `Expected forward tunnel exit (~3328 m), got ${tunnelExitSnap.doneD}`);
  assert.ok(tunnelExitSnap.d <= 35);

  // Wrong-way reroute guard: poor GPS in tunnel (accM = 60) MUST NOT trigger
  const inTunnel = HikeMath.shouldTriggerWrongWayReroute({
    prof: 'car', atEnd: false, accM: 60, speedMps: 18, hdgDelta: 175, distToRoute: 8, wrongWayMs: 5000, sinceLastRerouteMs: 25000
  });
  assert.equal(inTunnel.trigger, false);
  assert.equal(inTunnel.reason, 'poor_gps');

  // Sustained 180° reversal with good GPS (accM = 10, 54 km/h, 4.5 s) MUST trigger
  const wrongWay = HikeMath.shouldTriggerWrongWayReroute({
    prof: 'car', atEnd: false, accM: 10, speedMps: 15, hdgDelta: 178, distToRoute: 6, wrongWayMs: 4500, sinceLastRerouteMs: 25000
  });
  assert.equal(wrongWay.trigger, true);
  assert.equal(wrongWay.reason, 'wrong_way');

  // Non-car profiles never trigger car wrong-way reroute
  const trailReverse = HikeMath.shouldTriggerWrongWayReroute({
    prof: 'trail', atEnd: false, accM: 8, speedMps: 6, hdgDelta: 175, distToRoute: 4, wrongWayMs: 6000, sinceLastRerouteMs: 25000
  });
  assert.equal(trailReverse.trigger, false);
  assert.equal(trailReverse.reason, 'ineligible');
});

test('hike-v172 4-Continent Simulation — 3) North America (Denver I-70 / US-40) & 4) Australia / UK (Sydney M4 / NZ SH1)', () => {
  assert.ok(HikeMath.MAJOR_ROAD_RE.test('I-70 · US-40'));
  assert.ok(HikeMath.MAJOR_ROAD_RE.test('M4 Motorway'));
  assert.ok(HikeMath.MAJOR_ROAD_RE.test('SH1 Auckland'));
  assert.ok(HikeMath.MAJOR_ROAD_RE.test('HWY 101'));

  // Valhalla native maneuvers types 17 (ramp_straight), 22 (stay_straight), 25 (merge) with signs/exits are preserved
  const vPts = [
    { lat: 39.7392, lng: -104.9903 },
    { lat: 39.7500, lng: -105.0500 },
    { lat: 39.7600, lng: -105.1200 },
    { lat: 39.7700, lng: -105.2000 },
    { lat: 39.7800, lng: -105.2800 }
  ];
  const vLegs = [{
    maneuvers: [
      { type: 1, begin_shape_index: 0, street_names: ['I-70'] },
      { type: 17, begin_shape_index: 1, instruction: 'Take the ramp on the right onto US-40', sign: { exit_toward_elements: [{ text: 'US-40 West' }] } },
      { type: 22, begin_shape_index: 2, instruction: 'Stay straight toward Golden', sign: { exit_branch_elements: [{ text: 'Golden' }] } },
      { type: 25, begin_shape_index: 3, instruction: 'Merge left onto I-70', street_names: ['I-70'] },
      { type: 4, begin_shape_index: 4 }
    ]
  }];
  const vTurns = HikeMath.parseValhallaTurns(vLegs, vPts);
  assert.equal(vTurns.length, 3);
  assert.equal(vTurns[0].type, 'keep-right');
  assert.equal(vTurns[0].name, 'US-40 West');
  assert.equal(vTurns[1].type, 'straight');
  assert.equal(vTurns[1].name, 'Golden');
  assert.equal(vTurns[2].type, 'keep-left');
  assert.equal(vTurns[2].name, 'I-70');

  // Left-hand traffic (Sydney M4 / NZ SH1): rotary exit 3 + on-ramp inferred keep-left from lanes
  const auPts = [
    { lat: -33.8688, lng: 151.2093 },
    { lat: -33.8650, lng: 151.1800 },
    { lat: -33.8600, lng: 151.1500 },
    { lat: -33.8550, lng: 151.1200 }
  ];
  const auLegs = [{
    steps: [
      { maneuver: { type: 'depart', location: [151.2093, -33.8688], bearing_before: 0, bearing_after: 280 }, name: 'Parramatta Rd', intersections: [] },
      {
        maneuver: { type: 'rotary', exit: 3, location: [151.1800, -33.8650], bearing_before: 280, bearing_after: 200 },
        name: '',
        intersections: []
      },
      {
        maneuver: { type: 'on ramp', modifier: 'straight', location: [151.1500, -33.8600], bearing_before: 275, bearing_after: 270 },
        name: 'M4 Motorway',
        intersections: [{
          location: [151.1500, -33.8600],
          lanes: [
            { indications: ['slight left'], valid: true },
            { indications: ['straight'], valid: false }
          ]
        }]
      },
      { maneuver: { type: 'arrive', location: [151.1200, -33.8550], bearing_before: 270, bearing_after: 0 }, name: '', intersections: [] }
    ]
  }];
  const auTurns = HikeMath.parseOsrmTurns(auLegs, auPts);
  assert.equal(auTurns.length, 2);
  assert.equal(auTurns[0].type, 'roundabout');
  assert.equal(auTurns[0].exitNo, 3);
  assert.equal(auTurns[1].type, 'keep-left');
  assert.equal(auTurns[1].name, 'M4 Motorway');

  // Verify OSRM bearings + HTTP 400 retry + slower car hedge delay (3800 / 8500 ms) in routing runtime
  const apiSrc = fs.readFileSync(new URL('./js/nav/route-api.js', import.meta.url), 'utf8');
  assert.ok(apiSrc.includes('&bearings='), 'route-api appends bearings when headingDeg present');
  assert.ok(apiSrc.includes('r.status === 400'), 'route-api retries without bearings on HTTP 400');
  assert.ok(apiSrc.includes('3800') && apiSrc.includes('8500'), 'route-api uses 3800/8500ms hedge delay for car');
});

test('hike-v172 HUD cleanup contract: zero #navMuteBtn / OLED code, preserved .pwWarnBox & 100% EN/BS i18n symmetry', async () => {
  const indexHtml = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert.ok(!indexHtml.includes('navMuteBtn'), 'index.html must not contain #navMuteBtn');
  assert.ok(!indexHtml.includes('navOledBtn'), 'index.html must not contain #navOledBtn');
  assert.ok(!indexHtml.includes('id="gOled"'), 'index.html must not contain #gOled');

  const oledCss = fs.readFileSync(new URL('./css/features/02-oled-and-horizon.css', import.meta.url), 'utf8');
  assert.ok(!oledCss.includes('#gOled'), 'OLED rules removed from 02-oled-and-horizon.css');
  assert.ok(oledCss.includes('.pwWarnBox'), '.pwWarnBox preserved in 02-oled-and-horizon.css');

  // 100% EN/BS key symmetry across touched shell/account/search dictionaries
  const [enSh, bsSh, enAc, bsAc, enSe, bsSe] = await Promise.all([
    import('./js/i18n/en-shell.js'),
    import('./js/i18n/bs-shell.js'),
    import('./js/i18n/en-account.js'),
    import('./js/i18n/bs-account.js'),
    import('./js/i18n/en-search.js'),
    import('./js/i18n/bs-search.js')
  ]);
  const checkSym = (a, b, label) => {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    assert.deepEqual(ka, kb, `i18n key mismatch in ${label}`);
  };
  checkSym(enSh.EN_SHELL, bsSh.BS_SHELL, 'shell');
  checkSym(enAc.EN_ACCOUNT, bsAc.BS_ACCOUNT, 'account');
  checkSym(enSe.EN_SEARCH, bsSe.BS_SEARCH, 'search');
  assert.equal('nav.muteTitle' in enSh.EN_SHELL, false);
  assert.equal('acc.autoOled' in enAc.EN_ACCOUNT, false);
  assert.equal('pwr.oledOn' in enSe.EN_SEARCH, false);
});

test('hike-v173 4-Continent Simulation #1 (Balkan M-17/M-5/Vjetrenice -> Čajdraš -> Zenica + Vitez satellite): anti-poison & 1-poll villages', () => {
  // 1) Start silently on M-5 near Vitez (trunk @ 80 km/h stays 'major')
  const startRaw = {
    category: 'highway', type: 'trunk',
    address: { village: 'Krčevine', town: 'Vitez', state_district: 'Srednjobosanski kanton', country: 'Bosna i Hercegovina' }
  };
  const pStart = HikeMath.parseTravelPlace(startRaw, { source: 'nominatim', speedMps: 22.2, lang: 'en' });
  assert.equal(pStart.roadTier, 'major');
  assert.equal(pStart.minAllowedRank, 1);
  assert.equal(pStart.primary, 'Krčevine');
  assert.equal(pStart.levels[3], undefined); // Rule 2: village suppresses city
  let st = HikeMath.evaluateTravelPlaceChange(null, pStart, 10000).state;
  assert.equal(st.initialized, true);
  assert.equal(st.levels[3], undefined);

  // 2) Enter Janjići on M-17 (trunk @ 80 km/h) -> 1st poll fires VILLAGE immediately!
  const pJanjici = HikeMath.parseTravelPlace({
    category: 'highway', type: 'trunk',
    address: { village: 'Janjići', city: 'Zenica', state_district: 'Zeničko-dobojski kanton', country: 'Bosna i Hercegovina' }
  }, { source: 'nominatim', speedMps: 22.2, lang: 'en' });
  const rReg = HikeMath.evaluateTravelPlaceChange(st, pJanjici, 20000, Infinity, { accM: 10, curPos: { lat: 44.14, lng: 17.94 } });
  assert.equal(rReg.show, true);
  assert.equal(rReg.place.rank, 4); // Entered ZDK region first
  st = rReg.state;
  assert.equal(st.levels[3], undefined); // Zenica NOT poisoned!

  // Next village on M-17 (same ZDK region): 1-poll VILLAGE fires immediately
  const pDrivusa = HikeMath.parseTravelPlace({
    category: 'highway', type: 'trunk',
    address: { village: 'Drivuša', city: 'Zenica', state_district: 'Zeničko-dobojski kanton', country: 'Bosna i Hercegovina' }
  }, { source: 'nominatim', speedMps: 22.2, lang: 'en' });
  const rDriv = HikeMath.evaluateTravelPlaceChange(st, pDrivusa, 30000, Infinity, { accM: 10, curPos: { lat: 44.16, lng: 17.93 } });
  assert.equal(rDriv.show, true);
  assert.equal(rDriv.place.rank, 2);
  assert.equal(rDriv.place.kind, 'VILLAGE');
  assert.equal(rDriv.place.primary, 'Drivuša');
  assert.equal(rDriv.place.secondary, 'Zenica · Zeničko-dobojski kanton');
  st = rDriv.state;
  assert.equal(st.levels[3], undefined);

  // 3) Vjetrenice mountain pass (secondary road, Nominatim returns bare city:'Zenica' with no village):
  // Rural context (hasUrbanContext:false, mvtCityDistM:5400, Δh:-320m) -> suppressed WITHOUT poisoning levels[3]!
  const pVjetrenice = HikeMath.parseTravelPlace({
    category: 'highway', type: 'secondary',
    address: { city: 'Zenica', state_district: 'Zeničko-dobojski kanton', country: 'Bosna i Hercegovina' }
  }, { source: 'nominatim', speedMps: 14, lang: 'en' });
  const rPass = HikeMath.evaluateTravelPlaceChange(st, pVjetrenice, 45000, Infinity, {
    accM: 12, hasUrbanContext: false, mvtCityDistM: 5400, mvtCityDeltaHM: -320, curPos: { lat: 44.185, lng: 17.855 }
  });
  assert.equal(rPass.show, false);
  assert.equal(rPass.reason, 'rural-city-suppressed');
  assert.equal(rPass.state.levels[3], undefined); // CRITICAL Rule 4: unpoisoned!
  st = rPass.state;

  // 4) Descending through Čajdraš -> shows VILLAGE: Čajdraš, levels[3] still unpoisoned
  const pCajdras = HikeMath.parseTravelPlace({
    category: 'highway', type: 'secondary',
    address: { village: 'Čajdraš', city: 'Zenica', state_district: 'Zeničko-dobojski kanton', country: 'Bosna i Hercegovina' }
  }, { source: 'nominatim', speedMps: 15, lang: 'en' });
  const rCaj = HikeMath.evaluateTravelPlaceChange(st, pCajdras, 60000, Infinity, { accM: 10, curPos: { lat: 44.192, lng: 17.882 } });
  assert.equal(rCaj.show, true);
  assert.equal(rCaj.place.kind, 'VILLAGE');
  assert.equal(rCaj.place.primary, 'Čajdraš');
  assert.equal(rCaj.state.levels[3], undefined);
  st = rCaj.state;

  // 5) Entering urban Zenica (suburb: 'Blatuša', city: 'Zenica') -> fires CITY: Zenica immediately!
  const pZenica = HikeMath.parseTravelPlace({
    category: 'highway', type: 'primary',
    address: { suburb: 'Blatuša', city: 'Zenica', state_district: 'Zeničko-dobojski kanton', country: 'Bosna i Hercegovina' }
  }, { source: 'nominatim', speedMps: 12, lang: 'en' });
  const rZen = HikeMath.evaluateTravelPlaceChange(st, pZenica, 75000, Infinity, { accM: 10, hasUrbanContext: true, mvtCityDistM: 900, curPos: { lat: 44.203, lng: 17.908 } });
  assert.equal(rZen.show, true);
  assert.equal(rZen.place.rank, 3);
  assert.equal(rZen.place.kind, 'CITY');
  assert.equal(rZen.place.primary, 'Zenica');

  // 6) Small town Vitez on satellite/unloaded map (hasUrbanContext:null, mvtCityDistM:null) -> NEVER falsely blocked!
  const pVitez = HikeMath.parseTravelPlace({
    category: 'highway', type: 'trunk',
    address: { town: 'Vitez', state_district: 'Srednjobosanski kanton', country: 'Bosna i Hercegovina' }
  }, { source: 'nominatim', speedMps: 16, lang: 'en' });
  const rVit = HikeMath.evaluateTravelPlaceChange(
    { initialized: true, levels: { 4: pStart.levels[4], 5: pStart.levels[5] }, pendingKey: '', recent: [], lastSuburbMs: 0 },
    pVitez, 90000, Infinity, { accM: 12, hasUrbanContext: null, mvtCityDistM: null }
  );
  assert.equal(rVit.show, true);
  assert.equal(rVit.place.rank, 3);
  assert.equal(rVit.place.primary, 'Vitez');

  // 7) 1500m movement override clears 120s cooldown early
  const rSameNear = HikeMath.evaluateTravelPlaceChange(rCaj.state, pDrivusa, 80000, Infinity, { accM: 10, curPos: { lat: 44.162, lng: 17.931 } });
  assert.equal(rSameNear.show, false);
  assert.equal(rSameNear.reason, 'cooldown');
  const rSameFar = HikeMath.evaluateTravelPlaceChange(rCaj.state, pDrivusa, 80000, Infinity, { accM: 10, curPos: { lat: 44.180, lng: 17.931 } });
  assert.equal(rSameFar.show, true);
});

test('hike-v173 4-Continent Simulation #2 (Alps/DACH), #3 (North America) & #4 (Australia/UK)', () => {
  // Alps/DACH: A13 motorway blocks villages & distant city > 6500m (Rule 5), allows Innsbruck <= 6500m; B182 suppresses Gemeinde prefix
  const a13 = HikeMath.parseTravelPlace({
    category: 'highway', type: 'motorway',
    address: { village: 'Matrei am Brenner', city: 'Innsbruck', state: 'Tirol', country: 'Österreich' }
  }, { source: 'nominatim', speedMps: 33.3, lang: 'en' });
  assert.equal(a13.roadTier, 'highway');
  assert.equal(a13.minAllowedRank, 3);
  assert.equal(a13.levels[2], undefined);
  const initAt = { initialized: true, levels: { 4: a13.levels[4], 5: a13.levels[5] }, pendingKey: '', recent: [], lastSuburbMs: 0 };
  const rFarIbk = HikeMath.evaluateTravelPlaceChange(initAt, a13, 20000, Infinity, { mvtCityDistM: 7800 });
  assert.equal(rFarIbk.show, false);
  assert.equal(rFarIbk.reason, 'rural-city-suppressed');
  const rNearIbk = HikeMath.evaluateTravelPlaceChange(rFarIbk.state, a13, 35000, Infinity, { mvtCityDistM: 4200 });
  assert.equal(rNearIbk.show, true);
  assert.equal(rNearIbk.place.primary, 'Innsbruck');

  const b182 = HikeMath.parseTravelPlace({
    category: 'highway', type: 'primary',
    address: { village: 'Pfons', town: 'Gemeinde Matrei am Brenner', state: 'Tirol', country: 'Österreich' }
  }, { source: 'nominatim', speedMps: 19, lang: 'en' });
  assert.equal(b182.levels[3], undefined);
  assert.equal(b182.primary, 'Pfons');
  assert.equal(b182.kind, 'VILLAGE');

  // North America: US-40 trunk @ 95 km/h stays 'major', Clear Creek County never promoted to REGION, Idaho Springs works on satellite
  const us40 = HikeMath.parseTravelPlace({
    category: 'highway', type: 'trunk',
    address: { town: 'Idaho Springs', county: 'Clear Creek County', state: 'Colorado', country: 'United States' }
  }, { source: 'nominatim', speedMps: 26.4, lang: 'en' });
  assert.equal(us40.roadTier, 'major');
  assert.equal(us40.levels[4].primary, 'Colorado');
  assert.equal(us40.levels[3].primary, 'Idaho Springs');
  assert.equal(us40.isTown, true);
  const initUs = { initialized: true, levels: { 4: us40.levels[4], 5: us40.levels[5] }, pendingKey: '', recent: [], lastSuburbMs: 0 };
  const rPassUs = HikeMath.evaluateTravelPlaceChange(initUs, us40, 20000, Infinity, { hasUrbanContext: false, mvtCityDistM: 3100, mvtCityDeltaHM: -410 });
  assert.equal(rPassUs.show, false); // town > 2200m & Δh > 200m suppressed
  assert.equal(rPassUs.state.levels[3], undefined);
  const rTownSat = HikeMath.evaluateTravelPlaceChange(rPassUs.state, us40, 35000, Infinity, { hasUrbanContext: null, mvtCityDistM: null });
  assert.equal(rTownSat.show, true);
  assert.equal(rTownSat.place.primary, 'Idaho Springs');

  // Australia/UK: Great Western Hwy trunk -> suburb Katoomba / locality Blackheath, City of Blue Mountains never bare CITY
  const auSub = HikeMath.parseTravelPlace({
    category: 'highway', type: 'trunk',
    address: { suburb: 'Katoomba', city: 'City of Blue Mountains', state: 'New South Wales', country: 'Australia' }
  }, { source: 'nominatim', speedMps: 23.6, lang: 'en' });
  assert.equal(auSub.roadTier, 'major');
  assert.equal(auSub.primary, 'Katoomba');
  assert.equal(auSub.kind, 'AREA');

  const auLoc = HikeMath.parseTravelPlace({
    category: 'highway', type: 'trunk',
    address: { locality: 'Blackheath', city: 'City of Blue Mountains', state: 'New South Wales', country: 'Australia' }
  }, { source: 'nominatim', speedMps: 22, lang: 'en' });
  assert.equal(auLoc.levels[3], undefined);
  assert.equal(auLoc.primary, 'Blackheath');
  assert.equal(auLoc.kind, 'VILLAGE');
  assert.equal(auLoc.secondary, 'City of Blue Mountains · New South Wales');
});

test('hike-v173 runtime contract: 3D-resilient MVT helper, Photon lang & CSS top cleanup (0 blur)', async () => {
  const mvt = await import('./js/core/travel-place-mvt.js');
  // 1) Satellite / missing openmaptiles -> detectLocalUrbanContext returns null (safe fallback)
  assert.equal(mvt.detectLocalUrbanContext({ getSource: () => null, querySourceFeatures: () => [] }, 44.15, 17.79), null);
  // 2) Loaded openmaptiles at rural pass (roads loaded, 0 buildings/landuse nearby) -> false
  const ruralMl = {
    getSource: (id) => (id === 'openmaptiles' ? { type: 'vector' } : null),
    getLayer: () => ({ id: 'at-buildings' }),
    getLayoutProperty: () => 'visible',
    queryRenderedFeatures: () => [],
    querySourceFeatures: (_s, opts) => {
      if (opts.sourceLayer === 'place') {
        return [{ geometry: { type: 'Point', coordinates: [17.908, 44.203] }, properties: { name: 'Zenica', class: 'city' } }];
      }
      if (opts.sourceLayer === 'transportation') return [{ geometry: { type: 'LineString', coordinates: [] } }];
      return [];
    }
  };
  assert.equal(mvt.detectLocalUrbanContext(ruralMl, 44.185, 17.855), false);
  // 3D pitch fallback finds Zenica via querySourceFeatures even when queryRenderedFeatures returns []
  const cityPt = mvt.findMvtPlaceCoords(ruralMl, 'Zenica', 3, 44.185, 17.855);
  assert.ok(cityPt && Math.abs(cityPt.lat - 44.203) < 1e-4 && Math.abs(cityPt.lng - 17.908) < 1e-4);

  // 3) Urban building within 350m -> true
  const urbanMl = {
    ...ruralMl,
    querySourceFeatures: (_s, opts) => {
      if (opts.sourceLayer === 'building') {
        return [{ geometry: { type: 'Polygon', coordinates: [[[17.907, 44.202], [17.909, 44.202], [17.909, 44.204], [17.907, 44.204]]] } }];
      }
      return [];
    }
  };
  assert.equal(mvt.detectLocalUrbanContext(urbanMl, 44.203, 17.908), true);

  // 4) Runtime source checks: Photon uses lang=en|default (never lang=bs), CSS has no conflicting static top or blur
  const tpSrc = fs.readFileSync(new URL('./js/core/travel-place.js', import.meta.url), 'utf8');
  assert.ok(tpSrc.includes("curLang === 'en' ? 'en' : 'default'"), 'Photon uses lang=en for EN and lang=default for BS');
  assert.ok(!tpSrc.includes('lang=bs'), 'Photon must never send lang=bs');

  const cssSign = fs.readFileSync(new URL('./css/views/02-car-nav-and-placesign.css', import.meta.url), 'utf8');
  const cssVis = fs.readFileSync(new URL('./css/views/04-visibility-and-night-views.css', import.meta.url), 'utf8');
  assert.ok(!cssSign.includes('top: 224px') && !cssSign.includes('top: 280px'), 'Static top rules removed from 02-car-nav-and-placesign.css');
  assert.ok(!cssVis.includes('top: calc(204px') && !cssVis.includes('top: calc(260px'), 'Static top rules removed from 04-visibility-and-night-views.css');
  assert.ok(!cssSign.includes('backdrop-filter'), '0 backdrop-filter blur in 02-car-nav-and-placesign.css');
});




