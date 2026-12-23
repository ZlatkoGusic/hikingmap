// ViaPeak — Pure Return Zone Presentation Formatter (Bosnian, tabular-nums, true Unicode minus, 0 emojis/DOM)
import { formatDurationHm, formatTimeHm } from './solar-horizon.js';

const MINUS = '\u2212';

const STATUS_LABELS = Object.freeze({
  safe: 'SIGURNO',
  warn: 'SUŽAVA SE',
  risk: 'RIZIK',
  after_sunset: 'MRAK'
});

function formatKmComma(distM) {
  const d = Math.max(0, Number(distM) || 0);
  if (d < 1000) return Math.round(d) + ' m';
  return (d / 1000).toFixed(1).replace('.', ',') + ' km';
}

export function formatSignedMinutes(rawMin) {
  const n = Number(rawMin);
  if (!Number.isFinite(n)) return '—';
  const rounded = Math.round(n);
  if (rounded === 0) return '0 min';
  const absText = formatDurationHm(Math.abs(rounded));
  return rounded < 0 ? (MINUS + absText) : absText;
}

export function formatReturnSlopeLabel(gradePct) {
  const n = Number(gradePct);
  if (!Number.isFinite(n)) return 'Ravan povratak';
  const rounded = Math.round(n);
  if (rounded === 0) return '0% ravno';
  if (rounded > 0) return '+' + rounded + '% uzbrdo';
  return MINUS + Math.abs(rounded) + '% nizbrdo';
}

export function getReturnZoneMapPalette(status = 'safe', theme = 'day') {
  const isDark = theme === 'night' || theme === 'sat';
  const spotColor = '#0F172A';
  const spotOp = theme === 'night' ? 0.54 : (theme === 'sat' ? 0.44 : 0.34);
  const outerGlow = '#38BDF8';
  const outerGlowOp = isDark ? 0.66 : 0.46;
  const amberGlow = isDark ? '#FB923C' : '#F59E0B';
  let core = isDark ? '#38BDF8' : '#2563EB';
  if (status === 'risk' || status === 'after_sunset') core = isDark ? '#F87171' : '#DC2626';
  else if (status === 'warn') core = isDark ? '#F59E0B' : '#D97706';
  return {
    spotColor,
    spotOp,
    outerGlow,
    outerGlowWidth: 11,
    outerGlowBlur: 6,
    outerGlowOp,
    outerGlowOffset: 2,
    amberGlow,
    amberGlowWidth: 6,
    amberGlowBlur: 3,
    amberGlowOp: 0.62,
    amberGlowOffset: -2.5,
    core,
    coreWidth: 2.2,
    coreOp: 0.96
  };
}

export function formatReturnElevSummary(ascentM, descentM, fallbackGradePct = null) {
  const hasAsc = Number.isFinite(Number(ascentM));
  const hasDesc = Number.isFinite(Number(descentM));
  if (!hasAsc && !hasDesc) return formatReturnSlopeLabel(fallbackGradePct);
  const asc = hasAsc ? Math.max(0, Math.round(Number(ascentM))) : 0;
  const desc = hasDesc ? Math.max(0, Math.round(Number(descentM))) : 0;
  if (asc >= 15 && desc >= 15) return '+' + asc + '/' + MINUS + desc + ' m';
  if (asc >= 15) return '+' + asc + ' m uspon';
  if (desc >= 15) return MINUS + desc + ' m spust';
  return 'Ravan povratak';
}

