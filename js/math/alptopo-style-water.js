// ViaPeak — Alpska Topo Hydrography v2 (Day & Night palette, seam-free water geometry & atlas water labels)

export const ALPTOPO_WATER_PALETTE = Object.freeze({
  day: Object.freeze({
    lakeFill: '#9ccce8',
    reservoirFill: '#9ccce8',
    lakeIntermittentFill: '#c7e2f2',
    riverMajor: '#5ea6d6',
    riverMinor: '#6bb0dc',
    riverIntermittent: '#6faad2',
    waterwayTunnel: '#7d9cb3',
    textLake: '#1b4d75',
    textSea: '#255c87',
    textRiver: '#1e5885',
    textStream: '#2b6b99',
    haloLake: 'rgba(218, 237, 250, 0.88)',
    haloSea: 'rgba(186, 221, 244, 0.78)',
    haloRiver: 'rgba(235, 245, 252, 0.90)'
  }),
  night: Object.freeze({
    lakeFill: '#183b59',
    reservoirFill: '#183b59',
    lakeIntermittentFill: '#1f364b',
    riverMajor: '#3b79a8',
    riverMinor: '#336b96',
    riverIntermittent: '#3b6d94',
    waterwayTunnel: '#47647d',
    textLake: '#8ec7f2',
    textSea: '#7bb6e3',
    textRiver: '#7cbbe8',
    textStream: '#6aa9d9',
    haloLake: 'rgba(14, 30, 46, 0.88)',
    haloSea: 'rgba(13, 27, 42, 0.82)',
    haloRiver: 'rgba(14, 24, 34, 0.90)'
  })
});

export const ALPTOPO_WATER_GEOMETRY_LAYER_IDS = Object.freeze([
  'at-waterway-tunnel',
  'at-waterway-stream-intermittent',
  'at-waterway-stream',
  'at-waterway-river-intermittent',
  'at-waterway-river',
  'at-landuse-water-basin',
  'at-water-intermittent-fill',
  'at-water-fill',
  'at-waterway-bridge'
]);

export const ALPTOPO_WATER_LABEL_LAYER_IDS = Object.freeze([
  'at-waterway-stream-label',
  'at-waterway-river-label',
  'at-water-sea-label',
  'at-water-label-point',
  'at-water-label'
]);

/**
 * Resolves the frozen Alpska Topo Hydrography v2 palette for 'day' or 'night'.
 */
export function resolveAlpTopoWaterPalette(themeId = 'day') {
  return themeId === 'night' ? ALPTOPO_WATER_PALETTE.night : ALPTOPO_WATER_PALETTE.day;
}

function makeWaterwayLine(id, minzoom, filter, atVis, cap, paint) {
  return {
    id,
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'waterway',
    minzoom,
    filter,
    layout: { visibility: atVis, 'line-cap': cap, 'line-join': 'round' },
    paint
  };
}

function makeWaterFill(id, sourceLayer, filter, atVis, fillColor) {
  return {
    id,
    type: 'fill',
    source: 'openmaptiles',
    'source-layer': sourceLayer,
    filter,
    layout: { visibility: atVis },
    paint: { 'fill-color': fillColor, 'fill-opacity': 1 }
  };
}

function makeWaterSymbol(id, sourceLayer, minzoom, maxzoom, filter, layout, paint) {
  const layer = {
    id,
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': sourceLayer,
    minzoom,
    filter,
    layout,
    paint
  };
  if (maxzoom !== undefined) layer.maxzoom = maxzoom;
  return layer;
}

/**
 * Builds Hydrography v2 geometry layers in strict terrain-masking order:
 * waterways (tunnels, streams, rivers — permanent & dashed intermittent) sit BELOW
 * opaque water polygons (reservoirs, intermittent lakes, permanent lakes/rivers/seas)
 * so submerged centerlines inside lakes and wide rivers vanish cleanly without tile seams.
 */
