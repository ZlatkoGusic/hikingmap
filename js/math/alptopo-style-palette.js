// ViaPeak — Alpska Topo QGIS cartography palette (Day & Night), glyph constants & shared MapLibre expressions (zero imports)

export const ALPTOPO_QGIS_PALETTE = Object.freeze({
  ground: '#f3efdc',
  paper: '#f6f1e4',
  demLow: '#dfe8d0',
  demMid: '#f0e6c8',
  demHigh: '#f7f4e6',
  forest: '#9fbe84',
  forestOpacity: 0.34,
  landcoverRock: '#d4d2cc',
  landcoverIce: '#eef5fb',
  residentialFill: '#ece4d2',
  parkOutline: '#4d824b',
  borderCountry: '#786248',
  hsDark: '#5b6673',
  hsMid: '#98a1ab',
  hsHighlight: '#fffdf4',
  hsOpacity: 0.62,
  // 4-belt elevation-adaptive day contour colors aligned with alptopo-relief-palette.js
  // 0–1200 m (warm olive/earth) -> 1200–1900 m (warm sienna/ochre) -> 1900–2700 m (mineral slate) -> 2700 m+ (glacier ice-blue)
  contourMinorValley: '#9e8f6b',
  contourMinor: '#a6824e',
  contourMinorRock: '#7c7e80',
  contourMinorIce: '#6c99bf',
  contourIndexValley: '#746442',
  contourIndex: '#7c592a',
  contourIndexRock: '#53565a',
  contourIndexIce: '#3b6d9a',
  contourLabelValley: '#635434',
  contourLabel: '#6b4b1f',
  contourLabelRock: '#45484d',
  contourLabelIce: '#2d5c86',
  contourLabelHaloValley: 'rgba(242, 240, 224, 0.90)',
  contourLabelHalo: 'rgba(246, 239, 222, 0.90)',
  contourLabelHaloRock: 'rgba(232, 231, 228, 0.90)',
  contourLabelHaloIce: 'rgba(242, 248, 254, 0.92)',
  contourNight: Object.freeze({
    minorValley: '#6b553b',
    minorLow: '#7d6040',
    minorRock: '#636d7c',
    minorIce: '#567ea3',
    indexValley: '#987952',
    indexLow: '#b08657',
    indexRock: '#8d99ab',
    indexIce: '#7faed9',
    labelValley: '#b5936a',
    labelLow: '#cca170',
    labelRock: '#aeb9c9',
    labelIce: '#a3c8eb',
    haloValley: 'rgba(16, 20, 22, 0.90)',
    haloLow: 'rgba(18, 21, 24, 0.90)',
    haloRock: 'rgba(16, 20, 27, 0.90)',
    haloIce: 'rgba(15, 22, 31, 0.92)'
  }),
  lakeFill: '#92c8eb',
  lakeIntermittentFill: '#a1d1ee',
  lakeOutline: '#3f84ba',
  wetlandWater: '#cfe0d4',
  riverMajor: '#2e82c4',
  riverMinor: '#3a8fd0',
  buildingFill: '#d6c7b4',
  buildingOutline: '#b8a58f',
  roadPrimaryFill: '#d99b38',
  roadPrimaryCasing: '#262626',
  roadSecondaryFill: '#ffffff',
  roadSecondaryCasing: '#303030',
  roadMinorFill: '#faf8f2',
  roadMinorCasing: '#4a4a4a',
  railCasing: '#353535',
  railDash: '#ffffff',
  trackDots: '#6b5a44',
  trackNight: Object.freeze({
    dots: '#9c8c72'
  }),
  trailCasing: '#3a2d14',
  trailHighlight: '#ffe531',
  trailCenter: '#111111',
  trailCenterOff: '#3a3e42',
  textCountry: '#5a4a38',
  textCity: '#14181e',
  textTown: '#1e252d',
  textVillage: '#263038',
  textHamlet: '#3c464f',
  textLocality: '#59462d',
  textPeak: '#3b1d0c',
  textPeakEle: '#542d16',
  textLake: '#0b4f8c',
  textRiver: '#0d5696',
  textStream: '#1565a8',
  textHut: '#5c260e',
  textPoi: '#222b33',
  textPoiLodging: '#1d5da0',
  textPoiFood: '#8a4414',
  textSegDist: '#c62828',
  textMountainRange: '#3e352d',
  haloLight: 'rgba(250, 247, 238, 0.90)',
  haloStrong: 'rgba(255, 253, 247, 0.94)',
  haloWater: 'rgba(238, 247, 253, 0.90)',
  haloSegDist: 'rgba(255, 255, 255, 0.94)',
  haloMountainRange: 'rgba(246, 243, 235, 0.78)'
});

