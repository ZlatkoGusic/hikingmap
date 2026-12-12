// ViaPeak — Core Legacy Canvas 2D Offline Vector MVT Renderer (Level 0: 0 imports, 0 top-level side effects)

export function gVecDrawTileCanvas(cvs, layers, scale, offX, offY, dispZ) {
  const dpr = Math.min(2, (typeof devicePixelRatio !== 'undefined' && devicePixelRatio) || 1);
  const S = 256;
  cvs.width = S * dpr;
  cvs.height = S * dpr;
  const ctx = cvs.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Outdoor topo-inspired warm parchment ground
  ctx.fillStyle = '#eef1e9';
  ctx.fillRect(0, 0, S, S);
  if (!layers || !Object.keys(layers).length) return;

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

  // 1) Landcover (forests, meadows, farmland, wetland, rock, glaciers)
  const lc = layers.landcover;
  if (lc) {
    const ext = lc.extent;
    for (let i = 0; i < lc.features.length; i++) {
      const f = lc.features[i];
      if (f.type !== 3) continue;
      const cls = f.props.class;
      let col = '';
      if (cls === 'wood') col = '#cbe2bc';
      else if (cls === 'grass') col = '#dcebc8';
      else if (cls === 'farmland') col = '#f1efda';
      else if (cls === 'wetland') col = '#cde2dc';
      else if (cls === 'rock' || cls === 'sand') col = '#dbd9d0';
      else if (cls === 'ice') col = '#e5f3fa';
      if (!col) continue;
      traceRings(f.rings, ext, true);
      ctx.fillStyle = col;
      ctx.fill('evenodd');
    }
  }

  // 2) Landuse (residential towns, parks, cemeteries, industrial)
  const lu = layers.landuse;
  if (lu) {
    const ext = lu.extent;
    for (let i = 0; i < lu.features.length; i++) {
      const f = lu.features[i];
      if (f.type !== 3) continue;
      const cls = f.props.class;
      let col = '';
      if (cls === 'residential' || cls === 'suburb' || cls === 'neighbourhood') col = '#e2e0d7';
      else if (cls === 'industrial' || cls === 'commercial' || cls === 'retail') col = '#dedae0';
      else if (cls === 'park' || cls === 'cemetery' || cls === 'pitch') col = '#cde2c0';
      if (!col) continue;
      traceRings(f.rings, ext, true);
      ctx.fillStyle = col;
      ctx.fill('evenodd');
    }
  }

  // 3) National parks & protected nature reserves
  const pk = layers.park;
  if (pk) {
    const ext = pk.extent;
    for (let i = 0; i < pk.features.length; i++) {
      const f = pk.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fillStyle = 'rgba(116, 178, 114, 0.16)';
      ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(65, 132, 71, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 4) Water bodies & rivers/streams
  const wt = layers.water;
  if (wt) {
    const ext = wt.extent;
    for (let i = 0; i < wt.features.length; i++) {
      const f = wt.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fillStyle = '#8cc4e8';
      ctx.fill('evenodd');
      ctx.strokeStyle = '#6daed9';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }
  const ww = layers.waterway;
  if (ww) {
    const ext = ww.extent;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < ww.features.length; i++) {
      const f = ww.features[i];
      if (f.type !== 2) continue;
      const cls = f.props.class;
      traceRings(f.rings, ext, false);
      ctx.strokeStyle = '#68add9';
      ctx.lineWidth = cls === 'river' ? (dispZ >= 12 ? 2.4 : 1.5) : (dispZ >= 13 ? 1.2 : 0.8);
      ctx.stroke();
    }
  }

  // 5) Buildings at high zoom
  const bld = layers.building;
  if (bld && dispZ >= 13) {
    const ext = bld.extent;
    ctx.fillStyle = '#d4cfc6';
    ctx.strokeStyle = '#bbb4a8';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < bld.features.length; i++) {
      const f = bld.features[i];
      if (f.type !== 3) continue;
      traceRings(f.rings, ext, true);
      ctx.fill('evenodd');
      if (dispZ >= 14) ctx.stroke();
    }
  }

  // 6) Country & administrative borders
  const bnd = layers.boundary;
  if (bnd) {
    const ext = bnd.extent;
    for (let i = 0; i < bnd.features.length; i++) {
      const f = bnd.features[i];
      if (f.type !== 2 || f.props.maritime === 1) continue;
      const lvl = Number(f.props.admin_level) || 4;
      if (lvl > 4) continue;
      traceRings(f.rings, ext, false);
      ctx.strokeStyle = lvl <= 2 ? '#7b5c94' : 'rgba(123, 92, 148, 0.35)';
      ctx.lineWidth = lvl <= 2 ? 1.8 : 0.9;
      ctx.setLineDash(lvl <= 2 ? [6, 3] : [3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 7) Roads, forest tracks, hiking paths & railways (sorted from lowest to highest priority)
  const trp = layers.transportation;
  if (trp) {
    const ext = trp.extent;
    const zBoost = Math.max(0.75, Math.min(2.1, 0.75 + (dispZ - 9) * 0.2));
    const buckets = { trail: [], track: [], rail: [], minor: [], tertiary: [], secondary: [], primary: [], motorway: [] };
    for (let i = 0; i < trp.features.length; i++) {
      const f = trp.features[i];
      if (f.type !== 2) continue;
      const cls = f.props.class;
      if (cls === 'path') buckets.trail.push(f);
      else if (cls === 'track') buckets.track.push(f);
      else if (cls === 'rail' || cls === 'transit') buckets.rail.push(f);
      else if (cls === 'minor' || cls === 'service') buckets.minor.push(f);
      else if (cls === 'tertiary') buckets.tertiary.push(f);
      else if (cls === 'secondary') buckets.secondary.push(f);
      else if (cls === 'primary') buckets.primary.push(f);
      else if (cls === 'motorway' || cls === 'trunk') buckets.motorway.push(f);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const drawRoadBucket = (arr, color, width, casing, dash) => {
      if (!arr.length) return;
      if (casing) {
        ctx.strokeStyle = casing;
        ctx.lineWidth = width + 1.5;
        ctx.setLineDash([]);
        for (let i = 0; i < arr.length; i++) { traceRings(arr[i].rings, ext, false); ctx.stroke(); }
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash || []);
      for (let i = 0; i < arr.length; i++) { traceRings(arr[i].rings, ext, false); ctx.stroke(); }
      ctx.setLineDash([]);
    };
    drawRoadBucket(buckets.trail, '#a34a28', 1.25 * Math.min(1.4, zBoost), null, [3.5, 3]);
    drawRoadBucket(buckets.track, '#8f6f42', 1.45 * Math.min(1.5, zBoost), null, [6, 3]);
    drawRoadBucket(buckets.rail, '#666b70', 1.1, null, [5, 4]);
    drawRoadBucket(buckets.minor, '#ffffff', 1.7 * zBoost, '#b8b4aa', null);
    drawRoadBucket(buckets.tertiary, '#fff6c4', 2.2 * zBoost, '#c4b686', null);
    drawRoadBucket(buckets.secondary, '#ffd873', 2.7 * zBoost, '#be8f35', null);
    drawRoadBucket(buckets.primary, '#f5af60', 3.2 * zBoost, '#b56c22', null);
    drawRoadBucket(buckets.motorway, '#e9794c', 3.8 * zBoost, '#9f411e', null);
  }

  // 8) Mountain peaks (triangles + name + elevation) & Place labels with clean per-tile collision box
  const placed = [];
  const fits = (x, y, w, h) => {
    if (x < 3 || y < 10 || x + w > S - 3 || y + h > S - 3) return false;
    for (let i = 0; i < placed.length; i++) {
      const b = placed[i];
      if (x < b[2] && x + w > b[0] && y < b[3] && y + h > b[1]) return false;
    }
    placed.push([x - 2, y - 2, x + w + 2, y + h + 2]);
    return true;
  };
  const drawHaloText = (txt, x, y, font, fill, halo) => {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = halo || 'rgba(246, 248, 244, 0.92)';
    ctx.strokeText(txt, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(txt, x, y);
  };

  // Places (country, city, town, village, hamlet)
  const pl = layers.place;
  if (pl) {
    const ext = pl.extent;
    const prio = { country: 1, state: 2, city: 3, town: 4, village: 5, suburb: 6, hamlet: 7 };
    const sorted = pl.features.slice().sort((a, b) => (prio[a.props.class] || 9) - (prio[b.props.class] || 9));
    for (let i = 0; i < sorted.length; i++) {
      const f = sorted[i];
      if (f.type !== 1 || !f.props._label) continue;
      const cls = f.props.class;
      if (dispZ < 9 && cls !== 'country' && cls !== 'city' && cls !== 'town') continue;
      if (dispZ >= 10 && cls === 'country') continue;
      const pt = f.rings[0];
      const x = toPx(ext, pt[0], offX);
      const y = toPx(ext, pt[1], offY);
      const lbl = typeof tr === 'function' ? tr(f.props._label) : f.props._label;
      const isBig = cls === 'country' || cls === 'city';
      const fnt = isBig ? '700 11.5px system-ui, -apple-system, sans-serif'
        : (cls === 'town' ? '700 10.5px system-ui, -apple-system, sans-serif' : '600 9.5px system-ui, -apple-system, sans-serif');
      ctx.font = fnt;
      const tw = ctx.measureText(lbl).width;
      if (!fits(x - tw / 2, y - 6, tw, 12)) continue;
      drawHaloText(lbl, x, y, fnt, isBig ? '#18242e' : (cls === 'town' ? '#253542' : '#40505c'));
    }
  }

  // Mountain peaks
  const mp = layers.mountain_peak;
  if (mp && dispZ >= 10) {
    const ext = mp.extent;
    const sorted = mp.features.slice().sort((a, b) => (Number(a.props.rank) || 99) - (Number(b.props.rank) || 99));
    for (let i = 0; i < sorted.length; i++) {
      const f = sorted[i];
      if (f.type !== 1 || !f.props._label) continue;
      const pt = f.rings[0];
      const x = toPx(ext, pt[0], offX);
      const y = toPx(ext, pt[1], offY);
      if (x < 6 || x > S - 6 || y < 8 || y > S - 10) continue;
      const nm = typeof tr === 'function' ? tr(f.props._label) : f.props._label;
      const ele = f.props.ele != null && Number.isFinite(Number(f.props.ele)) ? ' ' + Math.round(Number(f.props.ele)) + 'm' : '';
      const txt = nm + ele;
      const fnt = '700 9.5px system-ui, -apple-system, sans-serif';
      ctx.font = fnt;
      const tw = ctx.measureText(txt).width;
      if (!fits(x - tw / 2, y + 4, tw, 12)) continue;
      // Summit triangle
      ctx.beginPath();
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x + 3.6, y + 2.4);
      ctx.lineTo(x - 3.6, y + 2.4);
      ctx.closePath();
      ctx.fillStyle = '#7c4521';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      drawHaloText(txt, x, y + 10, fnt, '#5b3114');
    }
  }
}
