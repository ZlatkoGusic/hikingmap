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
  if (loading) {
    heroValue = '…';
  } else if (status === 'after_sunset') {
    heroValue = '0 min';
  } else {
    heroValue = formatSignedMinutes(decision.decisionMin);
  }

  const subParts = [baseName];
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
      returnSub = 'Van 14,4 km · ' + formatKmComma(ptEval.distToBaseM);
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
    paceSub = pace.factor.toFixed(2).replace(/0$/, '') + '× Tobler';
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
    ? 'Djelomičan DEM · ravna procjena izvan keša'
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

  return {
    status,
    statusLabel,
    heroLabel,
    heroValue,
    heroSub,
    sunsetLabel,
    sunsetValue,
    sunsetSub,
    returnValue,
    returnSub,
    paceValue,
    paceSub,
    turnaroundText,
    turnaroundShort,
    partialDemNote,
    stormNote,
    noteText,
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