export const ALPTOPO_NIGHT_PALETTE = Object.freeze({
  ...ALPTOPO_QGIS_PALETTE,
  ground: '#161c22',
  paper: '#1b222a',
  demLow: '#1d2722',
  demMid: '#282a24',
  demHigh: '#2f343c',
  forest: '#2b4232',
  forestOpacity: 0.36,
  landcoverRock: '#3b414a',
  landcoverIce: '#3d5166',
  residentialFill: '#2a2d33',
  parkOutline: '#497353',
  borderCountry: '#8f7d64',
  lakeFill: '#1d4466',
  lakeIntermittentFill: '#244b6d',
  lakeOutline: '#4e88b8',
  wetlandWater: '#213638',
  riverMajor: '#4a8ec4',
  riverMinor: '#3e7eb0',
  buildingFill: '#3b3938',
  buildingOutline: '#55514e',
  roadPrimaryFill: '#b57f2d',
  roadPrimaryCasing: '#0c0f14',
  roadSecondaryFill: '#7f8791',
  roadSecondaryCasing: '#12161c',
  roadMinorFill: '#646c76',
  roadMinorCasing: '#161b22',
  railCasing: '#12161c',
  railDash: '#8c949e',
  trackDots: '#9c8c72',
  trailCasing: '#14110b',
  trailHighlight: '#e8c83c',
  trailCenter: '#12151a',
  trailCenterOff: '#8e97a3',
  textCountry: '#b8aa96',
  textCity: '#eef2f6',
  textTown: '#dfe6ee',
  textVillage: '#d0d9e3',
  textHamlet: '#b4c0cc',
  textLocality: '#c4b196',
  textPeak: '#f4dcc2',
  textPeakEle: '#dfb992',
  textLake: '#8ac5f2',
  textRiver: '#7dbce9',
  textStream: '#6caee0',
  textHut: '#f2b88c',
  textPoi: '#d2dbe3',
  textPoiLodging: '#88beef',
  textPoiFood: '#e8aa78',
  textSegDist: '#ff7a72',
  textMountainRange: '#cbbda6',
  haloLight: 'rgba(14, 18, 24, 0.88)',
  haloStrong: 'rgba(11, 15, 20, 0.92)',
  haloWater: 'rgba(13, 21, 30, 0.88)',
  haloSegDist: 'rgba(14, 18, 24, 0.92)',
  haloMountainRange: 'rgba(14, 19, 24, 0.88)'
});

/**
 * Returns the complete frozen Alpska Topo cartography palette for 'day' or 'night'.
 */
export function resolveAlpTopoPalette(themeId = 'day') {
  return themeId === 'night' ? ALPTOPO_NIGHT_PALETTE : ALPTOPO_QGIS_PALETTE;
}

export const ALPTOPO_GLYPHS_REMOTE_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

export const ALPTOPO_GLYPH_FONTS = Object.freeze([
  'Noto Sans Regular',
  'Noto Sans Bold',
  'Noto Sans Italic'
]);

export const ALPTOPO_GLYPH_RANGES = Object.freeze([
  '0-255',
  '256-511'
]);

export function enumerateAlpTopoGlyphUrls(
  glyphsTpl = ALPTOPO_GLYPHS_REMOTE_URL,
  fonts = ALPTOPO_GLYPH_FONTS,
  ranges = ALPTOPO_GLYPH_RANGES
) {
  const out = [];
  for (let i = 0; i < fonts.length; i++) {
    const fEnc = encodeURIComponent(fonts[i]);
    for (let j = 0; j < ranges.length; j++) {
      out.push(
        String(glyphsTpl)
          .replace('{fontstack}', fEnc)
          .replace('{range}', ranges[j])
      );
    }
  }
  return out;
}

/**
 * Creates fresh MapLibre expression arrays shared across Alpska Topo style builders.
 */
