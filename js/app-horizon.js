// ViaPeak — 1:1 2.5D Terrain Horizon (Full-HD DEM, Optical Zoom & Peak DB)
/* ---------- 1:1 2.5D Reljefni horizont (Dual-res Terrarium DEM + Globalna baza + 2D Karta) ---------- */
import {
  G_HORIZ_FOV,
  G_HORIZ_DEFAULT_ZOOM,
  hz,
  gHorizDirTxt,
  gGetHorizonSamplingSpec,
  gBuildHorizonPanoCanvas,
  gHorizSyncFitBtn,
  gHorizSyncCompBtn
} from './horizon/state.js';
import {
  G_DEM_CACHE_NAME,
  gSampleDemElev,
  gLoadDemGridProgressive
} from './horizon/dem.js';
import {
  G_MVT_CACHE_NAME,
  gGetOpenFreeMapTileTemplate
} from './horizon/mvt-peaks.js';
import {
  gLoadHorizOsmCache,
  gCollectLocalHorizonTargets,
  gFetchHorizonOsmTargets
} from './horizon/targets.js';
import {
  gHorizBindMapSyncHandlers,
  gHorizSyncMap,
  gHorizFrameMap,
  gHorizMapZoom
} from './horizon/map-sync.js';

function gHorizReproject() {
  if (!hz.obs) return;
  if (!hz.profile && !hz.demDone) {
    hz.targets = [];
    gHorizDraw(false);
    return;
  }
  hz.targets = HikeMath.projectHorizonTargets(hz.obs, hz.rawTargets, hz.profile, {
    mode: hz.mode,
    maxDistKm: 80,
    sampleElevFn: gSampleDemElev
  });
  const visCnt = hz.targets.filter(t => t.visible).length;
  if ($('hzVisCnt')) $('hzVisCnt').textContent = String(visCnt);
  gHorizDraw(true);
  if (hz.drawerMode === 'list') gHorizRenderDrawer();
}