export function buildReturnZonePresentation(snap = {}) {
  const cutoff = snap.cutoff || null;
  const decision = snap.decision || { status: 'safe', decisionMin: 0, budgetMin: 0, returnMin: 0 };
  const pace = snap.pace || { mode: 'auto', factor: 1.0, isAuto: false, label: 'Normalno' };
  const ptEval = snap.pointEval || null;
  const tz = Number.isFinite(Number(snap.tzOffsetMin)) ? Number(snap.tzOffsetMin) : null;
  const loading = Boolean(snap.loading);
  const pickingBase = Boolean(snap.pickingBase);
  const simMode = snap.simMode === 'tomorrow' ? 'tomorrow' : 'live';

  const status = decision.status || 'safe';
  const statusLabel = pickingBase ? 'ODABIR BAZE' : (STATUS_LABELS[status] || 'SIGURNO');

  const baseName = typeof snap.baseName === 'string' && snap.baseName.trim()
    ? snap.baseName.trim()
    : 'Početak / Auto';

  const heroLabel = pickingBase
    ? 'Tapni mapu za novu bazu'
    : (status === 'after_sunset' ? 'Sunce je zašlo' : 'Vrijeme do odluke');

  let heroValue = '—';
  if (loading) heroValue = '…';
  else if (status === 'after_sunset') heroValue = '0 min';
  else heroValue = formatSignedMinutes(decision.decisionMin);

  const edgeM = ptEval && ptEval.inside ? Number(ptEval.distToEdgeM) : NaN;
  const nearEdge = !pickingBase && !loading && status !== 'after_sunset' && Number.isFinite(edgeM) && edgeM > 0 && edgeM < 1000;
  const subParts = nearEdge ? ['Do ivice ' + Math.round(edgeM) + ' m'] : [baseName];
  if (simMode === 'tomorrow') subParts.push('Sutra 08:00');
  if (cutoff && cutoff.stormActive) subParts.push('Rok: oluja');
  else if (cutoff && cutoff.marginMin > 0) subParts.push('Rezerva ' + cutoff.marginMin + ' min');
  const heroSub = subParts.join(' · ');

  let sunsetLabel = 'ZALAZAK';
  let sunsetValue = '—';
  let sunsetSub = 'Bez proračuna';
  if (cutoff) {
    if (cutoff.stormActive && Number.isFinite(cutoff.cutoffMs)) {
      sunsetLabel = 'OLUJA ROK';
      sunsetValue = formatTimeHm(cutoff.cutoffMs, tz);
      sunsetSub = 'Zalazak ' + formatTimeHm(cutoff.sunsetMs, tz);
    } else if (Number.isFinite(cutoff.sunsetMs)) {
      sunsetValue = formatTimeHm(cutoff.sunsetMs, tz);
      if (cutoff.hasTopo && cutoff.eveningLossMin >= 1) {
        sunsetSub = MINUS + cutoff.eveningLossMin + ' min teren';
      } else if (cutoff.hasTopo) {
        sunsetSub = 'Bez brda';
      } else {
        sunsetSub = 'Astro · bez DEM';
      }
    } else if (cutoff.astroStatus === 'polar-day') {
      sunsetValue = '24h';
      sunsetSub = 'Polarni dan';
    } else if (cutoff.astroStatus === 'polar-night') {
      sunsetValue = '00:00';
      sunsetSub = 'Polarna noć';
    }
  }

  let returnValue = '0 min';
  let returnSub = 'Na bazi';
  if (loading) {
    returnValue = '…';
    returnSub = 'Računam teren';
  } else if (ptEval && Number.isFinite(ptEval.returnMin)) {
    const rMin = Math.round(ptEval.returnMin);
    returnValue = rMin <= 0 ? '0 min' : formatDurationHm(rMin);
    if (ptEval.distToBaseM < 25) {
      returnSub = 'Na bazi';
    } else if (ptEval.extrapolated) {
      returnSub = 'Van 12 km · ' + formatKmComma(ptEval.distToBaseM);
    } else if (Number.isFinite(Number(ptEval.ascentM)) || Number.isFinite(Number(ptEval.descentM))) {
      returnSub = formatReturnElevSummary(ptEval.ascentM, ptEval.descentM, ptEval.returnGradePct);
    } else {
      returnSub = formatReturnSlopeLabel(ptEval.returnGradePct);
    }
  } else if (!snap.hasGps) {
    returnValue = '0 min';
    returnSub = 'Od baze (bez GPS-a)';
  }

  const paceValue = pace.label || 'Normalno';
  let paceSub = 'Ručni profil';
  if (pace.mode === 'auto') {
    paceSub = pace.isAuto ? 'Zadnjih 30 min GPS' : 'Ručno · 1.0×';
  } else {
    paceSub = pace.factor.toFixed(2).replace(/0$/, '') + '× SAC';
  }

  let turnaroundText = null;
  let turnaroundShort = null;
  const tr = snap.turnaround;
  if (tr && Number.isFinite(tr.distM) && Number.isFinite(tr.turnaroundMs)) {
    const tHm = formatTimeHm(tr.turnaroundMs, tz);
    const prefix = tr.reachableEnd ? 'Cijela ruta sigurna · ' : 'Okret na ruti: ';
    turnaroundText = prefix + formatKmComma(tr.distM) + ' · ' + tHm;
    turnaroundShort = tr.reachableEnd ? 'Ruta sigurna' : ('Okret ' + tHm);
  }

  const partialDemNote = snap.partialDem
    ? 'Djelomičan DEM · konzervativna procjena'
    : null;

  let stormNote = null;
  let stormReason = null;
  if (cutoff && cutoff.storm) {
    const st = cutoff.storm;
    stormReason = st.reason || null;
    if (cutoff.stormActive && Number.isFinite(st.stormMs)) {
      stormNote = 'Aktivno upozorenje: oluja od ' + formatTimeHm(st.stormMs, tz);
    } else if (snap.useStormCutoff) {
      if (st.reason === 'missing') stormNote = 'Oluja: nema keširane prognoze';
      else if (st.reason === 'stale') stormNote = 'Oluja: keš prognoze stariji od 6 h';
      else if (st.reason === 'far') stormNote = 'Oluja: prognoza > 25 km od baze';
      else if (st.reason === 'clear') stormNote = 'Prognoza bez oluje do zalaska';
    }
  }

  let noteText = null;
  if (partialDemNote && stormNote) {
    noteText = stormReason === 'missing'
      ? 'Djelomičan DEM · Oluja: bez keša'
      : ('Djelomičan DEM · ' + stormNote);
  } else {
    noteText = partialDemNote || stormNote || null;
  }

  const legendSafeText = (cutoff && !cutoff.isAfterSunset && Number.isFinite(cutoff.safeDeadlineMs))
    ? ('Sigurno ' + formatTimeHm(cutoff.safeDeadlineMs, tz))
    : null;
  const legendRiskText = legendSafeText ? 'Rizik' : null;
  const legendTwilightText = (cutoff && !cutoff.isAfterSunset && !cutoff.stormActive && Number.isFinite(cutoff.civilTwilightEndMs))
    ? ('Sumrak ' + formatTimeHm(cutoff.civilTwilightEndMs, tz))
    : null;

  return {
    status, statusLabel, heroLabel, heroValue, heroSub,
    sunsetLabel, sunsetValue, sunsetSub,
    returnValue, returnSub, paceValue, paceSub,
    turnaroundText, turnaroundShort, partialDemNote, stormNote, noteText,
    legendSafeText, legendRiskText, legendTwilightText,
    simBtnLabel: simMode === 'tomorrow' ? 'Uživo' : 'Sutra',
    stormBtnActive: Boolean(snap.useStormCutoff),
    baseName
  };
}

