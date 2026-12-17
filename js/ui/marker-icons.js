// ViaPeak — Single-Source 1:1 Tactical Marker SVG & MapLibre GL Sprite Renderer (Level 0, 0 inline styles)

export const MARKER_ICON_IDS = ['peak', 'water', 'shelter', 'camp', 'hazard', 'parking', 'view', 'pin', 'junction'];

const ICON_ALIASES = {
  vrh: 'peak',
  izvor: 'water',
  voda: 'water',
  skloniste: 'shelter',
  'sklonište': 'shelter',
  kamp: 'camp',
  opasnost: 'hazard',
  danger: 'hazard',
  auto: 'parking',
  raskrsnica: 'junction',
  fork: 'junction',
  vidikovac: 'view',
  tacka: 'pin',
  'tačka': 'pin'
};

// Geometric 24x24 stroke primitives shared identically between DOM SVG and MapLibre GL Canvas sprites
export const MARKER_ICON_SHAPES = {
  peak: [
    { t: 'path', d: 'M3 19.5L9.2 7.5L13.4 14.5L16.2 10.6L21 19.5Z' },
    { t: 'path', d: 'M7.4 11L9.2 12.6L11.2 11' }
  ],
  water: [
    { t: 'path', d: 'M12 3.4C9.2 7.8 6.4 10.8 6.4 14.2a5.6 5.6 0 0 0 11.2 0c0-3.4-2.8-6.4-5.6-10.8Z' },
    { t: 'path', d: 'M9.6 15.2a2.5 2.5 0 0 0 2.4 2.2' }
  ],
  shelter: [
    { t: 'path', d: 'M3.5 11.2L12 4.2L20.5 11.2' },
    { t: 'path', d: 'M6 9.8V19.5H18V9.8' },
    { t: 'path', d: 'M10.2 19.5V14.4H13.8V19.5' }
  ],
  camp: [
    { t: 'path', d: 'M3 19.5L12 4.8L21 19.5Z' },
    { t: 'path', d: 'M9.6 19.5L12 13.8L14.4 19.5' }
  ],
  hazard: [
    { t: 'path', d: 'M12 3.8L21 19.4H3Z' },
    { t: 'path', d: 'M12 9.8V14.2' },
    { t: 'circle', cx: 12, cy: 16.9, r: 0.75, fill: true }
  ],
  parking: [
    { t: 'path', d: 'M6.5 3.6H17.5A2.9 2.9 0 0 1 20.4 6.5V17.5A2.9 2.9 0 0 1 17.5 20.4H6.5A2.9 2.9 0 0 1 3.6 17.5V6.5A2.9 2.9 0 0 1 6.5 3.6Z' },
    { t: 'path', d: 'M9.5 16.6V7.6H13.1A2.55 2.55 0 0 1 13.1 12.7H9.5' }
  ],
  junction: [
    { t: 'path', d: 'M12 20.6V11.8' },
    { t: 'path', d: 'M12 11.8L6.2 5.8' },
    { t: 'path', d: 'M12 11.8L17.8 5.8' },
    { t: 'path', d: 'M6.2 9.4V5.8H9.8' },
    { t: 'path', d: 'M17.8 9.4V5.8H14.2' }
  ],
  view: [
    { t: 'path', d: 'M2.6 12C4.8 7.8 8.1 5.8 12 5.8S19.2 7.8 21.4 12C19.2 16.2 15.9 18.2 12 18.2S4.8 16.2 2.6 12Z' },
    { t: 'circle', cx: 12, cy: 12, r: 2.8 }
  ],
  pin: [
    { t: 'path', d: 'M12 20.8C12 20.8 5.8 15.3 5.8 10.2a6.2 6.2 0 1 1 12.4 0C18.2 15.3 12 20.8 12 20.8Z' },
    { t: 'circle', cx: 12, cy: 10.2, r: 2.3 }
  ]
};

export function resolveMarkerIconId(catId) {
  const k = typeof catId === 'string' ? catId.trim().toLowerCase() : '';
  if (MARKER_ICON_SHAPES[k]) return k;
  if (ICON_ALIASES[k] && MARKER_ICON_SHAPES[ICON_ALIASES[k]]) return ICON_ALIASES[k];
  return 'pin';
}

export function markerSpriteName(catId) {
  return 'vp-mk-' + resolveMarkerIconId(catId);
}

export function markerIconSvg(catId, cls = '') {
  const id = resolveMarkerIconId(catId);
  const shapes = MARKER_ICON_SHAPES[id];
  let inner = '';
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.t === 'path') {
      inner += '<path d="' + s.d + '"/>';
    } else if (s.t === 'circle') {
      inner += '<circle cx="' + s.cx + '" cy="' + s.cy + '" r="' + s.r + '"' + (s.fill ? ' fill="currentColor" stroke="none"' : '') + '/>';
    }
  }
  return '<svg class="vp-mk-ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' + inner + '</svg>';
}

function createCanvas2d(pxSize) {
  if (typeof OffscreenCanvas === 'function') {
    try {
      const c = new OffscreenCanvas(pxSize, pxSize);
      const ctx = c.getContext('2d');
      if (ctx) return { canvas: c, ctx };
    } catch (e) {}
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = pxSize;
    c.height = pxSize;
    const ctx = c.getContext('2d');
    if (ctx) return { canvas: c, ctx };
  }
  return null;
}

export function renderMarkerSpriteImageData(catId, opts = {}) {
  const id = resolveMarkerIconId(catId);
  const shapes = MARKER_ICON_SHAPES[id];
  const pxSize = Math.max(24, Math.min(96, Math.round(Number(opts.pxSize) || 40)));
  const strokeColor = opts.strokeColor || '#ffffff';
  const shadowColor = opts.shadowColor || 'rgba(10, 14, 18, 0.42)';
  const pair = createCanvas2d(pxSize);
  if (!pair) return null;

  const { ctx } = pair;
  const pad = pxSize * 0.14;
  const scale = (pxSize - pad * 2) / 24;

  ctx.clearRect(0, 0, pxSize, pxSize);
  ctx.save();
  ctx.translate(pad, pad);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = 2.25;
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = 1.4;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0.6;

  const hasPath2D = typeof Path2D === 'function';
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.t === 'path' && hasPath2D) {
      ctx.stroke(new Path2D(s.d));
    } else if (s.t === 'circle') {
      ctx.beginPath();
      ctx.arc(s.cx, s.cy, s.r, 0, Math.PI * 2);
      if (s.fill) ctx.fill();
      else ctx.stroke();
    }
  }
  ctx.restore();

  try {
    const imgData = ctx.getImageData(0, 0, pxSize, pxSize);
    return { width: pxSize, height: pxSize, data: imgData.data };
  } catch (e) {
    return null;
  }
}
