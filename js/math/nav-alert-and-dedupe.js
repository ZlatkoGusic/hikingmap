// ViaPeak — Pure Navigation Alert Priority (Day/Night/Storm/Auto) & Geometric Route Deduplication (0 DOM/window)
import { haversineApproxM } from './geo.js';

function defaultFmtHm(ms) {
  const d = new Date(Number(ms));
  if (!Number.isFinite(d.getTime())) return '';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

export function isSolarDarkNow(nowMs, todayCivilDawnMs, todayCivilDuskMs) {
  const now = Number(nowMs);
  if (!Number.isFinite(now)) return false;
  const dawn = Number(todayCivilDawnMs);
  const dusk = Number(todayCivilDuskMs);
  if (Number.isFinite(dusk) && now >= dusk) return true;
  if (Number.isFinite(dawn) && now < dawn) return true;
  return false;
}

export function resolveNextCivilDawnMs(nowMs, todayCivilDawnMs, todayCivilDuskMs, tomorrowCivilDawnMs) {
  const now = Number(nowMs);
  const dawn = Number(todayCivilDawnMs);
  const dusk = Number(todayCivilDuskMs);
  const nextDawn = Number(tomorrowCivilDawnMs);
  if (Number.isFinite(now) && Number.isFinite(dawn) && now < dawn) return dawn;
  if (Number.isFinite(now) && Number.isFinite(dusk) && now >= dusk && Number.isFinite(nextDawn)) return nextDawn;
  if (Number.isFinite(nextDawn)) return nextDawn;
  return Number.isFinite(dawn) ? dawn : NaN;
}

/**
 * Resolves the single priority alert pill below "Dolazak HH:MM" in #nav.
 * Priority 1: Storm (cached weather, 0 fetches) — overrides Day, Night, and Car!
 * Priority 5 (profile === 'car'): only Priority 1 Storm; otherwise null (hidden).
 * Priority 4 (darkNow): calm "Zora HH:MM" (uses D dawn at 01:00, D+1 dawn at 22:00); never red "Mrak".
 * Priority 2 (day + rzActive): "Okret HH:MM" / "Okret odmah" / "Ruta sigurna".
 * Priority 3 (day + !rzActive): "Mrak HH:MM" only if ETA >= civil dusk (or "Zalazak HH:MM" if ETA >= sunset); else null.
 */
export function resolveNavAlertPill(input = {}) {
  const nowMs = Number(input.nowMs);
  const profile = input.profile || 'trail';
  const en = input.lang === 'en';
  const fmt = typeof input.fmtHm === 'function' ? input.fmtHm : defaultFmtHm;

  // Priority 1: Storm from cached weather (overrides all modes including car and night)
  if (input.stormActive) {
    const sm = Number(input.stormMs);
    const hasFuture = Number.isFinite(sm) && (!Number.isFinite(nowMs) || sm > nowMs + 60000);
    const lbl = en ? 'Storm' : 'Oluja';
    return {
      kind: 'storm',
      tone: 'danger',
      icon: 'bolt',
      text: hasFuture ? (lbl + ' ' + fmt(sm)) : lbl
    };
  }

  // Priority 5: Auto (car) mode only displays Priority 1 Storm
  if (profile === 'car') return null;

  const dawnMs = Number(input.todayCivilDawnMs);
  const duskMs = Number(input.todayCivilDuskMs);
  const nextDawnMs = Number(input.tomorrowCivilDawnMs);
  const darkNow = isSolarDarkNow(nowMs, dawnMs, duskMs);

  // Priority 4: Night / civil twilight dark now — calm sunrise pill, never red "Mrak"
  if (darkNow) {
    const targetDawn = resolveNextCivilDawnMs(nowMs, dawnMs, duskMs, nextDawnMs);
    return {
      kind: 'dawn',
      tone: 'dawn',
      icon: 'sunrise',
      text: Number.isFinite(targetDawn) ? ((en ? 'Dawn ' : 'Zora ') + fmt(targetDawn)) : (en ? 'Night' : 'Noć')
    };
  }

  // Priority 2: Daytime + Return Zone overlay ON
  if (input.rzActive) {
    const st = String(input.rzStatus || 'safe');
    if (st === 'loading') {
      return { kind: 'rz', tone: 'info', icon: 'clock', text: en ? 'Zone…' : 'Zona…' };
    }
    if (input.rzAllSafe && st === 'safe') {
      return { kind: 'rz', tone: 'safe', icon: 'check', text: en ? 'Route safe' : 'Ruta sigurna' };
    }
    const turnMs = Number(input.rzTurnaroundMs);
    const decMin = Number(input.rzDecisionMin);
    const budMin = Number(input.rzBudgetMin);
    const urgent = st === 'risk' || st === 'danger' || (Number.isFinite(decMin) && decMin <= 0) || (Number.isFinite(budMin) && budMin <= 0);
    const tone = urgent ? 'danger' : (st === 'warn' || st === 'twilight' ? 'warn' : 'safe');
    if (urgent && (!Number.isFinite(turnMs) || !Number.isFinite(nowMs) || turnMs <= nowMs + 60000)) {
      return { kind: 'rz', tone: 'danger', icon: 'turn', text: en ? 'Turn now' : 'Okret odmah' };
    }
    if (Number.isFinite(turnMs)) {
      const soon = Number.isFinite(nowMs) && turnMs <= nowMs + 60000;
      return {
        kind: 'rz',
        tone: soon ? 'danger' : tone,
        icon: 'turn',
        text: soon ? (en ? 'Turn now' : 'Okret odmah') : ((en ? 'Turn ' : 'Okret ') + fmt(turnMs))
      };
    }
    const fallbackTxt = String(input.rzPillText || '').replace(/\s*›\s*$/, '').trim();
    if (fallbackTxt) {
      return { kind: 'rz', tone, icon: 'turn', text: fallbackTxt };
    }
    return { kind: 'rz', tone: 'safe', icon: 'check', text: en ? 'Route safe' : 'Ruta sigurna' };
  }

  // Priority 3: Daytime + Return Zone OFF — warn only when ETA pushes past dusk/sunset
  const hasFix = input.hasFix !== false;
  const etaMs = Number(input.etaMs);
  const sunsetMs = Number(input.sunsetMs);
  if (!hasFix || !Number.isFinite(etaMs)) return null;
  if (Number.isFinite(duskMs) && etaMs >= duskMs) {
    return { kind: 'dusk', tone: 'danger', icon: 'warn', text: (en ? 'Dark ' : 'Mrak ') + fmt(duskMs) };
  }
  if (Number.isFinite(sunsetMs) && etaMs >= sunsetMs) {
    return { kind: 'dusk', tone: 'warn', icon: 'warn', text: (en ? 'Sunset ' : 'Zalazak ') + fmt(sunsetMs) };
  }
  return null;
}

function buildRouteSamples(pts, count, startFrac, endFrac) {
  if (!Array.isArray(pts) || pts.length < 2) return { samples: [], totalM: 0 };
  const n = pts.length;
  const cum = new Array(n);
  cum[0] = 0;
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1], b = pts[i];
    const aLng = a.lng !== undefined ? a.lng : a.lon;
    const bLng = b.lng !== undefined ? b.lng : b.lon;
    cum[i] = cum[i - 1] + haversineApproxM(a.lat, aLng, b.lat, bLng);
  }
  const totalM = cum[n - 1];
  const samples = [];
  const denom = Math.max(1, count - 1);
  for (let k = 0; k < count; k++) {
    const frac = startFrac + (k / denom) * (endFrac - startFrac);
    const target = totalM * frac;
    let j = 0;
    while (j < n - 2 && cum[j + 1] < target) j++;
    const segLen = cum[j + 1] - cum[j];
    const t = segLen > 1e-9 ? Math.max(0, Math.min(1, (target - cum[j]) / segLen)) : 0;
    const p0 = pts[j], p1 = pts[j + 1];
    const p0Lng = p0.lng !== undefined ? p0.lng : p0.lon;
    const p1Lng = p1.lng !== undefined ? p1.lng : p1.lon;
    samples.push({ lat: p0.lat + (p1.lat - p0.lat) * t, lng: p0Lng + (p1Lng - p0Lng) * t });
  }
  return { samples, totalM };
}

