// Hiking mapa — Alpska Topo Style Engine (Isolated Cartography Layer)
// Base tiles render alpine relief, 20m/100m contours, forests, water, cased asphalt roads,
// dashed makadam tracks & yellow+black-dotted hiking trails.
// Unified viewport label overlay renders ALL labels & symbols at native DPR with strictly monotonic
// zoom-adaptive typography (zero fractional-zoom jumps, zero tile-edge clipping, single centered lake labels).

const gAtDemElevCache = new Map();
const gAtDemPending = new Map();
const gAtDemInfoCache = new Map();
const gAtBaseTileCache = new Map();
const gAtMeasureCache = new Map();
let gAtDemCvs = null, gAtDemCtx = null;
let gAtHsOffCvs = null, gAtHsOffCtx = null, gAtHsImgData = null, gAtHsRes = 0;

function gAtGetContourSig(z, latRad, optScaleMeters) {
  const tileScaleM = (Number.isFinite(optScaleMeters) && optScaleMeters > 0)
    ? optScaleMeters
    : HikeMath.calcScaleBar(latRad * 180 / Math.PI, z, 90).meters;
  const cs = HikeMath.getAlpTopoContourStyle(z, tileScaleM);
  return {
    contourStyle: cs,
    contourSig: cs.enabled ? (cs.intervalM + ':' + cs.minorAlpha.toFixed(2)) : '0'
  };
}

function gAtMakeBaseTileKey(z, tx, ty, dpr, contourSig) {
  const rd = Math.round(dpr * 4) / 4;
  return z + '/' + tx + '/' + ty + '/' + rd + '/' + contourSig;
}

function gAtLookupBaseTileCanvas(z, tx, ty, optDpr, optScaleMeters) {
  const dpr = (Number.isFinite(optDpr) && optDpr > 0) ? Math.min(2, optDpr) : Math.min(2, window.devicePixelRatio || 1);
  const latRad = gAtTileCenterLat(z, ty);
  const { contourSig } = gAtGetContourSig(z, latRad, optScaleMeters);
  const key = gAtMakeBaseTileKey(z, tx, ty, dpr, contourSig);
  const hit = gAtBaseTileCache.get(key);
  if (hit) {
    // Refresh LRU order
    gAtBaseTileCache.delete(key);
    gAtBaseTileCache.set(key, hit);
    return hit;
  }
  return null;
}

function gAtGetTileDpr() {
  const raw = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
  const wide = (typeof window !== 'undefined' && window.innerWidth >= 900);
  return Math.min(2, wide ? Math.max(1.5, raw) : raw);
}

const gAtTileWorkQueue = [];
let gAtTileWorkRunning = false;
function gAtEnqueueTileWork(fn, isValid) {
  return new Promise((resolve) => {
    gAtTileWorkQueue.push({ fn, isValid, resolve });
    if (!gAtTileWorkRunning) {
      gAtTileWorkRunning = true;
      const pump = () => {
        const t0 = performance.now();
        while (gAtTileWorkQueue.length) {
          const job = gAtTileWorkQueue.shift();
          if (job.isValid && !job.isValid()) {
            job.resolve(null);
            continue;
          }
          try { job.resolve(job.fn()); } catch (e) { job.resolve(null); }
          if (performance.now() - t0 >= 12) break;
        }
        if (gAtTileWorkQueue.length) setTimeout(pump, 0);
        else gAtTileWorkRunning = false;
      };
      setTimeout(pump, 0);
    }
  });
}

function gAtStoreBaseTileCanvas(z, tx, ty, optDpr, optScaleMeters, cvs) {
  if (!cvs || !cvs.width || !cvs.height) return;
  const dpr = (Number.isFinite(optDpr) && optDpr > 0) ? Math.min(2, optDpr) : gAtGetTileDpr();
  const latRad = gAtTileCenterLat(z, ty);
  const { contourSig } = gAtGetContourSig(z, latRad, optScaleMeters);
  const key = gAtMakeBaseTileKey(z, tx, ty, dpr, contourSig);
  if (gAtBaseTileCache.has(key)) gAtBaseTileCache.delete(key);
  else if (gAtBaseTileCache.size >= 84) gAtBaseTileCache.delete(gAtBaseTileCache.keys().next().value);
  gAtBaseTileCache.set(key, cvs);
}

function gAtMeasureCached(ctx, font, txt, maxChars) {
  const key = font + '|' + maxChars + '|' + txt;
  const hit = gAtMeasureCache.get(key);
  if (hit) return hit;
  const lines = maxChars > 0 ? gAtWrapLines(txt, maxChars) : [txt];
  ctx.font = font;
  let maxW = 0;
  for (let i = 0; i < lines.length; i++) {
    const w = ctx.measureText(lines[i]).width;
    if (w > maxW) maxW = w;
  }
  const res = { lines, maxW };
  if (gAtMeasureCache.size >= 1400) gAtMeasureCache.delete(gAtMeasureCache.keys().next().value);
  gAtMeasureCache.set(key, res);
  return res;
}

const G_AT_FONT = '"Architects Daughter", cursive, sans-serif';
const gAtFontReady = (typeof document !== 'undefined' && document.fonts && typeof document.fonts.load === 'function')
  ? Promise.race([
      Promise.all([
        document.fonts.load('400 14px "Architects Daughter"', 'ČĆŽŠĐčćžšđA'),
        document.fonts.load('700 14px "Architects Daughter"', 'ČĆŽŠĐčćžšđA'),
        document.fonts.load('italic 700 14px "Architects Daughter"', 'ČĆŽŠĐčćžšđA')
      ]).catch(() => {}),
      new Promise(r => setTimeout(r, 900))
    ])
  : Promise.resolve();

function gAtDecodeTerrariumBlob(blob) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        if (!gAtDemCvs) {
          gAtDemCvs = document.createElement('canvas');
          gAtDemCvs.width = 256;
          gAtDemCvs.height = 256;
          gAtDemCtx = gAtDemCvs.getContext('2d', { willReadFrequently: true });
        }
        gAtDemCtx.clearRect(0, 0, 256, 256);
        gAtDemCtx.drawImage(img, 0, 0, 256, 256);
        const px = gAtDemCtx.getImageData(0, 0, 256, 256).data;
        const elev = new Float32Array(256 * 256);
        for (let i = 0, p = 0; i < elev.length; i++, p += 4) {
          elev[i] = (px[p] * 256 + px[p + 1] + px[p + 2] / 256) - 32768;
        }
        resolve(elev);
      } catch (e) { resolve(null); }
      finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

async function gAtFetchDemTile(z, tx, ty, cacheOnly = false) {
  const key = z + '/' + tx + '/' + ty;
  if (gAtDemElevCache.has(key)) return gAtDemElevCache.get(key);
  if (gAtDemPending.has(key)) return gAtDemPending.get(key);

  const task = (async () => {
    if (typeof gDemTileCache !== 'undefined' && gDemTileCache.has(key)) {
      const px = gDemTileCache.get(key);
      if (px && px.length >= 256 * 256 * 4) {
        const elev = new Float32Array(256 * 256);
        for (let i = 0, p = 0; i < elev.length; i++, p += 4) {
          elev[i] = (px[p] * 256 + px[p + 1] + px[p + 2] / 256) - 32768;
        }
        if (gAtDemElevCache.size > 64) gAtDemElevCache.delete(gAtDemElevCache.keys().next().value);
        gAtDemElevCache.set(key, elev);
        return elev;
      }
    }

    const demCacheName = typeof G_DEM_CACHE_NAME !== 'undefined' ? G_DEM_CACHE_NAME : 'hike-dem-v1';
    const url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + z + '/' + tx + '/' + ty + '.png';
    let blob = null, cache = null;
    try {
      if ('caches' in window) {
        cache = await caches.open(demCacheName);
        const hit = await cache.match(url);
        if (hit && hit.ok) blob = await hit.blob();
      }
    } catch (e) {}

    if (!blob && !cacheOnly && navigator.onLine !== false) {
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 7000);
        const res = await fetch(url, { mode: 'cors', signal: ctrl.signal });
        clearTimeout(tid);
        if (res && res.ok) {
          if (cache) cache.put(url, res.clone()).catch(() => {});
          blob = await res.blob();
        }
      } catch (e) {}
    }
    if (!blob) return null;
    const elev = await gAtDecodeTerrariumBlob(blob);
    if (!elev) return null;
    if (gAtDemElevCache.size > 64) gAtDemElevCache.delete(gAtDemElevCache.keys().next().value);
    gAtDemElevCache.set(key, elev);
    return elev;
  })();

  gAtDemPending.set(key, task);
  try { return await task; }
  finally { gAtDemPending.delete(key); }
}

