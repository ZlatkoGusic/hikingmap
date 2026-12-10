// ViaPeak — 2.5D Terrain Horizon shared state, constants & Nivo 0 helpers
export const G_HORIZ_FOV = 56;
export const G_HORIZ_DEFAULT_ZOOM = 1.7;
export const G_HORIZ_DEFAULT_FOV = Math.round((G_HORIZ_FOV / G_HORIZ_DEFAULT_ZOOM) * 100) / 100;

export const hz = {
  on: false,
  mode: 'peaks',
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
  // Terrain is now rendered directly in crisp HiDPI vector & native viewport resolution inside gHorizDraw
  // (zero upscaling blur from a 360° offscreen bitmap on wide PC screens).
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
