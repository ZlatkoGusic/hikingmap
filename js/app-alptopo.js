// Hiking mapa — Alpska Topo Style Engine (Isolated Cartography Layer)
// Renders warm alpine relief, 20m/100m contours, cased roads, highlighted hiking trails & POIs globally (online + offline)
// using cached AWS Terrarium DEM tiles ('hike-dem-v1') and OpenFreeMap MVT vector tiles ('hike-mvt-v1').

const gAtDemElevCache = new Map();
const gAtDemPending = new Map();
let gAtDemCvs = null, gAtDemCtx = null;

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
    // Alpine hut: white house with pitched roof & doorway, crisp black stroke
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(7, 32); ctx.lineTo(32, 9); ctx.lineTo(57, 32);
    ctx.lineTo(50, 32); ctx.lineTo(50, 55); ctx.lineTo(14, 55); ctx.lineTo(14, 32);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillRect(27, 39, 10, 16);
    ctx.strokeRect(27, 39, 10, 16);
  } else if (kind === 'planinarska_koliba') {
    // Wilderness hut / shelter: white A-frame cabin with doorway
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(8, 55); ctx.lineTo(32, 12); ctx.lineTo(56, 55); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillRect(27, 40, 10, 15);
    ctx.strokeRect(27, 40, 10, 15);
  } else if (kind === 'kamp') {
    // Camp site: white tent with dark inner triangle doorway
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(5, 55); ctx.lineTo(32, 11); ctx.lineTo(59, 55); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(32, 30); ctx.lineTo(23, 55); ctx.lineTo(41, 55); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (kind === 'vidikovac') {
    // Viewpoint: white eye almond with solid black pupil
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(4, 32);
    ctx.quadraticCurveTo(32, 8, 60, 32);
    ctx.quadraticCurveTo(32, 56, 4, 32);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(32, 32, 8.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'izvor') {
    // Spring / drinking water: pale-blue droplet with crisp navy outline
    ctx.fillStyle = '#dff3ff';
    ctx.strokeStyle = '#0a4c7a';
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(32, 6);
    ctx.bezierCurveTo(32, 6, 14, 28, 14, 41);
    ctx.arc(32, 41, 18, Math.PI, 0, true);
    ctx.bezierCurveTo(50, 28, 32, 6, 32, 6);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (kind === 'putokaz') {
    // Guidepost: brown post + bright yellow bidirectional trail sign arrows with white halo
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(28, 6, 8, 54);
    ctx.beginPath();
    ctx.moveTo(36, 12); ctx.lineTo(54, 12); ctx.lineTo(61, 20); ctx.lineTo(54, 28); ctx.lineTo(36, 28); ctx.closePath();
    ctx.moveTo(28, 32); ctx.lineTo(10, 32); ctx.lineTo(3, 40); ctx.lineTo(10, 48); ctx.lineTo(28, 48); ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#6d4c41';
    ctx.strokeStyle = '#2b1b15';
    ctx.lineWidth = 3;
    ctx.fillRect(28, 6, 8, 54);
    ctx.strokeRect(28, 6, 8, 54);

    ctx.fillStyle = '#ffd400';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(36, 12); ctx.lineTo(54, 12); ctx.lineTo(61, 20); ctx.lineTo(54, 28); ctx.lineTo(36, 28); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(28, 32); ctx.lineTo(10, 32); ctx.lineTo(3, 40); ctx.lineTo(10, 48); ctx.lineTo(28, 48); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (kind === 'vodopad') {
    // Waterfall: river-blue 5-point star with white outline
    ctx.fillStyle = '#3a8fd0';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 === 0) ? 24 : 10;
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
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(10, 10, 44, 44, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 34px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('P', 32, 34);
  } else if (kind === 'bolnica') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#c4161c';
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(32, 32, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c4161c';
    ctx.fillRect(27, 17, 10, 30);
    ctx.fillRect(17, 27, 30, 10);
  } else {
    const col = kind === 'znamenitost' ? '#6b4423' : (kind === 'smjestaj' ? '#1e5aa8' : '#3a3228');
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = col;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(32, 32, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(32, 32, 6, 0, Math.PI * 2); ctx.fill();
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

    // 100m index contour elevation labels at z >= 13
    if (dispZ >= 13 && cnt.labels.length) {
      ctx.font = '600 8px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < cnt.labels.length; i++) {
        const lb = cnt.labels[i];
        const lx = lb.x * cScale;
        const ly = lb.y * cScale;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(lb.angleRad);
        ctx.strokeStyle = 'rgba(243,239,220,0.88)';
        ctx.lineWidth = 2.6;
        ctx.strokeText(String(lb.elev), 0, 0);
        ctx.fillStyle = '#6f5728';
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
      ctx.lineWidth = isRiver ? (dispZ >= 13 ? 2.2 : 1.5) : (dispZ >= 13 ? 1.1 : 0.75);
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

  // 8) Cased Roads, Dashed Tracks & Yellow-Highlighted Hiking Trails
  if (layers.transportation) {
    const trp = layers.transportation;
    const ext = trp.extent;
    const tracks = [], locals = [], secs = [], majors = [], trails = [], rails = [];
    for (let i = 0; i < trp.features.length; i++) {
      const f = trp.features[i];
      if (f.type !== 2) continue;
      const cls = f.props.class;
      if (cls === 'path' || cls === 'footway' || cls === 'bridleway' || cls === 'steps' || cls === 'cycleway' || cls === 'pedestrian') {
        if (dispZ >= 11) trails.push(f);
      } else if (cls === 'track') {
        if (dispZ >= 10) tracks.push(f);
      } else if (cls === 'rail' || cls === 'transit') {
        if (dispZ >= 10) rails.push(f);
      } else if (cls === 'motorway' || cls === 'trunk' || cls === 'primary') {
        majors.push(f);
      } else if (cls === 'secondary' || cls === 'tertiary') {
        if (dispZ >= 8) secs.push(f);
      } else if (cls === 'minor' || cls === 'service' || cls === 'unclassified' || cls === 'residential' || cls === 'living_street') {
        if (dispZ >= 11) locals.push(f);
      }
    }

    const zBoost = dispZ >= 15 ? 1.32 : (dispZ >= 13 ? 1.12 : (dispZ <= 9 ? 0.75 : 1.0));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Pass A: Tracks / Makadam (#4a3c2c dashed outer + #f4efe1 inner fill)
    if (tracks.length) {
      ctx.save();
      ctx.strokeStyle = '#4a3c2c';
      ctx.lineWidth = 1.95 * zBoost;
      ctx.lineCap = 'butt';
      ctx.setLineDash([5.0, 2.2]);
      for (let i = 0; i < tracks.length; i++) { traceRings(tracks[i].rings, ext, false); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.strokeStyle = '#f4efe1';
      ctx.lineWidth = 0.92 * zBoost;
      for (let i = 0; i < tracks.length; i++) { traceRings(tracks[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }

    // Pass B: Railways
    if (rails.length) {
      ctx.save();
      ctx.strokeStyle = '#3b3530';
      ctx.lineWidth = 1.4 * zBoost;
      for (let i = 0; i < rails.length; i++) { traceRings(rails[i].rings, ext, false); ctx.stroke(); }
      ctx.strokeStyle = '#faf8f2';
      ctx.lineWidth = 0.9 * zBoost;
      ctx.setLineDash([4, 4]);
      for (let i = 0; i < rails.length; i++) { traceRings(rails[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }

    // Pass C: Road Casings (local #4a4a4a, sec #303030, major #262626)
    if (locals.length) {
      ctx.strokeStyle = '#4a4a4a';
      ctx.lineWidth = 2.15 * zBoost;
      for (let i = 0; i < locals.length; i++) { traceRings(locals[i].rings, ext, false); ctx.stroke(); }
    }
    if (secs.length) {
      ctx.strokeStyle = '#303030';
      ctx.lineWidth = 3.15 * zBoost;
      for (let i = 0; i < secs.length; i++) { traceRings(secs[i].rings, ext, false); ctx.stroke(); }
    }
    if (majors.length) {
      ctx.strokeStyle = '#262626';
      ctx.lineWidth = 4.35 * zBoost;
      for (let i = 0; i < majors.length; i++) { traceRings(majors[i].rings, ext, false); ctx.stroke(); }
    }

    // Pass D: Road Fills (local #faf8f2, sec #ffffff, major #d99b38 amber-gold)
    if (locals.length) {
      ctx.strokeStyle = '#faf8f2';
      ctx.lineWidth = 1.2 * zBoost;
      for (let i = 0; i < locals.length; i++) { traceRings(locals[i].rings, ext, false); ctx.stroke(); }
    }
    if (secs.length) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.9 * zBoost;
      for (let i = 0; i < secs.length; i++) { traceRings(secs[i].rings, ext, false); ctx.stroke(); }
    }
    if (majors.length) {
      ctx.strokeStyle = '#d99b38';
      ctx.lineWidth = 2.8 * zBoost;
      for (let i = 0; i < majors.length; i++) { traceRings(majors[i].rings, ext, false); ctx.stroke(); }
    }

    // Pass E: Alpine Hiking Trails (Yellow Highlight #ffe531 + Black Dash #111111)
    if (trails.length) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.84;
      ctx.strokeStyle = '#ffe531';
      ctx.lineWidth = 3.05 * zBoost;
      for (let i = 0; i < trails.length; i++) { traceRings(trails[i].rings, ext, false); ctx.stroke(); }

      ctx.globalAlpha = 1.0;
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.12 * zBoost;
      ctx.lineCap = 'butt';
      ctx.setLineDash([5.0, 2.6]);
      for (let i = 0; i < trails.length; i++) { traceRings(trails[i].rings, ext, false); ctx.stroke(); }
      ctx.restore();
    }
  }

  // 9) Collision-aware Labels & Cartographic Symbols (separate symbol vs label check so labels never collide with own icon)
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
    const gap = radius + 2.5;
    const clampX = cx => Math.max(2 + w / 2, Math.min(S - 2 - w / 2, cx));
    const cands = [
      { cx: clampX(px), ty: py + gap },          // Bottom (centered, nudged inside tile)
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
  const drawStackedHalo = (lines, cx, yStart, lineH, font, fillCol, haloCol) => {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = haloCol || 'rgba(246,241,228,0.90)';
    ctx.lineWidth = 2.8;
    ctx.fillStyle = fillCol;
    for (let i = 0; i < lines.length; i++) {
      const ly = yStart + i * lineH;
      ctx.strokeText(lines[i], cx, ly);
      ctx.fillText(lines[i], cx, ly);
    }
  };
  const cleanLbl = raw => (typeof tr === 'function' ? tr(raw) : String(raw || '')).trim();

  // 9a) Mountain Peaks: Black '×' (cross2) + deep forest green '#003300' stacked Name + ele m
  if (layers.mountain_peak && dispZ >= 10) {
    const mp = layers.mountain_peak;
    const ext = mp.extent;
    const sorted = mp.features.slice().sort((a, b) => {
      const na = a.props._label ? 1 : 0, nb = b.props._label ? 1 : 0;
      if (na !== nb) return nb - na; // Named peaks always beat unnamed spot elevations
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
      if (x < 5 || x > S - 5 || y < 5 || y > S - 5) continue;
      const nm = cleanLbl(f.props._label);
      const eleNum = f.props.ele != null && Number.isFinite(Number(f.props.ele)) ? Math.round(Number(f.props.ele)) : null;
      if (!nm && eleNum == null) continue;

      const isTier1 = (eleNum != null && eleNum >= 1850) || (Number(f.props.rank) || 99) <= 2;
      const arm = isTier1 ? 3.5 : 2.7;
      if (!canPlace(x - arm, y - arm, arm * 2, arm * 2, 1)) continue;
      const symIdx = reserveBox(x - arm, y - arm, arm * 2, arm * 2);

      // Draw crisp black '×' with parchment halo
      ctx.save();
      ctx.strokeStyle = 'rgba(246,241,228,0.88)';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(x - arm, y - arm); ctx.lineTo(x + arm, y + arm);
      ctx.moveTo(x + arm, y - arm); ctx.lineTo(x - arm, y + arm);
      ctx.stroke();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = isTier1 ? 1.55 : 1.25;
      ctx.beginPath();
      ctx.moveTo(x - arm, y - arm); ctx.lineTo(x + arm, y + arm);
      ctx.moveTo(x + arm, y - arm); ctx.lineTo(x - arm, y + arm);
      ctx.stroke();
      ctx.restore();

      const lines = nm ? gAtWrapLines(nm, 12) : [];
      if (eleNum != null) lines.push(eleNum + ' m');
      const font = isTier1 ? '700 9.6px system-ui, -apple-system, sans-serif' : '600 8.6px system-ui, -apple-system, sans-serif';
      const lineH = isTier1 ? 10.6 : 9.6;
      ctx.font = font;
      let maxW = 0;
      for (let li = 0; li < lines.length; li++) maxW = Math.max(maxW, ctx.measureText(lines[li]).width);
      const pos = placeAroundPoint(x, y, arm, maxW, lines.length * lineH, symIdx);
      if (pos) drawStackedHalo(lines, pos.cx, pos.ty, lineH, font, '#003300');
    }
  }

  // 9b) Water Names (Bold Italic Deep Navy #08335e / #0d3e70)
  if (layers.water_name && dispZ >= 10) {
    const wn = layers.water_name;
    const ext = wn.extent;
    for (let i = 0; i < wn.features.length; i++) {
      const f = wn.features[i];
      if (f.type !== 1 || !f.props._label) continue;
      const pt = f.rings[0];
      const x = toPx(ext, pt[0], offX);
      const y = toPx(ext, pt[1], offY);
      if (x < 6 || x > S - 6 || y < 6 || y > S - 6) continue;
      const nm = cleanLbl(f.props._label).replace(/\s+Lake$/i, ' jezero');
      const lines = gAtWrapLines(nm, 12);
      const font = 'italic 700 9.8px Georgia, "Times New Roman", serif';
      const lineH = 10.6;
      ctx.font = font;
      let maxW = 0;
      for (let li = 0; li < lines.length; li++) maxW = Math.max(maxW, ctx.measureText(lines[li]).width);
      const totH = lines.length * lineH;
      const cx = Math.max(2 + maxW / 2, Math.min(S - 2 - maxW / 2, x));
      const ty = Math.max(2, Math.min(S - 2 - totH, y - totH / 2));
      if (!canPlace(cx - maxW / 2, ty, maxW, totH, 1)) continue;
      reserveBox(cx - maxW / 2, ty, maxW, totH);
      drawStackedHalo(lines, cx, ty, lineH, font, '#08335e', 'rgba(232,244,252,0.88)');
    }
  }

  // 9c) Alpine Hiking POIs (Dom, Koliba, Kamp, Vidikovac, Izvor, Putokaz, Vodopad + Topo POIs)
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
      if (x < 7 || x > S - 7 || y < 7 || y > S - 7) continue;
      const nm = cleanLbl(f.props._label).replace(/\s+Lake$/i, ' jezero');
      if (cat.key === 'putokaz' && !nm) continue;
      items.push({ f, cat, x, y, nm });
    }
    items.sort((a, b) => (b.cat.rank - a.cat.rank) || ((b.nm ? 1 : 0) - (a.nm ? 1 : 0)));

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const isMajorHike = it.cat.rank >= 4;
      const iconSz = isMajorHike ? 13 : (it.cat.rank >= 2 ? 11.5 : 9.5);
      const half = iconSz * 0.5;
      if (!canPlace(it.x - half, it.y - half, iconSz, iconSz, 1)) continue;
      const symIdx = reserveBox(it.x - half, it.y - half, iconSz, iconSz);
      gAtDrawPoiIcon(ctx, it.cat.key, it.x, it.y, iconSz);

      if (it.nm && (isMajorHike || dispZ >= 13)) {
        const lines = gAtWrapLines(it.nm, 13);
        const font = isMajorHike ? '700 8.8px system-ui, -apple-system, sans-serif' : '600 8.2px system-ui, -apple-system, sans-serif';
        const lineH = isMajorHike ? 9.8 : 9.2;
        ctx.font = font;
        let maxW = 0;
        for (let li = 0; li < lines.length; li++) maxW = Math.max(maxW, ctx.measureText(lines[li]).width);
        const col = (it.cat.key === 'izvor' || it.cat.key === 'vodopad') ? '#0d3e70' : '#111111';
        const pos = placeAroundPoint(it.x, it.y, half, maxW, lines.length * lineH, symIdx);
        if (pos) drawStackedHalo(lines, pos.cx, pos.ty, lineH, font, col);
      }
    }
  }

  // 9d) Places: Towns (#ffffe0 dot + bold #000), Villages (#fff dot + #000), Localities (italic #3a3228)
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
      if (x < 6 || x > S - 6 || y < 6 || y > S - 6) continue;
      const lbl = cleanLbl(f.props._label);

      const isTown = cls === 'city' || cls === 'town';
      const isVillage = cls === 'village' || cls === 'hamlet' || cls === 'suburb';
      const isLoc = !isTown && !isVillage && cls !== 'country';
      const font = isTown ? '700 11px system-ui, -apple-system, sans-serif'
        : (isVillage ? '600 9.6px system-ui, -apple-system, sans-serif'
          : (isLoc ? 'italic 600 8.8px Georgia, serif' : '700 11.5px system-ui, sans-serif'));
      ctx.font = font;
      const tw = ctx.measureText(lbl).width;
      const dotR = isTown ? 3.2 : (isVillage ? 2.2 : 0);

      let symIdx = -1;
      if (dotR > 0) {
        if (!canPlace(x - dotR, y - dotR, dotR * 2, dotR * 2, 1)) continue;
        symIdx = reserveBox(x - dotR, y - dotR, dotR * 2, dotR * 2);
      }
      const pos = dotR > 0
        ? placeAroundPoint(x, y, dotR, tw, 11.5, symIdx)
        : (canPlace(Math.max(2, Math.min(S - 2 - tw, x - tw / 2)), y - 6, tw, 11.5, 2)
          ? { cx: Math.max(2 + tw / 2, Math.min(S - 2 - tw / 2, x)), ty: y - 6 }
          : null);
      if (!pos) continue;
      if (dotR === 0) reserveBox(pos.cx - tw / 2, pos.ty, tw, 11.5);

      if (dotR > 0) {
        ctx.beginPath();
        ctx.arc(x, y, dotR, 0, Math.PI * 2);
        ctx.fillStyle = isTown ? '#ffffe0' : '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = isTown ? 1.2 : 0.9;
        ctx.stroke();
      }
      drawStackedHalo([lbl], pos.cx, pos.ty, 11, font, isLoc ? '#3a3228' : '#000000');
    }
  }

  // 9e) River / Stream Names (italic deep blue #0d3e70 along named waterways at z >= 12)
  if (layers.waterway && dispZ >= 12) {
    const ww = layers.waterway;
    const ext = ww.extent;
    const seenWw = new Set();
    for (let i = 0; i < ww.features.length; i++) {
      const f = ww.features[i];
      if (f.type !== 2 || !f.props._label) continue;
      const nm = cleanLbl(f.props._label);
      if (!nm || seenWw.has(nm)) continue;
      const pts = f.rings[0];
      if (!pts || pts.length < 4) continue;
      const mi = Math.floor((pts.length / 2) / 2) * 2;
      const x1 = toPx(ext, pts[Math.max(0, mi - 2)], offX);
      const y1 = toPx(ext, pts[Math.max(0, mi - 2) + 1], offY);
      const x2 = toPx(ext, pts[Math.min(pts.length - 2, mi)], offX);
      const y2 = toPx(ext, pts[Math.min(pts.length - 2, mi) + 1], offY);
      const mx = 0.5 * (x1 + x2), my = 0.5 * (y1 + y2);
      if (mx < 18 || mx > S - 18 || my < 14 || my > S - 14) continue;
      const isRiver = f.props.class === 'river' || f.props.class === 'canal';
      const font = isRiver ? 'italic 700 9px Georgia, serif' : 'italic 600 8px Georgia, serif';
      ctx.font = font;
      const tw = ctx.measureText(nm).width;
      if (!canPlace(mx - tw / 2, my - 5, tw, 10, 2)) continue;
      reserveBox(mx - tw / 2, my - 5, tw, 10);
      seenWw.add(nm);
      let ang = Math.atan2(y2 - y1, x2 - x1);
      if (ang > Math.PI / 2) ang -= Math.PI;
      else if (ang < -Math.PI / 2) ang += Math.PI;
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ang);
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(246,241,228,0.88)';
      ctx.lineWidth = 2.6;
      ctx.strokeText(nm, 0, 0);
      ctx.fillStyle = isRiver ? '#073059' : '#154c82';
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

        const [decoded, demInfo] = await Promise.all([vecPromise, demPromise]);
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
