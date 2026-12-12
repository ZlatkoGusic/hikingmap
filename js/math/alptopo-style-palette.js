// ViaPeak — Alpska Topo QGIS cartography palette, glyph constants & shared MapLibre expressions (zero imports)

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
  hsDark: '#5b6673',
  hsMid: '#98a1ab',
  hsHighlight: '#fffdf4',
  hsOpacity: 0.62,
  contourMinor: '#a6864c',
  contourIndex: '#785826',
  contourLabel: '#6d4f20',
  contourLabelHalo: 'rgba(248, 245, 236, 0.90)',
  contourMinorRock: '#7d7b76',
  contourIndexRock: '#504f4c',
  contourLabelRock: '#464542',
  contourLabelHaloRock: 'rgba(244, 244, 242, 0.90)',
  contourMinorIce: '#6897bf',
  contourIndexIce: '#386b99',
  contourLabelIce: '#2f5d87',
  contourLabelHaloIce: 'rgba(246, 250, 255, 0.92)',
  contourNight: Object.freeze({
    minorLow: '#6e5c3e',
    indexLow: '#9a8055',
    labelLow: '#b59c72',
    haloLow: 'rgba(18, 22, 26, 0.90)',
    minorRock: '#64686e',
    indexRock: '#8d9299',
    labelRock: '#adb2b8',
    haloRock: 'rgba(18, 22, 28, 0.90)',
    minorIce: '#52789a',
    indexIce: '#7ca9d1',
    labelIce: '#9ec4e6',
    haloIce: 'rgba(16, 22, 30, 0.92)'
  }),
  lakeFill: '#92c8eb',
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
  trackDots: '#6b5a44',
  trackNight: Object.freeze({
    dots: '#9c8c72'
  }),
  trailCasing: '#3a2d14',
  trailHighlight: '#ffe531',
  trailCenter: '#111111',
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
  textPoi: '#222b33'
});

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
      ['concat', ['to-string', ['round', peakEleNum]], ' m'], { 'font-scale': 0.92, 'text-color': P.textPeakEle }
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
    'wilderness_hut', 'at-poi-koliba',
    'shelter', 'at-poi-koliba',
    'lean_to', 'at-poi-koliba',
    'basic_hut', 'at-poi-koliba',
    'camp_site', 'at-poi-kamp',
    'caravan_site', 'at-poi-kamp',
    'campsite', 'at-poi-kamp',
    'viewpoint', 'at-poi-vidikovac',
    'spring', 'at-poi-izvor',
    'drinking_water', 'at-poi-izvor',
    'water_well', 'at-poi-izvor',
    'fountain', 'at-poi-izvor',
    'water_tap', 'at-poi-izvor',
    'waterfall', 'at-poi-vodopad',
    'guidepost', 'at-poi-putokaz',
    'route_marker', 'at-poi-putokaz',
    'information', 'at-poi-putokaz',
    'parking', 'at-poi-parking',
    'fuel', 'at-poi-fuel',
    'hospital', 'at-poi-bolnica',
    'clinic', 'at-poi-bolnica',
    'pharmacy', 'at-poi-bolnica',
    'hotel', 'at-poi-smjestaj',
    'motel', 'at-poi-smjestaj',
    'hostel', 'at-poi-smjestaj',
    'guest_house', 'at-poi-smjestaj',
    'chalet', 'at-poi-smjestaj',
    'apartment', 'at-poi-smjestaj',
    'lodging', 'at-poi-smjestaj',
    'restaurant', 'at-poi-restoran',
    'cafe', 'at-poi-restoran',
    'fast_food', 'at-poi-restoran',
    'bar', 'at-poi-restoran',
    'pub', 'at-poi-restoran',
    'biergarten', 'at-poi-restoran',
    'castle', 'at-poi-znamenitost',
    'ruins', 'at-poi-znamenitost',
    'monument', 'at-poi-znamenitost',
    'memorial', 'at-poi-znamenitost',
    'museum', 'at-poi-znamenitost',
    'attraction', 'at-poi-znamenitost',
    'place_of_worship', 'at-poi-znamenitost',
    'cave_entrance', 'at-poi-znamenitost',
    'cave', 'at-poi-znamenitost',
    'archaeological_site', 'at-poi-znamenitost',
    'fort', 'at-poi-znamenitost',
    'tower', 'at-poi-znamenitost',
    'supermarket', 'at-poi-market',
    'grocery', 'at-poi-market',
    'convenience', 'at-poi-market',
    'bakery', 'at-poi-market',
    'at-poi-generic'
  ];

  const poiTextColorExpr = [
    'match',
    ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
    ['spring', 'drinking_water', 'water_well', 'fountain', 'water_tap', 'waterfall'], P.textLake,
    ['alpine_hut', 'wilderness_hut', 'shelter', 'lean_to', 'basic_hut'], P.textHut,
    ['hotel', 'motel', 'hostel', 'guest_house', 'chalet', 'apartment', 'lodging'], '#1d5da0',
    ['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'biergarten'], '#8a4414',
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
    ['spring', 'drinking_water', 'water_well', 'fountain', 'water_tap'], 15,
    ['wilderness_hut', 'shelter', 'lean_to', 'basic_hut'], 20,
    ['viewpoint', 'waterfall'], 25,
    ['camp_site', 'caravan_site', 'campsite'], 30,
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
