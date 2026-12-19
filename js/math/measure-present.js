// ViaPeak — Alat #3: Pure Measure Presentation & Summary Formatter
// Pure ESM math module: zero window/DOM/storage/fetch/top-level await, zero NaN/Infinity.
import { formatMeasureDist, formatAreaM2, estimateToblerMinutes } from './measure-calc.js';

const MINUS = '\u2212';

function finNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function formatMeasurePointsCount(count) {
  const c = Math.max(0, Math.round(finNum(count) || 0));
  const mod10 = c % 10;
  const mod100 = c % 100;
  if (mod10 === 1 && mod100 !== 11) return c + ' tačka';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return c + ' tačke';
  return c + ' tačaka';
}

export function formatMeasureEta(minutes) {
  const n = finNum(minutes);
  if (n == null || n <= 0) return '—';
  const total = Math.max(1, Math.round(n));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? ('~' + h + 'h ' + String(m).padStart(2, '0') + 'm') : ('~' + m + ' min');
}

function formatSignedMeters(val) {
  const n = finNum(val);
  if (n == null) return '0 m';
  const r = Math.round(n);
  if (r > 0) return '+' + r + ' m';
  if (r < 0) return MINUS + Math.abs(r) + ' m';
  return '0 m';
}

function formatGainMeters(val) {
  const n = finNum(val);
  const r = n == null ? 0 : Math.max(0, Math.round(n));
  return r > 0 ? ('+' + r + ' m') : '0 m';
}

function formatLossMeters(val) {
  const n = finNum(val);
  const r = n == null ? 0 : Math.max(0, Math.round(n));
  return r > 0 ? (MINUS + r + ' m') : '0 m';
}

export function formatMeasureElevRange(minM, maxM) {
  const lo = finNum(minM);
  const hi = finNum(maxM);
  if (lo == null || hi == null) return 'Profil visine';
  return Math.round(lo) + ' – ' + Math.round(hi) + ' m';
}

