(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.HikeMath = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ROUTE_PROFILES = [
    { id: 'trail', label: 'Planinarska staza', short: 'Staza', icon: '🥾' },
    { id: 'foot', label: 'Pješke (putevi)', short: 'Pješke', icon: '🚶' },
    { id: 'car', label: 'Auto (ceste)', short: 'Auto', icon: '🚗' }
  ];

  function getRouteProfile(id) {
    return ROUTE_PROFILES.find(p => p.id === id) || ROUTE_PROFILES[0];
  }

  /**
   * Computes realistic travel duration in ms based on routing profile.
   * - car: uses router duration (seconds) if provided, otherwise 55 km/h fallback.
   * - foot: 4.8 km/h + Naismith climb (600 m/h).
   * - trail: 5.0 km/h + Naismith climb (600 m/h).
   */
  function calcRouteEtaMs(opts) {
    const distanceM = Math.max(0, Number(opts && opts.distanceM) || 0);
    const ascentM = Math.max(0, Number(opts && opts.ascentM) || 0);
    const profile = (opts && opts.profile) || 'trail';
    const routerDurationSec = opts && opts.routerDurationSec != null ? Number(opts.routerDurationSec) : null;

    if (profile === 'car') {
      if (routerDurationSec != null && isFinite(routerDurationSec) && routerDurationSec > 0) {
        return Math.round(routerDurationSec * 1000);
      }
      // Realistic mountain/regional road speed ~55 km/h
      return Math.round((distanceM / 55000) * 3600000);
    }
    if (profile === 'foot') {
      return Math.round((distanceM / 4800 + ascentM / 600) * 3600000);
    }
    // Hiking trail (Naismith)
    return Math.round((distanceM / 5000 + ascentM / 600) * 3600000);
  }

  function fmtDurationShort(ms) {
    const mins = Math.max(1, Math.round(Math.max(0, Number(ms) || 0) / 60000));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return m + ' min';
    if (m === 0) return h + ' h';
    return h + ' h ' + String(m).padStart(2, '0') + ' min';
  }

  /**
   * Returns active recording elapsed time in ms, excluding paused periods.
   */
  function calcRecElapsedMs(rec, nowMs) {
    if (!rec || !rec.t0) return 0;
    const now = nowMs != null ? nowMs : Date.now();
    const pausedMs = Number(rec.pausedMs) || 0;
    const end = rec.paused && rec.pauseAt ? rec.pauseAt : now;
    return Math.max(0, end - rec.t0 - pausedMs);
  }

  /**
   * Computes a rounded metric scale bar (label, pixel width, and 1:N ratio).
   */
  function calcScaleBar(latDeg, zoom, maxPx) {
    const limitPx = maxPx || 88;
    const mpp = (156543.03392 * Math.cos((latDeg * Math.PI) / 180)) / Math.pow(2, zoom);
    const maxMeters = mpp * limitPx;
    if (!isFinite(maxMeters) || maxMeters <= 0) {
      return { meters: 100, widthPx: 50, label: '100 m', ratio: 25000 };
    }
    const pow10 = Math.pow(10, Math.floor(Math.log10(maxMeters)));
    const d = maxMeters / pow10;
    const mult = d >= 5 ? 5 : d >= 2 ? 2 : 1;
    const meters = pow10 * mult;
    const widthPx = Math.max(24, Math.round(meters / mpp));
    const label = meters >= 1000 ? (meters / 1000) + ' km' : meters + ' m';
    const rawRatio = mpp / (0.0254 / 96);
    const rp = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(10, rawRatio))) - 1));
    const ratio = Math.round(rawRatio / rp) * rp;
    return { meters, widthPx, label, ratio };
  }

  /**
   * Safely formats an SOS text payload; returns null if fix is missing/invalid.
   */
  function formatSosText(fix, utmFn) {
    if (!fix || typeof fix.lat !== 'number' || typeof fix.lng !== 'number' || isNaN(fix.lat) || isNaN(fix.lng)) {
      return null;
    }
    const utmStr = typeof utmFn === 'function' ? utmFn(fix.lat, fix.lng) : '';
    const tStr = fix.t ? new Date(fix.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    return (
      'HITNO – moja pozicija\n' +
      fix.lat.toFixed(5) + ', ' + fix.lng.toFixed(5) +
      (fix.acc ? ' (±' + Math.round(fix.acc) + ' m)' : '') +
      (utmStr ? '\nUTM ' + utmStr : '') +
      (fix.alt != null ? '\nVisina: ' + Math.round(fix.alt) + ' m' : '') +
      '\nhttps://maps.google.com/?q=' + fix.lat.toFixed(5) + ',' + fix.lng.toFixed(5) +
      (tStr ? '\nVrijeme: ' + tStr : '')
    );
  }

  /**
   * Estimates Web Mercator tile count for a geographic bounding box.
   */
  function estimateTileCount(bounds, z0, z1, layerMaxList) {
    const rad = d => (d * Math.PI) / 180;
    const t2x = (lng, z) => Math.floor(((lng + 180) / 360) * Math.pow(2, z));
    const t2y = (lat, z) => {
      const r = rad(Math.max(-85, Math.min(85, lat)));
      return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * Math.pow(2, z));
    };
    let count = 0;
    for (const maxZ of layerMaxList) {
      const hi = Math.min(z1, maxZ);
      for (let z = z0; z <= hi; z++) {
        const x0 = t2x(bounds.west, z), x1 = t2x(bounds.east, z);
        const y0 = t2y(bounds.north, z), y1 = t2y(bounds.south, z);
        if (x1 >= x0 && y1 >= y0) count += (x1 - x0 + 1) * (y1 - y0 + 1);
      }
    }
    return count;
  }

  /**
   * Returns a human-readable Bosnian label for the currently active map tool,
   * or null when no tool / pick mode / calibration is active.
   */
  function getActiveToolLabel(state) {
    if (!state) return null;
    if (state.objPick || state.calOn) return 'Kalibracija';
    if (state.markMode) return 'Dodaj marker';
    if (state.pickCb) return 'Odabir tačke';
    const map = {
      bearing: 'Azimut',
      measure: 'Mjerenje',
      elev: 'Visina',
      radius: 'Radius',
      route: 'Planiraj rutu'
    };
    return (state.mode && map[state.mode]) || null;
  }

  /**
   * Resolves what pressing MENU should do given current menu visibility and submenu depth.
   * When on a submenu (e.g. OK quick menu), MENU returns to the Main Menu instead of closing.
   */
  function resolveMenuButtonAction(isMenuOpen, stackDepth) {
    if (!isMenuOpen) return 'open_main';
    if (Number(stackDepth) > 0) return 'return_main';
    return 'close';
  }

  /**
   * Resolves what pressing BACK should do inside an open menu.
   * From the OK quick menu (top-level 'cross' stack), BACK closes the menu directly
   * back to the map instead of falling into the Main Menu.
   */
  function resolveMenuBackAction(stack) {
    if (!Array.isArray(stack) || stack.length === 0) return 'close';
    if (stack.length === 1 && stack[0] && stack[0].id === 'cross') return 'close';
    return 'pop';
  }

  /**
   * Resolves pointer/touch release on the one-handed slide menu.
   */
  function resolveMenuSlideRelease(opts) {
    const dx = Number(opts && opts.dx) || 0;
    const dy = Number(opts && opts.dy) || 0;
    const hoveredIdx = opts && typeof opts.hoveredIdx === 'number' ? opts.hoveredIdx : -1;
    const scrollable = Boolean(opts && opts.scrollable);
    const moved = Boolean(opts && opts.moved);

    if (dx > 64 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      return { action: 'close' };
    }
    if (hoveredIdx >= 0 && (!scrollable || !moved)) {
      return { action: 'select', idx: hoveredIdx };
    }
    return { action: 'none' };
  }

  /**
   * Builds a direct straight-line offline fallback segment between two coordinates
   * with accurate Haversine distance and profile-appropriate ETA.
   */
  function buildDirectSegment(a, b, profile) {
    const rad = d => (d * Math.PI) / 180;
    const R = 6371000;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const s1 = Math.sin(dLat / 2);
    const s2 = Math.sin(dLng / 2);
    const h = s1 * s1 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * s2 * s2;
    const d = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
    const pf = profile || 'trail';
    const ms = calcRouteEtaMs({ distanceM: d, ascentM: 0, profile: pf });
    return {
      pts: [
        { lat: a.lat, lng: a.lng, alt: a.alt != null ? a.alt : null },
        { lat: b.lat, lng: b.lng, alt: b.alt != null ? b.alt : null }
      ],
      d,
      up: 0,
      dn: 0,
      durSec: pf === 'car' ? Math.round(ms / 1000) : null,
      ms,
      prof: pf,
      direct: true
    };
  }

  /**
   * Determines whether the app should keep Screen Wake Lock active.
   * Always holds Wake Lock while visible if keepAwake is enabled, OR whenever
   * recording, live navigation, or A->B route tracking is active.
   */
  function shouldHoldWakeLock(state) {
    if (!state || !state.isVisible) return false;
    return Boolean(state.keepAwake || state.isRecording || state.isNavigating || state.isRouting);
  }

  /**
   * Sanitizes elevation samples and computes Y-axis scaling and normalized plot points
   * so elevation charts are never squashed by null/NaN values or cramped heights.
   */
  function computeElevationProfile(rawElev, opts) {
    if (!Array.isArray(rawElev)) return null;
    const values = [];
    for (let i = 0; i < rawElev.length; i++) {
      const v = rawElev[i];
      if (v === null || v === undefined || v === '') continue;
      const n = Number(v);
      if (Number.isFinite(n)) values.push(n);
    }
    if (values.length < 2) return null;

    let min = Infinity;
    let max = -Infinity;
    let maxIdx = 0;
    for (let i = 0; i < values.length; i++) {
      if (values[i] < min) min = values[i];
      if (values[i] > max) {
        max = values[i];
        maxIdx = i;
      }
    }
    const rawSpan = max - min;
    const minSpan = (opts && Number(opts.minSpan)) || 20;
    let yMin;
    let yMax;
    if (rawSpan < minSpan) {
      const mid = (min + max) / 2;
      yMin = Math.floor(mid - minSpan / 2);
      yMax = Math.ceil(mid + minSpan / 2);
    } else {
      const pad = Math.max(4, rawSpan * 0.08);
      yMin = Math.floor(min - pad);
      yMax = Math.ceil(max + pad);
    }
    const ySpan = Math.max(1, yMax - yMin);
    const yMid = Math.round((yMin + yMax) / 2);
    const points = values.map((v, i) => ({
      xNorm: i / (values.length - 1),
      yNorm: (v - yMin) / ySpan,
      elev: v
    }));
    return { values, min, max, maxIdx, yMin, yMid, yMax, ySpan, points };
  }

  /**
   * Pure 3-zone D-pad navigation state machine for Glove Mode search:
   * vertical order = 'kbd' (typing place, top priority) -> 'cats' (quick categories below) -> 'sr' (results list).
   */
  function stepGloveSearchNav(state, key, opts) {
    const catCount = Math.max(1, Number(opts && opts.catCount) || 6);
    const catCols = Math.max(1, Number(opts && opts.catCols) || 3);
    const kbdRows = Math.max(1, Number(opts && opts.kbdRows) || 6);
    const kbdCols = Math.max(1, Number(opts && opts.kbdCols) || 8);
    const srCount = Math.max(0, Number(opts && opts.srCount) || 0);

    let zone = (state && state.zone) || 'kbd';
    let prevZone = (state && state.prevZone) === 'cats' ? 'cats' : 'kbd';
    let catIdx = Math.max(0, Math.min(catCount - 1, Number(state && state.catIdx) || 0));
    let kr = Math.max(0, Math.min(kbdRows - 1, Number(state && state.kr) || 0));
    let kc = Math.max(0, Math.min(kbdCols - 1, Number(state && state.kc) || 0));
    let srIdx = srCount > 0 ? Math.max(0, Math.min(srCount - 1, Number(state && state.srIdx) || 0)) : 0;

    if (key === 'back') {
      if (zone === 'sr') {
        return { action: 'move', zone: prevZone, prevZone, catIdx, kr, kc, srIdx: 0 };
      }
      return { action: 'close', zone, prevZone, catIdx, kr, kc, srIdx };
    }

    if (zone === 'kbd') {
      if (key === 'left') {
        kc = (kc + kbdCols - 1) % kbdCols;
      } else if (key === 'right') {
        kc = (kc + 1) % kbdCols;
      } else if (key === 'down') {
        if (kr < kbdRows - 1) {
          kr += 1;
        } else {
          zone = 'cats';
          catIdx = Math.min(catCount - 1, Math.floor((kc * catCols) / kbdCols));
        }
      } else if (key === 'up') {
        if (kr > 0) {
          kr -= 1;
        } else if (srCount > 0) {
          prevZone = 'kbd';
          zone = 'sr';
          srIdx = 0;
        } else {
          const lastRowStart = Math.floor((catCount - 1) / catCols) * catCols;
          const col = Math.min(catCols - 1, Math.floor((kc * catCols) / kbdCols));
          zone = 'cats';
          catIdx = Math.min(catCount - 1, lastRowStart + col);
        }
      }
      return { action: 'move', zone, prevZone, catIdx, kr, kc, srIdx };
    }

    if (zone === 'cats') {
      if (key === 'left') {
        catIdx = (catIdx - 1 + catCount) % catCount;
      } else if (key === 'right') {
        catIdx = (catIdx + 1) % catCount;
      } else if (key === 'up') {
        if (catIdx - catCols >= 0) {
          catIdx -= catCols;
        } else {
          zone = 'kbd';
          kr = kbdRows - 1;
          kc = Math.min(kbdCols - 1, Math.floor(((catIdx % catCols) * kbdCols) / catCols));
        }
      } else if (key === 'down') {
        if (catIdx + catCols < catCount) {
          catIdx += catCols;
        } else if (srCount > 0) {
          prevZone = 'cats';
          zone = 'sr';
          srIdx = 0;
        } else {
          zone = 'kbd';
          kr = 0;
          kc = Math.min(kbdCols - 1, Math.floor(((catIdx % catCols) * kbdCols) / catCols));
        }
      }
      return { action: 'move', zone, prevZone, catIdx, kr, kc, srIdx };
    }

    // zone === 'sr'
    if (srCount === 0) {
      return { action: 'move', zone: prevZone, prevZone, catIdx, kr, kc, srIdx: 0 };
    }
    if (key === 'up') {
      if (srIdx <= 0) {
        zone = prevZone;
        srIdx = 0;
      } else {
        srIdx -= 1;
      }
    } else if (key === 'down') {
      if (srIdx >= srCount - 1) {
        zone = prevZone;
        srIdx = 0;
      } else {
        srIdx += 1;
      }
    }
    return { action: 'move', zone, prevZone, catIdx, kr, kc, srIdx };
  }

  /**
   * Resolves the starting point when building a route to a target marker.
   * Prefers live GPS fix; falls back to map center only if >= minDistM away from target.
   */
  function resolveRouteOrigin(me, mapCenter, target, minDistM) {
    const threshold = minDistM != null ? Number(minDistM) : 30;
    const valid = p =>
      p && typeof p.lat === 'number' && typeof p.lng === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lng);
    if (!valid(target)) return { origin: null, source: 'none' };
    if (valid(me)) return { origin: { lat: me.lat, lng: me.lng }, source: 'gps' };
    if (valid(mapCenter)) {
      const d = buildDirectSegment(mapCenter, target, 'trail').d;
      if (d >= threshold) return { origin: { lat: mapCenter.lat, lng: mapCenter.lng }, source: 'map' };
    }
    return { origin: null, source: 'none' };
  }

  /**
   * Returns true only when planning a 2-point leg (A -> B) where comparing
   * up to 3 alternative trails is helpful; 3+ waypoints switch to clean custom planning.
   */
  function shouldOfferRouteAlternatives(pointCount) {
    return Number(pointCount) === 2;
  }

  /**
   * Finds the closest magnetic snap point along candidate route polylines in screen space.
   * Prefers non-selected alternative trails ('alt') over the active trail ('selected')
   * when both are within thresholdPx.
   */
  function findBestRouteSnap(crossPt, candidates, thresholdPx) {
    if (!crossPt || !Array.isArray(candidates) || !candidates.length) return null;
    const limit = thresholdPx != null ? Number(thresholdPx) : 24;
    const cx = Number(crossPt.x), cy = Number(crossPt.y);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;

    let bestAlt = null;
    let bestSel = null;

    for (const cand of candidates) {
      if (!cand || !Array.isArray(cand.points) || cand.points.length === 0) continue;
      const pts = cand.points;
      let candBest = null;

      if (pts.length === 1) {
        const p = pts[0];
        const d = Math.hypot(cx - p.x, cy - p.y);
        if (d < limit) {
          candBest = { distPx: d, point: { x: p.x, y: p.y, lat: p.lat, lng: p.lng } };
        }
      } else {
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const dx = b.x - a.x, dy = b.y - a.y;
          const lenSq = dx * dx + dy * dy;
          let t = lenSq > 1e-6 ? ((cx - a.x) * dx + (cy - a.y) * dy) / lenSq : 0;
          t = Math.max(0, Math.min(1, t));
          const px = a.x + t * dx;
          const py = a.y + t * dy;
          const d = Math.hypot(cx - px, cy - py);
          if (d < limit && (!candBest || d < candBest.distPx)) {
            candBest = {
              distPx: d,
              point: {
                x: px,
                y: py,
                lat: a.lat + t * (b.lat - a.lat),
                lng: a.lng + t * (b.lng - a.lng)
              }
            };
          }
        }
      }

      if (!candBest) continue;
      const hit = {
        kind: cand.kind === 'alt' ? 'alt' : 'selected',
        altIdx: cand.altIdx != null ? cand.altIdx : null,
        distPx: candBest.distPx,
        point: candBest.point
      };
      if (hit.kind === 'alt') {
        if (!bestAlt || hit.distPx < bestAlt.distPx) bestAlt = hit;
      } else {
        if (!bestSel || hit.distPx < bestSel.distPx) bestSel = hit;
      }
    }

    return bestAlt || bestSel || null;
  }

  /**
   * Generates a valid GPX 1.1 XML string for a planned route track.
   */
  function buildRouteGpxXml(name, pts, desc) {
    const escXml = s => String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
    const safePts = Array.isArray(pts) ? pts.filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) : [];
    const trkpts = safePts.map(p =>
      '      <trkpt lat="' + p.lat.toFixed(6) + '" lon="' + p.lng.toFixed(6) + '">' +
      (p.alt != null && Number.isFinite(Number(p.alt)) ? '<ele>' + Math.round(Number(p.alt)) + '</ele>' : '') +
      '</trkpt>'
    ).join('\n');
    const descTag = desc ? '    <desc>' + escXml(desc) + '</desc>\n' : '';
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<gpx version="1.1" creator="HikingMapa" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      '  <trk>\n' +
      '    <name>' + escXml(name || 'Planirana ruta') + '</name>\n' +
      descTag +
      '    <trkseg>\n' +
      trkpts + (trkpts ? '\n' : '') +
      '    </trkseg>\n' +
      '  </trk>\n' +
      '</gpx>';
  }

  /**
   * Computes smoothed local trail grade (%) over a forward lookahead window (default 80 m)
   * using interpolated route altitudes, avoiding single-point GPS/DEM noise.
   * Returns { pct, level, arrow, label } or null when elevation data is unavailable.
   */
  function calcRouteSlopePct(pts, cumD, doneD, windowM) {
    if (!Array.isArray(pts) || !(Array.isArray(cumD) || ArrayBuffer.isView(cumD)) || pts.length < 2 || cumD.length !== pts.length) return null;
    const totalD = Number(cumD[cumD.length - 1]);
    if (!Number.isFinite(totalD) || totalD < 10) return null;
    const win = Math.max(20, Number(windowM) || 80);
    const curD = Math.max(0, Math.min(totalD, Number(doneD) || 0));

    let d0 = curD;
    let d1 = Math.min(totalD, curD + win);
    if (d1 - d0 < 15) {
      d1 = totalD;
      d0 = Math.max(0, totalD - win);
    }
    const span = d1 - d0;
    if (span < 10) return null;

    const altAt = targetD => {
      if (targetD <= cumD[0]) return pts[0] && Number.isFinite(Number(pts[0].alt)) ? Number(pts[0].alt) : null;
      if (targetD >= totalD) {
        const last = pts[pts.length - 1];
        return last && Number.isFinite(Number(last.alt)) ? Number(last.alt) : null;
      }
      let lo = 0, hi = cumD.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (cumD[mid] <= targetD) lo = mid; else hi = mid;
      }
      const a0 = pts[lo] && pts[lo].alt != null ? Number(pts[lo].alt) : NaN;
      const a1 = pts[hi] && pts[hi].alt != null ? Number(pts[hi].alt) : NaN;
      if (!Number.isFinite(a0) && !Number.isFinite(a1)) return null;
      if (!Number.isFinite(a0)) return a1;
      if (!Number.isFinite(a1)) return a0;
      const seg = cumD[hi] - cumD[lo];
      const u = seg > 1e-6 ? (targetD - cumD[lo]) / seg : 0;
      return a0 + u * (a1 - a0);
    };

    const alt0 = altAt(d0);
    const alt1 = altAt(d1);
    if (alt0 == null || alt1 == null) return null;

    const rawPct = ((alt1 - alt0) / span) * 100;
    const pct = Math.max(-60, Math.min(60, Math.round(rawPct)));
    let level = 'flat';
    let arrow = '→';
    if (pct >= 15) { level = 'steep-up'; arrow = '⬆'; }
    else if (pct >= 6) { level = 'up'; arrow = '↗'; }
    else if (pct <= -8) { level = 'steep-down'; arrow = '↘'; }
    else if (pct <= -4) { level = 'flat'; arrow = '↘'; }
    else if (pct >= 3) { level = 'flat'; arrow = '↗'; }

    return {
      pct,
      level,
      arrow,
      label: (pct > 0 ? '+' : '') + pct + '%'
    };
  }

  /**
   * Returns the index of the closest screen-space point to tapPt within maxDistPx,
   * or -1 when no point is within range.
   */
  function findNearestPointIdx(tapPt, screenPts, maxDistPx) {
    if (!tapPt || !Array.isArray(screenPts) || !screenPts.length) return -1;
    const tx = Number(tapPt.x), ty = Number(tapPt.y);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return -1;
    const limit = Number.isFinite(Number(maxDistPx)) && Number(maxDistPx) > 0 ? Number(maxDistPx) : 28;
    let bestIdx = -1;
    let bestD = limit;
    for (let i = 0; i < screenPts.length; i++) {
      const p = screenPts[i];
      if (!p) continue;
      const px = Number(p.x), py = Number(p.y);
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      const d = Math.hypot(px - tx, py - ty);
      if (d <= bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  const TURN_LABELS = {
    straight: 'Pravo',
    'slight-left': 'Blago lijevo',
    left: 'Skreni lijevo',
    'sharp-left': 'Oštro lijevo',
    'slight-right': 'Blago desno',
    right: 'Skreni desno',
    'sharp-right': 'Oštro desno',
    'keep-left': 'Drži lijevo',
    'keep-right': 'Drži desno',
    uturn: 'Polukružno',
    roundabout: 'Kružni tok',
    finish: 'Cilj'
  };

  function turnLabelFor(type, exitNo) {
    if (type === 'roundabout' && exitNo > 0) return 'Kružni tok · ' + exitNo + '. izlaz';
    return TURN_LABELS[type] || 'Nastavi';
  }

  /**
   * Parses BRouter GeoJSON `properties.voicehints` (from `&turnInstructionMode=3`)
   * into normalized junction-only turn instructions.
   * Each voicehint entry is [coordIdx, cmdCode, exitNo, distanceM, angleDeg].
   */
  function parseBrouterTurns(voicehints, pts) {
    if (!Array.isArray(voicehints) || !Array.isArray(pts) || pts.length < 3) return [];
    const cmdMap = {
      2: 'left',
      3: 'slight-left',
      4: 'sharp-left',
      5: 'right',
      6: 'slight-right',
      7: 'sharp-right',
      8: 'keep-left',
      9: 'keep-right',
      10: 'uturn',
      11: 'uturn',
      13: 'roundabout',
      14: 'roundabout',
      15: 'uturn',
      17: 'keep-left',
      18: 'keep-right'
    };
    const maxIdx = pts.length - 2;
    const out = [];
    const seen = new Set();
    for (let i = 0; i < voicehints.length; i++) {
      const vh = voicehints[i];
      if (!Array.isArray(vh) || vh.length < 2) continue;
      const ptIdx = Number(vh[0]);
      const cmd = Number(vh[1]);
      const type = cmdMap[cmd];
      if (!type) continue; // skips 1 (Continue/straight) and unknown codes
      if (!Number.isInteger(ptIdx) || ptIdx < 1 || ptIdx > maxIdx || seen.has(ptIdx)) continue;
      seen.add(ptIdx);
      const exitNo = type === 'roundabout' ? Math.max(1, Number(vh[2]) || 1) : 0;
      out.push({
        ptIdx,
        type,
        label: turnLabelFor(type, exitNo),
        exitNo,
        name: ''
      });
    }
    out.sort((a, b) => a.ptIdx - b.ptIdx);
    return out;
  }

  /**
   * Parses OSRM `legs[].steps[]` (from `&steps=true`) into normalized junction-only
   * turn instructions aligned monotonically to the full geometry `pts`.
   */
  function parseOsrmTurns(legs, pts) {
    if (!Array.isArray(legs) || !Array.isArray(pts) || pts.length < 3) return [];
    const n = pts.length;
    const maxIdx = n - 2;
    const modMap = {
      left: 'left',
      'slight left': 'slight-left',
      'sharp left': 'sharp-left',
      right: 'right',
      'slight right': 'slight-right',
      'sharp right': 'sharp-right',
      uturn: 'uturn'
    };
    const out = [];
    let cursor = 1;
    for (let l = 0; l < legs.length; l++) {
      const steps = legs[l] && Array.isArray(legs[l].steps) ? legs[l].steps : [];
      for (let s = 0; s < steps.length; s++) {
        const st = steps[s];
        const m = st && st.maneuver;
        if (!m || !Array.isArray(m.location) || m.location.length < 2) continue;
        const mType = String(m.type || '').toLowerCase();
        const mod = String(m.modifier || '').toLowerCase();
        if (mType === 'depart' || mType === 'arrive' || mType === 'exit roundabout' || mType === 'exit rotary') continue;

        let type = null;
        let exitNo = 0;
        if (mType === 'roundabout' || mType === 'rotary' || mType === 'roundabout turn') {
          type = 'roundabout';
          exitNo = Math.max(1, Number(m.exit) || 1);
        } else if (mType === 'fork' || mType === 'off ramp' || mType === 'merge') {
          if (mod.indexOf('left') !== -1) type = 'keep-left';
          else if (mod.indexOf('right') !== -1) type = 'keep-right';
          else continue;
        } else {
          if (mod === 'straight' || !modMap[mod]) continue;
          // Ignore trivial straight-ish "new name" bends under 25 deg
          if ((mType === 'new name' || mType === 'continue') &&
              Number.isFinite(m.bearing_before) && Number.isFinite(m.bearing_after)) {
            const diff = Math.abs((((m.bearing_after - m.bearing_before) % 360) + 540) % 360 - 180);
            if (diff < 25) continue;
          }
          type = modMap[mod];
        }

        const lng = Number(m.location[0]), lat = Number(m.location[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const kx = Math.cos((lat * Math.PI) / 180);
        let bestIdx = cursor;
        let bestD2 = Infinity;
        for (let i = cursor; i <= maxIdx; i++) {
          const dx = (pts[i].lng - lng) * kx;
          const dy = pts[i].lat - lat;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
        cursor = Math.max(cursor, bestIdx);
        if (out.length && out[out.length - 1].ptIdx === bestIdx) continue;
        const name = typeof st.name === 'string' ? st.name.trim() : '';
        out.push({
          ptIdx: bestIdx,
          type,
          label: turnLabelFor(type, exitNo),
          exitNo,
          name
        });
      }
    }
    return out;
  }

  /**
   * Conservative fallback turn detector for imported raw GPX files that lack router
   * junction metadata. Suppresses serpentines / alternating switchbacks and only flags
   * clear directional changes (>= 55 deg) spaced >= 80 m apart.
   */
  function extractFallbackTurns(pts, cumD) {
    if (!Array.isArray(pts) || !(Array.isArray(cumD) || ArrayBuffer.isView(cumD)) || pts.length < 5 || cumD.length !== pts.length) {
      return [];
    }
    const n = pts.length;
    const totalD = Number(cumD[n - 1]);
    if (!Number.isFinite(totalD) || totalD < 120) return [];

    const brgBetween = (a, b) => {
      const r = Math.PI / 180;
      const dLng = (b.lng - a.lng) * r;
      const lat1 = a.lat * r, lat2 = b.lat * r;
      const y = Math.sin(dLng) * Math.cos(lat2);
      const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
      return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    };

    const idxAtDist = (startIdx, deltaM) => {
      const target = cumD[startIdx] + deltaM;
      let i = startIdx;
      if (deltaM < 0) {
        while (i > 0 && cumD[i] > target) i--;
      } else {
        while (i < n - 1 && cumD[i] < target) i++;
      }
      return i;
    };

    const raw = [];
    for (let i = 1; i < n - 1; i++) {
      const dHere = cumD[i];
      if (dHere < 35 || totalD - dHere < 35) continue;
      const iPrev = idxAtDist(i, -28);
      const iNext = idxAtDist(i, 28);
      if (iPrev === i || iNext === i) continue;
      const b1 = brgBetween(pts[iPrev], pts[i]);
      const b2 = brgBetween(pts[i], pts[iNext]);
      const delta = (((b2 - b1) % 360) + 540) % 360 - 180; // + right, - left
      if (Math.abs(delta) >= 55) {
        raw.push({ ptIdx: i, d: dHere, delta });
      }
    }
    if (!raw.length) return [];

    // Cluster nearby vertices of the same bend and pick the peak angle
    const peaks = [];
    for (let i = 0; i < raw.length; i++) {
      const cur = raw[i];
      const prev = peaks[peaks.length - 1];
      if (prev && cur.d - prev.d < 45 && Math.sign(cur.delta) === Math.sign(prev.delta)) {
        if (Math.abs(cur.delta) > Math.abs(prev.delta)) peaks[peaks.length - 1] = cur;
      } else {
        peaks.push(cur);
      }
    }

    // Suppress alternating serpentine / switchback pairs (opposite turns close together)
    const drop = new Set();
    for (let i = 0; i < peaks.length - 1; i++) {
      const a = peaks[i], b = peaks[i + 1];
      if (Math.sign(a.delta) !== Math.sign(b.delta) && b.d - a.d <= 125) {
        const bothHairpin = Math.abs(a.delta) >= 95 && Math.abs(b.delta) >= 95;
        const closeSCurve = b.d - a.d <= 85 && Math.abs(a.delta) < 85 && Math.abs(b.delta) < 85;
        if (bothHairpin || closeSCurve) {
          drop.add(i);
          drop.add(i + 1);
        }
      }
    }

    const out = [];
    let lastD = -Infinity;
    for (let i = 0; i < peaks.length; i++) {
      if (drop.has(i)) continue;
      const p = peaks[i];
      if (p.d - lastD < 80) continue;
      lastD = p.d;
      const absA = Math.abs(p.delta);
      const right = p.delta > 0;
      const type = absA >= 120
        ? (right ? 'sharp-right' : 'sharp-left')
        : (right ? 'right' : 'left');
      out.push({
        ptIdx: p.ptIdx,
        type,
        label: turnLabelFor(type, 0),
        exitNo: 0,
        name: ''
      });
    }
    return out;
  }

  /**
   * Merges per-segment junction turns across multi-waypoint route segments (A -> B -> C)
   * using exact point-array offsets matching `rSegs.flatMap(s => s.pts)`.
   */
  function mergeSegmentTurns(segs) {
    if (!Array.isArray(segs) || !segs.length) return [];
    const out = [];
    let offset = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const len = s && Array.isArray(s.pts) ? s.pts.length : 0;
      if (s && Array.isArray(s.turns) && len > 0) {
        for (let j = 0; j < s.turns.length; j++) {
          const t = s.turns[j];
          if (!t || !Number.isInteger(t.ptIdx)) continue;
          const idx = offset + t.ptIdx;
          if (out.length && out[out.length - 1].ptIdx === idx) continue;
          out.push({
            ptIdx: idx,
            type: t.type,
            label: t.label || turnLabelFor(t.type, t.exitNo),
            exitNo: t.exitNo || 0,
            name: t.name || ''
          });
        }
      }
      offset += len;
    }
    return out;
  }

  /**
   * Formats distance to next turn concisely for the Turn-by-Turn badge.
   */
  function fmtTurnDist(distM) {
    const d = Math.max(0, Number(distM) || 0);
    if (d < 8) return 'SAD';
    if (d < 100) return Math.max(5, Math.round(d / 5) * 5) + ' m';
    if (d < 1000) return Math.round(d / 10) * 10 + ' m';
    return (d / 1000).toFixed(1) + ' km';
  }

  /**
   * Resolves the next upcoming turn along a route given cumulative distances `cumD`
   * and current progress `doneD`, with profile-aware alert thresholds.
   */
  function getNextTurn(turns, cumD, doneD, totalD, profile) {
    const curD = Math.max(0, Number(doneD) || 0);
    const totD = Math.max(0, Number(totalD) || 0);
    const isCar = profile === 'car';
    const preM = isCar ? 180 : 70;
    const nowM = isCar ? 45 : 22;

    if (Array.isArray(turns) && (Array.isArray(cumD) || ArrayBuffer.isView(cumD)) && cumD.length > 0) {
      for (let i = 0; i < turns.length; i++) {
        const t = turns[i];
        if (!t || !Number.isInteger(t.ptIdx) || t.ptIdx < 0 || t.ptIdx >= cumD.length) continue;
        const turnD = Number(cumD[t.ptIdx]);
        if (!Number.isFinite(turnD)) continue;
        if (turnD >= curD - 8) {
          const distM = Math.max(0, turnD - curD);
          const urgency = distM <= nowM ? 'imminent' : (distM <= preM ? 'approach' : 'far');
          return {
            idx: i,
            ptIdx: t.ptIdx,
            type: t.type,
            label: t.label || turnLabelFor(t.type, t.exitNo),
            name: t.name || '',
            exitNo: t.exitNo || 0,
            distM,
            turnD,
            urgency,
            preM,
            nowM
          };
        }
      }
    }

    const remD = Math.max(0, totD - curD);
    return {
      idx: -1,
      ptIdx: cumD && cumD.length ? cumD.length - 1 : 0,
      type: 'finish',
      label: 'Cilj',
      name: '',
      exitNo: 0,
      distM: remD,
      turnD: totD,
      urgency: remD <= 30 ? 'imminent' : 'far',
      preM,
      nowM: 25
    };
  }

  /**
   * Decides whether Auto-OLED battery saver should engage after inactivity.
   * Active during hiking/walking route navigation or unpaused track recording;
   * disabled in Car profile, when overlays are open, off-trail, or approaching a turn.
   */
  function shouldAutoOled(state) {
    if (!state || state.enabled === false) return false;
    if (!state.isVisible || state.oledOn || state.overlayOpen) return false;
    const activeRec = Boolean(state.isRecording && !state.isRecPaused);
    const activeFootNav = Boolean(state.isRouteNav && state.profile !== 'car');
    if (!activeRec && !activeFootNav) return false;
    if (state.isOffTrail) return false;
    if (state.turnUrgency === 'approach' || state.turnUrgency === 'imminent') return false;
    const timeoutMs = Number(state.timeoutMs) > 0 ? Number(state.timeoutMs) : 45000;
    return Number(state.idleMs) >= timeoutMs;
  }

  /**
   * Decides whether an active OLED screen should automatically wake back to the map
   * when approaching a junction or drifting off-trail (firing at most once per turn/event).
   */
  function shouldWakeOledForNav(state) {
    if (!state || !state.oledOn) return { wake: false, reason: null };
    if (state.isOffTrail && !state.lastWokeOffTrail) {
      return { wake: true, reason: 'off-trail' };
    }
    if (
      (state.turnUrgency === 'approach' || state.turnUrgency === 'imminent') &&
      Number.isInteger(state.turnIdx) &&
      state.turnIdx >= 0 &&
      state.turnIdx !== state.lastWokeTurnIdx
    ) {
      return { wake: true, reason: 'turn' };
    }
    return { wake: false, reason: null };
  }

  /**
   * Decides whether hiding/locking the screen should immediately emit a warning
   * tone + vibration + alert card because GPS recording or navigation will pause.
   */
  function shouldWarnOnBackground(state) {
    if (!state || !state.isHidden) return false;
    const activeRec = Boolean(state.isRecording && !state.isRecPaused);
    return activeRec || Boolean(state.isNavigating);
  }

  /**
   * Slices a route polyline starting at the snapped projection point so the passed
   * trail behind the user disappears and only the ahead route to the finish remains.
   */
  function sliceRemainingRoute(pts, snap) {
    if (!Array.isArray(pts) || pts.length < 2) return [];
    if (!snap || !snap.pt || !Number.isFinite(snap.pt.lat) || !Number.isFinite(snap.pt.lng)) {
      return pts.map(p => [p.lat, p.lng]);
    }
    const n = pts.length;
    const startIdx = Math.max(0, Math.min(n - 1, (Number.isInteger(snap.idx) ? snap.idx : 0) + 1));
    const out = [[snap.pt.lat, snap.pt.lng]];
    for (let i = startIdx; i < n; i++) {
      out.push([pts[i].lat, pts[i].lng]);
    }
    if (out.length < 2) {
      const last = pts[n - 1];
      out.push([last.lat, last.lng]);
    }
    return out;
  }

  /**
   * Decides whether automatic off-route rerouting should fire, enforcing sustained
   * off-route hysteresis, per-profile thresholds, and rate-limiting cooldowns.
   */
  function shouldTriggerReroute(state) {
    if (!state || !state.isRouteNav || !state.isOnline || state.inFlight || state.atEnd) return false;
    const isCar = state.profile === 'car';
    const minOffM = isCar ? 45 : 55;
    const holdMs = isCar ? 3000 : 4500;
    const cooldownMs = isCar ? 10000 : 15000;
    if (!(Number(state.offTrailDistM) > minOffM)) return false;
    const nowMs = Number(state.nowMs) || 0;
    const sinceMs = Number(state.offTrailSinceMs) || 0;
    if (!sinceMs || nowMs - sinceMs < holdMs) return false;
    const lastMs = Number(state.lastRerouteMs) || 0;
    if (lastMs > 0) {
      const elapsed = nowMs - lastMs;
      if (elapsed < cooldownMs) return false;
      const movedM = Number(state.lastRerouteDistFromPosM);
      if (Number.isFinite(movedM) && movedM < 20 && elapsed < cooldownMs * 3) return false;
    }
    return true;
  }

  /**
   * Picks the best target point for off-route rerouting:
   * - Car (non-loop): routes directly to the final destination for optimal road turn-by-turn.
   * - Hiking / Foot / Loop: routes back onto a smart ahead rejoin point on the planned trail
   *   and preserves the remaining planned route afterward.
   */
  function pickRerouteTarget(rt, snap, profile) {
    if (!rt || !Array.isArray(rt.pts) || rt.pts.length < 2) return null;
    const pts = rt.pts;
    const n = pts.length;
    const dest = pts[n - 1];
    const doneD = snap && Number.isFinite(snap.doneD) ? snap.doneD : 0;
    const offD = snap && Number.isFinite(snap.d) ? snap.d : 60;
    const totalD = Number(rt.totalD) || 0;
    const isCar = profile === 'car';
    const dLat = ((dest.lat - pts[0].lat) * Math.PI) / 180;
    const dLng = ((dest.lng - pts[0].lng) * Math.PI) / 180;
    const la1 = (pts[0].lat * Math.PI) / 180, la2 = (dest.lat * Math.PI) / 180;
    const sh = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
    const startToEndM = 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(sh)));
    const isLoop = startToEndM < 400 && doneD < totalD * 0.65;

    if (isCar && !isLoop) {
      return { mode: 'to-dest', target: dest, rejoinIdx: n - 1 };
    }

    const lookaheadM = isCar ? 350 : Math.min(240, Math.max(90, offD * 1.4));
    const targetD = doneD + lookaheadM;
    if (targetD >= totalD - 80 || !rt.cumD || rt.cumD.length !== n) {
      return { mode: 'to-dest', target: dest, rejoinIdx: n - 1 };
    }
    let rejoinIdx = Math.max(1, (snap && Number.isInteger(snap.idx) ? snap.idx + 1 : 1));
    while (rejoinIdx < n - 1 && rt.cumD[rejoinIdx] < targetD) rejoinIdx++;
    if (rejoinIdx >= n - 1) {
      return { mode: 'to-dest', target: dest, rejoinIdx: n - 1 };
    }
    return { mode: 'rejoin', target: pts[rejoinIdx], rejoinIdx };
  }

  /**
   * Splices a newly computed connector segment back onto the remaining tail of an
   * existing route, shifting remaining turn-by-turn indices accurately.
   */
  function spliceRerouteTail(connectorSeg, oldRt, rejoinIdx, mode) {
    const connPts = connectorSeg && Array.isArray(connectorSeg.pts) ? connectorSeg.pts : [];
    const connTurns = connectorSeg && Array.isArray(connectorSeg.turns) ? connectorSeg.turns : [];
    if (mode !== 'rejoin' || !oldRt || !Array.isArray(oldRt.pts) || !Number.isInteger(rejoinIdx) || rejoinIdx >= oldRt.pts.length - 1) {
      return { pts: connPts.slice(), turns: connTurns.slice() };
    }
    const tailPts = oldRt.pts.slice(rejoinIdx + 1);
    const pts = connPts.concat(tailPts);
    const shift = connPts.length - (rejoinIdx + 1);
    const turns = connTurns.slice();
    if (Array.isArray(oldRt.turns)) {
      for (let i = 0; i < oldRt.turns.length; i++) {
        const t = oldRt.turns[i];
        if (!t || !Number.isInteger(t.ptIdx) || t.ptIdx <= rejoinIdx) continue;
        const newIdx = t.ptIdx + shift;
        if (newIdx >= 1 && newIdx < pts.length - 1) {
          turns.push({ ...t, ptIdx: newIdx });
        }
      }
    }
    return { pts, turns };
  }

  /**
   * Maps a smoothed trail gradient (%) to a high-contrast topo-map color:
   * steep up (>=12%): red, up (>=5%): amber, flat (-5..5%): emerald,
   * down (<=-5%): sky cyan, steep down (<=-12%): vivid violet.
   */
  function slopeColorForPct(pct) {
    const p = Number(pct);
    if (!Number.isFinite(p)) return '#00e5ff';
    if (p >= 12) return '#ef4444';
    if (p >= 5) return '#f59e0b';
    if (p <= -12) return '#a855f7';
    if (p <= -5) return '#38bdf8';
    return '#22c55e';
  }

  /**
   * Builds merged slope-colored polyline runs for the remaining route ahead of `snap`.
   * Uses a smoothed ±35 m elevation window along `cumD` to eliminate noisy DEM jitter
   * and merges consecutive segments sharing the same color into contiguous runs.
   */
  function buildSlopeColoredSegments(pts, cumD, snap) {
    if (!Array.isArray(pts) || pts.length < 2) return [];
    const aheadLL = sliceRemainingRoute(pts, snap);
    const hasAlt = Array.isArray(cumD) || ArrayBuffer.isView(cumD)
      ? cumD.length === pts.length && pts.some(p => p && p.alt != null && Number.isFinite(Number(p.alt)))
      : false;
    if (!hasAlt) {
      return aheadLL.length >= 2 ? [{ color: '#00e5ff', latlngs: aheadLL }] : [];
    }

    const n = pts.length;
    const totalD = Number(cumD[n - 1]) || 0;
    const altAt = targetD => {
      if (targetD <= cumD[0]) return pts[0] && pts[0].alt != null ? Number(pts[0].alt) : null;
      if (targetD >= totalD) return pts[n - 1] && pts[n - 1].alt != null ? Number(pts[n - 1].alt) : null;
      let lo = 0, hi = n - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (cumD[mid] <= targetD) lo = mid; else hi = mid;
      }
      const a0 = pts[lo] && pts[lo].alt != null ? Number(pts[lo].alt) : NaN;
      const a1 = pts[hi] && pts[hi].alt != null ? Number(pts[hi].alt) : NaN;
      if (!Number.isFinite(a0) && !Number.isFinite(a1)) return null;
      if (!Number.isFinite(a0)) return a1;
      if (!Number.isFinite(a1)) return a0;
      const seg = cumD[hi] - cumD[lo];
      const u = seg > 1e-6 ? (targetD - cumD[lo]) / seg : 0;
      return a0 + u * (a1 - a0);
    };

    const pctAtD = midD => {
      let d0 = Math.max(0, midD - 35);
      let d1 = Math.min(totalD, midD + 35);
      if (d1 - d0 < 12) {
        if (d0 === 0) d1 = Math.min(totalD, 24);
        else d0 = Math.max(0, totalD - 24);
      }
      const span = d1 - d0;
      if (span < 4) return 0;
      const a0 = altAt(d0), a1 = altAt(d1);
      if (a0 == null || a1 == null) return 0;
      return ((a1 - a0) / span) * 100;
    };

    // Build distance array aligned 1:1 with aheadLL
    const startIdx = snap && snap.pt && Number.isFinite(snap.pt.lat)
      ? Math.max(0, Math.min(n - 1, (Number.isInteger(snap.idx) ? snap.idx : 0) + 1))
      : 1;
    const dists = [];
    if (snap && snap.pt && Number.isFinite(snap.pt.lat)) {
      dists.push(Number.isFinite(snap.doneD) ? snap.doneD : cumD[Math.max(0, startIdx - 1)]);
      for (let i = startIdx; i < n; i++) dists.push(cumD[i]);
      if (dists.length < 2) dists.push(totalD);
    } else {
      for (let i = 0; i < n; i++) dists.push(cumD[i]);
    }

    const runs = [];
    for (let i = 0; i < aheadLL.length - 1; i++) {
      const midD = (dists[i] + dists[i + 1]) * 0.5;
      const color = slopeColorForPct(pctAtD(midD));
      const prev = runs[runs.length - 1];
      if (prev && prev.color === color) {
        prev.latlngs.push(aheadLL[i + 1]);
      } else {
        runs.push({ color, latlngs: [aheadLL[i], aheadLL[i + 1]] });
      }
    }
    return runs;
  }

  /**
   * Resolves the contextual icon and accessible label for the Touch Mode
   * action button (#tOkBtn). Glove Mode keeps its physical "OK" label.
   *
   * @param {object} [opts]
   * @returns {{ kind: 'pin'|'plus'|'check', label: string }}
   */
  function getTouchOkButtonState(opts) {
    const o = opts || {};
    if (o.isMenuOpen || o.isSheetOpen || o.isSearchOpen || o.isCalOn || o.isObjPick) {
      return { kind: 'check', label: 'Potvrdi' };
    }
    if (o.snapped) {
      return { kind: 'check', label: 'Otvori ili potvrdi označeno' };
    }
    if (o.hasPickCb) {
      if (o.isMarkMode) return { kind: 'plus', label: 'Postavi marker ovdje' };
      return { kind: 'check', label: 'Potvrdi odabranu tačku' };
    }
    if (o.mode === 'route') return { kind: 'plus', label: 'Dodaj tačku rute' };
    if (o.mode === 'measure') return { kind: 'plus', label: 'Dodaj tačku mjerenja' };
    if (o.mode === 'radius') return { kind: 'plus', label: 'Postavi tačku kruga' };
    if (o.mode === 'bearing') return { kind: 'check', label: 'Izmjeri azimut do tačke' };
    if (o.mode === 'elev') return { kind: 'check', label: 'Prikaži visinu tačke' };
    return { kind: 'pin', label: 'Akcije za tačku pod krstićem' };
  }

  return {
    ROUTE_PROFILES,
    getRouteProfile,
    calcRouteEtaMs,
    fmtDurationShort,
    calcRecElapsedMs,
    calcScaleBar,
    formatSosText,
    estimateTileCount,
    getActiveToolLabel,
    resolveMenuButtonAction,
    resolveMenuBackAction,
    resolveMenuSlideRelease,
    buildDirectSegment,
    shouldHoldWakeLock,
    computeElevationProfile,
    stepGloveSearchNav,
    resolveRouteOrigin,
    shouldOfferRouteAlternatives,
    findBestRouteSnap,
    buildRouteGpxXml,
    calcRouteSlopePct,
    findNearestPointIdx,
    parseBrouterTurns,
    parseOsrmTurns,
    extractFallbackTurns,
    mergeSegmentTurns,
    fmtTurnDist,
    getNextTurn,
    shouldAutoOled,
    shouldWakeOledForNav,
    shouldWarnOnBackground,
    sliceRemainingRoute,
    shouldTriggerReroute,
    pickRerouteTarget,
    spliceRerouteTail,
    slopeColorForPct,
    buildSlopeColoredSegments,
    getTouchOkButtonState
  };
});