function gHorizUpdateFoot() {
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
  const det = HikeMath.formatHorizonTargetDetails(t, hz.obs);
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

function gHzRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function gHzTraceSmoothCurve(ctx, pts, continuePath = false) {
  if (!pts || pts.length < 2) return;
  if (!continuePath) ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = 0.5 * (pts[i].x + pts[i + 1].x);
    const my = 0.5 * (pts[i].y + pts[i + 1].y);
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

function gHorizDraw(forceMap = false) {
  if (!hz.on) return;
  const cvs = $('gHorizCvs'), stg = $('hzStage');
  if (!cvs || !stg) return;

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
  const pr = HikeMath.calcHorizonPitchRange(prof, hz.az, hz.fov, W, H, hz.pitchOff);
  const pMin = pr.pMin, pMax = pr.pMax, pSpan = pr.pSpan;
  const topPad = 30, botPad = 14, plotH = Math.max(40, H - topPad - botPad);
  const angToY = (deg) => topPad + (1 - (deg - pMin) / pSpan) * plotH;

  const isDay = (document.body.dataset.theme || 'day') === 'day';

  // 1) Crisp alpine sky backdrop engineered for maximal contrast against white hills & black ridge ink
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  if (isDay) {
    sky.addColorStop(0, '#6ba8d8');
    sky.addColorStop(0.45, '#a4ceec');
    sky.addColorStop(0.84, '#d9ecf9');
    sky.addColorStop(1, '#eaf5fc');
  } else {
    sky.addColorStop(0, '#0c1a28');
    sky.addColorStop(0.46, '#182e42');
    sky.addColorStop(0.84, '#27435c');
    sky.addColorStop(1, '#182a3b');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Subtle 0-degree eye-level horizon reference line
  const y0 = angToY(0);
  if (y0 > topPad + 6 && y0 < H - botPad) {
    ctx.save();
    ctx.strokeStyle = isDay ? 'rgba(15, 23, 42, 0.22)' : 'rgba(226, 232, 240, 0.24)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(W, y0); ctx.stroke();
    ctx.restore();
  }

  // 2) Direct HiDPI Minimalist Cartographic Relief: pure white to soft pale-gray depth layers
  //    with delicate relief shading and razor-sharp vector black ridge & skyline contour lines
  const halfFov = hz.fov / 2;
  if (prof && prof.skyline && prof.skyline.length) {
    const cols = spec.skylineCols;
    const skyPts = [];
    for (let c = 0; c <= cols; c++) {
      const az = hz.az - halfFov + (c / cols) * hz.fov;
      const a = HikeMath.sampleHorizonRidgeAngle(prof, -1, az);
      if (a != null && a > -22) skyPts.push({ x: (c / cols) * W, y: angToY(a) });
    }

    if (skyPts.length >= 2) {
      // 2A) Clip to exact smooth outer mountain silhouette so top edge is 100% vector anti-aliased
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(skyPts[0].x, H + 2);
      ctx.lineTo(skyPts[0].x, skyPts[0].y);
      gHzTraceSmoothCurve(ctx, skyPts, true);
      ctx.lineTo(skyPts[skyPts.length - 1].x, H + 2);
      ctx.closePath();
      // Distant alpine silhouette base (very light pale cool-white for depth separation)
      ctx.fillStyle = '#e4eaf0';
      ctx.fill();
      ctx.clip();

      // 2B) Smooth white-to-light-gray depth bands from far (16-30km) to nearest foreground (0-3km pure white)
      if (Array.isArray(prof.bands) && prof.bands.length >= 4) {
        const bandFills = ['#ffffff', '#fafbfd', '#f2f5f8', '#eaeff4'];
        for (let b = 3; b >= 0; b--) {
          let seg = [];
          const flushSeg = () => {
            if (seg.length < 2) { seg = []; return; }
            ctx.beginPath();
            ctx.moveTo(seg[0].x, H + 2);
            ctx.lineTo(seg[0].x, seg[0].y);
            gHzTraceSmoothCurve(ctx, seg, true);
            ctx.lineTo(seg[seg.length - 1].x, H + 2);
            ctx.closePath();
            ctx.fillStyle = bandFills[b];
            ctx.fill();
            seg = [];
          };
          for (let c = 0; c <= cols; c++) {
            const az = hz.az - halfFov + (c / cols) * hz.fov;
            const a = HikeMath.sampleHorizonRidgeAngle(prof, b, az);
            if (a != null && a > -22) {
              seg.push({ x: (c / cols) * W, y: angToY(a) });
            } else {
              flushSeg();
            }
          }
          flushSeg();
        }
      }

      // 2C) Delicate 3D directional hillshade wash from visSpans (soft graphite facet shading on white hills)
      if (prof.visSpans && prof.numRays) {
        const { rayOffsets, angLo, angHi, distM, shade } = prof.visSpans;
        const numRays = prof.numRays;
        const stepDeg = 360 / numRays;
        const viewAz = (((hz.az % 360) + 360) % 360);
        const startIdx = Math.floor((viewAz - halfFov - stepDeg) / stepDeg);
        const endIdx = Math.ceil((viewAz + halfFov + stepDeg) / stepDeg);
        const pxPerRay = (stepDeg / hz.fov) * W;
        const stripW = Math.max(1.2, pxPerRay * 1.25);

        for (let idx = startIdx; idx <= endIdx; idx++) {
          const r = ((idx % numRays) + numRays) % numRays;
          const relAz = idx * stepDeg - viewAz;
          const x = W * 0.5 + (relAz / hz.fov) * W - stripW * 0.5;
          const iStart = rayOffsets[r];
          const iEnd = rayOffsets[r + 1];
          for (let i = iStart; i < iEnd; i++) {
            const sVal = shade[i];
            if (sVal >= 0.60) continue;
            const yTop = angToY(angHi[i]);
            const yBot = angToY(angLo[i]);
            if (yBot < 0 || yTop > H) continue;
            const dKm = Math.max(0.1, distM[i] / 1000);
            const depth = Math.max(0, Math.min(1, Math.log(1 + dKm * 0.24) / Math.log(1 + 80 * 0.24)));
            const alpha = Math.min(0.145, (0.60 - sVal) * (0.26 - depth * 0.10));
            if (alpha < 0.012) continue;
            const cTop = Math.max(0, yTop);
            const cBot = Math.min(H, yBot);
            if (cBot <= cTop) continue;
            ctx.fillStyle = 'rgba(15, 23, 42, ' + alpha.toFixed(3) + ')';
            ctx.fillRect(x, cTop, stripW, cBot - cTop + 0.5);
          }
        }
      }

      // 2D) Crisp continuous black interior ridge crest curves separating overlapping mountains
      const ridgeChains = HikeMath.extractHorizonRidgeChains(prof, hz.az, hz.fov);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let k = 0; k < ridgeChains.length; k++) {
        const ch = ridgeChains[k];
        const pts = [];
        for (let p = 0; p < ch.pts.length; p++) {
          const x = W * 0.5 + (ch.pts[p].relAz / hz.fov) * W;
          const y = angToY(ch.pts[p].ang);
          pts.push({ x, y });
        }
        if (pts.length < 2) continue;

        const dKm = ch.distM / 1000;
        const rgb = HikeMath.shadeHorizonTerrainPixel(ch.distM, 0.5, false, true);
        const lw = dKm < 5 ? (W >= 768 ? 1.75 : 1.5) : (dKm < 18 ? (W >= 768 ? 1.35 : 1.15) : (W >= 768 ? 1.05 : 0.92));

        // Subtle pure-white inner edge directly below foreground ridge line for crisp overlap clarity
        ctx.save();
        ctx.beginPath();
        const haloPts = pts.map(pt => ({ x: pt.x, y: pt.y + 1.0 }));
        gHzTraceSmoothCurve(ctx, haloPts);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
        ctx.lineWidth = lw + 1.2;
        ctx.stroke();
        ctx.restore();

        // Razor-sharp black ridge contour stroke
        ctx.beginPath();
        gHzTraceSmoothCurve(ctx, pts);
        ctx.strokeStyle = 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';
        ctx.lineWidth = lw;
        ctx.stroke();
      }
      ctx.restore(); // end mountain silhouette clip

      // 2E) Razor-sharp outer jet-black skyline line along the full horizon silhouette
      ctx.save();
      ctx.beginPath();
      gHzTraceSmoothCurve(ctx, skyPts);
      ctx.strokeStyle = '#0b0f14';
      ctx.lineWidth = W >= 768 ? 1.9 : 1.65;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
  }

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
  const layout = HikeMath.layoutHorizonLabels(hz.targets, hz.az, hz.fov, W, H, pMin, pMax);
  const snapTo25D = (it) => {
    const rawAng = Number.isFinite(Number(it.anchorAngleDeg)) ? Number(it.anchorAngleDeg) : Number(it.elevAngleDeg);
    const skyAng = prof ? HikeMath.sampleHorizonRidgeAngle(prof, -1, it.azDeg) : null;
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

function gHorizOnHeading(deg) {
  if (!hz.on || !hz.followComp || !Number.isFinite(deg)) return;
  hz.az = ((deg % 360) + 360) % 360;
  const dAz = Math.abs((((hz.az - hz.lastFrameAz) % 360) + 540) % 360 - 180);
  gHorizDraw(dAz >= 16);
}

function gHorizSetMode(m) {
  hz.mode = m === 'mountains' ? 'mountains' : 'peaks';
  hz.pitchOff = 0;
  if ($('hzModePeaks')) {
    $('hzModePeaks').classList.toggle('on', hz.mode === 'peaks');
    $('hzModePeaks').setAttribute('aria-selected', hz.mode === 'peaks' ? 'true' : 'false');
  }
  if ($('hzModeMtn')) {
    $('hzModeMtn').classList.toggle('on', hz.mode === 'mountains');
    $('hzModeMtn').setAttribute('aria-selected', hz.mode === 'mountains' ? 'true' : 'false');
  }
  gHorizReproject();
}

function gHorizToggleCompass() {
  hz.followComp = !hz.followComp;
  if (hz.followComp) {
    compassListen();
    if (Number.isFinite(hdg)) hz.az = ((hdg % 360) + 360) % 360;
  }
  gHorizSyncCompBtn();
  gHorizDraw(true);
}

function gHorizNudge(deltaDeg) {
  hz.followComp = false;
  hz.az = (((hz.az + deltaDeg) % 360) + 360) % 360;
  gHorizSyncCompBtn();
  gHorizDraw(true);
}

function gHorizGloveItems(zone) {
  const elHz = $('gHoriz');
  if (!elHz || !hz.on) return [];
  const vis = el => {
    if (!el || el.disabled) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  };
  if (zone === 'drawer') {
    const dr = $('hzDrawer');
    if (!dr || !hz.drawerMode) return [];
    return [...dr.querySelectorAll('.hzInfoActs button, .hzDrTabs button, .hzListRow')].filter(vis);
  }
  if (zone === 'acts') {
    return [$('hzActRoute'), $('hzActNav'), $('hzActInfo')].filter(vis);
  }
  if (zone === 'head') {
    return [$('hzModePeaks'), $('hzModeMtn'), $('hzListBtn'), $('hzCompBtn')].filter(vis);
  }
  return [];
}

function gHorizGloveRenderFocus() {
  const elHz = $('gHoriz');
  if (!elHz) return;
  elHz.querySelectorAll('.g-sel').forEach(el => el.classList.remove('g-sel'));
  if (!hz.on || (typeof gTouchMode !== 'undefined' && gTouchMode)) return;
  const zone = hz.drawerMode ? 'drawer' : hz.gloveZone;
  if (zone === 'pano') return;
  const items = gHorizGloveItems(zone);
  if (!items.length) {
    if (!hz.drawerMode) hz.gloveZone = 'pano';
    return;
  }
  hz.gloveIdx = ((hz.gloveIdx % items.length) + items.length) % items.length;
  const el = items[hz.gloveIdx];
  el.classList.add('g-sel');
  try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
}

function gHorizGloveKey(k, fast = false) {
  if (hz.drawerMode) {
    if (k === 'back') { gBeep(false); gHorizCloseDrawer(); return; }
    const items = gHorizGloveItems('drawer');
    if (!items.length) return;
    if (k === 'up' || k === 'left') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + items.length) % items.length; gHorizGloveRenderFocus(); return; }
    if (k === 'down' || k === 'right') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % items.length; gHorizGloveRenderFocus(); return; }
    if (k === 'ok') { gBeep(true); items[Math.max(0, Math.min(items.length - 1, hz.gloveIdx))].click(); return; }
    return;
  }
  if (k === 'zin') { gBeep(false); gHorizMapZoom(1); return; }
  if (k === 'zout') { gBeep(false); gHorizMapZoom(-1); return; }

  if (hz.gloveZone === 'acts') {
    const acts = gHorizGloveItems('acts');
    if (!acts.length) { hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); }
    else {
      if (k === 'left') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + acts.length) % acts.length; gHorizGloveRenderFocus(); return; }
      if (k === 'right') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % acts.length; gHorizGloveRenderFocus(); return; }
      if (k === 'ok') { gBeep(true); acts[Math.max(0, Math.min(acts.length - 1, hz.gloveIdx))].click(); return; }
      if (k === 'up' || k === 'back') { gBeep(false); hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); return; }
      if (k === 'down') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % acts.length; gHorizGloveRenderFocus(); return; }
      return;
    }
  }

  if (hz.gloveZone === 'head') {
    const head = gHorizGloveItems('head');
    if (!head.length) { hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); }
    else {
      if (k === 'left') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + head.length) % head.length; gHorizGloveRenderFocus(); return; }
      if (k === 'right') { gBeep(false); hz.gloveIdx = (hz.gloveIdx + 1) % head.length; gHorizGloveRenderFocus(); return; }
      if (k === 'ok') { gBeep(true); head[Math.max(0, Math.min(head.length - 1, hz.gloveIdx))].click(); gHorizGloveRenderFocus(); return; }
      if (k === 'down' || k === 'back') { gBeep(false); hz.gloveZone = 'pano'; gHorizGloveRenderFocus(); return; }
      if (k === 'up') { gBeep(false); hz.gloveIdx = (hz.gloveIdx - 1 + head.length) % head.length; gHorizGloveRenderFocus(); return; }
      return;
    }
  }

  // Default zone: 'pano' — pan 360° with left/right, step down to Ruta/Vodi/Info, step up to header controls
  if (k === 'back') { gBeep(false); gCloseHorizon(); return; }
  if (k === 'left') { gBeep(false); gHorizNudge(-(fast ? 10 : 5)); return; }
  if (k === 'right') { gBeep(false); gHorizNudge(fast ? 10 : 5); return; }
  if (k === 'down') {
    const acts = gHorizGloveItems('acts');
    if (acts.length) {
      gBeep(false); hz.gloveZone = 'acts'; hz.gloveIdx = 0; gHorizGloveRenderFocus();
    } else {
      gBeep(true); gHorizSetMode(hz.mode === 'peaks' ? 'mountains' : 'peaks');
    }
    return;
  }
  if (k === 'up') {
    const head = gHorizGloveItems('head');
    if (head.length) {
      gBeep(false); hz.gloveZone = 'head'; hz.gloveIdx = 0; gHorizGloveRenderFocus();
    }
    return;
  }
  if (k === 'ok') {
    const acts = gHorizGloveItems('acts');
    if (acts.length) {
      gBeep(true); hz.gloveZone = 'acts'; hz.gloveIdx = 0; gHorizGloveRenderFocus();
    } else {
      gBeep(true); gHorizToggleCompass();
    }
  }
}

