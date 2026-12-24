// ViaPeak — Alpska Topo settlement MapLibre symbol layers (hamlets, villages, towns, cities, countries) (zero imports)

/**
 * Builds the hamlet, suburb & neighbourhood label layer (`at-place-hamlet`) with contrasting halo.
 * Placed below major alpine POIs and peaks so huts, springs, and summits win collisions.
 */
export function buildAlpTopoHamletLabelLayer({ P, atVis, nameExpr, hasNameExpr }) {
  const haloLight = (P && P.haloLight) || 'rgba(250, 247, 238, 0.90)';
  return {
    id: 'at-place-hamlet',
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'place',
    minzoom: 10,
    filter: ['all', ['in', ['get', 'class'], ['literal', ['hamlet', 'suburb', 'neighbourhood']]], hasNameExpr],
    layout: {
      visibility: atVis,
      'symbol-sort-key': ['+', 400, ['to-number', ['get', 'rank'], 70]],
      'icon-image': 'at-hamlet-dot',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.85, 15, 1.05],
      'icon-rotation-alignment': 'viewport',
      'icon-pitch-alignment': 'viewport',
      'text-field': nameExpr,
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 10, 12.5, 13, 14.5, 16, 16.5],
      'text-offset': [0, 0.72],
      'text-anchor': 'top',
      'text-max-width': 9,
      'text-rotation-alignment': 'viewport',
      'text-pitch-alignment': 'viewport',
      'text-padding': 4
    },
    paint: {
      'text-color': P.textHamlet,
      'text-halo-color': haloLight,
      'text-halo-width': 1.85,
      'text-halo-blur': 0.65
    }
  };
}

/**
 * Builds Alpska Topo symbol layers for villages, towns (z7.5–z8+ zoom-out visibility),
 * cities, and countries with strict sort-key hierarchy (city < town < peak < village < hamlet),
 * moderate text-padding (3–4 px), enlarged dynamic typography (+20%), and strong halos (1.9–2.1 px).
 */
export function buildAlpTopoPlaceLabelLayers({ P, atVis, nameExpr, hasNameExpr }) {
  const haloLight = (P && P.haloLight) || 'rgba(250, 247, 238, 0.90)';
  const haloStrong = (P && P.haloStrong) || 'rgba(255, 253, 247, 0.94)';

  return [
    // 4i) Villages (Z >= 9.5, sort-key band 300..399)
    {
      id: 'at-place-village',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 9.5,
      filter: ['all', ['==', ['get', 'class'], 'village'], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['+', 300, ['to-number', ['get', 'rank'], 50]],
        'icon-image': 'at-village-dot',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 9.5, 0.85, 14, 1.1],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 12.5, 13, 14.5, 16, 16.5],
        'text-offset': [0, 0.78],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 4
      },
      paint: {
        'text-color': P.textVillage,
        'text-halo-color': haloStrong,
        'text-halo-width': 1.9,
        'text-halo-blur': 0.7
      }
    },

    // 4j) Towns (major rank <= 8 from Z7.5; smaller towns like Vitez/Busovača/Jablanica from Z8.0)
    {
      id: 'at-place-town-all',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 8,
      filter: ['all', ['==', ['get', 'class'], 'town'], ['>', ['to-number', ['get', 'rank'], 50], 8], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['+', 30, ['to-number', ['get', 'rank'], 20]],
        'icon-image': 'at-town-dot',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.85, 14, 1.15],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 8, 12.5, 10, 15.0, 14, 18.0, 17, 19.5],
        'text-offset': [0, 0.85],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 3
      },
      paint: {
        'text-color': P.textTown,
        'text-halo-color': haloStrong,
        'text-halo-width': 2.0,
        'text-halo-blur': 0.75
      }
    },
    {
      id: 'at-place-town-major',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 7.5,
      filter: ['all', ['==', ['get', 'class'], 'town'], ['<=', ['to-number', ['get', 'rank'], 50], 8], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['+', 20, ['to-number', ['get', 'rank'], 8]],
        'icon-image': 'at-town-dot',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 7.5, 0.86, 13, 1.14],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 7.5, 12.5, 10, 15.0, 14, 18.0, 17, 19.5],
        'text-offset': [0, 0.85],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 3
      },
      paint: {
        'text-color': P.textTown,
        'text-halo-color': haloStrong,
        'text-halo-width': 2.0,
        'text-halo-blur': 0.75
      }
    },

    // 4k) Cities (highest settlement priority at every zoom, sort-key band 1..15)
    {
      id: 'at-place-city',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 4,
      filter: ['all', ['==', ['get', 'class'], 'city'], hasNameExpr],
      layout: {
        visibility: atVis,
        'symbol-sort-key': ['to-number', ['get', 'rank'], 5],
        'icon-image': 'at-city-dot',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.85, 10, 1.08, 15, 1.24],
        'icon-rotation-alignment': 'viewport',
        'icon-pitch-alignment': 'viewport',
        'text-field': nameExpr,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 13.0, 10, 17.0, 14, 20.0, 17, 22.0],
        'text-offset': [0, 0.92],
        'text-anchor': 'top',
        'text-max-width': 10,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 3
      },
      paint: {
        'text-color': P.textCity,
        'text-halo-color': haloStrong,
        'text-halo-width': 2.1,
        'text-halo-blur': 0.8
      }
    },

    // 4l) Countries (>= 20 km scale: Z_ML <= 8.5)
    {
      id: 'at-place-country',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 2,
      maxzoom: 8.5,
      filter: ['all', ['==', ['get', 'class'], 'country'], hasNameExpr],
      layout: {
        visibility: atVis,
        'text-field': ['upcase', nameExpr],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 14.5, 6, 16.5, 8, 18.0],
        'text-letter-spacing': 0.14,
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 16
      },
      paint: {
        'text-color': P.textCountry,
        'text-halo-color': haloLight,
        'text-halo-width': 2.0,
        'text-halo-blur': 0.8
      }
    }
  ];
}
