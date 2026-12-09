// ViaPeak — Alpska Topo hypsometric relief shading & DEM bicubic/B-spline interpolation (Layer 0, zero imports)

const ALPTOPO_DEM_STOPS = [
  [0.00, 223, 232, 208], // #dfe8d0
  [0.16, 233, 238, 216], // #e9eed8
  [0.32, 243, 239, 220], // #f3efdc
  [0.52, 240, 230, 200], // #f0e6c8
  [0.75, 237, 224, 190], // #ede0be
  [1.00, 247, 244, 230]  // #f7f4e6
];

export function alpTopoHypsometricRgb(elevM, minM = 0, maxM = 2400) {
  const e = Number.isFinite(elevM) ? elevM : 0;
  const span = Math.max(1, maxM - minM);
  const t = Math.max(0, Math.min(1, (e - minM) / span));
  for (let i = 0; i < ALPTOPO_DEM_STOPS.length - 1; i++) {
    const a = ALPTOPO_DEM_STOPS[i];
    const b = ALPTOPO_DEM_STOPS[i + 1];
    if (t <= b[0] || i === ALPTOPO_DEM_STOPS.length - 2) {
      const f = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0;
      return [
        Math.round(a[1] + (b[1] - a[1]) * f),
        Math.round(a[2] + (b[2] - a[2]) * f),
        Math.round(a[3] + (b[3] - a[3]) * f)
      ];
    }
  }
  return [243, 239, 220];
}