function pointToSegDistM(p, a, b) {
  const cosLat = Math.cos(((a.lat + b.lat) * 0.5) * Math.PI / 180);
  const mLat = 111320;
  const mLng = 111320 * cosLat;
  const ax = 0, ay = 0;
  const bx = (b.lng - a.lng) * mLng, by = (b.lat - a.lat) * mLat;
  const px = (p.lng - a.lng) * mLng, py = (p.lat - a.lat) * mLat;
  const len2 = bx * bx + by * by;
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * bx + (py - ay) * by) / len2)) : 0;
  const dx = px - bx * t, dy = py - by * t;
  return Math.hypot(dx, dy);
}

function areRoutesGeometricallyDuplicate(aMeta, bMeta) {
  const maxLen = Math.max(aMeta.lenM, bMeta.lenM);
  const lenTol = Math.max(120, maxLen * 0.03);
  if (Math.abs(aMeta.lenM - bMeta.lenM) > lenTol) return false;

  if (aMeta.hasUp && bMeta.hasUp) {
    const maxUp = Math.max(aMeta.upM, bMeta.upM);
    const upTol = Math.max(25, maxUp * 0.05);
    if (Math.abs(aMeta.upM - bMeta.upM) > upTol) return false;
  }

  const sA = aMeta.samples12;
  const sB = bMeta.dense24;
  if (!sA.length || sB.length < 2) return false;
  let sumDist = 0;
  let within60 = 0;
  for (let i = 0; i < sA.length; i++) {
    const p = sA[i];
    let best = Infinity;
    for (let j = 0; j < sB.length - 1; j++) {
      const d = pointToSegDistM(p, sB[j], sB[j + 1]);
      if (d < best) best = d;
    }
    sumDist += best;
    if (best <= 60) within60++;
  }
  const meanDist = sumDist / sA.length;
  return meanDist < 60 || (within60 / sA.length) >= 0.90;
}

