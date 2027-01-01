// ViaPeak — Pure ESM barrel for math, routing, cartography & UI state (globalThis.HikeMath)
// Re-exports all js/math/* modules (e.g. calcRouteEtaMs, buildAlpTopoMapLibreStyle, 3D terrain, horizon, offline).

import * as constants from './js/math/constants.js';
import * as geo from './js/math/geo.js';
import * as compass from './js/math/compass.js';
import * as protractor from './js/math/protractor.js';
import * as weather from './js/math/weather.js';
import * as weatherSearch from './js/math/weather-search.js';
import * as searchParse from './js/math/search-parse.js';
import * as searchRank from './js/math/search-rank.js';
import * as travelPlaceParse from './js/math/travel-place-parse.js';
import * as travelPlaceMath from './js/math/travel-place-math.js';
import * as routeCore from './js/math/route-core.js';
import * as routeRouting from './js/math/route-routing.js';
import * as routeRank from './js/math/route-rank.js';
import * as routeHybrid from './js/math/route-hybrid.js';
import * as routeGeometry from './js/math/route-geometry.js';
import * as routeElevation from './js/math/route-elevation.js';
import * as roundabout from './js/math/roundabout.js';
import * as turnsParse from './js/math/turns-parse.js';
import * as turnsOsrm from './js/math/turns-osrm.js';
import * as turnsFallback from './js/math/turns-fallback.js';
import * as turnsNav from './js/math/turns-nav.js';
import * as navGuard from './js/math/nav-guard.js';
import * as carSnap from './js/math/car-snap.js';
import * as carMotion from './js/math/car-motion.js';
import * as carZoom from './js/math/car-zoom.js';
import * as mvtPeaks from './js/math/mvt-peaks.js';
import * as mvtDecoder from './js/math/mvt-decoder.js';
import * as mvtDetail from './js/math/mvt-detail.js';
import * as roadLabels from './js/math/road-labels.js';
import * as offlineCatalog from './js/math/offline-catalog.js';
import * as offlineCatalogI18n from './js/math/offline-catalog-i18n.js';
import * as offlineTiles from './js/math/offline-tiles.js';
import * as offlineCache from './js/math/offline-cache.js';
import * as tileFetch from './js/math/tile-fetch.js';
import * as tileRecovery from './js/math/tile-recovery.js';
import * as horizonCatalog from './js/math/horizon-catalog.js';
import * as horizonProfile from './js/math/horizon-profile.js';
import * as horizonLos from './js/math/horizon-los.js';
import * as horizonRenderMath from './js/math/horizon-render-math.js';
import * as horizonTargets from './js/math/horizon-targets.js';
import * as horizonLayout from './js/math/horizon-layout.js';
import * as alptopoReliefPalette from './js/math/alptopo-relief-palette.js';
import * as alptopoRelief from './js/math/alptopo-relief.js';
import * as alptopoContours from './js/math/alptopo-contours.js';
import * as alptopoClassify from './js/math/alptopo-classify.js';
import * as alptopoLabels from './js/math/alptopo-labels.js';
import * as alptopoStylePalette from './js/math/alptopo-style-palette.js';
import * as alptopoRangesWorld from './js/math/alptopo-ranges-world.js';
import * as alptopoRangesEurope from './js/math/alptopo-ranges-europe.js';
import * as alptopoRangesGlobal from './js/math/alptopo-ranges-global.js';
import * as alptopoStyleRanges from './js/math/alptopo-style-ranges.js';
import * as alptopoStyleWater from './js/math/alptopo-style-water.js';
import * as alptopoStyle from './js/math/alptopo-style.js';
import * as terrain3d from './js/math/terrain-3d.js';
import * as terrain3dCamera from './js/math/terrain-3d-camera.js';
import * as uiState from './js/math/ui-state.js';
import * as uiControls from './js/math/ui-controls.js';
import * as mapViewport from './js/math/map-viewport.js';
import * as demTerrain from './js/math/dem-terrain.js';
import * as solarHorizon from './js/math/solar-horizon.js';
import * as bearingCalc from './js/math/bearing-calc.js';
import * as bearingOverlayMath from './js/math/bearing-overlay-math.js';
import * as measureCalc from './js/math/measure-calc.js';
import * as radiusCalc from './js/math/radius-calc.js';
import * as markerPresets from './js/math/marker-presets.js';
import * as markerModel from './js/math/marker-model.js';
import * as markerGpx from './js/math/marker-gpx.js';
import * as routePlanModel from './js/math/route-plan-model.js';
import * as routePlanCalc from './js/math/route-plan-calc.js';
import * as routePlanGpx from './js/math/route-plan-gpx.js';
import * as pointInfoPresent from './js/math/point-info-present.js';
import * as bearingPresent from './js/math/bearing-present.js';
import * as routeProfileGeom from './js/math/route-profile-geom.js';
import * as radiusPresent from './js/math/radius-present.js';
import * as radiusSample from './js/math/radius-sample.js';
import * as measurePresent from './js/math/measure-present.js';
import * as returnZoneModel from './js/math/return-zone-model.js';
import * as returnZoneIso from './js/math/return-zone-iso.js';
import * as returnZoneGrid from './js/math/return-zone-grid.js';
import * as returnZoneContour from './js/math/return-zone-contour.js';
import * as returnZonePresent from './js/math/return-zone-present.js';
import * as navAlertAndDedupe from './js/math/nav-alert-and-dedupe.js';
import * as offlineLocation from './js/math/offline-location.js';
import * as pngDecode from './js/math/png-decode.js';
import * as mapPerf from './js/math/map-perf.js';
import * as entitlementsMath from './js/math/entitlements-math.js';
import * as i18nMath from './js/math/i18n-math.js';
import * as toolsI18nEn from './js/math/tools-i18n-en.js';
import * as toolsI18nBs from './js/math/tools-i18n-bs.js';
import * as toolsI18n from './js/math/tools-i18n.js';