function gHorizCloseDrawer() {
  hz.drawerMode = '';
  hz.detailTgt = null;
  const dr = $('hzDrawer');
  if (dr) { dr.classList.remove('on'); dr.setAttribute('aria-hidden', 'true'); }
  if ($('hzListBtn')) $('hzListBtn').classList.remove('on');
  hz.gloveZone = 'pano';
  hz.gloveIdx = 0;
  gHorizGloveRenderFocus();
}

function gHorizToggleList() {
  if (hz.drawerMode === 'list') { gHorizCloseDrawer(); return; }
  hz.drawerMode = 'list';
  gHorizRenderDrawer();
}

function gHorizSetListTab(tab) {
  hz.listTab = tab === 'all' ? 'all' : 'view';
  gHorizRenderDrawer();
}

function gHorizOpenDetail(customTgt = null) {
  const t = customTgt || hz.locked;
  if (!t) return;
  hz.detailTgt = t;
  hz.drawerMode = 'detail';
  gHorizRenderDrawer();
}

function gHorizPickFromList(idx, tab) {
  const vl = HikeMath.buildHorizonVisibleList(hz.targets, hz.az, hz.fov);
  const arr = tab === 'all' ? vl.allVisible : vl.inView;
  const t = arr[idx];
  if (!t) return;
  gHorizCloseDrawer();
  hz.followComp = false;
  hz.az = t.azDeg;
  hz.pitchOff = 0;
  gHorizSyncCompBtn();
  gHorizDraw(true);
}

