// ViaPeak — 2.5D Horizon target reprojection, compass/label overlay rendering & footer HUD (Nivo 2)
import { hz, gHorizDirTxt, gGetHorizonSamplingSpec } from './state.js';
import { gSampleDemElev } from './dem.js';
import { gHorizSyncMap } from './map-sync.js';
import { gHzRoundRect, gHorizDrawTerrain } from './render-terrain.js';
import { t, getLang } from '../core/i18n.js';

let _onRenderDrawer = null;

export function gHorizBindRenderHandlers(handlers = {}) {
  _onRenderDrawer = typeof handlers.onRenderDrawer === 'function' ? handlers.onRenderDrawer : null;
}

export function gHorizReproject() {
  if (!hz.obs) return;
  if (!hz.profile && !hz.demDone) {
    hz.targets = [];
    gHorizDraw(false);
    return;
  }
  const hm = globalThis.HikeMath;
  hz.targets = hm.projectHorizonTargets(hz.obs, hz.rawTargets, hz.profile, {
    mode: hz.mode,
    maxDistKm: 80,
    sampleElevFn: gSampleDemElev
  });
  const visCnt = hz.targets.filter(t => t.visible).length;
  if ($('hzVisCnt')) $('hzVisCnt').textContent = String(visCnt);
  gHorizDraw(true);
  if (hz.drawerMode === 'list' && typeof _onRenderDrawer === 'function') _onRenderDrawer();
}

export function gHorizUpdateFoot() {
  const nmEl = $('hzTgtName'), subEl = $('hzTgtSub');
  const bR = $('hzActRoute'), bN = $('hzActNav'), bI = $('hzActInfo');
  if (!nmEl || !subEl) return;
  const tgt = hz.locked;
  const reachKm = (hz.lastReachM / 1000).toFixed(1);
  if (!tgt) {
    if (!hz.profile) {
      nmEl.textContent = t('hz.footLoading');
    } else if (hz.placed.length === 0 && hz.extraDots.length === 0) {
      nmEl.textContent = t(hz.mode === 'mountains' ? 'hz.footNoMtns' : 'hz.footNoPeaks');
    } else {
      nmEl.textContent = t(hz.mode === 'mountains' ? 'hz.footAimMtn' : 'hz.footAimPeak');
    }
    subEl.textContent = t('hz.footSubIdle', { az: Math.round(((hz.az % 360) + 360) % 360), dir: gHorizDirTxt(hz.az), km: reachKm });
    if (bR) bR.disabled = true;
    if (bN) bN.disabled = true;
    if (bI) bI.disabled = true;
    return;
  }
  const hm = globalThis.HikeMath;
  const det = hm.formatHorizonTargetDetails(tgt, hz.obs, getLang());
  const extra = hz.mode === 'peaks'
    ? (tgt.mountain ? '<small>(' + esc(tgt.mountain) + ')</small>' : '')
    : (tgt.peakName && tgt.peakName !== tgt.name ? '<small>' + esc(t('hz.footPeakPrefix', { name: tgt.peakName })) + '</small>' : '');
  nmEl.innerHTML = esc(tgt.name) + extra;
  const sign = det.relElevM >= 0 ? '+' : '−';
  subEl.textContent = det.typeLabel + ' · ' + det.eleM + ' m (' + sign + Math.abs(det.relElevM) + ' m) · ' + det.distTxt + ' · ' + det.azDeg + '° ' + det.dirTxt;
  if (bR) bR.disabled = false;
  if (bN) bN.disabled = false;
  if (bI) bI.disabled = false;
}

