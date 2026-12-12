// ViaPeak — Alpska Topo nonlinear 0–8,850 m hypsometric palette & 1D LUT (Layer 0, zero imports)

export const ALPTOPO_RELIEF_MAX_M = 8850;
const LUT_STEP_M = 10;
const LUT_COUNT = (ALPTOPO_RELIEF_MAX_M / LUT_STEP_M) + 1; // 886 entries (0..8850 m)

// Nonlinear day stops: warm valleys & plateaus (0–2500 m) -> alpine rock (2500–4200 m) -> glacier/snow (4200–8850 m)
const DAY_STOPS = [
  [0, 217, 230, 205],    // #d9e6cd coastal / valley green
  [250, 226, 235, 211],  // #e2ebd3 lowlands
  [600, 237, 238, 215],  // #edeed7 foothills warm transition
  [1000, 244, 238, 215], // #f4eed7 lower plateaus (light cream-sand)
  [1450, 239, 227, 196], // #efe3c4 mountain plateaus & pastures (warm ochre-cream)
  [1950, 230, 214, 181], // #e6d6b5 subalpine belt (dry stony ochre)
  [2500, 220, 212, 197], // #dcd4c5 alpine karst & rock (mineral grey)
  [3200, 213, 217, 223], // #d5d9df high-alpine ridges (slate blue-grey)
  [4200, 227, 234, 241], // #e3eaf1 subnival belt (pale ice-grey)
  [5500, 238, 244, 249], // #eef4f9 perpetual snow & glaciers
  [8850, 248, 251, 255]  // #f8fbff highest world peaks (snow white)
];

// Structured low-glare night palette across identical elevation thresholds (ready for future Night Mode)
const NIGHT_STOPS = [
  [0, 24, 33, 27],
  [250, 29, 39, 32],
  [600, 36, 44, 36],
  [1000, 43, 49, 41],
  [1450, 51, 53, 45],
  [1950, 59, 57, 51],
  [2500, 66, 66, 65],
  [3200, 72, 78, 87],
  [4200, 85, 96, 110],
  [5500, 103, 118, 136],
  [8850, 124, 143, 166]
];

let _dayLut = null;
let _nightLut = null;

function buildHypsometricLut(stops) {
  const lut = new Uint8Array(LUT_COUNT * 3);
  let seg = 0;
  const lastSeg = stops.length - 2;
  for (let i = 0; i < LUT_COUNT; i++) {
    const elev = i * LUT_STEP_M;
    while (seg < lastSeg && elev > stops[seg + 1][0]) seg++;
    const a = stops[seg];
    const b = stops[seg + 1];
    const span = b[0] - a[0];
    const f = span > 0 ? Math.max(0, Math.min(1, (elev - a[0]) / span)) : 0;
    const o = i * 3;
    lut[o] = Math.round(a[1] + (b[1] - a[1]) * f);
    lut[o + 1] = Math.round(a[2] + (b[2] - a[2]) * f);
    lut[o + 2] = Math.round(a[3] + (b[3] - a[3]) * f);
  }
  return lut;
}

function resolveThemeId(themeOrOpts) {
  if (themeOrOpts === 'night') return 'night';
  if (themeOrOpts && typeof themeOrOpts === 'object' && themeOrOpts.themeId === 'night') {
    return 'night';
  }
  return 'day';
}

/**
 * Returns the cached 1D Uint8Array RGB lookup table (step = 10 m, 0..8850 m, 886*3 bytes)
 * for the requested theme ('day' or 'night').
 */
export function getAlpTopoHypsometricLut(themeId = 'day') {
  if (resolveThemeId(themeId) === 'night') {
    if (!_nightLut) _nightLut = buildHypsometricLut(NIGHT_STOPS);
    return _nightLut;
  }
  if (!_dayLut) _dayLut = buildHypsometricLut(DAY_STOPS);
  return _dayLut;
}

/**
 * Evaluates the nonlinear 0–8,850 m hypsometric RGB triple at `elevM` via the precomputed 1D LUT.
 * Backward-compatible: `alpTopoHypsometricRgb(elevM)` defaults to 'day', and legacy numeric
 * `(elevM, minM, maxM)` arguments cleanly fall through to the nonlinear 'day' palette.
 */
export function alpTopoHypsometricRgb(elevM, themeOrOpts = 'day') {
  const lut = getAlpTopoHypsometricLut(themeOrOpts);
  const raw = Number.isFinite(elevM) ? elevM : 0;
  const clamped = raw < 0 ? 0 : (raw > ALPTOPO_RELIEF_MAX_M ? ALPTOPO_RELIEF_MAX_M : raw);
  const pos = clamped * (1 / LUT_STEP_M);
  const i0 = pos | 0;
  const i1 = i0 < LUT_COUNT - 1 ? i0 + 1 : LUT_COUNT - 1;
  const f = pos - i0;
  const o0 = i0 * 3;
  const o1 = i1 * 3;
  if (f <= 0 || o0 === o1) {
    return [lut[o0], lut[o0 + 1], lut[o0 + 2]];
  }
  return [
    Math.round(lut[o0] + (lut[o1] - lut[o0]) * f),
    Math.round(lut[o0 + 1] + (lut[o1 + 1] - lut[o0 + 1]) * f),
    Math.round(lut[o0 + 2] + (lut[o1 + 2] - lut[o0 + 2]) * f)
  ];
}
