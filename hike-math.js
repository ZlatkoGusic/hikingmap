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
    return Boolean(state.keepAwake || state.isRecording || state.isNavigating || state.isRouting || state.isDownloading);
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
      '<gpx version="1.1" creator="ViaPeak" xmlns="http://www.topografix.com/GPX/1/1">\n' +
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
      const rawAng = type === 'roundabout' && vh.length >= 5 && Number.isFinite(Number(vh[4]))
        ? Number(vh[4])
        : null;
      const item = {
        ptIdx,
        type,
        label: turnLabelFor(type, exitNo),
        exitNo,
        name: ''
      };
      if (type === 'roundabout' && rawAng != null) {
        item.exitAngleDeg = snapRoundaboutAngle(rawAng);
      }
      out.push(item);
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
        let name = typeof st.name === 'string' ? st.name.trim() : '';
        const nextSt = steps[s + 1];
        if (type === 'roundabout' && !name && nextSt && typeof nextSt.name === 'string') {
          name = nextSt.name.trim();
        }
        const item = {
          ptIdx: bestIdx,
          type,
          label: turnLabelFor(type, exitNo),
          exitNo,
          name
        };
        if (type === 'roundabout') {
          let exitAngleDeg = null;
          const nextM = nextSt && nextSt.maneuver;
          if (Number.isFinite(m.bearing_before) && nextM && Number.isFinite(nextM.bearing_after)) {
            const delta = (((nextM.bearing_after - m.bearing_before) % 360) + 540) % 360 - 180;
            exitAngleDeg = snapRoundaboutAngle(delta);
          } else if (nextM && Array.isArray(nextM.location) && nextM.location.length >= 2) {
            const exLng = Number(nextM.location[0]), exLat = Number(nextM.location[1]);
            let exIdx = bestIdx, exBestD2 = Infinity;
            for (let i = bestIdx; i <= maxIdx; i++) {
              const dx = (pts[i].lng - exLng) * kx;
              const dy = pts[i].lat - exLat;
              const d2 = dx * dx + dy * dy;
              if (d2 < exBestD2) { exBestD2 = d2; exIdx = i; }
            }
            exitAngleDeg = calcRoundaboutExitAngle(pts, bestIdx, exIdx);
          }
          if (exitAngleDeg != null) item.exitAngleDeg = exitAngleDeg;
        }
        // Extract real OSM lane guidance from this maneuver's entry intersection
        // (or the immediately preceding approach intersection if absent on entry).
        const curIxs = Array.isArray(st.intersections) ? st.intersections : [];
        const prevSt = s > 0 ? steps[s - 1] : null;
        const prevIxs = prevSt && Array.isArray(prevSt.intersections) ? prevSt.intersections : [];
        const rawLanes = (curIxs[0] && Array.isArray(curIxs[0].lanes) && curIxs[0].lanes.length >= 2)
          ? curIxs[0].lanes
          : (prevIxs.length && Array.isArray(prevIxs[prevIxs.length - 1].lanes) && prevIxs[prevIxs.length - 1].lanes.length >= 2
              ? prevIxs[prevIxs.length - 1].lanes
              : null);
        const lanes = normalizeTurnLanes(rawLanes);
        if (lanes) item.lanes = lanes;
        item._stepRef = st;
        out.push(item);
      }
    }

    // Second pass: capture genuinely useful straight-through lane-trap intersections
    // (where at least one lane is turn-only / disallowed, e.g. left | *straight | *straight)
    // so boulevard drivers know not to enter a mandatory turn lane without creating fake turns.
    const turnedSteps = new Set();
    for (let i = 0; i < out.length; i++) {
      if (out[i]._stepRef) {
        turnedSteps.add(out[i]._stepRef);
        delete out[i]._stepRef;
      }
    }
    const laneSig = (ls) => ls.map(l => (l.valid ? '1' : '0') + ':' + l.indications.join('+')).join('|');
    const throughHints = [];
    let hintCursor = 1;
    for (let l = 0; l < legs.length; l++) {
      const steps = legs[l] && Array.isArray(legs[l].steps) ? legs[l].steps : [];
      for (let s = 0; s < steps.length; s++) {
        const st = steps[s];
        const ixs = st && Array.isArray(st.intersections) ? st.intersections : [];
        const hasOwnTurn = turnedSteps.has(st);
        const stName = typeof st.name === 'string' ? st.name.trim() : '';
        for (let j = 0; j < ixs.length; j++) {
          if (j === 0 && hasOwnTurn) continue;
          const ix = ixs[j];
          if (!ix || !Array.isArray(ix.location) || ix.location.length < 2) continue;
          if (!Array.isArray(ix.lanes) || ix.lanes.length < 2) continue;
          const lanes = normalizeTurnLanes(ix.lanes);
          if (!lanes || !lanes.some(ln => !ln.valid)) continue;
          const lng = Number(ix.location[0]), lat = Number(ix.location[1]);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          const kx = Math.cos((lat * Math.PI) / 180);
          let bestIdx = hintCursor;
          let bestD2 = Infinity;
          for (let i = hintCursor; i <= maxIdx; i++) {
            const dx = (pts[i].lng - lng) * kx;
            const dy = pts[i].lat - lat;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestIdx = i;
            }
          }
          hintCursor = Math.max(hintCursor, bestIdx);
          // Skip if too close (< 50 m) to a real maneuver turn (the maneuver owns that approach)
          let nearRealTurn = false;
          for (let k = 0; k < out.length; k++) {
            const tp = pts[out[k].ptIdx];
            if (tp && haversineApproxM(pts[bestIdx].lat, pts[bestIdx].lng, tp.lat, tp.lng) < 50) {
              nearRealTurn = true;
              break;
            }
          }
          if (nearRealTurn) continue;
          const sig = laneSig(lanes);
          const prev = throughHints.length ? throughHints[throughHints.length - 1] : null;
          if (prev) {
            if (prev.ptIdx === bestIdx) continue;
            if (prev._sig === sig) {
              const pp = pts[prev.ptIdx];
              if (pp && haversineApproxM(pts[bestIdx].lat, pts[bestIdx].lng, pp.lat, pp.lng) < 140) continue;
            }
          }
          throughHints.push({
            ptIdx: bestIdx,
            type: 'lane-hint',
            label: '',
            exitNo: 0,
            name: stName,
            lanes,
            _sig: sig
          });
        }
      }
    }
    if (!throughHints.length) return out;
    for (let i = 0; i < throughHints.length; i++) delete throughHints[i]._sig;
    const combined = out.concat(throughHints);
    combined.sort((a, b) => (a.ptIdx - b.ptIdx) || ((a.type === 'lane-hint' ? 1 : 0) - (b.type === 'lane-hint' ? 1 : 0)));
    return combined;
  }

  /**
   * Normalizes OSRM / Valhalla-OSRM `intersections[].lanes` into a compact array
   * of lane descriptors for turn-by-turn lane guidance. Returns null when fewer
   * than 2 lanes exist, no lane is valid, or all lanes are identical straight-only
   * lanes with no separation choice.
   */
  function normalizeTurnLanes(rawLanes) {
    if (!Array.isArray(rawLanes) || rawLanes.length < 2) return null;
    const normInd = (raw) => {
      const s = String(raw || '').toLowerCase().trim();
      if (!s || s === 'none') return null;
      if (s === 'straight') return 'straight';
      if (s === 'left') return 'left';
      if (s === 'slight left' || s === 'slight_left') return 'slight-left';
      if (s === 'sharp left' || s === 'sharp_left') return 'sharp-left';
      if (s === 'right') return 'right';
      if (s === 'slight right' || s === 'slight_right') return 'slight-right';
      if (s === 'sharp right' || s === 'sharp_right') return 'sharp-right';
      if (s === 'uturn' || s === 'u-turn' || s === 'reverse') return 'uturn';
      return null;
    };

    const lanes = [];
    for (let i = 0; i < rawLanes.length && lanes.length < 7; i++) {
      const l = rawLanes[i];
      if (!l || typeof l !== 'object') continue;
      const inds = [];
      if (Array.isArray(l.indications)) {
        for (let j = 0; j < l.indications.length; j++) {
          const tok = normInd(l.indications[j]);
          if (tok && !inds.includes(tok)) inds.push(tok);
        }
      }
      if (!inds.length) inds.push('straight');
      const valid = Boolean(l.valid);
      const active = l.active != null ? Boolean(l.active) : valid;
      const validIndication = normInd(l.valid_indication) || (valid && inds.length === 1 ? inds[0] : null);
      lanes.push({
        indications: inds,
        valid,
        active: valid && active,
        validIndication
      });
    }

    if (lanes.length < 2) return null;
    const hasValid = lanes.some(l => l.valid);
    if (!hasValid) return null;
    // Skip redundant straight-only lanes where every lane goes straight with no choice
    const allIdenticalStraight = lanes.every(l => l.valid && l.indications.length === 1 && l.indications[0] === 'straight');
    if (allIdenticalStraight) return null;
    return lanes;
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
          const merged = {
            ptIdx: idx,
            type: t.type,
            label: t.label || turnLabelFor(t.type, t.exitNo),
            exitNo: t.exitNo || 0,
            name: t.name || ''
          };
          if (t.exitAngleDeg != null && Number.isFinite(Number(t.exitAngleDeg))) {
            merged.exitAngleDeg = Number(t.exitAngleDeg);
          }
          if (Array.isArray(t.lanes) && t.lanes.length >= 2) {
            merged.lanes = t.lanes;
          }
          out.push(merged);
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
        if (!t || t.type === 'lane-hint' || !Number.isInteger(t.ptIdx) || t.ptIdx < 0 || t.ptIdx >= cumD.length) continue;
        const turnD = Number(cumD[t.ptIdx]);
        if (!Number.isFinite(turnD)) continue;
        if (turnD >= curD - 8) {
          const distM = Math.max(0, turnD - curD);
          const urgency = distM <= nowM ? 'imminent' : (distM <= preM ? 'approach' : 'far');
          const nextObj = {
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
          if (t.exitAngleDeg != null && Number.isFinite(Number(t.exitAngleDeg))) {
            nextObj.exitAngleDeg = Number(t.exitAngleDeg);
          }
          if (Array.isArray(t.lanes) && t.lanes.length >= 2) {
            nextObj.lanes = t.lanes;
          }
          return nextObj;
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
   * Selects active lane guidance for car navigation without spamming the driver:
   * - Highway exits / forks (`keep-left`, `keep-right`): shows up to 1400 m ahead
   *   so drivers at 100-130 km/h have ~40 s to move lanes calmly.
   * - Regular city turns / roundabouts: shows up to 650 m ahead.
   * - Straight-through boulevard lane traps (`type: 'lane-hint'`, where at least
   *   one lane forces a turn): shows calmly up to 300 m ahead when no closer real
   *   turn owns the guidance, without urgent imminent flashing.
   */
  function selectActiveLaneGuidance(opts) {
    if (!opts || opts.navProfile !== 'car' || opts.atEnd) return null;
    const nt = opts.nextTurn || null;
    const hasTurnLanes = Boolean(
      nt && nt.type !== 'finish' && Array.isArray(nt.lanes) && nt.lanes.length >= 2
    );
    if (hasTurnLanes) {
      const isHighwaySplit = nt.type === 'keep-left' || nt.type === 'keep-right';
      const maxDistM = isHighwaySplit ? 1400 : 650;
      if (Number(nt.distM) <= maxDistM) {
        return {
          lanes: nt.lanes,
          imminent: nt.urgency === 'imminent',
          source: 'turn',
          distM: Number(nt.distM) || 0
        };
      }
    }

    const turns = opts.turns;
    const cumD = opts.cumD;
    const curD = Math.max(0, Number(opts.doneD) || 0);
    if (Array.isArray(turns) && (Array.isArray(cumD) || ArrayBuffer.isView(cumD)) && cumD.length > 0) {
      const turnDistCap = nt && nt.type !== 'finish' && Number.isFinite(Number(nt.distM))
        ? Number(nt.distM) - 25
        : Infinity;
      for (let i = 0; i < turns.length; i++) {
        const t = turns[i];
        if (!t || t.type !== 'lane-hint' || !Array.isArray(t.lanes) || t.lanes.length < 2) continue;
        if (!Number.isInteger(t.ptIdx) || t.ptIdx < 0 || t.ptIdx >= cumD.length) continue;
        const hintD = Number(cumD[t.ptIdx]);
        if (!Number.isFinite(hintD) || hintD < curD - 6) continue;
        const distM = Math.max(0, hintD - curD);
        if (distM <= 300 && distM <= turnDistCap) {
          return {
            lanes: t.lanes,
            imminent: false,
            source: 'through',
            distM
          };
        }
        break;
      }
    }
    return null;
  }

  /**
   * Determines whether the bottom `#gStatus` strip (`RUTA ...`) should be hidden
   * during active route navigation (`car`, `trail`, `foot`) so it does not duplicate
   * the top `#nav` card. Keeps the strip visible for transient alerts (SOS/compass),
   * active map tools, track recording, crosshair snaps, or direct marker nav.
   */
  function shouldHideCarNavStatusStrip(opts) {
    if (!opts || !opts.navActive) return false;
    const pf = opts.navProfile;
    if (pf !== 'car' && pf !== 'trail' && pf !== 'foot') return false;
    if (opts.hasTransientToast || opts.hasActiveTool || opts.isRecording || opts.hasSnap) return false;
    return true;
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
   * Decides whether automatic off-route rerouting should fire.
   * Only enabled for Car profile; Trail and Foot keep the original planned route
   * untouched and display a direct red dashed bearing line back to the route.
   */
  function shouldTriggerReroute(state) {
    if (!state || !state.isRouteNav || !state.isOnline || state.inFlight || state.atEnd) return false;
    if (state.profile !== 'car') return false;
    const accM = Number(state.accuracyM);
    const minOffM = Number.isFinite(accM) && accM > 0
      ? Math.max(45, Math.min(110, Math.round(accM * 1.15)))
      : 45;
    const holdMs = state.inRoundabout ? 5000 : 3000;
    const cooldownMs = 10000;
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

  /**
   * Resolves the state of the single Red Back / Exit button (#tBackBtn)
   * in Touch Mode across menus, sheets, search, map tools, and calibration.
   *
   * @param {object} [opts]
   * @returns {{ kind: 'hidden'|'back', label: string }}
   */
  function getTouchActionButtonState(opts) {
    const o = opts || {};
    if (o.isOffOpen) return { kind: 'back', label: 'Zatvori offline mape' };
    if (o.isHorizOpen) return { kind: 'back', label: 'Zatvori horizont' };
    if (o.isMenuOpen) return { kind: 'back', label: o.menuCanPop ? 'Nazad u prethodni meni' : 'Zatvori meni' };
    if (o.isSheetOpen) return { kind: 'back', label: 'Zatvori prozor' };
    if (o.isSearchOpen) return { kind: 'back', label: 'Zatvori pretragu' };
    if (o.isObjPick) return { kind: 'back', label: 'Odustani od objekta' };
    if (o.isCalOn) return { kind: 'back', label: 'Zatvori kalibraciju' };
    if (o.hasInfo) return { kind: 'back', label: 'Zatvori informacije' };
    if (o.hasTool) return { kind: 'back', label: 'Izađi iz alata' };
    if (o.hasNav) return { kind: 'back', label: 'Prekini navigaciju' };
    if (o.hasDrawings) return { kind: 'back', label: 'Ukloni crtež ili trag' };
    return { kind: 'hidden', label: '' };
  }

  /**
   * Resolves the contextual state of the Touch Mode Ruler / Confirm button
   * (#tOkBtn): acts as a Ruler menu toggle on idle map, menus, sheets, search,
   * and route dock; switches to Confirm (✓ / +) ONLY while actively aiming a
   * map tool, calibration, or snapped target under the crosshair.
   *
   * @param {object} [opts]
   * @returns {{ kind: 'ruler'|'plus'|'check', action: 'menu'|'confirm', label: string }}
   */
  function getTouchToolButtonState(opts) {
    const o = opts || {};
    if (o.isMenuOpen || o.isSheetOpen || o.isSearchOpen || o.isDockOpen || o.isOffOpen || o.isHorizOpen) {
      return { kind: 'ruler', action: 'menu', label: 'Alati za tačku pod krstićem' };
    }
    if (o.isObjPick) return { kind: 'check', action: 'confirm', label: 'Potvrdi objekat pod krstićem' };
    if (o.isCalOn) return { kind: 'check', action: 'confirm', label: 'Potvrdi kalibraciju i izađi' };
    if (o.snapped) return { kind: 'check', action: 'confirm', label: 'Otvori ili potvrdi označeno' };
    if (o.hasPickCb) {
      if (o.isMarkMode) return { kind: 'plus', action: 'confirm', label: 'Postavi marker pod krstićem' };
      return { kind: 'check', action: 'confirm', label: 'Potvrdi tačku pod krstićem' };
    }
    if (o.mode === 'route') return { kind: 'plus', action: 'confirm', label: 'Dodaj tačku rute pod krstićem' };
    if (o.mode === 'measure') return { kind: 'plus', action: 'confirm', label: 'Dodaj tačku mjerenja pod krstićem' };
    if (o.mode === 'radius') return { kind: 'plus', action: 'confirm', label: 'Postavi tačku kruga pod krstićem' };
    if (o.mode === 'bearing') return { kind: 'check', action: 'confirm', label: 'Izmjeri azimut do krstića' };
    if (o.mode === 'elev') return { kind: 'check', action: 'confirm', label: 'Prikaži visinu pod krstićem' };
    return { kind: 'ruler', action: 'menu', label: 'Alati za tačku pod krstićem' };
  }

  /**
   * Maps the screen-center crosshair (width/2, height/2) back into unrotated
   * map container coordinates when the map pane is rotated around
   * (width/2, height * rotOrigY) by mapAngRad radians.
   */
  function calcRotatedCrossPoint(width, height, rotOrigY, mapAngRad) {
    const w = Number(width) || 0;
    const h = Number(height) || 0;
    const oy = Number.isFinite(rotOrigY) ? rotOrigY : 0.5;
    const ang = Number.isFinite(mapAngRad) ? mapAngRad : 0;
    const px = w / 2;
    const py = h * oy;
    const dys = (0.5 - oy) * h;
    return {
      x: px + dys * Math.sin(ang),
      y: py + dys * Math.cos(ang)
    };
  }

  /**
   * Returns an immutable coordinate copy preferring the point frozen when a
   * menu opened over the live crosshair coordinate (prevents compass rotation
   * or GPS drift while a menu covers the screen from shifting the chosen spot).
   */
  function resolveFrozenMenuPoint(frozenPt, livePt) {
    const src = (frozenPt && Number.isFinite(frozenPt.lat) && Number.isFinite(frozenPt.lng))
      ? frozenPt
      : livePt;
    if (!src || !Number.isFinite(src.lat) || !Number.isFinite(src.lng)) return null;
    return { lat: src.lat, lng: src.lng };
  }

  /**
   * Toggle state transition for quick category buttons in "Traži mjesto".
   * Clicking the already active category turns it off and clears the input.
   */
  function resolveQuickCatToggle(activeCat, clickedTerm) {
    const cur = String(activeCat || '').trim();
    const term = String(clickedTerm || '').trim();
    if (!term || cur === term) {
      return { active: false, nextCat: '', clearInput: true };
    }
    return { active: true, nextCat: term, clearInput: term === '__marks__' };
  }

  /**
   * Logical quick-search categories for hybrid hiking + car GPS navigation.
   * Ordered in 4 semantic groups (Planina/Priroda -> Auto/Putovanje -> Zdravlje -> Moje tačke)
   * with 15 entries (exact 5x3 grid for symmetrical Glove Mode D-pad navigation).
   */
  const SEARCH_QUICK_CATS = Object.freeze([
    { term: 'vrh', icon: '🏔', label: 'Vrhovi', grp: 'hike' },
    { term: 'planinarski dom', icon: '🏠', label: 'Pl. dom', grp: 'hike' },
    { term: 'izvor', icon: '💧', label: 'Izvori', grp: 'hike' },
    { term: 'jezero', icon: '🏞', label: 'Jezera', grp: 'hike' },
    { term: 'vodopad', icon: '💦', label: 'Vodopadi', grp: 'hike' },
    { term: 'vidikovac', icon: '👁', label: 'Vidikovci', grp: 'hike' },
    { term: 'kamp', icon: '⛺', label: 'Kampovi', grp: 'hike' },
    { term: 'parking', icon: '🅿', label: 'Parking', grp: 'road' },
    { term: 'benzinska', icon: '⛽', label: 'Benzinska', grp: 'road' },
    { term: 'restoran', icon: '🍽', label: 'Restorani', grp: 'road' },
    { term: 'smjestaj', icon: '🛏', label: 'Smještaj', grp: 'road' },
    { term: 'market', icon: '🛒', label: 'Market', grp: 'road' },
    { term: 'apoteka', icon: '💊', label: 'Apoteka', grp: 'help' },
    { term: 'bolnica', icon: '🏥', label: 'Bolnica', grp: 'help' },
    { term: '__marks__', icon: '📍', label: 'Markeri', grp: 'mine' }
  ]);

  /**
   * Computes ideal Leaflet map zoom level for car driving based on smoothed
   * speed (km/h) and optional proximity to an upcoming turn/roundabout.
   * Piecewise-linear curve (works smoothly with Leaflet zoomSnap: 0):
   *   0..25 km/h  -> 17.2 (street / intersection detail)
   *   50 km/h     -> 16.2 (city cruising)
   *   80 km/h     -> 15.2 (magistrala / regional road)
   *   110 km/h    -> 14.3 (fast road / highway)
   *   130+ km/h   -> 13.6 (autoput overview)
   * Within 260 m of an upcoming turn or roundabout, smoothly blends toward
   * 17.2–17.4 so intersection geometry and lane splits stay crystal clear.
   */
  const CAR_AUTO_ZOOM_PAUSE_MS = 9000;

  /**
   * Resolves the initial Heading-Up bearing when Car Navigation starts:
   * - If a fresh valid GPS course is available while moving (>= 1.5 m/s), uses it.
   * - Otherwise (stationary vehicle, heading === null, or pre-fix), computes the
   *   bearing along the first meaningful segment (>= 8 m) of the active route so
   *   car navigation NEVER starts facing default North (0°).
   */
  function computeInitialCarNavHeading(opts) {
    const o = opts || {};
    const gpsH = o.gpsHeading;
    const gpsSpd = o.gpsSpeedMs;
    const fresh = !!o.headingFresh;
    const norm360 = (d) => ((Number(d) || 0) % 360 + 360) % 360;

    if (
      fresh &&
      gpsH != null &&
      Number.isFinite(Number(gpsH)) &&
      Number(gpsH) >= 0 &&
      (gpsSpd == null || (Number.isFinite(Number(gpsSpd)) && Number(gpsSpd) >= 1.5))
    ) {
      return { headingDeg: Math.round(norm360(gpsH) * 10) / 10, source: 'gps' };
    }

    const pts = Array.isArray(o.routePts) ? o.routePts : [];
    const toPt = (p) => {
      if (!p) return null;
      const lat = Array.isArray(p) ? Number(p[0]) : Number(p.lat);
      const lng = Array.isArray(p) ? Number(p[1]) : Number(p.lng);
      return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    };
    const toRad = (d) => d * Math.PI / 180;
    const hvDist = (a, b) => {
      const dLat = toRad(b.lat - a.lat);
      const dLng = toRad(b.lng - a.lng);
      const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
      return 2 * 6371008.8 * Math.asin(Math.sqrt(Math.min(1, s)));
    };
    const hvBrg = (a, b) => {
      const p1 = toRad(a.lat), p2 = toRad(b.lat), dl = toRad(b.lng - a.lng);
      const y = Math.sin(dl) * Math.cos(p2);
      const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
      return norm360(Math.atan2(y, x) * 180 / Math.PI);
    };

    if (pts.length >= 2) {
      let startIdx = 0;
      const pos = toPt(o.pos);
      if (pos) {
        let bestD = Infinity, bestIdx = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const p = toPt(pts[i]);
          if (!p) continue;
          const d = hvDist(pos, p);
          if (d < bestD) { bestD = d; bestIdx = i; }
        }
        if (bestD <= 120) startIdx = bestIdx;
      }

      const a = toPt(pts[startIdx]);
      if (a) {
        let b = null;
        for (let j = startIdx + 1; j < pts.length; j++) {
          const cand = toPt(pts[j]);
          if (!cand) continue;
          b = cand;
          if (hvDist(a, cand) >= 8) break;
        }
        if (b && hvDist(a, b) > 0.01) {
          return { headingDeg: Math.round(hvBrg(a, b) * 10) / 10, source: 'route' };
        }
      }
    }

    return { headingDeg: 0, source: 'fallback' };
  }

  /**
   * Resolves Car Navigation 2D / 3D camera & terrain settings.
   * Both modes maintain Heading-Up and lower-quarter positioning; 3D (pitch 62°) is default.
   */
  function resolveCarNavViewModeConfig(mode) {
    if (mode === '2d') {
      return {
        mode: '2d',
        nextMode: '3d',
        pitch: 0,
        paddingFraction: 0.52,
        startupZoom: 17.4,
        terrainEnabled: false,
        headingUp: true,
        label: '2D',
        title: 'Režim auto navigacije: 2D (dodirni za 3D)'
      };
    }
    return {
      mode: '3d',
      nextMode: '2d',
      pitch: 62,
      paddingFraction: 0.58,
      startupZoom: 17.9,
      terrainEnabled: true,
      headingUp: true,
      label: '3D',
      title: 'Režim auto navigacije: 3D (dodirni za 2D)'
    };
  }

  /**
   * Computes Car Navigation camera padding so the vehicle icon sits cleanly in the
   * lower quarter/fifth of the screen (~78–82% from top in 3D, ~76% in 2D) while
   * staying 35–50 px above any bottom navigation / HUD bar.
   */
  function computeCarNavPadding(opts) {
    const o = opts || {};
    const vh = Number.isFinite(Number(o.viewportHeight)) && Number(o.viewportHeight) > 0
      ? Number(o.viewportHeight)
      : 800;
    const is2d = o.viewMode === '2d';
    const frac = is2d ? 0.52 : 0.58;
    const desiredTop = Math.round(vh * frac);
    const bottomUiH = Number.isFinite(Number(o.bottomUiHeightPx)) && Number(o.bottomUiHeightPx) > 0
      ? Number(o.bottomUiHeightPx)
      : 0;
    const clearancePx = Number.isFinite(Number(o.clearancePx)) && Number(o.clearancePx) >= 0
      ? Number(o.clearancePx)
      : 44;
    // MapLibre projects center to y = (vh + padTop) / 2.
    // Keep vehicle arrow bottom edge (y + 18px) at least clearancePx above bottomUiH.
    const minBottomSpace = bottomUiH + clearancePx + 18;
    const maxSafeTop = Math.max(0, Math.round(vh - 2 * minBottomSpace));
    const top = Math.max(0, Math.min(desiredTop, maxSafeTop));
    return { top, bottom: 0, left: 0, right: 0 };
  }

  const CAR_SNAP_IN_M = 35;
  const CAR_SNAP_OUT_M = 40;
  const CAR_BEARING_LOCK_SPEED_MPS = 3 / 3.6; // 3 km/h stationary lock threshold

  /**
   * Signed shortest angular delta in [-180, 180] from fromDeg to toDeg.
   * Prevents 359° <-> 0° full-circle wraparound spin.
   */
  function shortestAngleDelta(fromDeg, toDeg) {
    const f = Number.isFinite(Number(fromDeg)) ? Number(fromDeg) : 0;
    const t = Number.isFinite(Number(toDeg)) ? Number(toDeg) : 0;
    return ((((t - f) % 360) + 540) % 360) - 180;
  }

  /**
   * Shortest-arc angle interpolation in [0, 360).
   */
  function lerpAngleDeg(fromDeg, toDeg, t) {
    const k = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
    const f = Number.isFinite(Number(fromDeg)) ? Number(fromDeg) : 0;
    const raw = f + shortestAngleDelta(f, toDeg) * k;
    return ((raw % 360) + 360) % 360;
  }

  /**
   * Heading-aware route snapping for active Car Navigation:
   * - Projects GPS position onto active route segments while penalizing opposite-lane
   *   and perpendicular overpass/intersection jumps based on travel heading & monotonic hintIdx.
   * - Hysteresis: snaps cleanly onto the road centerline within <= 35 m (holds until 40 m),
   *   and releases immediately to raw GPS + offRoute=true above > 40 m to trigger rerouting.
   * - Locks last valid road bearing when vehicle speed < 3 km/h (traffic light anti-spin).
   */
  function snapCarToRoute(opts) {
    const o = opts || {};
    const pos = o.pos;
    const pts = Array.isArray(o.routePts) ? o.routePts : [];
    const n = pts.length;
    const norm360 = (d) => ((Number(d) || 0) % 360 + 360) % 360;

    if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lng) || n < 2) {
      const fb = Number.isFinite(o.lastLockedBearingDeg) ? norm360(o.lastLockedBearingDeg) : (Number.isFinite(o.headingDeg) ? norm360(o.headingDeg) : 0);
      return {
        snapped: false, offRoute: false, idx: 0, t: 0, d: Infinity,
        pt: pos || { lat: 0, lng: 0 }, doneD: 0, remD: 0,
        segBearing: fb, displayPos: pos || { lat: 0, lng: 0 },
        displayBearing: fb, lockedBearing: fb, bearingLocked: false
      };
    }

    const toRad = (d) => d * Math.PI / 180;
    const ky = 111320;
    const kx = Math.cos(toRad(pos.lat)) * 111320;
    const cumD = o.cumD;
    const hintIdx = Number.isFinite(o.hintIdx) ? Math.max(0, Math.min(n - 2, Math.floor(o.hintIdx))) : null;
    const speedMps = (o.speedMps != null && Number.isFinite(Number(o.speedMps)) && Number(o.speedMps) >= 0) ? Number(o.speedMps) : null;
    const hasGpsHdg = o.headingDeg != null && Number.isFinite(Number(o.headingDeg)) && Number(o.headingDeg) >= 0;
    const hasLocked = o.lastLockedBearingDeg != null && Number.isFinite(Number(o.lastLockedBearingDeg));
    const refHeading = (hasGpsHdg && (speedMps == null || speedMps >= 1.2))
      ? norm360(o.headingDeg)
      : (hasLocked ? norm360(o.lastLockedBearingDeg) : null);

    const segBearingAt = (i) => {
      const a = pts[i];
      let b = pts[Math.min(n - 1, i + 1)];
      for (let k = i + 1; k < n; k++) {
        const cand = pts[k];
        const dx = (cand.lng - a.lng) * kx;
        const dy = (cand.lat - a.lat) * ky;
        b = cand;
        if (dx * dx + dy * dy >= 36) break; // >= 6m chord avoids noisy micro-vertex angles
      }
      const dx = (b.lng - a.lng) * kx;
      const dy = (b.lat - a.lat) * ky;
      if (dx * dx + dy * dy < 1e-6) return refHeading != null ? refHeading : 0;
      return norm360(Math.atan2(dx, dy) * 180 / Math.PI);
    };

    const scan = (i0, i1) => {
      let best = null;
      for (let i = i0; i <= i1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = (b.lng - a.lng) * kx;
        const dy = (b.lat - a.lat) * ky;
        const l2 = dx * dx + dy * dy;
        const px = (pos.lng - a.lng) * kx;
        const py = (pos.lat - a.lat) * ky;
        const u = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
        const qx = px - u * dx;
        const qy = py - u * dy;
        const d = Math.hypot(qx, qy);
        const sb = segBearingAt(i);

        let penalty = 0;
        if (refHeading != null) {
          const angDiff = Math.abs(shortestAngleDelta(refHeading, sb));
          if (angDiff > 95) {
            penalty = 45 + (angDiff - 95) * 0.6; // reject opposite lane / overpass return leg
          } else if (angDiff > 45) {
            penalty = (angDiff - 45) * 0.35; // slight cost for perpendicular cross-street
          }
        }
        if (hintIdx != null && i >= hintIdx && i <= hintIdx + 12) {
          penalty -= 4; // monotonic forward continuity on overlapping ramps/loops
        }

        const score = d + penalty;
        if (!best || score < best.score) {
          best = {
            idx: i,
            t: u,
            d,
            score,
            segBearing: sb,
            pt: { lat: a.lat + u * (b.lat - a.lat), lng: a.lng + u * (b.lng - a.lng) }
          };
        }
      }
      return best;
    };

    let res = hintIdx != null ? scan(Math.max(0, hintIdx - 4), Math.min(n - 2, hintIdx + 40)) : null;
    if (!res || res.d > 90) {
      const full = scan(0, n - 2);
      if (!res || (full && full.score + 20 < res.score)) res = full;
    }

    const totalD = cumD && cumD.length === n ? cumD[n - 1] : 0;
    const segLen = cumD && cumD.length === n && res.idx < n - 1 ? (cumD[res.idx + 1] - cumD[res.idx]) : 0;
    const doneD = cumD && cumD.length === n ? (cumD[res.idx] + res.t * segLen) : 0;
    const remD = Math.max(0, totalD - doneD);

    const snapLimit = o.prevSnapped ? CAR_SNAP_OUT_M : CAR_SNAP_IN_M;
    const snapped = res.d <= snapLimit;
    const offRoute = res.d > CAR_SNAP_OUT_M;
    const isStationary = speedMps != null && speedMps < CAR_BEARING_LOCK_SPEED_MPS;
    const bearingLocked = !!(isStationary && hasLocked);

    const displayPos = snapped ? res.pt : { lat: pos.lat, lng: pos.lng };
    let displayBearing;
    if (bearingLocked) {
      displayBearing = norm360(o.lastLockedBearingDeg);
    } else if (snapped) {
      displayBearing = res.segBearing;
    } else if (hasGpsHdg && (speedMps == null || speedMps >= CAR_BEARING_LOCK_SPEED_MPS)) {
      displayBearing = norm360(o.headingDeg);
    } else if (hasLocked) {
      displayBearing = norm360(o.lastLockedBearingDeg);
    } else {
      displayBearing = res.segBearing;
    }

    return {
      snapped,
      offRoute,
      idx: res.idx,
      t: res.t,
      d: res.d,
      pt: res.pt,
      doneD,
      remD,
      segBearing: Math.round(res.segBearing * 10) / 10,
      displayPos,
      displayBearing: Math.round(displayBearing * 10) / 10,
      lockedBearing: Math.round(displayBearing * 10) / 10,
      bearingLocked
    };
  }

  /**
   * Creates stateful 60 FPS Car Navigation camera & vehicle interpolator.
   * Drives center, shortest-arc bearing, zoom, 2D<->3D pitch, and paddingTop from a single
   * unified requestAnimationFrame loop without competing easeTo animations.
   */
  function createCarNavInterpolator(initial) {
    const o = initial || {};
    const norm360 = (d) => ((Number(d) || 0) % 360 + 360) % 360;
    const now = Number.isFinite(o.nowMs) ? o.nowMs : Date.now();
    const lat = Number.isFinite(o.lat) ? o.lat : 0;
    const lng = Number.isFinite(o.lng) ? o.lng : 0;
    const bearing = norm360(o.bearing || 0);
    const zoom = Number.isFinite(o.zoom) ? o.zoom : 17.9;
    const pitch = Number.isFinite(o.pitch) ? Math.max(0, Math.min(70, o.pitch)) : 62;
    const paddingTop = Number.isFinite(o.paddingTop) ? Math.max(0, o.paddingTop) : null;
    const tLat = Number.isFinite(o.targetLat) ? o.targetLat : lat;
    const tLng = Number.isFinite(o.targetLng) ? o.targetLng : lng;
    const tBearing = o.targetBearing != null && Number.isFinite(o.targetBearing) ? norm360(o.targetBearing) : bearing;
    const tZoom = Number.isFinite(o.targetZoom) ? o.targetZoom : zoom;
    const tPitch = Number.isFinite(o.targetPitch) ? Math.max(0, Math.min(70, o.targetPitch)) : pitch;
    const tPaddingTop = Number.isFinite(o.targetPaddingTop) ? Math.max(0, o.targetPaddingTop) : paddingTop;

    return {
      lat, lng, bearing, zoom, pitch, paddingTop,
      fromLat: lat, fromLng: lng,
      targetLat: tLat, targetLng: tLng,
      targetBearing: tBearing,
      targetZoom: tZoom,
      targetPitch: tPitch,
      targetPaddingTop: tPaddingTop,
      segStartMs: now,
      segDurationMs: Number.isFinite(o.segDurationMs) ? Math.max(1, o.segDurationMs) : 450,
      lastFrameMs: now,
      lastGpsMs: 0,
      lastSpeedMps: null,
      snapped: o.snapped !== false,
      lockedBearing: tBearing
    };
  }

  /**
   * Feeds a new 1 Hz (or variable rate) GPS fix into the 60 FPS car interpolator.
   * Bridges normal steps smoothly over the observed GPS interval; snaps cleanly if
   * emerging from a long tunnel with a sudden >150 m teleport jump.
   */
  function pushCarNavGpsTarget(state, target) {
    if (!state || !target) return state;
    const norm360 = (d) => ((Number(d) || 0) % 360 + 360) % 360;
    const now = Number.isFinite(target.nowMs) ? target.nowMs : Date.now();
    const toRad = (d) => d * Math.PI / 180;

    if (Number.isFinite(target.lat) && Number.isFinite(target.lng)) {
      const dLat = toRad(target.lat - state.lat);
      const dLng = toRad(target.lng - state.lng);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(state.lat)) * Math.cos(toRad(target.lat)) * Math.sin(dLng / 2) ** 2;
      const jumpM = 2 * 6371008.8 * Math.asin(Math.sqrt(Math.min(1, a)));

      if (jumpM > 150) {
        // Tunnel exit / huge GPS teleport: jump immediately instead of dragging slowly behind
        state.lat = target.lat;
        state.lng = target.lng;
        state.fromLat = target.lat;
        state.fromLng = target.lng;
        state.targetLat = target.lat;
        state.targetLng = target.lng;
        state.segStartMs = now;
        state.segDurationMs = 1;
      } else {
        const dtGps = state.lastGpsMs > 0 ? (now - state.lastGpsMs) : 950;
        const dur = Math.max(350, Math.min(1300, dtGps));
        state.fromLat = state.lat;
        state.fromLng = state.lng;
        state.targetLat = target.lat;
        state.targetLng = target.lng;
        state.segStartMs = now;
        state.segDurationMs = dur;
      }
    }

    if (target.bearing != null && Number.isFinite(target.bearing)) {
      state.targetBearing = norm360(target.bearing);
    }
    if (target.lockedBearing != null && Number.isFinite(target.lockedBearing)) {
      state.lockedBearing = norm360(target.lockedBearing);
    } else if (target.bearing != null && Number.isFinite(target.bearing)) {
      state.lockedBearing = norm360(target.bearing);
    }
    if (target.zoom != null && Number.isFinite(target.zoom)) {
      state.targetZoom = Math.max(14.0, Math.min(19.0, target.zoom));
    }
    if (target.snapped !== undefined) state.snapped = !!target.snapped;
    if (target.speedMps !== undefined) state.lastSpeedMps = target.speedMps;
    state.lastGpsMs = now;
    return state;
  }

  /**
   * Updates camera targets (e.g. 2D <-> 3D pitch/padding/zoom switch or manual pan resume)
   * inside the unified 60 FPS interpolator without starting competing easeTo animations.
   */
  function setCarNavInterpolatorTargets(state, patch) {
    if (!state || !patch) return state;
    const norm360 = (d) => ((Number(d) || 0) % 360 + 360) % 360;
    const now = Number.isFinite(patch.nowMs) ? patch.nowMs : Date.now();
    if (patch.syncCamera) {
      const sc = patch.syncCamera;
      if (Number.isFinite(sc.lat)) { state.lat = sc.lat; state.fromLat = sc.lat; }
      if (Number.isFinite(sc.lng)) { state.lng = sc.lng; state.fromLng = sc.lng; }
      if (Number.isFinite(sc.bearing)) state.bearing = norm360(sc.bearing);
      if (Number.isFinite(sc.zoom)) state.zoom = sc.zoom;
      if (Number.isFinite(sc.pitch)) state.pitch = Math.max(0, Math.min(70, sc.pitch));
      if (Number.isFinite(sc.paddingTop)) state.paddingTop = Math.max(0, sc.paddingTop);
      state.segStartMs = now;
      state.segDurationMs = 420;
      state.lastFrameMs = now;
    }
    if (Number.isFinite(patch.targetLat) && Number.isFinite(patch.targetLng)) {
      state.fromLat = state.lat;
      state.fromLng = state.lng;
      state.targetLat = patch.targetLat;
      state.targetLng = patch.targetLng;
      state.segStartMs = now;
      state.segDurationMs = Number.isFinite(patch.durationMs) ? Math.max(1, patch.durationMs) : 420;
    }
    if (patch.targetBearing != null && Number.isFinite(patch.targetBearing)) {
      state.targetBearing = norm360(patch.targetBearing);
    }
    if (patch.targetZoom != null && Number.isFinite(patch.targetZoom)) {
      state.targetZoom = Math.max(14.0, Math.min(19.0, patch.targetZoom));
    }
    if (patch.targetPitch != null && Number.isFinite(patch.targetPitch)) {
      state.targetPitch = Math.max(0, Math.min(70, patch.targetPitch));
    }
    if (patch.targetPaddingTop != null && Number.isFinite(patch.targetPaddingTop)) {
      state.targetPaddingTop = Math.max(0, patch.targetPaddingTop);
      if (state.paddingTop == null) state.paddingTop = state.targetPaddingTop;
    }
    return state;
  }

  /**
   * Advances the 60 FPS car interpolator by one animation frame.
   * - Position glides linearly over segDurationMs and clamps cleanly at target during tunnels.
   * - Bearing smoothly interpolates along shortest arc across 359° <-> 0° North.
   * - Zoom, 2D<->3D pitch, and paddingTop interpolate smoothly with frame-rate-independent damping.
   */
  function stepCarNavInterpolator(state, nowMs) {
    if (!state) return null;
    const norm360 = (d) => ((Number(d) || 0) % 360 + 360) % 360;
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const dtMs = Math.max(4, Math.min(500, now - (state.lastFrameMs || now)));

    // 1. Position: linear constant-speed glide, clamped at target (never blindly extrapolates in tunnels)
    const u = state.segDurationMs > 0
      ? Math.max(0, Math.min(1, (now - state.segStartMs) / state.segDurationMs))
      : 1;
    state.lat = state.fromLat + (state.targetLat - state.fromLat) * u;
    state.lng = state.fromLng + (state.targetLng - state.fromLng) * u;

    // 2. Bearing: shortest-arc exponential smoothing (never spins 359° across North)
    const bDelta = shortestAngleDelta(state.bearing, state.targetBearing);
    if (Math.abs(bDelta) < 0.03) {
      state.bearing = state.targetBearing;
    } else {
      const bAlpha = 1 - Math.exp(-dtMs / 180);
      state.bearing = norm360(state.bearing + bDelta * bAlpha);
    }

    // 3. Zoom: smooth exponential glide
    const zDelta = state.targetZoom - state.zoom;
    if (Math.abs(zDelta) < 0.002) {
      state.zoom = state.targetZoom;
    } else {
      const zAlpha = 1 - Math.exp(-dtMs / 240);
      state.zoom += zDelta * zAlpha;
    }

    // 4. Pitch: smooth 2D (0°) <-> 3D (62°) transition inside the same 60 FPS loop
    const pDelta = state.targetPitch - state.pitch;
    if (Math.abs(pDelta) < 0.12) {
      state.pitch = state.targetPitch;
    } else {
      const pAlpha = 1 - Math.exp(-dtMs / 115);
      state.pitch = Math.max(0, Math.min(70, state.pitch + pDelta * pAlpha));
    }

    // 5. Vertical camera padding (smooth 3D 0.58H <-> 2D 0.52H transition)
    let padSettled = true;
    if (state.targetPaddingTop != null && Number.isFinite(state.targetPaddingTop)) {
      if (state.paddingTop == null) state.paddingTop = state.targetPaddingTop;
      const padDelta = state.targetPaddingTop - state.paddingTop;
      if (Math.abs(padDelta) < 0.8) {
        state.paddingTop = state.targetPaddingTop;
      } else {
        const padAlpha = 1 - Math.exp(-dtMs / 115);
        state.paddingTop = Math.max(0, state.paddingTop + padDelta * padAlpha);
        padSettled = Math.abs(state.targetPaddingTop - state.paddingTop) < 1;
      }
    }

    state.lastFrameMs = now;
    const settled = u >= 1
      && Math.abs(shortestAngleDelta(state.bearing, state.targetBearing)) < 0.05
      && Math.abs(state.targetZoom - state.zoom) < 0.005
      && Math.abs(state.targetPitch - state.pitch) < 0.15
      && padSettled;

    return {
      lat: state.lat,
      lng: state.lng,
      bearing: state.bearing,
      zoom: state.zoom,
      pitch: state.pitch,
      paddingTop: state.paddingTop != null ? Math.round(state.paddingTop) : null,
      snapped: state.snapped,
      settled
    };
  }

  /**
   * Computes close-up speed-adaptive car-navigation target zoom from speed (km/h),
   * upcoming turn distance (m), and active viewMode ('3d' default or '2d'):
   *   < 25 km/h    -> 18.2 in 3D (17.6 in 2D) — urban / slow / turn < 150 m
   *   25 - 50 km/h -> 17.5 in 3D (17.0 in 2D) — city driving
   *   50 - 80 km/h -> 16.7 in 3D (16.2 in 2D) — regional road
   *   80 - 110 km/h -> 15.8 in 3D (15.3 in 2D) — expressway
   *   > 110 km/h   -> 15.0 in 3D (14.5 in 2D) — highway
   * Within 150 m of an upcoming turn or roundabout, smoothly zooms toward 18.2 (3D)
   * or 17.6 (2D), then returns cleanly to speed-based zoom after passing the maneuver.
   */
  function calcCarSpeedZoomTarget(speedKmh, nextTurnDistM, nextTurnType, viewMode) {
    const is2d = viewMode === '2d';
    const v = Math.max(0, Number.isFinite(speedKmh) ? speedKmh : 0);
    const knots = is2d
      ? [
          [0, 17.6],
          [25, 17.6],
          [38, 17.0],
          [50, 16.6],
          [65, 16.2],
          [80, 15.75],
          [95, 15.3],
          [110, 14.65],
          [120, 14.5]
        ]
      : [
          [0, 18.2],
          [25, 18.2],
          [38, 17.5],
          [50, 17.1],
          [65, 16.7],
          [80, 16.25],
          [95, 15.8],
          [110, 15.15],
          [120, 15.0]
        ];
    let z = knots[knots.length - 1][1];
    for (let i = 0; i < knots.length - 1; i++) {
      const [v0, z0] = knots[i];
      const [v1, z1] = knots[i + 1];
      if (v <= v1) {
        const t = v1 > v0 ? Math.max(0, Math.min(1, (v - v0) / (v1 - v0))) : 0;
        z = z0 + (z1 - z0) * t;
        break;
      }
    }

    // Approach zoom-in within 150 m of an upcoming turn or roundabout during car navigation
    if (Number.isFinite(nextTurnDistM) && nextTurnDistM >= 0 && nextTurnDistM <= 150) {
      const isTight = nextTurnType === 'roundabout' || nextTurnType === 'uturn' || nextTurnType === 'sharp-left' || nextTurnType === 'sharp-right';
      const closeZ = is2d ? (isTight ? 17.75 : 17.6) : (isTight ? 18.35 : 18.2);
      const blend = nextTurnDistM <= 60 ? 1 : (150 - nextTurnDistM) / (150 - 60);
      const turnZ = z + (closeZ - z) * Math.max(0, Math.min(1, blend));
      if (turnZ > z) z = turnZ;
    }

    const minZ = is2d ? 14.4 : 14.9;
    const maxZ = is2d ? 17.8 : 18.4;
    return Math.round(Math.max(minZ, Math.min(maxZ, z)) * 100) / 100;
  }

  /**
   * Stateful, anti-jitter speed & turn-by-turn auto-zoom controller for car driving.
   * - Active during car navigation (profile === 'car') OR free driving at >= 18 km/h
   *   (with 20s stop grace so red lights keep car-zoom smoothly engaged).
   * - Never interferes with hiking/foot routes, active recording, calibration, tools,
   *   unlocked panning, or manual user pan/zoom (respects manualPauseUntil).
   * - Smooths GPS speed via time-aware exponential low-pass filter (3.8s accel / 2.2s brake),
   *   applies directional reversal hysteresis + deadband + cooldown so 49 <-> 51 km/h jitter
   *   never oscillates zoom, and handles lost GPS speed (speed === null) without snapping.
   */
  function stepCarAutoZoom(prevState, input) {
    const st = Object.assign({
      smoothKmh: null,
      lastSpeedMs: 0,
      drivingActive: false,
      lastDriveMs: 0,
      lastZoomMs: 0,
      lastZoomDir: 0,
      prevLat: null,
      prevLng: null,
      prevMs: 0
    }, prevState || {});

    const inp = input || {};
    const now = Number.isFinite(inp.nowMs) ? inp.nowMs : Date.now();
    const curZ = Number.isFinite(inp.currentZoom) ? inp.currentZoom : 15;
    const accM = Number.isFinite(inp.accuracyM) ? inp.accuracyM : 15;

    // Estimate raw speed (km/h) from GPS speed or consecutive accurate points
    let rawKmh = null;
    if (inp.speedMps != null && Number.isFinite(inp.speedMps) && inp.speedMps >= 0 && accM <= 45) {
      rawKmh = inp.speedMps * 3.6;
    } else if (
      Number.isFinite(inp.lat) && Number.isFinite(inp.lng) &&
      Number.isFinite(st.prevLat) && Number.isFinite(st.prevLng) &&
      st.prevMs > 0 && accM <= 25
    ) {
      const dtS = (now - st.prevMs) / 1000;
      if (dtS >= 0.5 && dtS <= 5) {
        const toRad = d => d * Math.PI / 180;
        const dLat = toRad(inp.lat - st.prevLat);
        const dLng = toRad(inp.lng - st.prevLng);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(st.prevLat)) * Math.cos(toRad(inp.lat)) * Math.sin(dLng / 2) ** 2;
        const dm = 2 * 6371008.8 * Math.asin(Math.sqrt(Math.min(1, a)));
        rawKmh = (dm / dtS) * 3.6;
      }
    }

    if (Number.isFinite(inp.lat) && Number.isFinite(inp.lng)) {
      st.prevLat = inp.lat;
      st.prevLng = inp.lng;
      st.prevMs = now;
    }

    if (rawKmh != null && rawKmh <= 220) {
      if (st.smoothKmh == null) {
        st.smoothKmh = rawKmh;
      } else {
        // Time-aware exponential low-pass filter (~3.8s accel, ~2.2s braking)
        const dtS = st.lastSpeedMs > 0 ? Math.max(0.25, Math.min(5, (now - st.lastSpeedMs) / 1000)) : 1.0;
        const tau = rawKmh < st.smoothKmh ? 2.2 : 3.8;
        const alpha = 1 - Math.exp(-dtS / tau);
        st.smoothKmh = st.smoothKmh + alpha * (rawKmh - st.smoothKmh);
      }
      st.lastSpeedMs = now;
    }

    const hasRecentSpeed = st.smoothKmh != null && (st.lastSpeedMs === 0 || (now - st.lastSpeedMs) <= 8000);
    const speedKmh = st.smoothKmh != null ? st.smoothKmh : null;
    const isCarNav = !!inp.navActive && inp.navProfile === 'car';
    const isNonCarNav = !!inp.navActive && inp.navProfile !== 'car';
    const isHikingRec = !!inp.recActive && !isCarNav;

    if (isCarNav) {
      st.drivingActive = true;
      st.lastDriveMs = now;
    } else if (!isNonCarNav && !isHikingRec) {
      if (speedKmh != null && speedKmh >= 18) {
        st.drivingActive = true;
        st.lastDriveMs = now;
      } else if (st.drivingActive && (now - st.lastDriveMs) > 20000) {
        st.drivingActive = false;
      }
    } else {
      st.drivingActive = false;
    }

    const eligible = !!inp.enabled
      && !!inp.locLock
      && !inp.calOn
      && !inp.toolActive
      && st.drivingActive
      && !(Number.isFinite(inp.manualPauseUntil) && now < inp.manualPauseUntil);

    const turnDist = isCarNav && Number.isFinite(inp.nextTurnDistM) ? inp.nextTurnDistM : null;
    const imminentTurn = turnDist != null && turnDist >= 0 && turnDist <= 150;
    const viewMode = inp.viewMode === '2d' ? '2d' : '3d';
    const targetZoom = hasRecentSpeed || imminentTurn
      ? calcCarSpeedZoomTarget(speedKmh != null ? speedKmh : 0, turnDist, isCarNav ? inp.nextTurnType : null, viewMode)
      : curZ;

    if (!eligible) {
      return { nextState: st, zoom: null, targetZoom, speedKmh: speedKmh != null ? speedKmh : 0, active: false };
    }

    // If GPS speed is missing/stale and no turn is imminent, hold current zoom steadily
    if (!hasRecentSpeed && !imminentTurn) {
      return { nextState: st, zoom: null, targetZoom: curZ, speedKmh: speedKmh != null ? speedKmh : 0, active: true };
    }

    const diff = targetZoom - curZ;
    const absDiff = Math.abs(diff);
    const imminentZoomIn = imminentTurn && diff > 0;
    const dir = Math.sign(diff);
    const isReversal = st.lastZoomDir !== 0 && dir !== 0 && dir !== st.lastZoomDir;
    const deadband = imminentZoomIn ? 0.2 : (isReversal ? 0.45 : 0.35);
    const cooldownMs = imminentZoomIn ? 1200 : 2200;

    if (absDiff < deadband || (st.lastZoomMs > 0 && (now - st.lastZoomMs) < cooldownMs)) {
      return { nextState: st, zoom: null, targetZoom, speedKmh: speedKmh != null ? speedKmh : 0, active: true };
    }

    const maxStep = 0.8;
    const stepped = Math.abs(diff) > maxStep ? curZ + dir * maxStep : targetZoom;
    const nextZoom = Math.round(Math.max(13.5, Math.min(17.5, stepped)) * 100) / 100;
    st.lastZoomMs = now;
    st.lastZoomDir = dir;

    return { nextState: st, zoom: nextZoom, targetZoom, speedKmh: speedKmh != null ? speedKmh : 0, active: true };
  }

  /**
   * Adaptive local-first search plan for OSM category queries.
   * Dense urban POIs (parking, fuel, pharmacy, food, lodging, shops) search a tight local ring
   * first so low-ID distant results never crowd out nearby city POIs.
   */
  function getCategorySearchPlan(cats) {
    const list = Array.isArray(cats) ? cats : [];
    const first = list[0] || ['', ''];
    const k = String(first[0] || '');
    const v = String(first[1] || '');
    const firstVal = v.split('|')[0] || '';
    const isParking = k === 'amenity' && firstVal === 'parking';
    const isHospital = k === 'amenity' && /hospital|clinic/.test(v);
    const isLodging = k === 'tourism' && /hotel|guest_house|hostel|motel|chalet|apartment/.test(v);
    const isLake = k === 'natural' && firstVal === 'water';
    const isSpring = (k === 'natural' && firstVal === 'spring') || (k === 'amenity' && firstVal === 'drinking_water');
    const isPeak = k === 'natural' && firstVal === 'peak';
    const isHut = (k === 'tourism' && /alpine_hut|wilderness_hut/.test(v)) || (k === 'amenity' && firstVal === 'shelter');
    const isWaterfall = k === 'waterway' && firstVal === 'waterfall';
    const isViewpoint = k === 'tourism' && firstVal === 'viewpoint';
    const isCamp = k === 'tourism' && firstVal === 'camp_site';
    const isDense = isParking || (k === 'amenity' && /fuel|pharmacy|atm|restaurant|cafe|fast_food/.test(v)) || (k === 'shop');

    if (isParking) {
      return { ringsM: [4000, 15000], nomTag: '[amenity=parking]', nomBoxDeg: 0.06, expandBoxDeg: 0.18, limit: 150, isDense: true, isLake: false, isParking: true };
    }
    if (isHospital) {
      return { ringsM: [8000, 35000], nomTag: '[amenity=hospital]', nomBoxDeg: 0.12, expandBoxDeg: 0.35, limit: 120, isDense: true, isLake: false, isParking: false };
    }
    if (isLodging) {
      return { ringsM: [6000, 25000], nomTag: '[tourism=hotel]', nomBoxDeg: 0.09, expandBoxDeg: 0.25, limit: 120, isDense: true, isLake: false, isParking: false };
    }
    if (isDense) {
      return { ringsM: [5000, 20000], nomTag: firstVal ? '[' + k + '=' + firstVal + ']' : '', nomBoxDeg: 0.07, expandBoxDeg: 0.22, limit: 120, isDense: true, isLake: false, isParking: false };
    }
    if (isLake) {
      return { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, nomTag: '[water=lake]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 300, minCount: 18, sparseMin: 5, isDense: false, isLake: true, isParking: false };
    }
    if (isWaterfall) {
      return { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, nomTag: '[waterway=waterfall]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 300, minCount: 15, sparseMin: 5, isDense: false, isLake: false, isParking: false };
    }
    if (isViewpoint) {
      return { ringsM: [8000, 25000, 50000], targetRadiusM: 25000, nomTag: '[tourism=viewpoint]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 350, minCount: 20, sparseMin: 5, isDense: false, isLake: false, isParking: false };
    }
    if (isCamp) {
      return { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, nomTag: '[tourism=camp_site]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 300, minCount: 18, sparseMin: 5, isDense: false, isLake: false, isParking: false };
    }
    if (isSpring) {
      return { ringsM: [6000, 25000, 50000], targetRadiusM: 25000, nomTag: '[natural=spring]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 350, minCount: 20, sparseMin: 5, isDense: false, isLake: false, isParking: false };
    }
    if (isPeak) {
      return { ringsM: [8000, 25000, 55000], targetRadiusM: 25000, nomTag: '[natural=peak]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 400, minCount: 25, sparseMin: 5, requireName: true, allowEleFallback: true, isDense: false, isLake: false, isParking: false };
    }
    if (isHut) {
      return { ringsM: [8000, 25000, 60000], targetRadiusM: 25000, nomTag: '[tourism=alpine_hut]', nomBoxDeg: 0.12, expandBoxDeg: 0.25, limit: 300, minCount: 18, sparseMin: 5, isDense: false, isLake: false, isParking: false };
    }
    return {
      ringsM: [8000, 25000, 55000],
      targetRadiusM: 25000,
      nomTag: k && firstVal ? '[' + k + '=' + firstVal + ']' : '',
      nomBoxDeg: 0.12,
      expandBoxDeg: 0.25,
      limit: 250,
      minCount: 18,
      sparseMin: 5,
      isDense: false,
      isLake: false,
      isParking: false
    };
  }

  /**
   * Chooses whether proximity search centers on GPS (mePt) or the current map
   * center (mapCenterPt). If user panned more than 5 km away from GPS and
   * locLock is off, searches around where they are looking on the map.
   */
  function resolveSearchRefPoint(mePt, mapCenterPt, locLock) {
    const hasMe = !!(mePt && Number.isFinite(mePt.lat) && Number.isFinite(mePt.lng));
    const hasMap = !!(mapCenterPt && Number.isFinite(mapCenterPt.lat) && Number.isFinite(mapCenterPt.lng));
    if (!hasMe) return { pt: hasMap ? mapCenterPt : null, source: 'map' };
    if (!hasMap || locLock) return { pt: mePt, source: 'me' };
    const toRad = d => d * Math.PI / 180;
    const dLat = toRad(mapCenterPt.lat - mePt.lat);
    const dLng = toRad(mapCenterPt.lng - mePt.lng);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(mePt.lat)) * Math.cos(toRad(mapCenterPt.lat)) * Math.sin(dLng / 2) ** 2;
    const distM = 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
    if (distM <= 5000) return { pt: mePt, source: 'me' };
    return { pt: mapCenterPt, source: 'map' };
  }

  /**
   * Builds a spatial deduplication key for search results.
   * Unnamed/generic POIs (e.g. "Parkiralište", "Izvor") use ~35 m precision so
   * distinct nearby parking lots in a town are never collapsed into one entry.
   */
  function buildSearchDedupKey(normName, lat, lng, isGeneric) {
    if (isGeneric) {
      return normName + '|' + Math.round(lat * 3000) + ':' + Math.round(lng * 3000);
    }
    return normName + '|' + Number(lat).toFixed(3) + ':' + Number(lng).toFixed(3);
  }

  /**
   * Parses offline coordinate queries in decimal, geo: URI, hemisphere decimal,
   * degrees + decimal minutes (DM), or degrees-minutes-seconds (DMS) formats.
   */
  function parseCoordinateQuery(raw) {
    if (typeof raw !== 'string') return null;
    let s = raw.trim();
    if (!s) return null;
    if (/^geo:/i.test(s)) {
      s = s.replace(/^geo:/i, '').split(/[?;]/)[0].trim();
    }

    const build = (lat, lng) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
      return { lat, lng, formatted: lat.toFixed(5) + ', ' + lng.toFixed(5) };
    };

    // 1. Plain decimal: "44.2034, 17.9077" or "44.2034 17.9077"
    const dec = s.match(/^([+-]?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*([+-]?\d{1,3}(?:\.\d+)?)$/);
    if (dec) return build(parseFloat(dec[1]), parseFloat(dec[2]));

    // 2. Hemisphere decimal: "44.2034°N 17.9077°E" or "N44.2034 E17.9077"
    const hemiTail = s.match(/^(\d{1,2}(?:\.\d+)?)\s*°?\s*([NSns])\s*[,;\s]\s*(\d{1,3}(?:\.\d+)?)\s*°?\s*([EWew])$/);
    if (hemiTail) {
      const lat = parseFloat(hemiTail[1]) * (/s/i.test(hemiTail[2]) ? -1 : 1);
      const lng = parseFloat(hemiTail[3]) * (/w/i.test(hemiTail[4]) ? -1 : 1);
      return build(lat, lng);
    }
    const hemiLead = s.match(/^([NSns])\s*(\d{1,2}(?:\.\d+)?)\s*°?\s*[,;\s]\s*([EWew])\s*(\d{1,3}(?:\.\d+)?)\s*°?$/);
    if (hemiLead) {
      const lat = parseFloat(hemiLead[2]) * (/s/i.test(hemiLead[1]) ? -1 : 1);
      const lng = parseFloat(hemiLead[4]) * (/w/i.test(hemiLead[3]) ? -1 : 1);
      return build(lat, lng);
    }

    // 3. DMS / DM with optional seconds and N/S E/W (trailing or leading)
    const dmsPart = (str, isLat) => {
      const m = str.trim().match(
        /^(?:([NSEWnsew])\s*)?(\d{1,3})\s*[°d:\s]\s*(\d{1,2}(?:\.\d+)?)\s*(?:['′m:\s]\s*(?:(\d{1,2}(?:\.\d+)?)\s*(?:"|″|''|s)?)?)?\s*([NSEWnsew])?$/
      );
      if (!m) return null;
      const hemi = (m[1] || m[5] || '').toUpperCase();
      if (isLat && hemi && hemi !== 'N' && hemi !== 'S') return null;
      if (!isLat && hemi && hemi !== 'E' && hemi !== 'W') return null;
      const deg = parseFloat(m[2]);
      const min = parseFloat(m[3]);
      const sec = m[4] != null ? parseFloat(m[4]) : 0;
      if (!Number.isFinite(deg) || !Number.isFinite(min) || !Number.isFinite(sec)) return null;
      if (min >= 60 || sec >= 60) return null;
      let val = deg + min / 60 + sec / 3600;
      if (hemi === 'S' || hemi === 'W') val = -val;
      return val;
    };

    const splitPair = s.match(/^(.+?[NSns]|.+?["″'′])\s*[,;\s]+\s*(.+)$/);
    if (splitPair && /[°'′"″NSEWnsew]/.test(s)) {
      const lat = dmsPart(splitPair[1], true);
      const lng = dmsPart(splitPair[2], false);
      if (lat != null && lng != null) return build(lat, lng);
    }
    return null;
  }

  /**
   * Parses and strictly validates geographic coordinates into numeric MapLibre [lon, lat] order.
   * Accepts { lat, lng }, { lat, lon }, { latitude, longitude }, or [lat, lng] (numbers or numeric strings).
   * Rejects non-finite values or out-of-range coordinates (lat outside [-90, 90] or lon outside [-180, 180]).
   */
  function parseSafeSearchCoord(input) {
    if (input == null) return null;
    let rawLat, rawLon;
    if (Array.isArray(input)) {
      if (input.length < 2) return null;
      rawLat = input[0];
      rawLon = input[1];
    } else if (typeof input === 'object') {
      rawLat = input.lat !== undefined ? input.lat : input.latitude;
      rawLon = input.lng !== undefined ? input.lng : (input.lon !== undefined ? input.lon : input.longitude);
    } else {
      return null;
    }
    if (rawLat == null || rawLon == null || typeof rawLat === 'boolean' || typeof rawLon === 'boolean') {
      return null;
    }
    const lat = typeof rawLat === 'number' ? rawLat : parseFloat(String(rawLat).trim());
    const lon = typeof rawLon === 'number' ? rawLon : parseFloat(String(rawLon).trim());
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    return { lat, lng: lon, lon, lngLat: [lon, lat] };
  }

  /**
   * Parses and strictly validates a GeoJSON [lon, lat] coordinate tuple (e.g. Photon API geometry.coordinates).
   */
  function parseGeoJsonLonLat(coords) {
    if (!Array.isArray(coords) || coords.length < 2) return null;
    return parseSafeSearchCoord({ lat: coords[1], lon: coords[0] });
  }

  /**
   * Fast O(n) Damerau-Levenshtein <= 1 check for single-typo tolerance
   * (1 insertion, 1 deletion, 1 substitution, or 1 adjacent transposition).
   */
  function isEditDistanceOne(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    if (a === b) return true;
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    if (la === lb) {
      let diff = -1;
      for (let i = 0; i < la; i++) {
        if (a[i] !== b[i]) {
          if (diff === -1) {
            diff = i;
          } else {
            // Check single adjacent transposition
            if (i === diff + 1 && a[diff] === b[i] && a[i] === b[diff]) {
              for (let j = i + 1; j < la; j++) {
                if (a[j] !== b[j]) return false;
              }
              return true;
            }
            return false;
          }
        }
      }
      return diff !== -1;
    }
    // Insertion / deletion of 1 char
    const sh = la < lb ? a : b;
    const lg = la < lb ? b : a;
    let i = 0, j = 0, skipped = false;
    while (i < sh.length && j < lg.length) {
      if (sh[i] === lg[j]) {
        i++;
        j++;
      } else {
        if (skipped) return false;
        skipped = true;
        j++;
      }
    }
    return true;
  }

  const OUTDOOR_KINDS = new Set([
    'peak', 'alpine_hut', 'wilderness_hut', 'shelter', 'lake', 'water', 'reservoir',
    'waterfall', 'spring', 'drinking_water', 'cave_entrance', 'viewpoint', 'saddle',
    'ridge', 'mountain_range', 'massif', 'mountain_pass', 'camp_site', 'volcano'
  ]);
  const MAJOR_PLACE_KINDS = new Set(['city', 'town']);
  const MINOR_PLACE_KINDS = new Set(['village', 'hamlet', 'locality', 'suburb', 'neighbourhood']);
  const STREET_KINDS = new Set([
    'residential', 'tertiary', 'secondary', 'primary', 'trunk', 'unclassified',
    'service', 'living_street', 'pedestrian', 'road', 'highway', 'footway', 'path', 'track', 'cycleway'
  ]);
  const BROAD_DEDUP_KINDS = new Set([
    'mountain_range', 'massif', 'region', 'protected_area', 'administrative', 'county',
    'state', 'city', 'town', 'village', 'locality', 'peak', 'water', 'lake', 'reservoir'
  ]);

  /**
   * Computes a deterministic relevance score for a single search candidate.
   * Balances lexical precision, 1-edit typo resilience, outdoor/settlement importance,
   * user saved markers, and smooth geographic proximity.
   */
  function scoreSearchResult(item, opts) {
    const o = opts || {};
    const toks = Array.isArray(o.toks) ? o.toks : [];
    const pureCat = !!o.pureCat;
    const hasAnchor = !!o.hasAnchor;
    const distM = Number.isFinite(item.distM) ? Math.max(0, item.distM) : 0;
    const anchorDistM = Number.isFinite(item.anchorDistM) ? Math.max(0, item.anchorDistM) : null;

    if (pureCat) {
      return { score: -distM, matchedCount: 1, nameMatchedCount: 1 };
    }
    if (hasAnchor && anchorDistM != null) {
      return {
        score: 260 - Math.log10(1 + anchorDistM / 400) * 28 + (item.isGeneric ? 0 : 4),
        matchedCount: toks.length || 1,
        nameMatchedCount: toks.length || 1
      };
    }

    const normName = String(item.normName || '');
    const normWords = Array.isArray(item.normWords)
      ? item.normWords
      : normName.split(/[^a-z0-9]+/).filter(Boolean);
    const normSub = String(item.normSub || '');
    const subWords = normSub.split(/[^a-z0-9]+/).filter(Boolean);
    const kind = String(item.kind || '').toLowerCase();

    let score = 0;
    let matchedCount = 0;
    let nameMatchedCount = 0;

    if (toks.length) {
      const qJoin = toks.join(' ');
      if (normName === qJoin) {
        score += 120;
      } else if (normName.startsWith(qJoin + ' ') || normName.startsWith(qJoin + '(')) {
        score += 70;
      } else if (normName.startsWith(qJoin) && qJoin.length >= 4) {
        score += 24;
      }

      for (let i = 0; i < toks.length; i++) {
        const t = toks[i];
        if (!t) continue;
        let hitName = false;
        if (normWords.includes(t)) {
          score += 44;
          hitName = true;
        } else if (normWords.some(w => w.startsWith(t))) {
          score += 28;
          hitName = true;
        } else if (normName.includes(t)) {
          score += 15;
          hitName = true;
        } else if (t.length >= 5 && normWords.some(w => Math.abs(w.length - t.length) <= 1 && isEditDistanceOne(t, w))) {
          score += 20;
          hitName = true;
        }

        if (hitName) {
          matchedCount++;
          nameMatchedCount++;
        } else if (subWords.includes(t) || subWords.some(w => w.startsWith(t)) || normSub.includes(t)) {
          score += 7;
          matchedCount++;
        }
      }

      if (matchedCount === 0) {
        return { score: 0, matchedCount: 0, nameMatchedCount: 0 };
      }
      if (matchedCount === toks.length && toks.length > 1) score += 32;
      if (nameMatchedCount === toks.length) score += 20;
    }

    if (nameMatchedCount > 0 || !toks.length) {
      if (item.isMarker) score += 24;
      if (OUTDOOR_KINDS.has(kind)) score += 16;
      else if (MAJOR_PLACE_KINDS.has(kind)) score += 18;
      else if (MINOR_PLACE_KINDS.has(kind)) score += 6;
      else if (STREET_KINDS.has(kind)) score -= 14;
      if (item.isPopular) score += 10;
    }

    // Smooth proximity bonus (~+14 at 0 km, +8 at 15 km, +5 at 60 km, +2 at 250 km)
    score += Math.max(0, 14 - Math.log10(1 + distM / 1000) * 5.2);
    return { score, matchedCount, nameMatchedCount };
  }

  function haversineApproxM(lat1, lng1, lat2, lng2) {
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  /**
   * Deduplicates (fine ~35 m for generic POIs, ~110 m for named POIs, ~3.5 km for
   * duplicate broad regions/settlements with identical names), scores, filters noise,
   * and returns the top ranked search results.
   */
  function rankAndDedupeSearchResults(items, opts) {
    const o = opts || {};
    const toks = Array.isArray(o.toks) ? o.toks : [];
    const pureCat = !!o.pureCat;
    const hasAnchor = !!o.hasAnchor;
    const limit = Number(o.limit) > 0 ? Number(o.limit) : 25;

    const scored = [];
    for (let i = 0; i < (items || []).length; i++) {
      const it = items[i];
      if (!it || !it.name || !Number.isFinite(it.lat) || !Number.isFinite(it.lng)) continue;
      const sc = scoreSearchResult(it, { toks, pureCat, hasAnchor });
      scored.push({
        item: it,
        score: sc.score,
        matchedCount: sc.matchedCount,
        distM: Number.isFinite(it.distM) ? it.distM : 0,
        anchorDistM: Number.isFinite(it.anchorDistM) ? it.anchorDistM : null
      });
    }

    // Fine spatial dedup first
    const byKey = new Map();
    for (let i = 0; i < scored.length; i++) {
      const cur = scored[i];
      const it = cur.item;
      const nn = String(it.normName || '');
      const k = buildSearchDedupKey(nn, it.lat, it.lng, !!it.isGeneric);
      const prev = byKey.get(k);
      if (!prev) {
        byKey.set(k, cur);
      } else {
        const curBetter =
          (cur.anchorDistM != null && prev.anchorDistM == null) ||
          (!!it.isMarker && !prev.item.isMarker) ||
          (!it.isGeneric && prev.item.isGeneric) ||
          (cur.score > prev.score + 0.5) ||
          (Math.abs(cur.score - prev.score) <= 0.5 && String(it.sub || '').length > String(prev.item.sub || '').length);
        if (curBetter) byKey.set(k, cur);
      }
    }

    let list = [...byKey.values()];

    // Sort preliminary order so best candidate survives broad same-name dedup
    const cmp = (a, b) => {
      if (pureCat) return a.distM - b.distM;
      if (hasAnchor) {
        const aHas = a.anchorDistM != null ? 1 : 0;
        const bHas = b.anchorDistM != null ? 1 : 0;
        if (aHas !== bHas) return bHas - aHas;
        if (aHas && bHas) return a.anchorDistM - b.anchorDistM;
      }
      if (Math.abs(b.score - a.score) > 0.01) return b.score - a.score;
      return a.distM - b.distM;
    };
    list.sort(cmp);

    // Broad same-name dedup (~15 km for mountain ranges/regions, ~3.5 km for peaks/settlements)
    const MASSIF_KINDS = new Set(['mountain_range', 'massif', 'region', 'protected_area', 'administrative', 'county', 'state']);
    const kept = [];
    for (let i = 0; i < list.length; i++) {
      const cur = list[i];
      const it = cur.item;
      const nn = String(it.normName || '');
      const kind = String(it.kind || '').toLowerCase();
      let dup = false;
      if (!it.isGeneric && !it.isMarker && nn) {
        for (let j = 0; j < kept.length; j++) {
          const prev = kept[j].item;
          if (prev.normName !== nn || prev.isGeneric) continue;
          const prevKind = String(prev.kind || '').toLowerCase();
          if (BROAD_DEDUP_KINDS.has(kind) || BROAD_DEDUP_KINDS.has(prevKind)) {
            const maxDupM = (MASSIF_KINDS.has(kind) || MASSIF_KINDS.has(prevKind)) ? 15000 : 3500;
            if (haversineApproxM(it.lat, it.lng, prev.lat, prev.lng) < maxDupM) {
              dup = true;
              break;
            }
          }
        }
      }
      if (!dup) kept.push(cur);
    }

    let out = toks.length && !pureCat ? kept.filter(r => r.matchedCount > 0 || r.anchorDistM != null) : kept;
    if (!out.length) out = kept;
    return out.slice(0, limit).map(r => r.item);
  }

  /**
   * Returns true whenever a query combines a POI category (e.g. parking, dom, izvor)
   * with a place name (e.g. Zenica, Vlašić), regardless of initial Overpass status.
   */
  function shouldRunComboAnchorSearch(cats, toks) {
    return Array.isArray(cats) && cats.length > 0 && Array.isArray(toks) && toks.length > 0;
  }

  /**
   * Computes destination coordinate from (latDeg, lngDeg) moving distM meters along bearingDeg.
   */
  function destinationPoint(latDeg, lngDeg, distM, bearingDeg) {
    const R = 6371008.8;
    const d = (Number(distM) || 0) / R;
    const brg = ((Number(bearingDeg) || 0) * Math.PI) / 180;
    const lat1 = (Number(latDeg) * Math.PI) / 180;
    const lng1 = (Number(lngDeg) * Math.PI) / 180;
    const sinLat1 = Math.sin(lat1), cosLat1 = Math.cos(lat1);
    const sinD = Math.sin(d), cosD = Math.cos(d);
    const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat1 * cosD + cosLat1 * sinD * Math.cos(brg))));
    const lng2 = lng1 + Math.atan2(Math.sin(brg) * sinD * cosLat1, cosD - sinLat1 * Math.sin(lat2));
    return { lat: (lat2 * 180) / Math.PI, lng: (lng2 * 180) / Math.PI };
  }

  /**
   * Generates adaptive SVG geometry for a cartographic compass protractor
   * around a radius circle of pixel radius `pxRadius`.
   * Automatically scales tick/label density by zoom so marks never collide.
   */
  function buildProtractorSpec(pxRadius, opts) {
    const r = Number(pxRadius);
    if (!Number.isFinite(r) || r < 14 || r > 1400) return null;
    const o = opts || {};

    let tier = 'full';
    let tickStepDeg = 5;
    let showDegrees = true;
    let showIntercardinals = true;
    let showHalfRing = true;
    let showAxes = true;
    let padPx = 44;

    if (r < 34) {
      tier = 'minimal';
      tickStepDeg = 90;
      showDegrees = false;
      showIntercardinals = false;
      showHalfRing = false;
      showAxes = false;
      padPx = 24;
    } else if (r < 70) {
      tier = 'compact';
      tickStepDeg = 30;
      showDegrees = false;
      showIntercardinals = false;
      showHalfRing = false;
      showAxes = true;
      padPx = 30;
    } else if (r < 115) {
      tier = 'medium';
      tickStepDeg = 10;
      showDegrees = true;
      showIntercardinals = false;
      showHalfRing = true;
      showAxes = true;
      padPx = 39;
    }

    const cx = Math.ceil(r + padPx);
    const cy = cx;
    const size = cx * 2;
    const ptAt = (radLen, deg) => {
      const a = (deg * Math.PI) / 180;
      return { x: +(cx + radLen * Math.sin(a)).toFixed(2), y: +(cy - radLen * Math.cos(a)).toFixed(2) };
    };

    const ticks = [];
    for (let deg = 0; deg < 360; deg += tickStepDeg) {
      let kind = 'minor';
      let inner = r - 3.5;
      let outer = r + 0.5;
      if (deg % 90 === 0) {
        kind = 'cardinal';
        inner = r - (r < 50 ? 6 : 10);
        outer = r + 4;
      } else if (deg % 30 === 0) {
        kind = 'major';
        inner = r - (r < 50 ? 5 : 7.5);
        outer = r + 3;
      } else if (deg % 10 === 0) {
        kind = 'mid';
        inner = r - 5.5;
        outer = r + 1.5;
      }
      const p1 = ptAt(inner, deg);
      const p2 = ptAt(outer, deg);
      ticks.push({ deg, kind, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
    }

    const labels = [];
    const cardinals = [
      { deg: 0, text: 'N', kind: 'north' },
      { deg: 90, text: 'E', kind: 'cardinal' },
      { deg: 180, text: 'S', kind: 'cardinal' },
      { deg: 270, text: 'W', kind: 'cardinal' }
    ];
    const cardDist = r + (tier === 'minimal' ? 13 : 20);
    for (let i = 0; i < cardinals.length; i++) {
      const c = cardinals[i];
      if (tier === 'minimal' && c.deg !== 0) continue;
      const p = ptAt(cardDist, c.deg);
      labels.push({ deg: c.deg, text: c.text, kind: c.kind, x: p.x, y: p.y });
    }

    if (showDegrees) {
      const degDist = r + (tier === 'medium' ? 19 : 23);
      for (let deg = 30; deg < 360; deg += 30) {
        if (deg % 90 === 0) continue;
        const p = ptAt(degDist, deg);
        labels.push({ deg, text: deg + '°', kind: 'degree', x: p.x, y: p.y });
      }
    }

    if (showIntercardinals) {
      const inter = [
        { deg: 45, text: 'NE' },
        { deg: 135, text: 'SE' },
        { deg: 225, text: 'SW' },
        { deg: 315, text: 'NW' }
      ];
      const interDist = r - 19;
      for (let i = 0; i < inter.length; i++) {
        const p = ptAt(interDist, inter[i].deg);
        labels.push({ deg: inter[i].deg, text: inter[i].text, kind: 'intercardinal', x: p.x, y: p.y });
      }
    }

    // Crisp North pointer triangle sitting on outer rim at 0°
    const nTip = ptAt(r + 8.5, 0);
    const nBaseL = ptAt(r + 1.5, -2.6);
    const nBaseR = ptAt(r + 1.5, 2.6);
    const northTri = nTip.x + ',' + nTip.y + ' ' + nBaseL.x + ',' + nBaseL.y + ' ' + nBaseR.x + ',' + nBaseR.y;

    let edgeSpoke = null;
    if (o.edgeBearingDeg != null && Number.isFinite(Number(o.edgeBearingDeg))) {
      const ed = ((Number(o.edgeBearingDeg) % 360) + 360) % 360;
      const pEnd = ptAt(r, ed);
      const pLbl = ptAt(r * 0.56, ed);
      edgeSpoke = {
        deg: ed,
        x1: cx,
        y1: cy,
        x2: pEnd.x,
        y2: pEnd.y,
        labelX: pLbl.x,
        labelY: pLbl.y,
        text: Math.round(ed) + '°'
      };
    }

    return {
      tier,
      pxRadius: r,
      cx,
      cy,
      size,
      padPx,
      showHalfRing,
      halfRadius: +(r * 0.5).toFixed(2),
      showAxes,
      northTri,
      ticks,
      labels,
      edgeSpoke
    };
  }

  /**
   * Computes SVG coordinates and normalized bearing text for the live compass
   * heading sightline ray inside the radius protractor.
   */
  function calcHeadingRayGeometry(cx, cy, pxRadius, headingDeg) {
    const cX = Number(cx), cY = Number(cy), r = Number(pxRadius), h = Number(headingDeg);
    if (!Number.isFinite(cX) || !Number.isFinite(cY) || !Number.isFinite(r) || r <= 0 || !Number.isFinite(h)) {
      return null;
    }
    const angleNorm = ((h % 360) + 360) % 360;
    const rounded = Math.round(angleNorm) % 360;
    const radA = (angleNorm * Math.PI) / 180;
    const tipDist = Math.max(4, r - 2);
    const lblDist = r * 0.62;
    return {
      deg: +angleNorm.toFixed(2),
      angleNorm,
      rounded,
      tipX: +(cX + tipDist * Math.sin(radA)).toFixed(2),
      tipY: +(cY - tipDist * Math.cos(radA)).toFixed(2),
      labelX: +(cX + lblDist * Math.sin(radA)).toFixed(2),
      labelY: +(cY - lblDist * Math.cos(radA)).toFixed(2),
      text: rounded + '°'
    };
  }

  /**
   * Resolves route turn instructions: uses router-provided turns when present,
   * and falls back to geometry-based junction detection when router turns are
   * missing or empty (e.g. mountain singletracks with no BRouter voicehints).
   */
  function resolveNavTurns(rawTurns, pts, cumD) {
    if (Array.isArray(rawTurns) && rawTurns.length > 0) return rawTurns;
    return extractFallbackTurns(pts, cumD);
  }

  /**
   * Returns distinct, outdoor-audible Web Audio tone sequences and haptic
   * vibration patterns for route-following alerts.
   */
  function getNavSoundPattern(kind) {
    switch (kind) {
      case 'pre':
        return {
          tones: [
            { freq: 880, startOff: 0, dur: 0.11, gain: 0.26, type: 'triangle' },
            { freq: 1175, startOff: 0.13, dur: 0.13, gain: 0.26, type: 'triangle' }
          ],
          vibrate: 80
        };
      case 'now':
        return {
          tones: [
            { freq: 1397, startOff: 0, dur: 0.11, gain: 0.30, type: 'triangle' },
            { freq: 1397, startOff: 0.15, dur: 0.14, gain: 0.30, type: 'triangle' }
          ],
          vibrate: [130, 70, 130]
        };
      case 'off':
        return {
          tones: [
            { freq: 784, startOff: 0, dur: 0.12, gain: 0.30, type: 'sawtooth' },
            { freq: 523, startOff: 0.14, dur: 0.12, gain: 0.30, type: 'sawtooth' },
            { freq: 440, startOff: 0.28, dur: 0.16, gain: 0.28, type: 'triangle' }
          ],
          vibrate: [200, 90, 200],
          vibrateWhenMuted: true
        };
      case 'back':
        return {
          tones: [
            { freq: 659, startOff: 0, dur: 0.09, gain: 0.22, type: 'triangle' },
            { freq: 988, startOff: 0.11, dur: 0.12, gain: 0.22, type: 'triangle' }
          ],
          vibrate: 60
        };
      case 'done':
        return {
          tones: [
            { freq: 880, startOff: 0, dur: 0.10, gain: 0.26, type: 'triangle' },
            { freq: 1175, startOff: 0.12, dur: 0.10, gain: 0.26, type: 'triangle' },
            { freq: 1568, startOff: 0.24, dur: 0.18, gain: 0.28, type: 'triangle' }
          ],
          vibrate: [200, 80, 200]
        };
      default:
        return null;
    }
  }

  const WEATHER_MODELS = ['icon_seamless', 'ecmwf_ifs025', 'chmi_aladin_seamless'];

  function wxValidNum(arr, idx) {
    if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) return null;
    const v = arr[idx];
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  /**
   * Aggregates one hourly slot across Open-Meteo models (ICON, ECMWF, ALADIN)
   * or extracts a single chosen model, preserving safety-first max gusts and
   * max weather_code consensus plus circular vector mean for wind direction.
   */
  function aggregateWeatherHour(hourly, idx, model) {
    const sel = model || 'prosjek';
    const isSingle = sel !== 'prosjek';

    const readScalar = (base) => {
      if (isSingle) {
        const direct = wxValidNum(hourly && hourly[base + '_' + sel], idx);
        if (direct !== null) return direct;
        return null;
      }
      let sum = 0, cnt = 0;
      for (let i = 0; i < WEATHER_MODELS.length; i++) {
        const v = wxValidNum(hourly && hourly[base + '_' + WEATHER_MODELS[i]], idx);
        if (v !== null) { sum += v; cnt++; }
      }
      if (cnt > 0) return sum / cnt;
      return wxValidNum(hourly && hourly[base], idx);
    };

    const readWindDir = () => {
      if (isSingle) {
        const direct = wxValidNum(hourly && hourly['wind_direction_10m_' + sel], idx);
        return direct !== null ? direct : 0;
      }
      let sx = 0, sy = 0, cnt = 0;
      for (let i = 0; i < WEATHER_MODELS.length; i++) {
        const v = wxValidNum(hourly && hourly['wind_direction_10m_' + WEATHER_MODELS[i]], idx);
        if (v !== null) {
          const rad = (v * Math.PI) / 180;
          sx += Math.cos(rad);
          sy += Math.sin(rad);
          cnt++;
        }
      }
      if (cnt === 0) {
        const fb = wxValidNum(hourly && hourly.wind_direction_10m, idx);
        return fb !== null ? fb : 0;
      }
      let deg = (Math.atan2(sy / cnt, sx / cnt) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      return deg;
    };

    const readGusts = (windSpeed) => {
      if (isSingle) {
        const direct = wxValidNum(hourly && hourly['wind_gusts_10m_' + sel], idx);
        if (direct !== null) return direct;
        return windSpeed !== null ? windSpeed * 1.45 + 2 : 0;
      }
      let maxG = -Infinity;
      for (let i = 0; i < WEATHER_MODELS.length; i++) {
        const v = wxValidNum(hourly && hourly['wind_gusts_10m_' + WEATHER_MODELS[i]], idx);
        if (v !== null && v > maxG) maxG = v;
      }
      if (maxG > -Infinity) return maxG;
      const fb = wxValidNum(hourly && hourly.wind_gusts_10m, idx);
      if (fb !== null) return fb;
      return windSpeed !== null ? windSpeed * 1.45 + 2 : 0;
    };

    const readCode = () => {
      if (isSingle) {
        const direct = wxValidNum(hourly && hourly['weather_code_' + sel], idx);
        return direct !== null ? direct : 0;
      }
      let maxC = -Infinity;
      for (let i = 0; i < WEATHER_MODELS.length; i++) {
        const v = wxValidNum(hourly && hourly['weather_code_' + WEATHER_MODELS[i]], idx);
        if (v !== null && v > maxC) maxC = v;
      }
      if (maxC > -Infinity) return maxC;
      const fb = wxValidNum(hourly && hourly.weather_code, idx);
      return fb !== null ? fb : 0;
    };

    const temp = readScalar('temperature_2m');
    const feels = readScalar('apparent_temperature');
    const pop = readScalar('precipitation_probability');
    const mm = readScalar('precipitation');
    const wind = readScalar('wind_speed_10m');
    const gusts = readGusts(wind);
    const windDir = readWindDir();
    const pressure = readScalar('pressure_msl');
    const cloud = readScalar('cloud_cover');
    const code = readCode();

    return {
      temp,
      feels: feels !== null ? feels : temp,
      pop: pop !== null ? Math.min(100, Math.max(0, pop)) : 0,
      mm: mm !== null ? Math.max(0, mm) : 0,
      wind: wind !== null ? wind : 0,
      gusts: gusts !== null ? gusts : 0,
      windDir,
      pressure: pressure !== null ? pressure : 1015,
      cloud,
      code,
      hasData: temp !== null
    };
  }

  /**
   * Pure D-pad navigation state machine for Glove Mode inside the 5-day weather sheet.
   * Two zones: 'chart' (scrub hours left/right, OK resets to now) and
   * 'models' (select among 4 models left/right, OK applies selected model).
   */
  function stepGloveWeatherNav(state, key, opts) {
    const hourCount = Math.max(1, Number(opts && opts.hourCount) || 120);
    const modelCount = Math.max(1, Number(opts && opts.modelCount) || 4);
    const nowIdx = Math.max(0, Math.min(hourCount - 1, Number(opts && opts.nowIdx) || 0));
    const step = Number(opts && opts.fast) ? 3 : 1;

    let zone = (state && state.zone) === 'models' ? 'models' : 'chart';
    let hourIdx = Math.max(0, Math.min(hourCount - 1, Number(state && state.hourIdx) || 0));
    let modelFocus = Math.max(0, Math.min(modelCount - 1, Number(state && state.modelFocus) || 0));

    if (key === 'up') {
      zone = zone === 'models' ? 'chart' : 'models';
      return { action: 'focus', zone, hourIdx, modelFocus };
    }
    if (key === 'down') {
      zone = zone === 'chart' ? 'models' : 'chart';
      return { action: 'focus', zone, hourIdx, modelFocus };
    }
    if (zone === 'chart') {
      if (key === 'left') {
        hourIdx = Math.max(0, hourIdx - step);
        return { action: 'hour', zone, hourIdx, modelFocus };
      }
      if (key === 'right') {
        hourIdx = Math.min(hourCount - 1, hourIdx + step);
        return { action: 'hour', zone, hourIdx, modelFocus };
      }
      if (key === 'ok') {
        hourIdx = nowIdx;
        return { action: 'reset_now', zone, hourIdx, modelFocus };
      }
    } else {
      if (key === 'left') {
        modelFocus = (modelFocus - 1 + modelCount) % modelCount;
        return { action: 'focus', zone, hourIdx, modelFocus };
      }
      if (key === 'right') {
        modelFocus = (modelFocus + 1) % modelCount;
        return { action: 'focus', zone, hourIdx, modelFocus };
      }
      if (key === 'ok') {
        return { action: 'select_model', zone, hourIdx, modelFocus };
      }
    }
    return { action: 'none', zone, hourIdx, modelFocus };
  }

  /**
   * Formats a concise, human-readable Bosnian area/place name from Nominatim
   * `address` or BigDataCloud reverse-geocode payloads without duplicate parts.
   */
  function formatWeatherPlaceName(nomAddress, bdcData) {
    const clean = v => (typeof v === 'string' ? v.trim() : '');
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();

    if (nomAddress && typeof nomAddress === 'object') {
      const a = nomAddress;
      const specific =
        clean(a.peak) ||
        clean(a.mountain_pass) ||
        clean(a.natural) ||
        clean(a.neighbourhood) ||
        clean(a.suburb) ||
        clean(a.quarter) ||
        clean(a.city_district) ||
        clean(a.hamlet) ||
        clean(a.village) ||
        clean(a.town) ||
        clean(a.city) ||
        clean(a.locality);
      const area =
        clean(a.municipality) ||
        clean(a.city) ||
        clean(a.town) ||
        clean(a.county) ||
        clean(a.state);
      if (specific && area && !same(specific, area) && !area.toLowerCase().includes(specific.toLowerCase())) {
        return specific + ', ' + area;
      }
      if (specific || area) return specific || area;
    }

    if (bdcData && typeof bdcData === 'object') {
      const loc = clean(bdcData.locality);
      const city = clean(bdcData.city) || clean(bdcData.principalSubdivision);
      if (loc && city && !same(loc, city) && !city.toLowerCase().includes(loc.toLowerCase())) {
        return loc + ', ' + city;
      }
      if (loc || city) return loc || city;
    }

    return null;
  }

  /**
   * Decodes a Valhalla precision-6 (1e6) encoded polyline string into
   * [{ lat, lng, alt: null }, ...].
   */
  function decodePolyline6(encoded) {
    if (typeof encoded !== 'string' || !encoded.length) return [];
    const pts = [];
    let idx = 0;
    const len = encoded.length;
    let lat = 0;
    let lng = 0;
    while (idx < len) {
      let b = 0;
      let shift = 0;
      let res = 0;
      do {
        b = encoded.charCodeAt(idx++) - 63;
        res |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && idx < len);
      lat += (res & 1) ? ~(res >> 1) : (res >> 1);

      shift = 0;
      res = 0;
      do {
        b = encoded.charCodeAt(idx++) - 63;
        res |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && idx < len);
      lng += (res & 1) ? ~(res >> 1) : (res >> 1);

      pts.push({ lat: lat / 1e6, lng: lng / 1e6, alt: null });
    }
    return pts;
  }

  /**
   * Builds an optimal Valhalla /route JSON request payload:
   * - car: strong priority for highways (Autocesta A1/E*) & magistralne ceste (M-*),
   *   fastest travel time (shortest: false), avoids alleys/service roads/unpaved tracks,
   *   penalizes zig-zag local turns, and supports heading continuity during live rerouting.
   * - foot: pedestrian costing preferring sidewalks, walkways, and safe crossings.
   * - trail: mountain pedestrian fallback allowing trails/tracks up to T5 difficulty.
   */
  function buildValhallaRequest(a, b, profile, opts) {
    const pf = profile || 'car';
    const wantAlts = !!(opts && opts.wantAlts);
    const headingDeg = opts && opts.headingDeg != null && Number.isFinite(Number(opts.headingDeg))
      ? ((Math.round(Number(opts.headingDeg)) % 360) + 360) % 360
      : null;

    const relaxedFilter = !!(opts && opts.relaxedFilter);

    const orig = { lat: Number(a.lat), lon: Number(a.lng) };
    if (pf === 'car') {
      orig.radius = 15;
      if (headingDeg != null) {
        orig.heading = headingDeg;
        orig.heading_tolerance = 60;
      }
    }
    const dest = { lat: Number(b.lat), lon: Number(b.lng) };
    if (pf === 'car') {
      // Evaluate all road edges within 45m of the destination pin by actual driving cost
      // (prevents a pin on a building from locking onto a narrow backyard service alley
      // when a main boulevard/street reaches the building smoothly).
      dest.radius = 45;
      dest.rank_candidates = false;
      if (!relaxedFilter) {
        dest.search_filter = { max_road_class: 'trunk', exclude_tunnel: true };
      }
    }

    if (pf === 'car') {
      const autoOpts = {
        use_highways: 0.92,
        use_tolls: 0.85,
        use_tracks: 0.0,
        use_living_streets: 0.05,
        use_ferry: 0.1,
        maneuver_penalty: 18,
        alley_factor: 10.0,
        service_penalty: 120,
        service_factor: 6.0,
        destination_only_penalty: 150,
        gate_penalty: 300,
        private_access_penalty: 450,
        country_crossing_cost: 900,
        country_crossing_penalty: 2400,
        shortest: false
      };
      if (!relaxedFilter) {
        autoOpts.exclude_unpaved = true;
      }
      return {
        locations: [orig, dest],
        costing: 'auto',
        costing_options: {
          auto: autoOpts
        },
        alternates: wantAlts ? 2 : 0,
        units: 'kilometers',
        format: 'osrm',
        shape_format: 'polyline6'
      };
    }

    if (pf === 'trail') {
      return {
        locations: [orig, dest],
        costing: 'pedestrian',
        costing_options: {
          pedestrian: {
            walking_speed: 4.8,
            walkway_factor: 0.8,
            use_hills: 0.7,
            max_hiking_difficulty: 5
          }
        },
        alternates: wantAlts ? 2 : 0,
        units: 'kilometers',
        directions_type: 'maneuvers'
      };
    }

    // foot (urban / road walking)
    return {
      locations: [orig, dest],
      costing: 'pedestrian',
      costing_options: {
        pedestrian: {
          walking_speed: 4.8,
          walkway_factor: 0.85,
          sidewalk_factor: 0.9,
          alley_factor: 1.5,
          driveway_factor: 3.0,
          use_hills: 0.45,
          step_penalty: 8,
          max_hiking_difficulty: 2
        }
      },
      alternates: wantAlts ? 2 : 0,
      units: 'kilometers',
      directions_type: 'maneuvers'
    };
  }

  /**
   * Snaps a raw clockwise exit angle (-180..180, 0 = straight ahead, +90 = right,
   * -90 = left, 180 = U-turn) to clean 45-degree roundabout compass directions.
   */
  function snapRoundaboutAngle(rawDeg) {
    const d = Number(rawDeg);
    if (!Number.isFinite(d)) return null;
    const norm = (((d % 360) + 540) % 360) - 180; // [-180, 180)
    const snapped = Math.round(norm / 45) * 45;
    if (snapped === -180 || snapped === 180) return 180;
    return snapped === 0 ? 0 : snapped;
  }

  /**
   * Computes the true geometric roundabout exit direction (clockwise degrees
   * relative to entry heading, snapped to 45° steps: 0=straight, +90=right,
   * -90=left, 180=U-turn) from the route polyline approaching `enterIdx` and
   * leaving `exitIdx`. Skips immediate ~5m yield-line flare when enough road
   * geometry is present.
   */
  function calcRoundaboutExitAngle(pts, enterIdx, exitIdx) {
    if (!Array.isArray(pts) || pts.length < 3) return null;
    const n = pts.length;
    const eIdx = Math.max(0, Math.min(n - 1, Number(enterIdx) || 0));
    const xIdx = Math.max(eIdx, Math.min(n - 1, Number(exitIdx) || eIdx));

    const dM = (p1, p2) => {
      const dLat = (p2.lat - p1.lat) * 111320;
      const dLng = (p2.lng - p1.lng) * 111320 * Math.cos(((p1.lat + p2.lat) * 0.5 * Math.PI) / 180);
      return Math.hypot(dLat, dLng);
    };
    const brg = (a, b) => {
      const r = Math.PI / 180;
      const dLng = (b.lng - a.lng) * r;
      const la1 = a.lat * r, la2 = b.lat * r;
      const y = Math.sin(dLng) * Math.cos(la2);
      const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLng);
      return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    };

    // Walk backward from enterIdx (~28m) to capture true approach bearing
    let iPrev = eIdx, iEnterRef = eIdx, accIn = 0;
    while (iPrev > 0 && accIn < 28) {
      const step = dM(pts[iPrev - 1], pts[iPrev]);
      accIn += step;
      iPrev--;
      if (iEnterRef === eIdx && accIn >= 5 && accIn < 18) iEnterRef = iPrev;
    }
    if (iEnterRef <= iPrev || dM(pts[iPrev], pts[iEnterRef]) < 6) iEnterRef = eIdx;

    // Walk forward from exitIdx (~28m) to capture true exit bearing
    let iNext = xIdx, iExitRef = xIdx, accOut = 0;
    while (iNext < n - 1 && accOut < 28) {
      const step = dM(pts[iNext], pts[iNext + 1]);
      accOut += step;
      iNext++;
      if (iExitRef === xIdx && accOut >= 5 && accOut < 18) iExitRef = iNext;
    }
    if (iExitRef >= iNext || dM(pts[iExitRef], pts[iNext]) < 6) iExitRef = xIdx;

    if (iPrev === iEnterRef || iExitRef === iNext) return null;
    if (dM(pts[iPrev], pts[iEnterRef]) < 2 || dM(pts[iExitRef], pts[iNext]) < 2) return null;

    const bIn = brg(pts[iPrev], pts[iEnterRef]);
    const bOut = brg(pts[iExitRef], pts[iNext]);
    const delta = (((bOut - bIn) % 360) + 540) % 360 - 180;
    return snapRoundaboutAngle(delta);
  }

  /**
   * Builds crisp SVG geometry for a right-hand-traffic (CCW) roundabout icon in a
   * 28x28 viewBox using the true exit direction (`exitAngleDeg`, clockwise from
   * straight ahead = 0°), falling back to standard 4-arm exit angles when absent.
   */
  function buildRoundaboutIconSpec(exitNo, exitAngleDeg) {
    const ex = Math.max(1, Math.min(9, Math.round(Number(exitNo) || 1)));
    let angleDeg = exitAngleDeg != null && Number.isFinite(Number(exitAngleDeg))
      ? snapRoundaboutAngle(Number(exitAngleDeg))
      : null;
    if (angleDeg == null) {
      angleDeg = ex === 1 ? 90 : ex === 2 ? 0 : ex === 3 ? -90 : 180;
    }

    const r2 = v => Math.round(v * 100) / 100;
    const cx = 14, cy = 14, r = 6.4;

    if (angleDeg === 180) {
      // U-turn roundabout: enter cleanly right of bottom center, loop CCW almost full
      // circle around the ring, and exit straight down on the left side with clear spacing.
      const enA = (152 * Math.PI) / 180;
      const exA = (-152 * Math.PI) / 180;
      const enX = r2(cx + r * Math.sin(enA));
      const enY = r2(cy - r * Math.cos(enA));
      const exX = r2(cx + r * Math.sin(exA));
      const exY = r2(cy - r * Math.cos(exA));
      const tipX = exX, tipY = 25.8;
      return {
        exitNo: ex,
        angleDeg: 180,
        cx,
        cy,
        r,
        entryPath: `M${enX} 26.2L${enX} ${enY}`,
        arcPath: `M${enX} ${enY}A${r} ${r} 0 1 0 ${exX} ${exY}`,
        stemPath: `M${exX} ${exY}L${tipX} ${tipY}`,
        headPath: `M${r2(tipX - 2.2)} ${r2(tipY - 2.6)}L${tipX} ${tipY}L${r2(tipX + 2.2)} ${r2(tipY - 2.6)}`
      };
    }

    const rad = (angleDeg * Math.PI) / 180;
    const ux = Math.sin(rad);
    const uy = -Math.cos(rad);
    const px = -uy;
    const py = ux;

    const startX = cx;
    const startY = r2(cy + r);
    const endX = r2(cx + r * ux);
    const endY = r2(cy + r * uy);

    const isDiag = Math.abs(angleDeg) % 90 !== 0;
    const rTip = isDiag ? 12.6 : 12.1;
    const tipX = r2(cx + rTip * ux);
    const tipY = r2(cy + rTip * uy);

    const wLen = 2.9, wHalf = 2.3;
    const w1X = r2(tipX - wLen * ux + wHalf * px);
    const w1Y = r2(tipY - wLen * uy + wHalf * py);
    const w2X = r2(tipX - wLen * ux - wHalf * px);
    const w2Y = r2(tipY - wLen * uy - wHalf * py);

    const ccwSpan = (((180 - angleDeg) % 360) + 360) % 360;
    const largeArc = ccwSpan > 180 ? 1 : 0;

    return {
      exitNo: ex,
      angleDeg,
      cx,
      cy,
      r,
      entryPath: `M${cx} 26.2L${startX} ${startY}`,
      arcPath: `M${startX} ${startY}A${r} ${r} 0 ${largeArc} 0 ${endX} ${endY}`,
      stemPath: `M${endX} ${endY}L${tipX} ${tipY}`,
      headPath: `M${w1X} ${w1Y}L${tipX} ${tipY}L${w2X} ${w2Y}`
    };
  }

  /**
   * Maps Valhalla legs[].maneuvers[] directly onto normalized turn instructions
   * using exact begin_shape_index (zero geometric drift).
   */
  function parseValhallaTurns(legs, pts) {
    if (!Array.isArray(legs) || !Array.isArray(pts) || pts.length < 3) return [];
    const maxIdx = pts.length - 2;
    // Official Valhalla Maneuver Type enum:
    // 9=slight_right, 10=right, 11=sharp_right, 12=uturn_right, 13=uturn_left,
    // 14=sharp_left, 15=left, 16=slight_left, 17=ramp_straight(skip),
    // 18=ramp_right, 19=ramp_left, 20=exit_right, 21=exit_left,
    // 22=stay_straight(skip), 23=stay_right, 24=stay_left, 25=merge(skip unless angled),
    // 26=roundabout_enter, 27=roundabout_exit(skip)
    const typeMap = {
      9: 'slight-right',
      10: 'right',
      11: 'sharp-right',
      12: 'uturn',
      13: 'uturn',
      14: 'sharp-left',
      15: 'left',
      16: 'slight-left',
      18: 'keep-right',
      19: 'keep-left',
      20: 'keep-right',
      21: 'keep-left',
      23: 'keep-right',
      24: 'keep-left',
      26: 'roundabout'
    };
    const out = [];
    const seen = new Set();
    for (let l = 0; l < legs.length; l++) {
      const man = legs[l] && Array.isArray(legs[l].maneuvers) ? legs[l].maneuvers : [];
      for (let i = 0; i < man.length; i++) {
        const m = man[i];
        if (!m) continue;
        const type = typeMap[Number(m.type)];
        if (!type) continue;
        const ptIdx = Number(m.begin_shape_index);
        if (!Number.isInteger(ptIdx) || ptIdx < 1 || ptIdx > maxIdx || seen.has(ptIdx)) continue;
        seen.add(ptIdx);
        const exitNo = type === 'roundabout' ? Math.max(1, Number(m.roundabout_exit_count) || 1) : 0;
        let name = '';
        if (Array.isArray(m.street_names) && m.street_names.length) {
          name = String(m.street_names[0] || '').trim();
        } else if (type === 'roundabout' && man[i + 1] && Array.isArray(man[i + 1].street_names) && man[i + 1].street_names.length) {
          name = String(man[i + 1].street_names[0] || '').trim();
        }
        const item = {
          ptIdx,
          type,
          label: turnLabelFor(type, exitNo),
          exitNo,
          name
        };
        if (type === 'roundabout') {
          const nextM = man[i + 1];
          const exitIdx = nextM && Number(nextM.type) === 27 && Number.isInteger(Number(nextM.begin_shape_index))
            ? Number(nextM.begin_shape_index)
            : (Number.isInteger(Number(m.end_shape_index)) ? Number(m.end_shape_index) : ptIdx);
          const ang = calcRoundaboutExitAngle(pts, ptIdx, exitIdx);
          if (ang != null) item.exitAngleDeg = ang;
        }
        out.push(item);
      }
    }
    out.sort((a, b) => a.ptIdx - b.ptIdx);
    return out;
  }

  /**
   * Extracts a concise corridor label (1-2 highest-priority road refs) from route road names,
   * prioritizing Autocesta (A1/A2) > Magistrala (M-17/M-5) > Euro (E 73) > Regionalni (R-413a).
   */
  function extractRouteCorridorLabel(roadNames) {
    if (!Array.isArray(roadNames) || !roadNames.length) return '';
    const tierOf = (ref) => {
      const s = ref.trim();
      if (/^A[\s-]?\d+[a-z]?$/i.test(s)) return 1;      // Autocesta (A1, A2, A3...)
      if (/^M[\s-]?\d+(?:\.\d+)?$/i.test(s)) return 2; // Magistralni put (M-17, M-5, M-18...)
      if (/^E[\s-]?\d+$/i.test(s)) return 3;           // Evropski koridor (E 73, E 661...)
      if (/^R[\s-]?\d+[a-z]?$/i.test(s)) return 4;     // Regionalni put (R-413a, R-441...)
      return 99;
    };
    const bestByKey = new Map();
    for (let i = 0; i < roadNames.length; i++) {
      const raw = String(roadNames[i] || '').trim();
      if (!raw) continue;
      // Split combined strings like "Trg rudara/R-441" or "M-17; E 73"
      const parts = raw.split(/[\/;,]+/);
      for (let j = 0; j < parts.length; j++) {
        const tok = parts[j].trim();
        const tier = tierOf(tok);
        if (tier >= 99) continue;
        const norm = tok.toUpperCase().replace(/\s+/g, ' ');
        const prev = bestByKey.get(norm);
        if (!prev) {
          bestByKey.set(norm, { ref: norm, tier, count: 1, firstIdx: i });
        } else {
          prev.count++;
        }
      }
    }
    if (!bestByKey.size) return '';
    const ranked = Array.from(bestByKey.values()).sort((x, y) => {
      if (x.tier !== y.tier) return x.tier - y.tier;
      if (x.count !== y.count) return y.count - x.count;
      return x.firstIdx - y.firstIdx;
    });
    // Prefer up to 2 distinct road tiers/numbers (avoid listing E-road if we already have A + M)
    const picked = [];
    for (let i = 0; i < ranked.length && picked.length < 2; i++) {
      const r = ranked[i];
      if (r.tier === 3 && picked.some(p => p.tier <= 2)) continue;
      picked.push(r);
    }
    if (!picked.length) picked.push(ranked[0]);
    return picked.map(p => p.ref).join(' · ');
  }

  /**
   * Deduplicates near-identical route candidates and ranks them by real-world travel quality:
   * - car: fastest travel time primary, with road-hierarchy (Autocesta/Magistrala) and
   *   low-turn-count smoothness bonus so highway/magistrala corridors win close ties
   *   over congested/twisty local shortcuts.
   * - foot / trail: fastest Naismith/walking ETA primary.
   */
  function rankRouteAlternatives(routes, profile) {
    if (!Array.isArray(routes) || !routes.length) return [];
    const pf = profile || 'car';
    const haversineQuick = (p1, p2) => {
      if (!p1 || !p2) return 0;
      const dLat = (p2.lat - p1.lat) * 111320;
      const dLng = (p2.lng - p1.lng) * 111320 * Math.cos(((p1.lat + p2.lat) * 0.5 * Math.PI) / 180);
      return Math.hypot(dLat, dLng);
    };
    const uniq = [];
    for (let i = 0; i < routes.length; i++) {
      const r = routes[i];
      if (!r || !Array.isArray(r.pts) || r.pts.length < 2) continue;
      const mid = r.pts[r.pts.length >> 1];
      const dup = uniq.some(u =>
        Math.abs((u.d || 0) - (r.d || 0)) < (pf === 'car' ? 120 : 40) &&
        haversineQuick(u.pts[u.pts.length >> 1], mid) < (pf === 'car' ? 140 : 45)
      );
      if (!dup) uniq.push(r);
    }

    const scoreCar = (r) => {
      const baseSec = (Number(r.ms) || 0) / 1000;
      const via = String(r.via || '');
      const hasMajor = !!(r.hasHighway || /\b(A\d|M-\d|E\s?\d)/i.test(via));
      const turnsArr = Array.isArray(r.turns) ? r.turns : [];
      const turnCount = turnsArr.length;
      const uturnCount = turnsArr.filter(t => t && t.type === 'uturn').length;
      const unnamedTurns = Math.max(0, Number(r.unnamedTurns) || 0);
      // Proportional smoothness tie-breaker: up to ~90s bonus for staying on Autocesta/Magistrala
      // on longer corridors (scaled down on short urban hops), +4s per turn, +10s per awkward
      // U-turn, and +14s per unnamed alley/service turn so calm main boulevards always win.
      const majorBonus = hasMajor ? Math.min(90, Math.max(20, Math.round(baseSec * 0.12))) : 0;
      return baseSec - majorBonus + turnCount * 4 + uturnCount * 10 + unnamedTurns * 14;
    };

    uniq.sort((x, y) => {
      if (pf === 'car') return scoreCar(x) - scoreCar(y);
      return (Number(x.ms) || 0) - (Number(y.ms) || 0);
    });
    return uniq.slice(0, 3);
  }

  /**
   * Parses Nominatim `address` or Photon `properties` into a structured travel-entry
   * settlement/village/city/region announcement object:
   * { primary, kind, kindCode, secondary, key }
   */
  function parseTravelPlace(nomAddress, photonProps) {
    const clean = (v) => {
      if (typeof v !== 'string') return '';
      let s = v.trim();
      if (!s) return '';
      // Keep first side of bilingual slash names like "Srednjobosanski kanton / Županija..."
      if (s.includes(' / ')) s = s.split(' / ')[0].trim();
      // Remove administrative entity suffixes like "(FBiH)" or "(RS)" for clean road-sign display
      s = s.replace(/\s*\((?:FBiH|RS|BD)\)\s*$/i, '').trim();
      return s;
    };
    const stripPref = (s) => s.toLowerCase().replace(/^(grad|općina|opština|opstina|opcina)\s+/i, '').trim();
    const samePlace = (a, b) => {
      if (!a || !b) return false;
      return stripPref(a) === stripPref(b);
    };

    const buildResult = (primary, kind, kindCode, parentCity, region) => {
      if (!primary) return null;
      const subParts = [];
      if (parentCity && !samePlace(primary, parentCity)) subParts.push(parentCity);
      if (region && !samePlace(primary, region) && !subParts.some(p => samePlace(p, region))) {
        subParts.push(region);
      }
      const secondary = subParts.join(' · ');
      const key = stripPref(primary) + '|' + stripPref(parentCity || region || '');
      return { primary, kind, kindCode, secondary, key };
    };

    if (nomAddress && typeof nomAddress === 'object') {
      const a = nomAddress;
      const naselje = clean(a.suburb) || clean(a.neighbourhood) || clean(a.quarter) || clean(a.city_district);
      const selo = clean(a.village) || clean(a.hamlet) || clean(a.isolated_dwelling);
      const grad = clean(a.city) || clean(a.town);
      const opcina = clean(a.municipality) || clean(a.county);
      const regija = clean(a.state_district) || clean(a.region) || clean(a.state);

      if (naselje) return buildResult(naselje, 'NASELJE', 'naselje', grad || opcina, regija);
      if (selo) return buildResult(selo, 'SELO', 'selo', grad || opcina, regija);
      if (grad) return buildResult(grad, 'GRAD', 'grad', opcina && !samePlace(grad, opcina) ? opcina : '', regija);
      if (opcina) return buildResult(opcina, 'MJESTO', 'mjesto', '', regija);
      if (regija) return buildResult(regija, 'REGIJA', 'regija', '', '');
    }

    if (photonProps && typeof photonProps === 'object') {
      const p = photonProps;
      const district = clean(p.district) || clean(p.locality);
      const city = clean(p.city);
      const region = clean(p.county) || clean(p.state);
      if (district) return buildResult(district, 'NASELJE', 'naselje', city, region);
      if (city) return buildResult(city, 'MJESTO', 'mjesto', '', region);
      if (region) return buildResult(region, 'REGIJA', 'regija', '', '');
    }

    return null;
  }

  /**
   * Decides whether the app should poll reverse-geocoding for a travel settlement sign.
   * Respects online status, active travel (nav / recording / driving speed >= 3.5 m/s),
   * 12s minimum cooldown, and adaptive distance thresholds (400m fast/car, 160m walk/hike).
   */
  function shouldPollTravelPlace(state) {
    if (!state || !state.online || state.inFlight) return false;
    const speedMps = Number(state.speedMps) || 0;
    const isTraveling = !!(state.navActive || state.recActive || speedMps >= 3.5);
    if (!isTraveling) return false;
    const nowMs = Number(state.nowMs) || 0;
    const lastPollMs = Number(state.lastPollMs) || 0;
    if (lastPollMs > 0 && (nowMs - lastPollMs) < 12000) return false;
    if (!state.lastPollPos) return true;
    const movedM = Number(state.movedM) || 0;
    const fast = state.profile === 'car' || speedMps >= 5;
    const minDistM = fast ? 400 : 160;
    return movedM >= minDistM;
  }

  /**
   * Evaluates whether a newly resolved travel place should trigger the side road sign,
   * suppressing identical places and boundary-wobble re-announcements within 3 minutes.
   */
  function evaluateTravelPlaceChange(prevKey, recentMap, nextPlace, nowMs) {
    if (!nextPlace || !nextPlace.key || !nextPlace.primary) {
      return { announce: false, nextKey: prevKey || '' };
    }
    const key = nextPlace.key;
    if (key === prevKey) {
      return { announce: false, nextKey: prevKey };
    }
    const now = Number(nowMs) || Date.now();
    const lastSeen = recentMap && typeof recentMap[key] === 'number' ? recentMap[key] : 0;
    if (lastSeen > 0 && (now - lastSeen) < 180000) {
      return { announce: false, nextKey: key };
    }
    return { announce: true, nextKey: key };
  }

  /**
   * Normalizes and deduplicates weather location search results from saved markers,
   * Open-Meteo Geocoding API, and Nominatim fallback into clean UI items:
   * [{ name, sub, lat, lng, ele, badge }]
   */
  function formatWeatherSearchResults(opts) {
    const query = String((opts && opts.query) || '').trim().toLowerCase();
    const markers = Array.isArray(opts && opts.markers) ? opts.markers : [];
    const omResults = Array.isArray(opts && opts.openMeteo) ? opts.openMeteo : [];
    const nomResults = Array.isArray(opts && opts.nominatim) ? opts.nominatim : [];
    const out = [];

    const norm = (s) => String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .trim();

    const qNorm = norm(query);
    const isNearDup = (lat, lng, name) => out.some(it =>
      Math.abs(it.lat - lat) < 0.015 &&
      Math.abs(it.lng - lng) < 0.015 &&
      norm(it.name) === norm(name)
    );

    // 1. Matching saved user markers first
    if (qNorm.length >= 2) {
      for (let i = 0; i < markers.length; i++) {
        const m = markers[i];
        if (!m || !m.name || !Number.isFinite(Number(m.lat)) || !Number.isFinite(Number(m.lng))) continue;
        if (!norm(m.name).includes(qNorm)) continue;
        const lat = Number(m.lat), lng = Number(m.lng);
        const ele = m.alt != null && Number.isFinite(Number(m.alt)) ? Math.round(Number(m.alt)) : null;
        out.push({
          name: String(m.name).trim(),
          sub: 'Marker' + (ele != null ? ' · ' + ele + ' m' : ''),
          lat,
          lng,
          ele,
          badge: '📍'
        });
        if (out.length >= 2) break;
      }
    }

    // 2. Open-Meteo geocoding results (with BA/Balkans tie-break priority and full Region, Country)
    const countryNamesByCode = {
      BA: 'Bosna i Hercegovina',
      HR: 'Hrvatska',
      RS: 'Srbija',
      ME: 'Crna Gora',
      SI: 'Slovenija',
      MK: 'Sjeverna Makedonija',
      AL: 'Albanija',
      XK: 'Kosovo',
      AT: 'Austrija',
      DE: 'Njemačka',
      CH: 'Švicarska',
      IT: 'Italija',
      FR: 'Francuska',
      HU: 'Mađarska',
      RO: 'Rumunija',
      BG: 'Bugarska',
      GR: 'Grčka',
      TR: 'Turska',
      CZ: 'Češka',
      SK: 'Slovačka',
      PL: 'Poljska',
      ES: 'Španija',
      GB: 'Ujedinjeno Kraljevstvo',
      US: 'SAD'
    };
    const cleanAdmin = (s) => {
      if (typeof s !== 'string') return '';
      let t = s.trim();
      if (!t) return '';
      if (t.includes(' / ')) t = t.split(' / ')[0].trim();
      t = t.replace(/\s*\((?:FBiH|RS|BD)\)\s*$/i, '').trim();
      if (t === 'Federacija Bosne i Hercegovine') return 'FBiH';
      t = t.replace(/\s+(?:County|Province|Prefecture)$/i, '').trim();
      return t;
    };
    const resolveCountry = (country, code) => {
      const cStr = typeof country === 'string' ? country.trim() : '';
      if (cStr) return cStr;
      const cc = String(code || '').toUpperCase().trim();
      return countryNamesByCode[cc] || cc;
    };
    const regionalCodes = new Set(['BA', 'HR', 'RS', 'ME', 'SI', 'MK']);
    const sortedOm = omResults.slice().sort((a, b) => {
      const aReg = regionalCodes.has(String((a && a.country_code) || '').toUpperCase()) ? 0 : 1;
      const bReg = regionalCodes.has(String((b && b.country_code) || '').toUpperCase()) ? 0 : 1;
      const aExact = norm(a && a.name) === qNorm ? 0 : 1;
      const bExact = norm(b && b.name) === qNorm ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      if (aReg !== bReg) return aReg - bReg;
      return (Number(b && b.population) || 0) - (Number(a && a.population) || 0);
    });

    for (let i = 0; i < sortedOm.length && out.length < 6; i++) {
      const r = sortedOm[i];
      if (!r || !r.name || !Number.isFinite(Number(r.latitude)) || !Number.isFinite(Number(r.longitude))) continue;
      const lat = Number(r.latitude), lng = Number(r.longitude);
      const name = String(r.name).trim();
      if (isNearDup(lat, lng, name)) continue;
      const ele = r.elevation != null && Number.isFinite(Number(r.elevation)) && Number(r.elevation) > -500
        ? Math.round(Number(r.elevation))
        : null;
      const adm1 = cleanAdmin(r.admin1);
      const adm2 = cleanAdmin(r.admin2);
      const region = (adm1 && norm(adm1) !== norm(name))
        ? adm1
        : (adm2 && norm(adm2) !== norm(name) ? adm2 : '');
      const country = resolveCountry(r.country, r.country_code);
      const locParts = [];
      if (region) locParts.push(region);
      if (country && norm(country) !== norm(region) && norm(country) !== norm(name)) {
        locParts.push(country);
      }
      out.push({
        name,
        region,
        country,
        sub: locParts.join(', '),
        lat,
        lng,
        ele,
        badge: ele != null && ele >= 1100 ? '⛰' : '🌤'
      });
    }

    // 3. Nominatim fallback results (prefer structured addressdetails: region + full country)
    for (let i = 0; i < nomResults.length && out.length < 6; i++) {
      const n = nomResults[i];
      if (!n || !Number.isFinite(Number(n.lat)) || !Number.isFinite(Number(n.lon))) continue;
      const lat = Number(n.lat), lng = Number(n.lon);
      const rawName = (n.name && String(n.name).trim()) || String(n.display_name || '').split(',')[0].trim();
      if (!rawName || isNearDup(lat, lng, rawName)) continue;
      let region = '';
      let country = '';
      if (n.address && typeof n.address === 'object') {
        const a = n.address;
        const candRegion = cleanAdmin(a.state_district || a.county || a.state || a.region || '');
        if (candRegion && norm(candRegion) !== norm(rawName)) region = candRegion;
        country = resolveCountry(a.country, a.country_code);
      } else {
        const segs = String(n.display_name || '').split(',').map(s => s.trim()).filter(Boolean);
        if (segs.length >= 2) country = segs[segs.length - 1];
        if (segs.length >= 3) {
          const mid = segs.slice(1, segs.length - 1).find(s => !/^\d[\d\s-]*$/.test(s) && norm(s) !== norm(rawName));
          if (mid) region = cleanAdmin(mid);
        }
      }
      const locParts = [];
      if (region) locParts.push(region);
      if (country && norm(country) !== norm(region) && norm(country) !== norm(rawName)) {
        locParts.push(country);
      }
      out.push({
        name: rawName,
        region,
        country,
        sub: locParts.join(', '),
        lat,
        lng,
        ele: null,
        badge: '🌤'
      });
    }

    return out;
  }

  /**
   * Computes updated waypoint array and segment replacement index when adding a route waypoint.
   * When `insertBeforeLast` is true and there are at least 2 existing waypoints, inserts the new
   * point immediately before the destination (e.g. [A, B] -> [A, via, B], [A, B, C] -> [A, B, via, C]).
   * Otherwise appends the new point at the end ([A, B] -> [A, B, C]).
   */
  function insertRouteWaypoint(pts, newPt, insertBeforeLast) {
    const list = Array.isArray(pts) ? pts.slice() : [];
    if (insertBeforeLast && list.length >= 2) {
      const insertedIdx = list.length - 1;
      list.splice(insertedIdx, 0, newPt);
      return {
        pts: list,
        insertedIdx,
        replaceSegIdx: insertedIdx - 1,
        mode: 'via'
      };
    }
    list.push(newPt);
    return {
      pts: list,
      insertedIdx: list.length - 1,
      replaceSegIdx: -1,
      mode: 'append'
    };
  }

  /* ---------- 2D Panoramski horizont (DEM reljef + Planine / Vrhovi) ---------- */
  const BALKAN_MOUNTAINS = Object.freeze([
    { name: 'Smetovi', peakName: 'Smetovi', lat: 44.2361, lng: 17.9597, ele: 1025 },
    { name: 'Lisac', peakName: 'Lisac', lat: 44.2673, lng: 17.8520, ele: 1303 },
    { name: 'Tvrtkovac', peakName: 'Tvrtkovac', lat: 44.2903, lng: 18.0757, ele: 1305 },
    { name: 'Vlašić', peakName: 'Paljenik', lat: 44.2926, lng: 17.6364, ele: 1933 },
    { name: 'Hum', peakName: 'Hum', lat: 44.0981, lng: 17.9841, ele: 1280 },
    { name: 'Ponijeri', peakName: 'Ponijeri', lat: 44.2225, lng: 18.1847, ele: 1145 },
    { name: 'Perun', peakName: 'Perun', lat: 44.1422, lng: 18.3089, ele: 1470 },
    { name: 'Zvijezda', peakName: 'Zvijezda', lat: 44.1703, lng: 18.4239, ele: 1349 },
    { name: 'Ozren (Sarajevo)', peakName: 'Bukovik', lat: 43.9381, lng: 18.4589, ele: 1532 },
    { name: 'Ozren (Doboj)', peakName: 'Ostravica', lat: 44.5858, lng: 18.2733, ele: 918 },
    { name: 'Konjuh', peakName: 'Konjuh', lat: 44.3036, lng: 18.5453, ele: 1328 },
    { name: 'Vranica', peakName: 'Nadkrstac', lat: 43.9569, lng: 17.7172, ele: 2110 },
    { name: 'Bitovnja', peakName: 'Lisin', lat: 43.8211, lng: 17.9631, ele: 1700 },
    { name: 'Pogorelica', peakName: 'Pogorelica', lat: 43.8617, lng: 17.8828, ele: 1437 },
    { name: 'Ivan planina', peakName: 'Ivan', lat: 43.7603, lng: 18.0403, ele: 1534 },
    { name: 'Bjelašnica', peakName: 'Opservatorij', lat: 43.7042, lng: 18.2567, ele: 2067 },
    { name: 'Igman', peakName: 'Crni vrh', lat: 43.7519, lng: 18.2683, ele: 1502 },
    { name: 'Trebević', peakName: 'Sofe', lat: 43.8219, lng: 18.4631, ele: 1629 },
    { name: 'Jahorina', peakName: 'Ogorjelica', lat: 43.7222, lng: 18.5764, ele: 1916 },
    { name: 'Romanija', peakName: 'Veliki Lupoglav', lat: 43.8906, lng: 18.6789, ele: 1652 },
    { name: 'Treskavica', peakName: 'Mala Ćaba', lat: 43.5961, lng: 18.3469, ele: 2086 },
    { name: 'Visočica', peakName: 'Džamija', lat: 43.5964, lng: 18.2108, ele: 1967 },
    { name: 'Prenj', peakName: 'Zelena glava', lat: 43.5494, lng: 17.9044, ele: 2115 },
    { name: 'Čvrsnica', peakName: 'Pločno', lat: 43.5994, lng: 17.5642, ele: 2228 },
    { name: 'Čabulja', peakName: 'Velika Vlajina', lat: 43.5042, lng: 17.6486, ele: 1780 },
    { name: 'Velež', peakName: 'Botin', lat: 43.3292, lng: 18.0056, ele: 1969 },
    { name: 'Vran', peakName: 'Veliki Vran', lat: 43.6661, lng: 17.5036, ele: 2074 },
    { name: 'Raduša', peakName: 'Idovac', lat: 43.8808, lng: 17.4606, ele: 1956 },
    { name: 'Stožer', peakName: 'Stožer', lat: 43.9917, lng: 17.3408, ele: 1758 },
    { name: 'Cincar', peakName: 'Cincar', lat: 43.9022, lng: 17.0631, ele: 2006 },
    { name: 'Kamešnica', peakName: 'Konj', lat: 43.7278, lng: 16.8669, ele: 1855 },
    { name: 'Dinara', peakName: 'Troglav', lat: 43.9417, lng: 16.5978, ele: 1913 },
    { name: 'Šator', peakName: 'Veliki Šator', lat: 44.1628, lng: 16.6003, ele: 1873 },
    { name: 'Klekovača', peakName: 'Velika Klekovača', lat: 44.4342, lng: 16.5122, ele: 1962 },
    { name: 'Osječenica', peakName: 'Osječenica', lat: 44.4997, lng: 16.2650, ele: 1795 },
    { name: 'Grmeč', peakName: 'Crni vrh', lat: 44.6186, lng: 16.5572, ele: 1605 },
    { name: 'Kozara', peakName: 'Lisina', lat: 44.9728, lng: 16.9708, ele: 977 },
    { name: 'Manjača', peakName: 'Velika Manjača', lat: 44.5764, lng: 17.0439, ele: 1239 },
    { name: 'Čemernica', peakName: 'Goli vis', lat: 44.5136, lng: 17.2244, ele: 1338 },
    { name: 'Uzlomac', peakName: 'Uzlomac', lat: 44.5964, lng: 17.5150, ele: 1002 },
    { name: 'Borja', peakName: 'Velika Runjevica', lat: 44.5589, lng: 17.6478, ele: 1077 },
    { name: 'Mahinja', peakName: 'Mahinja', lat: 44.4150, lng: 17.8017, ele: 1358 },
    { name: 'Ranča', peakName: 'Ranča', lat: 44.3611, lng: 17.3456, ele: 1464 },
    { name: 'Komar', peakName: 'Komar', lat: 44.1606, lng: 17.4608, ele: 1510 },
    { name: 'Kalin', peakName: 'Kalin', lat: 44.0419, lng: 17.5608, ele: 1530 },
    { name: 'Majevica', peakName: 'Stolice', lat: 44.5681, lng: 18.8806, ele: 916 },
    { name: 'Trebava', peakName: 'Vis', lat: 44.8281, lng: 18.2342, ele: 692 },
    { name: 'Motajica', peakName: 'Gradina', lat: 45.0706, lng: 17.6808, ele: 652 },
    { name: 'Maglić', peakName: 'Maglić', lat: 43.2811, lng: 18.7331, ele: 2386 },
    { name: 'Volujak', peakName: 'Velika Vlasulja', lat: 43.2325, lng: 18.7164, ele: 2336 },
    { name: 'Zelengora', peakName: 'Bregoč', lat: 43.3622, lng: 18.5906, ele: 2014 },
    { name: 'Lelija', peakName: 'Velika Lelija', lat: 43.4258, lng: 18.4878, ele: 2032 },
    { name: 'Javor', peakName: 'Žep', lat: 44.0631, lng: 18.9219, ele: 1537 },
    { name: 'Devetak', peakName: 'Devetak', lat: 43.9978, lng: 18.9692, ele: 1424 },
    { name: 'Ravna planina', peakName: 'Ravna planina', lat: 43.7889, lng: 18.6108, ele: 1420 },
    { name: 'Durmitor', peakName: 'Bobotov kuk', lat: 43.1281, lng: 19.0339, ele: 2523 },
    { name: 'Orjen', peakName: 'Zubački kabao', lat: 42.5697, lng: 18.5453, ele: 1894 },
    { name: 'Biokovo', peakName: 'Sveti Jure', lat: 43.3419, lng: 17.0531, ele: 1762 }
  ]);

  const BALKAN_PEAKS = Object.freeze([
    // Central Bosnia / Zenica / Travnik / Kakanj / Vareš / Zavidovići
    { name: 'Liskovača', mountain: 'Lisac', lat: 44.2857, lng: 17.8293, ele: 1348, subKind: 'peak' },
    { name: 'Jelina', mountain: 'Lisac', lat: 44.2742, lng: 17.8435, ele: 1331, subKind: 'peak' },
    { name: 'Kica', mountain: '', lat: 44.2628, lng: 17.9162, ele: 1053, subKind: 'peak' },
    { name: 'Nemilsko brdo', mountain: '', lat: 44.3168, lng: 17.9265, ele: 821, subKind: 'hill' },
    { name: 'Cvijeće', mountain: '', lat: 44.2521, lng: 17.9408, ele: 943, subKind: 'peak' },
    { name: 'Gavranići', mountain: '', lat: 44.2195, lng: 17.8612, ele: 768, subKind: 'hill' },
    { name: 'Vepar', mountain: '', lat: 44.2368, lng: 17.8648, ele: 1030, subKind: 'peak' },
    { name: 'Galica', mountain: 'Vlašić', lat: 44.2853, lng: 17.6105, ele: 1510, subKind: 'peak' },
    { name: 'Debečak', mountain: 'Vlašić', lat: 44.3075, lng: 17.6692, ele: 1564, subKind: 'peak' },
    { name: 'Pavo', mountain: 'Vlašić', lat: 44.3112, lng: 17.6194, ele: 1819, subKind: 'peak' },
    { name: 'Ljuta greda', mountain: 'Vlašić', lat: 44.3018, lng: 17.5902, ele: 1740, subKind: 'peak' },
    { name: 'Čolan', mountain: '', lat: 44.1972, lng: 17.9918, ele: 885, subKind: 'hill' },
    { name: 'Gola kosa', mountain: 'Hum', lat: 44.1125, lng: 17.9710, ele: 1215, subKind: 'peak' },
    { name: 'Tajan', mountain: 'Tajan', lat: 44.2812, lng: 18.2108, ele: 1297, subKind: 'peak' },
    { name: 'Kamenica', mountain: 'Zvijezda', lat: 44.1875, lng: 18.3910, ele: 1315, subKind: 'peak' },
    { name: 'Zec planina', mountain: 'Vranica', lat: 43.9139, lng: 17.8267, ele: 1845, subKind: 'peak' },
    { name: 'Matorac', mountain: 'Vranica', lat: 43.9522, lng: 17.8136, ele: 1937, subKind: 'peak' },
    { name: 'Ločika', mountain: 'Vranica', lat: 43.9519, lng: 17.7422, ele: 2107, subKind: 'peak' },
    { name: 'Rosinj', mountain: 'Vranica', lat: 43.9631, lng: 17.6947, ele: 2059, subKind: 'peak' },
    { name: 'Krstac', mountain: 'Vranica', lat: 43.9589, lng: 17.7356, ele: 2069, subKind: 'peak' },
    { name: 'Šćit', mountain: 'Vranica', lat: 43.9914, lng: 17.7983, ele: 1781, subKind: 'peak' },
    { name: 'Vitreuša', mountain: 'Vranica', lat: 43.8961, lng: 17.7931, ele: 1919, subKind: 'peak' },
    // Sarajevo / Bjelašnica / Igman / Trebević / Jahorina / Treskavica / Visočica / Ozren
    { name: 'Krvavac', mountain: 'Bjelašnica', lat: 43.6819, lng: 18.2044, ele: 2062, subKind: 'peak' },
    { name: 'Hranisava', mountain: 'Bjelašnica', lat: 43.7336, lng: 18.1464, ele: 1964, subKind: 'peak' },
    { name: 'Mala Vlahinja', mountain: 'Bjelašnica', lat: 43.7025, lng: 18.2156, ele: 2055, subKind: 'peak' },
    { name: 'Obalj', mountain: 'Bjelašnica', lat: 43.6431, lng: 18.1494, ele: 1896, subKind: 'peak' },
    { name: 'Vito', mountain: 'Visočica', lat: 43.5889, lng: 18.2211, ele: 1960, subKind: 'peak' },
    { name: 'Subar', mountain: 'Visočica', lat: 43.5975, lng: 18.2342, ele: 1820, subKind: 'peak' },
    { name: 'Đokin toranj', mountain: 'Treskavica', lat: 43.5961, lng: 18.3469, ele: 2086, subKind: 'peak' },
    { name: 'Barice', mountain: 'Treskavica', lat: 43.6122, lng: 18.3686, ele: 2062, subKind: 'peak' },
    { name: 'Pašina planina', mountain: 'Treskavica', lat: 43.5917, lng: 18.3742, ele: 2070, subKind: 'peak' },
    { name: 'Crepoljsko', mountain: 'Ozren (Sarajevo)', lat: 43.9181, lng: 18.4728, ele: 1525, subKind: 'peak' },
    { name: 'Čolina kapa', mountain: 'Trebević', lat: 43.8414, lng: 18.4369, ele: 1010, subKind: 'viewpoint' },
    { name: 'Sjetlina', mountain: 'Jahorina', lat: 43.7433, lng: 18.5914, ele: 1879, subKind: 'peak' },
    { name: 'Košuta', mountain: 'Jahorina', lat: 43.7294, lng: 18.5597, ele: 1907, subKind: 'peak' },
    // Herzegovina / Prenj / Čvrsnica / Velež / Maglić / Zelengora
    { name: 'Lupoglav', mountain: 'Prenj', lat: 43.5364, lng: 17.8542, ele: 2102, subKind: 'peak' },
    { name: 'Otiš', mountain: 'Prenj', lat: 43.5519, lng: 17.9114, ele: 2097, subKind: 'peak' },
    { name: 'Erać', mountain: 'Prenj', lat: 43.5625, lng: 17.8842, ele: 2082, subKind: 'peak' },
    { name: 'Velika Kapa', mountain: 'Prenj', lat: 43.5758, lng: 17.9056, ele: 2004, subKind: 'peak' },
    { name: 'Veliki Vilinac', mountain: 'Čvrsnica', lat: 43.6358, lng: 17.6194, ele: 2118, subKind: 'peak' },
    { name: 'Hajdučka vrata', mountain: 'Čvrsnica', lat: 43.6478, lng: 17.6514, ele: 2000, subKind: 'viewpoint' },
    { name: 'Drstva', mountain: 'Čvrsnica', lat: 43.6286, lng: 17.6483, ele: 1808, subKind: 'peak' },
    { name: 'Brasina', mountain: 'Velež', lat: 43.3569, lng: 17.9597, ele: 1897, subKind: 'peak' },
    { name: 'Veliki Vran', mountain: 'Vran', lat: 43.6661, lng: 17.5036, ele: 2074, subKind: 'peak' },
    { name: 'Stog', mountain: 'Zelengora', lat: 43.3764, lng: 18.5672, ele: 1821, subKind: 'peak' },
    { name: 'Orlovac', mountain: 'Zelengora', lat: 43.3811, lng: 18.5494, ele: 1962, subKind: 'peak' },
    { name: 'Velika Klekovača', mountain: 'Klekovača', lat: 44.4342, lng: 16.5122, ele: 1962, subKind: 'peak' },
    { name: 'Mala Klekovača', mountain: 'Klekovača', lat: 44.4556, lng: 16.4944, ele: 1761, subKind: 'peak' }
  ]);

  /**
   * Decodes Mapzen / AWS Terrarium RGB pixel values into elevation in meters.
   */
  function decodeTerrariumElev(r, g, b) {
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
    const ele = (r * 256 + g + b / 256) - 32768;
    if (!Number.isFinite(ele) || ele < -500 || ele > 9000) return null;
    return ele;
  }

  /**
   * Converts WGS84 (lat, lng) into Web Mercator tile index (tx, ty) and pixel (px, py)
   * within a 256x256 tile at zoom `z`.
   */
  function latLngToTilePx(lat, lng, z) {
    const n = Math.pow(2, z);
    const latClamped = Math.max(-85.0511, Math.min(85.0511, Number(lat) || 0));
    const latRad = (latClamped * Math.PI) / 180;
    const fx = (((Number(lng) || 0) + 180) / 360) * n;
    const fy = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
    const tx = Math.floor(fx);
    const ty = Math.floor(fy);
    const pxF = (fx - tx) * 256;
    const pyF = (fy - ty) * 256;
    const px = Math.max(0, Math.min(255, Math.floor(pxF)));
    const py = Math.max(0, Math.min(255, Math.floor(pyF)));
    return { tx, ty, px, py, pxF, pyF };
  }

  /**
   * Zero-dependency protobuf decoder for Vector Tile (MVT / .pbf) `mountain_peak`
   * layers (OpenMapTiles / OpenFreeMap schema). Skips all other layers in O(1) and converts
   * point geometries into WGS84 peak records ready for `projectHorizonTargets`.
   */
  function decodeMvtMountainPeaks(rawBytes, z, tx, ty) {
    if (!rawBytes) return [];
    const buf = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
    const totalLen = buf.length;
    if (!totalLen) return [];

    const td = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
    const decodeUtf8 = (start, end) => {
      if (end <= start) return '';
      if (td) return td.decode(buf.subarray(start, end));
      let s = '';
      for (let i = start; i < end; i++) s += String.fromCharCode(buf[i]);
      return s;
    };

    const readVarintObj = (st, limit) => {
      let val = 0, mult = 1, p = st;
      while (p < limit) {
        const b = buf[p++];
        if (mult <= 4503599627370496) val += (b & 0x7f) * mult;
        if ((b & 0x80) === 0) break;
        mult *= 128;
      }
      return { val, pos: p };
    };

    const skipField = (wireType, p, limit) => {
      if (wireType === 0) {
        while (p < limit && (buf[p++] & 0x80) !== 0) {}
        return p;
      }
      if (wireType === 1) return Math.min(limit, p + 8);
      if (wireType === 2) {
        const r = readVarintObj(p, limit);
        return Math.min(limit, r.pos + r.val);
      }
      if (wireType === 5) return Math.min(limit, p + 4);
      return limit;
    };

    const decodeValue = (vStart, vEnd) => {
      let p = vStart;
      while (p < vEnd) {
        const tag = readVarintObj(p, vEnd);
        p = tag.pos;
        const fnum = tag.val >>> 3;
        const wt = tag.val & 7;
        if (fnum === 1 && wt === 2) {
          const l = readVarintObj(p, vEnd);
          return decodeUtf8(l.pos, Math.min(vEnd, l.pos + l.val));
        }
        if (fnum === 2 && wt === 5 && p + 4 <= vEnd) {
          return new DataView(buf.buffer, buf.byteOffset + p, 4).getFloat32(0, true);
        }
        if (fnum === 3 && wt === 1 && p + 8 <= vEnd) {
          return new DataView(buf.buffer, buf.byteOffset + p, 8).getFloat64(0, true);
        }
        if ((fnum === 4 || fnum === 5) && wt === 0) {
          const r = readVarintObj(p, vEnd);
          return r.val;
        }
        if (fnum === 6 && wt === 0) {
          const r = readVarintObj(p, vEnd);
          const u = r.val >>> 0;
          return (u >>> 1) ^ -(u & 1);
        }
        if (fnum === 7 && wt === 0) {
          const r = readVarintObj(p, vEnd);
          return r.val !== 0;
        }
        p = skipField(wt, p, vEnd);
      }
      return null;
    };

    const nTiles = Math.pow(2, z);
    const out = [];
    let pos = 0;

    while (pos < totalLen) {
      const tag = readVarintObj(pos, totalLen);
      pos = tag.pos;
      const fnum = tag.val >>> 3;
      const wt = tag.val & 7;
      if (fnum !== 3 || wt !== 2) {
        pos = skipField(wt, pos, totalLen);
        continue;
      }
      const lLen = readVarintObj(pos, totalLen);
      const layerStart = lLen.pos;
      const layerEnd = Math.min(totalLen, layerStart + lLen.val);
      pos = layerEnd;

      let layerName = '';
      let extent = 4096;
      const keys = [];
      const values = [];
      const featSlices = [];
      let lp = layerStart;
      let skipLayer = false;

      while (lp < layerEnd) {
        const lTag = readVarintObj(lp, layerEnd);
        lp = lTag.pos;
        const lf = lTag.val >>> 3;
        const lwt = lTag.val & 7;
        if (lf === 1 && lwt === 2) {
          const sl = readVarintObj(lp, layerEnd);
          layerName = decodeUtf8(sl.pos, Math.min(layerEnd, sl.pos + sl.val));
          lp = Math.min(layerEnd, sl.pos + sl.val);
          if (layerName !== 'mountain_peak') {
            skipLayer = true;
            break;
          }
        } else if (lf === 2 && lwt === 2) {
          const fl = readVarintObj(lp, layerEnd);
          const fEnd = Math.min(layerEnd, fl.pos + fl.val);
          featSlices.push(fl.pos, fEnd);
          lp = fEnd;
        } else if (lf === 3 && lwt === 2) {
          const kl = readVarintObj(lp, layerEnd);
          const kEnd = Math.min(layerEnd, kl.pos + kl.val);
          keys.push(decodeUtf8(kl.pos, kEnd));
          lp = kEnd;
        } else if (lf === 4 && lwt === 2) {
          const vl = readVarintObj(lp, layerEnd);
          const vEnd = Math.min(layerEnd, vl.pos + vl.val);
          values.push(decodeValue(vl.pos, vEnd));
          lp = vEnd;
        } else if (lf === 5 && lwt === 0) {
          const ev = readVarintObj(lp, layerEnd);
          if (ev.val > 0) extent = ev.val;
          lp = ev.pos;
        } else {
          lp = skipField(lwt, lp, layerEnd);
        }
      }

      if (skipLayer || layerName !== 'mountain_peak' || !featSlices.length) continue;

      for (let fi = 0; fi < featSlices.length; fi += 2) {
        let fp = featSlices[fi];
        const fEnd = featSlices[fi + 1];
        let geomType = 0;
        const tagsArr = [];
        const geomArr = [];

        while (fp < fEnd) {
          const fTag = readVarintObj(fp, fEnd);
          fp = fTag.pos;
          const ff = fTag.val >>> 3;
          const fwt = fTag.val & 7;
          if (ff === 2 && fwt === 2) {
            const tl = readVarintObj(fp, fEnd);
            let tp = tl.pos;
            const tEnd = Math.min(fEnd, tl.pos + tl.val);
            while (tp < tEnd) {
              const tv = readVarintObj(tp, tEnd);
              tagsArr.push(tv.val);
              tp = tv.pos;
            }
            fp = tEnd;
          } else if (ff === 2 && fwt === 0) {
            const tv = readVarintObj(fp, fEnd);
            tagsArr.push(tv.val);
            fp = tv.pos;
          } else if (ff === 3 && fwt === 0) {
            const gv = readVarintObj(fp, fEnd);
            geomType = gv.val;
            fp = gv.pos;
          } else if (ff === 4 && fwt === 2) {
            const gl = readVarintObj(fp, fEnd);
            let gp = gl.pos;
            const gEnd = Math.min(fEnd, gl.pos + gl.val);
            while (gp < gEnd) {
              const gv = readVarintObj(gp, gEnd);
              geomArr.push(gv.val);
              gp = gv.pos;
            }
            fp = gEnd;
          } else {
            fp = skipField(fwt, fp, fEnd);
          }
        }

        // Only POINT geometries (geomType === 1)
        if (geomType !== 1 || geomArr.length < 3) continue;

        const props = {};
        for (let ti = 0; ti + 1 < tagsArr.length; ti += 2) {
          const k = keys[tagsArr[ti]];
          if (k !== undefined) props[k] = values[tagsArr[ti + 1]];
        }

        const rawName = props.name != null ? String(props.name).trim() : '';
        const nameBs = props['name:bs'] != null ? String(props['name:bs']).trim() : '';
        const nameHr = props['name:hr'] != null ? String(props['name:hr']).trim() : '';
        const nameEn = props['name:en'] != null ? String(props['name:en']).trim() : '';
        const nameLatin = props['name:latin'] != null ? String(props['name:latin']).trim() : '';
        const nameInt = props.name_int != null ? String(props.name_int).trim() : '';

        let name = '';
        if (rawName && rawName.indexOf(' / ') >= 0) {
          name = nameBs || nameHr || nameEn || rawName.split(' / ')[0].trim();
        } else if (rawName && /[^\u0000-\u024F\u0400-\u04FF\u1E00-\u1EFF\s\d\-.,'’"()\/]/.test(rawName)) {
          name = nameBs || nameHr || nameEn || nameLatin || nameInt || rawName;
        } else {
          name = rawName || nameBs || nameHr || nameEn || nameLatin || nameInt;
        }
        if (!name) continue;

        const eleRaw = props.ele != null ? Number(props.ele) : NaN;
        const ele = Number.isFinite(eleRaw) && eleRaw >= -500 && eleRaw <= 9000 ? Math.round(eleRaw) : null;
        const cls = String(props.class || '').toLowerCase();
        let kind = 'peak', subKind = 'peak';
        if (cls === 'volcano') { kind = 'volcano'; subKind = 'volcano'; }
        else if (cls === 'saddle' || cls === 'mountain_pass') { kind = 'saddle'; subKind = 'saddle'; }
        else if (cls === 'hill') { kind = 'hill'; subKind = 'hill'; }

        const rankNum = props.rank != null ? Number(props.rank) : NaN;
        const famous = Number.isFinite(rankNum) && rankNum <= 3;

        let cx = 0, cy = 0, gi = 0;
        while (gi < geomArr.length) {
          const cmdInt = geomArr[gi++];
          const cmdId = cmdInt & 7;
          const count = cmdInt >>> 3;
          if (cmdId === 1) {
            for (let c = 0; c < count && gi + 1 < geomArr.length; c++) {
              const dxu = geomArr[gi++] >>> 0;
              const dyu = geomArr[gi++] >>> 0;
              cx += (dxu >>> 1) ^ -(dxu & 1);
              cy += (dyu >>> 1) ^ -(dyu & 1);
              // Keep strictly inside [0, extent) so tile-buffer duplicates across adjacent tiles never collide
              if (cx >= 0 && cx < extent && cy >= 0 && cy < extent) {
                const lng = ((tx + cx / extent) / nTiles) * 360 - 180;
                const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + cy / extent)) / nTiles)));
                const lat = (latRad * 180) / Math.PI;
                out.push({
                  name,
                  lat,
                  lng,
                  ele,
                  kind,
                  subKind,
                  famous,
                  prominence: 0,
                  source: 'mvt'
                });
              }
            }
          } else {
            break;
          }
        }
      }
    }

    return out;
  }

  /**
   * Zero-dependency full OpenMapTiles protobuf decoder for Canvas 2D offline vector map
   * rendering. Extracts only cartographic layers (landcover, landuse, park, water, waterway,
   * building, boundary, transportation, place, mountain_peak, transportation_name) and skips
   * unused layers in O(1).
   */
  function decodeMvtVectorTile(rawBytes, wantedOverride) {
    const empty = {};
    if (!rawBytes) return empty;
    const buf = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
    const totalLen = buf.length;
    if (!totalLen) return empty;

    const WANTED = wantedOverride || {
      landcover: 1, landuse: 1, park: 1, water: 1, water_name: 1, waterway: 1,
      building: 1, boundary: 1, transportation: 1, place: 1,
      mountain_peak: 1, transportation_name: 1, poi: 1
    };

    const td = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
    const decodeUtf8 = (start, end) => {
      if (end <= start) return '';
      if (td) return td.decode(buf.subarray(start, end));
      let s = '';
      for (let i = start; i < end; i++) s += String.fromCharCode(buf[i]);
      return s;
    };

    const readVarintObj = (st, limit) => {
      let val = 0, mult = 1, p = st;
      while (p < limit) {
        const b = buf[p++];
        if (mult <= 4503599627370496) val += (b & 0x7f) * mult;
        if ((b & 0x80) === 0) break;
        mult *= 128;
      }
      return { val, pos: p };
    };

    const skipField = (wireType, p, limit) => {
      if (wireType === 0) {
        while (p < limit && (buf[p++] & 0x80) !== 0) {}
        return p;
      }
      if (wireType === 1) return Math.min(limit, p + 8);
      if (wireType === 2) {
        const r = readVarintObj(p, limit);
        return Math.min(limit, r.pos + r.val);
      }
      if (wireType === 5) return Math.min(limit, p + 4);
      return limit;
    };

    const decodeValue = (vStart, vEnd) => {
      let p = vStart;
      while (p < vEnd) {
        const tag = readVarintObj(p, vEnd);
        p = tag.pos;
        const fnum = tag.val >>> 3;
        const wt = tag.val & 7;
        if (fnum === 1 && wt === 2) {
          const l = readVarintObj(p, vEnd);
          return decodeUtf8(l.pos, Math.min(vEnd, l.pos + l.val));
        }
        if (fnum === 2 && wt === 5 && p + 4 <= vEnd) {
          return new DataView(buf.buffer, buf.byteOffset + p, 4).getFloat32(0, true);
        }
        if (fnum === 3 && wt === 1 && p + 8 <= vEnd) {
          return new DataView(buf.buffer, buf.byteOffset + p, 8).getFloat64(0, true);
        }
        if ((fnum === 4 || fnum === 5) && wt === 0) {
          return readVarintObj(p, vEnd).val;
        }
        if (fnum === 6 && wt === 0) {
          const u = readVarintObj(p, vEnd).val >>> 0;
          return (u >>> 1) ^ -(u & 1);
        }
        if (fnum === 7 && wt === 0) {
          return readVarintObj(p, vEnd).val !== 0;
        }
        p = skipField(wt, p, vEnd);
      }
      return null;
    };

    const pickCleanLabel = (props) => {
      const rawName = props.name != null ? String(props.name).trim() : '';
      const nameBs = props['name:bs'] != null ? String(props['name:bs']).trim() : '';
      const nameHr = props['name:hr'] != null ? String(props['name:hr']).trim() : '';
      const nameEn = props['name:en'] != null ? String(props['name:en']).trim() : '';
      const nameLatin = props['name:latin'] != null ? String(props['name:latin']).trim() : '';
      const nameInt = props.name_int != null ? String(props.name_int).trim() : '';
      if (rawName && rawName.indexOf(' / ') >= 0) {
        return nameBs || nameHr || nameEn || rawName.split(' / ')[0].trim();
      }
      if (rawName && /[^\u0000-\u024F\u0400-\u04FF\u1E00-\u1EFF\s\d\-.,'’"()\/]/.test(rawName)) {
        return nameBs || nameHr || nameEn || nameLatin || nameInt || rawName;
      }
      return rawName || nameBs || nameHr || nameEn || nameLatin || nameInt || '';
    };

    const layers = {};
    let pos = 0;

    while (pos < totalLen) {
      const tag = readVarintObj(pos, totalLen);
      pos = tag.pos;
      const fnum = tag.val >>> 3;
      const wt = tag.val & 7;
      if (fnum !== 3 || wt !== 2) {
        pos = skipField(wt, pos, totalLen);
        continue;
      }
      const lLen = readVarintObj(pos, totalLen);
      const layerStart = lLen.pos;
      const layerEnd = Math.min(totalLen, layerStart + lLen.val);
      pos = layerEnd;

      let layerName = '';
      let extent = 4096;
      const keys = [];
      const values = [];
      const featSlices = [];
      let lp = layerStart;
      let skipLayer = false;

      while (lp < layerEnd) {
        const lTag = readVarintObj(lp, layerEnd);
        lp = lTag.pos;
        const lf = lTag.val >>> 3;
        const lwt = lTag.val & 7;
        if (lf === 1 && lwt === 2) {
          const sl = readVarintObj(lp, layerEnd);
          layerName = decodeUtf8(sl.pos, Math.min(layerEnd, sl.pos + sl.val));
          lp = Math.min(layerEnd, sl.pos + sl.val);
          if (!WANTED[layerName]) {
            skipLayer = true;
            break;
          }
        } else if (lf === 2 && lwt === 2) {
          const fl = readVarintObj(lp, layerEnd);
          const fEnd = Math.min(layerEnd, fl.pos + fl.val);
          featSlices.push(fl.pos, fEnd);
          lp = fEnd;
        } else if (lf === 3 && lwt === 2) {
          const kl = readVarintObj(lp, layerEnd);
          const kEnd = Math.min(layerEnd, kl.pos + kl.val);
          keys.push(decodeUtf8(kl.pos, kEnd));
          lp = kEnd;
        } else if (lf === 4 && lwt === 2) {
          const vl = readVarintObj(lp, layerEnd);
          const vEnd = Math.min(layerEnd, vl.pos + vl.val);
          values.push(decodeValue(vl.pos, vEnd));
          lp = vEnd;
        } else if (lf === 5 && lwt === 0) {
          const ev = readVarintObj(lp, layerEnd);
          if (ev.val > 0) extent = ev.val;
          lp = ev.pos;
        } else {
          lp = skipField(lwt, lp, layerEnd);
        }
      }

      if (skipLayer || !WANTED[layerName] || !featSlices.length) continue;

      const needName = layerName === 'place' || layerName === 'mountain_peak' ||
        layerName === 'transportation_name' || layerName === 'park' ||
        layerName === 'poi' || layerName === 'water_name' || layerName === 'waterway';
      const feats = [];

      for (let fi = 0; fi < featSlices.length; fi += 2) {
        let fp = featSlices[fi];
        const fEnd = featSlices[fi + 1];
        let geomType = 0;
        const tagsArr = [];
        const geomArr = [];

        while (fp < fEnd) {
          const fTag = readVarintObj(fp, fEnd);
          fp = fTag.pos;
          const ff = fTag.val >>> 3;
          const fwt = fTag.val & 7;
          if (ff === 2 && fwt === 2) {
            const tl = readVarintObj(fp, fEnd);
            let tp = tl.pos;
            const tEnd = Math.min(fEnd, tl.pos + tl.val);
            while (tp < tEnd) {
              const tv = readVarintObj(tp, tEnd);
              tagsArr.push(tv.val);
              tp = tv.pos;
            }
            fp = tEnd;
          } else if (ff === 2 && fwt === 0) {
            const tv = readVarintObj(fp, fEnd);
            tagsArr.push(tv.val);
            fp = tv.pos;
          } else if (ff === 3 && fwt === 0) {
            const gv = readVarintObj(fp, fEnd);
            geomType = gv.val;
            fp = gv.pos;
          } else if (ff === 4 && fwt === 2) {
            const gl = readVarintObj(fp, fEnd);
            let gp = gl.pos;
            const gEnd = Math.min(fEnd, gl.pos + gl.val);
            while (gp < gEnd) {
              const gv = readVarintObj(gp, gEnd);
              geomArr.push(gv.val);
              gp = gv.pos;
            }
            fp = gEnd;
          } else {
            fp = skipField(fwt, fp, fEnd);
          }
        }

        if ((geomType !== 1 && geomType !== 2 && geomType !== 3) || !geomArr.length) continue;

        const props = {};
        for (let ti = 0; ti + 1 < tagsArr.length; ti += 2) {
          const k = keys[tagsArr[ti]];
          if (k !== undefined) props[k] = values[tagsArr[ti + 1]];
        }
        if (needName) props._label = pickCleanLabel(props);

        // Decode MVT geometry commands: 1=MoveTo, 2=LineTo, 7=ClosePath
        const rings = [];
        let cur = null;
        let cx = 0, cy = 0, gi = 0;
        while (gi < geomArr.length) {
          const cmdInt = geomArr[gi++];
          const cmdId = cmdInt & 7;
          const count = cmdInt >>> 3;
          if (cmdId === 1) {
            for (let c = 0; c < count && gi + 1 < geomArr.length; c++) {
              const dxu = geomArr[gi++] >>> 0;
              const dyu = geomArr[gi++] >>> 0;
              cx += (dxu >>> 1) ^ -(dxu & 1);
              cy += (dyu >>> 1) ^ -(dyu & 1);
              if (geomType === 1) {
                rings.push([cx, cy]);
              } else {
                cur = [cx, cy];
                rings.push(cur);
              }
            }
          } else if (cmdId === 2) {
            if (!cur) { cur = [cx, cy]; rings.push(cur); }
            for (let c = 0; c < count && gi + 1 < geomArr.length; c++) {
              const dxu = geomArr[gi++] >>> 0;
              const dyu = geomArr[gi++] >>> 0;
              cx += (dxu >>> 1) ^ -(dxu & 1);
              cy += (dyu >>> 1) ^ -(dyu & 1);
              cur.push(cx, cy);
            }
          } else if (cmdId === 7) {
            // ClosePath handled by ctx.closePath() for polygons
          } else {
            break;
          }
        }

        if (rings.length) {
          feats.push({ type: geomType, props, rings });
        }
      }

      if (feats.length) {
        layers[layerName] = { extent, features: feats };
      }
    }

    return layers;
  }

  /**
   * Fast O(1)-skip extractor converting ONLY hiking trails, forest tracks, and alpine/civic POIs
   * from a cached OpenFreeMap MVT PBF tile (z, x, y) into WGS84 GeoJSON features for mid-zoom
   * display (Z11-Z13.99 trails & tracks, Z12-Z13.99 POIs) where OpenMapTiles omits them from
   * lower-zoom vector tiles.
   */
  const ALPTOPO_DETAIL_TRAIL_SUBS = Object.freeze({
    path: 1, footway: 1, steps: 1, bridleway: 1, hiking: 1, trail: 1
  });
  const ALPTOPO_DETAIL_POI_ALLOWED = Object.freeze({
    alpine_hut: 1, wilderness_hut: 1, shelter: 1, lean_to: 1, basic_hut: 1,
    camp_site: 1, caravan_site: 1, campsite: 1,
    drinking_water: 1, water_well: 1, spring: 1, fountain: 1, water_tap: 1,
    viewpoint: 1, waterfall: 1, guidepost: 1, route_marker: 1, saddle: 1, pass: 1,
    parking: 1, fuel: 1, restaurant: 1, cafe: 1, fast_food: 1, bar: 1, pub: 1, biergarten: 1,
    pharmacy: 1, hospital: 1, clinic: 1, supermarket: 1, grocery: 1, convenience: 1, bakery: 1,
    hotel: 1, motel: 1, hostel: 1, guest_house: 1, chalet: 1, apartment: 1, lodging: 1,
    place_of_worship: 1, castle: 1, ruins: 1, monument: 1, memorial: 1, museum: 1,
    attraction: 1, archaeological_site: 1, fort: 1, tower: 1, cave_entrance: 1, cave: 1,
    picnic_site: 1, information: 1, bus_stop: 1
  });

  const ALPTOPO_DETAIL_ROAD_CLASSES = Object.freeze({
    minor: 1, unclassified: 1, residential: 1, service: 1, tertiary: 1, secondary: 1
  });

  function extractAlpTopoDetailGeoJson(rawBytes, z, x, y) {
    const trails = [];
    const pois = [];
    const roads = [];
    if (!rawBytes || !Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y)) {
      return { trails, pois, roads };
    }
    const decoded = decodeMvtVectorTile(rawBytes, { transportation: 1, poi: 1 });
    const n = Math.pow(2, z);
    const radToDeg = 180 / Math.PI;
    const toLngLat = (tx, ty, ext) => {
      const lng = ((x + tx / ext) / n) * 360 - 180;
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + ty / ext) / n))) * radToDeg;
      return [lng, lat];
    };

    const trans = decoded.transportation;
    if (trans && Array.isArray(trans.features)) {
      const ext = trans.extent || 4096;
      for (let i = 0; i < trans.features.length; i++) {
        const f = trans.features[i];
        if (f.type !== 2 || !f.rings || !f.rings.length) continue;
        const p = f.props || {};
        const cls = p.class || '';
        const sub = p.subclass || '';
        const isTrail = cls === 'path' || !!ALPTOPO_DETAIL_TRAIL_SUBS[sub];
        const isTrack = !isTrail && cls === 'track';
        const isRoad = !isTrail && !isTrack && !!ALPTOPO_DETAIL_ROAD_CLASSES[cls];
        if (!isTrail && !isTrack && !isRoad) continue;
        const props = { class: cls, subclass: sub };
        for (let r = 0; r < f.rings.length; r++) {
          const ring = f.rings[r];
          if (!ring || ring.length < 4) continue;
          const coords = [];
          for (let j = 0; j + 1 < ring.length; j += 2) {
            coords.push(toLngLat(ring[j], ring[j + 1], ext));
          }
          if (coords.length >= 2) {
            const feat = {
              type: 'Feature',
              properties: props,
              geometry: { type: 'LineString', coordinates: coords }
            };
            if (isRoad) roads.push(feat);
            else trails.push(feat);
          }
        }
      }
    }

    const poiLayer = decoded.poi;
    if (poiLayer && Array.isArray(poiLayer.features)) {
      const ext = poiLayer.extent || 4096;
      for (let i = 0; i < poiLayer.features.length; i++) {
        const f = poiLayer.features[i];
        if (f.type !== 1 || !f.rings || !f.rings.length) continue;
        const p = f.props || {};
        const key = p.subclass || p.class || '';
        if (!ALPTOPO_DETAIL_POI_ALLOWED[key]) continue;
        const props = {
          class: p.class || '',
          subclass: p.subclass || ''
        };
        if (p['name:bs']) props['name:bs'] = p['name:bs'];
        if (p['name:hr']) props['name:hr'] = p['name:hr'];
        if (p['name:sr-Latn']) props['name:sr-Latn'] = p['name:sr-Latn'];
        if (p['name:latin']) props['name:latin'] = p['name:latin'];
        if (p.name) props.name = p.name;
        for (let r = 0; r < f.rings.length; r++) {
          const pt = f.rings[r];
          if (!pt || pt.length < 2) continue;
          // Exclude tile-buffer duplicates outside [0, extent) so adjacent Z14 tiles never double-place POIs
          if (pt[0] < 0 || pt[0] >= ext || pt[1] < 0 || pt[1] >= ext) continue;
          pois.push({
            type: 'Feature',
            properties: props,
            geometry: { type: 'Point', coordinates: toLngLat(pt[0], pt[1], ext) }
          });
        }
      }
    }

    return { trails, pois, roads };
  }

  /**
   * Formats a junction-to-junction road/trail segment distance into concise alpine topo text
   * (e.g. "450 m", "1.2 km").
   */
  function formatSegmentDistanceLabel(meters) {
    const m = Number(meters);
    if (!Number.isFinite(m) || m <= 0) return '';
    if (m < 1000) {
      const rounded = Math.max(10, Math.round(m / 10) * 10);
      if (rounded >= 1000) return '1.0 km';
      return rounded + ' m';
    }
    if (m < 10000) {
      return (m / 1000).toFixed(1) + ' km';
    }
    return Math.round(m / 1000) + ' km';
  }

  /**
   * Dynamically builds worldwide junction-to-junction road & trail segment distance labels
   * (red alpine topo text in m/km along paths, forest tracks, and rural roads) from GeoJSON
   * LineStrings extracted from visible MVT tiles.
   * - Splits polylines at true T-junctions / crossroads (degree >= 3)
   * - Stitches tile-boundary cuts cleanly across degree-2 pass-through nodes
   * - Filters out short stubs (< minDistM) and caps visible labels for 60 FPS mobile rendering.
   */
  function buildRoadSegmentDistanceLabels(features, opts = {}) {
    const empty = { type: 'FeatureCollection', features: [] };
    if (!Array.isArray(features) || !features.length) return empty;

    const minDistM = opts.minDistM != null ? Math.max(50, Number(opts.minDistM)) : 150;
    const maxLabels = opts.maxLabels != null ? Math.max(1, Math.min(120, Number(opts.maxLabels))) : 60;
    const minLabelSpacingM = opts.minLabelSpacingM != null ? Math.max(40, Number(opts.minLabelSpacingM)) : 160;
    const bounds = opts.bounds || null; // { south, north, west, east }

    const nodeKey = (pt) => Math.round(pt[0] * 10000) + ',' + Math.round(pt[1] * 10000);
    const kindOf = (props) => {
      const cls = (props && props.class) || '';
      const sub = (props && props.subclass) || '';
      if (cls === 'path' || ALPTOPO_DETAIL_TRAIL_SUBS[sub]) return 'trail';
      if (cls === 'track') return 'track';
      if (ALPTOPO_DETAIL_ROAD_CLASSES[cls]) return 'road';
      return '';
    };
    const kindPriority = { trail: 0, track: 1, road: 2 };

    // 1) Collect eligible polylines & deduplicate exact tile-buffer copies
    const seenSig = new Set();
    const ways = [];
    for (let i = 0; i < features.length; i++) {
      const f = features[i];
      if (!f || !f.geometry || f.geometry.type !== 'LineString') continue;
      const coords = f.geometry.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const kind = kindOf(f.properties);
      if (!kind) continue;

      const k0 = nodeKey(coords[0]);
      const k1 = nodeKey(coords[coords.length - 1]);
      const km = nodeKey(coords[coords.length >> 1]);
      const sig = (k0 < k1 ? (k0 + '|' + k1) : (k1 + '|' + k0)) + '|' + km + '|' + kind;
      if (seenSig.has(sig)) continue;
      seenSig.add(sig);
      ways.push({ kind, coords });
    }
    if (!ways.length) return empty;

    // 2) Count how many distinct ways touch each quantized coordinate so interior T-junctions are split
    const wayTouchCount = new Map();
    for (let w = 0; w < ways.length; w++) {
      const coords = ways[w].coords;
      const localKeys = new Set();
      for (let i = 0; i < coords.length; i++) {
        localKeys.add(nodeKey(coords[i]));
      }
      for (const k of localKeys) {
        wayTouchCount.set(k, (wayTouchCount.get(k) || 0) + 1);
      }
    }

    // 3) Split ways at interior shared junction nodes into atomic undirected graph edges
    const edges = [];
    const adj = new Map();
    const addAdj = (k, edgeIdx) => {
      let list = adj.get(k);
      if (!list) { list = []; adj.set(k, list); }
      list.push(edgeIdx);
    };

    for (let w = 0; w < ways.length; w++) {
      const { kind, coords } = ways[w];
      let segStart = 0;
      for (let i = 1; i < coords.length; i++) {
        const isLast = i === coords.length - 1;
        const k = nodeKey(coords[i]);
        const isInteriorJunction = !isLast && (wayTouchCount.get(k) || 0) >= 2;
        if (isLast || isInteriorJunction) {
          const slice = coords.slice(segStart, i + 1);
          if (slice.length >= 2) {
            const a = nodeKey(slice[0]);
            const b = nodeKey(slice[slice.length - 1]);
            const idx = edges.length;
            edges.push({ kind, coords: slice, a, b, used: false });
            addAdj(a, idx);
            if (b !== a) addAdj(b, idx);
          }
          segStart = i;
        }
      }
    }

    // Helper: determines if a node is a simple degree-2 pass-through of the same way kind (e.g. tile cut)
    const isPassThrough = (k, expectedKind) => {
      const list = adj.get(k);
      if (!list || list.length !== 2) return false;
      return edges[list[0]].kind === expectedKind && edges[list[1]].kind === expectedKind;
    };

    // 4) Trace maximal non-branching chains between true junctions / endpoints
    const chains = [];
    const traceFrom = (startNode, startEdgeIdx) => {
      const e0 = edges[startEdgeIdx];
      e0.used = true;
      const kind = e0.kind;
      let pts = e0.a === startNode ? e0.coords.slice() : e0.coords.slice().reverse();
      let curNode = e0.a === startNode ? e0.b : e0.a;

      let guard = 0;
      while (curNode !== startNode && isPassThrough(curNode, kind) && guard++ < 64) {
        const list = adj.get(curNode);
        const nextIdx = !edges[list[0]].used ? list[0] : (!edges[list[1]].used ? list[1] : -1);
        if (nextIdx < 0) break;
        const ne = edges[nextIdx];
        ne.used = true;
        const segPts = ne.a === curNode ? ne.coords : ne.coords.slice().reverse();
        for (let j = 1; j < segPts.length; j++) pts.push(segPts[j]);
        curNode = ne.a === curNode ? ne.b : ne.a;
      }
      chains.push({ kind, coords: pts });
    };

    // Start from every junction or terminal node (non pass-through)
    for (let i = 0; i < edges.length; i++) {
      if (edges[i].used) continue;
      const e = edges[i];
      if (!isPassThrough(e.a, e.kind)) {
        traceFrom(e.a, i);
      } else if (!isPassThrough(e.b, e.kind)) {
        traceFrom(e.b, i);
      }
    }
    // Handle any remaining pure closed loops
    for (let i = 0; i < edges.length; i++) {
      if (!edges[i].used) traceFrom(edges[i].a, i);
    }

    // 5) Measure exact Haversine length & midpoint for each chain, filter by minDistM & viewport
    const candidates = [];
    for (let c = 0; c < chains.length; c++) {
      const { kind, coords } = chains[c];
      if (coords.length < 2) continue;
      let totalM = 0;
      const cumM = [0];
      for (let i = 1; i < coords.length; i++) {
        const d = haversineApproxM(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
        totalM += d;
        cumM.push(totalM);
      }
      if (totalM < minDistM) continue;

      // Interpolate a point at distance `targetM` along the chain
      const pointAtDist = (targetM) => {
        const clamped = Math.max(0, Math.min(totalM, targetM));
        for (let i = 1; i < cumM.length; i++) {
          if (cumM[i] >= clamped) {
            const segLen = cumM[i] - cumM[i - 1];
            const t = segLen > 0 ? (clamped - cumM[i - 1]) / segLen : 0;
            return [
              coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t,
              coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t
            ];
          }
        }
        return coords[coords.length - 1];
      };

      // Find the straightest interior spot near the middle [35%..65%] of the chain so labels align cleanly
      // along winding mountain trails without kinking glyphs or getting dropped on sharp switchbacks
      const halfSpan = Math.min(75, Math.max(25, totalM * 0.16));
      let bestDist = totalM * 0.5;
      let bestStraight = -1;
      const probes = [0.5, 0.42, 0.58, 0.35, 0.65];
      for (let p = 0; p < probes.length; p++) {
        const dMid = totalM * probes[p];
        const dA = Math.max(0, dMid - halfSpan);
        const dB = Math.min(totalM, dMid + halfSpan);
        const pA = pointAtDist(dA);
        const pB = pointAtDist(dB);
        const arc = dB - dA;
        if (arc < 20) continue;
        const chord = haversineApproxM(pA[1], pA[0], pB[1], pB[0]);
        const ratio = chord / arc;
        if (ratio > bestStraight) {
          bestStraight = ratio;
          bestDist = dMid;
        }
      }

      const midPt = pointAtDist(bestDist);
      const chordA = pointAtDist(Math.max(0, bestDist - halfSpan));
      const chordB = pointAtDist(Math.min(totalM, bestDist + halfSpan));
      const labelCoords = (haversineApproxM(chordA[1], chordA[0], chordB[1], chordB[0]) >= 15)
        ? [chordA, chordB]
        : coords;

      if (bounds) {
        if (midPt[1] < bounds.south || midPt[1] > bounds.north || midPt[0] < bounds.west || midPt[0] > bounds.east) {
          continue;
        }
      }

      const label = formatSegmentDistanceLabel(totalM);
      if (!label) continue;

      candidates.push({
        kind,
        priority: kindPriority[kind] != null ? kindPriority[kind] : 3,
        distM: totalM,
        label,
        midPt,
        coords: labelCoords
      });
    }

    // 6) Prioritize trails > tracks > rural roads, then longer segments; enforce spacing & mobile cap
    candidates.sort((a, b) => (a.priority - b.priority) || (b.distM - a.distM));

    const acceptedMidPts = [];
    const outFeatures = [];
    for (let i = 0; i < candidates.length && outFeatures.length < maxLabels; i++) {
      const cand = candidates[i];
      let tooClose = false;
      for (let j = 0; j < acceptedMidPts.length; j++) {
        const p = acceptedMidPts[j];
        if (haversineApproxM(cand.midPt[1], cand.midPt[0], p[1], p[0]) < minLabelSpacingM) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      acceptedMidPts.push(cand.midPt);
      outFeatures.push({
        type: 'Feature',
        properties: {
          label: cand.label,
          distM: Math.round(cand.distM),
          kind: cand.kind,
          sortKey: cand.priority * 100 + Math.max(0, 99 - Math.min(99, Math.floor(cand.distM / 50)))
        },
        geometry: {
          type: 'LineString',
          coordinates: cand.coords
        }
      });
    }

    return { type: 'FeatureCollection', features: outFeatures };
  }

  // ==================== CURVED ATLAS LABELS (SEAS, LAKES & MOUNTAIN MASSIFS) ====================
  const ATLAS_SEA_CLASSES = Object.freeze({
    ocean: 1, sea: 1, bay: 1, gulf: 1, strait: 1, sound: 1, fjord: 1
  });

  const ATLAS_WATER_POLY_CLASSES = Object.freeze({
    lake: 1, pond: 1, reservoir: 1, basin: 1, ocean: 1, sea: 1, bay: 1
  });

  const ATLAS_MOUNTAIN_RANGE_CLASSES = Object.freeze({
    mountain_range: 1, ridge: 1, massif: 1
  });

  const ATLAS_EXCLUDED_PEAK_CLASSES = Object.freeze({
    peak: 1, volcano: 1, saddle: 1, mountain_peak: 1
  });

  function isValidAtlasMountainRangeFeature(props, sourceLayer = '') {
    if (!props || typeof props !== 'object') return false;
    const layer = String(sourceLayer || props.sourceLayer || '').toLowerCase();
    // Never accept individual peaks from mountain_peak layer
    if (layer === 'mountain_peak') return false;
    // Never accept any feature carrying a summit elevation (ele)
    if (props.ele !== undefined && props.ele !== null && String(props.ele).trim() !== '') return false;
    const cls = String(props.class || props.cls || '').toLowerCase();
    const sub = String(props.subclass || '').toLowerCase();
    if (ATLAS_EXCLUDED_PEAK_CLASSES[cls] || ATLAS_EXCLUDED_PEAK_CLASSES[sub]) return false;
    if (ATLAS_MOUNTAIN_RANGE_CLASSES[cls] || ATLAS_MOUNTAIN_RANGE_CLASSES[sub]) return true;
    return layer === 'mountain_range';
  }

  function _pickAtlasLocalizedName(p) {
    if (!p) return '';
    const raw = p['name:bs'] || p['name:hr'] || p['name:sr-Latn'] || p['name:latin'] || p.name || p._label || '';
    return String(raw).trim();
  }

  function _cleanMountainAtlasName(name) {
    let s = String(name || '').trim();
    if (!s) return '';
    // Strip trailing parenthetical type annotations like " (planina)" or " (vrh)" for clean atlas typography
    s = s.replace(/\s*\((?:planina|vrh|peak|mountain|mt\.?|massif|masiv)\)\s*$/i, '').trim();
    return s;
  }

  function _normalizeAtlasKey(name) {
    return String(name || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  /**
   * Computes the weighted centroid, principal axis orientation, eccentricity, and projected
   * major/minor spans of a 2D point set using analytic 2x2 covariance eigendecomposition.
   * Always normalizes the principal axis left-to-right and clamps extreme vertical angles
   * so curved atlas text stays upright and effortless to read.
   */
  function computePrincipalAxis2D(points, opts = {}) {
    if (!Array.isArray(points) || !points.length) {
      return { cx: 0, cy: 0, angleRad: 0, eccentricity: 1, majorSpan: 0, minorSpan: 0, count: 0 };
    }
    const maxAngleRad = Number.isFinite(opts.maxAngleRad) ? opts.maxAngleRad : (58 * Math.PI / 180);
    const minEcc = Number.isFinite(opts.minEccentricity) ? opts.minEccentricity : 1.35;

    let sw = 0, sx = 0, sy = 0;
    const valid = [];
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      const w = Number.isFinite(pt.w) && pt.w > 0 ? pt.w : 1;
      sw += w;
      sx += pt.x * w;
      sy += pt.y * w;
      valid.push({ x: pt.x, y: pt.y, w });
    }
    if (!valid.length || sw <= 0) {
      return { cx: 0, cy: 0, angleRad: 0, eccentricity: 1, majorSpan: 0, minorSpan: 0, count: 0 };
    }
    const cx = sx / sw;
    const cy = sy / sw;
    if (valid.length < 2) {
      return { cx, cy, angleRad: 0, eccentricity: 1, majorSpan: 0, minorSpan: 0, count: valid.length };
    }

    let cxx = 0, cxy = 0, cyy = 0;
    for (let i = 0; i < valid.length; i++) {
      const dx = valid[i].x - cx;
      const dy = valid[i].y - cy;
      const w = valid[i].w;
      cxx += w * dx * dx;
      cxy += w * dx * dy;
      cyy += w * dy * dy;
    }
    cxx /= sw;
    cxy /= sw;
    cyy /= sw;

    const trace = cxx + cyy;
    const diff = cxx - cyy;
    const disc = Math.sqrt(Math.max(0, diff * diff + 4 * cxy * cxy));
    const lambda1 = 0.5 * (trace + disc);
    const lambda2 = Math.max(0, 0.5 * (trace - disc));
    const eccentricity = lambda2 > 1e-9 ? (lambda1 / lambda2) : (lambda1 > 1e-9 ? 100 : 1);

    // Analytic eigenvector for lambda1
    let ux = 1, uy = 0;
    if (Math.abs(cxy) > 1e-12) {
      ux = lambda1 - cyy;
      uy = cxy;
    } else if (cyy > cxx) {
      ux = 0;
      uy = 1;
    }
    const len = Math.hypot(ux, uy) || 1;
    ux /= len;
    uy /= len;
    // Normalize strictly left-to-right so text never flips
    if (ux < 0 || (ux === 0 && uy < 0)) {
      ux = -ux;
      uy = -uy;
    }

    let angleRad = eccentricity >= minEcc ? Math.atan2(uy, ux) : 0;
    if (angleRad > maxAngleRad) angleRad = maxAngleRad;
    else if (angleRad < -maxAngleRad) angleRad = -maxAngleRad;

    const ca = Math.cos(angleRad);
    const sa = Math.sin(angleRad);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let i = 0; i < valid.length; i++) {
      const dx = valid[i].x - cx;
      const dy = valid[i].y - cy;
      const u = dx * ca + dy * sa;
      const v = -dx * sa + dy * ca;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }

    return {
      cx,
      cy,
      angleRad,
      eccentricity,
      majorSpan: Math.max(0, maxU - minU),
      minorSpan: Math.max(0, maxV - minV),
      count: valid.length
    };
  }

  /**
   * Builds a smooth 5-point quadratic Bezier curved LineString ([lon, lat]) centered
   * optically over (centerLon, centerLat) along the given metric chord & orientation angle.
   * Keeps per-segment curvature gentle (~7 deg/vertex, well below text-max-angle: 35)
   * for crisp atlas-style curved typography.
   */
  function buildCurvedAtlasArc(centerLon, centerLat, opts = {}) {
    const lon0 = Number(centerLon);
    const lat0 = Number(centerLat);
    if (!Number.isFinite(lon0) || !Number.isFinite(lat0) || Math.abs(lat0) > 85 || Math.abs(lon0) > 180) {
      return null;
    }
    const chordMeters = Math.max(400, Number(opts.chordMeters) || 8000);
    const maxAngleRad = 58 * Math.PI / 180;
    const rawAngle = Number.isFinite(opts.angleRad) ? Number(opts.angleRad) : 0;
    const angleRad = Math.max(-maxAngleRad, Math.min(maxAngleRad, rawAngle));
    const archRatio = Math.max(0.06, Math.min(0.18, Number.isFinite(opts.archRatio) ? Number(opts.archRatio) : 0.13));
    const archSign = opts.archSign === -1 ? -1 : 1;

    const halfL = chordMeters * 0.5;
    const archH = chordMeters * archRatio * archSign;
    // Optical vertical centering: endpoints at -0.25*archH, control point at +0.75*archH => apex at +0.25*archH
    const p0u = -halfL, p0v = -0.25 * archH;
    const p1u = 0, p1v = 0.75 * archH;
    const p2u = halfL, p2v = -0.25 * archH;

    const ca = Math.cos(angleRad);
    const sa = Math.sin(angleRad);
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.max(0.12, Math.cos(lat0 * Math.PI / 180));

    const coords = [];
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const omt = 1 - t;
      const u = omt * omt * p0u + 2 * omt * t * p1u + t * t * p2u;
      const v = omt * omt * p0v + 2 * omt * t * p1v + t * t * p2v;
      const eastM = u * ca - v * sa;
      const northM = u * sa + v * ca;
      const lon = Math.max(-179.99, Math.min(179.99, lon0 + eastM / mPerDegLon));
      const lat = Math.max(-84.9, Math.min(84.9, lat0 + northM / mPerDegLat));
      coords.push([lon, lat]);
    }
    return coords;
  }

  /**
   * Decodes water_name, water, and strictly mountain-range layers (place/natural/mountain_range)
   * from an MVT tile for zero-overhead, 100% offline curved atlas label generation.
   * Individual peaks (mountain_peak / peak / volcano / saddle / anything with ele) are strictly excluded.
   */
  function extractAlpTopoAtlasTile(rawBytes, z, x, y) {
    const empty = { waterPoints: [], waterLineNames: [], waterPolys: [], mountainRanges: [] };
    if (!rawBytes || !Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y)) return empty;

    const decoded = decodeMvtVectorTile(rawBytes, {
      water_name: 1,
      water: 1,
      place: 1,
      natural: 1,
      mountain_range: 1
    });
    const n = Math.pow(2, z);
    const radToDeg = 180 / Math.PI;
    const toLngLat = (tx, ty, ext) => {
      const lng = ((x + tx / ext) / n) * 360 - 180;
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + ty / ext) / n))) * radToDeg;
      return [lng, lat];
    };

    const waterPoints = [];
    const waterLineNames = [];
    const waterPolys = [];
    const mountainRanges = [];

    // 1) water_name: Points (seas/oceans/bays + compact lakes) & LineStrings (already curved lakes)
    const wn = decoded.water_name;
    if (wn && Array.isArray(wn.features)) {
      const ext = wn.extent || 4096;
      for (let i = 0; i < wn.features.length; i++) {
        const f = wn.features[i];
        if (!f || !f.rings || !f.rings.length) continue;
        const p = f.props || {};
        const name = _pickAtlasLocalizedName(p);
        if (!name) continue;
        const cls = String(p.class || '').toLowerCase();
        if (f.type === 2) {
          waterLineNames.push(_normalizeAtlasKey(name));
        } else if (f.type === 1) {
          for (let r = 0; r < f.rings.length; r++) {
            const pt = f.rings[r];
            if (!pt || pt.length < 2) continue;
            if (pt[0] < 0 || pt[0] >= ext || pt[1] < 0 || pt[1] >= ext) continue;
            const ll = toLngLat(pt[0], pt[1], ext);
            waterPoints.push({ lon: ll[0], lat: ll[1], name, cls });
          }
        }
      }
    }

    // 2) water: Polygons for computing real lake area (km2) and water-body principal axis
    const wl = decoded.water;
    if (wl && Array.isArray(wl.features)) {
      const ext = wl.extent || 4096;
      for (let i = 0; i < wl.features.length; i++) {
        const f = wl.features[i];
        if (!f || f.type !== 3 || !f.rings || !f.rings.length) continue;
        const cls = String((f.props && f.props.class) || 'lake').toLowerCase();
        if (!ATLAS_WATER_POLY_CLASSES[cls]) continue;
        const ring = f.rings[0];
        if (!ring || ring.length < 6) continue;

        let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
        const rawPts = [];
        const step = Math.max(2, Math.floor(ring.length / 48) * 2);
        const isOceanLike = cls === 'ocean' || cls === 'sea' || cls === 'bay';
        const coastPts = [];
        for (let j = 0; j + 1 < ring.length; j += step) {
          const rx = ring[j], ry = ring[j + 1];
          const ll = toLngLat(rx, ry, ext);
          rawPts.push(ll);
          if (isOceanLike && rx > 8 && rx < ext - 8 && ry > 8 && ry < ext - 8) {
            coastPts.push(ll);
          }
          if (ll[0] < minLon) minLon = ll[0];
          if (ll[0] > maxLon) maxLon = ll[0];
          if (ll[1] < minLat) minLat = ll[1];
          if (ll[1] > maxLat) maxLat = ll[1];
        }
        if (rawPts.length < 3) continue;

        const midLat = 0.5 * (minLat + maxLat);
        const midLon = 0.5 * (minLon + maxLon);
        const mLat = 111320;
        const mLon = 111320 * Math.max(0.12, Math.cos(midLat * Math.PI / 180));

        // Shoelace area in km2 + metric points for PCA
        let area2 = 0;
        const metricPts = [];
        for (let j = 0; j < rawPts.length; j++) {
          const a = rawPts[j];
          const b = rawPts[(j + 1) % rawPts.length];
          const ax = (a[0] - midLon) * mLon, ay = (a[1] - midLat) * mLat;
          const bx = (b[0] - midLon) * mLon, by = (b[1] - midLat) * mLat;
          area2 += ax * by - bx * ay;
          metricPts.push({ x: ax, y: ay });
        }
        const areaKm2 = Math.abs(area2) * 0.5 / 1e6;
        if (areaKm2 < 0.04) continue;

        const pca = computePrincipalAxis2D(metricPts);
        const usableSample = isOceanLike && coastPts.length >= 4 ? coastPts : rawPts;
        waterPolys.push({
          cls,
          minLon, maxLon, minLat, maxLat,
          lon: midLon + pca.cx / mLon,
          lat: midLat + pca.cy / mLat,
          areaKm2,
          angleRad: pca.angleRad,
          eccentricity: pca.eccentricity,
          majorSpanM: pca.majorSpan,
          samplePts: usableSample.length > 20 ? usableSample.filter((_, idx) => idx % 2 === 0) : usableSample
        });
      }
    }

    // 3) Mountain ranges / massifs ONLY (place / natural / mountain_range with mountain_range/ridge/massif and NO ele)
    const rangeLayers = ['mountain_range', 'natural', 'place'];
    for (let li = 0; li < rangeLayers.length; li++) {
      const layerName = rangeLayers[li];
      const lr = decoded[layerName];
      if (!lr || !Array.isArray(lr.features)) continue;
      const ext = lr.extent || 4096;
      for (let i = 0; i < lr.features.length; i++) {
        const f = lr.features[i];
        if (!f || !f.rings || !f.rings.length) continue;
        const p = f.props || {};
        if (!isValidAtlasMountainRangeFeature(p, layerName)) continue;
        const name = _cleanMountainAtlasName(_pickAtlasLocalizedName(p));
        if (!name || name.length < 3) continue;
        const cls = String(p.class || '').toLowerCase();
        const sub = String(p.subclass || '').toLowerCase();
        const mountainType = ATLAS_MOUNTAIN_RANGE_CLASSES[cls]
          ? cls
          : (ATLAS_MOUNTAIN_RANGE_CLASSES[sub] ? sub : 'mountain_range');
        const rank = Number(p.rank);

        if (f.type === 1) {
          for (let r = 0; r < f.rings.length; r++) {
            const pt = f.rings[r];
            if (!pt || pt.length < 2) continue;
            if (pt[0] < 0 || pt[0] >= ext || pt[1] < 0 || pt[1] >= ext) continue;
            const ll = toLngLat(pt[0], pt[1], ext);
            mountainRanges.push({
              lon: ll[0],
              lat: ll[1],
              name,
              class: mountainType,
              subclass: sub || mountainType,
              sourceLayer: layerName,
              rank: Number.isFinite(rank) && rank > 0 ? rank : 5
            });
          }
        } else if (f.type === 2 || f.type === 3) {
          const ring = f.rings[0];
          if (!ring || ring.length < 4) continue;
          const samplePts = [];
          let sLon = 0, sLat = 0;
          const step = Math.max(2, Math.floor(ring.length / 24) * 2);
          for (let j = 0; j + 1 < ring.length; j += step) {
            const ll = toLngLat(ring[j], ring[j + 1], ext);
            samplePts.push(ll);
            sLon += ll[0];
            sLat += ll[1];
          }
          if (!samplePts.length) continue;
          mountainRanges.push({
            lon: sLon / samplePts.length,
            lat: sLat / samplePts.length,
            name,
            class: mountainType,
            subclass: sub || mountainType,
            sourceLayer: layerName,
            rank: Number.isFinite(rank) && rank > 0 ? rank : 5,
            samplePts
          });
        }
      }
    }

    return { waterPoints, waterLineNames, waterPolys, mountainRanges };
  }

  /**
   * Builds a dynamic GeoJSON FeatureCollection of 5-point curved atlas label LineStrings
   * for seas/oceans, point-only lakes (size-tiered via polygon area & PCA), and strictly
   * mountain ranges/massifs (mountain_range/ridge/massif without ele). Never falls back to individual peaks.
   */
  function buildAtlasCurvedLabelsGeoJson(inputs = {}, opts = {}) {
    const zoom = Number.isFinite(Number(opts.zoom)) ? Number(opts.zoom) : 9;
    const bounds = opts.bounds || null;
    const waterPoints = Array.isArray(inputs.waterPoints) ? inputs.waterPoints : [];
    const waterLineNamesArr = Array.isArray(inputs.waterLineNames) ? inputs.waterLineNames : [];
    const waterPolys = Array.isArray(inputs.waterPolys) ? inputs.waterPolys : [];
    const mountainRanges = Array.isArray(inputs.mountainRanges) ? inputs.mountainRanges : [];

    const lineLakeSet = new Set();
    for (let i = 0; i < waterLineNamesArr.length; i++) {
      const k = _normalizeAtlasKey(waterLineNamesArr[i]);
      if (k) lineLakeSet.add(k);
    }

    const inBounds = (lon, lat, padDeg = 0.08) => {
      if (!bounds) return true;
      return lat >= bounds.south - padDeg && lat <= bounds.north + padDeg &&
        lon >= bounds.west - padDeg && lon <= bounds.east + padDeg;
    };

    const metersPerPxAt = (lat, z) => {
      const cosL = Math.max(0.15, Math.cos(lat * Math.PI / 180));
      return (78271.51696 * cosL) / Math.pow(2, z);
    };

    const haversineFastM = (lat1, lon1, lat2, lon2) => {
      const dLat = (lat2 - lat1) * 111320;
      const dLon = (lon2 - lon1) * 111320 * Math.max(0.15, Math.cos(0.5 * (lat1 + lat2) * Math.PI / 180));
      return Math.hypot(dLat, dLon);
    };

    const outFeatures = [];

    // ---- A) SEAS & OCEANS (Z3.5 .. Z11.2) ----
    if (zoom >= 3.5 && zoom <= 11.2 && waterPoints.length) {
      const seaGroups = new Map();
      for (let i = 0; i < waterPoints.length; i++) {
        const wp = waterPoints[i];
        if (!wp || !wp.name || !Number.isFinite(wp.lon) || !Number.isFinite(wp.lat)) continue;
        const cls = String(wp.cls || '').toLowerCase();
        const isSeaCls = !!ATLAS_SEA_CLASSES[cls];
        const looksSeaName = cls !== 'lake' && /\b(more|sea|ocean|okean|gulf|zaliv|bay|strait|kanal|channel)\b/i.test(wp.name);
        if (!isSeaCls && !looksSeaName) continue;
        if (!inBounds(wp.lon, wp.lat, 2.5)) continue;
        const key = _normalizeAtlasKey(wp.name);
        if (!seaGroups.has(key)) seaGroups.set(key, { name: wp.name, cls: cls || 'sea', pts: [] });
        seaGroups.get(key).pts.push(wp);
      }

      for (const grp of seaGroups.values()) {
        let sLon = 0, sLat = 0;
        for (let i = 0; i < grp.pts.length; i++) { sLon += grp.pts[i].lon; sLat += grp.pts[i].lat; }
        const cLon = sLon / grp.pts.length;
        const cLat = sLat / grp.pts.length;
        const mPerPx = metersPerPxAt(cLat, zoom);
        const isOcean = grp.cls === 'ocean' || /\b(ocean|okean)\b/i.test(grp.name);
        const isBay = grp.cls === 'bay' || grp.cls === 'gulf' || grp.cls === 'strait';
        const sizeTier = isOcean ? 'ocean' : (isBay ? 'bay' : 'sea');
        const fontPx = zoom < 6 ? 12.5 : (zoom < 8.5 ? 14.5 : 16.5);
        const letterSp = zoom < 6 ? 0.32 : 0.42;
        const reqPx = Math.max(220, Math.min(380, grp.name.length * fontPx * (0.88 + letterSp) * 1.45));
        const chordMeters = reqPx * mPerPx;

        // Estimate open-water orientation from nearby ocean/sea coastline vertices (distance-weighted so the sea's own shores dominate)
        let angleRad = 0;
        const searchR = Math.min(320000, chordMeters * 1.05);
        const halfR2 = Math.pow(searchR * 0.45, 2) || 1;
        const mLat = 111320;
        const mLon = 111320 * Math.max(0.15, Math.cos(cLat * Math.PI / 180));
        const localPts = [];
        for (let i = 0; i < waterPolys.length; i++) {
          const poly = waterPolys[i];
          if (poly.cls !== 'ocean' && poly.cls !== 'sea' && poly.cls !== 'bay') continue;
          const sp = poly.samplePts || [];
          for (let j = 0; j < sp.length; j++) {
            const dx = (sp[j][0] - cLon) * mLon;
            const dy = (sp[j][1] - cLat) * mLat;
            const d2 = dx * dx + dy * dy;
            if (d2 <= searchR * searchR) {
              localPts.push({ x: dx, y: dy, w: 1 / (1 + d2 / halfR2) });
            }
          }
        }
        if (localPts.length >= 6) {
          const pca = computePrincipalAxis2D(localPts, { maxAngleRad: 50 * Math.PI / 180, minEccentricity: 1.35 });
          angleRad = pca.angleRad;
        }

        const coords = buildCurvedAtlasArc(cLon, cLat, {
          chordMeters,
          angleRad,
          archRatio: isOcean ? 0.09 : 0.08
        });
        if (!coords) continue;

        outFeatures.push({
          type: 'Feature',
          properties: {
            atlasKind: 'sea',
            sizeTier,
            name: grp.name,
            displayName: isBay ? grp.name : grp.name.toUpperCase(),
            sortKey: isOcean ? 5 : (isBay ? 35 : 15)
          },
          geometry: { type: 'LineString', coordinates: coords }
        });
      }
    }

    // ---- B) POINT-ONLY LAKES (Z7.5 .. Z14.8, skipping lakes already covered by native LineString) ----
    if (zoom >= 7.5 && zoom <= 14.8 && waterPoints.length) {
      const lakeGroups = new Map();
      for (let i = 0; i < waterPoints.length; i++) {
        const wp = waterPoints[i];
        if (!wp || !wp.name || !Number.isFinite(wp.lon) || !Number.isFinite(wp.lat)) continue;
        const cls = String(wp.cls || '').toLowerCase();
        if (ATLAS_SEA_CLASSES[cls]) continue;
        if (cls && cls !== 'lake' && cls !== 'reservoir' && cls !== 'pond') continue;
        const key = _normalizeAtlasKey(wp.name);
        if (!key || lineLakeSet.has(key)) continue;
        if (!inBounds(wp.lon, wp.lat, 0.4)) continue;
        if (!lakeGroups.has(key)) lakeGroups.set(key, { name: wp.name, pts: [] });
        lakeGroups.get(key).pts.push(wp);
      }

      const lakePolys = waterPolys.filter(p => p.cls === 'lake' || p.cls === 'pond' || p.cls === 'reservoir' || p.cls === 'basin');

      for (const grp of lakeGroups.values()) {
        let sLon = 0, sLat = 0;
        for (let i = 0; i < grp.pts.length; i++) { sLon += grp.pts[i].lon; sLat += grp.pts[i].lat; }
        const cLon = sLon / grp.pts.length;
        const cLat = sLat / grp.pts.length;

        // Match point to containing or nearest lake polygon to get true areaKm2 and principal axis
        let bestPoly = null;
        let bestScore = Infinity;
        for (let i = 0; i < lakePolys.length; i++) {
          const poly = lakePolys[i];
          const insideBox = cLon >= poly.minLon - 0.01 && cLon <= poly.maxLon + 0.01 &&
            cLat >= poly.minLat - 0.01 && cLat <= poly.maxLat + 0.01;
          const distM = haversineFastM(cLat, cLon, poly.lat, poly.lon);
          if (!insideBox && distM > 3000) continue;
          const score = (insideBox ? 0 : 10000) + distM - Math.min(2000, poly.areaKm2 * 10);
          if (score < bestScore) {
            bestScore = score;
            bestPoly = poly;
          }
        }

        const areaKm2 = bestPoly ? bestPoly.areaKm2 : 0;
        const sizeTier = areaKm2 >= 25 ? 'large' : (areaKm2 >= 3 ? 'medium' : (bestPoly ? 'small' : (zoom >= 11 ? 'small' : 'medium')));
        if (sizeTier === 'small' && zoom < 10.6) continue;
        if (sizeTier === 'large' && zoom > 13.8) continue;

        const mPerPx = metersPerPxAt(cLat, zoom);
        const fontPx = sizeTier === 'small' ? 11.5 : 13.2;
        const letterSp = sizeTier === 'small' ? 0.28 : 0.34;
        const minReqPx = Math.max(125, Math.min(280, grp.name.length * fontPx * (0.74 + letterSp) * 1.4));
        const polySpanM = bestPoly ? bestPoly.majorSpanM * 0.92 : 0;
        const chordMeters = Math.max(minReqPx * mPerPx, Math.min(minReqPx * mPerPx * 1.65, polySpanM));
        const angleRad = bestPoly ? bestPoly.angleRad : 0;

        const coords = buildCurvedAtlasArc(cLon, cLat, {
          chordMeters,
          angleRad,
          archRatio: 0.12
        });
        if (!coords) continue;

        const baseSort = sizeTier === 'large' ? 22 : (sizeTier === 'medium' ? 42 : 68);
        const areaBonus = Math.min(18, Math.round(Math.log10(1 + Math.max(0, areaKm2)) * 6));

        outFeatures.push({
          type: 'Feature',
          properties: {
            atlasKind: 'lake',
            sizeTier,
            name: grp.name,
            areaKm2: Math.round(areaKm2 * 10) / 10,
            sortKey: Math.max(10, baseSort - areaBonus)
          },
          geometry: { type: 'LineString', coordinates: coords }
        });
      }
    }

    // ---- C) MOUNTAIN RANGES / MASSIFS ONLY (Z7.0 .. Z13.2; strictly excludes individual peaks & ele) ----
    if (zoom >= 7.0 && zoom <= 13.2 && mountainRanges.length) {
      const rangeGroups = new Map();
      for (let i = 0; i < mountainRanges.length; i++) {
        const mr = mountainRanges[i];
        if (!mr || !mr.name || !Number.isFinite(mr.lon) || !Number.isFinite(mr.lat)) continue;
        if (!isValidAtlasMountainRangeFeature(mr, mr.sourceLayer)) continue;
        const cleanName = _cleanMountainAtlasName(mr.name);
        if (!cleanName || cleanName.length < 3) continue;
        if (!inBounds(mr.lon, mr.lat, 0.5)) continue;
        const key = _normalizeAtlasKey(cleanName);
        if (!key) continue;
        const cls = String(mr.class || mr.cls || '').toLowerCase();
        const sub = String(mr.subclass || '').toLowerCase();
        const mountainType = ATLAS_MOUNTAIN_RANGE_CLASSES[cls]
          ? cls
          : (ATLAS_MOUNTAIN_RANGE_CLASSES[sub] ? sub : 'mountain_range');
        const rank = Number.isFinite(mr.rank) && mr.rank > 0 ? mr.rank : 5;
        if (!rangeGroups.has(key)) {
          rangeGroups.set(key, { name: cleanName, mountainType, rank, pts: [], samplePts: [] });
        }
        const grp = rangeGroups.get(key);
        if (rank < grp.rank) grp.rank = rank;
        grp.pts.push({ lon: mr.lon, lat: mr.lat });
        if (Array.isArray(mr.samplePts)) {
          for (let j = 0; j < mr.samplePts.length; j++) grp.samplePts.push(mr.samplePts[j]);
        }
      }

      for (const grp of rangeGroups.values()) {
        let sLon = 0, sLat = 0;
        for (let i = 0; i < grp.pts.length; i++) { sLon += grp.pts[i].lon; sLat += grp.pts[i].lat; }
        const cLon = sLon / grp.pts.length;
        const cLat = sLat / grp.pts.length;
        const mLat = 111320;
        const mLon = 111320 * Math.max(0.15, Math.cos(cLat * Math.PI / 180));

        let angleRad = 0;
        let spanM = 0;
        const axisSrc = grp.samplePts.length >= 2 ? grp.samplePts : grp.pts.map(p => [p.lon, p.lat]);
        if (axisSrc.length >= 2) {
          const metricPts = axisSrc.map(pt => ({ x: (pt[0] - cLon) * mLon, y: (pt[1] - cLat) * mLat }));
          const pca = computePrincipalAxis2D(metricPts, { maxAngleRad: 52 * Math.PI / 180, minEccentricity: 1.35 });
          angleRad = pca.angleRad;
          spanM = pca.majorSpan;
        }

        const localMPerPx = metersPerPxAt(cLat, zoom);
        const fontPx = zoom < 9 ? 11.8 : (zoom < 11 ? 13.5 : 14.8);
        const letterSp = zoom < 9 ? 0.40 : 0.50;
        const reqPx = Math.max(150, Math.min(340, grp.name.length * fontPx * (0.78 + letterSp) * 1.45));
        const minChordM = reqPx * localMPerPx;
        const maxChordM = Math.max(minChordM * 1.35, 340 * localMPerPx);
        const chordMeters = Math.max(minChordM, Math.min(maxChordM, spanM * 1.15));

        const coords = buildCurvedAtlasArc(cLon, cLat, {
          chordMeters,
          angleRad,
          archRatio: 0.13
        });
        if (!coords) continue;

        const sortKey = Math.max(10, Math.min(90, grp.rank * 10));
        outFeatures.push({
          type: 'Feature',
          properties: {
            atlasKind: 'mountain',
            mountainType: grp.mountainType,
            sizeTier: grp.mountainType === 'mountain_range' ? 'major' : 'regional',
            name: grp.name,
            sortKey
          },
          geometry: { type: 'LineString', coordinates: coords }
        });
      }
    }

    return { type: 'FeatureCollection', features: outFeatures };
  }

  /**
   * Global offline country & region catalog organized by continent (Bosnian display names).
   * Each entry provides exact bounding box [south, west, north, east], optimal offline vector
   * max zoom (`vecMaxZ`: z=12 includes roads, minor streets, forest tracks, trails, rivers,
   * villages, and all mountain peaks; vector overzooms crisply up to z=18), and DEM zoom for
   * offline 2.5D Panoramski Horizont.
   */
  const WORLD_OFFLINE_CONTINENTS = [
    { id: 'EU', name: 'Evropa' },
    { id: 'AS', name: 'Azija' },
    { id: 'NA', name: 'Sjeverna Amerika' },
    { id: 'SA', name: 'Južna Amerika' },
    { id: 'AF', name: 'Afrika' },
    { id: 'OC', name: 'Okeanija' }
  ];

  const WORLD_OFFLINE_CATALOG = [
    // Evropa (Balkan & region prvo, zatim sve evropske države)
    { id: 'BA', cont: 'EU', name: 'Bosna i Hercegovina', bbox: [42.55, 15.72, 45.28, 19.62], vecMaxZ: 12, demZ: 10, pts: [[44.20, 17.90], [43.86, 18.41], [44.77, 17.19], [43.34, 17.81], [44.81, 15.87], [44.54, 18.67]] },
    { id: 'HR', cont: 'EU', name: 'Hrvatska', bbox: [42.38, 13.49, 46.55, 19.45], vecMaxZ: 12, demZ: 10, pts: [[45.81, 15.98], [45.33, 14.44], [43.51, 16.44], [42.65, 18.09], [45.55, 18.69], [44.12, 15.23]] },
    { id: 'ME', cont: 'EU', name: 'Crna Gora', bbox: [41.85, 18.43, 43.56, 20.36], vecMaxZ: 12, demZ: 10, pts: [[42.44, 19.26], [43.15, 19.12], [42.42, 18.77]] },
    { id: 'RS', cont: 'EU', name: 'Srbija', bbox: [42.23, 18.83, 46.19, 23.01], vecMaxZ: 12, demZ: 10, pts: [[44.80, 20.46], [45.26, 19.84], [43.32, 21.90], [43.72, 19.70]] },
    { id: 'SI', cont: 'EU', name: 'Slovenija', bbox: [45.42, 13.38, 46.88, 16.61], vecMaxZ: 12, demZ: 10, pts: [[46.05, 14.51], [46.37, 13.84], [46.55, 15.65]] },
    { id: 'MK', cont: 'EU', name: 'Sjeverna Makedonija', bbox: [40.85, 20.45, 42.37, 23.04], vecMaxZ: 12, demZ: 10, pts: [[42.00, 21.43], [41.12, 20.80]] },
    { id: 'AL', cont: 'EU', name: 'Albanija', bbox: [39.64, 19.26, 42.66, 21.06], vecMaxZ: 12, demZ: 10, pts: [[41.33, 19.82], [42.40, 19.77], [40.47, 19.49]] },
    { id: 'XK', cont: 'EU', name: 'Kosovo', bbox: [41.85, 20.01, 43.27, 21.79], vecMaxZ: 12, demZ: 10, pts: [[42.66, 21.17], [42.21, 20.74]] },
    { id: 'AT', cont: 'EU', name: 'Austrija', bbox: [46.37, 9.53, 49.02, 17.16], vecMaxZ: 12, demZ: 10, pts: [[48.21, 16.37], [47.27, 11.40], [47.07, 15.44], [47.80, 13.04]] },
    { id: 'CH', cont: 'EU', name: 'Švicarska', bbox: [45.82, 5.96, 47.81, 10.49], vecMaxZ: 12, demZ: 10, pts: [[47.37, 8.54], [46.95, 7.45], [46.20, 6.15], [46.02, 7.75], [46.50, 9.84]] },
    { id: 'IT', cont: 'EU', name: 'Italija', bbox: [36.65, 6.62, 47.09, 18.52], vecMaxZ: 11, demZ: 10, pts: [[45.46, 9.19], [41.90, 12.50], [46.54, 12.14], [40.85, 14.27], [37.50, 15.08]] },
    { id: 'DE', cont: 'EU', name: 'Njemačka', bbox: [47.27, 5.87, 55.06, 15.04], vecMaxZ: 11, demZ: 10, pts: [[52.52, 13.40], [48.14, 11.58], [50.11, 8.68], [53.55, 9.99]] },
    { id: 'FR', cont: 'EU', name: 'Francuska', bbox: [42.33, -4.79, 51.09, 8.23], vecMaxZ: 11, demZ: 10, pts: [[48.86, 2.35], [45.92, 6.87], [45.76, 4.84], [43.30, 5.37], [43.60, 1.44]] },
    { id: 'ES', cont: 'EU', name: 'Španija', bbox: [36.00, -9.30, 43.79, 3.33], vecMaxZ: 11, demZ: 10, pts: [[40.42, -3.70], [41.39, 2.17], [37.18, -3.60]] },
    { id: 'PT', cont: 'EU', name: 'Portugal', bbox: [36.96, -9.50, 42.15, -6.19], vecMaxZ: 12, demZ: 10, pts: [[38.72, -9.14], [41.15, -8.61]] },
    { id: 'AD', cont: 'EU', name: 'Andora', bbox: [42.42, 1.41, 42.66, 1.79], vecMaxZ: 13, demZ: 10, pts: [[42.51, 1.52]] },
    { id: 'MC', cont: 'EU', name: 'Monako', bbox: [43.72, 7.40, 43.76, 7.45], vecMaxZ: 13, demZ: 10, pts: [[43.74, 7.42]] },
    { id: 'SM', cont: 'EU', name: 'San Marino', bbox: [43.89, 12.40, 43.99, 12.52], vecMaxZ: 13, demZ: 10, pts: [[43.94, 12.45]] },
    { id: 'VA', cont: 'EU', name: 'Vatikan', bbox: [41.898, 12.445, 41.908, 12.459], vecMaxZ: 13, demZ: 10, pts: [[41.903, 12.453]] },
    { id: 'LI', cont: 'EU', name: 'Lihtenštajn', bbox: [47.04, 9.47, 47.27, 9.64], vecMaxZ: 13, demZ: 10, pts: [[47.14, 9.52]] },
    { id: 'LU', cont: 'EU', name: 'Luksemburg', bbox: [49.44, 5.73, 50.18, 6.53], vecMaxZ: 12, demZ: 10, pts: [[49.61, 6.13]] },
    { id: 'BE', cont: 'EU', name: 'Belgija', bbox: [49.50, 2.55, 51.51, 6.41], vecMaxZ: 12, demZ: 10, pts: [[50.85, 4.35], [51.22, 4.40]] },
    { id: 'NL', cont: 'EU', name: 'Holandija', bbox: [50.75, 3.36, 53.51, 7.23], vecMaxZ: 12, demZ: 10, pts: [[52.37, 4.90], [51.92, 4.48]] },
    { id: 'GB', cont: 'EU', name: 'Velika Britanija', bbox: [49.90, -8.17, 58.67, 1.76], vecMaxZ: 11, demZ: 10, pts: [[51.51, -0.13], [55.95, -3.19], [53.48, -2.24]] },
    { id: 'IE', cont: 'EU', name: 'Irska', bbox: [51.42, -10.48, 55.38, -6.00], vecMaxZ: 12, demZ: 10, pts: [[53.35, -6.26], [51.90, -8.47]] },
    { id: 'DK', cont: 'EU', name: 'Danska', bbox: [54.56, 8.07, 57.75, 15.19], vecMaxZ: 12, demZ: 10, pts: [[55.68, 12.57], [56.16, 10.20]] },
    { id: 'NO', cont: 'EU', name: 'Norveška', bbox: [57.98, 4.65, 71.18, 31.17], vecMaxZ: 10, demZ: 10, pts: [[59.91, 10.75], [60.39, 5.32], [69.65, 18.96]] },
    { id: 'SE', cont: 'EU', name: 'Švedska', bbox: [55.34, 10.96, 69.06, 24.17], vecMaxZ: 10, demZ: 10, pts: [[59.33, 18.07], [57.71, 11.97], [65.58, 22.15]] },
    { id: 'FI', cont: 'EU', name: 'Finska', bbox: [59.81, 20.55, 70.09, 31.59], vecMaxZ: 10, demZ: 10, pts: [[60.17, 24.94], [65.01, 25.47]] },
    { id: 'IS', cont: 'EU', name: 'Island', bbox: [63.39, -24.53, 66.54, -13.50], vecMaxZ: 11, demZ: 10, pts: [[64.15, -21.94]] },
    { id: 'FO', cont: 'EU', name: 'Farska ostrva', bbox: [61.38, -7.69, 62.40, -6.25], vecMaxZ: 12, demZ: 10, pts: [[62.01, -6.77]] },
    { id: 'PL', cont: 'EU', name: 'Poljska', bbox: [49.00, 14.12, 54.84, 24.15], vecMaxZ: 11, demZ: 10, pts: [[52.23, 21.01], [50.06, 19.94], [54.35, 18.65]] },
    { id: 'CZ', cont: 'EU', name: 'Češka', bbox: [48.55, 12.09, 51.06, 18.86], vecMaxZ: 12, demZ: 10, pts: [[50.08, 14.44], [49.20, 16.61]] },
    { id: 'SK', cont: 'EU', name: 'Slovačka', bbox: [47.73, 16.83, 49.61, 22.57], vecMaxZ: 12, demZ: 10, pts: [[48.15, 17.11], [49.15, 20.22]] },
    { id: 'HU', cont: 'EU', name: 'Mađarska', bbox: [45.74, 16.11, 48.59, 22.90], vecMaxZ: 12, demZ: 10, pts: [[47.50, 19.04], [46.25, 20.15]] },
    { id: 'RO', cont: 'EU', name: 'Rumunija', bbox: [43.62, 20.26, 48.27, 29.72], vecMaxZ: 11, demZ: 10, pts: [[44.43, 26.10], [46.77, 23.59], [45.65, 25.60]] },
    { id: 'BG', cont: 'EU', name: 'Bugarska', bbox: [41.24, 22.36, 44.22, 28.61], vecMaxZ: 12, demZ: 10, pts: [[42.70, 23.32], [42.14, 24.75], [43.21, 27.91]] },
    { id: 'GR', cont: 'EU', name: 'Grčka', bbox: [34.80, 19.37, 41.75, 28.25], vecMaxZ: 11, demZ: 10, pts: [[37.98, 23.73], [40.64, 22.94], [40.08, 22.35]] },
    { id: 'CY', cont: 'EU', name: 'Kipar', bbox: [34.56, 32.25, 35.72, 34.62], vecMaxZ: 12, demZ: 10, pts: [[35.19, 33.38], [34.68, 33.04]] },
    { id: 'MT', cont: 'EU', name: 'Malta', bbox: [35.78, 14.16, 36.10, 14.60], vecMaxZ: 13, demZ: 10, pts: [[35.90, 14.51]] },
    { id: 'MD', cont: 'EU', name: 'Moldavija', bbox: [45.46, 26.62, 48.49, 30.16], vecMaxZ: 12, demZ: 10, pts: [[47.01, 28.86]] },
    { id: 'UA', cont: 'EU', name: 'Ukrajina', bbox: [44.39, 22.14, 52.38, 40.23], vecMaxZ: 10, demZ: 10, pts: [[50.45, 30.52], [49.84, 24.03], [46.48, 30.73]] },
    { id: 'BY', cont: 'EU', name: 'Bjelorusija', bbox: [51.26, 23.18, 56.17, 32.78], vecMaxZ: 11, demZ: 10, pts: [[53.90, 27.57], [52.09, 23.73]] },
    { id: 'EE', cont: 'EU', name: 'Estonija', bbox: [57.51, 21.76, 59.68, 28.21], vecMaxZ: 12, demZ: 10, pts: [[59.44, 24.75], [58.38, 26.72]] },
    { id: 'LV', cont: 'EU', name: 'Latvija', bbox: [55.67, 20.97, 58.09, 28.24], vecMaxZ: 12, demZ: 10, pts: [[56.95, 24.11]] },
    { id: 'LT', cont: 'EU', name: 'Litvanija', bbox: [53.90, 20.95, 56.45, 26.84], vecMaxZ: 12, demZ: 10, pts: [[54.69, 25.28], [54.90, 23.90]] },
    { id: 'TR', cont: 'EU', name: 'Turska', bbox: [35.81, 26.04, 42.11, 44.82], vecMaxZ: 10, demZ: 10, pts: [[41.01, 28.98], [39.93, 32.86], [36.90, 30.71]] },
    { id: 'RU-EU', cont: 'EU', name: 'Rusija — Evropski dio', bbox: [43.00, 28.00, 62.00, 48.00], vecMaxZ: 9, demZ: 9, pts: [[55.75, 37.62], [59.93, 30.33], [43.59, 39.72]] },

    // Azija
    { id: 'JP', cont: 'AS', name: 'Japan', bbox: [30.99, 129.50, 45.52, 145.82], vecMaxZ: 11, demZ: 10, pts: [[35.68, 139.69], [35.36, 138.73], [34.69, 135.50]] },
    { id: 'NP', cont: 'AS', name: 'Nepal (Himalaji)', bbox: [26.35, 80.06, 30.45, 88.20], vecMaxZ: 12, demZ: 10, pts: [[27.71, 85.32], [27.99, 86.93]] },
    { id: 'GE', cont: 'AS', name: 'Gruzija (Kavkaz)', bbox: [41.05, 40.01, 43.59, 46.72], vecMaxZ: 12, demZ: 10 },
    { id: 'AE', cont: 'AS', name: 'Ujedinjeni Arapski Emirati', bbox: [22.63, 51.58, 26.08, 56.38], vecMaxZ: 12, demZ: 10 },
    { id: 'JO', cont: 'AS', name: 'Jordan', bbox: [29.18, 34.96, 33.37, 39.30], vecMaxZ: 12, demZ: 10 },
    { id: 'KR', cont: 'AS', name: 'Južna Koreja', bbox: [33.19, 125.07, 38.61, 129.58], vecMaxZ: 11, demZ: 10 },
    { id: 'TH', cont: 'AS', name: 'Tajland', bbox: [5.61, 97.34, 20.46, 105.64], vecMaxZ: 10, demZ: 10 },
    { id: 'VN', cont: 'AS', name: 'Vijetnam', bbox: [8.56, 102.14, 23.39, 109.46], vecMaxZ: 10, demZ: 10 },
    { id: 'MY', cont: 'AS', name: 'Malezija', bbox: [0.85, 99.64, 7.36, 119.27], vecMaxZ: 10, demZ: 10 },
    { id: 'ID', cont: 'AS', name: 'Indonezija (Java / Bali)', bbox: [-8.90, 105.10, -5.85, 115.80], vecMaxZ: 11, demZ: 10 },
    { id: 'IN-N', cont: 'AS', name: 'Indija — Sjever (Himalaji)', bbox: [26.50, 73.50, 35.50, 81.50], vecMaxZ: 10, demZ: 10 },
    { id: 'CN-SW', cont: 'AS', name: 'Kina — Jugozapad (Tibet / Sečuan)', bbox: [24.00, 96.00, 34.00, 106.00], vecMaxZ: 10, demZ: 10 },
    { id: 'KZ', cont: 'AS', name: 'Kazahstan (Almati / Tjan Šan)', bbox: [41.80, 74.50, 45.20, 81.50], vecMaxZ: 11, demZ: 10 },

    // Sjeverna Amerika
    { id: 'US-W', cont: 'NA', name: 'SAD — Zapad (Stjenjak / Sierra)', bbox: [32.50, -124.50, 49.00, -104.00], vecMaxZ: 10, demZ: 10, pts: [[39.74, -104.99], [37.77, -122.42], [47.61, -122.33]] },
    { id: 'US-E', cont: 'NA', name: 'SAD — Istok (Apalači)', bbox: [30.00, -88.00, 47.40, -67.00], vecMaxZ: 10, demZ: 10, pts: [[40.71, -74.01], [35.60, -82.55]] },
    { id: 'CA-W', cont: 'NA', name: 'Kanada — Zapad (Banff / BC)', bbox: [48.30, -130.00, 56.50, -113.00], vecMaxZ: 10, demZ: 10 },
    { id: 'CA-E', cont: 'NA', name: 'Kanada — Istok (Ontario / Kvebek)', bbox: [42.00, -83.00, 49.50, -64.00], vecMaxZ: 10, demZ: 10 },
    { id: 'MX', cont: 'NA', name: 'Meksiko (Centralni vrhovi)', bbox: [16.50, -105.00, 23.00, -95.00], vecMaxZ: 10, demZ: 10 },
    { id: 'CR', cont: 'NA', name: 'Kostarika', bbox: [8.03, -85.95, 11.22, -82.55], vecMaxZ: 12, demZ: 10 },

    // Južna Amerika
    { id: 'AR', cont: 'SA', name: 'Argentina (Ande / Patagonija)', bbox: [-54.80, -73.50, -30.00, -62.00], vecMaxZ: 10, demZ: 10 },
    { id: 'CL', cont: 'SA', name: 'Čile (Ande)', bbox: [-54.50, -75.60, -18.00, -67.00], vecMaxZ: 10, demZ: 10 },
    { id: 'PE', cont: 'SA', name: 'Peru (Kusko / Huaraz)', bbox: [-17.50, -81.30, -4.00, -68.70], vecMaxZ: 10, demZ: 10 },
    { id: 'EC', cont: 'SA', name: 'Ekvador (Ande)', bbox: [-5.00, -81.08, 1.44, -75.19], vecMaxZ: 11, demZ: 10 },
    { id: 'CO', cont: 'SA', name: 'Kolumbija', bbox: [-2.00, -78.90, 12.46, -70.00], vecMaxZ: 10, demZ: 10 },
    { id: 'BR-SE', cont: 'SA', name: 'Brazil — Jugoistok (Rio / SP)', bbox: [-25.50, -50.00, -18.00, -40.00], vecMaxZ: 10, demZ: 10 },

    // Afrika
    { id: 'MA', cont: 'AF', name: 'Maroko (Atlas)', bbox: [28.00, -12.00, 35.92, -1.00], vecMaxZ: 10, demZ: 10 },
    { id: 'TZ', cont: 'AF', name: 'Tanzanija (Kilimandžaro)', bbox: [-11.75, 29.33, -0.99, 40.44], vecMaxZ: 10, demZ: 10, pts: [[-3.07, 37.35]] },
    { id: 'KE', cont: 'AF', name: 'Kenija', bbox: [-4.68, 33.91, 4.62, 41.90], vecMaxZ: 10, demZ: 10 },
    { id: 'ZA', cont: 'AF', name: 'Južna Afrika (Cape / Drakensberg)', bbox: [-34.84, 16.45, -22.13, 32.89], vecMaxZ: 10, demZ: 10 },
    { id: 'TN', cont: 'AF', name: 'Tunis', bbox: [30.24, 7.52, 37.54, 11.60], vecMaxZ: 11, demZ: 10 },
    { id: 'EG', cont: 'AF', name: 'Egipat (Sinaj / Nil)', bbox: [24.00, 29.00, 31.60, 35.00], vecMaxZ: 11, demZ: 10 },

    // Okeanija
    { id: 'NZ', cont: 'OC', name: 'Novi Zeland', bbox: [-47.29, 166.43, -34.39, 178.57], vecMaxZ: 10, demZ: 10 },
    { id: 'AU-SE', cont: 'OC', name: 'Australija — Jugoistok (Alpe / Tasmanija)', bbox: [-43.65, 140.50, -32.00, 153.60], vecMaxZ: 10, demZ: 10 },
    { id: 'AU-W', cont: 'OC', name: 'Australija — Jugozapad (Perth)', bbox: [-35.20, 114.00, -28.00, 122.00], vecMaxZ: 10, demZ: 10 }
  ];

  /**
   * Offline GPS country detector: matches `(lat, lng)` against `WORLD_OFFLINE_CATALOG`
   * using bounding boxes and nearest representative city/anchor tie-breaking for concave
   * borders (such as Croatia wrapping around Bosnia and Herzegovina).
   */
  function detectCountryAtPoint(lat, lng) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const inside = [];
    for (let i = 0; i < WORLD_OFFLINE_CATALOG.length; i++) {
      const c = WORLD_OFFLINE_CATALOG[i];
      const [s, w, n, e] = c.bbox;
      if (lat >= s && lat <= n && lng >= w && lng <= e) {
        const area = Math.max(0.01, (n - s) * (e - w));
        let minAnchorKm = Infinity;
        if (Array.isArray(c.pts) && c.pts.length) {
          for (let j = 0; j < c.pts.length; j++) {
            const dKm = haversineApproxM(lat, lng, c.pts[j][0], c.pts[j][1]) / 1000;
            if (dKm < minAnchorKm) minAnchorKm = dKm;
          }
        } else {
          minAnchorKm = haversineApproxM(lat, lng, (s + n) / 2, (w + e) / 2) / 1000;
        }
        inside.push({ c, area, minAnchorKm });
      }
    }
    if (inside.length === 1) return inside[0].c;
    if (inside.length > 1) {
      // Nearest representative anchor wins cleanly on overlapping borders (e.g. Split->HR, Zenica->BA, Chamonix->FR)
      inside.sort((a, b) => {
        const scoreA = a.minAnchorKm + Math.sqrt(a.area) * 4.5;
        const scoreB = b.minAnchorKm + Math.sqrt(b.area) * 4.5;
        return scoreA - scoreB;
      });
      return inside[0].c;
    }
    // Outside all bboxes (coastal waters / border): pick nearest within 180 km
    let best = null, bestD = 180000;
    for (let i = 0; i < WORLD_OFFLINE_CATALOG.length; i++) {
      const c = WORLD_OFFLINE_CATALOG[i];
      const [s, w, n, e] = c.bbox;
      const clat = Math.max(s, Math.min(n, lat));
      const clng = Math.max(w, Math.min(e, lng));
      const d = haversineApproxM(lat, lng, clat, clng);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  /**
   * Enumerates Web Mercator `{ z, x, y }` tile coordinates covering `bbox = [s, w, n, e]`
   * across zoom range `[zMin, zMax]`.
   */
  function enumerateBboxTiles(bbox, zMin, zMax) {
    const [s, w, n, e] = bbox;
    const out = [];
    for (let z = zMin; z <= zMax; z++) {
      const lim = Math.pow(2, z) - 1;
      const nw = latLngToTilePx(n, w, z);
      const se = latLngToTilePx(s, e, z);
      const x0 = Math.max(0, Math.min(lim, nw.tx));
      const x1 = Math.max(0, Math.min(lim, se.tx));
      const y0 = Math.max(0, Math.min(lim, nw.ty));
      const y1 = Math.max(0, Math.min(lim, se.ty));
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          out.push({ z, x, y });
        }
      }
    }
    return out;
  }

  /**
   * Computes exact tile counts and storage estimate (MB) for downloading a country's
   * complete offline Vector map (z=6..vecMaxZ) + 2.5D Horizon DEM tiles (z=10).
   */
  function planCountryOfflineDownload(country, opts = {}) {
    if (!country || !Array.isArray(country.bbox)) return null;
    const vecMinZ = Number.isFinite(opts.vecMinZ) ? opts.vecMinZ : 6;
    const vecMaxZ = Number.isFinite(opts.vecMaxZ) ? opts.vecMaxZ : (country.vecMaxZ || 11);
    const demZ = Number.isFinite(opts.demZ) ? opts.demZ : (country.demZ || 10);
    const includeDem = opts.includeDem !== false;
    const [s, w, n, e] = country.bbox;

    const countRange = (z0, z1) => {
      let tot = 0;
      for (let z = z0; z <= z1; z++) {
        const lim = Math.pow(2, z) - 1;
        const nw = latLngToTilePx(n, w, z);
        const se = latLngToTilePx(s, e, z);
        const x0 = Math.max(0, Math.min(lim, nw.tx));
        const x1 = Math.max(0, Math.min(lim, se.tx));
        const y0 = Math.max(0, Math.min(lim, nw.ty));
        const y1 = Math.max(0, Math.min(lim, se.ty));
        tot += (x1 - x0 + 1) * (y1 - y0 + 1);
      }
      return tot;
    };

    const vecTilesCount = countRange(vecMinZ, vecMaxZ);
    const demTilesCount = includeDem ? countRange(demZ, demZ) : 0;
    const totalTiles = vecTilesCount + demTilesCount;
    // Empirical average for OpenFreeMap rural+urban tiles (~19 KB) + Terrarium DEM z=10 (~42 KB)
    const estMb = Math.max(2, Math.round(vecTilesCount * 0.019 + demTilesCount * 0.042));
    return {
      id: country.id,
      name: country.name,
      vecMinZ,
      vecMaxZ,
      demZ,
      vecTilesCount,
      demTilesCount,
      totalTiles,
      estMb
    };
  }

  /**
   * Explicit Terrarium DEM source specification shared by Alpska Topo rendering and offline downloads.
   * Keeping maxzoom=12, tileSize=256, encoding='terrarium' consistent prevents mixed-zoom hillshade seams.
   */
  const ALPTOPO_DEM_SOURCE = Object.freeze({
    id: 'alptopo-dem',
    url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    encoding: 'terrarium',
    tileSize: 256,
    minzoom: 7,
    maxzoom: 12
  });

  /**
   * Explicit OpenFreeMap MVT vector source specification for Alpska Topo.
   * Native tiles stop at maxzoom=14; higher zooms (Z15-Z19) smoothly overzoom cached Z14/Z13 tiles.
   */
  const ALPTOPO_VEC_SOURCE = Object.freeze({
    id: 'alptopo-vec',
    minzoom: 6,
    maxzoom: 14,
    overzoomMax: 19
  });

  /**
   * Builds a deterministic, same-origin canonical Cache API key (`/__alptopo_cache__/{sourceId}/{z}/{x}/{y}`)
   * independent of upstream subdomains, planet version timestamps, CDN hosts, or query strings.
   */
  function makeCanonicalTileCacheKey(sourceId, z, x, y) {
    const sid = String(sourceId || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const zi = Number(z), xi = Number(x), yi = Number(y);
    if (!sid || !Number.isInteger(zi) || !Number.isInteger(xi) || !Number.isInteger(yi) || zi < 0 || xi < 0 || yi < 0) {
      return '';
    }
    return '/__alptopo_cache__/' + sid + '/' + zi + '/' + xi + '/' + yi;
  }

  /**
   * Parses either a canonical tile cache key or a raw upstream MVT/Terrarium URL into `{ sourceId, z, x, y }`.
   */
  function parseCanonicalTileCacheKey(urlOrPath) {
    const s = String(urlOrPath || '');
    const mCanon = s.match(/\/__alptopo_cache__\/([a-z0-9_-]+)\/(\d+)\/(\d+)\/(\d+)(?:$|[?#])/i);
    if (mCanon) {
      return {
        sourceId: mCanon[1].toLowerCase(),
        z: parseInt(mCanon[2], 10),
        x: parseInt(mCanon[3], 10),
        y: parseInt(mCanon[4], 10)
      };
    }
    const mMvt = s.match(/\/(\d+)\/(\d+)\/(\d+)\.pbf(?:$|[?#])/i);
    if (mMvt) {
      return {
        sourceId: ALPTOPO_VEC_SOURCE.id,
        z: parseInt(mMvt[1], 10),
        x: parseInt(mMvt[2], 10),
        y: parseInt(mMvt[3], 10)
      };
    }
    const mDem = s.match(/\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png(?:$|[?#])/i);
    if (mDem) {
      return {
        sourceId: ALPTOPO_DEM_SOURCE.id,
        z: parseInt(mDem[1], 10),
        x: parseInt(mDem[2], 10),
        y: parseInt(mDem[3], 10)
      };
    }
    return null;
  }

  /**
   * Strictly validates a tile HTTP response before storing or reading from offline cache:
   * - Requires HTTP status === 200 and non-empty payload (byteLength > 0).
   * - For Terrarium DEM PNG tiles (`alptopo-dem`), also verifies PNG magic signature (89 50 4E 47) and >= 64 bytes
   *   so truncated bodies, 204 responses, or HTML error pages can NEVER poison the cache.
   */
  function isValidCachedTilePayload(sourceId, status, payload) {
    if (Number(status) !== 200 || !payload) return false;
    let bytes = null;
    if (payload instanceof Uint8Array) {
      bytes = payload;
    } else if (payload instanceof ArrayBuffer) {
      bytes = new Uint8Array(payload);
    } else if (ArrayBuffer.isView(payload)) {
      bytes = new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength);
    } else if (typeof payload.size === 'number') {
      // Blob-like object where only size is known synchronously
      return payload.size > 0 && (sourceId !== ALPTOPO_DEM_SOURCE.id || payload.size >= 64);
    } else {
      return false;
    }
    if (!bytes || bytes.byteLength <= 0) return false;
    if (String(sourceId || '').toLowerCase() === ALPTOPO_DEM_SOURCE.id) {
      if (bytes.byteLength < 64) return false;
      if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return false;
    }
    return true;
  }

  /**
   * Builds a normalized Cache API key for a pre-rendered Alpska Topo composite PNG tile
   * (relief + contours + forest + water + roads) so zoom-outs and reloads paint in <10ms
   * with zero CPU hillshade/contour recomputation.
   */
  function makeRenderedTileCacheKey(z, x, y, contourSig) {
    const zi = Number(z), xi = Number(x), yi = Number(y);
    if (!Number.isInteger(zi) || !Number.isInteger(xi) || !Number.isInteger(yi) || zi < 0 || xi < 0 || yi < 0) {
      return '';
    }
    const sig = String(contourSig || '0').trim().replace(/[^a-zA-Z0-9_.:-]/g, '') || '0';
    return '/__alptopo_cache__/alptopo-tile/' + zi + '/' + xi + '/' + yi + '/' + sig;
  }

  /**
   * Determines how Alpska Topo should load a vector tile without blocking the UI or
   * causing gray voids on flaky LTE or when zooming deeper than a downloaded preset (e.g. Z13 -> Z14).
   */
  function resolveTileLoadStrategy(opts) {
    const o = opts || {};
    const isOffline = Boolean(o.isOffline);
    const hasExactCache = Boolean(o.hasExactCache);
    const hasAncestorCache = Boolean(o.hasAncestorCache);

    if (hasExactCache) {
      return { mode: 'exact-cache', paintAncestorFirst: false, allowNetwork: false, networkTimeoutMs: 0 };
    }
    if (isOffline) {
      return {
        mode: hasAncestorCache ? 'ancestor-cache' : 'offline-miss',
        paintAncestorFirst: hasAncestorCache,
        allowNetwork: false,
        networkTimeoutMs: 0
      };
    }
    if (hasAncestorCache) {
      // Immediately render from cached ancestor (0ms wait, zero gray), then quietly try a crisp network upgrade.
      return {
        mode: 'ancestor-then-upgrade',
        paintAncestorFirst: true,
        allowNetwork: true,
        networkTimeoutMs: 2200
      };
    }
    return {
      mode: 'network',
      paintAncestorFirst: false,
      allowNetwork: true,
      networkTimeoutMs: 5500
    };
  }

  /**
   * Priority-ordered, cancellation-aware async fetch pool.
   * Skips queued tasks whose `isAlive()` has already become false (e.g. during rapid zoom-out)
   * so stale off-screen tiles NEVER clog the 6-slot connection pool or starve visible tiles.
   */
  function createCancellableFetchPool(maxConcurrent) {
    const limit = Math.max(1, Number(maxConcurrent) || 6);
    let active = 0;
    let skippedDead = 0;
    const q = [];

    const purgeDead = () => {
      let removed = 0;
      for (let i = q.length - 1; i >= 0; i--) {
        const it = q[i];
        if (it.isAlive && !it.isAlive()) {
          q.splice(i, 1);
          skippedDead++;
          removed++;
          it.resolve(null);
        }
      }
      return removed;
    };

    const next = () => {
      while (active < limit && q.length) {
        const item = q.shift();
        if (item.isAlive && !item.isAlive()) {
          skippedDead++;
          item.resolve(null);
          continue;
        }
        active++;
        Promise.resolve().then(item.fn).then(
          v => { active--; next(); item.resolve(v); },
          e => { active--; next(); item.reject(e); }
        );
      }
    };

    const pool = (fn, opts) => {
      const o = opts || {};
      const isAlive = typeof o.isAlive === 'function' ? o.isAlive : null;
      if (isAlive && !isAlive()) {
        skippedDead++;
        return Promise.resolve(null);
      }
      const prio = Number.isFinite(Number(o.priority)) ? Number(o.priority) : 100;
      return new Promise((resolve, reject) => {
        let ins = q.length;
        while (ins > 0 && q[ins - 1].prio > prio) ins--;
        q.splice(ins, 0, { fn, isAlive, prio, resolve, reject });
        next();
      });
    };

    pool.purgeDead = purgeDead;
    pool.stats = () => ({ active, queued: q.length, skippedDead });
    return pool;
  }

  /**
   * Computes the exact axis-aligned unrotated container pixel bounds that enclose all 4 corners
   * of a viewport rotated by `mapAngRad` around pivot `(viewW / 2, viewH * rotOrigY)`.
   * Eliminates diagonal tile-clipping cuts when `rotOrigY !== 0.5` (e.g. heading-up 0.68 pivot).
   */
  function computeRotatedViewportPixelBounds(viewW, viewH, rotOrigY, mapAngRad, marginPx) {
    const W = Math.max(1, Number(viewW) || 1);
    const H = Math.max(1, Number(viewH) || 1);
    const origY = Number.isFinite(Number(rotOrigY)) ? Math.max(0, Math.min(1, Number(rotOrigY))) : 0.5;
    const ang = Number.isFinite(Number(mapAngRad)) ? Number(mapAngRad) : 0;
    const m = Number.isFinite(Number(marginPx)) ? Math.max(0, Number(marginPx)) : 64;

    const px = W * 0.5;
    const py = H * origY;
    const ca = Math.cos(-ang);
    const sa = Math.sin(-ang);

    const corners = [
      [-m, -m],
      [W + m, -m],
      [-m, H + m],
      [W + m, H + m]
    ];

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < 4; i++) {
      const dx = corners[i][0] - px;
      const dy = corners[i][1] - py;
      const ux = px + dx * ca - dy * sa;
      const uy = py + dx * sa + dy * ca;
      if (ux < minX) minX = ux;
      if (ux > maxX) maxX = ux;
      if (uy < minY) minY = uy;
      if (uy > maxY) maxY = uy;
    }

    const fMinX = Math.floor(minX);
    const cMaxX = Math.ceil(maxX);
    const fMinY = Math.floor(minY);
    const cMaxY = Math.ceil(maxY);
    return {
      minX: fMinX,
      maxX: cMaxX,
      minY: fMinY,
      maxY: cMaxY,
      width: Math.max(1, cMaxX - fMinX),
      height: Math.max(1, cMaxY - fMinY),
      minDx: fMinX - W * 0.5,
      maxDx: cMaxX - W * 0.5,
      minDy: fMinY - H * 0.5,
      maxDy: cMaxY - H * 0.5
    };
  }

  const ALPTOPO_OFFLINE_PRESETS = Object.freeze([
    Object.freeze({
      id: 'balanced',
      title: 'Brzo',
      label: 'Brzo: Vektor Z13 + DEM Z12',
      shortLabel: 'Brzo · Z13 + DEM Z12',
      hint: '4× manje pločica, idealno za brzo skidanje na terenu',
      vecMinZ: 6,
      vecMaxZ: 13,
      demMinZ: 7,
      demMaxZ: 12
    }),
    Object.freeze({
      id: 'full',
      title: 'Detaljno',
      label: 'Detaljno: Vektor Z14 + DEM Z12',
      shortLabel: 'Detaljno · Z14 + DEM Z12',
      hint: 'Maksimalni detalji sa oštrim overzoomom do Z18',
      vecMinZ: 6,
      vecMaxZ: 14,
      demMinZ: 7,
      demMaxZ: 12
    }),
    Object.freeze({
      id: 'compact',
      title: 'Kompakt',
      label: 'Kompakt: Vektor Z12 + DEM Z11',
      shortLabel: 'Z12 + DEM Z11',
      hint: 'Minimalna potrošnja prostora',
      vecMinZ: 6,
      vecMaxZ: 12,
      demMinZ: 7,
      demMaxZ: 11
    })
  ]);

  /**
   * Sub-country hiking regions for Alpska Topo offline downloads so users can download
   * compact mountain/regional packs (~150–350 MB) instead of an entire country (> 1 GB).
   * Each region uses exact [south, west, north, east] bounding boxes with light border overlap.
   */
  const WORLD_COUNTRY_REGIONS = Object.freeze({
    BA: Object.freeze([
      Object.freeze({ id: 'BA-CEN', parentId: 'BA', cont: 'EU', name: 'Centralna Bosna', desc: 'Sarajevo, Zenica, Travnik, Bjelašnica, Vlašić, Vranica, Treskavica', bbox: [43.55, 17.25, 44.52, 18.65] }),
      Object.freeze({ id: 'BA-HER', parentId: 'BA', cont: 'EU', name: 'Hercegovina', desc: 'Mostar, Konjic, Prenj, Čvrsnica, Velež, Trebinje, Neum', bbox: [42.55, 17.05, 43.75, 18.75] }),
      Object.freeze({ id: 'BA-KRA', parentId: 'BA', cont: 'EU', name: 'Krajina', desc: 'Banja Luka, Bihać, Una, Kozara, Klekovača, Šator, Dinara', bbox: [43.70, 15.72, 45.28, 17.65] }),
      Object.freeze({ id: 'BA-SIB', parentId: 'BA', cont: 'EU', name: 'Sjeveroistočna Bosna', desc: 'Tuzla, Brčko, Bijeljina, Doboj, Majevica, Konjuh, Ozren', bbox: [44.15, 17.85, 45.12, 19.38] }),
      Object.freeze({ id: 'BA-IST', parentId: 'BA', cont: 'EU', name: 'Istočna Bosna / Podrinje', desc: 'Foča, Goražde, Višegrad, Srebrenica, Maglić, Zelengora, Jahorina', bbox: [43.18, 18.35, 44.62, 19.62] })
    ]),
    HR: Object.freeze([
      Object.freeze({ id: 'HR-CEN', parentId: 'HR', cont: 'EU', name: 'Središnja Hrvatska i Zagreb', desc: 'Medvednica, Žumberak, Samoborsko gorje, Karlovac', bbox: [44.95, 15.05, 46.55, 17.15] }),
      Object.freeze({ id: 'HR-IST', parentId: 'HR', cont: 'EU', name: 'Istra, Kvarner i Gorski kotar', desc: 'Učka, Risnjak, Sjeverni Velebit, Rijeka, Pula', bbox: [44.65, 13.49, 45.68, 15.45] }),
      Object.freeze({ id: 'HR-DAL', parentId: 'HR', cont: 'EU', name: 'Dalmacija, Velebit i Dinara', desc: 'Paklenica, Biokovo, Mosor, Split, Zadar, Dubrovnik', bbox: [42.38, 14.70, 44.75, 18.55] }),
      Object.freeze({ id: 'HR-SLA', parentId: 'HR', cont: 'EU', name: 'Slavonija i Baranja', desc: 'Papuk, Psunj, Krndija, Osijek, Slavonski Brod', bbox: [44.82, 16.95, 46.05, 19.45] })
    ]),
    ME: Object.freeze([
      Object.freeze({ id: 'ME-SJV', parentId: 'ME', cont: 'EU', name: 'Sjeverna Crna Gora', desc: 'Durmitor, Bjelasica, Komovi, Prokletije, Žabljak', bbox: [42.52, 18.65, 43.56, 20.36] }),
      Object.freeze({ id: 'ME-JUG', parentId: 'ME', cont: 'EU', name: 'Primorje, Lovćen i Podgorica', desc: 'Boka Kotorska, Orjen, Lovćen, Rumija, Skadarsko jezero', bbox: [41.85, 18.43, 42.65, 19.55] })
    ]),
    RS: Object.freeze([
      Object.freeze({ id: 'RS-VOJ', parentId: 'RS', cont: 'EU', name: 'Vojvodina i Fruška gora', desc: 'Novi Sad, Subotica, Fruška gora, Vršačke planine', bbox: [44.62, 18.83, 46.19, 21.55] }),
      Object.freeze({ id: 'RS-ZAP', parentId: 'RS', cont: 'EU', name: 'Zapadna Srbija i Šumadija', desc: 'Beograd, Tara, Zlatibor, Golija, Kopaonik, Valjevske planine', bbox: [42.85, 19.15, 44.82, 21.35] }),
      Object.freeze({ id: 'RS-IST', parentId: 'RS', cont: 'EU', name: 'Istočna i Južna Srbija', desc: 'Niš, Stara planina, Rtanj, Suva planina, Đerdap, Besna Kobila', bbox: [42.23, 21.15, 44.75, 23.01] })
    ]),
    SI: Object.freeze([
      Object.freeze({ id: 'SI-ZAP', parentId: 'SI', cont: 'EU', name: 'Zapadna Slovenija (Julijske Alpe)', desc: 'Triglav, Bohinj, Bled, Soča, Ljubljana, Kras', bbox: [45.42, 13.38, 46.56, 14.95] }),
      Object.freeze({ id: 'SI-IST', parentId: 'SI', cont: 'EU', name: 'Istočna Slovenija (Kamniške i Pohorje)', desc: 'Kamniško-Savinjske Alpe, Pohorje, Maribor, Celje', bbox: [45.55, 14.80, 46.88, 16.61] })
    ]),
    AT: Object.freeze([
      Object.freeze({ id: 'AT-ZAP', parentId: 'AT', cont: 'EU', name: 'Tirol i Vorarlberg', desc: 'Innsbruck, Zillertal, Ötztal, Arlberg', bbox: [46.65, 9.53, 47.76, 12.97] }),
      Object.freeze({ id: 'AT-CEN', parentId: 'AT', cont: 'EU', name: 'Salzburg i Koruška', desc: 'Grossglockner, Hohe Tauern, Dachstein, Villach', bbox: [46.37, 12.10, 48.05, 15.10] }),
      Object.freeze({ id: 'AT-IST', parentId: 'AT', cont: 'EU', name: 'Beč, Štajerska i Donja Austrija', desc: 'Graz, Gesäuse, Hochschwab, Schneeberg, Beč', bbox: [46.60, 14.50, 49.02, 17.16] })
    ])
  });

  function getCountryRegions(countryId) {
    if (!countryId) return [];
    const list = WORLD_COUNTRY_REGIONS[String(countryId)];
    return Array.isArray(list) ? list : [];
  }

  function findAlpTopoItem(itemId) {
    if (!itemId) return null;
    const id = String(itemId);
    const country = WORLD_OFFLINE_CATALOG.find(c => c.id === id);
    if (country) return country;
    const keys = Object.keys(WORLD_COUNTRY_REGIONS);
    for (let i = 0; i < keys.length; i++) {
      const regs = WORLD_COUNTRY_REGIONS[keys[i]];
      for (let j = 0; j < regs.length; j++) {
        if (regs[j].id === id) return regs[j];
      }
    }
    return null;
  }

  function searchAlpTopoCatalog(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    const out = [];
    for (let i = 0; i < WORLD_OFFLINE_CATALOG.length; i++) {
      const c = WORLD_OFFLINE_CATALOG[i];
      if (c.name.toLowerCase().includes(q) || c.id.toLowerCase() === q) {
        out.push(c);
      }
    }
    const keys = Object.keys(WORLD_COUNTRY_REGIONS);
    for (let i = 0; i < keys.length; i++) {
      const regs = WORLD_COUNTRY_REGIONS[keys[i]];
      for (let j = 0; j < regs.length; j++) {
        const r = regs[j];
        if (
          r.name.toLowerCase().includes(q) ||
          (r.desc && r.desc.toLowerCase().includes(q)) ||
          r.id.toLowerCase() === q
        ) {
          out.push(r);
        }
      }
    }
    return out;
  }

  /**
   * Enumerates Web Mercator tiles covering `bbox = [s, w, n, e]` across `[zMin, zMax]`.
   * Optional `haloPad` adds a neighbor ring (e.g. +1 tile on DEM maxzoom so border hillshade stitches seamlessly).
   */
  function enumerateBboxTilesWithHalo(bbox, zMin, zMax, haloPad = 0) {
    if (!Array.isArray(bbox) || bbox.length !== 4) return [];
    const [s, w, n, e] = bbox;
    const pad = Math.max(0, Math.min(2, Math.floor(Number(haloPad) || 0)));
    const out = [];
    for (let z = zMin; z <= zMax; z++) {
      const lim = Math.pow(2, z) - 1;
      const nw = latLngToTilePx(n, w, z);
      const se = latLngToTilePx(s, e, z);
      const p = z === zMax ? pad : 0;
      const x0 = Math.max(0, Math.min(lim, nw.tx - p));
      const x1 = Math.max(0, Math.min(lim, se.tx + p));
      const y0 = Math.max(0, Math.min(lim, nw.ty - p));
      const y1 = Math.max(0, Math.min(lim, se.ty + p));
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          out.push({ z, x, y });
        }
      }
    }
    return out;
  }

  /**
   * Offline package planner for Alpska Topo:
   * - Vector MVT tiles up to Z14 (crisp overzoom on Z15-Z18)
   * - Terrarium DEM tiles up to Z12 (256px, encoding='terrarium') + 1-tile border halo for seamless hillshade
   * - Font glyphs (Noto Sans / Noto Serif) + procedural icons/style metadata
   */
  function planAlpTopoCountryDownload(country, opts = {}) {
    if (!country || !Array.isArray(country.bbox)) return null;
    const presetId = String(opts.preset || 'full');
    const preset = ALPTOPO_OFFLINE_PRESETS.find(p => p.id === presetId) || ALPTOPO_OFFLINE_PRESETS[0];
    const vecMinZ = Number.isFinite(opts.vecMinZ) ? opts.vecMinZ : preset.vecMinZ;
    const vecMaxZ = Math.max(vecMinZ, Math.min(14, Number.isFinite(opts.vecMaxZ) ? opts.vecMaxZ : preset.vecMaxZ));
    const demMinZ = Number.isFinite(opts.demMinZ) ? opts.demMinZ : preset.demMinZ;
    const demMaxZ = Math.max(demMinZ, Math.min(ALPTOPO_DEM_SOURCE.maxzoom, Number.isFinite(opts.demMaxZ) ? opts.demMaxZ : preset.demMaxZ));
    const demHalo = opts.demHalo === false ? 0 : 1;
    const [s, w, n, e] = country.bbox;

    const countRange = (z0, z1, padAtMax) => {
      let tot = 0;
      for (let z = z0; z <= z1; z++) {
        const lim = Math.pow(2, z) - 1;
        const nw = latLngToTilePx(n, w, z);
        const se = latLngToTilePx(s, e, z);
        const p = (z === z1) ? padAtMax : 0;
        const x0 = Math.max(0, Math.min(lim, nw.tx - p));
        const x1 = Math.max(0, Math.min(lim, se.tx + p));
        const y0 = Math.max(0, Math.min(lim, nw.ty - p));
        const y1 = Math.max(0, Math.min(lim, se.ty + p));
        tot += (x1 - x0 + 1) * (y1 - y0 + 1);
      }
      return tot;
    };

    const vecTilesCount = countRange(vecMinZ, vecMaxZ, 0);
    const demTilesCount = countRange(demMinZ, demMaxZ, demHalo);
    const totalTiles = vecTilesCount + demTilesCount;
    // Empirical averages: OpenFreeMap MVT (~19 KB) + AWS Terrarium DEM PNG (~95 KB) + Noto font glyphs (~0.3 MB)
    const vecMb = Math.round(vecTilesCount * 0.019 * 10) / 10;
    const demMb = Math.round(demTilesCount * 0.095 * 10) / 10;
    const rawMb = vecMb + demMb + 0.3;
    const estMb = rawMb < 10 ? Math.max(0.4, Math.round(rawMb * 10) / 10) : Math.round(rawMb);
    return {
      id: country.id,
      name: country.name,
      preset: preset.id,
      presetLabel: preset.label,
      vecMinZ,
      vecMaxZ,
      overzoomMaxZ: 18,
      demMinZ,
      demMaxZ,
      demHalo,
      demTileSize: ALPTOPO_DEM_SOURCE.tileSize,
      demEncoding: ALPTOPO_DEM_SOURCE.encoding,
      vecTilesCount,
      demTilesCount,
      totalTiles,
      vecMb,
      demMb,
      estMb
    };
  }

  /**
   * Extracts unique HTTPS font asset URLs (.woff2/.woff/.ttf) from a Google Fonts CSS stylesheet
   * so Alpska Topo glyphs (Noto Sans / Noto Serif) can be pre-cached for 100% offline rendering.
   */
  function extractFontAssetUrlsFromCss(cssText) {
    const out = [];
    const seen = new Set();
    const re = /url\(\s*['"]?(https:\/\/[^'")\s]+)['"]?\s*\)/gi;
    let m;
    while ((m = re.exec(String(cssText || ''))) !== null) {
      const u = m[1];
      if (!seen.has(u)) {
        seen.add(u);
        out.push(u);
      }
    }
    return out;
  }

  /**
   * Adaptive concurrency & exponential backoff controller for tile downloads.
   * Runs at full baseConcurrency (e.g. 6 for MVT, 8 for DEM) with zero pauses while healthy,
   * and ONLY drops to minConcurrency (2–3) with 2s/4s/8s backoff when HTTP 429 or 503 occurs.
   */
  function createAdaptiveDownloadController(opts = {}) {
    const baseConcurrency = Math.max(1, Math.floor(Number(opts.baseConcurrency) || 6));
    const minConcurrency = Math.max(1, Math.min(baseConcurrency, Math.floor(Number(opts.minConcurrency) || 2)));
    const backoffSeqMs = Array.isArray(opts.backoffSeqMs) && opts.backoffSeqMs.length
      ? opts.backoffSeqMs.map(v => Math.max(500, Number(v) || 2000))
      : [2000, 4000, 8000];
    const recoverThreshold = Math.max(4, Math.floor(Number(opts.recoverThreshold) || 14));

    let concurrency = baseConcurrency;
    let throttleStreak = 0;
    let okSinceThrottle = 0;
    let throttleUntilMs = 0;
    let totalThrottles = 0;

    return {
      getConcurrency: () => concurrency,
      isThrottled: (nowMs = Date.now()) => concurrency < baseConcurrency || nowMs < throttleUntilMs,
      getThrottleWaitMs: (nowMs = Date.now()) => Math.max(0, throttleUntilMs - nowMs),
      getTotalThrottles: () => totalThrottles,
      onThrottle: (retryAfterSec = 0, nowMs = Date.now()) => {
        totalThrottles++;
        const idx = Math.min(backoffSeqMs.length - 1, throttleStreak);
        throttleStreak++;
        okSinceThrottle = 0;
        concurrency = minConcurrency;
        const seqMs = backoffSeqMs[idx];
        const raMs = (Number(retryAfterSec) > 0) ? Math.min(12000, Math.round(Number(retryAfterSec) * 1000)) : 0;
        const pauseMs = Math.max(seqMs, raMs);
        throttleUntilMs = Math.max(throttleUntilMs, nowMs + pauseMs);
        return { pauseMs, concurrency, streak: throttleStreak };
      },
      onSuccess: () => {
        if (concurrency < baseConcurrency) {
          okSinceThrottle++;
          if (okSinceThrottle >= recoverThreshold) {
            concurrency = Math.min(baseConcurrency, concurrency + 1);
            okSinceThrottle = 0;
            if (concurrency >= baseConcurrency) throttleStreak = 0;
          }
        } else if (throttleStreak > 0) {
          okSinceThrottle++;
          if (okSinceThrottle >= recoverThreshold) {
            throttleStreak = 0;
            okSinceThrottle = 0;
          }
        }
        return concurrency;
      }
    };
  }

  /**
   * Formats remaining download duration in compact Bosnian human-readable form (e.g. "~3 min", "~45 s").
   */
  function formatEtaShort(seconds) {
    const s = Number(seconds);
    if (!Number.isFinite(s) || s <= 0) return '';
    if (s < 10) return '~<10 s';
    if (s < 60) return '~' + Math.round(s) + ' s';
    const mins = Math.round(s / 60);
    if (mins < 60) return '~' + mins + ' min';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? ('~' + h + ' h ' + m + ' min') : ('~' + h + ' h');
  }

  /**
   * Computes rolling tile throughput (tiles/sec) and estimated remaining seconds
   * from recent completion samples `{ t, n }` over a sliding window (default 6s).
   */
  function calcDownloadRateAndEta(samples, remainingTiles, windowMs = 6000) {
    const rem = Math.max(0, Number(remainingTiles) || 0);
    if (!Array.isArray(samples) || samples.length < 2) {
      return { tilesPerSec: 0, etaSec: null, etaText: '' };
    }
    const last = samples[samples.length - 1];
    const cutoff = last.t - Math.max(1000, Number(windowMs) || 6000);
    let firstIdx = 0;
    while (firstIdx < samples.length - 2 && samples[firstIdx].t < cutoff) firstIdx++;
    const first = samples[firstIdx];
    const dtSec = (last.t - first.t) / 1000;
    const dn = last.n - first.n;
    if (dtSec < 0.25 || dn <= 0) {
      return { tilesPerSec: 0, etaSec: null, etaText: '' };
    }
    const rawRate = dn / dtSec;
    const tilesPerSec = rawRate >= 10 ? Math.round(rawRate) : Math.round(rawRate * 10) / 10;
    const etaSec = rem > 0 ? Math.max(1, Math.round(rem / rawRate)) : 0;
    return {
      tilesPerSec,
      etaSec,
      etaText: rem > 0 ? formatEtaShort(etaSec) : ''
    };
  }

  /**
   * Enumerates exact IndexedDB tile keys (`"topo/z/x/y"`, `"street/z/x/y"`) for a saved
   * OpenTopoMap / Street offline region record.
   */
  function computeTopoRegionTileKeys(region, layerMaxMap = { topo: 16, street: 19 }) {
    if (!region || !Array.isArray(region.bounds) || region.bounds.length !== 4) return [];
    const layers = region.layerId === 'both' ? ['topo', 'street'] : [region.layerId || 'topo'];
    const minZ = Math.max(6, Math.floor(Number(region.minZ) || 8));
    const maxZ = Math.max(minZ, Math.floor(Number(region.maxZ) || 15));
    const out = [];
    for (let li = 0; li < layers.length; li++) {
      const lid = layers[li];
      const cap = Number.isFinite(layerMaxMap && layerMaxMap[lid]) ? layerMaxMap[lid] : 16;
      const hiZ = Math.min(maxZ, cap);
      if (hiZ < minZ) continue;
      const tiles = enumerateBboxTiles(region.bounds, minZ, hiZ);
      for (let i = 0; i < tiles.length; i++) {
        out.push(lid + '/' + tiles[i].z + '/' + tiles[i].x + '/' + tiles[i].y);
      }
    }
    return out;
  }

  /**
   * Returns only the IndexedDB tile keys from `targetRegion` that are NOT shared by any
   * remaining region in `otherRegions`, enabling safe individual Topo region deletion.
   */
  function computeDeletableTopoTileKeys(targetRegion, otherRegions = [], layerMaxMap = { topo: 16, street: 19 }) {
    const targetKeys = computeTopoRegionTileKeys(targetRegion, layerMaxMap);
    if (!targetKeys.length) return [];
    const keepSet = new Set();
    if (Array.isArray(otherRegions)) {
      for (let i = 0; i < otherRegions.length; i++) {
        const reg = otherRegions[i];
        if (!reg || (targetRegion && reg.id && reg.id === targetRegion.id)) continue;
        const rk = computeTopoRegionTileKeys(reg, layerMaxMap);
        for (let j = 0; j < rk.length; j++) keepSet.add(rk[j]);
      }
    }
    const del = [];
    for (let i = 0; i < targetKeys.length; i++) {
      if (!keepSet.has(targetKeys[i])) del.push(targetKeys[i]);
    }
    return del;
  }

  /**
   * Computes optical zoom horizontal field-of-view for the 2.5D Panoramski Horizont.
   * Clamps optical zoom cleanly to [1.0x .. 4.0x] (84° down to 21°).
   */
  const HORIZON_ZOOM_STEPS = [1, 1.5, 2, 3, 4];
  function calcHorizonZoomFov(baseFovDeg = 84, zoomFactor = 1) {
    const base = Number.isFinite(Number(baseFovDeg)) && Number(baseFovDeg) > 10 ? Number(baseFovDeg) : 84;
    const zRaw = Number.isFinite(Number(zoomFactor)) ? Number(zoomFactor) : 1;
    const zoom = Math.round(Math.max(1, Math.min(4, zRaw)) * 100) / 100;
    const fovDeg = Math.round((base / zoom) * 100) / 100;
    return { zoom, fovDeg };
  }

  function stepHorizonZoom(currentZoom = 1, dir = 1) {
    if (dir === 0) return 1;
    const cur = Number.isFinite(Number(currentZoom)) ? Number(currentZoom) : 1;
    if (dir > 0) {
      for (let i = 0; i < HORIZON_ZOOM_STEPS.length; i++) {
        if (HORIZON_ZOOM_STEPS[i] > cur + 0.05) return HORIZON_ZOOM_STEPS[i];
      }
      return HORIZON_ZOOM_STEPS[HORIZON_ZOOM_STEPS.length - 1];
    }
    for (let i = HORIZON_ZOOM_STEPS.length - 1; i >= 0; i--) {
      if (HORIZON_ZOOM_STEPS[i] < cur - 0.05) return HORIZON_ZOOM_STEPS[i];
    }
    return HORIZON_ZOOM_STEPS[0];
  }

  /**
   * Computes exact geographic bounds of the interactive on-screen framing rectangle
   * used to select an OpenTopoMap hiking region (with contour lines) for offline download.
   */
  function computeFrameSelectionBounds(mapBounds, insetX = 0.12, insetY = 0.16) {
    if (!mapBounds) return null;
    const s = Number(mapBounds.south);
    const w = Number(mapBounds.west);
    const n = Number(mapBounds.north);
    const e = Number(mapBounds.east);
    if (!Number.isFinite(s) || !Number.isFinite(w) || !Number.isFinite(n) || !Number.isFinite(e)) return null;
    const ix = Math.max(0, Math.min(0.42, Number(insetX) || 0));
    const iy = Math.max(0, Math.min(0.42, Number(insetY) || 0));
    const dLat = Math.max(0, n - s);
    const dLng = Math.max(0, e - w);
    const south = s + dLat * iy;
    const north = n - dLat * iy;
    const west = w + dLng * ix;
    const east = e - dLng * ix;
    const midLat = (south + north) / 2;
    const widthKm = haversineApproxM(midLat, west, midLat, east) / 1000;
    const heightKm = haversineApproxM(south, (west + east) / 2, north, (west + east) / 2) / 1000;
    return {
      south,
      west,
      north,
      east,
      widthKm: Math.round(widthKm * 10) / 10,
      heightKm: Math.round(heightKm * 10) / 10
    };
  }

  /**
   * Computes apparent vertical elevation angle (degrees) from observer to a distant
   * point, accounting for Earth curvature and standard atmospheric refraction (k=0.13).
   */
  function calcHorizonElevationAngle(obsElevM, targetElevM, distM) {
    const d = Math.max(1, Number(distM) || 1);
    const oE = Number(obsElevM) || 0;
    const tE = Number(targetElevM) || 0;
    const curvatureDropM = 0.87 * (d * d) / (2 * 6371000);
    return (Math.atan2((tE - oE) - curvatureDropM, d) * 180) / Math.PI;
  }

  /**
   * Peak-preserving 3-tap circular smoothing for rendered ridge silhouettes so
   * DEM elevation lines look silky-smooth and natural without flattening summits.
   */
  function smoothHorizonBand(arr, passes = 2) {
    const n = arr.length;
    let src = arr;
    for (let p = 0; p < passes; p++) {
      const dst = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const c = src[i];
        if (c <= -22) { dst[i] = c; continue; }
        const l = src[(i - 1 + n) % n];
        const r = src[(i + 1) % n];
        if (l > -22 && r > -22) {
          // Slightly preserve sharp local summit peaks while smoothing slopes/stairs
          const avg = 0.22 * l + 0.56 * c + 0.22 * r;
          dst[i] = (c > l && c > r) ? (0.45 * c + 0.55 * avg) : avg;
        } else {
          dst[i] = c;
        }
      }
      src = dst;
    }
    return src;
  }

  /**
   * Computes optimal HiDPI canvas backing dimensions and dynamic DEM sampling density
   * for the 2.5D Panoramski Horizont so wide PC monitors and Retina screens render razor-sharp
   * ridges, hills, and labels without upscaling blur.
   */
  function calcHorizonSamplingSpec(viewportW, viewportH, dpr, fovDeg) {
    const cssW = Math.max(1, Math.round(Number(viewportW) || 360));
    const cssH = Math.max(1, Math.round(Number(viewportH) || 220));
    const effDpr = Math.max(1, Math.min(3, Number(dpr) || 1));
    const fov = Math.max(10, Math.min(120, Number(fovDeg) || 33));
    const canvasW = Math.max(1, Math.round(cssW * effDpr));
    const canvasH = Math.max(1, Math.round(cssH * effDpr));

    // Scale 360° ray density to viewport width so the visible FOV has dense DEM rays on wide PC monitors
    const targetFovRays = Math.max(180, Math.min(480, Math.round(cssW * 0.34)));
    const rawRays = (targetFovRays * 360) / fov;
    const numRays = Math.max(1800, Math.min(4320, Math.ceil(rawRays / 360) * 360));
    const stepCount = cssW >= 1200 ? 176 : (cssW >= 768 ? 156 : 132);
    const skylineCols = Math.max(240, Math.min(1600, Math.round(cssW * 0.9)));

    return {
      cssW,
      cssH,
      dpr: effDpr,
      canvasW,
      canvasH,
      numRays,
      stepCount,
      skylineCols
    };
  }

  /**
   * Computes minimalist cartographic RGB color for a visible terrain pixel given real
   * distance (meters), 3D directional hillshade (0..1), and whether it is a ridge/skyline crest.
   * Hills are rendered in pure white to subtle white-light-gray depth layers with delicate relief
   * shading, paired with crisp black ridge and skyline contour lines.
   */
  function shadeHorizonTerrainPixel(distM, shade, isSkyline, isRidge) {
    const dKm = Math.max(0.1, Number(distM) || 0.1) / 1000;
    const sRaw = Math.max(0.1, Math.min(1, Number(shade) || 0.5));
    // Smooth logarithmic depth factor (0 = immediate foreground, 1 = 80km far horizon)
    const depth = Math.max(0, Math.min(1, Math.log(1 + dKm * 0.24) / Math.log(1 + 80 * 0.24)));

    if (isSkyline) {
      // Razor-sharp ink-black skyline contour (subtly softened to dark charcoal only at extreme distance)
      const base = 12 + depth * 28;
      return [
        Math.round(base),
        Math.round(base + 3),
        Math.round(base + 8)
      ];
    }
    if (isRidge) {
      // Crisp black interior ridge crest line separating foreground hills from mountains behind them
      const base = 16 + depth * 38;
      return [
        Math.round(base),
        Math.round(base + 4),
        Math.round(base + 9)
      ];
    }

    // Pure white foreground hills gently stepping to very soft light-gray depth layers on distant ranges
    // with subtle directional hillshade modeling (sunlit faces pure white, shaded slopes light paper-gray)
    const baseWhite = 254 - depth * 24; // 254 (pure white near) -> 230 (very light pale gray far)
    const shadeDrop = (1 - sRaw) * (16 - depth * 6); // gentle cartographic slope modeling
    const lum = Math.max(206, Math.min(255, baseWhite - shadeDrop));
    const coolTint = depth * 3.5;

    return [
      Math.max(0, Math.min(255, Math.round(lum - coolTint * 0.6))),
      Math.max(0, Math.min(255, Math.round(lum - coolTint * 0.15))),
      Math.max(0, Math.min(255, Math.round(Math.min(255, lum + coolTint * 0.5))))
    ];
  }

  /**
   * Extracts smooth, continuous interior ridge crest polylines from `profile.visSpans` within
   * the active viewing cone `[viewAzDeg - fovDeg/2, viewAzDeg + fovDeg/2]`, handling seamless
   * 0°/360° North wraparound. Each returned chain is a true physical ridge crest ready for
   * razor-sharp vector stroke rendering at native HiDPI canvas resolution.
   */
  function extractHorizonRidgeChains(profile, viewAzDeg, fovDeg) {
    if (!profile || !profile.visSpans || !profile.numRays) return [];
    const { rayOffsets, angLo, distM, flags } = profile.visSpans;
    const numRays = profile.numRays;
    const halfFov = (Number(fovDeg) || 33) / 2;
    const padDeg = Math.max(0.8, (360 / numRays) * 2);
    const spanDeg = halfFov + padDeg;
    const viewAz = (((Number(viewAzDeg) || 0) % 360) + 360) % 360;

    // Step across rays covering [viewAz - spanDeg, viewAz + spanDeg] in continuous relative-angle order
    const stepDeg = 360 / numRays;
    const startIdx = Math.floor((viewAz - spanDeg) / stepDeg);
    const endIdx = Math.ceil((viewAz + spanDeg) / stepDeg);

    let active = [];
    const finished = [];

    for (let idx = startIdx; idx <= endIdx; idx++) {
      const r = ((idx % numRays) + numRays) % numRays;
      const rayAz = idx * stepDeg;
      const relAz = rayAz - viewAz;
      const iStart = rayOffsets[r];
      const iEnd = rayOffsets[r + 1];

      // Gather interior ridge crests on this ray (bit 1 = foreground ridge ends & farther ridge emerges)
      const pts = [];
      for (let i = iStart + 1; i < iEnd; i++) {
        if (flags[i] & 1) {
          const fgDist = distM[i - 1];
          const ang = angLo[i];
          if (ang > -24) {
            pts.push({ relAz, ang, distM: fgDist, used: false });
          }
        }
      }

      const nextActive = [];
      for (let a = 0; a < active.length; a++) {
        const chain = active[a];
        const last = chain.pts[chain.pts.length - 1];
        let bestJ = -1;
        let bestScore = Infinity;
        for (let j = 0; j < pts.length; j++) {
          if (pts[j].used) continue;
          const dAng = Math.abs(pts[j].ang - last.ang);
          if (dAng > 1.35) continue;
          const maxD = Math.max(400, chain.lastDistM, pts[j].distM);
          const relDistDiff = Math.abs(pts[j].distM - chain.lastDistM) / maxD;
          if (relDistDiff > 0.42) continue;
          const score = dAng + relDistDiff * 1.4;
          if (score < bestScore) {
            bestScore = score;
            bestJ = j;
          }
        }
        if (bestJ >= 0) {
          pts[bestJ].used = true;
          chain.pts.push({ relAz: pts[bestJ].relAz, ang: pts[bestJ].ang });
          chain.lastDistM = pts[bestJ].distM;
          chain.distSum += pts[bestJ].distM;
          chain.distCount += 1;
          chain.gap = 0;
          nextActive.push(chain);
        } else if (chain.gap < 1) {
          // Allow 1-ray bridge across tiny DEM flat spots without breaking a continuous mountain ridge
          chain.gap += 1;
          nextActive.push(chain);
        } else if (chain.pts.length >= 3) {
          finished.push({
            distM: chain.distSum / Math.max(1, chain.distCount),
            pts: chain.pts
          });
        }
      }

      for (let j = 0; j < pts.length; j++) {
        if (!pts[j].used) {
          nextActive.push({
            pts: [{ relAz: pts[j].relAz, ang: pts[j].ang }],
            lastDistM: pts[j].distM,
            distSum: pts[j].distM,
            distCount: 1,
            gap: 0
          });
        }
      }
      active = nextActive;
    }

    for (let a = 0; a < active.length; a++) {
      if (active[a].pts.length >= 3) {
        finished.push({
          distM: active[a].distSum / Math.max(1, active[a].distCount),
          pts: active[a].pts
        });
      }
    }

    // Sort far-to-near so nearer foreground ridge ink strokes cleanly layer above distant ridges
    finished.sort((a, b) => b.distM - a.distM);
    return finished;
  }

  /**
   * Casts high-resolution front-to-back 2.5D rays across logarithmic distance steps (0.12 -> 80 km)
   * using `sampleElevFn(lat, lng)` to build:
   *  - `visSpans`: exact visible terrain slices per ray with 3D hillshading & ridge-edge flags (for 60 FPS 2.5D panorama rendering),
   *  - `cumMax`: exact unsmoothed distance-indexed LoS occlusion envelope,
   *  - `skyline` / `skylineDist` / `bands`: continuous skyline + 5 depth band envelopes.
   */
  function computeHorizonProfile(obsLat, obsLng, obsElevM, sampleElevFn, opts = {}) {
    const numRays = Number(opts.numRays) || 720;
    const eyeHeightM = Number.isFinite(Number(opts.eyeHeightM)) ? Number(opts.eyeHeightM) : 2;
    const maxDistM = Math.max(15000, Number(opts.maxDistM) || 80000);
    const stepCount = Number(opts.stepCount) || 132;
    const baseElev = (Number(obsElevM) || 0) + eyeHeightM;

    // Smooth logarithmic spacing: ~10-50m resolution up close (for z=12 near hills) stretching smoothly to 80km
    const minD = 120;
    const ratio = Math.pow(maxDistM / minD, 1 / Math.max(1, stepCount - 1));
    const sampleDists = new Array(stepCount);
    const sampleBands = new Uint8Array(stepCount);
    for (let s = 0; s < stepCount; s++) {
      const d = Math.round(minD * Math.pow(ratio, s));
      sampleDists[s] = d;
      sampleBands[s] = d <= 3000 ? 0 : d <= 8000 ? 1 : d <= 16000 ? 2 : d <= 30000 ? 3 : 4;
    }

    const rawBands = [
      new Float32Array(numRays),
      new Float32Array(numRays),
      new Float32Array(numRays),
      new Float32Array(numRays),
      new Float32Array(numRays)
    ];
    const skyline = new Float32Array(numRays);
    const skylineDist = new Float32Array(numRays);
    const cumMax = new Float32Array(numRays * stepCount);

    // Compact per-ray visible 2.5D terrain spans for instant shaded panorama rendering
    const rayOffsets = new Int32Array(numRays + 1);
    const spanLo = [];
    const spanHi = [];
    const spanDist = [];
    const spanShade = [];
    const spanFlags = [];

    const cosLat = Math.max(0.05, Math.cos((obsLat * Math.PI) / 180));
    const degPerM_Lat = 1 / 111320;
    const degPerM_Lng = 1 / (111320 * cosLat);
    // Crisp NW/W alpine directional sunlight vector (normalized)
    const sunX = -0.62, sunY = 0.45, sunZ = 0.64;

    for (let r = 0; r < numRays; r++) {
      rayOffsets[r] = spanLo.length;
      const azDeg = (r * 360) / numRays;
      const azRad = (azDeg * Math.PI) / 180;
      const sinA = Math.sin(azRad);
      const cosA = Math.cos(azRad);
      let b0 = -25, b1 = -25, b2 = -25, b3 = -25, b4 = -25;
      let runMax = -45;
      let skyD = 4000;
      let prevVisDist = 0;
      let firstValid = false;
      const baseOff = r * stepCount;

      for (let s = 0; s < stepCount; s++) {
        const d = sampleDists[s];
        const lat = obsLat + cosA * d * degPerM_Lat;
        const lng = obsLng + sinA * d * degPerM_Lng;
        const el = typeof sampleElevFn === 'function' ? sampleElevFn(lat, lng) : null;
        if (el != null && Number.isFinite(el)) {
          const ang = calcHorizonElevationAngle(baseElev, el, d);
          const bIdx = sampleBands[s];
          if (bIdx === 0 && ang > b0) b0 = ang;
          else if (bIdx === 1 && ang > b1) b1 = ang;
          else if (bIdx === 2 && ang > b2) b2 = ang;
          else if (bIdx === 3 && ang > b3) b3 = ang;
          else if (bIdx === 4 && ang > b4) b4 = ang;

          if (!firstValid || ang > runMax) {
            // Compute local 3D surface normal & hillshade ONLY on genuinely visible terrain slices
            const hStep = d < 8500 ? Math.max(30, d * 0.025) : Math.max(120, Math.min(350, d * 0.018));
            const eEast = sampleElevFn(lat, lng + hStep * degPerM_Lng);
            const eNorth = sampleElevFn(lat + hStep * degPerM_Lat, lng);
            let shade = 0.56;
            if (eEast != null && Number.isFinite(eEast) && eNorth != null && Number.isFinite(eNorth)) {
              const dzdx = (eEast - el) / hStep;
              const dzdy = (eNorth - el) / hStep;
              const invLen = 1 / Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1);
              const nx = -dzdx * invLen, ny = -dzdy * invLen, nz = invLen;
              const dot = nx * sunX + ny * sunY + nz * sunZ;
              shade = Math.max(0.14, Math.min(1, 0.18 + Math.max(0, dot) * 0.88));
            }
            const loAng = firstValid ? runMax : -35;
            const isRidge = firstValid && prevVisDist > 0 && ((d - prevVisDist) > Math.max(340, prevVisDist * 0.22));
            spanLo.push(loAng);
            spanHi.push(ang);
            spanDist.push(d);
            spanShade.push(shade);
            spanFlags.push(isRidge ? 1 : 0);
            runMax = ang;
            skyD = d;
            prevVisDist = d;
            firstValid = true;
          }
        }
        cumMax[baseOff + s] = runMax;
      }

      // Mark final visible slice on this ray as skyline crest
      if (spanFlags.length > rayOffsets[r]) {
        spanFlags[spanFlags.length - 1] |= 2;
      }

      rawBands[0][r] = b0;
      rawBands[1][r] = b1;
      rawBands[2][r] = b2;
      rawBands[3][r] = b3;
      rawBands[4][r] = b4;
      skyline[r] = runMax > -30 ? runMax : -25;
      skylineDist[r] = skyD;
    }
    rayOffsets[numRays] = spanLo.length;

    const bands = rawBands.map(arr => smoothHorizonBand(arr, 1));
    let minAngle = 90, maxAngle = -90;
    for (let r = 0; r < numRays; r++) {
      const sky = skyline[r];
      if (sky > -25) {
        if (sky < minAngle) minAngle = sky;
        if (sky > maxAngle) maxAngle = sky;
      }
    }

    if (maxAngle < minAngle) { minAngle = -4; maxAngle = 14; }
    return {
      numRays,
      sampleDists,
      stepCount,
      bands,
      skyline,
      skylineDist,
      cumMax,
      visSpans: {
        rayOffsets,
        angLo: Float32Array.from(spanLo),
        angHi: Float32Array.from(spanHi),
        distM: Float32Array.from(spanDist),
        shade: Float32Array.from(spanShade),
        flags: Uint8Array.from(spanFlags)
      },
      obsElevM: baseElev,
      minAngle,
      maxAngle
    };
  }

  /**
   * Linearly interpolates a horizon profile angle array (either a specific depth band
   * 0..3 or `skyline` when depthBand < 0) at fractional azimuth `azDeg`.
   */
  function sampleHorizonRidgeAngle(profile, depthBand, azDeg) {
    if (!profile || !profile.bands) return null;
    const arr = depthBand >= 0 && depthBand < profile.bands.length ? profile.bands[depthBand] : profile.skyline;
    if (!arr || !arr.length) return null;
    const numRays = profile.numRays || arr.length;
    const normAz = ((Number(azDeg) % 360) + 360) % 360;
    const rf = (normAz * numRays) / 360;
    const r0 = Math.floor(rf) % numRays;
    const r1 = (r0 + 1) % numRays;
    const frac = rf - Math.floor(rf);
    const a0 = arr[r0], a1 = arr[r1];
    if (a0 > -22 && a1 > -22) return a0 + (a1 - a0) * frac;
    const mx = Math.max(a0, a1);
    return mx > -22 ? mx : null;
  }

  /**
   * Strict Line-of-Sight check: returns true ONLY if a target at (azDeg, distM, targetAngleDeg)
   * genuinely clears the intervening terrain along the ray up to `0.95 * distM`.
   */
  function checkHorizonVisibility(profile, azDeg, distM, targetAngleDeg) {
    if (!profile || !profile.cumMax || !profile.sampleDists || !profile.stepCount) return true;
    const dCheck = Math.max(0, Number(distM) * 0.95);
    if (dCheck < profile.sampleDists[0]) return true;
    const numRays = profile.numRays || 360;
    const normAz = ((Number(azDeg) % 360) + 360) % 360;
    const rf = (normAz * numRays) / 360;
    const r0 = Math.floor(rf) % numRays;
    const r1 = (r0 + 1) % numRays;
    const frac = rf - Math.floor(rf);
    // Find last sample step strictly before dCheck
    let sIdx = -1;
    for (let s = 0; s < profile.stepCount; s++) {
      if (profile.sampleDists[s] <= dCheck) sIdx = s;
      else break;
    }
    if (sIdx < 0) return true;
    const b0 = profile.cumMax[r0 * profile.stepCount + sIdx];
    const b1 = profile.cumMax[r1 * profile.stepCount + sIdx];
    const blockingAng = (b0 > -24 && b1 > -24) ? (b0 + (b1 - b0) * frac) : Math.max(b0, b1);
    if (!Number.isFinite(blockingAng) || blockingAng <= -24) return true;
    // Strict physical visibility: tiny 0.03 deg rounding epsilon only (prevents hidden peaks bleeding over ridges)
    return Number(targetAngleDeg) >= blockingAng - 0.03;
  }

  /**
   * Projects and filters peaks (`mode: 'peaks'`) or mountain massifs (`mode: 'mountains'`)
   * around an observer into sorted horizon targets with exact azimuth, distance,
   * curvature-adjusted elevation angle, atmospheric depth band (0..3), and LoS visibility.
   */
  function projectHorizonTargets(obs, rawTargets, profile, opts = {}) {
    if (!obs || !Number.isFinite(Number(obs.lat)) || !Number.isFinite(Number(obs.lng))) return [];
    const mode = opts.mode === 'mountains' ? 'mountains' : 'peaks';
    const maxDistM = (Number(opts.maxDistKm) || 65) * 1000;
    const minDistM = Number(opts.minDistM) || 250;
    const sampleElevFn = typeof opts.sampleElevFn === 'function' ? opts.sampleElevFn : null;
    const obsElev = Number.isFinite(Number(obs.ele)) ? Number(obs.ele) : (profile ? profile.obsElevM : 0);
    const list = Array.isArray(rawTargets) ? rawTargets : [];

    const normKey = (s) => String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

    const calcBearing = (lat1, lng1, lat2, lng2) => {
      const f1 = (lat1 * Math.PI) / 180, f2 = (lat2 * Math.PI) / 180;
      const dl = ((lng2 - lng1) * Math.PI) / 180;
      const y = Math.sin(dl) * Math.cos(f2);
      const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
      return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    };

    const depthBandFor = (d) => (d <= 3000 ? 0 : d <= 8000 ? 1 : d <= 16000 ? 2 : d <= 30000 ? 3 : 4);

    // Build mountain reference list for enriching peaks with parent mountain/massif name
    const mountainRefs = [];
    for (let i = 0; i < BALKAN_MOUNTAINS.length; i++) {
      const m = BALKAN_MOUNTAINS[i];
      if (haversineApproxM(obs.lat, obs.lng, m.lat, m.lng) <= maxDistM + 15000) {
        mountainRefs.push(m);
      }
    }
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t && (t.kind === 'mountain' || t.kind === 'mountain_range') && t.name) {
        mountainRefs.push(t);
      }
    }

    const candidates = [];
    if (mode === 'mountains') {
      // Combine OSM mountain_range / ridge items + curated Balkan mountain massifs
      for (let i = 0; i < mountainRefs.length; i++) {
        const m = mountainRefs[i];
        candidates.push({
          name: m.name,
          peakName: m.peakName || '',
          lat: Number(m.lat),
          lng: Number(m.lng),
          ele: m.ele != null && Number.isFinite(Number(m.ele)) ? Number(m.ele) : null,
          kind: 'mountain',
          source: m.source || 'range'
        });
      }
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (!t || !t.name || t.kind !== 'ridge') continue;
        candidates.push({
          name: t.name,
          peakName: '',
          lat: Number(t.lat),
          lng: Number(t.lng),
          ele: t.ele != null && Number.isFinite(Number(t.ele)) ? Number(t.ele) : null,
          kind: 'mountain',
          source: 'ridge'
        });
      }
      // Worldwide fallback: if fewer than 6 mountain ranges in radius, group prominent peaks into ~10km massif sectors
      const inRange = candidates.filter(c => {
        const d = haversineApproxM(obs.lat, obs.lng, c.lat, c.lng);
        return d >= minDistM && d <= maxDistM;
      });
      if (inRange.length < 6) {
        const sectorMap = new Map();
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          if (!p || !p.name || (p.kind !== 'peak' && p.kind !== 'volcano')) continue;
          const pLat = Number(p.lat), pLng = Number(p.lng);
          if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;
          const d = haversineApproxM(obs.lat, obs.lng, pLat, pLng);
          if (d < minDistM || d > maxDistM) continue;
          let el = p.ele != null && Number.isFinite(Number(p.ele)) ? Number(p.ele) : null;
          if (el == null && sampleElevFn) {
            const sEl = sampleElevFn(pLat, pLng);
            if (sEl != null && Number.isFinite(sEl)) el = Math.round(sEl);
          }
          if (el == null) continue;
          const eyeElev = profile && Number.isFinite(profile.obsElevM) ? profile.obsElevM : (obsElev + 2);
          const az = calcBearing(obs.lat, obs.lng, pLat, pLng);
          const demAt = sampleElevFn ? sampleElevFn(pLat, pLng) : null;
          const losEl = (demAt != null && Number.isFinite(demAt)) ? Math.min(el, demAt + 25) : el;
          const vis = checkHorizonVisibility(profile, az, d, calcHorizonElevationAngle(eyeElev, losEl, d));
          const cellKey = Math.round(pLat * 14) + ',' + Math.round(pLng * 14);
          const prev = sectorMap.get(cellKey);
          const better = !prev || (vis && !prev._vis) || (vis === prev._vis && el > prev.ele);
          if (better) {
            sectorMap.set(cellKey, {
              name: p.name, peakName: p.name, lat: pLat, lng: pLng,
              ele: el, kind: 'mountain', source: 'cluster',
              famous: !!p.famous, prominence: Number(p.prominence) || 0, _vis: vis
            });
          }
        }
        sectorMap.forEach(v => { delete v._vis; candidates.push(v); });
      }
    } else {
      // Peaks mode ('Vrhovi'): global OSM peaks/volcanoes/hills/viewpoints/saddles + markers + offline regional supplement
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (!t || !t.name) continue;
        if (t.kind !== 'peak' && t.kind !== 'volcano' && t.kind !== 'hill' && t.kind !== 'viewpoint' && t.kind !== 'saddle' && t.kind !== 'marker') continue;
        candidates.push({
          name: t.name,
          mountain: t.mountain || '',
          lat: Number(t.lat),
          lng: Number(t.lng),
          ele: t.ele != null && Number.isFinite(Number(t.ele)) ? Number(t.ele) : null,
          kind: 'peak',
          subKind: t.subKind || (t.kind === 'marker' ? 'peak' : t.kind),
          source: t.source || 'osm',
          famous: !!t.famous,
          prominence: Number(t.prominence) || 0
        });
      }
      for (let i = 0; i < BALKAN_PEAKS.length; i++) {
        const p = BALKAN_PEAKS[i];
        candidates.push({
          name: p.name,
          mountain: p.mountain || '',
          lat: p.lat,
          lng: p.lng,
          ele: p.ele,
          kind: 'peak',
          subKind: p.subKind || 'peak',
          source: 'curated'
        });
      }
      for (let i = 0; i < BALKAN_MOUNTAINS.length; i++) {
        const m = BALKAN_MOUNTAINS[i];
        candidates.push({
          name: m.peakName || m.name,
          mountain: m.name !== m.peakName ? m.name : '',
          lat: m.lat,
          lng: m.lng,
          ele: m.ele,
          kind: 'peak',
          subKind: 'peak',
          source: 'curated'
        });
      }
    }

    const dedupRadiusM = mode === 'mountains' ? 4500 : 1100;
    const out = [];
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng) || !c.name) continue;
      const distM = haversineApproxM(obs.lat, obs.lng, c.lat, c.lng);
      if (distM < minDistM || distM > maxDistM) continue;
      let eleM = c.ele;
      if (eleM == null || !Number.isFinite(eleM)) {
        const sampled = sampleElevFn ? sampleElevFn(c.lat, c.lng) : null;
        if (sampled != null && Number.isFinite(sampled)) eleM = Math.round(sampled);
      }
      if (eleM == null || !Number.isFinite(eleM)) continue;

      const key = normKey(c.name);
      let dup = false;
      for (let j = 0; j < out.length; j++) {
        const ex = out[j];
        const sameNm = ex._key === key;
        const nearM = haversineApproxM(c.lat, c.lng, ex.lat, ex.lng);
        if ((sameNm && nearM < dedupRadiusM * 3) || nearM < (mode === 'mountains' ? 3000 : 350)) {
          // Prefer higher elevation / curated metadata if duplicate
          if (eleM > ex.eleM || (!ex.mountain && c.mountain)) {
            ex.eleM = Math.max(ex.eleM, eleM);
            if (c.mountain && !ex.mountain) ex.mountain = c.mountain;
            if (c.peakName && !ex.peakName) ex.peakName = c.peakName;
          }
          dup = true;
          break;
        }
      }
      if (dup) continue;

      const azDeg = calcBearing(obs.lat, obs.lng, c.lat, c.lng);
      const eyeElev = profile && Number.isFinite(profile.obsElevM) ? profile.obsElevM : (obsElev + 2);
      const demAtTarget = sampleElevFn ? sampleElevFn(c.lat, c.lng) : null;
      // Compare LoS against consistent DEM elevation (allowing small +25m sharp-summit prominence)
      // so inflated OSM altitude tags cannot peek artificially over a solid blocking mountain ridge.
      const losElevM = (demAtTarget != null && Number.isFinite(demAtTarget))
        ? Math.min(eleM, demAtTarget + 25)
        : eleM;
      const elevAngleDeg = calcHorizonElevationAngle(eyeElev, eleM, distM);
      const losAngleDeg = calcHorizonElevationAngle(eyeElev, losElevM, distM);
      let visible = checkHorizonVisibility(profile, azDeg, distM, losAngleDeg);
      const depthBand = depthBandFor(distM);

      // Anchor visible summit diamond directly onto the continuous 2.5D terrain surface at its exact optical angle
      let anchorAngleDeg = losAngleDeg;
      if (profile && profile.skyline && profile.cumMax) {
        const skyAng = sampleHorizonRidgeAngle(profile, -1, azDeg);
        // Find foreground blocking angle strictly up to 0.96*distM
        const numRays = profile.numRays || 720;
        const normAz = ((azDeg % 360) + 360) % 360;
        const rf = (normAz * numRays) / 360;
        const r0 = Math.floor(rf) % numRays;
        const r1 = (r0 + 1) % numRays;
        const frac = rf - Math.floor(rf);
        const dCheck = distM * 0.96;
        let sIdx = -1;
        for (let s = 0; s < profile.stepCount; s++) {
          if (profile.sampleDists[s] <= dCheck) sIdx = s;
          else break;
        }
        let frontBlocking = -30;
        if (sIdx >= 0) {
          const b0 = profile.cumMax[r0 * profile.stepCount + sIdx];
          const b1 = profile.cumMax[r1 * profile.stepCount + sIdx];
          frontBlocking = (b0 > -35 && b1 > -35) ? (b0 + (b1 - b0) * frac) : Math.max(b0, b1);
        }
        if (losAngleDeg < frontBlocking - 0.04) {
          visible = false;
        } else if (skyAng != null) {
          // Clamp cleanly onto rendered terrain surface (never floating into the sky above skyline, never buried under foreground)
          anchorAngleDeg = Math.min(skyAng, Math.max(losAngleDeg, frontBlocking));
        }
      }

      let mountain = c.mountain || '';
      if (mode === 'peaks' && !mountain && c.source !== 'curated') {
        let bestM = null, bestMD = Infinity;
        for (let k = 0; k < mountainRefs.length; k++) {
          const mr = mountainRefs[k];
          if (normKey(mr.name) === key) continue;
          const md = haversineApproxM(c.lat, c.lng, mr.lat, mr.lng);
          const isBigMassif = mr.kind === 'mountain_range' || (Number(mr.ele) || 0) >= 1450;
          const maxR = isBigMassif ? 6500 : 2500;
          if (md < maxR && md < bestMD) {
            bestMD = md;
            bestM = mr.name;
          }
        }
        if (bestM) mountain = bestM;
      }

      const distKm = distM / 1000;
      const subKind = mode === 'mountains'
        ? (c.source === 'ridge' ? 'ridge' : 'mountain')
        : (c.subKind || 'peak');
      const kindBonus = subKind === 'volcano' ? 180 : (subKind === 'peak' || subKind === 'mountain' ? 140 : (subKind === 'viewpoint' ? 90 : (subKind === 'hill' ? 40 : 0)));
      const globalBonus = (c.famous ? 240 : 0) + Math.min(350, (Number(c.prominence) || 0) * 0.35);
      const prominenceScore = (eleM * 0.72 + Math.max(0, eleM - obsElev) * 0.58) / (1 + distKm / 30) + kindBonus + globalBonus + (visible ? 1200 : 0);
      out.push({
        name: c.name,
        peakName: c.peakName || '',
        mountain,
        kind: mode === 'mountains' ? 'mountain' : 'peak',
        subKind,
        lat: c.lat,
        lng: c.lng,
        eleM: Math.round(eleM),
        relElevM: Math.round(eleM - obsElev),
        distM: Math.round(distM),
        azDeg: Math.round(azDeg * 10) / 10,
        elevAngleDeg: Math.round(elevAngleDeg * 100) / 100,
        anchorAngleDeg: Math.round(anchorAngleDeg * 100) / 100,
        depthBand,
        visible,
        score: Math.round(prominenceScore),
        _key: key
      });
    }

    out.sort((a, b) => (b.score - a.score) || (a.distM - b.distM));
    for (let i = 0; i < out.length; i++) delete out[i]._key;
    return out;
  }

  /**
   * Computes STRICT 1:1 human-eye optical vertical pitch bounds [pMin, pMax] where
   * vertical degrees per pixel === horizontal degrees per pixel (zero vertical stretching!),
   * matching real eye & camera proportions anywhere on Earth.
   */
  function calcHorizonPitchRange(profile, viewAzDeg, fovDeg, width, height, pitchOffDeg = 0) {
    const W = Math.max(120, Number(width) || 360);
    const H = Math.max(100, Number(height) || 220);
    const fov = Math.max(35, Number(fovDeg) || 56);
    const topPad = 30, botPad = 14;
    const plotH = Math.max(40, H - topPad - botPad);

    // STRICT 1:1 optical human-eye proportion (pxPerDegY === pxPerDegX — zero distortion!)
    const pxPerDeg = W / fov;
    const pSpan = plotH / pxPerDeg;

    let localMax = 5;
    if (profile && profile.skyline && profile.skyline.length) {
      const half = fov / 2;
      let mx = -30;
      for (let d = -half; d <= half; d += 2) {
        const a = sampleHorizonRidgeAngle(profile, -1, viewAzDeg + d);
        if (a != null && a > mx) mx = a;
      }
      if (mx > -25) localMax = mx;
    }
    const globalMax = profile && Number.isFinite(profile.maxAngle) ? profile.maxAngle : localMax;
    const refMax = Math.max(localMax, Math.min(globalMax, localMax + 3.5));

    // Place highest local peak cleanly below ~42% sky headroom (natural eye framing + label room)
    const skyHeadroom = pSpan * 0.44;
    const clampedOff = Math.max(-18, Math.min(24, Number(pitchOffDeg) || 0));
    const pMax = refMax + skyHeadroom + clampedOff;
    const pMin = pMax - pSpan;
    return { pMin, pMax, pSpan, pxPerDeg };
  }

  /**
   * Computes how far the observer's unobstructed line-of-sight reaches in the current
   * viewing sector (meters), used to auto-zoom the bottom 2D topo map to the exact sight horizon.
   */
  function calcHorizonViewReachM(profile, targets, viewAzDeg, fovDeg) {
    const fov = Math.max(30, Number(fovDeg) || 56);
    const half = fov / 2;
    const angDiff = (a, b) => (((a - b) % 360) + 540) % 360 - 180;

    let maxVisTargetM = 0;
    const list = Array.isArray(targets) ? targets : [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.visible) continue;
      if (Math.abs(angDiff(t.azDeg, viewAzDeg)) <= half + 2) {
        if (t.distM > maxVisTargetM) maxVisTargetM = t.distM;
      }
    }

    let skyReachM = 0;
    if (profile && profile.skylineDist && profile.skylineDist.length) {
      const numRays = profile.numRays || profile.skylineDist.length;
      const dists = [];
      for (let d = -half; d <= half; d += 2) {
        const az = (((viewAzDeg + d) % 360) + 360) % 360;
        const r = Math.round((az * numRays) / 360) % numRays;
        const sd = profile.skylineDist[r];
        if (Number.isFinite(sd) && sd > 0) dists.push(sd);
      }
      if (dists.length) {
        dists.sort((a, b) => a - b);
        skyReachM = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.85))];
      }
    }

    const raw = Math.max(maxVisTargetM * 1.12, skyReachM * 1.05);
    return Math.round(Math.max(3500, Math.min(80000, raw || 12000)));
  }

  /**
   * Projects horizon targets into current FOV canvas coordinates, selects the
   * center-reticle locked target, and performs multi-tier anti-collision layout
   * so mountain/peak labels stay crisp and never overlap.
   */
  function layoutHorizonLabels(targets, viewAzDeg, fovDeg, width, height, pitchMinDeg, pitchMaxDeg) {
    const W = Math.max(100, Number(width) || 360);
    const H = Math.max(100, Number(height) || 240);
    const fov = Math.max(30, Number(fovDeg) || 84);
    const halfFov = fov / 2;
    const pMin = Number.isFinite(Number(pitchMinDeg)) ? Number(pitchMinDeg) : -6;
    const pMax = Number.isFinite(Number(pitchMaxDeg)) ? Number(pitchMaxDeg) : 22;
    const pSpan = Math.max(6, pMax - pMin);
    const topPad = 30;
    const botPad = 14;
    const plotH = Math.max(40, H - topPad - botPad);

    const angDiff = (a, b) => (((a - b) % 360) + 540) % 360 - 180;
    const list = Array.isArray(targets) ? targets : [];
    const inView = [];

    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.visible) continue;
      const dAz = angDiff(t.azDeg, viewAzDeg);
      if (Math.abs(dAz) > halfFov + 3) continue;
      const x = W * 0.5 + (dAz / fov) * W;
      const rawAng = Number.isFinite(Number(t.anchorAngleDeg)) ? Number(t.anchorAngleDeg) : Number(t.elevAngleDeg);
      const clampedAng = Math.max(pMin, Math.min(pMax, rawAng));
      const y = topPad + (1 - (clampedAng - pMin) / pSpan) * plotH;
      inView.push({ ...t, dAz, x, y });
    }

    // Strict line-of-sight only: never display occluded peaks/mountains hidden behind closer ridges
    const filtered = inView;

    // Find center-reticle locked target (closest to 0 deg within +-14 deg)
    let locked = null;
    let bestLockScore = Infinity;
    for (let i = 0; i < filtered.length; i++) {
      const t = filtered[i];
      if (Math.abs(t.dAz) > 14) continue;
      const sc = Math.abs(t.dAz);
      if (sc < bestLockScore) {
        bestLockScore = sc;
        locked = t;
      }
    }

    // Sort candidates: locked first, then by score (prominence)
    const ordered = filtered.slice().sort((a, b) => {
      if (a === locked) return -1;
      if (b === locked) return 1;
      return b.score - a.score;
    });

    const placed = [];
    const extraDots = [];
    const tiers = 5;
    const maxLabels = Math.min(11, Math.max(6, Math.floor(W / 34)));
    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i];
      if (t.x < 12 || t.x > W - 12) continue;
      if (placed.length >= maxLabels) {
        extraDots.push({ ...t, isLocked: t === locked, unlabeled: true });
        continue;
      }
      const fullTxt = t.name + ' · ' + t.eleM + 'm';
      const dispLen = fullTxt.length > 20 ? 18 : fullTxt.length;
      const estW = Math.min(144, Math.max(66, dispLen * 6.5 + 16));
      const halfW = estW / 2;
      const lx = Math.max(halfW + 6, Math.min(W - halfW - 6, t.x));
      let chosenY = null;
      for (let tier = 0; tier < tiers; tier++) {
        const candY = Math.max(topPad + 12, Math.min(t.y - 18 - tier * 23, H - botPad - 10));
        let collides = false;
        for (let j = 0; j < placed.length; j++) {
          const p = placed[j];
          if (Math.abs(p.lx - lx) < (p.halfW + halfW + 8) && Math.abs(p.ly - candY) < 21) {
            collides = true;
            break;
          }
          // Keep label pill cleanly clear of already-placed summit diamonds (zero pill-over-diamond overlap)
          if (Math.abs(p.x - lx) < (halfW + 8) && Math.abs(p.y - candY) < 14) {
            collides = true;
            break;
          }
        }
        if (!collides) {
          chosenY = candY;
          break;
        }
      }
      if (chosenY === null) {
        extraDots.push({ ...t, isLocked: t === locked, unlabeled: true });
        continue;
      }
      placed.push({
        ...t,
        lx,
        ly: chosenY,
        halfW,
        isLocked: t === locked
      });
    }

    return { placed, extraDots, locked };
  }

  /**
   * Formats complete, hiker-friendly metadata for any visible horizon target
   * (type, elevation, relative climb, air distance, bearing, elevation angle,
   * average grade, depth band label, rough Naismith hiking effort, and GPS coordinates).
   */
  function formatHorizonTargetDetails(target, obs) {
    if (!target) return null;
    const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    const normAz = (((Number(target.azDeg) || 0) % 360) + 360) % 360;
    const dirTxt = dirs[Math.round(normAz / 22.5) % 16];
    const typeMap = {
      mountain: 'Planina',
      ridge: 'Greben',
      peak: 'Vrh',
      volcano: 'Vulkan',
      hill: 'Brdo',
      viewpoint: 'Vidikovac',
      saddle: 'Prevoj'
    };
    const subKey = target.subKind || target.kind || 'peak';
    const typeLabel = typeMap[subKey] || 'Vrh';
    const distM = Math.max(1, Math.round(Number(target.distM) || 0));
    const distTxt = distM >= 1000 ? (distM / 1000).toFixed(1) + ' km' : distM + ' m';
    const eleM = Math.round(Number(target.eleM) || 0);
    const obsEle = obs && Number.isFinite(Number(obs.ele)) ? Number(obs.ele) : (eleM - (Number(target.relElevM) || 0));
    const relElevM = Number.isFinite(Number(target.relElevM)) ? Math.round(Number(target.relElevM)) : Math.round(eleM - obsEle);
    const gradePct = Math.round((relElevM / distM) * 1000) / 10;
    const depthLabels = [
      'Prvi plan · 0–3 km',
      'Blizu · 3–8 km',
      'Srednje · 8–16 km',
      'Daleko · 16–30 km',
      'Horizont · 30+ km'
    ];
    const bIdx = Math.max(0, Math.min(4, Number(target.depthBand) || 0));
    const depthLabel = depthLabels[bIdx];

    // Rough Naismith hiking effort estimate (assuming ~1.3x real trail winding factor) for reachable peaks <= 25 km
    let estHikeMin = null;
    let estHikeTxt = '';
    if (distM <= 25000) {
      const trailKm = (distM / 1000) * 1.3;
      const climbM = Math.max(0, relElevM);
      estHikeMin = Math.max(10, Math.round((trailKm / 4.2 + climbM / 550) * 60));
      const h = Math.floor(estHikeMin / 60);
      const m = estHikeMin % 60;
      estHikeTxt = h > 0 ? ('~' + h + 'h ' + (m < 10 ? '0' : '') + m + 'm') : ('~' + m + ' min');
    }

    const lat = Number(target.lat) || 0;
    const lng = Number(target.lng) || 0;
    const coordsTxt = Math.abs(lat).toFixed(4) + '° ' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lng).toFixed(4) + '° ' + (lng >= 0 ? 'E' : 'W');
    return {
      typeLabel,
      eleM,
      relElevM,
      distM,
      distTxt,
      azDeg: Math.round(normAz),
      dirTxt,
      elevAngleDeg: Number.isFinite(Number(target.elevAngleDeg)) ? Number(target.elevAngleDeg) : 0,
      gradePct,
      estHikeMin,
      estHikeTxt,
      depthLabel,
      coordsTxt
    };
  }

  /**
   * Builds the full list of strictly-visible horizon targets in 360 deg, tagging
   * which ones sit inside the current camera FOV (`inView`) so the user can inspect
   * EVERY visible peak/hill/mountain without missing anything.
   */
  function buildHorizonVisibleList(targets, viewAzDeg, fovDeg) {
    const fov = Math.max(30, Number(fovDeg) || 56);
    const half = fov / 2;
    const angDiff = (a, b) => (((a - b) % 360) + 540) % 360 - 180;
    const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    const list = Array.isArray(targets) ? targets : [];
    const allVisible = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.visible) continue;
      const dAz = angDiff(t.azDeg, viewAzDeg);
      const normAz = (((Number(t.azDeg) || 0) % 360) + 360) % 360;
      const inView = Math.abs(dAz) <= half + 1;
      allVisible.push({
        ...t,
        dAz: Math.round(dAz * 10) / 10,
        dirTxt: dirs[Math.round(normAz / 22.5) % 16],
        inView
      });
    }
    const inView = allVisible.filter(t => t.inView).sort((a, b) => a.dAz - b.dAz);
    allVisible.sort((a, b) => (a.distM - b.distM) || (b.eleM - a.eleM));
    return {
      allVisible,
      inView,
      totalCount: allVisible.length,
      inViewCount: inView.length
    };
  }

  const APP_THEMES = [
    {
      id: 'day',
      name: 'Alpski Dan',
      desc: 'Svijetla dnevna tema · maksimalna čitljivost na suncu',
      themeColor: '#f7fafc',
      tone: 'amber'
    },
    {
      id: 'night',
      name: 'Noćni režim (Crna)',
      desc: 'Prvobitna crna tema · ugodno za noćnu vožnju i hod',
      themeColor: '#101315',
      tone: 'slate'
    }
  ];

  function resolveAppTheme(id) {
    const key = String(id || '').trim().toLowerCase();
    return APP_THEMES.find(t => t.id === key) || APP_THEMES[0];
  }

  function nextAppTheme(id) {
    const cur = resolveAppTheme(id);
    const idx = APP_THEMES.findIndex(t => t.id === cur.id);
    return APP_THEMES[(idx + 1) % APP_THEMES.length];
  }

  function normAngle180(a) {
    const n = Number(a);
    if (!Number.isFinite(n)) return 0;
    return ((((n + 180) % 360) + 360) % 360) - 180;
  }

  function normAngle360(a) {
    const n = Number(a);
    if (!Number.isFinite(n)) return 0;
    return ((n % 360) + 360) % 360;
  }

  /**
   * Computes exact compass calibration offset (deg in [-180, 180]) so that
   * pointing the phone at `targetAzDeg` yields true heading === `targetAzDeg`:
   *   (rawHeadingDeg + offset + (declOn ? declDeg : 0)) mod 360 === targetAzDeg.
   */
  function computeCompassCalibrationOffset(opts) {
    const o = opts || {};
    const targetAz = Number(o.targetAzDeg);
    const rawHdg = Number(o.rawHeadingDeg);
    if (!Number.isFinite(targetAz) || !Number.isFinite(rawHdg)) return 0;
    const decl = o.declOn === false ? 0 : (Number(o.declDeg) || 0);
    const diff = normAngle180(targetAz - rawHdg - decl);
    return normAngle180(Math.round(diff * 10) / 10);
  }

  /**
   * Applies calibration offset and optional magnetic declination to raw compass heading.
   */
  function applyCompassHeading(opts) {
    const o = opts || {};
    const rawHdg = Number(o.rawHeadingDeg) || 0;
    if (o.gpsMode) return normAngle360(rawHdg);
    const off = Number(o.hdgOff) || 0;
    const decl = o.declOn === false ? 0 : (Number(o.declDeg) || 0);
    return normAngle360(rawHdg + off + decl);
  }

  /**
   * Tilt-compensated compass heading (0..360 true/magnetic clockwise from North)
   * from W3C DeviceOrientation Euler Z-X'-Y'' angles (alpha, beta, gamma).
   */
  function calcDeviceOrientationHeading(opts) {
    const o = opts || {};
    if (o.alpha == null || !Number.isFinite(Number(o.alpha))) return null;
    const R = Math.PI / 180;
    const B = Number(o.beta) || 0;
    const A = Number(o.alpha) * R;
    const Br = B * R;
    const G = (Number(o.gamma) || 0) * R;
    const sA = Math.sin(A), cA = Math.cos(A);
    const sB = Math.sin(Br), cB = Math.cos(Br);
    const sG = Math.sin(G), cG = Math.cos(G);
    // Top-of-device vector (0,1,0) projected onto East/North horizontal plane
    const tE = -sA * cB;
    const tN = cA * cB;
    // Back-of-device vector (0,0,-1) projected onto East/North horizontal plane (used when upright)
    const bE = -cA * sG - sA * sB * cG;
    const bN = -sA * sG + cA * sB * cG;
    const tl = Math.hypot(tE, tN) || 1;
    const bl = Math.hypot(bE, bN) || 1;
    const w = Math.max(0, Math.min(1, (B - 55) / 35));
    const h = Math.atan2((1 - w) * tE / tl + w * bE / bl, (1 - w) * tN / tl + w * bN / bl) / R;
    return normAngle360(h + (Number(o.screenAngle) || 0));
  }

  function calcSunPosition(lat, lng, dt) {
    const R = Math.PI / 180;
    const date = dt instanceof Date ? dt : new Date(dt || Date.now());
    const d = date.getTime() / 86400000 - 10957.5;
    const L0 = normAngle360(280.46 + 0.9856474 * d);
    const g = normAngle360(357.528 + 0.9856003 * d) * R;
    const lam = (L0 + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R;
    const eps = (23.439 - 0.0000004 * d) * R;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    const dec = Math.asin(Math.max(-1, Math.min(1, Math.sin(eps) * Math.sin(lam))));
    const ha = normAngle360(280.46061837 + 360.98564736629 * d) * R + lng * R - ra;
    const phi = lat * R;
    const alt = Math.asin(Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha)))) / R;
    const az = normAngle360(Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha)) / R);
    return { az, alt };
  }

  function calcMoonPosition(lat, lng, dt) {
    const R = Math.PI / 180;
    const date = dt instanceof Date ? dt : new Date(dt || Date.now());
    const d = date.getTime() / 86400000 - 10957.5;
    const L = normAngle360(218.3164 + 13.1763965 * d) * R;
    const M = normAngle360(134.9634 + 13.0649930 * d) * R;
    const F = normAngle360(93.2721 + 13.2293502 * d) * R;
    const Ms = normAngle360(357.5291 + 0.9856003 * d) * R;
    const D = normAngle360(297.8502 + 12.1907491 * d) * R;
    const lon = L + (6.2888 * Math.sin(M) + 1.2740 * Math.sin(2 * D - M) + 0.6583 * Math.sin(2 * D) + 0.2136 * Math.sin(2 * M) - 0.1851 * Math.sin(Ms) - 0.1143 * Math.sin(2 * F)) * R;
    const latE = (5.1281 * Math.sin(F) + 0.2806 * Math.sin(M + F) + 0.2777 * Math.sin(M - F) + 0.1732 * Math.sin(2 * D - F)) * R;
    const eps = (23.4393 - 0.0000004 * d) * R;
    const ra = Math.atan2(Math.sin(lon) * Math.cos(eps) - Math.tan(latE) * Math.sin(eps), Math.cos(lon));
    const dec = Math.asin(Math.max(-1, Math.min(1, Math.sin(latE) * Math.cos(eps) + Math.cos(latE) * Math.sin(eps) * Math.sin(lon))));
    const ha = normAngle360(280.46061837 + 360.98564736629 * d) * R + lng * R - ra;
    const phi = lat * R;
    const alt = Math.asin(Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha)))) / R;
    const az = normAngle360(Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha)) / R);
    return { az, alt };
  }

  function calcPolarisPosition(lat, lng, dt) {
    const R = Math.PI / 180;
    const date = dt instanceof Date ? dt : new Date(dt || Date.now());
    const d = date.getTime() / 86400000 - 10957.5;
    const yrs = d / 365.25;
    const ra = (37.9546 + 0.140 * yrs) * R;
    const dec = (89.2641 + 0.0042 * yrs) * R;
    const ha = normAngle360(280.46061837 + 360.98564736629 * d) * R + lng * R - ra;
    const phi = lat * R;
    const alt = Math.asin(Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha)))) / R;
    const az = normAngle360(Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha)) / R);
    return { az, alt };
  }

  function getSkyCalibrationOptions(lat, lng, dt) {
    const now = dt instanceof Date ? dt : new Date(dt || Date.now());
    const s = calcSunPosition(lat, lng, now);
    const m = calcMoonPosition(lat, lng, now);
    const opts = [];
    if (s.alt >= -1) {
      if (s.alt <= 68) opts.push({ k: 'sun', az: s.az, alt: s.alt, lbl: 'Sunce ' + Math.round(s.az) + '°' });
      if (s.alt >= 5 && s.alt <= 78) {
        const shAz = normAngle360(s.az + 180);
        opts.push({ k: 'shadow', az: shAz, alt: s.alt, lbl: 'Sjena ' + Math.round(shAz) + '°' });
      }
      if (m.alt >= 5 && m.alt <= 68) opts.push({ k: 'moon', az: m.az, alt: m.alt, lbl: 'Mjesec ' + Math.round(m.az) + '°' });
    } else {
      if (m.alt >= 0 && m.alt <= 68) opts.push({ k: 'moon', az: m.az, alt: m.alt, lbl: 'Mjesec ' + Math.round(m.az) + '°' });
      if (lat >= 5) {
        const p = calcPolarisPosition(lat, lng, now);
        opts.push({ k: 'polaris', az: p.az, alt: p.alt, lbl: 'Sjevernjača 0°' });
      }
    }
    return { opts, isDay: s.alt >= -1, sun: s, moon: m };
  }

  /**
   * Decides whether a frozen/stale iOS PWA or mobile GPS watchPosition session
   * should be cleanly restarted on app resume, timeout, or periodic watchdog check.
   */
  function shouldRestartGpsWatch(opts) {
    const o = opts || {};
    if (!o.watchActive || o.permissionDenied || o.isVisible === false) return false;
    const now = Number(o.nowMs) || 0;
    const lastPos = Number(o.lastPosAt) || 0;
    const lastStart = Number(o.lastStartAt) || 0;
    const lastRestart = Number(o.lastRestartAt) || 0;
    const staleMs = Number(o.staleMs) > 0 ? Number(o.staleMs) : 15000;
    const minCooldownMs = Number(o.minCooldownMs) > 0 ? Number(o.minCooldownMs) : 8000;
    const resumeThresholdMs = Number(o.resumeThresholdMs) > 0 ? Number(o.resumeThresholdMs) : 3500;
    const reason = o.reason || 'watchdog';

    if (lastRestart > 0 && now - lastRestart < minCooldownMs) return false;
    const refAt = lastPos > 0 ? lastPos : lastStart;

    if (reason === 'resume') {
      if (o.wasHidden) return true;
      return refAt > 0 && (now - refAt) >= resumeThresholdMs;
    }
    if (reason === 'timeout') {
      return lastStart <= 0 || (now - lastStart) >= minCooldownMs;
    }
    // Periodic watchdog while app is visible
    return refAt > 0 && (now - refAt) >= staleMs;
  }

  /**
   * Determines whether trail/hiking navigation should replace the turn-by-turn
   * maneuver sign with a live return-to-trail directional compass pointer
   * (active whenever the dashed red return line appears off-trail, and restored
   * to turn-by-turn immediately upon rejoining the trail).
   */
  function getTrailReturnPointer(opts) {
    const o = opts || {};
    const pf = o.navProfile || 'trail';
    const distM = Number(o.offDistM) || 0;
    const thresh = Number(o.redLineThresholdM) > 0 ? Number(o.redLineThresholdM) : 15;
    const prevRot = Number.isFinite(o.prevRotDeg) ? Number(o.prevRotDeg) : 0;
    const brgDeg = normAngle360(Number(o.bearingToTrailDeg) || 0);
    const hdgDeg = normAngle360(Number(o.headingDeg) || 0);
    const headingFresh = !!o.headingFresh;

    if (pf !== 'trail' || o.atEnd || !(distM > thresh)) {
      return {
        active: false,
        rotDeg: prevRot,
        bearingDeg: brgDeg,
        distM,
        headingFresh
      };
    }
    const rel = headingFresh ? (brgDeg - hdgDeg) : brgDeg;
    const delta = (((rel - prevRot) % 360) + 540) % 360 - 180;
    return {
      active: true,
      rotDeg: prevRot + delta,
      bearingDeg: brgDeg,
      distM,
      headingFresh
    };
  }

  /* ---------- Alpska Topo pure relief, contours & POI math ---------- */
  const ALPTOPO_DEM_STOPS = [
    [0.00, 223, 232, 208], // #dfe8d0
    [0.16, 233, 238, 216], // #e9eed8
    [0.32, 243, 239, 220], // #f3efdc
    [0.52, 240, 230, 200], // #f0e6c8
    [0.75, 237, 224, 190], // #ede0be
    [1.00, 247, 244, 230]  // #f7f4e6
  ];

  function alpTopoHypsometricRgb(elevM, minM = 0, maxM = 2400) {
    const e = Number.isFinite(elevM) ? elevM : 0;
    const span = Math.max(1, maxM - minM);
    const t = Math.max(0, Math.min(1, (e - minM) / span));
    for (let i = 0; i < ALPTOPO_DEM_STOPS.length - 1; i++) {
      const a = ALPTOPO_DEM_STOPS[i];
      const b = ALPTOPO_DEM_STOPS[i + 1];
      if (t <= b[0] || i === ALPTOPO_DEM_STOPS.length - 2) {
        const f = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0;
        return [
          Math.round(a[1] + (b[1] - a[1]) * f),
          Math.round(a[2] + (b[2] - a[2]) * f),
          Math.round(a[3] + (b[3] - a[3]) * f)
        ];
      }
    }
    return [243, 239, 220];
  }

  /**
   * Computes pixel-accurate alpine raster relief stack:
   * 1) DEM hypsometric ramp (#dfe8d0 -> #f7f4e6)
   * 2) Blended NW(315°, 42°) 72% + GDAL multi-directional 28% hillshade (zFactor 1.55)
   *    tinted #96834e / #c2b07c, Multiply at opacity 0.68
   * 3) Slope shading (#9e8648, 16°..55°), Multiply at opacity 0.34
   * Input elevGrid is (width + 2) * (height + 2) if padded, or width * height.
   */
  function computeAlpTopoReliefRgba(elevGrid, width, height, metersPerPx, outRgba, opts = {}) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const out = outRgba || new Uint8ClampedArray(w * h * 4);
    if (!elevGrid || elevGrid.length < w * h) return out;
    const padded = elevGrid.length >= (w + 2) * (h + 2);
    const stride = padded ? (w + 2) : w;
    const ox = padded ? 1 : 0;
    const oy = padded ? 1 : 0;

    const cellM = Math.max(1, Number(metersPerPx) || 30);
    const zFactor = opts.zFactor != null ? Number(opts.zFactor) : 1.55;
    const hsOpacity = opts.hsOpacity != null ? Number(opts.hsOpacity) : 0.68;
    const slopeOpacity = opts.slopeOpacity != null ? Number(opts.slopeOpacity) : 0.34;
    const minM = opts.minElevM != null ? Number(opts.minElevM) : 0;
    const maxM = opts.maxElevM != null ? Number(opts.maxElevM) : 2400;

    // NW 315° azimuth, 42° altitude (standard GDAL trig in math-XY where +y is south on raster)
    const altDir = 42 * Math.PI / 180;
    const sinAltDir = Math.sin(altDir), cosAltDir = Math.cos(altDir);
    const azDir = 315 * Math.PI / 180;
    // Unit light vector pointing FROM surface TOWARD sun in (east=+x, south=+y, up=+z)
    const lxDir = Math.sin(azDir) * cosAltDir;
    const lyDir = -Math.cos(azDir) * cosAltDir;
    const lzDir = sinAltDir;

    // GDAL multi-directional 4 azimuths (225°, 270°, 315°, 360°) at 30° altitude
    const sinAltMul = 0.5, cosAltMul = 0.8660254;
    const S2C = Math.SQRT1_2 * cosAltMul;
    // Exact unit light horizontal components for [225°, 270°, 315°, 360°]
    const lx0 = -S2C, ly0 = S2C;
    const lx1 = -cosAltMul; // ly1 = 0
    const lx2 = -S2C, ly2 = -S2C;
    const ly3 = -cosAltMul; // lx3 = 0

    // Warm sepia shadow colors: #96834e (150,131,78), #c2b07c (194,176,124), slope #9e8648 (158,134,72)
    const shR1 = 150, shG1 = 131, shB1 = 78;
    const shR2 = 194, shG2 = 176, shB2 = 124;
    const slR = 158, slG = 134, slB = 72;

    // Calibrated global hillshade shadow range [lo=42, hi=228] avoids per-tile seams
    const hsLo = 42, invHsSpan = 1 / 186;
    const inv8Cell = 1 / (8 * cellM);
    const invElevSpan = 1 / Math.max(1, maxM - minM);
    const inv255 = 1 / 255;
    const RAD2DEG = 180 / Math.PI;
    const flatHsMul = sinAltMul * 255;

    for (let y = 0; y < h; y++) {
      const gy = y + oy;
      const ym1 = padded ? (gy - 1) : (gy > 0 ? gy - 1 : 0);
      const yp1 = padded ? (gy + 1) : (gy < h - 1 ? gy + 1 : h - 1);
      const rowM = ym1 * stride;
      const rowC = gy * stride;
      const rowP = yp1 * stride;

      for (let x = 0; x < w; x++) {
        const gx = x + ox;
        const xm1 = padded ? (gx - 1) : (gx > 0 ? gx - 1 : 0);
        const xp1 = padded ? (gx + 1) : (gx < w - 1 ? gx + 1 : w - 1);

        const z00 = elevGrid[rowM + xm1], z10 = elevGrid[rowM + gx], z20 = elevGrid[rowM + xp1];
        const z01 = elevGrid[rowC + xm1], z11 = elevGrid[rowC + gx], z21 = elevGrid[rowC + xp1];
        const z02 = elevGrid[rowP + xm1], z12 = elevGrid[rowP + gx], z22 = elevGrid[rowP + xp1];

        // Horn 3x3 derivatives (dz/dx east, dz/dy south)
        const dzdx = ((z20 + 2 * z21 + z22) - (z00 + 2 * z01 + z02)) * inv8Cell;
        const dzdy = ((z02 + 2 * z12 + z22) - (z00 + 2 * z10 + z20)) * inv8Cell;

        // True slope squared (exact fast sqrt avoids Math.hypot overhead)
        const gradSq = dzdx * dzdx + dzdy * dzdy;
        const gradTrue = Math.sqrt(gradSq);

        // Exaggerated normal for hillshade (zFactor = 1.55)
        const nx = -dzdx * zFactor;
        const ny = -dzdy * zFactor;
        const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        const ux = nx * invLen, uy = ny * invLen, uz = invLen;

        // 1) Classic NW 315°/42° hillshade (0..255)
        let dotDir = ux * lxDir + uy * lyDir + uz * lzDir;
        if (dotDir < 0) dotDir = 0;
        const hsDir = dotDir * 255;

        // 2) Multi-directional hillshade (exact trig-free identity for GDAL 225°/270°/315°/360°)
        // w0 + w1 + w2 + w3 === 2 * (dzdx^2 + dzdy^2) identically, zero atan2/sin per pixel
        let hsMul = flatHsMul;
        if (gradSq > 1e-12) {
          const s0 = dzdx + dzdy;
          const s2 = dzdx - dzdy;
          const w0 = 0.5 * s0 * s0;
          const w1 = dzdy * dzdy;
          const w2 = 0.5 * s2 * s2;
          const w3 = dzdx * dzdx;
          const uzMul = uz * sinAltMul;
          let d0 = ux * lx0 + uy * ly0 + uzMul; if (d0 < 0) d0 = 0;
          let d1 = ux * lx1 + uzMul;            if (d1 < 0) d1 = 0;
          let d2 = ux * lx2 + uy * ly2 + uzMul; if (d2 < 0) d2 = 0;
          let d3 = uy * ly3 + uzMul;            if (d3 < 0) d3 = 0;
          hsMul = ((w0 * d0 + w1 * d1 + w2 * d2 + w3 * d3) * 255) / (2 * gradSq);
        }

        let hs = 0.72 * hsDir + 0.28 * hsMul;
        if (hs < 0) hs = 0; else if (hs > 255) hs = 255;

        // Inlined zero-allocation DEM hypsometric RGB ramp (#dfe8d0 -> #f7f4e6)
        let te = ((z11 === z11 ? z11 : 0) - minM) * invElevSpan;
        if (te < 0) te = 0; else if (te > 1) te = 1;
        let r, g, b;
        if (te <= 0.16) {
          const f = te * (1 / 0.16);
          r = 223 + 10 * f; g = 232 + 6 * f; b = 208 + 8 * f;
        } else if (te <= 0.32) {
          const f = (te - 0.16) * (1 / 0.16);
          r = 233 + 10 * f; g = 238 + 1 * f; b = 216 + 4 * f;
        } else if (te <= 0.52) {
          const f = (te - 0.32) * (1 / 0.20);
          r = 243 - 3 * f; g = 239 - 9 * f; b = 220 - 20 * f;
        } else if (te <= 0.75) {
          const f = (te - 0.52) * (1 / 0.23);
          r = 240 - 3 * f; g = 230 - 6 * f; b = 200 - 10 * f;
        } else {
          const f = (te - 0.75) * 4;
          r = 237 + 10 * f; g = 224 + 20 * f; b = 190 + 40 * f;
        }
        r = Math.round(r); g = Math.round(g); b = Math.round(b);

        // Composite warm sepia hillshade via Multiply (QGIS style_hillshade stops)
        let tHs = (hs - hsLo) * invHsSpan;
        if (tHs < 0) tHs = 0; else if (tHs > 1) tHs = 1;
        if (tHs < 0.80) {
          let sr, sg, sb, sa;
          if (tHs <= 0.25) {
            const f = tHs * 4;
            sr = shR1; sg = shG1; sb = shB1;
            sa = (250 - 55 * f) * inv255;
          } else if (tHs <= 0.48) {
            const f = (tHs - 0.25) * (1 / 0.23);
            sr = shR1 + (shR2 - shR1) * f;
            sg = shG1 + (shG2 - shG1) * f;
            sb = shB1 + (shB2 - shB1) * f;
            sa = (195 - 55 * f) * inv255;
          } else if (tHs <= 0.68) {
            const f = (tHs - 0.48) * 5;
            sr = shR2; sg = shG2; sb = shB2;
            sa = (140 - 98 * f) * inv255;
          } else {
            const f = (tHs - 0.68) * (1 / 0.12);
            sr = shR2 + (255 - shR2) * f;
            sg = shG2 + (255 - shG2) * f;
            sb = shB2 + (255 - shB2) * f;
            sa = (42 * (1 - f)) * inv255;
          }
          const aEff = sa * hsOpacity;
          const invA = 1 - aEff;
          r = r * (invA + aEff * (sr * inv255));
          g = g * (invA + aEff * (sg * inv255));
          b = b * (invA + aEff * (sb * inv255));
        }

        // Composite steep slope shading via Multiply (skip atan when gradTrue <= tan(8°) = 0.14054)
        if (gradTrue > 0.14054083) {
          const slopeDeg = Math.atan(gradTrue) * RAD2DEG;
          let slAlpha = 0;
          if (slopeDeg <= 16) slAlpha = 35 * (slopeDeg - 8) * 0.125;
          else if (slopeDeg <= 28) slAlpha = 35 + 60 * (slopeDeg - 16) * (1 / 12);
          else if (slopeDeg <= 40) slAlpha = 95 + 55 * (slopeDeg - 28) * (1 / 12);
          else if (slopeDeg <= 55) slAlpha = 150 + 55 * (slopeDeg - 40) * (1 / 15);
          else slAlpha = 205;
          const aEff = (slAlpha * inv255) * slopeOpacity;
          const invA = 1 - aEff;
          r = r * (invA + aEff * (slR * inv255));
          g = g * (invA + aEff * (slG * inv255));
          b = b * (invA + aEff * (slB * inv255));
        }

        const idx = (y * w + x) * 4;
        out[idx] = r < 0 ? 0 : (r > 255 ? 255 : Math.round(r));
        out[idx + 1] = g < 0 ? 0 : (g > 255 ? 255 : Math.round(g));
        out[idx + 2] = b < 0 ? 0 : (b > 255 ? 255 : Math.round(b));
        out[idx + 3] = 255;
      }
    }
    return out;
  }

  /**
   * C1-continuous Catmull-Rom bicubic elevation sampler on a 256x256 DEM tile.
   * Eliminates blocky checkerboard hillshade pixels and kinked contours at 100m/50m zoom (z >= 15)
   * where bilinear interpolation produces discontinuous slope jumps across DEM texel boundaries.
   */
  function sampleDemBicubic(elev256, fx, fy) {
    if (!elev256 || elev256.length < 65536) return 0;
    // Linear extrapolation outside [0..255] for tile border padding
    if (fx < 0 || fx > 255 || fy < 0 || fy > 255) {
      const cx = fx < 0 ? 0 : (fx > 255 ? 255 : fx);
      const cy = fy < 0 ? 0 : (fy > 255 ? 255 : fy);
      const x0 = cx | 0, y0 = cy | 0;
      const x1 = x0 < 255 ? x0 + 1 : 255;
      const y1 = y0 < 255 ? y0 + 1 : 255;
      const tx = cx - x0, ty = cy - y0;
      const r0 = y0 * 256, r1 = y1 * 256;
      const e0 = (elev256[r0 + x0] + (elev256[r0 + x1] - elev256[r0 + x0]) * tx) * (1 - ty) +
                 (elev256[r1 + x0] + (elev256[r1 + x1] - elev256[r1 + x0]) * tx) * ty;
      let dx = 0, dy = 0;
      if (fx < 0) dx = (elev256[r0] - elev256[r0 + 1]) * (-fx);
      else if (fx > 255) dx = (elev256[r0 + 255] - elev256[r0 + 254]) * (fx - 255);
      if (fy < 0) dy = (elev256[x0] - elev256[256 + x0]) * (-fy);
      else if (fy > 255) dy = (elev256[255 * 256 + x0] - elev256[254 * 256 + x0]) * (fy - 255);
      return e0 + dx + dy;
    }

    const ix = fx >= 255 ? 254 : (fx | 0);
    const iy = fy >= 255 ? 254 : (fy | 0);
    const tx = fx - ix;
    const ty = fy - iy;

    const xm1 = ix > 0 ? ix - 1 : 0;
    const x0 = ix;
    const x1 = ix + 1;
    const x2 = ix + 2 <= 255 ? ix + 2 : 255;

    const ym1 = (iy > 0 ? iy - 1 : 0) * 256;
    const y0 = iy * 256;
    const y1 = (iy + 1) * 256;
    const y2 = (iy + 2 <= 255 ? iy + 2 : 255) * 256;

    const tx2 = tx * tx, tx3 = tx2 * tx;
    const w0x = -0.5 * tx + tx2 - 0.5 * tx3;
    const w1x = 1.0 - 2.5 * tx2 + 1.5 * tx3;
    const w2x = 0.5 * tx + 2.0 * tx2 - 1.5 * tx3;
    const w3x = -0.5 * tx2 + 0.5 * tx3;

    const c0 = w0x * elev256[ym1 + xm1] + w1x * elev256[ym1 + x0] + w2x * elev256[ym1 + x1] + w3x * elev256[ym1 + x2];
    const c1 = w0x * elev256[y0  + xm1] + w1x * elev256[y0  + x0] + w2x * elev256[y0  + x1] + w3x * elev256[y0  + x2];
    const c2 = w0x * elev256[y1  + xm1] + w1x * elev256[y1  + x0] + w2x * elev256[y1  + x1] + w3x * elev256[y1  + x2];
    const c3 = w0x * elev256[y2  + xm1] + w1x * elev256[y2  + x0] + w2x * elev256[y2  + x1] + w3x * elev256[y2  + x2];

    const ty2 = ty * ty, ty3 = ty2 * ty;
    return (-0.5 * ty + ty2 - 0.5 * ty3) * c0 +
           (1.0 - 2.5 * ty2 + 1.5 * ty3) * c1 +
           (0.5 * ty + 2.0 * ty2 - 1.5 * ty3) * c2 +
           (-0.5 * ty2 + 0.5 * ty3) * c3;
  }

  /**
   * C2-continuous Uniform Cubic B-Spline elevation sampler on an arbitrary w x h elevation patch.
   * Unlike Catmull-Rom (C1 with overshoot), all 4 basis weights are strictly non-negative and
   * smooth through the second derivative, eliminating pillow/square DEM texel blocks and
   * ringing artifacts completely at 100m/50m/20m zooms when paired with neighbor-stitched borders.
   */
  function sampleDemBSpline(grid, w, h, fx, fy) {
    if (!grid || w < 2 || h < 2) return 0;
    const maxX = w - 1, maxY = h - 1;
    const cx = fx < 0 ? 0 : (fx > maxX ? maxX : fx);
    const cy = fy < 0 ? 0 : (fy > maxY ? maxY : fy);
    const ix = cx >= maxX ? Math.max(0, maxX - 1) : (cx | 0);
    const iy = cy >= maxY ? Math.max(0, maxY - 1) : (cy | 0);
    const tx = cx - ix;
    const ty = cy - iy;

    const xm1 = ix > 0 ? ix - 1 : 0;
    const x0 = ix;
    const x1 = ix + 1 <= maxX ? ix + 1 : maxX;
    const x2 = ix + 2 <= maxX ? ix + 2 : maxX;

    const ym1 = (iy > 0 ? iy - 1 : 0) * w;
    const y0 = iy * w;
    const y1 = (iy + 1 <= maxY ? iy + 1 : maxY) * w;
    const y2 = (iy + 2 <= maxY ? iy + 2 : maxY) * w;

    const inv6 = 1 / 6;
    const omx = 1 - tx;
    const tx2 = tx * tx, tx3 = tx2 * tx;
    const w0x = (omx * omx * omx) * inv6;
    const w1x = (3 * tx3 - 6 * tx2 + 4) * inv6;
    const w2x = (-3 * tx3 + 3 * tx2 + 3 * tx + 1) * inv6;
    const w3x = tx3 * inv6;

    const c0 = w0x * grid[ym1 + xm1] + w1x * grid[ym1 + x0] + w2x * grid[ym1 + x1] + w3x * grid[ym1 + x2];
    const c1 = w0x * grid[y0  + xm1] + w1x * grid[y0  + x0] + w2x * grid[y0  + x1] + w3x * grid[y0  + x2];
    const c2 = w0x * grid[y1  + xm1] + w1x * grid[y1  + x0] + w2x * grid[y1  + x1] + w3x * grid[y1  + x2];
    const c3 = w0x * grid[y2  + xm1] + w1x * grid[y2  + x0] + w2x * grid[y2  + x1] + w3x * grid[y2  + x2];

    const omy = 1 - ty;
    const ty2 = ty * ty, ty3 = ty2 * ty;
    return ((omy * omy * omy) * c0 +
            (3 * ty3 - 6 * ty2 + 4) * c1 +
            (-3 * ty3 + 3 * ty2 + 3 * ty + 1) * c2 +
            ty3 * c3) * inv6;
  }

  /**
   * Fast Marching Squares contour extractor at global elevation multiples.
   * elevGrid has dimensions cols x rows covering [0..cols-1] x [0..rows-1].
   * Returns { minor: number[], major: number[], labels: Array<{x,y,angleRad,elev}> }
   * where minor/major are flat [x1, y1, x2, y2, ...] segment arrays in grid coords.
   */
  function extractDemContours(elevGrid, cols, rows, intervalM = 20, indexEveryM = 100) {
    const minor = [];
    const major = [];
    const labels = [];
    if (!elevGrid || cols < 2 || rows < 2 || intervalM <= 0) return { minor, major, labels };

    let minE = Infinity, maxE = -Infinity;
    const total = cols * rows;
    for (let i = 0; i < total; i++) {
      const v = elevGrid[i];
      if (v < minE) minE = v;
      if (v > maxE) maxE = v;
    }
    if (!Number.isFinite(minE) || !Number.isFinite(maxE) || maxE - minE < 0.5) {
      return { minor, major, labels };
    }

    const firstLvl = Math.ceil(minE / intervalM) * intervalM;
    const lastLvl = Math.floor(maxE / intervalM) * intervalM;
    if (firstLvl > lastLvl) return { minor, major, labels };

    // Edge lookup per 4-bit case (TL=8, TR=4, BR=2, BL=1), edges: 0=top, 1=right, 2=bottom, 3=left
    const CASES = [
      null,
      [3, 2], [2, 1], [3, 1],
      [0, 1], [0, 3, 2, 1], [0, 2], [0, 3],
      [0, 3], [0, 2], [0, 1, 3, 2], [0, 1],
      [3, 1], [2, 1], [3, 2], null
    ];

    const interp = (a, b, lvl) => {
      const d = b - a;
      if (Math.abs(d) < 1e-6) return 0.5;
      const t = (lvl - a) / d;
      return t < 0 ? 0 : (t > 1 ? 1 : t);
    };

    const marginX = Math.max(2, Math.floor(cols * 0.14));
    const marginY = Math.max(2, Math.floor(rows * 0.14));

    for (let lvl = firstLvl; lvl <= lastLvl; lvl += intervalM) {
      if (lvl <= 0) continue; // skip sea-level shoreline noise
      const isMajor = indexEveryM > 0 && Math.abs(lvl % indexEveryM) < 1e-6;
      const target = isMajor ? major : minor;
      let bestLbl = null;
      let bestLblDist2 = Infinity;
      const cxMid = (cols - 1) * 0.5;
      const cyMid = (rows - 1) * 0.5;

      for (let y = 0; y < rows - 1; y++) {
        const r0 = y * cols;
        const r1 = (y + 1) * cols;
        for (let x = 0; x < cols - 1; x++) {
          const tl = elevGrid[r0 + x];
          const tr = elevGrid[r0 + x + 1];
          const bl = elevGrid[r1 + x];
          const br = elevGrid[r1 + x + 1];
          const cMin = Math.min(tl, tr, bl, br);
          const cMax = Math.max(tl, tr, bl, br);
          if (lvl < cMin || lvl > cMax) continue;

          const code = (tl >= lvl ? 8 : 0) | (tr >= lvl ? 4 : 0) | (br >= lvl ? 2 : 0) | (bl >= lvl ? 1 : 0);
          const edges = CASES[code];
          if (!edges) continue;

          for (let ei = 0; ei < edges.length; ei += 2) {
            const e1 = edges[ei], e2 = edges[ei + 1];
            let x1, y1, x2, y2;
            if (e1 === 0) { x1 = x + interp(tl, tr, lvl); y1 = y; }
            else if (e1 === 1) { x1 = x + 1; y1 = y + interp(tr, br, lvl); }
            else if (e1 === 2) { x1 = x + interp(bl, br, lvl); y1 = y + 1; }
            else { x1 = x; y1 = y + interp(tl, bl, lvl); }

            if (e2 === 0) { x2 = x + interp(tl, tr, lvl); y2 = y; }
            else if (e2 === 1) { x2 = x + 1; y2 = y + interp(tr, br, lvl); }
            else if (e2 === 2) { x2 = x + interp(bl, br, lvl); y2 = y + 1; }
            else { x2 = x; y2 = y + interp(tl, bl, lvl); }

            target.push(x1, y1, x2, y2);

            if (isMajor && x >= marginX && x <= cols - 1 - marginX && y >= marginY && y <= rows - 1 - marginY) {
              const mx = 0.5 * (x1 + x2);
              const my = 0.5 * (y1 + y2);
              const dx = x2 - x1, dy = y2 - y1;
              if (dx * dx + dy * dy > 0.08) {
                const d2 = (mx - cxMid) * (mx - cxMid) + (my - cyMid) * (my - cyMid);
                if (d2 < bestLblDist2) {
                  let ang = Math.atan2(dy, dx);
                  if (ang > Math.PI / 2) ang -= Math.PI;
                  else if (ang < -Math.PI / 2) ang += Math.PI;
                  bestLblDist2 = d2;
                  bestLbl = { x: mx, y: my, angleRad: ang, elev: Math.round(lvl) };
                }
              }
            }
          }
        }
      }
      if (bestLbl) labels.push(bestLbl);
    }

    return { minor, major, labels };
  }

  /**
   * Classifies OpenMapTiles POI properties into Alpska Topo hiking categories.
   */
  function classifyAlpTopoPoi(props) {
    if (!props) return null;
    const sub = String(props.subclass || '').toLowerCase();
    const cls = String(props.class || '').toLowerCase();
    if (sub === 'alpine_hut') return { key: 'planinarski_dom', rank: 6, minZ: 11, showWhenUnnamed: true };
    if (sub === 'wilderness_hut' || sub === 'shelter' || sub === 'lean_to' || sub === 'basic_hut') {
      return { key: 'planinarska_koliba', rank: 5, minZ: 12, showWhenUnnamed: true };
    }
    if (sub === 'spring' || sub === 'drinking_water' || sub === 'water_well' || sub === 'fountain' || sub === 'water_tap' || cls === 'drinking_water') {
      return { key: 'izvor', rank: 5, minZ: 12, showWhenUnnamed: true };
    }
    if (sub === 'guidepost' || sub === 'route_marker' || (sub === 'information' && cls === 'information')) {
      return { key: 'putokaz', rank: 4, minZ: 13, showWhenUnnamed: true };
    }
    if (sub === 'camp_site' || sub === 'caravan_site' || cls === 'campsite') {
      return { key: 'kamp', rank: 4, minZ: 12, showWhenUnnamed: true };
    }
    if (sub === 'waterfall') return { key: 'vodopad', rank: 4, minZ: 12, showWhenUnnamed: true };
    if (sub === 'viewpoint') return { key: 'vidikovac', rank: 4, minZ: 12, showWhenUnnamed: true };
    if (sub === 'cave_entrance' || cls === 'cave') return { key: 'znamenitost', rank: 4, minZ: 12, showWhenUnnamed: true };
    if (cls === 'aerialway' && (sub === 'station' || sub === 'gondola' || sub === 'cable_car' || sub === 'chair_lift' || sub === '')) {
      return { key: 'zicara', rank: 3, minZ: 13, showWhenUnnamed: true };
    }
    if (sub === 'hospital' || sub === 'clinic' || sub === 'pharmacy' || cls === 'hospital' || cls === 'pharmacy') {
      return { key: 'bolnica', rank: 2, minZ: 13, showWhenUnnamed: true };
    }
    if (sub === 'place_of_worship' || cls === 'place_of_worship' || sub === 'castle' || cls === 'castle' ||
        sub === 'monument' || sub === 'memorial' || sub === 'ruins' || sub === 'museum' || cls === 'museum' ||
        sub === 'attraction' || cls === 'attraction' || sub === 'archaeological_site' || sub === 'fort' || sub === 'tower') {
      return { key: 'znamenitost', rank: 2, minZ: 13, showWhenUnnamed: false };
    }
    if (sub === 'hotel' || sub === 'guest_house' || sub === 'chalet' || sub === 'hostel' || sub === 'motel' || sub === 'apartment' || cls === 'lodging') {
      return { key: 'smjestaj', rank: 2, minZ: 13, showWhenUnnamed: false };
    }
    if (sub === 'restaurant' || sub === 'cafe' || sub === 'fast_food' || sub === 'pub' || sub === 'bar' || sub === 'biergarten' || cls === 'restaurant' || cls === 'cafe') {
      return { key: 'restoran', rank: 1, minZ: 13.5, showWhenUnnamed: false };
    }
    if (sub === 'fuel' || cls === 'fuel') return { key: 'gorivo', rank: 1, minZ: 13.5, showWhenUnnamed: true };
    if (sub === 'parking' || cls === 'parking') return { key: 'parking', rank: 1, minZ: 13.5, showWhenUnnamed: true };
    if (sub === 'supermarket' || sub === 'convenience' || sub === 'bakery' || cls === 'grocery') {
      return { key: 'market', rank: 0, minZ: 13.5, showWhenUnnamed: false };
    }
    return null;
  }

  /**
   * Classifies OpenMapTiles transportation features accurately into alpine road/track/trail categories.
   * Respects both `class`, `subclass`, and `surface` so unpaved gravel roads render as makadam
   * and urban paved sidewalks/platforms don't render as yellow mountain hiking trails.
   */
  function classifyAlpTopoRoad(props) {
    if (!props) return null;
    const cls = String(props.class || '').toLowerCase();
    const sub = String(props.subclass || '').toLowerCase();
    const surf = String(props.surface || '').toLowerCase();
    const isUnpaved = surf === 'unpaved' || surf === 'gravel' || surf === 'dirt' || surf === 'ground' || surf === 'compacted' || surf === 'grass';

    if (cls === 'path') {
      if (sub === 'platform') return null;
      if (sub === 'path' || sub === 'bridleway' || sub === 'via_ferrata' || sub === '') return 'trail';
      if ((sub === 'footway' || sub === 'steps') && isUnpaved) return 'trail';
      if (sub === 'footway' || sub === 'pedestrian' || sub === 'steps' || sub === 'cycleway') return 'footway';
      return 'trail';
    }
    if (cls === 'bridleway') return 'trail';
    if (cls === 'footway' || cls === 'steps' || cls === 'cycleway' || cls === 'pedestrian') {
      return isUnpaved ? 'trail' : 'footway';
    }
    if (cls === 'track') return 'track';
    if (cls === 'rail' || cls === 'transit') return 'rail';
    if (cls === 'aerialway') return 'aerialway';
    if (cls === 'motorway' || cls === 'trunk') return 'motorway';
    if (cls === 'primary') return 'primary';
    if (cls === 'secondary' || cls === 'tertiary') return isUnpaved ? 'track' : 'secondary';
    if (cls === 'minor' || cls === 'service' || cls === 'unclassified' || cls === 'residential' || cls === 'living_street') {
      return isUnpaved ? 'track' : 'local';
    }
    return null;
  }

  /**
   * Finds a visible interior midpoint and readable angle along an MVT LineString
   * (used for elongated lake `water_name` centerlines and river/stream labels).
   */
  function pickVisibleLineLabelAnchor(rings, extent, scale, offX, offY, tileSize = 256, pad = 16) {
    if (!rings || !rings.length || !extent) return null;
    const toPx = (v, off) => (v / extent) * tileSize * scale - off;
    const midTile = tileSize * 0.5;
    let best = null;
    let bestScore = -Infinity;

    for (let r = 0; r < rings.length; r++) {
      const pts = rings[r];
      if (!pts || pts.length < 4) continue;
      for (let i = 0; i + 2 < pts.length; i += 2) {
        const x1 = toPx(pts[i], offX), y1 = toPx(pts[i + 1], offY);
        const x2 = toPx(pts[i + 2], offX), y2 = toPx(pts[i + 3], offY);
        const mx = 0.5 * (x1 + x2), my = 0.5 * (y1 + y2);
        if (mx < pad || mx > tileSize - pad || my < pad || my > tileSize - pad) continue;
        const dx = x2 - x1, dy = y2 - y1;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 1.5) continue;
        // Prefer segments closer to tile center with meaningful length
        const distCenter = Math.hypot(mx - midTile, my - midTile);
        const score = Math.min(segLen, 45) - distCenter * 0.35;
        if (score > bestScore) {
          let ang = Math.atan2(dy, dx);
          if (ang > Math.PI / 2) ang -= Math.PI;
          else if (ang < -Math.PI / 2) ang += Math.PI;
          bestScore = score;
          best = { x: mx, y: my, angleRad: ang };
        }
      }
    }
    return best;
  }

  /**
   * Smoothly interpolates piecewise-linear stops [[z0, v0], [z1, v1], ...] for continuous zoom scaling.
   */
  function _lerpStops(z, stops) {
    if (z <= stops[0][0]) return stops[0][1];
    const last = stops[stops.length - 1];
    if (z >= last[0]) return last[1];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1];
      if (z <= b[0]) {
        const f = b[0] > a[0] ? (z - a[0]) / (b[0] - a[0]) : 0;
        return a[1] + (b[1] - a[1]) * f;
      }
    }
    return last[1];
  }

  /**
   * Computes strictly monotonic, refined light screen-pixel typography, symbol sizes,
   * and strict scale-tiered visibility rules for any continuous fractional zoom (zoomSnap: 0).
   * Guarantees:
   * - Fonts NEVER shrink when zooming in (monotonic in zoom)
   * - Cities > Towns > Villages > Hamlets > Peaks > POIs at every zoom level
   * - > 5 km scale (10 km+): ONLY Cities (and major Towns at 10 km); NO villages, hamlets, peaks, or POIs
   * - <= 5 km scale: Villages appear; NO peaks, hamlets, or POIs yet
   * - <= 2 km scale: Prominent Mountain Peaks appear; NO hamlets/suburbs or POIs yet
   * - <= 1 km scale: Hamlets/suburbs + Major Hiking POIs appear
   * - <= 500 m scale: Full hiking detail + larger POI symbols + contour numbers
   */
  function getAlpTopoZoomStyle(zoom, scaleMeters) {
    const z = Number.isFinite(zoom) ? Math.max(0, Math.min(20, zoom)) : 12;
    const scM = Number.isFinite(scaleMeters) && scaleMeters > 0
      ? scaleMeters
      : (156543.03392 * 0.72 / Math.pow(2, z)) * 70;

    const r1 = v => Math.round(v * 10) / 10;

    // Monotonic, crisp Swiss/Alpine cartographic font scale (Noto Sans / Noto Serif, no stroke):
    // Strictly preserves City > Town > Village > Hamlet > Peak1 > Peak2 at every zoom.
    const countryPx = r1(_lerpStops(z, [[5, 13.5], [7, 14.8], [9, 16.0]]));
    const cityPx = r1(_lerpStops(z, [[6, 14.8], [8, 16.2], [10, 17.4], [12, 18.6], [14, 19.8], [16, 20.8], [18, 21.8]]));
    const townPx = r1(_lerpStops(z, [[6, 13.0], [8, 14.2], [10, 15.2], [12, 16.2], [14, 17.2], [16, 18.2], [18, 19.0]]));
    const villagePx = r1(_lerpStops(z, [[9, 11.8], [11, 12.6], [13, 13.6], [14, 14.4], [16, 15.2], [18, 16.0]]));
    const hamletPx = r1(_lerpStops(z, [[10, 11.0], [12, 11.6], [13, 12.2], [14, 12.8], [16, 13.4], [18, 14.0]]));
    const lakePx = r1(_lerpStops(z, [[8, 11.2], [10, 12.0], [12, 12.8], [14, 13.6], [16, 14.4], [18, 15.2]]));
    const peakTier1Px = r1(_lerpStops(z, [[10, 10.8], [12, 11.4], [14, 12.2], [16, 12.8], [18, 13.4]]));
    const peakTier2Px = r1(_lerpStops(z, [[11, 10.0], [13, 10.6], [14, 11.2], [16, 11.8], [18, 12.4]]));
    const poiMajorPx = r1(_lerpStops(z, [[11, 10.0], [13, 10.6], [14, 11.2], [16, 11.8], [18, 12.2]]));
    const poiMinorPx = r1(_lerpStops(z, [[13, 9.4], [14, 10.0], [16, 10.6], [18, 11.0]]));
    const localityPx = r1(_lerpStops(z, [[12, 9.8], [14, 10.4], [16, 11.0], [18, 11.6]]));
    const riverPx = r1(_lerpStops(z, [[11, 10.2], [13, 10.8], [14, 11.4], [16, 12.2], [18, 12.8]]));
    const streamPx = r1(_lerpStops(z, [[13, 9.4], [14, 10.0], [16, 10.6], [18, 11.2]]));
    const contourPx = r1(_lerpStops(z, [[13, 8.8], [15, 9.4], [17, 10.0]]));

    // Refined proportional dots & peak marks; hiking POI icons remain large at <= 500 m
    const cityDotR = r1(_lerpStops(z, [[6, 3.4], [9, 4.0], [12, 4.6], [15, 5.2], [18, 5.6]]));
    const townDotR = r1(_lerpStops(z, [[7, 2.8], [10, 3.4], [13, 4.0], [16, 4.5], [18, 4.8]]));
    const villageDotR = r1(_lerpStops(z, [[9, 2.2], [12, 2.8], [14, 3.2], [16, 3.6], [18, 4.0]]));
    const hamletDotR = r1(_lerpStops(z, [[11, 1.8], [13, 2.2], [15, 2.6], [18, 3.0]]));
    const peakArm1 = r1(_lerpStops(z, [[10, 3.2], [13, 3.8], [15, 4.4], [18, 4.8]]));
    const peakArm2 = r1(_lerpStops(z, [[11, 2.6], [13, 3.2], [15, 3.6], [18, 4.0]]));
    const poiMajorIcon = r1(_lerpStops(z, [[11, 15.0], [12.5, 18.5], [13.5, 24.5], [14.5, 27.0], [16, 29.5], [18, 32.0]]));
    const poiMedIcon = r1(_lerpStops(z, [[12, 13.5], [13.0, 16.5], [13.5, 20.5], [14.5, 22.5], [16, 24.5], [18, 26.5]]));
    const poiMinorIcon = r1(_lerpStops(z, [[13, 12.5], [13.5, 16.8], [14.5, 18.5], [16, 20.5], [18, 22.5]]));

    // Strict scale-based peak tiers: visible ONLY up to 2 km scale (scM <= 2000)!
    let peakTier = 0;
    if (scM <= 2000) {
      if (scM > 1000) peakTier = 1;       // 2 km scale: dominant named summits only
      else if (scM > 500) peakTier = 2;   // 1 km scale: prominent named peaks
      else peakTier = 3;                  // <= 500 m scale: all named peaks + spot elevations
    }

    // Airy collision padding & POI rank threshold by scale for clean topo legibility
    const labelPad = scM > 5000 ? 18 : (scM > 2000 ? 14 : (scM > 1000 ? 12 : (scM > 500 ? 9 : 6)));
    const poiMinRank = scM > 500 ? 4 : (scM > 200 ? 2 : 0);

    return {
      countryPx, cityPx, townPx, villagePx, hamletPx, lakePx,
      peakTier1Px, peakTier2Px, poiMajorPx, poiMinorPx, localityPx,
      riverPx, streamPx, contourPx,
      cityDotR, townDotR, villageDotR, hamletDotR, peakArm1, peakArm2,
      poiMajorIcon, poiMedIcon, poiMinorIcon,
      labelPad,
      poiMinRank,
      showCountries: scM >= 20000,
      showTowns: scM <= 10000,
      showVillages: scM <= 5000,
      showHamlets: scM <= 1000,
      showLocalities: scM <= 200,
      showLakes: scM <= 5000,
      showPeaks: peakTier > 0,
      peakTier,
      showPois: scM <= 1000,
      showRivers: scM <= 2000,
      showStreams: scM <= 500,
      showContourLabels: scM <= 500 && z >= 13.5
    };
  }

  /**
   * Computes scale-aware contour extraction & stroke styling for Alpska Topo tiles.
   * - >= 2 km scale (tileZ <= 12): barely noticeable ("jedva primjetne") 100m whisper lines.
   * - 1 km scale (tileZ === 13): gently visible softer 20m minor & 100m index contours.
   * - <= 500 m scale (tileZ >= 14): full crisp 20m minor & 100m index hiking contours.
   */
  function getAlpTopoContourStyle(tileZ, scaleMeters) {
    const z = Number.isFinite(tileZ) ? tileZ : 12;
    const scM = Number.isFinite(scaleMeters) && scaleMeters > 0
      ? scaleMeters
      : calcScaleBar(44, z, 90).meters;

    if (z < 11 || scM >= 5000) {
      return {
        enabled: false, intervalM: 100, majorIntervalM: 100,
        minorAlpha: 0, minorWidth: 0, majorAlpha: 0, majorWidth: 0
      };
    }
    if (scM >= 2000 || z <= 12) {
      // Barely noticeable ("od 2km jedva primjetne") 100m-only contours
      if (z <= 11) {
        return {
          enabled: true, intervalM: 100, majorIntervalM: 100,
          minorAlpha: 0, minorWidth: 0, majorAlpha: 0.10, majorWidth: 0.42
        };
      }
      return {
        enabled: true, intervalM: 100, majorIntervalM: 100,
        minorAlpha: 0, minorWidth: 0, majorAlpha: 0.14, majorWidth: 0.48
      };
    }
    if (scM >= 1000 || z <= 13) {
      // Gently visible 20m + 100m contours at 1 km scale
      return {
        enabled: true, intervalM: 20, majorIntervalM: 100,
        minorAlpha: 0.34, minorWidth: 0.44, majorAlpha: 0.56, majorWidth: 0.92
      };
    }
    if (z <= 14) {
      return {
        enabled: true, intervalM: 20, majorIntervalM: 100,
        minorAlpha: 0.72, minorWidth: 0.65, majorAlpha: 0.86, majorWidth: 1.28
      };
    }
    return {
      enabled: true, intervalM: 20, majorIntervalM: 100,
      minorAlpha: 0.78, minorWidth: 0.72, majorAlpha: 0.90, majorWidth: 1.35
    };
  }

  /**
   * Computes a single centered label position for a lake from all visible sample points
   * collected across multiple tiles. Deduplicates tile-buffer overlap and snaps to the
   * sample closest to the centroid (medoid) so curved/elongated lakes always keep their
   * single label directly on the water.
   */
  function computeLakeCenterLabel(samples) {
    if (!samples || !samples.length) return null;
    // Spatial de-biasing (2px grid) so overlapping tile buffers don't pull the centroid
    const uniq = [];
    const seen = new Set();
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      const gx = Math.round(p.x * 0.25), gy = Math.round(p.y * 0.25);
      const k = gx + ',' + gy;
      if (seen.has(k)) continue;
      seen.add(k);
      uniq.push(p);
    }
    if (!uniq.length) return null;
    if (uniq.length === 1) return { x: uniq[0].x, y: uniq[0].y };

    let sx = 0, sy = 0;
    for (let i = 0; i < uniq.length; i++) { sx += uniq[i].x; sy += uniq[i].y; }
    const cx = sx / uniq.length;
    const cy = sy / uniq.length;

    // Snap to closest actual lake sample (medoid) so curved reservoirs keep label on water
    let best = uniq[0];
    let bestD2 = Infinity;
    for (let i = 0; i < uniq.length; i++) {
      const dx = uniq[i].x - cx, dy = uniq[i].y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = uniq[i]; }
    }
    return { x: best.x, y: best.y };
  }

  /**
   * Deduplicates viewport-collected point features (peaks, places, POIs) across overlapping MVT tile buffers.
   * Assumes items are pre-sorted by descending priority; drops later duplicates with matching key within minDistPx.
   */
  function dedupeViewportFeatures(items, minDistPx = 18) {
    if (!items || !items.length) return [];
    const r2 = minDistPx * minDistPx;
    const out = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || !Number.isFinite(it.x) || !Number.isFinite(it.y)) continue;
      const k = it.dedupeKey || '';
      let dup = false;
      for (let j = 0; j < out.length; j++) {
        const o = out[j];
        if (k && o.dedupeKey !== k) continue;
        const dx = it.x - o.x, dy = it.y - o.y;
        if (dx * dx + dy * dy <= r2) { dup = true; break; }
      }
      if (!dup) out.push(it);
    }
    return out;
  }

  /**
   * Filters & ranks mountain peaks strictly by scale:
   * - > 2 km scale (5 km, 10 km, 20 km+): ZERO peaks!
   * - 2 km scale: ONLY dominant high named summits (>= 1200m, spacious 100px separation).
   * - 1 km scale: prominent named peaks (>= 850m, 70px separation).
   * - <= 500 m scale: progressively reveals all named peaks and spot elevations.
   */
  function filterAlpTopoPeaksByScale(peaks, scaleMeters) {
    if (!peaks || !peaks.length) return [];
    const scM = Number.isFinite(scaleMeters) && scaleMeters > 0 ? scaleMeters : 1000;
    if (scM > 2000) return [];

    let minEle = 0;
    let requireNamed = true;
    let minSpacingPx = 30;
    if (scM > 1000) {
      // 2 km scale: iconic high summits only
      minEle = 1200;
      requireNamed = true;
      minSpacingPx = 100;
    } else if (scM > 500) {
      // 1 km scale: prominent named peaks
      minEle = 850;
      requireNamed = true;
      minSpacingPx = 70;
    } else if (scM > 200) {
      // 500 m scale
      minEle = 0;
      requireNamed = false;
      minSpacingPx = 44;
    } else {
      // <= 200 m scale
      minEle = 0;
      requireNamed = false;
      minSpacingPx = 30;
    }

    const eligible = [];
    for (let i = 0; i < peaks.length; i++) {
      const pk = peaks[i];
      if (!pk || !Number.isFinite(pk.x) || !Number.isFinite(pk.y)) continue;
      const hasNm = !!(pk.nm && String(pk.nm).trim());
      const ele = Number.isFinite(pk.eleNum) ? pk.eleNum : null;
      if (requireNamed && !hasNm) continue;
      if (minEle > 0 && (ele == null || ele < minEle)) continue;
      if (!hasNm && scM >= 500 && (ele == null || ele < 1400)) continue;
      eligible.push(pk);
    }

    // Highest elevation ALWAYS wins first, then named before unnamed, then lower MVT rank
    eligible.sort((a, b) => {
      const ea = Number.isFinite(a.eleNum) ? a.eleNum : -1;
      const eb = Number.isFinite(b.eleNum) ? b.eleNum : -1;
      if (eb !== ea) return eb - ea;
      const na = a.nm ? 1 : 0, nb = b.nm ? 1 : 0;
      if (nb !== na) return nb - na;
      return (a.rank || 99) - (b.rank || 99) || String(a.nm || '').localeCompare(String(b.nm || ''));
    });

    // Spatial dominance suppression: keep ONLY the highest peak within minSpacingPx radius
    const r2 = minSpacingPx * minSpacingPx;
    const out = [];
    for (let i = 0; i < eligible.length; i++) {
      const pk = eligible[i];
      let suppressed = false;
      for (let j = 0; j < out.length; j++) {
        const o = out[j];
        const dx = pk.x - o.x, dy = pk.y - o.y;
        if (dx * dx + dy * dy < r2) { suppressed = true; break; }
      }
      if (!suppressed) out.push(pk);
    }
    return out;
  }

  /**
   * Filters & spatially thins settlement labels strictly by map scale so the map stays
   * calm and uncluttered like leading outdoor topo apps:
   * - > 5 km (10 km+): Cities only (+ major Towns at 10 km), generous breathing room.
   * - 5 km (2 km < scM <= 5 km): Cities, Towns & well-spaced Villages (no hamlets/suburbs).
   * - 2 km (1 km < scM <= 2 km): Cities, Towns & airy Villages (no hamlets/suburbs).
   * - 1 km (500 m < scM <= 1 km): Adds well-spaced Hamlets/Suburbs.
   * - <= 500 m: Full detail (Localities at <= 200 m).
   */
  function filterAlpTopoPlacesByScale(places, scaleMeters) {
    if (!places || !places.length) return [];
    const scM = Number.isFinite(scaleMeters) && scaleMeters > 0 ? scaleMeters : 1000;
    const prioOf = { country: 1, city: 2, town: 3, village: 4, suburb: 5, hamlet: 6, isolated_dwelling: 7, locality: 8 };

    const eligible = [];
    for (let i = 0; i < places.length; i++) {
      const p = places[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      const cls = p.cls || '';
      const rank = Number.isFinite(p.rank) ? p.rank : 50;
      if (cls === 'state') continue;
      if (cls === 'country' && scM < 20000) continue;
      if (cls === 'town') {
        if (scM > 10000) continue;
        if (scM > 5000 && rank > 8) continue;
      }
      if (cls === 'village' && scM > 5000) continue;
      if ((cls === 'hamlet' || cls === 'suburb') && scM > 1000) continue;
      if ((cls === 'locality' || cls === 'isolated_dwelling' || !prioOf[cls]) && scM > 200) continue;
      eligible.push(p);
    }

    eligible.sort((a, b) =>
      ((prioOf[a.cls] || 9) - (prioOf[b.cls] || 9)) ||
      ((a.rank || 50) - (b.rank || 50)) ||
      String(a.dedupeKey || a.lbl || '').localeCompare(String(b.dedupeKey || b.lbl || ''))
    );

    // Per-class minimum screen-px spacing by scale so settlements never crowd together
    const minSpaceFor = (cls) => {
      if (cls === 'country') return 120;
      if (cls === 'city') return scM > 5000 ? 64 : 44;
      if (cls === 'town') return scM > 5000 ? 96 : (scM > 2000 ? 74 : (scM > 1000 ? 60 : 48));
      if (cls === 'village') return scM > 2000 ? 112 : (scM > 1000 ? 94 : (scM > 500 ? 68 : 48));
      if (cls === 'suburb' || cls === 'hamlet') return scM > 500 ? 86 : 60;
      return 70;
    };

    const out = [];
    const sameNameR2 = 150 * 150;
    for (let i = 0; i < eligible.length; i++) {
      const p = eligible[i];
      const sp = minSpaceFor(p.cls);
      const r2 = sp * sp;
      const pKey = String(p.dedupeKey || p.lbl || '').toLowerCase();
      let suppressed = false;
      for (let j = 0; j < out.length; j++) {
        const o = out[j];
        const dx = p.x - o.x, dy = p.y - o.y;
        const d2 = dx * dx + dy * dy;
        // Deduplicate identical settlement names within 150px (e.g., village + hamlet twin nodes)
        if (pKey && pKey === String(o.dedupeKey || o.lbl || '').toLowerCase() && d2 < sameNameR2) {
          suppressed = true;
          break;
        }
        // Higher-tier places (cities/towns) also keep lower-tier villages/hamlets comfortably clear
        const effR2 = (prioOf[p.cls] || 9) >= (prioOf[o.cls] || 9) ? r2 : Math.min(r2, 48 * 48);
        if (d2 < effR2) {
          suppressed = true;
          break;
        }
      }
      if (!suppressed) out.push(p);
    }
    return out;
  }

  /**
   * Computes a geographically fixed lake label anchor { lat, lon, spanDeg, isPoint }
   * from unclipped geographic lake samples so the lake name NEVER drifts or follows
   * viewport panning. Merges with any existing anchor and preserves the widest observed
   * lake geometry (or authoritative Point center).
   */
  function computeFixedLakeAnchor(geoSamples, prevAnchor) {
    if (!geoSamples || !geoSamples.length) return prevAnchor || null;

    // 1) Point features (OpenMapTiles water_name type=1) are already placed at the exact
    // geographic center (pole of inaccessibility) of the lake polygon.
    const pts = [];
    const seenPt = new Set();
    for (let i = 0; i < geoSamples.length; i++) {
      const s = geoSamples[i];
      if (!s || !s.isPoint || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
      const k = Math.round(s.lat * 2000) + ',' + Math.round(s.lon * 2000);
      if (seenPt.has(k)) continue;
      seenPt.add(k);
      pts.push(s);
    }
    if (pts.length) {
      let sLat = 0, sLon = 0;
      for (let i = 0; i < pts.length; i++) { sLat += pts[i].lat; sLon += pts[i].lon; }
      return {
        lat: sLat / pts.length,
        lon: sLon / pts.length,
        spanDeg: Infinity,
        isPoint: true
      };
    }

    if (prevAnchor && prevAnchor.isPoint) return prevAnchor;

    // 2) LineString lake spine: deduplicate on ~55m geographic grid (0.0005 deg)
    const uniq = [];
    const seen = new Set();
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (let i = 0; i < geoSamples.length; i++) {
      const s = geoSamples[i];
      if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
      const k = Math.round(s.lat * 2000) + ',' + Math.round(s.lon * 2000);
      if (seen.has(k)) continue;
      seen.add(k);
      uniq.push(s);
      if (s.lat < minLat) minLat = s.lat;
      if (s.lat > maxLat) maxLat = s.lat;
      if (s.lon < minLon) minLon = s.lon;
      if (s.lon > maxLon) maxLon = s.lon;
    }
    if (!uniq.length) return prevAnchor || null;

    const spanDeg = Math.max(maxLat - minLat, maxLon - minLon);
    // If previous anchor covered a strictly wider span of the lake (e.g. an edge tile
    // unloaded during pan), keep the previously locked true center so it never slides!
    if (prevAnchor && Number.isFinite(prevAnchor.spanDeg) && prevAnchor.spanDeg > spanDeg + 1e-4) {
      return prevAnchor;
    }

    const mid = computeLakeCenterLabel(uniq.map(u => ({ x: u.lon * 10000, y: u.lat * 10000 })));
    if (!mid) return prevAnchor || null;
    return {
      lat: mid.y / 10000,
      lon: mid.x / 10000,
      spanDeg,
      isPoint: false
    };
  }

  /**
   * Resolves which decoded MVT source tiles should render labels for the current viewport
   * so the entire screen ALWAYS has labels immediately (zero blank regions during zoom/pan).
   * - Uses exact cached tiles at `wantSrcZ` where available
   * - Falls back per-slot to cached ancestor (zoom-in) or child (zoom-out) tiles for missing slots
   * - Returns `missing` visible tiles to fetch immediately + a 1-tile `prefetch` ring around the viewport
   */
  function resolveViewportVectorSlots(minX, maxX, minY, maxY, wantSrcZ, hasKey) {
    const z = Math.max(0, Math.min(14, Math.round(wantSrcZ || 0)));
    const maxCoord = Math.pow(2, z) - 1;
    const x0 = Math.max(0, Math.min(maxCoord, minX | 0));
    const x1 = Math.max(x0, Math.min(maxCoord, maxX | 0));
    const y0 = Math.max(0, Math.min(maxCoord, minY | 0));
    const y1 = Math.max(y0, Math.min(maxCoord, maxY | 0));

    const tiles = [];
    const seenTile = new Set();
    const missing = [];
    const prefetch = [];
    const pushTile = (tz, tx, ty, isFallback) => {
      const k = tz + '/' + tx + '/' + ty;
      if (seenTile.has(k)) return;
      seenTile.add(k);
      tiles.push({ z: tz, x: tx, y: ty, key: k, isFallback });
    };

    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        const k = z + '/' + tx + '/' + ty;
        if (hasKey(k)) {
          pushTile(z, tx, ty, false);
        } else {
          missing.push({ z, x: tx, y: ty, key: k });
          // Per-slot ancestor fallback (e.g. zooming in from z-1 -> z)
          let found = false;
          for (let dz = 1; dz <= 3 && z - dz >= 0; dz++) {
            const az = z - dz;
            const ax = tx >> dz, ay = ty >> dz;
            if (hasKey(az + '/' + ax + '/' + ay)) {
              pushTile(az, ax, ay, true);
              found = true;
              break;
            }
          }
          // Per-slot child fallback (e.g. zooming out from z+1 -> z)
          if (!found && z < 14) {
            const cz = z + 1;
            const bx = tx * 2, by = ty * 2;
            for (let dx = 0; dx <= 1; dx++) {
              for (let dy = 0; dy <= 1; dy++) {
                if (hasKey(cz + '/' + (bx + dx) + '/' + (by + dy))) {
                  pushTile(cz, bx + dx, by + dy, true);
                }
              }
            }
          }
        }
      }
    }

    // 1-tile prefetch border ring so panning glides smoothly with zero pop-in
    const px0 = Math.max(0, x0 - 1), px1 = Math.min(maxCoord, x1 + 1);
    const py0 = Math.max(0, y0 - 1), py1 = Math.min(maxCoord, y1 + 1);
    for (let tx = px0; tx <= px1; tx++) {
      for (let ty = py0; ty <= py1; ty++) {
        if (tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1) continue;
        const k = z + '/' + tx + '/' + ty;
        if (!hasKey(k)) prefetch.push({ z, x: tx, y: ty, key: k });
      }
    }

    return { tiles, missing, prefetch };
  }

  /**
   * Pure predicate verifying that the app is strictly in free browsing mode
   * (no active navigation, recording, tools, calibration, or overlays) before
   * allowing gesture-triggered 3D terrain relief mode.
   */
  function isTerrain3dFreeMode(st) {
    if (!st || typeof st !== 'object') return false;
    if (st.navActive || st.recActive) return false;
    if (st.mode || st.pickCb || st.markMode || st.objPick) return false;
    if (st.calOn || st.radOn || st.wxOn) return false;
    if (st.menuOpen || st.searchOpen || st.sheetOpen || st.dockOpen) return false;
    if (st.horizOpen || st.offOpen || st.oledOn) return false;
    return true;
  }

  /**
   * Classifies a two-finger touch movement as either a parallel vertical 'tilt'
   * gesture (for entering/adjusting 3D pitch), a 'pinch' (zoom/twist), or
   * 'undecided' (below threshold) so normal 2D pinch-zoom never triggers 3D.
   */
  function classifyTwoFingerGesture(p0a, p0b, p1a, p1b) {
    if (!p0a || !p0b || !p1a || !p1b) {
      return { kind: 'undecided', avgDy: 0, avgDx: 0, distRatio: 1, dAngDeg: 0 };
    }
    const d0 = Math.hypot(p0b.x - p0a.x, p0b.y - p0a.y);
    const d1 = Math.hypot(p1b.x - p1a.x, p1b.y - p1a.y);
    const distRatio = d0 > 4 ? (d1 / d0) : 1;
    const dy0 = p1a.y - p0a.y;
    const dy1 = p1b.y - p0b.y;
    const dx0 = p1a.x - p0a.x;
    const dx1 = p1b.x - p0b.x;
    const avgDy = (dy0 + dy1) * 0.5;
    const avgDx = (dx0 + dx1) * 0.5;
    const a0 = Math.atan2(p0b.y - p0a.y, p0b.x - p0a.x);
    const a1 = Math.atan2(p1b.y - p1a.y, p1b.x - p1a.x);
    const dAngDeg = normAngle180(((a1 - a0) * 180) / Math.PI);

    const sameVertDir = (dy0 * dy1) > 0;
    const absDy = Math.abs(avgDy);
    const absDx = Math.abs(avgDx);
    const distDelta = Math.abs(distRatio - 1);
    const distPxDelta = Math.abs(d1 - d0);

    // Parallel vertical two-finger drag -> tilt into 3D (forgiving of slight natural finger drift on mobile)
    if (sameVertDir && absDy >= 10 && absDy >= absDx * 0.95 && distDelta <= 0.22 && distPxDelta <= 28 && Math.abs(dAngDeg) <= 22) {
      return { kind: 'tilt', avgDy, avgDx, distRatio, dAngDeg };
    }
    // Deliberate pinch zoom or horizontal two-finger twist -> let Leaflet pinch/zoom handle it
    if ((distDelta >= 0.16 && distPxDelta >= 16) || (Math.abs(dAngDeg) >= 20 && absDy < 14) || (absDx >= 22 && absDx > absDy * 1.5)) {
      return { kind: 'pinch', avgDy, avgDx, distRatio, dAngDeg };
    }
    return { kind: 'undecided', avgDy, avgDx, distRatio, dAngDeg };
  }

  function t3dClamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /**
   * Computes natural vertical relief exaggeration for 3D terrain by zoom level:
   * stronger alpine presence at regional zooms, closer to 1:1 on close hiking trails.
   */
  function calcTerrain3dExag(zoom) {
    const z = Number.isFinite(zoom) ? zoom : 13;
    const t = t3dClamp((z - 10.5) / 5.5, 0, 1);
    return +(1.58 - t * 0.40).toFixed(3);
  }

  /**
   * Builds gimbal-free column-major WebGL view, projection, and viewProj 4x4 matrices
   * in local ENU meters (+X East, +Y Up, +Z South) with exact 2D Leaflet ground scale
   * continuity at pitch = 0 deg.
   */
  function calcTerrain3dCameraMatrices(cam, viewport) {
    const lat = Number.isFinite(cam && cam.lat) ? cam.lat : 43.85;
    const zoom = t3dClamp(Number.isFinite(cam && cam.zoom) ? cam.zoom : 13, 8.5, 18);
    const pitchDeg = t3dClamp(Number.isFinite(cam && cam.pitchDeg) ? cam.pitchDeg : 45, 0, 72);
    const bearingDeg = normAngle360(Number.isFinite(cam && cam.bearingDeg) ? cam.bearingDeg : 0);
    const tx = Number.isFinite(cam && cam.targetX) ? cam.targetX : 0;
    const ty = Number.isFinite(cam && cam.targetY) ? cam.targetY : 0;
    const tz = Number.isFinite(cam && cam.targetZ) ? cam.targetZ : 0;

    const width = Math.max(1, Number(viewport && viewport.width) || 390);
    const height = Math.max(1, Number(viewport && viewport.height) || 844);
    const fovDeg = t3dClamp(Number(viewport && viewport.fovDeg) || 46, 28, 70);
    const fovRad = (fovDeg * Math.PI) / 180;
    const aspect = width / height;

    const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
    const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
    const camDist = (height * 0.5 * mpp) / Math.tan(fovRad * 0.5);

    const pRad = (pitchDeg * Math.PI) / 180;
    const bRad = (bearingDeg * Math.PI) / 180;
    const sinP = Math.sin(pRad), cosP = Math.cos(pRad);
    const sinB = Math.sin(bRad), cosB = Math.cos(bRad);

    // Camera eye sits behind target along -bearing and elevated by cos(pitch)
    const eyeX = tx - sinB * camDist * sinP;
    const eyeY = ty + camDist * cosP;
    const eyeZ = tz + cosB * camDist * sinP;

    // Analytical orthonormal camera basis (zero gimbal lock even at pitch = 0)
    // Camera looks along forward = (sinB*sinP, -cosP, -cosB*sinP)
    // zAxis points from target -> eye = -forward
    const zx = -sinB * sinP, zy = cosP, zz = cosB * sinP;
    // Screen-up in world space = (sinB*cosP, sinP, -cosB*cosP)
    const ux = sinB * cosP, uy = sinP, uz = -cosB * cosP;
    // Screen-right = cross(up, zAxis) = (cosB, 0, sinB)
    const rx = cosB, ry = 0, rz = sinB;

    // Column-major view matrix
    const view = new Float32Array([
      rx, ux, zx, 0,
      ry, uy, zy, 0,
      rz, uz, zz, 0,
      -(rx * eyeX + ry * eyeY + rz * eyeZ),
      -(ux * eyeX + uy * eyeY + uz * eyeZ),
      -(zx * eyeX + zy * eyeY + zz * eyeZ),
      1
    ]);

    const near = Math.max(12, camDist * 0.015);
    const far = Math.max(32000, camDist * 30);
    const f = 1 / Math.tan(fovRad * 0.5);
    const nf = 1 / (near - far);

    const proj = new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);

    // Column-major matrix multiply: viewProj = proj * view
    const viewProj = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      const c = col * 4;
      const v0 = view[c], v1 = view[c + 1], v2 = view[c + 2], v3 = view[c + 3];
      viewProj[c]     = proj[0] * v0 + proj[4] * v1 + proj[8]  * v2 + proj[12] * v3;
      viewProj[c + 1] = proj[1] * v0 + proj[5] * v1 + proj[9]  * v2 + proj[13] * v3;
      viewProj[c + 2] = proj[2] * v0 + proj[6] * v1 + proj[10] * v2 + proj[14] * v3;
      viewProj[c + 3] = proj[3] * v0 + proj[7] * v1 + proj[11] * v2 + proj[15] * v3;
    }

    return {
      view, proj, viewProj,
      eye: { x: eyeX, y: eyeY, z: eyeZ },
      target: { x: tx, y: ty, z: tz },
      right: { x: rx, y: ry, z: rz },
      up: { x: ux, y: uy, z: uz },
      forward: { x: -zx, y: -zy, z: -zz },
      camDist, mpp, near, far, pitchDeg, bearingDeg, zoom
    };
  }

  /**
   * Projects a local ENU 3D world point (wx East, wy Up, wz South) through viewProj
   * into CSS screen coordinates.
   */
  function projectWorldTo3dScreen(wx, wy, wz, viewProj, width, height) {
    if (!viewProj || viewProj.length < 16) return { x: 0, y: 0, ndcZ: 2, depth: -1, visible: false };
    const cx = viewProj[0] * wx + viewProj[4] * wy + viewProj[8]  * wz + viewProj[12];
    const cy = viewProj[1] * wx + viewProj[5] * wy + viewProj[9]  * wz + viewProj[13];
    const cz = viewProj[2] * wx + viewProj[6] * wy + viewProj[10] * wz + viewProj[14];
    const cw = viewProj[3] * wx + viewProj[7] * wy + viewProj[11] * wz + viewProj[15];
    if (cw <= 1e-4) return { x: 0, y: 0, ndcZ: 2, depth: cw, visible: false };
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    const x = (ndcX * 0.5 + 0.5) * width;
    const y = (0.5 - ndcY * 0.5) * height;
    const visible = ndcZ >= -1 && ndcZ <= 1 && ndcX >= -1.15 && ndcX <= 1.15 && ndcY >= -1.15 && ndcY <= 1.15;
    return { x, y, ndcZ, depth: cw, visible };
  }

  /**
   * Applies pitch, bearing, zoom, and bearing-aware ground pan deltas to a 3D camera
   * state and signals clean exit back to 2D Leaflet when tilted flat (< 4.5 deg) on release.
   */
  function stepTerrain3dCamera(cam, delta) {
    const lat0 = t3dClamp(Number.isFinite(cam && cam.lat) ? cam.lat : 43.85, -82, 82);
    const lon0 = Number.isFinite(cam && cam.lon) ? cam.lon : 18.41;
    const zoom0 = t3dClamp(Number.isFinite(cam && cam.zoom) ? cam.zoom : 13, 9.2, 17.2);
    const pitch0 = t3dClamp(Number.isFinite(cam && cam.pitchDeg) ? cam.pitchDeg : 0, 0, 68);
    const bearing0 = normAngle360(Number.isFinite(cam && cam.bearingDeg) ? cam.bearingDeg : 0);

    const dPitch = Number(delta && delta.dPitchDeg) || 0;
    const dBearing = Number(delta && delta.dBearingDeg) || 0;
    const dZoom = Number(delta && delta.dZoom) || 0;
    const panPxX = Number(delta && delta.panPxX) || 0;
    const panPxY = Number(delta && delta.panPxY) || 0;
    const released = !!(delta && delta.released);

    let pitchDeg = t3dClamp(pitch0 + dPitch, 0, 68);
    const bearingDeg = normAngle360(bearing0 + dBearing);
    const zoom = t3dClamp(zoom0 + dZoom, 9.2, 17.2);

    let lat = lat0;
    let lon = lon0;
    if (panPxX !== 0 || panPxY !== 0) {
      const cosLat = Math.max(0.15, Math.cos((lat0 * Math.PI) / 180));
      const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
      // Scale vertical drag gently with pitch foreshortening so terrain feels glued to finger/mouse
      const pitchScale = 1 / Math.max(0.38, Math.cos((pitchDeg * Math.PI) / 180));
      const dRightM = -panPxX * mpp * 1.08;
      const dFwdM = panPxY * mpp * Math.min(2.2, pitchScale * 0.92);
      const bRad = (bearingDeg * Math.PI) / 180;
      const dEastM = dRightM * Math.cos(bRad) + dFwdM * Math.sin(bRad);
      const dNorthM = -dRightM * Math.sin(bRad) + dFwdM * Math.cos(bRad);
      lat = t3dClamp(lat0 + dNorthM / 111320, -82, 82);
      lon = lon0 + dEastM / (111320 * cosLat);
      if (lon > 180) lon -= 360;
      if (lon < -180) lon += 360;
    }

    const shouldExitTo2d = released && pitchDeg < 4.5;
    if (shouldExitTo2d) pitchDeg = 0;

    return { lat, lon, zoom, pitchDeg, bearingDeg, shouldExitTo2d };
  }

  /**
   * Computes a concentric dual-ring LOD plan for the 3D WebGL terrain engine:
   * - Inner detail ring renders at exact 1:1 2D zoom (innerTileZ = round(camZoom), up to z=15)
   *   with bounded tile count (<= 5x5) into a crisp 2048px GPU texture (1024px SW).
   * - Outer horizon ring covers the full terrain patch cleanly with <= 5x5 tiles so distant
   *   mountain ranges stretch smoothly into atmospheric fog without dropping foreground detail.
   */
  function calcTerrain3dLodPlan(camZoom, latDeg, halfSpanM, isSoftwareGl) {
    const z = t3dClamp(Number.isFinite(camZoom) ? camZoom : 13, 9.2, 17.2);
    const lat = t3dClamp(Number.isFinite(latDeg) ? latDeg : 43.85, -82, 82);
    const half = Math.max(1200, Number.isFinite(halfSpanM) ? halfSpanM : 6000);
    const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));

    // Exact 1:1 foreground zoom matching 2D map (up to z=16 on desktop GPU for tack-sharp 100m trails)
    const maxInnerZ = isSoftwareGl ? 15 : 16;
    const innerTileZ = Math.max(10, Math.min(maxInnerZ, Math.round(z + 0.15)));
    const innerTileSpanM = (156543.03392 * cosLat / Math.pow(2, innerTileZ)) * 256;

    // Cover ~2.90 tiles across (strictly <= 4x4 = 16 tiles!) so 2048px GPU innerTex is
    // razor-sharp supersampled (ZERO blur!) while loading ~45% faster than a 5x5 grid.
    const idealInnerHalfM = Math.round(innerTileSpanM * 1.45);
    const innerHalfM = Math.max(
      Math.min(half * 0.90, Math.round(innerTileSpanM * 1.22)),
      Math.min(half * 0.78, idealInnerHalfM)
    );
    const innerScale = half / Math.max(1, innerHalfM);

    // Outer horizon ring: keep crisp 2048px texture on PC GPU (4x pixel density vs old 1024px!)
    // so mid-ground slopes outside the inner ring never turn blurry.
    const desiredOuterTileSpanM = (2 * half) / 3.8;
    let outerTileZ = Math.round(Math.log2((156543.03392 * cosLat * 256) / Math.max(1, desiredOuterTileSpanM)));
    outerTileZ = Math.max(9, Math.min(innerTileZ, outerTileZ));
    if (innerScale >= 1.45 && outerTileZ >= innerTileZ && innerTileZ > 9) {
      outerTileZ = innerTileZ - 1;
    }

    // Terrarium DEM mesh zoom (z=12 for close/mid mountain detail, tapering down at wide regional zooms)
    const demZ = Math.max(9, Math.min(12, innerTileZ - 1));

    const innerTexSize = isSoftwareGl ? 1024 : 2048;
    const outerTexSize = isSoftwareGl ? 512 : 2048;
    const innerDpr = isSoftwareGl ? 1.5 : 2;
    const outerDpr = isSoftwareGl ? 1 : 1.5;

    return {
      innerHalfM,
      innerScale,
      innerTileZ,
      outerTileZ,
      innerTexSize,
      outerTexSize,
      innerDpr,
      outerDpr,
      demZ
    };
  }

  /**
   * Returns isolated per-layer rendering parameters for 3D terrain draping so layers
   * never mix styles or double-shade baked hillshade maps (Alpska Topo / OpenTopoMap).
   */
  function getTerrain3dLayerStyle(layIdx) {
    switch (Number(layIdx)) {
      case 4:
        return { id: 'alptopo', baseHex: '#f3efdc', reliefStrength: 0.32, bakedHillshade: true, useVector: true };
      case 1:
        return { id: 'vektor', baseHex: '#eef1e9', reliefStrength: 0.82, bakedHillshade: false, useVector: true };
      case 0:
        return { id: 'topo', baseHex: '#e6ece3', reliefStrength: 0.35, bakedHillshade: true, useVector: false };
      case 2:
        return { id: 'street', baseHex: '#ebeef0', reliefStrength: 0.80, bakedHillshade: false, useVector: false };
      case 3:
        return { id: 'satelit', baseHex: '#2f3c31', reliefStrength: 0.95, bakedHillshade: false, useVector: false };
      default:
        return { id: 'alptopo', baseHex: '#f3efdc', reliefStrength: 0.32, bakedHillshade: true, useVector: true };
    }
  }

  // ==================== GPU MAPLIBRE STYLE SPEC (skripta_v6.py + existing zoom tiers) ====================
  const ALPTOPO_QGIS_PALETTE = Object.freeze({
    ground: '#f3efdc',
    paper: '#f6f1e4',
    demLow: '#dfe8d0',
    demMid: '#f0e6c8',
    demHigh: '#f7f4e6',
    forest: '#b8cf94',
    forestOpacity: 0.38,
    hsDark: '#96834e',
    hsMid: '#c2b07c',
    hsOpacity: 0.68,
    contourMinor: '#b59b63',
    contourIndex: '#876d38',
    contourLabel: '#7a602e',
    lakeFill: '#92c8eb',
    lakeOutline: '#3f84ba',
    wetlandWater: '#add6ef',
    wetlandOutline: '#67a3cc',
    riverMajor: '#2e82c4',
    riverMinor: '#3a8fd0',
    buildingFill: '#d6c7b4',
    buildingOutline: '#b8a58f',
    roadPrimaryFill: '#d99b38',
    roadPrimaryCasing: '#262626',
    roadSecondaryFill: '#ffffff',
    roadSecondaryCasing: '#303030',
    roadMinorFill: '#faf8f2',
    roadMinorCasing: '#4a4a4a',
    trackCasing: '#4a3c2c',
    trackFill: '#f4efe1',
    trailHighlight: '#ffe531',
    trailCenter: '#111111',
    textCountry: '#5a4a38',
    textCity: '#14181e',
    textTown: '#1e252d',
    textVillage: '#263038',
    textHamlet: '#3c464f',
    textLocality: '#59462d',
    textPeak: '#3b1d0c',
    textPeakEle: '#542d16',
    textLake: '#0b4f8c',
    textRiver: '#0d5696',
    textStream: '#1565a8',
    textHut: '#5c260e',
    textPoi: '#222b33'
  });

  const ALPTOPO_GLYPHS_REMOTE_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  const ALPTOPO_GLYPH_FONTS = Object.freeze([
    'Noto Sans Regular',
    'Noto Sans Bold',
    'Noto Sans Italic'
  ]);
  const ALPTOPO_GLYPH_RANGES = Object.freeze([
    '0-255',
    '256-511'
  ]);

  function enumerateAlpTopoGlyphUrls(
    glyphsTpl = ALPTOPO_GLYPHS_REMOTE_URL,
    fonts = ALPTOPO_GLYPH_FONTS,
    ranges = ALPTOPO_GLYPH_RANGES
  ) {
    const out = [];
    for (let i = 0; i < fonts.length; i++) {
      const fEnc = encodeURIComponent(fonts[i]);
      for (let j = 0; j < ranges.length; j++) {
        out.push(
          String(glyphsTpl)
            .replace('{fontstack}', fEnc)
            .replace('{range}', ranges[j])
        );
      }
    }
    return out;
  }

  /**
   * Builds the complete WebGL/GPU MapLibre GL JS style specification for ViaPeak,
   * embedding the Alpska Topo cartography palette, existing zoom-tier
   * visibility thresholds (Z_ML = Z_L - 1), upright Noto Sans labels, raster base layers,
   * clean offline vector base layer, Waymarked hiking trails overlay, and interactive
   * GeoJSON vector overlay layers (routes, tracks, ruler, markers).
   */
  function getTerrain3dSkySpec(themeId) {
    if (themeId === 'night') {
      return {
        'sky-color': '#101d2e',
        'horizon-color': '#233247',
        'fog-color': '#1b2636',
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.7,
        'fog-ground-blend': 0.75
      };
    }
    return {
      'sky-color': '#8fc3ee',
      'horizon-color': '#eaf2f8',
      'fog-color': '#e9efe9',
      'sky-horizon-blend': 0.55,
      'horizon-fog-blend': 0.65,
      'fog-ground-blend': 0.68
    };
  }

  function buildAlpTopoMapLibreStyle(opts = {}) {
    const P = ALPTOPO_QGIS_PALETTE;
    const vecTilesUrl = opts.vecTilesUrl || 'alptopo-vec://{z}/{x}/{y}';
    const demTilesUrl = opts.demTilesUrl || 'alptopo-dem://{z}/{x}/{y}';
    const terrainDemTilesUrl = opts.terrainDemTilesUrl || demTilesUrl;
    const contourTilesUrl = opts.contourTilesUrl || 'alptopo-contour://{z}/{x}/{y}';
    const glyphsUrl = opts.glyphsUrl || 'alptopo-glyph://{fontstack}/{range}.pbf';
    const activeBase = opts.activeBase || 'topo';
    const trailsOn = !!opts.trailsOn;

    const vis = (baseId) => (activeBase === baseId ? 'visible' : 'none');
    const nameExpr = [
      'coalesce',
      ['get', 'name:bs'],
      ['get', 'name:hr'],
      ['get', 'name:sr-Latn'],
      ['get', 'name:latin'],
      ['get', 'name'],
      ''
    ];
    const hasNameExpr = ['>', ['length', nameExpr], 0];
    const peakEleNum = ['to-number', ['get', 'ele'], -1];
    const peakLabelExpr = [
      'case',
      ['all', hasNameExpr, ['>', peakEleNum, 0]],
      [
        'format',
        nameExpr, { 'font-scale': 1.0, 'text-color': P.textPeak },
        '\n', {},
        ['concat', ['to-string', ['round', peakEleNum]], ' m'], { 'font-scale': 0.92, 'text-color': P.textPeakEle }
      ],
      hasNameExpr,
      nameExpr,
      ['>', peakEleNum, 0],
      ['concat', ['to-string', ['round', peakEleNum]], ' m'],
      ''
    ];

    const poiMajorClasses = [
      'alpine_hut', 'wilderness_hut', 'shelter', 'lean_to', 'basic_hut',
      'camp_site', 'caravan_site', 'campsite',
      'drinking_water', 'water_well', 'spring', 'fountain', 'water_tap',
      'viewpoint', 'waterfall', 'guidepost', 'route_marker', 'saddle', 'pass'
    ];
    const poiMedClasses = [
      'parking', 'fuel', 'restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'biergarten',
      'pharmacy', 'hospital', 'clinic', 'supermarket', 'grocery', 'convenience', 'bakery',
      'hotel', 'motel', 'hostel', 'guest_house', 'chalet', 'apartment', 'lodging',
      'place_of_worship', 'castle', 'ruins', 'monument', 'memorial', 'museum',
      'attraction', 'archaeological_site', 'fort', 'tower', 'cave_entrance', 'cave',
      'picnic_site', 'information', 'bus_stop'
    ];

    const poiIconExpr = [
      'match',
      ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
      'alpine_hut', 'at-poi-dom',
      'wilderness_hut', 'at-poi-koliba',
      'shelter', 'at-poi-koliba',
      'lean_to', 'at-poi-koliba',
      'basic_hut', 'at-poi-koliba',
      'camp_site', 'at-poi-kamp',
      'caravan_site', 'at-poi-kamp',
      'campsite', 'at-poi-kamp',
      'viewpoint', 'at-poi-vidikovac',
      'spring', 'at-poi-izvor',
      'drinking_water', 'at-poi-izvor',
      'water_well', 'at-poi-izvor',
      'fountain', 'at-poi-izvor',
      'water_tap', 'at-poi-izvor',
      'waterfall', 'at-poi-vodopad',
      'guidepost', 'at-poi-putokaz',
      'route_marker', 'at-poi-putokaz',
      'information', 'at-poi-putokaz',
      'parking', 'at-poi-parking',
      'fuel', 'at-poi-fuel',
      'hospital', 'at-poi-bolnica',
      'clinic', 'at-poi-bolnica',
      'pharmacy', 'at-poi-bolnica',
      'hotel', 'at-poi-smjestaj',
      'motel', 'at-poi-smjestaj',
      'hostel', 'at-poi-smjestaj',
      'guest_house', 'at-poi-smjestaj',
      'chalet', 'at-poi-smjestaj',
      'apartment', 'at-poi-smjestaj',
      'lodging', 'at-poi-smjestaj',
      'restaurant', 'at-poi-restoran',
      'cafe', 'at-poi-restoran',
      'fast_food', 'at-poi-restoran',
      'bar', 'at-poi-restoran',
      'pub', 'at-poi-restoran',
      'biergarten', 'at-poi-restoran',
      'castle', 'at-poi-znamenitost',
      'ruins', 'at-poi-znamenitost',
      'monument', 'at-poi-znamenitost',
      'memorial', 'at-poi-znamenitost',
      'museum', 'at-poi-znamenitost',
      'attraction', 'at-poi-znamenitost',
      'place_of_worship', 'at-poi-znamenitost',
      'cave_entrance', 'at-poi-znamenitost',
      'cave', 'at-poi-znamenitost',
      'archaeological_site', 'at-poi-znamenitost',
      'fort', 'at-poi-znamenitost',
      'tower', 'at-poi-znamenitost',
      'supermarket', 'at-poi-market',
      'grocery', 'at-poi-market',
      'convenience', 'at-poi-market',
      'bakery', 'at-poi-market',
      'at-poi-generic'
    ];

    const poiTextColorExpr = [
      'match',
      ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
      ['spring', 'drinking_water', 'water_well', 'fountain', 'water_tap', 'waterfall'], P.textLake,
      ['alpine_hut', 'wilderness_hut', 'shelter', 'lean_to', 'basic_hut'], P.textHut,
      ['hotel', 'motel', 'hostel', 'guest_house', 'chalet', 'apartment', 'lodging'], '#1d5da0',
      ['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'biergarten'], '#8a4414',
      P.textPoi
    ];

    const atVis = vis('alptopo');
    const vecVis = vis('vec');

    const trailFilter = [
      'any',
      ['==', ['get', 'class'], 'path'],
      ['in', ['get', 'subclass'], ['literal', ['path', 'footway', 'steps', 'bridleway', 'hiking', 'trail']]]
    ];

    const poiMajorSortKeyExpr = [
      'match',
      ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
      'alpine_hut', 10,
      ['spring', 'drinking_water', 'water_well', 'fountain', 'water_tap'], 15,
      ['wilderness_hut', 'shelter', 'lean_to', 'basic_hut'], 20,
      ['viewpoint', 'waterfall'], 25,
      ['camp_site', 'caravan_site', 'campsite'], 30,
      ['guidepost', 'route_marker'], 40,
      50
    ];

    const poiMinorSortKeyExpr = [
      'match',
      ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
      ['hospital', 'clinic', 'pharmacy'], 60,
      ['parking', 'fuel'], 70,
      ['hotel', 'motel', 'hostel', 'guest_house', 'chalet', 'apartment', 'lodging'], 80,
      ['castle', 'ruins', 'monument', 'memorial', 'museum', 'attraction', 'cave_entrance', 'cave', 'fort', 'tower'], 85,
      ['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'biergarten', 'supermarket', 'grocery', 'convenience', 'bakery'], 95,
      110
    ];

    const sources = {
      openmaptiles: {
        type: 'vector',
        tiles: [vecTilesUrl],
        minzoom: 0,
        maxzoom: ALPTOPO_VEC_SOURCE.maxzoom,
        attribution: '© OpenFreeMap · © OpenStreetMap'
      },
      // Mid-zoom detail GeoJSON feeds populated from cached Z13/Z14 MVT tiles so hiking trails appear
      // continuously from Z10 (including 3D horizon LOD) and all Z14 POIs appear from Z12 (~1 km), handing off cleanly to openmaptiles.
      'alptopo-detail-trails': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'alptopo-detail-roads': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'alptopo-detail-pois': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      // Dynamic worldwide junction-to-junction road & trail segment distance labels (red m/km text along paths/tracks)
      'alptopo-seg-distances': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      // Dynamic worldwide curved atlas label arcs for seas/oceans, point-only lakes, and mountain massifs
      'alptopo-atlas-labels': {
        type: 'geojson',
        buffer: 256,
        data: { type: 'FeatureCollection', features: [] }
      },
      'terrarium-dem': {
        type: 'raster-dem',
        tiles: [demTilesUrl],
        tileSize: ALPTOPO_DEM_SOURCE.tileSize,
        encoding: ALPTOPO_DEM_SOURCE.encoding,
        minzoom: ALPTOPO_DEM_SOURCE.minzoom,
        maxzoom: ALPTOPO_DEM_SOURCE.maxzoom,
        attribution: '© Mapzen Terrain'
      },
      // Dedicated raster-dem source for 3D map.setTerrain() sharing the exact same Terrarium URL/offline cache
      // so hillshade ('terrarium-dem') and 3D terrain ('terrain-dem') never contend on the same WebGL DEM texture.
      'terrain-dem': {
        type: 'raster-dem',
        tiles: [terrainDemTilesUrl],
        tileSize: ALPTOPO_DEM_SOURCE.tileSize,
        encoding: ALPTOPO_DEM_SOURCE.encoding,
        minzoom: ALPTOPO_DEM_SOURCE.minzoom,
        maxzoom: ALPTOPO_DEM_SOURCE.maxzoom,
        attribution: '© Mapzen Terrain'
      },
      contours: {
        type: 'vector',
        tiles: [contourTilesUrl],
        minzoom: 10,
        maxzoom: 15
      },
      'base-topo': {
        type: 'raster',
        tiles: ['hike-raster://topo/{z}/{x}/{y}'],
        tileSize: 256,
        maxzoom: 17,
        attribution: '© OpenStreetMap, SRTM | © OpenTopoMap'
      },
      'base-street': {
        type: 'raster',
        tiles: ['hike-raster://street/{z}/{x}/{y}'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap'
      },
      'base-sat': {
        type: 'raster',
        tiles: ['hike-raster://sat/{z}/{x}/{y}'],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Tiles © Esri'
      },
      'overlay-trails': {
        type: 'raster',
        tiles: ['hike-raster://trails/{z}/{x}/{y}'],
        tileSize: 256,
        maxzoom: 18,
        attribution: '© Waymarked Trails'
      },
      'hike-overlays': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'hike-radius': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      }
    };

    const layers = [
      // ==================== 0. BACKGROUND ====================
      {
        id: 'app-bg',
        type: 'background',
        paint: { 'background-color': P.ground }
      },

      // ==================== 1. RASTER BASE LAYERS (Topo, Street, Satelit) ====================
      {
        id: 'base-topo-layer',
        type: 'raster',
        source: 'base-topo',
        layout: { visibility: vis('topo') },
        paint: { 'raster-fade-duration': 0 }
      },
      {
        id: 'base-street-layer',
        type: 'raster',
        source: 'base-street',
        layout: { visibility: vis('street') },
        paint: { 'raster-fade-duration': 0 }
      },
      {
        id: 'base-sat-layer',
        type: 'raster',
        source: 'base-sat',
        layout: { visibility: vis('sat') },
        paint: { 'raster-fade-duration': 0 }
      },

      // ==================== 2. CLEAN VECTOR BASE LAYER (Vektor Offline) ====================
      {
        id: 'vec-bg',
        type: 'background',
        layout: { visibility: vecVis },
        paint: { 'background-color': '#eef1e9' }
      },
      {
        id: 'vec-landcover-wood',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wood'],
        layout: { visibility: vecVis },
        paint: { 'fill-color': '#cbe2bc', 'fill-opacity': 0.85 }
      },
      {
        id: 'vec-landcover-grass',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland']]],
        layout: { visibility: vecVis },
        paint: { 'fill-color': '#dcebc8', 'fill-opacity': 0.65 }
      },
      {
        id: 'vec-landuse-res',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
        layout: { visibility: vecVis },
        paint: { 'fill-color': '#e2e0d7', 'fill-opacity': 0.7 }
      },
      {
        id: 'vec-water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        layout: { visibility: vecVis },
        paint: { 'fill-color': '#8cc4e8', 'fill-outline-color': '#6daed9' }
      },
      {
        id: 'vec-waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        layout: { visibility: vecVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#5da6d6',
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 14, 2.2]
        }
      },
      {
        id: 'vec-roads-minor',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]],
        layout: { visibility: vecVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'class'], 'path', '#8d5b34', 'track', '#9c7c58', '#ffffff'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 15, 2.2]
        }
      },
      {
        id: 'vec-roads-major',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
        layout: { visibility: vecVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#e59a3a', 'primary', '#f2bd57', '#ffffff'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.9, 12, 2.6, 16, 5.5]
        }
      },
      {
        id: 'vec-places',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'hamlet']]],
        layout: {
          visibility: vecVis,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 6, 11, 12, 14, 15, 16],
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport'
        },
        paint: { 'text-color': '#1f2937', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 }
      },

      // ==================== 3. ALPSKA TOPO GPU ====================
      {
        id: 'at-bg',
        type: 'background',
        layout: { visibility: atVis },
        paint: { 'background-color': P.ground }
      },
      {
        id: 'at-landcover-grass',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'grass'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.demLow, 'fill-opacity': 0.52 }
      },
      {
        id: 'at-landcover-farmland',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'farmland'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.demMid, 'fill-opacity': 0.36 }
      },
      {
        id: 'at-landcover-rock',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['rock', 'sand']]],
        layout: { visibility: atVis },
        paint: { 'fill-color': '#dbd2bc', 'fill-opacity': 0.55 }
      },
      {
        id: 'at-landcover-ice',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'ice'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.demHigh, 'fill-opacity': 0.85 }
      },
      {
        id: 'at-forest',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wood'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.forest, 'fill-opacity': P.forestOpacity }
      },
      {
        id: 'at-landuse-residential',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
        layout: { visibility: atVis },
        paint: { 'fill-color': '#ece4d2', 'fill-opacity': 0.58 }
      },
      {
        id: 'at-park-fill',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'park',
        layout: { visibility: atVis },
        paint: { 'fill-color': P.forest, 'fill-opacity': 0.14 }
      },
      {
        id: 'at-park-outline',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'park',
        minzoom: 9,
        layout: { visibility: atVis },
        paint: {
          'line-color': '#4d824b',
          'line-width': 1.1,
          'line-opacity': 0.55,
          'line-dasharray': [4, 3]
        }
      },

      // GPU Terrarium Hillshade (NW 315°, seamless scaling from DEM maxzoom 12 to Z19)
      {
        id: 'at-hillshade',
        type: 'hillshade',
        source: 'terrarium-dem',
        minzoom: 6,
        layout: { visibility: atVis },
        paint: {
          'hillshade-illumination-direction': 315,
          'hillshade-illumination-anchor': 'map',
          'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 6, 0.36, 10, 0.48, 13, 0.52, 16, 0.44],
          'hillshade-shadow-color': P.hsDark,
          'hillshade-highlight-color': P.demHigh,
          'hillshade-accent-color': P.hsMid
        }
      },

      // GPU Contours from maplibre-contour (20m minor + 100m index, exact skripta_v6.py colors)
      {
        id: 'at-contour-minor',
        type: 'line',
        source: 'contours',
        'source-layer': 'contours',
        minzoom: 12,
        filter: ['==', ['get', 'level'], 0],
        layout: { visibility: atVis, 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': P.contourMinor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.55, 13, 0.72, 15, 0.90],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.36, 12.8, 0.76, 14, 0.88]
        }
      },
      {
        id: 'at-contour-index',
        type: 'line',
        source: 'contours',
        'source-layer': 'contours',
        minzoom: 10,
        filter: ['>=', ['get', 'level'], 1],
        layout: { visibility: atVis, 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': P.contourIndex,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.45, 11, 0.55, 12, 0.95, 13, 1.38, 15, 1.60],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.14, 11, 0.20, 12, 0.58, 13, 0.88, 14, 0.94]
        }
      },

      // Water bodies, seasonal/karst wetland basins & waterways — strictly ABOVE all landcover/landuse/forest/hillshade/contours
      {
        id: 'at-landcover-wetland',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wetland'],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.wetlandWater, 'fill-opacity': 0.72 }
      },
      {
        id: 'at-landcover-wetland-outline',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        minzoom: 9,
        filter: ['==', ['get', 'class'], 'wetland'],
        layout: { visibility: atVis },
        paint: { 'line-color': P.wetlandOutline, 'line-width': 0.75, 'line-opacity': 0.58 }
      },
      {
        id: 'at-landuse-water-basin',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['reservoir', 'basin']]],
        layout: { visibility: atVis },
        paint: { 'fill-color': P.lakeFill, 'fill-opacity': 0.92 }
      },
      {
        id: 'at-water-fill',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        layout: { visibility: atVis },
        paint: {
          'fill-color': ['case', ['==', ['get', 'intermittent'], 1], '#a1d1ee', P.lakeFill],
          'fill-opacity': 1
        }
      },
      {
        id: 'at-water-outline',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'water',
        minzoom: 7,
        layout: { visibility: atVis },
        paint: { 'line-color': P.lakeOutline, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.55, 13, 1.25] }
      },
      {
        id: 'at-waterway-stream',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 11.5,
        filter: ['in', ['get', 'class'], ['literal', ['stream', 'ditch', 'drain']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.riverMinor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 0.65, 14, 1.25, 16, 1.7]
        }
      },
      {
        id: 'at-waterway-river',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 8,
        filter: ['in', ['get', 'class'], ['literal', ['river', 'canal']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.riverMajor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 11, 1.5, 14, 2.6, 16, 3.6]
        }
      },

      // Buildings (skripta_v6.py OSM_C)
      {
        id: 'at-buildings',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 12.5,
        layout: { visibility: atVis },
        paint: {
          'fill-color': P.buildingFill,
          'fill-outline-color': P.buildingOutline,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 12.5, 0.45, 13.5, 0.92]
        }
      },

      // National & regional borders
      {
        id: 'at-boundary-country',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        layout: { visibility: atVis, 'line-join': 'round' },
        paint: {
          'line-color': '#786248',
          'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.1, 10, 2.0],
          'line-opacity': 0.72,
          'line-dasharray': [5, 2.5, 1.5, 2.5]
        }
      },

      // Hiking trails: continuous from Z10 (3D horizon LOD safe) with reinforced dark relief casing + bright yellow glow (#ffe531) + anti-aliased center
      // Mid-zoom [10, 14) layers read from alptopo-detail-trails; native openmaptiles layers start at Z13 (identical minzoom & trailFilter) so 3D distant LOD tiles never vanish or flicker.
      {
        id: 'at-trail-detail-casing',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 10,
        maxzoom: 14,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#3a2d14',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.6, 11, 4.4, 12, 5.2, 13, 5.8, 14, 6.4],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.80, 12, 0.72, 14, 0.62]
        }
      },
      {
        id: 'at-trail-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 13,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#3a2d14',
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 5.8, 14, 6.4, 16, 7.4],
          'line-opacity': 0.62
        }
      },
      {
        id: 'at-trail-detail-highlight',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 10,
        maxzoom: 14,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trailHighlight,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.4, 11, 3.1, 12, 3.8, 13, 4.4, 14, 5.0],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.92, 12, 0.95, 14, 0.96]
        }
      },
      {
        id: 'at-trail-highlight',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 13,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trailHighlight,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 4.4, 14, 5.0, 16, 5.8],
          'line-opacity': 0.96
        }
      },
      {
        id: 'at-trail-detail-center-low',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 10,
        maxzoom: 13,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trailCenter,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.05, 11, 1.15, 12, 1.25, 13, 1.35],
          'line-opacity': 0.88
        }
      },
      {
        id: 'at-trail-detail-dash',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 13,
        maxzoom: 14,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': P.trailCenter,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.45, 14, 1.60],
          'line-dasharray': [3.4, 2.0]
        }
      },
      {
        id: 'at-trail-dash',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 13,
        filter: trailFilter,
        layout: { visibility: atVis, 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': P.trailCenter,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.45, 14, 1.60, 16, 1.85],
          'line-dasharray': [3.4, 2.0]
        }
      },

      // Forest tracks / Makadam (unified minzoom: 11 across detail & native openmaptiles with identical filter & width curve for continuous 2D/3D draping)
      {
        id: 'at-track-detail-casing',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 11,
        maxzoom: 14,
        filter: ['==', ['get', 'class'], 'track'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trackCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.0, 12, 2.35, 13, 2.7, 14, 3.0, 16, 3.6]
        }
      },
      {
        id: 'at-track-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['==', ['get', 'class'], 'track'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trackCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.0, 12, 2.35, 13, 2.7, 14, 3.0, 16, 3.6]
        }
      },
      {
        id: 'at-track-detail-fill',
        type: 'line',
        source: 'alptopo-detail-trails',
        minzoom: 11,
        maxzoom: 14,
        filter: ['==', ['get', 'class'], 'track'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trackFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.05, 12, 1.25, 13, 1.45, 14, 1.65, 16, 2.0]
        }
      },
      {
        id: 'at-track-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['==', ['get', 'class'], 'track'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.trackFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.05, 12, 1.25, 13, 1.45, 14, 1.65, 16, 2.0]
        }
      },

      // Village & rural roads: minor / unclassified / residential / service (skripta_v6.py casing #4a4a4a + fill #faf8f2)
      // Unified minzoom: 11 across alptopo-detail-roads (Z11..Z14 gap-fill) and native openmaptiles (Z11+) with identical filter & width curve
      {
        id: 'at-road-minor-detail-casing',
        type: 'line',
        source: 'alptopo-detail-roads',
        minzoom: 11,
        maxzoom: 14,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadMinorCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.1, 12, 2.5, 13, 3.0, 14, 3.6, 15, 4.2, 17, 5.6]
        }
      },
      {
        id: 'at-road-minor-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadMinorCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.1, 12, 2.5, 13, 3.0, 14, 3.6, 15, 4.2, 17, 5.6]
        }
      },
      {
        id: 'at-road-minor-detail-fill',
        type: 'line',
        source: 'alptopo-detail-roads',
        minzoom: 11,
        maxzoom: 14,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadMinorFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 12, 1.45, 13, 1.8, 14, 2.25, 15, 2.75, 17, 3.9]
        }
      },
      {
        id: 'at-road-minor-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'unclassified', 'residential', 'service']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadMinorFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 12, 1.45, 13, 1.8, 14, 2.25, 15, 2.75, 17, 3.9]
        }
      },

      // Local / connecting roads: tertiary (skripta_v6.py casing #303030 + fill #ffffff, minzoom: 9, 1.5–1.8px at Z10–Z11)
      // Unified across alptopo-detail-roads (Z10..Z14 gap-fill) and native openmaptiles (Z9+) with identical filter & width curve
      {
        id: 'at-road-tertiary-detail-casing',
        type: 'line',
        source: 'alptopo-detail-roads',
        minzoom: 9,
        maxzoom: 14,
        filter: ['==', ['get', 'class'], 'tertiary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.3, 10, 2.7, 11, 3.1, 13, 3.8, 15, 5.0, 17, 6.8]
        }
      },
      {
        id: 'at-road-tertiary-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 9,
        filter: ['==', ['get', 'class'], 'tertiary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.3, 10, 2.7, 11, 3.1, 13, 3.8, 15, 5.0, 17, 6.8]
        }
      },
      {
        id: 'at-road-tertiary-detail-fill',
        type: 'line',
        source: 'alptopo-detail-roads',
        minzoom: 9,
        maxzoom: 14,
        filter: ['==', ['get', 'class'], 'tertiary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.25, 10, 1.5, 11, 1.8, 13, 2.3, 15, 3.4, 17, 4.9]
        }
      },
      {
        id: 'at-road-tertiary-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 9,
        filter: ['==', ['get', 'class'], 'tertiary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.25, 10, 1.5, 11, 1.8, 13, 2.3, 15, 3.4, 17, 4.9]
        }
      },

      // Regional roads: secondary (skripta_v6.py casing #303030 + fill #ffffff, minzoom: 7.5 for crisp Z8+ visibility)
      {
        id: 'at-road-secondary-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 7.5,
        filter: ['==', ['get', 'class'], 'secondary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7.5, 1.8, 9, 2.3, 11, 3.0, 13, 4.0, 15, 5.4, 17, 7.4]
        }
      },
      {
        id: 'at-road-secondary-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 7.5,
        filter: ['==', ['get', 'class'], 'secondary'],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadSecondaryFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7.5, 1.0, 9, 1.35, 11, 1.85, 13, 2.55, 15, 3.7, 17, 5.4]
        }
      },

      // Primary / Trunk / Motorway (skripta_v6.py casing #262626 + fill #d99b38, minzoom: 5.5 for Z6–Z8+ visibility)
      {
        id: 'at-road-primary-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 5.5,
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadPrimaryCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.8, 8, 2.4, 10, 3.2, 12, 4.2, 15, 6.2, 17, 8.6]
        }
      },
      {
        id: 'at-road-primary-fill',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 5.5,
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        layout: { visibility: atVis, 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': P.roadPrimaryFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.0, 8, 1.4, 10, 2.0, 12, 2.75, 15, 4.4, 17, 6.4]
        }
      },

      // Railways
      {
        id: 'at-rail-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]],
        layout: { visibility: atVis },
        paint: {
          'line-color': '#353535',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.4, 14, 2.6]
        }
      },
      {
        id: 'at-rail-dash',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]],
        layout: { visibility: atVis },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 14, 1.5],
          'line-dasharray': [3, 3]
        }
      },

      // ==================== 4. ALPSKA TOPO LABELS (EXACT EXISTING ZOOM TIERS + UPRIGHT NOTO SANS) ====================
      // 4a) 100m Index Contour Elevation Numbers (<= 500 m scale: Z_L >= 13.5 => Z_ML >= 12.5)
      {
        id: 'at-contour-labels',
        type: 'symbol',
        source: 'contours',
        'source-layer': 'contours',
        minzoom: 12.5,
        filter: ['>=', ['get', 'level'], 1],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 320,
          'text-field': ['to-string', ['get', 'ele']],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 9.0, 14.5, 9.6, 16.5, 10.2],
          'text-keep-upright': true,
          'text-max-angle': 30,
          'text-padding': 8
        },
        paint: {
          'text-color': P.contourLabel,
          'text-halo-color': 'rgba(243, 239, 220, 0.88)',
          'text-halo-width': 1.4
        }
      },

      // 4a2) Junction-to-junction road & trail segment distance labels (red m/km text along trails/tracks, Z >= 13)
      {
        id: 'at-road-seg-dist',
        type: 'symbol',
        source: 'alptopo-seg-distances',
        minzoom: 13,
        layout: {
          visibility: atVis,
          'symbol-placement': 'line-center',
          'symbol-sort-key': ['coalesce', ['get', 'sortKey'], 50],
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10.5, 14.5, 11.5, 16, 12.5],
          'text-keep-upright': true,
          'text-rotation-alignment': 'map',
          'text-pitch-alignment': 'viewport',
          'text-max-angle': 35,
          'text-offset': [0, -0.75],
          'text-padding': 18
        },
        paint: {
          'text-color': '#c62828',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.8,
          'text-halo-blur': 0.3
        }
      },

      // 4b) Rivers (<= 2 km scale: Z_ML >= 10.5) & Streams (<= 500 m scale: Z_ML >= 12.6)
      {
        id: 'at-waterway-river-label',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 10.5,
        filter: ['all', ['in', ['get', 'class'], ['literal', ['river', 'canal']]], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 340,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 10.4, 13, 11.4, 16, 12.8],
          'text-keep-upright': true,
          'text-max-angle': 35,
          'text-padding': 10
        },
        paint: { 'text-color': P.textRiver }
      },
      {
        id: 'at-waterway-stream-label',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 12.6,
        filter: ['all', ['==', ['get', 'class'], 'stream'], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 360,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12.6, 9.6, 15, 10.8],
          'text-keep-upright': true,
          'text-max-angle': 35,
          'text-padding': 10
        },
        paint: { 'text-color': P.textStream }
      },

      // 4c) Curved Atlas Labels: Seas & Oceans (Z4–Z10.5 with fade-out Z10–Z11), Native LineString Lakes, Dynamic Point Lakes & Mountain Massifs (Z7.5–Z13)
      {
        id: 'at-atlas-sea',
        type: 'symbol',
        source: 'alptopo-atlas-labels',
        minzoom: 3.5,
        maxzoom: 11.2,
        filter: ['==', ['get', 'atlasKind'], 'sea'],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 180,
          'symbol-sort-key': ['coalesce', ['get', 'sortKey'], 20],
          'text-field': ['coalesce', ['get', 'displayName'], ['get', 'name']],
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11.5, 6, 13.6, 8, 16.0, 10.5, 17.5],
          'text-letter-spacing': ['interpolate', ['linear'], ['zoom'], 4, 0.28, 7, 0.38, 10, 0.48],
          'text-rotation-alignment': 'map',
          'text-pitch-alignment': 'map',
          'text-max-angle': 35,
          'text-keep-upright': true,
          'text-allow-overlap': false,
          'text-padding': 6
        },
        paint: {
          'text-color': '#134E73',
          'text-halo-color': 'rgba(226, 243, 255, 0.76)',
          'text-halo-width': 1.5,
          'text-halo-blur': 0.5,
          'text-opacity': ['interpolate', ['linear'], ['zoom'], 3.8, 0, 4.4, 0.88, 9.8, 0.86, 10.6, 0.35, 11.1, 0]
        }
      },
      {
        id: 'at-atlas-mountain',
        type: 'symbol',
        source: 'alptopo-atlas-labels',
        minzoom: 7.3,
        maxzoom: 13.2,
        filter: [
          'all',
          ['==', ['get', 'atlasKind'], 'mountain'],
          ['!', ['has', 'ele']],
          ['match', ['get', 'mountainType'], ['mountain_range', 'ridge', 'massif'], true, false]
        ],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 260,
          'symbol-sort-key': ['coalesce', ['get', 'sortKey'], 100],
          'text-field': ['get', 'name'],
          'text-transform': 'uppercase',
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 7.5, 10.8, 9.0, 12.6, 11.0, 14.4, 12.5, 15.2],
          'text-letter-spacing': ['interpolate', ['linear'], ['zoom'], 7.5, 0.35, 9.5, 0.46, 11.5, 0.56],
          'text-rotation-alignment': 'map',
          'text-pitch-alignment': 'map',
          'text-max-angle': 35,
          'text-keep-upright': true,
          'text-allow-overlap': false,
          'text-padding': 8
        },
        paint: {
          'text-color': '#4A3B32',
          'text-halo-color': 'rgba(255, 255, 255, 0.75)',
          'text-halo-width': 1.5,
          'text-halo-blur': 0.4,
          'text-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 0, 8.3, 0.82, 11.5, 0.80, 12.1, 0.52, 12.9, 0]
        }
      },
      {
        id: 'at-water-label',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'water_name',
        minzoom: 7.5,
        maxzoom: 14.8,
        filter: ['all', ['==', ['geometry-type'], 'LineString'], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 360,
          'symbol-sort-key': 30,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11.0, 10.5, 12.6, 13, 14.0, 14.5, 14.6],
          'text-letter-spacing': ['interpolate', ['linear'], ['zoom'], 8, 0.26, 11, 0.34, 13.5, 0.40],
          'text-rotation-alignment': 'map',
          'text-pitch-alignment': 'map',
          'text-max-angle': 35,
          'text-keep-upright': true,
          'text-allow-overlap': false,
          'text-padding': 14
        },
        paint: {
          'text-color': '#1B5E8A',
          'text-halo-color': 'rgba(244, 250, 255, 0.78)',
          'text-halo-width': 1.4,
          'text-halo-blur': 0.4,
          'text-opacity': ['interpolate', ['linear'], ['zoom'], 7.8, 0, 8.4, 0.90, 13.0, 0.88, 13.9, 0.42, 14.7, 0]
        }
      },
      {
        id: 'at-atlas-lake-large',
        type: 'symbol',
        source: 'alptopo-atlas-labels',
        minzoom: 7.8,
        maxzoom: 14.0,
        filter: ['all', ['==', ['get', 'atlasKind'], 'lake'], ['match', ['get', 'sizeTier'], ['large', 'medium'], true, false]],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 360,
          'symbol-sort-key': ['coalesce', ['get', 'sortKey'], 35],
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11.0, 10.5, 12.6, 13, 13.8],
          'text-letter-spacing': ['interpolate', ['linear'], ['zoom'], 8, 0.26, 11, 0.34, 13, 0.40],
          'text-rotation-alignment': 'map',
          'text-pitch-alignment': 'map',
          'text-max-angle': 35,
          'text-keep-upright': true,
          'text-allow-overlap': false,
          'text-padding': 14
        },
        paint: {
          'text-color': '#1B5E8A',
          'text-halo-color': 'rgba(244, 250, 255, 0.78)',
          'text-halo-width': 1.4,
          'text-halo-blur': 0.4,
          'text-opacity': ['interpolate', ['linear'], ['zoom'], 8.0, 0, 8.6, 0.90, 12.4, 0.86, 13.0, 0.38, 13.7, 0]
        }
      },
      {
        id: 'at-atlas-lake-small',
        type: 'symbol',
        source: 'alptopo-atlas-labels',
        minzoom: 10.8,
        maxzoom: 14.8,
        filter: ['all', ['==', ['get', 'atlasKind'], 'lake'], ['==', ['get', 'sizeTier'], 'small']],
        layout: {
          visibility: atVis,
          'symbol-placement': 'line',
          'symbol-spacing': 320,
          'symbol-sort-key': ['coalesce', ['get', 'sortKey'], 65],
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10.6, 13, 12.0, 14.5, 12.8],
          'text-letter-spacing': ['interpolate', ['linear'], ['zoom'], 11, 0.25, 13.5, 0.34],
          'text-rotation-alignment': 'map',
          'text-pitch-alignment': 'map',
          'text-max-angle': 35,
          'text-keep-upright': true,
          'text-allow-overlap': false,
          'text-padding': 12
        },
        paint: {
          'text-color': '#1B5E8A',
          'text-halo-color': 'rgba(244, 250, 255, 0.78)',
          'text-halo-width': 1.3,
          'text-halo-blur': 0.4,
          'text-opacity': ['interpolate', ['linear'], ['zoom'], 11.0, 0, 11.5, 0.88, 13.6, 0.84, 14.2, 0.36, 14.7, 0]
        }
      },

      // 4d) Localities (<= 200 m scale: Z_ML >= 13.8)
      {
        id: 'at-place-locality',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 13.8,
        filter: ['all', ['in', ['get', 'class'], ['literal', ['locality', 'isolated_dwelling']]], hasNameExpr],
        layout: {
          visibility: atVis,
          'text-field': nameExpr,
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13.8, 10.4, 16, 11.4],
          'text-max-width': 9,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 8
        },
        paint: { 'text-color': P.textLocality }
      },

      // 4e) Secondary POIs (visible from ~1 km scale: Z_ML >= 12 via alptopo-detail-pois, handing off seamlessly to openmaptiles at Z14)
      {
        id: 'at-poi-detail-minor',
        type: 'symbol',
        source: 'alptopo-detail-pois',
        minzoom: 12,
        maxzoom: 14,
        filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMedClasses]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': poiMinorSortKeyExpr,
          'icon-image': poiIconExpr,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.68, 14, 0.85],
          'icon-padding': 2,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9.8, 14, 10.6],
          'text-offset': [0, 1.4],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-optional': true,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 4
        },
        paint: { 'text-color': poiTextColorExpr }
      },
      {
        id: 'at-poi-minor',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'poi',
        minzoom: 14,
        filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMedClasses]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': poiMinorSortKeyExpr,
          'icon-image': poiIconExpr,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.85, 16, 0.98],
          'icon-padding': 2,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.6, 16, 11.4],
          'text-offset': [0, 1.4],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-optional': true,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 4
        },
        paint: { 'text-color': poiTextColorExpr }
      },

      // 4f) Major Hiking POIs (huts, shelters, springs, viewpoints, camps, guideposts — visible from ~1 km scale: Z_ML >= 12)
      {
        id: 'at-poi-detail-major',
        type: 'symbol',
        source: 'alptopo-detail-pois',
        minzoom: 12,
        maxzoom: 14,
        filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMajorClasses]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': poiMajorSortKeyExpr,
          'icon-image': poiIconExpr,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.72, 14, 0.90],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.2, 14, 11.2],
          'text-offset': [0, 1.55],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-optional': true,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 3
        },
        paint: { 'text-color': poiTextColorExpr }
      },
      {
        id: 'at-poi-major',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'poi',
        minzoom: 14,
        filter: ['in', ['coalesce', ['get', 'subclass'], ['get', 'class'], ''], ['literal', poiMajorClasses]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': poiMajorSortKeyExpr,
          'icon-image': poiIconExpr,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.90, 16, 1.05],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11.2, 16, 12.0],
          'text-offset': [0, 1.55],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-optional': true,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 3
        },
        paint: { 'text-color': poiTextColorExpr }
      },

      // 4g) Hamlets & Suburbs (<= 1 km scale: Z_ML >= 11.6)
      {
        id: 'at-place-hamlet',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 11.6,
        filter: ['all', ['in', ['get', 'class'], ['literal', ['hamlet', 'suburb']]], hasNameExpr],
        layout: {
          visibility: atVis,
          'icon-image': 'at-hamlet-dot',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 11.6, 0.85, 15, 1.05],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11.6, 11.4, 14, 12.8, 17, 14.0],
          'text-offset': [0, 0.72],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 10
        },
        paint: { 'text-color': P.textHamlet }
      },

      // 4h) Mountain Peaks — All peaks visible by ~1 km scale (Z_ML >= 12), prominent summits even earlier, ~1.8x crisp 2x icons
      // Tier 3 (<= 1 km: Z_ML >= 12): all remaining named peaks & spot elevations
      {
        id: 'at-peak-tier3',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'mountain_peak',
        minzoom: 12,
        filter: ['all', ['<', peakEleNum, 850], ['any', hasNameExpr, ['>', peakEleNum, 0]]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['-', 10000, peakEleNum],
          'icon-image': 'at-peak-2',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.70, 14, 0.84, 16, 0.96],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': peakLabelExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.6, 15, 11.8, 17, 12.4],
          'text-offset': [0, 1.05],
          'text-anchor': 'top',
          'text-max-width': 8,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 4
        },
        paint: { 'text-color': P.textPeak }
      },
      // Tier 2 (<= 1.2 km: Z_ML >= 11.6): prominent named peaks 850–1199 m
      {
        id: 'at-peak-tier2',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'mountain_peak',
        minzoom: 11.6,
        filter: ['all', hasNameExpr, ['>=', peakEleNum, 850], ['<', peakEleNum, 1200]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['-', 10000, peakEleNum],
          'icon-image': 'at-peak-2',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 11.6, 0.72, 12, 0.76, 14, 0.90, 16, 1.02],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': peakLabelExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11.6, 10.6, 14, 11.6, 17, 12.6],
          'text-offset': [0, 1.05],
          'text-anchor': 'top',
          'text-max-width': 8,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 4
        },
        paint: { 'text-color': P.textPeak }
      },
      // Tier 1 (<= 2 km: Z_ML >= 10.5): dominant named summits >= 1200 m
      {
        id: 'at-peak-tier1',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'mountain_peak',
        minzoom: 10.5,
        filter: ['all', hasNameExpr, ['>=', peakEleNum, 1200]],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['-', 10000, peakEleNum],
          'icon-image': 'at-peak-1',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.68, 12, 0.78, 14, 0.92, 16, 1.05],
          'icon-padding': 1,
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': peakLabelExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 11.2, 13, 12.2, 16, 13.4],
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 5
        },
        paint: { 'text-color': P.textPeak }
      },

      // 4i) Villages (<= 5 km scale: Z_ML >= 9.5)
      {
        id: 'at-place-village',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 9.5,
        filter: ['all', ['==', ['get', 'class'], 'village'], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['to-number', ['get', 'rank'], 50],
          'icon-image': 'at-village-dot',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 9.5, 0.85, 14, 1.1],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 12.0, 12, 13.4, 15, 15.0, 17, 16.0],
          'text-offset': [0, 0.78],
          'text-anchor': 'top',
          'text-max-width': 9,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 14
        },
        paint: { 'text-color': P.textVillage }
      },

      // 4j) Towns (major rank <= 8 at <= 10 km: Z_ML >= 8.5; all towns at <= 5 km: Z_ML >= 9.5)
      {
        id: 'at-place-town-all',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 9.5,
        filter: ['all', ['==', ['get', 'class'], 'town'], ['>', ['to-number', ['get', 'rank'], 50], 8], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['to-number', ['get', 'rank'], 30],
          'icon-image': 'at-town-dot',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 9.5, 0.9, 14, 1.15],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 14.2, 12, 16.0, 15, 17.8, 17, 19.0],
          'text-offset': [0, 0.85],
          'text-anchor': 'top',
          'text-max-width': 10,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 14
        },
        paint: { 'text-color': P.textTown }
      },
      {
        id: 'at-place-town-major',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 8.5,
        filter: ['all', ['==', ['get', 'class'], 'town'], ['<=', ['to-number', ['get', 'rank'], 50], 8], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['to-number', ['get', 'rank'], 10],
          'icon-image': 'at-town-dot',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 8.5, 0.88, 13, 1.12],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 8.5, 14.0, 11, 15.6, 14, 17.4, 17, 19.0],
          'text-offset': [0, 0.85],
          'text-anchor': 'top',
          'text-max-width': 10,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 14
        },
        paint: { 'text-color': P.textTown }
      },

      // 4k) Cities (highest settlement priority at every zoom)
      {
        id: 'at-place-city',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 4,
        filter: ['all', ['==', ['get', 'class'], 'city'], hasNameExpr],
        layout: {
          visibility: atVis,
          'symbol-sort-key': ['to-number', ['get', 'rank'], 5],
          'icon-image': 'at-city-dot',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.85, 10, 1.05, 15, 1.2],
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'text-field': nameExpr,
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 5, 14.8, 9, 17.2, 13, 19.6, 17, 21.8],
          'text-offset': [0, 0.92],
          'text-anchor': 'top',
          'text-max-width': 10,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 14
        },
        paint: { 'text-color': P.textCity }
      },

      // 4l) Countries (>= 20 km scale: Z_ML <= 8.5)
      {
        id: 'at-place-country',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 2,
        maxzoom: 8.5,
        filter: ['all', ['==', ['get', 'class'], 'country'], hasNameExpr],
        layout: {
          visibility: atVis,
          'text-field': ['upcase', nameExpr],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 13.5, 6, 14.8, 8, 16.0],
          'text-letter-spacing': 0.14,
          'text-rotation-alignment': 'viewport',
          'text-pitch-alignment': 'viewport',
          'text-padding': 20
        },
        paint: { 'text-color': P.textCountry }
      },

      // ==================== 5. WAYMARKED HIKING TRAILS OVERLAY ====================
      {
        id: 'overlay-trails-layer',
        type: 'raster',
        source: 'overlay-trails',
        layout: { visibility: trailsOn ? 'visible' : 'none' },
        paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 }
      },

      // ==================== 6. INTERACTIVE VECTOR OVERLAYS (Routes, Tracks, Ruler, Circles) ====================
      {
        id: 'hike-ov-fill',
        type: 'fill',
        source: 'hike-overlays',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: {
          'fill-color': ['coalesce', ['get', 'fillColor'], ['get', 'color'], '#3388ff'],
          'fill-opacity': ['coalesce', ['get', 'fillOpacity'], 0.2]
        }
      },
      {
        id: 'hike-ov-poly-outline',
        type: 'line',
        source: 'hike-overlays',
        filter: ['==', ['geometry-type'], 'Polygon'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#3388ff'],
          'line-width': ['coalesce', ['get', 'weight'], 2],
          'line-opacity': ['coalesce', ['get', 'opacity'], 0.9]
        }
      },
      {
        id: 'hike-ov-line-solid',
        type: 'line',
        source: 'hike-overlays',
        filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'dashed'], true]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#3388ff'],
          'line-width': ['coalesce', ['get', 'weight'], 3],
          'line-opacity': ['coalesce', ['get', 'opacity'], 0.95]
        }
      },
      {
        id: 'hike-ov-line-dashed',
        type: 'line',
        source: 'hike-overlays',
        filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'dashed'], true]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#3388ff'],
          'line-width': ['coalesce', ['get', 'weight'], 3],
          'line-opacity': ['coalesce', ['get', 'opacity'], 0.95],
          'line-dasharray': [2.2, 2.0]
        }
      },
      {
        id: 'hike-ov-circle',
        type: 'circle',
        source: 'hike-overlays',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': ['coalesce', ['get', 'radius'], 6],
          'circle-color': ['coalesce', ['get', 'fillColor'], ['get', 'color'], '#e8710a'],
          'circle-opacity': ['coalesce', ['get', 'fillOpacity'], 1],
          'circle-stroke-color': ['coalesce', ['get', 'color'], '#ffffff'],
          'circle-stroke-width': ['coalesce', ['get', 'weight'], 2],
          'circle-stroke-opacity': ['coalesce', ['get', 'opacity'], 1]
        }
      },

      // ==================== 7. DEDICATED GEODETIC RADIUS LAYERS (2D & 3D terrain draped) ====================
      {
        id: 'hike-radius-fill',
        type: 'fill',
        source: 'hike-radius',
        filter: ['==', ['get', 'kind'], 'outer'],
        paint: {
          'fill-color': '#f97316',
          'fill-opacity': 0.11
        }
      },
      {
        id: 'hike-radius-half',
        type: 'line',
        source: 'hike-radius',
        filter: ['==', ['get', 'kind'], 'half'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f97316',
          'line-width': 1.4,
          'line-opacity': 0.65,
          'line-dasharray': [4, 4]
        }
      },
      {
        id: 'hike-radius-casing',
        type: 'line',
        source: 'hike-radius',
        filter: ['==', ['get', 'kind'], 'outer'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': 'rgba(12, 16, 14, 0.62)',
          'line-width': 4.6,
          'line-opacity': 0.85
        }
      },
      {
        id: 'hike-radius-line',
        type: 'line',
        source: 'hike-radius',
        filter: ['==', ['get', 'kind'], 'outer'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f97316',
          'line-width': 2.5,
          'line-opacity': 0.96
        }
      },
      {
        id: 'hike-radius-spoke-casing',
        type: 'line',
        source: 'hike-radius',
        filter: ['==', ['get', 'kind'], 'spoke'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': 'rgba(20, 22, 24, 0.68)',
          'line-width': 5.0
        }
      },
      {
        id: 'hike-radius-spoke',
        type: 'line',
        source: 'hike-radius',
        filter: ['==', ['get', 'kind'], 'spoke'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f97316',
          'line-width': 2.6
        }
      },
      {
        id: 'hike-radius-points',
        type: 'circle',
        source: 'hike-radius',
        filter: ['in', ['get', 'kind'], ['literal', ['center', 'edge']]],
        paint: {
          'circle-radius': ['match', ['get', 'kind'], 'center', 6, 5.5],
          'circle-color': ['match', ['get', 'kind'], 'center', '#1a73e8', '#f97316'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.2
        }
      }
    ];

    return {
      version: 8,
      name: 'ViaPeak — Alpska Topo GPU',
      glyphs: glyphsUrl,
      sky: getTerrain3dSkySpec(opts.themeId || 'day'),
      sources,
      layers
    };
  }

  /**
   * Resolves automatic 3D DEM terrain activation/deactivation from live camera pitch.
   * Hysteresis:
   * - pitch > 10° -> enable 3D terrain & sky (avoids false activation during normal pinch-zoom)
   * - pitch < 3°  -> disable 3D terrain, and snap pitch cleanly to 0° once the gesture settles
   * - 3°..10°     -> preserve current state without flickering
   */
  function resolvePitchTerrainAction(pitchDeg, isTerrainActive, isGestureActive = false, opts = {}) {
    const p = Math.max(0, Number(pitchDeg) || 0);
    const active = !!isTerrainActive;
    const dragging = !!isGestureActive;
    const enableAt = opts.enablePitch != null ? Number(opts.enablePitch) : 10;
    const disableAt = opts.disablePitch != null ? Number(opts.disablePitch) : 3;

    if (p > enableAt) {
      return {
        enableTerrain: !active,
        disableTerrain: false,
        snapToZero: false,
        nextActive: true
      };
    }
    if (p < disableAt) {
      return {
        enableTerrain: false,
        disableTerrain: active,
        snapToZero: !dragging && p > 0,
        nextActive: false
      };
    }
    return {
      enableTerrain: false,
      disableTerrain: false,
      snapToZero: false,
      nextActive: active
    };
  }

  /**
   * Computes next MapLibre pitch from vertical middle-mouse drag delta (curY - prevY).
   * Dragging mouse UP (deltaY < 0) smoothly increases pitch toward maxPitch (default 70°);
   * dragging mouse DOWN (deltaY > 0) smoothly decreases pitch toward 0°.
   */
  function calcMiddleMousePitch(currentPitch, deltaY, opts = {}) {
    const cur = Math.max(0, Number(currentPitch) || 0);
    const dy = Number(deltaY) || 0;
    const maxPitch = opts.maxPitch != null ? Number(opts.maxPitch) : 70;
    const sensitivity = opts.sensitivity != null ? Number(opts.sensitivity) : 0.32;
    const next = cur - dy * sensitivity;
    return Math.max(0, Math.min(maxPitch, next));
  }

  /**
   * Computes simultaneous MapLibre bearing and pitch from middle-mouse drag deltas.
   * Horizontal drag (deltaX) smoothly rotates bearing (startBearing + deltaX * bearingSensitivity);
   * vertical drag (deltaY) smoothly adjusts pitch within [0, maxPitch].
   */
  function calcMiddleMouseCamera(baseBearing, basePitch, deltaX, deltaY, opts = {}) {
    const startBearing = Number(baseBearing) || 0;
    const dx = Number(deltaX) || 0;
    const bearingSens = opts.bearingSensitivity != null ? Number(opts.bearingSensitivity) : 0.35;
    const rawBearing = startBearing + dx * bearingSens;
    const bearing = normAngle180(rawBearing);
    const pitch = calcMiddleMousePitch(basePitch, deltaY, {
      maxPitch: opts.maxPitch != null ? opts.maxPitch : 70,
      sensitivity: opts.pitchSensitivity != null ? opts.pitchSensitivity : 0.32
    });
    return { bearing, pitch };
  }

  /**
   * Computes the compass needle SVG rotation (degrees) for a given map bearing.
   * When map bearing is +60° (clockwise), North points -60° (counterclockwise).
   */
  function calcNorthNeedleDeg(bearing) {
    const b = Number(bearing) || 0;
    const deg = normAngle180(-b);
    return Math.abs(deg) < 0.05 ? 0 : deg;
  }

  /**
   * Computes the strictly bearing-only state transition when the user clicks the North/Compass button.
   * Preserves center, zoom, pitch, locLock, and follow untouched; disables compass heading-up rotation (mapRot).
   */
  function computeNorthAlignState(state = {}, opts = {}) {
    const duration = opts.duration != null ? Math.max(0, Number(opts.duration)) : 300;
    return {
      easeToOpts: { bearing: 0, duration },
      nextMapRot: false,
      nextLocLock: !!(state && state.locLock),
      nextFollow: !!(state && state.follow),
      needleDeg: 0
    };
  }

  /**
   * Resolves the initial base layer ID on startup.
   * Always defaults to 'alptopo' (Alpska Topo) and falls back to 'alptopo' if legacy
   * OpenTopoMap ('topo' or legacy hike_lay_idx === '0') was previously stored.
   */
  function resolveInitialBaseLayerId(savedLayId, savedLegacyIdx, visibleIds = ['alptopo', 'vec', 'street', 'sat']) {
    const allowed = Array.isArray(visibleIds) && visibleIds.length ? visibleIds : ['alptopo'];
    const fallback = allowed.includes('alptopo') ? 'alptopo' : allowed[0];

    const idStr = typeof savedLayId === 'string' ? savedLayId.trim().toLowerCase() : '';
    if (idStr) {
      if (idStr === 'topo') return fallback;
      if (allowed.includes(idStr)) return idStr;
      return fallback;
    }

    if (savedLegacyIdx != null && String(savedLegacyIdx).trim() !== '') {
      const idx = parseInt(String(savedLegacyIdx), 10);
      const legacyMap = ['topo', 'vec', 'street', 'sat', 'alptopo'];
      if (Number.isFinite(idx) && idx >= 0 && idx < legacyMap.length) {
        const mapped = legacyMap[idx];
        if (mapped !== 'topo' && allowed.includes(mapped)) return mapped;
      }
    }

    return fallback;
  }

  /**
   * Computes camera padding and transition mode ('jumpTo' vs 'easeTo') for GPS follow.
   * Locks the user location arrow strictly in the lower third via fixed top padding
   * (`Math.round(viewportHeight * 0.35)`), and uses instant `jumpTo` on routine GPS
   * ticks / active navigation / heading-up so overlapping `easeTo` animations and
   * 60 FPS compass bearing updates never collide or cause the arrow to drift/bounce.
   */
  function computeGpsFollowCameraAction(opts = {}) {
    const calOn = !!(opts && opts.calOn);
    const viewportH = Math.max(200, Number(opts && opts.viewportHeight) || 800);
    const topPad = calOn ? 0 : Math.round(viewportH * 0.35);
    const padding = { top: topPad, bottom: 0, left: 0, right: 0 };
    const animateRequested = !!(opts && opts.animateRequested);
    const isGpsTick = !!(opts && opts.isGpsTick);
    const navActive = !!(opts && opts.navActive);
    const headingUp = !!(opts && opts.headingUp);
    const movedM = Number.isFinite(Number(opts && opts.movedM)) ? Number(opts.movedM) : 0;
    const curPadTop = Number.isFinite(Number(opts && opts.currentPaddingTop)) ? Number(opts.currentPaddingTop) : 0;
    const alreadyPadded = Math.abs(curPadTop - topPad) <= 2;

    let mode = animateRequested ? 'easeTo' : 'jumpTo';
    if (calOn) {
      mode = animateRequested ? 'easeTo' : 'jumpTo';
    } else if (isGpsTick) {
      // Routine GPS follow ticks use jumpTo so the red arrow stays rock-solid in the lower third
      if (!animateRequested || navActive || headingUp || movedM <= 120 || alreadyPadded) {
        mode = 'jumpTo';
      }
    }

    return {
      padding,
      mode,
      cancelPrev: true
    };
  }

  /**
   * Maps marker options onto a clean, low MapLibre DOM z-index band so that:
   * - Regular map markers: 5
   * - Emphasized / snapped markers: 8
   * - User location marker (red GPS arrow): 10
   * - Map tooltips & `.maplibregl-popup`: 30 (strictly ABOVE user location marker)
   * - App info cards (`#ip`, `#nav`, `#sheet`): >= 1050 (strictly ABOVE everything on `#map`)
   */
  function calcBridgeMarkerZIndex(opts = {}) {
    if (opts && opts.isTooltip) return 30;
    const off = Number(opts && opts.zIndexOffset) || 0;
    if ((opts && opts.isUserLocation) || off >= 900) return 10;
    if (off > 0) return 8;
    return 5;
  }

  /**
   * Computes an exact spherical geodetic circle ring of `steps` segments (default 64)
   * around `{ lat, lng }` with radius `radiusM` in meters.
   * Returns a closed array of `[lng, lat]` GeoJSON coordinates (length = `steps + 1`).
   */
  function buildGeodeticCircleRing(center, radiusM, steps = 64) {
    const lat = Number(center && center.lat);
    const lng = Number(center && center.lng);
    const r = Math.max(0, Number(radiusM) || 0);
    const n = Math.max(12, Math.min(256, Math.round(Number(steps) || 64)));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || r <= 0) return [];
    const ring = [];
    for (let i = 0; i < n; i++) {
      const brgDeg = (i / n) * 360;
      const pt = destinationPoint(lat, lng, r, brgDeg);
      ring.push([+pt.lng.toFixed(7), +pt.lat.toFixed(7)]);
    }
    ring.push([ring[0][0], ring[0][1]]);
    return ring;
  }

  /**
   * Builds a native MapLibre GeoJSON FeatureCollection for the Radius circle tool:
   * - `kind: 'outer'`: 64-point geodetic Polygon for translucent fill + crisp perimeter line
   * - `kind: 'half'`:  64-point geodetic LineString at 50% radius for dashed reference ring
   * - `kind: 'spoke'`: optional center -> edge bearing LineString
   * - `kind: 'center'` & optional `kind: 'edge'`: anchor Point markers
   */
  function buildRadiusGeoJson(center, radiusM, opts = {}) {
    const empty = { type: 'FeatureCollection', features: [] };
    if (!center) return empty;
    const lat = Number(center.lat);
    const lng = Number(center.lng);
    const r = Math.max(0, Number(radiusM) || 0);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || r <= 0) return empty;
    const steps = Math.max(12, Math.min(256, Math.round(Number(opts.steps) || 64)));
    const outerRing = buildGeodeticCircleRing({ lat, lng }, r, steps);
    if (outerRing.length < 4) return empty;

    const features = [
      {
        type: 'Feature',
        properties: { kind: 'outer', radiusM: r },
        geometry: { type: 'Polygon', coordinates: [outerRing] }
      }
    ];

    if (opts.includeHalf !== false && r >= 20) {
      const halfRing = buildGeodeticCircleRing({ lat, lng }, r * 0.5, steps);
      if (halfRing.length >= 4) {
        features.push({
          type: 'Feature',
          properties: { kind: 'half', radiusM: r * 0.5 },
          geometry: { type: 'LineString', coordinates: halfRing }
        });
      }
    }

    const edge = opts && opts.edge;
    if (edge && Number.isFinite(Number(edge.lat)) && Number.isFinite(Number(edge.lng))) {
      const eLat = Number(edge.lat), eLng = Number(edge.lng);
      features.push({
        type: 'Feature',
        properties: { kind: 'spoke', radiusM: r },
        geometry: { type: 'LineString', coordinates: [[lng, lat], [eLng, eLat]] }
      });
      features.push({
        type: 'Feature',
        properties: { kind: 'edge' },
        geometry: { type: 'Point', coordinates: [eLng, eLat] }
      });
    }

    features.push({
      type: 'Feature',
      properties: { kind: 'center' },
      geometry: { type: 'Point', coordinates: [lng, lat] }
    });

    return { type: 'FeatureCollection', features };
  }

  /**
   * Returns true ONLY when the user explicitly opted into Glove Mode ('0' in localStorage).
   * Prevents accidental Glove Mode activation or startup flash when unset or in Touch Mode ('1').
   */
  function resolveInitialGloveMode(savedTouchVal) {
    return String(savedTouchVal ?? '') === '0';
  }

  /**
   * Pure visibility/text state machine for the main-screen "Poravnaj kompas" pill (#calPill).
   * Respects both permanent ("Ne prikazuj ponovo") and current-session dismissals.
   */
  function computeCompassPillState(opts = {}) {
    const mapRot = Boolean(opts.mapRot);
    const calOn = Boolean(opts.calOn);
    const calDone = Boolean(opts.calDone);
    const dismissedPermanently = Boolean(opts.dismissedPermanently);
    const dismissedSession = Boolean(opts.dismissedSession);
    if (!mapRot || calOn || dismissedPermanently || dismissedSession) {
      return { visible: false, warn: false, text: '' };
    }
    const driftDeg = opts.driftDeg != null && Number.isFinite(Number(opts.driftDeg))
      ? Number(opts.driftDeg)
      : null;
    const sensAcc = opts.sensAcc != null && Number.isFinite(Number(opts.sensAcc))
      ? Number(opts.sensAcc)
      : null;
    const badAcc = !calDone && sensAcc != null && (sensAcc < 0 || sensAcc > 35);
    if (driftDeg != null) {
      const r = Math.round(driftDeg);
      const signed = (r > 0 ? '+' : '') + r + '°';
      return { visible: true, warn: true, text: 'Poravnaj kompas · skrenuto ' + signed };
    }
    if (badAcc) {
      return { visible: true, warn: true, text: 'Poravnaj kompas' };
    }
    if (calDone) {
      return { visible: true, warn: false, text: 'Poravnano' };
    }
    return { visible: false, warn: false, text: '' };
  }

  /**
   * Pure 4-state resolver for the unified smart GPS/Compass navigation button (#tLocBtn):
   * - State A ('free-rot'):       !gpsFollow && Math.abs(normBearing) > 2  -> white + live rotating compass needle
   * - State B ('free-north'):     !gpsFollow && Math.abs(normBearing) <= 2 -> white + GPS crosshair
   * - State C ('follow-north'):   gpsFollow && !headingUp                  -> green + white GPS crosshair
   * - State D ('follow-heading'): gpsFollow && headingUp                   -> green + white/red compass icon
   */
  function resolveSmartNavButtonState(opts = {}) {
    const gpsFollow = !!(opts && (opts.locLock || opts.follow));
    const headingUp = !!(opts && opts.mapRot);
    const threshold = opts && opts.bearingThreshold != null ? Math.max(0, Number(opts.bearingThreshold)) : 2;
    const normBearing = normAngle180(Number(opts && opts.bearing) || 0);
    const isRotated = Math.abs(normBearing) > threshold;
    const needleDeg = calcNorthNeedleDeg(normBearing);

    if (!gpsFollow) {
      if (isRotated) {
        return {
          state: 'free-rot',
          code: 'A',
          variant: 'white',
          icon: 'compass-needle',
          needleDeg,
          isRotated: true,
          label: 'Poravnaj kartu na sjever'
        };
      }
      return {
        state: 'free-north',
        code: 'B',
        variant: 'white',
        icon: 'gps-target',
        needleDeg: 0,
        isRotated: false,
        label: 'Moja lokacija (centriraj na GPS)'
      };
    }

    if (!headingUp) {
      return {
        state: 'follow-north',
        code: 'C',
        variant: 'green',
        icon: 'gps-target-active',
        needleDeg: 0,
        isRotated: false,
        label: 'GPS praćenje · Sjever gore (dodirni za Kompas)'
      };
    }

    return {
      state: 'follow-heading',
      code: 'D',
      variant: 'green',
      icon: 'compass-active',
      needleDeg,
      isRotated,
      label: 'GPS + Kompas aktivan (dodirni za Sjever gore)'
    };
  }

  /**
   * Pure click transition planner for the unified 4-state smart navigation button (#tLocBtn).
   */
  function computeSmartNavButtonAction(opts = {}) {
    const current = resolveSmartNavButtonState(opts);
    const duration = opts && opts.duration != null ? Math.max(0, Number(opts.duration)) : 300;

    if (current.state === 'free-rot') {
      return {
        fromState: 'free-rot',
        action: 'align-north-only',
        nextLocLock: false,
        nextFollow: false,
        nextMapRot: false,
        centerOnUser: false,
        lowerThird: false,
        preservePitch: true,
        easeToOpts: { bearing: 0, duration },
        expectedNextState: 'free-north'
      };
    }

    if (current.state === 'free-north') {
      return {
        fromState: 'free-north',
        action: 'enable-follow-north',
        nextLocLock: true,
        nextFollow: false,
        nextMapRot: false,
        centerOnUser: true,
        lowerThird: true,
        preservePitch: true,
        easeToOpts: null,
        expectedNextState: 'follow-north'
      };
    }

    if (current.state === 'follow-north') {
      return {
        fromState: 'follow-north',
        action: 'enable-heading-up',
        nextLocLock: true,
        nextFollow: false,
        nextMapRot: true,
        centerOnUser: true,
        lowerThird: true,
        preservePitch: true,
        easeToOpts: null,
        expectedNextState: 'follow-heading'
      };
    }

    return {
      fromState: 'follow-heading',
      action: 'disable-heading-up-keep-follow',
      nextLocLock: true,
      nextFollow: false,
      nextMapRot: false,
      centerOnUser: false,
      lowerThird: true,
      preservePitch: true,
      easeToOpts: { bearing: 0, duration },
      expectedNextState: 'follow-north'
    };
  }

  /**
   * Computes the automatic navigation state immediately on map dragstart:
   * disables GPS follow and Heading-Up, resolving immediately to State A (rotated) or State B (north).
   */
  function computeDragStartNavState(bearing, bearingThreshold = 2) {
    return {
      nextLocLock: false,
      nextFollow: false,
      nextMapRot: false,
      buttonState: resolveSmartNavButtonState({
        locLock: false,
        follow: false,
        mapRot: false,
        bearing,
        bearingThreshold
      })
    };
  }

  /**
   * Resolves the initial radius in meters when launching the single-window Radius tool
   * directly without an intermediate keypad sheet.
   */
  function resolveInitialRadiusMeters(savedStr, currentRadiusM) {
    const cur = Number(currentRadiusM);
    if (Number.isFinite(cur) && cur >= 10) {
      return Math.min(500000, Math.max(10, Math.round(cur)));
    }
    const parsed = parseInt(String(savedStr == null ? '' : savedStr).trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 10) {
      return Math.min(500000, Math.max(10, parsed));
    }
    return 500;
  }

  /**
   * Adjusts an active radius in clean human-friendly increments for inline +/- controls.
   */
  function stepRadiusMeters(currentM, dir) {
    const cur = resolveInitialRadiusMeters(null, currentM);
    const sign = dir < 0 ? -1 : 1;
    let step;
    if (sign < 0) {
      step = cur <= 500 ? 50 : (cur <= 2000 ? 100 : (cur <= 10000 ? 500 : 1000));
    } else {
      step = cur < 500 ? 50 : (cur < 2000 ? 100 : (cur < 10000 ? 500 : 1000));
    }
    const next = Math.round((cur + sign * step) / step) * step;
    return Math.min(500000, Math.max(50, next));
  }

  /**
   * Resolves what should happen when the Radius control window is dismissed via
   * outside click, Escape, browser Back (popstate), green confirm button, or red Off button.
   */
  function resolveRadiusPanelDismissAction(opts = {}) {
    const { trigger = 'outside', inputVal = null, currentRadiusM = 500 } = opts;
    if (trigger === 'off') {
      return { closePanel: true, clearCircle: true, applyRadiusM: null, popHistory: true };
    }
    if (trigger === 'confirm') {
      const parsed = parseInt(String(inputVal == null ? '' : inputVal).trim(), 10);
      const valid = Number.isFinite(parsed) && parsed >= 10
        ? Math.min(500000, Math.max(10, parsed))
        : resolveInitialRadiusMeters(null, currentRadiusM);
      return { closePanel: true, clearCircle: false, applyRadiusM: valid, popHistory: true };
    }
    if (trigger === 'popstate') {
      return { closePanel: true, clearCircle: false, applyRadiusM: null, popHistory: false };
    }
    return { closePanel: true, clearCircle: false, applyRadiusM: null, popHistory: true };
  }

  /**
   * Formats sunset / darkness ("Mrak") indicator for the trail navigation banner so it is
   * always visible when astronomical times are valid and cleanly omitted when unavailable.
   */
  function buildTrailNavSunDisplay(opts = {}) {
    const { etaMs, sunsetMs, duskMs, hasFix, fmtHm } = opts;
    const format = typeof fmtHm === 'function'
      ? fmtHm
      : (ms => {
          const d = new Date(ms);
          return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        });
    const hasSs = Number.isFinite(sunsetMs);
    const hasDusk = Number.isFinite(duskMs);
    if (!hasSs && !hasDusk) return { text: '', tone: '' };
    if (hasFix && Number.isFinite(etaMs)) {
      if (hasDusk && etaMs > duskMs) {
        return { text: 'Mrak ' + format(duskMs), tone: 'danger' };
      }
      if (hasSs && etaMs > sunsetMs) {
        return { text: 'Zalazak ' + format(sunsetMs), tone: 'warn' };
      }
    }
    const darkMs = hasDusk ? duskMs : sunsetMs;
    return { text: 'Mrak ' + format(darkMs), tone: 'info' };
  }

  /**
   * Produces non-duplicative labels for the navigation banner (#nav) across active hiking,
   * final-stretch ("finish" turn), and destination arrival ("Stigao si!") states.
   */
  function buildNavDestinationTexts(opts = {}) {
    const {
      atEnd = false,
      isFinishTurn = false,
      hasFix = true,
      routeName = '',
      turnLabel = '',
      turnName = '',
      turnDistText = '',
      remDistText = ''
    } = opts;
    const cleanRoute = String(routeName || '').trim();
    const cleanTurnLabel = String(turnLabel || '').trim();
    const cleanTurnName = String(turnName || '').trim();
    const isGenericCilj = cleanRoute.toLowerCase() === 'cilj';

    if (atEnd) {
      return {
        turnDist: '✓',
        distMain: 'Stigao si!',
        distLbl: '',
        etaSub: '',
        footText: cleanRoute && !isGenericCilj ? cleanRoute : 'Ruta završena'
      };
    }

    const turnDist = isFinishTurn ? 'CILJ' : turnDistText;
    const distLbl = !hasFix ? 'UKUPNO' : (isFinishTurn ? 'PREOSTALO' : 'DO CILJA');
    let footText;
    if (isFinishTurn) {
      footText = cleanRoute && !isGenericCilj ? 'Prati stazu · ' + cleanRoute : 'Prati stazu';
    } else if (cleanTurnLabel) {
      const suffix = cleanTurnName || cleanRoute;
      const dupSuffix = suffix && suffix.toLowerCase() === cleanTurnLabel.toLowerCase();
      footText = (!hasFix && turnDistText)
        ? cleanTurnLabel + ' za ' + turnDistText + (cleanTurnName ? ' · ' + cleanTurnName : '')
        : cleanTurnLabel + (suffix && !dupSuffix ? ' · ' + suffix : '');
    } else {
      footText = cleanRoute ? 'Prati stazu · ' + cleanRoute : 'Prati stazu';
    }

    return {
      turnDist,
      distMain: remDistText,
      distLbl,
      etaSub: null,
      footText
    };
  }

  return {
    ALPTOPO_QGIS_PALETTE,
    ALPTOPO_GLYPHS_REMOTE_URL,
    ALPTOPO_GLYPH_FONTS,
    ALPTOPO_GLYPH_RANGES,
    enumerateAlpTopoGlyphUrls,
    getTerrain3dSkySpec,
    buildAlpTopoMapLibreStyle,
    resolvePitchTerrainAction,
    calcMiddleMousePitch,
    calcMiddleMouseCamera,
    calcNorthNeedleDeg,
    computeNorthAlignState,
    resolveInitialBaseLayerId,
    computeGpsFollowCameraAction,
    calcBridgeMarkerZIndex,
    buildGeodeticCircleRing,
    buildRadiusGeoJson,
    resolveInitialGloveMode,
    computeCompassPillState,
    resolveSmartNavButtonState,
    computeSmartNavButtonAction,
    computeDragStartNavState,
    normAngle180,
    normAngle360,
    shouldRestartGpsWatch,
    getTrailReturnPointer,
    alpTopoHypsometricRgb,
    computeAlpTopoReliefRgba,
    sampleDemBicubic,
    extractDemContours,
    classifyAlpTopoPoi,
    classifyAlpTopoRoad,
    pickVisibleLineLabelAnchor,
    getAlpTopoZoomStyle,
    getAlpTopoContourStyle,
    computeLakeCenterLabel,
    computeFixedLakeAnchor,
    filterAlpTopoPeaksByScale,
    filterAlpTopoPlacesByScale,
    resolveViewportVectorSlots,
    isTerrain3dFreeMode,
    classifyTwoFingerGesture,
    calcTerrain3dExag,
    calcTerrain3dCameraMatrices,
    projectWorldTo3dScreen,
    stepTerrain3dCamera,
    calcTerrain3dLodPlan,
    getTerrain3dLayerStyle,
    dedupeViewportFeatures,
    computeCompassCalibrationOffset,
    applyCompassHeading,
    calcDeviceOrientationHeading,
    calcSunPosition,
    calcMoonPosition,
    calcPolarisPosition,
    getSkyCalibrationOptions,
    APP_THEMES,
    resolveAppTheme,
    nextAppTheme,
    ROUTE_PROFILES,
    BALKAN_MOUNTAINS,
    BALKAN_PEAKS,
    decodeTerrariumElev,
    latLngToTilePx,
    decodeMvtMountainPeaks,
    decodeMvtVectorTile,
    WORLD_OFFLINE_CONTINENTS,
    WORLD_OFFLINE_CATALOG,
    detectCountryAtPoint,
    enumerateBboxTiles,
    enumerateBboxTilesWithHalo,
    planCountryOfflineDownload,
    ALPTOPO_DEM_SOURCE,
    ALPTOPO_VEC_SOURCE,
    makeCanonicalTileCacheKey,
    parseCanonicalTileCacheKey,
    isValidCachedTilePayload,
    makeRenderedTileCacheKey,
    resolveTileLoadStrategy,
    createCancellableFetchPool,
    computeRotatedViewportPixelBounds,
    ALPTOPO_OFFLINE_PRESETS,
    WORLD_COUNTRY_REGIONS,
    getCountryRegions,
    findAlpTopoItem,
    searchAlpTopoCatalog,
    planAlpTopoCountryDownload,
    extractFontAssetUrlsFromCss,
    createAdaptiveDownloadController,
    formatEtaShort,
    calcDownloadRateAndEta,
    computeTopoRegionTileKeys,
    computeDeletableTopoTileKeys,
    calcHorizonZoomFov,
    stepHorizonZoom,
    computeFrameSelectionBounds,
    calcHorizonSamplingSpec,
    calcHorizonElevationAngle,
    shadeHorizonTerrainPixel,
    extractHorizonRidgeChains,
    computeHorizonProfile,
    sampleHorizonRidgeAngle,
    checkHorizonVisibility,
    projectHorizonTargets,
    calcHorizonPitchRange,
    calcHorizonViewReachM,
    layoutHorizonLabels,
    formatHorizonTargetDetails,
    buildHorizonVisibleList,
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
    normalizeTurnLanes,
    selectActiveLaneGuidance,
    shouldHideCarNavStatusStrip,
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
    getTouchOkButtonState,
    getTouchActionButtonState,
    getTouchToolButtonState,
    calcRotatedCrossPoint,
    resolveFrozenMenuPoint,
    resolveQuickCatToggle,
    SEARCH_QUICK_CATS,
    CAR_AUTO_ZOOM_PAUSE_MS,
    CAR_SNAP_IN_M,
    CAR_SNAP_OUT_M,
    CAR_BEARING_LOCK_SPEED_MPS,
    shortestAngleDelta,
    lerpAngleDeg,
    computeInitialCarNavHeading,
    resolveCarNavViewModeConfig,
    computeCarNavPadding,
    snapCarToRoute,
    createCarNavInterpolator,
    pushCarNavGpsTarget,
    setCarNavInterpolatorTargets,
    stepCarNavInterpolator,
    calcCarSpeedZoomTarget,
    stepCarAutoZoom,
    getCategorySearchPlan,
    resolveSearchRefPoint,
    buildSearchDedupKey,
    parseCoordinateQuery,
    parseSafeSearchCoord,
    parseGeoJsonLonLat,
    isEditDistanceOne,
    scoreSearchResult,
    rankAndDedupeSearchResults,
    shouldRunComboAnchorSearch,
    destinationPoint,
    buildProtractorSpec,
    calcHeadingRayGeometry,
    resolveNavTurns,
    getNavSoundPattern,
    WEATHER_MODELS,
    aggregateWeatherHour,
    stepGloveWeatherNav,
    formatWeatherPlaceName,
    decodePolyline6,
    buildValhallaRequest,
    snapRoundaboutAngle,
    calcRoundaboutExitAngle,
    buildRoundaboutIconSpec,
    parseValhallaTurns,
    extractRouteCorridorLabel,
    rankRouteAlternatives,
    parseTravelPlace,
    shouldPollTravelPlace,
    evaluateTravelPlaceChange,
    formatWeatherSearchResults,
    insertRouteWaypoint,
    sampleDemBSpline,
    extractAlpTopoDetailGeoJson,
    formatSegmentDistanceLabel,
    buildRoadSegmentDistanceLabels,
    computePrincipalAxis2D,
    buildCurvedAtlasArc,
    isValidAtlasMountainRangeFeature,
    extractAlpTopoAtlasTile,
    buildAtlasCurvedLabelsGeoJson,
    resolveInitialRadiusMeters,
    stepRadiusMeters,
    resolveRadiusPanelDismissAction,
    buildTrailNavSunDisplay,
    buildNavDestinationTexts
  };
});