/**
 * Strips geometrically identical route alternatives using 12 arc-length samples (8%..92%),
 * length tolerance (<= 3% or <= 120 m), ascent tolerance (<= 5% or <= 25 m),
 * and mean nearest-point distance (< 60 m or >= 90% of samples within 60 m).
 */
export function dedupeRouteAlternatives(routes) {
  if (!Array.isArray(routes) || routes.length <= 1) return Array.isArray(routes) ? routes.slice() : [];
  const kept = [];
  const keptMeta = [];
  for (let i = 0; i < routes.length; i++) {
    const r = routes[i];
    if (!r || !Array.isArray(r.pts) || r.pts.length < 2) continue;
    const s12 = buildRouteSamples(r.pts, 12, 0.08, 0.92);
    const s24 = buildRouteSamples(r.pts, 24, 0.06, 0.94);
    const lenM = Number.isFinite(Number(r.d)) && Number(r.d) > 0 ? Number(r.d) : s12.totalM;
    const hasUp = r.up != null && r.up !== '' && Number.isFinite(Number(r.up));
    const upM = hasUp ? Math.max(0, Number(r.up)) : 0;
    const meta = { lenM, hasUp, upM, samples12: s12.samples, dense24: s24.samples };
    let isDup = false;
    for (let k = 0; k < keptMeta.length; k++) {
      if (areRoutesGeometricallyDuplicate(meta, keptMeta[k]) || areRoutesGeometricallyDuplicate(keptMeta[k], meta)) {
        isDup = true;
        break;
      }
    }
    if (!isDup) {
      kept.push(r);
      keptMeta.push(meta);
    }
  }
  if (routes.fallbackReason) kept.fallbackReason = routes.fallbackReason;
  if (routes.supplementActive) kept.supplementActive = routes.supplementActive;
  return kept;
}
