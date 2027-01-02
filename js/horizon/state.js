// ViaPeak — 2.5D Terrain Horizon shared state, constants & Nivo 0 helpers
import { t } from '../core/i18n.js';
export const G_HORIZ_FOV = 56;
export const G_HORIZ_DEFAULT_ZOOM = 2.4;
export const G_HORIZ_DEFAULT_FOV = Math.round((G_HORIZ_FOV / G_HORIZ_DEFAULT_ZOOM) * 100) / 100;

export const hz = {
  on: false,
  mode: 'peaks',
  mapOpen: false,
  followComp: true,
  az: 0,
  zoom: G_HORIZ_DEFAULT_ZOOM,
  fov: G_HORIZ_DEFAULT_FOV,
  pitchOff: 0,
  panoCvs: null,
  panoMeta: null,
  obs: null,
  profile: null,
  rawTargets: [],
  targets: [],
  placed: [],
  extraDots: [],
  locked: null,
  reqSeq: 0,
  layer: null,
  mapSyncAt: 0,
  prevMapRot: null,
  prevLocLock: null,
  mapManualZoom: false,
  lastReachM: 12000,
  demDone: false,
  framingMap: false,
  lastFrameAz: 0,
  drawerMode: '',
  listTab: 'view',
  detailTgt: null,
  gloveZone: 'pano',
  gloveIdx: 0
};

export function gHorizDirTxt(deg) {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 22.5) % 16];
}

export function gGetHorizonSamplingSpec() {
  const stg = $('hzStage');
  const rect = stg ? stg.getBoundingClientRect() : null;
  const cssW = (rect && rect.width > 10) ? rect.width : ((stg && stg.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 360) || 360);
  const cssH = (rect && rect.height > 10) ? rect.height : ((stg && stg.clientHeight) || 220);
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
  return globalThis.HikeMath.calcHorizonSamplingSpec(cssW, cssH, dpr, hz.fov);
}

export function gBuildHorizonPanoCanvas(profile) {
  // Terrain is rendered directly in crisp HiDPI vector & native viewport resolution inside gHorizDraw
  hz.panoCvs = null;
  hz.panoMeta = profile ? {
    w: profile.numRays || 1800,
    pMin: Math.min(-26, Math.floor(Number(profile.minAngle) || -8) - 20),
    pMax: Math.max(30, Math.ceil(Number(profile.maxAngle) || 14) + 12)
  } : null;
}

export function gHorizSyncFitBtn() {
  const b = $('hzMapFitBtn');
  if (b) b.classList.toggle('fit-on', !hz.mapManualZoom);
}

export function gHorizSyncCompBtn() {
  const b = $('hzCompBtn');
  if (!b) return;
  b.classList.toggle('comp-on', hz.followComp);
  b.innerHTML = hz.followComp ? gIco('compass', 'sm') : gIco('hand', 'sm');
}

export function gHorizSyncZoomUi() {
  const valBtn = $('hzZoomReset');
  const outBtn = $('hzZoomOut');
  const inBtn = $('hzZoomIn');
  const z = Number.isFinite(hz.zoom) ? hz.zoom : G_HORIZ_DEFAULT_ZOOM;
  if (valBtn) {
    valBtn.textContent = z.toFixed(1) + '×';
    valBtn.classList.toggle('is-default', Math.abs(z - G_HORIZ_DEFAULT_ZOOM) < 0.05);
  }
  if (outBtn) outBtn.disabled = z <= 1.02;
  if (inBtn) inBtn.disabled = z >= 3.98;
}

export function gHorizSyncMapToggleUi() {
  const elHz = $('gHoriz');
  const open = Boolean(hz.mapOpen);
  if (elHz) elHz.dataset.hzMap = open ? '1' : '0';
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.toggle('horiz-map-open', hz.on && open);
  }
  const btn = $('hzMapToggle');
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  const lbl = $('hzMapToggleLbl');
  if (lbl) {
    const raw = open ? t('hz.togglePano') : t('hz.toggleMap');
    const isTouchField = typeof document !== 'undefined' && document.body &&
      document.body.classList.contains('g-touch') && !document.body.classList.contains('g-glove');
    lbl.textContent = isTouchField ? raw.replace(/\s*[▲▼]\s*$/u, '').trim() : raw;
  }
}

export function gHorizSyncObsEle(ele) {
  const el = $('hzObsTxt');
  if (!el) return;
  el.textContent = Number.isFinite(ele) ? (Math.round(ele) + ' m') : '— m';
}
