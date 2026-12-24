// ViaPeak — Alpska Topo symbol label MapLibre layer specs (contours, roads, waterways, POIs, peaks, settlements)

import { buildAlpTopoContourLabelLayer } from './alptopo-style-contours.js';
import { buildAlpTopoWaterLabelLayers } from './alptopo-style-water.js';
import { buildAlpTopoMountainRangeLayers } from './alptopo-style-ranges.js';
import { buildAlpTopoMinorPoiLayers, buildAlpTopoMajorPoiLayers } from './alptopo-style-pois.js';
import { buildAlpTopoPeakLabelLayers } from './alptopo-style-peaks.js';
import { buildAlpTopoHamletLabelLayer, buildAlpTopoPlaceLabelLayers } from './alptopo-style-labels-places.js';

/**
 * Builds all Alpska Topo symbol & typography layers (sections 4a–4l) in strict terrain-first
 * collision order (MapLibre evaluates collisions top-of-stack first, so later layers win):
 * contours < seg-dist < waterways/lakes < localities < minor POIs < hamlets
 * < major alpine POIs (huts/shelters/springs) < peaks (tier3 < tier2 < tier1)
 * < villages < towns < cities < countries.
 */
export function buildAlpTopoLabelLayers({ P, atVis, exprs, themeId = 'day' }) {
  const {
    nameExpr,
    hasNameExpr,
    peakEleNum,
    peakLabelExpr,
    poiMajorClasses,
    poiMedClasses,
    poiIconExpr,
    poiTextColorExpr,
    poiMajorSortKeyExpr,
    poiMinorSortKeyExpr
  } = exprs;

  const haloLight = (P && P.haloLight) || 'rgba(250, 247, 238, 0.90)';
  const haloSegDist = (P && P.haloSegDist) || 'rgba(255, 255, 255, 0.94)';
  const textSegDist = (P && P.textSegDist) || '#c62828';

  return [
    // ==================== 4. ALPSKA TOPO LABELS (EXACT ZOOM TIERS + UPRIGHT NOTO SANS + SOFT HALOS) ====================
    // 4a) Index Contour Elevation Numbers (engraved, <= 500 m scale: Z_ML >= 12.5)
    buildAlpTopoContourLabelLayer({ P, atVis, themeId }),

    // 4a2) Junction-to-junction road & trail segment distance labels (red m/km text along trails/tracks, Z >= 13)
    {
      id: 'at-road-seg-dist',
      type: 'symbol',
      source: 'alptopo-seg-distances',
      minzoom: 13,
      layout: {
        visibility: atVis,
        'symbol-placement': 'line-center',
        'symbol-sort-key': ['coalesce', ['get', 'sortKey'], 50],
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10.5, 14.5, 11.5, 16, 12.5],
        'text-keep-upright': true,
        'text-rotation-alignment': 'map',
        'text-pitch-alignment': 'viewport',
        'text-max-angle': 35,
        'text-offset': [0, -0.75],
        'text-padding': 18
      },
      paint: {
        'text-color': textSegDist,
        'text-halo-color': haloSegDist,
        'text-halo-width': 1.8,
        'text-halo-blur': 0.5
      }
    },

    // 4b–4c) Hydrography v2 labels (streams < rivers < seas/oceans < lake points < lake centerlines)
    ...buildAlpTopoWaterLabelLayers({ atVis, exprs, themeId }),

    // 4c2) Global Atlas Curved Mountain Ranges (Tier 1 Z4–9.2, Tier 2 Z7.5–13.0; strictly below POIs, peaks & settlements)
    ...buildAlpTopoMountainRangeLayers({ P, atVis, themeId }),

    // 4d) Localities (Z_ML >= 13)
    {
      id: 'at-place-locality',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 13,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['locality', 'isolated_dwelling']]], hasNameExpr],
      layout: {
        visibility: atVis,
        'text-field': nameExpr,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 12.5, 14.5, 14.0, 16, 15.5],
        'text-max-width': 9,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 4
      },
      paint: {
        'text-color': P.textLocality,
        'text-halo-color': haloLight,
        'text-halo-width': 1.85,
        'text-halo-blur': 0.65
      }
    },

    // 4e) Secondary POIs (parking, restaurants, shops, hotels — strictly below major alpine POIs and peaks)
    ...buildAlpTopoMinorPoiLayers({
      P, atVis, nameExpr, poiMedClasses, poiIconExpr, poiTextColorExpr, poiMinorSortKeyExpr
    }),

    // 4g) Hamlets & Suburbs (placed below alpine huts/springs and peaks so mountain survival info wins)
    buildAlpTopoHamletLabelLayer({ P, atVis, nameExpr, hasNameExpr }),

    // 4f) Major Hiking POIs (huts, shelters, springs, passes, viewpoints, camps, guideposts)
    ...buildAlpTopoMajorPoiLayers({
      P, atVis, nameExpr, poiMajorClasses, poiIconExpr, poiTextColorExpr, poiMajorSortKeyExpr
    }),

    // 4h) Mountain Peaks (tiers 3 -> 2 -> 1)
    ...buildAlpTopoPeakLabelLayers({ P, atVis, hasNameExpr, peakEleNum, peakLabelExpr }),

    // 4i–4l) Villages, Towns, Cities, Countries
    ...buildAlpTopoPlaceLabelLayers({ P, atVis, nameExpr, hasNameExpr })
  ];
}