async function gAtBuildTileDemInfo(z, tx, ty, optScaleMeters) {
  if (z < 7) return null;
  const latRad = gAtTileCenterLat(z, ty);
  const { contourStyle, contourSig } = gAtGetContourSig(z, latRad, optScaleMeters);
  const cacheKey = z + '/' + tx + '/' + ty + '/' + contourSig;
  if (gAtDemInfoCache.has(cacheKey)) return gAtDemInfoCache.get(cacheKey);

  let dZ = Math.min(z, 12);
  let dX = tx >> (z - dZ);
  let dY = ty >> (z - dZ);
  let elev256 = await gAtFetchDemTile(dZ, dX, dY, false);
  if (!elev256 && dZ > 10) {
    const ax = tx >> (z - 10);
    const ay = ty >> (z - 10);
    const hit = await gAtFetchDemTile(10, ax, ay, true);
    if (hit) { elev256 = hit; dZ = 10; dX = ax; dY = ay; }
  }
  if (!elev256) return null;

  const dz = z - dZ;
  const demScale = Math.pow(2, dz);
  const subX = tx - (dX << dz);
  const subY = ty - (dY << dz);
  const tileSpanInDemPx = 256 / demScale;
  const baseDemX = subX * tileSpanInDemPx;
  const baseDemY = subY * tileSpanInDemPx;
  const useBicubic = dz > 0 && typeof HikeMath !== 'undefined' && typeof HikeMath.sampleDemBicubic === 'function';

  // At z >= 15 (dz >= 3), the underlying z=12 DEM has <= 32 source cells per tile, so 64x64 bicubic relief
  // + 33x33 contours are visually identical velvet-smooth while running 4x faster (zero 100m stutter!)
  const R = dz >= 3 ? 64 : 128;
  const padW = R + 2;
  const padGrid = new Float32Array(padW * padW);
  const step = tileSpanInDemPx / R;
  for (let py = 0; py < padW; py++) {
    const fy = baseDemY + (py - 0.5) * step;
    const row = py * padW;
    for (let px = 0; px < padW; px++) {
      const fx = baseDemX + (px - 0.5) * step;
      padGrid[row + px] = useBicubic
        ? HikeMath.sampleDemBicubic(elev256, fx, fy)
        : gAtSampleBilinear(elev256, fx, fy);
    }
  }
  // Zoom-scaled multi-pass smoothing eliminates residual DEM grid micro-facets at 100m/200m scale
  let smoothRelief = gAtSmoothGrid(padGrid, padW, padW, dz >= 3 ? 0.50 : 0.40);
  if (dz >= 3) smoothRelief = gAtSmoothGrid(smoothRelief, padW, padW, 0.45);

  const metersPerTile = (156543.03392 * Math.cos(latRad) / Math.pow(2, z)) * 256;
  const metersPerPx = metersPerTile / R;
  const rgba = HikeMath.computeAlpTopoReliefRgba(smoothRelief, R, R, metersPerPx);

  let contours = null;
  const C = dz >= 3 ? 33 : 65;
  if (contourStyle.enabled) {
    const cGrid = new Float32Array(C * C);
    const cStep = tileSpanInDemPx / (C - 1);
    for (let cy = 0; cy < C; cy++) {
      const fy = baseDemY + cy * cStep;
      const row = cy * C;
      for (let cx = 0; cx < C; cx++) {
        const fx = baseDemX + cx * cStep;
        cGrid[row + cx] = useBicubic
          ? HikeMath.sampleDemBicubic(elev256, fx, fy)
          : gAtSampleBilinear(elev256, fx, fy);
      }
    }
    let smoothCnt = gAtSmoothGrid(cGrid, C, C, dz >= 3 ? 0.34 : 0.25);
    if (dz >= 3) smoothCnt = gAtSmoothGrid(smoothCnt, C, C, 0.28);
    contours = HikeMath.extractDemContours(smoothCnt, C, C, contourStyle.intervalM, contourStyle.majorIntervalM);
  }

  const info = { rgba, res: R, contours, contourStyle, contourSig, cCols: C };
  if (gAtDemInfoCache.size >= 128) gAtDemInfoCache.delete(gAtDemInfoCache.keys().next().value);
  gAtDemInfoCache.set(cacheKey, info);
  return info;
}

function gAtSampleBilinear(elev256, fx, fy) {
  if (fx < 0 || fx > 255 || fy < 0 || fy > 255) {
    const cx = fx < 0 ? 0 : (fx > 255 ? 255 : fx);
    const cy = fy < 0 ? 0 : (fy > 255 ? 255 : fy);
    const e0 = gAtSampleBilinear(elev256, cx, cy);
    let dx = 0, dy = 0;
    if (fx < 0) dx = (e0 - gAtSampleBilinear(elev256, 1, cy)) * (-fx);
    else if (fx > 255) dx = (e0 - gAtSampleBilinear(elev256, 254, cy)) * (fx - 255);
    if (fy < 0) dy = (e0 - gAtSampleBilinear(elev256, cx, 1)) * (-fy);
    else if (fy > 255) dy = (e0 - gAtSampleBilinear(elev256, cx, 254)) * (fy - 255);
    return e0 + dx + dy;
  }
  const x0 = fx | 0, y0 = fy | 0;
  const x1 = x0 < 255 ? x0 + 1 : 255;
  const y1 = y0 < 255 ? y0 + 1 : 255;
  const tx = fx - x0, ty = fy - y0;
  const r0 = y0 * 256, r1 = y1 * 256;
  const top = elev256[r0 + x0] + (elev256[r0 + x1] - elev256[r0 + x0]) * tx;
  const bot = elev256[r1 + x0] + (elev256[r1 + x1] - elev256[r1 + x0]) * tx;
  return top + (bot - top) * ty;
}

function gAtSmoothGrid(src, w, h, weight) {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const k = Math.max(0, Math.min(1, weight));
  const inv = 1 - k;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      const avg = 0.25 * src[row + xm] + 0.5 * src[row + x] + 0.25 * src[row + xp];
      tmp[row + x] = src[row + x] * inv + avg * k;
    }
  }
  for (let y = 0; y < h; y++) {
    const rm = (y > 0 ? y - 1 : 0) * w;
    const rc = y * w;
    const rp = (y < h - 1 ? y + 1 : h - 1) * w;
    for (let x = 0; x < w; x++) {
      const avg = 0.25 * tmp[rm + x] + 0.5 * tmp[rc + x] + 0.25 * tmp[rp + x];
      dst[rc + x] = tmp[rc + x] * inv + avg * k;
    }
  }
  return dst;
}

function gAtTileCenterLat(z, y) {
  const n = Math.PI - (2 * Math.PI * (y + 0.5)) / Math.pow(2, z);
  return Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

// Convert tile-local normalized coordinate (tx + u, ty + v) at zoom tz to WGS84 [lat, lon]
function gAtTileFracToLatLng(tz, fx, fy) {
  const n = Math.pow(2, tz);
  const lon = (fx / n) * 360 - 180;
  const merc = Math.PI * (1 - (2 * fy) / n);
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(merc) - Math.exp(-merc)));
  return [lat, lon];
}