const api = {
  ...constants, ...geo, ...compass, ...protractor,
  ...weather, ...weatherSearch, ...searchParse, ...searchRank, ...travelPlaceParse, ...travelPlaceMath,
  ...routeCore, ...routeRouting, ...routeRank, ...routeHybrid, ...routeGeometry, ...routeElevation, ...roundabout, ...turnsParse, ...turnsOsrm, ...turnsFallback, ...turnsNav, ...navGuard,
  ...carSnap, ...carMotion, ...carZoom, ...mvtPeaks, ...mvtDecoder, ...mvtDetail, ...roadLabels,
  ...offlineCatalog, ...offlineCatalogI18n, ...offlineTiles, ...offlineCache, ...tileFetch, ...tileRecovery,
  ...horizonCatalog, ...horizonProfile, ...horizonLos, ...horizonRenderMath, ...horizonTargets, ...horizonLayout,
  ...alptopoReliefPalette, ...alptopoRelief, ...alptopoContours, ...alptopoClassify, ...alptopoLabels,
  ...alptopoStylePalette, ...alptopoRangesWorld, ...alptopoRangesEurope, ...alptopoRangesGlobal, ...alptopoStyleRanges, ...alptopoStyleWater,
  ...alptopoStyle, ...terrain3d, ...terrain3dCamera, ...uiState, ...uiControls, ...mapViewport,
  ...demTerrain, ...solarHorizon, ...bearingCalc, ...bearingOverlayMath, ...measureCalc, ...radiusCalc, ...markerPresets, ...markerModel, ...markerGpx,
  ...routePlanModel, ...routePlanCalc, ...routePlanGpx, ...pointInfoPresent, ...bearingPresent, ...routeProfileGeom, ...radiusPresent, ...radiusSample, ...measurePresent,
  ...returnZoneModel, ...returnZoneIso, ...returnZoneGrid, ...returnZoneContour, ...returnZonePresent, ...navAlertAndDedupe, ...offlineLocation, ...pngDecode, ...mapPerf, ...entitlementsMath, ...i18nMath, ...toolsI18nEn, ...toolsI18nBs, ...toolsI18n
};

if (typeof globalThis !== 'undefined') {
  globalThis.HikeMath = api;
}