export function buildMeasurePresentation(snap) {
  const s = snap && typeof snap === 'object' ? snap : {};
  const pts = Array.isArray(s.points) ? s.points : [];
  const count = pts.length;
  const countText = formatMeasurePointsCount(count);
  const isArea = Boolean(s.areaMode && count >= 3 && s.polygon && Number.isFinite(s.polygon.areaM2));
  const loading = Boolean(s.demStatus === 'loading' || s.loading);

  if (count < 2) {
    const standbySub = count === 0 ? 'Dodirni kartu za prvu tačku' : 'Dodaj drugu tačku';
    return {
      stage: count === 0 ? 'standby' : 'one-point',
      mode: 'line',
      pointCount: count,
      pointCountText: countText,
      canExpand: false,
      hasDem: false,
      loading,
      glanceHero: 'Mjerenje',
      glanceSub: standbySub,
      deepHero: 'Mjerenje',
      deepSub: standbySub,
      profileIdleHeader: 'Profil čeka offline DEM',
      selfIntersects: false,
      boxes: {
        relief: { label: 'RELJEF', value: '—', sub: 'Bez DEM-a' },
        slope: { label: 'NAGIB', value: '—', sub: 'Bez DEM-a' },
        time: { label: 'VRIJEME', value: '—', sub: 'Ravna staza' }
      }
    };
  }

  const rawDistM = finNum(s.polyline && s.polyline.dist2DM) ?? finNum(s.line && s.line.distM) ?? 0;
  const dist2DM = Math.max(0, rawDistM);
  const dist2DText = (s.line && typeof s.line.distText === 'string' && s.line.distText)
    ? s.line.distText
    : formatMeasureDist(dist2DM);

  const prof = s.profile && typeof s.profile === 'object' ? s.profile : null;
  const hasDem = Boolean(
    prof && prof.hasDem !== false && prof.validCount >= 2 &&
    finNum(prof.minElevM) != null && finNum(prof.maxElevM) != null
  );

  const gainM = hasDem ? Math.max(0, Math.round(finNum(prof.gainM) || 0)) : 0;
  const lossM = hasDem ? Math.max(0, Math.round(finNum(prof.lossM) || 0)) : 0;
  const rawNet = hasDem ? (finNum(prof.netElevM) ?? finNum(prof.netM) ?? 0) : 0;
  const netM = Math.round(rawNet);
  const rawMaxSlope = hasDem ? (finNum(prof.maxGradePct) ?? finNum(prof.maxSlopePct) ?? 0) : 0;
  const rawAvgSlope = hasDem ? (finNum(prof.avgGradePct) ?? finNum(prof.avgSlopePct) ?? 0) : 0;
  const maxSlopePct = Math.max(0, Math.round(rawMaxSlope));
  const avgSlopePct = Math.max(0, Math.round(rawAvgSlope));

  const dist3DM = hasDem ? Math.max(dist2DM, finNum(prof.dist3DM) || dist2DM) : dist2DM;
  const dist3DText = formatMeasureDist(dist3DM);
  const show3D = hasDem && dist3DText !== dist2DText;

  const flatEtaMin = dist2DM > 0 ? estimateToblerMinutes([{ distM: 0, elevM: 0 }, { distM: dist2DM, elevM: 0 }]) : 0;
  const sampleEtaMin = Array.isArray(s.samples) && s.samples.length >= 2 ? estimateToblerMinutes(s.samples) : 0;
  const activeEtaMin = hasDem
    ? (finNum(s.toblerMin) != null && s.toblerMin > 0 ? s.toblerMin : (sampleEtaMin > 0 ? sampleEtaMin : flatEtaMin))
    : flatEtaMin;
  const etaText = formatMeasureEta(activeEtaMin);

  const areaText = isArea
    ? ((s.polygon && typeof s.polygon.areaText === 'string' && s.polygon.areaText)
      ? s.polygon.areaText
      : formatAreaM2(s.polygon.areaM2))
    : '';
  const perimM = isArea ? Math.max(0, finNum(s.polygon && s.polygon.perimeterM) || dist2DM) : dist2DM;
  const perimText = isArea
    ? ((s.polygon && typeof s.polygon.perimeterText === 'string' && s.polygon.perimeterText)
      ? s.polygon.perimeterText
      : formatMeasureDist(perimM))
    : dist2DText;

  const gainText = formatGainMeters(gainM);
  const lossText = formatLossMeters(lossM);
  const noDemTag = loading ? 'Učitavam reljef…' : 'Bez DEM-a';
  const glanceHero = isArea
    ? (areaText + ' · ' + perimText)
    : (hasDem && etaText !== '—' ? (dist2DText + ' · ' + etaText) : dist2DText);
  const glanceSub = hasDem
    ? (gainText + ' · ' + lossText + ' · ' + countText)
    : (countText + ' · ' + noDemTag);

  const deepHero = isArea
    ? ('Poligon · ' + areaText)
    : ('Mjerenje · ' + dist2DText);
  const deepSub = isArea
    ? ('Obim ' + perimText + ' · ' + countText)
    : (hasDem
      ? (show3D ? ('3D ' + dist3DText + ' · ' + countText) : countText)
      : (countText + ' · ' + noDemTag));

  const reliefBox = hasDem
    ? { label: 'RELJEF', value: gainText, sub: lossText }
    : { label: 'RELJEF', value: '—', sub: loading ? 'Učitavam…' : 'Bez DEM-a' };

  const slopeBox = hasDem
    ? { label: 'NAGIB', value: 'Maks ' + maxSlopePct + '%', sub: 'Prosjek ' + avgSlopePct + '%' }
    : { label: 'NAGIB', value: '—', sub: loading ? 'Učitavam…' : 'Bez DEM-a' };

  const timeBox = hasDem
    ? { label: 'VRIJEME', value: etaText, sub: 'Neto ' + formatSignedMeters(netM) }
    : { label: 'VRIJEME', value: etaText, sub: 'Ravna staza' };

  return {
    stage: 'ready',
    mode: isArea ? 'area' : 'line',
    pointCount: count,
    pointCountText: countText,
    canExpand: true,
    hasDem,
    loading,
    glanceHero,
    glanceSub,
    deepHero,
    deepSub,
    profileIdleHeader: hasDem ? formatMeasureElevRange(prof.minElevM, prof.maxElevM) : 'Profil čeka offline DEM',
    selfIntersects: Boolean(isArea && s.polygon && s.polygon.selfIntersects),
    boxes: { relief: reliefBox, slope: slopeBox, time: timeBox }
  };
}

export function formatMeasureSummaryCopyText(snap) {
  const pres = buildMeasurePresentation(snap);
  if (!pres.canExpand) return '';
  const lines = ['ViaPeak ' + pres.deepHero + ' · ' + pres.deepSub];
  if (pres.hasDem) {
    lines.push(
      'Reljef: ' + pres.boxes.relief.value + ' / ' + pres.boxes.relief.sub +
      ' (' + pres.boxes.time.sub + ')'
    );
    lines.push(
      'Nagib: ' + pres.boxes.slope.value + ' · ' + pres.boxes.slope.sub +
      ' · Vrijeme: ' + pres.boxes.time.value
    );
  } else {
    lines.push('Vrijeme: ' + pres.boxes.time.value + ' (' + pres.boxes.time.sub + ')');
  }
  return lines.join('\n');
}
