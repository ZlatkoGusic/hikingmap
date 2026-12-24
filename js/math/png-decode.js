// ViaPeak — Pure-JS PNG & Mapzen Terrarium DEM decoder (Layer 0, zero imports, zero DOM/canvas/getImageData)
// Immune to Safari Private Mode / Brave canvas fingerprinting noise because pixels are decoded from raw PNG bytes.

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_PNG_DIM = 4096;
const INV_256 = 1 / 256;

async function toUint8Array(input) {
  if (!input) throw new Error('Empty PNG input');
  if (input instanceof Uint8Array) return input;
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (typeof input.arrayBuffer === 'function') return new Uint8Array(await input.arrayBuffer());
  throw new Error('Unsupported PNG input type');
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = p >= a ? p - a : a - p;
  const pb = p >= b ? p - b : b - p;
  const pc = p >= c ? p - c : c - p;
  return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
}

async function inflateZlib(compressed) {
  if (typeof DecompressionStream !== 'function') throw new Error('DecompressionStream unavailable');
  const ds = new DecompressionStream('deflate');
  if (typeof Blob === 'function' && typeof Blob.prototype.stream === 'function' && typeof Response === 'function') {
    return new Uint8Array(await new Response(new Blob([compressed]).stream().pipeThrough(ds)).arrayBuffer());
  }
  // Concurrent write + read fallback (never await writer.write before reader starts)
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  const readAll = (async () => {
    const chunks = [];
    let total = 0;
    for (;;) {
      const step = await reader.read();
      if (step.done) break;
      if (step.value && step.value.byteLength) { chunks.push(step.value); total += step.value.byteLength; }
    }
    const out = new Uint8Array(total);
    for (let i = 0, pos = 0; i < chunks.length; i++) { out.set(chunks[i], pos); pos += chunks[i].byteLength; }
    return out;
  })();
  const [, raw] = await Promise.all([writer.write(compressed).then(() => writer.close()), readAll]);
  return raw;
}

function parsePngChunks(bytes) {
  if (bytes.length < 33) throw new Error('PNG buffer too short');
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIG[i]) throw new Error('Invalid PNG signature');
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 8, width = 0, height = 0, colorType = 0, ihdrFound = false, idatTotal = 0;
  const idatParts = [];

  while (off + 12 <= bytes.length) {
    const len = dv.getUint32(off, false);
    const dataOff = off + 8;
    if (len > bytes.length - dataOff - 4) throw new Error('Truncated PNG chunk');
    const type = dv.getUint32(off + 4, false);
    if (type === 0x49484452) { // IHDR
      if (ihdrFound || len !== 13) throw new Error('Invalid PNG IHDR chunk');
      width = dv.getUint32(dataOff, false);
      height = dv.getUint32(dataOff + 4, false);
      const bitDepth = bytes[dataOff + 8];
      colorType = bytes[dataOff + 9];
      if (!width || !height || width > MAX_PNG_DIM || height > MAX_PNG_DIM) throw new Error('Unsupported PNG dimensions');
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) throw new Error('Unsupported PNG format (expected 8-bit RGB/RGBA)');
      if (bytes[dataOff + 10] !== 0 || bytes[dataOff + 11] !== 0 || bytes[dataOff + 12] !== 0) {
        throw new Error('Unsupported PNG compression/filter/interlace');
      }
      ihdrFound = true;
    } else if (type === 0x49444154) { // IDAT
      if (!ihdrFound) throw new Error('PNG IDAT before IHDR');
      if (len > 0) { idatParts.push(bytes.subarray(dataOff, dataOff + len)); idatTotal += len; }
    } else if (type === 0x49454e44) { // IEND
      break;
    }
    off = dataOff + len + 4;
  }

  if (!ihdrFound || idatTotal === 0) throw new Error('Missing PNG IHDR or IDAT data');
  let idat = idatParts[0];
  if (idatParts.length > 1) {
    idat = new Uint8Array(idatTotal);
    for (let i = 0, pos = 0; i < idatParts.length; i++) { idat.set(idatParts[i], pos); pos += idatParts[i].byteLength; }
  }
  return { width, height, bpp: colorType === 6 ? 4 : 3, idat };
}

function unfilterScanlines(raw, width, height, bpp) {
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) throw new Error('Truncated decompressed PNG scanlines');
  const pixels = new Uint8Array(height * stride);
  let src = 0;
  for (let y = 0; y < height; y++) {
    const fType = raw[src++];
    const row = y * stride;
    const prev = row - stride;
    if (fType === 0) {
      pixels.set(raw.subarray(src, src + stride), row);
    } else if (fType === 1) {
      for (let x = 0; x < stride; x++) pixels[row + x] = (raw[src + x] + (x >= bpp ? pixels[row + x - bpp] : 0)) & 0xff;
    } else if (fType === 2) {
      for (let x = 0; x < stride; x++) pixels[row + x] = (raw[src + x] + (y > 0 ? pixels[prev + x] : 0)) & 0xff;
    } else if (fType === 3) {
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? pixels[row + x - bpp] : 0;
        const b = y > 0 ? pixels[prev + x] : 0;
        pixels[row + x] = (raw[src + x] + ((a + b) >> 1)) & 0xff;
      }
    } else if (fType === 4) {
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? pixels[row + x - bpp] : 0;
        const b = y > 0 ? pixels[prev + x] : 0;
        const c = (x >= bpp && y > 0) ? pixels[prev + x - bpp] : 0;
        pixels[row + x] = (raw[src + x] + paeth(a, b, c)) & 0xff;
      }
    } else {
      throw new Error('Invalid PNG scanline filter: ' + fType);
    }
    src += stride;
  }
  return pixels;
}

async function decodePngRaw(input) {
  const { width, height, bpp, idat } = parsePngChunks(await toUint8Array(input));
  const raw = await inflateZlib(idat);
  return { width, height, bpp, pixels: unfilterScanlines(raw, width, height, bpp) };
}

/** Decodes an 8-bit RGB/RGBA PNG buffer or Blob into RGBA Uint8Array (0 canvas, 0 getImageData). */
export async function decodePngRgba(input) {
  const { width, height, bpp, pixels } = await decodePngRaw(input);
  if (bpp === 4) return { width, height, data: pixels };
  const count = width * height;
  const rgba = new Uint8Array(count * 4);
  for (let i = 0, s = 0, d = 0; i < count; i++, s += 3, d += 4) {
    rgba[d] = pixels[s];
    rgba[d + 1] = pixels[s + 1];
    rgba[d + 2] = pixels[s + 2];
    rgba[d + 3] = 255;
  }
  return { width, height, data: rgba };
}

/** Decodes a Mapzen Terrarium 8-bit RGB/RGBA PNG directly into Float32Array elevation in meters. */
export async function decodeTerrariumPng(input) {
  const { width, height, bpp, pixels } = await decodePngRaw(input);
  const count = width * height;
  const grid = new Float32Array(count);
  for (let i = 0, p = 0; i < count; i++, p += bpp) {
    grid[i] = (pixels[p] * 256 + pixels[p + 1] + pixels[p + 2] * INV_256) - 32768;
  }
  return { width, height, grid };
}