function gHorizRenderDrawer() {
  const dr = $('hzDrawer');
  if (!dr || !hz.drawerMode) return;
  if ($('hzListBtn')) $('hzListBtn').classList.toggle('on', hz.drawerMode === 'list');
  if (hz.drawerMode === 'detail' && hz.detailTgt) {
    const t = hz.detailTgt;
    const det = HikeMath.formatHorizonTargetDetails(t, hz.obs);
    const relSign = det.relElevM >= 0 ? '+' : '−';
    const subMtn = hz.mode === 'peaks'
      ? (t.mountain ? 'Planina / masiv: ' + esc(t.mountain) : '')
      : (t.peakName && t.peakName !== t.name ? 'Najviši vrh: ' + esc(t.peakName) : '');
    dr.innerHTML =
      '<div class="hzDrHd">' +
        '<b><span class="hzBadge">' + esc(det.typeLabel) + '</span>' + esc(t.name) + '</b>' +
      '</div>' +
      '<div class="hzDrBody">' +
        (subMtn ? '<div class="hzInfoSub">' + subMtn + '</div>' : '') +
        '<div class="hzInfoGrid">' +
          '<div class="hzInfoBox"><span>Nadmorska visina</span><b>' + det.eleM + ' m (' + relSign + Math.abs(det.relElevM) + ' m)</b></div>' +
          '<div class="hzInfoBox"><span>Udaljenost (zračno)</span><b>' + esc(det.distTxt) + '</b></div>' +
          '<div class="hzInfoBox"><span>Azimut / Pravac</span><b>' + det.azDeg + '° ' + esc(det.dirTxt) + '</b></div>' +
          '<div class="hzInfoBox"><span>Ugao / Nagib</span><b>' + (det.elevAngleDeg >= 0 ? '+' : '') + det.elevAngleDeg.toFixed(1) + '° · ' + (det.gradePct >= 0 ? '+' : '') + det.gradePct + '%</b></div>' +
          '<div class="hzInfoBox"><span>Sloj dubine</span><b>' + esc(det.depthLabel) + '</b></div>' +
          '<div class="hzInfoBox"><span>Okvirno pješke</span><b>' + (det.estHikeTxt ? esc(det.estHikeTxt) : 'Daleki horizont') + '</b></div>' +
        '</div>' +
        '<div class="hzInfoSub">GPS: ' + esc(det.coordsTxt) + '</div>' +
        '<div class="hzInfoActs">' +
          '<button onclick="gHorizAct(\'route\', gHorizDetailTgt)">' + gIco('route', 'xs') + ' Ruta do vrha</button>' +
          '<button class="sec" onclick="gHorizAct(\'nav\', gHorizDetailTgt)">' + gIco('nav', 'xs') + ' Vodi pravcem</button>' +
          '<button class="sec" onclick="gHorizAct(\'wx\', gHorizDetailTgt)">' + gIco('cloudSun', 'xs') + ' Vrijeme gore</button>' +
          '<button class="sec" onclick="gHorizAct(\'mark\', gHorizDetailTgt)">' + gIco('pin', 'xs') + ' Spremi marker</button>' +
        '</div>' +
      '</div>';
  } else {
    const vl = HikeMath.buildHorizonVisibleList(hz.targets, hz.az, hz.fov);
    if (hz.listTab === 'view' && vl.inViewCount === 0 && vl.totalCount > 0) hz.listTab = 'all';
    const items = hz.listTab === 'all' ? vl.allVisible : vl.inView;
    const rowsHtml = items.length ? items.map((t, idx) => {
      const det = HikeMath.formatHorizonTargetDetails(t, hz.obs);
      const sign = det.relElevM >= 0 ? '+' : '−';
      const parent = hz.mode === 'peaks' && t.mountain ? ' · ' + esc(t.mountain) : (hz.mode === 'mountains' && t.peakName && t.peakName !== t.name ? ' · vrh ' + esc(t.peakName) : '');
      return '<button class="hzListRow' + (t.inView ? ' in-view' : '') + '" onclick="gHorizPickFromList(' + idx + ',\'' + hz.listTab + '\')">' +
        '<div class="hzListRowMain">' +
          '<b><span class="hzBadge">' + esc(det.typeLabel) + '</span>' + esc(t.name) + '</b>' +
          '<small>' + det.eleM + ' m (' + sign + Math.abs(det.relElevM) + ' m)' + parent + '</small>' +
        '</div>' +
        '<div class="hzListRowR">' + esc(det.distTxt) + '<span>' + det.azDeg + '° ' + esc(det.dirTxt) + '</span></div>' +
      '</button>';
    }).join('') : '<div class="hzInfoSub" style="padding:12px 2px">Nema vidljivih ' + (hz.mode === 'mountains' ? 'planina' : 'vrhova') + ' u ovom prikazu.</div>';

    dr.innerHTML =
      '<div class="hzDrHd">' +
        '<b>Vidljivi ' + (hz.mode === 'mountains' ? 'masivi' : 'vrhovi i brda') + '</b>' +
        '<div class="hzDrTabs">' +
          '<button class="hzDrTab' + (hz.listTab === 'view' ? ' on' : '') + '" onclick="gHorizSetListTab(\'view\')">U kadru (' + vl.inViewCount + ')</button>' +
          '<button class="hzDrTab' + (hz.listTab === 'all' ? ' on' : '') + '" onclick="gHorizSetListTab(\'all\')">Svih 360° (' + vl.totalCount + ')</button>' +
        '</div>' +
      '</div>' +
      '<div class="hzDrBody">' + rowsHtml + '</div>';
  }
  dr.classList.add('on');
  dr.setAttribute('aria-hidden', 'false');
  hz.gloveIdx = 0;
  gHorizGloveRenderFocus();
}