/**
 * Computes pixel-accurate alpine raster relief stack:
 * 1) DEM hypsometric ramp (#dfe8d0 -> #f7f4e6)
 * 2) Blended NW(315°, 42°) 72% + GDAL multi-directional 28% hillshade (zFactor 1.55)
 *    tinted #96834e / #c2b07c, Multiply at opacity 0.68
 * 3) Slope shading (#9e8648, 16°..55°), Multiply at opacity 0.34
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

  const cellM = Math.max(1, Number(metersPerPx) || 30);
  const zFactor = opts.zFactor != null ? Number(opts.zFactor) : 1.55;
  const hsOpacity = opts.hsOpacity != null ? Number(opts.hsOpacity) : 0.68;
  const slopeOpacity = opts.slopeOpacity != null ? Number(opts.slopeOpacity) : 0.34;
  const minM = opts.minElevM != null ? Number(opts.minElevM) : 0;
  const maxM = opts.maxElevM != null ? Number(opts.maxElevM) : 2400;

  // NW 315° azimuth, 42° altitude (standard GDAL trig in math-XY where +y is south on raster)
  const altDir = 42 * Math.PI / 180;
  const sinAltDir = Math.sin(altDir), cosAltDir = Math.cos(altDir);
  const azDir = 315 * Math.PI / 180;
  // Unit light vector pointing FROM surface TOWARD sun in (east=+x, south=+y, up=+z)
  const lxDir = Math.sin(azDir) * cosAltDir;
  const lyDir = -Math.cos(azDir) * cosAltDir;
  const lzDir = sinAltDir;

  // GDAL multi-directional 4 azimuths (225°, 270°, 315°, 360°) at 30° altitude
  const sinAltMul = 0.5, cosAltMul = 0.8660254;
  const S2C = Math.SQRT1_2 * cosAltMul;
  // Exact unit light horizontal components for [225°, 270°, 315°, 360°]
  const lx0 = -S2C, ly0 = S2C;
  const lx1 = -cosAltMul; // ly1 = 0
  const lx2 = -S2C, ly2 = -S2C;
  const ly3 = -cosAltMul; // lx3 = 0

  // Warm sepia shadow colors: #96834e (150,131,78), #c2b07c (194,176,124), slope #9e8648 (158,134,72)
  const shR1 = 150, shG1 = 131, shB1 = 78;
  const shR2 = 194, shG2 = 176, shB2 = 124;
  const slR = 158, slG = 134, slB = 72;

  // Calibrated global hillshade shadow range [lo=42, hi=228] avoids per-tile seams
  const hsLo = 42, invHsSpan = 1 / 186;
  const inv8Cell = 1 / (8 * cellM);
  const invElevSpan = 1 / Math.max(1, maxM - minM);
  const inv255 = 1 / 255;
  const RAD2DEG = 180 / Math.PI;
  const flatHsMul = sinAltMul * 255;

  for (let y = 0; y < h; y++) {
    const gy = y + oy;
    const ym1 = padded ? (gy - 1) : (gy > 0 ? gy - 1 : 0);
    const yp1 = padded ? (gy + 1) : (gy < h - 1 ? gy + 1 : h - 1);
    const rowM = ym1 * stride;
    const rowC = gy * stride;
    const rowP = yp1 * stride;

    for (let x = 0; x < w; x++) {
      const gx = x + ox;
      const xm1 = padded ? (gx - 1) : (gx > 0 ? gx - 1 : 0);
      const xp1 = padded ? (gx + 1) : (gx < w - 1 ? gx + 1 : w - 1);

      const z00 = elevGrid[rowM + xm1], z10 = elevGrid[rowM + gx], z20 = elevGrid[rowM + xp1];
      const z01 = elevGrid[rowC + xm1], z11 = elevGrid[rowC + gx], z21 = elevGrid[rowC + xp1];
      const z02 = elevGrid[rowP + xm1], z12 = elevGrid[rowP + gx], z22 = elevGrid[rowP + xp1];

      // Horn 3x3 derivatives (dz/dx east, dz/dy south)
      const dzdx = ((z20 + 2 * z21 + z22) - (z00 + 2 * z01 + z02)) * inv8Cell;
      const dzdy = ((z02 + 2 * z12 + z22) - (z00 + 2 * z10 + z20)) * inv8Cell;

      // True slope squared (exact fast sqrt avoids Math.hypot overhead)
      const gradSq = dzdx * dzdx + dzdy * dzdy;
      const gradTrue = Math.sqrt(gradSq);

      // Exaggerated normal for hillshade (zFactor = 1.55)
      const nx = -dzdx * zFactor;
      const ny = -dzdy * zFactor;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const ux = nx * invLen, uy = ny * invLen, uz = invLen;

      // 1) Classic NW 315°/42° hillshade (0..255)
      let dotDir = ux * lxDir + uy * lyDir + uz * lzDir;
      if (dotDir < 0) dotDir = 0;
      const hsDir = dotDir * 255;

      // 2) Multi-directional hillshade (exact trig-free identity for GDAL 225°/270°/315°/360°)
      // w0 + w1 + w2 + w3 === 2 * (dzdx^2 + dzdy^2) identically, zero atan2/sin per pixel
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

      // Inlined zero-allocation DEM hypsometric RGB ramp (#dfe8d0 -> #f7f4e6)
      let te = ((z11 === z11 ? z11 : 0) - minM) * invElevSpan;
      if (te < 0) te = 0; else if (te > 1) te = 1;
      let r, g, b;
      if (te <= 0.16) {
        const f = te * (1 / 0.16);
        r = 223 + 10 * f; g = 232 + 6 * f; b = 208 + 8 * f;
      } else if (te <= 0.32) {
        const f = (te - 0.16) * (1 / 0.16);
        r = 233 + 10 * f; g = 238 + 1 * f; b = 216 + 4 * f;
      } else if (te <= 0.52) {
        const f = (te - 0.32) * (1 / 0.20);
        r = 243 - 3 * f; g = 239 - 9 * f; b = 220 - 20 * f;
      } else if (te <= 0.75) {
        const f = (te - 0.52) * (1 / 0.23);
        r = 240 - 3 * f; g = 230 - 6 * f; b = 200 - 10 * f;
      } else {
        const f = (te - 0.75) * 4;
        r = 237 + 10 * f; g = 224 + 20 * f; b = 190 + 40 * f;
      }
      r = Math.round(r); g = Math.round(g); b = Math.round(b);

      // Composite warm sepia hillshade via Multiply (QGIS style_hillshade stops)
      let tHs = (hs - hsLo) * invHsSpan;
      if (tHs < 0) tHs = 0; else if (tHs > 1) tHs = 1;
      if (tHs < 0.80) {
        let sr, sg, sb, sa;
        if (tHs <= 0.25) {
          const f = tHs * 4;
          sr = shR1; sg = shG1; sb = shB1;
          sa = (250 - 55 * f) * inv255;
        } else if (tHs <= 0.48) {
          const f = (tHs - 0.25) * (1 / 0.23);
          sr = shR1 + (shR2 - shR1) * f;
          sg = shG1 + (shG2 - shG1) * f;
          sb = shB1 + (shB2 - shB1) * f;
          sa = (195 - 55 * f) * inv255;
        } else if (tHs <= 0.68) {
          const f = (tHs - 0.48) * 5;
          sr = shR2; sg = shG2; sb = shB2;
          sa = (140 - 98 * f) * inv255;
        } else {
          const f = (tHs - 0.68) * (1 / 0.12);
          sr = shR2 + (255 - shR2) * f;
          sg = shG2 + (255 - shG2) * f;
          sb = shB2 + (255 - shB2) * f;
          sa = (42 * (1 - f)) * inv255;
        }
        const aEff = sa * hsOpacity;
        const invA = 1 - aEff;
        r = r * (invA + aEff * (sr * inv255));
        g = g * (invA + aEff * (sg * inv255));
        b = b * (invA + aEff * (sb * inv255));
      }

      // Composite steep slope shading via Multiply (skip atan when gradTrue <= tan(8°) = 0.14054)
      if (gradTrue > 0.14054083) {
        const slopeDeg = Math.atan(gradTrue) * RAD2DEG;
        let slAlpha = 0;
        if (slopeDeg <= 16) slAlpha = 35 * (slopeDeg - 8) * 0.125;
        else if (slopeDeg <= 28) slAlpha = 35 + 60 * (slopeDeg - 16) * (1 / 12);
        else if (slopeDeg <= 40) slAlpha = 95 + 55 * (slopeDeg - 28) * (1 / 12);
        else if (slopeDeg <= 55) slAlpha = 150 + 55 * (slopeDeg - 40) * (1 / 15);
        else slAlpha = 205;
        const aEff = (slAlpha * inv255) * slopeOpacity;
        const invA = 1 - aEff;
        r = r * (invA + aEff * (slR * inv255));
        g = g * (invA + aEff * (slG * inv255));
        b = b * (invA + aEff * (slB * inv255));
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
 * Eliminates blocky checkerboard hillshade pixels and kinked contours at 100m/50m zoom (z >= 15)
 * where bilinear interpolation produces discontinuous slope jumps across DEM texel boundaries.
 */
