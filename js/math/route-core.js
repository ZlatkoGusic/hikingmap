// ViaPeak — Route profiles, ETA, recording timer, direct segments & GPX export
import { ROUTE_PROFILES } from './constants.js';
import { haversineApproxM } from './geo.js';

export function getRouteProfile(id) {
  return ROUTE_PROFILES.find(p => p.id === id) || ROUTE_PROFILES[0];
}

/**
 * Computes realistic travel duration in ms based on routing profile.
 * - car: uses router duration (seconds) if provided, otherwise 55 km/h fallback.
 * - foot: 4.8 km/h + Naismith climb (600 m/h).
 * - trail: 5.0 km/h + Naismith climb (600 m/h).
 */
export function calcRouteEtaMs(opts) {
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

export function fmtDurationShort(ms) {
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
export function calcRecElapsedMs(rec, nowMs) {
  if (!rec || !rec.t0) return 0;
  const now = nowMs != null ? nowMs : Date.now();
  const pausedMs = Number(rec.pausedMs) || 0;
  const end = rec.paused && rec.pauseAt ? rec.pauseAt : now;
  return Math.max(0, end - rec.t0 - pausedMs);
}

/**
 * Builds a direct straight-line offline fallback segment between two coordinates
 * with accurate Haversine distance and profile-appropriate ETA.
 */
export function buildDirectSegment(a, b, profile) {
  const d = haversineApproxM(a.lat, a.lng, b.lat, b.lng);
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
 * Resolves the starting point when building a route to a target marker.
 * Prefers live GPS fix; falls back to map center only if >= minDistM away from target.
 */
export function resolveRouteOrigin(me, mapCenter, target, minDistM) {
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
export function shouldOfferRouteAlternatives(pointCount) {
  return Number(pointCount) === 2;
}

/**
 * Generates a valid GPX 1.1 XML string for a planned route track.
 */
export function buildRouteGpxXml(name, pts, desc) {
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

export function resolveDefaultRouteProfile(a, b, thresholdM = 25000, savedProfile = null) {
  const saved = typeof savedProfile === 'string' ? savedProfile.trim().toLowerCase() : '';
  if (saved === 'car' || saved === 'foot' || saved === 'trail') return saved;
  if (!a || !b) return 'trail';
  const aLat = Number(a.lat), aLng = Number(a.lng !== undefined ? a.lng : a.lon);
  const bLat = Number(b.lat), bLng = Number(b.lng !== undefined ? b.lng : b.lon);
  if (!Number.isFinite(aLat) || !Number.isFinite(aLng) || !Number.isFinite(bLat) || !Number.isFinite(bLng)) return 'trail';
  const thr = Number.isFinite(Number(thresholdM)) && Number(thresholdM) > 0 ? Number(thresholdM) : 25000;
  return haversineApproxM(aLat, aLng, bLat, bLng) > thr ? 'car' : 'trail';
}

function interpRouteAtFrac(pts, cum, frac) {
  const n = pts.length, total = cum[n - 1];
  if (total <= 0) return { lat: pts[0].lat, lng: pts[0].lng !== undefined ? pts[0].lng : pts[0].lon };
  const target = total * Math.max(0, Math.min(1, frac));
  let j = 0;
  while (j < n - 2 && cum[j + 1] < target) j++;
  const segLen = cum[j + 1] - cum[j];
  const t = segLen > 1e-9 ? Math.max(0, Math.min(1, (target - cum[j]) / segLen)) : 0;
  const p0 = pts[j], p1 = pts[j + 1];
  const p0Lng = p0.lng !== undefined ? p0.lng : p0.lon, p1Lng = p1.lng !== undefined ? p1.lng : p1.lon;
  return { lat: p0.lat + (p1.lat - p0.lat) * t, lng: p0Lng + (p1Lng - p0Lng) * t };
}

function calcBearingDeg(lat1, lng1, lat2, lng2) {
  const toRad = d => (d * Math.PI) / 180;
  const f1 = toRad(lat1), f2 = toRad(lat2), dl = toRad(lng2 - lng1);
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function pickRouteAltBadgePoints(alts) {
  if (!Array.isArray(alts) || !alts.length) return [];
  const candFracs = [];
  for (let f = 0.12; f <= 0.881; f += 0.04) candFracs.push(+f.toFixed(2));
  const fallbackFracs = [0.50, 0.30, 0.70];
  const parsed = alts.map((alt) => {
    const pts = alt && Array.isArray(alt.pts) && alt.pts.length >= 2 ? alt.pts : null;
    if (!pts) return null;
    const cum = new Array(pts.length);
    cum[0] = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      cum[i] = cum[i - 1] + haversineApproxM(a.lat, a.lng !== undefined ? a.lng : a.lon, b.lat, b.lng !== undefined ? b.lng : b.lon);
    }
    const samples = [];
    for (let f = 0.12; f <= 0.881; f += 0.04) samples.push(interpRouteAtFrac(pts, cum, f));
    return { pts, cum, total: cum[cum.length - 1], samples };
  });
  const chosen = [];
  return parsed.map((cur, idx) => {
    if (!cur) return null;
    const fbFrac = fallbackFracs[idx % 3];
    if (parsed.length === 1) { const p = interpRouteAtFrac(cur.pts, cur.cum, 0.50); chosen.push(p); return p; }
    const minBadgeSepM = Math.max(75, cur.total * 0.16);
    let bestPt = interpRouteAtFrac(cur.pts, cur.cum, fbFrac), bestScore = -Infinity;
    for (let c = 0; c < candFracs.length; c++) {
      const f = candFracs[c], pt = interpRouteAtFrac(cur.pts, cur.cum, f);
      let minOther = Infinity, minChosen = Infinity;
      for (let j = 0; j < parsed.length; j++) {
        if (j === idx || !parsed[j]) continue;
        for (let k = 0; k < parsed[j].samples.length; k++) {
          const s = parsed[j].samples[k], d = haversineApproxM(pt.lat, pt.lng, s.lat, s.lng);
          if (d < minOther) minOther = d;
        }
      }
      for (let j = 0; j < chosen.length; j++) {
        const d = haversineApproxM(pt.lat, pt.lng, chosen[j].lat, chosen[j].lng);
        if (d < minChosen) minChosen = d;
      }
      const sepOther = Number.isFinite(minOther) ? minOther : 0;
      const sepChosen = chosen.length ? minChosen : sepOther;
      const baseSep = sepOther > 1 ? Math.min(sepOther, sepChosen) : sepChosen;
      const crowdPenalty = chosen.length && minChosen < minBadgeSepM ? (minBadgeSepM - minChosen) * 3.5 : 0;
      const edgePenalty = (f < 0.20 ? (0.20 - f) : (f > 0.80 ? (f - 0.80) : 0)) * 220;
      const score = baseSep - crowdPenalty - edgePenalty - Math.abs(f - fbFrac) * 12;
      if (score > bestScore) { bestScore = score; bestPt = pt; }
    }
    chosen.push(bestPt);
    return bestPt;
  });
}

export function computeInitialRouteBearing(pts, snapPt = null, lookAheadMinM = 50, lookAheadMaxM = 100) {
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const clean = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], lat = Number(p && p.lat), lng = Number(p && (p.lng !== undefined ? p.lng : p.lon));
    if (Number.isFinite(lat) && Number.isFinite(lng)) clean.push({ lat, lng });
  }
  if (clean.length < 2) return null;
  const cum = new Array(clean.length);
  cum[0] = 0;
  for (let i = 1; i < clean.length; i++) {
    cum[i] = cum[i - 1] + haversineApproxM(clean[i - 1].lat, clean[i - 1].lng, clean[i].lat, clean[i].lng);
  }
  const total = cum[clean.length - 1];
  if (total < 1) return null;
  let startDist = 0;
  if (snapPt && Number.isFinite(Number(snapPt.lat)) && Number.isFinite(Number(snapPt.lng !== undefined ? snapPt.lng : snapPt.lon))) {
    const sLat = Number(snapPt.lat), sLng = Number(snapPt.lng !== undefined ? snapPt.lng : snapPt.lon);
    let bestD = Infinity, bestIdx = 0;
    for (let i = 0; i < clean.length; i++) {
      const d = haversineApproxM(sLat, sLng, clean[i].lat, clean[i].lng);
      if (d < bestD) { bestD = d; bestIdx = i; }
    }
    if (bestD <= 120) startDist = cum[bestIdx];
  }
  const rem = Math.max(0, total - startDist);
  if (rem < 1) startDist = Math.max(0, total - Math.min(total, lookAheadMinM));
  const lo = Math.max(10, Number(lookAheadMinM) || 50);
  const hi = Math.max(lo, Number(lookAheadMaxM) || 100);
  const lookM = Math.min(total - startDist, Math.max(lo, Math.min(hi, (total - startDist) * 0.25)));
  const p0 = interpRouteAtFrac(clean, cum, startDist / total);
  const p1 = interpRouteAtFrac(clean, cum, Math.min(1, (startDist + Math.max(1, lookM)) / total));
  if (haversineApproxM(p0.lat, p0.lng, p1.lat, p1.lng) < 0.5) return null;
  return calcBearingDeg(p0.lat, p0.lng, p1.lat, p1.lng);
}

export function computeNavLookAheadPadding({ navHeightPx = 0, bottomBarHeightPx = 0, canvasHeightPx = 664 } = {}) {
  const navH = Math.max(0, Math.round(Number(navHeightPx) || 0));
  const botH = Math.max(0, Math.round(Number(bottomBarHeightPx) || 0));
  const canH = Math.max(200, Math.round(Number(canvasHeightPx) || 664));
  const freeH = Math.max(0, canH - navH - botH);
  let top = navH + Math.round(freeH * 0.28);
  let bottom = botH + 16;
  const maxSum = Math.round(canH * 0.55);
  if (top + bottom > maxSum) {
    if (bottom >= Math.round(maxSum * 0.45)) {
      const scale = maxSum / (top + bottom);
      top = Math.floor(top * scale);
      bottom = Math.max(0, maxSum - top);
    } else {
      top = Math.max(0, maxSum - bottom);
    }
  }
  return { top, bottom, left: 0, right: 0 };
}