export function buildAlpTopoWaterLayers({ atVis, themeId = 'day' }) {
  const W = resolveAlpTopoWaterPalette(themeId);
  const notBacevo = [['!=', ['get', 'id'], 1223774057], ['!=', ['id'], 1223774057]];
  const surface = [['!=', ['get', 'brunnel'], 'tunnel'], ['!=', ['get', 'brunnel'], 'bridge']];
  const minorClasses = ['in', ['get', 'class'], ['literal', ['stream', 'ditch', 'drain']]];
  const majorClasses = ['in', ['get', 'class'], ['literal', ['river', 'canal']]];

  const minorWidth = [
    'interpolate', ['linear'], ['zoom'],
    11.5, ['match', ['get', 'class'], 'stream', 0.65, 0.5],
    14, ['match', ['get', 'class'], 'stream', 1.25, 0.95],
    16, ['match', ['get', 'class'], 'stream', 1.85, 1.35]
  ];
  const majorWidth = [
    'interpolate', ['linear'], ['zoom'],
    7.5, ['match', ['get', 'class'], 'river', 0.75, 0.55],
    11, ['match', ['get', 'class'], 'river', 1.45, 1.05],
    14, ['match', ['get', 'class'], 'river', 2.45, 1.8],
    16, ['match', ['get', 'class'], 'river', 3.4, 2.5]
  ];

  return [
    makeWaterwayLine('at-waterway-tunnel', 12, ['==', ['get', 'brunnel'], 'tunnel'], atVis, 'butt', {
      'line-color': W.waterwayTunnel,
      'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.7, 15, 1.35],
      'line-opacity': 0.42,
      'line-dasharray': [3, 2.6]
    }),
    makeWaterwayLine('at-waterway-stream-intermittent', 11.8, ['all', minorClasses, ['==', ['get', 'intermittent'], 1], ...surface], atVis, 'butt', {
      'line-color': W.riverIntermittent, 'line-width': minorWidth, 'line-opacity': 0.85, 'line-dasharray': [3.2, 2.4]
    }),
    makeWaterwayLine('at-waterway-stream', 11.5, ['all', minorClasses, ['!=', ['get', 'intermittent'], 1], ...surface], atVis, 'round', {
      'line-color': W.riverMinor, 'line-width': minorWidth
    }),
    makeWaterwayLine('at-waterway-river-intermittent', 8.5, ['all', majorClasses, ['==', ['get', 'intermittent'], 1], ...surface], atVis, 'butt', {
      'line-color': W.riverIntermittent, 'line-width': majorWidth, 'line-opacity': 0.88, 'line-dasharray': [4.2, 2.8]
    }),
    makeWaterwayLine('at-waterway-river', 7.5, ['all', majorClasses, ['!=', ['get', 'intermittent'], 1], ...surface], atVis, 'round', {
      'line-color': W.riverMajor, 'line-width': majorWidth
    }),
    makeWaterFill('at-landuse-water-basin', 'landuse', ['==', ['get', 'class'], 'reservoir'], atVis, W.reservoirFill),
    makeWaterFill('at-water-intermittent-fill', 'water', ['all', ['==', ['get', 'intermittent'], 1], ...notBacevo], atVis, W.lakeIntermittentFill),
    makeWaterFill('at-water-fill', 'water', ['all', ['!=', ['get', 'intermittent'], 1], ...notBacevo], atVis, W.lakeFill),
    makeWaterwayLine('at-waterway-bridge', 12.5, ['==', ['get', 'brunnel'], 'bridge'], atVis, 'butt', {
      'line-color': W.riverMajor, 'line-width': ['interpolate', ['linear'], ['zoom'], 12.5, 1.3, 15.5, 2.4]
    })
  ];
}

/**
 * Builds Hydrography v2 italic typography layers using strictly offline Noto Sans Italic:
 * streams < rivers < seas/oceans (uppercase wide-spaced, fades out Z10-Z11.5)
 * < lake points < lake centerlines (OpenFreeMap LineString water_name via line-center).
 */
