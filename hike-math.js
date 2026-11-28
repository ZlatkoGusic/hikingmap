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
    findNearestPointIdx
  };
});
