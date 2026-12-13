// ViaPeak — Complete WebGL/GPU MapLibre GL JS style assembler for Alpska Topo & overlays

import { resolveAlpTopoPalette, createAlpTopoStyleExpressions } from './alptopo-style-palette.js';
import { buildAlpTopoStyleSources, buildBaseAndTerrainLayers } from './alptopo-style-base.js';
import { buildAlpTopoRoadLayers } from './alptopo-style-roads.js';
import { buildAlpTopoLabelLayers } from './alptopo-style-labels.js';
import { getTerrain3dSkySpec } from './terrain-3d.js';
export { getAlpTopoHikingTrailOpacities, getAlpTopoHikingTrailPaints } from './alptopo-style-trails.js';

/**
 * Builds Waymarked Trails raster overlay, interactive GeoJSON vector overlays
 * (routes, tracks, ruler, circles), and dedicated 2D/3D draped Radius tool layers.
 */
function buildOverlayAndRadiusLayers({ trailsOn }) {
  return [
    // ==================== 5. WAYMARKED HIKING TRAILS OVERLAY ====================
    {
      id: 'overlay-trails-layer',
      type: 'raster',
      source: 'overlay-trails',
      layout: { visibility: trailsOn ? 'visible' : 'none' },
      paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 }
    },

    // ==================== 6. INTERACTIVE VECTOR OVERLAYS (Routes, Tracks, Ruler, Circles) ====================
    {
      id: 'hike-ov-fill',
      type: 'fill',
      source: 'hike-overlays',
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: {
        'fill-color': ['coalesce', ['get', 'fillColor'], ['get', 'color'], '#3388ff'],
        'fill-opacity': ['coalesce', ['get', 'fillOpacity'], 0.2]
      }
    },
    {
      id: 'hike-ov-poly-outline',
      type: 'line',
      source: 'hike-overlays',
      filter: ['==', ['geometry-type'], 'Polygon'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], '#3388ff'],
        'line-width': ['coalesce', ['get', 'weight'], 2],
        'line-opacity': ['coalesce', ['get', 'opacity'], 0.9]
      }
    },
    {
      id: 'hike-ov-line-solid',
      type: 'line',
      source: 'hike-overlays',
      filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'dashed'], true]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], '#3388ff'],
        'line-width': ['coalesce', ['get', 'weight'], 3],
        'line-opacity': ['coalesce', ['get', 'opacity'], 0.95]
      }
    },
    {
      id: 'hike-ov-line-dashed',
      type: 'line',
      source: 'hike-overlays',
      filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'dashed'], true]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], '#3388ff'],
        'line-width': ['coalesce', ['get', 'weight'], 3],
        'line-opacity': ['coalesce', ['get', 'opacity'], 0.95],
        'line-dasharray': [2.2, 2.0]
      }
    },
    {
      id: 'hike-ov-circle',
      type: 'circle',
      source: 'hike-overlays',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': ['coalesce', ['get', 'radius'], 6],
        'circle-color': ['coalesce', ['get', 'fillColor'], ['get', 'color'], '#e8710a'],
        'circle-opacity': ['coalesce', ['get', 'fillOpacity'], 1],
        'circle-stroke-color': ['coalesce', ['get', 'color'], '#ffffff'],
        'circle-stroke-width': ['coalesce', ['get', 'weight'], 2],
        'circle-stroke-opacity': ['coalesce', ['get', 'opacity'], 1]
      }
    },

    // ==================== 7. DEDICATED GEODETIC RADIUS LAYERS (2D & 3D terrain draped) ====================
    {
      id: 'hike-radius-fill',
      type: 'fill',
      source: 'hike-radius',
      filter: ['==', ['get', 'kind'], 'outer'],
      paint: {
        'fill-color': '#f97316',
        'fill-opacity': 0.11
      }
    },
    {
      id: 'hike-radius-half',
      type: 'line',
      source: 'hike-radius',
      filter: ['==', ['get', 'kind'], 'half'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#f97316',
        'line-width': 1.4,
        'line-opacity': 0.65,
        'line-dasharray': [4, 4]
      }
    },
    {
      id: 'hike-radius-casing',
      type: 'line',
      source: 'hike-radius',
      filter: ['==', ['get', 'kind'], 'outer'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(12, 16, 14, 0.62)',
        'line-width': 4.6,
        'line-opacity': 0.85
      }
    },
    {
      id: 'hike-radius-line',
      type: 'line',
      source: 'hike-radius',
      filter: ['==', ['get', 'kind'], 'outer'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#f97316',
        'line-width': 2.5,
        'line-opacity': 0.96
      }
    },
    {
      id: 'hike-radius-spoke-casing',
      type: 'line',
      source: 'hike-radius',
      filter: ['==', ['get', 'kind'], 'spoke'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(20, 22, 24, 0.68)',
        'line-width': 5.0
      }
    },
    {
      id: 'hike-radius-spoke',
      type: 'line',
      source: 'hike-radius',
      filter: ['==', ['get', 'kind'], 'spoke'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#f97316',
        'line-width': 2.6
      }
    },
    {
      id: 'hike-radius-points',
      type: 'circle',
      source: 'hike-radius',
      filter: ['in', ['get', 'kind'], ['literal', ['center', 'edge']]],
      paint: {
        'circle-radius': ['match', ['get', 'kind'], 'center', 6, 5.5],
        'circle-color': ['match', ['get', 'kind'], 'center', '#1a73e8', '#f97316'],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2.2
      }
    }
  ];
}