export function buildAlpTopoWaterLabelLayers({ atVis, exprs, themeId = 'day' }) {
  const W = resolveAlpTopoWaterPalette(themeId);
  const { nameExpr, hasNameExpr } = exprs;
  const seaNameExpr = ['coalesce', ['get', 'name:en'], ['get', 'name_int'], ['get', 'name:latin'], ['get', 'name'], ''];
  const hasSeaNameExpr = ['>', ['length', seaNameExpr], 0];
  const italic = ['Noto Sans Italic'];
  const isLakeBody = [['!', ['in', ['get', 'class'], ['literal', ['ocean', 'sea']]]], hasNameExpr, ['!=', nameExpr, 'Bačevo']];

  return [
    makeWaterSymbol('at-waterway-stream-label', 'waterway', 12.6, undefined,
      ['all', ['==', ['get', 'class'], 'stream'], ['!=', ['get', 'brunnel'], 'tunnel'], hasNameExpr],
      {
        visibility: atVis, 'symbol-placement': 'line', 'symbol-spacing': 420,
        'text-field': nameExpr, 'text-font': italic,
        'text-size': ['interpolate', ['linear'], ['zoom'], 12.6, 9.6, 15, 10.8],
        'text-keep-upright': true, 'text-max-angle': 28, 'text-padding': 14
      },
      { 'text-color': W.textStream, 'text-halo-color': W.haloRiver, 'text-halo-width': 1.5, 'text-halo-blur': 1.0 }
    ),
    makeWaterSymbol('at-waterway-river-label', 'waterway', 10.5, undefined,
      ['all', ['==', ['get', 'class'], 'river'], ['!=', ['get', 'brunnel'], 'tunnel'], hasNameExpr],
      {
        visibility: atVis, 'symbol-placement': 'line', 'symbol-spacing': 450,
        'text-field': nameExpr, 'text-font': italic,
        'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 10.4, 13, 11.5, 16, 12.8],
        'text-keep-upright': true, 'text-max-angle': 28, 'text-padding': 14
      },
      { 'text-color': W.textRiver, 'text-halo-color': W.haloRiver, 'text-halo-width': 1.6, 'text-halo-blur': 1.1 }
    ),
    makeWaterSymbol('at-water-sea-label', 'water_name', 3, 12,
      ['all', ['in', ['get', 'class'], ['literal', ['ocean', 'sea']]], hasSeaNameExpr],
      {
        visibility: atVis, 'symbol-placement': 'point', 'text-field': seaNameExpr,
        'text-font': italic, 'text-transform': 'uppercase',
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11.5, 6, 14.0, 9, 16.0],
        'text-letter-spacing': ['interpolate', ['linear'], ['zoom'], 3, 0.22, 6, 0.28, 9, 0.36],
        'text-max-width': 7, 'text-justify': 'center',
        'text-variable-anchor': ['center', 'bottom', 'top', 'right', 'left'],
        'text-radial-offset': 0.5,
        'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'text-padding': 8
      },
      {
        'text-color': W.textSea,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0.84, 5, 0.92, 9.5, 0.82, 11.5, 0],
        'text-halo-color': W.haloSea, 'text-halo-width': 2.0, 'text-halo-blur': 1.4
      }
    ),
    makeWaterSymbol('at-water-label-point', 'water_name', 8.5, undefined,
      ['all', ['==', ['geometry-type'], 'Point'], ...isLakeBody],
      {
        visibility: atVis, 'symbol-placement': 'point', 'text-field': nameExpr, 'text-font': italic,
        'text-size': ['interpolate', ['linear'], ['zoom'], 8.5, 10.8, 12, 12.6, 15, 14.4],
        'text-letter-spacing': 0.04, 'text-max-width': 8, 'text-justify': 'center',
        'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'text-padding': 10
      },
      { 'text-color': W.textLake, 'text-halo-color': W.haloLake, 'text-halo-width': 1.8, 'text-halo-blur': 1.2 }
    ),
    makeWaterSymbol('at-water-label', 'water_name', 7.5, undefined,
      ['all', ['==', ['geometry-type'], 'LineString'], ...isLakeBody],
      {
        visibility: atVis, 'symbol-placement': 'line', 'symbol-spacing': 380,
        'text-field': nameExpr, 'text-font': italic,
        'text-size': ['interpolate', ['linear'], ['zoom'], 7.5, 11.0, 10, 12.6, 12.5, 13.8, 15, 15.0],
        'text-letter-spacing': 0.08, 'text-keep-upright': true, 'text-max-angle': 45, 'text-padding': 10
      },
      { 'text-color': W.textLake, 'text-halo-color': W.haloLake, 'text-halo-width': 1.8, 'text-halo-blur': 1.2 }
    )
  ];
}
