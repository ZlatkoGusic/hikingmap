// ViaPeak — Pure Return Zone Presentation Formatter (EN/BS, tabular-nums, true Unicode minus, 0 emojis/DOM)
import { formatDurationHm, formatTimeHm } from './solar-horizon.js';
import { mt } from './tools-i18n.js';

const MINUS = '\u2212';
const STATUS_KEYS = Object.freeze({ safe: 'rz.stSafe', warn: 'rz.stWarn', risk: 'rz.stRisk', after_sunset: 'rz.stDark' });
const DEFAULT_BASE_MAP = Object.freeze({
  'Početak / Auto': 'rz.baseDefault',
  'Početak rute': 'rz.baseRouteStart',
  'Nova baza': 'rz.baseNew'
});

function formatKmDist(distM, lang = 'bs') {
  const d = Math.max(0, Number(distM) || 0);
  if (d < 1000) return Math.round(d) + ' m';
  const s = (d / 1000).toFixed(1);
  return (lang === 'en' ? s : s.replace('.', ',')) + ' km';
}

export function formatSignedMinutes(rawMin) {
  const n = Number(rawMin);
  if (!Number.isFinite(n)) return '—';
  const rounded = Math.round(n);
  if (rounded === 0) return '0 min';
  const absText = formatDurationHm(Math.abs(rounded));
  return rounded < 0 ? (MINUS + absText) : absText;
}

export function formatReturnSlopeLabel(gradePct, lang = 'bs') {
  const n = Number(gradePct);
  if (!Number.isFinite(n)) return mt('rz.flatReturn', lang);
  const rounded = Math.round(n);
  if (rounded === 0) return mt('rz.zeroFlat', lang);
  if (rounded > 0) return mt('rz.uphill', lang, { pct: rounded });
  return mt('rz.downhill', lang, { pct: Math.abs(rounded) });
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
    spotColor, spotOp, outerGlow, outerGlowWidth: 11, outerGlowBlur: 6, outerGlowOp, outerGlowOffset: 2,
    amberGlow, amberGlowWidth: 6, amberGlowBlur: 3, amberGlowOp: 0.62, amberGlowOffset: -2.5,
    core, coreWidth: 2.2, coreOp: 0.96
  };
}

export function formatReturnElevSummary(ascentM, descentM, fallbackGradePct = null, lang = 'bs') {
  const hasAsc = Number.isFinite(Number(ascentM));
  const hasDesc = Number.isFinite(Number(descentM));
  if (!hasAsc && !hasDesc) return formatReturnSlopeLabel(fallbackGradePct, lang);
  const asc = hasAsc ? Math.max(0, Math.round(Number(ascentM))) : 0;
  const desc = hasDesc ? Math.max(0, Math.round(Number(descentM))) : 0;
  if (asc >= 15 && desc >= 15) return '+' + asc + '/' + MINUS + desc + ' m';
  if (asc >= 15) return mt('rz.ascent', lang, { m: asc });
  if (desc >= 15) return mt('rz.descent', lang, { m: desc });
  return mt('rz.flatReturn', lang);
}

function resolvePaceLabel(pace, lang) {
  if (pace.mode === 'easy') return mt('rz.paceEasy', lang);
  if (pace.mode === 'fast') return mt('rz.paceFast', lang);
  if (pace.mode === 'std') return mt('rz.paceStd', lang);
  if (pace.mode === 'auto' && !pace.isAuto) return mt('rz.paceStd', lang);
  return pace.label || mt('rz.paceStd', lang);
}