function gHorizAct(kind, customTgt = null) {
  const t = customTgt || hz.locked;
  if (!t) return;
  const ll = L.latLng(t.lat, t.lng);
  const fullName = hz.mode === 'peaks' && t.mountain ? t.name + ' (' + t.mountain + ')' : t.name;
  gCloseHorizon();
  if (kind === 'route') {
    routeToPoint(ll, fullName);
  } else if (kind === 'nav') {
    navTo(ll, fullName);
    gUpdateCross(); gTickHud();
  } else if (kind === 'wx') {
    gOpenWeather(ll, fullName);
  } else if (kind === 'mark') {
    markForm({ lat: t.lat, lng: t.lng, name: fullName, cat: t.subKind === 'viewpoint' ? 'vidikovac' : 'vrh' });
  }
}

async function gOpenHorizon(customPt = null, customLabel = '') {
  if (typeof gMenuClose === 'function') gMenuClose();
  sheet(); closeSearch();
  if (calOn) calToggle(false);
  if (typeof globalThis.gTerrain3dIsActive === 'function' && globalThis.gTerrain3dIsActive() && typeof globalThis.gTerrain3dExit === 'function') {
    globalThis.gTerrain3dExit(true, true);
  }
  const pt = customPt || (me ? me : map.getCenter());
  const isMe = !customPt && !!me;
  const initEle = isMe && meAlt != null && isFinite(meAlt) ? Math.round(meAlt) : null;
  hz.obs = { lat: pt.lat, lng: pt.lng, ele: initEle, label: customLabel || (isMe ? 'Moja lokacija' : fmtLL(pt)) };
  hz.on = true;
  const initZ = HikeMath.calcHorizonZoomFov(G_HORIZ_FOV, G_HORIZ_DEFAULT_ZOOM);
  hz.zoom = initZ.zoom;
  hz.fov = initZ.fovDeg;
  hz.gloveZone = 'pano';
  hz.gloveIdx = 0;
  hz.pitchOff = 0;
  hz.panoCvs = null;
  hz.panoMeta = null;
  hz.mapManualZoom = false;
  hz.demDone = false;
  gHorizCloseDrawer();
  gHorizSyncFitBtn();
  hz.profile = null;
  // Seed immediately with user markers + offline points + permanently cached OSM peaks for instant 0ms display!
  const cachedOsm = gLoadHorizOsmCache(pt.lat, pt.lng) || [];
  hz.rawTargets = gCollectLocalHorizonTargets().concat(cachedOsm);
  hz.targets = [];
  hz.placed = [];
  hz.extraDots = [];
  hz.locked = null;
  if ($('hzVisCnt')) $('hzVisCnt').textContent = '0';
  hz.prevMapRot = mapRot;
  hz.prevLocLock = locLock;
  locLock = false;
  if (mapRot) setMapRot(false);
  document.body.classList.add('horiz-on');
  $('gHoriz').classList.add('on');
  hz.followComp = !!(gotOri || gpsMode);
  hz.az = Number.isFinite(hdg) && (gotOri || gpsMode) ? ((hdg % 360) + 360) % 360 : 295;
  gHorizSyncCompBtn();
  gHorizSetMode(hz.mode);
  if ($('hzObsTxt')) $('hzObsTxt').textContent = hz.obs.label + (initEle != null ? ' · ' + initEle + ' m' : '');
  if ($('hzLoad')) { $('hzLoad').textContent = 'Učitavam 2.5D reljef…'; $('hzLoad').classList.add('on'); }
  gUpdateCross(); gTickHud();
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
  setTimeout(() => { map.invalidateSize(); gHorizFrameMap(); gHorizDraw(true); }, 40);
  if (gotOri || window.DeviceOrientationEvent) { try { compassListen(); } catch (e) {} }

  const seq = ++hz.reqSeq;
  let autoAimed = false;
  const rebuildProfile = (allowAutoAim) => {
    if (seq !== hz.reqSeq || !hz.on) return;
    const demObsEle = gSampleDemElev(pt.lat, pt.lng);
    if (demObsEle != null && Number.isFinite(demObsEle)) {
      hz.obs.ele = Math.round(demObsEle);
      if ($('hzObsTxt')) $('hzObsTxt').textContent = hz.obs.label + ' · ' + hz.obs.ele + ' m';
    }
    const spec = gGetHorizonSamplingSpec();
    hz.profile = HikeMath.computeHorizonProfile(pt.lat, pt.lng, hz.obs.ele || 350, gSampleDemElev, {
      numRays: spec.numRays, stepCount: spec.stepCount, eyeHeightM: 2, maxDistM: 80000
    });
    gBuildHorizonPanoCanvas(hz.profile);
    gHorizReproject();
    if (allowAutoAim && !autoAimed && !hz.followComp && hz.targets.length) {
      const bestVis = hz.targets.find(t => t.visible);
      if (bestVis) { autoAimed = true; hz.az = bestVis.azDeg; gHorizDraw(true); }
    }
  };

  // 2-phase dual-res DEM (z=12 3x3 + z=10 3x3 instant -> z=10 outer 80 km) & global 2-stage Overpass + Wiki fallback
  const demPromise = gLoadDemGridProgressive(pt.lat, pt.lng, () => {
    if (seq !== hz.reqSeq || !hz.on) return;
    hz.demDone = true;
    rebuildProfile(true);
    if ($('hzLoad')) $('hzLoad').textContent = 'Dopunjavam dalji horizont (80 km)…';
  }).then(ok => {
    if (seq !== hz.reqSeq || !hz.on) return;
    hz.demDone = true;
    if (ok) rebuildProfile(true);
    else gHorizReproject();
    if ($('hzLoad')) $('hzLoad').classList.remove('on');
  }).catch(() => {
    hz.demDone = true;
    gHorizReproject();
    if (seq === hz.reqSeq && $('hzLoad')) $('hzLoad').classList.remove('on');
  });

  const osmPromise = gFetchHorizonOsmTargets(pt.lat, pt.lng, partialList => {
    if (seq !== hz.reqSeq || !hz.on || !Array.isArray(partialList) || !partialList.length) return;
    hz.rawTargets = gCollectLocalHorizonTargets().concat(partialList);
    if (hz.profile || hz.demDone) gHorizReproject();
  }).then(osmList => {
    if (seq !== hz.reqSeq || !hz.on) return;
    if (Array.isArray(osmList) && osmList.length) {
      hz.rawTargets = gCollectLocalHorizonTargets().concat(osmList);
      if (hz.profile || hz.demDone) gHorizReproject();
    }
  }).catch(() => {});

  await Promise.allSettled([demPromise, osmPromise]);
  if (seq === hz.reqSeq && hz.on && $('hzLoad')) {
    $('hzLoad').classList.remove('on');
  }
}

