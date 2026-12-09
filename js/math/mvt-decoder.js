// ViaPeak — General MVT protobuf decoder & Alpska Topo detail GeoJSON extractor
import {
  ALPTOPO_DETAIL_TRAIL_SUBS,
  ALPTOPO_DETAIL_POI_ALLOWED,
  ALPTOPO_DETAIL_ROAD_CLASSES
} from './constants.js';

/**
 * Zero-dependency full OpenMapTiles protobuf decoder for Canvas 2D offline vector map
 * rendering. Extracts only cartographic layers (landcover, landuse, park, water, waterway,
 * building, boundary, transportation, place, mountain_peak, transportation_name) and skips
 * unused layers in O(1).
 */
export function decodeMvtVectorTile(rawBytes, wantedOverride) {
  const empty = {};
  if (!rawBytes) return empty;
  const buf = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
  const totalLen = buf.length;
  if (!totalLen) return empty;

  const WANTED = wantedOverride || {
    landcover: 1, landuse: 1, park: 1, water: 1, water_name: 1, waterway: 1,
    building: 1, boundary: 1, transportation: 1, place: 1,
    mountain_peak: 1, transportation_name: 1, poi: 1
  };

  const td = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  const decodeUtf8 = (start, end) => {
    if (end <= start) return '';
    if (td) return td.decode(buf.subarray(start, end));
    let s = '';
    for (let i = start; i < end; i++) s += String.fromCharCode(buf[i]);
    return s;
  };

  const readVarintObj = (st, limit) => {
    let val = 0, mult = 1, p = st;
    while (p < limit) {
      const b = buf[p++];
      if (mult <= 4503599627370496) val += (b & 0x7f) * mult;
      if ((b & 0x80) === 0) break;
      mult *= 128;
    }
    return { val, pos: p };
  };

  const skipField = (wireType, p, limit) => {
    if (wireType === 0) {
      while (p < limit && (buf[p++] & 0x80) !== 0) {}
      return p;
    }
    if (wireType === 1) return Math.min(limit, p + 8);
    if (wireType === 2) {
      const r = readVarintObj(p, limit);
      return Math.min(limit, r.pos + r.val);
    }
    if (wireType === 5) return Math.min(limit, p + 4);
    return limit;
  };

  const decodeValue = (vStart, vEnd) => {
    let p = vStart;
    while (p < vEnd) {
      const tag = readVarintObj(p, vEnd);
      p = tag.pos;
      const fnum = tag.val >>> 3;
      const wt = tag.val & 7;
      if (fnum === 1 && wt === 2) {
        const l = readVarintObj(p, vEnd);
        return decodeUtf8(l.pos, Math.min(vEnd, l.pos + l.val));
      }
      if (fnum === 2 && wt === 5 && p + 4 <= vEnd) {
        return new DataView(buf.buffer, buf.byteOffset + p, 4).getFloat32(0, true);
      }
      if (fnum === 3 && wt === 1 && p + 8 <= vEnd) {
        return new DataView(buf.buffer, buf.byteOffset + p, 8).getFloat64(0, true);
      }
      if ((fnum === 4 || fnum === 5) && wt === 0) {
        return readVarintObj(p, vEnd).val;
      }
      if (fnum === 6 && wt === 0) {
        const u = readVarintObj(p, vEnd).val >>> 0;
        return (u >>> 1) ^ -(u & 1);
      }
      if (fnum === 7 && wt === 0) {
        return readVarintObj(p, vEnd).val !== 0;
      }
      p = skipField(wt, p, vEnd);
    }
    return null;
  };

  const pickCleanLabel = (props) => {
    const rawName = props.name != null ? String(props.name).trim() : '';
    const nameBs = props['name:bs'] != null ? String(props['name:bs']).trim() : '';
    const nameHr = props['name:hr'] != null ? String(props['name:hr']).trim() : '';
    const nameEn = props['name:en'] != null ? String(props['name:en']).trim() : '';
    const nameLatin = props['name:latin'] != null ? String(props['name:latin']).trim() : '';
    const nameInt = props.name_int != null ? String(props.name_int).trim() : '';
    if (rawName && rawName.indexOf(' / ') >= 0) {
      return nameBs || nameHr || nameEn || rawName.split(' / ')[0].trim();
    }
    if (rawName && /[^\u0000-\u024F\u0400-\u04FF\u1E00-\u1EFF\s\d\-.,'’"()\/]/.test(rawName)) {
      return nameBs || nameHr || nameEn || nameLatin || nameInt || rawName;
    }
    return rawName || nameBs || nameHr || nameEn || nameLatin || nameInt || '';
  };

  const layers = {};
  let pos = 0;

  while (pos < totalLen) {
    const tag = readVarintObj(pos, totalLen);
    pos = tag.pos;
    const fnum = tag.val >>> 3;
    const wt = tag.val & 7;
    if (fnum !== 3 || wt !== 2) {
      pos = skipField(wt, pos, totalLen);
      continue;
    }
    const lLen = readVarintObj(pos, totalLen);
    const layerStart = lLen.pos;
    const layerEnd = Math.min(totalLen, layerStart + lLen.val);
    pos = layerEnd;

    let layerName = '';
    let extent = 4096;
    const keys = [];
    const values = [];
    const featSlices = [];
    let lp = layerStart;
    let skipLayer = false;

    while (lp < layerEnd) {
      const lTag = readVarintObj(lp, layerEnd);
      lp = lTag.pos;
      const lf = lTag.val >>> 3;
      const lwt = lTag.val & 7;
      if (lf === 1 && lwt === 2) {
        const sl = readVarintObj(lp, layerEnd);
        layerName = decodeUtf8(sl.pos, Math.min(layerEnd, sl.pos + sl.val));
        lp = Math.min(layerEnd, sl.pos + sl.val);
        if (!WANTED[layerName]) {
          skipLayer = true;
          break;
        }
      } else if (lf === 2 && lwt === 2) {
        const fl = readVarintObj(lp, layerEnd);
        const fEnd = Math.min(layerEnd, fl.pos + fl.val);
        featSlices.push(fl.pos, fEnd);
        lp = fEnd;
      } else if (lf === 3 && lwt === 2) {
        const kl = readVarintObj(lp, layerEnd);
        const kEnd = Math.min(layerEnd, kl.pos + kl.val);
        keys.push(decodeUtf8(kl.pos, kEnd));
        lp = kEnd;
      } else if (lf === 4 && lwt === 2) {
        const vl = readVarintObj(lp, layerEnd);
        const vEnd = Math.min(layerEnd, vl.pos + vl.val);
        values.push(decodeValue(vl.pos, vEnd));
        lp = vEnd;
      } else if (lf === 5 && lwt === 0) {
        const ev = readVarintObj(lp, layerEnd);
        if (ev.val > 0) extent = ev.val;
        lp = ev.pos;
      } else {
        lp = skipField(lwt, lp, layerEnd);
      }
    }

    if (skipLayer || !WANTED[layerName] || !featSlices.length) continue;

    const needName = layerName === 'place' || layerName === 'mountain_peak' ||
      layerName === 'transportation_name' || layerName === 'park' ||
      layerName === 'poi' || layerName === 'water_name' || layerName === 'waterway';
    const feats = [];

    for (let fi = 0; fi < featSlices.length; fi += 2) {
      let fp = featSlices[fi];
      const fEnd = featSlices[fi + 1];
      let geomType = 0;
      const tagsArr = [];
      const geomArr = [];

      while (fp < fEnd) {
        const fTag = readVarintObj(fp, fEnd);
        fp = fTag.pos;
        const ff = fTag.val >>> 3;
        const fwt = fTag.val & 7;
        if (ff === 2 && fwt === 2) {
          const tl = readVarintObj(fp, fEnd);
          let tp = tl.pos;
          const tEnd = Math.min(fEnd, tl.pos + tl.val);
          while (tp < tEnd) {
            const tv = readVarintObj(tp, tEnd);
            tagsArr.push(tv.val);
            tp = tv.pos;
          }
          fp = tEnd;
        } else if (ff === 2 && fwt === 0) {
          const tv = readVarintObj(fp, fEnd);
          tagsArr.push(tv.val);
          fp = tv.pos;
        } else if (ff === 3 && fwt === 0) {
          const gv = readVarintObj(fp, fEnd);
          geomType = gv.val;
          fp = gv.pos;
        } else if (ff === 4 && fwt === 2) {
          const gl = readVarintObj(fp, fEnd);
          let gp = gl.pos;
          const gEnd = Math.min(fEnd, gl.pos + gl.val);
          while (gp < gEnd) {
            const gv = readVarintObj(gp, gEnd);
            geomArr.push(gv.val);
            gp = gv.pos;
          }
          fp = gEnd;
        } else {
          fp = skipField(fwt, fp, fEnd);
        }
      }

      if ((geomType !== 1 && geomType !== 2 && geomType !== 3) || !geomArr.length) continue;

      const props = {};
      for (let ti = 0; ti + 1 < tagsArr.length; ti += 2) {
        const k = keys[tagsArr[ti]];
        if (k !== undefined) props[k] = values[tagsArr[ti + 1]];
      }
      if (needName) props._label = pickCleanLabel(props);

      // Decode MVT geometry commands: 1=MoveTo, 2=LineTo, 7=ClosePath
      const rings = [];
      let cur = null;
      let cx = 0, cy = 0, gi = 0;
      while (gi < geomArr.length) {
        const cmdInt = geomArr[gi++];
        const cmdId = cmdInt & 7;
        const count = cmdInt >>> 3;
        if (cmdId === 1) {
          for (let c = 0; c < count && gi + 1 < geomArr.length; c++) {
            const dxu = geomArr[gi++] >>> 0;
            const dyu = geomArr[gi++] >>> 0;
            cx += (dxu >>> 1) ^ -(dxu & 1);
            cy += (dyu >>> 1) ^ -(dyu & 1);
            if (geomType === 1) {
              rings.push([cx, cy]);
            } else {
              cur = [cx, cy];
              rings.push(cur);
            }
          }
        } else if (cmdId === 2) {
          if (!cur) { cur = [cx, cy]; rings.push(cur); }
          for (let c = 0; c < count && gi + 1 < geomArr.length; c++) {
            const dxu = geomArr[gi++] >>> 0;
            const dyu = geomArr[gi++] >>> 0;
            cx += (dxu >>> 1) ^ -(dxu & 1);
            cy += (dyu >>> 1) ^ -(dyu & 1);
            cur.push(cx, cy);
          }
        } else if (cmdId === 7) {
          // ClosePath handled by ctx.closePath() for polygons
        } else {
          break;
        }
      }

      if (rings.length) {
        feats.push({ type: geomType, props, rings });
      }
    }

    if (feats.length) {
      layers[layerName] = { extent, features: feats };
    }
  }

  return layers;
}

/**
 * Fast O(1)-skip extractor converting ONLY hiking trails, forest tracks, and alpine/civic POIs
 * from a cached OpenFreeMap MVT PBF tile (z, x, y) into WGS84 GeoJSON features for mid-zoom
 * display (Z11-Z13.99 trails & tracks, Z12-Z13.99 POIs) where OpenMapTiles omits them from
 * lower-zoom vector tiles.
 */
export function extractAlpTopoDetailGeoJson(rawBytes, z, x, y) {
  const trails = [];
  const pois = [];
  const roads = [];
  if (!rawBytes || !Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y)) {
    return { trails, pois, roads };
  }
  const decoded = decodeMvtVectorTile(rawBytes, { transportation: 1, poi: 1 });
  const n = Math.pow(2, z);
  const radToDeg = 180 / Math.PI;
  const toLngLat = (tx, ty, ext) => {
    const lng = ((x + tx / ext) / n) * 360 - 180;
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + ty / ext) / n))) * radToDeg;
    return [lng, lat];
  };

  const trans = decoded.transportation;
  if (trans && Array.isArray(trans.features)) {
    const ext = trans.extent || 4096;
    for (let i = 0; i < trans.features.length; i++) {
      const f = trans.features[i];
      if (f.type !== 2 || !f.rings || !f.rings.length) continue;
      const p = f.props || {};
      const cls = p.class || '';
      const sub = p.subclass || '';
      const isTrail = cls === 'path' || !!ALPTOPO_DETAIL_TRAIL_SUBS[sub];
      const isTrack = !isTrail && cls === 'track';
      const isRoad = !isTrail && !isTrack && !!ALPTOPO_DETAIL_ROAD_CLASSES[cls];
      if (!isTrail && !isTrack && !isRoad) continue;
      const props = { class: cls, subclass: sub };
      for (let r = 0; r < f.rings.length; r++) {
        const ring = f.rings[r];
        if (!ring || ring.length < 4) continue;
        const coords = [];
        for (let j = 0; j + 1 < ring.length; j += 2) {
          coords.push(toLngLat(ring[j], ring[j + 1], ext));
        }
        if (coords.length >= 2) {
          const feat = {
            type: 'Feature',
            properties: props,
            geometry: { type: 'LineString', coordinates: coords }
          };
          if (isRoad) roads.push(feat);
          else trails.push(feat);
        }
      }
    }
  }

  const poiLayer = decoded.poi;
  if (poiLayer && Array.isArray(poiLayer.features)) {
    const ext = poiLayer.extent || 4096;
    for (let i = 0; i < poiLayer.features.length; i++) {
      const f = poiLayer.features[i];
      if (f.type !== 1 || !f.rings || !f.rings.length) continue;
      const p = f.props || {};
      const key = p.subclass || p.class || '';
      if (!ALPTOPO_DETAIL_POI_ALLOWED[key]) continue;
      const props = {
        class: p.class || '',
        subclass: p.subclass || ''
      };
      if (p['name:bs']) props['name:bs'] = p['name:bs'];
      if (p['name:hr']) props['name:hr'] = p['name:hr'];
      if (p['name:sr-Latn']) props['name:sr-Latn'] = p['name:sr-Latn'];
      if (p['name:latin']) props['name:latin'] = p['name:latin'];
      if (p.name) props.name = p.name;
      for (let r = 0; r < f.rings.length; r++) {
        const pt = f.rings[r];
        if (!pt || pt.length < 2) continue;
        // Exclude tile-buffer duplicates outside [0, extent) so adjacent Z14 tiles never double-place POIs
        if (pt[0] < 0 || pt[0] >= ext || pt[1] < 0 || pt[1] >= ext) continue;
        pois.push({
          type: 'Feature',
          properties: props,
          geometry: { type: 'Point', coordinates: toLngLat(pt[0], pt[1], ext) }
        });
      }
    }
  }

  return { trails, pois, roads };
}
