// ViaPeak — Zero-dependency MVT protobuf decoder for mountain_peak layers

/**
 * Zero-dependency protobuf decoder for Vector Tile (MVT / .pbf) `mountain_peak`
 * layers (OpenMapTiles / OpenFreeMap schema). Skips all other layers in O(1) and converts
 * point geometries into WGS84 peak records ready for `projectHorizonTargets`.
 */
export function decodeMvtMountainPeaks(rawBytes, z, tx, ty) {
  if (!rawBytes) return [];
  const buf = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
  const totalLen = buf.length;
  if (!totalLen) return [];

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
        const r = readVarintObj(p, vEnd);
        return r.val;
      }
      if (fnum === 6 && wt === 0) {
        const r = readVarintObj(p, vEnd);
        const u = r.val >>> 0;
        return (u >>> 1) ^ -(u & 1);
      }
      if (fnum === 7 && wt === 0) {
        const r = readVarintObj(p, vEnd);
        return r.val !== 0;
      }
      p = skipField(wt, p, vEnd);
    }
    return null;
  };

  const nTiles = Math.pow(2, z);
  const out = [];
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
        if (layerName !== 'mountain_peak') {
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

    if (skipLayer || layerName !== 'mountain_peak' || !featSlices.length) continue;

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

      // Only POINT geometries (geomType === 1)
      if (geomType !== 1 || geomArr.length < 3) continue;

      const props = {};
      for (let ti = 0; ti + 1 < tagsArr.length; ti += 2) {
        const k = keys[tagsArr[ti]];
        if (k !== undefined) props[k] = values[tagsArr[ti + 1]];
      }

      const rawName = props.name != null ? String(props.name).trim() : '';
      const nameBs = props['name:bs'] != null ? String(props['name:bs']).trim() : '';
      const nameHr = props['name:hr'] != null ? String(props['name:hr']).trim() : '';
      const nameEn = props['name:en'] != null ? String(props['name:en']).trim() : '';
      const nameLatin = props['name:latin'] != null ? String(props['name:latin']).trim() : '';
      const nameInt = props.name_int != null ? String(props.name_int).trim() : '';

      let name = '';
      if (rawName && rawName.indexOf(' / ') >= 0) {
        name = nameBs || nameHr || nameEn || rawName.split(' / ')[0].trim();
      } else if (rawName && /[^\u0000-\u024F\u0400-\u04FF\u1E00-\u1EFF\s\d\-.,'’"()\/]/.test(rawName)) {
        name = nameBs || nameHr || nameEn || nameLatin || nameInt || rawName;
      } else {
        name = rawName || nameBs || nameHr || nameEn || nameLatin || nameInt;
      }
      if (!name) continue;

      const eleRaw = props.ele != null ? Number(props.ele) : NaN;
      const ele = Number.isFinite(eleRaw) && eleRaw >= -500 && eleRaw <= 9000 ? Math.round(eleRaw) : null;
      const cls = String(props.class || '').toLowerCase();
      let kind = 'peak', subKind = 'peak';
      if (cls === 'volcano') { kind = 'volcano'; subKind = 'volcano'; }
      else if (cls === 'saddle' || cls === 'mountain_pass') { kind = 'saddle'; subKind = 'saddle'; }
      else if (cls === 'hill') { kind = 'hill'; subKind = 'hill'; }

      const rankNum = props.rank != null ? Number(props.rank) : NaN;
      const famous = Number.isFinite(rankNum) && rankNum <= 3;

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
            // Keep strictly inside [0, extent) so tile-buffer duplicates across adjacent tiles never collide
            if (cx >= 0 && cx < extent && cy >= 0 && cy < extent) {
              const lng = ((tx + cx / extent) / nTiles) * 360 - 180;
              const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + cy / extent)) / nTiles)));
              const lat = (latRad * 180) / Math.PI;
              out.push({
                name,
                lat,
                lng,
                ele,
                kind,
                subKind,
                famous,
                prominence: 0,
                source: 'mvt'
              });
            }
          }
        } else {
          break;
        }
      }
    }
  }

  return out;
}
