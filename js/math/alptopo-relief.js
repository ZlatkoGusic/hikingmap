// ViaPeak — Alpska Topo hypsometric relief shading, DEM cliffs, aerial perspective & DEM interpolation (Layer 1)
import { ALPTOPO_RELIEF_MAX_M, getAlpTopoHypsometricLut } from './alptopo-relief-palette.js';

const LUT_INV_STEP = 0.1; // 1 / 10 m
const LUT_MAX_IDX = ALPTOPO_RELIEF_MAX_M / 10; // 885
const TAN_16_DEG = 0.2867453857588079; // skip Math.atan on gentle slopes < 16 deg

/**
 * Computes pixel-accurate alpine raster relief stack over 0–8,850 m:
 * 1) Nonlinear 1D LUT hypsometric base (warm plateaus 0–2500 m -> mineral rock -> glacier/snow)
 * 2) Clean warm-sunlit / altitude-adaptive cool-alpine hillshade (72% NW 315°/42° + 28% GDAL 4-dir)
 *    with exact one-sided border gradient compensation (zero 1px seams on unpadded 256x256 tiles)
 * 3) Automatic DEM cliffs for steep slopes (36°–44° slate transition, >44° crag accent)
 * 4) Subtle low-valley aerial perspective (0–1500 m) clearing completely at alpine elevations
 * Input elevGrid is (width + 2) * (height + 2) if padded, or width * height.
 */
