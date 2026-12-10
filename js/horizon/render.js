// ViaPeak — 2.5D Horizon target reprojection, compass/label overlay rendering & footer HUD (Nivo 2)
import { hz, gHorizDirTxt, gGetHorizonSamplingSpec } from './state.js';
import { gSampleDemElev } from './dem.js';
import { gHorizSyncMap } from './map-sync.js';
import { gHzRoundRect, gHorizDrawTerrain } from './render-terrain.js';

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
  const t = hz.locked;
  const reachKm = (hz.lastReachM / 1000).toFixed(1);
  if (!t) {
    if (!hz.profile) {
      nmEl.textContent = 'Učitavam reljef i vrhove…';
    } else if (hz.placed.length === 0 && hz.extraDots.length === 0) {
      nmEl.textContent = hz.mode === 'mountains' ? 'Nema vidljivih planina' : 'Nema vidljivih vrhova';
    } else {
      nmEl.textContent = hz.mode === 'mountains' ? 'Usmjeri ka vidljivoj planini' : 'Usmjeri ka vidljivom vrhu';
    }
    subEl.textContent = 'Azimut ' + Math.round(((hz.az % 360) + 360) % 360) + '° ' + gHorizDirTxt(hz.az) + ' · Pogled do ' + reachKm + ' km · Klizi za 360°';
    if (bR) bR.disabled = true;
    if (bN) bN.disabled = true;
    if (bI) bI.disabled = true;
    return;
  }
  const hm = globalThis.HikeMath;
  const det = hm.formatHorizonTargetDetails(t, hz.obs);
  const extra = hz.mode === 'peaks'
    ? (t.mountain ? '<small>(' + esc(t.mountain) + ')</small>' : '')
    : (t.peakName && t.peakName !== t.name ? '<small>vrh ' + esc(t.peakName) + '</small>' : '');
  nmEl.innerHTML = esc(t.name) + extra;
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
  const halfFov = hz.fov / 2;

  gHorizDrawTerrain(ctx, { W, H, isDay, prof, spec, topPad, botPad, angToY, halfFov });

  // 3) Top compass tape (N / NE / E / SE / S / SW / W / NW + 5 deg ticks)
  ctx.fillStyle = isDay ? 'rgba(255, 255, 255, 0.92)' : 'rgba(8, 14, 20, 0.86)';
  ctx.fillRect(0, 0, W, 24);
  ctx.strokeStyle = isDay ? 'rgba(15, 23, 42, 0.18)' : 'rgba(255, 255, 255, 0.14)';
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
      ctx.fillStyle = card === 'N' ? (isDay ? '#dc2626' : '#ff6b5e') : (isDay ? '#0f172a' : '#e2e8f0');
      ctx.font = '700 11px ui-monospace, Menlo, monospace';
      ctx.fillText(card, x, 11);
      ctx.strokeStyle = card === 'N' ? (isDay ? '#dc2626' : '#ff6b5e') : (isDay ? 'rgba(15,23,42,0.52)' : 'rgba(226,232,240,0.52)');
      ctx.beginPath(); ctx.moveTo(x, 19); ctx.lineTo(x, 24); ctx.stroke();
    } else if (normD % 15 === 0) {
      ctx.fillStyle = isDay ? '#334155' : 'rgba(186, 203, 217, 0.78)';
      ctx.font = '600 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText(normD + '°', x, 11);
      ctx.strokeStyle = isDay ? 'rgba(51, 65, 85, 0.45)' : 'rgba(186, 203, 217, 0.42)';
      ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, 24); ctx.stroke();
    } else {
      ctx.strokeStyle = isDay ? 'rgba(51, 65, 85, 0.25)' : 'rgba(186, 203, 217, 0.24)';
      ctx.beginPath(); ctx.moveTo(x, 21); ctx.lineTo(x, 24); ctx.stroke();
    }
  }

  // Center sighting crosshair line (white halo + high-contrast amber-vermilion dash) + live azimuth badge
  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(W * 0.5, 24); ctx.lineTo(W * 0.5, H); ctx.stroke();
  ctx.strokeStyle = isDay ? 'rgba(217, 119, 6, 0.82)' : 'rgba(251, 191, 36, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(W * 0.5, 24); ctx.lineTo(W * 0.5, H); ctx.stroke();
  ctx.restore();
  const azBadge = Math.round(((hz.az % 360) + 360) % 360) + '° ' + gHorizDirTxt(hz.az);
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = isDay ? '#020617' : '#64748b';
  ctx.lineWidth = 1.1;
  gHzRoundRect(ctx, W * 0.5 - 35, 3, 70, 18, 5);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 10.5px ui-monospace, Menlo, monospace';
  ctx.fillText(azBadge, W * 0.5, 12.5);

  // 4) Anti-collided strictly-visible peaks/mountains snapped 0.00px onto the continuous 2.5D terrain surface
  const layout = hm.layoutHorizonLabels(hz.targets, hz.az, hz.fov, W, H, pMin, pMax);
  const snapTo25D = (it) => {
    const rawAng = Number.isFinite(Number(it.anchorAngleDeg)) ? Number(it.anchorAngleDeg) : Number(it.elevAngleDeg);
    const skyAng = prof ? hm.sampleHorizonRidgeAngle(prof, -1, it.azDeg) : null;
    const effAng = skyAng != null ? Math.min(rawAng, skyAng) : rawAng;
    if (effAng < pMin - 0.6 || effAng > pMax + 0.6) return null;
    it.y = Math.max(topPad + 2, Math.min(H - botPad, angToY(effAng)));
    if (it.ly != null && it.ly > it.y - 16) it.ly = Math.max(topPad + 12, it.y - 18);
    return it;
  };
  const snapped = [];
  for (let i = 0; i < layout.placed.length; i++) {
    const ok = snapTo25D({ ...layout.placed[i] });
    if (ok) snapped.push(ok);
  }
  const snappedExtra = [];
  const rawExtra = Array.isArray(layout.extraDots) ? layout.extraDots : [];
  for (let i = 0; i < rawExtra.length; i++) {
    const ok = snapTo25D({ ...rawExtra[i] });
    if (ok) snappedExtra.push(ok);
  }
  hz.placed = snapped;
  hz.extraDots = snappedExtra;
  hz.locked = snapped.find(p => p.isLocked) || snappedExtra.find(p => p.isLocked) || null;

  // Draw high-contrast clickable small diamonds for extra visible in-view peaks/hills whose text pill didn't fit
  const isMtnMode = hz.mode === 'mountains';
  for (let i = 0; i < snappedExtra.length; i++) {
    const it = snappedExtra[i];
    ctx.save();
    const r = it.isLocked ? 4.8 : 3.2;
    ctx.fillStyle = it.isLocked ? '#ea580c' : (isMtnMode ? '#b45309' : '#0f172a');
    ctx.strokeStyle = '#ffffff';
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

  // Draw non-locked first, locked last on top — high-contrast ink & white-halo styling for white-and-black hills
  const drawOrder = hz.placed.slice().sort((a, b) => (a.isLocked ? 1 : 0) - (b.isLocked ? 1 : 0));
  for (let i = 0; i < drawOrder.length; i++) {
    const it = drawOrder[i];
    const isL = it.isLocked;
    const isMtn = hz.mode === 'mountains';
    const depthAlpha = isL ? 1 : (it.depthBand <= 2 ? 0.98 : 0.92);

    ctx.save();
    ctx.globalAlpha = depthAlpha;
    // High-contrast leader line with crisp white halo so it never blends into black ridge lines or vanishes on white hills
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(it.lx, it.ly + 9);
    ctx.lineTo(it.x, it.y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = isL ? 3.8 : 2.8;
    ctx.stroke();

    ctx.strokeStyle = isL ? '#c2410c' : (isMtn ? '#9a3412' : '#0f172a');
    ctx.lineWidth = isL ? 2.0 : 1.3;
    ctx.stroke();

    // Ridge-glued summit diamond with crisp white outer ring + high-contrast dark fill
    const r = isL ? 5.0 : (it.depthBand <= 1 ? 4.0 : 3.5);
    ctx.fillStyle = isL ? '#ea580c' : (isMtn ? '#b45309' : '#0f172a');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = isL ? 2.0 : 1.6;
    ctx.beginPath();
    ctx.moveTo(it.x, it.y - r);
    ctx.lineTo(it.x + r, it.y);
    ctx.lineTo(it.x, it.y + r);
    ctx.lineTo(it.x - r, it.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Label pill (adaptive larger crisp type on PC/wide screens)
    const wide = W >= 620;
    const txt = it.name + ' · ' + it.eleM + 'm';
    const clipTxt = txt.length > (wide ? 28 : 20) ? it.name.slice(0, wide ? 19 : 12) + '… ' + it.eleM + 'm' : txt;
    const pillH = wide ? 23 : 20;
    ctx.font = (isL ? (wide ? '700 12.5px' : '700 11.5px') : (wide ? '700 11.5px' : '600 10.5px')) + ' system-ui, -apple-system, sans-serif';
    const tw = Math.min(wide ? 210 : 156, ctx.measureText(clipTxt).width + 16);
    const bx = Math.max(4, Math.min(W - tw - 4, it.lx - tw / 2));
    const by = it.ly - pillH / 2;

    // Subtle lift shadow so crisp white pills separate cleanly even when overlapping white ridges
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    if (isL) {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#f59e0b';
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
      ctx.strokeStyle = isMtn ? '#9a3412' : '#0f172a';
    }
    ctx.lineWidth = isL ? 1.8 : 1.25;
    gHzRoundRect(ctx, bx, by, tw, pillH, 6);
    ctx.fill();
    ctx.restore();
    gHzRoundRect(ctx, bx, by, tw, pillH, 6);
    ctx.strokeStyle = isL ? '#f59e0b' : (isMtn ? '#9a3412' : '#0f172a');
    ctx.lineWidth = isL ? 1.8 : 1.25;
    ctx.stroke();

    ctx.fillStyle = isL ? '#ffffff' : '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clipTxt, bx + tw / 2, by + pillH / 2 + 0.5);
    ctx.restore();
  }
  ctx.restore();

  gHorizSyncMap(forceMap);
  gHorizUpdateFoot();
}
