// Hiking mapa — Alpska Topo Style Engine (Isolated Cartography Layer)
// Renders warm alpine relief, 20m/100m contours, cased asphalt roads, dashed makadam tracks,
// yellow+black-dotted hiking trails, crisp Architects Daughter labels (no text stroke), and hiking POIs.

const gAtDemElevCache = new Map();
const gAtDemPending = new Map();
let gAtDemCvs = null, gAtDemCtx = null;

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
    // Reuse already-decoded RGBA tile from 2.5D Horizon if present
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

function gAtSampleBilinear(elev256, fx, fy) {
  // Linearly extrapolate 1px outside [0, 255] so Horn 3x3 derivatives stay continuous across z=12 DEM seams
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

// Gentle 1-pass separable smoothing (weight ~0.40) to eliminate SRTM stair-steps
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

function gAtDrawPoiIcon(ctx, kind, x, y, sz) {
  ctx.save();
  ctx.translate(x, y);
  const s = sz / 64;
  ctx.scale(s, s);
  ctx.translate(-32, -32);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (kind === 'planinarski_dom') {
    // Alpine hut: crisp white house with pitched roof & doorway, bold black stroke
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
    // Wilderness hut / shelter: white A-frame cabin with doorway
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(7, 56); ctx.lineTo(32, 10); ctx.lineTo(57, 56); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(26, 40, 12, 16);
  } else if (kind === 'kamp') {
    // Camp site: white tent with dark inner triangle doorway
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
    // Viewpoint: crisp white eye almond with bold black pupil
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
    // Spring / drinking water: vivid water droplet with white outer rim + deep navy outline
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
    // Guidepost: brown post + bright yellow bidirectional trail sign arrows with white outer halo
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
    // Waterfall: vivid river-blue 5-point star with white rim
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
  } else {
    const col = kind === 'znamenitost' ? '#6b4423' : (kind === 'smjestaj' ? '#1e5aa8' : '#3a3228');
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

function gAtDrawTileCanvas(cvs, layers, demInfo, scale, offX, offY, dispZ) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const S = 256;
  cvs.width = S * dpr;
  cvs.height = S * dpr;
  const ctx = cvs.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1) Base warm alpine parchment or shaded DEM relief (Hypsometric + NW/Multi Hillshade + Slope)
  if (demInfo && demInfo.rgba && demInfo.res) {
    const R = demInfo.res;
    const off = document.createElement('canvas');
    off.width = R;
    off.height = R;
    const octx = off.getContext('2d');
    const imgData = octx.createImageData(R, R);
    imgData.data.set(demInfo.rgba);
    octx.putImageData(imgData, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off, 0, 0, R, R, 0, 0, S, S);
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

  // 2) Soft Forest (#b8cf94, opacity 0.38) & Landcover over relief so hillshade shines through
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

  // Subtle built-up residential tint & park tint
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

  // 3) 20m Thin (#b59b63) & 100m Index (#876d38) Contours directly from DEM
  if (demInfo && demInfo.contours) {
    const cnt = demInfo.contours;
    const cScale = S / (demInfo.cCols - 1);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (cnt.minor.length) {
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#b59b63';
      ctx.lineWidth = dispZ >= 14 ? 0.72 : 0.55;
      ctx.beginPath();
      for (let i = 0; i < cnt.minor.length; i += 4) {
        ctx.moveTo(cnt.minor[i] * cScale, cnt.minor[i + 1] * cScale);
        ctx.lineTo(cnt.minor[i + 2] * cScale, cnt.minor[i + 3] * cScale);
      }
      ctx.stroke();
    }

    if (cnt.major.length) {
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = '#876d38';
      ctx.lineWidth = dispZ >= 14 ? 1.38 : (dispZ >= 12 ? 1.18 : 0.95);
      ctx.beginPath();
      for (let i = 0; i < cnt.major.length; i += 4) {
        ctx.moveTo(cnt.major[i] * cScale, cnt.major[i + 1] * cScale);
        ctx.lineTo(cnt.major[i + 2] * cScale, cnt.major[i + 3] * cScale);
      }
      ctx.stroke();
    }

    // 100m index contour elevation labels at z >= 13 (no stroke around letters)
    if (dispZ >= 13 && cnt.labels.length) {
      ctx.font = '700 10px ' + G_AT_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#6b5222';
      for (let i = 0; i < cnt.labels.length; i++) {
        const lb = cnt.labels[i];
        const lx = lb.x * cScale;
        const ly = lb.y * cScale;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(lb.angleRad);
        ctx.fillText(String(lb.elev), 0, 0);
        ctx.restore();
      }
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

    // Pass A: Makadam / Unpaved Tracks (#4a3c2c dashed outer + #f4efe1 light gravel core)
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

    // Pass B: Urban Paved Footways / Pedestrian (neutral thin grey dash — NOT yellow hiking trail)
    if (footways.length) {
      ctx.save();
      ctx.strokeStyle = '#5a544d';
      ctx.lineWidth = 1.1 * zBoost;
      ctx.lineCap = 'butt';
      ctx.setLineDash([2.8, 2.4]);
      for (let i = 0; i < footways.length; i++) { traceRings(footways[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }

    // Pass C: Railways & Aerialways (Ski lifts / Cable cars)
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

    // Pass D: Paved Asphalt Casings (local #4a4a4a, sec #2e2e2e, primary #242424, motorway #1d1d1d)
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

    // Pass E: Paved Asphalt Fills (local #faf8f2, sec #ffffff, primary #e6ad3a gold, motorway #e08c28 amber)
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

    // Pass F: Hiking Trails — Yellow Highlight (#ffe531) with Crisp Black Dots (#111111)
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

  // 9) Collision-aware Labels (Architects Daughter, NO text stroke!) & Crisp Cartographic Symbols
  const boxes = [];
  const canPlace = (x, y, w, h, pad = 2, ignoreIdx = -1) => {
    if (x < 2 || y < 2 || x + w > S - 2 || y + h > S - 2) return false;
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
  // Ordered positions around point (Below, Above, Right, Left) with gentle tile-edge nudge
  const placeAroundPoint = (px, py, radius, w, h, symIdx) => {
    const gap = radius + 3;
    const clampX = cx => Math.max(2 + w / 2, Math.min(S - 2 - w / 2, cx));
    const cands = [
      { cx: clampX(px), ty: py + gap },          // Bottom
      { cx: clampX(px), ty: py - gap - h },      // Top
      { cx: px + gap + w / 2, ty: py - h / 2 },  // Right
      { cx: px - gap - w / 2, ty: py - h / 2 }   // Left
    ];
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      const lx = c.cx - w / 2;
      if (canPlace(lx, c.ty, w, h, 2, symIdx)) {
        reserveBox(lx, c.ty, w, h);
        return { cx: c.cx, ty: c.ty };
      }
    }
    return null;
  };
  // Clean pure fillText — NO stroke/halo around letters
  const drawStackedText = (lines, cx, yStart, lineH, font, fillCol) => {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = fillCol;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], cx, yStart + i * lineH);
    }
  };
  const cleanLbl = raw => (typeof tr === 'function' ? tr(raw) : String(raw || '')).trim();

  // 9a) Water / Lake Names FIRST (supports BOTH type=1 Points AND type=2 LineStrings like Blidinje/Jablaničko!)
  if (layers.water_name && dispZ >= 9) {
    const wn = layers.water_name;
    const ext = wn.extent;
    const seenWater = new Set();
    for (let i = 0; i < wn.features.length; i++) {
      const f = wn.features[i];
      if (!f.props._label) continue;
      const nm = cleanLbl(f.props._label).replace(/\s+Lake$/i, ' jezero');
      if (!nm || seenWater.has(nm.toLowerCase())) continue;

      const font = 'italic 700 14px ' + G_AT_FONT;
      const lineH = 15;
      ctx.font = font;

      if (f.type === 1) {
        const pt = f.rings[0];
        const x = toPx(ext, pt[0], offX);
        const y = toPx(ext, pt[1], offY);
        if (x < 4 || x > S - 4 || y < 4 || y > S - 4) continue;
        const lines = gAtWrapLines(nm, 13);
        let maxW = 0;
        for (let li = 0; li < lines.length; li++) maxW = Math.max(maxW, ctx.measureText(lines[li]).width);
        const totH = lines.length * lineH;
        const cx = Math.max(3 + maxW / 2, Math.min(S - 3 - maxW / 2, x));
        const ty = Math.max(3, Math.min(S - 3 - totH, y - totH / 2));
        if (!canPlace(cx - maxW / 2, ty, maxW, totH, 1)) continue;
        reserveBox(cx - maxW / 2, ty, maxW, totH);
        seenWater.add(nm.toLowerCase());
        drawStackedText(lines, cx, ty, lineH, font, '#07305c');
      } else if (f.type === 2) {
        const anc = HikeMath.pickVisibleLineLabelAnchor(f.rings, ext, scale, offX, offY, S, 14);
        if (!anc) continue;
        const lines = gAtWrapLines(nm, 14);
        let maxW = 0;
        for (let li = 0; li < lines.length; li++) maxW = Math.max(maxW, ctx.measureText(lines[li]).width);
        const totH = lines.length * lineH;
        const cx = Math.max(3 + maxW / 2, Math.min(S - 3 - maxW / 2, anc.x));
        const ty = Math.max(3, Math.min(S - 3 - totH, anc.y - totH / 2));
        if (!canPlace(cx - maxW / 2, ty, maxW, totH, 1)) continue;
        reserveBox(cx - maxW / 2, ty, maxW, totH);
        seenWater.add(nm.toLowerCase());
        drawStackedText(lines, cx, ty, lineH, font, '#07305c');
      }
    }
  }

  // 9b) Mountain Peaks: Bold Black '×' + deep forest green '#003300' stacked Name + ele m (no stroke)
  if (layers.mountain_peak && dispZ >= 10) {
    const mp = layers.mountain_peak;
    const ext = mp.extent;
    const sorted = mp.features.slice().sort((a, b) => {
      const na = a.props._label ? 1 : 0, nb = b.props._label ? 1 : 0;
      if (na !== nb) return nb - na;
      const ea = Number(a.props.ele) || 0, eb = Number(b.props.ele) || 0;
      const ra = Number(a.props.rank) || 99, rb = Number(b.props.rank) || 99;
      if (ra !== rb) return ra - rb;
      return eb - ea;
    });
    for (let i = 0; i < sorted.length; i++) {
      const f = sorted[i];
      if (f.type !== 1) continue;
      const pt = f.rings[0];
      const x = toPx(ext, pt[0], offX);
      const y = toPx(ext, pt[1], offY);
      if (x < 6 || x > S - 6 || y < 6 || y > S - 6) continue;
      const nm = cleanLbl(f.props._label);
      const eleNum = f.props.ele != null && Number.isFinite(Number(f.props.ele)) ? Math.round(Number(f.props.ele)) : null;
      if (!nm && eleNum == null) continue;

      const isTier1 = (eleNum != null && eleNum >= 1850) || (Number(f.props.rank) || 99) <= 2;
      const arm = isTier1 ? 4.8 : 3.8;
      if (!canPlace(x - arm, y - arm, arm * 2, arm * 2, 1)) continue;
      const symIdx = reserveBox(x - arm, y - arm, arm * 2, arm * 2);

      // Draw crisp black '×'
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = isTier1 ? 2.0 : 1.65;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - arm, y - arm); ctx.lineTo(x + arm, y + arm);
      ctx.moveTo(x + arm, y - arm); ctx.lineTo(x - arm, y + arm);
      ctx.stroke();
      ctx.restore();

      const lines = nm ? gAtWrapLines(nm, 13) : [];
      if (eleNum != null) lines.push(eleNum + ' m');
      const font = (isTier1 ? '700 13px ' : '700 11.5px ') + G_AT_FONT;
      const lineH = isTier1 ? 14 : 12.5;
      ctx.font = font;
      let maxW = 0;
      for (let li = 0; li < lines.length; li++) maxW = Math.max(maxW, ctx.measureText(lines[li]).width);
      const pos = placeAroundPoint(x, y, arm, maxW, lines.length * lineH, symIdx);
      if (pos) drawStackedText(lines, pos.cx, pos.ty, lineH, font, '#003300');
    }
  }

  // 9c) Hiking POIs (Large crisp icons: Dom, Koliba, Izvor, Putokaz, Kamp, Vidikovac, Vodopad + Topo POIs)
  if (layers.poi && dispZ >= 11) {
    const poi = layers.poi;
    const ext = poi.extent;
    const items = [];
    for (let i = 0; i < poi.features.length; i++) {
      const f = poi.features[i];
      if (f.type !== 1) continue;
      const cat = HikeMath.classifyAlpTopoPoi(f.props);
      if (!cat || dispZ < cat.minZ) continue;
      const pt = f.rings[0];
      const x = toPx(ext, pt[0], offX);
      const y = toPx(ext, pt[1], offY);
      if (x < 9 || x > S - 9 || y < 9 || y > S - 9) continue;
      const nm = cleanLbl(f.props._label).replace(/\s+Lake$/i, ' jezero');
      items.push({ f, cat, x, y, nm });
    }
    items.sort((a, b) => (b.cat.rank - a.cat.rank) || ((b.nm ? 1 : 0) - (a.nm ? 1 : 0)));

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const isMajorHike = it.cat.rank >= 4;
      const iconSz = isMajorHike ? 20 : (it.cat.rank >= 2 ? 16 : 14);
      const half = iconSz * 0.5;
      if (!canPlace(it.x - half, it.y - half, iconSz, iconSz, 1)) continue;
      const symIdx = reserveBox(it.x - half, it.y - half, iconSz, iconSz);
      gAtDrawPoiIcon(ctx, it.cat.key, it.x, it.y, iconSz);

      if (it.nm && (isMajorHike || dispZ >= 13)) {
        const lines = gAtWrapLines(it.nm, 14);
        const font = (isMajorHike ? '700 12px ' : '400 11px ') + G_AT_FONT;
        const lineH = isMajorHike ? 13 : 12;
        ctx.font = font;
        let maxW = 0;
        for (let li = 0; li < lines.length; li++) maxW = Math.max(maxW, ctx.measureText(lines[li]).width);
        const col = (it.cat.key === 'izvor' || it.cat.key === 'vodopad') ? '#08416b' : '#111111';
        const pos = placeAroundPoint(it.x, it.y, half, maxW, lines.length * lineH, symIdx);
        if (pos) drawStackedText(lines, pos.cx, pos.ty, lineH, font, col);
      }
    }
  }

  // 9d) Places: Larger Town (#ffffd4 dot r=6/5.2) & Village (#ffffff dot r=4.2/3.5) symbols + bold Architects Daughter
  if (layers.place) {
    const pl = layers.place;
    const ext = pl.extent;
    const prio = { country: 1, state: 2, city: 3, town: 4, village: 5, suburb: 6, hamlet: 7, isolated_dwelling: 8, locality: 9 };
    const sorted = pl.features.slice().sort((a, b) => (prio[a.props.class] || 10) - (prio[b.props.class] || 10));
    for (let i = 0; i < sorted.length; i++) {
      const f = sorted[i];
      if (f.type !== 1 || !f.props._label) continue;
      const cls = f.props.class;
      if (dispZ < 9 && cls !== 'country' && cls !== 'city' && cls !== 'town') continue;
      if (dispZ >= 10 && cls === 'country') continue;
      const pt = f.rings[0];
      const x = toPx(ext, pt[0], offX);
      const y = toPx(ext, pt[1], offY);
      if (x < 7 || x > S - 7 || y < 7 || y > S - 7) continue;
      const lbl = cleanLbl(f.props._label);

      const isCity = cls === 'city';
      const isTown = cls === 'town';
      const isVillage = cls === 'village';
      const isHamlet = cls === 'hamlet' || cls === 'suburb';
      const isLoc = !isCity && !isTown && !isVillage && !isHamlet && cls !== 'country';

      const font = isCity ? ('700 16px ' + G_AT_FONT)
        : (isTown ? ('700 14.5px ' + G_AT_FONT)
          : (isVillage ? ('700 13px ' + G_AT_FONT)
            : (isHamlet ? ('700 12px ' + G_AT_FONT)
              : (isLoc ? ('italic 400 11.5px ' + G_AT_FONT) : ('700 15px ' + G_AT_FONT)))));
      const lblH = isCity ? 17 : (isTown ? 15.5 : (isVillage ? 14 : 13));
      ctx.font = font;
      const tw = ctx.measureText(lbl).width;
      const dotR = isCity ? 6.0 : (isTown ? 5.2 : (isVillage ? 4.2 : (isHamlet ? 3.5 : 0)));

      let symIdx = -1;
      if (dotR > 0) {
        if (!canPlace(x - dotR, y - dotR, dotR * 2, dotR * 2, 1)) continue;
        symIdx = reserveBox(x - dotR, y - dotR, dotR * 2, dotR * 2);
      }
      const pos = dotR > 0
        ? placeAroundPoint(x, y, dotR, tw, lblH, symIdx)
        : (canPlace(Math.max(2, Math.min(S - 2 - tw, x - tw / 2)), y - lblH * 0.5, tw, lblH, 2)
          ? { cx: Math.max(2 + tw / 2, Math.min(S - 2 - tw / 2, x)), ty: y - lblH * 0.5 }
          : null);
      if (!pos) continue;
      if (dotR === 0) reserveBox(pos.cx - tw / 2, pos.ty, tw, lblH);

      if (dotR > 0) {
        ctx.beginPath();
        ctx.arc(x, y, dotR, 0, Math.PI * 2);
        ctx.fillStyle = (isCity || isTown) ? '#ffffd4' : '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = (isCity || isTown) ? 1.8 : 1.4;
        ctx.stroke();
        if (isCity) {
          ctx.beginPath();
          ctx.arc(x, y, 1.8, 0, Math.PI * 2);
          ctx.fillStyle = '#000000';
          ctx.fill();
        }
      }
      drawStackedText([lbl], pos.cx, pos.ty, lblH, font, isLoc ? '#2e261c' : '#000000');
    }
  }

  // 9e) River / Stream Names (italic deep blue Architects Daughter, no stroke)
  if (layers.waterway && dispZ >= 12) {
    const ww = layers.waterway;
    const ext = ww.extent;
    const seenWw = new Set();
    for (let i = 0; i < ww.features.length; i++) {
      const f = ww.features[i];
      if (f.type !== 2 || !f.props._label) continue;
      const nm = cleanLbl(f.props._label);
      if (!nm || seenWw.has(nm.toLowerCase())) continue;
      const anc = HikeMath.pickVisibleLineLabelAnchor(f.rings, ext, scale, offX, offY, S, 18);
      if (!anc) continue;
      const isRiver = f.props.class === 'river' || f.props.class === 'canal';
      const font = (isRiver ? 'italic 700 12px ' : 'italic 400 10.5px ') + G_AT_FONT;
      ctx.font = font;
      const tw = ctx.measureText(nm).width;
      if (!canPlace(anc.x - tw / 2, anc.y - 6, tw, 12, 2)) continue;
      reserveBox(anc.x - tw / 2, anc.y - 6, tw, 12);
      seenWw.add(nm.toLowerCase());
      ctx.save();
      ctx.translate(anc.x, anc.y);
      ctx.rotate(anc.angleRad);
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isRiver ? '#07305c' : '#0f4980';
      ctx.fillText(nm, 0, 0);
      ctx.restore();
    }
  }
}

const AlpTopoLayer = L.GridLayer.extend({
  createTile(coords, done) {
    const cvs = document.createElement('canvas');
    cvs.width = 256;
    cvs.height = 256;
    cvs.style.width = '256px';
    cvs.style.height = '256px';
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
          return dec;
        })();

        // 2) Fetch Terrarium DEM tile (z <= 12 matches offline country DEM cache & Horizon)
        const demPromise = (async () => {
          if (z < 7) return null;
          let dZ = Math.min(z, 12);
          let dX = coords.x >> (z - dZ);
          let dY = coords.y >> (z - dZ);
          let elev256 = await gAtFetchDemTile(dZ, dX, dY, false);
          if (!elev256 && dZ > 10) {
            const ax = coords.x >> (z - 10);
            const ay = coords.y >> (z - 10);
            const hit = await gAtFetchDemTile(10, ax, ay, true);
            if (hit) { elev256 = hit; dZ = 10; dX = ax; dY = ay; }
          }
          if (!elev256) return null;

          const dz = z - dZ;
          const demScale = Math.pow(2, dz);
          const subX = coords.x - (dX << dz);
          const subY = coords.y - (dY << dz);
          const tileSpanInDemPx = 256 / demScale;
          const baseDemX = subX * tileSpanInDemPx;
          const baseDemY = subY * tileSpanInDemPx;

          // Sample padded relief grid (R=128 -> 130x130) for crisp hillshade + slope
          const R = 128;
          const padW = R + 2;
          const padGrid = new Float32Array(padW * padW);
          const step = tileSpanInDemPx / R;
          for (let py = 0; py < padW; py++) {
            const fy = baseDemY + (py - 0.5) * step;
            const row = py * padW;
            for (let px = 0; px < padW; px++) {
              const fx = baseDemX + (px - 0.5) * step;
              padGrid[row + px] = gAtSampleBilinear(elev256, fx, fy);
            }
          }
          const smoothRelief = gAtSmoothGrid(padGrid, padW, padW, 0.40);
          const latRad = gAtTileCenterLat(z, coords.y);
          const metersPerTile = (156543.03392 * Math.cos(latRad) / Math.pow(2, z)) * 256;
          const metersPerPx = metersPerTile / R;
          const rgba = HikeMath.computeAlpTopoReliefRgba(smoothRelief, R, R, metersPerPx);

          // Sample exact-edge (C x C) grid [0..tileSpanInDemPx] for seamless 20m/100m contours
          let contours = null;
          const C = 65;
          if (z >= 11) {
            const cGrid = new Float32Array(C * C);
            const cStep = tileSpanInDemPx / (C - 1);
            for (let cy = 0; cy < C; cy++) {
              const fy = baseDemY + cy * cStep;
              const row = cy * C;
              for (let cx = 0; cx < C; cx++) {
                cGrid[row + cx] = gAtSampleBilinear(elev256, baseDemX + cx * cStep, fy);
              }
            }
            const smoothCnt = gAtSmoothGrid(cGrid, C, C, 0.25);
            const intervalM = z >= 12 ? 20 : 100;
            contours = HikeMath.extractDemContours(smoothCnt, C, C, intervalM, 100);
          }

          return { rgba, res: R, contours, cCols: C };
        })();

        const [decoded, demInfo] = await Promise.all([vecPromise, demPromise, gAtFontReady]);
        const dz = z - srcZ;
        const scale = Math.pow(2, dz);
        const subX = coords.x - (srcX << dz);
        const subY = coords.y - (srcY << dz);
        gAtDrawTileCanvas(cvs, decoded, demInfo, scale, subX * 256, subY * 256, z);
      } catch (e) {}
      done(null, cvs);
    })();
    return cvs;
  }
});

const alptopo = new AlpTopoLayer({
  maxZoom: 19,
  attribution: 'Alpska Topo · © OpenFreeMap · © OSM · AWS Terrarium DEM'
});