export function resolveReturnRouteHandoff(stashed, nowMs, ttlMs = 60000) {
  if (!stashed || typeof stashed !== 'object') return null;
  const savedAt = Number(stashed.savedAt);
  const cur = Number(nowMs);
  const ttl = Number(ttlMs) > 0 ? Number(ttlMs) : 60000;
  if (!Number.isFinite(savedAt) || !Number.isFinite(cur) || cur - savedAt > ttl || cur - savedAt < -5000) return null;
  const src = Array.isArray(stashed.pts) ? stashed.pts
    : (stashed.analysis && Array.isArray(stashed.analysis.samples) ? stashed.analysis.samples : null);
  if (!src || src.length < 2) return null;
  const pts = [];
  for (let i = 0; i < src.length; i++) {
    const p = src[i];
    if (!p || typeof p !== 'object') continue;
    const lat = Number(p.lat), lng = Number(p.lng !== undefined ? p.lng : p.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const eleM = Number(p.eleM);
    pts.push(Number.isFinite(eleM) ? { lat, lng, eleM } : { lat, lng });
  }
  return pts.length >= 2 ? { kind: stashed.kind || 'plan', pts } : null;
}

export function formatReturnZoneRouteBadge(model = {}) {
  if (!model || typeof model !== 'object') {
    return { status: 'safe', pillText: 'Zona povratka ›', lineText: 'Zona povratka ›' };
  }
  if (model.loading) {
    return { status: 'loading', pillText: 'Zona · Računam…', lineText: 'Zona povratka · Računam…' };
  }
  const decision = model.decision || null;
  const status = model.status || (decision && decision.status) || 'safe';
  const tz = Number.isFinite(Number(model.tzOffsetMin)) ? Number(model.tzOffsetMin) : null;

  if (status === 'after_sunset') {
    return { status: 'after_sunset', pillText: 'Mrak · Sutra ›', lineText: 'Zona · Mrak · Sutra ›' };
  }

  const tr = model.turnaround || null;
  if (tr && !tr.reachableEnd && Number.isFinite(Number(tr.distM))) {
    const kmStr = formatKmComma(tr.distM);
    const tHm = Number.isFinite(Number(tr.turnaroundMs)) ? formatTimeHm(tr.turnaroundMs, tz) : '';
    return {
      status,
      pillText: 'Okret ' + kmStr + ' ›',
      lineText: tHm ? ('Okret ' + kmStr + ' · ' + tHm + ' ›') : ('Okret ' + kmStr + ' ›')
    };
  }

  const rawMin = decision && Number.isFinite(Number(decision.decisionMin))
    ? Number(decision.decisionMin)
    : (Number.isFinite(Number(model.decisionMin)) ? Number(model.decisionMin) : null);
  if (rawMin != null) {
    const rounded = Math.round(rawMin);
    let delta = '0 min';
    if (rounded > 0) delta = '+' + formatDurationHm(rounded);
    else if (rounded < 0) delta = MINUS + formatDurationHm(Math.abs(rounded));
    return {
      status,
      pillText: 'Povratak ' + delta + ' ›',
      lineText: (tr && tr.reachableEnd ? 'Ruta sigurna · ' : 'Povratak ') + delta + ' ›'
    };
  }

  return { status, pillText: 'Zona povratka ›', lineText: 'Zona povratka ›' };
}

