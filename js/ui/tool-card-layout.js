// ViaPeak Field — Dynamic docked tool-card height & [+ / − / Kompas] collision layout
// Scoped to active map tools: Measure, Bearing, Radius, Point Info, Route Plan, and Route A->B Preview.

export const TOOL_DOCK_SET = new Set(['measure', 'bearing', 'radius', 'point-info', 'route-plan', 'route-to']);

const MOBILE_MAX_W = 768;
const ZOOM_CARD_GAP = 10;
const LAYERS_CLEARANCE = 16;
const DEFAULT_ZOOM_H = 120;
const DEFAULT_LAYERS_BOT = 56;

export function computeToolZoomLayout(opts = {}) {
  const {
    touchMode = false, glove = false, viewportW = 360, cardVisible = false,
    cardHeight = 0, cardTop = 0, layersBottom = DEFAULT_LAYERS_BOT, zoomHeight = DEFAULT_ZOOM_H
  } = opts || {};
  const h = Number.isFinite(cardHeight) && cardHeight > 0 ? Math.round(cardHeight) : 0;
  if (!touchMode || glove || !cardVisible || h <= 0) {
    return { dockOn: false, cardH: 0, hideZoom: false };
  }
  if (Number.isFinite(viewportW) && viewportW > MOBILE_MAX_W) {
    return { dockOn: true, cardH: 0, hideZoom: false };
  }
  const zH = Number.isFinite(zoomHeight) && zoomHeight > 20 ? zoomHeight : DEFAULT_ZOOM_H;
  const lBot = Number.isFinite(layersBottom) && layersBottom > 0 ? layersBottom : DEFAULT_LAYERS_BOT;
  const cTop = Number.isFinite(cardTop) ? cardTop : 0;
  return { dockOn: true, cardH: h, hideZoom: (cTop - ZOOM_CARD_GAP - zH) < (lBot + LAYERS_CLEARANCE) };
}

export function initToolCardLayout() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  const ip = document.getElementById('ip');
  if (!ip) return null;

  let lastZoomH = DEFAULT_ZOOM_H;
  let lastCardH = -1;
  let rafId = 0;
  const setClass = (el, cls, on) => {
    if (el.classList.contains(cls) !== Boolean(on)) el.classList.toggle(cls, Boolean(on));
  };
  const setCardH = (px) => {
    if (px === lastCardH) return;
    lastCardH = px;
    document.documentElement.style.setProperty('--vp-tool-card-h', px + 'px');
  };

  const sync = () => {
    rafId = 0;
    const body = document.body;
    const touchMode = body.classList.contains('g-touch');
    const glove = body.classList.contains('g-glove');
    const card = ip.querySelector('.vp-card[data-vp-tool]');
    const tool = card ? card.getAttribute('data-vp-tool') : '';
    const ipVis = ip.classList.contains('vp-host') && ip.style.display !== 'none' && getComputedStyle(ip).display !== 'none';
    const preDock = Boolean(touchMode && !glove && ipVis && TOOL_DOCK_SET.has(tool));

    if (!preDock) {
      setClass(ip, 'vp-tool-dock', false);
      setClass(body, 'vp-tool-dock-on', false);
      setClass(body, 'vp-tool-zoom-hide', false);
      setCardH(0);
      return;
    }

    setClass(ip, 'vp-tool-dock', true);
    setClass(body, 'vp-tool-dock-on', true);
    const ipRect = ip.getBoundingClientRect();
    const zoomEl = document.getElementById('tZoomStack');
    const layersEl = document.getElementById('tLayersBtn');
    const zRect = zoomEl ? zoomEl.getBoundingClientRect() : null;
    if (zRect && zRect.height > 20) lastZoomH = zRect.height;
    const lRect = layersEl ? layersEl.getBoundingClientRect() : null;

    const res = computeToolZoomLayout({
      touchMode, glove, cardVisible: true,
      viewportW: window.innerWidth || document.documentElement.clientWidth || 360,
      cardHeight: ipRect.height, cardTop: ipRect.top,
      layersBottom: lRect && lRect.height > 0 ? lRect.bottom : DEFAULT_LAYERS_BOT,
      zoomHeight: lastZoomH
    });
    setClass(ip, 'vp-tool-dock', res.dockOn);
    setClass(body, 'vp-tool-dock-on', res.dockOn);
    setClass(body, 'vp-tool-zoom-hide', res.hideZoom);
    setCardH(res.cardH);
  };

  const schedule = () => {
    if (rafId) return;
    rafId = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(sync) : (sync(), 0);
  };

  new MutationObserver(schedule).observe(ip, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
  new MutationObserver(schedule).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  if (typeof ResizeObserver === 'function') new ResizeObserver(schedule).observe(ip);
  window.addEventListener('resize', schedule, { passive: true });
  sync();
  return sync;
}