function gAtDrawPoiIcon(ctx, kind, x, y, sz) {
  ctx.save();
  ctx.translate(x, y);
  const s = sz / 64;
  ctx.scale(s, s);
  ctx.translate(-32, -32);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (kind === 'planinarski_dom') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(6, 32); ctx.lineTo(32, 8); ctx.lineTo(58, 32);
    ctx.lineTo(51, 32); ctx.lineTo(51, 56); ctx.lineTo(13, 56); ctx.lineTo(13, 32);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(26, 39, 12, 17);
  } else if (kind === 'planinarska_koliba') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(7, 56); ctx.lineTo(32, 10); ctx.lineTo(57, 56); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(26, 40, 12, 16);
  } else if (kind === 'kamp') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(4, 56); ctx.lineTo(32, 10); ctx.lineTo(60, 56); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.moveTo(32, 30); ctx.lineTo(22, 56); ctx.lineTo(42, 56); ctx.closePath();
    ctx.fill();
  } else if (kind === 'vidikovac') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(3, 32);
    ctx.quadraticCurveTo(32, 6, 61, 32);
    ctx.quadraticCurveTo(32, 58, 3, 32);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(32, 32, 9.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'izvor') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(32, 5);
    ctx.bezierCurveTo(32, 5, 13, 28, 13, 41);
    ctx.arc(32, 41, 19, Math.PI, 0, true);
    ctx.bezierCurveTo(51, 28, 32, 5, 32, 5);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#8ad2ff';
    ctx.strokeStyle = '#08416b';
    ctx.lineWidth = 4.6;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(25, 39, 4.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'putokaz') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10.5;
    ctx.strokeRect(28, 5, 8, 55);
    ctx.beginPath();
    ctx.moveTo(36, 11); ctx.lineTo(54, 11); ctx.lineTo(62, 19.5); ctx.lineTo(54, 28); ctx.lineTo(36, 28); ctx.closePath();
    ctx.moveTo(28, 32); ctx.lineTo(10, 32); ctx.lineTo(2, 40.5); ctx.lineTo(10, 49); ctx.lineTo(28, 49); ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#6d4c41';
    ctx.strokeStyle = '#221510';
    ctx.lineWidth = 3.4;
    ctx.fillRect(28, 5, 8, 55);
    ctx.strokeRect(28, 5, 8, 55);

    ctx.fillStyle = '#ffd400';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(36, 11); ctx.lineTo(54, 11); ctx.lineTo(62, 19.5); ctx.lineTo(54, 28); ctx.lineTo(36, 28); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(28, 32); ctx.lineTo(10, 32); ctx.lineTo(2, 40.5); ctx.lineTo(10, 49); ctx.lineTo(28, 49); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (kind === 'vodopad') {
    ctx.fillStyle = '#2b84cc';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 === 0) ? 26 : 11;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const px = 32 + Math.cos(a) * r;
      const py = 32 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke(); ctx.fill();
  } else if (kind === 'parking') {
    ctx.fillStyle = '#1e5aa8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.roundRect(8, 8, 48, 48, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 36px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('P', 32, 34);
  } else if (kind === 'bolnica') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#c4161c';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(32, 32, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c4161c';
    ctx.fillRect(26, 15, 12, 34);
    ctx.fillRect(15, 26, 34, 12);
  } else if (kind === 'zicara') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(6, 16); ctx.lineTo(58, 10); ctx.stroke();
    ctx.strokeRect(16, 26, 32, 26);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(6, 16); ctx.lineTo(58, 10); ctx.moveTo(32, 13); ctx.lineTo(32, 26); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(16, 26, 32, 26);
    ctx.strokeRect(16, 26, 32, 26);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(21, 31, 9, 10);
    ctx.fillRect(34, 31, 9, 10);
  } else {
    const col = kind === 'znamenitost' ? '#6b4423'
      : (kind === 'smjestaj' ? '#1e5aa8'
      : (kind === 'restoran' ? '#b45309'
      : (kind === 'market' ? '#0f766e' : '#3a3228')));
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = col;
    ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.arc(32, 32, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(32, 32, 7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function gAtWrapLines(txt, maxChars) {
  const words = String(txt || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    if ((cur + ' ' + words[i]).length <= maxChars) cur += ' ' + words[i];
    else { lines.push(cur); cur = words[i]; }
  }
  lines.push(cur);
  return lines.slice(0, 3);
}

// Draws ONLY base cartographic geometry onto the 256x256 tile canvas (all text & point symbols
// render in the unified viewport label overlay for zero rubber-banding and zero tile-edge clipping).
function gAtDrawBaseTileCanvas(cvs, layers, demInfo, scale, offX, offY, dispZ, optDpr) {
  const dpr = (Number.isFinite(optDpr) && optDpr > 0) ? Math.min(2, optDpr) : Math.min(2, window.devicePixelRatio || 1);
  const S = 256;
  cvs.width = Math.round(S * dpr);
  cvs.height = Math.round(S * dpr);
  const ctx = cvs.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1) Base warm alpine parchment or shaded DEM relief (reuse scratch canvas to avoid GC churn)
  if (demInfo && demInfo.rgba && demInfo.res) {
    const R = demInfo.res;
    if (!gAtHsOffCvs || gAtHsRes !== R) {
      gAtHsOffCvs = document.createElement('canvas');
      gAtHsOffCvs.width = R;
      gAtHsOffCvs.height = R;
      gAtHsOffCtx = gAtHsOffCvs.getContext('2d');
      gAtHsImgData = gAtHsOffCtx ? gAtHsOffCtx.createImageData(R, R) : null;
      gAtHsRes = R;
    }
    if (gAtHsOffCtx && gAtHsImgData) {
      gAtHsImgData.data.set(demInfo.rgba);
      gAtHsOffCtx.putImageData(gAtHsImgData, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(gAtHsOffCvs, 0, 0, R, R, 0, 0, S, S);
    }
  } else {
    ctx.fillStyle = '#f3efdc';
    ctx.fillRect(0, 0, S, S);
  }

  const hasVec = layers && Object.keys(layers).length > 0;
  const toPx = (extent, v, off) => (v / extent) * S * scale - off;
  const traceRings = (rings, extent, close) => {
    ctx.beginPath();
    for (let r = 0; r < rings.length; r++) {
      const pts = rings[r];
      if (!pts || pts.length < 4) continue;
      ctx.moveTo(toPx(extent, pts[0], offX), toPx(extent, pts[1], offY));
      for (let i = 2; i < pts.length; i += 2) {
        ctx.lineTo(toPx(extent, pts[i], offX), toPx(extent, pts[i + 1], offY));
      }
      if (close) ctx.closePath();
    }
  };

  // 2) Soft Forest (#b8cf94, opacity 0.38) & Landcover over relief
  if (hasVec && layers.landcover) {
    const lc = layers.landcover;
    const ext = lc.extent;
    ctx.save();
    for (let i = 0; i < lc.features.length; i++) {
      const f = lc.features[i];
      if (f.type !== 3) continue;
      const cls = f.props.class;
      if (cls === 'wood' || cls === 'forest') {
        ctx.globalAlpha = 0.38;
        ctx.fillStyle = '#b8cf94';
        traceRings(f.rings, ext, true);
        ctx.fill();
      } else if (cls === 'ice' || cls === 'glacier') {
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = '#edf6fb';
        traceRings(f.rings, ext, true);
        ctx.fill();
      } else if (cls === 'wetland') {
        ctx.globalAlpha = 0.30;
        ctx.fillStyle = '#9ec7b2';
        traceRings(f.rings, ext, true);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  if (hasVec && layers.landuse && dispZ >= 10) {
    const lu = layers.landuse;
    const ext = lu.extent;
    ctx.save();
    for (let i = 0; i < lu.features.length; i++) {
      const f = lu.features[i];
      if (f.type !== 3) continue;
      const cls = f.props.class;
      if (cls === 'residential' || cls === 'suburb' || cls === 'neighbourhood' || cls === 'commercial' || cls === 'industrial') {
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = '#dfd3be';
        traceRings(f.rings, ext, true);
        ctx.fill();
      } else if (cls === 'cemetery' || cls === 'park') {
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#b8cf94';
        traceRings(f.rings, ext, true);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 3) Scale-aware DEM Contours (barely noticeable from 1km+, crisp 20m/100m at <=500m)
  if (demInfo && demInfo.contours) {
    const cnt = demInfo.contours;
    const cSt = demInfo.contourStyle || HikeMath.getAlpTopoContourStyle(dispZ);
    const cScale = S / (demInfo.cCols - 1);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (cnt.minor.length && cSt.minorAlpha > 0 && cSt.minorWidth > 0) {
      ctx.globalAlpha = cSt.minorAlpha;
      ctx.strokeStyle = '#b59b63';
      ctx.lineWidth = cSt.minorWidth;
      ctx.beginPath();
      for (let i = 0; i < cnt.minor.length; i += 4) {
        ctx.moveTo(cnt.minor[i] * cScale, cnt.minor[i + 1] * cScale);
        ctx.lineTo(cnt.minor[i + 2] * cScale, cnt.minor[i + 3] * cScale);
      }
      ctx.stroke();
    }

    if (cnt.major.length && cSt.majorAlpha > 0 && cSt.majorWidth > 0) {
      ctx.globalAlpha = cSt.majorAlpha;
      ctx.strokeStyle = '#876d38';
      ctx.lineWidth = cSt.majorWidth;
      ctx.beginPath();
      for (let i = 0; i < cnt.major.length; i += 4) {
        ctx.moveTo(cnt.major[i] * cScale, cnt.major[i + 1] * cScale);
        ctx.lineTo(cnt.major[i + 2] * cScale, cnt.major[i + 3] * cScale);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  if (!hasVec) return;

  // 4) Protected parks / national park border outline
  if (layers.park && dispZ >= 9) {
    const pk = layers.park;
    const ext = pk.extent;
    ctx.save();
    ctx.strokeStyle = 'rgba(84,122,56,0.55)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 3]);
    for (let i = 0; i < pk.features.length; i++) {
      const f = pk.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5) Water bodies (#a9d3ee fill, #4a8fc2 outline) & Waterways (#2e82c4 / #3a8fd0)
  if (layers.water) {
    const wt = layers.water;
    const ext = wt.extent;
    ctx.fillStyle = '#a9d3ee';
    ctx.strokeStyle = '#4a8fc2';
    ctx.lineWidth = 0.85;
    for (let i = 0; i < wt.features.length; i++) {
      const f = wt.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fill();
      ctx.stroke();
    }
  }
  if (layers.waterway) {
    const ww = layers.waterway;
    const ext = ww.extent;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < ww.features.length; i++) {
      const f = ww.features[i];
      if (f.type !== 2) continue;
      const cls = f.props.class;
      const isRiver = cls === 'river' || cls === 'canal';
      if (!isRiver && dispZ < 11) continue;
      ctx.strokeStyle = isRiver ? '#2e82c4' : '#3a8fd0';
      ctx.lineWidth = isRiver ? (dispZ >= 13 ? 2.3 : 1.55) : (dispZ >= 13 ? 1.15 : 0.8);
      traceRings(f.rings, ext, false);
      ctx.stroke();
    }
  }

  // 6) Buildings (#d6c7b4 fill, #b8a58f edge)
  if (layers.building && dispZ >= 13) {
    const bld = layers.building;
    const ext = bld.extent;
    ctx.fillStyle = '#d6c7b4';
    ctx.strokeStyle = '#b8a58f';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < bld.features.length; i++) {
      const f = bld.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 7) Boundaries
  if (layers.boundary) {
    const bd = layers.boundary;
    const ext = bd.extent;
    ctx.save();
    for (let i = 0; i < bd.features.length; i++) {
      const f = bd.features[i];
      if (f.type !== 2 || f.props.maritime === 1) continue;
      const lvl = Number(f.props.admin_level) || 4;
      if (lvl > 4 && dispZ < 11) continue;
      ctx.strokeStyle = lvl <= 2 ? 'rgba(92,66,52,0.72)' : 'rgba(116,96,80,0.42)';
      ctx.lineWidth = lvl <= 2 ? 1.5 : 0.85;
      ctx.setLineDash(lvl <= 2 ? [6, 3] : [3, 3]);
      traceRings(f.rings, ext, false);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 8) Roads (Asphalt), Makadam Tracks, Urban Footways & Yellow+Black-Dotted Hiking Trails
  if (layers.transportation) {
    const trp = layers.transportation;
    const ext = trp.extent;
    const tracks = [], locals = [], secs = [], primaries = [], motorways = [];
    const trails = [], footways = [], rails = [], aerials = [];

    for (let i = 0; i < trp.features.length; i++) {
      const f = trp.features[i];
      if (f.type !== 2) continue;
      const kind = HikeMath.classifyAlpTopoRoad(f.props);
      if (!kind) continue;
      if (kind === 'trail') { if (dispZ >= 11) trails.push(f); }
      else if (kind === 'footway') { if (dispZ >= 13) footways.push(f); }
      else if (kind === 'track') { if (dispZ >= 10) tracks.push(f); }
      else if (kind === 'rail') { if (dispZ >= 10) rails.push(f); }
      else if (kind === 'aerialway') { if (dispZ >= 12) aerials.push(f); }
      else if (kind === 'motorway') motorways.push(f);
      else if (kind === 'primary') primaries.push(f);
      else if (kind === 'secondary') { if (dispZ >= 8) secs.push(f); }
      else if (kind === 'local') { if (dispZ >= 11) locals.push(f); }
    }

    const zBoost = dispZ >= 15 ? 1.32 : (dispZ >= 13 ? 1.12 : (dispZ <= 9 ? 0.78 : 1.0));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (tracks.length) {
      ctx.save();
      ctx.strokeStyle = '#4a3c2c';
      ctx.lineWidth = 2.55 * zBoost;
      ctx.lineCap = 'butt';
      ctx.setLineDash([5.5, 2.5]);
      for (let i = 0; i < tracks.length; i++) { traceRings(tracks[i].rings, ext, false); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.strokeStyle = '#f4efe1';
      ctx.lineWidth = 1.25 * zBoost;
      for (let i = 0; i < tracks.length; i++) { traceRings(tracks[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }

    if (footways.length) {
      ctx.save();
      ctx.strokeStyle = '#5a544d';
      ctx.lineWidth = 1.1 * zBoost;
      ctx.lineCap = 'butt';
      ctx.setLineDash([2.8, 2.4]);
      for (let i = 0; i < footways.length; i++) { traceRings(footways[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }

    if (rails.length) {
      ctx.save();
      ctx.strokeStyle = '#2f2a26';
      ctx.lineWidth = 1.55 * zBoost;
      for (let i = 0; i < rails.length; i++) { traceRings(rails[i].rings, ext, false); ctx.stroke(); }
      ctx.strokeStyle = '#faf8f2';
      ctx.lineWidth = 0.95 * zBoost;
      ctx.setLineDash([4.5, 4.5]);
      for (let i = 0; i < rails.length; i++) { traceRings(rails[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }
    if (aerials.length) {
      ctx.save();
      ctx.strokeStyle = '#222222';
      ctx.lineWidth = 1.15 * zBoost;
      ctx.setLineDash([7, 3]);
      for (let i = 0; i < aerials.length; i++) { traceRings(aerials[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }

    if (locals.length) {
      ctx.strokeStyle = '#4a4a4a';
      ctx.lineWidth = 2.4 * zBoost;
      for (let i = 0; i < locals.length; i++) { traceRings(locals[i].rings, ext, false); ctx.stroke(); }
    }
    if (secs.length) {
      ctx.strokeStyle = '#2e2e2e';
      ctx.lineWidth = 3.5 * zBoost;
      for (let i = 0; i < secs.length; i++) { traceRings(secs[i].rings, ext, false); ctx.stroke(); }
    }
    if (primaries.length) {
      ctx.strokeStyle = '#242424';
      ctx.lineWidth = 4.5 * zBoost;
      for (let i = 0; i < primaries.length; i++) { traceRings(primaries[i].rings, ext, false); ctx.stroke(); }
    }
    if (motorways.length) {
      ctx.strokeStyle = '#1d1d1d';
      ctx.lineWidth = 5.2 * zBoost;
      for (let i = 0; i < motorways.length; i++) { traceRings(motorways[i].rings, ext, false); ctx.stroke(); }
    }

    if (locals.length) {
      ctx.strokeStyle = '#faf8f2';
      ctx.lineWidth = 1.4 * zBoost;
      for (let i = 0; i < locals.length; i++) { traceRings(locals[i].rings, ext, false); ctx.stroke(); }
    }
    if (secs.length) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2 * zBoost;
      for (let i = 0; i < secs.length; i++) { traceRings(secs[i].rings, ext, false); ctx.stroke(); }
    }
    if (primaries.length) {
      ctx.strokeStyle = '#e6ad3a';
      ctx.lineWidth = 2.9 * zBoost;
      for (let i = 0; i < primaries.length; i++) { traceRings(primaries[i].rings, ext, false); ctx.stroke(); }
    }
    if (motorways.length) {
      ctx.strokeStyle = '#e08c28';
      ctx.lineWidth = 3.4 * zBoost;
      for (let i = 0; i < motorways.length; i++) { traceRings(motorways[i].rings, ext, false); ctx.stroke(); }
    }

    if (trails.length) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.90;
      ctx.strokeStyle = '#ffe531';
      ctx.lineWidth = 4.0 * zBoost;
      for (let i = 0; i < trails.length; i++) { traceRings(trails[i].rings, ext, false); ctx.stroke(); }

      ctx.globalAlpha = 1.0;
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.85 * zBoost;
      ctx.lineCap = 'round';
      ctx.setLineDash([0.5, 4.5 * zBoost]);
      for (let i = 0; i < trails.length; i++) { traceRings(trails[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }
  }
}

// Unified Screen-Space Label & Symbol Renderer (native DPR, continuous fractional zoom, zero tile clipping)
function gAtRenderViewportLabels(layer) {
  const m = layer._map;
  const cvs = layer._labelCvs;
  if (!m || !cvs) return;

  const size = m.getSize();
  const W = Math.max(1, size.x | 0);
  const H = Math.max(1, size.y | 0);
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  const topLeft = m.containerPointToLayerPoint([0, 0]);
  L.DomUtil.setPosition(cvs, topLeft);

  if (cvs.width !== W * dpr || cvs.height !== H * dpr) {
    cvs.width = W * dpr;
    cvs.height = H * dpr;
    cvs.style.width = W + 'px';
    cvs.style.height = H + 'px';
  }
  const ctx = cvs.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const curZ = m.getZoom();
  const centerLat = m.getCenter().lat;
  const sc = HikeMath.calcScaleBar(centerLat, curZ, 90);
  const st = HikeMath.getAlpTopoZoomStyle(curZ, sc.meters);

  // Compute visible MVT source tile bounds directly from viewport so labels load INSTANTLY
  // across the entire screen (without waiting for slow DEM downloads or Leaflet idle-end!)
  const wantSrcZ = Math.max(0, Math.min(14, Math.round(curZ)));
  const bnd = m.getBounds();
  const llToTile = (lat, lon, z) => {
    const n = Math.pow(2, z);
    const tx = Math.floor(((lon + 180) / 360) * n);
    const latClamped = Math.max(-85.0511, Math.min(85.0511, lat));
    const lr = latClamped * Math.PI / 180;
    const ty = Math.floor((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n);
    return { x: tx, y: ty };
  };
  const nwTile = llToTile(bnd.getNorth(), bnd.getWest(), wantSrcZ);
  const seTile = llToTile(bnd.getSouth(), bnd.getEast(), wantSrcZ);
  const minTX = Math.min(nwTile.x, seTile.x);
  const maxTX = Math.max(nwTile.x, seTile.x);
  const minTY = Math.min(nwTile.y, seTile.y);
  const maxTY = Math.max(nwTile.y, seTile.y);

  const hasVecKey = (k) => (typeof gVecDecodedCache !== 'undefined' && gVecDecodedCache.has(k));
  const resolved = HikeMath.resolveViewportVectorSlots(minTX, maxTX, minTY, maxTY, wantSrcZ, hasVecKey);

  // Immediately fetch any missing visible MVT tiles (fast ~40ms, completely decoupled from DEM!)
  if (resolved.missing.length && typeof gVecFetchDecodedTile === 'function') {
    for (let i = 0; i < resolved.missing.length; i++) {
      const mt = resolved.missing[i];
      if (!layer._fetchingVec.has(mt.key)) {
        layer._fetchingVec.add(mt.key);
        gVecFetchDecodedTile(mt.z, mt.x, mt.y, false, 6000)
          .then(dec => { if (dec && layer._map) layer._scheduleLabelDraw(); })
          .catch(() => {})
          .finally(() => layer._fetchingVec.delete(mt.key));
      }
    }
  }
  // Quietly prefetch 1-tile ring around viewport once drag settles (never burst network/decode mid-drag!)
  if (!layer._dragging && resolved.prefetch.length && typeof gVecFetchDecodedTile === 'function' && layer._fetchingVec.size < 16) {
    const budget = Math.min(resolved.prefetch.length, 10);
    for (let i = 0; i < budget; i++) {
      const pt = resolved.prefetch[i];
      if (!layer._fetchingVec.has(pt.key)) {
        layer._fetchingVec.add(pt.key);
        gVecFetchDecodedTile(pt.z, pt.x, pt.y, false, 6000)
          .catch(() => {})
          .finally(() => layer._fetchingVec.delete(pt.key));
      }
    }
  }

  const srcTiles = new Map();
  for (let i = 0; i < resolved.tiles.length; i++) {
    const t = resolved.tiles[i];
    const dec = gVecDecodedCache.get(t.key);
    if (dec) srcTiles.set(t.key, { srcZ: t.z, srcX: t.x, srcY: t.y, decoded: dec });
  }
  // Also include any offline fallback tiles stored on _tileData if online slot wasn't resolved
  const contourEntries = [];
  let bestZDiff = Infinity;
  for (const entry of layer._tileData.values()) {
    const d = Math.abs(entry.tileZ - curZ);
    if (d < bestZDiff) bestZDiff = d;
  }
  for (const entry of layer._tileData.values()) {
    if (Math.abs(entry.tileZ - curZ) > bestZDiff + 0.65) continue;
    if (entry.decoded && srcTiles.size === 0) {
      const sk = entry.srcZ + '/' + entry.srcX + '/' + entry.srcY;
      if (!srcTiles.has(sk)) srcTiles.set(sk, entry);
    }
    if (st.showContourLabels && entry.contourLabels && entry.contourLabels.length) {
      contourEntries.push(entry);
    }
  }
  if (!srcTiles.size && !contourEntries.length) return;

  const cleanLbl = raw => (typeof tr === 'function' ? tr(raw) : String(raw || '')).trim();
  const projectTilePt = (tz, fx, fy) => {
    const ll = gAtTileFracToLatLng(tz, fx, fy);
    return m.latLngToContainerPoint(ll);
  };
  const rotRad = (typeof mapRotDeg === 'number' && Math.abs(mapRotDeg) > 0.5)
    ? (-mapRotDeg * Math.PI / 180)
    : 0;

  // Screen-wide collision engine with generous off-screen margin & sticky slot hysteresis
  // (eliminates label flicker and domino position-jumping when features cross viewport edges!)
  if (!layer._slotMemory) layer._slotMemory = new Map();
  if (layer._lastSlotZ != null && Math.abs(curZ - layer._lastSlotZ) >= 1.25) {
    layer._slotMemory.clear();
  }
  layer._lastSlotZ = curZ;
  if (layer._slotMemory.size > 600) {
    const dropN = layer._slotMemory.size - 450;
    let k = 0;
    for (const oldKey of layer._slotMemory.keys()) {
      layer._slotMemory.delete(oldKey);
      if (++k >= dropN) break;
    }
  }
  const slotMem = layer._slotMemory;
  const drawnSlots = {};
  const snapPx = (v) => Math.round(v * dpr) / dpr;

  const boxes = [];
  const canPlace = (x, y, w, h, pad = 3, ignoreIdx = -1, allowEdge = true) => {
    if (!allowEdge && (x < 4 || y < 4 || x + w > W - 4 || y + h > H - 4)) return false;
    // Allow reserving boxes slightly outside viewport so off-screen neighbors don't trigger domino jumps on entry
    if (allowEdge && (x + w < -160 || x > W + 160 || y + h < -120 || y > H + 120)) return false;
    for (let i = 0; i < boxes.length; i++) {
      if (i === ignoreIdx) continue;
      const b = boxes[i];
      if (x < b[2] + pad && x + w + pad > b[0] && y < b[3] + pad && y + h + pad > b[1]) return false;
    }
    return true;
  };
  const reserveBox = (x, y, w, h) => {
    boxes.push([x, y, x + w, y + h]);
    return boxes.length - 1;
  };
  const placeAroundPoint = (px, py, radius, w, h, symIdx, pad = 3, stickyKey = null) => {
    const gap = radius + 3.0;
    const dGap = radius * 0.72 + 2.5;
    const cands = [
      { cx: px, ty: py + gap },                             // 0: Below
      { cx: px, ty: py - gap - h },                         // 1: Above
      { cx: px + gap + w / 2, ty: py - h / 2 },             // 2: Right
      { cx: px - gap - w / 2, ty: py - h / 2 },             // 3: Left
      { cx: px + dGap + w / 2, ty: py + dGap },             // 4: Bottom-Right
      { cx: px + dGap + w / 2, ty: py - dGap - h },         // 5: Top-Right
      { cx: px - dGap - w / 2, ty: py + dGap },             // 6: Bottom-Left
      { cx: px - dGap - w / 2, ty: py - dGap - h }          // 7: Top-Left
    ];
    const trySlot = (idx) => {
      const c = cands[idx];
      const lx = c.cx - w / 2;
      if (canPlace(lx, c.ty, w, h, pad, symIdx, true)) {
        reserveBox(lx, c.ty, w, h);
        if (stickyKey) {
          slotMem.delete(stickyKey);
          slotMem.set(stickyKey, idx);
        }
        return { cx: snapPx(c.cx), ty: snapPx(c.ty), slot: idx };
      }
      return null;
    };
    const prevSlot = stickyKey != null ? slotMem.get(stickyKey) : undefined;
    if (prevSlot !== undefined && prevSlot >= 0 && prevSlot < cands.length) {
      const hit = trySlot(prevSlot);
      if (hit) return hit;
    }
    for (let i = 0; i < cands.length; i++) {
      if (i === prevSlot) continue;
      const hit = trySlot(i);
      if (hit) return hit;
    }
    return null;
  };
  const drawStackedText = (lines, cx, yStart, lineH, font, fillCol) => {
    const sx = snapPx(cx);
    const sy = snapPx(yStart);
    if (sx < -220 || sx > W + 220 || sy + lines.length * lineH < -60 || sy > H + 60) return;
    ctx.save();
    if (rotRad) {
      const midY = sy + (lines.length * lineH) * 0.5;
      ctx.translate(sx, midY);
      ctx.rotate(rotRad);
      ctx.translate(-sx, -midY);
    }
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = fillCol;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], sx, sy + i * lineH);
    }
    ctx.restore();
  };

  // Collect all candidate features across visible tiles
  const rawPlaces = [];
  const lakeSamplesMap = new Map(); // normName -> { displayName, samples: [{x, y}] }
  const rawPeaks = [];
  const rawPois = [];
  const rawRivers = [];

  const placePrio = { country: 1, state: 2, city: 3, town: 4, village: 5, suburb: 6, hamlet: 7, isolated_dwelling: 8, locality: 9 };

  for (const entry of srcTiles.values()) {
    const layers = entry.decoded;
    const tz = entry.srcZ, tx = entry.srcX, ty = entry.srcY;

    // A) Places (Countries, Cities, Towns, Villages, Hamlets, Localities)
    if (layers.place) {
      const ext = layers.place.extent || 4096;
      const feats = layers.place.features;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (f.type !== 1 || !f.props._label) continue;
        const cls = f.props.class;
        if (cls === 'country' && !st.showCountries) continue;
        if (cls === 'state') continue;
        if (cls === 'town' && !st.showTowns) continue;
        if (cls === 'village' && !st.showVillages) continue;
        if ((cls === 'hamlet' || cls === 'suburb') && !st.showHamlets) continue;
        if ((cls === 'locality' || cls === 'isolated_dwelling' || !placePrio[cls]) && !st.showLocalities) continue;
        const pt = f.rings[0];
        if (!pt) continue;
        // Skip points deep in the MVT tile buffer to reduce work
        if (pt[0] < -64 || pt[0] > ext + 64 || pt[1] < -64 || pt[1] > ext + 64) continue;
        const sp = projectTilePt(tz, tx + pt[0] / ext, ty + pt[1] / ext);
        if (sp.x < -180 || sp.x > W + 180 || sp.y < -140 || sp.y > H + 140) continue;
        const lbl = cleanLbl(f.props._label);
        if (!lbl) continue;
        rawPlaces.push({
          cls, lbl, x: sp.x, y: sp.y,
          prio: placePrio[cls] || 10,
          rank: Number(f.props.rank) || 50,
          dedupeKey: 'pl:' + lbl.toLowerCase()
        });
      }
    }

    // B) Lakes (water_name — collect UNCLIPPED geographic [lat, lon] samples so the lake center NEVER drifts during pan!)
    if (st.showLakes && layers.water_name) {
      const ext = layers.water_name.extent || 4096;
      const feats = layers.water_name.features;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (!f.props._label) continue;
        const nm = cleanLbl(f.props._label).replace(/\s+Lake$/i, ' jezero');
        if (!nm) continue;
        const norm = nm.toLowerCase();
        let rec = lakeSamplesMap.get(norm);
        if (!rec) { rec = { displayName: nm, samples: [] }; lakeSamplesMap.set(norm, rec); }

        if (f.type === 1) {
          const pt = f.rings[0];
          if (!pt) continue;
          const ll = gAtTileFracToLatLng(tz, tx + pt[0] / ext, ty + pt[1] / ext);
          rec.samples.push({ lat: ll[0], lon: ll[1], isPoint: true });
        } else if (f.type === 2) {
          for (let r = 0; r < f.rings.length; r++) {
            const pts = f.rings[r];
            if (!pts || pts.length < 2) continue;
            for (let pi = 0; pi < pts.length; pi += 2) {
              if (pts[pi] < 0 || pts[pi] > ext || pts[pi + 1] < 0 || pts[pi + 1] > ext) continue;
              const ll = gAtTileFracToLatLng(tz, tx + pts[pi] / ext, ty + pts[pi + 1] / ext);
              rec.samples.push({ lat: ll[0], lon: ll[1], isPoint: false });
            }
            for (let pi = 0; pi + 2 < pts.length; pi += 2) {
              const mx = 0.5 * (pts[pi] + pts[pi + 2]);
              const my = 0.5 * (pts[pi + 1] + pts[pi + 3]);
              if (mx < 0 || mx > ext || my < 0 || my > ext) continue;
              const ll = gAtTileFracToLatLng(tz, tx + mx / ext, ty + my / ext);
              rec.samples.push({ lat: ll[0], lon: ll[1], isPoint: false });
            }
          }
        }
      }
    }

    // C) Mountain Peaks (Filtered strictly by scale via filterAlpTopoPeaksByScale — highest summits first!)
    if (st.showPeaks && layers.mountain_peak) {
      const ext = layers.mountain_peak.extent || 4096;
      const feats = layers.mountain_peak.features;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (f.type !== 1) continue;
        const pt = f.rings[0];
        if (!pt || pt[0] < -32 || pt[0] > ext + 32 || pt[1] < -32 || pt[1] > ext + 32) continue;
        const nm = cleanLbl(f.props._label);
        const eleNum = f.props.ele != null && Number.isFinite(Number(f.props.ele)) ? Math.round(Number(f.props.ele)) : null;
        if (!nm && eleNum == null) continue;
        const rank = Number(f.props.rank) || 99;
        const sp = projectTilePt(tz, tx + pt[0] / ext, ty + pt[1] / ext);
        if (sp.x < -180 || sp.x > W + 180 || sp.y < -140 || sp.y > H + 140) continue;
        const isTier1 = (eleNum != null && eleNum >= 1800) || (eleNum != null && eleNum >= 1550 && rank <= 2);
        rawPeaks.push({
          nm, eleNum, rank, isTier1, x: sp.x, y: sp.y,
          dedupeKey: 'pk:' + (nm ? nm.toLowerCase() : ('e' + eleNum))
        });
      }
    }

    // D) Hiking & General POIs
    if (st.showPois && layers.poi) {
      const ext = layers.poi.extent || 4096;
      const feats = layers.poi.features;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (f.type !== 1) continue;
        const cat = HikeMath.classifyAlpTopoPoi(f.props);
        if (!cat || curZ < cat.minZ - 0.35) continue;
        const nm = cleanLbl(f.props._label).replace(/\s+Lake$/i, ' jezero');
        if (!nm && !cat.showWhenUnnamed) continue;
        const pt = f.rings[0];
        if (!pt || pt[0] < -32 || pt[0] > ext + 32 || pt[1] < -32 || pt[1] > ext + 32) continue;
        const sp = projectTilePt(tz, tx + pt[0] / ext, ty + pt[1] / ext);
        if (sp.x < -150 || sp.x > W + 150 || sp.y < -120 || sp.y > H + 120) continue;
        rawPois.push({
          cat, nm, x: sp.x, y: sp.y,
          dedupeKey: 'poi:' + cat.key + ':' + nm.toLowerCase()
        });
      }
    }

    // E) Waterways (River / Stream names — fixed tile-local anchor so names NEVER slide along the river during pan!)
    if (st.showRivers && layers.waterway) {
      const ext = layers.waterway.extent || 4096;
      const feats = layers.waterway.features;
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        if (f.type !== 2 || !f.props._label) continue;
        const isRiver = f.props.class === 'river' || f.props.class === 'canal';
        if (!isRiver && !st.showStreams) continue;
        const nm = cleanLbl(f.props._label);
        if (!nm) continue;
        const pts = f.rings[0];
        if (!pts || pts.length < 4) continue;
        // Pick longest segment strictly in tile-local coordinates (viewport-independent!)
        let bestLen = 0, bestMx = 0, bestMy = 0, bestDx = 1, bestDy = 0;
        for (let pi = 0; pi + 2 < pts.length; pi += 2) {
          const x1 = pts[pi], y1 = pts[pi + 1], x2 = pts[pi + 2], y2 = pts[pi + 3];
          const mx = 0.5 * (x1 + x2), my = 0.5 * (y1 + y2);
          if (mx < 0 || mx > ext || my < 0 || my > ext) continue;
          const dx = x2 - x1, dy = y2 - y1;
          const segLen = Math.hypot(dx, dy);
          if (segLen > bestLen) {
            bestLen = segLen;
            bestMx = mx; bestMy = my; bestDx = dx; bestDy = dy;
          }
        }
        if (bestLen < ext * 0.015) continue;
        const sp = projectTilePt(tz, tx + bestMx / ext, ty + bestMy / ext);
        if (sp.x < -120 || sp.x > W + 120 || sp.y < -80 || sp.y > H + 80) continue;
        let ang = Math.atan2(bestDy, bestDx);
        if (ang > Math.PI / 2) ang -= Math.PI;
        else if (ang < -Math.PI / 2) ang += Math.PI;
        rawRivers.push({ x: sp.x, y: sp.y, angleRad: ang, tileLen: bestLen, isRiver, nm });
      }
    }
  }

  // ==================== PRIORITY RENDERING PASSES ====================
  const drawPlaceGroup = (list) => {
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const isCountry = p.cls === 'country';
      const isCity = p.cls === 'city';
      const isTown = p.cls === 'town';
      const isVillage = p.cls === 'village';

      const pxSz = isCountry ? st.countryPx
        : (isCity ? st.cityPx : (isTown ? st.townPx : (isVillage ? st.villagePx : st.hamletPx)));
      const font = '700 ' + pxSz + 'px ' + G_AT_FONT;
      const lblH = Math.ceil(pxSz * 1.15);
      const dotR = isCountry ? 0
        : (isCity ? st.cityDotR : (isTown ? st.townDotR : (isVillage ? st.villageDotR : st.hamletDotR)));

      const { lines, maxW } = gAtMeasureCached(ctx, font, p.lbl, 16);
      const totH = lines.length * lblH;

      let symIdx = -1;
      if (dotR > 0) {
        if (!canPlace(p.x - dotR, p.y - dotR, dotR * 2, dotR * 2, 2)) continue;
        symIdx = reserveBox(p.x - dotR, p.y - dotR, dotR * 2, dotR * 2);
      }
      const pos = dotR > 0
        ? placeAroundPoint(p.x, p.y, dotR, maxW, totH, symIdx, 4, p.dedupeKey)
        : (canPlace(p.x - maxW / 2, p.y - totH / 2, maxW, totH, 6)
          ? { cx: snapPx(p.x), ty: snapPx(p.y - totH / 2), slot: -1 }
          : null);
      if (!pos) {
        if (dotR > 0) boxes.pop();
        continue;
      }
      if (dotR === 0) reserveBox(pos.cx - maxW / 2, pos.ty, maxW, totH);
      if (p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H) {
        drawnSlots[p.dedupeKey] = { slot: pos.slot, pxSz, cls: p.cls };
      }

      if (dotR > 0 && p.x >= -20 && p.x <= W + 20 && p.y >= -20 && p.y <= H + 20) {
        const dx = snapPx(p.x), dy = snapPx(p.y);
        ctx.beginPath();
        ctx.arc(dx, dy, dotR, 0, Math.PI * 2);
        ctx.fillStyle = (isCity || isTown) ? '#ffffd4' : '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = (isCity || isTown) ? 1.85 : 1.45;
        ctx.stroke();
        if (isCity) {
          ctx.beginPath();
          ctx.arc(dx, dy, Math.max(1.8, dotR * 0.32), 0, Math.PI * 2);
          ctx.fillStyle = '#000000';
          ctx.fill();
        }
      }
      drawStackedText(lines, pos.cx, pos.ty, lblH, font, isCountry ? '#3b2e22' : '#000000');
    }
  };

  // 1) GRADOVI & SELA (Countries, Cities, Towns, Villages — highest priority & largest font!)
  const primaryPlaces = rawPlaces.filter(p => p.prio <= 5);
  primaryPlaces.sort((a, b) => (a.prio - b.prio) || (a.rank - b.rank) || a.dedupeKey.localeCompare(b.dedupeKey));
  drawPlaceGroup(HikeMath.dedupeViewportFeatures(primaryPlaces, 36));

  // 2) JEZERA — FIXED GEOGRAPHIC LAKE CENTER (never slides or follows viewport panning!)
  const drawnLakeLabels = [];
  if (lakeSamplesMap.size) {
    if (!layer._lakeGeoClusters) layer._lakeGeoClusters = new Map();
    const lakeEntries = [];

    for (const [norm, rec] of lakeSamplesMap.entries()) {
      // Split distinct lakes with identical names by ~0.22 deg (~24 km) geographic clustering
      const localClusters = [];
      for (let si = 0; si < rec.samples.length; si++) {
        const s = rec.samples[si];
        let matched = null;
        for (let ci = 0; ci < localClusters.length; ci++) {
          const c = localClusters[ci];
          if (Math.abs(s.lat - c.refLat) < 0.22 && Math.abs(s.lon - c.refLon) < 0.22) { matched = c; break; }
        }
        if (!matched) {
          matched = { refLat: s.lat, refLon: s.lon, samples: [] };
          localClusters.push(matched);
        }
        matched.samples.push(s);
      }

      let storedList = layer._lakeGeoClusters.get(norm);
      if (!storedList) {
        if (layer._lakeGeoClusters.size > 250) {
          layer._lakeGeoClusters.delete(layer._lakeGeoClusters.keys().next().value);
        }
        storedList = [];
        layer._lakeGeoClusters.set(norm, storedList);
      }

      for (let ci = 0; ci < localClusters.length; ci++) {
        const lc = localClusters[ci];
        let entry = null;
        for (let ei = 0; ei < storedList.length; ei++) {
          const cand = storedList[ei];
          if (Math.abs(lc.refLat - cand.anchor.lat) < 0.22 && Math.abs(lc.refLon - cand.anchor.lon) < 0.22) {
            entry = cand; break;
          }
        }
        if (!entry) {
          const anc = HikeMath.computeFixedLakeAnchor(lc.samples, null);
          if (!anc) continue;
          entry = { anchor: anc, sampleMap: new Map(), displayName: rec.displayName };
          for (let k = 0; k < lc.samples.length; k++) {
            const s = lc.samples[k];
            const sk = (s.isPoint ? 'p:' : 'l:') + Math.round(s.lat * 2000) + ',' + Math.round(s.lon * 2000);
            if (entry.sampleMap.size < 160) entry.sampleMap.set(sk, s);
          }
          storedList.push(entry);
        } else {
          let added = false;
          for (let k = 0; k < lc.samples.length; k++) {
            const s = lc.samples[k];
            const sk = (s.isPoint ? 'p:' : 'l:') + Math.round(s.lat * 2000) + ',' + Math.round(s.lon * 2000);
            if (!entry.sampleMap.has(sk) && entry.sampleMap.size < 160) {
              entry.sampleMap.set(sk, s);
              added = true;
            }
          }
          if (added) {
            const updated = HikeMath.computeFixedLakeAnchor(Array.from(entry.sampleMap.values()), entry.anchor);
            if (updated) entry.anchor = updated;
          }
        }
        lakeEntries.push({ norm, displayName: entry.displayName, anchor: entry.anchor, count: entry.sampleMap.size });
      }
    }

    lakeEntries.sort((a, b) => (b.count - a.count) || a.norm.localeCompare(b.norm));
    const font = 'italic 700 ' + st.lakePx + 'px ' + G_AT_FONT;
    const lineH = Math.ceil(st.lakePx * 1.12);

    for (let i = 0; i < lakeEntries.length; i++) {
      const lk = lakeEntries[i];
      const sp = m.latLngToContainerPoint([lk.anchor.lat, lk.anchor.lon]);
      const { lines, maxW } = gAtMeasureCached(ctx, font, lk.displayName, 14);
      const totH = lines.length * lineH;
      // ZERO viewport clamping: stays glued 1:1 to exact geographic lake center while panning!
      const cx = sp.x;
      const ty = sp.y - totH / 2;
      if (!canPlace(cx - maxW / 2, ty, maxW, totH, 3, -1, true)) continue;
      reserveBox(cx - maxW / 2, ty, maxW, totH);
      drawnLakeLabels.push({ norm: lk.norm, x: cx, y: sp.y });
      drawStackedText(lines, cx, ty, lineH, font, '#07305c');
    }
  }

  // 3) PLANINSKI VRHOVI (Hidden at >= 10 km! Deterministic sort before dedupe so tile-buffer duplicates never jitter!)
  if (st.showPeaks && rawPeaks.length) {
    rawPeaks.sort((a, b) =>
      ((b.eleNum ?? -1) - (a.eleNum ?? -1)) ||
      (a.rank - b.rank) ||
      a.dedupeKey.localeCompare(b.dedupeKey)
    );
    const dedupedPeaks = HikeMath.dedupeViewportFeatures(rawPeaks, 18);
    const peaks = HikeMath.filterAlpTopoPeaksByScale(dedupedPeaks, sc.meters);

    for (let i = 0; i < peaks.length; i++) {
      const pk = peaks[i];
      const arm = pk.isTier1 ? st.peakArm1 : st.peakArm2;
      if (!canPlace(pk.x - arm, pk.y - arm, arm * 2, arm * 2, 2)) continue;
      const symIdx = reserveBox(pk.x - arm, pk.y - arm, arm * 2, arm * 2);

      const pxSz = pk.isTier1 ? st.peakTier1Px : st.peakTier2Px;
      const font = '700 ' + pxSz + 'px ' + G_AT_FONT;
      const lineH = Math.ceil(pxSz * 1.12);
      let lines, maxW;
      if (pk.nm) {
        const mName = gAtMeasureCached(ctx, font, pk.nm, 14);
        lines = mName.lines.slice();
        maxW = mName.maxW;
      } else {
        lines = [];
        maxW = 0;
      }
      if (pk.eleNum != null) {
        const eleTxt = pk.eleNum + ' m';
        const mEle = gAtMeasureCached(ctx, font, eleTxt, 0);
        lines.push(eleTxt);
        if (mEle.maxW > maxW) maxW = mEle.maxW;
      }

      const pos = lines.length ? placeAroundPoint(pk.x, pk.y, arm, maxW, lines.length * lineH, symIdx, 3, pk.dedupeKey) : null;
      if (!pos) {
        // Never leave an orphan unlabeled '×' mark on the map!
        boxes.pop();
        continue;
      }
      if (pk.x >= 0 && pk.x <= W && pk.y >= 0 && pk.y <= H) {
        drawnSlots[pk.dedupeKey] = { slot: pos.slot, pxSz, cls: 'peak' };
      }

      if (pk.x >= -20 && pk.x <= W + 20 && pk.y >= -20 && pk.y <= H + 20) {
        const px = snapPx(pk.x), py = snapPx(pk.y);
        ctx.save();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = pk.isTier1 ? 2.1 : 1.7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px - arm, py - arm); ctx.lineTo(px + arm, py + arm);
        ctx.moveTo(px + arm, py - arm); ctx.lineTo(px - arm, py + arm);
        ctx.stroke();
        ctx.restore();
      }

      drawStackedText(lines, pos.cx, pos.ty, lineH, font, '#003300');
    }
  }

  // 3b) ZASEOCI & NASELJA (Hamlets & Suburbs — placed after dominant mountain summits)
  const secondaryPlaces = rawPlaces.filter(p => p.prio >= 6 && p.prio <= 7);
  secondaryPlaces.sort((a, b) => (a.prio - b.prio) || (a.rank - b.rank) || a.dedupeKey.localeCompare(b.dedupeKey));
  drawPlaceGroup(HikeMath.dedupeViewportFeatures(secondaryPlaces, 36));

  // 4) PLANINARSKI & OPĆI POI (Named POIs ALWAYS placed first with 8-direction labels so unnamed symbols never block names!)
  if (st.showPois && rawPois.length) {
    const poiGroup = (it) => {
      if (it.nm && it.cat.rank >= 4) return 4; // Named major hiking POI (hut, spring, guidepost, viewpoint, camp, waterfall)
      if (it.nm) return 3;                     // Named restaurant, hotel, landmark, cable car, parking, hospital
      if (it.cat.rank >= 4) return 2;          // Unnamed hiking symbol (spring, guidepost, hut, viewpoint)
      return 1;                                // Unnamed utility symbol (parking, fuel, hospital)
    };
    rawPois.sort((a, b) => (poiGroup(b) - poiGroup(a)) || (b.cat.rank - a.cat.rank) || a.dedupeKey.localeCompare(b.dedupeKey));
    const pois = HikeMath.dedupeViewportFeatures(rawPois, 16);

    for (let i = 0; i < pois.length; i++) {
      const it = pois[i];
      const isMajorHike = it.cat.rank >= 4;
      const iconSz = isMajorHike ? st.poiMajorIcon : (it.cat.rank >= 2 ? st.poiMedIcon : st.poiMinorIcon);
      const half = iconSz * 0.5;
      if (!canPlace(it.x - half, it.y - half, iconSz, iconSz, 2)) continue;
      const symIdx = reserveBox(it.x - half, it.y - half, iconSz, iconSz);
      if (it.x >= -24 && it.x <= W + 24 && it.y >= -24 && it.y <= H + 24) {
        gAtDrawPoiIcon(ctx, it.cat.key, snapPx(it.x), snapPx(it.y), iconSz);
      }

      // Avoid duplicating a lake's exact name on a nearby viewpoint POI (e.g. "Prokoško Lake")
      const skipDupLakeNm = it.nm && drawnLakeLabels.some(l =>
        l.norm === it.nm.toLowerCase() && Math.hypot(l.x - it.x, l.y - it.y) < 110
      );
      if (it.nm && !skipDupLakeNm) {
        const pxSz = isMajorHike ? st.poiMajorPx : st.poiMinorPx;
        const font = (isMajorHike ? '700 ' : '400 ') + pxSz + 'px ' + G_AT_FONT;
        const lineH = Math.ceil(pxSz * 1.12);
        const { lines, maxW } = gAtMeasureCached(ctx, font, it.nm, 16);
        const col = (it.cat.key === 'izvor' || it.cat.key === 'vodopad') ? '#08416b' : '#111111';
        const pos = placeAroundPoint(it.x, it.y, half, maxW, lines.length * lineH, symIdx, 2, it.dedupeKey);
        if (pos) drawStackedText(lines, pos.cx, pos.ty, lineH, font, col);
      }
    }
  }

  // 5) LOKALITETI (italic subtle brown)
  const locPlaces = rawPlaces.filter(p => p.prio > 7);
  if (locPlaces.length) {
    locPlaces.sort((a, b) => a.dedupeKey.localeCompare(b.dedupeKey));
    const locs = HikeMath.dedupeViewportFeatures(locPlaces, 40);
    const font = 'italic 400 ' + st.localityPx + 'px ' + G_AT_FONT;
    const lineH = Math.ceil(st.localityPx * 1.12);
    for (let i = 0; i < locs.length; i++) {
      const p = locs[i];
      const { lines, maxW } = gAtMeasureCached(ctx, font, p.lbl, 15);
      const totH = lines.length * lineH;
      if (!canPlace(p.x - maxW / 2, p.y - totH / 2, maxW, totH, 4)) continue;
      reserveBox(p.x - maxW / 2, p.y - totH / 2, maxW, totH);
      drawStackedText(lines, p.x, p.y - totH / 2, lineH, font, '#2e261c');
    }
  }

  // 6) RIJEKE & POTOCI (deduplicated per name with fixed geographic anchors)
  if (rawRivers.length) {
    rawRivers.sort((a, b) =>
      ((b.isRiver ? 1 : 0) - (a.isRiver ? 1 : 0)) ||
      (b.tileLen - a.tileLen) ||
      a.nm.localeCompare(b.nm)
    );
    const placedByName = new Map();
    for (let i = 0; i < rawRivers.length; i++) {
      const rv = rawRivers[i];
      const key = rv.nm.toLowerCase();
      const prevs = placedByName.get(key) || [];
      if (prevs.some(p => Math.hypot(p.x - rv.x, p.y - rv.y) < 160)) continue;
      const pxSz = rv.isRiver ? st.riverPx : st.streamPx;
      const font = (rv.isRiver ? 'italic 700 ' : 'italic 400 ') + pxSz + 'px ' + G_AT_FONT;
      const { maxW: tw } = gAtMeasureCached(ctx, font, rv.nm, 0);
      const th = Math.ceil(pxSz * 1.15);
      if (!canPlace(rv.x - tw / 2, rv.y - th / 2, tw, th, 4)) continue;
      reserveBox(rv.x - tw / 2, rv.y - th / 2, tw, th);
      prevs.push({ x: rv.x, y: rv.y });
      placedByName.set(key, prevs);

      if (rv.x >= -140 && rv.x <= W + 140 && rv.y >= -60 && rv.y <= H + 60) {
        ctx.save();
        ctx.translate(snapPx(rv.x), snapPx(rv.y));
        ctx.rotate(rv.angleRad);
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = rv.isRiver ? '#07305c' : '#0f4980';
        ctx.fillText(rv.nm, 0, 0);
        ctx.restore();
      }
    }
  }

  // 7) 100m IZOHIPSE BROJEVI (only in open space — never collide with cities, lakes, peaks, or POIs!)
  if (st.showContourLabels && contourEntries.length) {
    const font = '700 ' + st.contourPx + 'px ' + G_AT_FONT;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#6b5222';
    const th = Math.ceil(st.contourPx * 1.1);
    for (let ei = 0; ei < contourEntries.length; ei++) {
      const lbs = contourEntries[ei].contourLabels;
      for (let i = 0; i < lbs.length; i++) {
        const lb = lbs[i];
        const sp = m.latLngToContainerPoint([lb.lat, lb.lon]);
        if (sp.x < 14 || sp.x > W - 14 || sp.y < 14 || sp.y > H - 14) continue;
        const txt = String(lb.elev);
        const { maxW: tw } = gAtMeasureCached(ctx, font, txt, 0);
        if (!canPlace(sp.x - tw / 2, sp.y - th / 2, tw, th, 6)) continue;
        reserveBox(sp.x - tw / 2, sp.y - th / 2, tw, th);
        ctx.save();
        ctx.translate(snapPx(sp.x), snapPx(sp.y));
        ctx.rotate(lb.angleRad);
        ctx.fillText(txt, 0, 0);
        ctx.restore();
      }
    }
  }

  window.__alpTopoLabelStats = {
    z: +curZ.toFixed(2),
    scaleM: sc.meters,
    cityPx: st.cityPx,
    townPx: st.townPx,
    villagePx: st.villagePx,
    hamletPx: st.hamletPx,
    peakTier1Px: st.peakTier1Px,
    peakTier2Px: st.peakTier2Px,
    slots: drawnSlots
  };
}

const AlpTopoLayer = L.GridLayer.extend({
  initialize(options) {
    L.GridLayer.prototype.initialize.call(this, options);
    this._tileData = new Map();
    this._activeTokens = new Map();
    this._lakeGeoClusters = new Map();
    this._slotMemory = new Map();
    this._lastSlotZ = null;
    this._dragging = false;
    this._fetchingVec = new Set();
    this._labelCvs = null;
    this._labelRaf = 0;
  },

  _scheduleLabelDraw() {
    if (!this._map || !this._labelCvs) return;
    if (this._labelRaf) return;
    this._labelRaf = requestAnimationFrame(() => {
      this._labelRaf = 0;
      gAtRenderViewportLabels(this);
    });
  },

  onAdd(map) {
    L.GridLayer.prototype.onAdd.call(this, map);
    const pane = map.getPanes().overlayPane;
    const cvs = document.createElement('canvas');
    cvs.className = 'alptopo-labels';
    cvs.style.position = 'absolute';
    cvs.style.top = '0';
    cvs.style.left = '0';
    cvs.style.pointerEvents = 'none';
    cvs.style.zIndex = '350';
    pane.appendChild(cvs);
    this._labelCvs = cvs;

    this._onMapMoveStart = () => { this._dragging = true; };
    this._onMapMoveEnd = () => { this._dragging = false; this._scheduleLabelDraw(); };
    this._onMapRedraw = () => this._scheduleLabelDraw();
    this._onTileUnload = (ev) => {
      if (ev && ev.coords) {
        const tk = this._tileCoordsToKey(ev.coords);
        this._tileData.delete(tk);
        const tok = this._activeTokens.get(tk);
        if (tok) { tok.alive = false; this._activeTokens.delete(tk); }
      }
    };
    map.on('movestart zoomstart', this._onMapMoveStart);
    map.on('moveend zoomend', this._onMapMoveEnd);
    map.on('move zoom viewreset resize', this._onMapRedraw);
    this.on('tileunload', this._onTileUnload);
    gAtFontReady.then(() => this._scheduleLabelDraw());
    this._scheduleLabelDraw();
  },

  onRemove(map) {
    if (this._labelRaf) { cancelAnimationFrame(this._labelRaf); this._labelRaf = 0; }
    if (this._onMapMoveStart) map.off('movestart zoomstart', this._onMapMoveStart);
    if (this._onMapMoveEnd) map.off('moveend zoomend', this._onMapMoveEnd);
    if (this._onMapRedraw) map.off('move zoom viewreset resize', this._onMapRedraw);
    if (this._onTileUnload) this.off('tileunload', this._onTileUnload);
    if (this._labelCvs && this._labelCvs.parentNode) this._labelCvs.parentNode.removeChild(this._labelCvs);
    this._labelCvs = null;
    this._tileData.clear();
    for (const tok of this._activeTokens.values()) tok.alive = false;
    this._activeTokens.clear();
    if (this._lakeGeoClusters) this._lakeGeoClusters.clear();
    if (this._slotMemory) this._slotMemory.clear();
    if (this._fetchingVec) this._fetchingVec.clear();
    L.GridLayer.prototype.onRemove.call(this, map);
  },

  createTile(coords, done) {
    const cvs = document.createElement('canvas');
    cvs.width = 256;
    cvs.height = 256;
    cvs.style.width = '256px';
    cvs.style.height = '256px';
    const tileKey = this._tileCoordsToKey(coords);
    const prevTok = this._activeTokens.get(tileKey);
    if (prevTok) prevTok.alive = false;
    const tileTok = { alive: true };
    this._activeTokens.set(tileKey, tileTok);

    (async () => {
      try {
        const z = coords.z;
        // 1) Fetch Vector MVT tile (online or offline cached country)
        const tryZ = Math.min(z, 14);
        let srcZ = tryZ, srcX = coords.x >> (z - tryZ), srcY = coords.y >> (z - tryZ);
        let hasOfflineAnc = false;
        if (tryZ > 12 && typeof gMvtIdxReady !== 'undefined' && gMvtIdxReady) {
          for (let az = 12; az >= 10; az--) {
            if (gMvtSuffixUrlMap.has('/' + az + '/' + (coords.x >> (z - az)) + '/' + (coords.y >> (z - az)) + '.pbf')) {
              hasOfflineAnc = true; break;
            }
          }
        }
        const vecPromise = (async () => {
          let dec = await gVecFetchDecodedTile(srcZ, srcX, srcY, false, hasOfflineAnc ? 2400 : 7500);
          if (!dec && tryZ > 10) {
            for (let az = Math.min(tryZ - 1, 12); az >= 10; az--) {
              const ax = coords.x >> (z - az);
              const ay = coords.y >> (z - az);
              const hit = await gVecFetchDecodedTile(az, ax, ay, true);
              if (hit) { dec = hit; srcZ = az; srcX = ax; srcY = ay; break; }
            }
          }
          // Publish vector labels IMMEDIATELY without waiting for slow DEM download/shading!
          if (dec && this._map) {
            this._tileData.set(tileKey, { tileZ: z, srcZ, srcX, srcY, decoded: dec, contourLabels: null });
            this._scheduleLabelDraw();
          }
          return dec;
        })();

        // 2) Fetch & compute shared Terrarium DEM relief + contours (cached for instant 2D/3D handoff)
        const demPromise = gAtBuildTileDemInfo(z, coords.x, coords.y);

        const [decoded, demInfo] = await Promise.all([vecPromise, demPromise]);
        const isAlive = () => !!(this._map && tileTok.alive);
        if (!isAlive()) { done(null, cvs); return; }
        const dpr = gAtGetTileDpr();
        const cachedBase = gAtLookupBaseTileCanvas(z, coords.x, coords.y, dpr, null);
        if (cachedBase) {
          cvs.width = cachedBase.width;
          cvs.height = cachedBase.height;
          const c2 = cvs.getContext('2d');
          if (c2) c2.drawImage(cachedBase, 0, 0);
        } else {
          const dz = z - srcZ;
          const scale = Math.pow(2, dz);
          const subX = coords.x - (srcX << dz);
          const subY = coords.y - (srcY << dz);
          await gAtEnqueueTileWork(() => {
            gAtDrawBaseTileCanvas(cvs, decoded, demInfo, scale, subX * 256, subY * 256, z, dpr);
            gAtStoreBaseTileCanvas(z, coords.x, coords.y, dpr, null, cvs);
          }, isAlive);
        }
        if (!isAlive()) { done(null, cvs); return; }

        // Convert contour labels to geographic coords for crisp screen-space overlay rendering
        let contourLabels = null;
        if (demInfo && demInfo.contours && demInfo.contours.labels && demInfo.contours.labels.length) {
          const denom = demInfo.cCols - 1;
          contourLabels = demInfo.contours.labels.map(lb => {
            const ll = gAtTileFracToLatLng(z, coords.x + lb.x / denom, coords.y + lb.y / denom);
            return { lat: ll[0], lon: ll[1], angleRad: lb.angleRad, elev: lb.elev };
          });
        }

        if (this._map) {
          this._tileData.set(tileKey, {
            tileZ: z, srcZ, srcX, srcY, decoded, contourLabels
          });
          this._scheduleLabelDraw();
        }
      } catch (e) {}
      done(null, cvs);
    })();
    return cvs;
  }
});

const alptopo = new AlpTopoLayer({
  maxZoom: 19,
  maxNativeZoom: 16,
  updateWhenIdle: false,
  updateWhenZooming: false,
  keepBuffer: 1,
  attribution: 'Alpska Topo · © OpenFreeMap · © OSM · AWS Terrarium DEM'
});