export function sampleDemBicubic(elev256, fx, fy) {
  if (!elev256 || elev256.length < 65536) return 0;
  // Linear extrapolation outside [0..255] for tile border padding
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
  const tx = fx - ix;
  const ty = fy - iy;

  const xm1 = ix > 0 ? ix - 1 : 0;
  const x0 = ix;
  const x1 = ix + 1;
  const x2 = ix + 2 <= 255 ? ix + 2 : 255;

  const ym1 = (iy > 0 ? iy - 1 : 0) * 256;
  const y0 = iy * 256;
  const y1 = (iy + 1) * 256;
  const y2 = (iy + 2 <= 255 ? iy + 2 : 255) * 256;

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
 * Unlike Catmull-Rom (C1 with overshoot), all 4 basis weights are strictly non-negative and
 * smooth through the second derivative, eliminating pillow/square DEM texel blocks and
 * ringing artifacts completely at 100m/50m/20m zooms when paired with neighbor-stitched borders.
 */
export function sampleDemBSpline(grid, w, h, fx, fy) {
  if (!grid || w < 2 || h < 2) return 0;
  const maxX = w - 1, maxY = h - 1;
  const cx = fx < 0 ? 0 : (fx > maxX ? maxX : fx);
  const cy = fy < 0 ? 0 : (fy > maxY ? maxY : fy);
  const ix = cx >= maxX ? Math.max(0, maxX - 1) : (cx | 0);
  const iy = cy >= maxY ? Math.max(0, maxY - 1) : (cy | 0);
  const tx = cx - ix;
  const ty = cy - iy;

  const xm1 = ix > 0 ? ix - 1 : 0;
  const x0 = ix;
  const x1 = ix + 1 <= maxX ? ix + 1 : maxX;
  const x2 = ix + 2 <= maxX ? ix + 2 : maxX;

  const ym1 = (iy > 0 ? iy - 1 : 0) * w;
  const y0 = iy * w;
  const y1 = (iy + 1 <= maxY ? iy + 1 : maxY) * w;
  const y2 = (iy + 2 <= maxY ? iy + 2 : maxY) * w;

  const inv6 = 1 / 6;
  const omx = 1 - tx;
  const tx2 = tx * tx, tx3 = tx2 * tx;
  const w0x = (omx * omx * omx) * inv6;
  const w1x = (3 * tx3 - 6 * tx2 + 4) * inv6;
  const w2x = (-3 * tx3 + 3 * tx2 + 3 * tx + 1) * inv6;
  const w3x = tx3 * inv6;

  const c0 = w0x * grid[ym1 + xm1] + w1x * grid[ym1 + x0] + w2x * grid[ym1 + x1] + w3x * grid[ym1 + x2];
  const c1 = w0x * grid[y0  + xm1] + w1x * grid[y0  + x0] + w2x * grid[y0  + x1] + w3x * grid[y0  + x2];
  const c2 = w0x * grid[y1  + xm1] + w1x * grid[y1  + x0] + w2x * grid[y1  + x1] + w3x * grid[y1  + x2];
  const c3 = w0x * grid[y2  + xm1] + w1x * grid[y2  + x0] + w2x * grid[y2  + x1] + w3x * grid[y2  + x2];

  const omy = 1 - ty;
  const ty2 = ty * ty, ty3 = ty2 * ty;
  return ((omy * omy * omy) * c0 +
          (3 * ty3 - 6 * ty2 + 4) * c1 +
          (-3 * ty3 + 3 * ty2 + 3 * ty + 1) * c2 +
          ty3 * c3) * inv6;
}