/**
 * Builds the complete WebGL/GPU MapLibre GL JS style specification for ViaPeak,
 * embedding the Alpska Topo cartography palette, existing zoom-tier
 * visibility thresholds (Z_ML = Z_L - 1), upright Noto Sans labels, raster base layers,
 * clean offline vector base layer, Waymarked hiking trails overlay, and interactive
 * GeoJSON vector overlay layers (routes, tracks, ruler, markers).
 */
export function buildAlpTopoMapLibreStyle(opts = {}) {
  const themeId = opts.themeId || 'day';
  const P = resolveAlpTopoPalette(themeId);
  const vecTilesUrl = opts.vecTilesUrl || 'alptopo-vec://{z}/{x}/{y}';
  const demTilesUrl = opts.demTilesUrl || 'alptopo-dem://{z}/{x}/{y}';
  const terrainDemTilesUrl = opts.terrainDemTilesUrl || demTilesUrl;
  const defaultReliefUrl = themeId === 'night'
    ? 'alptopo-relief://{z}/{x}/{y}?theme=night'
    : 'alptopo-relief://{z}/{x}/{y}';
  const reliefTilesUrl = opts.reliefTilesUrl || defaultReliefUrl;
  const contourTilesUrl = opts.contourTilesUrl || 'alptopo-contour://{z}/{x}/{y}';
  const glyphsUrl = opts.glyphsUrl || 'alptopo-glyph://{fontstack}/{range}.pbf';
  const activeBase = opts.activeBase || 'topo';
  const trailsOn = !!opts.trailsOn;
  const hikingTrailsHighlight = !!opts.hikingTrailsHighlight;

  const vis = (baseId) => (activeBase === baseId ? 'visible' : 'none');
  const atVis = vis('alptopo');
  const vecVis = vis('vec');
  const exprs = createAlpTopoStyleExpressions(P);

  const sources = buildAlpTopoStyleSources({
    vecTilesUrl,
    demTilesUrl,
    terrainDemTilesUrl,
    reliefTilesUrl,
    contourTilesUrl
  });

  const layers = [
    ...buildBaseAndTerrainLayers({ P, vis, vecVis, atVis, nameExpr: exprs.nameExpr, themeId }),
    ...buildAlpTopoRoadLayers({ P, atVis, trailFilter: exprs.trailFilter, hikingTrailsHighlight, themeId }),
    ...buildAlpTopoLabelLayers({ P, atVis, exprs, themeId }),
    ...buildOverlayAndRadiusLayers({ trailsOn })
  ];

  return {
    version: 8,
    name: 'ViaPeak — Alpska Topo GPU',
    glyphs: glyphsUrl,
    sky: getTerrain3dSkySpec(themeId),
    sources,
    layers
  };
}
