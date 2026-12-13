// ViaPeak — Dedicated Module Web Worker for Alpska Topo hypsometric + cliff relief rendering
// Zero PNG re-encoding: decodes Terrarium DEM Blob via createImageBitmap -> OffscreenCanvas ->
// computeAlpTopoReliefRgba -> transfers output ImageBitmap back to main thread.
import { computeAlpTopoReliefRgba } from '../math/alptopo-relief.js';

let _canvas = null;
let _ctx = null;
let _elevGrid = null;

function ensureScratch(w, h) {
  if (!_canvas || !_ctx) {
    _canvas = new OffscreenCanvas(w, h);
    _ctx = _canvas.getContext('2d', { willReadFrequently: true });
    if (!_ctx) throw new Error('OffscreenCanvas 2D context unavailable in relief worker');
  } else if (_canvas.width !== w || _canvas.height !== h) {
    _canvas.width = w;
    _canvas.height = h;
  }
  const count = w * h;
  if (!_elevGrid || _elevGrid.length !== count) {
    _elevGrid = new Float32Array(count);
  }
  return { ctx: _ctx, elevGrid: _elevGrid };
}

async function renderReliefTile(blob, mpp, themeId) {
  const srcBmp = await createImageBitmap(blob);
  let w = 256;
  let h = 256;
  let elevGrid;
  try {
    w = srcBmp.width || 256;
    h = srcBmp.height || 256;
    const scratch = ensureScratch(w, h);
    scratch.ctx.drawImage(srcBmp, 0, 0, w, h);
    const px = scratch.ctx.getImageData(0, 0, w, h).data;
    elevGrid = scratch.elevGrid;
    const count = w * h;
    for (let i = 0, p = 0; i < count; i++, p += 4) {
      elevGrid[i] = (px[p] * 256 + px[p + 1] + px[p + 2] * (1 / 256)) - 32768;
    }
  } finally {
    if (srcBmp && typeof srcBmp.close === 'function') {
      try { srcBmp.close(); } catch (e) {}
    }
  }

  const outRgba = new Uint8ClampedArray(w * h * 4);
  computeAlpTopoReliefRgba(elevGrid, w, h, mpp, outRgba, { themeId });
  const imgData = new ImageData(outRgba, w, h);
  return createImageBitmap(imgData);
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = async (ev) => {
    const msg = ev && ev.data;
    if (!msg || msg.id == null) return;
    const { id, blob, mpp, themeId } = msg;
    try {
      if (!blob) throw new Error('Missing DEM blob in relief worker');
      const outBitmap = await renderReliefTile(blob, mpp, themeId || 'day');
      self.postMessage({ id, bitmap: outBitmap }, [outBitmap]);
    } catch (err) {
      self.postMessage({
        id,
        error: (err && err.message) ? err.message : 'Relief worker render failed'
      });
    }
  };
}