export function buildReturnZonePresentation(snap = {}, lang = 'bs') {
  const cutoff = snap.cutoff || null;
  const decision = snap.decision || { status: 'safe', decisionMin: 0, budgetMin: 0, returnMin: 0 };
  const pace = snap.pace || { mode: 'auto', factor: 1.0, isAuto: false, label: mt('rz.paceStd', lang) };
  const ptEval = snap.pointEval || null;
  const tz = Number.isFinite(Number(snap.tzOffsetMin)) ? Number(snap.tzOffsetMin) : null;
  const loading = Boolean(snap.loading);
  const pickingBase = Boolean(snap.pickingBase);
  const simMode = snap.simMode === 'tomorrow' ? 'tomorrow' : 'live';

  const status = decision.status || 'safe';
  const statusLabel = pickingBase ? mt('rz.stPickBase', lang) : mt(STATUS_KEYS[status] || 'rz.stSafe', lang);

  const rawBase = typeof snap.baseName === 'string' ? snap.baseName.trim() : '';
  const baseName = rawBase
    ? (DEFAULT_BASE_MAP[rawBase] ? mt(DEFAULT_BASE_MAP[rawBase], lang) : rawBase)
    : mt('rz.baseDefault', lang);

  const heroLabel = pickingBase
    ? mt('rz.tapNewBase', lang)
    : (status === 'after_sunset' ? mt('rz.sunSet', lang) : mt('rz.timeToDecision', lang));

  let heroValue = '—';
  if (loading) heroValue = '…';
  else if (status === 'after_sunset') heroValue = '0 min';
  else heroValue = formatSignedMinutes(decision.decisionMin);

  const edgeM = ptEval && ptEval.inside ? Number(ptEval.distToEdgeM) : NaN;
  const nearEdge = !pickingBase && !loading && status !== 'after_sunset' && Number.isFinite(edgeM) && edgeM > 0 && edgeM < 1000;
  const subParts = nearEdge ? [mt('rz.toEdge', lang, { m: Math.round(edgeM) })] : [baseName];
  if (simMode === 'tomorrow') subParts.push(mt('rz.tomorrow08', lang));
  if (cutoff && cutoff.stormActive) subParts.push(mt('rz.cutoffStorm', lang));
  else if (cutoff && cutoff.marginMin > 0) subParts.push(mt('rz.margin', lang, { min: cutoff.marginMin }));
  const heroSub = subParts.join(' · ');

  let sunsetLabel = mt('rz.lblSunset', lang);
  let sunsetValue = '—';
  let sunsetSub = mt('rz.noCalc', lang);
  if (cutoff) {
    if (cutoff.stormActive && Number.isFinite(cutoff.cutoffMs)) {
      sunsetLabel = mt('rz.lblStorm', lang);
      sunsetValue = formatTimeHm(cutoff.cutoffMs, tz);
      sunsetSub = mt('rz.sunsetAt', lang, { time: formatTimeHm(cutoff.sunsetMs, tz) });
    } else if (Number.isFinite(cutoff.sunsetMs)) {
      sunsetValue = formatTimeHm(cutoff.sunsetMs, tz);
      if (cutoff.hasTopo && cutoff.eveningLossMin >= 1) sunsetSub = mt('rz.terrainLoss', lang, { min: cutoff.eveningLossMin });
      else if (cutoff.hasTopo) sunsetSub = mt('rz.noHills', lang);
      else sunsetSub = mt('rz.astroNoDem', lang);
    } else if (cutoff.astroStatus === 'polar-day') {
      sunsetValue = '24h'; sunsetSub = mt('rz.polarDay', lang);
    } else if (cutoff.astroStatus === 'polar-night') {
      sunsetValue = '00:00'; sunsetSub = mt('rz.polarNight', lang);
    }
  }

  let returnValue = '0 min';
  let returnSub = mt('rz.atBase', lang);
  if (loading) {
    returnValue = '…';
    returnSub = mt('rz.calcTerrain', lang);
  } else if (ptEval && Number.isFinite(ptEval.returnMin)) {
    const rMin = Math.round(ptEval.returnMin);
    returnValue = rMin <= 0 ? '0 min' : formatDurationHm(rMin);
    if (ptEval.distToBaseM < 25) returnSub = mt('rz.atBase', lang);
    else if (ptEval.extrapolated) returnSub = mt('rz.beyond12km', lang, { dist: formatKmDist(ptEval.distToBaseM, lang) });
    else if (Number.isFinite(Number(ptEval.ascentM)) || Number.isFinite(Number(ptEval.descentM))) {
      returnSub = formatReturnElevSummary(ptEval.ascentM, ptEval.descentM, ptEval.returnGradePct, lang);
    } else returnSub = formatReturnSlopeLabel(ptEval.returnGradePct, lang);
  } else if (!snap.hasGps) {
    returnValue = '0 min';
    returnSub = mt('rz.fromBaseNoGps', lang);
  }

  const paceValue = resolvePaceLabel(pace, lang);
  const paceSub = pace.mode === 'auto'
    ? (pace.isAuto ? mt('rz.paceLast30', lang) : mt('rz.paceManual1x', lang))
    : (pace.factor.toFixed(2).replace(/0$/, '') + '× SAC');

  let turnaroundText = null;
  let turnaroundShort = null;
  const tr = snap.turnaround;
  if (tr && Number.isFinite(tr.distM) && Number.isFinite(tr.turnaroundMs)) {
    const tHm = formatTimeHm(tr.turnaroundMs, tz);
    const prefix = tr.reachableEnd ? mt('rz.turnAllSafe', lang) : mt('rz.turnOnRoute', lang);
    turnaroundText = prefix + formatKmDist(tr.distM, lang) + ' · ' + tHm;
    turnaroundShort = tr.reachableEnd ? mt('rz.routeSafeShort', lang) : mt('rz.turnShort', lang, { time: tHm });
  }

  const partialDemNote = snap.partialDem ? mt('rz.partialDem', lang) : null;
  let stormNote = null;
  let stormReason = null;
  if (cutoff && cutoff.storm) {
    const st = cutoff.storm;
    stormReason = st.reason || null;
    if (cutoff.stormActive && Number.isFinite(st.stormMs)) stormNote = mt('rz.stormWarn', lang, { time: formatTimeHm(st.stormMs, tz) });
    else if (snap.useStormCutoff) {
      if (st.reason === 'missing') stormNote = mt('rz.stormMissing', lang);
      else if (st.reason === 'stale') stormNote = mt('rz.stormStale', lang);
      else if (st.reason === 'far') stormNote = mt('rz.stormFar', lang);
      else if (st.reason === 'clear') stormNote = mt('rz.stormClear', lang);
    }
  }

  let noteText = null;
  if (partialDemNote && stormNote) {
    noteText = stormReason === 'missing' ? mt('rz.partialStormMiss', lang) : mt('rz.partialPair', lang, { note: stormNote });
  } else {
    noteText = partialDemNote || stormNote || null;
  }

  const legendSafeText = (cutoff && !cutoff.isAfterSunset && Number.isFinite(cutoff.safeDeadlineMs))
    ? mt('rz.legSafe', lang, { time: formatTimeHm(cutoff.safeDeadlineMs, tz) })
    : null;
  const legendRiskText = legendSafeText ? mt('rz.legRisk', lang) : null;
  const legendTwilightText = (cutoff && !cutoff.isAfterSunset && !cutoff.stormActive && Number.isFinite(cutoff.civilTwilightEndMs))
    ? mt('rz.legTwilight', lang, { time: formatTimeHm(cutoff.civilTwilightEndMs, tz) })
    : null;

  return {
    status, statusLabel, heroLabel, heroValue, heroSub,
    sunsetLabel, sunsetValue, sunsetSub,
    returnValue, returnSub, paceValue, paceSub,
    turnaroundText, turnaroundShort, partialDemNote, stormNote, noteText,
    legendSafeText, legendRiskText, legendTwilightText,
    simBtnLabel: simMode === 'tomorrow' ? mt('rz.btnLive', lang) : mt('rz.btnTomorrow', lang),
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

export function formatReturnZoneRouteBadge(model = {}, lang = 'bs') {
  if (!model || typeof model !== 'object') {
    const fb = mt('rz.badgeZone', lang);
    return { status: 'safe', pillText: fb, lineText: fb };
  }
  if (model.loading) {
    return { status: 'loading', pillText: mt('rz.badgeCalcPill', lang), lineText: mt('rz.badgeCalcLine', lang) };
  }
  const decision = model.decision || null;
  const status = model.status || (decision && decision.status) || 'safe';
  const tz = Number.isFinite(Number(model.tzOffsetMin)) ? Number(model.tzOffsetMin) : null;

  if (status === 'after_sunset') {
    return { status: 'after_sunset', pillText: mt('rz.badgeDarkPill', lang), lineText: mt('rz.badgeDarkLine', lang) };
  }

  const tr = model.turnaround || null;
  if (tr && !tr.reachableEnd && Number.isFinite(Number(tr.distM))) {
    const dist = formatKmDist(tr.distM, lang);
    const time = Number.isFinite(Number(tr.turnaroundMs)) ? formatTimeHm(tr.turnaroundMs, tz) : '';
    return {
      status,
      pillText: mt('rz.badgeTurnPill', lang, { dist }),
      lineText: time ? mt('rz.badgeTurnLine', lang, { dist, time }) : mt('rz.badgeTurnPill', lang, { dist })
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
      pillText: mt('rz.badgeRetPill', lang, { delta }),
      lineText: (tr && tr.reachableEnd) ? mt('rz.badgeRetSafe', lang, { delta }) : mt('rz.badgeRetPill', lang, { delta })
    };
  }

  const fb = mt('rz.badgeZone', lang);
  return { status, pillText: fb, lineText: fb };
}