export * from './js/math/constants.js';
export * from './js/math/geo.js';
export * from './js/math/compass.js';
export * from './js/math/protractor.js';
export * from './js/math/weather.js';
export * from './js/math/weather-search.js';
export * from './js/math/search-parse.js';
export * from './js/math/search-rank.js';
export * from './js/math/travel-place-parse.js';
export * from './js/math/travel-place-math.js';
export * from './js/math/route-core.js';
export * from './js/math/route-routing.js';
export * from './js/math/route-rank.js';
export * from './js/math/route-hybrid.js';
export * from './js/math/route-geometry.js';
export * from './js/math/route-elevation.js';
export * from './js/math/roundabout.js';
export * from './js/math/turns-parse.js';
export * from './js/math/turns-osrm.js';
export * from './js/math/turns-fallback.js';
export * from './js/math/turns-nav.js';
export * from './js/math/nav-guard.js';
export * from './js/math/car-snap.js';
export * from './js/math/car-motion.js';
export * from './js/math/car-zoom.js';
export * from './js/math/mvt-peaks.js';
export * from './js/math/mvt-decoder.js';
export * from './js/math/mvt-detail.js';
export * from './js/math/road-labels.js';
export * from './js/math/offline-catalog.js';
export * from './js/math/offline-catalog-i18n.js';
export * from './js/math/offline-tiles.js';
export * from './js/math/offline-cache.js';
export * from './js/math/tile-fetch.js';
export * from './js/math/tile-recovery.js';
export * from './js/math/horizon-catalog.js';
export * from './js/math/horizon-profile.js';
export * from './js/math/horizon-los.js';
export * from './js/math/horizon-render-math.js';
export * from './js/math/horizon-targets.js';
export * from './js/math/horizon-layout.js';
export * from './js/math/alptopo-relief-palette.js';
export * from './js/math/alptopo-relief.js';
export * from './js/math/alptopo-contours.js';
export * from './js/math/alptopo-classify.js';
export * from './js/math/alptopo-labels.js';
export * from './js/math/alptopo-style-palette.js';
export * from './js/math/alptopo-ranges-world.js';
export * from './js/math/alptopo-ranges-europe.js';
export * from './js/math/alptopo-ranges-global.js';
export * from './js/math/alptopo-style-ranges.js';
export * from './js/math/alptopo-style-water.js';
export * from './js/math/alptopo-style.js';
export * from './js/math/terrain-3d.js';
export * from './js/math/terrain-3d-camera.js';
export * from './js/math/ui-state.js';
export * from './js/math/ui-controls.js';
export * from './js/math/map-viewport.js';
export * from './js/math/dem-terrain.js';
export * from './js/math/solar-horizon.js';
export * from './js/math/bearing-calc.js';
export * from './js/math/bearing-overlay-math.js';
export * from './js/math/measure-calc.js';
export * from './js/math/radius-calc.js';
export * from './js/math/marker-presets.js';
export * from './js/math/marker-model.js';
export * from './js/math/marker-gpx.js';
export * from './js/math/route-plan-model.js';
export * from './js/math/route-plan-calc.js';
export * from './js/math/route-plan-gpx.js';
export * from './js/math/point-info-present.js';
export * from './js/math/bearing-present.js';
export * from './js/math/route-profile-geom.js';
export * from './js/math/radius-present.js';
export * from './js/math/radius-sample.js';
export * from './js/math/measure-present.js';
export * from './js/math/return-zone-model.js';
export * from './js/math/return-zone-iso.js';
export * from './js/math/return-zone-grid.js';
export * from './js/math/return-zone-contour.js';
export * from './js/math/return-zone-present.js';
export * from './js/math/nav-alert-and-dedupe.js';
export * from './js/math/offline-location.js';
export * from './js/math/png-decode.js';
export * from './js/math/map-perf.js';
export * from './js/math/entitlements-math.js';
export * from './js/math/i18n-math.js';
export * from './js/math/tools-i18n-en.js';
export * from './js/math/tools-i18n-bs.js';
export * from './js/math/tools-i18n.js';

export const HikeMath = api;
export default api;