function gCloseHorizon() {
  if (!hz.on) return;
  hz.on = false;
  hz.reqSeq++;
  gHorizCloseDrawer();
  document.body.classList.remove('horiz-on');
  $('gHoriz').classList.remove('on');
  if (hz.layer) { hz.layer.clearLayers(); map.removeLayer(hz.layer); hz.layer = null; }
  if (hz.prevMapRot) setMapRot(true);
  if (hz.prevLocLock && me) { locLock = true; markAutoZoom(650); centerOnMe(Math.max(map.getZoom(), 14), false); }
  setTimeout(() => map.invalidateSize(), 40);
  gUpdateCross(); gTickHud();
  if (typeof gSyncTouchBar === 'function') gSyncTouchBar();
}

// Pointer drag (1:1 horizontal 360° + vertical pitch look) & click-to-lock on fixed 1.7x Horizon canvas
(() => {
  const stg = $('hzStage');
  if (!stg) return;
  let dragging = false, startX = 0, startY = 0, startAz = 0, startPitch = 0, moved = false;
  stg.addEventListener('pointerdown', e => {
    if (!hz.on || e.target.closest('button')) return;
    dragging = true; moved = false;
    startX = e.clientX; startY = e.clientY;
    startAz = hz.az; startPitch = hz.pitchOff;
    try { stg.setPointerCapture(e.pointerId); } catch (err) {}
  });
  stg.addEventListener('pointermove', e => {
    if (!hz.on || !dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 4) moved = true;
    if (!moved) return;
    hz.followComp = false;
    gHorizSyncCompBtn();
    const W = stg.clientWidth || 360;
    hz.az = (((startAz - (dx / W) * hz.fov) % 360) + 360) % 360;
    hz.pitchOff = Math.max(-14, Math.min(18, startPitch + (dy / W) * hz.fov));
    gHorizDraw(false);
  });
  const endDrag = e => {
    if (!dragging) return;
    dragging = false;
    const tapPool = hz.placed.concat(hz.extraDots);
    if (!moved && hz.on && tapPool.length) {
      const rect = stg.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      let best = null, bestD = 42;
      for (let i = 0; i < tapPool.length; i++) {
        const it = tapPool[i];
        const dDot = Math.hypot(px - it.x, py - it.y);
        const dLbl = it.lx != null && it.ly != null ? Math.hypot(px - it.lx, py - it.ly) : Infinity;
        const d = Math.min(dLbl, dDot);
        if (d < bestD) { bestD = d; best = it; }
      }
      if (best) {
        const alreadyLocked = hz.locked && best.name === hz.locked.name && Math.abs(best.azDeg - hz.locked.azDeg) < 0.4;
        if (alreadyLocked) {
          gHorizOpenDetail(best);
        } else {
          hz.followComp = false;
          hz.az = best.azDeg;
          hz.pitchOff = 0;
          gHorizSyncCompBtn();
          gHorizDraw(true);
        }
      }
    } else if (moved) {
      gHorizSyncMap(true);
    }
  };
  stg.addEventListener('pointerup', endDrag);
  stg.addEventListener('pointercancel', endDrag);
  stg.addEventListener('dblclick', () => {
    if (!hz.on) return;
    if (Math.abs(hz.pitchOff) > 0.2) { hz.pitchOff = 0; gHorizDraw(false); }
  });
  let resizeRefineTimer = null;
  const onHorizonViewportResize = () => {
    if (!hz.on) return;
    gHorizDraw(true);
    clearTimeout(resizeRefineTimer);
    resizeRefineTimer = setTimeout(() => {
      if (!hz.on || !hz.obs || !hz.profile) return;
      const spec = gGetHorizonSamplingSpec();
      if (spec.numRays > (hz.profile.numRays || 0) || spec.stepCount > (hz.profile.stepCount || 0)) {
        hz.profile = HikeMath.computeHorizonProfile(
          hz.obs.lat,
          hz.obs.lng,
          hz.obs.ele || 350,
          gSampleDemElev,
          { numRays: spec.numRays, stepCount: spec.stepCount, eyeHeightM: 2, maxDistM: 80000 }
        );
        gBuildHorizonPanoCanvas(hz.profile);
        gHorizReproject();
      }
    }, 150);
  };
  addEventListener('resize', onHorizonViewportResize);
  if (typeof ResizeObserver !== 'undefined') {
    try { new ResizeObserver(onHorizonViewportResize).observe(stg); } catch (e) {}
  }
  map.on('zoomstart', () => { if (hz.on && !hz.framingMap) { hz.mapManualZoom = true; gHorizSyncFitBtn(); } });
})();