export function gHorizDraw(forceMap = false) {
  if (!hz.on) return;
  const cvs = $('gHorizCvs'), stg = $('hzStage');
  if (!cvs || !stg) return;

  const hm = globalThis.HikeMath;
  const spec = gGetHorizonSamplingSpec();
  const W = spec.cssW, H = spec.cssH, dpr = spec.dpr;
  if (cvs.width !== spec.canvasW || cvs.height !== spec.canvasH) {
    cvs.width = spec.canvasW;
    cvs.height = spec.canvasH;
  }
  const ctx = cvs.getContext('2d');
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // STRICT 1:1 optical human-eye proportion (pxPerDegY === pxPerDegX — zero distortion!)
  const prof = hz.profile;
  const pr = hm.calcHorizonPitchRange(prof, hz.az, hz.fov, W, H, hz.pitchOff);
  const pMin = pr.pMin, pMax = pr.pMax, pSpan = pr.pSpan;
  const topPad = 30, botPad = 14, plotH = Math.max(40, H - topPad - botPad);
  const angToY = (deg) => topPad + (1 - (deg - pMin) / pSpan) * plotH;

  const isDay = (document.body.dataset.theme || 'day') === 'day';
  const isSun = document.body.classList.contains('g-sun');
  const isTouchField = document.body.classList.contains('g-touch') && !document.body.classList.contains('g-glove');
  const halfFov = hz.fov / 2;

  gHorizDrawTerrain(ctx, { W, H, isDay, prof, spec, topPad, botPad, angToY, halfFov });

  // 3) Top compass tape (N / NE / E / SE / S / SW / W / NW + 5 deg ticks)
  ctx.fillStyle = isTouchField
    ? (isSun ? '#FFFFFF' : (isDay ? '#F2EFE9' : '#101211'))
    : (isDay ? 'rgba(255, 255, 255, 0.92)' : 'rgba(8, 14, 20, 0.86)');
  ctx.fillRect(0, 0, W, 24);
  ctx.strokeStyle = isTouchField
    ? (isSun ? '#000000' : (isDay ? '#D2CCC0' : '#2A302D'))
    : (isDay ? 'rgba(15, 23, 42, 0.18)' : 'rgba(255, 255, 255, 0.14)');
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, 24); ctx.lineTo(W, 24); ctx.stroke();
  const startDeg = Math.floor((hz.az - halfFov) / 5) * 5;
  const endDeg = Math.ceil((hz.az + halfFov) / 5) * 5;
  const cardMap = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let d = startDeg; d <= endDeg; d += 5) {
    const x = W * 0.5 + ((d - hz.az) / hz.fov) * W;
    if (x < -10 || x > W + 10) continue;
    const normD = ((d % 360) + 360) % 360;
    const card = cardMap[normD];
    if (card) {
      ctx.fillStyle = card === 'N'
        ? (isSun ? '#CC3300' : (isDay ? '#D94E1F' : '#EC6A3C'))
        : (isSun ? '#000000' : (isDay ? '#141615' : '#ECEAE4'));
      ctx.font = '700 11px ui-monospace, Menlo, monospace';
      ctx.fillText(card, x, 11);
      ctx.strokeStyle = card === 'N'
        ? (isSun ? '#CC3300' : (isDay ? '#D94E1F' : '#EC6A3C'))
        : (isSun ? '#000000' : (isDay ? '#5C625E' : '#929994'));
      ctx.beginPath(); ctx.moveTo(x, 19); ctx.lineTo(x, 24); ctx.stroke();
    } else if (normD % 15 === 0) {
      ctx.fillStyle = isSun ? '#111111' : (isDay ? '#5C625E' : '#929994');
      ctx.font = '600 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText(normD + '°', x, 11);
      ctx.strokeStyle = isSun ? '#111111' : (isDay ? '#9E988C' : '#434C48');
      ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, 24); ctx.stroke();
    } else {
      ctx.strokeStyle = isSun ? '#444444' : (isDay ? '#D2CCC0' : '#2A302D');
      ctx.beginPath(); ctx.moveTo(x, 21); ctx.lineTo(x, 24); ctx.stroke();
    }
  }

  // Center sighting crosshair line + live azimuth badge
  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(W * 0.5, 24); ctx.lineTo(W * 0.5, H); ctx.stroke();
  ctx.strokeStyle = isSun ? '#000000' : (isDay ? '#D94E1F' : '#EC6A3C');
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(W * 0.5, 24); ctx.lineTo(W * 0.5, H); ctx.stroke();
  ctx.restore();
  const azBadge = Math.round(((hz.az % 360) + 360) % 360) + '° ' + gHorizDirTxt(hz.az);
  ctx.fillStyle = isTouchField
    ? (isSun ? '#000000' : (isDay ? '#163C32' : '#2B7862'))
    : '#0f172a';
  ctx.strokeStyle = isTouchField
    ? (isSun ? '#000000' : (isDay ? '#163C32' : '#434C48'))
    : (isDay ? '#020617' : '#64748b');
  ctx.lineWidth = 1;
  gHzRoundRect(ctx, W * 0.5 - 35, 3, 70, 18, isTouchField ? 4 : 5);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = isTouchField ? (isSun ? '#FFFFFF' : '#FAF8F4') : '#ffffff';
  ctx.font = '700 10.5px ui-monospace, Menlo, monospace';
  ctx.fillText(azBadge, W * 0.5, 12.5);

  // 4) Pre-snap strictly-visible targets onto continuous 2.5D skyline BEFORE anti-collision layout (zero post-layout mutation)
  const preSnapped = [];
  for (let i = 0; i < hz.targets.length; i++) {
    const t = hz.targets[i];
    if (!t || !t.visible) continue;
    const rawAng = Number.isFinite(Number(t.anchorAngleDeg)) ? Number(t.anchorAngleDeg) : Number(t.elevAngleDeg);
    const skyAng = prof ? hm.sampleHorizonRidgeAngle(prof, -1, t.azDeg) : null;
    const effAng = skyAng != null ? Math.min(rawAng, skyAng) : rawAng;
    if (effAng < pMin - 0.6 || effAng > pMax + 0.6) continue;
    preSnapped.push({ ...t, anchorAngleDeg: effAng });
  }
  const layout = hm.layoutHorizonLabels(preSnapped, hz.az, hz.fov, W, H, pMin, pMax);
  const snapped = layout.placed;
  const snappedExtra = Array.isArray(layout.extraDots) ? layout.extraDots : [];
  hz.placed = snapped;
  hz.extraDots = snappedExtra;
  hz.locked = snapped.find(p => p.isLocked) || snappedExtra.find(p => p.isLocked) || null;

  // Draw high-contrast clickable small diamonds for extra visible in-view peaks/hills whose text pill didn't fit
  const isMtnMode = hz.mode === 'mountains';
  for (let i = 0; i < snappedExtra.length; i++) {
    const it = snappedExtra[i];
    ctx.save();
    const r = it.isLocked ? 4.8 : 3.2;
    ctx.fillStyle = it.isLocked
      ? (isDay ? '#ea580c' : '#f59e0b')
      : (isMtnMode ? (isDay ? '#b45309' : '#e0a458') : (isDay ? '#0f172a' : '#cbd5e1'));
    ctx.strokeStyle = isDay ? '#ffffff' : '#0b111b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(it.x, it.y - r);
    ctx.lineTo(it.x + r, it.y);
    ctx.lineTo(it.x, it.y + r);
    ctx.lineTo(it.x - r, it.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 3-pass layered peak rendering so no leader line ever crosses through a neighboring pill's text:
  //   Pass 1: non-locked leader lines & summit diamonds
  //   Pass 2: non-locked pills strictly above all leader lines
  //   Pass 3: locked/focused peak last (leader + diamond + pill on top)
  const wide = W >= 620;
  const nonLocked = [];
  let lockedItem = null;
  for (let i = 0; i < hz.placed.length; i++) {
    const it = hz.placed[i];
    const isL = !!it.isLocked;
    const txt = it.name + ' · ' + it.eleM + 'm';
    const clipTxt = txt.length > (wide ? 28 : 20) ? it.name.slice(0, wide ? 19 : 12) + '… ' + it.eleM + 'm' : txt;
    const pillH = it.pillH || (wide ? 23 : 20);
    const font = (isL ? (wide ? '700 12.5px' : '700 11.5px') : (wide ? '700 11.5px' : '600 10.5px')) + ' system-ui, -apple-system, sans-serif';
    ctx.font = font;
    const tw = Math.min(wide ? 210 : 156, ctx.measureText(clipTxt).width + 16);
    const bx = Math.max(4, Math.min(W - tw - 4, it.lx - tw / 2));
    const by = it.ly - pillH / 2;
    const rec = { it, isL, clipTxt, pillH, font, tw, bx, by, depthAlpha: isL ? 1 : (it.depthBand <= 2 ? 0.98 : 0.92) };
    if (isL) lockedItem = rec;
    else nonLocked.push(rec);
  }

  const drawLeaderAndDiamond = (rec) => {
    const { it, isL, bx, by, tw, pillH, depthAlpha } = rec;
    ctx.save();
    ctx.globalAlpha = depthAlpha;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx + tw / 2, by + pillH);
    ctx.lineTo(it.x, it.y);
    ctx.strokeStyle = isDay ? 'rgba(255, 255, 255, 0.88)' : 'rgba(11, 17, 27, 0.86)';
    ctx.lineWidth = isL ? 3.8 : 2.8;
    ctx.stroke();

    ctx.strokeStyle = isL
      ? (isDay ? '#c2410c' : '#f59e0b')
      : (isMtnMode ? (isDay ? '#9a3412' : '#e0a458') : (isDay ? '#0f172a' : '#94a3b8'));
    ctx.lineWidth = isL ? 2.0 : 1.3;
    ctx.stroke();

    const r = isL ? 5.0 : (it.depthBand <= 1 ? 4.0 : 3.5);
    ctx.fillStyle = isL
      ? (isDay ? '#ea580c' : '#f59e0b')
      : (isMtnMode ? (isDay ? '#b45309' : '#e0a458') : (isDay ? '#0f172a' : '#e2e8f0'));
    ctx.strokeStyle = isDay ? '#ffffff' : '#0b111b';
    ctx.lineWidth = isL ? 2.0 : 1.6;
    ctx.beginPath();
    ctx.moveTo(it.x, it.y - r);
    ctx.lineTo(it.x + r, it.y);
    ctx.lineTo(it.x, it.y + r);
    ctx.lineTo(it.x - r, it.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  const drawPill = (rec) => {
    const { isL, clipTxt, pillH, font, tw, bx, by, depthAlpha } = rec;
    const rad = isTouchField ? 4 : 6;
    ctx.save();
    ctx.globalAlpha = isTouchField ? 1 : depthAlpha;
    ctx.font = font;
    ctx.save();
    if (!isTouchField) {
      ctx.shadowColor = isDay ? 'rgba(15, 23, 42, 0.18)' : 'rgba(3, 6, 12, 0.55)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1;
    }
    ctx.fillStyle = isTouchField
      ? (isL
        ? (isSun ? '#000000' : (isDay ? '#163C32' : '#2B7862'))
        : (isSun ? '#FFFFFF' : (isDay ? '#FAF8F4' : '#1A1E1C')))
      : (isL
        ? (isDay ? '#0f172a' : '#101824')
        : (isDay ? 'rgba(255, 255, 255, 0.97)' : 'rgba(20, 29, 40, 0.94)'));
    gHzRoundRect(ctx, bx, by, tw, pillH, rad);
    ctx.fill();
    ctx.restore();

    gHzRoundRect(ctx, bx, by, tw, pillH, rad);
    ctx.strokeStyle = isTouchField
      ? (isL
        ? (isSun ? '#000000' : (isDay ? '#163C32' : '#434C48'))
        : (isSun ? '#000000' : (isDay ? '#9E988C' : '#434C48')))
      : (isL
        ? '#f59e0b'
        : (isMtnMode ? (isDay ? '#9a3412' : '#d4974d') : (isDay ? '#0f172a' : '#647c99')));
    ctx.lineWidth = isL ? 1.5 : 1;
    ctx.stroke();

    ctx.fillStyle = isTouchField
      ? (isL ? (isSun ? '#FFFFFF' : '#FAF8F4') : (isSun ? '#000000' : (isDay ? '#141615' : '#ECEAE4')))
      : (isL ? '#ffffff' : (isDay ? '#0f172a' : '#eef2f6'));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clipTxt, bx + tw / 2, by + pillH / 2 + 0.5);
    ctx.restore();
  };

  for (let i = 0; i < nonLocked.length; i++) drawLeaderAndDiamond(nonLocked[i]);
  for (let i = 0; i < nonLocked.length; i++) drawPill(nonLocked[i]);
  if (lockedItem) {
    drawLeaderAndDiamond(lockedItem);
    drawPill(lockedItem);
  }
  ctx.restore();

  gHorizSyncMap(forceMap);
  gHorizUpdateFoot();
}