export function computeAlpTopoReliefRgba(elevGrid, width, height, metersPerPx, outRgba, opts = {}) {
  const w = Math.max(1, width | 0);
  const h = Math.max(1, height | 0);
  const out = outRgba || new Uint8ClampedArray(w * h * 4);
  if (!elevGrid || elevGrid.length < w * h) return out;
  const padded = elevGrid.length >= (w + 2) * (h + 2);
  const stride = padded ? (w + 2) : w;
  const ox = padded ? 1 : 0;
  const oy = padded ? 1 : 0;

  const isNight = opts.themeId === 'night';
  const lut = getAlpTopoHypsometricLut(isNight ? 'night' : 'day');

  const cellM = Math.max(1, Number(metersPerPx) || 30);
  const zFactor = opts.zFactor != null ? Number(opts.zFactor) : 1.55;
  const hsOpacity = opts.hsOpacity != null ? Number(opts.hsOpacity) : 0.62;
  const cliffStrength = opts.cliffStrength != null ? Number(opts.cliffStrength) : 1.0;

  // NW 315° azimuth, 42° altitude (standard GDAL trig in math-XY where +y is south on raster)
  const altDir = 42 * Math.PI / 180;
  const sinAltDir = Math.sin(altDir), cosAltDir = Math.cos(altDir);
  const azDir = 315 * Math.PI / 180;
  const lxDir = Math.sin(azDir) * cosAltDir;
  const lyDir = -Math.cos(azDir) * cosAltDir;
  const lzDir = sinAltDir;

  // GDAL multi-directional 4 azimuths (225°, 270°, 315°, 360°) at 30° altitude
  const sinAltMul = 0.5, cosAltMul = 0.8660254;
  const S2C = Math.SQRT1_2 * cosAltMul;
  const lx0 = -S2C, ly0 = S2C;
  const lx1 = -cosAltMul;
  const lx2 = -S2C, ly2 = -S2C;
  const ly3 = -cosAltMul;

  // Clean shadow tint endpoints (Imhof warm/cool principle: neutral-olive lowland -> cool cobalt-slate alpine)
  const loShR = isNight ? 16 : 136, loShG = isNight ? 21 : 140, loShB = isNight ? 20 : 126;
  const hiShR = isNight ? 12 : 112, hiShG = isNight ? 18 : 134, hiShB = isNight ? 28 : 168;
  // Warm sunlit highlight tint (#fffdf4 day, soft moonlight night)
  const sunR = isNight ? 159 : 255, sunG = isNight ? 180 : 253, sunB = isNight ? 204 : 244;
  // Automatic DEM cliff mineral palette (sunlit #bfb9ae, mid shadow #8f8b84, deep crag shadow #686560)
  const cfSunR = isNight ? 88 : 191, cfSunG = isNight ? 90 : 185, cfSunB = isNight ? 96 : 174;
  const cfMidR = isNight ? 58 : 143, cfMidG = isNight ? 60 : 139, cfMidB = isNight ? 64 : 132;
  const cfDeepR = isNight ? 36 : 104, cfDeepG = isNight ? 38 : 101, cfDeepB = isNight ? 42 : 96;

  const inv8Cell = 1 / (8 * cellM);
  const inv4Cell = 1 / (4 * cellM);
  const inv255 = 1 / 255;
  const RAD2DEG = 180 / Math.PI;
  const flatHsDir = sinAltDir * 255;
  const flatHsMul = sinAltMul * 255;
  const flatHs = 0.72 * flatHsDir + 0.28 * flatHsMul; // ~158.6
  const invShadowSpan = 1 / Math.max(1, flatHs - 24);
  const invHighlightSpan = 1 / Math.max(1, 252 - flatHs);
  const canCompX = !padded && w > 1;
  const canCompY = !padded && h > 1;

  for (let y = 0; y < h; y++) {
    const gy = y + oy;
    const ym1 = padded ? (gy - 1) : (gy > 0 ? gy - 1 : 0);
    const yp1 = padded ? (gy + 1) : (gy < h - 1 ? gy + 1 : h - 1);
    const rowM = ym1 * stride;
    const rowC = gy * stride;
    const rowP = yp1 * stride;
    const scaleY = (canCompY && (y === 0 || y === h - 1)) ? inv4Cell : inv8Cell;

    for (let x = 0; x < w; x++) {
      const gx = x + ox;
      const xm1 = padded ? (gx - 1) : (gx > 0 ? gx - 1 : 0);
      const xp1 = padded ? (gx + 1) : (gx < w - 1 ? gx + 1 : w - 1);
      const scaleX = (canCompX && (x === 0 || x === w - 1)) ? inv4Cell : inv8Cell;

      const z00 = elevGrid[rowM + xm1], z10 = elevGrid[rowM + gx], z20 = elevGrid[rowM + xp1];
      const z01 = elevGrid[rowC + xm1], z11 = elevGrid[rowC + gx], z21 = elevGrid[rowC + xp1];
      const z02 = elevGrid[rowP + xm1], z12 = elevGrid[rowP + gx], z22 = elevGrid[rowP + xp1];

      // Horn 3x3 derivatives (exact one-sided scale on unpadded tile borders -> 0 tile-seam drop)
      const dzdx = ((z20 + 2 * z21 + z22) - (z00 + 2 * z01 + z02)) * scaleX;
      const dzdy = ((z02 + 2 * z12 + z22) - (z00 + 2 * z10 + z20)) * scaleY;

      const gradSq = dzdx * dzdx + dzdy * dzdy;
      const gradTrue = Math.sqrt(gradSq);

      // Exaggerated normal for crisp relief hillshade
      const nx = -dzdx * zFactor;
      const ny = -dzdy * zFactor;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const ux = nx * invLen, uy = ny * invLen, uz = invLen;

      // 1) Classic NW 315°/42° directional illumination
      let dotDir = ux * lxDir + uy * lyDir + uz * lzDir;
      if (dotDir < 0) dotDir = 0;
      const hsDir = dotDir * 255;

      // 2) Trig-free GDAL 4-direction illumination
      let hsMul = flatHsMul;
      if (gradSq > 1e-12) {
        const s0 = dzdx + dzdy;
        const s2 = dzdx - dzdy;
        const w0 = 0.5 * s0 * s0;
        const w1 = dzdy * dzdy;
        const w2 = 0.5 * s2 * s2;
        const w3 = dzdx * dzdx;
        const uzMul = uz * sinAltMul;
        let d0 = ux * lx0 + uy * ly0 + uzMul; if (d0 < 0) d0 = 0;
        let d1 = ux * lx1 + uzMul;            if (d1 < 0) d1 = 0;
        let d2 = ux * lx2 + uy * ly2 + uzMul; if (d2 < 0) d2 = 0;
        let d3 = uy * ly3 + uzMul;            if (d3 < 0) d3 = 0;
        hsMul = ((w0 * d0 + w1 * d1 + w2 * d2 + w3 * d3) * 255) / (2 * gradSq);
      }

      let hs = 0.72 * hsDir + 0.28 * hsMul;
      if (hs < 0) hs = 0; else if (hs > 255) hs = 255;

      // Fast 1D LUT hypsometric lookup with linear interpolation (0..8850 m, zero Math.pow)
      const elevRaw = z11 === z11 ? z11 : 0;
      const ec = elevRaw < 0 ? 0 : (elevRaw > ALPTOPO_RELIEF_MAX_M ? ALPTOPO_RELIEF_MAX_M : elevRaw);
      const pos = ec * LUT_INV_STEP;
      const i0 = pos | 0;
      const frac = pos - i0;
      const o0 = i0 * 3;
      const o1 = (i0 < LUT_MAX_IDX ? i0 + 1 : LUT_MAX_IDX) * 3;
      let r = lut[o0] + (lut[o1] - lut[o0]) * frac;
      let g = lut[o0 + 1] + (lut[o1 + 1] - lut[o0 + 1]) * frac;
      let b = lut[o0 + 2] + (lut[o1 + 2] - lut[o0 + 2]) * frac;

      // Altitude coolness factor: 0 below 1600 m -> 1 at 3000 m+ (cool alpine-blue shadow on rock & snow)
      let tCool = (ec - 1600) * (1 / 1400);
      if (tCool < 0) tCool = 0; else if (tCool > 1) tCool = 1;

      // Composite clean warm-sunlit / cool-alpine hillshade
      if (hs < flatHs) {
        let sh = (flatHs - hs) * invShadowSpan;
        if (sh > 1) sh = 1;
        const sr = loShR + (hiShR - loShR) * tCool;
        const sg = loShG + (hiShG - loShG) * tCool;
        const sb = loShB + (hiShB - loShB) * tCool;
        // Slight contrast preservation on bright snow/glacier faces (>3500 m)
        const snowBoost = ec > 3500 ? (1 + Math.min(0.18, (ec - 3500) * 0.00009)) : 1;
        const aEff = Math.min(0.88, sh * hsOpacity * snowBoost);
        const invA = 1 - aEff;
        r = r * (invA + aEff * (sr * inv255));
        g = g * (invA + aEff * (sg * inv255));
        b = b * (invA + aEff * (sb * inv255));
      } else if (hs > flatHs) {
        let hi = (hs - flatHs) * invHighlightSpan;
        if (hi > 1) hi = 1;
        // Gentle warm sunlit lift (#fffdf4) tapered on very bright snow so peaks never clip flat
        const hiGain = (isNight ? 0.14 : (ec > 4500 ? 0.14 : 0.24)) * hi;
        r += (sunR - r) * hiGain;
        g += (sunG - g) * hiGain;
        b += (sunB - b) * hiGain;
      }

      // Steep-slope depth & automatic DEM cliffs (>36° slate transition, >44° crag accent)
      if (gradTrue > TAN_16_DEG && cliffStrength > 0) {
        const slopeDeg = Math.atan(gradTrue) * RAD2DEG;
        // Gentle clean slope modeling between 16° and 36°
        const midSlope = slopeDeg < 36 ? ((slopeDeg - 16) * 0.05) : 1;
        const slShade = 0.09 * midSlope;
        r *= (1 - slShade);
        g *= (1 - slShade);
        b *= (1 - slShade * 0.90);

        if (slopeDeg > 36) {
          let tRock = (slopeDeg - 36) * 0.125; // 36°..44°
          if (tRock > 1) tRock = 1;
          let tCrag = (slopeDeg - 44) * (1 / 20); // >44°
          if (tCrag < 0) tCrag = 0; else if (tCrag > 1) tCrag = 1;

          // Illuminate cliff rock from sun-facing #bfb9ae -> mid #8f8b84 -> deep shadow #686560
          let litF = (hs - 70) * (1 / 145);
          if (litF < 0) litF = 0; else if (litF > 1) litF = 1;
          let cr, cg, cb;
          if (litF >= 0.5) {
            const f = (litF - 0.5) * 2;
            cr = cfMidR + (cfSunR - cfMidR) * f;
            cg = cfMidG + (cfSunG - cfMidG) * f;
            cb = cfMidB + (cfSunB - cfMidB) * f;
          } else {
            const f = litF * 2;
            const dMix = 0.35 + 0.65 * tCrag;
            const sR = cfMidR + (cfDeepR - cfMidR) * dMix;
            const sG = cfMidG + (cfDeepG - cfMidG) * dMix;
            const sB = cfMidB + (cfDeepB - cfMidB) * dMix;
            cr = sR + (cfMidR - sR) * f;
            cg = sG + (cfMidG - sG) * f;
            cb = sB + (cfMidB - sB) * f;
          }

          const rockMix = Math.min(0.84, (tRock * 0.50 + tCrag * 0.28) * cliffStrength);
          r += (cr - r) * rockMix;
          g += (cg - g) * rockMix;
          b += (cb - b) * rockMix;
        }
      }

      // Low-valley aerial perspective (0–1500 m soft transparency -> clears completely above 1500 m)
      if (!isNight && ec < 1500) {
        const tHaze = (1500 - ec) * (1 / 1500);
        const hazeMix = tHaze * tHaze * 0.095;
        r += (238 - r) * hazeMix;
        g += (243 - g) * hazeMix;
        b += (236 - b) * hazeMix;
      }

      const idx = (y * w + x) * 4;
      out[idx] = r < 0 ? 0 : (r > 255 ? 255 : Math.round(r));
      out[idx + 1] = g < 0 ? 0 : (g > 255 ? 255 : Math.round(g));
      out[idx + 2] = b < 0 ? 0 : (b > 255 ? 255 : Math.round(b));
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * C1-continuous Catmull-Rom bicubic elevation sampler on a 256x256 DEM tile.
 */
export function sampleDemBicubic(elev256, fx, fy) {
  if (!elev256 || elev256.length < 65536) return 0;
  if (fx < 0 || fx > 255 || fy < 0 || fy > 255) {
    const cx = fx < 0 ? 0 : (fx > 255 ? 255 : fx);
    const cy = fy < 0 ? 0 : (fy > 255 ? 255 : fy);
    const x0 = cx | 0, y0 = cy | 0;
    const x1 = x0 < 255 ? x0 + 1 : 255;
    const y1 = y0 < 255 ? y0 + 1 : 255;
    const tx = cx - x0, ty = cy - y0;
    const r0 = y0 * 256, r1 = y1 * 256;
    const e0 = (elev256[r0 + x0] + (elev256[r0 + x1] - elev256[r0 + x0]) * tx) * (1 - ty) +
               (elev256[r1 + x0] + (elev256[r1 + x1] - elev256[r1 + x0]) * tx) * ty;
    let dx = 0, dy = 0;
    if (fx < 0) dx = (elev256[r0] - elev256[r0 + 1]) * (-fx);
    else if (fx > 255) dx = (elev256[r0 + 255] - elev256[r0 + 254]) * (fx - 255);
    if (fy < 0) dy = (elev256[x0] - elev256[256 + x0]) * (-fy);
    else if (fy > 255) dy = (elev256[255 * 256 + x0] - elev256[254 * 256 + x0]) * (fy - 255);
    return e0 + dx + dy;
  }

  const ix = fx >= 255 ? 254 : (fx | 0);
  const iy = fy >= 255 ? 254 : (fy | 0);
  const tx = fx - ix, ty = fy - iy;
  const xm1 = ix > 0 ? ix - 1 : 0, x0 = ix, x1 = ix + 1, x2 = ix + 2 <= 255 ? ix + 2 : 255;
  const ym1 = (iy > 0 ? iy - 1 : 0) * 256, y0 = iy * 256;
  const y1 = (iy + 1) * 256, y2 = (iy + 2 <= 255 ? iy + 2 : 255) * 256;

  const tx2 = tx * tx, tx3 = tx2 * tx;
  const w0x = -0.5 * tx + tx2 - 0.5 * tx3;
  const w1x = 1.0 - 2.5 * tx2 + 1.5 * tx3;
  const w2x = 0.5 * tx + 2.0 * tx2 - 1.5 * tx3;
  const w3x = -0.5 * tx2 + 0.5 * tx3;

  const c0 = w0x * elev256[ym1 + xm1] + w1x * elev256[ym1 + x0] + w2x * elev256[ym1 + x1] + w3x * elev256[ym1 + x2];
  const c1 = w0x * elev256[y0  + xm1] + w1x * elev256[y0  + x0] + w2x * elev256[y0  + x1] + w3x * elev256[y0  + x2];
  const c2 = w0x * elev256[y1  + xm1] + w1x * elev256[y1  + x0] + w2x * elev256[y1  + x1] + w3x * elev256[y1  + x2];
  const c3 = w0x * elev256[y2  + xm1] + w1x * elev256[y2  + x0] + w2x * elev256[y2  + x1] + w3x * elev256[y2  + x2];

  const ty2 = ty * ty, ty3 = ty2 * ty;
  return (-0.5 * ty + ty2 - 0.5 * ty3) * c0 +
         (1.0 - 2.5 * ty2 + 1.5 * ty3) * c1 +
         (0.5 * ty + 2.0 * ty2 - 1.5 * ty3) * c2 +
         (-0.5 * ty2 + 0.5 * ty3) * c3;
}

/**
 * C2-continuous Uniform Cubic B-Spline elevation sampler on an arbitrary w x h elevation patch.
 */
export function sampleDemBSpline(grid, w, h, fx, fy) {
  if (!grid || w < 2 || h < 2) return 0;
  const maxX = w - 1, maxY = h - 1;
  const cx = fx < 0 ? 0 : (fx > maxX ? maxX : fx);
  const cy = fy < 0 ? 0 : (fy > maxY ? maxY : fy);
  const ix = cx >= maxX ? Math.max(0, maxX - 1) : (cx | 0);
  const iy = cy >= maxY ? Math.max(0, maxY - 1) : (cy | 0);
  const tx = cx - ix, ty = cy - iy;

  const xm1 = ix > 0 ? ix - 1 : 0, x0 = ix;
  const x1 = ix + 1 <= maxX ? ix + 1 : maxX, x2 = ix + 2 <= maxX ? ix + 2 : maxX;
  const ym1 = (iy > 0 ? iy - 1 : 0) * w, y0 = iy * w;
  const y1 = (iy + 1 <= maxY ? iy + 1 : maxY) * w, y2 = (iy + 2 <= maxY ? iy + 2 : maxY) * w;

  const inv6 = 1 / 6;
  const omx = 1 - tx, tx2 = tx * tx, tx3 = tx2 * tx;
  const w0x = (omx * omx * omx) * inv6;
  const w1x = (3 * tx3 - 6 * tx2 + 4) * inv6;
  const w2x = (-3 * tx3 + 3 * tx2 + 3 * tx + 1) * inv6;
  const w3x = tx3 * inv6;

  const c0 = w0x * grid[ym1 + xm1] + w1x * grid[ym1 + x0] + w2x * grid[ym1 + x1] + w3x * grid[ym1 + x2];
  const c1 = w0x * grid[y0  + xm1] + w1x * grid[y0  + x0] + w2x * grid[y0  + x1] + w3x * grid[y0  + x2];
  const c2 = w0x * grid[y1  + xm1] + w1x * grid[y1  + x0] + w2x * grid[y1  + x1] + w3x * grid[y1  + x2];
  const c3 = w0x * grid[y2  + xm1] + w1x * grid[y2  + x0] + w2x * grid[y2  + x1] + w3x * grid[y2  + x2];

  const omy = 1 - ty, ty2 = ty * ty, ty3 = ty2 * ty;
  return ((omy * omy * omy) * c0 +
          (3 * ty3 - 6 * ty2 + 4) * c1 +
          (-3 * ty3 + 3 * ty2 + 3 * ty + 1) * c2 +
          ty3 * c3) * inv6;
}