gHorizBindMapSyncHandlers({ onDraw: gHorizDraw });

/* ---------- Public Window Contract (ESM Bridge) ---------- */
window.G_DEM_CACHE_NAME = G_DEM_CACHE_NAME;
window.G_MVT_CACHE_NAME = G_MVT_CACHE_NAME;

Object.defineProperty(window, 'gHorizOn', {
  get: () => hz.on,
  set: (v) => { hz.on = v; },
  configurable: true
});
Object.defineProperty(window, 'gHorizDetailTgt', {
  get: () => hz.detailTgt,
  set: (v) => { hz.detailTgt = v; },
  configurable: true
});

window.gOpenHorizon = gOpenHorizon;
window.gCloseHorizon = gCloseHorizon;
window.gHorizDraw = gHorizDraw;
window.gHorizGloveKey = gHorizGloveKey;
window.gHorizOnHeading = gHorizOnHeading;
window.gGetOpenFreeMapTileTemplate = gGetOpenFreeMapTileTemplate;
window.gHorizSetMode = gHorizSetMode;
window.gHorizToggleList = gHorizToggleList;
window.gHorizToggleCompass = gHorizToggleCompass;
window.gHorizOpenDetail = gHorizOpenDetail;
window.gHorizAct = gHorizAct;
window.gHorizMapZoom = gHorizMapZoom;
window.gHorizPickFromList = gHorizPickFromList;
window.gHorizSetListTab = gHorizSetListTab;