export function createAlpTopoStyleExpressions(P = ALPTOPO_QGIS_PALETTE) {
  const nameExpr = [
    'coalesce',
    ['get', 'name:bs'],
    ['get', 'name:hr'],
    ['get', 'name:sr-Latn'],
    ['get', 'name:latin'],
    ['get', 'name'],
    ''
  ];
  const hasNameExpr = ['>', ['length', nameExpr], 0];
  const peakEleNum = ['to-number', ['get', 'ele'], -1];
  const peakLabelExpr = [
    'case',
    ['all', hasNameExpr, ['>', peakEleNum, 0]],
    [
      'format',
      nameExpr, { 'font-scale': 1.0, 'text-color': P.textPeak },
      '\n', {},
      ['concat', ['to-string', ['round', peakEleNum]], ' m'], { 'font-scale': 0.90, 'text-color': P.textPeakEle }
    ],
    hasNameExpr,
    nameExpr,
    ['>', peakEleNum, 0],
    ['concat', ['to-string', ['round', peakEleNum]], ' m'],
    ''
  ];

  const poiMajorClasses = [
    'alpine_hut', 'wilderness_hut', 'shelter', 'lean_to', 'basic_hut',
    'camp_site', 'caravan_site', 'campsite',
    'drinking_water', 'water_well', 'spring', 'fountain', 'water_tap',
    'viewpoint', 'waterfall', 'guidepost', 'route_marker', 'saddle', 'pass'
  ];
  const poiMedClasses = [
    'parking', 'fuel', 'restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'biergarten',
    'pharmacy', 'hospital', 'clinic', 'supermarket', 'grocery', 'convenience', 'bakery',
    'hotel', 'motel', 'hostel', 'guest_house', 'chalet', 'apartment', 'lodging',
    'place_of_worship', 'castle', 'ruins', 'monument', 'memorial', 'museum',
    'attraction', 'archaeological_site', 'fort', 'tower', 'cave_entrance', 'cave',
    'picnic_site', 'information', 'bus_stop'
  ];

  const poiIconExpr = [
    'match',
    ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
    'alpine_hut', 'at-poi-dom',
    ['wilderness_hut', 'shelter', 'lean_to', 'basic_hut'], 'at-poi-koliba',
    ['camp_site', 'caravan_site', 'campsite'], 'at-poi-kamp',
    'viewpoint', 'at-poi-vidikovac',
    ['spring', 'drinking_water', 'water_well', 'fountain', 'water_tap'], 'at-poi-izvor',
    'waterfall', 'at-poi-vodopad',
    ['guidepost', 'route_marker', 'information'], 'at-poi-putokaz',
    'parking', 'at-poi-parking',
    'fuel', 'at-poi-fuel',
    ['hospital', 'clinic', 'pharmacy'], 'at-poi-bolnica',
    ['hotel', 'motel', 'hostel', 'guest_house', 'chalet', 'apartment', 'lodging'], 'at-poi-smjestaj',
    ['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'biergarten'], 'at-poi-restoran',
    ['castle', 'ruins', 'monument', 'memorial', 'museum', 'attraction', 'place_of_worship', 'cave_entrance', 'cave', 'archaeological_site', 'fort', 'tower'], 'at-poi-znamenitost',
    ['supermarket', 'grocery', 'convenience', 'bakery'], 'at-poi-market',
    'at-poi-generic'
  ];

  const poiTextColorExpr = [
    'match',
    ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
    ['spring', 'drinking_water', 'water_well', 'fountain', 'water_tap', 'waterfall'], P.textLake,
    ['alpine_hut', 'wilderness_hut', 'shelter', 'lean_to', 'basic_hut'], P.textHut,
    ['hotel', 'motel', 'hostel', 'guest_house', 'chalet', 'apartment', 'lodging'], P.textPoiLodging || '#1d5da0',
    ['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'biergarten'], P.textPoiFood || '#8a4414',
    P.textPoi
  ];

  const trailFilter = [
    'any',
    ['==', ['get', 'class'], 'path'],
    ['in', ['get', 'subclass'], ['literal', ['path', 'footway', 'steps', 'bridleway', 'hiking', 'trail']]]
  ];

  const poiMajorSortKeyExpr = [
    'match',
    ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
    'alpine_hut', 10,
    ['spring', 'drinking_water', 'water_well', 'fountain', 'water_tap'], 14,
    ['wilderness_hut', 'shelter', 'lean_to', 'basic_hut'], 18,
    ['saddle', 'pass'], 22,
    ['viewpoint', 'waterfall'], 26,
    ['camp_site', 'caravan_site', 'campsite'], 32,
    ['guidepost', 'route_marker'], 40,
    50
  ];

  const poiMinorSortKeyExpr = [
    'match',
    ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
    ['hospital', 'clinic', 'pharmacy'], 60,
    ['parking', 'fuel'], 70,
    ['hotel', 'motel', 'hostel', 'guest_house', 'chalet', 'apartment', 'lodging'], 80,
    ['castle', 'ruins', 'monument', 'memorial', 'museum', 'attraction', 'cave_entrance', 'cave', 'fort', 'tower'], 85,
    ['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'biergarten', 'supermarket', 'grocery', 'convenience', 'bakery'], 95,
    110
  ];

  return {
    nameExpr,
    hasNameExpr,
    peakEleNum,
    peakLabelExpr,
    poiMajorClasses,
    poiMedClasses,
    poiIconExpr,
    poiTextColorExpr,
    trailFilter,
    poiMajorSortKeyExpr,
    poiMinorSortKeyExpr
  };
}
