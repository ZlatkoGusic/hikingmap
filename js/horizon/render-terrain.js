// ViaPeak — 2.5D Horizon canvas primitives, sky, relief depth bands, hillshade & ridge skyline renderer (Nivo 1)
import { hz } from './state.js';

export function gHzRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function gHzTraceSmoothCurve(ctx, pts, continuePath = false) {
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

export function gHorizDrawTerrain(ctx, geom) {
  const { W, H, isDay, prof, spec, topPad, botPad, angToY, halfFov } = geom;
  const hm = globalThis.HikeMath;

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
    ctx.strokeStyle = isDay ? 'rgba(15, 23, 42, 0.22)' : 'rgba(186, 206, 228, 0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(W, y0); ctx.stroke();
    ctx.restore();
  }

  // 2) Direct HiDPI Minimalist Cartographic Relief:
  //    Day: crisp light alpine layers + black ink ridges; Night: deep alpine slate layers + luminous slate ridges
  if (prof && prof.skyline && prof.skyline.length) {
    const cols = spec.skylineCols;
    const skyPts = [];
    for (let c = 0; c <= cols; c++) {
      const az = hz.az - halfFov + (c / cols) * hz.fov;
      const a = hm.sampleHorizonRidgeAngle(prof, -1, az);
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
      ctx.fillStyle = isDay ? '#e4eaf0' : '#1c2738';
      ctx.fill();
      ctx.clip();

      // 2B) Smooth depth bands from far (16-30km) to nearest foreground (0-3km)
      if (Array.isArray(prof.bands) && prof.bands.length >= 4) {
        const bandFills = isDay
          ? ['#ffffff', '#fafbfd', '#f2f5f8', '#eaeff4']
          : ['#0b111b', '#101826', '#162030', '#1c2738'];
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
            const a = hm.sampleHorizonRidgeAngle(prof, b, az);
            if (a != null && a > -22) {
              seg.push({ x: (c / cols) * W, y: angToY(a) });
            } else {
              flushSeg();
            }
          }
          flushSeg();
        }
      }

      // 2C) Delicate 3D directional hillshade wash from visSpans (adapted to Day vs Night)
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
            const alpha = isDay
              ? Math.min(0.145, (0.60 - sVal) * (0.26 - depth * 0.10))
              : Math.min(0.28, (0.60 - sVal) * (0.44 - depth * 0.14));
            if (alpha < 0.012) continue;
            const cTop = Math.max(0, yTop);
            const cBot = Math.min(H, yBot);
            if (cBot <= cTop) continue;
            ctx.fillStyle = (isDay ? 'rgba(15, 23, 42, ' : 'rgba(3, 6, 12, ') + alpha.toFixed(3) + ')';
            ctx.fillRect(x, cTop, stripW, cBot - cTop + 0.5);
          }
        }
      }

      // 2D) Crisp continuous interior ridge crest curves separating overlapping mountains
      const ridgeChains = hm.extractHorizonRidgeChains(prof, hz.az, hz.fov);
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
        const rgb = hm.shadeHorizonTerrainPixel(ch.distM, 0.5, false, true);
        const lw = dKm < 5 ? (W >= 768 ? 1.75 : 1.5) : (dKm < 18 ? (W >= 768 ? 1.35 : 1.15) : (W >= 768 ? 1.05 : 0.92));

        // Subtle inner edge directly below foreground ridge line for crisp overlap clarity
        ctx.save();
        ctx.beginPath();
        const haloPts = pts.map(pt => ({ x: pt.x, y: pt.y + 1.0 }));
        gHzTraceSmoothCurve(ctx, haloPts);
        ctx.strokeStyle = isDay ? 'rgba(255, 255, 255, 0.90)' : 'rgba(6, 10, 16, 0.85)';
        ctx.lineWidth = lw + 1.2;
        ctx.stroke();
        ctx.restore();

        // Crisp ridge contour stroke (black ink in Day, cool moonlight slate in Night)
        ctx.beginPath();
        gHzTraceSmoothCurve(ctx, pts);
        ctx.strokeStyle = isDay
          ? ('rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')')
          : (dKm < 5 ? '#8ca5c2' : (dKm < 18 ? '#647c99' : '#4e6580'));
        ctx.lineWidth = lw;
        ctx.stroke();
      }
      ctx.restore(); // end mountain silhouette clip

      // 2E) Razor-sharp outer skyline line along the full horizon silhouette
      ctx.save();
      ctx.beginPath();
      gHzTraceSmoothCurve(ctx, skyPts);
      ctx.strokeStyle = isDay ? '#0b0f14' : '#8ca5c2';
      ctx.lineWidth = W >= 768 ? 1.9 : 1.65;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
  }
}
